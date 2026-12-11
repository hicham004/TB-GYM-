import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dayFactsOf, trainingCard } from '../core/client-day/client-day.models';
import { keptDayOf, type KeptDay, type PlateRest } from '../core/client-day/client-day.store';
import { day, upcoming } from '../../testing/today-fixtures';
import { keptDay } from '../../testing/client-dock-fakes';
import { settle } from '../../testing/dom';
import {
  ARC_LENGTH,
  dayRimWordOf,
  dinnerDay,
  type PlateArrival,
  plateDayName,
  plateForm,
  PLATE_MOVES,
  plateMoveOf,
  plateOf,
  type PlateView,
  REST_RING,
  RIM_WORDS,
  rimFits,
  rimLength,
  TodayPlate,
} from './today-plate';

/** One row of §5 M0's table ("Its looks"): a kept day, then the plate on Today and on another page. */
interface Row {
  readonly day: string;
  readonly kept: KeptDay | null;
  readonly today: Partial<PlateView>;
  readonly elsewhere: Partial<PlateView>;
}

const TO_TODAY = { link: '/', sessionId: null } as const;

const ROWS: readonly Row[] = [
  {
    day: 'not known yet, or the day could not be read',
    kept: null,
    today: { look: 'bare', word: null, arc: null, name: 'Today', ...TO_TODAY, current: true },
    elsewhere: { look: 'bare', word: null, name: 'Today', ...TO_TODAY, current: false },
  },
  {
    day: 'a session due',
    kept: keptDay(),
    today: {
      look: 'start',
      word: 'start',
      arc: null,
      name: 'Start workout: Upper A',
      link: '/training/today',
      sessionId: 'session-b',
      current: false,
    },
    elsewhere: {
      look: 'today',
      word: 'today',
      arc: null,
      name: 'Today: Upper A is due',
      ...TO_TODAY,
      current: false,
    },
  },
  {
    day: 'a workout begun with sets logged (today’s or an earlier day’s)',
    kept: keptDay({ kind: 'in-progress', setsLogged: 6 }),
    today: {
      look: 'continue',
      word: 'continue',
      arc: { logged: 6, sets: 14 },
      name: 'Continue workout: Upper A, 6 of 14 sets logged',
      link: '/training/today',
      sessionId: 'session-b',
      current: false,
    },
    elsewhere: {
      look: 'today',
      word: 'today',
      arc: { logged: 6, sets: 14 },
      name: 'Today: Upper A, in progress',
      ...TO_TODAY,
      current: false,
    },
  },
  {
    day: 'a workout begun with its one set logged',
    kept: keptDay({ kind: 'in-progress', setsLogged: 1, sets: 1 }),
    today: { look: 'continue', name: 'Continue workout: Upper A, 1 of 1 set logged' },
    elsewhere: { look: 'today', arc: { logged: 1, sets: 1 } },
  },
  {
    day: 'a workout begun before its first set',
    kept: keptDay({ kind: 'in-progress', setsLogged: 0 }),
    today: { look: 'continue', arc: null, name: 'Continue workout: Upper A' },
    elsewhere: { look: 'today', arc: null, name: 'Today: Upper A, in progress' },
  },
  {
    day: 'a workout of one’s own still named “Workout”',
    kept: keptDay({ kind: 'own-in-progress', sessionId: 'own-1', name: 'Workout', setsLogged: 3 }),
    today: {
      look: 'continue',
      word: 'continue',
      arc: null,
      name: 'Continue your workout',
      link: '/training/today',
      sessionId: 'own-1',
    },
    elsewhere: { look: 'today', arc: null, name: 'Today: Workout, in progress', ...TO_TODAY },
  },
  {
    day: 'a workout of one’s own, named',
    kept: keptDay({ kind: 'own-in-progress', sessionId: 'own-1', name: 'Push day', setsLogged: 3 }),
    today: { look: 'continue', arc: null, name: 'Continue workout: Push day' },
    elsewhere: { look: 'today', arc: null },
  },
  {
    day: 'every session of today done',
    kept: keptDay({ kind: 'completed', setsLogged: 14, markedDone: true }),
    today: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY, current: true },
    elsewhere: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY },
  },
  {
    day: 'no session today and a workout of one’s own finished',
    kept: keptDay({ kind: 'nothing-assigned', sessionId: null, name: null, markedDone: true }),
    today: { look: 'done', current: true },
    elsewhere: { look: 'done', current: false },
  },
  {
    day: 'a rest day with a workout of one’s own finished',
    kept: keptDay({ kind: 'rest-day', sessionId: null, name: null, markedDone: true }),
    today: { look: 'done' },
    elsewhere: { look: 'done' },
  },
  {
    // The trainee fix plan's CX14b (the owner's Q4 (a)): START on Today opens the session's page, never starting it.
    day: 'TB Gym’s starter, a session due or still here',
    kept: keptDay({ kind: 'starter-due', sessionId: 'starter-a', name: 'Day A', sets: 0 }),
    today: {
      look: 'start',
      word: 'start',
      arc: null,
      name: 'Start workout: Day A',
      link: '/training/house-sessions/starter-a',
      sessionId: null,
      exercise: null,
      current: false,
    },
    elsewhere: {
      look: 'today',
      word: 'today',
      arc: null,
      name: 'Today: Day A is due',
      ...TO_TODAY,
      current: false,
    },
  },
  {
    day: 'TB Gym’s starter, a session finished today',
    kept: keptDay({ kind: 'starter-done', sessionId: 'starter-a', name: 'Day A', sets: 0 }),
    today: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY, current: true },
    elsewhere: { look: 'done', word: null, name: 'Today: workout done', ...TO_TODAY },
  },
  {
    day: 'a starter’s day with nothing due and a workout of one’s own finished',
    kept: keptDay({
      kind: 'starter-rest',
      sessionId: 'starter-b',
      name: 'Day B',
      markedDone: true,
    }),
    today: { look: 'done', current: true },
    elsewhere: { look: 'done', current: false },
  },
  {
    // A program's session still here changes the rest day's words, never its plate (CX14b, L88).
    day: 'a program’s rest day with a session of this week still here',
    kept: keptDayOf(
      trainingCard(
        day(),
        upcoming({ stillHere: { sessionId: 'lower-b', date: '2026-09-17', name: 'Lower B' } }),
        false,
      ),
      '2026-09-20',
      false,
    ),
    today: { look: 'quiet', word: null, name: 'Today', ...TO_TODAY, current: true },
    elsewhere: { look: 'quiet', word: 'today', name: 'Today', ...TO_TODAY, current: false },
  },
  ...(
    [
      'rest-day',
      'week-not-shared',
      'between-programs',
      'nothing-assigned',
      'hidden',
      'access-closed',
      'starter-rest',
      'a kind a later row adds',
    ] as const
  ).map((kind): Row => ({
    day: `the quiet plate: ${kind}`,
    kept: keptDay({ kind: kind as KeptDay['kind'], sessionId: null, name: null }),
    today: { look: 'quiet', word: null, name: 'Today', ...TO_TODAY, current: true },
    elsewhere: { look: 'quiet', word: 'today', name: 'Today', ...TO_TODAY, current: false },
  })),
  {
    // The trainee fix plan's CX14c (the owner's Q4 (a)): a trainee's day with nothing due names the next session's day.
    day: 'a trainee’s day with nothing due and the next session three days on',
    kept: keptDay({
      kind: 'starter-rest',
      sessionId: 'starter-b',
      name: 'Day B',
      nextOn: '2026-09-23',
    }),
    today: {
      look: 'next',
      word: 'wed',
      arc: null,
      name: 'Wednesday: your next session',
      ...TO_TODAY,
      current: true,
      day: '2026-09-23',
    },
    elsewhere: {
      look: 'next',
      word: 'wed',
      arc: null,
      name: 'Wednesday: your next session',
      ...TO_TODAY,
      current: false,
      day: '2026-09-23',
    },
  },
  {
    // CX14c: on the day the week is done, the finished plate is the week's.
    day: 'the day a trainee’s week is done',
    kept: keptDay({
      kind: 'starter-done',
      sessionId: 'starter-b',
      name: 'Day B',
      sets: 0,
      weekDoneToday: true,
    }),
    today: {
      look: 'week',
      word: null,
      arc: null,
      name: 'Today: week done',
      ...TO_TODAY,
      current: true,
    },
    elsewhere: { look: 'week', word: null, name: 'Today: week done', ...TO_TODAY, current: false },
  },
  {
    day: 'Training closed, with today marked done all the same',
    kept: keptDay({ kind: 'access-closed', sessionId: null, name: null, markedDone: true }),
    today: { look: 'quiet' },
    elsewhere: { look: 'quiet' },
  },
];

