import { describe, expect, it } from 'vitest';
import type { HouseSessionView } from '../../core/api/generated';
import {
  BASE_1_LISTING,
  houseSessionView,
  sessionMove,
  STARTER_LISTING,
} from '../../../testing/house-program-fixtures';
import {
  lastTimeOf,
  sessionLede,
  sessionWayBack,
  setsLine,
  toHouseSession,
} from './house-session.models';
import { restWords } from './session-guide.models';

const TODAY = '2026-11-14';
const read = (overrides: Partial<HouseSessionView> = {}) =>
  toHouseSession(houseSessionView(overrides), TODAY, 'en-GB');
const guide = (overrides: Partial<ReturnType<typeof sessionMove>['guide']> = {}) =>
  sessionMove({}, overrides).guide;

describe('a session before it starts (CX11b1)', () => {
  describe('its head', () => {
    it('names the program and week over the session, and a try free once', () => {
      const session = read();
      expect(session.kicker).toBe('Full Body Starter · Week 1');
      expect(session.name).toBe('Day A');
      expect(session.note).toBe('Easy does it: the first week teaches the moves.');
      expect(read({ kind: 'Try', programName: 'Strength Base 1' }).kicker).toBe(
        'Strength Base 1 · Week 1 · Free to try once',
      );
    });

    it('says the moves and, when every move gives one, the weight to pick', () => {
      expect(read().lede).toBe('2 moves. Pick weights you could lift about 14 times.');
      expect(sessionLede([sessionMove()])).toBe(
        '1 move. Pick weights you could lift about 14 times.',
      );
      // Mixed numbers: the lede counts alone, each move says its own.
      const mixed = read({
        exercises: [sessionMove(), sessionMove({ name: 'Push-up' }, { couldLiftAbout: 12 })],
      });
      expect(mixed.lede).toBe('2 moves.');
      expect(mixed.moves.map((move) => move.couldLift)).toEqual([
        'Pick a weight you could lift about 14 times.',
        'Pick a weight you could lift about 12 times.',
      ]);
      // One with no number: the lede counts alone, and that move says none.
      const none = read({
        exercises: [sessionMove(), sessionMove({ name: 'Plank' }, { couldLiftAbout: null })],
      });
      expect(none.lede).toBe('2 moves.');
      expect(none.moves[1].couldLift).toBeNull();
    });

    it('counts only the moves a start would take', () => {
      const session = read({
        exercises: [sessionMove(), sessionMove({ name: 'Cable fly', inUse: false })],
      });
      expect(session.lede).toBe('1 move. Pick weights you could lift about 14 times.');
      expect(session.moves[1].inUse).toBe(false);
    });
  });

  describe('a move’s lines', () => {
    it('writes the sets, a warm-up, the rest and a typed weight from the guide', () => {
      expect(setsLine(guide(), 'en-GB')).toBe('3 × 10–12 · rest 1:30');
      expect(setsLine(guide({ warmUpSetCount: 1 }), 'en-GB')).toBe(
        '3 × 10–12 + 1 warm-up set · rest 1:30',
      );
      expect(setsLine(guide({ warmUpSetCount: 2, restSeconds: null }), 'en-GB')).toBe(
        '3 × 10–12 + 2 warm-up sets',
      );
      expect(
        setsLine(
          guide({ repetitionsLow: 8, repetitionsHigh: 8, weight: '22.5', weightUnit: 'Kilogram' }),
          'en-GB',
        ),
      ).toBe('3 × 8 · rest 1:30 · 22.5 kg');
      expect(
        setsLine(guide({ repetitionsLow: null, repetitionsHigh: null, restSeconds: 45 }), 'en-GB'),
      ).toBe('3 sets · rest 0:45');
      expect(
        setsLine(
          guide({
            workingSetCount: 1,
            repetitionsLow: null,
            repetitionsHigh: null,
            restSeconds: null,
          }),
          'en-GB',
        ),
      ).toBe('1 set');
    });

    it('writes the rest as a clock', () => {
      expect(restWords(90)).toBe('rest 1:30');
      expect(restWords(120)).toBe('rest 2:00');
    });

    it('says last time as the player does', () => {
      expect(
        lastTimeOf(
          { date: '2026-11-10', bestLoad: '22.5', unit: 'Kilogram', repetitions: 10, rpe: null },
          'en-GB',
        ),
      ).toEqual({ day: 'Last time · 10 Nov', line: '22.5 kg × 10' });
      expect(
        lastTimeOf(
          { date: '2026-11-10', bestLoad: null, unit: null, repetitions: 12, rpe: null },
          'en-GB',
        ),
      ).toEqual({ day: 'Last time · 10 Nov', line: '— × 12' });
      expect(lastTimeOf(null, 'en-GB')).toBeNull();
    });

    it('keeps a move’s note, demos and words, and leaves the lede’s number off its lines', () => {
      const [squat, row] = read().moves;
      expect(squat.note).toBe('Sit back, chest up.');
      expect(squat.couldLift).toBeNull();
      expect(squat.mediaAssetIds).toHaveLength(1);
      expect(squat.instructions).toContain('Hold the bell');
      expect(row.lastTime).toEqual({ day: 'Last time · 10 Nov', line: '22.5 kg × 10' });
      expect(row.instructions).toBeNull();
    });
  });

  describe('its foot', () => {
    const workout = (status: 'InProgress' | 'Completed' | 'Discarded') => ({
      workoutExecutionId: 'workout-1',
      status,
      startedOn: '2026-11-12',
    });

    it('offers Start when a start would go through', () => {
      expect(read().foot).toEqual({ kind: 'start', line: null, workoutId: null, carryOn: false });
    });

    it('carries on the workout running, and opens the one done', () => {
      expect(
        read({
          workout: workout('InProgress'),
          canStart: false,
          refusal: 'own_workout_in_progress',
        }).foot,
      ).toEqual({
        kind: 'carry-on',
        line: null,
        workoutId: 'workout-1',
        carryOn: true,
      });
      expect(
        read({ workout: workout('Completed'), canStart: false, refusal: 'starter_session_done' })
          .foot,
      ).toEqual({
        kind: 'done',
        line: 'Done on Thu 12 Nov.',
        workoutId: 'workout-1',
        carryOn: false,
      });
    });

    it('says a try used, with its workout while it is in the record', () => {
      const tried = { kind: 'Try' as const, tried: true, canStart: false, refusal: 'try_day_used' };
      expect(read({ ...tried, workout: workout('Completed') }).foot).toEqual({
        kind: 'tried',
        line: 'You tried it on Thu 12 Nov.',
        workoutId: 'workout-1',
        carryOn: false,
      });
      expect(read({ ...tried, programName: 'Strength Base 1', workout: null }).foot).toEqual({
        kind: 'tried',
        line: 'You tried Day A of Strength Base 1 already. The whole program comes with Pro.',
        workoutId: null,
        carryOn: false,
      });
    });

    it('sends the unfollowed starter to its card first', () => {
      expect(read({ canStart: false, refusal: 'starter_not_followed' }).foot).toEqual({
        kind: 'follow-first',
        line: 'Start Full Body Starter from its card first.',
        workoutId: null,
        carryOn: false,
      });
    });

    it('says the start’s own refusals in the player’s words, Carry on for one unfinished', () => {
      const refused = (refusal: string) => read({ canStart: false, refusal }).foot;
      expect(refused('own_workout_in_progress')).toEqual({
        kind: 'refused',
        line: 'You have a workout you haven’t finished. Carry on with it, or finish it first.',
        workoutId: null,
        carryOn: true,
      });
      expect(refused('own_workout_daily_limit').line).toBe(
        'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
      );
      expect(refused('exercise_library_empty').line).toBe(
        'TB Gym hasn’t added any exercises yet, so there is nothing to log. Check back soon.',
      );
      expect(refused('house_session_empty')).toEqual({
        kind: 'refused',
        line: 'None of Day A’s moves is in TB Gym’s exercise library now, so there is nothing to start.',
        workoutId: null,
        carryOn: false,
      });
    });
  });
});

