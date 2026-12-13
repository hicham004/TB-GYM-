import type {
  ClientPersonalRecordView,
  ExerciseHistoryItem,
  MyExerciseHistoryResult,
} from '../app/core/api/generated';

/**
 * A trainee's own lift as CX37a's read sends it (STR-028), for the lift's page, Progress's lifts and the exercise's page
 * (the trainee fix plan's CX37b). Bench press on Free by default: no estimate on any set or record.
 */

/** One listed set: a bench press of 60 kg × 5 on Thu 3 Dec, in the workout `w-3`. */
export function liftSet(overrides: Partial<ExerciseHistoryItem> = {}): ExerciseHistoryItem {
  return {
    workoutExecutionId: 'w-3',
    date: '2026-12-03',
    prescribedExerciseId: 'bench',
    actualExerciseId: 'bench',
    wasSubstituted: false,
    repetitions: 5,
    load: '60.000',
    loadUnit: 'Kilogram',
    rpe: null,
    rir: null,
    estimatedOneRepMax: null,
    estimateMethodKey: null,
    volume: '300.000',
    note: null,
    durationSeconds: null,
    loggedAs: 'Reps',
    ...overrides,
  };
}

/** A standing record of the lift, as the records list builds it (TRN-019). */
export function liftRecord(
  overrides: Partial<ClientPersonalRecordView> = {},
): ClientPersonalRecordView {
  return {
    exerciseId: 'bench',
    exerciseName: 'Bench press',
    kind: 'StrongestSet',
    date: '2026-12-03',
    repetitions: 4,
    load: '65.000',
    unit: 'Kilogram',
    estimatedMax: null,
    ruleKey: 'StrengthRecords',
    ruleVersion: 2,
    ...overrides,
  };
}

/** The read's answer: the lift of the library, its records and a page of its sets (the total the sets' count). */
export function liftHistory(
  items: readonly ExerciseHistoryItem[],
  overrides: Partial<MyExerciseHistoryResult> = {},
  total = items.length,
): MyExerciseHistoryResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    exerciseId: 'bench',
    exerciseName: 'Bench press',
    isOwnExercise: false,
    records: [],
    history: { total, skip: 0, take: 100, items: [...items] },
    ...overrides,
  };
}

/**
 * Jana's five bench press workouts on Free (the demo's "stuck for three workouts"), newest first, three sets each: the
 * heaviest weight goes 62.5, 62.5, 65, 65, 65 kg from the oldest.
 */
export function benchWeeks(): ExerciseHistoryItem[] {
  const weeks: [string, string, number[]][] = [
    ['w-5', '2026-12-10', [60, 62.5, 65]],
    ['w-4', '2026-12-07', [60, 62.5, 65]],
    ['w-3', '2026-12-03', [60, 62.5, 65]],
    ['w-2', '2026-11-30', [57.5, 60, 62.5]],
    ['w-1', '2026-11-26', [55, 60, 62.5]],
  ];
  return weeks.flatMap(([workoutExecutionId, date, loads]) =>
    loads.map((load, index) =>
      liftSet({
        workoutExecutionId,
        date,
        load: load.toFixed(3),
        repetitions: index === 2 ? 4 : 5,
      }),
    ),
  );
}
