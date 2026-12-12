import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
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
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { ClientCoachStore } from '../../core/client-self/client-coach.store';
import { HOUSE_COACH_PHOTO_SOURCE } from '../../core/house/house-coach-photo';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { EmptyState } from '../../ui/empty-state';
import { Skeleton } from '../../ui/skeleton';
import { HousePlansApi } from '../account/house-plans-api';
import { openAskOf, type HousePlans } from '../account/house-plans.models';
import { AnswersApi } from '../answers/answers-api';
import type { FirstRun } from '../answers/answers.models';
import { HomeAsk } from '../answers/home-ask';
import { byCoach } from '../house/house-coach-card';
import { HouseProgramStart } from './house-program-start';
import { HouseProgramStartSheet } from './house-program-start-sheet';
import { HouseProgramsApi } from './house-programs-api';
import {
  cardTry,
  coachedOnMax,
  equipmentLine,
  factsLine,
  freeStartDaysLine,
  homeAskShown,
  laterBlock,
  leftOpenCancelledWords,
  leftOpenPausedWords,
  planCardProgram,
  priceLine,
  programDay,
  programStopRefusal,
  refusalWords,
  shelfHomeLead,
  startByLine,
  startHerePrograms,
  starterStartDay,
  startOffered,
  startSheetTitle,
  stopQuestion,
  suitsShown,
  trainingClosed,
  type HouseProgram,
  type HousePrograms as HouseProgramsRead,
  type RefusalContext,
} from './house-programs.models';
import { ownTrainingClosedWords } from './own-workout.models';
import { runAgainName, runAgainWords } from './program-end.models';
import { StarterApi } from './starter-api';
import {
  followRefusal,
  starterFoot,
  stopRefusal,
  type Starter,
  type StarterRefusal,
} from './starter.models';

type PageState = 'loading' | 'ready' | 'error' | 'gone' | 'closed';

/** Whether Max coaches the trainee today, and then whether they wait for a new coach (N9d1b). */
interface MaxRead {
  readonly coached: boolean;
  readonly waiting: boolean;
}

/**
 * TB Gym's programs for a self-directed trainee of the house (notes plan N9c4, TRN-034; trainee fix plans CX16b
 * and CX19b): under Pro the pass first (and when it ends), then on Free and under Pro the programs to start here
 * under "Start here.", drawn on Today's hero; then each program the house offers with what it promises, how long
 * it runs, on how many days and for how long a session, whom it is for, what it needs, a link to its
 * page with week 1 in full (CX20b7), the maxes it reads, and Start. The page draws the read's order and sorts nothing. Start opens the start sheet (CX20b1),
 * where the trainee reads the days and the last day to start and types their own maxes. On Free nothing stands above the programs but an ask already waiting on TB
 * Gym, and each card ends with what Pro costs ("paying opens soon" while asks are closed, the coachless plan's
 * default 5). A run's later block whose block before stands in its way is one line. The server decides what may
 * start and refuses the rest (N9c3); this page says why in the house's words, and every day it shows comes from
 * the server. A trainee Max coaches, with no Pro pass, reads that their coach picks their program instead of
 * Pro's price (N9c5b), or, with no coach for now, that TB Gym will give them one (T3b). Since CX11b1 a start-here card
 * is TB Gym's starter, free on any plan (TRN-038): no price line and no Start, but "Start today", the sessions done
 * with the next one to open, "Run it again" once all are done, or the other start-here program followed; the follow
 * and its stop are the server's, read from `GET /api/training/me/starter`. Since CX20b4 (D2, T16b) every paid card under
 * a plan says the day to start it by, Free's say how many days the Pro option on sale leaves to start them, the plan
 * card stops a program started from the list ("Stop this program", Programs alone), and a workout left open when its
 * plan stopped is said there with the way to the player, with a plan or without one. Since CX20b8 (Q7 (a)) each paid
 * card on Free also offers "Try {session} free", a text link to the page before its first session, and a program's
 * page's "Start it on Programs" brings its start-here card into view.
 */
