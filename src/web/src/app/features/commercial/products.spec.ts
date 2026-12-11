import { UnsavedWork } from '../../core/forms/unsaved-work';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CoachingProductView, ProductCatalog } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  button,
  fill,
  fold,
  menuChoices,
  press,
  settle,
  tick,
  toggleFold,
} from '../../../testing/dom';
import { maxProduct } from '../../../testing/max-staff-fixtures';
import { houseListing } from '../../../testing/program-builder-fixtures';
import { atlasCatalog, offer, packProduct, product } from '../../../testing/product-fixtures';
import { HouseListingsApi } from '../training/house-listings-api';
import { toHouseListing, type HouseListing } from '../training/house-listings.models';
import { Products } from './products';
import { ProductsApi } from './products-api';

type Api = { [K in keyof ProductsApi]: ReturnType<typeof vi.fn> };

async function render(
  catalog: () => Observable<ProductCatalog> = () => of(atlasCatalog()),
  overrides: Partial<Api> = {},
  /** TB Gym's listings for its trainees, read beside a catalogue with a Pro plan for sale (CX20b9). */
  houseList: () => Observable<HouseListing[]> = () => of([]),
) {
  const api: Api = {
    getCatalog: vi.fn(catalog),
    createProduct: vi.fn(() => of(product({ id: 'p-new', name: 'Hybrid Coaching' }))),
    updateProduct: vi.fn((_id: string, request: { isActive: boolean }) =>
      of(product({ isActive: request.isActive, version: 2 })),
    ),
    addOffer: vi.fn(() => of(product())),
    setOfferAvailability: vi.fn((id: string, isActive: boolean) =>
      of(product({ offers: [offer({ id, isActive, version: 5 })] })),
    ),
    changePrice: vi.fn(() => of(product())),
    ...overrides,
  };
  const houseApi = { list: vi.fn(houseList) };
  const selectedTenantId = signal('tenant-1');
  TestBed.configureTestingModule({
    imports: [Products],
    providers: [
      { provide: ProductsApi, useValue: api },
      { provide: HouseListingsApi, useValue: houseApi },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: TenantStore, useValue: { selectedTenantId } },
    ],
  });
  const fixture = TestBed.createComponent(Products);
  await settle(fixture);
  /** As `TenantStore` does: another workspace is selected, then the change is announced. */
  const select = async (tenantId: string) => {
    selectedTenantId.set(tenantId);
    TestBed.inject(TenantContext).invalidate();
    await settle(fixture);
    await settle(fixture);
  };
  return { fixture, host: fixture.nativeElement as HTMLElement, api, houseApi, select };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The sheet or dialog on top, which the CDK draws outside the page. */
const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

/** Chooses `item` from the menu named `label`. */
async function choose(
  fixture: { detectChanges(): void },
  host: HTMLElement,
  label: string,
  item: string,
) {
  const trigger = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!trigger) throw new Error(`No menu is named "${label}".`);
  trigger.click();
  await settle(fixture as never);
  // Matched by its title: an item with a hint reads both.
  const choice = menuChoices(trigger).find(
    (candidate) => textOf(candidate.querySelector('.item-title')) === item,
  );
  if (!choice) throw new Error(`The menu "${label}" has no "${item}".`);
  choice.click();
  await settle(fixture as never);
}

const toast = () => textOf(document.querySelector('.tb-toast-host, app-toast-host'));