describe('the way back (CX20b8, the lead’s call L236)', () => {
  const read = (overrides: Parameters<typeof houseSessionView>[0] = {}) =>
    toHouseSession(houseSessionView(overrides), '2026-11-14', 'en-GB');

  it('maps the read’s listing', () => {
    expect(read().listingId).toBe(STARTER_LISTING);
    expect(read({ listingId: null }).listingId).toBeNull();
  });

  it('leads a try to its program’s page from the read, whatever opened it', () => {
    const tried = read({ kind: 'Try', listingId: BASE_1_LISTING, programName: 'Strength Base 1' });
    for (const from of ['programs', 'program', 'today'] as const) {
      expect(sessionWayBack(tried, from, false)).toEqual({
        kind: 'program',
        listingId: BASE_1_LISTING,
        name: 'Strength Base 1',
      });
    }
  });

  it('keeps a starter’s session’s way as it came, and the shelf for a try’s door', () => {
    const starter = read();
    expect(sessionWayBack(starter, 'today', false)).toEqual({ kind: 'today' });
    expect(sessionWayBack(starter, 'programs', false)).toEqual({ kind: 'programs' });
    expect(sessionWayBack(starter, 'program', false)).toEqual({ kind: 'programs' });
    expect(sessionWayBack(read({ kind: 'Try', listingId: null }), 'program', false)).toEqual({
      kind: 'programs',
    });
  });

  it('waits for the read only when a try’s door opened it', () => {
    expect(sessionWayBack(null, 'program', true)).toBeNull();
    expect(sessionWayBack(null, 'program', false)).toEqual({ kind: 'programs' });
    expect(sessionWayBack(null, 'today', true)).toEqual({ kind: 'today' });
    expect(sessionWayBack(null, 'programs', true)).toEqual({ kind: 'programs' });
  });
});