@Component({
  selector: 'app-house-programs',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    HomeAsk,
    HouseProgramStartSheet,
    NgTemplateOutlet,
    RouterLink,
    Skeleton,
    UiConfirm,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './house-programs.html',
  styleUrl: './house-programs.scss',
})
export class HousePrograms extends GuardedSheets {
  private readonly api = inject(HouseProgramsApi);
  private readonly starters = inject(StarterApi);
  private readonly housePlans = inject(HousePlansApi);
  /** The first run's read (CX13a), for the start-here card's day and the home ask (CX13c item 11). */
  private readonly answers = inject(AnswersApi);
  private readonly self = inject(ClientSelfStore);
  /** The coach, read once for every client page that names them and the dock (UI plan R7.1c). */
  private readonly coaches = inject(ClientCoachStore);
  /** TB Gym's coach card, read once per space and session (CX19c): the lede and each card name them. */
  private readonly houseCoach = inject(HouseCoachStore);
  private readonly profiles = inject(ApiClient);
  private readonly csrf = inject(CsrfService);
  private readonly router = inject(Router);
  private readonly tenants = inject(TenantStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  /** What follows the start sheet: the health self-check (CX15), the token and Start under its key (CX20b1). */
  private readonly programStart = inject(HouseProgramStart);
  /** The client's day in one place, which Today and the dock's plate read: told when a program stops (CX20b4). */
  private readonly days = inject(ClientDayStore);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly noticeLine = viewChild<ElementRef<HTMLElement>>('notice');
  private readonly startSheet = viewChild.required<TemplateRef<unknown>>('startSheet');
  /** The Stop question of the starter and of a program started from the list, a kit dialog. */
  private readonly startDialog = viewChild.required<TemplateRef<unknown>>('startDialog');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  private loadedTenantId: string | null = null;
  private destroyed = false;
  /** A program's page's "Start it on Programs" names its card (`#program-{listingId}`, CX20b8): shown once read. */
  private linkedCard = inject(ActivatedRoute).snapshot.fragment;
  /** A lift was saved, or the sheet said the page is out of date: the list reads again once it closes. */
  private rereadOnClose = false;

  protected readonly loadingLabel = $localize`Loading TB Gym’s programs…`;
  protected readonly homeLead = shelfHomeLead();

  /** The tiers as the page names them (Q3, trainee plan CX03a): from the one source, never typed here. */
  protected readonly proName = houseTierName('ProPlus');
  protected readonly maxName = houseTierName('Max');
  /** The coach's first name while the house names one (CX19c), and the photo the build carries, if any. */
  protected readonly coachName = computed(() => this.houseCoach.card()?.firstName ?? null);
  protected readonly coachPhoto = inject(HOUSE_COACH_PHOTO_SOURCE);
  protected readonly byCoach = byCoach;

  protected readonly state = signal<PageState>('loading');
  protected readonly read = signal<HouseProgramsRead | null>(null);
  /** The starter as the trainee follows it, read beside the programs when one starts here (CX11b1). */
  protected readonly starter = signal<Starter | null>(null);
  /**
   * The first run's read beside the programs while one starts here, off Max (CX13c item 11): the day a follow starts
   * on and whether a home program to start here is offered. Null when not read or the read failed, which leaves the
   * start-here card as CX11b1 draws it and shows no "I want one".
   */
  private readonly firstRun = signal<FirstRun | null>(null);
  /** The day a start-here follow starts on when later than today ("Start on Thursday"); null starts it today. */
  private readonly laterDay = computed(() => starterStartDay(this.firstRun()));
  /** What the house sells, read on Free alone; null when not read or the read failed. */
  private readonly plans = signal<HousePlans | null>(null);
  /**
   * Whether Max coaches the trainee today, read from their own profile beside the plans, with no pass
   * alone; null when not read or the read failed, which keeps Free's words (N9c5b).
   */
  private readonly coachedByTheHouse = signal<boolean | null>(null);
  /** On Max, no coach named for now: `/me/coach` answered 404. Any other answer keeps "your coach". */
  private readonly waitingForCoach = signal(false);
  /** The program whose Start is on its way. */
  protected readonly starting = signal<string | null>(null);
  /** The start sheet or the self-check after it is open: a second press opens no second one. */
  private confirming = false;
  protected readonly startProblem = signal<{ listingId: string; message: string } | null>(null);
  /** The start-here program whose follow or stop is on its way (CX11b1). */
  protected readonly following = signal<string | null>(null);
  /** The Stop question is open: a second press opens no second one. */
  private confirmingStop = false;
  /** The program whose Stop is on its way (CX20b4): a second tap sends nothing while the first is out. */
  protected readonly stopping = signal<string | null>(null);
  /** A Stop refused in words said under the plan card's running line, with the way to a workout open (L208). */
  protected readonly stopProblem = signal<{
    programId: string;
    message: string;
    finishWorkout: boolean;
  } | null>(null);
  /** Said above the list after a Start found it out of date, once the list was read again. */
  protected readonly notice = signal<string | null>(null);
  /** The Stop question: the starter's, or a program's with the note under its message (CX20b4). */
  protected readonly question = signal<{
    title: string;
    message: string;
    note: string | null;
    confirm: string;
    cancel: string;
  } | null>(null);
  /** The program the start sheet opened with, and the house's day it was read on (CX20b1). */
  protected readonly startSheetFor = signal<{ program: HouseProgram; today: string } | null>(null);
  protected readonly sheetBusy = signal(false);
  /**
   * The newest read's days for the program the start sheet holds: after a change of days the line follows the read
   * again, and a read that fails leaves it out, since it would say the old days.
   */
  protected readonly sheetDays = computed(() => {
    const opened = this.startSheetFor();
    const read = this.read();
    if (!opened || !read) return null;
    return read.programs.find((program) => program.listingId === opened.program.listingId) ?? null;
  });
  /** The house week's first day from the first run's read, which orders the days question's letters. */
  protected readonly weekStartsOn = computed(() => this.firstRun()?.weekStartsOn ?? null);

  /** The label of Start on a program run before (CX22c, L289). */
  protected readonly runAgainWords = runAgainWords();
  protected readonly closedWords = computed(() => ownTrainingClosedWords(''));
  private readonly context = computed<RefusalContext | null>(() => {
    const read = this.read();
    return read ? this.contextOf(read) : null;
  });
  /** On Max with no Pro+ pass: their coach picks their program, and the plan card names the one running. */
  protected readonly max = computed(() => {
    const read = this.read();
    if (!read || !coachedOnMax(read, this.coachedByTheHouse())) return null;
    return { waiting: this.waitingForCoach() };
  });
  protected readonly pass = computed(() => {
    const read = this.read();
    if (!read?.pass) return null;
    return { until: this.day(read.pass.lastDay) };
  });
  /**
   * What the plan card says of the trainee's program (CX20b4): under Pro or on Max the program running (with Stop
   * where it was started from the list and its plan runs) or a program finished that still holds its days; and,
   * whatever the plan, a workout left open when its plan stopped, with the way to the player (TRN-040).
   */
  protected readonly standing = computed(() => {
    const read = this.read();
    const program = read ? planCardProgram(read) : null;
    if (program === null) return null;
    switch (program.kind) {
      case 'left-open':
        return {
          kind: program.kind,
          sentence: program.cancelled
            ? leftOpenCancelledWords(program.name)
            : leftOpenPausedWords(program.name),
          sessionId: program.sessionId,
        };
      case 'running':
        return this.pass() || this.max()
          ? {
              ...program,
              until: this.day(program.lastDay),
              stopName: $localize`Stop this program, ${program.name}:program:`,
            }
          : null;
      case 'finished':
        return this.pass() || this.max() ? { ...program, until: this.day(program.lastDay) } : null;
    }
  });
  /** Free: no Pro plan, and Max not coaching them (a profile not read keeps Free's words, N9c5b). */
  protected readonly free = computed(() => {
    const read = this.read();
    return read !== null && read.pass === null && this.max() === null;
  });
  /**
   * On Free, the plan an ask waiting on TB Gym is for, named as the house names its plans (Q3), not as its staff
   * typed the plan on sale; null with no ask, or when the plans could not be read.
   */
  protected readonly askedFor = computed(() => {
    const asked = this.free() ? openAskOf(this.plans()?.asks ?? []) : null;
    return asked ? houseTierName(asked.tier) : null;
  });
  /** On Free (no Pro plan, and Max not coaching them): what Pro costs, at the foot of every card. */
  protected readonly foot = computed(() =>
    this.free() ? priceLine(this.plans(), this.locale) : null,
  );
  /** Everything a card says, worked out once per read. */
  protected readonly cards = computed(() => {
    const read = this.read();
    const context = this.context();
    const starter = this.starter();
    if (!read || !context) return [];
    return read.programs.map((program) => ({
      program,
      later: laterBlock(program, read, this.locale),
      facts: factsLine(program),
      suits: suitsShown(program),
      needs: equipmentLine(program),
      // The maxes are typed in the start sheet (the lead's call L182): one sentence says the weights come from them.
      fromBest: program.maxes.length > 0,
      getProName: $localize`Get ${this.proName}:tier:, to start ${program.name}:program:`,
      // The program's page (CX20b7, L226): "See the week" on a start-here card, "See week 1" on the rest.
      seeWeek: program.startsHere ? $localize`See the week` : $localize`See week 1`,
      seeWeekName: program.startsHere
        ? $localize`See the week, ${program.name}:program:`
        : $localize`See week 1, ${program.name}:program:`,
      // On Free, a paid card's "Try {session} free" to the page before its first session (Q7 (a), CX20b8).
      tryDay: this.free() ? cardTry(program) : null,
      // Under Pro, Start opens the start sheet where it can start or a max is all that is missing (E25).
      startOffered: startOffered(program),
      // A program run to its end before (CX22a's `lastRun`) reads "Run it again, heavier" there (CX22c, L289).
      runAgainName: program.lastRun !== null ? runAgainName(program.name) : null,
      refusal: program.refusal === null ? null : refusalWords(program.refusal, program, context),
      // Under a plan: the day to start it by (T16b's item 1, the lead's call L202).
      startBy: startByLine(program, read, this.locale),
      // On Free: how many days the Pro option on sale leaves to start it (L200, L201).
      freeDays: freeStartDaysLine(program, read.startDaysOfferId, this.plans()),
      // A start-here card's foot, from the starter's read (CX11b1), on the first run's day (CX13c); drawn on Start
      // here's cards alone.
      starter:
        program.startsHere && starter
          ? starterFoot(program, starter, this.locale, this.laterDay())
          : null,
    }));
  });

  /** On Free and under Pro, the programs to start here, drawn first under their heading; none on Max (CX19b). */
  private readonly startingHere = computed(() => {
    const read = this.read();
    if (!read) return new Set<string>();
    const onMax = this.max() !== null;
    return new Set(startHerePrograms(read.programs, onMax).map((program) => program.listingId));
  });
  protected readonly startHereCards = computed(() =>
    this.cards().filter((card) => this.startingHere().has(card.program.listingId)),
  );
  protected readonly otherCards = computed(() =>
    this.cards().filter((card) => !this.startingHere().has(card.program.listingId)),
  );
  /** "No home program yet. I want one" under the Start here cards (CX13c item 11). */
  protected readonly homeAsk = computed(() =>
    homeAskShown(
      this.startHereCards().map((card) => card.program),
      this.firstRun(),
    ),
  );

  constructor() {
    super();
    this.scope.onReset(() => {
      this.loadedTenantId = null;
      this.closeSheets();
      this.read.set(null);
      this.starter.set(null);
      this.firstRun.set(null);
      this.following.set(null);
      this.plans.set(null);
      this.coachedByTheHouse.set(null);
      this.waitingForCoach.set(false);
      this.starting.set(null);
      this.startProblem.set(null);
      this.stopping.set(null);
      this.stopProblem.set(null);
      this.notice.set(null);
      this.state.set('loading');
    });
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    effect(() => {
      this.scope.epoch();
      const tenantId = this.tenants.selectedTenantId();
      if (tenantId && tenantId !== this.loadedTenantId) {
        this.loadedTenantId = tenantId;
        void this.load();
      }
    });
    this.destroyRef.onDestroy(() => (this.destroyed = true));
  }

  protected confirmDialog(): TemplateRef<unknown> {
    return this.confirmTemplate();
  }

  /** A save on its way keeps the sheet open until it answers; typed work asks before it goes. */
  protected override canClose(): boolean | Promise<boolean> {
    return this.sheetBusy() ? false : super.canClose();
  }

  /** The list; quietly after a write, so the page keeps what it shows until the new read lands. */
  protected async load(quiet = false): Promise<void> {
    return this.scope.run('load', async (owner) => {
      if (!quiet || this.read() === null) this.state.set('loading');
      try {
        const read = await owner.wait(firstValueFrom(this.api.programs()));
        if (trainingClosed(read)) {
          this.present(null, null, null, null, 'closed');
          return;
        }
        // Only a trainee of the house reads the coach's name (CX19c). It comes when it comes: the list never
        // waits for it, and a failed read names nobody.
        void this.houseCoach.read();
        // What the house sells, and whether Max coaches them, matter only with no pass: under one there
        // is nothing to ask for. The starter matters while a program starts here. All are read at once, so
        // Free waits for no second round trip; a starter that cannot be read fails the page, whose Try again
        // reads them all, since its cards would otherwise offer a start on a guess.
        // The first run's read waits for Max's answer alone: Max is never asked it (the server answers 404 there).
        const startsHere = read.programs.some((program) => program.startsHere);
        const maxRead = read.pass === null ? this.readMax(owner) : Promise.resolve(null);
        const [plans, max, starter, firstRun]: [
          HousePlans | null,
          MaxRead | null,
          Starter | null,
          FirstRun | null,
        ] = await Promise.all([
          read.pass === null ? this.readPlans(owner) : Promise.resolve(null),
          maxRead,
          startsHere ? owner.wait(firstValueFrom(this.starters.starter())) : Promise.resolve(null),
          startsHere
            ? maxRead.then((onMax) => (onMax?.coached ? null : this.readFirstRun(owner)))
            : Promise.resolve(null),
        ]);
        if (starter !== null && !starter.isAllowed) {
          this.present(null, null, null, null, 'closed');
          return;
        }
        this.present(read, max?.coached === true ? null : plans, max, starter, 'ready', firstRun);
      } catch (error) {
        if (!owner.current) return;
        const status = error instanceof HttpErrorResponse ? error.status : null;
        // A 404 is no failure: the programs are TB Gym's own trainees' alone, and this is not one.
        this.present(
          null,
          null,
          null,
          null,
          status === 404 ? 'gone' : status === 403 ? 'closed' : 'error',
        );
      }
    });
  }

  /**
   * The press on Start (CX20b1): opens the start sheet, titled "Start {program}", which names the days and the last day
   * to start and takes the maxes; then `HouseProgramStart` asks the health self-check (CX15), starts the version read
   * from the house's day under its key and tells the day's store, and the page says so and opens Training. A second
   * press opens nothing until the sheet and the self-check have answered.
   */
  protected async start(program: HouseProgram): Promise<void> {
    const read = this.read();
    if (!read || this.confirming || this.starting() !== null) return;
    this.confirming = true;
    let go = false;
    try {
      this.startSheetFor.set({ program, today: read.today });
      this.rereadOnClose = false;
      this.sheetBusy.set(false);
      const sheet = this.show<boolean>(this.startSheet(), startSheetTitle(program));
      go = (await firstValueFrom(sheet.closed)) === true;
    } finally {
      this.sheetBusy.set(false);
      if (!go) this.confirming = false;
    }
    if (!go) {
      this.readAfterSheet();
      return;
    }

    try {
      await this.startNow(program, read);
    } finally {
      this.confirming = false;
    }
  }

  /** The start once the sheet said "Start today": the self-check, then Start, in the page's lane. */
  private startNow(program: HouseProgram, read: HouseProgramsRead): Promise<void> {
    return this.scope.run('start', async (owner) => {
      this.starting.set(program.listingId);
      this.startProblem.set(null);
      this.notice.set(null);
      try {
        const outcome = await owner.wait(
          this.programStart.start(
            program,
            () => this.contextOf(this.read() ?? read),
            this.destroyRef,
          ),
        );
        if (outcome.kind === 'started') {
          this.toast.show(
            $localize`${outcome.started.name || program.name}:program: started. Its sessions are on Today and Training.`,
            { tone: 'success' },
          );
          await this.router.navigate(['/training/program']);
          return;
        }
        if (outcome.kind === 'closed') {
          this.readAfterSheet();
          return;
        }
        const refused = outcome.refusal;
        if (refused.stale) {
          this.rereadOnClose = false;
          this.notice.set(refused.message);
          this.starting.set(null);
          await this.load(true);
          this.focusNotice();
          return;
        }
        this.startProblem.set({ listingId: program.listingId, message: refused.message });
        this.readAfterSheet();
      } finally {
        if (owner.current) this.starting.set(null);
      }
    });
  }

  /**
   * "Start today" or "Run it again, a little heavier" on a start-here card (CX11b1): follows the version read from
   * the house's day, free, then opens its first session's page. "Start on Thursday" (CX13c item 11) follows from the
   * first run's day instead, and the card then reads as a followed one, with its toast. Nothing asks first: following
   * starts no session.
   */
  protected async followStarter(
    program: HouseProgram,
    startsOn: string | null = null,
  ): Promise<void> {
    const read = this.read();
    if (!read || this.following() !== null) return;
    const day = startsOn ?? read.today;
    await this.scope.run('starter', async (owner) => {
      this.following.set(program.listingId);
      this.startProblem.set(null);
      this.notice.set(null);
      try {
        // A follow straight after sign-in needs the token read after it (as Start does).
        await owner.wait(this.csrf.refresh());
        const starter = await owner.wait(
          firstValueFrom(this.starters.follow(program.listingId, program.templateVersionId, day)),
        );
        this.starter.set(starter);
        const later =
          day !== read.today ? starterFoot(program, starter, this.locale, day).startsLater : null;
        if (later !== null) {
          // Its day is later: nothing to open today. The card reads as followed, and the toast says when.
          this.toast.show($localize`${program.name}:program: starts on ${later.weekday}:day:.`, {
            tone: 'success',
          });
          this.keepFocus();
        } else if (starter.nextSessionId) {
          await this.router.navigate(['/training/house-sessions', starter.nextSessionId], {
            state: { from: 'programs' },
          });
        }
      } catch (error) {
        if (owner.current) await this.starterRefused(owner, program, followRefusal(error));
      } finally {
        if (owner.current) this.following.set(null);
      }
    });
  }

  /** "Stop {program}": asks in the kit's dialog, then ends the follow; its workouts stay in history. */
  protected async stopStarter(program: HouseProgram): Promise<void> {
    const follow = this.starter()?.follow;
    if (!follow || follow.listingId !== program.listingId) return;
    if (this.confirmingStop || this.following() !== null) return;
    const title = $localize`Stop ${program.name}:program:?`;
    this.question.set({
      title,
      message: $localize`Your workouts from it stay in your history. You can start it again from week 1 whenever you like.`,
      note: null,
      confirm: $localize`Stop program`,
      cancel: $localize`Keep going`,
    });
    this.confirmingStop = true;
    const dialog = this.dialogs.open<boolean>(this.startDialog(), {
      title,
      closeLabel: $localize`Close`,
    });
    const answer = await firstValueFrom(dialog.closed);
    this.confirmingStop = false;
    if (answer !== true) return;

    await this.scope.run('starter', async (owner) => {
      this.following.set(program.listingId);
      this.startProblem.set(null);
      this.notice.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const starter = await owner.wait(
          firstValueFrom(this.starters.stop(follow.followId, follow.version)),
        );
        this.starter.set(starter);
        this.toast.show($localize`${program.name}:program: stopped.`, { tone: 'success' });
        this.keepFocus();
      } catch (error) {
        if (owner.current) await this.starterRefused(owner, program, stopRefusal(error));
      } finally {
        if (owner.current) this.following.set(null);
      }
    });
  }