describe('Plans you sell', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('drops a pending create when its sheet is destroyed during CSRF refresh', async () => {
    const { fixture, host, api } = await render();
    let resolve!: () => void;
    const pending = new Promise<void>((done) => {
      resolve = done;
    });
    vi.mocked(TestBed.inject(CsrfService).refresh).mockReturnValue(pending);
    press(host, 'New plan');
    await settle(fixture);
    fill(dialog()!, 'Plan name', 'Hybrid');
    fill(dialog()!, 'Length in weeks', '4');
    fill(dialog()!, 'Price', '100');
    await settle(fixture);
    press(dialog()!, 'Create plan');
    await settle(fixture);
    fixture.destroy();
    (TestBed.inject(TenantStore).selectedTenantId as ReturnType<typeof signal<string>>).set(
      'tenant-2',
    );
    resolve();
    await pending;
    await Promise.resolve();
    expect(api.createProduct).not.toHaveBeenCalled();
  });

  it('protects plan typing for session exits and beforeunload and cleans up on destroy', async () => {
    const { fixture, host } = await render();
    press(host, 'New plan');
    await settle(fixture);
    fill(dialog()!, 'Plan name', 'Hybrid');
    await settle(fixture);
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    const leave = TestBed.inject(UnsavedWork).confirmLeave();
    await settle(fixture);
    press(dialog()!, 'Keep editing');
    expect(await leave).toBe(false);
    fixture.destroy();
    expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });

  it('shows each plan with its clients, price options shortest first and what each includes', async () => {
    const { fixture, host } = await render();

    expect(textOf(host.querySelector('h1'))).toBe('Plans you sell');
    expect(textOf(host.querySelector('.lede'))).toBe('2 plans for sale · 8 clients on them now');
    const selling = Array.from(host.querySelectorAll('.plans > .cards > .card'));
    expect(selling.map((card) => textOf(card.querySelector('.card-name')))).toEqual([
      'Online Coaching',
      'Strength Program',
    ]);
    const [online, strength] = selling;
    expect(textOf(online.querySelector('.clients'))).toBe('6 clients · 1 starting');
    const options = Array.from(online.querySelectorAll(':scope > .options > .option'));
    expect(
      options.map((row) =>
        ['.price', '.length', '.option-clients'].map((part) => textOf(row.querySelector(part))),
      ),
    ).toEqual([
      ['USD 130', '4 weeks', '2 clients'],
      ['USD 330', '12 weeks', '4 clients · 1 starting'],
    ]);
    // Both options include the same, so the plan says it once and the rows do not repeat it.
    expect(Array.from(online.querySelectorAll(':scope > .includes .chip')).map(textOf)).toEqual([
      'Training',
      'Nutrition',
      'Check-ins',
      'Messaging',
    ]);
    expect(options[0].querySelector('.includes')).toBeNull();
    // An option named for more than its length keeps its name; cents show only when there are some.
    expect(textOf(strength.querySelector('.option .price'))).toBe('USD 180.50');
    expect(textOf(strength.querySelector('.option .length'))).toBe('8 weeks · Meet prep');

    // Old prices and plans no longer sold wait behind a closed disclosure.
    expect(fold(online, 'Old price options (1)').open).toBe(false);
    const stopped = fold(host, 'No longer sold (1)');
    expect(stopped.open).toBe(false);
    await toggleFold(fixture, host, 'No longer sold (1)');
    expect(textOf(stopped.querySelector('.card-name'))).toBe('Summer Shred');
    expect(stopped.querySelector('.card-foot')).toBeNull();
  });

  it('invites a coach with nothing to sell to create the first plan', async () => {
    const { fixture, host } = await render(() =>
      of({ workspaceCurrencyCode: 'LBP', products: [] }),
    );

    expect(textOf(host.querySelector('app-empty-state h2'))).toBe('Nothing to sell yet');
    press(host, 'Create your first plan');
    await settle(fixture);
    expect(textOf(dialog()?.querySelector('h2'))).toBe('New plan');
    // The first price option starts in the workspace's currency.
    expect(dialog()!.querySelector<HTMLInputElement>('input[name="currency"]')!.value).toBe('LBP');
  });

  it('says so when the plans cannot be loaded, and tries again', async () => {
    let fail = true;
    const { fixture, host, api } = await render(() =>
      fail ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(atlasCatalog()),
    );
    expect(textOf(host.querySelector('[role="alert"]'))).toBe('Your plans could not be loaded.');
    fail = false;
    press(host, 'Try again');
    await settle(fixture);
    expect(api.getCatalog).toHaveBeenCalledTimes(2);
    // Two plans for sale, and the one no longer sold waits in its closed fold.
    expect(host.querySelectorAll('.card')).toHaveLength(2);
    expect(fold(host, 'No longer sold (1)').open).toBe(false);
  });

  it('creates a plan with its first price option, named by its length unless the coach names it', async () => {
    const { fixture, host, api } = await render();
    press(host, 'New plan');
    await settle(fixture);
    const sheet = dialog()!;

    fill(sheet, 'Plan name', '  Hybrid Coaching ');
    fill(sheet, 'Length in weeks', '8');
    fill(sheet, 'Price', '250');
    fill(sheet, 'Currency', 'eur');
    tick(sheet, 'Nutrition');
    tick(sheet, 'Messaging', false);
    await settle(fixture);
    expect(textOf(sheet.querySelector('[aria-live="polite"]'))).toBe(
      'Clients pay EUR 250 for 8 weeks. You record each payment on their profile.',
    );
    press(sheet, 'Create plan');
    await settle(fixture);

    expect(api.createProduct).toHaveBeenCalledWith({
      name: 'Hybrid Coaching',
      description: null,
      initialOffer: {
        label: '8 weeks',
        durationCount: 8,
        durationUnit: 'Week',
        priceAmount: 250,
        priceCurrency: 'EUR',
        features: [
          { feature: 'Training', allowsConcurrentCoverage: false },
          { feature: 'Nutrition', allowsConcurrentCoverage: false },
          { feature: 'CheckIns', allowsConcurrentCoverage: false },
        ],
      },
    });
    expect(dialog()).toBeNull();
    expect(api.getCatalog).toHaveBeenCalledTimes(2);
    expect(toast()).toContain('Hybrid Coaching is ready to sell.');
  });

  it('sends nothing for a plan with no name, no price or nothing included', async () => {
    const { fixture, host, api } = await render();
    press(host, 'New plan');
    await settle(fixture);
    const sheet = dialog()!;
    for (const feature of ['Training', 'Check-ins', 'Messaging']) tick(sheet, feature, false);
    await settle(fixture);
    press(sheet, 'Create plan');
    await settle(fixture);

    expect(api.createProduct).not.toHaveBeenCalled();
    expect(textOf(sheet.querySelector('[role="alert"]'))).toBe('Check the fields marked above.');
    expect(sheet.textContent).toContain('Give the plan a name clients will recognise.');
    expect(sheet.textContent).toContain('Enter a price of zero or more.');
    expect(sheet.textContent).toContain('Choose at least one thing the plan includes.');
  });

  it('asks before closing a sheet with something typed in it', async () => {
    const { fixture, host } = await render();
    press(host, 'New plan');
    await settle(fixture);
    fill(dialog()!, 'Plan name', 'Hybrid');
    await settle(fixture);
    press(dialog()!, 'Not now');
    await settle(fixture);

    expect(textOf(dialog()?.querySelector('h2'))).toBe('Close without saving?');
    press(dialog()!, 'Keep editing');
    await settle(fixture);
    expect(textOf(dialog()?.querySelector('h2'))).toBe('New plan');
  });

  it('adds a price option and explains a duplicate length beside the form, keeping the entry', async () => {
    const conflict = new HttpErrorResponse({
      status: 409,
      error: { code: 'active_offer_slot_conflict', message: 'Duplicate active option.' },
    });
    const { fixture, host, api } = await render(undefined, {
      addOffer: vi.fn(() => throwError(() => conflict)),
    });
    const online = host.querySelector('.card')!;
    press(online as HTMLElement, 'Add price option');
    await settle(fixture);
    const sheet = dialog()!;
    expect(textOf(sheet.querySelector('h2'))).toBe('New price option');
    fill(sheet, 'Length in weeks', '12');
    fill(sheet, 'Price', '360');
    await settle(fixture);
    press(sheet, 'Add price option');
    await settle(fixture);

    expect(api.addOffer).toHaveBeenCalledWith(
      'p-online',
      expect.objectContaining({ durationCount: 12, priceAmount: 360 }),
    );
    expect(textOf(sheet.querySelector('[role="alert"]'))).toBe(
      'This plan already sells an option of that length in that currency. Change its price instead, or stop selling it first.',
    );
    expect(sheet.querySelector<HTMLInputElement>('input[name="price"]')!.value).toBe('360');
  });

  it('changes a price with the option’s version, retrying an uncertain change under the same key', async () => {
    let calls = 0;
    const { fixture, host, api } = await render(undefined, {
      changePrice: vi.fn(() =>
        ++calls === 1 ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(product()),
      ),
    });
    await choose(fixture, host, 'More for 12 weeks at USD 330', 'Change price');
    const sheet = dialog()!;
    expect(textOf(sheet.querySelector('.plan-line'))).toContain(
      'Online Coaching · 12 weeks, now USD 330',
    );

    fill(sheet, 'New price', '330');
    await settle(fixture);
    press(sheet, 'Change price');
    await settle(fixture);
    expect(api.changePrice).not.toHaveBeenCalled();
    expect(sheet.textContent).toContain('Choose a different price for this option.');

    fill(sheet, 'New price', '360.505');
    await settle(fixture);
    press(sheet, 'Change price');
    await settle(fixture);
    expect(sheet.textContent).toContain('Use at most two decimals.');

    fill(sheet, 'New price', '360');
    await settle(fixture);
    press(sheet, 'Change price');
    await settle(fixture);
    press(sheet, 'Change price');
    await settle(fixture);

    const [first, second] = api.changePrice.mock.calls as [string, { idempotencyKey: string }][];
    expect(first[0]).toBe('o-12');
    expect(first[1]).toEqual({ priceAmount: 360, version: 1, idempotencyKey: expect.any(String) });
    expect(second[1].idempotencyKey).toBe(first[1].idempotencyKey);
    expect(toast()).toContain('Clients already on this option keep their price and payments.');
  });

  it('stops selling a plan with its version, and Undo sells it again from the new version', async () => {
    const { fixture, host, api } = await render();
    await choose(fixture, host, 'More for Online Coaching', 'Stop selling this plan');

    expect(api.updateProduct).toHaveBeenCalledWith('p-online', {
      name: 'Online Coaching',
      description: 'Your own program, a weekly check-in and direct chat with your coach.',
      isActive: false,
      version: 1,
    });
    expect(toast()).toContain(
      'You no longer sell Online Coaching. Clients already on it keep their plan.',
    );
    button(document.body, 'Undo').click();
    await settle(fixture);
    expect(api.updateProduct).toHaveBeenLastCalledWith(
      'p-online',
      expect.objectContaining({ isActive: true, version: 2 }),
    );
  });

  it('stops selling one price option, keeping it under Old price options, with Undo', async () => {
    const { fixture, host, api } = await render();
    await choose(fixture, host, 'More for 4 weeks at USD 130', 'Stop selling');

    expect(api.setOfferAvailability).toHaveBeenCalledWith('o-4', false, 1);
    expect(toast()).toContain('You no longer sell Online Coaching for 4 weeks.');
    button(document.body, 'Undo').click();
    await settle(fixture);
    expect(api.setOfferAvailability).toHaveBeenLastCalledWith('o-4', true, 5);
  });

  it('reports a refused write in coach words and reloads the plans', async () => {
    const { fixture, host, api } = await render(undefined, {
      updateProduct: vi.fn(() =>
        throwError(
          () => new HttpErrorResponse({ status: 409, error: { code: 'concurrency_conflict' } }),
        ),
      ),
    });
    await choose(fixture, host, 'More for Online Coaching', 'Stop selling this plan');

    expect(toast()).toContain(
      'This plan changed since you opened it. It has been reloaded; try again.',
    );
    expect(api.getCatalog).toHaveBeenCalledTimes(2);
  });

  it('edits a plan’s name and description, keeping whether it is sold', async () => {
    const saved: CoachingProductView = product({ name: 'Online Coaching Pro' });
    const { fixture, host, api } = await render(undefined, {
      updateProduct: vi.fn(() => of(saved)),
    });
    await choose(fixture, host, 'More for Strength Program', 'Edit name and description');
    const sheet = dialog()!;
    expect(sheet.querySelector<HTMLInputElement>('input[name="plan-name"]')!.value).toBe(
      'Strength Program',
    );
    fill(sheet, 'Plan name', 'Strength Program Pro');
    await settle(fixture);
    press(sheet, 'Save');
    await settle(fixture);

    expect(api.updateProduct).toHaveBeenCalledWith('p-strength', {
      name: 'Strength Program Pro',
      description: 'Powerlifting-style programming with technique feedback on your lifts.',
      isActive: true,
      version: 1,
    });
  });

  it('marks a pack and reads its options by their count', async () => {
    const { host } = await render(() =>
      of({ workspaceCurrencyCode: 'USD', products: [packProduct()] }),
    );

    expect(textOf(host.querySelector('.kind'))).toBe('Session pack');
    expect(Array.from(host.querySelectorAll('.length')).map(textOf)).toEqual([
      'Single session · 30 days',
      '10 sessions · 90 days',
    ]);
    expect(textOf(host.querySelector('.includes'))).toBe('1-on-1 sessions');
  });
});

