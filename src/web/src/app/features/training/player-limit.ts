import { HttpErrorResponse } from '@angular/common/http';
import { EmptyError, type Observable, type Subscription } from 'rxjs';
import type { ClientSetView, ClientWorkoutView, SetLogging } from '../../core/api/generated';
import { nullableNumeric } from './training-builder.models';
import { toRecordSetRequest, type WorkoutSetDraftSnapshot } from './workout-set-drafts';

/**
 * How long the player waits on TB Gym for anything it waits on (TRN-017, the trainee fix plan's CX05a): a ✓,
 * a start, a change, a swap, the note, Finish, the reads and a demo's grant. On a gym floor a save that is never
 * answered used to wait as long as the browser did, with a grey tick and no word (the coachless review's B4).
 */
export const PLAYER_WAIT_MS = 8_000;

/** A write still out after this long says "Saving…"; a fast save never shows it. */
export const SAVING_SHOWN_AFTER_MS = 1_000;

/** TB Gym gave no answer within the player's limit; the request was dropped, but it may still have landed. */
export class PlayerTimeout extends Error {
  override readonly name = 'PlayerTimeout';

  constructor() {
    super('TB Gym did not answer within the player’s limit.');
  }
}

/**
 * Whether a failure was the player's limit running out, told apart from a refused connection before
 * `failureKind` reads the error: Angular's own `timeout` option, were one set, answers status 0 too.
 */
export function isPlayerTimeout(error: unknown): boolean {
  if (error instanceof PlayerTimeout) return true;
  return (
    error instanceof HttpErrorResponse &&
    error.status === 0 &&
    (error.error as { name?: unknown } | null)?.name === 'TimeoutError'
  );
}

/**
 * One limit over one wait, counted from when it is made: a ✓'s, made at the tap, covers its time in the queue, its
 * token and its set. A request still out when it ends is dropped (unsubscribing aborts it) and the wait fails with
 * a `PlayerTimeout`.
 */
export class PlayerDeadline {
  private readonly endsAt: number;

  constructor(limit = PLAYER_WAIT_MS) {
    this.endsAt = Date.now() + limit;
  }

  /**
   * The request's first answer within what is left of the limit; at the limit it is unsubscribed, which aborts it.
   * A race of our own rather than RxJS's `timeout`, which the bundler hoists into the first download.
   */
  answer<T>(request: Observable<T>): Promise<T> {
    // Spent already (a ✓ that waited its eight seconds in the queue): nothing is sent.
    if (this.left() === 0) return Promise.reject(new PlayerTimeout());
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      // Not const: an answer given while subscribing ends the wait before it is assigned.
      let subscription: Subscription | null = null;
      const end = (): boolean => {
        if (settled) return false;
        settled = true;
        clearTimeout(timer);
        subscription?.unsubscribe();
        return true;
      };
      const timer = setTimeout(() => {
        if (end()) reject(new PlayerTimeout());
      }, this.left());
      subscription = request.subscribe({
        next: (value) => {
          if (end()) resolve(value);
        },
        error: (error: unknown) => {
          if (end()) reject(error);
        },
        complete: () => {
          if (end()) reject(new EmptyError());
        },
      });
      // An answer given while subscribing ended the wait before the subscription was known.
      if (settled) subscription.unsubscribe();
    });
  }

  /**
   * A promise the player cannot cancel (the antiforgery token's read, the profile's shared read), raced
   * against what is left of the limit; it settles on its own afterwards and nothing waits for it.
   */
  settle<T>(pending: PromiseLike<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new PlayerTimeout()), this.left());
      Promise.resolve(pending).then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error: unknown) => {
          clearTimeout(timer);
          reject(error);
        },
      );
    });
  }

  private left(): number {
    return Math.max(0, this.endsAt - Date.now());
  }
}

/** A request's first answer within the player's limit of its own. */
export function withinLimit<T>(request: Observable<T>): Promise<T> {
  return new PlayerDeadline().answer(request);
}

