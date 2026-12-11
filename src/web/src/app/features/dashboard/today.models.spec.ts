import { describe, expect, it } from 'vitest';
import type {
  CheckInAssignmentListItem,
  ClientWorkoutView,
  OwnPlansView,
} from '../../core/api/generated';
import { mapUpcomingTraining } from '../../core/client-day/client-day.models';
import type { Conversation } from '../messaging/messaging.models';
import type { NutritionDay } from '../nutrition/nutrition.models';
import { dayWithOwn, ownWorkout, trainingWeek } from '../../../testing/own-workout-day-fixtures';
import {
  day,
  decision,
  starterDayRead,
  starterDue,
  starterSession,
  starterStanding,
  starterUpcoming,
  TODAY,
  upcoming,
  workout,
} from '../../../testing/today-fixtures';
import {
  checkInRow,
  coachMessage,
  mapTrainingWeek,
  mapWeekStanding,
  nutritionRow,
  type ReadState,
  rowAccessLabel,
  sessionsAreClosed,
  sessionsRow,
  trainingCard,
  weekDayDone,
  weekDayShare,
} from './today.models';

describe('Today training card', () => {
  it('schedules today’s session with its exercise and set counts', () => {
    const card = trainingCard(day([workout()]), upcoming(), false);
    expect(card).toMatchObject({ kind: 'scheduled', moreToday: 0 });
    expect(card.kind === 'scheduled' && card.summary).toEqual({
      exercises: 3,
      sets: 10,
      setsLogged: 0,
    });
  });

  it('names the program’s week for today’s session and today’s finished one (UIQ-16)', () => {
    expect(trainingCard(day([workout()]), upcoming(), false)).toMatchObject({
      kind: 'scheduled',
      week: { number: 4, count: 8 },
    });
    const done = workout({ status: 'Completed', workoutExecutionId: 'execution-1' });
    expect(trainingCard(day([done]), upcoming(), false)).toMatchObject({
      kind: 'completed',
      week: { number: 4, count: 8 },
    });
    const uncovered = upcoming({ todayCoverage: null });
    expect(trainingCard(day([workout()]), uncovered, false)).toMatchObject({
      kind: 'scheduled',
      week: null,
    });
  });

  it('continues a session started today and counts the logged sets', () => {
    const started = workout({
      workoutExecutionId: 'execution-1',
      status: 'InProgress',
      exercises: [
        { sets: [{ isCompleted: true }, { isCompleted: true }, { isCompleted: false }] },
      ] as ClientWorkoutView['exercises'],
    });
    const card = trainingCard(day([started]), upcoming(), false);
    expect(card).toMatchObject({ kind: 'in-progress', earlier: null, alsoToday: null });
    expect(card.kind === 'in-progress' && card.summary).toEqual({
      exercises: 1,
      sets: 3,
      setsLogged: 2,
    });
  });

  it('puts an earlier unfinished workout first and offers today’s session as a link', () => {
    const earlier = workout({
      sessionId: 'session-a',
      name: 'Lower A',
      status: 'InProgress',
      workoutExecutionId: 'x',
    });
    const card = trainingCard(
      day([workout()]),
      upcoming({
        unfinishedWorkouts: [{ date: '2026-09-19', workout: earlier, hasMoreNotes: false }],
      }),
      false,
    );
    expect(card).toMatchObject({
      kind: 'in-progress',
      earlier: { plannedOn: '2026-09-19', startedOn: '2026-09-19' },
      moreToday: 0,
    });
    expect(card.kind === 'in-progress' && card.workout.name).toBe('Lower A');
    expect(card.kind === 'in-progress' && card.alsoToday?.name).toBe('Upper Body — Strength B');
  });

  it('tells a missed session started late by the day it was started on the workspace’s calendar', () => {
    // Planned for Thu 17 Sep, started at 22:30 UTC on the 19th: Sun 20 Sep, 01:30, in Beirut.
    const late = workout({
      sessionId: 'session-a',
      status: 'InProgress',
      workoutExecutionId: 'x',
      startedAtUtc: '2026-09-19T22:30:00.000Z',
    });
    const card = trainingCard(
      day(),
      upcoming({
        timeZoneId: 'Asia/Beirut',
        unfinishedWorkouts: [{ date: '2026-09-17', workout: late, hasMoreNotes: false }],
      }),
      false,
    );
    expect(card).toMatchObject({
      kind: 'in-progress',
      earlier: { plannedOn: '2026-09-17', startedOn: '2026-09-20' },
    });
  });

  it('says the day is done once every session today is completed', () => {
    const done = workout({ status: 'Completed', workoutExecutionId: 'execution-1' });
    expect(trainingCard(day([done]), upcoming(), false)).toMatchObject({ kind: 'completed' });
  });

  it('shows the first unfinished session of several and counts the rest', () => {
    const done = workout({ sessionId: 'a', status: 'Completed', workoutExecutionId: 'x' });
    const second = workout({ sessionId: 'b', name: 'Conditioning' });
    const third = workout({ sessionId: 'c', name: 'Mobility' });
    const card = trainingCard(day([done, second, third]), upcoming(), false);
    expect(card).toMatchObject({ kind: 'scheduled', moreToday: 1 });
    expect(card.kind === 'scheduled' && card.workout.name).toBe('Conditioning');
  });

  it('calls it a rest day only inside a block whose week is shared, with the next session', () => {
    const next = { sessionId: 'next', date: '2026-09-22', name: 'Lower B' };
    expect(trainingCard(day(), upcoming({ nextSession: next }), false)).toEqual({
      kind: 'rest-day',
      next: { date: '2026-09-22', name: 'Lower B' },
      stillHere: null,
    });
  });

  it('reads the day of a session done before it as a rest day, naming the session after it (T8)', () => {
    // The server leaves a session finished on an earlier day off its own day's list, and names the next one not started.
    const next = { sessionId: 'after', date: '2026-09-24', name: 'Upper B' };
    expect(trainingCard(day([]), upcoming({ nextSession: next }), false)).toEqual({
      kind: 'rest-day',
      next: { date: '2026-09-24', name: 'Upper B' },
      stillHere: null,
    });
  });

  it('says this week’s plan is on its way when the current week is not published', () => {
    const coverage = upcoming().todayCoverage!;
    const hidden = {
      ...coverage,
      activeBlock: { ...coverage.activeBlock!, isCurrentWeekPublished: false },
    };
    // The old flags (assigned + visible sessions) would have called this a rest day.
    expect(trainingCard(day(), upcoming({ todayCoverage: hidden }), false)).toEqual({
      kind: 'week-not-shared',
    });
  });

  it('gives the next start date between programs, even when that block is already visible', () => {
    const between = upcoming({
      nextSession: { sessionId: 'next', date: '2026-10-05', name: 'Week 1' },
      todayCoverage: { activeBlock: null, nextBlockStartDate: '2026-10-05' },
    });
    expect(trainingCard(day(), between, false)).toEqual({
      kind: 'between-programs',
      startsOn: '2026-10-05',
    });
  });

  it('says nothing is assigned when no block covers today or later', () => {
    const none = upcoming({
      hasAssignedProgram: false,
      todayCoverage: { activeBlock: null, nextBlockStartDate: null },
    });
    expect(trainingCard(day(), none, false)).toEqual({ kind: 'nothing-assigned' });
  });

  it('explains closed access with the deciding reason', () => {
    expect(trainingCard(day([], false, 'Paused'), upcoming(), false)).toEqual({
      kind: 'access-closed',
      reason: 'Paused',
    });
    expect(
      trainingCard(day(), upcoming({ isAllowed: false, accessReason: 'Expired' }), false),
    ).toEqual({
      kind: 'access-closed',
      reason: 'Expired',
    });
  });

  it('hides training outside the plan when something else is in it, and says nothing is assigned otherwise', () => {
    const outside = day([], false, 'NoEntitlement');
    expect(trainingCard(outside, upcoming(), true)).toEqual({ kind: 'hidden' });
    expect(trainingCard(outside, upcoming(), false)).toEqual({ kind: 'nothing-assigned' });
  });
});

