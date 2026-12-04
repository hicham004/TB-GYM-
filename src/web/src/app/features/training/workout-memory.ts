import { inject, Injectable, untracked } from '@angular/core';
import type { TrainingLoadUnit } from '../../core/api/generated';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import type { WorkoutSetDraft } from './workout-set-drafts';

/** What the player keeps of one running workout when the person goes to another page of TB Gym (CX05b2). */
export interface KeptWorkout {
  readonly workoutExecutionId: string;
  readonly sessionId: string;
  /** A workout of one's own: today's read carries the one running, so one it no longer carries has ended. */
  readonly own: boolean;
  /** The sets changed and not logged, by set performance id, as the player held them. */
  readonly drafts: Readonly<Record<string, WorkoutSetDraft>>;
  /** The note box's words, as typed; empty when there are none. */
  readonly note: string;
  /** The kg or lb tapped for the workout, if one was (CLIENT-1). */
  readonly unit: TrainingLoadUnit | null;
  /** Kept sets whose More options was open. */
  readonly optionsOpen: readonly string[];
  /** Kept sets whose ✓ was out or ran out of time: the next read shows whether each landed (CX05a). */
  readonly unsettledSetIds: readonly string[];
  /** The note's words when a write was out or the note's ran out of time: the next read shows whether it landed. */
  readonly unsettledNote: string | null;
}

/** Where a running workout was left (CX45a): its exercise shown, and whether it is a workout of one's own. */
interface ShownPlace {
  readonly exercisePerformanceId: string;
  readonly own: boolean;
}

/**
 * Typed numbers wait while the app is open (the trainee fix plan's CX05b2, TRN-017). When the person goes from
 * the workout player to another page of TB Gym, the sets they changed and did not log, and the note box's words,
 * are kept here, in memory only, for that workout, account and space; the player takes them back when it shows
 * that workout again, still running. Nothing is written to the phone's storage, so a reload ends it.
 *
 * Kept by space and session as `ClientDayStore` is: a space switch, a sign-out (everywhere included), an ended
 * session and another account's sign-in all reset the tenant scope, which forgets everything at once (Q8 (a)).
 * Provided in root, it loads with the player's file: only the player imports it, so the first download does not
 * grow.
 *
 * It also keeps each running workout's exercise last shown (CX45a), so the player opens there again while the app
 * is open; it goes with the rest.
 */
@Injectable({ providedIn: 'root' })
export class WorkoutMemory {
  private readonly tenants = inject(TenantStore);
  private readonly context = inject(TenantContext);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly held = new Map<string, KeptWorkout>();
  /** The exercise last shown in each running workout, by workout execution id (CX45a). */
  private readonly places = new Map<string, ShownPlace>();
  private key: string | null = null;

  constructor() {
    this.scope.onReset(() => this.clear());
  }

  /** What is kept, workout by workout. */
  kept(): readonly KeptWorkout[] {
    return untracked(() => {
      this.follow();
      return [...this.held.values()];
    });
  }

  /** Keeps what the player holds of a workout, or forgets the workout with `null`. Others stay as they are. */
  keep(workoutId: string, work: KeptWorkout | null): void {
    untracked(() => {
      this.follow();
      if (this.key === null || work === null) {
        this.held.delete(workoutId);
        return;
      }
      this.held.set(workoutId, work);
    });
  }

  /** Hands what is kept for a workout back to the player, which holds it from then on; null when nothing is. */
  take(workoutId: string): KeptWorkout | null {
    return untracked(() => {
      this.follow();
      const work = this.held.get(workoutId) ?? null;
      this.held.delete(workoutId);
      return work;
    });
  }

  /** A workout finished or discarded, here or as a read shows it: nothing kept for it can be logged any more. */
  forget(workoutId: string): void {
    untracked(() => {
      this.follow();
      this.held.delete(workoutId);
      this.places.delete(workoutId);
    });
  }

  /** Notes the exercise shown in a running workout, by its performance id (CX45a); kept until the workout goes. */
  show(workoutId: string, exercisePerformanceId: string, own: boolean): void {
    untracked(() => {
      this.follow();
      if (this.key !== null) this.places.set(workoutId, { exercisePerformanceId, own });
    });
  }

  /** The exercise last shown in a workout while the app is open, or null. */
  lastShown(workoutId: string): string | null {
    return untracked(() => {
      this.follow();
      return this.places.get(workoutId)?.exercisePerformanceId ?? null;
    });
  }

  /** The workouts with an exercise last shown, so a read can forget those it shows ended. */
  shownWorkouts(): readonly { readonly workoutExecutionId: string; readonly own: boolean }[] {
    return untracked(() => {
      this.follow();
      return [...this.places].map(([workoutExecutionId, place]) => ({
        workoutExecutionId,
        own: place.own,
      }));
    });
  }

  /** Forgets what was kept for another space or session, whichever reset ran first. */
  private follow(): void {
    const tenant = this.tenants.selectedTenantId();
    const key = tenant === null ? null : `${tenant}|${this.context.epoch()}`;
    if (key !== this.key) {
      this.clear();
      this.key = key;
    }
  }

  private clear(): void {
    this.key = null;
    this.held.clear();
    this.places.clear();
  }
}
