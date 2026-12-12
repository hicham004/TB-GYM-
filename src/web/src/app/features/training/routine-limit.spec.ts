import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { from } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../../../testing/dom';
import { housePlansView, proPlusAsk, proPlusOffer } from '../../../testing/house-program-fixtures';
import { routinesView, routineView } from '../../../testing/own-workout-fixtures';
import { TenantStore } from '../../core/tenancy/tenant.store';
import type { HousePlansView } from '../../core/api/generated';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans, type HousePlans } from '../account/house-plans.models';
import { RoutineLimit } from './routine-limit';
import { mapRoutines, type RoutineList } from './workout-routines.models';

const words = (element: Element | null) => (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** `count` routines on Free (three kept), or under a paid plan with `paid`. */
function list(count: number, paid = false): RoutineList {
  return mapRoutines(
    routinesView(
      Array.from({ length: count }, (_, index) => routineView({ routineId: `r${index}` })),
      paid ? { limit: 50, isFreeLimit: false, canSave: count < 50 } : {},
    ),
  );
}

/** The house's plans as Pro is sold before paying opens: USD 10 for 5 weeks, asks closed. */
const closed = (overrides: Partial<HousePlansView> = {}) =>
  toHousePlans(
    housePlansView({
      asksOpen: false,
      whishNumber: null,
      plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
      ...overrides,
    }),
  );

interface Deferred {
  resolve(plans: HousePlans): void;
  reject(error: unknown): void;
}

async function render(shown: RoutineList, options: { plans?: () => Promise<HousePlans> } = {}) {
  const tenant = signal<string | null>('tenant-house');
  const housePlans = {
    plans: vi.fn(() => from((options.plans ?? (() => Promise.resolve(closed())))())),
  };
  await TestBed.configureTestingModule({
    imports: [RoutineLimit],
    providers: [
      provideRouter([]),
      { provide: HousePlansApi, useValue: housePlans },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: tenant,
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(RoutineLimit);
  fixture.componentRef.setInput('list', shown);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, housePlans, tenant };
}

/** A plans read that answers when the test says. */
function later(): { read: () => Promise<HousePlans>; calls: Deferred[] } {
  const calls: Deferred[] = [];
  return {
    calls,
    read: () =>
      new Promise<HousePlans>((resolve, reject) => {
        calls.push({ resolve, reject });
      }),
  };
}

/** The trainee fix plan's CX21b2: what may be kept of routines, and at Free's limit what Pro costs. */
describe('RoutineLimit', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('counts the routines saved on Free while one more fits, quietly, and reads no plans (L271)', async () => {
    const { host, housePlans } = await render(list(2));
    expect(words(host.querySelector('[data-routine-count]'))).toBe('Routines saved: 2 of 3');
    expect(host.querySelector('[data-routine-limit]')).toBeNull();
    expect(host.querySelector('[data-routine-price]')).toBeNull();
    expect(housePlans.plans).not.toHaveBeenCalled();
  });

  it('says nothing under a paid plan below the limit, and reads no plans', async () => {
    const { host, housePlans } = await render(list(4, true));
    expect(words(host)).toBe('');
    expect(host.classList).toContain('routine-limit-none');
    expect(housePlans.plans).not.toHaveBeenCalled();
  });

  it('says Free’s limit at once with what Pro keeps, then what Pro costs while paying is not open, with no link (L270)', async () => {
    const pending = later();
    const { fixture, host, housePlans } = await render(list(3), { plans: pending.read });

    // The sentence never waits for the plans; the price's place is held meanwhile.
    expect(words(host.querySelector('[data-routine-limit]'))).toBe(
      'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
    );
    expect(host.querySelector('[data-routine-count]')).toBeNull();
    expect(host.querySelector('[data-routine-price]')).not.toBeNull();
    expect(host.querySelector('[data-price-line]')).toBeNull();
    expect(housePlans.plans).toHaveBeenCalledTimes(1);

    pending.calls[0].resolve(closed());
    await settle(fixture);
    expect(words(host.querySelector('[data-price-line]'))).toBe(
      'With Pro · USD 10 for 5 weeks · paying opens soon',
    );
    expect(host.querySelector('[data-get-pro]')).toBeNull();
  });

  it('offers Get Pro to Membership while asks are open, heard with what Pro keeps (L272)', async () => {
    const { host } = await render(list(3), {
      plans: () => Promise.resolve(toHousePlans(housePlansView())),
    });
    expect(words(host.querySelector('[data-price-line]'))).toBe('With Pro · USD 47.50 for 4 weeks');
    const link = host.querySelector<HTMLAnchorElement>('a[data-get-pro]')!;
    expect(words(link)).toBe('Get Pro');
    expect(link.getAttribute('href')).toBe('/plan');
    expect(link.getAttribute('aria-label')).toBe('Get Pro, to keep 50 routines');
  });

  it('says the price with no link while an ask of their own is open', async () => {
    const { host } = await render(list(3), {
      plans: () =>
        Promise.resolve(toHousePlans(housePlansView({ asks: [proPlusAsk({ state: 'Asked' })] }))),
    });
    expect(words(host.querySelector('[data-price-line]'))).toBe('With Pro · USD 47.50 for 4 weeks');
    expect(host.querySelector('[data-get-pro]')).toBeNull();
  });

  it('says Pro is not on sale yet with no Pro option on sale, as the shelf says it', async () => {
    const { host } = await render(list(3), {
      plans: () => Promise.resolve(closed({ plans: [] })),
    });
    expect(words(host.querySelector('[data-price-line]'))).toBe('With Pro · not on sale yet');
    expect(host.querySelector('[data-get-pro]')).toBeNull();
  });

  it('leaves the sentence alone and gives the held place back when the plans cannot be read', async () => {
    const { host } = await render(list(3), {
      plans: () => Promise.reject(new HttpErrorResponse({ status: 500 })),
    });
    expect(words(host.querySelector('[data-routine-limit]'))).toBe(
      'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
    );
    expect(host.querySelector('[data-routine-price]')).toBeNull();
  });

  it('says a paid plan’s limit alone, and reads no plans', async () => {
    const { host, housePlans } = await render(list(50, true));
    expect(words(host)).toBe('You can keep 50 routines. Remove one to save another.');
    expect(host.querySelector('[data-routine-price]')).toBeNull();
    expect(housePlans.plans).not.toHaveBeenCalled();
  });

  it('reads the plans once however often the list is drawn again', async () => {
    const { fixture, host, housePlans } = await render(list(3));
    for (let again = 0; again < 3; again++) {
      fixture.componentRef.setInput('list', list(3));
      await settle(fixture);
    }
    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    expect(words(host.querySelector('[data-price-line]'))).toContain('paying opens soon');
  });

  it('reads the plans when a save reaches the limit, and not before', async () => {
    const { fixture, host, housePlans } = await render(list(2));
    expect(housePlans.plans).not.toHaveBeenCalled();
    fixture.componentRef.setInput('list', list(3));
    await settle(fixture);
    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[data-routine-count]')).toBeNull();
    expect(words(host.querySelector('[data-price-line]'))).toContain('paying opens soon');
  });

  it('drops an answer that comes for another workspace', async () => {
    const pending = later();
    const { fixture, host, housePlans, tenant } = await render(list(3), { plans: pending.read });
    tenant.set('tenant-other');
    await settle(fixture);
    pending.calls[0].resolve(toHousePlans(housePlansView()));
    await settle(fixture);
    expect(host.querySelector('[data-price-line]')).toBeNull();
    expect(host.querySelector('[data-get-pro]')).toBeNull();
    // The limit still stands in the new workspace: its own read, once.
    expect(housePlans.plans).toHaveBeenCalledTimes(2);
  });
});