// The trainee fix plan's CX20b5 (TRN-040): a program's workout left open when its plan stopped, which Upcoming's first
// page lists first and marks finish-only (CX20a2). The card keeps a workout begun's kind; only its words change.
describe('Today’s card for a workout left open when its plan stopped (CX20b5)', () => {
  const leftOpen = workout({
    sessionId: 'session-d',
    name: 'Day B',
    status: 'InProgress',
    workoutExecutionId: 'x',
    startedAtUtc: '2026-09-18T07:00:00.000Z',
  });
  const closed = upcoming({
    timeZoneId: 'Asia/Beirut',
    hasAssignedProgram: false,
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

  it('marks the card finish-only and carries its program’s name', () => {
    const card = trainingCard(day(), closed, false);
    expect(card).toMatchObject({
      kind: 'in-progress',
      finishOnly: true,
      programName: 'Strength Base 1',
      earlier: { plannedOn: '2026-09-18', startedOn: '2026-09-18' },
      alsoToday: null,
      moreToday: 0,
    });
    expect(card.kind === 'in-progress' && card.workout.sessionId).toBe('session-d');
  });

  it('marks none for an earlier workout not marked, nor names a program for it', () => {
    const unmarked = upcoming({
      unfinishedWorkouts: [
        { date: '2026-09-18', workout: leftOpen, hasMoreNotes: false, programName: 'Stray' },
      ],
    });
    expect(trainingCard(day(), unmarked, false)).toMatchObject({
      kind: 'in-progress',
      finishOnly: false,
      programName: null,
    });
    // A session started today, in no list of earlier ones, is never finish-only.
    const today = workout({ status: 'InProgress', workoutExecutionId: 'y' });
    expect(trainingCard(day([today]), upcoming(), false)).toMatchObject({
      kind: 'in-progress',
      earlier: null,
      finishOnly: false,
      programName: null,
    });
  });

  it('a marked item with no program’s name keeps the flag and names none', () => {
    const nameless = upcoming({
      unfinishedWorkouts: [
        { date: '2026-09-18', workout: leftOpen, hasMoreNotes: false, finishOnly: true },
      ],
    });
    expect(trainingCard(day(), nameless, false)).toMatchObject({
      kind: 'in-progress',
      finishOnly: true,
      programName: null,
    });
  });

  it('lets a workout of one’s own in progress lead it (L212)', () => {
    const own = ownWorkout();
    expect(trainingCard(dayWithOwn(own), closed, false)).toMatchObject({
      kind: 'own-in-progress',
      workout: own,
    });
  });

  it('leads a session of today, which stays the card’s also-today as it was', () => {
    const card = trainingCard(day([workout()]), closed, false);
    expect(card).toMatchObject({ kind: 'in-progress', finishOnly: true, moreToday: 0 });
    expect(card.kind === 'in-progress' && card.workout.name).toBe('Day B');
    expect(card.kind === 'in-progress' && card.alsoToday?.name).toBe('Upper Body — Strength B');
  });

  it('maps the two fields from the read, a missing one as false and as no name', () => {
    const view = {
      ...closed,
      timeZoneId: 'Asia/Beirut',
      stillHere: null,
      unfinishedWorkouts: [
        {
          date: '2026-09-18',
          timeZoneId: 'Asia/Beirut',
          workout: leftOpen,
          hasMoreNotes: false,
          finishOnly: true,
          programName: 'Strength Base 1',
        },
        { date: '2026-09-19', timeZoneId: 'Asia/Beirut', workout: leftOpen, hasMoreNotes: false },
      ],
    };
    expect(mapUpcomingTraining(view).unfinishedWorkouts).toEqual([
      expect.objectContaining({ finishOnly: true, programName: 'Strength Base 1' }),
      expect.objectContaining({ finishOnly: false, programName: null }),
    ]);
  });
});

describe('Today is the week: TB Gym’s starter and a program’s session still here (CX14b)', () => {
  it('names a program’s session of this week not started on a rest day, and keeps the rest day', () => {
    const missed = { sessionId: 'lower-b', date: '2026-09-17', name: 'Lower B' };
    const card = trainingCard(day(), upcoming({ stillHere: missed }), false);
    expect(card).toEqual({ kind: 'rest-day', next: null, stillHere: missed });
  });

  it('gives the starter’s session due today its moves, guide and last time, in order', () => {
    const card = trainingCard(starterDayRead({ due: starterDue() }), starterUpcoming(), false);
    expect(card.kind).toBe('starter-due');
    if (card.kind !== 'starter-due') return;
    expect(card.due).toMatchObject({
      sessionId: 'starter-a',
      letter: 'A',
      name: 'Day A',
      stillHere: false,
      moveTo: null,
    });
    expect(card.due.moves.map((move) => move.name)).toEqual(['Goblet squat', 'Push-up']);
    expect(card.due.moves[0].lastTime).toMatchObject({ bestLoad: 8, repetitions: 10 });
    expect(card.due.moves[1].lastTime).toBeNull();
    // Numbers are numbers, whatever the read sent.
    expect(card.starter).toMatchObject({ version: 3, programWeek: 1, minutesPerSession: 35 });
  });

  it('keeps a session still here from an earlier day of this week due, with the day it was placed', () => {
    const due = starterDue({ day: '2026-09-17', stillHere: true, moveTo: '2026-09-21' });
    const card = trainingCard(starterDayRead({ due }), starterUpcoming(), false);
    expect(card).toMatchObject({
      kind: 'starter-due',
      due: { day: '2026-09-17', stillHere: true, moveTo: '2026-09-21' },
    });
  });

  it('puts a session still here before one finished today: a miss is named once, on Today', () => {
    const due = starterDue({ sessionId: 'starter-b', letter: 'B', name: 'Day B', stillHere: true });
    const read = starterDayRead({ due, doneToday: starterSession(), firstDoneOn: TODAY });
    expect(trainingCard(read, starterUpcoming(), false).kind).toBe('starter-due');
  });

  it('says a starter session finished today, whether it finished the week, and what is next', () => {
    const next = starterSession({
      sessionId: 'starter-b',
      letter: 'B',
      name: 'Day B',
      day: '2026-09-23',
    });
    const done = starterDayRead({ doneToday: starterSession(), next, firstDoneOn: TODAY });
    expect(trainingCard(done, starterUpcoming(), false)).toMatchObject({
      kind: 'starter-done',
      done: { sessionId: 'starter-a', name: 'Day A' },
      weekDone: false,
      next: { sessionId: 'starter-b', day: '2026-09-23' },
    });
    const weekDone = starterDayRead({
      doneToday: starterSession(),
      weekDoneToday: true,
      weekDoneCount: 2,
      firstDoneOn: '2026-09-17',
    });
    expect(trainingCard(weekDone, starterUpcoming(), false)).toMatchObject({
      kind: 'starter-done',
      weekDone: true,
    });
  });

  it('reads a starter day with nothing due as a rest, saying whether a session was ever finished', () => {
    const next = starterSession({ day: '2026-09-24' });
    expect(trainingCard(starterDayRead({ next }), starterUpcoming(), false)).toMatchObject({
      kind: 'starter-rest',
      next: { day: '2026-09-24' },
      everDone: false,
    });
    expect(
      trainingCard(starterDayRead({ next, firstDoneOn: '2026-09-17' }), starterUpcoming(), false),
    ).toMatchObject({ kind: 'starter-rest', everDone: true });
    expect(trainingCard(starterDayRead({ paused: true }), starterUpcoming(), false)).toMatchObject({
      kind: 'starter-rest',
      next: null,
      starter: { paused: true },
    });
  });

  it('lets a program block covering today win over the starter, and a program still to come wait behind it', () => {
    const read = starterDayRead({ due: starterDue() });
    // The server never sends both; were it to, the program's day stands.
    expect(trainingCard(read, upcoming(), false).kind).toBe('rest-day');
    expect(trainingCard({ ...read, workouts: [workout()] }, upcoming(), false).kind).toBe(
      'scheduled',
    );
    const later = starterUpcoming({
      todayCoverage: { activeBlock: null, nextBlockStartDate: '2026-10-05' },
    });
    expect(trainingCard(read, later, false).kind).toBe('starter-due');
  });

  it('keeps a workout of one’s own in progress, a coach’s workout included, before the starter', () => {
    const read = {
      ...dayWithOwn(ownWorkout({ status: 'InProgress' })),
      starter: starterDayRead({ due: starterDue() }).starter,
    };
    expect(trainingCard(read, starterUpcoming(), false).kind).toBe('own-in-progress');
  });

  it('still says why while training is closed, a starter read or not', () => {
    const read = {
      ...starterDayRead({ due: starterDue() }),
      isAllowed: false,
      accessReason: 'Paused',
    };
    expect(trainingCard(read, starterUpcoming(), false)).toEqual({
      kind: 'access-closed',
      reason: 'Paused',
    });
  });
});

describe('Today and workouts of one’s own (notes plan N9b3, TRN-033)', () => {
  const nothingAssigned = () =>
    upcoming({
      hasAssignedProgram: false,
      todayCoverage: { activeBlock: null, nextBlockStartDate: null },
    });

  it('carries on a workout of one’s own not finished, with what is logged and the day it was started', () => {
    const own = ownWorkout();
    expect(trainingCard(dayWithOwn(own), nothingAssigned(), false)).toEqual({
      kind: 'own-in-progress',
      workout: own,
      summary: { exercises: 1, sets: 2, setsLogged: 1 },
      startedOn: TODAY,
      alsoToday: null,
    });

    // Started on an earlier day and still empty: the house's day it was started on, nothing to count.
    const older = ownWorkout({ date: '2026-09-18', exercises: [] });
    expect(trainingCard(dayWithOwn(older), nothingAssigned(), false)).toEqual({
      kind: 'own-in-progress',
      workout: older,
      summary: { exercises: 0, sets: 0, setsLogged: 0 },
      startedOn: '2026-09-18',
      alsoToday: null,
    });
  });

  it('puts a workout of one’s own first: before an earlier unfinished session and today’s', () => {
    const earlier = workout({
      sessionId: 'session-a',
      name: 'Lower A',
      status: 'InProgress',
      workoutExecutionId: 'x',
    });
    const behindEarlier = trainingCard(
      dayWithOwn(ownWorkout(), [workout()]),
      upcoming({
        unfinishedWorkouts: [{ date: '2026-09-19', workout: earlier, hasMoreNotes: false }],
      }),
      false,
    );
    expect(behindEarlier.kind).toBe('own-in-progress');
    expect(
      behindEarlier.kind === 'own-in-progress' && behindEarlier.workout.workoutExecutionId,
    ).toBe('own-1');

    expect(trainingCard(dayWithOwn(ownWorkout(), [workout()]), upcoming(), false)).toMatchObject({
      kind: 'own-in-progress',
      startedOn: TODAY,
    });
    const startedToday = workout({ status: 'InProgress', workoutExecutionId: 'execution-1' });
    expect(trainingCard(dayWithOwn(ownWorkout(), [startedToday]), upcoming(), false).kind).toBe(
      'own-in-progress',
    );
  });

  it('names today’s first program session not finished beside it, which stays due (TRN-045, CX20b6, L219)', () => {
    // A session due today, and one started today: the first not finished in the programmed order is named.
    const due = trainingCard(dayWithOwn(ownWorkout(), [workout()]), upcoming(), false);
    expect(due.kind === 'own-in-progress' && due.alsoToday?.sessionId).toBe('session-b');
    const first = workout({ sessionId: 'session-c', name: 'Lower A', status: 'InProgress' });
    const second = workout({ sessionId: 'session-d', name: 'Upper A' });
    const two = trainingCard(dayWithOwn(ownWorkout(), [first, second]), upcoming(), false);
    expect(two.kind === 'own-in-progress' && two.alsoToday?.name).toBe('Lower A');

    // Every session of today done: none is named.
    const done = workout({ status: 'Completed', workoutExecutionId: 'execution-done' });
    expect(trainingCard(dayWithOwn(ownWorkout(), [done]), upcoming(), false)).toMatchObject({
      kind: 'own-in-progress',
      alsoToday: null,
    });
    // A done session first, a session still due after it: the one due.
    const after = workout({ sessionId: 'session-e', name: 'Arms' });
    const mixed = trainingCard(dayWithOwn(ownWorkout(), [done, after]), upcoming(), false);
    expect(mixed.kind === 'own-in-progress' && mixed.alsoToday?.sessionId).toBe('session-e');

    // No session today at all: none.
    expect(trainingCard(dayWithOwn(ownWorkout()), upcoming(), false)).toMatchObject({
      kind: 'own-in-progress',
      alsoToday: null,
    });
  });

  it('passes over a workout of one’s own already finished, and a read that carries none', () => {
    const finished = ownWorkout({ status: 'Completed', completedAtUtc: '2026-09-20T07:10:00Z' });
    expect(trainingCard(dayWithOwn(finished, [workout()]), upcoming(), false)).toMatchObject({
      kind: 'scheduled',
      workout: { sessionId: 'session-b' },
    });
    expect(trainingCard(dayWithOwn(finished), nothingAssigned(), false)).toEqual({
      kind: 'nothing-assigned',
    });
    expect(trainingCard(dayWithOwn(null, [workout()]), upcoming(), false).kind).toBe('scheduled');
    // A read from before workouts of one's own has no `ownWorkout` at all.
    expect(trainingCard(day(), nothingAssigned(), false)).toEqual({ kind: 'nothing-assigned' });
  });

  it('still says why while training is closed, whatever the read carries', () => {
    const closed = { ...dayWithOwn(ownWorkout()), isAllowed: false, accessReason: 'Paused' };
    expect(trainingCard(closed, upcoming(), false)).toEqual({
      kind: 'access-closed',
      reason: 'Paused',
    });
  });

  it('reads each day’s workouts of one’s own finished as a number, and none from a read without them', () => {
    const week = mapTrainingWeek({
      ...trainingWeek(),
      days: [
        { date: '2026-09-14', scheduled: '1', completed: '1', ownCompleted: '2' },
        { date: '2026-09-15', scheduled: 0, completed: 0, ownCompleted: 1 },
        { date: '2026-09-16', scheduled: 1, completed: 0 },
      ],
    });

    expect(week).toEqual({
      isAllowed: true,
      accessReason: 'Granted',
      localDate: TODAY,
      weekStart: '2026-09-14',
      days: [
        { date: '2026-09-14', scheduled: 1, completed: 1, ownCompleted: 2 },
        { date: '2026-09-15', scheduled: 0, completed: 0, ownCompleted: 1 },
        { date: '2026-09-16', scheduled: 1, completed: 0, ownCompleted: 0 },
      ],
      standing: null,
    });
  });

  it('reads CX14a’s standing and each day’s workouts as numbers, for the bar (CX14b)', () => {
    const week = mapTrainingWeek({
      ...trainingWeek(),
      days: [
        { date: '2026-09-14', scheduled: 0, completed: 0, ownCompleted: 0, trained: '2' },
        { date: '2026-09-15', scheduled: 0, completed: 0, ownCompleted: 0 },
      ],
      standing: starterStanding({ target: '2', done: '1', week: '1', weeks: '3' }),
    });

    expect(week.days.map((each) => each.trained)).toEqual([2, undefined]);
    expect(week.standing).toEqual({
      kind: 'starter',
      target: 2,
      done: 1,
      doneOn: null,
      paused: false,
      programName: 'Full Body Starter',
      week: 1,
      weeks: 3,
      pairs: [
        { letter: 'A', day: '2026-09-17', done: true, moved: false },
        { letter: 'B', day: TODAY, done: false, moved: false },
      ],
    });
    // A logger's: no target with "Not sure yet", no program, no pairs.
    expect(
      mapWeekStanding(
        starterStanding({
          kind: 'Logger',
          target: null,
          programName: null,
          week: null,
          weeks: null,
          pairs: [],
        }),
      ),
    ).toMatchObject({ kind: 'logger', target: null, week: null, weeks: null, pairs: [] });
  });

  it('ticks a day once every session is done and anything was done, a session or a workout of one’s own (T6, V6)', () => {
    const counts = (scheduled: number, completed: number, ownCompleted: number) => ({
      date: TODAY,
      scheduled,
      completed,
      ownCompleted,
    });

    expect(weekDayDone(counts(2, 2, 0))).toBe(true);
    expect(weekDayDone(counts(2, 1, 0))).toBe(false);
    // A session still to do is not done by a workout of one's own beside it.
    expect(weekDayDone(counts(1, 0, 3))).toBe(false);
    expect(weekDayDone(counts(1, 1, 1))).toBe(true);
    expect(weekDayDone(counts(0, 0, 1))).toBe(true);
    expect(weekDayDone(counts(0, 0, 2))).toBe(true);
    expect(weekDayDone(counts(0, 0, 0))).toBe(false);
  });

  it('fills a day’s ring by its sessions and the workouts of one’s own beside them (T6, V6)', () => {
    const counts = (scheduled: number, completed: number, ownCompleted: number) => ({
      date: TODAY,
      scheduled,
      completed,
      ownCompleted,
    });

    // An open session beside a finished workout of one's own is half the ring, not an empty one.
    expect(weekDayShare(counts(1, 0, 1))).toBe(50);
    expect(weekDayShare(counts(2, 1, 0))).toBe(50);
    expect(weekDayShare(counts(2, 0, 1))).toBeCloseTo(100 / 3);
    expect(weekDayShare(counts(1, 1, 1))).toBe(100);
    expect(weekDayShare(counts(0, 0, 2))).toBe(100);
    expect(weekDayShare(counts(1, 0, 0))).toBe(0);
    // Nothing planned and nothing done: an empty ring, never NaN.
    expect(weekDayShare(counts(0, 0, 0))).toBe(0);
  });
});

describe('Today nutrition row', () => {
  const plan = (logStatus: NutritionDay['logStatus'], selected: (string | null)[]): NutritionDay =>
    ({
      logStatus,
      slots: selected.map((selectedChoiceId, order) => ({ id: `${order}`, selectedChoiceId })),
    }) as NutritionDay;

  it('reads the day’s meals and how many are logged', () => {
    const allowed = decision('Nutrition');
    expect(
      nutritionRow(allowed, 'loaded', { kind: 'ok', value: plan(null, [null, null, null, null]) }),
    ).toEqual({
      kind: 'ready',
      value: { kind: 'planned', total: 4 },
    });
    expect(
      nutritionRow(allowed, 'loaded', {
        kind: 'ok',
        value: plan('InProgress', ['a', 'b', null, null]),
      }),
    ).toEqual({
      kind: 'ready',
      value: { kind: 'logging', logged: 2, total: 4 },
    });
    expect(
      nutritionRow(allowed, 'loaded', {
        kind: 'ok',
        value: plan('Completed', ['a', 'b', 'c', 'd']),
      }),
    ).toEqual({
      kind: 'ready',
      value: { kind: 'completed', logged: 4, total: 4 },
    });
  });

  it('reads a 404 as "no plan today" only when nutrition is allowed', () => {
    const missing = { kind: 'missing' } as const;
    expect(nutritionRow(decision('Nutrition'), 'loaded', missing)).toEqual({
      kind: 'ready',
      value: { kind: 'no-plan' },
    });
    expect(nutritionRow(null, 'loading', missing)).toEqual({ kind: 'loading' });
    expect(nutritionRow(null, 'failed', missing)).toEqual({ kind: 'failed' });
  });

  it('has no row outside the plan, and a reason when closed', () => {
    expect(
      nutritionRow(decision('Nutrition', 'NoEntitlement'), 'loaded', { kind: 'missing' }),
    ).toEqual({ kind: 'hidden' });
    expect(nutritionRow(decision('Nutrition', 'Paused'), 'loaded', { kind: 'missing' })).toEqual({
      kind: 'closed',
      reason: 'Paused',
    });
  });

  it('fails on its own', () => {
    expect(nutritionRow(decision('Nutrition'), 'loaded', { kind: 'failed' })).toEqual({
      kind: 'failed',
    });
  });
});

describe('Today check-in row', () => {
  const item = (
    dueDate: string,
    response: CheckInAssignmentListItem['response'] = null,
    title = 'Weekly check-in',
  ) =>
    ({
      assignment: { id: title, formTitle: title, dueDate },
      response,
    }) as CheckInAssignmentListItem;
  const list = (...items: CheckInAssignmentListItem[]) =>
    ({ kind: 'ok', value: { clientProfileId: 'c', total: items.length, items } }) as const;
  const allowed = decision('CheckIns');

  it('picks the open assignment due first and says when it is due', () => {
    const rows = list(item('2026-09-27', null, 'Later'), item('2026-09-20', null, 'Now'));
    expect(checkInRow(allowed, rows, TODAY)).toMatchObject({
      value: { kind: 'due', assignmentId: 'Now', title: 'Now', when: 'today' },
    });
    expect(checkInRow(allowed, list(item('2026-09-22')), TODAY)).toMatchObject({
      value: { when: 'later' },
    });
    expect(checkInRow(allowed, list(item('2026-09-18')), TODAY)).toMatchObject({
      value: { when: 'overdue' },
    });
  });

  it('counts a draft as still open and says so', () => {
    const draft = item('2026-09-20', { status: 'Draft' } as CheckInAssignmentListItem['response']);
    expect(checkInRow(allowed, list(draft), TODAY)).toMatchObject({
      value: { kind: 'due', draft: true },
    });
  });

  it('shows one sent today, submitted or reviewed', () => {
    const sent = (status: 'Submitted' | 'Reviewed') =>
      item('2026-09-20', { status, submittedDate: TODAY } as CheckInAssignmentListItem['response']);
    expect(checkInRow(allowed, list(sent('Submitted')), TODAY)).toMatchObject({
      value: { kind: 'submitted-today' },
    });
    expect(checkInRow(allowed, list(sent('Reviewed')), TODAY)).toMatchObject({
      value: { kind: 'reviewed-today' },
    });
  });

  it('waits for the workspace’s date before saying whether one was sent today', () => {
    const sent = item('2026-09-20', {
      status: 'Submitted',
      submittedDate: TODAY,
    } as CheckInAssignmentListItem['response']);
    // Not "Nothing due" for a moment while Today is still reading its date (CLIENT-17).
    expect(checkInRow(allowed, list(sent), null)).toEqual({ kind: 'loading' });
    expect(checkInRow(allowed, list(), null)).toEqual({
      kind: 'ready',
      value: { kind: 'nothing-due' },
    });
  });

  it('says nothing is due otherwise, and the reason when closed', () => {
    expect(checkInRow(allowed, list(), TODAY)).toEqual({
      kind: 'ready',
      value: { kind: 'nothing-due' },
    });
    expect(checkInRow(decision('CheckIns', 'Expired'), list(), TODAY)).toEqual({
      kind: 'closed',
      reason: 'Expired',
    });
    expect(checkInRow(decision('CheckIns', 'NoEntitlement'), list(), TODAY)).toEqual({
      kind: 'hidden',
    });
  });
});

describe('Today coach message', () => {
  const conversation = (latestFromCounterpart: Conversation['latestFromCounterpart']) =>
    ({ latestFromCounterpart, lastMessage: latestFromCounterpart }) as Conversation;

  it('shows the latest conversation only when the coach has written in it', () => {
    const message = { body: 'Hi' } as NonNullable<Conversation['lastMessage']>;
    expect(
      coachMessage(decision('Messaging'), { kind: 'ok', value: conversation(message) }),
    ).toMatchObject({ kind: 'ready' });
    expect(coachMessage(decision('Messaging'), { kind: 'ok', value: conversation(null) })).toEqual({
      kind: 'hidden',
    });
    expect(coachMessage(decision('Messaging'), { kind: 'ok', value: null })).toEqual({
      kind: 'hidden',
    });
    // Only the client has written: there is nothing from the coach to show (CLIENT-13).
    const onlyTheClient = {
      lastMessage: { body: 'Hello?', isFromCaller: true },
      latestFromCounterpart: null,
    } as Conversation;
    expect(coachMessage(decision('Messaging'), { kind: 'ok', value: onlyTheClient })).toEqual({
      kind: 'hidden',
    });
  });

  it('keeps a closed conversation, but shows nothing when messaging is outside the plan', () => {
    const message = { body: 'Hi' } as NonNullable<Conversation['lastMessage']>;
    expect(
      coachMessage(decision('Messaging', 'Expired'), { kind: 'ok', value: conversation(message) }),
    ).toMatchObject({
      kind: 'ready',
    });
    expect(
      coachMessage(decision('Messaging', 'NoEntitlement'), {
        kind: 'ok',
        value: conversation(message),
      }),
    ).toEqual({
      kind: 'hidden',
    });
    expect(coachMessage(null, { kind: 'failed' })).toEqual({ kind: 'failed' });
  });
});

describe('Today 1-on-1 sessions row (critique B10c)', () => {
  const pack: OwnPlansView = {
    today: TODAY,
    coachName: 'Karim Haddad',
    plans: [
      {
        id: 'pack-1',
        name: 'Personal training',
        optionLabel: '10 sessions',
        description: null,
        startDate: '2026-09-01',
        lastDay: '2026-11-29',
        cancelledOn: null,
        status: 'Active',
        features: ['Sessions'],
        sessions: { count: 10, left: 7, used: 3, lapsed: 0, lapsedOn: null, sessions: [] },
      },
    ],
  };
  const ok = { kind: 'ok', value: pack } as const;
  const granted = decision('Sessions');

  it('reads nothing for a client with no pack or a pack that is over', () => {
    for (const reason of ['NoEntitlement', 'Expired', 'Cancelled'] as const) {
      expect(sessionsAreClosed(decision('Sessions', reason), 'loaded')).toBe(true);
      expect(sessionsRow(decision('Sessions', reason), 'loaded', ok, 'en-US')).toEqual({
        kind: 'hidden',
      });
    }
    // An answer that does not list the feature says the same: it is not in the plan.
    expect(sessionsAreClosed(null, 'loaded')).toBe(true);
  });

  it('reads on for any other answer, and while the access answer is unknown', () => {
    for (const reason of ['Granted', 'Paused', 'NotStarted', 'PaymentRequired'] as const) {
      expect(sessionsAreClosed(decision('Sessions', reason), 'loaded')).toBe(false);
    }
    expect(sessionsAreClosed(null, 'failed')).toBe(false);
    expect(sessionsAreClosed(null, 'loading')).toBe(false);
  });

  it('follows its read', () => {
    expect(sessionsRow(granted, 'loaded', { kind: 'loading' }, 'en-US')).toEqual({
      kind: 'loading',
    });
    expect(sessionsRow(granted, 'loaded', { kind: 'failed' }, 'en-US')).toEqual({ kind: 'failed' });
    expect(sessionsRow(granted, 'loaded', ok, 'en-US')).toEqual({
      kind: 'ready',
      value: { line: '7 of 10 sessions with Karim left, until 29 November', more: null },
    });
  });

  it('says nothing of a read refused or empty', () => {
    expect(sessionsRow(granted, 'loaded', { kind: 'missing' }, 'en-US')).toEqual({
      kind: 'hidden',
    });
    expect(sessionsRow(granted, 'loaded', { kind: 'denied' }, 'en-US')).toEqual({ kind: 'hidden' });
    const none: ReadState<OwnPlansView> = { kind: 'ok', value: { ...pack, plans: [] } };
    expect(sessionsRow(granted, 'loaded', none, 'en-US')).toEqual({ kind: 'hidden' });
  });

  it('stays quiet when it fails with the access answer lost too: there may be no pack', () => {
    expect(sessionsRow(null, 'failed', { kind: 'failed' }, 'en-US')).toEqual({ kind: 'hidden' });
    expect(sessionsRow(null, 'failed', ok, 'en-US')).toMatchObject({ kind: 'ready' });
  });
});

describe('a closed row’s reason, in the words of who reads Today (trainee fix plan T3b)', () => {
  const reasons = [
    'RelationshipBlocked',
    'Paused',
    'Expired',
    'Cancelled',
    'PaymentRequired',
    'NotStarted',
    'NoEntitlement',
    'MembershipInactive',
    'PlatformBlocked',
    'Granted',
  ] as const;

  it('keeps a coach’s client’s coaching words', () => {
    expect(rowAccessLabel('RelationshipBlocked', 'client')).toBe(
      'Your coach has paused your access',
    );
    expect(rowAccessLabel('Expired', 'client')).toBe('Your coaching plan has ended');
    expect(rowAccessLabel('NoEntitlement', 'client')).toBe('Not in your plan. Ask your coach.');
    expect(rowAccessLabel('MembershipInactive', 'client')).toBe('Your coaching has ended');
  });

  it('says a trainee’s, and a trainee Max coaches’, in TB Gym’s words', () => {
    for (const voice of ['trainee', 'max'] as const) {
      expect(rowAccessLabel('RelationshipBlocked', voice)).toBe('TB Gym has paused your access');
      expect(rowAccessLabel('Expired', voice)).toBe('Your plan has ended');
      expect(rowAccessLabel('NoEntitlement', voice)).toBe('Not in your plan.');
      expect(rowAccessLabel('MembershipInactive', voice)).toBe('You no longer train with TB Gym');
      expect(rowAccessLabel('Granted', voice)).toBe('Not available right now');
      for (const reason of reasons) expect(rowAccessLabel(reason, voice)).not.toMatch(/coach/i);
    }
  });

  it('names neither a coach nor TB Gym while who reads is unknown', () => {
    expect(rowAccessLabel('RelationshipBlocked', 'unknown')).toBe('Your access is paused');
    expect(rowAccessLabel('MembershipInactive', 'unknown')).toBe('Your place here has ended');
    for (const reason of reasons) {
      const words = rowAccessLabel(reason, 'unknown');
      expect(words, reason).not.toMatch(/coach/i);
      expect(words, reason).not.toContain('TB Gym');
    }
  });
});
