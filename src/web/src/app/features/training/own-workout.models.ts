import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientWorkoutView,
  CoachWorkoutSourceView,
  MuscleGroup,
  OwnWorkoutView,
  PoolExerciseView,
  SessionGuideExerciseView,
  SessionGuideSetView,
} from '../../core/api/generated';
import { exerciseEquipmentLabel, muscleGroupLabel } from '../../core/i18n/display-labels';
import { trainingReadAccessLabel } from './training-read.models';

/**
 * A workout of one's own in the player (notes plan N9b3, TRN-033): the player's own workout shape with
 * nothing prescribed, so logging, last time, records and the finish summary run as for a program's
 * workout. Its session key is its own id, which no program session shares.
 */
export type OwnPlayedWorkout = ClientWorkoutView & {
  readonly own: true;
  /** The routine it was started from (T10a), whose finish screen offers "Update {name} to match" (T10b). */
  readonly sourceRoutineId: string | null;
  /**
   * A coach's workout's session (TRN-038, the trainee fix plan's CX11a2): its program, week and kind; null on any
   * other workout of one's own.
   */
  readonly source: CoachWorkoutSourceView | null;
  /**
   * Each guided exercise's guide (`SessionGuide` v1, CX11b2), by the exercise's performance id, its sets in their
   * order; an exercise added later has none. Read live from the session each time, never stored (ADR 0007).
   */
  readonly guides: Readonly<Record<string, SessionGuideExerciseView>>;
  /**
   * What each exercise's equipment says to the player (CX36a2, read live from the library), by the exercise's
   * performance id: whether its weight goes on as plates, and whether its weight is the body's own.
   */
  readonly equipment: Readonly<Record<string, OwnExerciseEquipment>>;
};

/** An exercise's equipment as the player reads it (the server's `takesPlates` and `bodyweight`, CX36a2). */
export interface OwnExerciseEquipment {
  /** Barbell, a specialty bar or Other (an exercise of one's own is Other): Plates belongs (L367). */
  readonly takesPlates: boolean;
  /** Bodyweight or none: the weight box asks for an added weight (L365). */
  readonly bodyweight: boolean;
}

/** The server's limits (TRN-024, TRN-033), so the buttons say so before the server refuses. */
export const OWN_EXERCISE_LIMIT = 40;
export const OWN_SET_LIMIT = 20;
/** The name a workout of one's own has until it is named (the server's `OwnWorkoutRule.Name`, T10a). */
export const OWN_WORKOUT_NAME = 'Workout';

/**
 * A workout's name as a trainee reads it (trainee fix plan CX03b2): a workout of one's own that nobody named
 * reads "Your workout", while the server keeps storing "Workout" and every comparison keeps the stored name.
 * A routine's name, the one given at the finish and a program session's name show as they are. The web cannot
 * tell a typed "Workout" from the stored one, so a workout named "Workout" by hand reads "Your workout" too.
 */
export function shownWorkoutName(name: string, own: boolean): string {
  return own && name === OWN_WORKOUT_NAME
    ? $localize`:an own workout nobody named|The name a workout of one's own shows until it is named:Your workout`
    : name;
}

/**
 * A muscle as TB Gym's exercise library names it to a trainee (CX03b2): the thighs in plain words, every other
 * muscle as `muscleGroupLabel` names it. The library, an exercise's page and the picker exist only in TB Gym's
 * own space; the coaches' library keeps the anatomy.
 */
export function poolMuscleLabel(value: MuscleGroup): string {
  switch (value) {
    case 'Quadriceps':
      return $localize`:a trainee's muscle name|Quadriceps in plain words:Front of thighs`;
    case 'Hamstrings':
      return $localize`:a trainee's muscle name|Hamstrings in plain words:Back of thighs`;
    case 'Adductors':
      return $localize`:a trainee's muscle name|Adductors in plain words:Inner thighs`;
    case 'Abductors':
      return $localize`:a trainee's muscle name|Abductors in plain words:Outer thighs`;
    default:
      return muscleGroupLabel(value);
  }
}