describe('plateOf: the plate’s look, word, name, address and current page (UI plan R7.2b, §5 M0)', () => {
  for (const row of ROWS) {
    it(`${row.day}: on Today`, () => {
      expect(plateOf(row.kept, true)).toMatchObject(row.today);
    });
    it(`${row.day}: on another page`, () => {
      expect(plateOf(row.kept, false)).toMatchObject(row.elsewhere);
    });
  }

  it('leads to Today from every page but Today, whatever the day', () => {
    for (const row of ROWS) {
      expect(plateOf(row.kept, false)).toMatchObject(TO_TODAY);
      expect(plateOf(row.kept, false).current).toBe(false);
    }
  });

  it('opens the workout, or a starter session’s page, only on Today, and then marks no place', () => {
    for (const row of ROWS) {
      const view = plateOf(row.kept, true);
      if (view.link !== '/') expect(view.current).toBe(false);
      else expect(view.current).toBe(true);
    }
  });

  // The trainee fix plan's CX20b5 (L210): a program's workout left open when its plan stopped is a workout begun.
  it('reads a workout that can only be finished as a workout begun: CONTINUE, its arc, its name, and it opens it', () => {
    const leftOpen = {
      sessionId: 'session-d',
      mesocycleId: 'block-1',
      workoutExecutionId: 'run-d',
      name: 'Day B',
      coachNotes: null,
      status: 'InProgress',
      startedAtUtc: '2026-09-18T07:00:00.000Z',
      exercises: [
        { sets: [{ isCompleted: true }, { isCompleted: true }, { isCompleted: false }] },
        { sets: [{ isCompleted: false }] },
      ],
      notes: [],
      executionVersion: 4,
    } as never;
    const closed = upcoming({
      todayCoverage: { activeBlock: null, nextBlockStartDate: null },
      unfinishedWorkouts: [
        {
          date: '2026-09-18',
          workout: leftOpen,
          hasMoreNotes: false,
          finishOnly: true,
          programName: 'Strength Base 1',
        },
      ],
    });
    const kept = keptDayOf(trainingCard(day(), closed, false), '2026-09-20', false);
    expect(kept).toMatchObject({
      kind: 'in-progress',
      sessionId: 'session-d',
      setsLogged: 2,
      sets: 4,
    });
    expect(plateOf(kept, true)).toMatchObject({
      look: 'continue',
      word: 'continue',
      arc: { logged: 2, sets: 4 },
      name: 'Continue workout: Day B, 2 of 4 sets logged',
      link: '/training/today',
      sessionId: 'session-d',
      current: false,
    });
    expect(plateOf(kept, false)).toMatchObject({
      look: 'today',
      word: 'today',
      arc: { logged: 2, sets: 4 },
      name: 'Today: Day B, in progress',
      ...TO_TODAY,
    });
  });
});

