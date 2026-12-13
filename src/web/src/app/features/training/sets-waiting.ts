import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  DestroyRef,
  effect,
  EnvironmentInjector,
  inject,
  Injectable,
  input,
  PLATFORM_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { firstValueFrom, type Observable, type Subscription } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { apiErrorMessage } from '../../core/api/api-error';
import type {
  ClientWorkoutDetailResult,
  RecordSetActualRequest,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone, SETS_WAITING } from '../../core/auth/kept-on-this-phone';
import { SetsLostAtEnd } from '../../core/auth/session-expiry';
import type { LeaveReason } from '../../core/forms/leave-guard';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { CsrfService } from '../../core/security/csrf.service';
import { newIdempotencyKey } from '../../core/security/idempotency-key';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiConfirm } from '../../ui/confirm';
import { UiDialog } from '../../ui/dialog';
import { OwnWorkoutApi } from './own-workout-api';

/** The name the waiting writes are kept under on this phone (CLI-019, TRN-059). */
export { SETS_WAITING };
/** How long each request waits on TB Gym: the player's eight seconds (`PLAYER_WAIT_MS`, CX05a). */
export const SEND_WAIT_MS = 8_000;
/** A run every this long while the page is in view and something of the chosen space waits. */
export const RUN_EVERY_MS = 15_000;
/** At most this many writes wait on one phone (the lead's call L398). */
export const MOST_WAITING = 500;

/** What a ✓ sends, less the version and the key, which the sender adds at each send. */
export type WaitingBody = Omit<RecordSetActualRequest, 'version' | 'idempotencyKey'>;

/** One ✓'s write, kept until TB Gym answers it (TRN-059). */
export interface WaitingWrite {
  /** The idempotency key, made at the ✓, which is the write's id too. */
  readonly key: string;
  readonly tenantId: string;
  readonly workoutExecutionId: string;
  readonly sessionId: string;
  readonly setPerformanceId: string;
  readonly body: WaitingBody;
  /** The workout's version the player held at the ✓. */
  readonly version: number;
  readonly queuedAt: string;
  /** Sent at least once: TB Gym may hold it, so its workout is read before it goes again. */
  readonly sent: boolean;
  /** The set's More options was open, so it opens again with its numbers when they come back. */
  readonly optionsOpen: boolean;
}

/** Why waiting writes were dropped for good (item 4): the whole workout's, or one set's. */
export type WaitingRefusal = 'finished' | 'plan-closed' | 'closed' | 'removed' | 'refused';

/** Writes dropped for good, kept until a player of that space says why. */
export interface WaitingDrop {
  readonly reason: WaitingRefusal;
  readonly tenantId: string;
  readonly workoutExecutionId: string;
  readonly sessionId: string;
  /** How many sets were waiting in what was dropped. */
  readonly sets: number;
  /** The set refused alone ('refused'), with its last write, whose numbers go back in its boxes. */
  readonly setPerformanceId: string | null;
  readonly last: WaitingWrite | null;
  /** TB Gym's own sentence, said for a plan that stopped (CX20b3). */
  readonly message: string;
}

/** How a ✓'s write ended, as the player waits for it within the tap's eight seconds. */
export type WaitingOutcome =
  | { readonly kind: 'saved'; readonly answer: WorkoutSetSaveView }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'dropped'; readonly drop: WaitingDrop }
  | { readonly kind: 'replaced' };

/** What the sender tells whoever listens (the player). */
export type WaitingEvent =
  | { readonly kind: 'saved'; readonly write: WaitingWrite; readonly answer: WorkoutSetSaveView }
  | { readonly kind: 'dropped'; readonly drop: WaitingDrop }
  | {
      readonly kind: 'read';
      readonly workoutExecutionId: string;
      readonly read: ClientWorkoutDetailResult;
    }
  | {
      readonly kind: 'ended';
      readonly saved: readonly WaitingWrite[];
      readonly waiting: readonly WaitingWrite[];
    };

/** What a ✓ asks the queue to keep: the write, before its key, its time and its sending are known. */
export type NewWaitingWrite = Omit<WaitingWrite, 'key' | 'queuedAt' | 'sent'>;

type Sent = 'saved' | 'dropped' | 'stop' | 'again' | 'skip';

/** What one run knows: the 409s in a row each workout met, and the workouts whose version it read or was answered. */
interface Run {
  readonly generation: number;
  readonly conflicts: Map<string, number>;
  readonly fresh: Set<string>;
}

