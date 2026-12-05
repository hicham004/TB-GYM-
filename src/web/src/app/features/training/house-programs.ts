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
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { ClientCoachStore } from '../../core/client-self/client-coach.store';
import { HOUSE_COACH_PHOTO_SOURCE } from '../../core/house/house-coach-photo';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { GuardedSheets, type Closable } from '../../core/forms/guarded-sheets';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { Button, ButtonLink } from '../../ui/button';
import { UiConfirm } from '../../ui/confirm';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { EmptyState } from '../../ui/empty-state';
import { Skeleton } from '../../ui/skeleton';
import { HousePlansApi } from '../account/house-plans-api';
import { openAskOf, type HousePlans } from '../account/house-plans.models';
import { AnswersApi } from '../answers/answers-api';
import type { FirstRun } from '../answers/answers.models';
import { HomeAsk } from '../answers/home-ask';
import { byCoach } from '../house/house-coach-card';
import { HealthCheck } from './health-check';
import { overFortyFiveLine, overFortyFiveWords } from './health-check.models';
import { HouseProgramMaxes } from './house-program-maxes-sheet';
import { HouseProgramsApi } from './house-programs-api';
import {
  allMaxesTyped,
  coachedOnMax,
  equipmentLine,
  factsLine,
  homeAskShown,
  laterBlock,
  maxDetail,
  priceLine,
  programDay,
  refusalWords,
  runningStranded,
  sessionLine,
  setsText,
  shelfHomeLead,
  startHerePrograms,
  starterStartDay,
  startQuestion,
  startRefusal,
  suitsShown,
  trainingClosed,
  type HouseProgram,
  type HousePrograms as HouseProgramsRead,
  type RefusalContext,
} from './house-programs.models';
import { ownTrainingClosedWords } from './own-workout.models';
import { StarterApi } from './starter-api';
import {
  followRefusal,
  starterFoot,
  stopRefusal,
  type Starter,
  type StarterRefusal,
} from './starter.models';
import { IntentIdempotencyKey } from './training-assignment-state';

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
 * it runs, on how many days and for how long a session, whom it is for, what it needs, its sample week and the
 * maxes it reads, and Start. The page draws the read's order and sorts nothing. The trainee
 * types their own maxes in a sheet. On Free nothing stands above the programs but an ask already waiting on TB
 * Gym, and each card ends with what Pro costs ("paying opens soon" while asks are closed, the coachless plan's
 * default 5). A run's later block whose block before stands in its way is one line. The server decides what may
 * start and refuses the rest (N9c3); this page says why in the house's words, and every day it shows comes from
 * the server. A trainee Max coaches, with no Pro pass, reads that their coach picks their program instead of
 * Pro's price (N9c5b), or, with no coach for now, that TB Gym will give them one (T3b). Since CX11b1 a start-here card
 * is TB Gym's starter, free on any plan (TRN-038): no price line and no Start, but "Start today", the sessions done
 * with the next one to open, "Run it again" once all are done, or the other start-here program followed; the follow
 * and its stop are the server's, read from `GET /api/training/me/starter`.
 */