/**
 * The server's read of a workout of one's own as the player plays it. Nothing in it is prescribed; a coach's workout
 * (CX11b2) also carries its source and each exercise's guide, whose notes show where a coach's notes do, and the guide's
 * numbers stay apart from the prescribed fields, so they never pick a weight or a unit.
 */
export function ownWorkoutAsPlayed(view: OwnWorkoutView): OwnPlayedWorkout {
  const source = view.source ?? null;
  const guides: Record<string, SessionGuideExerciseView> = {};
  const equipment: Record<string, OwnExerciseEquipment> = {};
  for (const exercise of view.exercises) {
    equipment[exercise.performanceId] = {
      takesPlates: exercise.takesPlates === true,
      bodyweight: exercise.bodyweight === true,
    };
  }
  if (source) {
    for (const exercise of view.exercises) {
      if (exercise.guide) {
        guides[exercise.performanceId] = {
          ...exercise.guide,
          sets: [...exercise.guide.sets].sort((a, b) => Number(a.position) - Number(b.position)),
        };
      }
    }
  }
  return {
    own: true,
    sourceRoutineId: view.sourceRoutineId ?? null,
    source,
    guides,
    equipment,
    sessionId: view.workoutExecutionId,
    mesocycleId: '',
    workoutExecutionId: view.workoutExecutionId,
    name: view.name,
    coachNotes: null,
    status: view.status,
    executionVersion: view.version,
    startedAtUtc: view.startedAtUtc,
    durationSeconds: null,
    notes: view.notes,
    exercises: [...view.exercises]
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((exercise) => {
        const guide = guides[exercise.performanceId] ?? null;
        return {
          prescriptionId: exercise.performanceId,
          performanceId: exercise.performanceId,
          prescribedExerciseId: exercise.exerciseId,
          prescribedExerciseName: exercise.exerciseName,
          actualExerciseId: exercise.exerciseId,
          actualExerciseName: exercise.exerciseName,
          wasSubstituted: false,
          modificationPolicy: 'Locked' as const,
          alternatives: [],
          // A coach's workout's exercise note, where a program's coach note shows (CX11b2).
          coachNotes: guide?.note?.trim() || null,
          mediaAssetIds: exercise.mediaAssetIds,
          previousPerformance: exercise.previousPerformance,
          weightNote: null,
          // How to do it, as the pool reads it now (TRN-012, trainee fix plan T7).
          instructions: exercise.instructions ?? null,
          // How its sets are logged, as it was added (TRN-055, CX36b1): reps, seconds or minutes.
          loggedAs: exercise.loggedAs ?? ('Reps' as const),
          sets: [...exercise.sets]
            .sort((a, b) => Number(a.position) - Number(b.position))
            .map((set, index) => ({
              prescriptionId: set.performanceId,
              performanceId: set.performanceId,
              position: set.position,
              setType: 'Normal' as const,
              prescribedRepetitionsMinimum: null,
              prescribedRepetitionsMaximum: null,
              prescribedLoad: null,
              prescribedLoadUnit: null,
              loadStrategy: null,
              loadStep: null,
              prescribedTargetRpe: null,
              prescribedTargetRir: null,
              restSeconds: null,
              tempo: null,
              // The guide's note on this set (CX11b2), where a program's coach note on a set shows.
              coachNotes: guide?.sets[index]?.note?.trim() || null,
              actualRepetitions: set.actualRepetitions,
              actualLoad: set.actualLoad,
              actualLoadUnit: set.actualLoadUnit,
              actualRpe: set.actualRpe,
              actualRir: set.actualRir,
              isCompleted: set.isCompleted,
              clientNote: set.clientNote,
              actualDurationSeconds: set.actualDurationSeconds ?? null,
            })),
        };
      }),
  };
}

export function isOwnWorkout(
  workout: ClientWorkoutView | null | undefined,
): workout is OwnPlayedWorkout {
  return (workout as Partial<OwnPlayedWorkout> | null | undefined)?.own === true;
}

/**
 * An exercise's equipment in a workout of one's own (CX36b1); null on a program's workout, whose player keeps Plates
 * and its box's words as built (L365, L367), and on an exercise the read did not carry.
 */
