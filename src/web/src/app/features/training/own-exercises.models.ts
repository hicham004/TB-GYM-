import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import { toNumber } from '../../core/api/api-client';
import type {
  ExerciseClassification,
  ExerciseLogging,
  OwnExercisesView,
  OwnExerciseView,
  WorkoutRoutineView,
} from '../../core/api/generated';
import { exerciseClassificationLabel, exerciseLoggingLabel } from '../../core/i18n/display-labels';
import { ownRefusal } from './own-workout.models';

/** An exercise of one's own's name, as the server keeps it (LIB-008): 2 to 80 characters, trimmed. */
export const OWN_EXERCISE_NAME_MIN = 2;
export const OWN_EXERCISE_NAME_MAX = 80;
/** The words a search reads, as the server's search reads them (LikePattern.EachWord). */
const SEARCH_WORDS = 8;

/**
 * The library's seven types in its own order (LIB-005, critique B9), copied here so the trainee's files never
 * load the coach's library models. An exercise of one's own takes no name of Other's own.
 */
export const OWN_EXERCISE_TYPES: readonly ExerciseClassification[] = [
  'Strength',
  'Power',
  'Conditioning',
  'Mobility',
  'Balance',
  'WarmUp',
  'Other',
];
/** The type a new one starts with, as the staff's sheet starts: most exercises a trainee adds are lifts. */
export const OWN_EXERCISE_FIRST_TYPE: ExerciseClassification = 'Strength';

/**
 * An exercise of one's own (the trainee fix plan's T11a and T11b, D4): its name, its type and how it is logged
 * (CX36b2, TRN-054) with the words for each, the version a change sends, and whether a set is logged on it, after
 * which its type and how it is logged stay as they are.
 */
export interface OwnExerciseCard {
  readonly id: string;
  readonly name: string;
  readonly type: ExerciseClassification;
  readonly typeLabel: string;
  readonly logging: ExerciseLogging;
  readonly loggingLabel: string;
  readonly version: number;
  readonly isLogged: boolean;
}

/** The way a new one starts with (L369): reps and a weight, as most exercises a trainee adds are lifts. */
export const OWN_EXERCISE_FIRST_LOGGING: ExerciseLogging = 'Reps';

/** Those kept in natural order of name, the house's number, how many are kept and whether one more fits. */
export interface OwnExerciseList {
  readonly exercises: readonly OwnExerciseCard[];
  readonly limit: number;
  readonly used: number;
  readonly canAdd: boolean;
}

export function mapOwnExercise(view: OwnExerciseView): OwnExerciseCard {
  return {
    id: view.exerciseId,
    name: view.name,
    type: view.type,
    typeLabel: exerciseClassificationLabel(view.type),
    logging: view.logging,
    loggingLabel: exerciseLoggingLabel(view.logging),
    version: toNumber(view.version),
    isLogged: view.isLogged,
  };
}

export function mapOwnExercises(view: OwnExercisesView): OwnExerciseList {
  return {
    exercises: view.exercises.map(mapOwnExercise),
    limit: toNumber(view.limit),
    used: toNumber(view.used),
    canAdd: view.canAdd,
  };
}

/** The server's order of name: ICU's root collation (`und-x-icu`), which sorts numbers digit by digit. */
const NAME_ORDER = new Intl.Collator('und');

/**
 * The list with this exercise added or changed in its place by name; a new one counts, and one more fits only
 * while the number has room (the server's answer to the next read is the same).
 */
export function withOwnExercise(list: OwnExerciseList, exercise: OwnExerciseCard): OwnExerciseList {
  const known = list.exercises.some((item) => item.id === exercise.id);
  const exercises = [...list.exercises.filter((item) => item.id !== exercise.id), exercise].sort(
    (a, b) => NAME_ORDER.compare(a.name, b.name),
  );
  const used = known ? list.used : list.used + 1;
  return { ...list, exercises, used, canAdd: list.canAdd && used < list.limit };
}

/** The list without this exercise: its place is free again (L11). */
export function withoutOwnExercise(list: OwnExerciseList, exerciseId: string): OwnExerciseList {
  if (!list.exercises.some((item) => item.id === exerciseId)) return list;
  const used = Math.max(0, list.used - 1);
  return {
    ...list,
    exercises: list.exercises.filter((item) => item.id !== exerciseId),
    used,
    canAdd: used < list.limit,
  };
}

/**
 * Whether a name holds every word of a search, in any order and case, as the server searches TB Gym's names
 * (LIB-006): an empty search holds every name.
 */
export function matchesOwnSearch(name: string, search: string): boolean {
  const words = search.trim().split(/\s+/).filter(Boolean).slice(0, SEARCH_WORDS);
  // Never the browser's own locale: a Turkish one lowers "I" to a dotless "ı", and "incline" would miss.
  const folded = name.toLowerCase();
  return words.every((word) => folded.includes(word.toLowerCase()));
}

/** "2 of 7 used". */
export function ownExercisesUsedLine(list: OwnExerciseList): string {
  return $localize`${list.used}:used: of ${list.limit}:limit: used`;
}