/** A house day `days` after another, counted at UTC noon. */
const after = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The trainee fix plan's CX14c (the owner's Q4 (a)): the next session's day, and the week done. */
describe('the plate’s day letters and the week’s ring (CX14c)', () => {
  const NEXT_KINDS = ['starter-rest', 'rest-day', 'between-programs'] as const;

  it('names the next session’s weekday on each quiet kind of a trainee’s day, one to six days ahead, and never at seven', () => {
    // Sun 20 Sep 2026: Mon 21 is one day ahead, Sat 26 six.
    const words = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const names = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    for (const kind of NEXT_KINDS) {
      for (let ahead = 1; ahead <= 6; ahead++) {
        const kept = keptDay({
          kind,
          sessionId: null,
          name: null,
          nextOn: after('2026-09-20', ahead),
        });
        for (const onToday of [true, false]) {
          expect(plateOf(kept, onToday), `${kind} +${ahead}`).toMatchObject({
            look: 'next',
            word: words[ahead - 1],
            name: `${names[ahead - 1]}: your next session`,
            link: '/',
            current: onToday,
          });
        }
      }
      for (const ahead of [7, 8, 0, -1]) {
        const kept = keptDay({
          kind,
          sessionId: null,
          name: null,
          nextOn: after('2026-09-20', ahead),
        });
        expect(plateOf(kept, true).look, `${kind} +${ahead}`).toBe('quiet');
        expect(plateOf(kept, false)).toMatchObject({ look: 'quiet', word: 'today', day: null });
      }
    }
  });

  it('keeps the quiet plate without the day read’s week, for a program’s session still here, a logger and every other kind', () => {
    // A coach's client: their day read carries no `week`, so nothing is kept to name, whatever comes next.
    const later = upcoming({
      nextSession: { sessionId: 'lower-b', date: '2026-09-22', name: 'Lower B' },
    });
    const client = keptDayOf(
      trainingCard(day(), later, false),
      '2026-09-20',
      false,
      dayFactsOf(day(), later),
    );
    expect(plateOf(client, false)).toMatchObject({ look: 'quiet', word: 'today' });
    // A trainee's rest day with a session of this week still here: that session is the day's, not the next one.
    const trainee = {
      ...day(),
      week: { trainedToday: 0, trainedBeforeToday: false, weekDoneOn: null },
    };
    const stillHere = upcoming({
      nextSession: { sessionId: 'lower-b', date: '2026-09-22', name: 'Lower B' },
      stillHere: { sessionId: 'upper-b', date: '2026-09-17', name: 'Upper B' },
    });
    const kept = keptDayOf(
      trainingCard(trainee, stillHere, false),
      '2026-09-20',
      false,
      dayFactsOf(trainee, stillHere),
    );
    expect(kept.kind).toBe('rest-day');
    expect(plateOf(kept, true).look).toBe('quiet');
    // The same trainee once nothing is still here: the next session's letters.
    expect(
      plateOf(
        keptDayOf(
          trainingCard(trainee, later, false),
          '2026-09-20',
          false,
          dayFactsOf(trainee, later),
        ),
        true,
      ),
    ).toMatchObject({ look: 'next', word: 'tue', day: '2026-09-22' });
    // A logger's start card (nothing planned) and the other quiet kinds never name a day.
    for (const kind of [
      'nothing-assigned',
      'week-not-shared',
      'hidden',
      'access-closed',
    ] as const) {
      const other = keptDay({ kind, sessionId: null, name: null, nextOn: '2026-09-22' });
      expect(plateOf(other, true).look, kind).toBe('quiet');
    }
    // A day marked done stays the finished plate.
    expect(
      plateOf(keptDay({ kind: 'starter-rest', markedDone: true, nextOn: '2026-09-22' }), true).look,
    ).toBe('done');
  });

  it('draws the finished plate as the week’s only on the day the week is done, on Today and off it', () => {
    const finished = [
      keptDay({ kind: 'completed', weekDoneToday: true }),
      keptDay({ kind: 'starter-done', weekDoneToday: true }),
      // A logger whose workout of their own reached their days a week.
      keptDay({ kind: 'nothing-assigned', markedDone: true, weekDoneToday: true }),
      keptDay({ kind: 'rest-day', markedDone: true, weekDoneToday: true }),
    ];
    for (const kept of finished) {
      for (const onToday of [true, false]) {
        expect(plateOf(kept, onToday), kept.kind).toMatchObject({
          look: 'week',
          word: null,
          name: 'Today: week done',
          link: '/',
          current: onToday,
        });
      }
      // The next day the plate is the day's again.
      expect(plateOf({ ...kept, weekDoneToday: false }, true).look).toBe('done');
    }
    // Only the finished plate: a session due or a workout begun keeps its look, and a rest still comes first.
    expect(plateOf(keptDay({ weekDoneToday: true }), true).look).toBe('start');
    expect(plateOf(keptDay({ kind: 'in-progress', weekDoneToday: true }), false).look).toBe(
      'today',
    );
    expect(
      plateOf(keptDay({ kind: 'completed', weekDoneToday: true }), false, {
        endsAt: 0,
        total: 90,
        sessionId: 'own-1',
        name: 'Workout',
        exercise: null,
        own: true,
      }).look,
    ).toBe('resting');
  });

  it('works the weekday out from the date itself, never the device’s clock, at a time zone’s edge', () => {
    // A device far west (UTC−11) and far east (UTC+14) of the date's own day: local midnight is the day before or
    // after there, so a weekday read from a local date would be a day off. Thu 10 Dec 2026, at UTC noon, is a Thursday
    // in both.
    for (const offsetMinutes of [660, -840]) {
      const shift = -offsetMinutes * 60_000;
      const zone = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(offsetMinutes);
      const weekday = vi.spyOn(Date.prototype, 'getDay').mockImplementation(function (this: Date) {
        return new Date(this.getTime() + shift).getUTCDay();
      });
      try {
        expect(dayRimWordOf('2026-12-10'), String(offsetMinutes)).toBe('thu');
        expect(plateDayName('2026-12-10', 'en-US')).toBe('Thursday');
        expect(plateDayName('2026-12-10', 'en-US', true)).toBe('Thu');
        expect(
          plateOf(
            keptDay({ kind: 'starter-rest', localDate: '2026-12-08', nextOn: '2026-12-10' }),
            true,
          ),
        ).toMatchObject({ look: 'next', word: 'thu', name: 'Thursday: your next session' });
      } finally {
        zone.mockRestore();
        weekday.mockRestore();
      }
    }
    // Across a year's end and Beirut's March clock change (Sun 29 Mar 2026 begins at 01:00).
    expect(
      plateOf(keptDay({ kind: 'rest-day', localDate: '2026-12-31', nextOn: '2027-01-01' }), true),
    ).toMatchObject({ look: 'next', word: 'fri' });
    expect(
      plateOf(keptDay({ kind: 'rest-day', localDate: '2026-03-28', nextOn: '2026-03-29' }), true),
    ).toMatchObject({ look: 'next', word: 'sun' });
    expect(dayRimWordOf('not a day')).toBeNull();
  });
});