@Component({
  selector: 'app-house-programs',
  imports: [
    Button,
    ButtonLink,
    EmptyState,
    HomeAsk,
    HouseProgramMaxes,
    NgTemplateOutlet,
    RouterLink,
    Skeleton,
    UiConfirm,
    UiDisclosure,
    UiDisclosureContent,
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
  /** The client's day in one place, which the dock's plate reads (UI plan R7.2a). */
  private readonly days = inject(ClientDayStore);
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
  /** The health self-check, asked after Start's question and before the start is sent (CX15). */
  private readonly healthCheck = inject(HealthCheck);
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly noticeLine = viewChild<ElementRef<HTMLElement>>('notice');
  private readonly maxesSheet = viewChild.required<TemplateRef<unknown>>('maxesSheet');
  /** Start's question and Stop's, one kit dialog. */
  private readonly startDialog = viewChild.required<TemplateRef<unknown>>('startDialog');
  private readonly confirmTemplate = viewChild.required<TemplateRef<unknown>>('confirmTemplate');
  /** One key per Start pressed: a retry of the same press sends it again, so one program starts. */
  private readonly intent = new IntentIdempotencyKey();
  private loadedTenantId: string | null = null;
  private destroyed = false;
  /** A lift was saved, or the sheet said the page is out of date: the list reads again once it closes. */
  private rereadOnClose = false;

  protected readonly loadingLabel = $localize`Loading TB Gym’s programs…`;
  protected readonly homeLead = shelfHomeLead();

  /** The tiers as the page names them (Q3, trainee plan CX03a): from the one source, never typed here. */
  protected readonly proName = houseTierName('ProPlus');
  protected readonly maxName = houseTierName('Max');
  protected readonly startCancel = $localize`Not now`;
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
  /** Start's question or the self-check after it is open: a second press opens no second one. */
  private confirming = false;
  protected readonly startProblem = signal<{ listingId: string; message: string } | null>(null);
  /** The start-here program whose follow or stop is on its way (CX11b1). */
  protected readonly following = signal<string | null>(null);
  /** The Stop question is open: a second press opens no second one. */
  private confirmingStop = false;
  /** Said above the list after a Start found it out of date, once the list was read again. */
  protected readonly notice = signal<string | null>(null);
  protected readonly question = signal<{
    title: string;
    message: string;
    /** The over-45 line under Start's question (CX15), or none. */
    note?: string | null;
    confirm: string;
    cancel: string;
  } | null>(null);
  /** The program whose maxes the sheet types. */
  protected readonly editing = signal<HouseProgram | null>(null);
  protected readonly sheetBusy = signal(false);

  protected readonly closedWords = computed(() => ownTrainingClosedWords(''));
  private readonly context = computed<RefusalContext | null>(() => {
    const read = this.read();
    return read ? this.contextOf(read) : null;
  });
  /** On Max with no Pro+ pass: their coach picks their program, and the program running is named. */
  protected readonly max = computed(() => {
    const read = this.read();
    if (!read || !coachedOnMax(read, this.coachedByTheHouse())) return null;
    return {
      waiting: this.waitingForCoach(),
      running: read.running
        ? {
            name: read.running.name,
            until: this.day(read.running.lastDay),
            stranded: runningStranded(read),
          }
        : null,
    };
  });
  protected readonly pass = computed(() => {
    const read = this.read();
    if (!read?.pass) return null;
    return {
      until: this.day(read.pass.lastDay),
      running: read.running
        ? {
            name: read.running.name,
            until: this.day(read.running.lastDay),
            // Its plan ended with a workout of it open: no "runs until", the cards say what it holds.
            stranded: runningStranded(read),
          }
        : null,
    };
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
      // With no Pro plan (Free, Max) the maxes are no list to type: one sentence says the weights come from them.
      fromBest: read.pass === null && program.maxes.length > 0,
      getProName: $localize`Get ${this.proName}:tier:, to start ${program.name}:program:`,
      sessions: program.sampleWeek.map((session, index) => ({
        key: `${index}:${session.name}`,
        line: sessionLine(session),
        exercises: session.exercises.map((exercise, place) => ({
          key: `${place}:${exercise.exerciseId}`,
          name: exercise.name,
          sets: setsText(exercise),
          main: exercise.isMainLift,
        })),
      })),
      maxes: program.maxes.map((max) => ({
        exerciseId: max.exerciseId,
        name: max.exerciseName,
        detail: maxDetail(max, read.today, this.locale),
      })),
      // Typing a max is for a program, which needs a pass: on Free the server refuses it (N9c3).
      typing: this.typingButton(program, read),
      refusal: program.refusal === null ? null : refusalWords(program.refusal, program, context),
      lastStart: program.lastStartDay ? this.day(program.lastStartDay) : null,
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
   * The press on Start: asks once, with the over-45 line for a program worked out from maxes, then the health
   * self-check (CX15), then starts it from the house's day and opens Training. The question and the self-check are
   * asked before the lane is taken, and a second press opens neither again until both have answered.
   */
  protected async start(program: HouseProgram): Promise<void> {
    const read = this.read();
    // Asked before the lane is taken: a second run in the lane would cancel the first.
    if (!read || this.confirming || this.starting() !== null) return;
    this.confirming = true;
    try {
      const words = startQuestion(program, read.today, this.locale);
      const note = await this.overFortyFive(program, read.today);
      this.question.set({
        ...words,
        note,
        confirm: $localize`Start program`,
        cancel: this.startCancel,
      });
      const dialog = this.dialogs.open<boolean>(this.startDialog(), {
        title: words.title,
        closeLabel: $localize`Close`,
      });
      if ((await firstValueFrom(dialog.closed)) !== true) return;
      // Closed, the self-check sends nothing and Start works again.
      if (!(await this.healthCheck.ask({ until: this.destroyRef }))) return;
    } finally {
      this.confirming = false;
    }

    await this.scope.run('start', async (owner) => {
      this.starting.set(program.listingId);
      this.startProblem.set(null);
      this.notice.set(null);
      const payload = {
        listingId: program.listingId,
        templateVersionId: program.templateVersionId,
      };
      const idempotencyKey = this.intent.forPayload(payload);
      try {
        await owner.wait(this.csrf.refresh());
        const started = await owner.wait(
          firstValueFrom(
            this.api.start(program.listingId, {
              templateVersionId: program.templateVersionId,
              idempotencyKey,
            }),
          ),
        );
        this.intent.complete();
        this.days.changed();
        this.toast.show(
          $localize`${started.name || program.name}:program: started. Its sessions are on Today and Training.`,
          { tone: 'success' },
        );
        await this.router.navigate(['/training/program']);
      } catch (error) {
        if (!owner.current) return;
        const refused = startRefusal(error, program, this.contextOf(this.read() ?? read));
        if (refused.newKey) this.intent.complete();
        if (refused.stale) {
          this.notice.set(refused.message);
          this.starting.set(null);
          await this.load(true);
          this.focusNotice();
          return;
        }
        this.startProblem.set({ listingId: program.listingId, message: refused.message });
      } finally {
        if (owner.current) this.starting.set(null);
      }
    });
  }

  /**
   * The over-45 line under Start's question (CX15, plan-final 3.10): for a trainee the self-check asks, a program worked
   * out from maxes, and the profile's birth date and how long they trained, the coded answer before T4b's words (the
   * rule's one place, CX13c); none otherwise, or when the profile cannot be read.
   */
  private async overFortyFive(program: HouseProgram, today: string): Promise<string | null> {
    if (program.maxes.length === 0) return null;
    const profile = await this.self.read().catch(() => null);
    if (voiceOf(profile) !== 'trainee') return null;
    const history = {
      experience: profile?.answers?.experience ?? null,
      trainingBackground: profile?.trainingBackground ?? null,
    };
    return overFortyFiveLine(profile?.birthDate, history, today, true)
      ? overFortyFiveWords()
      : null;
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

  protected typeMaxes(program: HouseProgram): void {
    this.editing.set(program);
    this.rereadOnClose = false;
    this.sheetBusy.set(false);
    const sheet = this.show(this.maxesSheet(), $localize`Your maxes`);
    sheet.closed.subscribe(() => {
      this.sheetBusy.set(false);
      if (this.rereadOnClose && !this.destroyed) {
        this.rereadOnClose = false;
        void this.load(true).then(() => this.keepFocus());
      }
    });
  }

  /** The maxes sheet closed: saved, it says so; closed with typing, it asks first. */
  protected maxesClosed(saved: true | null, sheet: Closable): void {
    if (saved) {
      this.done(sheet, $localize`Your maxes are saved.`);
      return;
    }
    void this.closeAsking(sheet);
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

  /**
   * The button that opens the maxes sheet, under a pass alone (on Free the server refuses typing, N9c3):
   * Type while a lift has none, Change once all have one. Its name says the program, after the words seen.
   */
  private typingButton(
    program: HouseProgram,
    read: HouseProgramsRead,
  ): { readonly label: string; readonly name: string } | null {
    if (read.pass === null || program.maxes.length === 0) return null;
    return allMaxesTyped(program)
      ? {
          label: $localize`Change your maxes`,
          name: $localize`Change your maxes, for ${program.name}:program:`,
        }
      : {
          label: $localize`Type your maxes`,
          name: $localize`Type your maxes, for ${program.name}:program:`,
        };
  }

  private contextOf(read: HouseProgramsRead): RefusalContext {
    return {
      today: read.today,
      locale: this.locale,
      pass: read.pass,
      running: read.running,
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