/** TB Gym's own space (trainee plan CX20b9): Max, the Pro plan for 4 and 12 weeks, and a coach's plan beside them. */
function proProduct(overrides: Partial<CoachingProductView> = {}): CoachingProductView {
  return product({
    id: 'p-pro',
    name: 'Pro',
    description: 'TB Gym’s programs.',
    houseTier: 'ProPlus',
    offers: [
      offer({ id: 'o-pro-4', label: '4 weeks', durationCount: 4, priceAmount: 15 }),
      offer({ id: 'o-pro-12', label: '12 weeks', durationCount: 12, priceAmount: 40 }),
      offer({ id: 'o-pro-old', label: '2 weeks', durationCount: 2, isActive: false }),
    ],
    ...overrides,
  });
}

function houseCatalog(...products: CoachingProductView[]): ProductCatalog {
  return {
    workspaceCurrencyCode: 'USD',
    products: products.length ? products : [maxProduct(), proProduct()],
  };
}

/** Strength base, which the 4-week option leaves the booking day alone to start (CX20a1's facts). */
function tightListing(overrides: Parameters<typeof houseListing>[0] = {}): HouseListing {
  return toHouseListing(
    houseListing({
      startDays: 1,
      startsTight: true,
      shortestPassDays: 28,
      shortestPassOfferId: 'o-pro-4',
      shortestPassPlanName: 'Pro',
      shortestPassLabel: '4 weeks',
      ...overrides,
    }),
  );
}

