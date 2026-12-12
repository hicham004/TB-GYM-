import { formatDate } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import { toNumber } from '../../core/api/api-client';
import { houseTierName } from '../../core/i18n/house-tier-names';
import type {
  ClientWorkoutView,
  TrainingLoadUnit,
  WorkoutRoutinesView,
  WorkoutRoutineView,
} from '../../core/api/generated';
import { ownRefusal } from './own-workout.models';
import { bestSet } from './starting-lines.models';

/** A routine's name, as the server keeps it (TRN-036): 1 to 60 characters, once per trainee whatever its case. */
export const ROUTINE_NAME_MAX = 60;
/** The most sets an exercise of a routine carries, as a workout of one's own allows (TRN-024). */
const SET_LIMIT = 20;
/** Training's place for the routines, which Today's "All routines" opens. */
export const ROUTINES_FRAGMENT = 'routines';

/** One exercise of a routine as a start takes it: the exercise and how many empty sets it opens with. */
export interface RoutineStep {
  readonly exerciseId: string;
  readonly sets: number;
}

/**
 * A routine's best set as the server reads it (CX21a, the lead's call L260): the strongest set of its first exercise
 * still in use that the trainee lifted with a weight, in the unit lifted most recently, never converted.
 */
export interface RoutineBest {
  /** The library's name for the lift ("Deadlift"). */
  readonly exercise: string;
  readonly repetitions: number;
  /** As the server sends it: an exact decimal, never rounded here. */
  readonly load: number | string;
  readonly unit: TrainingLoadUnit;
}

/**
 * A saved routine (the trainee fix plan's T10a and T10b, D9): its name, the version a change sends, the steps a
 * start takes (an exercise taken out of the library stays on the server, and a start leaves it out, so it is
 * left out here too), the day a workout was last started from it, and its best set (CX21b2), null with none.
 */
export interface RoutineCard {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly steps: readonly RoutineStep[];
  readonly lastStartedOn: string | null;
  readonly best: RoutineBest | null;
}

/**
 * Every routine of the trainee in the order saved, with the number they may keep, whether one more fits, and the
 * number any paid plan keeps (CX21a's `paidLimit`), which Free's limit names (the coachless plan's default 12).
 */
export interface RoutineList {
  readonly routines: readonly RoutineCard[];
  readonly limit: number;
  readonly isFreeLimit: boolean;
  readonly canSave: boolean;
  readonly paidLimit: number;
}

export function mapRoutine(view: WorkoutRoutineView): RoutineCard {
  return {
    id: view.routineId,
    name: view.name,
    version: toNumber(view.version),
    steps: [...view.exercises]
      .filter((exercise) => exercise.inUse)
      .sort((a, b) => toNumber(a.position) - toNumber(b.position))
      .map((exercise) => ({ exerciseId: exercise.exerciseId, sets: toNumber(exercise.sets) })),
    lastStartedOn: view.lastStartedOn ?? null,
    best: view.best
      ? {
          exercise: view.best.exerciseName,
          repetitions: toNumber(view.best.repetitions),
          load: view.best.load,
          unit: view.best.unit,
        }
      : null,
  };
}

export function mapRoutines(view: WorkoutRoutinesView): RoutineList {
  return {
    routines: view.routines.map(mapRoutine),
    limit: toNumber(view.limit),
    isFreeLimit: view.isFreeLimit,
    canSave: view.canSave,
    paidLimit: toNumber(view.paidLimit),
  };
}

/**
 * The list with one routine saved or changed: in its place, or last as the server orders a new one. The routine is
 * the server's answer, so it carries the best that answer holds.
 */
export function withRoutine(list: RoutineList, routine: RoutineCard): RoutineList {
  const known = list.routines.some((item) => item.id === routine.id);
  const routines = known
    ? list.routines.map((item) => (item.id === routine.id ? routine : item))
    : [...list.routines, routine];
  return { ...list, routines, canSave: routines.length < list.limit };
}

/** "5 exercises", "1 exercise", or a routine none of whose exercises is in the library now. */
export function routineExercisesLine(routine: RoutineCard): string {
  const count = routine.steps.length;
  if (count === 0) return $localize`No exercise of it is in the library now`;
  return count === 1 ? $localize`1 exercise` : $localize`${count}:count: exercises`;
}

/** "last done Sun 15 Nov", from the house day a workout was last started from it; null before the first. */
export function routineLastDoneLine(routine: RoutineCard, locale: string): string | null {
  if (!routine.lastStartedOn) return null;
  const day = formatDate(`${routine.lastStartedOn}T12:00:00`, 'EEE d MMM', locale);
  return $localize`last done ${day}:day:`;
}

/**
 * Next up's best on Today (CX21b2, the lead's call L273): the lift under the library's name and the set as the app
 * writes sets ("125 kg × 3"), its spaces kept from breaking so the load and its unit wrap together. Null with none.
 */
export function routineBestWords(
  routine: Pick<RoutineCard, 'best'>,
  locale: string,
): { readonly exercise: string; readonly set: string } | null {
  const best = routine.best;
  if (best === null) return null;
  const set = bestSet(best.repetitions, best.load, best.unit, locale).replace(/ /g, '\u00a0');
  return { exercise: best.exercise, set };
}

/**
 * Next up on a logger's Today (the trainee fix plan's CX14d item 3): the routine started longest ago, by `lastStartedOn`
 * (TRN-036). One never started counts as oldest; ties keep the order saved. Null with no routine.
 */
export function nextUpRoutine(routines: readonly RoutineCard[]): RoutineCard | null {
  let chosen: RoutineCard | null = null;
  for (const routine of routines) {
    if (chosen === null || startedEarlier(routine, chosen)) chosen = routine;
  }
  return chosen;
}

