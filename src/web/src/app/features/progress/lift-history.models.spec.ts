import { describe, expect, it } from 'vitest';
import { benchWeeks, liftSet } from '../../../testing/lift-history-fixtures';
import {
  liftIdFrom,
  liftLine,
  liftWorkouts,
  mapLiftSet,
  measureLabel,
  measureWords,
} from './lift-history.models';

const TODAY = '2026-12-13';
const sets = (items: Parameters<typeof mapLiftSet>[0][]) => items.map(mapLiftSet);

describe('a lift’s page in words (the trainee fix plan’s CX37b, L380 and L381)', () => {
  it('takes only an id from the address', () => {
    expect(liftIdFrom('6f1c-bench_2')).toBe('6f1c-bench_2');
    expect(liftIdFrom('../training')).toBeNull();
    expect(liftIdFrom('')).toBeNull();
    expect(liftIdFrom(null)).toBeNull();
    expect(liftIdFrom('a'.repeat(65))).toBeNull();
  });

  it('reads the server’s numbers as numbers, a blank as none, and a time as a hold when the way is not sent', () => {
    expect(
      mapLiftSet(
        liftSet({ estimatedOneRepMax: '70.000', durationSeconds: undefined, loggedAs: undefined }),
      ),
    ).toEqual({
      workoutId: 'w-3',
      date: '2026-12-03',
      reps: 5,
      load: 60,
      unit: 'Kilogram',
      seconds: null,
      loggedAs: 'Reps',
      estimate: 70,
    });
    expect(
      mapLiftSet(
        liftSet({
          repetitions: null,
          load: null,
          loadUnit: null,
          durationSeconds: '45',
          loggedAs: undefined,
        }),
      ),
    ).toMatchObject({ reps: null, load: null, unit: null, seconds: 45, loggedAs: 'Seconds' });
  });

  describe('the rows', () => {
    it('lists one row a workout, newest first, its day and its sets in the player’s words', () => {
      expect(liftWorkouts(sets(benchWeeks()).slice(0, 6), TODAY, 'en-US')).toEqual([
        {
          id: 'w-5',
          isoDate: '2026-12-10',
          day: 'Thu 10 Dec',
          sets: ['60 kg × 5', '62.5 kg × 5', '65 kg × 4'],
        },
        {
          id: 'w-4',
          isoDate: '2026-12-07',
          day: 'Mon 7 Dec',
          sets: ['60 kg × 5', '62.5 kg × 5', '65 kg × 4'],
        },
      ]);
    });

    it('writes reps alone, a hold, a weighted hold, cardio and another year as the player and the records list do', () => {
      const rows = liftWorkouts(
        sets([
          liftSet({ workoutExecutionId: 'a', load: null, loadUnit: null, repetitions: 8 }),
          liftSet({ workoutExecutionId: 'a', load: null, loadUnit: null, repetitions: 1 }),
          liftSet({
            workoutExecutionId: 'b',
            repetitions: null,
            load: null,
            loadUnit: null,
            durationSeconds: 45,
            loggedAs: 'Seconds',
          }),
          liftSet({
            workoutExecutionId: 'b',
            repetitions: null,
            load: '10.000',
            durationSeconds: 45,
            loggedAs: 'Seconds',
          }),
          liftSet({
            workoutExecutionId: 'c',
            date: '2025-12-30',
            repetitions: null,
            load: null,
            loadUnit: null,
            durationSeconds: 1500,
            loggedAs: 'Minutes',
          }),
        ]),
        TODAY,
        'en-US',
      );
      expect(rows.map((row) => [row.day, row.sets])).toEqual([
        ['Thu 3 Dec', ['8 reps', '1 rep']],
        ['Thu 3 Dec', ['45 s', '45 s · 10 kg']],
        ['30 Dec 2025', ['25 min']],
      ]);
    });

    it('joins a workout a page cut in two into its row when the next page comes', () => {
      const all = sets(benchWeeks());
      const first = liftWorkouts(all.slice(0, 4), TODAY, 'en-US');
      expect(first.map((row) => [row.id, row.sets.length])).toEqual([
        ['w-5', 3],
        ['w-4', 1],
      ]);
      const joined = liftWorkouts(all.slice(0, 7), TODAY, 'en-US');
      expect(joined.map((row) => [row.id, row.sets.length])).toEqual([
        ['w-5', 3],
        ['w-4', 3],
        ['w-3', 1],
      ]);
    });
  });

  describe('the line', () => {
    it('draws the heaviest weight a workout, oldest first, when no estimate is sent (Free)', () => {
      const line = liftLine(sets(benchWeeks()), TODAY, 'en-US');
      expect(line).toEqual({
        measure: 'heaviest',
        label: 'Heaviest weight',
        values: [62.5, 62.5, 65, 65, 65],
        span: 'Your last 5 workouts · Thu 26 Nov to Thu 10 Dec',
        summary: 'Heaviest weight in your last 5 workouts, from 62.5 kg to 65 kg.',
      });
    });

    it('draws the highest estimate a workout where the server sends them, in whole units in words', () => {
      const line = liftLine(
        sets([
          liftSet({ workoutExecutionId: 'b', date: '2026-12-10', estimatedOneRepMax: '78.000' }),
          liftSet({ workoutExecutionId: 'b', date: '2026-12-10', estimatedOneRepMax: '74.500' }),
          liftSet({ workoutExecutionId: 'a', date: '2026-12-03', estimatedOneRepMax: '70.250' }),
        ]),
        TODAY,
        'en-US',
      );
      expect(line?.measure).toBe('estimate');
      expect(line?.label).toBe('Estimated max');
      expect(line?.values).toEqual([70.25, 78]);
      expect(line?.summary).toBe('Estimated max in your last 2 workouts, from 70 kg to 78 kg.');
    });

    it('draws the most reps for a lift of reps alone', () => {
      const line = liftLine(
        sets([
          liftSet({
            workoutExecutionId: 'b',
            date: '2026-12-10',
            load: null,
            loadUnit: null,
            repetitions: 12,
          }),
          liftSet({
            workoutExecutionId: 'b',
            date: '2026-12-10',
            load: null,
            loadUnit: null,
            repetitions: 10,
          }),
          liftSet({
            workoutExecutionId: 'a',
            date: '2026-12-03',
            load: null,
            loadUnit: null,
            repetitions: 1,
          }),
        ]),
        TODAY,
        'en-US',
      );
      expect(line?.measure).toBe('reps');
      expect(line?.values).toEqual([1, 12]);
      expect(line?.summary).toBe('Most reps in your last 2 workouts, from 1 rep to 12 reps.');
    });

    it('draws the longest hold, a weighted hold among them, and a walk’s minutes added up', () => {
      const hold = (
        workoutExecutionId: string,
        date: string,
        seconds: number,
        load: string | null = null,
      ) =>
        liftSet({
          workoutExecutionId,
          date,
          repetitions: null,
          load,
          loadUnit: load === null ? null : 'Kilogram',
          durationSeconds: seconds,
          loggedAs: 'Seconds',
        });
      const holds = liftLine(
        sets([
          hold('b', '2026-12-10', 60, '10.000'),
          hold('b', '2026-12-10', 50),
          hold('a', '2026-12-03', 45),
        ]),
        TODAY,
        'en-US',
      );
      expect(holds).toMatchObject({ measure: 'hold', label: 'Longest hold', values: [45, 60] });
      expect(holds?.summary).toBe('Longest hold in your last 2 workouts, from 45 s to 1 min.');

      const walk = (workoutExecutionId: string, date: string, seconds: number) =>
        liftSet({
          workoutExecutionId,
          date,
          repetitions: null,
          load: null,
          loadUnit: null,
          durationSeconds: seconds,
          loggedAs: 'Minutes',
        });
      const walks = liftLine(
        sets([
          walk('b', '2026-12-10', 900),
          walk('b', '2026-12-10', 1200),
          walk('a', '2026-12-03', 1500),
        ]),
        TODAY,
        'en-US',
      );
      expect(walks).toMatchObject({ measure: 'minutes', label: 'Minutes', values: [1500, 2100] });
      expect(walks?.summary).toBe('Minutes in your last 2 workouts, from 25 min to 35 min.');
    });

    it('draws one unit, the newest weighted set’s: pounds stay in the list and draw nothing', () => {
      const line = liftLine(
        sets([
          liftSet({
            workoutExecutionId: 'c',
            date: '2026-12-10',
            load: '135.000',
            loadUnit: 'Pound',
          }),
          liftSet({ workoutExecutionId: 'b', date: '2026-12-07', load: '65.000' }),
          liftSet({ workoutExecutionId: 'a', date: '2026-12-03', load: '60.000' }),
        ]),
        TODAY,
        'en-US',
      );
      expect(line).toBeNull();
      const kilograms = liftLine(
        sets([
          liftSet({ workoutExecutionId: 'c', date: '2026-12-10', load: '65.000' }),
          liftSet({
            workoutExecutionId: 'b',
            date: '2026-12-07',
            load: '135.000',
            loadUnit: 'Pound',
          }),
          liftSet({ workoutExecutionId: 'a', date: '2026-12-03', load: '60.000' }),
        ]),
        TODAY,
        'en-US',
      );
      expect(kilograms?.values).toEqual([60, 65]);
      expect(kilograms?.span).toBe('Your last 2 workouts · Thu 3 Dec to Thu 10 Dec');
    });

    it('draws nothing below two workouts holding a value', () => {
      expect(liftLine([], TODAY, 'en-US')).toBeNull();
      expect(
        liftLine(
          sets(benchWeeks().filter((set) => set.workoutExecutionId === 'w-5')),
          TODAY,
          'en-US',
        ),
      ).toBeNull();
    });

    it('says each measure and its values in words', () => {
      expect(
        (['estimate', 'heaviest', 'reps', 'hold', 'minutes'] as const).map(measureLabel),
      ).toEqual(['Estimated max', 'Heaviest weight', 'Most reps', 'Longest hold', 'Minutes']);
      expect(measureWords('estimate', 77.6, 'Pound', 'en-US')).toBe('78 lb');
      expect(measureWords('heaviest', 62.5, 'Kilogram', 'en-US')).toBe('62.5 kg');
      expect(measureWords('reps', 1, null, 'en-US')).toBe('1 rep');
      expect(measureWords('hold', 90, null, 'en-US')).toBe('1 min 30 s');
      expect(measureWords('minutes', 4200, null, 'en-US')).toBe('1 h 10 min');
    });
  });
});
