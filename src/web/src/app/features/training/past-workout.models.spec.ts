import { describe, expect, it } from 'vitest';
import type { ClientWorkoutDetailResult } from '../../core/api/generated';
import {
  coachWorkoutView,
  loggedOwnSetView,
  ownExerciseView,
  ownWorkoutView,
} from '../../../testing/own-workout-fixtures';
import { mapPastWorkout, pastWorkoutIdFrom, setFigures } from './past-workout.models';

function detail(overrides: Partial<ClientWorkoutDetailResult> = {}): ClientWorkoutDetailResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: null,
    own: ownWorkoutView({ status: 'Completed', version: '7' as unknown as number }),
    programName: null,
    startedOn: '2026-11-13',
    plannedOn: null,
    summary: {
      durationSeconds: 45,
      completedSetCount: 0,
      totalSetCount: 1,
      volume: [],
      personalRecords: [],
      startingLines: [],
      finishedProgram: null,
    },
    actions: {
      canLog: false,
      canFinish: false,
      canDiscard: false,
      canRemove: true,
      canCorrect: true,
    },
    nextNotesSkip: null,
    ...overrides,
  };
}

describe('a past workout’s page, as it reads the server (trainee fix plan T9c)', () => {
  it('words a set as it was logged: weight × reps, reps alone, a weight alone, or a tick', () => {
    expect(setFigures(5, 80, 'Kilogram', 'en-GB')).toBe('80 kg × 5');
    expect(setFigures(5, 176.5, 'Pound', 'en-GB')).toBe('176.5 lb × 5');
    expect(setFigures(12, null, null, 'en-GB')).toBe('12 reps');
    expect(setFigures(1, null, null, 'en-GB')).toBe('1 rep');
    expect(setFigures(0, null, null, 'en-GB')).toBe('0 reps');
    expect(setFigures(null, 20, 'Kilogram', 'en-GB')).toBe('20 kg');
    // A program's set ticked with nothing typed, a mobility set (T5a).
    expect(setFigures(null, null, null, 'en-GB')).toBe('Done');
  });

  it('words a hold’s and cardio’s time, with a hold’s weight after it (CX36b1, L366)', () => {
    expect(setFigures(null, null, null, 'en-GB', 45)).toBe('45 s');
    expect(setFigures(null, null, null, 'en-GB', 60)).toBe('1 min');
    expect(setFigures(null, null, null, 'en-GB', 90)).toBe('1 min 30 s');
    expect(setFigures(null, null, null, 'en-GB', 1500)).toBe('25 min');
    expect(setFigures(null, null, null, 'en-GB', 3600)).toBe('1 h');
    expect(setFigures(null, null, null, 'en-GB', 4200)).toBe('1 h 10 min');
    expect(setFigures(null, 10, 'Kilogram', 'en-GB', 45)).toBe('45 s · 10 kg');
    expect(setFigures(null, 22.5, 'Pound', 'en-GB', 90)).toBe('1 min 30 s · 22.5 lb');
  });

  it('reads a hold’s and a walk’s set on the page with its way, and a program’s sets in reps', () => {
    const read = mapPastWorkout(
      detail({
        own: ownWorkoutView({
          status: 'Completed',
          exercises: [
            ownExerciseView({
              exerciseName: 'Plank',
              loggedAs: 'Seconds',
              sets: [
                loggedOwnSetView({
                  actualRepetitions: null,
                  actualLoad: 10,
                  actualRpe: 8,
                  actualDurationSeconds: '45',
                }),
              ],
            }),
            ownExerciseView({
              performanceId: 'own-exercise-2',
              exerciseName: 'Treadmill walk',
              position: 2,
              loggedAs: 'Minutes',
              sets: [
                loggedOwnSetView({
                  performanceId: 'own-set-2',
                  actualRepetitions: null,
                  actualLoad: null,
                  actualLoadUnit: null,
                  actualDurationSeconds: 1500,
                }),
              ],
            }),
          ],
        }),
      }),
      'en-GB',
    );
    if (!read?.allowed) throw new Error('A workout was expected.');
    const [plank, walk] = read.workout.exercises;
    expect(plank.sets[0]).toMatchObject({
      line: '45 s · 10 kg · RPE 8',
      durationSeconds: 45,
      load: 10,
      reps: null,
      loggedAs: 'Seconds',
    });
    expect(walk.sets[0]).toMatchObject({
      line: '25 min',
      durationSeconds: 1500,
      loggedAs: 'Minutes',
    });
    // A read from before CX36a2 says nothing of the way: reps.
    const older = mapPastWorkout(detail(), 'en-GB');
    if (!older?.allowed) throw new Error('A workout was expected.');
    expect(older.workout.exercises[0].sets[0]).toMatchObject({
      loggedAs: 'Reps',
      durationSeconds: null,
    });
  });

  it('keeps a reps-only set’s effort, says RIR where no RPE was logged, and marks a correction', () => {
    const read = mapPastWorkout(
      detail({
        own: ownWorkoutView({
          status: 'Completed',
          exercises: [
            ownExerciseView({
              sets: [
                loggedOwnSetView({
                  actualLoad: null,
                  actualLoadUnit: null,
                  actualRir: 2,
                  isCorrected: true,
                }),
              ],
            }),
          ],
        }),
      }),
      'en-GB',
    );
    if (!read?.allowed) throw new Error('A workout was expected.');
    const [set] = read.workout.exercises[0].sets;
    expect(set.line).toBe('10 reps · RIR 2');
    expect(set.isCorrected).toBe(true);
    expect(set.load).toBeNull();
    expect(set.unit).toBeNull();
  });

  it('marks every set the server marked with its own kind, one mark a set (T12b)', () => {
    const records = [
      ['own-set-1', 'StrongestSet'],
      ['own-set-2', 'HeaviestWeight'],
      ['own-set-3', 'MostReps'],
    ] as const;
    const read = mapPastWorkout(
      detail({
        own: ownWorkoutView({
          status: 'Completed',
          exercises: [
            ownExerciseView({
              sets: records
                .map(([id]) => loggedOwnSetView({ performanceId: id }))
                .concat(loggedOwnSetView({ performanceId: 'own-set-4' })),
            }),
          ],
        }),
        summary: {
          durationSeconds: 900,
          completedSetCount: 4,
          totalSetCount: 4,
          volume: [],
          personalRecords: records.map(([id, kind]) => ({
            setPerformanceId: id,
            exerciseName: 'Goblet squat',
            kind,
            repetitions: 10,
            load: kind === 'MostReps' ? null : 24,
            unit: kind === 'MostReps' ? null : 'Kilogram',
            estimatedMax: null,
            ruleKey: 'StrengthRecords',
            ruleVersion: 2,
          })),
          startingLines: [],
          finishedProgram: null,
        },
      }),
      'en-GB',
    );
    if (!read?.allowed) throw new Error('A workout was expected.');
    expect(read.workout.exercises[0].sets.map((set) => set.record)).toEqual([
      'StrongestSet',
      'HeaviestWeight',
      'MostReps',
      null,
    ]);
  });

  it('reads a version sent as a string, and no minutes under one', () => {
    const read = mapPastWorkout(detail(), 'en-GB');
    if (!read?.allowed) throw new Error('A workout was expected.');
    expect(read.workout.version).toBe(7);
    expect(read.workout.minutes).toBeNull();
    expect(read.workout.actions).toEqual({ canRemove: true, canCorrect: true });
  });

  it('names a coach’s workout’s program, as a program’s workout does, its actions still one’s own (CX11b2)', () => {
    const read = mapPastWorkout(
      detail({
        own: coachWorkoutView({ status: 'Completed', version: 9 }),
        programName: 'Full Body Starter',
      }),
      'en-GB',
    );
    if (!read?.allowed) throw new Error('A workout was expected.');
    expect(read.workout).toMatchObject({
      own: true,
      name: 'Day A',
      programName: 'Full Body Starter',
      actions: { canRemove: true, canCorrect: true },
    });
    // A workout of one's own with no session behind it names none.
    const plain = mapPastWorkout(detail(), 'en-GB');
    if (!plain?.allowed) throw new Error('A workout was expected.');
    expect(plain.workout.programName).toBeNull();
  });

  it('names the lines the workout started, as numbers, and none from a summary without them (CX42b)', () => {
    const line = {
      exerciseId: 'goblet',
      exerciseName: 'Goblet squat',
      unit: 'Kilogram' as const,
      setCount: '2',
      repetitions: '10',
      load: '24.5',
    };
    const read = mapPastWorkout(
      detail({ summary: { ...detail().summary!, startingLines: [line] } }),
      'en-GB',
    );
    if (!read?.allowed) throw new Error('A workout was expected.');
    expect(read.workout.startingLines).toEqual([
      {
        exerciseId: 'goblet',
        exercise: 'Goblet squat',
        unit: 'Kilogram',
        setCount: 2,
        repetitions: 10,
        load: 24.5,
      },
    ]);

    // None while it runs (no summary), and none from a read from before CX04.
    const running = mapPastWorkout(
      detail({ own: ownWorkoutView({ status: 'InProgress' }), summary: null }),
      'en-GB',
    );
    if (!running?.allowed) throw new Error('A workout was expected.');
    expect(running.workout.startingLines).toEqual([]);
    const older = mapPastWorkout(
      detail({ summary: { ...detail().summary!, startingLines: undefined as never } }),
      'en-GB',
    );
    if (!older?.allowed) throw new Error('A workout was expected.');
    expect(older.workout.startingLines).toEqual([]);
  });

  it('answers closed Training with its reason, and a read with no workout as none', () => {
    expect(
      mapPastWorkout(detail({ isAllowed: false, accessReason: 'Expired', own: null }), 'en-GB'),
    ).toEqual({
      allowed: false,
      reason: 'Expired',
    });
    expect(mapPastWorkout(detail({ own: null }), 'en-GB')).toBeNull();
  });

  it('takes from the address only what can be a workout’s id', () => {
    expect(pastWorkoutIdFrom('0b9c3d7e-58a1-4f53-9a51-3c1a8d2e7f10')).toBe(
      '0b9c3d7e-58a1-4f53-9a51-3c1a8d2e7f10',
    );
    expect(pastWorkoutIdFrom('own-1')).toBe('own-1');
    expect(pastWorkoutIdFrom('not an id')).toBeNull();
    expect(pastWorkoutIdFrom('../me')).toBeNull();
    expect(pastWorkoutIdFrom('')).toBeNull();
    expect(pastWorkoutIdFrom(null)).toBeNull();
  });
});
