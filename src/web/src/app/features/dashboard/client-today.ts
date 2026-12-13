import { DatePipe, DOCUMENT, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  LOCALE_ID,
  signal,
  untracked,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, type Observable } from 'rxjs';
import { ClientAccessStore } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import type { ClientSelfProfile } from '../../core/api/api.models';
import {
  dayFactsOf,
  mapStarterDay,
  STARTER_KINDS,
  type TrainingCard,
} from '../../core/client-day/client-day.models';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { ClientCoachStore } from '../../core/client-self/client-coach.store';
import {
  ClientSelfStore,
  type ClientVoice,
  voiceOf,
} from '../../core/client-self/client-self.store';
import type { ClientTrainingDayResult, TraineeOfferKind } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { Motion } from '../../core/motion/motion';
import { NotificationStore } from '../../core/notifications/notification.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantAsyncScope, type TenantOperation } from '../../core/tenancy/tenant-async-scope';
import { WorkspaceBrandStore } from '../../core/theme/workspace-brand.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { countDisplay } from '../../shell/coach-navigation';
import { initialsOf } from '../../shell/initials';
import { Avatar } from '../../ui/avatar';
import { Button, ButtonLink } from '../../ui/button';
import { drawnTogether } from '../../ui/drawn-together';
import { Icon } from '../../ui/icon';
import { UiMenu, type UiMenuItem } from '../../ui/menu';
import { StatusLabel } from '../../ui/status-label';
import { WeekBar, weekDays, weekdayOf, type Weekday } from '../../ui/week-bar';
import { Fasting, fastingDayShown, type FastingAsk } from '../fasting/fasting';
import { FastingDay } from '../fasting/fasting-day';
import { FastingOffer } from '../fasting/fasting-offer';
import { FirstRunVisit, HANDED_OVER } from '../first-run/first-run-visit';
import { InstallCard } from '../install/install-card';
import { OwnWorkoutApi } from '../training/own-workout-api';
import { ProgramEndPart } from '../training/program-end';
import { ProgramEndApi } from '../training/program-end-api';
import type { ProgramEnd } from '../training/program-end.models';
import type { StarterApi } from '../training/starter-api';
import { ownRefusal, shownWorkoutName, startRefusalWords } from '../training/own-workout.models';
import {
  mapRoutines,
  nextUpRoutine,
  ROUTINES_FRAGMENT,
  routineBestWords,
  routineLastDoneLine,
  routineStartRefusalWords,
  todayRoutineOrder,
  type RoutineCard,
} from '../training/workout-routines.models';
import {
  mapUpcomingTraining,
  trainingReadAccessLabel,
  type UpcomingTraining,
} from '../training/training-read.models';
import {
  DAY_CARD,
  OPEN_MOMENT,
  PLAYER_PRELOAD,
  REVEAL_CLASS,
  revealFrom,
  revealInto,
  revealTarget,
  whenIdle,
} from './open-moment';
import { mapRenewalStatus, type RenewalStatus } from './renewal.models';
import { TodayAlso } from './today-also';
import { TodayCoachMessage } from './today-coach-message';
import { firstRunClosedHere, TodayFirstRun } from './today-first-run';
import { riseTodaySteps, type TodayStep } from './today-moment';
import type { OfferAnswer } from './today-offer';
import { TodayPlanLine } from './today-plan-line';
import { TodayRenewal } from './today-renewal';
import { TodaySetsWaiting } from './today-sets-waiting';
import {
  beforeStart,
  coachLineOf,
  daysBetween,
  starterDayWords,
  starterMinutesWords,
  starterChangeRefusal,
  starterMoveLines,
  starterSizeLine,
} from './today-starter.models';
import {
  mapTrainingWeek,
  trainingCard,
  weekDayDone,
  weekDayShare,
  type TrainingWeek,
} from './today.models';

/** Today is read again when the page is shown this long after its last read (trainee fix plan T6, X5). */
export const TODAY_REREAD_AFTER_MS = 60_000;
/** While the page is in view, Today is read again once this long has passed since its last read (X5). */
export const TODAY_REREAD_EVERY_MS = 15 * 60_000;
/** The routines Today's start card offers under Start a workout; past them, "All routines" (T10b). */
export const TODAY_ROUTINES = 3;

/**
 * The client's Today: the workspace date, the one training decision for the day,
 * the other things due today and the coach's latest message. Each part reads and retries on its
 * own, so one failure never hides another, and a reply from a workspace the client has just left
 * is dropped. The date is always the workspace's, never the browser's. The week and the day's card
 * are drawn together once both have answered, and the cards below them once they have too, so no
 * part pushes another down as it lands (audit UIQ-5); a part still out after a moment no longer
 * holds the rest.
 */
@Component({
  selector: 'app-client-today',
  imports: [
    Avatar,
    Button,
    ButtonLink,
    DatePipe,
    FastingDay,
    FastingOffer,
    Icon,
    InstallCard,
    ProgramEndPart,
    UiMenu,
    RouterLink,
    StatusLabel,
    TodayAlso,
    TodayCoachMessage,
    TodayFirstRun,
    TodayPlanLine,
    TodayRenewal,
    TodaySetsWaiting,
    WeekBar,
  ],
  templateUrl: './client-today.html',
  styleUrls: [
    './client-today.scss',
    './today-week.scss',
    './today-card.scss',
    './today-routines.scss',
    './today-starter.scss',
  ],
})
export class ClientToday {
  private readonly api = inject(ApiClient);
  private readonly self = inject(ClientSelfStore);
  /** The coach, read once for every client page that names them and the dock (UI plan R7.1c). */
  private readonly coaches = inject(ClientCoachStore);
  /** The client's day in one place, which the dock's plate reads (UI plan R7.2a). */
  private readonly days = inject(ClientDayStore);
  private readonly ownApi = inject(OwnWorkoutApi);
  private readonly csrf = inject(CsrfService);
  private readonly locale = inject(LOCALE_ID);
  private readonly tenants = inject(TenantStore);
  private readonly auth = inject(AuthStore);
  private readonly kept = inject(KeptOnThisPhone);
  private readonly notifications = inject(NotificationStore);
  private readonly access = inject(ClientAccessStore);
  protected readonly brand = inject(WorkspaceBrandStore);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly motion = inject(Motion);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  /** Outlives this page: the player's first render is awaited after Today is gone (W7). */
  private readonly environment = inject(EnvironmentInjector);
  private readonly injector = inject(Injector);
  private readonly preload = inject(PLAYER_PRELOAD);
  /** TB Gym's coach's card (CX19c), whose first name labels {Coach}'s lines on the starter's card (CX14b, L87). */
  private readonly houseCoach = inject(HouseCoachStore);
  /** The starter's end, read on the day it was finished (CX22b). */
  private readonly endApi = inject(ProgramEndApi);
  /** Whether Today still hands a due trainee to the first run in this visit (CX13c). */
  private readonly firstRunVisit = inject(FirstRunVisit);
  /** "I'm fasting" (CX38a), kept on this phone: the day's lines and the ask below the card. */
  private readonly fasting = inject(Fasting);
  /** The steps of the first draw that have risen in this visit (W9). */
  private readonly risen = new Set<TodayStep>();
  private readonly scope = new TenantAsyncScope(() => this.tenants.selectedTenantId());
  private cancelPreload: (() => void) | null = null;
  private preloadAsked = false;
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  /** The week's options on the bar (CX14b item 6), whose button takes focus back after a change. */
  private readonly weekMenu = viewChild(UiMenu);
  private readonly trainingHeading = viewChild<ElementRef<HTMLElement>>('trainingHeading');
  private readonly also = viewChild(TodayAlso);
  private readonly coachMessage = viewChild(TodayCoachMessage);
  private generation = 0;
  /** When the day was last read in this workspace (`Date.now()`), so a quiet read knows when it is due (X5). */
  private lastReadAt = 0;
  private rereading = false;
  /** A quiet read's day was held back because focus was inside the card: it is asked again once focus leaves. */
  private cardHeld = false;

