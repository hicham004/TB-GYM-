import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  ClientWorkoutView,
  PreviousSetPerformanceView,
  RecordSetActualRequest,
  TrainingLoadUnit,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import { isOwnWorkout, setGuide } from './own-workout.models';
import { nullableNumeric } from './training-builder.models';

export interface WorkoutSetDraft {
  actualRepetitions: ClientSetView['actualRepetitions'];
  actualLoad: ClientSetView['actualLoad'];
  actualLoadUnit: ClientSetView['actualLoadUnit'];
  actualRpe: ClientSetView['actualRpe'];
  actualRir: ClientSetView['actualRir'];
  isCompleted: boolean;
  clientNote: ClientSetView['clientNote'];
  revision: number;
  dirty: boolean;
}

export type WorkoutSetDrafts = Readonly<Record<string, WorkoutSetDraft>>;

export interface WorkoutSetDraftSnapshot {
  revision: number;
  actualRepetitions: ClientSetView['actualRepetitions'];
  actualLoad: ClientSetView['actualLoad'];
  actualLoadUnit: ClientSetView['actualLoadUnit'];
  actualRpe: ClientSetView['actualRpe'];
  actualRir: ClientSetView['actualRir'];
  isCompleted: boolean;
  clientNote: ClientSetView['clientNote'];
}

/**
 * The drafts for a day read from the server. Typed work stays (TRN-017); every other set starts where
 * TRN-029 starts it, in the kg or lb the client chose for its workout, if they chose one.
 */
export function reconcileWorkoutSetDrafts(
  day: ClientTrainingDayResult,
  current: WorkoutSetDrafts,
  chosenUnits: ReadonlyMap<string, TrainingLoadUnit> = new Map(),
): WorkoutSetDrafts {
  const next: Record<string, WorkoutSetDraft> = {};

  for (const workout of day.workouts) {
    const unit = chosenUnits.get(workout.sessionId) ?? null;
    const own = isOwnWorkout(workout);
    for (const exercise of workout.exercises) {
      for (const set of exercise.sets) {
        if (!set.performanceId) {
          continue;
        }

        const draft = current[set.performanceId];
        next[set.performanceId] = draft?.dirty
          ? draft
          : draftFromSet(
              set,
              exercise,
              draft?.revision ?? 0,
              unit,
              own,
              guidedReps(workout, exercise, set),
            );
      }
    }
  }

  return next;
}

/**
 * The workout's kg or lb choice on its sets not yet logged (audit CLIENT-1), and on a logged set that holds no
 * load, whose box is in the workout's unit too; a set logged with a load keeps its own unit (T5b, E12).
 * Choosing is never an edit
 * and loses nothing: a load the client typed keeps its number and takes the unit chosen, and a set they
 * have not touched starts again where TRN-029 starts it in that unit. Kilograms and pounds are never
 * converted, so a set the coach wrote in the other unit starts with no load, and choosing back brings
 * the coach's number back.
 */
export function withWorkoutUnit(
  current: WorkoutSetDrafts,
  workout: ClientWorkoutView,
  unit: TrainingLoadUnit,
): WorkoutSetDrafts {
  const next: Record<string, WorkoutSetDraft> = { ...current };
  const own = isOwnWorkout(workout);
  for (const exercise of workout.exercises) {
    for (const set of exercise.sets) {
      const draft = set.performanceId ? current[set.performanceId] : undefined;
      if (!draft || keepsLoggedUnit(set)) continue;
      if (!draft.dirty) {
        next[set.performanceId!] = draftFromSet(
          set,
          exercise,
          draft.revision,
          unit,
          own,
          guidedReps(workout, exercise, set),
        );
      } else if (!blank(draft.actualLoad) && draft.actualLoadUnit !== unit) {
        // A new revision, so a save already on its way for the old unit cannot settle this draft. A draft
        // with no load sends no unit, so it has nothing to relabel and a save on its way still settles it.
        next[set.performanceId!] = { ...draft, actualLoadUnit: unit, revision: draft.revision + 1 };
      }
    }
  }

  return next;
}

/**
 * A set logged with a load keeps the unit it was logged in when edited (T5b, E12): its caption, its step and
 * what ✓ sends. One logged with no load has no unit of its own, so its box takes the workout's.
 */