  /**
   * "Stop this program" on the plan card (CX20b4, TRN-041): asks in the kit's dialog what the read shows to be true
   * (L204), "Keep going" focused first; then, after a fresh antiforgery token, stops the version read. Stopped, the toast
   * says so, the list and the day's store read again, and the heading takes focus. Refused, the words say why (L205,
   * L208). A second tap opens no second question and sends nothing while the first is out.
   */
  protected async stopProgram(): Promise<void> {
    const read = this.read();
    const running = read?.running ?? null;
    if (!read || !running || running.listingId === null || running.planEnded) return;
    if (this.confirmingStop || this.stopping() !== null) return;
    const asked = stopQuestion(read, this.locale);
    if (asked === null) return;
    this.question.set({
      ...asked,
      confirm: $localize`Stop program`,
      cancel: $localize`Keep going`,
    });
    this.confirmingStop = true;
    const dialog = this.dialogs.open<boolean>(this.startDialog(), {
      title: asked.title,
      closeLabel: $localize`Close`,
      // "Keep going" first: the safe answer holds focus.
      initialFocus: '[data-confirm-cancel]',
    });
    const answer = await firstValueFrom(dialog.closed);
    this.confirmingStop = false;
    if (answer !== true) return;

    const { programId, name, version } = running;
    await this.scope.run('stop', async (owner) => {
      this.stopping.set(programId);
      this.stopProblem.set(null);
      this.startProblem.set(null);
      this.notice.set(null);
      try {
        // A stop straight after sign-in needs the token read after it (as Start does).
        await owner.wait(this.csrf.refresh());
        const stopped = await owner.wait(firstValueFrom(this.api.stop(programId, version)));
        this.toast.show($localize`${stopped.name || name}:program: stopped.`, { tone: 'success' });
        this.days.changed();
        this.stopping.set(null);
        await this.load(true);
        if (owner.current) this.focusHeading();
      } catch (error) {
        if (!owner.current) return;
        const refused = programStopRefusal(error);
        this.stopping.set(null);
        if (refused.aboveList) {
          this.notice.set(refused.message);
          await this.load(true);
          if (owner.current) this.focusNotice();
          return;
        }
        this.stopProblem.set({
          programId,
          message: refused.message,
          finishWorkout: refused.finishWorkout,
        });
        if (refused.stale) await this.load(true);
      } finally {
        if (owner.current) this.stopping.set(null);
      }
    });
  }

