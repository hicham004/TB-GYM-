import { describe, expect, it } from 'vitest';
import type { ClientTrainingDayResult } from '../../core/api/generated';
import { ownExerciseView, ownSetView, ownWorkoutView } from '../../../testing/own-workout-fixtures';
import { ownWorkoutAsPlayed } from './own-workout.models';
import type { WaitingChange, WaitingDrop, WaitingWrite } from './sets-waiting';
import {
  drawChanges,
  drawWaiting,
  dropWords,
  finishWaitingWords,
  leavingWaitingWords,
  savedLateWords,
  waitingBody,
  waitingLineWords,
} from './waiting-sets.models';

function day(status = 'InProgress'): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-12-13',
    workouts: [
      {
        workoutExecutionId: 'execution-1',
        sessionId: 'session-1',
        status,
        executionVersion: 3,
        exercises: [
          {
            sets: [
              { performanceId: 'set-1', actualRepetitions: null, isCompleted: false },
              { performanceId: 'set-2', actualRepetitions: null, isCompleted: false },
            ],
          },
        ],
      },
    ],
  } as unknown as ClientTrainingDayResult;
}

function write(setPerformanceId: string, repetitions: number): WaitingWrite {
  return {
    key: `key-${setPerformanceId}-${repetitions}`,
    tenantId: 'tenant-1',
    workoutExecutionId: 'execution-1',
    sessionId: 'session-1',
    setPerformanceId,
    body: {
      repetitions,
      load: 60,
      loadUnit: 'Kilogram',
      rpe: null,
      rir: 2,
      isCompleted: true,
      clientNote: 'Felt fine.',
    },
    version: 3,
    queuedAt: '2026-12-13T08:00:00Z',
    sent: false,
    optionsOpen: false,
  };
}

const setsOf = (shown: ClientTrainingDayResult | null) =>
  shown!.workouts[0].exercises[0].sets.map((set) => [set.actualRepetitions, set.isCompleted]);

describe('sets waiting, drawn and said (trainee fix plan CX34b1)', () => {
  it('draws each waiting set with its newest numbers, logged, and leaves the version as TB Gym holds it', () => {
    const shown = drawWaiting(day(), [write('set-1', 8), write('set-1', 9)], new Set());
    expect(setsOf(shown)).toEqual([
      [9, true],
      [null, false],
    ]);
    expect(shown!.workouts[0].executionVersion).toBe(3);
    expect(shown!.workouts[0].exercises[0].sets[0].clientNote).toBe('Felt fine.');
  });

  it('returns the same day when nothing is drawn: nothing waits, the set is within its eight seconds, or the workout is finished', () => {
    const read = day();
    expect(drawWaiting(read, [], new Set())).toBe(read);
    expect(drawWaiting(read, [write('set-1', 8)], new Set(['set-1']))).toBe(read);
    const finished = day('Completed');
    expect(drawWaiting(finished, [write('set-1', 8)], new Set())).toBe(finished);
    expect(drawWaiting(null, [write('set-1', 8)], new Set())).toBeNull();
  });

  it('queues the body a ✓ would send, with no version', () => {
    const body = waitingBody(
      {
        revision: 1,
        actualRepetitions: '8',
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
        actualDurationSeconds: null,
        actualRpe: 8,
        actualRir: null,
        isCompleted: true,
        clientNote: '',
      },
      'Kilogram',
      'Reps',
    );
    expect(body).toMatchObject({
      repetitions: 8,
      load: 60,
      loadUnit: 'Kilogram',
      isCompleted: true,
    });
    expect(body).not.toHaveProperty('version');
    expect(body).not.toHaveProperty('idempotencyKey');
  });

  it('says one set and several in their own words', () => {
    expect(waitingLineWords(1)).toBe('1 set is waiting for a signal. It’s sent by itself.');
    expect(waitingLineWords(3)).toBe(
      '3 sets are waiting for a signal. They’re sent by themselves.',
    );
    expect(finishWaitingWords(1)).toBe(
      'A set is still waiting for a signal. Finish once it’s saved.',
    );
    expect(finishWaitingWords(2)).toBe(
      '2 sets are still waiting for a signal. Finish once they’re saved.',
    );
    expect(savedLateWords(1)).toBe('Set saved.');
    expect(savedLateWords(3)).toBe('3 sets saved.');
    expect(leavingWaitingWords(2)).toBe(
      '2 sets you logged haven’t reached TB Gym yet. If you leave now, they’re lost.',
    );
  });

  it('says why sets were dropped, with TB Gym’s own sentence for a plan that stopped', () => {
    const drop = (reason: WaitingDrop['reason'], sets: number, message = ''): WaitingDrop => ({
      reason,
      tenantId: 'tenant-1',
      workoutExecutionId: 'execution-1',
      sessionId: 'session-1',
      sets,
      setPerformanceId: null,
      last: null,
      message,
    });
    expect(dropWords(drop('finished', 2))).toBe(
      'This workout was finished on another phone or tab, so 2 sets waiting here weren’t saved.',
    );
    expect(dropWords(drop('plan-closed', 1, 'The plan stopped.'))).toBe(
      'The plan stopped. 1 set waiting here wasn’t saved.',
    );
    expect(dropWords(drop('closed', 1))).toBe(
      'You can’t log training in this space now, so 1 set waiting here wasn’t saved.',
    );
    expect(dropWords(drop('removed', 3))).toBe(
      'This workout was removed, so 3 sets waiting here weren’t saved.',
    );
    expect(dropWords(drop('refused', 1))).toBe(
      'This set wasn’t saved. Check its numbers and log it again.',
    );
  });
});

