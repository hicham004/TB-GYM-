import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import { mapStarterDay, trainingCard } from '../../core/client-day/client-day.models';
import {
  day,
  starterDayRead,
  starterDue,
  starterGuide,
  starterSession,
  starterUpcoming,
  TODAY,
  upcoming,
} from '../../../testing/today-fixtures';
import {
  beforeStart,
  coachLineOf,
  dayAfter,
  daysBetween,
  starterDayWords,
  starterMoveLines,
  starterChangeRefusal,
  starterSizeLine,
} from './today-starter.models';

/** The trainee fix plan's CX14b: the starter's words on Today, from the day read alone (`TODAY` is Sun 20 Sep 2026). */
describe('the starter’s words on Today (CX14b)', () => {
  it('counts whole house days, either way, and finds the day after', () => {
    expect(daysBetween(TODAY, '2026-09-21')).toBe(1);
    expect(daysBetween(TODAY, '2026-09-17')).toBe(-3);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(dayAfter('2026-12-31')).toBe('2027-01-01');
  });

  it('says tomorrow where asked, a weekday’s whole name within six days either side, and a date further off', () => {
    expect(starterDayWords('2026-09-21', TODAY, 'en-US', true)).toBe('Tomorrow');
    expect(starterDayWords('2026-09-21', TODAY, 'en-US')).toBe('Monday');
    expect(starterDayWords('2026-09-26', TODAY, 'en-US')).toBe('Saturday');
    expect(starterDayWords('2026-09-17', TODAY, 'en-US')).toBe('Thursday');
    expect(starterDayWords('2026-09-27', TODAY, 'en-US')).toBe('Sun 27 Sep');
    expect(starterDayWords('2027-01-07', TODAY, 'en-US')).toBe('7 Jan 2027');
  });

  it('gives a session’s size, the minutes only where the listing has them', () => {
    expect(starterSizeLine(35, 4)).toBe('about 35 minutes · 4 moves');
    expect(starterSizeLine(null, 4)).toBe('4 moves');
    expect(starterSizeLine(20, 1)).toBe('about 20 minutes · 1 move');
  });

  it('lists the moves due with their guide’s sets and last time, or the first time', () => {
    const card = trainingCard(starterDayRead({ due: starterDue() }), starterUpcoming(), false);
    if (card.kind !== 'starter-due') throw new Error(card.kind);
    expect(starterMoveLines(card.due.moves, 'en-US', TODAY)).toEqual([
      { key: '0:goblet', name: 'Goblet squat', guide: '2 × 10', last: 'last time 8 kg × 10' },
      { key: '1:push-up', name: 'Push-up', guide: '2 × 6–12', last: 'first time' },
    ]);
  });

  it('says last time in the unit it was logged in, a move with no weight by its reps, and the guide only where it counts sets', () => {
    const due = mapStarterDay(
      starterDayRead({
        due: starterDue({
          exercises: [
            {
              exerciseId: 'lb',
              name: 'Dumbbell row',
              guide: starterGuide(),
              lastTime: {
                date: '2026-09-17',
                bestLoad: '22.5',
                unit: 'Pound',
                repetitions: 8,
                rpe: null,
              },
            },
            {
              exerciseId: 'plank',
              name: 'Plank',
              guide: starterGuide({ workingSetCount: 0, warmUpSetCount: 0 }),
              lastTime: {
                date: '2026-09-17',
                bestLoad: null,
                unit: null,
                repetitions: 1,
                rpe: null,
              },
            },
            {
              exerciseId: 'bridge',
              name: 'Glute bridge',
              guide: starterGuide({ repetitionsLow: 12, repetitionsHigh: 12 }),
              lastTime: {
                date: '2026-09-17',
                bestLoad: null,
                unit: null,
                repetitions: '12',
                rpe: null,
              },
            },
          ],
        }),
      }).starter!,
    ).due!;
    const lines = starterMoveLines(due.moves, 'en-US', TODAY);
    expect(lines.map((line) => line.last)).toEqual([
      'last time 22.5 lb × 8',
      'last time 1 rep',
      'last time 12 reps',
    ]);
    expect(lines.map((line) => line.guide)).toEqual(['2 × 8–10', null, '2 × 12']);
  });

  it('shows {Coach}’s first line until a session is finished, the soreness line the rest day after the first, and week 2’s on week 1’s last day', () => {
    const at = (read: ReturnType<typeof starterDayRead>, today = TODAY) =>
      coachLineOf(trainingCard(read, starterUpcoming(), false), today);
    const next = starterSession({ day: '2026-09-23' });
    expect(at(starterDayRead({ next }))).toBe('starting');
    expect(at(starterDayRead({ due: starterDue() }))).toBe('starting');
    // The first session ever, today: no line until tomorrow's rest.
    expect(
      at(starterDayRead({ doneToday: starterSession(), next, firstDoneOn: TODAY })),
    ).toBeNull();
    expect(at(starterDayRead({ next, firstDoneOn: '2026-09-19' }))).toBe('sore');
    // Not on a training day after the first, and not two days on.
    expect(at(starterDayRead({ due: starterDue(), firstDoneOn: '2026-09-19' }))).toBeNull();
    expect(at(starterDayRead({ next, firstDoneOn: '2026-09-18' }))).toBeNull();
    const weekOne = starterDayRead({
      doneToday: starterSession({ letter: 'B', name: 'Day B' }),
      weekDoneToday: true,
      weekDoneCount: 2,
      firstDoneOn: '2026-09-17',
    });
    expect(at(weekOne)).toBe('week-one');
    expect(at({ ...weekOne, starter: { ...weekOne.starter!, programWeek: 2 } })).toBeNull();
  });

  it('shows none of {Coach}’s three lines once the starter is finished, a one-week starter’s last day included (CX22b)', () => {
    const at = (read: ReturnType<typeof starterDayRead>) =>
      coachLineOf(trainingCard(read, starterUpcoming(), false), TODAY);
    // A starter of one week, both sessions done today: week 1 is done, and so is the starter, so no "Week 2 is…".
    const finishedInWeekOne = starterDayRead({
      doneToday: starterSession({ letter: 'B', name: 'Day B' }),
      weekDoneToday: true,
      weekDoneCount: 2,
      doneCount: 2,
      sessionCount: 2,
      weekCount: 1,
      firstDoneOn: TODAY,
      finished: true,
    });
    expect(
      at({ ...finishedInWeekOne, starter: { ...finishedInWeekOne.starter!, finished: false } }),
    ).toBe('week-one');
    expect(at(finishedInWeekOne)).toBeNull();
    // A longer starter's last session, the first ever not today: nothing either.
    expect(
      at(
        starterDayRead({
          doneToday: starterSession({ weekNumber: 4, letter: 'B', name: 'Day B' }),
          programWeek: 4,
          weekDoneToday: true,
          firstDoneOn: '2026-08-24',
          finished: true,
        }),
      ),
    ).toBeNull();
  });

  it('never shows {Coach}’s line on a program’s card or a start card', () => {
    expect(coachLineOf(trainingCard(day(), upcoming(), false), TODAY)).toBeNull();
    expect(coachLineOf(null, TODAY)).toBeNull();
  });

  it('knows the day before the start day, while nothing was finished', () => {
    const card = (read: ReturnType<typeof starterDayRead>) =>
      trainingCard(read, starterUpcoming(), false);
    const first = starterSession({ day: '2026-09-21' });
    expect(beforeStart(card(starterDayRead({ startsOn: '2026-09-21', next: first })), TODAY)).toBe(
      true,
    );
    expect(beforeStart(card(starterDayRead({ startsOn: TODAY, next: first })), TODAY)).toBe(false);
    expect(
      beforeStart(
        card(starterDayRead({ startsOn: '2026-09-21', next: first, firstDoneOn: '2026-09-19' })),
        TODAY,
      ),
    ).toBe(false);
  });
});

describe('a refused change to the starter’s week on Today (CX14b2)', () => {
  const refused = (status: number, error: object | null = null) =>
    starterChangeRefusal(new HttpErrorResponse({ status, error }));

  it('reads the week again after a stale version or a refusal in the server’s words, and not after a fault', () => {
    expect(refused(409, { code: 'concurrency_conflict', message: 'Stale.' })).toEqual({
      message: 'This week changed on another phone or tab. It’s up to date now, so try again.',
      reread: true,
    });
    expect(
      refused(409, {
        code: 'starter_move_day',
        message: 'Pick a day in the next six days with no other session.',
      }),
    ).toEqual({ message: 'Pick a day in the next six days with no other session.', reread: true });
    expect(refused(0)).toEqual({
      message: 'Couldn’t change this week. Check your connection and try again.',
      reread: false,
    });
    expect(starterChangeRefusal(new Error('offline'))).toMatchObject({ reread: false });
    expect(refused(503)).toEqual({
      message: 'Couldn’t change this week. Try again.',
      reread: false,
    });
  });
});