  protected readonly day = signal<ClientTrainingDayResult | null>(null);
  protected readonly week = signal<TrainingWeek | null>(null);
  protected readonly coachName = signal<string | null>(null);
  /**
   * A trainee of TB Gym's own space, who coaches themselves (CLI-026): no coach's name is asked for and
   * the header has no chip (notes plan N9a2, CX03b2). Not one whom Max coaches: their coach is read and
   * named as a coach's client's is (N9c5b).
   */
  protected readonly selfDirected = signal(false);
  /**
   * Any trainee of TB Gym's own space, Max included: the house's own screens stay theirs, so Start a
   * workout, Carry on and the week's own workouts follow this, not who coaches them (N9c5b).
   */
  protected readonly houseTrainee = signal(false);
  /** A trainee of the house whom Max coaches today: the card under Start a workout names their coach. */
  protected readonly coachedByTheHouse = computed(
    () => this.houseTrainee() && !this.selfDirected(),
  );
  /** The own profile this visit read, for the first run's card. */
  private readonly ownProfile = signal<ClientSelfProfile | null>(null);
  /** The first run was put away: on this device ("Not now", a unit alone) or in this visit. */
  private readonly firstRunClosed = signal(false);
  /**
   * Three quick questions above the day's card for a trainee of TB Gym's own space whom Max coaches, while
   * their profile is not started (trainee fix plan T4b; Max's alone since CX13c, whose first run is a trainee's
   * off Max); never for a coach's client.
   */
  protected readonly firstRun = computed(() => {
    const profile = this.ownProfile();
    return this.voice() === 'max' &&
      profile?.onboardingStatus === 'NotStarted' &&
      !this.firstRunClosed()
      ? profile
      : null;
  });
  /** Today is handing the trainee to the first run (CX13c item 2): nothing of the day is drawn meanwhile. */
  private readonly handingOver = signal(false);
  /** The client's own profile could not be read: nobody's coach is named, since it may be a trainee. */
  protected readonly selfUnknown = signal(false);
  /**
   * Who reads Today, from this visit's profile (T3b): 'unknown' until it answers and when it could not. A
   * closed reason is said in their words, here and in the cards below.
   */
  protected readonly voice = signal<ClientVoice>('unknown');
  /** The profile has answered, or could not: the cards below then draw in the right words. */
  private readonly profileAnswered = computed(
    () => this.voice() !== 'unknown' || !this.coachLoading(),
  );
  /**
   * Nothing to carry on, and the profile that decides between Start a workout and a coach's words could
   * not be read (T3): the card says so and offers Try again, never a guess.
   */
  protected readonly profileFailed = computed(
    () => this.selfUnknown() && this.card()?.kind === 'nothing-assigned',
  );
  /** The coach's name is on its way: their place in the header is kept, so the heading does not rewrap. */
  protected readonly coachLoading = signal(true);
  /**
   * The open space is TB Gym's own, known before the page draws: words about the place follow it, so the
   * initials carry "Me" there and the coach's place is not kept (CX03b2).
   */
  protected readonly inHouse = computed(() => this.tenants.selectedMembership()?.isHouse === true);
  /**
   * A coached client with no coach for now (N9d1b): their profile read, and the coach's read answered
   * 404, the only sign the server gives. Today says they wait, and offers no coach to write to.
   */
  protected readonly waitingForCoach = signal(false);
  /** The day's training has answered once in this workspace; a Try again later keeps the page drawn. */
  private readonly trainingAnswered = signal(false);
  protected readonly weekFailed = signal(false);
  protected readonly upcoming = signal<UpcomingTraining | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  /** Whether the whole plan has run out or is about to (ADR 0029); null until read, or if it could not be. */
  protected readonly renewal = signal<RenewalStatus | null>(null);
  private readonly renewalLoading = signal(true);
  protected readonly planEnded = computed(() => this.renewal()?.planEnded === true);
  /** The plan runs on, so training stays and the card sits under it (critique B14). */
  protected readonly planEnding = computed(() => this.renewal()?.endsOn != null);
  /** The workspace's date from `GET /api/workspace`, read only when the training read fails. */
  private readonly workspaceDate = signal<string | null>(null);
  private readonly workspaceZone = signal<string | null>(null);
  protected readonly dayDone = weekDayDone;
  protected readonly dayShare = weekDayShare;
  /** A workout of one's own on its way to starting, and why the last start was refused (notes plan N9b3). */
  protected readonly startingOwn = signal(false);
  protected readonly startProblem = signal<string | null>(null);
  /**
   * A house trainee's saved routines (the trainee fix plan's T10b, D9), each an outlined start under Start a
   * workout: null until read, and for good while the house keeps routines switched off (the read's 404).
   */
  private readonly routines = signal<readonly RoutineCard[] | null>(null);
  /** The routines' read has answered, or will never be asked: the day's card waits for it, so none jumps in. */
  private readonly routinesSettled = signal(false);
  /** The routine whose workout is on its way to starting. */
  protected readonly startingRoutine = signal<string | null>(null);
  /**
   * Next up on a logger's start card (CX14d item 3): the routine started longest ago, for a trainee of the house whom
   * Max does not coach. It reads the routines Today already reads; null with none, and for anyone else.
   */
  protected readonly nextUp = computed(() =>
    this.voice() === 'trainee' && this.startCard() ? nextUpRoutine(this.routines() ?? []) : null,
  );
  /** Next up's "last done Mon 16 Nov", as Training's list writes it; null before it was first started. */
  protected readonly nextUpDone = computed(() => {
    const routine = this.nextUp();
    return routine ? routineLastDoneLine(routine, this.locale) : null;
  });
  /**
   * Next up's "best Deadlift 125 kg × 3" (CX21b2, the lead's call L273), from the best the routines read already
   * carries: no request is added. Null with no best.
   */
  protected readonly nextUpBest = computed(() => {
    const routine = this.nextUp();
    return routine ? routineBestWords(routine, this.locale) : null;
  });
  /** Today offers three, Next up first (CX14d); past three, "All routines" opens Training's list. */
  protected readonly todayRoutines = computed(() =>
    todayRoutineOrder(this.routines() ?? [], this.nextUp(), TODAY_ROUTINES),
  );
  protected readonly moreRoutines = computed(() => (this.routines()?.length ?? 0) > TODAY_ROUTINES);
  protected readonly routinesFragment = ROUTINES_FRAGMENT;