/** The trainee fix plan's CX18 (the owner's Q4 (a)): the dinner face on a rest day after a workout earlier this week. */
describe('the dinner face (CX18)', () => {
  const DINNER_KINDS = [
    'starter-rest',
    'rest-day',
    'between-programs',
    'nothing-assigned',
  ] as const;
  /** A trainee's rest day after a workout on an earlier day of this house week. */
  const rest = (overrides: Partial<KeptDay> = {}) =>
    keptDay({
      kind: 'starter-rest',
      sessionId: null,
      name: null,
      trainedBefore: true,
      ...overrides,
    });

  it('shows on each quiet kind of a trainee’s day after a workout earlier this week, a logger’s included, for a dock with Food', () => {
    for (const kind of DINNER_KINDS) {
      const kept = rest({ kind });
      expect(dinnerDay(kept), kind).toBe(true);
      expect(plateOf(kept, true, null, 'en-US', true), kind).toEqual({
        look: 'dinner',
        word: 'sahtein',
        arc: null,
        name: 'Sahtein: open Food',
        link: '/food',
        sessionId: null,
        exercise: null,
        current: false,
        day: '2026-09-20',
      });
      expect(plateOf(kept, false, null, 'en-US', true), kind).toEqual({
        look: 'dinner',
        word: 'today',
        arc: null,
        name: 'Today: rest day',
        link: '/',
        sessionId: null,
        exercise: null,
        current: false,
        day: '2026-09-20',
      });
    }
  });

  it('takes the place of the next session’s letters once the week has a workout, and never shows without Food', () => {
    const letters = rest({ nextOn: '2026-09-23' });
    expect(plateOf(letters, true, null, 'en-US', true).look).toBe('dinner');
    // No Food place in the dock (a coach's client's dock, or the places not drawn): the letters or the quiet plate.
    expect(plateOf(letters, true)).toMatchObject({ look: 'next', word: 'wed' });
    expect(plateOf(rest(), true, null, 'en-US', false).look).toBe('quiet');
    // Before the week's first workout the letters stay.
    expect(
      plateOf(rest({ trainedBefore: false, nextOn: '2026-09-23' }), true, null, 'en-US', true),
    ).toMatchObject({ look: 'next', word: 'wed' });
    expect(plateOf(rest({ trainedBefore: false }), true, null, 'en-US', true).look).toBe('quiet');
  });

  it('never shows on a day with something due, begun, open or finished today, on the week’s day, or with a rest counting', () => {
    const food = (kept: KeptDay, onToday = true) => plateOf(kept, onToday, null, 'en-US', true);
    // START on a training day, TODAY elsewhere.
    expect(food(keptDay({ trainedBefore: true })).look).toBe('start');
    expect(food(keptDay({ trainedBefore: true }), false).look).toBe('today');
    expect(
      food(keptDay({ kind: 'starter-due', sessionId: 'day-b', trainedBefore: true })).look,
    ).toBe('start');
    // A workout begun, a program's or one's own.
    expect(food(keptDay({ kind: 'in-progress', setsLogged: 3, trainedBefore: true })).look).toBe(
      'continue',
    );
    expect(food(keptDay({ kind: 'own-in-progress', trainedBefore: true })).look).toBe('continue');
    // Finished today, by a session or a workout of one's own on a rest day: the tick; the week done: the ring.
    expect(food(keptDay({ kind: 'completed', trainedBefore: true })).look).toBe('done');
    expect(food(rest({ kind: 'starter-done' })).look).toBe('done');
    expect(food(rest({ markedDone: true })).look).toBe('done');
    expect(food(rest({ kind: 'rest-day', markedDone: true, weekDoneToday: true })).look).toBe(
      'week',
    );
    // A program's rest day with a session still here: its card asks for that session.
    expect(food(rest({ kind: 'rest-day', stillHere: true })).look).toBe('quiet');
    // A week not shared, Training hidden or closed, a kind a later row adds: the quiet plate.
    for (const kind of ['week-not-shared', 'hidden', 'access-closed', 'a later kind'] as const) {
      expect(food(rest({ kind: kind as KeptDay['kind'] })).look, kind).toBe('quiet');
    }
    // A rest counting comes first.
    const counting: PlateRest = {
      endsAt: Date.now() + 60_000,
      total: 90,
      sessionId: 'own-1',
      name: 'Workout',
      exercise: null,
      own: true,
    };
    expect(plateOf(rest(), true, counting, 'en-US', true).look).toBe('resting');
  });

  it('reads the day’s two reads: a trainee’s rest day after training shows it, a session still here and a coach’s client do not', () => {
    const trainee = {
      ...day(),
      week: { trainedToday: 0, trainedBeforeToday: true, weekDoneOn: null },
    };
    const later = upcoming({
      nextSession: { sessionId: 'lower-b', date: '2026-09-22', name: 'Lower B' },
    });
    const kept = (read: typeof trainee, next: typeof later) =>
      keptDayOf(trainingCard(read, next, false), '2026-09-20', false, dayFactsOf(read, next));
    const restDay = kept(trainee, later);
    expect(restDay).toMatchObject({ kind: 'rest-day', trainedBefore: true, stillHere: false });
    expect(plateOf(restDay, true, null, 'en-US', true).look).toBe('dinner');
    // A session of this week still here: the card asks for it, so the plate stays quiet.
    const stillHere = upcoming({
      nextSession: { sessionId: 'lower-b', date: '2026-09-22', name: 'Lower B' },
      stillHere: { sessionId: 'upper-b', date: '2026-09-17', name: 'Upper B' },
    });
    const asked = kept(trainee, stillHere);
    expect(asked.stillHere).toBe(true);
    expect(plateOf(asked, true, null, 'en-US', true).look).toBe('quiet');
    // A coach's client: the day read carries no week, so nothing says they trained this week.
    const client = keptDayOf(
      trainingCard(day(), later, false),
      '2026-09-20',
      false,
      dayFactsOf(day(), later),
    );
    expect(client.trainedBefore).toBe(false);
    expect(plateOf(client, true, null, 'en-US', true).look).toBe('quiet');
  });
});

