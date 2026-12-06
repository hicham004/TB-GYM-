import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../../core/access/client-access.store';
import type { FeatureAccessReason, FoodLogDayView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore, type ClientVoice } from '../../core/client-self/client-self.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { settle } from '../../../testing/dom';
import { fakeClientAccess } from '../../../testing/today-fixtures';
import { emptyDay, freeDay, maxMealPlanDay, proDay } from '../../../testing/trainee-food-fixtures';
import { FoodApi } from './food-api';
import { FoodPage } from './food-page';

const ACCOUNT = 'account-lina';
const CHECK_KEY = `tb.me:${ACCOUNT}:food-check`;

interface Answers {
  readonly day?: () => Promise<FoodLogDayView>;
  readonly numbers?: (off: boolean, version: number | null) => Promise<unknown>;
  readonly remove?: () => Promise<FoodLogDayView>;
  /** What the plan says of Nutrition: Free and Pro hold none. */
  readonly nutrition?: FeatureAccessReason;
  readonly voice?: ClientVoice;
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
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  const toast = { show: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [FoodPage],
    providers: [
      provideRouter([]),
      { provide: FoodApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: UiToast, useValue: toast },
      {
        provide: ClientAccessStore,
        useValue: fakeClientAccess({
          Nutrition: answers.nutrition ?? 'NoEntitlement',
          Messaging: answers.nutrition === 'Granted' ? 'Granted' : 'NoEntitlement',
        }),
      },
      {
        provide: ClientSelfStore,
        useValue: { voice: signal<ClientVoice>(answers.voice ?? 'trainee') },
      },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal('tenant-house'),
          selectedMembership: signal({ tenantId: 'tenant-house', isHouse: true }),
        },
      },
      { provide: AuthStore, useValue: { user: signal({ id: ACCOUNT }) } },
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
  return { fixture, host, text, button, click, api, csrf, toast, calls };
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
});
