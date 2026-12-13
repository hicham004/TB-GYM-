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
  OwnWorkoutView,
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

/** How a set added on this phone is named until TB Gym answers its add: `waiting-<key>` (CX34b3). */
const STAND_IN = 'waiting-';

/** A set added on this phone whose add TB Gym has not answered: its id never leaves the phone (CX34b3). */
export function isStandInId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(STAND_IN);
}

/** What every item the queue keeps holds (TRN-059). */
interface WaitingBase {
  /** The idempotency key, made at the tap, which is the item's id too. */
  readonly key: string;
  readonly tenantId: string;
  readonly workoutExecutionId: string;
  readonly sessionId: string;
  /** TB Gym's set, or a set added on this phone and not yet answered (`waiting-<key>`, CX34b3). */
  readonly setPerformanceId: string;
  /** The workout's version the player held at the tap. */
  readonly version: number;
  readonly queuedAt: string;
  /** Sent at least once: TB Gym may hold it, so its workout is read before it goes again. */
  readonly sent: boolean;
}

/** One ✓'s write, kept until TB Gym answers it (TRN-059). */
export interface WaitingWrite extends WaitingBase {
  /** A ✓'s write: no kind, as CX34b1 kept it. */
  readonly kind?: undefined;
  readonly body: WaitingBody;
  /** The set's More options was open, so it opens again with its numbers when they come back. */
  readonly optionsOpen: boolean;
}

/**
 * Add set or Remove last set in a workout of one's own (CX34b3, TRN-060), kept and sent as a ✓ is. An add names the set
 * it draws by its stand-in id, which TB Gym's id replaces when the add is answered; a removal names TB Gym's set, or a
 * stand-in whose add was sent, and follows that add.
 */
export interface WaitingChange extends WaitingBase {
  readonly kind: 'add' | 'remove';
  readonly exercisePerformanceId: string;
  /** The set's number in its exercise and the exercise's name when queued: its refusal's words (L406). */
  readonly setNumber: number;
  readonly exerciseName: string;
}

/** Anything the queue keeps: a ✓'s write, or an added or removed set (CX34b3). */
export type WaitingItem = WaitingWrite | WaitingChange;

/** An added or removed set, not a ✓'s write. */
export function isChange(item: WaitingItem): item is WaitingChange {
  return item.kind === 'add' || item.kind === 'remove';
}

/**
 * Why waiting writes were dropped for good (item 4): the whole workout's, one set's, or an added or removed set's
 * (CX34b3).
 */
export type WaitingRefusal =
  'finished' | 'plan-closed' | 'closed' | 'removed' | 'refused' | 'not-added' | 'not-removed';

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
  /** The add or removal refused ('not-added', 'not-removed'), whose set number and exercise its words name (L406). */
  readonly change?: WaitingChange | null;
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
    }
  | {
      /**
       * An add or a removal TB Gym answered (CX34b3): its answer, the whole workout; for an add, TB Gym's id for the set
       * its stand-in drew (null for a removal).
       */
      readonly kind: 'changed';
      readonly change: WaitingChange;
      readonly view: OwnWorkoutView;
      readonly setPerformanceId: string | null;
    };

/** What a ✓ asks the queue to keep: the write, before its key, its time and its sending are known. */
export type NewWaitingWrite = Omit<WaitingWrite, 'key' | 'queuedAt' | 'sent'>;

/** What Add set asks the queue to keep: the stand-in's id is the queue's to make. */
export type NewWaitingAdd = Omit<
  WaitingChange,
  'key' | 'queuedAt' | 'sent' | 'kind' | 'setPerformanceId'
>;

/** What Remove last set asks the queue to keep: the set drawn last, TB Gym's or a stand-in. */
export type NewWaitingRemove = Omit<WaitingChange, 'key' | 'queuedAt' | 'sent' | 'kind'>;