describe('the rim’s word (§5 M0, "The plate")', () => {
  it('measures START, TODAY and CONTINUE by the face’s advances, and all three fit', () => {
    expect(rimLength('Start')).toBe(47.6);
    expect(rimLength('Today')).toBe(49.5);
    expect(rimLength('Continue')).toBe(77.4);
    expect(['Start', 'Today', 'Continue'].every(rimFits)).toBe(true);
  });

  it('does not fit a longer word, nor one holding a character outside A to Z', () => {
    expect(rimFits('Fortsetzen')).toBe(false);
    expect(rimFits('Weiter')).toBe(true);
    expect(rimFits('Début')).toBe(false);
    expect(rimFits('Go on')).toBe(false);
    expect(rimFits('ابدأ')).toBe(false);
    expect(rimFits('')).toBe(false);
  });

  it('measures the seven day words, MON the longest, and all eleven of the build’s words fit (CX14c, CX18)', () => {
    const words = Object.values(RIM_WORDS);
    expect(words).toHaveLength(11);
    expect(words.slice(3, 10)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(rimLength('Mon')).toBe(32.6);
    expect(Math.max(...words.slice(3, 10).map((word) => rimLength(word)!))).toBe(32.6);
    expect(plateForm(words)).toBe('round');
    // One day word in Arabic draws every look flat, as any word that does not fit does.
    expect(plateForm(words.map((word) => (word === 'Thu' ? 'الخميس' : word)))).toBe('flat');
  });

  it('measures the dinner face’s SAHTEIN, the longest after CONTINUE, and fits it; in Arabic every look is flat (CX18)', () => {
    expect(RIM_WORDS.sahtein).toBe('Sahtein');
    expect(rimLength('Sahtein')).toBe(66.4);
    expect(rimFits('Sahtein')).toBe(true);
    const words = Object.values(RIM_WORDS);
    expect(plateForm(words.map((word) => (word === 'Sahtein' ? 'صحتين' : word)))).toBe('flat');
  });

  it('is round with the build’s words, and flat for every look when one of them does not fit', () => {
    expect(plateForm([RIM_WORDS.start, RIM_WORDS.today, RIM_WORDS.continue])).toBe('round');
    expect(plateForm(['Start', 'Aujourd’hui', 'Continue'])).toBe('flat');
    expect(plateForm(['Los', 'Heute', 'Weiter'])).toBe('round');
    expect(plateForm(['Commencer', 'Today', 'Continue'])).toBe('flat');
  });
});

describe('TodayPlate', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function render(view: PlateView, flatOnly = false) {
    await TestBed.configureTestingModule({
      imports: [TodayPlate],
      providers: [provideRouter([{ path: '**', children: [] }])],
    }).compileComponents();
    const fixture = TestBed.createComponent(TodayPlate);
    fixture.componentRef.setInput('plate', view);
    fixture.componentRef.setInput('flatOnly', flatOnly);
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const link = () => host.querySelector<HTMLAnchorElement>('a.plate')!;
    const set = async (next: PlateView) => {
      fixture.componentRef.setInput('plate', next);
      await settle(fixture);
    };
    return { fixture, host, link, set };
  }

  it('is one link, named in full, its picture and flat label hidden from screen readers', async () => {
    const { host, link } = await render(plateOf(keptDay(), true));

    expect(host.querySelectorAll('a')).toHaveLength(1);
    expect(link().getAttribute('aria-label')).toBe('Start workout: Upper A');
    expect(link().getAttribute('href')).toBe('/training/today?sessionId=session-b');
    expect(link().getAttribute('aria-current')).toBeNull();
    expect(link().getAttribute('aria-live')).toBeNull();
    for (const svg of host.querySelectorAll('svg')) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
    expect(host.querySelector('.flat .label')?.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('Start');
  });

  it('draws START as one picture: disc, fine rings, hub and the word on a path, its last letter apart', async () => {
    const { host, link } = await render(plateOf(keptDay(), true));

    expect(link().classList).toContain('accent');
    const svg = host.querySelector('.round svg')!;
    expect(svg.getAttribute('viewBox')).toBe('0 0 88 88');
    expect(svg.querySelector('circle.p-disc')?.getAttribute('r')).toBe('44');
    expect(
      [...svg.querySelectorAll('circle.p-fine')].map((ring) => ring.getAttribute('r')),
    ).toEqual(['39.5', '13']);
    expect(svg.querySelector('circle.p-hub')?.getAttribute('r')).toBe('9');
    const path = svg.querySelector('defs path')!;
    expect(path.getAttribute('d')).toBe('M 14 44 A 30 30 0 0 1 74 44');
    const textPath = svg.querySelector('text.p-word textPath')!;
    expect(textPath.getAttribute('href')).toBe(`#${path.id}`);
    expect(textPath.getAttribute('startOffset')).toBe('50%');
    expect(textPath.textContent).toBe('Start');
    expect(textPath.querySelector('tspan')?.textContent).toBe('t');
    expect(svg.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('draws the sets logged as an arc from the top on its track, where the rim’s hairline was', async () => {
    const { host } = await render(plateOf(keptDay({ kind: 'in-progress', setsLogged: 6 }), true));

    const arc = host.querySelector('circle.p-arc')!;
    expect(arc.getAttribute('r')).toBe('40.5');
    expect(arc.getAttribute('transform')).toBe('rotate(-90 44 44)');
    const [dash, gap] = arc.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(dash).toBeCloseTo((ARC_LENGTH * 6) / 14, 3);
    expect(gap).toBe(ARC_LENGTH);
    expect(host.querySelector('circle.p-track')).not.toBeNull();
    expect(
      [...host.querySelectorAll('circle.p-fine')].map((ring) => ring.getAttribute('r')),
    ).toEqual(['13']);
    expect(host.querySelector('textPath')?.textContent).toBe('Continue');
  });

  it('draws the finished, the quiet and the bare plate on the night disc, with nothing in the accent but the tick', async () => {
    const done = await render(plateOf(keptDay({ kind: 'completed' }), false));
    expect(done.link().classList).not.toContain('accent');
    expect(done.host.querySelector('circle.p-done')?.getAttribute('r')).toBe('41');
    expect(done.host.querySelector('path.p-tick')?.getAttribute('d')).toBe(
      'M29 45.5l10.5 10.5L60 34',
    );
    expect(done.host.querySelector('text')).toBeNull();
    expect(done.host.querySelector('.flat .label')?.textContent?.trim()).toBe('Done');
    TestBed.resetTestingModule();

    const quiet = keptDay({ kind: 'rest-day', sessionId: null, name: null });
    const onToday = await render(plateOf(quiet, true));
    expect(onToday.host.querySelector('circle.p-quiet')?.getAttribute('r')).toBe('42');
    expect(onToday.host.querySelector('circle.p-ring')?.getAttribute('r')).toBe('9');
    expect(onToday.host.querySelector('text')).toBeNull();
    expect(onToday.link().getAttribute('aria-current')).toBe('page');
    TestBed.resetTestingModule();

    const elsewhere = await render(plateOf(quiet, false));
    expect(elsewhere.host.querySelector('text.p-word.p-mute textPath')?.textContent).toBe('Today');
    expect(elsewhere.link().getAttribute('aria-current')).toBeNull();
    TestBed.resetTestingModule();

    const bare = await render(plateOf(null, false));
    expect(bare.host.querySelectorAll('.round circle')).toHaveLength(1);
    expect(bare.host.querySelector('circle.p-bare')?.getAttribute('r')).toBe('42');
    expect(bare.host.querySelector('text, .p-disc, .acc-line')).toBeNull();
    expect(bare.host.querySelector('.flat .label')?.textContent?.trim()).toBe('Today');
  });

  it('draws the next session’s day on the quiet plate’s disc with a solid rim, its weekday in full white (CX14c)', async () => {
    const kept = keptDay({
      kind: 'starter-rest',
      sessionId: null,
      name: null,
      nextOn: '2026-09-24',
    });
    const { host, link } = await render(plateOf(kept, true));
    expect(link().classList).not.toContain('accent');
    expect(link().getAttribute('aria-label')).toBe('Thursday: your next session');
    expect(link().getAttribute('aria-current')).toBe('page');
    expect(link().getAttribute('href')).toBe('/');
    const rim = host.querySelector('circle.p-next')!;
    expect(rim.getAttribute('r')).toBe('42');
    expect(host.querySelector('circle.p-quiet')).toBeNull();
    expect(host.querySelector('circle.p-ring')?.getAttribute('r')).toBe('9');
    const word = host.querySelector('text.p-word')!;
    expect(word.classList).toContain('p-day');
    expect(word.classList).not.toContain('p-mute');
    expect(word.querySelector('textPath')?.textContent).toBe('Thu');
    expect(word.querySelector('tspan')?.textContent).toBe('u');
    // Flat: the quiet drawing with a solid ring, labelled with the day's short name.
    const flatRing = host.querySelector('.flat .drawing circle')!;
    expect(flatRing.getAttribute('stroke-dasharray')).toBeNull();
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('Thu');
    expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  it('draws the week done as the night disc and the tick inside a full accent ring to the plate’s edge (CX14c)', async () => {
    const { host, link } = await render(
      plateOf(keptDay({ kind: 'completed', weekDoneToday: true }), false),
    );
    expect(link().classList).not.toContain('accent');
    expect(link().getAttribute('aria-label')).toBe('Today: week done');
    expect(host.querySelector('circle.p-night')?.getAttribute('r')).toBe('44');
    const ring = host.querySelector('circle.p-week')!;
    expect(ring.getAttribute('r')).toBe('39');
    expect(ring.getAttribute('transform')).toBe('rotate(-90 44 44)');
    expect(host.querySelector('circle.p-done')).toBeNull();
    expect(host.querySelector('path.p-tick')?.getAttribute('d')).toBe('M29 45.5l10.5 10.5L60 34');
    expect(host.querySelector('text')).toBeNull();
    // Flat: the done drawing with its ring 3.2 wide, labelled Done.
    expect(host.querySelector('.flat .drawing circle')?.getAttribute('stroke-width')).toBe('3.2');
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('Done');
  });

  it('draws the dinner face: a cream plate with a night rim, a well and three foods, SAHTEIN on Today opening Food (CX18)', async () => {
    const kept = keptDay({
      kind: 'starter-rest',
      sessionId: null,
      name: null,
      trainedBefore: true,
    });
    const { host, link } = await render(plateOf(kept, true, null, 'en-US', true));
    expect(link().getAttribute('data-look')).toBe('dinner');
    expect(link().classList).not.toContain('accent');
    expect(link().getAttribute('aria-label')).toBe('Sahtein: open Food');
    expect(link().getAttribute('href')).toBe('/food');
    expect(link().getAttribute('aria-current')).toBeNull();
    expect(host.querySelector('circle.p-face')?.getAttribute('r')).toBe('43');
    expect(host.querySelector('circle.p-well')?.getAttribute('r')).toBe('24');
    expect(host.querySelectorAll('.p-food.p-greens')).toHaveLength(1);
    expect(host.querySelectorAll('.p-food.p-protein')).toHaveLength(1);
    expect(host.querySelectorAll('.p-food.p-rice')).toHaveLength(1);
    // No accent disc, hub, night disc or dashes.
    expect(host.querySelector('.p-disc, .p-hub, .p-night, .p-quiet, .p-next')).toBeNull();
    const word = host.querySelector('text.p-word')!;
    expect(word.classList).toContain('p-dish');
    expect(word.classList).not.toContain('p-mute');
    expect(word.querySelector('textPath')?.textContent).toBe('Sahtein');
    expect(word.querySelector('tspan')?.textContent).toBe('n');
    // Flat: a small dinner plate, its ring, the well and two food marks, as an ordinary place labelled Sahtein.
    const drawing = host.querySelector('.flat .drawing')!;
    expect(drawing.querySelectorAll('circle')).toHaveLength(3);
    expect(drawing.querySelectorAll('path.acc-fill')).toHaveLength(1);
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('Sahtein');
    // Colours only through the stylesheet's tokens.
    expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(host.innerHTML).not.toMatch(/tb-brand\b/);
  });

  it('reads TODAY on the dinner face on another page, leading to Today, labelled Today flat (CX18)', async () => {
    const kept = keptDay({ kind: 'rest-day', sessionId: null, name: null, trainedBefore: true });
    const { host, link } = await render(plateOf(kept, false, null, 'en-US', true));
    expect(link().getAttribute('aria-label')).toBe('Today: rest day');
    expect(link().getAttribute('href')).toBe('/');
    expect(link().getAttribute('aria-current')).toBeNull();
    expect(host.querySelector('circle.p-face')).not.toBeNull();
    expect(host.querySelector('text.p-word.p-dish textPath')?.textContent).toBe('Today');
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('Today');
  });

  it('is drawn flat for every look where the build’s words do not fit the rim', async () => {
    const { host } = await render(plateOf(keptDay(), true), true);
    expect(host.classList).toContain('flat-only');
  });

  it('holds its look, name and address while pressed, and takes the new one when released', async () => {
    const { link, set } = await render(plateOf(keptDay(), true));

    link().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await set(plateOf(null, true));
    expect(link().getAttribute('data-look')).toBe('start');
    expect(link().getAttribute('aria-label')).toBe('Start workout: Upper A');
    expect(link().getAttribute('href')).toBe('/training/today?sessionId=session-b');

    document.dispatchEvent(new Event('pointerup'));
    await set(plateOf(null, true));
    expect(link().getAttribute('data-look')).toBe('bare');
    expect(link().getAttribute('href')).toBe('/');
  });

  it('holds its look, name and address while it holds focus, and takes the new one when it leaves', async () => {
    const { link, set, fixture } = await render(plateOf(keptDay(), false));

    link().focus();
    await set(plateOf(keptDay({ kind: 'in-progress', setsLogged: 2 }), false));
    expect(link().getAttribute('aria-label')).toBe('Today: Upper A is due');
    expect(link().querySelector('.p-arc')).toBeNull();

    link().blur();
    await settle(fixture);
    expect(link().getAttribute('aria-label')).toBe('Today: Upper A, in progress');
    expect(link().querySelector('.p-arc')).not.toBeNull();
  });

  it('draws a look that arrives over the bare plate still: no move, no style', async () => {
    const { host, set } = await render(plateOf(null, false));
    await set(plateOf(keptDay({ kind: 'completed' }), false));
    expect(host.querySelector('[class*="tb-"], [class*="m-"], [style]')).toBeNull();
    expect(host.querySelector('animate, animateTransform, animateMotion')).toBeNull();
  });
});

/** UI plan R7.2c, §5 M0 "Motion": the press, a change of look, and the arrival after the player. */
describe('TodayPlate, its moves', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem('tb-motion-off');
  });

  async function render(view: PlateView, arrival: PlateArrival | null = null) {
    await TestBed.configureTestingModule({
      imports: [TodayPlate],
      providers: [provideRouter([{ path: '**', children: [] }])],
    }).compileComponents();
    const fixture = TestBed.createComponent(TodayPlate);
    fixture.componentRef.setInput('plate', view);
    fixture.componentRef.setInput('arrival', arrival);
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const group = () => host.querySelector<SVGGElement>('.round g.turn')!;
    const flat = () => host.querySelector<HTMLElement>('.flat')!;
    const move = (element: Element = group()) =>
      [...element.classList].find((name) => name.startsWith('m-'))?.slice(2) ?? 'still';
    const set = async (next: PlateView, nextArrival: PlateArrival | null = null) => {
      fixture.componentRef.setInput('plate', next);
      fixture.componentRef.setInput('arrival', nextArrival);
      await settle(fixture);
    };
    return { fixture, host, group, flat, move, set };
  }

  it('takes still over nothing or the bare plate unless the dock names the arrival, and fades a change', () => {
    expect(plateMoveOf(null, null)).toBe('still');
    expect(plateMoveOf('bare', null)).toBe('still');
    expect(plateMoveOf('bare', { move: 'finish' })).toBe('finish');
    expect(plateMoveOf('bare', { move: 'close' })).toBe('close');
    expect(plateMoveOf(null, { move: 'sweep', from: 2 })).toBe('sweep');
    expect(plateMoveOf('start', null)).toBe('fade');
    // An arrival is only ever over the bare plate: over another look it is a change.
    expect(plateMoveOf('today', { move: 'finish' })).toBe('fade');
  });

  it('turns over to the dinner face or back from it over any look but the first picture, which is still (CX18)', () => {
    expect(plateMoveOf('bare', { move: 'over' })).toBe('over');
    expect(plateMoveOf('next', { move: 'over' })).toBe('over');
    expect(plateMoveOf('done', { move: 'over' })).toBe('over');
    expect(plateMoveOf('dinner', { move: 'back' })).toBe('back');
    expect(plateMoveOf(null, { move: 'over' })).toBe('still');
    expect(plateMoveOf(null, { move: 'back' })).toBe('still');
    // The face's two words between pages only fade.
    expect(plateMoveOf('dinner', null)).toBe('fade');
  });

  /** The trainee's rest day after a workout earlier this week, on Today, with Food in the dock. */
  const dinner = (onToday = true) =>
    plateOf(
      keptDay({ kind: 'starter-rest', sessionId: null, name: null, trainedBefore: true }),
      onToday,
      null,
      'en-US',
      true,
    );

  it('turns the plate over to the dinner face, the look before on its front for the turn alone (CX18)', async () => {
    const { fixture, host, group, flat, move, set } = await render(plateOf(null, true));
    await set(dinner(), { move: 'over' });
    // The face on the shown picture, first in the plate, turning over; the bare plate after it, leaving.
    expect(move()).toBe('over');
    expect(group().querySelector('circle.p-face')).not.toBeNull();
    const leaving = host.querySelector('.round.leaving')!;
    expect(leaving.querySelector('g.turn')?.classList).toContain('m-leave');
    expect(leaving.querySelector('circle.p-bare')).not.toBeNull();
    expect(host.querySelectorAll('.round')).toHaveLength(2);
    // Drawn flat the face fades in; the front is never drawn flat.
    expect(move(flat())).toBe('turn');
    expect(host.querySelector('.flat.leaving')).not.toBeNull();
    // The front's own end says nothing; the face's ends the turn, and the front goes.
    leaving.querySelector('g.turn')!.dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('over');
    expect(host.querySelectorAll('.round')).toHaveLength(2);
    group().dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('still');
    expect(host.querySelectorAll('.round')).toHaveLength(1);
    expect(host.querySelector('.leaving')).toBeNull();
  });

  it('keeps the front’s rim word on a path of its own, so the face’s SAHTEIN and the look before never share one (CX18)', async () => {
    const letters = plateOf(
      keptDay({ kind: 'starter-rest', sessionId: null, name: null, nextOn: '2026-09-24' }),
      true,
    );
    const { host, set } = await render(letters);
    await set(dinner(), { move: 'over' });
    const ids = [...host.querySelectorAll('defs path')].map((path) => path.id);
    expect(new Set(ids).size).toBe(2);
    const words = [...host.querySelectorAll('textPath')].map((path) => [
      path.getAttribute('href'),
      path.textContent,
    ]);
    expect(words).toEqual([
      [`#${ids[0]}`, 'Sahtein'],
      [`#${ids[1]}`, 'Thu'],
    ]);
  });

  it('turns back when another look replaces the face, the face on the front (CX18)', async () => {
    const { host, move, set } = await render(dinner());
    expect(move()).toBe('still');
    expect(host.querySelector('.leaving')).toBeNull();
    await set(plateOf(keptDay(), true), { move: 'back' });
    expect(move()).toBe('back');
    expect(host.querySelector('.round.leaving circle.p-face')).not.toBeNull();
  });

  it('ends the turn when it is cut short, as when the plate is drawn flat mid-turn (CX18)', async () => {
    const { fixture, host, group, move, set } = await render(plateOf(null, true));
    await set(dinner(), { move: 'over' });
    group().dispatchEvent(new Event('animationcancel', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('still');
    expect(host.querySelector('.leaving')).toBeNull();
  });

  it('draws no front where nothing moves: tb-motion-off naming R7.2, or the app’s motion switched off (CX18)', async () => {
    localStorage.setItem('tb-motion-off', 'R7.2');
    const off = await render(plateOf(null, true));
    await off.set(dinner(), { move: 'over' });
    expect(off.host.querySelector('.leaving')).toBeNull();
    expect(off.host.querySelectorAll('.round')).toHaveLength(1);
    TestBed.resetTestingModule();
    localStorage.removeItem('tb-motion-off');

    document.documentElement.setAttribute('data-tb-motion', 'off');
    try {
      const still = await render(plateOf(null, true));
      await still.set(dinner(), { move: 'over' });
      expect(still.host.querySelector('.leaving')).toBeNull();
    } finally {
      document.documentElement.removeAttribute('data-tb-motion');
    }
  });

  it('swaps SAHTEIN and TODAY by the fade on a move between pages, and turns a new day’s face over again (CX18)', async () => {
    const { move, set } = await render(dinner());
    await set(dinner(false));
    expect(move()).toBe('fade');
    // The next morning's face, the app left open: a new picture, which the dock turns over.
    await set(
      plateOf(
        keptDay({
          localDate: '2026-09-21',
          kind: 'starter-rest',
          sessionId: null,
          name: null,
          trainedBefore: true,
        }),
        false,
        null,
        'en-US',
        true,
      ),
      { move: 'over' },
    );
    expect(move()).toBe('over');
  });

  it('carries the moves’ class, and leaves it off when tb-motion-off names R7.2', async () => {
    const on = await render(plateOf(keptDay(), true));
    expect(on.host.querySelector('a.plate')?.classList).toContain('moves');
    TestBed.resetTestingModule();

    localStorage.setItem('tb-motion-off', 'W7, R7.2');
    const off = await render(plateOf(keptDay(), true));
    expect(off.host.querySelector('a.plate')?.classList).not.toContain('moves');
    expect(PLATE_MOVES).toBe('R7.2');
  });

  it('fades the new picture in when what it shows changes, and redraws nothing for its name or address alone', async () => {
    const { group, flat, move, set } = await render(plateOf(keptDay(), true));
    expect(move()).toBe('still');

    // START on Today, then TODAY on another page: a new picture, faded in, round and flat alike.
    await set(plateOf(keptDay(), false));
    expect(move()).toBe('fade');
    expect(move(flat())).toBe('fade');
    const drawn = group();

    // Another workout due under the same look: the name and address change, the picture does not.
    await set(plateOf(keptDay({ sessionId: 'session-c', name: 'Lower B' }), false));
    expect(group()).toBe(drawn);
  });

  it('plays the arrival the dock names over the bare plate: the tick with its turn, or the arc swept from the last count', async () => {
    const finish = await render(plateOf(null, true));
    await finish.set(plateOf(keptDay({ kind: 'completed' }), true), { move: 'finish' });
    expect(finish.move()).toBe('finish');
    expect(finish.group().querySelector('.p-tick')).not.toBeNull();
    // Only the round picture turns; the flat place shows the tick still.
    expect(finish.move(finish.flat())).toBe('still');
    TestBed.resetTestingModule();

    const sweep = await render(plateOf(null, true));
    await sweep.set(plateOf(keptDay({ kind: 'in-progress', setsLogged: 6 }), true), {
      move: 'sweep',
      from: 2,
    });
    expect(sweep.move()).toBe('sweep');
    const arc = sweep.group().querySelector<SVGCircleElement>('.p-arc')!;
    expect(arc.style.getPropertyValue('--tb-plate-sweep-from')).toBe(
      `${Math.round(((ARC_LENGTH * 4) / 14) * 100) / 100}px`,
    );
  });

  it('closes the week’s ring from the top as the tick draws, with no turn, when the dock names it (CX14c)', async () => {
    const { fixture, group, flat, move, set } = await render(plateOf(null, true));
    await set(plateOf(keptDay({ kind: 'starter-done', weekDoneToday: true }), true), {
      move: 'close',
    });
    expect(move()).toBe('close');
    expect(group().classList).not.toContain('m-finish');
    expect(group().querySelector('.p-week')).not.toBeNull();
    expect(move(flat())).toBe('still');

    // The tick's end (320 ms) does not rest it; the ring's (600 ms) does.
    group()
      .querySelector('.p-tick')!
      .dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('close');
    group()
      .querySelector('.p-week')!
      .dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('still');
  });

  it('rests a picture once its move has ended, so showing it again replays nothing; the tick’s own end does not count', async () => {
    const { fixture, group, move, set } = await render(plateOf(null, true));
    await set(plateOf(keptDay({ kind: 'completed' }), true), { move: 'finish' });

    group()
      .querySelector('.p-tick')!
      .dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('finish');

    group().dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(fixture);
    expect(move()).toBe('still');
  });
});

/** A rest left running on another page, 90 s long, as the day's store keeps it (UI plan R7.3). */
const REST: PlateRest = {
  endsAt: 0,
  total: 90,
  sessionId: 'session-b',
  name: 'Upper A',
  exercise: 'exercise-performance-2',
  own: false,
};

/** UI plan R7.3, §5 M0 "The rest on the plate". */
describe('the plate during a rest', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('comes first on every page, whatever the day, and opens the player on the exercise it was left on', () => {
    for (const row of ROWS) {
      for (const todayIsThePage of [true, false]) {
        expect(plateOf(row.kept, todayIsThePage, REST)).toEqual({
          look: 'resting',
          word: null,
          arc: null,
          name: 'Continue workout: Upper A, resting',
          link: '/training/today',
          sessionId: 'session-b',
          exercise: 'exercise-performance-2',
          current: false,
          day: null,
        });
      }
    }
  });

  async function render(left: number) {
    await TestBed.configureTestingModule({
      imports: [TodayPlate],
      providers: [provideRouter([{ path: '**', children: [] }])],
    }).compileComponents();
    const fixture = TestBed.createComponent(TodayPlate);
    fixture.componentRef.setInput('plate', plateOf(keptDay({ kind: 'in-progress' }), false, REST));
    fixture.componentRef.setInput('rest', { left, total: REST.total });
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    const link = () => host.querySelector<HTMLAnchorElement>('a.plate')!;
    const tick = async (next: number) => {
      fixture.componentRef.setInput('rest', { left: next, total: REST.total });
      await settle(fixture);
    };
    /** The rest ran out: the begun workout's look, on another page. */
    const over = async () => {
      fixture.componentRef.setInput('plate', plateOf(keptDay({ kind: 'in-progress' }), false));
      fixture.componentRef.setInput('rest', null);
      await settle(fixture);
    };
    return { fixture, host, link, tick, over };
  }

  it('draws the ring and the time left on the accent disc, and the time as the flat label', async () => {
    const { host, link } = await render(65);

    expect(link().getAttribute('data-look')).toBe('resting');
    expect(link().classList).toContain('accent');
    expect(link().getAttribute('href')).toBe(
      '/training/today?sessionId=session-b&exercise=exercise-performance-2',
    );
    expect(link().getAttribute('aria-current')).toBeNull();
    expect(host.querySelector('.p-time')?.textContent?.trim()).toBe('1:05');
    const ring = host.querySelector<SVGCircleElement>('.p-drain')!;
    expect(ring.getAttribute('r')).toBe('36');
    expect(ring.getAttribute('stroke-dasharray')).toBe(`${REST_RING} ${REST_RING}`);
    expect(Number(ring.getAttribute('stroke-dashoffset'))).toBeCloseTo(
      REST_RING * (1 - 65 / 90),
      1,
    );
    expect(host.querySelector('.p-word')).toBeNull();
    expect(host.querySelector('.flat .label')?.textContent?.trim()).toBe('1:05');
    expect(host.querySelector('.flat .label')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps its name while the rest counts, with no seconds in it', async () => {
    const { host, link, tick } = await render(65);
    const names = [link().getAttribute('aria-label')];
    for (const left of [64, 30, 9, 1]) {
      await tick(left);
      names.push(link().getAttribute('aria-label'));
    }
    expect(new Set(names)).toEqual(new Set(['Continue workout: Upper A, resting']));
    expect(names.join(' ')).not.toMatch(/\d/);
    expect(host.querySelector('.p-time')?.textContent?.trim()).toBe('0:01');
  });

  it('is not held under focus: the time counts on, and at zero the begun workout’s look is back', async () => {
    const { host, link, tick, over } = await render(12);

    link().focus();
    await tick(11);
    expect(host.querySelector('.p-time')?.textContent?.trim()).toBe('0:11');
    await over();
    expect(link().getAttribute('data-look')).toBe('today');
    expect(link().getAttribute('aria-label')).toBe('Today: Upper A, in progress');
    expect(link().getAttribute('href')).toBe('/');
  });

  it('is not held under a press either', async () => {
    const { link, over } = await render(3);

    link().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await over();
    expect(link().getAttribute('data-look')).toBe('today');
    document.dispatchEvent(new Event('pointerup'));
  });

  // The trainee fix plan's CX12: a workout of one's own rests too, and is named as its CONTINUE names it.
  it('names a rest of one’s own still under the stored name as “Continue your workout”, a named one by its name', () => {
    const own = { ...REST, sessionId: 'own-1', name: 'Workout', own: true };
    const view = plateOf(null, false, own);

    expect(view).toMatchObject({
      look: 'resting',
      name: 'Continue your workout, resting',
      link: '/training/today',
      sessionId: 'own-1',
      exercise: 'exercise-performance-2',
    });
    expect(plateOf(null, true, { ...own, name: 'Push day' }).name).toBe(
      'Continue workout: Push day, resting',
    );
    // A program's session that happens to be called Workout keeps its name.
    expect(plateOf(null, false, { ...REST, name: 'Workout' }).name).toBe(
      'Continue workout: Workout, resting',
    );
    expect(plateOf(null, false, REST).name).toBe('Continue workout: Upper A, resting');
  });
});
