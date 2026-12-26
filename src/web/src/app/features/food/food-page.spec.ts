import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { from } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../../core/access/client-access.store';
import type {
  FeatureAccessReason,
  FoodLogDayView,
  HouseMealPlanShelfView,
  OwnNumbersView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { ClientSelfStore, type ClientVoice } from '../../core/client-self/client-self.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { BODY_DATA_NOT_DUE } from '../../../testing/body-data-fixtures';
import { settle } from '../../../testing/dom';
import { fakeFasting } from '../../../testing/fasting';
import { fakeClientAccess } from '../../../testing/today-fixtures';
import { housePlansView, proPlusOffer } from '../../../testing/house-program-fixtures';
import {
  emptyDay,
  freeDay,
  maxMealPlanDay,
  ownMealPlans,
  ownNumbers,
  proDay,
  proTargetDay,
} from '../../../testing/trainee-food-fixtures';
import { HousePlansApi } from '../account/house-plans-api';
import { type HousePlans, toHousePlans } from '../account/house-plans.models';
import { BodyDataConsentApi } from '../progress/body-data-consent-api';
import { FoodApi } from './food-api';
import { FoodPage } from './food-page';
import { FoodPlansApi } from './food-plans-api';

const ACCOUNT = 'account-lina';
const CHECK_KEY = `tb.me:${ACCOUNT}:food-check`;

interface Answers {
  readonly day?: () => Promise<FoodLogDayView>;
  readonly numbers?: (off: boolean, version: number | null) => Promise<unknown>;
  readonly remove?: () => Promise<FoodLogDayView>;
  /** What the plan says of Nutrition: Free and Pro hold none. */
  readonly nutrition?: FeatureAccessReason;
  readonly voice?: ClientVoice;
  /** The house's plans read: Pro on sale with asks open unless a test says otherwise. */
  readonly plans?: () => Promise<HousePlans>;
  /** CX39a's target read behind "Your numbers." on Pro and Max (CX17b2). */
  readonly target?: () => Promise<OwnNumbersView>;
  /** "I'm fasting" on this phone since this day, or off (CX38a; CX38b reads it on Food). */
  readonly fasting?: string | null;
  /** The shelf's read behind the meal plan card (MP4f): their coach's plan runs unless a test says otherwise. */
  readonly shelf?: () => Promise<HouseMealPlanShelfView>;
}

/** The profile the guard read, for each voice (T3's `voiceOf`). */
function profileOf(voice: ClientVoice): ClientSelfProfile | null {
  if (voice === 'unknown') return null;
  return {
    selfDirected: voice !== 'client',
    coachedByTheHouse: voice === 'max',
  } as ClientSelfProfile;
}

const refuse = (status: number, error: unknown = null) =>
  Promise.reject(new HttpErrorResponse({ status, error }));

async function render(answers: Answers = {}) {
  const calls: string[] = [];
  const api = {
    day: vi.fn(answers.day ?? (() => Promise.resolve(freeDay()))),
    foods: vi.fn(() => Promise.resolve({ total: 0, skip: 0, take: 25, items: [] })),
    add: vi.fn(),
    remove: vi.fn((entryId: string, key: string) => {
      calls.push(`remove ${entryId} ${key}`);
      return (answers.remove ?? (() => Promise.resolve(emptyDay())))();
    }),
    numbers: vi.fn((off: boolean, version: number | null) => {
      calls.push(`numbers ${off} ${version}`);
      return (
        answers.numbers ??
        ((value: boolean) => Promise.resolve({ numbersOff: value, numbersOffVersion: 4 }))
      )(off, version);
    }),
    target: vi.fn(() => {
      calls.push('target');
      return (answers.target ?? (() => Promise.resolve(ownNumbers())))();
    }),
    workOut: vi.fn(),
    chooseOwn: vi.fn(),
    weeklyCheck: vi.fn(() => Promise.resolve(ownNumbers())),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const toast = { show: vi.fn() };
  const housePlans = {
    plans: vi.fn(() =>
      from((answers.plans ?? (() => Promise.resolve(toHousePlans(housePlansView()))))()),
    ),
  };
  const voice = answers.voice ?? 'trainee';
  await TestBed.configureTestingModule({
    imports: [FoodPage],
    providers: [
      provideRouter([]),
      { provide: FoodApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: UiToast, useValue: toast },
      { provide: HousePlansApi, useValue: housePlans },
      {
        provide: FoodPlansApi,
        useValue: {
          shelf: vi.fn(answers.shelf ?? (() => Promise.resolve(ownMealPlans()))),
          stop: vi.fn(),
        },
      },
      {
        provide: BodyDataConsentApi,
        useValue: { read: vi.fn(() => Promise.resolve(BODY_DATA_NOT_DUE)), accept: vi.fn() },
      },
      fakeFasting(answers.fasting ?? null).provider,
      {
        provide: ClientAccessStore,
        useValue: fakeClientAccess({
          Nutrition: answers.nutrition ?? 'NoEntitlement',
          Messaging: answers.nutrition === 'Granted' ? 'Granted' : 'NoEntitlement',
        }),
      },
      {
        provide: ClientSelfStore,
        useValue: {
          voice: signal<ClientVoice>(voice),
          profile: signal(profileOf(voice)),
          read: vi.fn(() => Promise.resolve(profileOf(voice))),
        },
      },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
      {
        provide: AuthStore,
        useValue: { user: signal({ id: ACCOUNT }), weightUnit: signal('Kilogram') },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FoodPage);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const text = () => (host.textContent ?? '').replace(/\s+/g, ' ');
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (each) => (each.textContent ?? '').trim() === name,
    ) ?? null;
  const click = async (name: string) => {
    const found = button(name);
    if (!found) throw new Error(`No button "${name}"`);
    found.click();
    await settle(fixture);
  };
  return { fixture, host, text, button, click, api, csrf, toast, calls, housePlans };
}

/** The trainee fix plan's CX17b1: Food on screen. */
describe('Food', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('shows no number and no entry before this phone holds an answer to the check', async () => {
    const { host, text, button } = await render();
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Food');
    expect(text()).toContain(
      'Numbers aren’t right for everyone. If you’re pregnant or breastfeeding, take medicine for diabetes or another condition, or have had an eating disorder, please don’t use calorie numbers. A doctor or dietitian can set yours.',
    );
    expect(button('None of these apply')?.classList).toContain('tb-button--filled');
    expect(button('One applies')?.classList).toContain('tb-button--outlined');
    expect(host.querySelector('[data-day]')).toBeNull();
    expect(host.querySelector('[data-week]')).toBeNull();
    expect(button('Add food')).toBeNull();
    expect(button('Hide numbers')).toBeNull();
    expect(text()).not.toMatch(/kcal|Banana/);
    expect(text()).toContain('General guidance, not medical advice.');
  });

  it('keeps “None of these apply” on this phone under the account, the answer alone, and shows the numbers', async () => {
    const { host, text, click, api, calls } = await render();
    await click('None of these apply');
    expect(sessionStorage.getItem(CHECK_KEY)).toBe('none');
    expect(api.numbers).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(host.querySelector('[data-day] h2')?.textContent?.trim()).toBe('Today · Thu 3 Dec');
    expect(text()).toContain('647 kcal today');
    expect(text()).toContain('Banana');
    expect(text()).toContain('120 g · 107 kcal');
    TestBed.resetTestingModule();

    // The next visit on this phone asks nothing.
    const again = await render();
    expect(again.host.querySelector('[data-food-check]')).toBeNull();
    expect(again.host.querySelector('[data-day]')).not.toBeNull();
  });

  it('turns numbers off on “One applies”, sending nothing else, and keeps no answer anywhere', async () => {
    const { host, text, click, calls } = await render();
    await click('One applies');
    expect(calls).toEqual(['csrf', 'numbers true null']);
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
    expect(host.querySelector('[data-numbers-off] h2')?.textContent?.trim()).toBe(
      'Numbers are off.',
    );
    expect(text()).toContain('What you logged is kept.');
    expect(text()).not.toMatch(/kcal|Banana/);
  });

  it('hides numbers with no question, and shows them again at once when this phone holds the answer', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const days = [freeDay({ numbersOffVersion: 3 })];
    const { host, text, click, calls, button } = await render({
      day: () => Promise.resolve(days[0]),
    });
    expect(button('Hide numbers')?.classList).toContain('tb-button--text');
    await click('Hide numbers');
    expect(calls).toEqual(['csrf', 'numbers true 3']);
    expect(text()).not.toMatch(/kcal/);
    expect(button('Show numbers')?.classList).toContain('tb-button--outlined');
    await click('Show numbers');
    expect(calls).toEqual(['csrf', 'numbers true 3', 'csrf', 'numbers false 4']);
    expect(host.querySelector('[data-day]')).not.toBeNull();
    expect(sessionStorage.getItem(CHECK_KEY)).toBe('none');
  });

  it('asks the check after “Show numbers” when this phone holds no answer, on Free too', async () => {
    const { host, click, calls } = await render({
      day: () => Promise.resolve(freeDay({ numbersOff: true, numbersOffVersion: 6 })),
    });
    expect(host.querySelector('[data-numbers-off]')).not.toBeNull();
    await click('Show numbers');
    expect(calls).toEqual([]);
    expect(host.querySelector('[data-food-check]')).not.toBeNull();
    await click('None of these apply');
    expect(calls).toEqual(['csrf', 'numbers false 6']);
    expect(sessionStorage.getItem(CHECK_KEY)).toBe('none');
    expect(host.querySelector('[data-day]')).not.toBeNull();
  });

  it('“One applies” after “Show numbers” keeps numbers off and drops this phone’s answer', async () => {
    const { host, click, calls } = await render({
      day: () => Promise.resolve(freeDay({ numbersOff: true, numbersOffVersion: 6 })),
    });
    await click('Show numbers');
    await click('One applies');
    expect(calls).toEqual([]);
    expect(host.querySelector('[data-numbers-off]')).not.toBeNull();
  });

  it('reads the day again when the version was stale, and says so', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { api, click, toast } = await render({
      numbers: () =>
        refuse(409, {
          code: 'concurrency_conflict',
          message: 'Your numbers changed. Reload them.',
        }),
    });
    expect(api.day).toHaveBeenCalledTimes(1);
    await click('Hide numbers');
    expect(api.day).toHaveBeenCalledTimes(2);
    expect(toast.show).toHaveBeenCalledWith(expect.any(String), { tone: 'error' });
  });

  it('lists the day’s entries with Remove, which waits for a fresh antiforgery token and sends one key a tap', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, text, calls, toast, fixture } = await render();
    const removes = [...host.querySelectorAll<HTMLButtonElement>('[data-remove]')];
    expect(removes.map((each) => each.getAttribute('aria-label'))).toEqual([
      'Remove Banana',
      'Remove Mum’s mujaddara',
    ]);
    expect(host.querySelector('.entry-name bdi')?.getAttribute('dir')).toBe('auto');
    removes[0].click();
    await settle(fixture);
    expect(calls[0]).toBe('csrf');
    expect(calls[1]).toMatch(/^remove entry-banana [0-9a-f-]{36}$/);
    expect(toast.show).toHaveBeenCalledWith('Removed Banana.', { tone: 'success' });
    expect(text()).toContain('Nothing logged yet today.');
  });

  it('sends the same key when a Remove is tried again after a failure', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    let first = true;
    const { host, calls, fixture } = await render({
      remove: () => {
        if (first) {
          first = false;
          return refuse(0);
        }
        return Promise.resolve(freeDay({ entries: [] }));
      },
    });
    host.querySelector<HTMLButtonElement>('[data-remove]')!.click();
    await settle(fixture);
    host.querySelector<HTMLButtonElement>('[data-remove]')!.click();
    await settle(fixture);
    const keys = calls
      .filter((call) => call.startsWith('remove'))
      .map((call) => call.split(' ')[2]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('shows protein, carbs and fat on Pro, the day’s and each item’s, and each week day’s protein', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, text } = await render({ day: () => Promise.resolve(proDay()) });
    expect(host.querySelector('[data-day-macros]')?.textContent?.trim()).toBe(
      'Protein\u00a01.3\u00a0g · Carbs\u00a027.4\u00a0g · Fat\u00a00.4\u00a0g',
    );
    expect(text()).toContain('P 92 g');
    expect(text()).toContain('Monday 30 November: 1,840 kcal, 92 g protein');
  });

  it('draws “Your numbers.” above the day on Pro, and hides it with numbers off until Show numbers (CX17b2)', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, click, fixture } = await render({
      day: () => Promise.resolve(proTargetDay({ numbersOffVersion: 3 })),
    });
    await settle(fixture);
    const section = host.querySelector('[data-numbers]')!;
    expect(section.querySelector('h2')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Your numbers.',
    );
    expect(
      section.compareDocumentPosition(host.querySelector('[data-day]')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await click('Hide numbers');
    expect(host.querySelector('[data-numbers], [data-target-setup], app-food-numbers')).toBeNull();
    await click('Show numbers');
    await settle(fixture);
    expect(host.querySelector('[data-numbers]')).not.toBeNull();
  });

  it('hides the set-up with numbers off too, and reads no target before the check', async () => {
    const { host, api, click } = await render({
      day: () => Promise.resolve(proDay({ numbersOffVersion: 3 })),
      target: () => Promise.resolve(ownNumbers({ target: null })),
    });
    expect(api.target).not.toHaveBeenCalled();
    await click('None of these apply');
    expect(host.querySelector('[data-target-setup]')).not.toBeNull();
    await click('Hide numbers');
    expect(host.querySelector('[data-target-setup]')).toBeNull();
  });

  it('draws no numbers section on Free, and reads no target there', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, api } = await render();
    expect(host.querySelector('[data-day]')).not.toBeNull();
    expect(host.querySelector('app-food-numbers, [data-numbers], [data-target-setup]')).toBeNull();
    expect(api.target).not.toHaveBeenCalled();
  });

  // ---------- the plate guide (CX17c) ----------

  const follows = (first: Element, second: Element) =>
    (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  it('draws the plate guide on Pro after the day and Hide numbers, with the dishes’ numbers, before the doors', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host } = await render({ day: () => Promise.resolve(proDay()) });
    const guide = host.querySelector('[data-plate-guide]')!;
    expect(guide).not.toBeNull();
    expect(follows(host.querySelector('[data-hide-numbers]')!, guide)).toBe(true);
    expect(host.querySelector('[data-dish-numbers]')).not.toBeNull();
    expect(host.querySelector('[data-cedar-lead]')?.textContent?.trim()).toBe(
      'For a 2,000-calorie day, Lebanon’s Cedar Food Guide suggests:',
    );
    expect(follows(guide, host.querySelector('[data-food-doors]')!)).toBe(true);
    expect(follows(guide, host.querySelector('[data-food-foot]')!)).toBe(true);
    expect(host.querySelectorAll('[data-food-foot]')).toHaveLength(1);
  });

  it('draws it first while numbers are off, with no number in it', async () => {
    const { host, text } = await render({
      day: () => Promise.resolve(proDay({ numbersOff: true, numbersOffVersion: 3 })),
    });
    const guide = host.querySelector('[data-plate-guide]')!;
    expect(follows(guide, host.querySelector('[data-numbers-off]')!)).toBe(true);
    expect(host.querySelector('[data-dish-numbers]')).toBeNull();
    expect(text()).not.toMatch(/kcal|calorie day/);
    expect(host.querySelector('[data-cedar-lead]')?.textContent?.trim()).toBe(
      'For an adult’s day, Lebanon’s Cedar Food Guide suggests:',
    );
  });

  it('draws it after the check while the check stands, with no number, the check saying the plate still works', async () => {
    const { host, text } = await render({ day: () => Promise.resolve(proDay()) });
    const check = host.querySelector('[data-food-check]')!;
    expect(check.textContent).toContain(
      'please don’t use calorie numbers. Your plate still works, and a doctor or dietitian can set yours.',
    );
    const guide = host.querySelector('[data-plate-guide]')!;
    expect(follows(check, guide)).toBe(true);
    expect(text()).not.toMatch(/kcal/);
  });

  it('keeps the check, and the guide under it, until the server turns numbers on, and keeps the check on a refusal', async () => {
    let answer!: (value: { numbersOff: boolean; numbersOffVersion: number }) => void;
    const { host, fixture, click, button } = await render({
      day: () => Promise.resolve(proDay({ numbersOff: true, numbersOffVersion: 3 })),
      numbers: () => new Promise((resolve) => (answer = resolve)),
    });
    await click('Show numbers');
    const under = () =>
      follows(host.querySelector('[data-food-check]')!, host.querySelector('[data-plate-guide]')!);
    expect(under()).toBe(true);

    await click('None of these apply');
    // The request is out: the check stands, busy, the guide still under it, and "Numbers are off." never comes back.
    expect(host.querySelector('[data-numbers-off]')).toBeNull();
    expect(under()).toBe(true);
    expect(button('One applies')?.disabled).toBe(true);

    answer({ numbersOff: false, numbersOffVersion: 4 });
    await settle(fixture);
    expect(host.querySelector('[data-food-check]')).toBeNull();
    expect(
      follows(
        host.querySelector('[data-hide-numbers]')!,
        host.querySelector('[data-plate-guide]')!,
      ),
    ).toBe(true);
    TestBed.resetTestingModule();
    // The answer the first half kept would skip the check: this phone holds none again.
    sessionStorage.removeItem(CHECK_KEY);

    const refused = await render({
      day: () => Promise.resolve(proDay({ numbersOff: true, numbersOffVersion: 3 })),
      numbers: () => refuse(500, { message: 'No.' }),
    });
    await refused.click('Show numbers');
    await refused.click('None of these apply');
    expect(refused.toast.show).toHaveBeenCalledWith(expect.any(String), { tone: 'error' });
    expect(refused.host.querySelector('[data-food-check]')).not.toBeNull();
    expect(refused.button('None of these apply')).not.toBeNull();
  });

  it('draws it for Max, a day the meal plan covers included', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host } = await render({
      day: () => Promise.resolve(maxMealPlanDay()),
      nutrition: 'Granted',
      voice: 'max',
    });
    expect(host.querySelector('[data-plate-guide]')).not.toBeNull();
  });

  it('never draws it on Free, whose check keeps its own words', async () => {
    const { host } = await render();
    expect(host.querySelector('[data-food-check]')?.textContent).toContain(
      'please don’t use calorie numbers. A doctor or dietitian can set yours.',
    );
    expect(host.querySelector('app-plate-guide, [data-plate-guide]')).toBeNull();
    TestBed.resetTestingModule();

    sessionStorage.setItem(CHECK_KEY, 'none');
    const numbers = await render();
    expect(numbers.host.querySelector('app-plate-guide, [data-plate-guide]')).toBeNull();
    TestBed.resetTestingModule();

    const off = await render({ day: () => Promise.resolve(freeDay({ numbersOff: true })) });
    expect(off.host.querySelector('app-plate-guide, [data-plate-guide]')).toBeNull();
  });

  it('draws the week as seven days, today marked, read only', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host } = await render();
    const days = [...host.querySelectorAll<HTMLLIElement>('[data-week] li')];
    expect(days).toHaveLength(7);
    expect(days.map((day) => day.getAttribute('aria-current'))).toEqual([
      null,
      null,
      null,
      'date',
      null,
      null,
      null,
    ]);
    expect(host.querySelector('[data-week] button, [data-week] a')).toBeNull();
    expect(days[0].querySelector('.tb-visually-hidden')?.textContent).toBe(
      'Monday 30 November: 1,840 kcal',
    );
  });

  it('makes “Add food” the page’s one filled button', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, button } = await render({ day: () => Promise.resolve(emptyDay()) });
    expect(button('Add food')?.classList).toContain('tb-button--filled');
    expect(host.querySelectorAll('.tb-button--filled')).toHaveLength(1);
  });

  it('leads with the meal plan for a plan that holds Nutrition, and on its day says to log it there', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, text, button } = await render({
      day: () => Promise.resolve(maxMealPlanDay()),
      nutrition: 'Granted',
      voice: 'max',
    });
    const card = host.querySelector('[data-meal-plan]')!;
    expect(card.querySelector('h2')?.textContent?.trim()).toBe('Your meal plan');
    const link = card.querySelector('a')!;
    expect(link.textContent?.trim()).toBe('Open your meal plan');
    // The kit's outlined look on a real link, never a bare text link.
    expect(link.classList).toContain('tb-button--outlined');
    expect(link.getAttribute('href')).toBe('/nutrition/today');
    expect(button('Add food')).toBeNull();
    expect(host.querySelector('[data-meal-plan-day]')?.textContent?.trim()).toBe(
      'Your meal plan covers this day. Log it there.',
    );
    expect(text()).toContain('1,450 kcal today');
  });

  it('reads any other Max day as Pro, and keeps the card for a meal plan paused', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, button } = await render({
      day: () => Promise.resolve(proDay()),
      nutrition: 'Paused',
      voice: 'max',
    });
    expect(host.querySelector('[data-meal-plan]')).not.toBeNull();
    expect(button('Add food')).not.toBeNull();
  });

  it('has no meal plan card on Free or Pro, and never a coach’s name or card', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, text } = await render();
    expect(host.querySelector('[data-meal-plan]')).toBeNull();
    expect(text()).not.toMatch(/coach/i);
    expect(host.querySelector('app-house-coach-card, [data-coach]')).toBeNull();
  });

  it('says Food could not load, with Try again', async () => {
    let fail = true;
    const { host, text, click, api } = await render({
      day: () => (fail ? refuse(500) : Promise.resolve(freeDay())),
    });
    expect(host.querySelector('[data-food-failed] [role="alert"]')?.textContent?.trim()).toBe(
      'Food couldn’t load.',
    );
    fail = false;
    await click('Try again');
    expect(api.day).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Numbers aren’t right for everyone.');
  });

  it('tells a trainee whose access is paused that Food is closed, in TB Gym’s words', async () => {
    const { host } = await render({ day: () => refuse(403) });
    expect(host.querySelector('[data-food-closed]')?.textContent?.trim()).toBe(
      'TB Gym has paused your access, so Food is closed.',
    );
    TestBed.resetTestingModule();
    const unknown = await render({ day: () => refuse(403), voice: 'unknown' });
    expect(unknown.host.querySelector('[data-food-closed]')?.textContent?.trim()).toBe(
      'Your access is paused, so Food is closed.',
    );
  });

  it('reads again, quietly, when shown after a minute away, and a quiet read that fails keeps the page', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    let fail = false;
    const { host, api, fixture } = await render({
      day: () => (fail ? refuse(0) : Promise.resolve(freeDay())),
    });
    const now = vi.spyOn(Date, 'now');
    const state = vi.spyOn(document, 'visibilityState', 'get');
    now.mockReturnValue(1_000_000);
    state.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    now.mockReturnValue(1_030_000);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(fixture);
    expect(api.day).toHaveBeenCalledTimes(1);

    state.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    now.mockReturnValue(1_100_000);
    state.mockReturnValue('visible');
    fail = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(fixture);
    expect(api.day).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-day]')).not.toBeNull();
    expect(host.querySelector('[data-food-failed]')).toBeNull();
  });

  it('draws nothing in a danger or warning tone', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host } = await render({ day: () => Promise.resolve(proDay()) });
    expect(
      host.querySelector('[class*="danger"], [class*="warning"], [class*="error"]'),
    ).toBeNull();
    expect(host.textContent).not.toMatch(/over|%/i);
  });

  // ---------- the doors and the foot (CX17b1b, items 7 and 8) ----------

  const words = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('on Free names what Pro adds with Pro’s price and Get Pro, then Max’s meal plan, after Hide numbers', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, housePlans } = await render();
    expect(housePlans.plans).toHaveBeenCalledTimes(1);
    const pro = host.querySelector('[data-door-pro]')!;
    expect(Array.from(pro.querySelectorAll('p'), words)).toEqual([
      'With Pro: protein, carbs and fat, a daily target worked out for you, a guide to filling your plate, and meal plans.',
      'With Pro · USD 47.50 for 4 weeks',
    ]);
    const getPro = pro.querySelector<HTMLAnchorElement>('a[data-get-pro]')!;
    expect(words(getPro)).toBe('Get Pro');
    expect(getPro.getAttribute('href')).toBe('/plan');
    expect(words(host.querySelector('[data-door-max] p'))).toBe(
      'A meal plan made for you comes with Max.',
    );
    // Max is switched off, so the plans read lists no Max plan, and nothing leads to it.
    expect(host.querySelector('[data-see-max]')).toBeNull();
    // Quiet: Add food stays the one filled button, and the doors come after Hide numbers, before the foot.
    expect(host.querySelectorAll('.tb-button--filled')).toHaveLength(1);
    const order = Array.from(
      host.querySelectorAll('[data-hide-numbers], [data-food-doors], [data-food-foot]'),
      (each) =>
        each.matches('[data-hide-numbers]')
          ? 'hide'
          : each.matches('[data-food-doors]')
            ? 'doors'
            : 'foot',
    );
    expect(order).toEqual(['hide', 'doors', 'foot']);
  });

  it('keeps the doors while the check stands, with no food number among them', async () => {
    const { host } = await render({
      plans: () => Promise.resolve(toHousePlans(housePlansView({ asksOpen: false }))),
    });
    expect(host.querySelector('[data-food-check]')).not.toBeNull();
    expect(words(host.querySelector('[data-door-pro] [data-price-line]'))).toBe(
      'With Pro · USD 47.50 for 4 weeks · paying opens soon',
    );
    expect(host.querySelector('[data-get-pro]')).toBeNull();
    expect(words(host.querySelector('[data-food-doors]'))).not.toMatch(/kcal|\d+\s*g\b/);
  });

  it('on Pro gives the Max door alone, and See Max to Membership while a Max plan is listed', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host } = await render({ day: () => Promise.resolve(proDay()) });
    expect(host.querySelector('[data-door-pro]')).toBeNull();
    expect(words(host.querySelector('[data-door-max] p'))).toBe(
      'A meal plan made for you comes with Max.',
    );
    expect(host.querySelector('[data-see-max]')).toBeNull();
    TestBed.resetTestingModule();

    const listed = await render({
      day: () => Promise.resolve(proDay()),
      plans: () =>
        Promise.resolve(
          toHousePlans(
            housePlansView({
              plans: [proPlusOffer(), proPlusOffer({ offerId: 'max', tier: 'Max', name: 'Max' })],
            }),
          ),
        ),
    });
    const seeMax = listed.host.querySelector<HTMLAnchorElement>('a[data-see-max]')!;
    expect(words(seeMax)).toBe('See Max');
    expect(seeMax.getAttribute('href')).toBe('/plan');
  });

  it('gives Max no door, and never reads the plans for it', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host, housePlans } = await render({
      day: () => Promise.resolve(maxMealPlanDay()),
      nutrition: 'Granted',
      voice: 'max',
    });
    expect(host.querySelector('[data-food-doors]')).toBeNull();
    expect(housePlans.plans).not.toHaveBeenCalled();
  });

  it('says “With Pro” alone when the plans could not be read, and keeps the Max door', async () => {
    sessionStorage.setItem(CHECK_KEY, 'none');
    const { host } = await render({ plans: () => refuse(500) });
    expect(words(host.querySelector('[data-door-pro] [data-price-line]'))).toBe('With Pro');
    expect(host.querySelector('[data-get-pro]')).toBeNull();
    expect(host.querySelector('[data-door-max]')).not.toBeNull();
  });

  it('links Get help from the foot on every tier, the check and numbers off included', async () => {
    const foot = (host: HTMLElement) => host.querySelector('[data-food-foot]')!;
    const link = (host: HTMLElement) => foot(host).querySelector<HTMLAnchorElement>('a')!;
    const free = await render();
    expect(words(foot(free.host))).toBe('General guidance, not medical advice. Get help');
    expect(words(link(free.host))).toBe('Get help');
    expect(link(free.host).getAttribute('href')).toBe('/get-help');
    TestBed.resetTestingModule();

    const off = await render({ day: () => Promise.resolve(freeDay({ numbersOff: true })) });
    expect(off.host.querySelector('[data-numbers-off]')).not.toBeNull();
    expect(link(off.host).getAttribute('href')).toBe('/get-help');
    TestBed.resetTestingModule();

    sessionStorage.setItem(CHECK_KEY, 'none');
    const max = await render({
      day: () => Promise.resolve(maxMealPlanDay()),
      nutrition: 'Granted',
      voice: 'max',
    });
    expect(link(max.host).getAttribute('href')).toBe('/get-help');
  });
});