export function keepsLoggedUnit(set: ClientSetView): boolean {
  return set.isCompleted && !blank(set.actualLoad) && set.actualLoadUnit !== null;
}

export function updateWorkoutSetDraft(
  current: WorkoutSetDrafts,
  performanceId: string,
  changes: Partial<Omit<WorkoutSetDraft, 'revision' | 'dirty'>>,
): WorkoutSetDrafts {
  const draft = current[performanceId];
  if (!draft) {
    return current;
  }

  return {
    ...current,
    [performanceId]: {
      ...draft,
      ...changes,
      revision: draft.revision + 1,
      dirty: true,
    },
  };
}

export function snapshotWorkoutSetDraft(
  current: WorkoutSetDrafts,
  performanceId: string,
): WorkoutSetDraftSnapshot | null {
  const draft = current[performanceId];
  if (!draft) {
    return null;
  }

  return {
    revision: draft.revision,
    actualRepetitions: draft.actualRepetitions,
    actualLoad: draft.actualLoad,
    actualLoadUnit: draft.actualLoadUnit,
    actualRpe: draft.actualRpe,
    actualRir: draft.actualRir,
    isCompleted: draft.isCompleted,
    clientNote: draft.clientNote,
  };
}

export function hasLoadUnitForActualLoad(
  snapshot: Pick<WorkoutSetDraftSnapshot, 'actualLoad' | 'actualLoadUnit'>,
  prescribedLoadUnit: ClientSetView['prescribedLoadUnit'],
): boolean {
  return (
    nullableNumeric(snapshot.actualLoad) === null ||
    Boolean(snapshot.actualLoadUnit ?? prescribedLoadUnit)
  );
}

/**
 * Whether ✓ asks "kg or lb?" first (TRN-016, the coachless plan's CX01): exactly where the guard above
 * would refuse, a box holding a load that neither the draft nor the set's prescription names a unit for.
 * Reps with no load, or a load in a named unit, never ask; the guard stays the last line behind it.
 */
export function wantsLoadUnit(
  draft: Pick<WorkoutSetDraft, 'actualLoad' | 'actualLoadUnit'> | null | undefined,
  prescribedLoadUnit: ClientSetView['prescribedLoadUnit'],
): boolean {
  return !!draft && !hasLoadUnitForActualLoad(draft, prescribedLoadUnit);
}

/**
 * What ✓ sends. Effort goes as RPE or as reps left, never both (STR-003): a saved set comes back
 * with both, RPE being canonical and reps left read from it, so RPE wins whenever it is there.
 */
export function toRecordSetRequest(
  snapshot: WorkoutSetDraftSnapshot,
  prescribedLoadUnit: ClientSetView['prescribedLoadUnit'],
  version: number,
): RecordSetActualRequest {
  const load = nullableNumeric(snapshot.actualLoad);
  const rpe = nullableNumeric(snapshot.actualRpe);
  return {
    repetitions: nullableNumeric(snapshot.actualRepetitions),
    load,
    loadUnit: load === null ? null : (snapshot.actualLoadUnit ?? prescribedLoadUnit),
    rpe,
    rir: rpe === null ? nullableNumeric(snapshot.actualRir) : null,
    isCompleted: snapshot.isCompleted,
    clientNote: snapshot.clientNote?.trim() || null,
    version,
  };
}

/**
 * A last time + step set (TRN-032) starts with its reps box empty (TRN-029 v2): it counts only with
 * the reps the client did, so one tap can never log the reps it asked for as reps done (decision 22).
 */
export function startsWithoutReps(set: Pick<ClientSetView, 'loadStrategy'>): boolean {
  return set.loadStrategy === 'LastTimeStep';
}

/**
 * Whether ✓ asks for the reps before anything is sent (TRN-029 v2): only on a last time + step set,
 * and only while its reps box holds no number. An empty box, nothing typed or a number that is not
 * one counts as missing; 0 is typed. Any other set logs as before, with reps or without. It is the
 * player's nudge, not a rule: the server still records a set sent without reps (notes plan N6a).
 */
export function repsMissing(
  set: Pick<ClientSetView, 'loadStrategy'>,
  draft: Pick<WorkoutSetDraft, 'actualRepetitions'> | null | undefined,
): boolean {
  if (!startsWithoutReps(set)) return false;
  return blank(draft?.actualRepetitions);
}