const ONE_DAY =
  'With Pro, 4 weeks, a trainee can start Strength base only on the day the plan is booked. Sell a plan at least a week longer than the block.';

const cardOf = (host: HTMLElement, name: string) => {
  const card = Array.from(host.querySelectorAll<HTMLElement>('.card')).find(
    (candidate) => textOf(candidate.querySelector('.card-name')) === name,
  );
  if (!card) throw new Error(`No card for "${name}".`);
  return card;
};
const lines = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('[data-start-warning]')).map(textOf);

describe('Plans you sell in TB Gym’s own space: the Pro plan’s line (trainee plan CX20b9)', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('reads the listings once with the catalogue and warns on the Pro card alone, under its options', async () => {
    const { host, houseApi } = await render(
      () => of(houseCatalog()),
      {},
      () => of([tightListing()]),
    );

    expect(houseApi.list).toHaveBeenCalledOnce();
    expect(lines(host)).toEqual([ONE_DAY]);
    const line = cardOf(host, 'Pro').querySelector('[data-start-warning]')!;
    expect(line.classList.contains('warning')).toBe(true);
    // Under its price options, above Old price options and Add price option.
    expect(line.previousElementSibling?.classList.contains('options')).toBe(true);
    expect(line.nextElementSibling?.classList.contains('retired')).toBe(true);
    expect(cardOf(host, 'Max coaching').querySelector('[data-start-warning]')).toBeNull();
    // No button and no field: the page's one filled button stays New plan.
    expect(host.querySelectorAll('.tb-button--filled')).toHaveLength(1);
  });

  it('never warns on a Pro plan no longer sold, or where no card for sale holds the option', async () => {
    const stoppedPro = proProduct({
      id: 'p-pro-old',
      name: 'Pro (old)',
      isActive: false,
      offers: [offer({ id: 'o-pro-4', label: '4 weeks', durationCount: 4 })],
    });
    const selling = proProduct({ offers: [offer({ id: 'o-pro-8', durationCount: 8 })] });
    const { fixture, host, houseApi } = await render(
      () => of(houseCatalog(maxProduct(), selling, stoppedPro)),
      {},
      () => of([tightListing()]),
    );

    expect(houseApi.list).toHaveBeenCalledOnce();
    await toggleFold(fixture, host, 'No longer sold (1)');
    expect(lines(host)).toEqual([]);
  });

  it('warns on the Pro plan that holds the option counted against when two are sold', async () => {
    const second = proProduct({
      id: 'p-pro-2',
      name: 'Pro Programs',
      offers: [offer({ id: 'o-pro-3', label: '3 weeks', durationCount: 3, priceAmount: 10 })],
    });
    const { host } = await render(
      () => of(houseCatalog(maxProduct(), proProduct(), second)),
      {},
      () =>
        of([
          tightListing({
            startDays: 0,
            shortestPassOfferId: 'o-pro-3',
            shortestPassPlanName: 'Pro Programs',
            shortestPassLabel: '3 weeks',
          }),
        ]),
    );

    expect(cardOf(host, 'Pro').querySelector('[data-start-warning]')).toBeNull();
    expect(textOf(cardOf(host, 'Pro Programs').querySelector('[data-start-warning]'))).toBe(
      'With Pro Programs, 3 weeks, a trainee can never start Strength base: the block is longer than the plan. Sell a plan at least a week longer than the block.',
    );
  });

  it('asks nothing beside a catalogue with no Pro plan for sale, as in a coaching space', async () => {
    const { host, houseApi } = await render(() => of(atlasCatalog()));
    expect(houseApi.list).not.toHaveBeenCalled();
    expect(lines(host)).toEqual([]);

    TestBed.resetTestingModule();
    const stopped = await render(() =>
      of(houseCatalog(maxProduct(), proProduct({ isActive: false }))),
    );
    expect(stopped.houseApi.list).not.toHaveBeenCalled();
  });

  it('shows no line and keeps the cards when the read fails or answers 404', async () => {
    for (const status of [500, 404]) {
      const { host, houseApi } = await render(
        () => of(houseCatalog()),
        {},
        () => throwError(() => new HttpErrorResponse({ status })),
      );
      expect(houseApi.list).toHaveBeenCalledOnce();
      expect(lines(host)).toEqual([]);
      expect(Array.from(host.querySelectorAll('.card-name')).map(textOf)).toEqual([
        'Max coaching',
        'Pro',
      ]);
      expect(host.querySelector('[role="alert"]')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('reads the listings again after a write, and the line follows', async () => {
    let catalogs = 0;
    let reads = 0;
    const { fixture, host, houseApi } = await render(
      () =>
        of(
          catalogs++ === 0
            ? houseCatalog()
            : houseCatalog(
                maxProduct(),
                proProduct({
                  offers: [
                    offer({ id: 'o-pro-4', durationCount: 4, isActive: false, version: 5 }),
                    offer({ id: 'o-pro-12', label: '12 weeks', durationCount: 12 }),
                  ],
                }),
              ),
        ),
      {},
      () =>
        of(
          reads++ === 0
            ? [tightListing()]
            : [
                tightListing({
                  startDays: 3,
                  shortestPassOfferId: 'o-pro-12',
                  shortestPassLabel: '12 weeks',
                }),
              ],
        ),
    );
    expect(lines(host)).toEqual([ONE_DAY]);

    await choose(fixture, host, 'More for 4 weeks at USD 15', 'Stop selling');
    await settle(fixture);

    expect(houseApi.list).toHaveBeenCalledTimes(2);
    expect(lines(host)).toEqual([
      'With Pro, 12 weeks, a trainee can start Strength base only in the plan’s first 3 days. Sell a plan at least a week longer than the block.',
    ]);
  });

  it('drops the line when the workspace changes', async () => {
    let catalogs = 0;
    const { host, houseApi, select } = await render(
      () => of(catalogs++ === 0 ? houseCatalog() : atlasCatalog()),
      {},
      () => of([tightListing()]),
    );
    expect(lines(host)).toEqual([ONE_DAY]);

    await select('tenant-2');

    expect(Array.from(host.querySelectorAll('.card-name')).map(textOf)).toContain(
      'Online Coaching',
    );
    expect(lines(host)).toEqual([]);
    expect(houseApi.list).toHaveBeenCalledOnce();
  });
});
