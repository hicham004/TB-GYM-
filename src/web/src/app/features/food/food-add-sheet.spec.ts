import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddFoodLogEntryRequest, FoodLogDayView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  button,
  chooseOption,
  field,
  fill,
  formSummary,
  press,
  selectOptionsOf,
  settle,
} from '../../../testing/dom';
import {
  BANANA_FOOD,
  FOOD_TODAY,
  foodPage,
  freeDay,
  PITA_FOOD,
} from '../../../testing/trainee-food-fixtures';
import { FoodAddSheet } from './food-add-sheet';
import { FoodApi } from './food-api';
import type { FoodDayChoice } from './food-page.models';

const DAYS: readonly FoodDayChoice[] = [
  { value: FOOD_TODAY, label: 'Today' },
  { value: '2026-12-02', label: 'Wed 2 Dec' },
  { value: '2026-12-01', label: 'Tue 1 Dec' },
  { value: '2026-11-30', label: 'Mon 30 Nov' },
];

interface Answers {
  readonly add?: (request: AddFoodLogEntryRequest) => Promise<FoodLogDayView>;
  /** TB Gym's list: two foods unless told. */
  readonly listed?: number;
  readonly macrosShown?: boolean;
  readonly days?: readonly FoodDayChoice[];
}

const refuse = (status: number, error: unknown) =>
  Promise.reject(new HttpErrorResponse({ status, error }));