/** The trainee fix plan's CX38b: Food while “I’m fasting” is on (Q14 (a), L140, L141). */
describe('Food while fasting', () => {
  const ON = '2027-02-20';
  const MAX_LINE =
    'Your coach doesn’t see I’m fasting. Tell them in Messages, so your meal plan fits.';
  const PREGNANCY = 'Pregnant or breastfeeding? Don’t aim to lose fat now; ask your doctor.';
  const words = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem(CHECK_KEY, 'none');
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('tells Max under the meal plan that the coach doesn’t see it, and says nothing there while it is off', async () => {
    const max = await render({
      day: () => Promise.resolve(maxMealPlanDay()),
      nutrition: 'Granted',
      voice: 'max',
      fasting: ON,
    });
    const card = max.host.querySelector('[data-meal-plan]')!;
    const line = card.querySelector('[data-meal-plan-fasting]')!;
    expect(words(line)).toBe(MAX_LINE);
    expect(
      card.querySelector('a')!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The same plate at iftar and suhoor for Max too, in the guide.
    expect(max.host.querySelector('[data-plate-fasting]')).not.toBeNull();
    TestBed.resetTestingModule();

    const off = await render({
      day: () => Promise.resolve(maxMealPlanDay()),
      nutrition: 'Granted',
      voice: 'max',
    });
    expect(off.host.querySelector('[data-meal-plan]')).not.toBeNull();
    expect(off.host.querySelector('[data-meal-plan-fasting]')).toBeNull();
    expect(off.host.querySelector('[data-plate-fasting]')).toBeNull();
  });

  it('gives Pro the guide’s part and the split under the target, with no coach and no losing words but the pregnancy line', async () => {
    const { host, text, fixture } = await render({
      day: () => Promise.resolve(proTargetDay()),
      fasting: ON,
    });
    await settle(fixture);
    expect(host.querySelector('[data-plate-fasting]')).not.toBeNull();
    expect(host.querySelector('[data-numbers] [data-fasting-split]')).not.toBeNull();
    expect(host.querySelector('[data-meal-plan-fasting]')).toBeNull();
    expect(text()).not.toMatch(/coach/i);
    expect(text()).toContain(PREGNANCY);
    expect(text().replace(PREGNANCY, '')).not.toMatch(/\blos(e|ing)\b/i);
  });

  it('keeps the guide’s part with numbers off, and no split while no number shows', async () => {
    const { host } = await render({
      day: () => Promise.resolve(proDay({ numbersOff: true })),
      fasting: ON,
    });
    expect(host.querySelector('[data-numbers-off]')).not.toBeNull();
    expect(host.querySelector('[data-plate-fasting]')).not.toBeNull();
    expect(host.querySelector('[data-fasting-split]')).toBeNull();
  });

  it('leaves Free’s log as it is: the same page, word for word, with no iftar or suhoor', async () => {
    const day = () => Promise.resolve(freeDay());
    const off = await render({ day });
    const before = off.text();
    TestBed.resetTestingModule();

    const on = await render({ day, fasting: ON });
    expect(on.text()).toBe(before);
    expect(on.text()).not.toMatch(/iftar|suhoor|while you fast/i);
    expect(on.host.querySelector('[data-plate-fasting], [data-fasting-split]')).toBeNull();
  });
});
