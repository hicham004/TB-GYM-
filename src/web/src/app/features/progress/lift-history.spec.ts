import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyExerciseHistoryResult } from '../../core/api/generated';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { press, query, settle } from '../../../testing/dom';
import {
  benchWeeks,
  liftHistory,
  liftRecord,
  liftSet,
} from '../../../testing/lift-history-fixtures';
import { LiftHistoryApi } from './lift-history-api';
import { LiftHistoryPage } from './lift-history';

@Component({ template: '<p>Somewhere else</p>' })
class Elsewhere {}

type Read = (id: string, skip: number, take: number) => Observable<MyExerciseHistoryResult>;

const textOf = (element: Element | null) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** What a sighted reader takes in, without the words written for a screen reader alone. */
const seen = (element: Element | null) => {
  if (!element) return '';
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('.tb-visually-hidden, .sr-only').forEach((node) => node.remove());
  return textOf(copy);
};

async function render(read: Read, url = '/progress/lifts/bench') {
  const history = vi.fn<Read>(read);
  const selectedTenantId = signal<string | null>('tenant-house');
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'progress/lifts/:exerciseId', component: LiftHistoryPage },
        { path: 'progress/dashboard', component: Elsewhere },
        { path: 'training/pool/:exerciseId', component: Elsewhere },
        { path: 'training/workouts/:workoutId', component: Elsewhere },
        { path: 'training/program', component: Elsewhere },
      ]),
      { provide: LiftHistoryApi, useValue: { history, allRecords: vi.fn() } },
      { provide: TenantStore, useValue: { selectedTenantId } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await settle(harness.fixture);
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    history,
    selectedTenantId,
    settle: () => settle(harness.fixture),
  };
}