  /** The words of a Stop refused for the program on the plan card; null for any other. */
  protected stopProblemOf(programId: string): {
    message: string;
    finishWorkout: boolean;
  } | null {
    const problem = this.stopProblem();
    return problem?.programId === programId ? problem : null;
  }

  /** A follow or a stop refused: the server's words above the list read again, or under the card. */
  private async starterRefused(
    owner: TenantOperation,
    program: HouseProgram,
    refused: StarterRefusal,
  ): Promise<void> {
    if (refused.stale) {
      this.notice.set(refused.message);
      this.following.set(null);
      await this.load(true);
      if (owner.current) this.focusNotice();
      return;
    }
    this.startProblem.set({ listingId: program.listingId, message: refused.message });
  }

  /** The start sheet closed: "Start today" goes on to the start; Not now with numbers typed asks first. */
  protected startSheetClosed(go: true | null, sheet: Closable): void {
    if (go) {
      this.dirty = false;
      sheet.close(true);
      return;
    }
    void this.closeAsking(sheet);
  }

  /** The trainee's days changed in the start sheet: the list is read again quietly, and the days line follows it. */
  protected daysChanged(): void {
    void this.load(true);
  }

  /** A max was saved, or the sheet said the page is out of date, and nothing started: the list is read again. */
  private readAfterSheet(): void {
    if (!this.rereadOnClose || this.destroyed) return;
    this.rereadOnClose = false;
    void this.load(true).then(() => this.keepFocus());
  }