  /** Today in the workspace, or null (no date at all) when neither read could say. */
  protected readonly localDate = computed(
    () => this.day()?.localDate ?? this.upcoming()?.localDate ?? this.workspaceDate(),
  );
  /** The workspace's time zone, the calendar a message's day is read on (audit WEA-10). */
  protected readonly timeZone = computed(() => this.upcoming()?.timeZoneId ?? this.workspaceZone());

  protected readonly card = computed(() => {
    const day = this.day();
    const upcoming = this.upcoming();
    if (day === null || upcoming === null) return null;
    // Training outside the plan says nothing when something else is in it; with nothing in the
    // plan at all, Today says nothing is assigned yet.
    const somethingElse = (['Nutrition', 'CheckIns', 'Messaging', 'Sessions'] as const).some(
      (feature) => {
        const decision = this.access.decision(feature);
        return decision !== null && decision.reason !== 'NoEntitlement';
      },
    );
    return trainingCard(day, upcoming, somethingElse);
  });

  /**
   * Training is still being worked out: its own read, or, for a plan that ran out, the renewal read
   * that decides between the ended-plan card and the plain "not available" one.
   */
  protected readonly trainingLoading = computed(() => {
    const card = this.card();
    return (
      this.loading() ||
      (this.renewalLoading() && card?.kind === 'access-closed' && card.reason === 'Expired') ||
      // Nothing assigned and closed Training read differently for a trainee: they wait for that answer,
      // so a coach's words never show first (T3b).
      (this.coachLoading() &&
        (card?.kind === 'nothing-assigned' ||
          card?.kind === 'own-in-progress' ||
          card?.kind === 'access-closed'))
    );
  });

  /**
   * "Message your coach" is offered only while messaging is open and there is a coach to write to: a
   * client waiting for one would land on a thread nobody reads (N9d1b). Asked once the coach answered,
   * so the link never shows and then goes.
   */
  protected readonly canMessage = computed(
    () =>
      (this.access.decision('Messaging')?.isAllowed ?? false) &&
      !this.coachLoading() &&
      !this.waitingForCoach(),
  );
  /**
   * Closed Training's "Contact your coach" only where there is a coach to write to (T3b): a coach's
   * client, or a trainee Max coaches; never a trainee of their own, nor anyone while unknown.
   */
  protected readonly contactCoach = computed(
    () => (this.voice() === 'client' || this.voice() === 'max') && this.canMessage(),
  );

  /**
   * A trainee of TB Gym's own space with nothing to carry on and Training open: the card offers to start
   * a workout of their own (TRN-033), on Max too; the server decides whether it may.
   */
  protected readonly startCard = computed(
    () =>
      this.houseTrainee() &&
      this.card()?.kind === 'nothing-assigned' &&
      this.day()?.isAllowed === true &&
      this.upcoming()?.isAllowed === true,
  );
  /**
   * A day of TB Gym's starter with nothing due or begun (CX14b item 4): "At the gym today anyway?" offers a workout of
   * one's own, through the start card's own start and refusals. A trainee whom Max does not coach is offered one on a
   * program's card too, a session due, done or a rest day, never while one is in progress (TRN-045, CX20b6, L217).
   */
  protected readonly ownOffered = computed(() => {
    const kind = this.card()?.kind;
    if (!this.houseTrainee()) return false;
    if (kind === 'starter-rest' || kind === 'starter-done') return true;
    return (
      this.voice() === 'trainee' &&
      (kind === 'scheduled' || kind === 'completed' || kind === 'rest-day')
    );
  });
  /** Beside a session due the link stands alone; on a day with nothing due it keeps its lead-in (L218). */
  protected readonly ownLeadIn = computed(() => this.card()?.kind !== 'scheduled');

  /** The day's card is one of TB Gym's starter's (CX14b): a session due or still here, one done today, or a rest. */
  protected readonly starterCard = computed(() => {
    const kind = this.card()?.kind;
    return kind !== undefined && STARTER_KINDS.includes(kind);
  });

  /**
   * Today's one ask may hold one of TB Gym's offers (CX21b1, the lead's call L268): a trainee whom Max does not coach,
   * whose day's card is the start card or one of TB Gym's starter's (CX14b, L89); the server says which offer stands,
   * Pro on included. Never beside a workout in progress or a program's session, on Max, for a coach's client or while
   * unknown.
   */
  protected readonly offersOpen = computed(
    () => this.voice() === 'trainee' && (this.startCard() || this.starterCard()),
  );
  /**
   * The plate reads START on Today for the starter's session due (CX14b): it is then the page's one primary action
   * (§2 rule 5), so the Pro-on offer's "Choose your program" steps back to an outline.
   */
  protected readonly proOutlined = computed(() => this.card()?.kind === 'starter-due');

  /** Which of {Coach}'s lines the starter's day shows (L87); null on other days and other cards. */
  protected readonly coachLine = computed(() => {
    const date = this.localDate();
    return date === null ? null : coachLineOf(this.card(), date);
  });
  /** {Coach}'s first name from CX19c's card settings; null while they are empty or could not be read. */
  protected readonly coachFirstName = computed(() => this.houseCoach.card()?.firstName ?? null);
  /**
   * TB Gym's starter finished today (the trainee fix plan's CX22b, the lead's call L287): the card says it as the finish
   * did, since the finish is gone after a reload. The starter as the day holds it; null on any other day or card.
   */
  protected readonly finishedStarter = computed(() => {
    const card = this.card();
    return card?.kind === 'starter-done' && card.starter.finished ? card.starter : null;
  });
  /** The finished starter's end as its read answered (CX22a's facts); null until read, and when it failed. */
  protected readonly starterEnd = signal<ProgramEnd | null>(null);
  /** The follow and day whose end was asked for, so a read again of the day asks once. */
  private starterEndFor: string | null = null;
  /** The end's read answered or failed: the day's card waits for it, so its words arrive with the card. */
  private readonly starterEndSettled = signal(false);
  private readonly starterEndReady = computed(
    () => this.finishedStarter() === null || this.starterEndSettled(),
  );
  /** The day says something of {Coach}'s: one of the starter's three lines, or their sentence at its end (CX22b). */
  private readonly coachAsked = computed(
    () => this.coachLine() !== null || this.finishedStarter() !== null,
  );
  /**
   * {Coach}'s card has answered for a day that shows one of their lines, so the line and its label arrive together;
   * a day without a line never waits for it.
   */
  private readonly coachLineReady = computed(() => {
    if (!this.coachAsked()) return true;
    const status = this.houseCoach.status();
    return status === 'named' || status === 'none' || status === 'failed';
  });