async function render(answers: Answers = {}) {
  const calls: string[] = [];
  const api = {
    foods: vi.fn((query: string, take?: number) =>
      Promise.resolve(
        query === '' && take === 1
          ? foodPage([], answers.listed ?? 2)
          : foodPage(
              [BANANA_FOOD, PITA_FOOD].filter((food) =>
                food.name.toLowerCase().includes(query.toLowerCase()),
              ),
            ),
      ),
    ),
    add: vi.fn((request: AddFoodLogEntryRequest) => {
      calls.push('add');
      return (answers.add ?? (() => Promise.resolve(freeDay())))(request);
    }),
  };
  const csrf = {
    refresh: vi.fn(() => {
      calls.push('csrf');
      return Promise.resolve();
    }),
  };
  await TestBed.configureTestingModule({
    imports: [FoodAddSheet],
    providers: [
      { provide: FoodApi, useValue: api },
      { provide: CsrfService, useValue: csrf },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-house') } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(FoodAddSheet);
  fixture.componentRef.setInput('days', answers.days ?? DAYS);
  fixture.componentRef.setInput('macrosShown', answers.macrosShown ?? false);
  const added = vi.fn();
  const stale = vi.fn();
  const dirty = vi.fn();
  fixture.componentInstance.added.subscribe(added);
  fixture.componentInstance.stale.subscribe(stale);
  fixture.componentInstance.dirtyChange.subscribe(dirty);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, api, csrf, calls, added, stale, dirty };
}

/** Types into the search box, and lets the search's wait pass. */
async function search(fixture: ComponentFixture<unknown>, host: HTMLElement, query: string) {
  fill(host, 'Search TB Gym’s foods', query);
  await settle(fixture);
  await new Promise((resolve) => setTimeout(resolve, 300));
  await settle(fixture);
}

async function submit(fixture: ComponentFixture<unknown>, host: HTMLElement) {
  host.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
  await settle(fixture);
}

/** The trainee fix plan's CX17b1, item 10: Add food. */
describe('Add food', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('searches TB Gym’s foods from two letters, each with its own line', async () => {
    const { fixture, host, api } = await render();
    await search(fixture, host, 'b');
    expect(api.foods).not.toHaveBeenCalledWith('b');
    expect(host.textContent).toContain('Type two letters or more.');
    await search(fixture, host, 'ba');
    expect(api.foods).toHaveBeenCalledWith('ba');
    const picks = [...host.querySelectorAll<HTMLButtonElement>('[data-results] .pick')];
    expect(picks.map((pick) => pick.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Banana 89 kcal per 100 g',
    ]);
  });

  it('asks the amount in the food’s own unit after a pick, and sends the list item with it', async () => {
    const { fixture, host, added, api } = await render();
    await search(fixture, host, 'pita');
    host.querySelector<HTMLButtonElement>('[data-results] .pick')!.click();
    await settle(fixture);
    expect(host.querySelector('[data-picked]')?.textContent).toContain('Pita bread');
    fill(host, 'Servings', '2');
    await submit(fixture, host);
    const request = api.add.mock.calls[0][0];
    expect(request).toEqual({
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      date: FOOD_TODAY,
      foodItemVersionId: 'version-pita',
      amount: 2,
    });
    expect(added).toHaveBeenCalledWith({ view: freeDay(), date: FOOD_TODAY });
  });

  it('takes a typed food with its calories, digits in any script, and no macros on Free', async () => {
    const { fixture, host, api } = await render();
    press(host, 'Type it yourself');
    await settle(fixture);
    expect(() => field(host, 'Protein (g), optional')).toThrow();
    fill(host, 'What you ate', 'Manakish');
    fill(host, 'Calories (kcal)', '٤٥٠');
    await submit(fixture, host);
    expect(api.add.mock.calls[0][0]).toEqual({
      idempotencyKey: expect.any(String),
      date: FOOD_TODAY,
      name: 'Manakish',
      calories: 450,
    });
  });

  it('offers protein, carbs and fat on Pro and Max, all three or none', async () => {
    const { fixture, host, api } = await render({ macrosShown: true });
    press(host, 'Type it yourself');
    await settle(fixture);
    fill(host, 'What you ate', 'Shawarma');
    fill(host, 'Calories (kcal)', '620');
    fill(host, 'Protein (g), optional', '38');
    await submit(fixture, host);
    expect(api.add).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Give protein, carbs and fat together, or none of them.');
    fill(host, 'Carbs (g), optional', '۵۰');
    fill(host, 'Fat (g), optional', '28.5');
    await submit(fixture, host);
    expect(api.add.mock.calls[0][0]).toMatchObject({
      name: 'Shawarma',
      calories: 620,
      proteinGrams: 38,
      carbohydrateGrams: 50,
      fatGrams: 28.5,
    });
  });

  it('offers this week’s days up to today, and sends the one chosen', async () => {
    const { fixture, host, api } = await render();
    expect(await selectOptionsOf(fixture, host, 'Day')).toEqual([
      'Today',
      'Wed 2 Dec',
      'Tue 1 Dec',
      'Mon 30 Nov',
    ]);
    await chooseOption(fixture, host, 'Day', 'Tue 1 Dec');
    press(host, 'Type it yourself');
    await settle(fixture);
    fill(host, 'What you ate', 'Fattoush');
    fill(host, 'Calories (kcal)', '180');
    await submit(fixture, host);
    expect(api.add.mock.calls[0][0]).toMatchObject({ date: '2026-12-01' });
  });

  it('has no Day choice on the week’s first day', async () => {
    const { host } = await render({ days: [{ value: FOOD_TODAY, label: 'Today' }] });
    expect(host.querySelector('app-select')).toBeNull();
  });

  it('shows the server’s words for a day it refuses', async () => {
    const { fixture, host, stale } = await render({
      add: () =>
        refuse(400, { errors: { date: ['Choose a day from the day you joined to today.'] } }),
    });
    press(host, 'Type it yourself');
    await settle(fixture);
    fill(host, 'What you ate', 'Tea');
    fill(host, 'Calories (kcal)', '2');
    await submit(fixture, host);
    expect(formSummary(host).textContent).toContain(
      'Choose a day from the day you joined to today.',
    );
    expect(stale).not.toHaveBeenCalled();
  });

  it('adds once on a double tap, and a retry of the same food sends the same key', async () => {
    let fail = true;
    let release: () => void = () => undefined;
    const { fixture, host, api } = await render({
      add: () => {
        if (fail) {
          fail = false;
          return refuse(0, null);
        }
        return new Promise((resolve) => {
          release = () => resolve(freeDay());
        });
      },
    });
    press(host, 'Type it yourself');
    await settle(fixture);
    fill(host, 'What you ate', 'Ka’ak');
    fill(host, 'Calories (kcal)', '290');
    await submit(fixture, host);
    expect(formSummary(host).textContent).toContain('connect');
    // The retry: two taps while it sends.
    await submit(fixture, host);
    await submit(fixture, host);
    expect(api.add).toHaveBeenCalledTimes(2);
    expect(button(host, 'Adding…')).not.toBeNull();
    release();
    await settle(fixture);
    const keys = api.add.mock.calls.map(([request]) => request.idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });

  it('works nothing out in the browser: no number for a picked amount before the server answers', async () => {
    const { fixture, host } = await render();
    await search(fixture, host, 'banana');
    host.querySelector<HTMLButtonElement>('[data-results] .pick')!.click();
    await settle(fixture);
    fill(host, 'Amount (g)', '120');
    await settle(fixture);
    // Only the list's own line: 89 kcal per 100 g, never 107 kcal for 120 g.
    expect(host.textContent).toContain('89 kcal per 100 g');
    expect(host.textContent).not.toMatch(/10[67]/);
  });

  it('has the page read the day again on a conflict, and searches again for a food that changed', async () => {
    const { fixture, host, stale, api } = await render({
      add: () =>
        refuse(409, {
          code: 'food_changed',
          message: 'This food was updated. Search for it again.',
        }),
    });
    await search(fixture, host, 'banana');
    host.querySelector<HTMLButtonElement>('[data-results] .pick')!.click();
    await settle(fixture);
    fill(host, 'Amount (g)', '100');
    await submit(fixture, host);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await settle(fixture);
    expect(stale).toHaveBeenCalledTimes(1);
    expect(formSummary(host).textContent).toContain('This food was updated. Search for it again.');
    expect(host.querySelector('[data-picked]')).toBeNull();
    expect(api.foods.mock.calls.filter(([query]) => query === 'banana')).toHaveLength(2);
  });

  it('waits for a fresh antiforgery token before it adds', async () => {
    const { fixture, host, calls } = await render();
    press(host, 'Type it yourself');
    await settle(fixture);
    fill(host, 'What you ate', 'Labneh sandwich');
    fill(host, 'Calories (kcal)', '320');
    await submit(fixture, host);
    expect(calls).toEqual(['csrf', 'add']);
  });

  it('offers a typed food alone where TB Gym lists no food', async () => {
    const { host } = await render({ listed: 0 });
    expect(() => field(host, 'Search TB Gym’s foods')).toThrow();
    expect(field(host, 'What you ate')).not.toBeNull();
    expect(host.querySelector('[data-back-to-list]')).toBeNull();
  });

  it('says what is missing when Add is pressed with no food chosen', async () => {
    const { fixture, host, api } = await render();
    await submit(fixture, host);
    expect(formSummary(host).textContent).toContain(
      'Choose a food from the list, or type it yourself.',
    );
    expect(api.add).not.toHaveBeenCalled();
  });

  it('tells its host once something is typed, so closing asks first', async () => {
    const { fixture, host, dirty } = await render();
    expect(dirty).toHaveBeenLastCalledWith(false);
    await search(fixture, host, 'ba');
    expect(dirty).toHaveBeenLastCalledWith(true);
  });
});