/**
 * A set of one's own whose boxes hold neither reps nor a weight (TRN-033, trainee fix plan T5a): ✓ asks
 * for the reps and sends nothing, as the server would refuse it. A weight alone, or reps alone, logs;
 * 0 is typed. A program's set is never asked so: a tick with nothing typed means something there.
 */
export function nothingTyped(
  draft: Pick<WorkoutSetDraft, 'actualRepetitions' | 'actualLoad'> | null | undefined,
): boolean {
  return blank(draft?.actualRepetitions) && blank(draft?.actualLoad);
}

/** A box with no number in it: empty, never typed, or something that is not a number. */
function blank(value: number | string | null | undefined): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    !Number.isFinite(Number(value))
  );
}

/** The same number in two places, the API's strings read as numbers; two empty ones match. */
function sameNumber(
  a: number | string | null | undefined,
  b: number | string | null | undefined,
): boolean {
  return blank(a) || blank(b) ? blank(a) && blank(b) : Number(a) === Number(b);
}

/** A load far above last time's heaviest set, in that load's unit (trainee fix plan T5a). */
export interface FarAboveLastTime {
  readonly load: number;
  readonly heaviest: number;
  readonly unit: TrainingLoadUnit;
}

/**
 * A load far above last time on a set of one's own (TRN-033, trainee fix plan T5a), which the player asks
 * about before it is logged: more than twice last time's heaviest set of the exercise and at least 10 kg
 * or 20 lb above it, in the load's own unit, since nothing is converted. Nothing is asked with no weight
 * last time in that unit, nor when a set already logged on the exercise in this workout holds this load
 * or more in that unit: the person said it was right once.
 */
export function farAboveLastTime(
  exercise: ClientExerciseView,
  draft: Pick<WorkoutSetDraft, 'actualLoad' | 'actualLoadUnit'> | null | undefined,
): FarAboveLastTime | null {
  const unit = draft?.actualLoadUnit;
  if (!draft || !unit || blank(draft.actualLoad)) return null;
  const load = Number(draft.actualLoad);
  const previous = exercise.previousPerformance;
  const sets = previous?.sets ?? [];
  const lastLoads = sets.length
    ? sets
        .filter((item) => item.loadUnit === unit && !blank(item.load))
        .map((item) => Number(item.load))
    : previous?.unit === unit && !blank(previous.bestLoad)
      ? [Number(previous.bestLoad)]
      : [];
  const heaviest = Math.max(0, ...lastLoads);
  const step = unit === 'Pound' ? 20 : 10;
  if (heaviest <= 0 || load <= 2 * heaviest || load - heaviest < step) return null;
  const said = exercise.sets.some(
    (set) =>
      set.isCompleted &&
      set.actualLoadUnit === unit &&
      !blank(set.actualLoad) &&
      Number(set.actualLoad) >= load,
  );
  return said ? null : { load, heaviest, unit };
}

/**
 * The effort a set would send that the server refuses (STR-004: RPE 5 to 10, reps left 0 to 5, each
 * in half steps), found before the round trip (audit CLIENT-5). Null when there is none to refuse.
 */
export function effortOutOfRange(
  draft: Pick<WorkoutSetDraftSnapshot, 'actualRpe' | 'actualRir'>,
): 'rpe' | 'rir' | null {
  const rpe = nullableNumeric(draft.actualRpe);
  if (rpe !== null) return halfStepWithin(rpe, 5, 10) ? null : 'rpe';
  const rir = nullableNumeric(draft.actualRir);
  return rir === null || halfStepWithin(rir, 0, 5) ? null : 'rir';
}

function halfStepWithin(value: number, minimum: number, maximum: number): boolean {
  return (
    Number.isFinite(value) && value >= minimum && value <= maximum && Number.isInteger(value * 2)
  );
}

export function applyWorkoutSetSave(
  current: WorkoutSetDrafts,
  response: WorkoutSetSaveView,
  submittedRevision: number,
): WorkoutSetDrafts {
  const draft = current[response.setPerformanceId];
  if (!draft || draft.revision !== submittedRevision) {
    return current;
  }

  return {
    ...current,
    [response.setPerformanceId]: {
      actualRepetitions: response.actualRepetitions,
      actualLoad: response.actualLoad,
      actualLoadUnit: response.actualLoadUnit,
      actualRpe: response.actualRpe,
      actualRir: response.actualRir,
      isCompleted: response.isCompleted,
      clientNote: response.clientNote,
      revision: draft.revision,
      dirty: false,
    },
  };
}