  /** The house week's last day, which a program's session still here names (CX14b item 5); null without the week. */
  protected readonly weekEndsOn = computed(() => {
    const start = this.week()?.weekStart;
    if (!start) return null;
    return new Date(Date.parse(`${start}T12:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  });
  /**
   * The trainee's week as the bar draws it (CX14b item 3): a trainee of TB Gym's own space, whose week read carries its
   * standing (L86); null for anyone else, who keeps the strip, and while the week is closed.
   */
  protected readonly standing = computed(() => {
    const week = this.week();
    return week?.isAllowed ? week.standing : null;
  });
  /** The bar has been drawn in its deferred block: the week and the card wait for it, within the page's patience. */
  protected readonly barDrawn = signal(false);
  /** The house week's seven days in order, from its first day. */
  protected readonly barDays = computed(() => {
    const start = this.week()?.weekStart;
    return weekDays(start ? weekdayOf(start) : null);
  });
  /** Every workout finished on each day of the week (TRN-035), which a logger's bar says each day by. */
  protected readonly barTrained = computed(() => {
    const trained: Partial<Record<Weekday, number>> = {};
    for (const day of this.week()?.days ?? []) {
      trained[weekdayOf(day.date)] = day.trained ?? day.completed + day.ownCompleted;
    }
    return trained;
  });
  /** Where the bar remembers what it drew (CX14b item 7): this space, this person and the house's date. */
  protected readonly barMemory = computed(() => {
    const tenant = this.tenants.selectedTenantId();
    const user = this.auth.user()?.id;
    const date = this.week()?.localDate;
    return tenant && user && date ? `${tenant}|${user}|${date}` : null;
  });
  /** TB Gym's starter as the day read holds it, for the week's options and the move (CX14b item 6). */
  private readonly starterDay = computed(() => {
    const view = this.day()?.starter;
    return view ? mapStarterDay(view) : null;
  });
  /**
   * The bar's "This week's options" (CX14b item 6): "Pause this week", or while paused "Carry on this week", for a
   * follower of the starter from the house week holding its start day on (CX11a3 refuses a pause before it); none
   * once the starter is finished, nor for anyone else.
   */
  protected readonly weekOptions = computed<readonly UiMenuItem[] | null>(() => {
    const starter = this.starterDay();
    if (this.standing()?.kind !== 'starter' || starter === null || starter.finished) return null;
    if (daysBetween(starter.weekOf, starter.startsOn) >= 7) return null;
    return starter.paused
      ? [{ label: $localize`Carry on this week`, action: 'carry-on' }]
      : [{ label: $localize`Pause this week`, action: 'pause' }];
  });
  /** A pause or its carrying on is being sent, and why the last was refused (CX14b item 6). */
  protected readonly weekBusy = signal(false);
  protected readonly weekProblem = signal<string | null>(null);
  /** A session still here is being moved, and why the last move was refused. */
  protected readonly moving = signal(false);
  protected readonly moveProblem = signal<string | null>(null);
  /** The plan line has read what it says, or could not (CX02b): what is below the day's card waits for it. */
  protected readonly planLineSettled = signal(false);
  /**
   * The kind of TB Gym's offer showing in the one ask (CX21b1), or null: the fasting ask and the install banner wait
   * while one shows, and on Pro on, which holds the page's filled button, Start a workout steps back to an outline.
   */
  protected readonly offerShown = signal<TraineeOfferKind | null>(null);
  /** "I'm fasting" was turned on from the ask in this visit: it says so until Today is left (CX38a item 5). */
  protected readonly fastingOnHere = signal(false);
  /**
   * The fasting lines in the day's card (CX38a item 3): a trainee of TB Gym's own space, Max included, in that space
   * (L97), with the switch on, on a card that names a session today or tomorrow or the start card.
   */
  protected readonly fastingLines = computed(() => {
    if (!this.inHouse() || !this.houseTrainee() || !this.fasting.on()) return null;
    const today = this.localDate();
    return fastingDayShown(this.card(), this.startCard(), today)
      ? { weekOne: this.fasting.weekOne(today) }
      : null;
  });
  /**
   * The fasting ask in the ask slot (CX38a item 5, L94): after the Pro card, before the install banner; the offer on a
   * house day in Ramadan, "on" once turned on here, the end question after the Ramadan that holds `since`.
   */
  protected readonly fastingAsk = computed<FastingAsk | null>(() => {
    if (!this.inHouse() || !this.houseTrainee()) return null;
    return this.fastingOnHere() ? 'on' : this.fasting.ask(this.localDate());
  });

  /**
   * Today's plate line (the trainee fix plan's CX17c item 9), after the one ask: a trainee of TB Gym's own space on Pro
   * or Max by their own profile, the tier CX17a's `macrosShown` follows, so Today asks nothing more. None on Free, for a
   * coach's client, a blocked trainee or a profile not known. The same on every day, numbers on or off: it holds none.
   * While "I'm fasting" is on it names the same plate at iftar and suhoor (CX38b item 5).
   */
  protected readonly plateLine = computed<'plate' | 'fasting' | null>(() => {
    const tier = this.ownProfile()?.houseTier;
    if (!this.inHouse() || (tier !== 'ProPlus' && tier !== 'Max')) return null;
    return this.fasting.on() ? 'fasting' : 'plate';
  });

  /** The week and the day's card, drawn in one frame once both have answered. */
  protected readonly coreDrawn = drawnTogether(
    () => this.trainingAnswered() && !this.handingOver(),
    // The profile too (T4b): it decides whether the first run's card stands above the day's card, which
    // must not arrive after it and push it down; the patience still bounds a slow profile.
    () =>
      this.trainingAnswered() &&
      !this.trainingLoading() &&
      this.profileAnswered() &&
      // A house trainee's routines too (T10b): their buttons sit in the card, which must not grow under them.
      (!this.houseTrainee() || this.routinesSettled()) &&
      // {Coach}'s card on a day that shows one of their lines (CX14b), so its label never lands under the card.
      this.coachLineReady() &&
      // The starter's end on the day it was finished (CX22b), so its words never push the card's foot down.
      this.starterEndReady() &&
      // A trainee's bar (CX14b item 3), loaded as the week answered, so the week and the card still arrive together.
      (this.standing() === null || this.barDrawn()) &&
      (this.week() !== null || this.weekFailed()),
  );
  /** Also today and the coach's message, drawn below once they and everything above have answered. */
  protected readonly belowDrawn = drawnTogether(
    () => this.coreDrawn(),
    () =>
      this.coreDrawn() &&
      !this.renewalLoading() &&
      this.profileAnswered() &&
      // A trainee's plan line too (CX02b), so its card never pushes Also today down after it lands.
      (!this.houseTrainee() || this.planLineSettled()) &&
      (this.also()?.settled() ?? false) &&
      (this.coachMessage()?.settled() ?? false),
  );
  /** The seven days of the week's shape while it is read. */
  protected readonly weekBones = [1, 2, 3, 4, 5, 6, 7];

  protected readonly displayName = computed(() => this.auth.user()?.displayName ?? '');
  protected readonly firstName = computed(() => this.displayName().trim().split(/\s+/)[0] ?? '');
  protected readonly weekProgress = computed(() => {
    const days = this.week()?.days ?? [];
    return {
      scheduled: days.reduce((total, day) => total + day.scheduled, 0),
      completed: days.reduce((total, day) => total + day.completed, 0),
      own: days.reduce((total, day) => total + day.ownCompleted, 0),
    };
  });
  protected readonly initials = computed(() =>
    initialsOf(this.displayName(), this.auth.user()?.email ?? ''),
  );
  protected readonly initialsOf = initialsOf;
  protected readonly unread = computed(() =>
    this.notifications.isAvailable() ? this.notifications.unread() : 0,
  );
  protected readonly unreadText = computed(() => formatNumber(this.unread(), this.locale, '1.0-0'));
  protected readonly unreadCount = computed(() =>
    countDisplay(this.unread(), (value) => formatNumber(value, this.locale, '1.0-0')),
  );

  constructor() {
    this.scope.onReset(() => this.resetTenantState());
    // Today hands the day's store what its card draws, in the frame it is drawn, so the dock's plate and
    // the card cannot differ (UI plan R7.2a); while the card is loading or held, the store keeps its day,
    // so a plate with nothing kept is never drawn before the card (R7.2b).
    effect(() => {
      if (this.error()) {
        this.days.todayCouldNotRead();
        return;
      }
      const card = this.card();
      const date = this.localDate();
      if (!this.coreDrawn() || this.trainingLoading() || card === null || date === null) return;
      const today = this.week()?.days.find((weekDay) => weekDay.date === date);
      // With the day's facts its reads hold, for the plate's day letters and week ring (the trainee fix plan's CX14c).
      const read = this.day();
      this.days.fromToday(
        card,
        date,
        today !== undefined && weekDayDone(today),
        read === null ? undefined : dayFactsOf(read, this.upcoming()),
      );
    });
    effect(() => {
      this.scope.epoch();
      const tenant = this.tenants.selectedTenantId();
      ++this.generation;
      this.day.set(null);
      this.week.set(null);
      this.coachName.set(null);
      this.selfDirected.set(false);
      this.houseTrainee.set(false);
      this.ownProfile.set(null);
      this.firstRunClosed.set(false);
      this.handingOver.set(false);
      this.selfUnknown.set(false);
      this.voice.set('unknown');
      this.coachLoading.set(true);
      this.waitingForCoach.set(false);
      this.trainingAnswered.set(false);
      this.weekFailed.set(false);
      this.upcoming.set(null);
      this.workspaceDate.set(null);
      this.workspaceZone.set(null);
      this.renewal.set(null);
      this.startingOwn.set(false);
      this.startProblem.set(null);
      this.routines.set(null);
      this.routinesSettled.set(false);
      this.startingRoutine.set(null);
      this.planLineSettled.set(false);
      this.offerShown.set(null);
      this.resetStarterChanges();
      this.risen.clear();
      if (tenant) {
        void this.load();
        void this.loadWeek();
        void this.loadCoach();
        void this.loadRenewal();
      }
    });
    // The page heading takes focus on arrival, so a screen reader starts at "Today".
    afterNextRender(() => this.heading()?.nativeElement.focus({ preventScroll: true }));
    // The card opens into the player (W7), and so does the dock's plate while Today is on screen (UI
    // plan R7.2c): the click is taken on the document in the capture phase, before the link's own
    // listener, and a press on the card or the plate preloads the player's chunks.
    afterNextRender(() => {
      const document = this.document;
      document.addEventListener('click', this.openPlayer, true);
      document.addEventListener('pointerdown', this.pressCard, { capture: true, passive: true });
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('click', this.openPlayer, true);
        document.removeEventListener('pointerdown', this.pressCard, true);
        this.cancelPreload?.();
      });
    });
    // Today is read again, quietly (trainee fix plan T6, X5): when the page comes back into view, or out
    // of the back-forward cache, more than a minute after its last read, and every 15 minutes while it is
    // in view. A minute's beat checks the second, half a beat early so it lands on the 15th minute, not
    // the 16th; it waits while focus is inside the card, which is read again once focus leaves it.
    afterNextRender(() => {
      const element = this.host.nativeElement;
      const view = this.document.defaultView;
      const visible = () => this.document.visibilityState === 'visible';
      const shown = (): void => {
        if (visible() && this.readOlderThan(TODAY_REREAD_AFTER_MS)) void this.reread();
      };
      const restored = (event: PageTransitionEvent): void => {
        if (event.persisted) shown();
      };
      const beat = (): void => {
        const due = TODAY_REREAD_EVERY_MS - TODAY_REREAD_AFTER_MS / 2;
        if (visible() && !this.focusInCard() && this.readOlderThan(due)) void this.reread();
      };
      const leftCard = (event: FocusEvent): void => {
        const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
        if (this.cardHeld && !next?.closest('.today-card') && visible()) void this.reread();
      };
      this.document.addEventListener('visibilitychange', shown);
      view?.addEventListener('pageshow', restored);
      element.addEventListener('focusout', leftCard);
      const timer = setInterval(beat, TODAY_REREAD_AFTER_MS);
      this.destroyRef.onDestroy(() => {
        this.document.removeEventListener('visibilitychange', shown);
        view?.removeEventListener('pageshow', restored);
        element.removeEventListener('focusout', leftCard);
        clearInterval(timer);
      });
    });
    effect(() => {
      if (this.belowDrawn() && !this.preloadAsked) this.preloadSoon();
    });
    // {Coach}'s card is read once a day shows one of their lines (CX14b): the shared store keeps it per space and
    // session, and a failure leaves the line unlabelled.
    effect(() => {
      if (this.coachAsked()) this.houseCoach.read().catch(() => undefined);
    });
    // The starter's end is read once for the follow finished today (CX22b); a failure leaves the heading alone.
    effect(() => {
      const starter = this.finishedStarter();
      const date = this.localDate();
      if (starter === null || date === null) return;
      const key = `${starter.followId}|${date}`;
      if (key === this.starterEndFor) return;
      this.starterEndFor = key;
      untracked(() => void this.loadStarterEnd(starter.followId));
    });
    // The first draw (W9): the greeting rises at once, the week and the card once they are drawn,
    // the tiles once they are, each step once per visit and never on a re-read.
    afterNextRender(() => riseTodaySteps(this.host.nativeElement, ['greeting'], this.motion));
    effect(() => {
      const steps: TodayStep[] = [];
      if (this.coreDrawn() && !this.risen.has('core')) steps.push('core');
      if (this.belowDrawn() && !this.risen.has('below')) steps.push('below');
      if (steps.length === 0) return;
      for (const step of steps) this.risen.add(step);
      afterNextRender(() => riseTodaySteps(this.host.nativeElement, steps, this.motion), {
        injector: this.injector,
      });
    });
  }

  /**
   * A plain left click on a link to the player, the card's or the plate's, grows the card into it
   * (W7), or the plate when no part of the card is in the window (R7.2c).
   */
  private readonly openPlayer = (event: MouseEvent): void => {
    const link = revealTarget(event, this.document, this.motion);
    const url = link?.getAttribute('href');
    const from = link ? revealFrom(link, this.document) : null;
    if (!link || !url || !from) return;
    event.preventDefault();
    event.stopPropagation();
    revealInto(from, () => this.router.navigateByUrl(url), this.document, this.environment);
  };

  private readonly pressCard = (event: Event): void => {
    if (
      event.target instanceof Element &&
      event.target.closest('.today-card, app-today-plate a.plate')
    ) {
      this.cancelPreload?.();
      this.cancelPreload = null;
      this.preloadAsked = true;
      void this.preload();
    }
  };

  /** Once Today's own reads have settled, the player's chunks load when the browser is idle. */
  private preloadSoon(): void {
    this.preloadAsked = true;
    const view = this.document.defaultView;
    if (!view) return;
    this.cancelPreload = whenIdle(view, () => {
      this.cancelPreload = null;
      void this.preload();
    });
  }

  /**
   * Starts a workout of one's own and opens the player on it, the card growing into it as a link's
   * press does (W7). A refusal is said on the card; one already started elsewhere turns it into Carry on.
   */
  protected async startOwn(): Promise<void> {
    return this.startFrom(null);
  }

  /** A workout of one's own from a saved routine (T10b), which takes its name; refused as any start is. */
  protected async startRoutine(routine: RoutineCard): Promise<void> {
    return this.startFrom(routine);
  }

  private async startFrom(routine: RoutineCard | null): Promise<void> {
    // Asked before the lane is taken, since a second press would otherwise cancel the first start; the
    // action's first line runs at once, in the same call, so no press slips in between.
    if (this.startingOwn() || this.startingRoutine() !== null) return;
    return this.scope.run('start-own', async (owner) => {
      if (routine) this.startingRoutine.set(routine.id);
      else this.startingOwn.set(true);
      this.startProblem.set(null);
      try {
        await owner.wait(this.csrf.refresh());
        const view = await owner.wait(
          firstValueFrom(
            routine ? this.ownApi.startFromRoutine(routine.id) : this.ownApi.start(),
          ).then((view) => {
            this.days.changed();
            return view;
          }),
        );
        const url = this.router.serializeUrl(
          this.router.createUrlTree(['/training/today'], {
            queryParams: { sessionId: view.workoutExecutionId },
          }),
        );
        const card = this.host.nativeElement.querySelector(DAY_CARD);
        const from = card ? revealFrom(card, this.document) : null;
        if (
          from &&
          typeof this.document.startViewTransition === 'function' &&
          this.motion.allowed(OPEN_MOMENT)
        ) {
          revealInto(from, () => this.router.navigateByUrl(url), this.document, this.environment);
        } else {
          await this.router.navigateByUrl(url);
        }
      } catch (error) {
        if (!owner.current) return;
        this.startProblem.set(
          routine ? routineStartRefusalWords(error, startRefusalWords) : startRefusalWords(error),
        );
        // A routine removed on another phone or tab, or routines switched off: its button goes.
        if (routine && ownRefusal(error) === 'gone') void this.loadRoutines();
        if (ownRefusal(error) === 'in-progress') {
          // One started on another phone or tab: the card becomes its Carry on, still saying why, and
          // focus moves to it, since the Start button is gone.
          await owner.wait(this.load());
          if (!this.error()) setTimeout(() => this.trainingHeading()?.nativeElement.focus());
        }
      } finally {
        if (owner.current) {
          this.startingOwn.set(false);
          this.startingRoutine.set(null);
        }
      }
    });
  }

  /** A routine's button reads its name; its accessible name says what it does, the name within it. */
  protected routineLabel(routine: RoutineCard): string {
    return $localize`Start ${routine.name}:name:`;
  }

  /** The end of the follow finished today (CX22b): its facts, or none when the read failed or Training is closed. */
  private async loadStarterEnd(followId: string): Promise<void> {
    return this.scope.run('starter-end', async (owner) => {
      this.starterEndSettled.set(false);
      try {
        const end = await owner.wait(firstValueFrom(this.endApi.starterEnd(followId)));
        this.starterEnd.set(end?.kind === 'Starter' ? end : null);
      } catch {
        if (owner.current) this.starterEnd.set(null);
      } finally {
        if (owner.current) this.starterEndSettled.set(true);
      }
    });
  }

  /** A house trainee's routines; a 404 says the house keeps them switched off, and any failure shows none. */
  private async loadRoutines(): Promise<void> {
    return this.scope.run('routines', async (owner) => {
      try {
        const list = mapRoutines(await owner.wait(firstValueFrom(this.ownApi.routines())));
        this.routines.set(list.routines);
      } catch {
        if (owner.current) this.routines.set(null);
      } finally {
        if (owner.current) this.routinesSettled.set(true);
      }
    });
  }

  /** A workout of one's own that nobody named reads "Your workout"; the day's store keeps the raw name. */
  protected ownName(name: string): string {
    return shownWorkoutName(name, true);
  }

  /** The starter's session due: its moves in order, each with its guide's sets and last time (CX14b item 4). */
  protected readonly dueMoves = computed(() => {
    const card = this.card();
    const date = this.localDate();
    return card?.kind === 'starter-due' && date !== null
      ? starterMoveLines(card.due.moves, this.locale, date)
      : [];
  });

  /** The starter's day before its start day, while no session was ever finished (CX14b item 4). */
  protected readonly beforeStart = computed(() => {
    const card = this.card();
    const date = this.localDate();
    return card !== null && date !== null && beforeStart(card, date);
  });

  /** A session's day on the starter's card: "Tomorrow", "Saturday" within six days, else "Thu 10 Dec" (CX14b). */
  protected dayWords(day: string, tomorrow = false): string {
    const date = this.localDate();
    return date === null ? day : starterDayWords(day, date, this.locale, tomorrow);
  }

  /** "about 35 minutes", or null when the listing has no minutes. */
  protected minutesWords(card: TrainingCard): string | null {
    return 'starter' in card ? starterMinutesWords(card.starter.minutesPerSession) : null;
  }

  /** "about 35 minutes · 4 moves" under a session before its start day. */
  protected sizeLine(card: TrainingCard, moves: number): string {
    return starterSizeLine('starter' in card ? card.starter.minutesPerSession : null, moves);
  }

  /** The address of a starter session's page before it starts (CX11b1), which its name links to. */
  protected sessionPage(sessionId: string): string {
    return `/training/house-sessions/${encodeURIComponent(sessionId)}`;
  }

  /** "Pause this week" or "Carry on this week" from the bar's options (CX14b item 6), the follow's version read. */
  protected async weekOption(action: string): Promise<void> {
    const starter = this.starterDay();
    if (starter === null || (action !== 'pause' && action !== 'carry-on')) return;
    return this.changeStarter(
      (api) =>
        action === 'pause'
          ? api.pauseWeek(starter.followId, starter.weekOf, starter.version)
          : api.carryOnWeek(starter.followId, starter.weekOf, starter.version),
      this.weekBusy,
      this.weekProblem,
      () => this.weekMenu()?.focus(),
    );
  }

  /** "Move it to {Monday}": the session still here to CX14a's `moveTo`, the follow's version read (CX14b item 6). */
  protected async moveStillHere(): Promise<void> {
    const starter = this.starterDay();
    const due = starter?.due;
    if (!starter || !due?.stillHere || due.moveTo === null) return;
    const moveTo = due.moveTo;
    return this.changeStarter(
      (api) => api.moveSession(starter.followId, due.sessionId, moveTo, starter.version),
      this.moving,
      this.moveProblem,
      // The button has gone with the session: focus moves to the card that replaced it.
      () => this.trainingHeading()?.nativeElement.focus(),
    );
  }

  /**
   * Sends a change of the starter's week after the antiforgery refresh (a tap may come straight after signing in), then
   * reads the day, what is coming and the week again, so the card and the bar redraw from them. While it is out its
   * control is busy; a refusal is said where it was asked, a stale version once the day and the week are read again.
   * Nothing is kept on the phone.
   */
  private async changeStarter(
    send: (api: StarterApi) => Observable<unknown>,
    busy: WritableSignal<boolean>,
    problem: WritableSignal<string | null>,
    focusAfter: () => void,
  ): Promise<void> {
    if (this.weekBusy() || this.moving()) return;
    return this.scope.run('starter-week', async (owner) => {
      busy.set(true);
      this.weekProblem.set(null);
      this.moveProblem.set(null);
      try {
        const api = await owner.wait(this.starterApi());
        await owner.wait(this.csrf.refresh());
        await owner.wait(firstValueFrom(send(api)));
        this.startProblem.set(null);
        await this.readAfterChange(owner);
        if (owner.current) setTimeout(focusAfter);
      } catch (error) {
        if (!owner.current) return;
        const refusal = starterChangeRefusal(error);
        if (refusal.reread) await this.readAfterChange(owner);
        if (owner.current) problem.set(refusal.message);
      } finally {
        if (owner.current) busy.set(false);
      }
    });
  }

  /** The starter's calls, loaded with the first change sent, so Today's own file does not carry them. */
  private async starterApi(): Promise<StarterApi> {
    const { StarterApi } = await import('../training/starter-api');
    return this.injector.get(StarterApi);
  }

  /** The day, what is coming and the week read again together after a change; a failure reads them as on arrival. */
  private async readAfterChange(owner: TenantOperation): Promise<void> {
    const generation = this.generation;
    try {
      const [day, upcoming, week] = await owner.wait(
        Promise.all([
          firstValueFrom(this.api.getMyTrainingToday()),
          firstValueFrom(this.api.getMyUpcomingTraining()),
          firstValueFrom(this.api.getMyTrainingWeek()),
        ]),
      );
      if (generation !== this.generation) return;
      this.day.set(day);
      this.upcoming.set(mapUpcomingTraining(upcoming));
      this.week.set(mapTrainingWeek(week));
      this.weekFailed.set(false);
      this.cardHeld = false;
      this.lastReadAt = Date.now();
    } catch {
      if (owner.current && generation === this.generation) {
        void this.load();
        void this.loadWeek();
      }
    }
  }

  /** Whether the day's date is the week's last: a program's session still here then reads "the week ends today". */
  protected endsToday(day: string): boolean {
    const date = this.localDate();
    return date !== null && daysBetween(date, day) === 0;
  }

  /** Why Training is closed, in the words of who reads Today (T3b). */
  protected accessLabel(reason: string): string {
    return trainingReadAccessLabel(reason, this.voice());
  }

  /** The fasting ask was answered and its buttons went with it: focus moves to the day's card, or the page's heading. */
  protected fastingAnswered(): void {
    setTimeout(() => (this.trainingHeading() ?? this.heading())?.nativeElement.focus());
  }

  /**
   * TB Gym's offer was answered and its card went (CX21b1 item 5): focus moves to the day's card, as after the fasting
   * ask. When it was no longer theirs to answer (403, 404 or 409), the day is read again too.
   */
  protected offerAnswered(how: OfferAnswer): void {
    setTimeout(() => (this.trainingHeading() ?? this.heading())?.nativeElement.focus());
    if (how === 'gone') void this.scope.run('offer-gone', (owner) => this.readAfterChange(owner));
  }

  /** The first run's card has gone, with the profile as it now stands when it has one. */
  protected firstRunDone(profile: ClientSelfProfile | null): void {
    if (profile) this.ownProfile.set(profile);
    this.firstRunClosed.set(true);
    // Its buttons have gone with it: focus moves to the day's card, or to the page's heading.
    setTimeout(() => (this.trainingHeading() ?? this.heading())?.nativeElement.focus());
  }

  protected async retry(): Promise<void> {
    // The day's read, and the profile's again when it was the one that failed (T3).
    await Promise.all([this.load(), this.selfUnknown() ? this.loadCoach(true) : undefined]);
    if (!this.error() && !this.profileFailed()) {
      // The Try again button has gone; focus moves to what replaced it rather than to the page.
      setTimeout(() => this.trainingHeading()?.nativeElement.focus());
    }
  }

  protected async load(): Promise<void> {
    return this.scope.run('load', async (owner) => {
      const generation = ++this.generation;
      this.loading.set(true);
      this.error.set(false);
      try {
        const [day, upcoming] = await owner.wait(
          Promise.all([
            firstValueFrom(this.api.getMyTrainingToday()),
            firstValueFrom(this.api.getMyUpcomingTraining()),
          ]),
        );
        if (generation !== this.generation) return;
        this.day.set(day);
        this.upcoming.set(mapUpcomingTraining(upcoming));
        this.cardHeld = false;
      } catch {
        if (!owner.current) return;
        if (generation === this.generation) {
          this.error.set(true);
          void this.loadWorkspaceDate(generation);
        }
      } finally {
        if (owner.current && generation === this.generation) {
          this.loading.set(false);
          this.trainingAnswered.set(true);
          this.lastReadAt = Date.now();
        }
      }
    });
  }

  /** Today's day was last read longer ago than this. */
  private readOlderThan(ms: number): boolean {
    return Date.now() - this.lastReadAt > ms;
  }

  /**
   * What a quiet read never crosses (X5): the first read still out, a read or Try again under way, the
   * day's failure with its Try again, a start of one's own, or the card opening into the player.
   */
  private quietBlocked(): boolean {
    return (
      !this.trainingAnswered() ||
      this.trainingLoading() ||
      this.error() ||
      this.startingOwn() ||
      this.startingRoutine() !== null ||
      this.document.documentElement.classList.contains(REVEAL_CLASS)
    );
  }

  /**
   * Focus is on a control inside the day's card, whose answer could rebuild it under the person's hand.
   * The card's heading, where the page itself puts focus, does not count: a new card's takes it over.
   */
  private focusInCard(): boolean {
    const active = this.document.activeElement;
    const card = active?.closest('.today-card');
    return (
      !!card &&
      this.host.nativeElement.contains(card) &&
      active !== this.trainingHeading()?.nativeElement
    );
  }

  /**
   * The day, what is coming and the week read again, quietly (trainee fix plan T6, X5), so an app left
   * open overnight does not show yesterday. Nothing is drawn as loading, what is shown stays when a read
   * fails, and focus stays where it is: the card keeps what it shows while focus is on a control inside
   * it, and is read again once focus leaves it (on its heading, the new card's heading takes focus over);
   * the week waits with it, and its failure line while its Retry has focus. The read takes no generation
   * of its own, so a Try again started meanwhile wins.
   */
  private async reread(): Promise<void> {
    if (this.rereading || this.quietBlocked()) return;
    this.rereading = true;
    const generation = this.generation;
    try {
      await this.scope.run('quiet', async (owner) => {
        const [today, week] = await owner.wait(
          Promise.allSettled([
            Promise.all([
              firstValueFrom(this.api.getMyTrainingToday()),
              firstValueFrom(this.api.getMyUpcomingTraining()),
            ]),
            firstValueFrom(this.api.getMyTrainingWeek()),
          ]),
        );
        if (generation !== this.generation || this.quietBlocked()) return;
        const focused = this.document.activeElement;
        const onHeading = focused !== null && focused === this.trainingHeading()?.nativeElement;
        const dayApplied = today.status === 'fulfilled' && !this.focusInCard();
        this.cardHeld = today.status === 'fulfilled' && !dayApplied;
        if (dayApplied) {
          const before = { date: this.localDate(), kind: this.card()?.kind };
          const [day, upcoming] = today.value;
          this.day.set(day);
          this.upcoming.set(mapUpcomingTraining(upcoming));
          // Why a start was refused belonged to the day as it was (one left open, the day's limit).
          if (this.localDate() !== before.date || this.card()?.kind !== before.kind) {
            this.startProblem.set(null);
            this.moveProblem.set(null);
          }
          if (this.localDate() !== before.date) this.weekProblem.set(null);
          // Only a day drawn counts as read: one held back or failed is asked again on the next beat.
          this.lastReadAt = Date.now();
          // Focus on the card's heading stays there: a card of another kind brings its own heading.
          if (onHeading) {
            afterNextRender(
              () => {
                const heading = this.trainingHeading()?.nativeElement;
                const lost =
                  !focused?.isConnected || this.document.activeElement === this.document.body;
                if (heading && heading !== focused && lost) heading.focus({ preventScroll: true });
              },
              { injector: this.injector },
            );
          }
        }
        // The week never moves to a day the heading and the card do not show yet.
        const nextWeek = week.status === 'fulfilled' ? mapTrainingWeek(week.value) : null;
        if (
          nextWeek &&
          (dayApplied || nextWeek.localDate === this.localDate()) &&
          !focused?.closest('.today-week-failed')
        ) {
          this.week.set(nextWeek);
          this.weekFailed.set(false);
        }
      });
    } finally {
      this.rereading = false;
    }
  }

  protected async loadWeek(): Promise<void> {
    return this.scope.run('week', async (owner) => {
      this.weekFailed.set(false);
      try {
        const week = await owner.wait(firstValueFrom(this.api.getMyTrainingWeek()));
        if (owner.current) this.week.set(mapTrainingWeek(week));
      } catch {
        if (owner.current) this.weekFailed.set(true);
      }
    });
  }

  /**
   * The client's own profile first: for a self-directed trainee the coach's read, which names a member of
   * TB Gym's staff, is never asked (notes plan N9a2). A trainee Max coaches reads their coach as a coach's
   * client does, and stays the house's trainee (N9c5b). The profile is asked again on each visit through the
   * space's shared read (T3), so Max starting or ending is never missed; `fresh` marks Try again after it
   * failed.
   */
  private async loadCoach(fresh = false): Promise<void> {
    return this.scope.run('coach', async (owner) => {
      if (fresh) {
        this.selfUnknown.set(false);
        this.coachLoading.set(true);
      }
      try {
        const self = await owner.wait(this.self.refresh());
        if (self === null) {
          if (owner.current) this.selfUnknown.set(true);
          throw new Error('The client profile could not be read.');
        }
        if (owner.current && this.handsOver(self)) {
          await this.handOver();
          if (this.handingOver()) return;
        }
        if (owner.current) {
          this.voice.set(voiceOf(self));
          this.houseTrainee.set(self.selfDirected === true);
          this.ownProfile.set(self);
          this.firstRunClosed.set(firstRunClosedHere(this.kept, this.auth.user()?.id));
          // Only a trainee of the house keeps routines; a coach's client would be answered 404 (T10b).
          if (self.selfDirected !== true) this.routinesSettled.set(true);
          else if (!this.routinesSettled()) void this.loadRoutines();
        }
        if (self.selfDirected === true && self.coachedByTheHouse !== true) {
          if (owner.current) this.selfDirected.set(true);
          return;
        }
        const coach = await owner
          .wait(fresh ? this.coaches.refresh() : this.coaches.read())
          .catch((error: unknown) => {
            // No coach for now (N9d1b); a 403 or any other failure still just names nobody.
            if (owner.current && error instanceof HttpErrorResponse && error.status === 404) {
              this.waitingForCoach.set(true);
            }
            throw error;
          });
        if (owner.current) this.coachName.set(coach.name);
      } catch {
        if (owner.current) this.coachName.set(null);
      } finally {
        if (owner.current) this.coachLoading.set(false);
      }
    });
  }

  /**
   * Whether the profile asks for the first run (CLI-032, CX13a's `firstRunDue`): a trainee of TB Gym's own space whom
   * Max does not coach, while Today still hands over in this visit.
   */
  private handsOver(self: ClientSelfProfile): boolean {
    return (
      self.firstRunDue === true &&
      voiceOf(self) === 'trainee' &&
      this.firstRunVisit.mayHandOver(this.auth.user()?.id)
    );
  }

  /**
   * Hands the trainee to the first run (CX13c item 2), in place of Today's own entry, before the day is drawn: every
   * way in reaches it through Today. A navigation that does not end there leaves Today drawn and hands over no more.
   */
  private async handOver(): Promise<void> {
    this.handingOver.set(true);
    const ended = await this.router
      .navigate(['/start'], { replaceUrl: true, state: { [HANDED_OVER]: true } })
      .catch(() => false);
    if (ended !== true && !this.destroyRef.destroyed) {
      this.firstRunVisit.stayOnToday(this.auth.user()?.id);
      this.handingOver.set(false);
    }
  }

  /** A failure leaves `renewal` null, and Today shows the plain closed-access card instead. */
  private async loadRenewal(): Promise<void> {
    return this.scope.run('renewal', async (owner) => {
      this.renewalLoading.set(true);
      try {
        this.renewal.set(
          mapRenewalStatus(await owner.wait(firstValueFrom(this.api.getOwnRenewalStatus()))),
        );
      } catch {
        if (owner.current) this.renewal.set(null);
      } finally {
        if (owner.current) this.renewalLoading.set(false);
      }
    });
  }

  /** The heading's date when training could not be read. On failure there is simply no date. */
  private async loadWorkspaceDate(generation: number): Promise<void> {
    return this.scope.run('date', async (owner) => {
      try {
        const workspace = await owner.wait(firstValueFrom(this.api.getWorkspace()));
        if (generation === this.generation) {
          this.workspaceDate.set(workspace.currentDate);
          this.workspaceZone.set(workspace.timeZoneId);
        }
      } catch {
        // No browser-clock fallback: a wrong date is worse than none.
      }
    });
  }

  private resetTenantState(): void {
    ++this.generation;
    this.cardHeld = false;
    this.day.set(null);
    this.week.set(null);
    this.coachName.set(null);
    this.selfDirected.set(false);
    this.houseTrainee.set(false);
    this.ownProfile.set(null);
    this.firstRunClosed.set(false);
    this.handingOver.set(false);
    this.selfUnknown.set(false);
    this.voice.set('unknown');
    this.coachLoading.set(true);
    this.waitingForCoach.set(false);
    this.trainingAnswered.set(false);
    this.weekFailed.set(false);
    this.upcoming.set(null);
    this.workspaceDate.set(null);
    this.workspaceZone.set(null);
    this.renewal.set(null);
    this.renewalLoading.set(false);
    this.loading.set(false);
    this.error.set(false);
    this.startingOwn.set(false);
    this.startProblem.set(null);
    this.routines.set(null);
    this.routinesSettled.set(false);
    this.startingRoutine.set(null);
    this.planLineSettled.set(false);
    this.offerShown.set(null);
    this.resetStarterChanges();
  }

  /** The bar is drawn afresh in another space, and nothing sent or refused there carries over. */
  private resetStarterChanges(): void {
    this.starterEnd.set(null);
    this.starterEndSettled.set(false);
    this.starterEndFor = null;
    this.barDrawn.set(false);
    this.weekBusy.set(false);
    this.weekProblem.set(null);
    this.moving.set(false);
    this.moveProblem.set(null);
  }
}