export function ownExerciseEquipment(
  workout: ClientWorkoutView | null | undefined,
  exercise: ClientExerciseView,
): OwnExerciseEquipment | null {
  if (!isOwnWorkout(workout) || !exercise.performanceId) return null;
  return workout.equipment?.[exercise.performanceId] ?? null;
}

/** A coach's workout's session (CX11b2): set on a workout of one's own started from a house session alone. */
export function coachWorkoutSource(
  workout: ClientWorkoutView | null | undefined,
): CoachWorkoutSourceView | null {
  return isOwnWorkout(workout) ? (workout.source ?? null) : null;
}

/** The guide of an exercise of a coach's workout (CX11b2); null for any other exercise or workout. */
export function exerciseGuide(
  workout: ClientWorkoutView | null | undefined,
  exercise: ClientExerciseView,
): SessionGuideExerciseView | null {
  if (!isOwnWorkout(workout) || !workout.source || !exercise.performanceId) return null;
  return workout.guides?.[exercise.performanceId] ?? null;
}

/**
 * A set's own guide lines (CX11b2): the guide's set in the same place of the exercise's sets, which the start made one
 * for each set the session writes, warm-ups included. A set added beyond them has none.
 */
export function setGuide(
  workout: ClientWorkoutView | null | undefined,
  exercise: ClientExerciseView,
  set: ClientSetView,
): SessionGuideSetView | null {
  const guide = exerciseGuide(workout, exercise);
  if (!guide) return null;
  const index = exercise.sets.findIndex((item) => item.performanceId === set.performanceId);
  return index >= 0 ? (guide.sets[index] ?? null) : null;
}

/**
 * The exercise a workout opens on (trainee fix plan T5a): the one named (the exercise page's "Add to your
 * workout" names the row it added, and since UI plan R7.3 the plate during a rest names the exercise the
 * player was left on), else the first holding numbers typed and not logged (CX05b2: kept while the app is
 * open), else the exercise last shown while the app is open (CX45a, any running workout), else, for a workout
 * of one's own, the first with work left, a set still to log or none yet, else the last, where Finish is. A
 * program's workout opens on the first otherwise, and a finished one always does. An exercise named or last
 * shown that is no longer in the workout falls through to the next rule.
 */
export function landingExerciseIndex(
  workout: ClientWorkoutView,
  performanceId: string | null = null,
  holdsTyped: (set: ClientSetView) => boolean = () => false,
  lastShown: string | null = null,
): number {
  if (workout.status === 'Completed') return 0;
  const named = performanceId
    ? workout.exercises.findIndex((exercise) => exercise.performanceId === performanceId)
    : -1;
  if (named >= 0) return named;
  const typed = workout.exercises.findIndex((exercise) => exercise.sets.some(holdsTyped));
  if (typed >= 0) return typed;
  const shown = lastShown
    ? workout.exercises.findIndex((exercise) => exercise.performanceId === lastShown)
    : -1;
  if (shown >= 0) return shown;
  if (!isOwnWorkout(workout)) return 0;
  const open = workout.exercises.findIndex(
    (exercise) => !exercise.sets.length || exercise.sets.some((set) => !set.isCompleted),
  );
  return open >= 0 ? open : Math.max(0, workout.exercises.length - 1);
}

/** Whether a note on the workout names this exercise, which then stays in it (TRN-033). */
export function exerciseHasNote(
  workout: ClientWorkoutView,
  exercisePerformanceId: string,
): boolean {
  return workout.notes.some((note) => note.exercisePerformanceId === exercisePerformanceId);
}

/** The refusals of N9b2's routes, and T9a's and T9b's, that a screen answers in its own way. */
export type OwnRefusal =
  | 'in-progress'
  | 'daily-limit'
  | 'library-empty'
  | 'nothing-to-copy'
  | 'has-note'
  | 'limit'
  | 'not-last-set'
  | 'finished'
  | 'changed'
  | 'closed'
  | 'gone'
  | 'own-only'
  | 'not-finished'
  | 'not-logged'
  | 'released';

