import { DatePipe, DecimalPipe, formatDate, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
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
import { ClientCoachStore } from '../../core/client-self/client-coach.store';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { apiErrorMessage } from '../../core/api/api-error';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { EmptyState } from '../../ui/empty-state';
import { Icon } from '../../ui/icon';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import { UiSheet } from '../../ui/sheet';
import { Skeleton } from '../../ui/skeleton';
import type { ShareFact } from '../share-cards/share-card.models';
import { ShareSheet, shareSheetTitle } from '../share-cards/share-sheet';
import { HealthCheck } from './health-check';
import { OwnWorkoutApi } from './own-workout-api';
import { ProgramEndApi } from './program-end-api';
import { endRowWords, runAgainName, runAgainWords, type ProgramEnd } from './program-end.models';
import { ownRefusal, shownWorkoutName, startRefusalWords } from './own-workout.models';
import { RoutineNameSheet } from './routine-name-sheet';
import { trainingReadAccessLabel } from './training-read.models';
import {
  focusWeek,
  mapTrainingProgram,
  mapWorkoutHistory,
  programAction,
  unitLabel,
  weekFill,
  type HistoryRecord,
  type HistoryWorkout,
  type ProgramSession,
  type ProgramWeek,
  type TrainingProgramRead,
} from './training-program.models';
import { recordFigures, recordMark, spokenMark } from './record-marks';
import { countLines, startingLineHeading } from './workout-counts';
import {
  mapRoutines,
  ROUTINES_FRAGMENT,
  routineChangeRefusalWords,
  routineExercisesLine,
  routineLastDoneLine,
  routineStartRefusalWords,
  withRoutine,
  type RoutineCard,
  type RoutineList,
} from './workout-routines.models';

/** Finished workouts shown before "Show more": history is collapsed by default (§2 rule 7). */
const HISTORY_PREVIEW = 4;

/**
 * The client's Training tab (M3): the program with "week x of y", this week's sessions done,
 * missed and still to come, every week behind a disclosure, and finished workouts with their
 * records. Session states and records come from the server (TRN-019, TRN-020); the workout
 * itself still happens in `TodayTraining`. A missed session of the program running now offers
 * "Do it now" (TRN-020 v2, the owner's decision of 2026-10-19): asked once, the workout starts and
 * the player opens on it, and it then counts as done late rather than missed. A trainee of the house with no
 * program running starts workouts of their own here, from a finished one or from a saved routine, which they
 * rename and remove here too (the trainee fix plan's T10b, D9).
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
    RoutineNameSheet,
    ShareSheet,
    Skeleton,
    UiConfirm,
    UiMenu,
  ],
  templateUrl: './training-program.html',
  styleUrls: [
    './training-program.scss',
    './training-program-lists.scss',
    './training-program-history.scss',
    './training-program-own.scss',
    './training-program-house.scss',
    './training-program-routines.scss',
  ],
})
export class TrainingProgram extends GuardedSheets {
  private readonly api = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  /** The client's day in one place, which the dock's plate reads (UI plan R7.2a). */
  private readonly days = inject(ClientDayStore);
  /** The coach, read once for every client page that names them and the dock (UI plan R7.1c). */
  private readonly coaches = inject(ClientCoachStore);
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly access = inject(ClientAccessStore);
  private readonly tenants = inject(TenantStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly shareSheets = inject(UiSheet);
  private readonly shareSheet = viewChild.required<TemplateRef<unknown>>('shareSheet');
  private readonly doItNowDialog = viewChild.required<TemplateRef<unknown>>('doItNowDialog');
  private readonly csrf = inject(CsrfService);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  /** The health self-check before a session of TB Gym's program starts (CX15). */
  private readonly healthCheck = inject(HealthCheck);
  /** Do it now's question or the self-check is open: a second press opens neither again. */
  private startAsking = false;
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
  /** Today's "All routines" (T10b) opens the page at its routines, once they have loaded. */
  private linkedRoutines = this.route?.snapshot.fragment === ROUTINES_FRAGMENT;
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  private readonly renameSheet = viewChild.required<TemplateRef<unknown>>('renameSheet');
  private readonly removeRoutineQuestion =
    viewChild.required<TemplateRef<unknown>>('removeRoutineQuestion');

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
  protected readonly recordMark = recordMark;
  protected readonly spokenMark = spokenMark;
  /** A finished workout's name as read; a workout of one's own nobody named reads "Your workout" (CX03b2). */
  protected readonly historyName = (item: HistoryWorkout) =>
    shownWorkoutName(item.name, item.isOwn);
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
  /**
   * "Program complete" over a trainee's finished program whose every session was done (the trainee fix plan's CX22c, the
   * lead's call L290), from the program's own read, so the eyebrow never changes once drawn; one that ran out with
   * sessions missed keeps "Program finished". Max and a coach's client keep the hero as built.
   */
  protected readonly programComplete = computed(() => {
    const program = this.program();
    return (
      this.profile() === 'trainee' &&
      program?.phase === 'Finished' &&
      program.sessionCount > 0 &&
      program.completedCount === program.sessionCount
    );
  });
  /**
   * A trainee's finished program's end (TRN-050, CX22c), read once the page has drawn: null while it is out, when it
   * failed and for anyone else, when the hero stands as built. Nothing is worked out here: the rows, `again` and `next`
   * are the server's.
   */
  private readonly programEnd = signal<ProgramEnd | null>(null);
  /** What the hero says of it: the rows under "Your first numbers against your last", and the ways on. */
  protected readonly finishedEnd = computed(() => {
    const end = this.programEnd();
    const read = this.read();
    if (!end || !read || end.id !== read.program?.id) return null;
    return {
      rows: end.lines.map((line) => ({
        key: line.key,
        lift: line.exerciseName,
        words: endRowWords(line, end, read.localDate, this.locale),
      })),
      again: end.again,
      againName: end.again ? runAgainName(end.again.name) : null,
      next: end.next,
    };
  });
  protected readonly runAgainWords = runAgainWords();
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
   * Who reads the page (CLI-026), asked once on each arrival, Training open or closed: a trainee of TB Gym's
   * own space starts workouts of their own here and from their history (notes plan N9b3), beside a running
   * program too (TRN-045), and Max while none runs; TB Gym's programs are the dock's Programs place (the
   * trainee fix plan's CX16b), not a link here. 'max' is apart only for its words (T3b), and 'unknown' is
   * when the profile could not say.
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
  /** "Your workouts" over the page of a trainee of their own with no program (T10b); everyone else's program. */
  protected readonly kicker = computed(() => {
    // Nothing until the page knows who reads it, so a trainee's never reads "Your program" first.
    if (this.loading() || this.profile() === null) return null;
    return this.profile() === 'trainee' && this.program() === null
      ? $localize`Your workouts`
      : $localize`Your program`;
  });
  /**
   * Max's page with no program (T3b): their coach will put one here, and until then they start workouts of their
   * own. A trainee of their own has no empty state (the trainee fix plan's CX42b): their lead is the row.
   */
  protected readonly ownEmpty = computed(() => ({
    heading: $localize`No program yet`,
    description: this.waitingForCoach()
      ? $localize`TB Gym will give you a new coach, who will put your program here. Until then, start a workout of your own.`
      : $localize`Your coach will put your program here. Until then, start a workout of your own.`,
  }));
  /**
   * A trainee's program of TB Gym's whose own plan no longer grants (TRN-034, notes plan N9c3), as the program's read
   * says it (CX20a2's `planClosed`): its sessions are closed and what was logged stays. No row of its week opens the
   * player; a workout left open in it is reached by the hero's "Finish it" alone (CX20b5).
   */
  protected readonly planClosed = computed(() => this.program()?.planClosed === true);
  protected readonly planClosedWords = $localize`This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.`;
  /**
   * Its workout left open when the plan stopped (TRN-040, CX20b5): Upcoming's first item marked finish-only, read only
   * under a closed plan; null when none is open or the read failed, when the hero says its sentence alone.
   */
  protected readonly leftOpen = signal<{
    readonly sessionId: string;
    readonly name: string;
  } | null>(null);
  protected readonly finishItLabel = computed(() => {
    const open = this.leftOpen();
    return open ? $localize`Finish it: ${open.name}:session:` : null;
  });
  /**
   * A Pro plan runs now by the trainee's own profile (SUB-019's `houseTier`): the closed hero says so and leads to
   * Programs (CX20b5). Never on Max, nor for a coach's client.
   */
  protected readonly planRunning = computed(
    () => this.profile() === 'trainee' && this.self.profile()?.houseTier === 'ProPlus',
  );
  /**
   * A trainee whom Max does not coach starts workouts of their own whatever program runs (TRN-045, the trainee fix
   * plan's CX20b6): paying for Pro never puts the free logbook away. Max keeps TRN-033's rule, their coach planning
   * their week (L215): with no program, beside one finished or yet to begin, and beside one whose plan stopped.
   */
  protected readonly ownWorkouts = computed(() => {
    if (!this.houseTrainee()) return false;
    if (this.profile() === 'trainee') return true;
    return !this.programRuns();
  });
  /** A program runs now and leads the page: the foot's start beside it is outlined, "of your own" (CX20b6). */
  private readonly programRuns = computed(
    () => this.program()?.phase === 'Current' && !this.planClosed(),
  );
  protected readonly ownBeside = computed(() => this.ownWorkouts() && this.programRuns());
  /** The workout of one's own on its way to starting: 'new', or the finished one it starts from. */
  protected readonly startingOwn = signal<string | null>(null);
  protected readonly ownProblem = signal<{
    readonly from: string;
    readonly message: string;
    readonly carryOn: boolean;
  } | null>(null);
  /**
   * The trainee's saved routines (T10a, T10b): null until read, and for good while the house keeps routines
   * switched off (every routine route answers 404), when nothing of them shows.
   */
  protected readonly routines = signal<RoutineList | null>(null);
  /** The routines' read has answered, or was never asked: Training draws its top once it and history have. */
  protected readonly routinesSettled = signal(false);
  /**
   * What leads the page of a trainee with no program running (T10b, V8): a skeleton until history and the
   * routines have answered, so nothing jumps; then the row of actions alone, with no picture and no heading,
   * before the first finished workout as after it (the trainee fix plan's CX42b: no stock empty state). Max
   * keeps the empty state, whose words say their coach will put a program there.
   */
  protected readonly ownLead = computed<'waiting' | 'empty' | 'row'>(() => {
    if (this.profile() !== 'trainee') return 'empty';
    return this.historyLoading() || !this.routinesSettled() ? 'waiting' : 'row';
  });
  /**
   * "Your routines" (T10b) wherever workouts of one's own start, once history has answered: with a routine, or
   * after the first finished workout, when it says how to save one.
   */
  protected readonly routinesShown = computed(() => {
    const list = this.routines();
    if (!list || !this.ownWorkouts() || this.historyLoading()) return null;
    return list.routines.length > 0 || this.history().length > 0 ? list : null;
  });
  protected readonly routinesFragment = ROUTINES_FRAGMENT;
  /**
   * A routine's refusal whose card the read again took away (removed on another phone or tab): said over the
   * list, so the reason stays when the card goes.
   */
  protected readonly orphanRoutineProblem = computed(() => {
    const list = this.routines()?.routines ?? [];
    const listed = (id: string) => list.some((item) => item.id === id);
    const start = this.ownProblem();
    if (start?.from.startsWith('routine:') && !listed(start.from.slice('routine:'.length))) {
      return start.message;
    }
    const change = this.routineProblem();
    return change && !listed(change.id) ? change.message : null;
  });
  protected readonly routineMenu: readonly UiMenuItem[] = [
    { label: $localize`Rename`, action: 'rename' },
    { label: $localize`Remove`, action: 'remove', danger: true },
  ];
  /** The routine being renamed, or the one whose removal is asked. */
  protected readonly routineInHand = signal<RoutineCard | null>(null);
  protected readonly routineWorking = signal(false);
  protected readonly removeRoutineMessage = $localize`Workouts you did from it stay in your history.`;
  protected readonly removeRoutineConfirm = $localize`Remove routine`;
  protected readonly removeRoutineCancel = $localize`Keep it`;
  /** A refused rename or removal, said under the routine's card. */
  protected readonly routineProblem = signal<{
    readonly id: string;
    readonly message: string;
  } | null>(null);
  protected readonly canShowMoreHistory = computed(
    () =>
      (!this.showAllHistory() && this.history().length > HISTORY_PREVIEW) ||
      (this.showAllHistory() && this.historyNextSkip() !== null),
  );

  constructor() {
    super();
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
    // Today's "All routines" (T10b) is followed once the list is on the page, after history has answered.
    effect(() => {
      if (this.routinesShown() !== null) untracked(() => this.followRoutinesLink());
    });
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
        this.shareSheets.open(this.shareSheet(), {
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
   * "Do it now": asks once, then the health self-check for a trainee (CX15), starts the missed session's workout and
   * opens the player on it. The server decides whether it still may (TRN-020 v2) and says why not, under the session.
   */
  protected async doItNow(session: ProgramSession): Promise<void> {
    if (this.starting() !== null || this.startAsking) return;
    const planned = formatDate(session.date + 'T12:00:00', 'EEE d MMM', this.locale);
    // Only someone with a coach is told their coach sees it: a trainee of their own has none (T3b).
    this.doItNowMessage.set(
      this.hasCoach()
        ? $localize`It was planned for ${planned}:day:. Done now, it counts as done late, and your coach sees that.`
        : $localize`It was planned for ${planned}:day:. Done now, it counts as done late.`,
    );
    this.startAsking = true;
    try {
      const dialog = this.dialogs.open<boolean>(this.doItNowDialog(), {
        title: $localize`Do ${session.name}:session: now?`,
        closeLabel: $localize`Close`,
      });
      if ((await firstValueFrom(dialog.closed)) !== true) return;
      if (!(await this.healthCheck.ask({ until: this.destroyRef }))) return;
    } finally {
      this.startAsking = false;
    }
    return this.startSession(session);
  }

  /**
   * "Start now": a later session of this week that a trainee of TB Gym's own space may do before its
   * day (TRN-020, notes plan N9c3). It asks no question of its own, since it counts on its own day, never late; the
   * health self-check may (CX15). The player plays only started workouts, so it is started here first, then opened.
   */
  protected async startEarly(session: ProgramSession): Promise<void> {
    if (this.starting() !== null || this.startAsking) return;
    this.startAsking = true;
    try {
      if (!(await this.healthCheck.ask({ until: this.destroyRef }))) return;
    } finally {
      this.startAsking = false;
    }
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
        this.days.changed();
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
      this.programEnd.set(null);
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
        const profile = this.profile();
        const houseTrainee = profile === 'trainee' || profile === 'max';
        // A trainee's routines, read beside the rest; a coach's client has none to ask for (T10b).
        if (houseTrainee) void this.loadRoutines();
        else this.routinesSettled.set(true);
        // Only a trainee's program can lose its plan; a coach's client never asks. Read before the hero is drawn.
        this.leftOpen.set(
          houseTrainee && read.program?.planClosed === true
            ? await owner.wait(this.readLeftOpen())
            : null,
        );
        this.read.set(read);
        this.openWeeks.set(new Set());
        this.followWeekLink();
        // A trainee's finished program says its end once the hero is drawn (CX22c); Max and a coach's client ask nothing.
        if (this.profile() === 'trainee' && read.program?.phase === 'Finished') {
          void this.loadEnd(read.program.id);
        }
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
   * The finished program's end (TRN-050, CX22c): extra to the hero, so while it is out and when it fails (Training closed
   * since, a 404, no signal) nothing is said and the hero stands as built.
   */
  private async loadEnd(programId: string): Promise<void> {
    return this.scope.run('program-end', async (owner) => {
      try {
        // Asked for here alone, so a coach's client's Training never builds it.
        const api = this.injector.get(ProgramEndApi);
        const end = await owner.wait(firstValueFrom(api.programEnd(programId)));
        this.programEnd.set(end?.kind === 'Program' && end.id === programId ? end : null);
      } catch {
        if (owner.current) this.programEnd.set(null);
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
      await this.coaches.read();
      return { profile: 'max', waiting: false };
    } catch (error) {
      return {
        profile: 'max',
        waiting: error instanceof HttpErrorResponse && error.status === 404,
      };
    }
  }

  /**
   * The workout left open in a program whose plan stopped (TRN-040): Upcoming's first page lists it first, marked
   * finish-only (CX20a2). When it cannot be read the closed hero says its sentence alone.
   */
  private async readLeftOpen(): Promise<{ sessionId: string; name: string } | null> {
    try {
      const upcoming = await firstValueFrom(this.api.getMyUpcomingTraining());
      const open = upcoming.unfinishedWorkouts.find((item) => item.finishOnly === true);
      return open ? { sessionId: open.workout.sessionId, name: open.workout.name } : null;
    } catch {
      return null;
    }
  }

  /**
   * A workout of one's own (TRN-033), empty or from a finished workout of the history, whose exercises
   * still in the pool come in their order with empty sets; the player opens on it. A refusal is said
   * where it was asked, with Carry on when one is already in progress.
   */
  protected async startOwn(fromWorkoutId: string | null): Promise<void> {
    return this.startOwnFrom(fromWorkoutId ?? 'new', () => this.ownApi.start(fromWorkoutId));
  }

  /** A workout of one's own from a saved routine (T10b), which takes its name; refused as any start is. */
  protected async startRoutine(routine: RoutineCard): Promise<void> {
    return this.startOwnFrom(`routine:${routine.id}`, () =>
      this.ownApi.startFromRoutine(routine.id),
    );
  }

  private async startOwnFrom(
    from: string,
    start: () => ReturnType<OwnWorkoutApi['start']>,
  ): Promise<void> {
    // Asked before the lane is taken, since a second press would otherwise cancel the first start; the
    // action's first line runs at once, in the same call, so no press slips in between.
    if (this.startingOwn() !== null) return;
    const fromRoutine = from.startsWith('routine:');
    return this.scope.run('start-own', async (owner) => {
      this.startingOwn.set(from);
      this.ownProblem.set(null);
      this.routineProblem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const view = await owner.wait(firstValueFrom(start()));
        this.days.changed();
        await this.router.navigate(['/training/today'], {
          queryParams: { sessionId: view.workoutExecutionId },
        });
      } catch (error) {
        if (owner.current) {
          this.ownProblem.set({
            from,
            message: fromRoutine
              ? routineStartRefusalWords(error, startRefusalWords)
              : startRefusalWords(error),
            carryOn: ownRefusal(error) === 'in-progress',
          });
          // A routine removed elsewhere, or routines switched off: the list is read again (T10b).
          if (fromRoutine && ownRefusal(error) === 'gone') void this.loadRoutines();
        }
      } finally {
        if (owner.current) this.startingOwn.set(null);
      }
    });
  }

  /** The trainee's routines; a 404 means the house keeps them switched off, and any failure shows none. */
  private async loadRoutines(): Promise<void> {
    return this.scope.run('routines', async (owner) => {
      try {
        this.routines.set(mapRoutines(await owner.wait(firstValueFrom(this.ownApi.routines()))));
      } catch {
        if (owner.current) this.routines.set(null);
      } finally {
        if (owner.current) this.routinesSettled.set(true);
      }
    });
  }

  /** A history row's record: "110 kg × 15", or "15" for most reps (T12b). */
  protected recordSet(record: HistoryRecord): string {
    return recordFigures(record.kind, record.reps, record.load, record.unit, this.locale);
  }

  /**
   * The logbook's line on a row whose workout started lines (CX42b): "Your starting line: 3 moves, 6 sets.", as the
   * finish heads its own (CX14d), with the row's counts; null when it started none.
   */
  protected startingLineWords(item: HistoryWorkout): string | null {
    return item.startingLines.length > 0
      ? startingLineHeading(countLines(item.startingLines))
      : null;
  }

  protected routineExercises(routine: RoutineCard): string {
    return routineExercisesLine(routine);
  }

  protected routineLastDone(routine: RoutineCard): string | null {
    return routineLastDoneLine(routine, this.locale);
  }

  protected routineMenuLabel(routine: RoutineCard): string {
    return $localize`More for ${routine.name}:name:`;
  }

  protected routineAction(action: string, routine: RoutineCard): void {
    if (this.routineWorking()) return;
    this.routineProblem.set(null);
    if (action === 'rename') {
      this.routineInHand.set(routine);
      this.show(this.renameSheet(), $localize`Rename routine`);
    } else if (action === 'remove') {
      void this.requestRemoveRoutine(routine);
    }
  }

  /**
   * The routine moved on elsewhere, or routines closed: the list is read again under the open sheet, which then
   * holds the routine as it stands now, its new version and name, so Rename tried again can work.
   */
  protected async routinesStale(): Promise<void> {
    const held = this.routineInHand();
    await this.loadRoutines();
    const fresh = held ? this.routines()?.routines.find((item) => item.id === held.id) : undefined;
    if (fresh) this.routineInHand.set(fresh);
  }

  /** The rename sheet closed: renamed in place with a toast, or closed as it was, asking first when typed. */
  protected async renamed(routine: RoutineCard | null, sheet: Closable): Promise<void> {
    if (!routine) {
      await this.closeAsking(sheet);
      return;
    }
    this.routines.update((list) => (list ? withRoutine(list, routine) : list));
    this.done(sheet, $localize`Routine renamed.`);
  }

  /**
   * "Remove {name}?" in the danger colour: a routine is a template, so it is deleted outright, and the
   * workouts done from it stay in history.
   */
  private async requestRemoveRoutine(routine: RoutineCard): Promise<void> {
    this.routineInHand.set(routine);
    const dialog = this.dialogs.open<boolean>(this.removeRoutineQuestion(), {
      title: $localize`Remove ${routine.name}:name:?`,
      closeLabel: $localize`Close`,
    });
    if ((await firstValueFrom(dialog.closed)) !== true) return;
    return this.scope.run('routine-write', async (owner) => {
      this.routineWorking.set(true);
      try {
        await owner.wait(this.csrf.refresh());
        await owner.wait(firstValueFrom(this.ownApi.removeRoutine(routine.id, routine.version)));
        this.routines.update((list) =>
          list
            ? {
                ...list,
                routines: list.routines.filter((item) => item.id !== routine.id),
                canSave: true,
              }
            : list,
        );
        this.toast.show($localize`Routine removed.`, { tone: 'success' });
        this.focusRoutinesHeading();
      } catch (error) {
        if (!owner.current) return;
        this.routineProblem.set({
          id: routine.id,
          message: routineChangeRefusalWords(
            error,
            'change',
            $localize`The routine couldn’t be removed. Try again.`,
          ),
        });
        if (ownRefusal(error) !== null) void this.loadRoutines();
      } finally {
        if (owner.current) this.routineWorking.set(false);
      }
    });
  }

  /** A removed routine's card takes its menu, which had focus, away: the list's heading takes it. */
  private focusRoutinesHeading(): void {
    afterNextRender(
      () => document.getElementById('routines-heading')?.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /** Today's "All routines" link, followed once its part of the page is there. */
  private followRoutinesLink(): void {
    if (!this.linkedRoutines) return;
    this.linkedRoutines = false;
    this.bringIntoView(ROUTINES_FRAGMENT);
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
    this.programEnd.set(null);
    this.starting.set(null);
    this.startProblem.set(null);
    this.profile.set(null);
    this.waitingForCoach.set(false);
    this.leftOpen.set(null);
    this.startingOwn.set(null);
    this.ownProblem.set(null);
    this.routines.set(null);
    this.routinesSettled.set(false);
    this.routineInHand.set(null);
    this.routineWorking.set(false);
    this.routineProblem.set(null);
    this.closeSheets();
  }
}