export function applyWorkoutSetSaveToDay(
  day: ClientTrainingDayResult,
  response: WorkoutSetSaveView,
): ClientTrainingDayResult {
  return {
    ...day,
    workouts: day.workouts.map((workout) =>
      workout.workoutExecutionId !== response.workoutExecutionId
        ? workout
        : {
            ...workout,
            executionVersion: response.executionVersion,
            exercises: workout.exercises.map((exercise) => ({
              ...exercise,
              sets: exercise.sets.map((set) =>
                set.performanceId !== response.setPerformanceId
                  ? set
                  : {
                      ...set,
                      actualRepetitions: response.actualRepetitions,
                      actualLoad: response.actualLoad,
                      actualLoadUnit: response.actualLoadUnit,
                      actualRpe: response.actualRpe,
                      actualRir: response.actualRir,
                      isCompleted: response.isCompleted,
                      clientNote: response.clientNote,
                    },
              ),
            })),
          },
    ),
  };
}

/** What the client did on this set last time: the same set position, on the exercise done now. */
export function previousSetFor(
  exercise: ClientExerciseView,
  set: ClientSetView,
): PreviousSetPerformanceView | null {
  return exercise.previousPerformance?.sets?.find((item) => item.position === set.position) ?? null;
}

/**
 * The nearest set logged above this one on the same exercise that holds reps or a weight: where a set of
 * one's own starts when last time has nothing for it (TRN-029, trainee fix plan T5a). Logged values
 * only, never what another box holds.
 */
export function loggedSetAbove(
  exercise: ClientExerciseView,
  set: ClientSetView,
): ClientSetView | null {
  for (let index = exercise.sets.indexOf(set) - 1; index >= 0; index--) {
    const above = exercise.sets[index];
    if (above.isCompleted && (!blank(above.actualRepetitions) || !blank(above.actualLoad))) {
      return above;
    }
  }
  return null;
}

/**
 * The number of the set above whose logged numbers this set's boxes hold, so the line beside them reads
 * "Same as set 1" rather than "Last time —" (trainee fix plan T5a): a set of one's own not yet logged,
 * with nothing last time, whose reps, weight and unit are the set above's. Null otherwise.
 */
export function copiedSetNumber(
  workout: ClientWorkoutView,
  exercise: ClientExerciseView,
  set: ClientSetView,
  draft: WorkoutSetDraft | null | undefined,
): number | null {
  if (!isOwnWorkout(workout) || workout.status === 'Completed' || set.isCompleted || !draft) {
    return null;
  }
  if (previousSetFor(exercise, set)) return null;
  const above = loggedSetAbove(exercise, set);
  if (!above) return null;
  const sameLoad = blank(above.actualLoad)
    ? blank(draft.actualLoad)
    : sameNumber(draft.actualLoad, above.actualLoad) &&
      draft.actualLoadUnit === above.actualLoadUnit;
  return sameLoad && sameNumber(draft.actualRepetitions, above.actualRepetitions)
    ? exercise.sets.indexOf(above) + 1
    : null;
}

/**
 * The unit the workout's kg/lb choice starts on (TRN-029 v3), when no tap in this workout chose one:
 * the coach's, else the unit of the last load logged in this workout (by the sets' order, since a set
 * carries no time), else the one last time's loads brought into the drafts, else the account's unit
 * when the person chose it (`accountUnit`). With none of them the choice starts empty, never on a
 * guess (TRN-016).
 */
export function startingWorkoutUnit(
  workout: ClientWorkoutView,
  drafts: WorkoutSetDrafts,
  accountUnit: TrainingLoadUnit | null = null,
): TrainingLoadUnit | null {
  const sets = workout.exercises.flatMap((exercise) => exercise.sets);
  return (
    sets.find((set) => set.prescribedLoadUnit)?.prescribedLoadUnit ??
    sets.filter((set) => set.isCompleted && set.actualLoad != null && set.actualLoadUnit).at(-1)
      ?.actualLoadUnit ??
    sets
      .filter((set) => !set.isCompleted && set.performanceId)
      .map((set) => drafts[set.performanceId!])
      .find((draft) => draft?.actualLoad != null && draft.actualLoadUnit)?.actualLoadUnit ??
    accountUnit
  );
}