  protected markStale(): void {
    this.rereadOnClose = true;
  }

  protected problemOf(listingId: string): string | null {
    const problem = this.startProblem();
    return problem?.listingId === listingId ? problem.message : null;
  }

  private present(
    read: HouseProgramsRead | null,
    plans: HousePlans | null,
    max: MaxRead | null,
    starter: Starter | null,
    state: PageState,
    firstRun: FirstRun | null = null,
  ): void {
    this.read.set(read);
    this.starter.set(starter);
    this.firstRun.set(firstRun);
    this.plans.set(plans);
    this.coachedByTheHouse.set(max?.coached ?? null);
    this.waitingForCoach.set(max?.waiting === true);
    this.state.set(state);
    if (state === 'ready') this.followCardLink();
  }

  /** The card a program's page linked to ("Start it on Programs", L235), brought into view once, under the dock. */
  private followCardLink(): void {
    const id = this.linkedCard;
    if (!id?.startsWith('program-') || this.destroyed) return;
    this.linkedCard = null;
    afterNextRender(
      () => document.getElementById(id)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }),
      { injector: this.injector },
    );
  }

  /** The first run's read (CX13a); a 404 or a failure leaves the cards as CX11b1 draws them. */
  private async readFirstRun(owner: TenantOperation): Promise<FirstRun | null> {
    try {
      return await owner.wait(this.answers.firstRun());
    } catch {
      owner.check();
      return null;
    }
  }

  /** What the house sells; a 404 or a failure leaves the pass card's first sentence alone. */
  private async readPlans(owner: TenantOperation): Promise<HousePlans | null> {
    try {
      return await owner.wait(firstValueFrom(this.housePlans.plans()));
    } catch {
      owner.check();
      return null;
    }
  }

  /**
   * Whether Max coaches the trainee today, asked on each read of the page (and after a write) through the
   * space's shared read of their profile (T3); a failure keeps Free's words. On Max, the coach is asked
   * too, so the card says when TB Gym has yet to give them one.
   */
  private async readMax(owner: TenantOperation): Promise<MaxRead | null> {
    const self = await owner.wait(this.self.refresh());
    if (self === null) return null;
    if (voiceOf(self) !== 'max') return { coached: false, waiting: false };
    return { coached: true, waiting: await this.readWaiting(owner) };
  }

  /** No coach for now answers 404 (N9d1b); a 403 or any other failure keeps "your coach". */
  private async readWaiting(owner: TenantOperation): Promise<boolean> {
    try {
      await owner.wait(this.coaches.read());
      return false;
    } catch (error) {
      owner.check();
      return error instanceof HttpErrorResponse && error.status === 404;
    }
  }

  private contextOf(read: HouseProgramsRead): RefusalContext {
    return {
      today: read.today,
      locale: this.locale,
      pass: read.pass,
      running: read.running,
      finished: read.finished,
      programs: read.programs,
    };
  }

  private day(date: string): string {
    return programDay(date, this.read()?.today ?? date, this.locale);
  }

  /** The list was read again after a Start found it out of date: its sentence takes focus. */
  private focusNotice(): void {
    if (this.destroyed) return;
    afterNextRender(
      () => (this.noticeLine()?.nativeElement ?? this.heading()?.nativeElement)?.focus(),
      { injector: this.injector },
    );
  }

  /** A program stopped: the page's heading takes focus once the list is read again (CX20b4). */
  private focusHeading(): void {
    if (this.destroyed) return;
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  /** A new read can take away the button that had focus: the heading takes it, never the body. */
  private keepFocus(): void {
    if (this.destroyed) return;
    afterNextRender(
      () => {
        const active = document.activeElement;
        if (active && active !== document.body && active.isConnected) return;
        this.heading()?.nativeElement.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
