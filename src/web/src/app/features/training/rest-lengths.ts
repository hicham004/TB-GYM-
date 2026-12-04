import { inject, Injectable, signal } from '@angular/core';
import type { ClientExerciseView, ClientSetView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { coachWorkoutSource, type OwnPlayedWorkout, setGuide } from './own-workout.models';

/** The chip's lengths, in seconds (the trainee fix plan's CX12): 0 is "No timer". */
export const REST_CHOICES: readonly number[] = [0, 30, 60, 90, 120, 180, 240, 300];
/** An exercise's rest until one is chosen: the builder's rest for a lift that is not a main lift (TRN-005). */
export const REST_UNTIL_CHOSEN = 90;
/** The name the lengths are kept under on this phone (CLI-019's phone rule). */
export const REST_LENGTHS_KEPT = 'rest-lengths';
/** At most this many exercises are kept; the one chosen longest ago goes first. */
export const REST_LENGTHS_LIMIT = 200;

/**
 * How long a workout of one's own rests after each set (the trainee fix plan's CX12, TRN-033): a length per exercise
 * (the id a set is logged on, an exercise of one's own included), 1:30 until chosen, chosen on the exercise's chip and
 * kept on this phone alone through `KeptOnThisPhone` (one small list of exercise id and seconds, 0 for none, the one
 * chosen longest ago first). Nothing goes to the server and nothing prescribed is stored on a set, so TRN-033's checks
 * stay.
 *
 * The choices are read once and held in memory, and forgotten with the space and the session; storage that refuses
 * leaves 1:30, and a choice then holds in memory while the app is open. A coach's workout (CX11b2) rests a guided set
 * on its guide until a choice is made on that exercise there, which then holds over the guide for the rest of that
 * workout, in memory alone; the next coach's workout rests on its guide again. Provided in root, it loads with the
 * player's lazy file.
 */
@Injectable({ providedIn: 'root' })
export class RestLengths {
  private readonly kept = inject(KeptOnThisPhone);
  private readonly auth = inject(AuthStore);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  /** Moves at each choice and each forgetting, so a page reading the lengths reads them again. */
  private readonly changes = signal(0);
  /** The choices read for `readFor`, the one chosen longest ago first; null until read. */
  private lengths: Map<string, number> | null = null;
  private readFor: string | null = null;
  /** A coach's workout's choices, by workout and exercise row, while the app is open. */
  private readonly inWorkout = new Map<string, number>();

  constructor() {
    this.scope.onReset(() => this.forget());
  }

  /** The length an exercise rests after a set of one's own: its kept choice, else 1:30. */
  lengthOf(exerciseId: string | null | undefined): number {
    this.changes();
    return (exerciseId ? this.choices().get(exerciseId) : undefined) ?? REST_UNTIL_CHOSEN;
  }

  /** Keeps `seconds` for the exercise from its next set; a length off the chip changes nothing. */
  choose(exerciseId: string, seconds: number): void {
    if (!exerciseId || !REST_CHOICES.includes(seconds)) return;
    const lengths = this.choices();
    lengths.delete(exerciseId);
    lengths.set(exerciseId, seconds);
    for (const oldest of lengths.keys()) {
      if (lengths.size <= REST_LENGTHS_LIMIT) break;
      lengths.delete(oldest);
    }
    this.kept.keep(this.account(), REST_LENGTHS_KEPT, JSON.stringify([...lengths]));
    this.changes.update((count) => count + 1);
  }

  /**
   * The rest a set of one's own starts once it is logged: on a coach's workout the choice made on that exercise there,
   * else a guided set's rest on its guide (CX11b2); else the exercise's kept length. 0 starts none.
   */
  restAfter(workout: OwnPlayedWorkout, exercise: ClientExerciseView, set: ClientSetView): number {
    const here = this.chosenHere(workout, exercise);
    if (here !== null) return here;
    const guided = Number(setGuide(workout, exercise, set)?.restSeconds ?? 0);
    return guided > 0 ? guided : this.lengthOf(exercise.actualExerciseId);
  }

  /**
   * What the exercise's chip reads: the rest its next set to log would start, so a guided exercise reads its guide's
   * rest until a choice is made there. With every set logged, the next is one added beyond the guide.
   */
  nextRest(workout: OwnPlayedWorkout, exercise: ClientExerciseView): number {
    const next = exercise.sets.find((set) => !set.isCompleted);
    if (next) return this.restAfter(workout, exercise, next);
    return this.chosenHere(workout, exercise) ?? this.lengthOf(exercise.actualExerciseId);
  }

  /**
   * A choice on the exercise's chip: kept for the exercise as any choice is, and on a coach's workout held over its
   * guide for the rest of that workout.
   */
  chooseFor(workout: OwnPlayedWorkout, exercise: ClientExerciseView, seconds: number): void {
    if (!REST_CHOICES.includes(seconds)) return;
    const key = coachWorkoutSource(workout) ? workoutKey(workout, exercise) : null;
    if (key !== null) this.inWorkout.set(key, seconds);
    this.choose(exercise.actualExerciseId, seconds);
  }

  private chosenHere(workout: OwnPlayedWorkout, exercise: ClientExerciseView): number | null {
    this.changes();
    if (!coachWorkoutSource(workout)) return null;
    const key = workoutKey(workout, exercise);
    return key === null ? null : (this.inWorkout.get(key) ?? null);
  }

  /** The choices kept for the account signed in, read once; another account's are never read. */
  private choices(): Map<string, number> {
    const account = this.account() ?? null;
    if (this.lengths === null || this.readFor !== account) {
      this.lengths = keptLengths(this.kept.read(account, REST_LENGTHS_KEPT));
      this.readFor = account;
    }
    return this.lengths;
  }

  private account(): string | undefined {
    return this.auth.user()?.id;
  }

  /** Another space, a sign-out or an ended session: what is held goes, and the phone is read again next time. */
  private forget(): void {
    this.lengths = null;
    this.readFor = null;
    this.inWorkout.clear();
    this.changes.update((count) => count + 1);
  }
}

function workoutKey(workout: OwnPlayedWorkout, exercise: ClientExerciseView): string | null {
  const id = workout.workoutExecutionId;
  return id && exercise.performanceId ? `${id}|${exercise.performanceId}` : null;
}

/**
 * The kept list read back: each exercise id with a length on the chip, the one chosen longest ago first; anything else
 * counts as not chosen. A list longer than the limit keeps its latest choices.
 */
export function keptLengths(raw: string | null): Map<string, number> {
  const lengths = new Map<string, number>();
  if (raw === null) return lengths;
  let entries: unknown;
  try {
    entries = JSON.parse(raw);
  } catch {
    return lengths;
  }
  if (!Array.isArray(entries)) return lengths;
  for (const entry of entries) {
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [id, seconds] = entry as unknown[];
    if (typeof id !== 'string' || !id || typeof seconds !== 'number') continue;
    if (!REST_CHOICES.includes(seconds)) continue;
    lengths.delete(id);
    lengths.set(id, seconds);
  }
  for (const oldest of lengths.keys()) {
    if (lengths.size <= REST_LENGTHS_LIMIT) break;
    lengths.delete(oldest);
  }
  return lengths;
}
