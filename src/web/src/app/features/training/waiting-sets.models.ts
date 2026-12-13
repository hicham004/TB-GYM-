import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  SetLogging,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import { isOwnWorkout, type OwnPlayedWorkout } from './own-workout.models';
import type { WaitingBody, WaitingChange, WaitingWrite } from './sets-waiting';
import { toRecordSetRequest, type WorkoutSetDraftSnapshot } from './workout-set-drafts';

/** What a ✓ queues (CX34b1): the body it would send, less the version, so CX36's time rides along as it is. */
export function waitingBody(
  snapshot: WorkoutSetDraftSnapshot,
  prescribedLoadUnit: ClientSetView['prescribedLoadUnit'],
  loggedAs: SetLogging,
): WaitingBody {
  const { version, ...body } = toRecordSetRequest(snapshot, prescribedLoadUnit, 0, loggedAs);
  void version;
  return body;
}

/** A waiting write read as the save it asks for, which the player draws and keeps its draft by (item 5). */
export function waitingAsSaved(write: WaitingWrite, version: number | string): WorkoutSetSaveView {
  const body = write.body;
  return {
    workoutExecutionId: write.workoutExecutionId,
    executionVersion: version,
    setPerformanceId: write.setPerformanceId,
    actualRepetitions: body.repetitions,
    actualLoad: body.load,
    actualLoadUnit: body.loadUnit,
    actualDurationSeconds: body.durationSeconds ?? null,
    actualRpe: body.rpe,
    actualRir: body.rir,
    isCompleted: body.isCompleted,
    clientNote: body.clientNote,
  };
}

/**
 * The day as the player draws it (CX34b1 item 7): TB Gym's, with each set still waiting on this phone holding its
 * newest queued numbers, logged. A set whose ✓ is within its eight seconds (`saving`) is drawn as TB Gym holds it, as
 * before; a finished workout as read. Nothing else changes, the version above all, so the next write goes out on the
 * one TB Gym holds. The same day comes back when nothing waits in it. In a workout of one's own the sets added and
 * removed on this phone are drawn first (CX34b3 item 5, `drawChanges`), so a ✓ on a stand-in is drawn on it too.
 */
export function drawWaiting(
  held: ClientTrainingDayResult | null,
  writes: readonly WaitingWrite[],
  saving: ReadonlySet<string>,
  changes: readonly WaitingChange[] = [],
): ClientTrainingDayResult | null {
  const day = drawChanges(held, changes);
  if (day === null || writes.length === 0) return day;
  const newest = new Map<string, WaitingWrite>();
  for (const write of writes) {
    if (!saving.has(write.setPerformanceId)) newest.set(write.setPerformanceId, write);
  }
  if (newest.size === 0) return day;
  let changed = false;
  const workouts = day.workouts.map((workout) => {
    const id = workout.workoutExecutionId;
    if (!id || workout.status === 'Completed') return workout;
    const holds = workout.exercises.some((exercise) =>
      exercise.sets.some((set) => newest.get(set.performanceId ?? '')?.workoutExecutionId === id),
    );
    if (!holds) return workout;
    changed = true;
    return {
      ...workout,
      exercises: workout.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) => {
          const write = newest.get(set.performanceId ?? '');
          if (!write || write.workoutExecutionId !== id) return set;
          const saved = waitingAsSaved(write, 0);
          return {
            ...set,
            actualRepetitions: saved.actualRepetitions,
            actualLoad: saved.actualLoad,
            actualLoadUnit: saved.actualLoadUnit,
            actualDurationSeconds: saved.actualDurationSeconds,
            actualRpe: saved.actualRpe,
            actualRir: saved.actualRir,
            isCompleted: saved.isCompleted,
            clientNote: saved.clientNote,
          };
        }),
      })),
    };
  });
  return changed ? { ...day, workouts } : day;
}

/**
 * A workout of one's own with Add set and Remove last set still waiting on this phone (CX34b3 item 5, TRN-060): each set
 * added is drawn empty at its exercise's end, under its stand-in id, in the order added, and each set whose removal
 * waits is drawn gone, a stand-in whose add was sent included. Nothing else changes; the same day comes back when
 * nothing of the kind waits in it.
 */
export function drawChanges(
  day: ClientTrainingDayResult | null,
  changes: readonly WaitingChange[],
): ClientTrainingDayResult | null {
  if (day === null || changes.length === 0) return day;
  let changed = false;
  const workouts = day.workouts.map((workout) => {
    const id = workout.workoutExecutionId;
    if (!id || workout.status === 'Completed' || !isOwnWorkout(workout)) return workout;
    const mine = changes.filter((change) => change.workoutExecutionId === id);
    if (mine.length === 0) return workout;
    const removed = new Set(
      mine.filter((change) => change.kind === 'remove').map((change) => change.setPerformanceId),
    );
    const exercises = workout.exercises.map((exercise) => {
      const added = mine.filter(
        (change) =>
          change.kind === 'add' &&
          change.exercisePerformanceId === exercise.performanceId &&
          !removed.has(change.setPerformanceId),
      );
      const kept = exercise.sets.filter((set) => !removed.has(set.performanceId ?? ''));
      if (added.length === 0 && kept.length === exercise.sets.length) return exercise;
      changed = true;
      return {
        ...exercise,
        sets: [
          ...kept,
          ...added.map((change, index) =>
            standInSet(change, kept.length + index, workout, exercise),
          ),
        ],
      };
    });
    return { ...workout, exercises };
  });
  return changed ? { ...day, workouts } : day;
}

/**
 * A set added on this phone as the player draws it: empty, as TB Gym adds one (TRN-033), under its stand-in id, with a
 * coach's workout's guide note for its place (CX11b2) as TB Gym's read would carry it.
 */
function standInSet(
  change: WaitingChange,
  index: number,
  workout: OwnPlayedWorkout,
  exercise: ClientExerciseView,
): ClientSetView {
  const guide = workout.guides[exercise.performanceId ?? '']?.sets[index] ?? null;
  return {
    prescriptionId: change.setPerformanceId,
    performanceId: change.setPerformanceId,
    position: index + 1,
    setType: 'Normal',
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
    coachNotes: guide?.note?.trim() || null,
    actualRepetitions: null,
    actualLoad: null,
    actualLoadUnit: null,
    actualRpe: null,
    actualRir: null,
    isCompleted: false,
    clientNote: null,
    actualDurationSeconds: null,
  };
}

// The words live in a file of their own, so Today's line says them without the player's drafts (CX34b2).
export {
  dropWords,
  finishWaitingWords,
  leavingWaitingWords,
  savedLateWords,
  swapWaitingWords,
  tooManyWaitingWords,
  unkeptWords,
  waitingLineWords,
} from './waiting-sets.words';
