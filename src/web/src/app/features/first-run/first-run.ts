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
} from '@angular/router';
import { firstValueFrom, map } from 'rxjs';
import { apiErrorMessage } from '../../core/api/api-error';
import type { DayOfWeek, TraineeAnswers } from '../../core/api/api.models';
import type { EndFirstRunRequest } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import type { HouseCoach } from '../../core/house/house-coach';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { Motion } from '../../core/motion/motion';
import { Button } from '../../ui/button';
import { UiDisclosure, UiDisclosureContent } from '../../ui/disclosure';
import { Icon } from '../../ui/icon';
import { WeekBar, weekDays } from '../../ui/week-bar';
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
import { HouseCoachCard } from '../house/house-coach-card';
import { HouseProgramsApi } from '../training/house-programs-api';
import { daysAWeek, factsLine, type HouseProgram } from '../training/house-programs.models';
import { followRefusal } from '../training/starter.models';
import { IntentIdempotencyKey } from '../training/training-assignment-state';
import { FirstRunDay } from './first-run-day';
import { HANDED_OVER, FirstRunVisit } from './first-run-visit';
import {
  byLine,
  counterWords,
  dayHeading,
  daysFitOf,
  daysLine,
  endRefusalKind,
  followWords,
  goalLine,
  listingOf,
  movesLine,
  plannedPairs,
  pointedTo,
  questionsOf,
  startLine,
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

/** How an end is sent: with nothing, with the answers alone, or with the answers and the starter. */
type EndWay = 'nothing' | 'answers' | 'week';

/** The reveal as drawn: the program shown, its week and why, from the preview read. */
interface Reveal {
  readonly program: FirstRunProgram;
  readonly week: NonNullable<FirstRunPreview['week']>;
  readonly why: string;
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
    HouseCoachCard,
    Icon,
    NgTemplateOutlet,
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
  private readonly coaches = inject(HouseCoachStore);
  private readonly self = inject(ClientSelfStore);
  private readonly visit = inject(FirstRunVisit);
  private readonly auth = inject(AuthStore);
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
  /** One key a payload for the page's life: a retry of the same end sends it again. */
  private readonly keys = new IntentIdempotencyKey(() => crypto.randomUUID());
  /** An answer was given in this visit of the page: a later step opened without one starts at the first screen. */
  private touched = false;
  /** The run is ending or the page is leaving: the steps the walk back passes are not drawn. */
  private leaving = false;
  private previewKey: string | null = null;

  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly run = signal<FirstRun | null>(null);
  /** The programs read (TRN-034), for the facts line and Day A's moves; null when it could not be read. */
  private readonly programs = signal<readonly HouseProgram[] | null>(null);
  protected readonly coach = signal<HouseCoach | null>(null);
  protected readonly draft = signal<TraineeAnswers>(NO_ANSWERS);
  protected readonly step = signal<FirstRunStep>('way');
  protected readonly preview = signal<FirstRunPreview | null>(null);
  protected readonly previewState = signal<'idle' | 'loading' | 'ready' | 'failed'>('idle');
  protected readonly ending = signal<EndWay | null>(null);
  protected readonly problem = signal<EndProblem | null>(null);

  private readonly stepParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('step'))),
    { initialValue: this.route.snapshot.queryParamMap.get('step') },
  );

  protected readonly loadingLabel = $localize`Loading your first week…`;
  protected readonly daysName = $localize`Your days`;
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
    return { program, week, why: whyLine(reason, fit, programDays) };
  });
  protected readonly facts = computed(() => {
    const listing = listingOf(this.programs(), this.reveal()?.program.listingId);
    return listing ? factsLine(listing) : null;
  });
  protected readonly by = computed(() => byLine(this.coachName()));
  protected readonly wrote = computed(() => wroteLine(this.coachName()));
  protected readonly goal = computed(() => goalLine(this.draft().goal));
  protected readonly starts = computed(() => {
    const reveal = this.reveal();
    const run = this.run();
    return reveal && run ? startLine(reveal.week.startsOn, run.today, this.locale) : '';
  });
  protected readonly letters = computed(() => weekLetters(this.reveal()?.week.sessions ?? []));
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
      const [run, programs, coach] = await Promise.all([
        this.answersApi.firstRun(),
        firstValueFrom(this.programsApi.programs()).catch(() => null),
        this.coaches.read().catch(() => null),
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
    if (question === 'place') this.riseMoves();
    void this.go(this.after(question));
  }

  protected pickDays(days: readonly DayOfWeek[]): void {
    this.touched = true;
    this.draft.update((draft) => ({ ...draft, days: [...days] }));
  }

  /** "Next" on the days, once two are picked. */
  protected next(): void {
    if (!this.enoughDays()) return;
    void this.go('goal');
  }

  /** "← Back" on a question: the phone's own Back, so the entries stay as they were made. */
  protected back(): void {
    if (this.depth() > 0) this.location.back();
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
          await this.leave();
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
   * Leaves the first run for Today (item 7): back through the page's own entries to its first, which Today then
   * replaces, so Back from Today leaves to what came before the first run, never to a question.
   */
  private async leave(): Promise<void> {
    this.leaving = true;
    const behind = this.depth();
    if (behind > 0) await this.walkBack(behind);
    await this.router.navigateByUrl('/', { replaceUrl: true }).catch(() => false);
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
   * The reveal from the preview read (CX13a), at once. A pick that needs Pro is read again for the free starter the
   * preview offers beside it, since the first run never starts a paid program (its own card is CX13c2's).
   */
  private async loadPreview(): Promise<void> {
    const request = toPreviewRequest(this.draft(), this.placeNeeded());
    if (request === null) return;
    const key = JSON.stringify(request);
    if (key === this.previewKey && this.previewState() !== 'failed') return;
    this.previewKey = key;
    this.previewState.set('loading');
    try {
      let preview = await this.answersApi.preview(request);
      if (preview.pick && !preview.pick.startsHere && preview.freeStarter) {
        preview = await this.answersApi.preview({
          ...request,
          listingId: preview.freeStarter.listingId,
        });
      }
      if (this.destroyRef.destroyed || this.previewKey !== key) return;
      this.preview.set(preview);
      this.previewState.set('ready');
      this.riseReveal();
    } catch {
      if (!this.destroyRef.destroyed && this.previewKey === key) this.previewState.set('failed');
    }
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
    if (way === 'answers') return { answers, starterListingId: null, startsOn: null };
    const reveal = this.reveal();
    if (reveal === null) return null;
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