/** A day holding a workout of one's own, own-1, whose one exercise holds own-set-1 and own-set-2. */
function ownDayOf(status: 'InProgress' | 'Completed' = 'InProgress'): ClientTrainingDayResult {
  const played = ownWorkoutAsPlayed(
    ownWorkoutView({
      status,
      exercises: [
        ownExerciseView({
          sets: [ownSetView(), ownSetView({ performanceId: 'own-set-2', position: 2 })],
        }),
      ],
    }),
  );
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-12-13',
    workouts: [played],
  } as unknown as ClientTrainingDayResult;
}

function change(kind: 'add' | 'remove', setPerformanceId: string): WaitingChange {
  return {
    kind,
    key: `key-${kind}-${setPerformanceId}`,
    tenantId: 'tenant-1',
    workoutExecutionId: 'own-1',
    sessionId: 'own-1',
    setPerformanceId,
    exercisePerformanceId: 'own-exercise-1',
    setNumber: 3,
    exerciseName: 'Goblet squat',
    version: 5,
    queuedAt: '2026-12-13T08:00:00Z',
    sent: false,
  };
}

const ownSets = (shown: ClientTrainingDayResult | null) =>
  shown!.workouts[0].exercises[0].sets.map((set) => [
    set.performanceId,
    set.position,
    set.isCompleted,
  ]);

describe('sets added and removed with no signal, drawn (trainee fix plan CX34b3)', () => {
  it('draws each set added at its exercise’s end, empty, in the order added, under its stand-in id', () => {
    const shown = drawChanges(ownDayOf(), [change('add', 'waiting-a'), change('add', 'waiting-b')]);
    expect(ownSets(shown)).toEqual([
      ['own-set-1', 1, false],
      ['own-set-2', 2, false],
      ['waiting-a', 3, false],
      ['waiting-b', 4, false],
    ]);
    expect(shown!.workouts[0].exercises[0].sets[2].actualRepetitions).toBeNull();
  });

  it('draws a set whose removal waits gone, and a set added and removed not at all', () => {
    const shown = drawChanges(ownDayOf(), [
      change('remove', 'own-set-2'),
      change('add', 'waiting-a'),
      change('remove', 'waiting-a'),
    ]);
    expect(ownSets(shown)).toEqual([['own-set-1', 1, false]]);
  });

  it('returns the same day when nothing of the kind waits in it, or its workout is finished', () => {
    const read = ownDayOf();
    expect(drawChanges(read, [])).toBe(read);
    expect(
      drawChanges(read, [{ ...change('add', 'waiting-a'), workoutExecutionId: 'own-9' }]),
    ).toBe(read);
    const finished = ownDayOf('Completed');
    expect(drawChanges(finished, [change('add', 'waiting-a')])).toBe(finished);
  });

  it('draws a ✓ waiting on a set added here, logged with its numbers', () => {
    const tick = { ...write('waiting-a', 9), workoutExecutionId: 'own-1', sessionId: 'own-1' };
    const shown = drawWaiting(ownDayOf(), [tick], new Set(), [change('add', 'waiting-a')]);
    const set = shown!.workouts[0].exercises[0].sets[2];
    expect([set.performanceId, set.actualRepetitions, set.isCompleted]).toEqual([
      'waiting-a',
      9,
      true,
    ]);
  });
});