type Sent = 'saved' | 'done' | 'dropped' | 'stop' | 'again' | 'skip';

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
 *
 * In a workout of one's own Add set and Remove last set wait here too, in order with the ✓s (CX34b3, TRN-060, L403): an
 * added set is drawn at once under a stand-in id, a ✓ on it waits behind its add, and TB Gym's id replaces the stand-in
 * on every item once the add is answered; a stand-in removed before its add was sent goes with it, and nothing is sent
 * (L404).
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

  private readonly state = signal<readonly WaitingItem[]>([]);
  /** Everything waiting for the signed-in account, in every space, in the order queued: ✓s, adds and removals. */
  readonly writes = this.state.asReadonly();
  /** The id TB Gym gave each set added on this phone, by its stand-in's, while the account is served (CX34b3). */
  private readonly paired = new Map<string, string>();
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
        if (this.anyWaitingIn(tenant)) void this.run();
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
    if (this.anyWaitingIn(untracked(() => this.tenants.selectedTenantId()))) void this.run();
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
    // Only the set's ✓s: the add a stand-in waits behind, or a removal, is never replaced by one.
    const same = (item: WaitingItem): item is WaitingWrite =>
      !isChange(item) &&
      item.tenantId === write.tenantId &&
      item.setPerformanceId === write.setPerformanceId;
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

  /**
   * Add set in a workout of one's own (CX34b3 item 2, L403): kept as a ✓ is and sent in order with them; the id the
   * player draws the new set under (`waiting-<key>`), or null when the phone already holds the most it keeps.
   */
  enqueueAdd(add: NewWaitingAdd): string | null {
    this.follow();
    const all = this.state();
    if (all.length >= MOST_WAITING) return null;
    const key = newIdempotencyKey();
    const added: WaitingChange = {
      ...add,
      kind: 'add',
      key,
      setPerformanceId: `${STAND_IN}${key}`,
      queuedAt: new Date().toISOString(),
      sent: false,
    };
    this.state.set([...all, added]);
    this.persist();
    void this.run();
    return added.setPerformanceId;
  }

  /**
   * Remove last set in a workout of one's own (CX34b3 item 3): a stand-in whose add was never sent goes with its add and
   * its ✓s, and nothing is sent ('gone', L404); any other set's removal is kept and sent in order, a stand-in's after its
   * add, under TB Gym's id ('queued'). Its ✓s never sent go with it, since they would change nothing it keeps. Null when
   * the phone already holds the most it keeps.
   */
  enqueueRemove(remove: NewWaitingRemove): 'gone' | 'queued' | null {
    this.follow();
    const all = this.state();
    const ofSet = (item: WaitingItem) =>
      item.tenantId === remove.tenantId && item.setPerformanceId === remove.setPerformanceId;
    const add = all.find((item) => ofSet(item) && item.kind === 'add');
    if (add && !add.sent) {
      for (const item of this.remove(ofSet)) this.settle(item.key, { kind: 'replaced' });
      return 'gone';
    }
    const moot = all.filter((item) => ofSet(item) && !isChange(item) && !item.sent);
    if (all.length - moot.length >= MOST_WAITING) return null;
    const removal: WaitingChange = {
      ...remove,
      kind: 'remove',
      key: newIdempotencyKey(),
      queuedAt: new Date().toISOString(),
      sent: false,
    };
    this.state.set([...all.filter((item) => !moot.includes(item)), removal]);
    for (const item of moot) this.settle(item.key, { kind: 'replaced' });
    this.persist();
    void this.run();
    return 'queued';
  }

  /** The chosen space's ✓s waiting, or another space's. */
  waitingIn(tenantId: string | null): readonly WaitingWrite[] {
    if (tenantId === null) return [];
    return this.state().filter(
      (item): item is WaitingWrite => item.tenantId === tenantId && !isChange(item),
    );
  }

  /** The chosen space's added and removed sets waiting, or another space's (CX34b3). */
  changesIn(tenantId: string | null): readonly WaitingChange[] {
    if (tenantId === null) return [];
    return this.state().filter(
      (item): item is WaitingChange => item.tenantId === tenantId && isChange(item),
    );
  }

  /** Whether anything of a space waits: a ✓, an added set or a removed one. */
  anyWaitingIn(tenantId: string | null): boolean {
    return tenantId !== null && this.state().some((item) => item.tenantId === tenantId);
  }

  /** TB Gym's id for a set added on this phone once its add is answered; any other id as it is (CX34b3). */
  pairedId(setPerformanceId: string): string {
    return this.paired.get(setPerformanceId) ?? setPerformanceId;
  }

  /**
   * How many sets of a workout have something waiting, a ✓, an add or a removal, which Finish and a change wait for: a
   * set with two counts once.
   */
  setsWaiting(workoutExecutionId: string): number {
    return new Set(
      this.state()
        .filter((item) => item.workoutExecutionId === workoutExecutionId)
        .map((item) => item.setPerformanceId),
    ).size;
  }

  /**
   * How many sets logged wait on this phone for the account, in every space: what a sign-out would lose. An empty set
   * added, or a removal, is no set logged.
   */
  setsWaitingAnywhere(): number {
    return new Set(
      this.state()
        .filter((item) => !isChange(item))
        .map((item) => `${item.tenantId}|${item.setPerformanceId}`),
    ).size;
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
        if (sent === 'saved' && !isChange(next)) saved.push(next);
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

  /** The chosen space's next item: the oldest workout's first, passing over a workout held or resting this run. */
  private nextWrite(tenant: string | null, resting: ReadonlySet<string>): WaitingItem | null {
    let next: WaitingItem | null = null;
    for (const write of this.state()) {
      if (write.tenantId !== tenant) continue;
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

  private async send(write: WaitingItem, run: Run): Promise<Sent> {
    const workoutId = write.workoutExecutionId;
    const out = this.sendNow(write, run);
    this.inFlight.set(workoutId, out);
    try {
      return await out;
    } finally {
      if (this.inFlight.get(workoutId) === out) this.inFlight.delete(workoutId);
    }
  }

  private async sendNow(head: WaitingItem, run: Run): Promise<Sent> {
    const { generation, conflicts } = run;
    const workoutId = head.workoutExecutionId;
    // TB Gym may hold a write sent with no answer, or one read back from the phone: its workout is read first, once a
    // run, which gives the version TB Gym holds.
    if ((head.sent || this.unsure.has(workoutId)) && !run.fresh.has(workoutId)) {
      const read = await this.readWorkout(head, run);
      if (read !== 'read') return read;
    }
    if (!this.owns(generation, head.tenantId) || this.holds.has(workoutId)) return 'skip';
    // As it stands now: a stand-in's add answered meanwhile gave it TB Gym's id, a removal may have taken it out.
    const write = this.state().find((item) => item.key === head.key);
    if (!write) return 'dropped';
    // A stand-in's id never leaves the phone: what names one waits behind its add, which went with it if it is gone.
    if (write.kind !== 'add' && isStandInId(write.setPerformanceId)) {
      return isChange(write) ? this.dropChange(write) : this.dropSet(write);
    }
    if (!write.sent) this.replace(write, { ...write, sent: true });
    // The newer of the two: a change queued just after an answer carries a version the page's effect has not told yet.
    const version = Math.max(this.versions.get(workoutId) ?? 0, write.version);
    try {
      if (isChange(write)) {
        const view = await within(
          write.kind === 'add'
            ? this.ownApi.addSet(workoutId, write.exercisePerformanceId, version, write.key)
            : this.ownApi.removeSet(workoutId, write.setPerformanceId, version, write.key),
        );
        if (this.generation !== generation) return 'stop';
        conflicts.delete(workoutId);
        run.fresh.add(workoutId);
        this.versions.set(workoutId, Number(view.version));
        return this.changed(write, view);
      }
      const answer = await within(
        this.api.recordMyTrainingSet(workoutId, write.setPerformanceId, {
          ...write.body,
          version,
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

  /**
   * An add or a removal TB Gym answered (CX34b3): it goes, and for an add TB Gym's id replaces the stand-in on every item
   * behind it (its ✓s, its removal), from `addedSetPerformanceId`, else the exercise's last set, where an add puts it.
   * The answer, the whole workout, is handed to the player.
   */
  private changed(change: WaitingChange, view: OwnWorkoutView): Sent {
    this.remove((item) => item.key === change.key);
    if (change.kind === 'remove') {
      this.emit({ kind: 'changed', change, view, setPerformanceId: null });
      return 'done';
    }
    const added = view.addedSetPerformanceId ?? lastSetOf(view, change.exercisePerformanceId);
    if (!added) {
      // With no set to pair it with, what waits behind the stand-in cannot be sent: it goes, said as a refusal.
      this.emit({ kind: 'changed', change, view, setPerformanceId: null });
      return this.dropChange(change);
    }
    // Paired before the player hears it, so the set it draws under TB Gym's id already holds its waiting ✓.
    this.paired.set(change.setPerformanceId, added);
    const behind = (item: WaitingItem) =>
      item.tenantId === change.tenantId && item.setPerformanceId === change.setPerformanceId;
    if (this.state().some(behind)) {
      this.state.update((all) =>
        all.map((item) => (behind(item) ? { ...item, setPerformanceId: added } : item)),
      );
      this.persist();
    }
    this.emit({ kind: 'changed', change, view, setPerformanceId: added });
    return 'done';
  }

  /** Sorts a refusal (item 4): kept for the next run, sent again, or dropped for good. */
  private async refused(write: WaitingItem, error: unknown, run: Run): Promise<Sent> {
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
    if (status === 404)
      return isChange(write) ? this.afterMissing(write, run) : this.dropWorkout(write, 'removed');
    // A number TB Gym refuses, a key clash, a full exercise, a set no longer last, anything else it refuses: that set's
    // writes alone, or that add or removal with what waits behind it for its set (CX34b3 item 1).
    return isChange(write) ? this.dropChange(write) : this.dropSet(write);
  }

  /**
   * An add or a removal answered 404 (CX34b3 item 1), which may only mean the exercise or the set it names is gone: the
   * workout is read first. Gone, its writes drop as for a ✓; still running, that add or removal drops with its set's
   * writes, but a removal whose set is gone already wanted nothing more, so it goes quietly, the read showing the rest.
   */
  private async afterMissing(change: WaitingChange, run: Run): Promise<Sent> {
    const read = await this.readOnce(change, run);
    if (typeof read === 'string') return read;
    if (change.kind === 'remove' && !setsOf(read).includes(change.setPerformanceId)) {
      this.remove((item) => item.key === change.key);
      return 'done';
    }
    return this.dropChange(change);
  }

  /**
   * One read of a workout (`OwnWorkoutApi.get`), handed to the player: the version TB Gym holds, and whether the
   * workout still runs and still holds the set, or for an add the exercise (CX34b3). An add sent before goes again under
   * its key, whose replay names the set it added.
   */
  private async readWorkout(write: WaitingItem, run: Run): Promise<'read' | Sent> {
    const read = await this.readOnce(write, run);
    if (typeof read === 'string') return read;
    if (isChange(write)) {
      if (write.kind === 'remove') {
        // Gone already, through this very removal sent before or from another phone: it wants nothing more, so it goes
        // quietly, with nothing sent, the read showing the rest.
        if (isStandInId(write.setPerformanceId) || setsOf(read).includes(write.setPerformanceId))
          return 'read';
        this.remove((item) => item.key === write.key);
        return 'done';
      }
      const exercises = read.own?.exercises ?? [];
      return exercises.some((exercise) => exercise.performanceId === write.exercisePerformanceId)
        ? 'read'
        : this.dropChange(write);
    }
    return setsOf(read).includes(write.setPerformanceId) ? 'read' : this.dropSet(write);
  }

  /** The read itself: a workout gone, closed or finished drops its writes; else the read, its version kept. */
  private async readOnce(write: WaitingItem, run: Run): Promise<ClientWorkoutDetailResult | Sent> {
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
    return read;
  }

  private dropWorkout(write: WaitingItem, reason: WaitingRefusal, message = ''): Sent {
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
    const ticks = gone.filter((item): item is WaitingWrite => !isChange(item));
    this.dropped(gone, {
      reason: 'refused',
      tenantId: write.tenantId,
      workoutExecutionId: write.workoutExecutionId,
      sessionId: write.sessionId,
      sets: 1,
      setPerformanceId: write.setPerformanceId,
      last: ticks.at(-1) ?? write,
      message: '',
    });
    return 'dropped';
  }

  /**
   * An add or a removal refused for good (CX34b3 item 1): it goes, with what waits behind it for its set, an added set's
   * ✓s and removal above all; once said, a stand-in is gone from the page (L406).
   */
  private dropChange(change: WaitingChange): Sent {
    const all = this.state();
    const at = all.findIndex((item) => item.key === change.key);
    const gone = new Set(
      all.filter(
        (item, index) =>
          item.key === change.key ||
          (index > at &&
            item.tenantId === change.tenantId &&
            item.setPerformanceId === change.setPerformanceId),
      ),
    );
    const dropped = this.remove((item) => gone.has(item));
    this.dropped(dropped, {
      reason: change.kind === 'add' ? 'not-added' : 'not-removed',
      tenantId: change.tenantId,
      workoutExecutionId: change.workoutExecutionId,
      sessionId: change.sessionId,
      sets: 1,
      setPerformanceId: change.setPerformanceId,
      last: null,
      message: '',
      change,
    });
    return 'dropped';
  }

  private dropped(gone: readonly WaitingItem[], drop: WaitingDrop): void {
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
    if (!this.anyWaitingIn(tenant)) return;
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
    this.paired.clear();
    this.drops = [];
    this.notBefore = 0;
    this.unkeptState.set(false);
    this.state.set(account === null ? [] : this.readBack(account));
    for (const write of this.state()) this.unsure.add(write.workoutExecutionId);
  }

  private readBack(account: string): WaitingItem[] {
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

  private replace(write: WaitingItem, next: WaitingItem): void {
    this.state.update((all) => all.map((item) => (item === write ? next : item)));
    this.persist();
  }

  private remove(matches: (write: WaitingItem) => boolean): WaitingItem[] {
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

/** Every set id a workout's read holds, a program's or one's own. */
function setsOf(read: ClientWorkoutDetailResult): string[] {
  return [
    ...(read.program?.exercises ?? []).flatMap((exercise) => exercise.sets),
    ...(read.own?.exercises ?? []).flatMap((exercise) => exercise.sets),
  ].map((set) => set.performanceId ?? '');
}

/** The last set of an exercise in a workout of one's own, where Add set puts the set it adds. */
function lastSetOf(view: OwnWorkoutView, exercisePerformanceId: string): string | null {
  const exercise = view.exercises.find((item) => item.performanceId === exercisePerformanceId);
  const sets = [...(exercise?.sets ?? [])].sort((a, b) => Number(a.position) - Number(b.position));
  return sets.at(-1)?.performanceId ?? null;
}

/**
 * The kept object, `{ "v": 1, "writes": [...] }`, its items ✓s as CX34b1 kept them or, since CX34b3, adds and removals
 * with their kind; null for anything else, which is dropped whole.
 */
function parseKept(raw: string): WaitingItem[] | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) || value['v'] !== 1 || !Array.isArray(value['writes'])) return null;
  const writes = value['writes'] as unknown[];
  return writes.every(isItem) ? (writes as WaitingItem[]) : null;
}

function isItem(value: unknown): value is WaitingItem {
  if (!isRecord(value)) return false;
  const text = [
    'key',
    'tenantId',
    'workoutExecutionId',
    'sessionId',
    'setPerformanceId',
    'queuedAt',
  ];
  const base =
    text.every((name) => typeof value[name] === 'string' && value[name] !== '') &&
    typeof value['version'] === 'number' &&
    typeof value['sent'] === 'boolean';
  if (!base) return false;
  if (value['kind'] === 'add' || value['kind'] === 'remove') {
    return (
      typeof value['exercisePerformanceId'] === 'string' &&
      value['exercisePerformanceId'] !== '' &&
      typeof value['setNumber'] === 'number' &&
      typeof value['exerciseName'] === 'string'
    );
  }
  return (
    value['kind'] === undefined &&
    typeof value['optionsOpen'] === 'boolean' &&
    isRecord(value['body']) &&
    typeof value['body']['isCompleted'] === 'boolean'
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