export function ownRefusal(error: unknown): OwnRefusal | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  if (error.status === 403) return 'closed';
  if (error.status === 404) return 'gone';
  if (error.status !== 409) return null;
  switch ((error.error as { code?: string } | null)?.code) {
    case 'own_workout_in_progress':
      return 'in-progress';
    case 'own_workout_daily_limit':
      return 'daily-limit';
    case 'exercise_library_empty':
      return 'library-empty';
    case 'own_workout_nothing_to_copy':
      return 'nothing-to-copy';
    case 'own_exercise_has_note':
      return 'has-note';
    case 'own_workout_limit':
      return 'limit';
    case 'own_workout_not_last_set':
      return 'not-last-set';
    case 'workout_immutable':
      return 'finished';
    case 'concurrency_conflict':
      return 'changed';
    case 'own_workout_only':
      return 'own-only';
    case 'own_workout_not_finished':
      return 'not-finished';
    case 'set_not_logged':
      return 'not-logged';
    case 'client_released':
      return 'released';
    default:
      return null;
  }
}

/** A refused start, from Today, Training or the player, in words the trainee can act on. */
export function startRefusalWords(error: unknown): string {
  switch (ownRefusal(error)) {
    case 'in-progress':
      return $localize`You have a workout you haven’t finished. Carry on with it, or finish it first.`;
    case 'daily-limit':
      return $localize`You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.`;
    case 'library-empty':
      // The web's own words, translatable, over the server's English (T4).
      return $localize`TB Gym hasn’t added any exercises yet, so there is nothing to log. Check back soon.`;
    case 'closed':
      return $localize`Training isn’t open for you right now, so a workout can’t be started.`;
    case 'gone':
      return $localize`Workouts of your own are for people who train with TB Gym.`;
    case 'nothing-to-copy':
      // The web's own words, true for both of the server's reasons, whose second still says "pool" (T3b).
      return $localize`That workout has no exercises in TB Gym’s exercise library to start from.`;
    default:
      return apiErrorMessage(error, $localize`The workout couldn’t be started. Try again.`);
  }
}

/** A refused change to a workout of one's own: an exercise or a set added or taken away. */
export function changeRefusalWords(error: unknown, fallback: string): string {
  switch (ownRefusal(error)) {
    case 'has-note':
      return $localize`This exercise has a note, so it stays in this workout.`;
    case 'not-last-set':
      return $localize`Only an exercise’s last set can be removed.`;
    case 'finished':
      return $localize`This workout was finished on another phone or tab, so it can’t change now.`;
    case 'changed':
      return $localize`This workout changed on another phone or tab. It’s up to date now, so try again.`;
    case 'closed':
      return $localize`Training isn’t open for you right now, so this workout can’t change.`;
    case 'gone':
      return $localize`That isn’t in this workout or in the exercise library anymore.`;
    default:
      return apiErrorMessage(error, fallback);
  }
}

/**
 * A refused discard (T9c), in the player's words: finished or changed elsewhere, as every change says it,
 * and a workout no longer there. The player offers Discard only on a running workout of one's own, so the
 * server's other refusals are not expected; its words stand if one comes.
 */
export function discardRefusalWords(error: unknown): string {
  switch (ownRefusal(error)) {
    case 'finished':
      return $localize`This workout was finished on another phone or tab, so it can’t be discarded now.`;
    case 'gone':
      return $localize`This workout isn’t here anymore. It was taken out on another phone or tab.`;
    default:
      return changeRefusalWords(error, $localize`The workout couldn’t be discarded. Try again.`);
  }
}

/**
 * Why Training is closed, to someone training in TB Gym's own space, who has no coach to contact (CLI-026):
 * the trainee's words of `trainingReadAccessLabel`, one vocabulary for every screen (T3b).
 */
export function ownTrainingClosedWords(reason: string): string {
  return trainingReadAccessLabel(reason, 'trainee');
}

/** A pool exercise's second line in the picker: its equipment and its main muscle, as the library reads them. */
export function poolExerciseDetail(exercise: PoolExerciseView): string {
  const parts: string[] = [];
  if (exercise.equipment !== 'None') parts.push(exerciseEquipmentLabel(exercise.equipment));
  const primary =
    exercise.muscles.find((muscle) => muscle.role === 'Primary') ?? exercise.muscles[0];
  if (primary) parts.push(poolMuscleLabel(primary.muscle));
  return parts.join(' · ');
}
