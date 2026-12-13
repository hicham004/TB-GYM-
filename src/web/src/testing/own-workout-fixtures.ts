import type {
  CoachWorkoutSourceView,
  ExercisePoolExerciseResult,
  ExercisePoolPage,
  OwnExercisesView,
  OwnExerciseView,
  OwnWorkoutExerciseView,
  OwnWorkoutSetView,
  OwnWorkoutView,
  PoolExerciseView,
  SessionGuideExerciseView,
  SessionGuideSetView,
  WorkoutNoteView,
  WorkoutRoutineExerciseView,
  WorkoutRoutinesView,
  WorkoutRoutineView,
} from '../app/core/api/generated';

/**
 * A workout of one's own (TRN-033, notes plan N9b3) as its routes answer it, and TB Gym's exercise pool
 * (LIB-006) its picker lists: generated-contract fixtures for the player, the picker and their models.
 * The workout is "Workout", the name the server gives every one, started on Fri 13 Nov 2026 at version 5
 * with Goblet squat and its one empty set.
 */

/** A pool exercise as the picker lists it; its id is what an exercise of the workout points at. */
export function poolExercise(
  name: string,
  overrides: Partial<PoolExerciseView> = {},
): PoolExerciseView {
  return {
    id: `pool-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    otherNames: [],
    classification: 'Strength',
    typeName: null,
    equipment: 'Barbell',
    movementPattern: 'Squat',
    muscles: [{ muscle: 'Quadriceps', role: 'Primary' }],
    instructions: null,
    demos: [],
    logging: 'Reps',
    ...overrides,
  };
}

/** The pool in name order: Bench press, Goblet squat with a video demo, Plank with no equipment. */
export const POOL_BENCH_PRESS = poolExercise('Bench press', {
  movementPattern: 'HorizontalPush',
  // The main muscle listed second: the picker's line still names it.
  muscles: [
    { muscle: 'Triceps', role: 'Secondary' },
    { muscle: 'Chest', role: 'Primary' },
  ],
});
export const POOL_GOBLET_SQUAT = poolExercise('Goblet squat', {
  equipment: 'Kettlebell',
  muscles: [
    { muscle: 'Quadriceps', role: 'Primary' },
    { muscle: 'Glutes', role: 'Secondary' },
  ],
  demos: [{ mediaAssetId: 'm-goblet-video', kind: 'Video' }],
});
export const POOL_PLANK = poolExercise('Plank', {
  equipment: 'None',
  movementPattern: 'Other',
  muscles: [{ muscle: 'Abdominals', role: 'Primary' }],
});

/** One page of the pool as `GET /api/exercise-pool` answers it while Training is open. */
export function poolPage(
  items: PoolExerciseView[],
  total: number = items.length,
): ExercisePoolPage {
  return { isAllowed: true, accessReason: 'Granted', total, items };
}

/** The pool's page and an exercise's page (notes plan N9b4): a demo that is a picture. */
export const POOL_DUMBBELL_ROW = poolExercise('Dumbbell row', {
  equipment: 'Dumbbell',
  movementPattern: 'HorizontalPull',
  muscles: [{ muscle: 'Back', role: 'Primary' }],
  demos: [{ mediaAssetId: 'm-row-photo', kind: 'Picture' }],
});
/** A demo that is a YouTube video, which opens on YouTube's own page (C18). */
export const POOL_ROMANIAN_DEADLIFT = poolExercise('Romanian deadlift', {
  movementPattern: 'Hinge',
  muscles: [{ muscle: 'Hamstrings', role: 'Primary' }],
  demos: [{ mediaAssetId: 'm-rdl-link', kind: 'VideoLink' }],
});
/**
 * Everything an exercise's page shows: the house's own type, the muscles it also works, instructions
 * over two lines, and three demos (a picture first, then a video, then a link).
 */
export const POOL_WALKING_LUNGE = poolExercise('Walking lunge', {
  classification: 'Other',
  typeName: 'Rehab',
  equipment: 'None',
  movementPattern: 'Locomotion',
  muscles: [
    { muscle: 'Quadriceps', role: 'Primary' },
    { muscle: 'Glutes', role: 'Secondary' },
    { muscle: 'Hamstrings', role: 'Secondary' },
  ],
  instructions: 'Step forward and lower the back knee.\nPush through the front heel to stand.',
  demos: [
    { mediaAssetId: 'm-lunge-photo', kind: 'Picture' },
    { mediaAssetId: 'm-lunge-video', kind: 'Video' },
    { mediaAssetId: 'm-lunge-link', kind: 'VideoLink' },
  ],
});

/** One exercise as `GET /api/exercise-pool/{id}` answers it: null when it is not in the pool. */
export function poolResult(
  exercise: PoolExerciseView | null,
  overrides: Partial<ExercisePoolExerciseResult> = {},
): ExercisePoolExerciseResult {
  return { isAllowed: true, accessReason: 'Granted', exercise, ...overrides };
}

export function ownSetView(overrides: Partial<OwnWorkoutSetView> = {}): OwnWorkoutSetView {
  return {
    performanceId: 'own-set-1',
    position: 1,
    actualRepetitions: null,
    actualLoad: null,
    actualLoadUnit: null,
    actualRpe: null,
    actualRir: null,
    isCompleted: false,
    clientNote: null,
    ...overrides,
  };
}

/** A set as logged: 24 kg × 10 unless told otherwise. */
export function loggedOwnSetView(overrides: Partial<OwnWorkoutSetView> = {}): OwnWorkoutSetView {
  return ownSetView({
    actualRepetitions: 10,
    actualLoad: 24,
    actualLoadUnit: 'Kilogram',
    isCompleted: true,
    ...overrides,
  });
}

export function ownExerciseView(
  overrides: Partial<OwnWorkoutExerciseView> = {},
): OwnWorkoutExerciseView {
  return {
    performanceId: 'own-exercise-1',
    exerciseId: POOL_GOBLET_SQUAT.id,
    exerciseName: POOL_GOBLET_SQUAT.name,
    position: 1,
    mediaAssetIds: [],
    previousPerformance: null,
    sets: [ownSetView()],
    ...overrides,
  };
}

export function ownWorkoutView(overrides: Partial<OwnWorkoutView> = {}): OwnWorkoutView {
  return {
    workoutExecutionId: 'own-1',
    name: 'Workout',
    date: '2026-11-13',
    status: 'InProgress',
    startedAtUtc: '2026-11-13T07:00:00Z',
    completedAtUtc: null,
    version: 5,
    exercises: [ownExerciseView()],
    notes: [],
    ...overrides,
  };
}

/**
 * A coach's workout (TRN-038, the trainee fix plan's CX11a2 and CX11b2): week 1's Day A of the followed Full Body
 * Starter, started from its session at version 3. Goblet squat has a warm-up set (10 reps, rest 1:00) and two working
 * sets of 10–12 reps leaving about 2 (RPE 8), rest 1:30, so "could lift about 14", with a note on the move and on its
 * last set; Dumbbell row has two sets of 8 at a typed 12 kg, rest 1:00, tempo 3-1-1. Nothing in it is prescribed: the
 * guide is read live from the session.
 */
export const COACH_WORKOUT_ID = 'own-coach-1';

export function coachSourceView(
  overrides: Partial<CoachWorkoutSourceView> = {},
): CoachWorkoutSourceView {
  return {
    kind: 'Starter',
    sessionId: 'starter-session-a',
    sessionName: 'Day A',
    sessionNote: 'Easy does it: the first week teaches the moves.',
    programName: 'Full Body Starter',
    weekNumber: 1,
    followId: 'starter-follow-1',
    guideRule: 'SessionGuide',
    guideVersion: 1,
    ...overrides,
  };
}

/** One set's guide: a working set of 10–12 reps leaving about 2 (RPE 8), rest 1:30, unless told. */
export function guideSetView(overrides: Partial<SessionGuideSetView> = {}): SessionGuideSetView {
  return {
    position: 1,
    isWarmUp: false,
    repetitionsMinimum: 10,
    repetitionsMaximum: 12,
    weight: null,
    weightUnit: null,
    rpe: 8,
    repsLeft: 2,
    restSeconds: 90,
    tempo: null,
    note: null,
    ...overrides,
  };
}

/** Goblet squat's guide: a warm-up set, then 2 × 10–12 at RPE 8, rest 1:30, "could lift about 14". */
export function gobletGuideView(
  overrides: Partial<SessionGuideExerciseView> = {},
): SessionGuideExerciseView {
  return {
    programExerciseId: 'program-exercise-goblet',
    note: 'Sit back, chest up.',
    workingSetCount: 2,
    warmUpSetCount: 1,
    repetitionsLow: 10,
    repetitionsHigh: 12,
    restSeconds: 90,
    weight: null,
    weightUnit: null,
    couldLiftAbout: 14,
    sets: [
      guideSetView({
        position: 1,
        isWarmUp: true,
        repetitionsMinimum: 10,
        repetitionsMaximum: 10,
        rpe: null,
        repsLeft: null,
        restSeconds: 60,
      }),
      guideSetView({ position: 2 }),
      guideSetView({ position: 3, note: 'Last one: slow on the way down.' }),
    ],
    ...overrides,
  };
}

/** Dumbbell row's guide: 2 × 8 at a typed 12 kg, rest 1:00, tempo 3-1-1, no effort and so no "could lift". */
export function rowGuideView(
  overrides: Partial<SessionGuideExerciseView> = {},
): SessionGuideExerciseView {
  const set = (position: number) =>
    guideSetView({
      position,
      repetitionsMinimum: 8,
      repetitionsMaximum: 8,
      weight: 12,
      weightUnit: 'Kilogram',
      rpe: null,
      repsLeft: null,
      restSeconds: 60,
      tempo: '3-1-1',
    });
  return {
    programExerciseId: 'program-exercise-row',
    note: null,
    workingSetCount: 2,
    warmUpSetCount: 0,
    repetitionsLow: 8,
    repetitionsHigh: 8,
    restSeconds: 60,
    weight: 12,
    weightUnit: 'Kilogram',
    couldLiftAbout: null,
    sets: [set(1), set(2)],
    ...overrides,
  };
}

/** Day A as every read of it answers while it runs: its source, and each exercise with its empty sets and guide. */
export function coachWorkoutView(overrides: Partial<OwnWorkoutView> = {}): OwnWorkoutView {
  const sets = (exercise: string, count: number) =>
    Array.from({ length: count }, (_, index) =>
      ownSetView({ performanceId: `${exercise}-set-${index + 1}`, position: index + 1 }),
    );
  return ownWorkoutView({
    workoutExecutionId: COACH_WORKOUT_ID,
    name: 'Day A',
    version: 3,
    source: coachSourceView(),
    exercises: [
      ownExerciseView({
        performanceId: 'coach-goblet',
        sets: sets('coach-goblet', 3),
        guide: gobletGuideView(),
      }),
      ownExerciseView({
        performanceId: 'coach-row',
        exerciseId: POOL_DUMBBELL_ROW.id,
        exerciseName: POOL_DUMBBELL_ROW.name,
        position: 2,
        sets: sets('coach-row', 2),
        guide: rowGuideView(),
      }),
    ],
    ...overrides,
  });
}

/** The trainee's own note: on the whole workout, or on the exercise it names. */
export function ownWorkoutNote(
  text: string,
  exercisePerformanceId: string | null = null,
): WorkoutNoteView {
  return {
    id: `note-${exercisePerformanceId ?? 'workout'}`,
    exercisePerformanceId,
    authorUserId: 'trainee-1',
    authorRole: 'Client',
    text,
    createdAtUtc: '2026-11-13T07:20:00Z',
  };
}

/**
 * A saved routine (the trainee fix plan's T10a and T10b) as `GET /api/training/me/routines` lists it: "Push day"
 * at version 1, Goblet squat with 3 sets, last started on Sun 15 Nov 2026.
 */
export function routineExerciseView(
  overrides: Partial<WorkoutRoutineExerciseView> = {},
): WorkoutRoutineExerciseView {
  return {
    exerciseId: POOL_GOBLET_SQUAT.id,
    exerciseName: POOL_GOBLET_SQUAT.name,
    position: 1,
    sets: 3,
    inUse: true,
    ...overrides,
  };
}

export function routineView(overrides: Partial<WorkoutRoutineView> = {}): WorkoutRoutineView {
  return {
    routineId: 'routine-1',
    name: 'Push day',
    version: 1,
    exercises: [routineExerciseView()],
    lastStartedOn: '2026-11-15',
    // CX21a's best set, which no screen reads before CX21b2: none unless told.
    best: null,
    ...overrides,
  };
}

/**
 * The trainee's routines on Free with the owner's number, 3 (D9), and room for one more unless told; Pro keeps 50
 * (CX21a's `paidLimit`, the coachless plan's default 12).
 */
export function routinesView(
  routines: WorkoutRoutineView[] = [routineView()],
  overrides: Partial<WorkoutRoutinesView> = {},
): WorkoutRoutinesView {
  return {
    routines,
    limit: 3,
    isFreeLimit: true,
    canSave: routines.length < 3,
    paidLimit: 50,
    ...overrides,
  };
}

/**
 * An exercise of the trainee's own (the trainee fix plan's T11a and T11b, D4) as `GET /api/exercise-library/me/own`
 * lists it: a name and a type, no set logged on it yet unless told.
 */
export function keptOwnExercise(
  name: string,
  overrides: Partial<OwnExerciseView> = {},
): OwnExerciseView {
  return {
    exerciseId: `own-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    type: 'Strength',
    version: 1,
    isLogged: false,
    logging: 'Reps',
    ...overrides,
  };
}

/** The trainee's exercises of their own with the owner's number, 7 (D4), and room for one more unless told. */
export function ownExercisesList(
  exercises: OwnExerciseView[] = [keptOwnExercise('Landmine press')],
  overrides: Partial<OwnExercisesView> = {},
): OwnExercisesView {
  return {
    exercises,
    limit: 7,
    used: exercises.length,
    canAdd: exercises.length < 7,
    ...overrides,
  };
}