describe('LiftHistoryPage, a lift’s own page under Progress (the trainee fix plan’s CX37b)', () => {
  // Days are written against the device's year: a fixed day keeps "Thu 10 Dec" without its year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('reads the lift’s first 100 sets, names it, and offers its exercise’s page for a lift of the library', async () => {
    const { host, history } = await render(() => of(liftHistory(benchWeeks())));

    expect(history).toHaveBeenCalledExactlyOnceWith('bench', 0, 100);
    expect(textOf(host.querySelector('h1'))).toBe('Bench press');
    const about = query<HTMLAnchorElement>(host, 'a[data-about]');
    expect(textOf(about)).toBe('About this exercise');
    expect(about.getAttribute('href')).toBe('/training/pool/bench');
  });

  it('offers no exercise page for an exercise of one’s own (LIB-008)', async () => {
    const { host } = await render(() =>
      of(liftHistory(benchWeeks(), { exerciseName: 'Landmine press', isOwnExercise: true })),
    );

    expect(textOf(host.querySelector('h1'))).toBe('Landmine press');
    expect(host.querySelector('a[data-about]')).toBeNull();
  });

  describe('the way back (L384)', () => {
    it('goes back to Progress from anywhere', async () => {
      const { host } = await render(() => of(liftHistory(benchWeeks())));

      const back = query<HTMLAnchorElement>(host, 'a[data-back]');
      expect(textOf(back)).toBe('Progress');
      expect(back.getAttribute('href')).toBe('/progress/dashboard');
    });

    it('goes back to the exercise when opened from its page', async () => {
      const { host } = await render(
        () => of(liftHistory(benchWeeks())),
        '/progress/lifts/bench?from=exercise',
      );

      const back = query<HTMLAnchorElement>(host, 'a[data-back]');
      expect(textOf(back)).toBe('Exercise');
      expect(back.getAttribute('href')).toBe('/training/pool/bench');
    });
  });

  describe('on Free (D10)', () => {
    it('lists the PR, the heaviest weight and the most reps with their days, and no estimate anywhere', async () => {
      const { host } = await render(() =>
        of(
          liftHistory(benchWeeks(), {
            records: [
              liftRecord({ date: '2026-12-03' }),
              liftRecord({
                kind: 'MostReps',
                repetitions: 15,
                load: null,
                unit: null,
                date: '2026-11-26',
              }),
            ],
          }),
        ),
      );

      const records = query(host, '[data-lift-records]');
      expect(textOf(records.querySelector('h2'))).toBe('Your records');
      expect(Array.from(records.querySelectorAll('li')).map((line) => seen(line))).toEqual([
        'PR · 65 kg × 4 · Thu 3 Dec',
        'Most reps · 15 · Thu 26 Nov',
      ]);
      expect(host.querySelector('.record-estimate')).toBeNull();
      expect(host.textContent).not.toContain('estimated');
    });

    it('draws the heaviest weight’s line, oldest first, with what it measures, its span and its spoken summary', async () => {
      const { host } = await render(() => of(liftHistory(benchWeeks())));

      const line = query(host, '[data-lift-line]');
      expect(textOf(line.querySelector('h2'))).toBe('Heaviest weight');
      expect(textOf(line.querySelector('[data-span]'))).toBe(
        'Your last 5 workouts · Thu 26 Nov to Thu 10 Dec',
      );
      expect(textOf(line.querySelector('app-sparkline .sr-only'))).toBe(
        'Heaviest weight in your last 5 workouts, from 62.5 kg to 65 kg.',
      );
      expect(line.querySelector('app-sparkline path.line')).not.toBeNull();
    });
  });

  it('says a Pro trainee’s estimate under the PR and draws the estimate’s line', async () => {
    const { host } = await render(() =>
      of(
        liftHistory(
          [
            liftSet({
              workoutExecutionId: 'b',
              date: '2026-12-10',
              estimatedOneRepMax: '78.000',
              estimateMethodKey: 'SetStrength',
            }),
            liftSet({
              workoutExecutionId: 'a',
              date: '2026-12-03',
              estimatedOneRepMax: '70.000',
              estimateMethodKey: 'SetStrength',
            }),
          ],
          { records: [liftRecord({ estimatedMax: '78.000', date: '2026-12-10' })] },
        ),
      ),
    );

    expect(textOf(query(host, '[data-lift-records] .record-estimate'))).toBe(
      'about 78 kg estimated max',
    );
    expect(textOf(query(host, '[data-lift-line] h2'))).toBe('Estimated max');
  });

  it('lists one row a workout, newest first, each its workout’s page, its sets in the player’s words', async () => {
    const { host } = await render(() => of(liftHistory(benchWeeks())));

    const section = query(host, '[data-lift-workouts]');
    expect(textOf(section.querySelector('h2'))).toBe('Your workouts');
    const rows = Array.from(section.querySelectorAll<HTMLAnchorElement>('a[data-workout]'));
    expect(rows.map((row) => seen(row))).toEqual([
      'Thu 10 Dec 60 kg × 5 · 62.5 kg × 5 · 65 kg × 4',
      'Mon 7 Dec 60 kg × 5 · 62.5 kg × 5 · 65 kg × 4',
      'Thu 3 Dec 60 kg × 5 · 62.5 kg × 5 · 65 kg × 4',
      'Mon 30 Nov 57.5 kg × 5 · 60 kg × 5 · 62.5 kg × 4',
      'Thu 26 Nov 55 kg × 5 · 60 kg × 5 · 62.5 kg × 4',
    ]);
    // Read as one sentence a set at a time, the dots left to the eye.
    expect(textOf(rows[0])).toBe('Thu 10 Dec, 60 kg × 5 · , 62.5 kg × 5 · , 65 kg × 4');
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      '/training/workouts/w-5',
      '/training/workouts/w-4',
      '/training/workouts/w-3',
      '/training/workouts/w-2',
      '/training/workouts/w-1',
    ]);
    expect(rows[0].querySelector('time')?.getAttribute('datetime')).toBe('2026-12-10');
    expect(host.querySelector('[data-more]')).toBeNull();
  });

  it('reads the next 100 sets on Show more, joins a workout the page cut, draws the new ones and moves focus to the first added', async () => {
    const all = benchWeeks();
    const {
      host,
      history,
      settle: again,
    } = await render((_, skip) =>
      of(liftHistory(skip === 0 ? all.slice(0, 7) : all.slice(7), {}, all.length)),
    );

    expect(host.querySelectorAll('a[data-workout]')).toHaveLength(3);
    expect(seen(host.querySelectorAll('a[data-workout]')[2])).toBe('Thu 3 Dec 60 kg × 5');
    press(host, 'Show more');
    await again();

    expect(history).toHaveBeenLastCalledWith('bench', 7, 100);
    const rows = Array.from(host.querySelectorAll('a[data-workout]'));
    expect(rows).toHaveLength(5);
    expect(seen(rows[2])).toBe('Thu 3 Dec 60 kg × 5 · 62.5 kg × 5 · 65 kg × 4');
    expect(document.activeElement).toBe(rows[3]);
    expect(host.querySelector('[data-more]')).toBeNull();
    expect(textOf(query(host, '[data-lift-line] [data-span]'))).toBe(
      'Your last 5 workouts · Thu 26 Nov to Thu 10 Dec',
    );
  });

  it('keeps Show more and says so when the next sets can’t be read', async () => {
    const all = benchWeeks();
    const { host, settle: again } = await render((_, skip) =>
      skip === 0
        ? of(liftHistory(all.slice(0, 7), {}, all.length))
        : throwError(() => new HttpErrorResponse({ status: 0 })),
    );

    press(host, 'Show more');
    await again();

    expect(textOf(query(host, '.more-failed'))).toBe(
      'More of your sets couldn’t be loaded. Try again.',
    );
    expect(host.querySelector('[data-more]')).not.toBeNull();
    expect(host.querySelectorAll('a[data-workout]')).toHaveLength(3);
  });

  it('says one workout’s sets as its starting line, with no mark and no line (CX42c’s words)', async () => {
    const one = benchWeeks().filter((set) => set.workoutExecutionId === 'w-5');
    const { host } = await render(() =>
      of(liftHistory(one, { records: [liftRecord({ date: '2026-12-10' })] })),
    );

    const records = query(host, '[data-lift-records]');
    expect(textOf(records.querySelector('h2'))).toBe('Your starting line');
    expect(Array.from(records.querySelectorAll('li')).map((line) => seen(line))).toEqual([
      'best 65 kg × 4 · Thu 10 Dec',
    ]);
    expect(textOf(records.querySelector('[data-next-time]'))).toBe(
      'Next time, these are the numbers to beat.',
    );
    expect(host.querySelector('.record-mark')).toBeNull();
    expect(host.querySelector('[data-lift-line]')).toBeNull();
    expect(host.querySelectorAll('a[data-workout]')).toHaveLength(1);
  });

  it('draws a hold’s longest hold and its rows, with no records section', async () => {
    const hold = (workoutExecutionId: string, date: string, seconds: number) =>
      liftSet({
        workoutExecutionId,
        date,
        repetitions: null,
        load: null,
        loadUnit: null,
        volume: null,
        durationSeconds: seconds,
        loggedAs: 'Seconds',
      });
    const { host } = await render(() =>
      of(
        liftHistory([hold('b', '2026-12-10', 60), hold('a', '2026-12-03', 45)], {
          exerciseName: 'Plank',
        }),
      ),
    );

    expect(host.querySelector('[data-lift-records]')).toBeNull();
    expect(textOf(query(host, '[data-lift-line] h2'))).toBe('Longest hold');
    expect(Array.from(host.querySelectorAll('a[data-workout]')).map((row) => seen(row))).toEqual([
      'Thu 10 Dec 1 min',
      'Thu 3 Dec 45 s',
    ]);
  });

  describe('its states', () => {
    it('shows the kit’s skeleton while the lift is on its way', async () => {
      const pending = new Subject<MyExerciseHistoryResult>();
      const { host } = await render(() => pending);

      expect(host.querySelector('app-skeleton')).not.toBeNull();
      expect(host.querySelector('h1')).toBeNull();
    });

    it('says the lift couldn’t be loaded, and Try again reads it', async () => {
      let fail = true;
      const {
        host,
        history,
        settle: again,
      } = await render(() =>
        fail
          ? throwError(() => new HttpErrorResponse({ status: 500 }))
          : of(liftHistory(benchWeeks())),
      );

      expect(textOf(query(host, '[data-lift-failed] [role="alert"]'))).toBe(
        'Your lift couldn’t be loaded.',
      );
      fail = false;
      press(host, 'Try again');
      await again();
      expect(history).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('h1'))).toBe('Bench press');
    });

    it('says a lift not here plainly for a 404, with the way to Progress', async () => {
      const { host } = await render(() => throwError(() => new HttpErrorResponse({ status: 404 })));

      const gone = query(host, '[data-lift-gone]');
      expect(textOf(gone.querySelector('h1'))).toBe('This lift isn’t in your history here');
      const open = Array.from(gone.querySelectorAll('a')).find(
        (link) => textOf(link) === 'Open Progress',
      );
      expect(open?.getAttribute('href')).toBe('/progress/dashboard');
    });

    it('asks nothing for an address that cannot name a lift', async () => {
      const { host, history } = await render(() => of(liftHistory([])), '/progress/lifts/a.b');

      expect(history).not.toHaveBeenCalled();
      expect(host.querySelector('[data-lift-gone]')).not.toBeNull();
    });

    it('says why with Training closed, in Progress’s words, with the lift’s name and nothing of it', async () => {
      const { host } = await render(() =>
        of(
          liftHistory([], {
            isAllowed: false,
            accessReason: 'Expired',
            history: { total: 0, skip: 0, take: 100, items: [] },
          }),
        ),
      );

      expect(textOf(host.querySelector('h1'))).toBe('Bench press');
      expect(textOf(query(host, '[data-lift-closed]'))).toBe('This subscription has ended.');
      expect(host.querySelector('[data-lift-workouts]')).toBeNull();
      expect(host.querySelector('a[data-about]')).toBeNull();
    });

    it('says the lift is not logged yet, with the way to Training', async () => {
      const { host } = await render(() => of(liftHistory([])));

      const none = query(host, '[data-lift-none]');
      expect(textOf(none.querySelector('p'))).toBe('You haven’t logged Bench press yet.');
      const open = none.querySelector('a');
      expect(textOf(open)).toBe('Open Training');
      expect(open?.getAttribute('href')).toBe('/training/program');
      expect(host.querySelector('[data-lift-workouts]')).toBeNull();
      expect(host.querySelector('[data-lift-line]')).toBeNull();
    });
  });

  it('reads the lift again in another workspace, dropping what the last one read', async () => {
    let answers = 0;
    const {
      host,
      history,
      selectedTenantId,
      settle: again,
    } = await render(() =>
      answers++ === 0
        ? of(liftHistory(benchWeeks()))
        : throwError(() => new HttpErrorResponse({ status: 404 })),
    );

    expect(host.querySelectorAll('a[data-workout]')).toHaveLength(5);
    selectedTenantId.set('tenant-atlas');
    await again();
    expect(history).toHaveBeenCalledTimes(2);
    expect(host.querySelectorAll('a[data-workout]')).toHaveLength(0);
    expect(host.querySelector('[data-lift-gone]')).not.toBeNull();
  });

  it('follows a workout row to the workout’s page', async () => {
    const { host, harness } = await render(() => of(liftHistory(benchWeeks())));

    query<HTMLAnchorElement>(host, 'a[data-workout="w-4"]').click();
    await settle(harness.fixture);
    expect(TestBed.inject(Router).url).toBe('/training/workouts/w-4');
  });
});
