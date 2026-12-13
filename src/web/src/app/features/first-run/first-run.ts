import { Location, NgTemplateOutlet } from '@angular/common';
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
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
  RouterLink,
} from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type { DayOfWeek, TraineeAnswers } from '../../core/api/api.models';
import type { EndFirstRunRequest, FirstRunPreviewRequest } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { Motion } from '../../core/motion/motion';
import { Button } from '../../ui/button';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { Icon } from '../../ui/icon';
import { WeekBar, weekDays } from '../../ui/week-bar';
import { HousePlansApi } from '../account/house-plans-api';
import type { HousePlans } from '../account/house-plans.models';
import { AnswerQuestion } from '../answers/answer-question';
import { AnswersApi } from '../answers/answers-api';
import {
  FEWEST_DAYS,
  NO_ANSWERS,
  toPreviewRequest,
  type FirstRun,
  type FirstRunPreview,
  type FirstRunProgram,
} from '../answers/answers.models';
import { HomeAsk } from '../answers/home-ask';
import { Fasting } from '../fasting/fasting';
import { goalWords } from '../fasting/goal-words';
import { HouseCoachCard } from '../house/house-coach-card';
import { HouseProgramsApi } from '../training/house-programs-api';
import {
  daysAWeek,
  factsLine,
  priceLine,
  setsText,
  tryWords,
  type HouseProgram,
} from '../training/house-programs.models';
import { followRefusal } from '../training/starter.models';
import { IntentIdempotencyKey } from '../training/training-assignment-state';
import { FirstRunDay } from './first-run-day';
import { ANSWER_AGAIN, HANDED_OVER, FirstRunVisit } from './first-run-visit';
import {
  byLine,
  counterWords,
  dayHeading,
  daysFitOf,
  daysLine,
  endRefusalKind,
  followWords,
  listingOf,
  movesLine,
  plannedPairs,
  pointedTo,
  questionsOf,
  readDayHeading,
  revealHomeLead,
  startLine,
  startToggleWords,
  startWithWords,
  stepFrom,
  stepsOf,
  weekLetters,
  whyLine,
  wroteLine,
  type FirstRunQuestion,
  type FirstRunReason,
  type FirstRunStep,
} from './first-run.models';

/** How many of the page's own history entries stand before this one (item 7), kept in each entry's state. */
const DEPTH = 'firstRunDepth';

/**
 * How an end is sent: with nothing, with the answers alone, or with the answers and the starter. `programs` sends the
 * answers alone, as `answers` does, then opens the shelf rather than Today (a Pro reader's paid pick, item 6); `try`
 * sends them alone too, then opens the page before the paid pick's first session (Free's "Try {session} free",
 * CX20b8).
 */
type EndWay = 'nothing' | 'answers' | 'programs' | 'try' | 'week';

/** The reveal as drawn: the program shown, its week and why, from the preview read. */
interface Reveal {
  readonly program: FirstRunProgram;
  readonly week: NonNullable<FirstRunPreview['week']>;
  readonly why: string;
  /** A pick that needs Pro (item 6): its card to read, with no start line and no Open my week. */
  readonly paid: boolean;
}

/** A refused or failed end, said under its button; `openToday` offers the way out when the run cannot end here. */
interface EndProblem {
  readonly text: string;
  readonly openToday: boolean;
}

/**
 * The first run (the trainee fix plan's CX13c; the coachless plan's 3.3; CLI-032), at `/start`, for a trainee of TB
 * Gym's own space whom Max does not coach. One question with two ways, then the questions one a screen on the week's
 * barbell, each tap changing what is drawn, then the reveal of their week, which they open with one lime button. Each
 * screen is a history entry (`?step=`), so the phone's Back steps back; when the run ends the page walks back through
 * its own entries and replaces the first with Today. The server decides everything (StarterMatch, StarterWeek, the
 * end); nothing is kept on the phone, and no answer reaches analytics or a log.
 */