/**
 * A logged set keeps exactly what was logged; any other starts as `startingValues` say, in the unit
 * chosen for its workout when there is one. A load saved earlier without logging the set stays, unless
 * it is in the other unit.
 */
function draftFromSet(
  set: ClientSetView,
  exercise: ClientExerciseView,
  revision: number,
  unit: TrainingLoadUnit | null = null,
  own = false,
  guided: number | null = null,
): WorkoutSetDraft {
  const start = set.isCompleted ? null : startingValues(set, exercise, unit, own, guided);
  const saved =
    set.isCompleted || (set.actualLoad != null && (!unit || set.actualLoadUnit === unit));
  return {
    actualRepetitions: set.actualRepetitions ?? start?.repetitions ?? null,
    actualLoad: saved ? set.actualLoad : (start?.load ?? null),
    actualLoadUnit: saved
      ? set.actualLoadUnit
      : (unit ?? set.actualLoadUnit ?? start?.loadUnit ?? null),
    actualRpe: set.actualRpe,
    actualRir: set.actualRir,
    isCompleted: set.isCompleted,
    clientNote: set.clientNote,
    revision,
    dirty: false,
  };
}

/**
 * Where a set not yet logged starts (TRN-029, `PrescriptionThenLastTime` v2), so one tap on ✓ logs
 * it as the coach prescribed: the prescribed load and unit, and the prescribed reps (the lowest of a
 * range). Last time's numbers on the same set fill only what the prescription leaves open, and a
 * load only in the set's own unit. A swapped exercise keeps the prescribed reps but not the load,
 * which the coach wrote for another lift. Once the client chooses kg or lb for the workout, that is
 * the set's unit: the coach's load counts only when written in it, else last time's in it.
 * Version 2 (notes plan N6a): a last time + step set starts with no reps, neither the prescribed
 * ones nor last time's, so ✓ asks for the reps done; its load starts as any set's.
 * Trainee fix plan T5a: a set of one's own that last time has nothing for starts from the nearest set
 * logged above it, its load again only in the workout's unit.
 * Version 4 (trainee fix plan CX11b2, TRN-029): a guided set of a coach's workout starts its reps at its guide's
 * lowest, as a program's set starts at its prescription; its weight and unit start as any set of one's own, so the
 * guide never picks the unit.
 */
function startingValues(
  set: ClientSetView,
  exercise: ClientExerciseView,
  chosenUnit: TrainingLoadUnit | null,
  own: boolean,
  guided: number | null = null,
) {
  const previous =
    previousSetFor(exercise, set) ?? (own ? setAboveAsPrevious(exercise, set) : null);
  const unit = chosenUnit ?? set.prescribedLoadUnit;
  const previousLoad =
    previous?.load != null && (!unit || previous.loadUnit === unit) ? previous : null;
  const coachLoad =
    exercise.wasSubstituted || (chosenUnit && set.prescribedLoadUnit !== chosenUnit)
      ? null
      : set.prescribedLoad;
  return {
    repetitions: startsWithoutReps(set)
      ? null
      : (set.prescribedRepetitionsMinimum ??
        set.prescribedRepetitionsMaximum ??
        guided ??
        previous?.repetitions ??
        null),
    load: coachLoad ?? previousLoad?.load ?? null,
    loadUnit: unit ?? previousLoad?.loadUnit ?? null,
  };
}

/** The reps a guided set of a coach's workout starts at (v4): its guide's lowest, else its only number; else none. */
function guidedReps(
  workout: ClientWorkoutView,
  exercise: ClientExerciseView,
  set: ClientSetView,
): number | null {
  const guide = setGuide(workout, exercise, set);
  return guide
    ? (nullableNumeric(guide.repetitionsMinimum) ?? nullableNumeric(guide.repetitionsMaximum))
    : null;
}

/** The set logged above, read as last time's set is, so its load follows the same unit rule. */
function setAboveAsPrevious(
  exercise: ClientExerciseView,
  set: ClientSetView,
): PreviousSetPerformanceView | null {
  const above = loggedSetAbove(exercise, set);
  return above
    ? {
        position: set.position,
        repetitions: above.actualRepetitions,
        load: above.actualLoad,
        loadUnit: above.actualLoadUnit,
        rpe: null,
      }
    : null;
}