/** `a` was last started strictly before `b`; never started is earliest of all. Days are `YYYY-MM-DD`. */
function startedEarlier(a: RoutineCard, b: RoutineCard): boolean {
  if (a.lastStartedOn === b.lastStartedOn) return false;
  if (a.lastStartedOn === null) return true;
  if (b.lastStartedOn === null) return false;
  return a.lastStartedOn < b.lastStartedOn;
}

/**
 * The routines Today offers (T10b's three): Next up first when there is one (CX14d), even past the first three saved,
 * then the others in the order saved.
 */
export function todayRoutineOrder(
  routines: readonly RoutineCard[],
  first: RoutineCard | null,
  count: number,
): RoutineCard[] {
  const rest = first ? routines.filter((routine) => routine.id !== first.id) : [...routines];
  return [...(first ? [first] : []), ...rest].slice(0, count);
}

/**
 * What stands in a save's place once the trainee keeps as many routines as they may, as the server's
 * `routine_limit` says it: Free's number with what Pro keeps (CX21b2, the coachless plan's default 12; both numbers
 * from the read, never typed), or a paid plan's alone.
 */
export function routineLimitWords(
  list: Pick<RoutineList, 'limit' | 'isFreeLimit' | 'paidLimit'>,
): string {
  const limit = list.limit;
  if (!list.isFreeLimit) {
    return $localize`You can keep ${limit}:limit: routines. Remove one to save another.`;
  }
  const free = houseTierName('Free');
  const pro = houseTierName('ProPlus');
  const paid = list.paidLimit;
  return limit === 1
    ? $localize`${free}:tier: keeps 1 routine. Remove it to save another. ${pro}:paidTier: keeps ${paid}:paidLimit:.`
    : $localize`${free}:tier: keeps ${limit}:limit: routines. Remove one to save another. ${pro}:paidTier: keeps ${paid}:paidLimit:.`;
}

/**
 * Before the limit on Free (the lead's call L271): "Routines saved: 2 of 3", the routines kept as the read counts
 * them (one whose exercises all left the library still counts). Null at the limit and under a paid plan.
 */
export function routineCountLine(
  list: Pick<RoutineList, 'routines' | 'limit' | 'isFreeLimit' | 'canSave'>,
): string | null {
  if (!list.isFreeLimit || !list.canSave) return null;
  return $localize`Routines saved: ${list.routines.length}:count: of ${list.limit}:limit:`;
}

/**
 * The steps saving this workout would give a routine, as the server takes them (T10a): its exercises in order,
 * each with the sets logged there, at least one and at most 20.
 */
export function workoutSteps(workout: ClientWorkoutView): readonly RoutineStep[] {
  return workout.exercises.map((exercise) => ({
    exerciseId: exercise.actualExerciseId,
    sets: Math.min(SET_LIMIT, Math.max(1, exercise.sets.filter((set) => set.isCompleted).length)),
  }));
}

/**
 * Whether a workout started from this routine came out different from it: another exercise, another order or
 * another number of sets logged (Hevy and Strong ask the same at the finish). The finish screen then offers
 * "Update {name} to match".
 */
export function differsFromRoutine(workout: ClientWorkoutView, routine: RoutineCard): boolean {
  const done = workoutSteps(workout);
  if (done.length !== routine.steps.length) return true;
  return done.some(
    (step, index) =>
      step.exerciseId !== routine.steps[index].exerciseId ||
      step.sets !== routine.steps[index].sets,
  );
}

/** A routine's code the screens answer in their own words. */
export type RoutineRefusal = 'limit' | 'empty' | 'name-taken';

export function routineRefusal(error: unknown): RoutineRefusal | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
  switch ((error.error as { code?: string } | null)?.code) {
    case 'routine_limit':
      return 'limit';
    case 'routine_empty':
      return 'empty';
    case 'routine_name_taken':
      return 'name-taken';
    default:
      return null;
  }
}

/** A refused start from a routine, in words the trainee can act on; the other refusals as any start's. */
export function routineStartRefusalWords(
  error: unknown,
  fallback: (error: unknown) => string,
): string {
  if (routineRefusal(error) === 'empty') {
    return $localize`None of this routine’s exercises is in the exercise library now, so there is nothing to start.`;
  }
  if (ownRefusal(error) === 'gone') {
    return $localize`This routine isn’t saved anymore. It was removed on another phone or tab.`;
  }
  return fallback(error);
}

/**
 * A refused save of a finished workout as a routine (`save`), or a refused rename, update or removal of one
 * (`change`): a 404 means the workout or the routine is gone.
 */
export function routineChangeRefusalWords(
  error: unknown,
  kind: 'save' | 'change',
  fallback: string,
): string {
  switch (routineRefusal(error)) {
    case 'name-taken':
      return $localize`You already have a routine with this name. Choose another name.`;
    case 'empty':
      return $localize`That workout has no exercises in the exercise library now, so there is nothing to save.`;
    case 'limit':
      // The server's sentence names the number that holds now, Free's or a paid plan's.
      return apiErrorMessage(error, fallback);
  }
  switch (ownRefusal(error)) {
    case 'changed':
      return $localize`This routine changed on another phone or tab. It’s up to date now, so try again.`;
    case 'gone':
      return kind === 'save'
        ? $localize`This workout isn’t in your history anymore, so it can’t be saved as a routine.`
        : $localize`This routine isn’t saved anymore. It was removed on another phone or tab.`;
    case 'closed':
      return $localize`Training isn’t open for you right now, so routines can’t change.`;
    case 'own-only':
      return $localize`Only a workout of your own can be saved as a routine.`;
    case 'not-finished':
      return $localize`Finish this workout before you save it as a routine.`;
    default:
      return apiErrorMessage(error, fallback);
  }
}