@Component({
  selector: 'app-first-run',
  imports: [
    AnswerQuestion,
    Button,
    FirstRunDay,
    HomeAsk,
    HouseCoachCard,
    Icon,
    NgTemplateOutlet,
    RouterLink,
    UiDisclosure,
    UiDisclosureContent,
    WeekBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './first-run.html',
  styleUrl: './first-run.scss',
})
export class FirstRunPage {
  private readonly answersApi = inject(AnswersApi);
  private readonly programsApi = inject(HouseProgramsApi);
  private readonly plansApi = inject(HousePlansApi);
  private readonly coaches = inject(HouseCoachStore);
  private readonly self = inject(ClientSelfStore);
  private readonly visit = inject(FirstRunVisit);
  private readonly auth = inject(AuthStore);
  /** "I'm fasting" (CX38a), which words the reveal's goal line. */
  private readonly fasting = inject(Fasting);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly locale = inject(LOCALE_ID);
  private readonly motion = inject(Motion);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  /** Today handed the person over (item 2): a run found no longer due opens Today again. Read once, as it opens. */
  private readonly handedOver =
    (this.location.getState() as Record<string, unknown> | null)?.[HANDED_OVER] === true;
  /** Your answers' "Answer the questions" opened it (item 9): it starts on the first question, Back leaving to Me. */
  private readonly again =
    (this.location.getState() as Record<string, unknown> | null)?.[ANSWER_AGAIN] === true;
  /** One key a payload for the page's life: a retry of the same end sends it again. */
  private readonly keys = new IntentIdempotencyKey(() => crypto.randomUUID());
  /** An answer was given in this visit of the page: a later step opened without one starts at the first screen. */
  private touched = this.again;
  /** The run is ending or the page is leaving: the steps the walk back passes are not drawn. */
  private leaving = false;
  private previewKey: string | null = null;

  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly run = signal<FirstRun | null>(null);
  /** The programs read (TRN-034), for the facts line and Day A's moves; null when it could not be read. */
  private readonly programs = signal<readonly HouseProgram[] | null>(null);
  /** The reader holds a Pro plan (the programs read's pass): a paid pick is theirs to start on the shelf. */
  protected readonly onPro = signal(false);
  /** What the house sells, for a paid pick's price as the shelf says it (CX16b2); null unread or failed. */
  private readonly plans = signal<HousePlans | null>(null);
  /** "Start today instead" was pressed: the reveal is read with today as its start (item 5). */
  private readonly startToday = signal(false);
  /** The day the reveal offered before today was asked for, which "Start on {day} instead" goes back to. */
  private readonly laterDay = signal<string | null>(null);
  /** "Start with {starter}, free" was pressed: the reveal is read for the free starter beside the paid pick. */
  private readonly besideListing = signal<string | null>(null);
  protected readonly coach = signal<HouseCoach | null>(null);
  protected readonly draft = signal<TraineeAnswers>(NO_ANSWERS);
  protected readonly step = signal<FirstRunStep>('way');
  protected readonly preview = signal<FirstRunPreview | null>(null);
  protected readonly previewState = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  /** The reveal is read again with the week still drawn (the start day toggled, item 5). */
  protected readonly rereading = signal(false);
  protected readonly ending = signal<EndWay | null>(null);
  protected readonly problem = signal<EndProblem | null>(null);

  private readonly stepParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('step'))),
    { initialValue: this.route.snapshot.queryParamMap.get('step') },
  );

  protected readonly loadingLabel = $localize`Loading your first week…`;
  protected readonly daysName = $localize`Your days`;
  protected readonly homeLead = revealHomeLead();
  protected readonly proName = houseTierName('ProPlus');
  protected readonly bones = [1, 2, 3];
  protected readonly week = computed(() => weekDays(this.run()?.weekStartsOn ?? null));
  protected readonly askPlace = computed(() => this.run()?.askPlace === true);
  /** Where they train is sent while it is asked, or once kept on the profile. */
  private readonly placeNeeded = computed(
    () => this.askPlace() || this.run()?.answers.place != null,
  );
  protected readonly coachName = computed(() => this.coach()?.firstName ?? null);
  protected readonly followLine = computed(() => followWords(this.askPlace(), this.coachName()));
  protected readonly question = computed<FirstRunQuestion | null>(() => {
    const step = this.step();
    return step === 'way' || step === 'reveal' ? null : step;
  });
  protected readonly counter = computed(() => {
    const question = this.question();
    return question === null ? '' : counterWords(question, this.askPlace());
  });
  /** The program the experience points to, from the first run's matches. */
  protected readonly pointer = computed(() => {
    const run = this.run();
    const draft = this.draft();
    return run ? pointedTo(run, draft.experience, draft.place) : null;
  });
  protected readonly pairs = computed(() => plannedPairs(this.draft().days.length, this.pointer()));
  /** Day A's moves for the place picked, under the bar once it is answered (only while it is asked). */
  protected readonly moves = computed(() =>
    this.askPlace() && this.draft().place !== null
      ? movesLine(listingOf(this.programs(), this.pointer()?.listingId), this.locale)
      : null,
  );
  protected readonly line = computed(() =>
    this.step() === 'days'
      ? daysLine(this.draft().days, this.pointer(), this.run()?.weekStartsOn, this.locale)
      : '',
  );
  protected readonly enoughDays = computed(() => this.draft().days.length >= FEWEST_DAYS);

  /** What the reveal shows: the starter the preview read placed, with its week and why. */
  protected readonly reveal = computed<Reveal | null>(() => {
    const preview = this.preview();
    const week = preview?.week;
    if (!preview || !week) return null;
    const program = preview.pick?.listingId === week.listingId ? preview.pick : preview.freeStarter;
    if (!program || program.listingId !== week.listingId) return null;
    const listing = listingOf(this.programs(), program.listingId);
    const programDays = listing ? daysAWeek(listing) : program.sessionsAWeek;
    const draft = this.draft();
    let reason: FirstRunReason;
    let fit = preview.daysFit ?? 'NotGiven';
    if (program === preview.pick && draft.experience !== null && preview.levelFit !== null) {
      reason = { kind: 'pick', experience: draft.experience, levelFit: preview.levelFit };
    } else {
      // The free starter beside a pick that needs Pro: the fits are the pick's, so its own days are weighed here.
      reason = { kind: 'beside', pickName: preview.pick?.name ?? program.name };
      fit = daysFitOf(draft.days.length, programDays);
    }
    const paid = program === preview.pick && !program.startsHere;
    return { program, week, why: whyLine(reason, fit, programDays), paid };
  });
  /** The paid pick's own words (item 6): on Free its price as the shelf says it, and the starter offered beside it. */
  protected readonly price = computed(() =>
    this.reveal()?.paid && !this.onPro() ? priceLine(this.plans(), this.locale) : null,
  );
  protected readonly getProName = computed(() => {
    const reveal = this.reveal();
    return reveal
      ? $localize`Get ${this.proName}:tier:, to start ${reveal.program.name}:program:`
      : '';
  });
  protected readonly startWith = computed(() => {
    const preview = this.preview();
    return this.reveal()?.paid && !this.onPro() && preview?.freeStarter
      ? startWithWords(preview.freeStarter.name)
      : null;
  });
  /**
   * On Free, the paid pick's "Try {session} free" (Q7 (a), CX20b8, the lead's call L237): its first sample session from
   * the programs read, the accent button, with the free starter stepped back to an outline. The server alone says
   * whether the try is used, on the page it opens. Null under Pro, on the starter, or with no session read.
   */
  protected readonly trySession = computed(() => {
    const reveal = this.reveal();
    if (!reveal?.paid || this.onPro()) return null;
    const first = listingOf(this.programs(), reveal.program.listingId)?.sampleWeek[0];
    return first ? { sessionId: first.sessionId, label: tryWords(first.name) } : null;
  });
  /** A paid pick's first day to read: its moves' names and sets from the programs read, no demo (item 6). */
  protected readonly readDay = computed(() => {
    const reveal = this.reveal();
    if (!reveal?.paid) return null;
    const first = listingOf(this.programs(), reveal.program.listingId)?.sampleWeek[0];
    if (!first || first.exercises.length === 0) return null;
    return {
      heading: readDayHeading(reveal.week.sessions[0]?.letter ?? 'A'),
      moves: first.exercises.map((exercise, place) => ({
        key: `${place}:${exercise.exerciseId}`,
        name: exercise.name,
        sets: setsText(exercise),
      })),
    };
  });
  /** "Start today instead", or "Start on Thu 3 Dec instead" once today was asked for (item 5); none on a paid pick. */
  protected readonly startToggle = computed(() => {
    const reveal = this.reveal();
    const run = this.run();
    if (!reveal || reveal.paid || !run) return null;
    return startToggleWords(reveal.week, run.today, this.laterDay(), this.locale);
  });
  protected readonly facts = computed(() => {
    const listing = listingOf(this.programs(), this.reveal()?.program.listingId);
    return listing ? factsLine(listing) : null;
  });
  protected readonly by = computed(() => byLine(this.coachName()));
  protected readonly wrote = computed(() => wroteLine(this.coachName()));
  /**
   * The goal's line on the reveal, through `goalWords`: "Keep your strength this month" while fasting (CX38a, L95), and
   * "heavier" only where the reveal's own program's later weeks rise (CX47b, L321): a paid pick on Free reads the pick's
   * answer, not the starter's beside it, and no programs read gives no answer.
   */
  protected readonly goal = computed(() =>
    goalWords(
      this.draft().goal,
      'reveal',
      this.fasting.on(),
      listingOf(this.programs(), this.reveal()?.program.listingId)?.laterWeeks ?? null,
    ),
  );
  protected readonly starts = computed(() => {
    const reveal = this.reveal();
    const run = this.run();
    return reveal && run && !reveal.paid
      ? startLine(reveal.week.startsOn, run.today, this.locale)
      : '';
  });
  /** A paid pick's week is not placed for them: the bar keeps their days, with no letters and no plates. */
  protected readonly letters = computed(() =>
    this.reveal()?.paid ? {} : weekLetters(this.reveal()?.week.sessions ?? []),
  );
  protected readonly days = computed(() =>
    (this.reveal()?.week.sessions ?? []).map((session) => ({
      ...session,
      heading: dayHeading(session.letter, session.date, this.locale),
    })),
  );

  constructor() {
    void this.load();
    // The screen follows the address once the run is read: a later step opened with nothing in memory starts at
    // the first screen, and a step whose earlier answers are missing goes to the first one missing.
    effect(() => {
      const param = this.stepParam();
      if (this.state() !== 'ready') return;
      untracked(() => this.show(param));
    });
    // Focus goes to each screen's heading as it is drawn.
    effect(() => {
      this.step();
      if (this.state() !== 'ready') return;
      untracked(() =>
        afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector }),
      );
    });
  }

  /** The first run's read, with the programs and the coach's card beside it. */
  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [run, programs, coach, plans] = await Promise.all([
        this.answersApi.firstRun(),
        firstValueFrom(this.programsApi.programs()).catch(() => null),
        this.coaches.read().catch(() => null),
        firstValueFrom(this.plansApi.plans()).catch(() => null),
      ]);
      if (this.destroyRef.destroyed) return;
      if (!run.mayRun || (this.handedOver && !run.due)) {
        // Ended on another phone meanwhile, or no longer theirs: Today, which hands over no more in this visit.
        this.visit.stayOnToday(this.auth.user()?.id);
        await this.leave();
        return;
      }
      this.run.set(run);
      this.programs.set(programs?.programs ?? null);
      this.onPro.set(programs?.pass != null);
      this.plans.set(plans);
      this.coach.set(coach);
      this.draft.set(run.answers);
      this.state.set('ready');
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      if (error instanceof HttpErrorResponse && error.status === 404) {
        // Not a trainee off Max any more (Max began, or they left): the server's answer, Today's to say.
        this.visit.stayOnToday(this.auth.user()?.id);
        await this.leave();
        return;
      }
      this.state.set('failed');
    }
  }

  /** "Go to Today" after a failed read: Today, which hands over no more in this visit. */
  protected async goToToday(): Promise<void> {
    this.visit.stayOnToday(this.auth.user()?.id);
    await this.leave();
  }

  /** "Follow a program": the first question. */
  protected follow(): void {
    this.touched = true;
    void this.go('experience');
  }

  /** A tap on an answer picks it and moves on (a button, never a radio that moves by itself). */
  protected answered(question: FirstRunQuestion, answers: TraineeAnswers): void {
    this.draft.set(answers);
    this.touched = true;
    this.forgetRevealChoices();
    if (question === 'place') this.riseMoves();
    void this.go(this.after(question));
  }

  protected pickDays(days: readonly DayOfWeek[]): void {
    this.touched = true;
    this.forgetRevealChoices();
    this.draft.update((draft) => ({ ...draft, days: [...days] }));
  }

  /** "Next" on the days, once two are picked. */
  protected next(): void {
    if (!this.enoughDays()) return;
    void this.go('goal');
  }

  /**
   * "← Back" on a question: the phone's own Back, so the entries stay as they were made. Opened from Your answers, the
   * first question has no first screen behind it: Back leaves to Me.
   */
  protected back(): void {
    if (this.depth() > 0 || this.again) this.location.back();
    else void this.go('way', true);
  }

  /** "← Change an answer": back to the first question, every answer kept. */
  protected changeAnswer(): void {
    const behind = questionsOf(this.askPlace()).length;
    if (this.depth() >= behind) this.location.historyGo(-behind);
    else void this.go('experience');
  }

  protected openToday(): Promise<void> {
    return this.leave();
  }

  /** Reads the reveal again (Try again after a failed read). */
  protected readPreview(): Promise<void> {
    this.previewKey = null;
    return this.loadPreview();
  }

  /**
   * "Start today instead" reads the reveal again with today as its start; "Start on {day} instead" reads it again with
   * the day it offered first (item 5). The week stays drawn while the new one is read, so the button keeps its place.
   */
  protected toggleStart(): void {
    const reveal = this.reveal();
    const run = this.run();
    if (!reveal || !run || this.previewState() === 'loading' || this.rereading()) return;
    if (reveal.week.startsOn !== run.today) {
      this.laterDay.set(reveal.week.startsOn);
      this.startToday.set(true);
    } else {
      this.startToday.set(false);
    }
    this.problem.set(null);
    void this.loadPreview(true);
  }

  /**
   * "I want one" is kept on the profile, which moves its version: the run is read again for it, so the end is not
   * refused as stale. A failed read leaves it to the end's own re-read.
   */
  protected async askNoted(): Promise<void> {
    try {
      const fresh = await this.answersApi.firstRun();
      if (this.destroyRef.destroyed) return;
      this.run.update((run) => (run === null ? run : { ...run, version: fresh.version }));
    } catch {
      // The end reads the run again on a stale version.
    }
  }

  /** "Start with {starter}, free": the reveal turns to the free starter the preview offers beside the paid pick. */
  protected startWithStarter(): void {
    const starter = this.preview()?.freeStarter;
    if (!starter || this.previewState() === 'loading' || this.rereading()) return;
    this.besideListing.set(starter.listingId);
    this.problem.set(null);
    void this.loadPreview().then(() =>
      afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector }),
    );
  }

  /**
   * Ends the first run (CLI-032, CX13a's end): with nothing ("Just log my workouts"), with the answers alone ("I'd
   * rather log my own workouts") or with the answers and the starter on its start day ("Open my week"). One request
   * under one key a payload for the page's life, with the profile's version from the first run's read; a version
   * changed meanwhile is read again and the end sent once more under the same key. Then Today.
   */
  protected async end(way: EndWay): Promise<void> {
    const run = this.run();
    const body = this.endBody(way);
    if (this.ending() !== null || run === null || body === null) return;
    this.ending.set(way);
    this.problem.set(null);
    const idempotencyKey = this.keys.forPayload(body);
    let version = run.version;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const profile = await this.answersApi.end({ ...body, version, idempotencyKey });
          if (this.destroyRef.destroyed) return;
          this.self.accept(profile);
          await this.leave(this.endsAt(way), way === 'try' ? { from: 'program' } : undefined);
          return;
        } catch (error) {
          if (attempt > 0 || codeOf(error) !== 'concurrency_conflict') throw error;
          const fresh = await this.answersApi.firstRun();
          if (this.destroyRef.destroyed) return;
          this.run.set(fresh);
          if (!fresh.mayRun) {
            this.visit.stayOnToday(this.auth.user()?.id);
            await this.leave();
            return;
          }
          version = fresh.version;
        }
      }
    } catch (error) {
      if (!this.destroyRef.destroyed) await this.refused(error, way);
    } finally {
      if (!this.destroyRef.destroyed) this.ending.set(null);
    }
  }

  // ---------- the steps ----------

  private show(param: string | null): void {
    if (this.leaving) return;
    const askPlace = this.askPlace();
    const wanted = stepFrom(param, askPlace);
    if (wanted !== 'way' && !this.touched) {
      void this.go('way', true);
      return;
    }
    const missing = this.firstMissing(wanted);
    if (missing !== null) {
      void this.go(missing, true);
      return;
    }
    if (param !== null && param !== wanted) {
      // An unknown step, or the place while it is not asked: the first screen, at this entry.
      void this.go('way', true);
      return;
    }
    this.problem.set(null);
    this.step.set(wanted);
    if (wanted === 'reveal') void this.loadPreview();
  }

  /** The first question before `step` whose answer is not in memory, or null. */
  private firstMissing(step: FirstRunStep): FirstRunQuestion | null {
    const steps = stepsOf(this.askPlace());
    const draft = this.draft();
    for (const question of questionsOf(this.askPlace())) {
      if (steps.indexOf(question) >= steps.indexOf(step)) return null;
      const answered =
        question === 'experience'
          ? draft.experience !== null
          : question === 'place'
            ? draft.place !== null
            : question === 'days'
              ? draft.days.length >= FEWEST_DAYS
              : draft.goal !== null;
      if (!answered) return question;
    }
    return null;
  }

  private after(question: FirstRunQuestion): FirstRunStep {
    const steps = stepsOf(this.askPlace());
    return steps[steps.indexOf(question) + 1] ?? 'reveal';
  }

  private depth(): number {
    const kept = (this.location.getState() as Record<string, unknown> | null)?.[DEPTH];
    return typeof kept === 'number' && kept > 0 ? kept : 0;
  }

  /** A screen as a new history entry, or in place of this one (`replace`), keeping the count of entries behind. */
  private go(step: FirstRunStep, replace = false): Promise<boolean> {
    const depth = this.depth();
    return this.router
      .navigate([], {
        relativeTo: this.route,
        queryParams: { step: step === 'way' ? null : step },
        replaceUrl: replace,
        state: { [DEPTH]: replace ? depth : depth + 1 },
      })
      .catch(() => false);
  }

  /**
   * Leaves the first run for Today (item 7), for the shelf after a Pro reader's paid pick (item 6), or for the page
   * before a paid pick's first session after Free's try (CX20b8, with `state` naming where it came from): back through
   * the page's own entries to its first, which that page then replaces, so Back from it leaves to what came before the
   * first run, never to a question.
   */
  private async leave(to = '/', state?: Record<string, unknown>): Promise<void> {
    this.leaving = true;
    const behind = this.depth();
    if (behind > 0) await this.walkBack(behind);
    await this.router
      .navigateByUrl(to, { replaceUrl: true, ...(state ? { state } : {}) })
      .catch(() => false);
  }

  /** Where an end leaves to: the shelf (`programs`), the try's session page (`try`), else Today. */
  private endsAt(way: EndWay): string {
    if (way === 'programs') return '/training/house-programs';
    const tried = way === 'try' ? this.trySession() : null;
    return tried ? `/training/house-sessions/${tried.sessionId}` : '/';
  }

  /** The browser's history `steps` back, resolved once the router has answered the move. */
  private walkBack(steps: number): Promise<void> {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        subscription.unsubscribe();
        resolve();
      };
      const subscription = this.router.events.subscribe((event) => {
        if (
          event instanceof NavigationEnd ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError ||
          event instanceof NavigationSkipped
        ) {
          done();
        }
      });
      const timer = setTimeout(done, 1500);
      this.location.historyGo(-steps);
    });
  }

  // ---------- the reveal ----------

  /**
   * The reveal from the preview read (CX13a), at once. A pick that needs Pro shows its own card first (item 6); the
   * free starter beside it is read by its listing once "Start with {starter}, free" asks for it. Today as the start is
   * sent once "Start today instead" asks for it. `quiet` keeps the week drawn while the new one is read.
   */
  private async loadPreview(quiet = false): Promise<void> {
    const request = this.previewRequest();
    if (request === null) return;
    const key = JSON.stringify(request);
    if (key === this.previewKey && this.previewState() !== 'failed') return;
    this.previewKey = key;
    const keep = quiet && this.preview() !== null && this.previewState() === 'ready';
    if (keep) this.rereading.set(true);
    else this.previewState.set('loading');
    try {
      const preview = await this.answersApi.preview(request);
      if (this.destroyRef.destroyed || this.previewKey !== key) return;
      this.preview.set(preview);
      this.previewState.set('ready');
      if (!keep) this.riseReveal();
    } catch {
      if (!this.destroyRef.destroyed && this.previewKey === key) this.previewState.set('failed');
    } finally {
      if (this.previewKey === key) this.rereading.set(false);
    }
  }

  /** The preview's request: the answers, the free starter once asked for by its listing, and today once asked for. */
  private previewRequest(): FirstRunPreviewRequest | null {
    const request = toPreviewRequest(this.draft(), this.placeNeeded());
    const run = this.run();
    if (request === null || run === null) return null;
    const listingId = this.besideListing();
    return {
      ...request,
      ...(listingId !== null ? { listingId } : {}),
      ...(this.startToday() ? { startsOn: run.today } : {}),
    };
  }

  /** A changed answer reads a new reveal: the start day and the starter beside a paid pick are asked for afresh. */
  private forgetRevealChoices(): void {
    this.startToday.set(false);
    this.laterDay.set(null);
    this.besideListing.set(null);
  }

  private endBody(way: EndWay): Omit<EndFirstRunRequest, 'version' | 'idempotencyKey'> | null {
    if (way === 'nothing') return { answers: null, starterListingId: null, startsOn: null };
    const draft = this.draft();
    const request = toPreviewRequest(draft, this.placeNeeded());
    if (request === null) return null;
    const answers = {
      experience: request.experience,
      place: request.place,
      days: request.days,
      goal: request.goal,
    };
    if (way === 'answers' || way === 'programs' || way === 'try') {
      return { answers, starterListingId: null, startsOn: null };
    }
    const reveal = this.reveal();
    // The first run never starts a paid program.
    if (reveal === null || reveal.paid) return null;
    return {
      answers,
      starterListingId: reveal.program.listingId,
      startsOn: reveal.week.startsOn,
    };
  }

  /** A refused end keeps every answer and says why under its button. */
  private async refused(error: unknown, way: EndWay): Promise<void> {
    const lost = $localize`Your week couldn’t be saved. Try again.`;
    const fallback = way === 'nothing' ? $localize`This couldn’t be saved. Try again.` : lost;
    if (!(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500) {
      this.problem.set({ text: fallback, openToday: false });
      return;
    }
    if (error.status === 404) {
      this.visit.stayOnToday(this.auth.user()?.id);
      await this.leave();
      return;
    }
    const message = apiErrorMessage(error, fallback);
    switch (error.status === 409 ? endRefusalKind(codeOf(error)) : 'other') {
      case 'start-day':
      case 'not-offered':
        // The week on offer changed (a day passed, the shelf changed): the reveal is read again.
        this.problem.set({ text: message, openToday: false });
        await this.readPreview();
        return;
      case 'closed':
        this.problem.set({ text: message, openToday: true });
        return;
      case 'key':
        // The key was spent on another run of the questions: the next press makes a new one.
        this.keys.complete();
        this.problem.set({ text: message, openToday: true });
        return;
      case 'conflict':
        this.problem.set({ text: message, openToday: false });
        return;
      default:
        this.problem.set({
          text:
            error.status === 400
              ? message
              : way === 'week'
                ? followRefusal(error).message
                : message,
          openToday: false,
        });
    }
  }

  // ---------- motion ----------

  /** Day A's moves rise under the bar once the place is picked. */
  private riseMoves(): void {
    afterNextRender(
      () => {
        const line = this.host.nativeElement.querySelector('[data-moves]');
        if (line) this.motion.rise([line]);
      },
      { injector: this.injector },
    );
  }

  /** The reveal's card and its first day rise in, one after the other. */
  private riseReveal(): void {
    afterNextRender(
      () =>
        this.motion.rise(
          this.host.nativeElement.querySelectorAll('[data-week-card], [data-day-open]'),
        ),
      { injector: this.injector },
    );
  }
}

/** The server's code on a refusal, or null. */
function codeOf(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const code = (error.error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}