/** The limit in the server's own words, said where adding one was offered. */
export function ownExerciseLimitWords(list: OwnExerciseList): string {
  return list.limit === 1
    ? $localize`You can keep 1 exercise of your own. Remove it to add another.`
    : $localize`You can keep ${list.limit}:limit: exercises of your own. Remove one to add another.`;
}

/** "Remove {name}?": the removal's question, on the library page and in the picker's sheet (LIB-008). */
export function ownExerciseRemoveTitle(name: string): string {
  return $localize`Remove ${name}:name:?`;
}

/**
 * The words of removing one of one's own, the library page's and the picker's sheet's alike (the trainee fix plan's
 * T11b and CX21b3): what it keeps (LIB-008: archived when a workout names it), what a routine does without it
 * (TRN-036), the two answers, and what is said after.
 */
export const ownExerciseRemoveWords = {
  keeps: () => $localize`Workouts you did with it stay in your history.`,
  routines: () => $localize`Routines that have it start without it.`,
  confirm: () => $localize`Remove exercise`,
  cancel: () => $localize`Keep it`,
  done: () => $localize`Exercise removed.`,
  failed: () => $localize`The exercise couldn’t be removed. Try again.`,
} as const;

/** Whether a routine of the trainee names the exercise, among exercises in use or out of it alike. */
export function routineNames(
  routines: readonly Pick<WorkoutRoutineView, 'exercises'>[],
  exerciseId: string,
): boolean {
  return routines.some((routine) =>
    routine.exercises.some((item) => item.exerciseId === exerciseId),
  );
}

/** How long a name is as the server counts it: by characters, so an emoji is one. */
export function ownNameLength(name: string): number {
  return Array.from(name.trim()).length;
}

/** What is wrong with a typed name before it is sent; another of one's own already named so is one. */
export function ownNameIssues(
  name: string,
  kept: readonly OwnExerciseCard[],
  exceptId: string | null,
): string[] {
  const trimmed = name.trim();
  if (trimmed === '') return [$localize`Give the exercise a name.`];
  const length = ownNameLength(trimmed);
  if (length < OWN_EXERCISE_NAME_MIN || length > OWN_EXERCISE_NAME_MAX) {
    return [
      $localize`Give the exercise a name of ${OWN_EXERCISE_NAME_MIN}:least: to ${OWN_EXERCISE_NAME_MAX}:most: characters.`,
    ];
  }
  const key = ownNameKey(trimmed);
  return kept.some((item) => item.id !== exceptId && ownNameKey(item.name) === key)
    ? [ownNameTakenWords()]
    : [];
}

/**
 * A name as the server keeps it unique (OwnExerciseRule.NameKey, .NET's ToUpperInvariant): trimmed, each character
 * in capitals on its own, so "ß" stays "ß" where JavaScript would make it "SS" and refuse a name the server takes.
 */
function ownNameKey(name: string): string {
  return Array.from(name.trim(), (character) => {
    if (character === 'ı') return character;
    const upper = character.toUpperCase();
    return Array.from(upper).length === 1 ? upper : character;
  }).join('');
}

/** The one line under an exercise's type and how it's logged once a set is logged on it (CX36b2, L370). */
export function ownExerciseLockedLine(): string {
  return $localize`Sets are logged on it, so its type and how it’s logged stay as they are.`;
}

function ownNameTakenWords(): string {
  return $localize`You already have an exercise of your own with that name.`;
}

/** An exercise of one's own's code the screens answer in their own words. */
export type OwnExerciseRefusal = 'limit' | 'name-taken' | 'type-locked' | 'logging-locked';

export function ownExerciseRefusal(error: unknown): OwnExerciseRefusal | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
  switch ((error.error as { code?: string } | null)?.code) {
    case 'own_exercise_limit':
      return 'limit';
    case 'own_exercise_name_taken':
      return 'name-taken';
    case 'own_exercise_type_locked':
      return 'type-locked';
    case 'own_exercise_logging_locked':
      return 'logging-locked';
    default:
      return null;
  }
}

/**
 * A refused add (`add`), or a refused change or removal (`change`), of an exercise of one's own, in words the
 * trainee can act on: a 404 means the exercise is gone, or the house switched them off.
 */
export function ownExerciseRefusalWords(
  error: unknown,
  kind: 'add' | 'change',
  fallback: string,
): string {
  switch (ownExerciseRefusal(error)) {
    case 'name-taken':
      return ownNameTakenWords();
    case 'type-locked':
      return $localize`Sets are logged on this exercise now, so its type stays as it is.`;
    case 'logging-locked':
      // Another phone logged a set meanwhile (CX36b2): the sheet's own line under both locks (L370).
      return ownExerciseLockedLine();
    case 'limit':
      // The server's sentence names the number that holds now.
      return apiErrorMessage(error, fallback);
  }
  switch (ownRefusal(error)) {
    case 'changed':
      return $localize`This exercise changed on another phone or tab. It’s up to date now, so try again.`;
    case 'gone':
      return kind === 'add'
        ? $localize`Exercises of your own can’t be added now. TB Gym has switched them off.`
        : $localize`This exercise isn’t among yours anymore. It was removed on another phone or tab, or TB Gym switched exercises of your own off.`;
    case 'closed':
      return $localize`Training isn’t open for you right now, so your exercises can’t change.`;
    default:
      return apiErrorMessage(error, fallback);
  }
}
