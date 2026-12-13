import type {
  ClientSetView,
  ClientTrainingDayResult,
  SetLogging,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import type { WaitingBody, WaitingDrop, WaitingWrite } from './sets-waiting';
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
 * one TB Gym holds. The same day comes back when nothing waits in it.
 */
export function drawWaiting(
  day: ClientTrainingDayResult | null,
  writes: readonly WaitingWrite[],
  saving: ReadonlySet<string>,
): ClientTrainingDayResult | null {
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

/** The line under the workout's heading while its sets wait (item 6, the lead's call L396). */
export function waitingLineWords(sets: number): string {
  return sets === 1
    ? $localize`1 set is waiting for a signal. It’s sent by itself.`
    : $localize`${sets}:count: sets are waiting for a signal. They’re sent by themselves.`;
}

/** Finish with sets still waiting after the sender ran (L394). */
export function finishWaitingWords(sets: number): string {
  return sets === 1
    ? $localize`A set is still waiting for a signal. Finish once it’s saved.`
    : $localize`${sets}:count: sets are still waiting for a signal. Finish once they’re saved.`;
}

/** Sets saved in one run of the sender, said once with no moment (L395). */
export function savedLateWords(sets: number): string {
  return sets === 1 ? $localize`Set saved.` : $localize`${sets}:count: sets saved.`;
}

/** The leave question's sentence at a sign-out or an ended session while sets wait (item 6). */
export function leavingWaitingWords(sets: number): string {
  return sets === 1
    ? $localize`1 set you logged hasn’t reached TB Gym yet. If you leave now, it’s lost.`
    : $localize`${sets}:count: sets you logged haven’t reached TB Gym yet. If you leave now, they’re lost.`;
}

/**
 * Why writes were dropped for good, said once on the page's line (item 6); a set refused alone says the set's own words.
 * A plan that stopped starts with TB Gym's own sentence (CX20b3).
 */
export function dropWords(drop: WaitingDrop): string {
  const count = drop.sets;
  switch (drop.reason) {
    case 'finished':
      return count === 1
        ? $localize`This workout was finished on another phone or tab, so 1 set waiting here wasn’t saved.`
        : $localize`This workout was finished on another phone or tab, so ${count}:count: sets waiting here weren’t saved.`;
    case 'plan-closed': {
      const lost =
        count === 1
          ? $localize`1 set waiting here wasn’t saved.`
          : $localize`${count}:count: sets waiting here weren’t saved.`;
      return drop.message ? `${drop.message} ${lost}` : lost;
    }
    case 'closed':
      return count === 1
        ? $localize`You can’t log training in this space now, so 1 set waiting here wasn’t saved.`
        : $localize`You can’t log training in this space now, so ${count}:count: sets waiting here weren’t saved.`;
    case 'removed':
      return count === 1
        ? $localize`This workout was removed, so 1 set waiting here wasn’t saved.`
        : $localize`This workout was removed, so ${count}:count: sets waiting here weren’t saved.`;
    case 'refused':
      return $localize`This set wasn’t saved. Check its numbers and log it again.`;
  }
}

export const tooManyWaitingWords = () =>
  $localize`Too many sets are waiting for a signal. Find a signal so they’re saved, then log this one.`;

export const swapWaitingWords = () =>
  $localize`Sets are still waiting for a signal. Try again once they’re saved.`;

export const unkeptWords = () =>
  $localize`This phone isn’t keeping sets, so keep this page open until they’re saved.`;