class SendTimeout extends Error {}

/** A sign-out's sentence while sets wait, off the player (the lead's call L402). */
export function signOutWaitingWords(sets: number): string {
  return sets === 1
    ? $localize`1 set you logged hasn’t reached TB Gym yet. If you sign out now, it’s lost.`
    : $localize`${sets}:count: sets you logged haven’t reached TB Gym yet. If you sign out now, they’re lost.`;
}

/**
 * The question a sign-out asks while sets wait, from any page but the player's (CX34b2 item 2): made by the queue only
 * as it asks, in the kit's dialog, light, with "Stay" as the safe answer.
 */
@Component({
  selector: 'app-sign-out-waiting',
  imports: [UiConfirm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #question let-dialog>
      <app-confirm
        size="touch"
        [message]="message()"
        [confirmLabel]="signOut"
        [cancelLabel]="stay"
        (answer)="dialog.close($event)"
      />
    </ng-template>
  `,
})
export class SignOutWaiting {
  readonly message = input('');
  readonly question = viewChild.required<TemplateRef<unknown>>('question');
  protected readonly signOut = $localize`Sign out anyway`;
  protected readonly stay = $localize`Stay`;
}

/**
 * Sets in chalk (the trainee fix plan's CX34b1, Q13 (a), TRN-059): every ✓'s write waits here, in the page and on the
 * phone, until TB Gym answers it, and is sent again by itself under its idempotency key (TRN-058) when the signal
 * returns. One write at a time a workout, in the order queued, oldest workout first; a write whose version is unsure
 * goes after one read of its workout. Kept through `KeptOnThisPhone` under `sets-waiting`, for the signed-in account
 * alone: its memory empties at a sign-out, a new session or another account's sign-in, and its stored copy goes with
 * every wipe (Q8 (a)). A space switch keeps the writes; only the chosen space's are sent (the tenant interceptor sends
 * its id) and shown (L393).
 *
 * Provided in root and imported by the player and Today's line, from `core/`, the kit's dialog and the own-workout API
 * only; the client's bar loads its file on any page when the phone holds writes for the account, and starts it (CX34b2,
 * L399). It lives on once loaded, so sets are sent from any page. While anything waits a sign-out asks first, but over
 * the player, whose own question names them (L400); an ended session counts them for its notice (L401). Nothing of a
 * write (its numbers, its note, its key) goes into a log line, an analytics event, a notice or an error report.
 */
@Injectable({ providedIn: 'root' })
export class SetsWaiting {
  private readonly api = inject(ApiClient);
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly auth = inject(AuthStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly tenants = inject(TenantStore);
  private readonly unsavedWork = inject(UnsavedWork);
  private readonly dialogs = inject(UiDialog);
  private readonly environment = inject(EnvironmentInjector);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly state = signal<readonly WaitingWrite[]>([]);
  /** Every write waiting for the signed-in account, in every space, in the order queued. */
  readonly writes = this.state.asReadonly();
  private readonly unkeptState = signal(false);
  /** The browser refused the last keep (a private window, a full store): the writes wait in the page alone. */
  readonly unkept = this.unkeptState.asReadonly();

  /** The account whose writes are held; undefined before the first look. */
  private account: string | null | undefined = undefined;
  /** Moves at every change of account: an answer to an earlier account's write is dropped. */
  private generation = 0;
  /** The newest version known of each workout: an answer's, a read's, or what the player shows. */
  private readonly versions = new Map<string, number>();
  /** Workouts whose version is unsure (read back from the phone): read before their next write. */
  private readonly unsure = new Set<string>();
  /** Workouts the player holds for a write of its own (a swap, Finish, a change): the sender passes over them. */
  private readonly holds = new Map<string, number>();
  /** The request out for each workout, which a hold waits for. */
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly outcomes = new Map<string, (outcome: WaitingOutcome) => void>();
  private readonly listeners = new Set<(event: WaitingEvent) => void>();
  private drops: WaitingDrop[] = [];
  private chain: Promise<void> | null = null;
  private again = false;
  /** A 429's Retry-After: nothing is sent before then. */
  private notBefore = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  /** Players on screen: each asks its own question at a sign-out, naming the waiting sets (CX34b1). */
  private players = 0;
  private readonly anyWaiting = computed(() => this.state().length > 0);

  constructor() {
    // The account served follows the session: a sign-out, a new session or another account empties the memory.
    effect(() => {
      this.auth.user();
      untracked(() => this.follow());
    });
    // A space chosen again sends what waits for it.
    effect(() => {
      const tenant = this.tenants.selectedTenantId();
      untracked(() => {
        if (tenant !== null && this.waitingIn(tenant).length > 0) void this.run();
      });
    });
    // While anything waits a sign-out from any page asks first; a space switch keeps them (CX34b2 item 2, L393, L400).
    effect((onCleanup) => {
      if (!this.anyWaiting()) return;
      onCleanup(this.unsavedWork.register({ canLeave: (why) => this.askAtSignOut(why) }));
    });
    // An ended session counts what waits here, the page's alone included, before the wipe (L401).
    const lost = inject(SetsLostAtEnd);
    const count = () => this.setsWaitingAnywhere();
    lost.count = count;
    // Gone with its injector (a test's end): an answer still out changes nothing and keeps nothing.
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      ++this.generation;
      this.account = null;
      if (lost.count === count) lost.count = null;
    });
    if (!this.browser) return;
    const online = () => void this.run();
    const shown = () => {
      if (globalThis.document.visibilityState === 'visible') void this.run();
    };
    globalThis.addEventListener('online', online);
    globalThis.document.addEventListener('visibilitychange', shown);
    destroyRef.onDestroy(() => {
      globalThis.removeEventListener('online', online);
      globalThis.document.removeEventListener('visibilitychange', shown);
      if (this.timer !== null) clearTimeout(this.timer);
      this.timer = null;
      this.listeners.clear();
    });
  }

  /**
   * Starts the queue where a page loads it off the player (the client's bar, Today; CX34b2, L399): the writes kept for
   * the account are read back, and the sender runs when the chosen space has some.
   */
  start(): void {
    this.follow();
    if (this.waitingIn(untracked(() => this.tenants.selectedTenantId())).length > 0)
      void this.run();
  }

  /**
   * The player is on screen (CX34b1): its own leave question names the waiting sets, so a sign-out asks nothing more
   * here, one question, never two (L400). The returned call says it has gone.
   */
  playerAsks(): () => void {
    this.players++;
    let gone = false;
    return () => {
      if (gone) return;
      gone = true;
      this.players--;
    };
  }

  /** Keeps a ✓'s write and starts the sender; null when the phone already holds the most it keeps. */
  enqueue(write: NewWaitingWrite): {
    readonly key: string;
    readonly outcome: Promise<WaitingOutcome>;
  } | null {
    this.follow();
    const all = this.state();
    if (all.length >= MOST_WAITING) return null;
    const same = (item: WaitingWrite) =>
      item.tenantId === write.tenantId && item.setPerformanceId === write.setPerformanceId;
    const last = all.filter(same).at(-1);
    // A write never sent is replaced, with a fresh key; one sent stays, and the new write follows it.
    const replaced = last && !last.sent ? last : null;
    const added: WaitingWrite = {
      ...write,
      key: newIdempotencyKey(),
      queuedAt: new Date().toISOString(),
      sent: false,
    };
    this.state.set([...all.filter((item) => item !== replaced), added]);
    if (replaced) this.settle(replaced.key, { kind: 'replaced' });
    const outcome = new Promise<WaitingOutcome>((resolve) => this.outcomes.set(added.key, resolve));
    this.persist();
    void this.run();
    return { key: added.key, outcome };
  }

  /** The chosen space's writes waiting, or another space's. */
  waitingIn(tenantId: string | null): readonly WaitingWrite[] {
    if (tenantId === null) return [];
    return this.state().filter((item) => item.tenantId === tenantId);
  }

  /** How many sets of a workout wait: a set with two writes waiting counts once. */
  setsWaiting(workoutExecutionId: string): number {
    return new Set(
      this.state()
        .filter((item) => item.workoutExecutionId === workoutExecutionId)
        .map((item) => item.setPerformanceId),
    ).size;
  }

  /** How many sets wait on this phone for the account, in every space: what a sign-out would lose. */
  setsWaitingAnywhere(): number {
    return new Set(this.state().map((item) => `${item.tenantId}|${item.setPerformanceId}`)).size;
  }

  /** Whether the waiting writes outlast the browser session: kept in local storage (a kept sign-in, L392). */
  keptPastBrowser(): boolean {
    // With nobody signed in nothing is stored: the writes live in this page alone.
    return this.account !== null && !this.unkeptState() && this.kept.keepsLocally(SETS_WAITING);
  }

  /** The newest version of a workout the page knows, so the next write goes out on it. */
  saw(workoutExecutionId: string, version: number): void {
    // A version only moves on: a page drawn before an answer never takes the queue back to an older one.
    const known = this.versions.get(workoutExecutionId);
    if (known === undefined || version > known) this.versions.set(workoutExecutionId, version);
  }

  /** The newest version of a workout the queue has heard, from an answer, a read or the page; null for none. */
  version(workoutExecutionId: string): number | null {
    return this.versions.get(workoutExecutionId) ?? null;
  }

  /** Listens to the sender; the returned call stops it. */
  listen(listener: (event: WaitingEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The drops of a space not yet said, handed over once (CX34b1 item 6). */
  takeDrops(tenantId: string | null): readonly WaitingDrop[] {
    const mine = this.drops.filter((drop) => drop.tenantId === tenantId);
    this.drops = this.drops.filter((drop) => drop.tenantId !== tenantId);
    return mine;
  }

  /**
   * A write of the player's own that moves the workout's version (a swap, Finish, a change to a workout of one's own):
   * it waits for the request out for the workout, then holds the workout while it runs, so one workout never has two
   * writes out at once. What waits is sent once it lets go.
   */
  async hold<T>(workoutExecutionId: string, work: () => Promise<T>): Promise<T> {
    await this.inFlight.get(workoutExecutionId)?.catch(() => undefined);
    this.holds.set(workoutExecutionId, (this.holds.get(workoutExecutionId) ?? 0) + 1);
    try {
      return await work();
    } finally {
      const left = (this.holds.get(workoutExecutionId) ?? 1) - 1;
      if (left > 0) this.holds.set(workoutExecutionId, left);
      else this.holds.delete(workoutExecutionId);
      if (this.setsWaiting(workoutExecutionId) > 0) void this.run();
    }
  }

  /**
   * Runs the sender and waits for it within `limit` (Finish, a swap): how many sets of the workout still wait after it.
   */
  async flush(workoutExecutionId: string, limit = SEND_WAIT_MS): Promise<number> {
    if (this.setsWaiting(workoutExecutionId) === 0) return 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, limit);
    });
    try {
      await Promise.race([this.run(), patience]);
    } finally {
      clearTimeout(timer);
    }
    return this.setsWaiting(workoutExecutionId);
  }

  /**
   * One run of the sender, or the one under way with another after it: a ✓, the signal back, the page back in view,
   * the 15-second timer, the player's read of its workout. Resolves when the runs end.
   */
  run(): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    this.follow();
    if (this.chain) {
      this.again = true;
      return this.chain;
    }
    const chain = (async () => {
      let stopped: boolean;
      do {
        this.again = false;
        stopped = await this.runOnce();
        // With no signal another run at once would fail the same way: the next ✓, the signal or the timer starts it.
      } while (this.again && !stopped);
    })().finally(() => {
      if (this.chain === chain) this.chain = null;
      this.arm();
    });
    this.chain = chain;
    return chain;
  }

  /** One run: true when it stopped with writes left for a passing reason (no signal, a fault, a 429). */
  private async runOnce(): Promise<boolean> {
    const generation = this.generation;
    const tenant = untracked(() => this.tenants.selectedTenantId());
    const run: Run = { generation, conflicts: new Map(), fresh: new Set() };
    const saved: WaitingWrite[] = [];
    const resting = new Set<string>();
    let tokenFresh = false;
    let stopped = false;
    try {
      while (this.owns(generation, tenant)) {
        const next = this.nextWrite(tenant, resting);
        if (!next) break;
        if (Date.now() < this.notBefore) {
          stopped = true;
          break;
        }
        if (!tokenFresh) {
          // Before a run's first write the security token is fetched again (CX08, the antiforgery rule).
          try {
            await within(this.csrf.refresh());
          } catch {
            stopped = true;
            break;
          }
          if (!this.owns(generation, tenant)) break;
          tokenFresh = true;
        }
        const sent = await this.send(next, run);
        if (sent === 'saved') saved.push(next);
        else if (sent === 'skip') resting.add(next.workoutExecutionId);
        else if (sent === 'stop') {
          stopped = true;
          break;
        }
      }
    } finally {
      if (this.generation === generation) {
        const waiting = this.waitingIn(tenant);
        for (const write of waiting) this.settle(write.key, { kind: 'waiting' });
        this.emit({ kind: 'ended', saved, waiting });
      }
    }
    return stopped;
  }

  /** The chosen space's next write: the oldest workout's first, passing over a workout held or resting this run. */
  private nextWrite(tenant: string | null, resting: ReadonlySet<string>): WaitingWrite | null {
    let next: WaitingWrite | null = null;
    for (const write of this.waitingIn(tenant)) {
      const workout = write.workoutExecutionId;
      if (resting.has(workout) || this.holds.has(workout)) continue;
      // The first write of each workout is its next one; the oldest of those goes first.
      if (next === null || write.queuedAt < next.queuedAt) {
        const first = this.state().find((item) => item.workoutExecutionId === workout);
        if (first === write) next = write;
      }
    }
    return next;
  }

  private async send(write: WaitingWrite, run: Run): Promise<Sent> {
    const workoutId = write.workoutExecutionId;
    const out = this.sendNow(write, run);
    this.inFlight.set(workoutId, out);
    try {
      return await out;
    } finally {
      if (this.inFlight.get(workoutId) === out) this.inFlight.delete(workoutId);
    }
  }

  private async sendNow(write: WaitingWrite, run: Run): Promise<Sent> {
    const { generation, conflicts } = run;
    const workoutId = write.workoutExecutionId;
    // TB Gym may hold a write sent with no answer, or one read back from the phone: its workout is read first, once a
    // run, which gives the version TB Gym holds.
    if ((write.sent || this.unsure.has(workoutId)) && !run.fresh.has(workoutId)) {
      const read = await this.readWorkout(write, run);
      if (read !== 'read') return read;
    }
    if (!this.owns(generation, write.tenantId) || this.holds.has(workoutId)) return 'skip';
    const current = this.state().find((item) => item.key === write.key);
    if (!current) return 'dropped';
    if (!current.sent) this.replace(current, { ...current, sent: true });
    try {
      const answer = await within(
        this.api.recordMyTrainingSet(workoutId, write.setPerformanceId, {
          ...write.body,
          version: this.versions.get(workoutId) ?? write.version,
          idempotencyKey: write.key,
        }),
      );
      if (this.generation !== generation) return 'stop';
      conflicts.delete(workoutId);
      run.fresh.add(workoutId);
      this.versions.set(workoutId, Number(answer.executionVersion));
      this.remove((item) => item.key === write.key);
      this.settle(write.key, { kind: 'saved', answer });
      this.emit({ kind: 'saved', write, answer });
      return 'saved';
    } catch (error) {
      if (this.generation !== generation) return 'stop';
      return this.refused(write, error, run);
    }
  }

  /** Sorts a refusal (item 4): kept for the next run, sent again, or dropped for good. */
  private async refused(write: WaitingWrite, error: unknown, run: Run): Promise<Sent> {
    const { conflicts } = run;
    if (!(error instanceof HttpErrorResponse)) return 'stop';
    const status = error.status;
    const code = (error.error as { code?: string } | null)?.code;
    // No connection, a server fault, too many: kept, marked sent, for the next run. 401 too: the session's end wipes.
    if (status === 0 || status === 401 || status >= 500) return 'stop';
    if (status === 429) {
      const seconds = Number(error.headers?.get('Retry-After'));
      this.notBefore = Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0);
      return 'stop';
    }
    if (status === 409 && code === 'concurrency_conflict') {
      // Another phone or tab wrote to the workout: read it, then the same write again under its key; after two in a
      // row the workout waits for the next run (L397).
      const count = (conflicts.get(write.workoutExecutionId) ?? 0) + 1;
      conflicts.set(write.workoutExecutionId, count);
      if (count >= 2) return 'skip';
      const read = await this.readWorkout(write, run);
      return read === 'read' ? 'again' : read;
    }
    if (status === 409 && code === 'workout_immutable') return this.dropWorkout(write, 'finished');
    if (status === 409 && code === 'program_plan_closed')
      return this.dropWorkout(write, 'plan-closed', apiErrorMessage(error, ''));
    if (status === 403) return this.dropWorkout(write, 'closed');
    if (status === 404) return this.dropWorkout(write, 'removed');
    // A number TB Gym refuses, a key clash, anything else it refuses: that set's writes alone.
    return this.dropSet(write);
  }

  /**
   * One read of a workout (`OwnWorkoutApi.get`), handed to the player: the version TB Gym holds, and whether the
   * workout still runs and still holds the set.
   */
  private async readWorkout(write: WaitingWrite, run: Run): Promise<'read' | Sent> {
    const { generation } = run;
    const workoutId = write.workoutExecutionId;
    let read: ClientWorkoutDetailResult;
    try {
      read = await within(this.ownApi.get(workoutId));
    } catch (error) {
      if (this.generation !== generation) return 'stop';
      if (error instanceof HttpErrorResponse && error.status === 404)
        return this.dropWorkout(write, 'removed');
      if (error instanceof HttpErrorResponse && error.status === 403)
        return this.dropWorkout(write, 'closed');
      return 'stop';
    }
    if (this.generation !== generation) return 'stop';
    this.unsure.delete(workoutId);
    run.fresh.add(workoutId);
    const status = read.program?.status ?? read.own?.status ?? null;
    const version = read.program?.executionVersion ?? read.own?.version ?? null;
    if (version !== null) this.versions.set(workoutId, Number(version));
    this.emit({ kind: 'read', workoutExecutionId: workoutId, read });
    if (status === 'Completed') return this.dropWorkout(write, 'finished');
    const sets = [
      ...(read.program?.exercises ?? []).flatMap((exercise) => exercise.sets),
      ...(read.own?.exercises ?? []).flatMap((exercise) => exercise.sets),
    ];
    if (!sets.some((set) => set.performanceId === write.setPerformanceId))
      return this.dropSet(write);
    return 'read';
  }

  private dropWorkout(write: WaitingWrite, reason: WaitingRefusal, message = ''): Sent {
    const gone = this.remove((item) => item.workoutExecutionId === write.workoutExecutionId);
    this.dropped(gone, {
      reason,
      tenantId: write.tenantId,
      workoutExecutionId: write.workoutExecutionId,
      sessionId: write.sessionId,
      sets: new Set(gone.map((item) => item.setPerformanceId)).size,
      setPerformanceId: null,
      last: null,
      message,
    });
    return 'dropped';
  }

  private dropSet(write: WaitingWrite): Sent {
    const gone = this.remove(
      (item) =>
        item.tenantId === write.tenantId && item.setPerformanceId === write.setPerformanceId,
    );
    this.dropped(gone, {
      reason: 'refused',
      tenantId: write.tenantId,
      workoutExecutionId: write.workoutExecutionId,
      sessionId: write.sessionId,
      sets: 1,
      setPerformanceId: write.setPerformanceId,
      last: gone.at(-1) ?? write,
      message: '',
    });
    return 'dropped';
  }

  private dropped(gone: readonly WaitingWrite[], drop: WaitingDrop): void {
    for (const write of gone) this.settle(write.key, { kind: 'dropped', drop });
    this.drops = [...this.drops, drop];
    this.emit({ kind: 'dropped', drop });
  }

  /**
   * A sign-out from the account menu while sets wait, from any page (L400): "Stay" keeps everything and the person
   * signed in; "Sign out anyway" lets the sign-out wipe them. A space switch keeps them and asks nothing (L393).
   */
  private async askAtSignOut(why?: LeaveReason): Promise<boolean> {
    if (why !== 'sign-out' || this.players > 0) return true;
    const sets = this.setsWaitingAnywhere();
    if (sets === 0) return true;
    const host = createComponent(SignOutWaiting, { environmentInjector: this.environment });
    host.setInput('message', signOutWaitingWords(sets));
    host.changeDetectorRef.detectChanges();
    try {
      const dialog = this.dialogs.open<boolean>(host.instance.question(), {
        title: $localize`Sign out with sets not saved?`,
        closeLabel: $localize`Close`,
      });
      return (await firstValueFrom(dialog.closed, { defaultValue: undefined })) === true;
    } finally {
      host.destroy();
    }
  }

  /** Next run in 15 seconds while something of the chosen space waits; the timer skips offline and out of view. */
  private arm(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (!this.browser || this.destroyed) return;
    const tenant = untracked(() => this.tenants.selectedTenantId());
    if (this.waitingIn(tenant).length === 0) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const offline = globalThis.navigator?.onLine === false;
      const hidden = globalThis.document?.visibilityState === 'hidden';
      if (offline || hidden) this.arm();
      else void this.run();
    }, RUN_EVERY_MS);
  }

  /** The account served follows the signed-in one; its writes are read back from the phone once. */
  private follow(): void {
    if (this.destroyed) return;
    const account = untracked(() => this.auth.user()?.id ?? null);
    if (account === this.account) return;
    this.account = account;
    ++this.generation;
    for (const resolve of this.outcomes.values()) resolve({ kind: 'waiting' });
    this.outcomes.clear();
    this.versions.clear();
    this.unsure.clear();
    this.drops = [];
    this.notBefore = 0;
    this.unkeptState.set(false);
    this.state.set(account === null ? [] : this.readBack(account));
    for (const write of this.state()) this.unsure.add(write.workoutExecutionId);
  }

  private readBack(account: string): WaitingWrite[] {
    const raw = this.kept.read(account, SETS_WAITING);
    if (raw === null) return [];
    const writes = parseKept(raw);
    if (writes === null) this.kept.forget(account, SETS_WAITING);
    return writes ?? [];
  }

  private persist(): void {
    const account = this.account;
    // Only for the account signed in now: an answer after a sign-out never writes the copy back.
    if (!account || account !== untracked(() => this.auth.user()?.id ?? null)) return;
    const writes = this.state();
    if (writes.length === 0) {
      this.kept.forget(account, SETS_WAITING);
      this.unkeptState.set(false);
      return;
    }
    this.unkeptState.set(!this.kept.keep(account, SETS_WAITING, JSON.stringify({ v: 1, writes })));
  }

  private replace(write: WaitingWrite, next: WaitingWrite): void {
    this.state.update((all) => all.map((item) => (item === write ? next : item)));
    this.persist();
  }

  private remove(matches: (write: WaitingWrite) => boolean): WaitingWrite[] {
    const gone = this.state().filter(matches);
    if (gone.length === 0) return gone;
    this.state.update((all) => all.filter((item) => !matches(item)));
    this.persist();
    return gone;
  }

  private settle(key: string, outcome: WaitingOutcome): void {
    const resolve = this.outcomes.get(key);
    this.outcomes.delete(key);
    resolve?.(outcome);
  }

  private emit(event: WaitingEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }

  private owns(generation: number, tenant: string | null): boolean {
    return (
      this.generation === generation &&
      tenant !== null &&
      untracked(() => this.tenants.selectedTenantId()) === tenant
    );
  }
}

/** A request's first answer within the eight seconds; at the limit it is unsubscribed, which aborts it. */
function within<T>(request: Observable<T> | Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    let subscription: Subscription | null = null;
    const end = () => {
      if (done) return false;
      done = true;
      clearTimeout(timer);
      subscription?.unsubscribe();
      return true;
    };
    const timer = setTimeout(() => {
      if (end()) reject(new SendTimeout());
    }, SEND_WAIT_MS);
    if (request instanceof Promise) {
      request.then(
        (value) => end() && resolve(value),
        (error: unknown) => end() && reject(error),
      );
      return;
    }
    subscription = request.subscribe({
      next: (value) => end() && resolve(value),
      error: (error: unknown) => end() && reject(error),
      complete: () => end() && reject(new SendTimeout()),
    });
    if (done) subscription.unsubscribe();
  });
}

/** The kept object, `{ "v": 1, "writes": [...] }`; null for anything else, which is dropped whole. */
function parseKept(raw: string): WaitingWrite[] | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || value['v'] !== 1 || !Array.isArray(value['writes'])) return null;
  const writes = value['writes'] as unknown[];
  return writes.every(isWrite) ? (writes as WaitingWrite[]) : null;
}

function isWrite(value: unknown): value is WaitingWrite {
  if (!isRecord(value)) return false;
  const text = [
    'key',
    'tenantId',
    'workoutExecutionId',
    'sessionId',
    'setPerformanceId',
    'queuedAt',
  ];
  return (
    text.every((name) => typeof value[name] === 'string' && value[name] !== '') &&
    typeof value['version'] === 'number' &&
    typeof value['sent'] === 'boolean' &&
    typeof value['optionsOpen'] === 'boolean' &&
    isRecord(value['body']) &&
    typeof value['body']['isCompleted'] === 'boolean'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