/** The words a wait that ran out says, true whether or not the request landed: "may", never "not saved". */
export const playerTimeoutWords = {
  /** A ✓, on its set's line and the page's. */
  set: () =>
    $localize`TB Gym didn’t answer in time, so this set may not be saved. Your entries are still on this page. Tap the tick to try again.`,
  /** A change, a discard or a swap. */
  change: () =>
    $localize`TB Gym didn’t answer in time, so this may not have gone through. Check your connection and try again.`,
  start: () =>
    $localize`TB Gym didn’t answer in time, so the workout may not have started. Try again.`,
  /** "Save note" or "Send note"; a note to a coach is sent (D11). */
  note: (toCoach: boolean) =>
    toCoach
      ? $localize`TB Gym didn’t answer in time, so your note may not be sent. It’s still in the box.`
      : $localize`TB Gym didn’t answer in time, so your note may not be saved. It’s still in the box.`,
  /** The note sent first at Finish (CX04): nothing is finished. */
  noteAtFinish: (toCoach: boolean) =>
    toCoach
      ? $localize`TB Gym didn’t answer in time, so your note may not be sent and the workout isn’t finished yet. The note is still in the box.`
      : $localize`TB Gym didn’t answer in time, so your note may not be saved and the workout isn’t finished yet. The note is still in the box.`,
  finish: () => $localize`TB Gym didn’t answer in time, so your workout may not be finished.`,
};

/**
 * Whether TB Gym holds a set logged as this ✓ would send it, so a ✓ whose wait ran out had landed and nothing
 * is sent again for it (CX05a). Compared as the server stores it: numbers by value, effort as RPE or as reps left
 * (STR-003), a unit only with a load, a time by the exercise's way (CX36b1), a note trimmed.
 */
export function loggedAsTicked(
  snapshot: WorkoutSetDraftSnapshot,
  set: ClientSetView,
  prescribedLoadUnit: ClientSetView['prescribedLoadUnit'],
  loggedAs: SetLogging = 'Reps',
): boolean {
  const sent = toRecordSetRequest(snapshot, prescribedLoadUnit, 0, loggedAs);
  if (!set.isCompleted || !sent.isCompleted) return false;
  const load = nullableNumeric(set.actualLoad);
  return (
    sent.repetitions === nullableNumeric(set.actualRepetitions) &&
    (sent.durationSeconds ?? null) === nullableNumeric(set.actualDurationSeconds ?? null) &&
    sent.load === load &&
    (load === null || sent.loadUnit === set.actualLoadUnit) &&
    (sent.rpe !== null
      ? sent.rpe === nullableNumeric(set.actualRpe)
      : sent.rir !== null
        ? sent.rir === nullableNumeric(set.actualRir)
        : nullableNumeric(set.actualRpe) === null && nullableNumeric(set.actualRir) === null) &&
    (sent.clientNote ?? null) === (set.clientNote?.trim() || null)
  );
}

/**
 * The words of the newest note the person left on the workout as a whole (not on an exercise), or null: a note
 * sent at a wait that ran out is in when it is these words, and is not sent again (CX05a).
 */
export function newestOwnNote(workout: ClientWorkoutView): string | null {
  const own = workout.notes.filter(
    (note) => note.authorRole === 'Client' && note.exercisePerformanceId === null,
  );
  if (own.length === 0) return null;
  const newest = own.reduce((latest, note) =>
    Date.parse(note.createdAtUtc) >= Date.parse(latest.createdAtUtc) ? note : latest,
  );
  return newest.text.trim();
}

/**
 * How many rows of an exercise a workout holds: one added again shows as one more row, so an add whose wait ran
 * out had landed when the read holds more than the page showed at the tap.
 */
export function rowsOf(workout: ClientWorkoutView, exerciseId: string): number {
  return workout.exercises.filter((exercise) => exercise.actualExerciseId === exerciseId).length;
}

/** The sets an exercise row holds now, or null when the row is gone. */
export function setsOf(workout: ClientWorkoutView, performanceId: string): number | null {
  return (
    workout.exercises.find((exercise) => exercise.performanceId === performanceId)?.sets.length ??
    null
  );
}

/** Whether a set, by its performance id, is still in the workout. */
export function holdsSet(workout: ClientWorkoutView, setId: string): boolean {
  return workout.exercises.some((exercise) =>
    exercise.sets.some((set) => set.performanceId === setId),
  );
}
