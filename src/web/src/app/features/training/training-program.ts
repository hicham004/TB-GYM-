import { DatePipe, DecimalPipe, formatDate, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  TemplateRef,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { apiErrorMessage } from '../../core/api/api-error';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { UiDialog } from '../../ui/dialog';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { UiSheet } from '../../ui/sheet';
import { Skeleton } from '../../ui/skeleton';
import type { ShareFact } from '../share-cards/share-card.models';
import { ShareSheet, shareSheetTitle } from '../share-cards/share-sheet';
import { OwnWorkoutApi } from './own-workout-api';
import { ownRefusal, startRefusalWords } from './own-workout.models';
import { trainingReadAccessLabel } from './training-read.models';
import {
  focusWeek,
  mapTrainingProgram,
  mapWorkoutHistory,
  programAction,
  unitLabel,
  weekFill,
  type HistoryWorkout,
  type ProgramSession,
  type ProgramWeek,
  type TrainingProgramRead,
} from './training-program.models';

/** Finished workouts shown before "Show more": history is collapsed by default (§2 rule 7). */
const HISTORY_PREVIEW = 4;

/**
 * The client's Training tab (M3): the program with "week x of y", this week's sessions done,
 * missed and still to come, every week behind a disclosure, and finished workouts with their
 * records. Session states and records come from the server (TRN-019, TRN-020); the workout
 * itself still happens in `TodayTraining`. A missed session of the program running now offers
 * "Do it now" (TRN-020 v2, the owner's decision of 2026-10-19): asked once, the workout starts and
 * the player opens on it, and it then counts as done late rather than missed.
 */
@Component({
  selector: 'app-training-program',
  imports: [
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    RouterLink,
    Button,
    ButtonLink,
    EmptyState,
    Icon,
    ShareSheet,
    Skeleton,
    UiConfirm,
  ],
  templateUrl: './training-program.html',
  styleUrls: [
    './training-program.scss',
    './training-program-lists.scss',
    './training-program-history.scss',
    './training-program-own.scss',
    './training-program-house.scss',
  ],
})
export class TrainingProgram {
  private readonly api = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly access = inject(ClientAccessStore);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly sheets = inject(UiSheet);
  private readonly shareSheet = viewChild.required<TemplateRef<unknown>>('shareSheet');
  private readonly dialogs = inject(UiDialog);
  private readonly doItNowDialog = viewChild.required<TemplateRef<unknown>>('doItNowDialog');
  private readonly csrf = inject(CsrfService);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private loadedTenantId: string | null = null;
  /**
   * A notice's link (R5.1c): `?week=3` opens that week, `?workout=<id>` shows that finished workout.
   * Each is followed once, the first time its part of the page has loaded.
   */
  private readonly linkedProgram = this.route?.snapshot.queryParamMap.get('program');
  private linkedWeek = Number(this.route?.snapshot.queryParamMap.get('week') ?? NaN);
  protected readonly linkedWorkout = signal(
    this.route?.snapshot.queryParamMap.get('workout') ?? null,
  );

  protected readonly read = signal<TrainingProgramRead | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly history = signal<readonly HistoryWorkout[]>([]);
  protected readonly historyNextSkip = signal<number | null>(null);
  protected readonly historyLoading = signal(true);
  protected readonly historyError = signal<string | null>(null);
  protected readonly loadingMore = signal(false);
  protected readonly showAllHistory = signal(false);
  /** Weeks the client opened below the one in focus, which is always shown; all start closed. */
  protected readonly openWeeks = signal<ReadonlySet<ProgramWeek>>(new Set());

  protected readonly unitLabel = unitLabel;
  protected readonly weekFill = weekFill;
  protected readonly canMessage = computed(
    () => this.access.decision('Messaging')?.isAllowed ?? false,
  );
  /**
   * Closed Training's "Message your coach" only where there is a coach to write to (T3b): a coach's
   * client, or a trainee Max coaches who has a coach now; never a trainee of their own, nor anyone unknown.
   */
  protected readonly messageCoach = computed(() => this.hasCoach() && this.canMessage());
  protected readonly program = computed(() => this.read()?.program ?? null);
  /** The next program when the coach shows it early, beside the one above (TRN-023). */
  protected readonly nextProgram = computed(() => this.read()?.nextProgram ?? null);
  protected readonly action = computed(() => {
    const read = this.read();
    return read?.program ? programAction(read.program, read.localDate) : { kind: 'none' as const };
  });
  protected readonly focus = computed(() => {
    const program = this.program();
    return program ? focusWeek(program) : null;
  });
  protected readonly otherWeeks = computed(() =>
    (this.program()?.weeks ?? []).filter((week) => week !== this.focus()),
  );
  protected readonly historyShown = computed(() =>
    this.showAllHistory() ? this.history() : this.history().slice(0, HISTORY_PREVIEW),
  );
  /** A finished program with a workout in it can be shared as a card (M9, TRN-030). */
  protected readonly canShareProgram = computed(() => {
    const program = this.program();
    return program?.phase === 'Finished' && program.completedCount > 0;
  });
  protected readonly sharing = signal(false);
  protected readonly shareProblem = signal<string | null>(null);
  protected readonly shareFacts = signal<readonly ShareFact[]>([]);
  /** The missed session being started late, and why the last attempt was refused. */
  protected readonly starting = signal<string | null>(null);
  protected readonly startProblem = signal<{ sessionId: string; message: string } | null>(null);
  protected readonly doItNowMessage = signal('');
  protected readonly doItNowConfirm = $localize`Start workout`;
  protected readonly doItNowCancel = $localize`Not now`;
  /**
   * Who reads the page (CLI-026), asked once on each arrival, Training open or closed: while no program
   * runs a trainee of TB Gym's own space, Max included, starts workouts of their own here and from their
   * history (notes plan N9b3), and with one or without it they find TB Gym's programs (N9c4); 'max' is
   * apart only for its words (T3b), and 'unknown' is when the profile could not say.
   */
  protected readonly profile = signal<'trainee' | 'max' | 'coached' | 'unknown' | null>(null);
  /** A trainee Max coaches who has no coach for now: the coach's read answered 404 (N9d1b). */
  protected readonly waitingForCoach = signal(false);
  /** Any trainee of TB Gym's own space, Max included, while Training is open to them. */
  protected readonly houseTrainee = computed(() => {
    const profile = this.profile();
    return (profile === 'trainee' || profile === 'max') && this.read()?.isAllowed === true;
  });
  /** Someone with a coach who sees what they do: a coach's client, or a trainee Max coaches today. */
  private readonly hasCoach = computed(
    () => this.profile() === 'coached' || (this.profile() === 'max' && !this.waitingForCoach()),
  );
  /** The page with no program, for a trainee of TB Gym's own space: their own workouts, as Max reads it too. */
  protected readonly ownEmpty = computed(() => {
    if (this.profile() !== 'max') {
      return {
        heading: $localize`Train on your own`,
        description: $localize`Start a workout, pick exercises from TB Gym’s exercise library and log each set. Your finished workouts are below.`,
      };
    }
    return {
      heading: $localize`No program yet`,
      description: this.waitingForCoach()
        ? $localize`TB Gym will give you a new coach, who will put your program here. Until then, start a workout of your own.`
        : $localize`Your coach will put your program here. Until then, start a workout of your own.`,
    };
  });
  /**
   * A trainee's program of TB Gym's whose Pro+ plan no longer grants (TRN-034, notes plan N9c3): its
   * sessions are closed and what was logged stays. None opens the player, not even one already started:
   * the player's reads no longer list a closed program's workout, so a link would open on nothing.
   */
  protected readonly planClosed = signal(false);
  protected readonly planClosedWords = $localize`This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.`;
  /**
   * A trainee starts workouts of their own whenever no program runs (TRN-033): with none, beside one
   * that is finished or yet to begin, and beside one whose plan stopped. Only a running program leads.
   */
  protected readonly ownWorkouts = computed(() => {
    if (!this.houseTrainee()) return false;
    const program = this.program();
    return program === null || program.phase !== 'Current' || this.planClosed();
  });
  /** The workout of one's own on its way to starting: 'new', or the finished one it starts from. */
  protected readonly startingOwn = signal<string | null>(null);
  protected readonly ownProblem = signal<{
    readonly from: string;
    readonly message: string;
    readonly carryOn: boolean;
  } | null>(null);
  protected readonly canShowMoreHistory = computed(
    () =>
      (!this.showAllHistory() && this.history().length > HISTORY_PREVIEW) ||
      (this.showAllHistory() && this.historyNextSkip() !== null),
  );

  constructor() {
    // A new workspace or session starts from nothing, and the effect below reloads it.
    this.scope.onReset(() => {
      this.loadedTenantId = null;
      this.reset();
    });
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId === this.loadedTenantId) return;
      this.loadedTenantId = tenantId;
      untracked(() => {
        this.reset();
        if (tenantId !== null) {
          void this.loadProgram();
          void this.loadHistory();
        }
      });
    });
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
  }

  protected isOpen(week: ProgramWeek): boolean {
    return this.openWeeks().has(week);
  }

  protected toggleWeek(week: ProgramWeek): void {
    this.openWeeks.update((open) => {
      const next = new Set(open);
      if (!next.delete(week)) next.add(week);
      return next;
    });
  }

  protected retryProgram(): void {
    void this.loadProgram();
  }

  /** Why Training is closed, in the words of who reads the page (T3b). */
  protected accessLabel(reason: string): string {
    const profile = this.profile();
    return trainingReadAccessLabel(
      reason,
      profile === 'coached' ? 'client' : profile === null ? 'unknown' : profile,
    );
  }

  /**
   * Try again after the profile could not be read (T3): the program and the profile are read again, and focus
   * moves to the page's heading, or to Try again when it failed once more.
   */
  protected async retryProfile(): Promise<void> {
    this.profile.set(null);
    await this.loadProgram();
    setTimeout(() => {
      const again = this.host.nativeElement.querySelector<HTMLElement>(
        '[data-profile-failed] button',
      );
      (again ?? this.heading()?.nativeElement)?.focus({ preventScroll: true });
    });
  }

  /** Reads the finished program's facts, then opens the card in a sheet to see before sharing. */
  protected async shareProgram(): Promise<void> {
    const program = this.program();
    if (!program || this.sharing()) return;
    return this.scope.run('share', async (owner) => {
      this.sharing.set(true);
      this.shareProblem.set(null);
      try {
        const read = await owner.wait(firstValueFrom(this.api.getMyProgramSummary(program.id)));
        if (!read.isAllowed || !read.program) {
          this.shareProblem.set(this.accessLabel(read.accessReason));
          return;
        }
        const facts: ShareFact[] = [{ kind: 'program', program: read.program }];
        this.shareFacts.set(facts);
        this.sheets.open(this.shareSheet(), {
          title: shareSheetTitle(facts),
          closeLabel: $localize`Close`,
        });
      } catch (error) {
        if (owner.current) {
          this.shareProblem.set(
            apiErrorMessage(error, $localize`Your program’s card couldn’t be made. Try again.`),
          );
        }
      } finally {
        if (owner.current) this.sharing.set(false);
      }
    });
  }

  /**
   * "Do it now": asks once, starts the missed session's workout and opens the player on it. The
   * server decides whether it still may (TRN-020 v2) and says why not, under the session.
   */
  protected async doItNow(session: ProgramSession): Promise<void> {
    if (this.starting() !== null) return;
    const planned = formatDate(session.date + 'T12:00:00', 'EEE d MMM', this.locale);
    // Only someone with a coach is told their coach sees it: a trainee of their own has none (T3b).
    this.doItNowMessage.set(
      this.hasCoach()
        ? $localize`It was planned for ${planned}:day:. Done now, it counts as done late, and your coach sees that.`
        : $localize`It was planned for ${planned}:day:. Done now, it counts as done late.`,
    );
    const dialog = this.dialogs.open<boolean>(this.doItNowDialog(), {
      title: $localize`Do ${session.name}:session: now?`,
      closeLabel: $localize`Close`,
    });
    if ((await firstValueFrom(dialog.closed)) !== true) return;
    return this.startSession(session);
  }

  /**
   * "Start now": a later session of this week that a trainee of TB Gym's own space may do before its
   * day (TRN-020, notes plan N9c3). Nothing is asked: it counts on its own day, never late. The player
   * plays only started workouts, so it is started here first, then opened.
   */
  protected startEarly(session: ProgramSession): Promise<void> {
    if (this.starting() !== null) return Promise.resolve();
    return this.startSession(session);
  }

  /** Starts the session's workout and opens the player on it; a refusal is said under the session. */
  private async startSession(session: ProgramSession): Promise<void> {
    return this.scope.run('start-session', async (owner) => {
      this.starting.set(session.sessionId);
      this.startProblem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        await owner.wait(firstValueFrom(this.api.startMyWorkout(session.sessionId)));
        await this.router.navigate(['/training/today'], {
          queryParams: { sessionId: session.sessionId },
        });
      } catch (error) {
        if (owner.current) {
          this.startProblem.set({
            sessionId: session.sessionId,
            message: apiErrorMessage(error, $localize`The workout couldn’t be started. Try again.`),
          });
        }
      } finally {
        if (owner.current) this.starting.set(null);
      }
    });
  }

  protected retryHistory(): void {
    void this.loadHistory();
  }

  protected async moreHistory(): Promise<void> {
    if (!this.showAllHistory()) {
      this.showAllHistory.set(true);
      return;
    }
    const skip = this.historyNextSkip();
    if (skip === null || this.loadingMore()) return;
    return this.scope.run('history-more', async (owner) => {
      this.loadingMore.set(true);
      this.historyError.set(null);
      try {
        const page = mapWorkoutHistory(
          await owner.wait(firstValueFrom(this.api.getMyWorkoutHistory(skip))),
        );
        const known = new Set(this.history().map((item) => item.id));
        this.history.update((items) => [
          ...items,
          ...page.items.filter((item) => !known.has(item.id)),
        ]);
        this.historyNextSkip.set(page.nextSkip);
      } catch (error) {
        if (owner.current) {
          this.historyError.set(
            apiErrorMessage(error, $localize`Older workouts could not be loaded.`),
          );
        }
      } finally {
        if (owner.current) this.loadingMore.set(false);
      }
    });
  }

  private async loadProgram(): Promise<void> {
    return this.scope.run('program', async (owner) => {
      this.loading.set(true);
      this.error.set(null);
      try {
        const read = mapTrainingProgram(
          await owner.wait(firstValueFrom(this.api.getMyTrainingProgram())),
        );
        // The page is the trainee's or a coach's client's, with a program or without, open or closed: asked
        // once, before it is drawn, so even a closed page's words are theirs (T3b).
        if (this.profile() === null) {
          const who = await owner.wait(this.readProfile());
          this.profile.set(who.profile);
          this.waitingForCoach.set(who.waiting);
        }
        // Only a trainee's program can lose its plan while it runs; a coach's client never asks.
        const profile = this.profile();
        this.planClosed.set(
          (profile === 'trainee' || profile === 'max') &&
            read.isAllowed &&
            read.program?.phase === 'Current'
            ? await owner.wait(this.readPlanClosed())
            : false,
        );
        this.read.set(read);
        this.openWeeks.set(new Set());
        this.followWeekLink();
      } catch (error) {
        if (owner.current) {
          this.error.set(apiErrorMessage(error, $localize`Your program could not be loaded.`));
        }
      } finally {
        if (owner.current) this.loading.set(false);
      }
    });
  }

  /**
   * Asked on each visit through the space's shared read (T3). A trainee Max coaches is asked about their
   * coach too, as Today asks: a 404 says they wait for one, and any other failure keeps the coach's words.
   */
  private async readProfile(): Promise<{
    profile: 'trainee' | 'max' | 'coached' | 'unknown';
    waiting: boolean;
  }> {
    const voice = voiceOf(await this.self.refresh());
    if (voice !== 'max') {
      return { profile: voice === 'client' ? 'coached' : voice, waiting: false };
    }
    try {
      await firstValueFrom(this.api.getOwnCoach());
      return { profile: 'max', waiting: false };
    } catch (error) {
      return {
        profile: 'max',
        waiting: error instanceof HttpErrorResponse && error.status === 404,
      };
    }
  }

  /**
   * Whether the trainee's running program of TB Gym's lost its plan (TRN-034): the upcoming read counts
   * an open program only while its plan grants. When it cannot be read the page offers what it would,
   * and the server still refuses a start and says why under the session.
   */
  private async readPlanClosed(): Promise<boolean> {
    try {
      const upcoming = await firstValueFrom(this.api.getMyUpcomingTraining());
      return upcoming.isAllowed && !upcoming.hasAssignedProgram;
    } catch {
      return false;
    }
  }

  /**
   * A workout of one's own (TRN-033), empty or from a finished workout of the history, whose exercises
   * still in the pool come in their order with empty sets; the player opens on it. A refusal is said
   * where it was asked, with Carry on when one is already in progress.
   */
  protected async startOwn(fromWorkoutId: string | null): Promise<void> {
    // Asked before the lane is taken, since a second press would otherwise cancel the first start; the
    // action's first line runs at once, in the same call, so no press slips in between.
    if (this.startingOwn() !== null) return;
    const from = fromWorkoutId ?? 'new';
    return this.scope.run('start-own', async (owner) => {
      this.startingOwn.set(from);
      this.ownProblem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const view = await owner.wait(firstValueFrom(this.ownApi.start(fromWorkoutId)));
        await this.router.navigate(['/training/today'], {
          queryParams: { sessionId: view.workoutExecutionId },
        });
      } catch (error) {
        if (owner.current) {
          this.ownProblem.set({
            from,
            message: startRefusalWords(error),
            carryOn: ownRefusal(error) === 'in-progress',
          });
        }
      } finally {
        if (owner.current) this.startingOwn.set(null);
      }
    });
  }

  private async loadHistory(): Promise<void> {
    return this.scope.run('history', async (owner) => {
      this.historyLoading.set(true);
      this.historyError.set(null);
      try {
        const page = mapWorkoutHistory(
          await owner.wait(firstValueFrom(this.api.getMyWorkoutHistory(0))),
        );
        this.history.set(page.isAllowed ? page.items : []);
        this.historyNextSkip.set(page.isAllowed ? page.nextSkip : null);
        this.followWorkoutLink();
      } catch (error) {
        if (owner.current) {
          this.historyError.set(
            apiErrorMessage(error, $localize`Your finished workouts could not be loaded.`),
          );
        }
      } finally {
        if (owner.current) this.historyLoading.set(false);
      }
    });
  }

  /** Opens the week a notice named, or its part of the page if it is the week in focus, and brings it into view. */
  private followWeekLink(): void {
    const number = this.linkedWeek;
    this.linkedWeek = NaN;
    const next = this.nextProgram();
    const isNext = next !== null && next.id === this.linkedProgram;
    const program = isNext ? next : this.program();
    const week = program?.weeks.find((item) => item.number === number);
    if (!week || !week.visible || (this.linkedProgram && program?.id !== this.linkedProgram))
      return;
    const inFocus = week === this.focus();
    if (!inFocus && week.visible && week.sessions.length > 0 && !this.isOpen(week)) {
      this.toggleWeek(week);
    }

    this.bringIntoView(
      inFocus ? 'focus-heading' : `${isNext ? 'next-week' : 'week'}-row-${week.number}`,
    );
  }

  /** Shows the finished workout a coach's note is on, beyond the first few if need be. */
  private followWorkoutLink(): void {
    const id = this.linkedWorkout();
    const index = id === null ? -1 : this.history().findIndex((item) => item.id === id);
    if (index < 0) return;
    if (index >= HISTORY_PREVIEW) this.showAllHistory.set(true);
    this.bringIntoView(`workout-${id}`);
  }

  private bringIntoView(id: string): void {
    afterNextRender(
      () => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      { injector: this.injector },
    );
  }

  private reset(): void {
    this.read.set(null);
    this.loading.set(true);
    this.error.set(null);
    this.history.set([]);
    this.historyNextSkip.set(null);
    this.historyLoading.set(true);
    this.historyError.set(null);
    this.loadingMore.set(false);
    this.showAllHistory.set(false);
    this.openWeeks.set(new Set());
    this.sharing.set(false);
    this.shareProblem.set(null);
    this.starting.set(null);
    this.startProblem.set(null);
    this.profile.set(null);
    this.waitingForCoach.set(false);
    this.planClosed.set(false);
    this.startingOwn.set(null);
    this.ownProblem.set(null);
  }
}
