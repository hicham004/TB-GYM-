import type {
  DayOfWeek,
  HouseProgramLaterWeeksAnswer,
  HouseProgramPageView,
  HouseSessionWorkoutView,
} from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { addsToFree, openAskOf, type HousePlans } from '../account/house-plans.models';
import { weekdayName } from '../first-run/first-run.models';
import { type Weekday, weekdayOf } from '../../ui/week-bar';
import {
  equipmentLine,
  freeStartDaysLine,
  leftOpenCancelledWords,
  leftOpenPausedWords,
  priceLine,
  programDay,
  proOfferOnSale,
  refusalWords,
  runKey,
  startByLine,
  startOffered,
  toHousePrograms,
  tryName,
  tryWords,
  type HouseProgram,
  type HouseProgramFinished,
  type HouseProgramPass,
  type HouseProgramRunning,
} from './house-programs.models';
import {
  sharedCouldLift,
  sharedCouldLiftLine,
  toMove,
  triedAlreadyLine,
  type HouseSessionMove,
} from './house-session.models';
import { setsExplained } from './session-guide.models';

/**
 * A program's page as a self-directed trainee of the house reads it before starting or paying (TRN-046, trainee fix
 * plan CX20b7, on CX20a5's read, TRN-043): the shelf's own item for it, week 1 in full with each move as the page before
 * a session reads it, one sentence on the later weeks by the server's `HouseProgramLaterWeeks` rule, the words the house
 * wrote for trainees, the week on the bar where it can be drawn truly, and six questions whose answers say only what a
 * rule already keeps (the lead's call L221). Since CX20b8 the price block and the foot by state, and the try of Day A
 * (Q7 (a)). Pure functions of the server's reads: every day, price and verdict is the server's, and nothing here
 * decides what may start or be tried.
 */

/** One session of week 1, open on the page: its name, its note, the shared "could lift" line and its moves. */
export interface HouseProgramPageDay {
  readonly key: string;
  readonly sessionId: string;
  readonly name: string;
  readonly note: string | null;
  /** "Pick weights you could lift about 12 times." when its moves share one number; else each move says its own. */
  readonly lede: string | null;
  readonly moves: readonly HouseSessionMove[];
  /** The first move in use's guide, whose sets the page explains once (L224). */
  readonly firstSets: string | null;
}

/** The caller's try of Day A (CX20a5's `HouseProgramTryView`), drawn by `pageTry` (CX20b8). */
export interface HouseProgramTry {
  readonly sessionId: string;
  readonly name: string;
  readonly triedOn: string | null;
  readonly workout: HouseSessionWorkoutView | null;
}

/** What `GET /api/training/me/house-programs/{listingId}` says while Training is open. */
export interface HouseProgramPage {
  readonly today: string;
  readonly weekStartsOn: DayOfWeek | null;
  readonly pass: HouseProgramPass | null;
  readonly running: HouseProgramRunning | null;
  readonly finished: HouseProgramFinished | null;
  readonly startDaysOfferId: string | null;
  /** The shelf's own item for this listing, field for field (TRN-043). */
  readonly program: HouseProgram;
  readonly days: readonly HouseProgramPageDay[];
  /** Null for a program of one week, or from a server that sends none. */
  readonly laterWeeks: HouseProgramLaterWeeksAnswer | null;
  readonly tryDay: HouseProgramTry | null;
}

/**
 * The page's read in the page's terms; null while Training is closed (`isAllowed` false), which the page says in the
 * trainee's words alone, or when the read names no program.
 */
export function toHouseProgramPage(
  view: HouseProgramPageView,
  locale: string,
): HouseProgramPage | null {
  if (!view.isAllowed || view.program === null || view.today === null) return null;
  // The shelf's own mapping, so the page's program, plan and running program read as the shelf's do.
  const read = toHousePrograms({
    today: view.today,
    pass: view.pass,
    running: view.running,
    finished: view.finished,
    startDaysOfferId: view.startDaysOfferId,
    programs: [view.program],
  });
  return {
    today: read.today,
    weekStartsOn: view.weekStartsOn,
    pass: read.pass,
    running: read.running,
    finished: read.finished,
    startDaysOfferId: read.startDaysOfferId,
    program: read.programs[0],
    days: view.weekOne.map((session, index) => {
      const shared = sharedCouldLift(session.exercises);
      const first = session.exercises.find((exercise) => exercise.inUse);
      return {
        key: `${index}:${session.sessionId}`,
        sessionId: session.sessionId,
        name: session.name,
        note: session.note?.trim() || null,
        lede: sharedCouldLiftLine(session.exercises),
        moves: session.exercises.map((exercise, place) => toMove(exercise, place, shared, locale)),
        firstSets: first ? setsExplained(first.guide) : null,
      };
    }),
    laterWeeks: view.laterWeeks ?? null,
    tryDay: view.tryDay
      ? {
          sessionId: view.tryDay.sessionId,
          name: view.tryDay.name,
          triedOn: view.tryDay.triedOn,
          workout: view.tryDay.workout,
        }
      : null,
  };
}

/** "3 × 5: lift it 5 times, rest, then do that twice more.", for the first move in use of the first day (L224). */
export function weekSetsLine(days: readonly HouseProgramPageDay[]): string | null {
  return days[0]?.firstSets ?? null;
}

/** The later weeks' heading and one sentence (L223). */
export interface LaterWeeksLine {
  readonly heading: string;
  readonly sentence: string;
}

/**
 * For a program longer than a week (the lead's call L223): "Weeks 2 to {n}" ("Week 2" for two weeks) and one sentence by
 * the server's `HouseProgramLaterWeeks` 1.0: `SameLiftsHeavier`, "The same lifts, a little heavier each week.";
 * `SameLifts`, "The same lifts."; `Changes` or none, "They are on Training once you start it." Null for one week.
 */
export function laterWeeksLine(
  weeks: number,
  answer: HouseProgramLaterWeeksAnswer | null,
): LaterWeeksLine | null {
  if (!(weeks > 1)) return null;
  const heading = weeks === 2 ? $localize`Week 2` : $localize`Weeks 2 to ${weeks}:weeks:`;
  switch (answer) {
    case 'SameLiftsHeavier':
      return { heading, sentence: $localize`The same lifts, a little heavier each week.` };
    case 'SameLifts':
      return { heading, sentence: $localize`The same lifts.` };
    default:
      return { heading, sentence: $localize`They are on Training once you start it.` };
  }
}

/** The week as the kit's bar draws it: each session's letter on its weekday, and its caption. */
export interface PageWeekBar {
  /** A, B… by place, on the weekday its date falls on. */
  readonly sessions: Partial<Record<Weekday, string>>;
  /** The weekdays that hold a session, circled. */
  readonly chosen: readonly Weekday[];
  /** A pair of plates a session. */
  readonly planned: number;
  readonly caption: string;
  /** What a screen reader hears in place of the drawing: "Saturday: Day A", in the sessions' order. */
  readonly spoken: readonly string[];
}

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T12:00:00Z`) / DAY_MS);

/**
 * Week 1 on the bar as a start today would place it (the lead's call L225, CX20a6's `firstWeekDays`): each session's
 * letter, A, B by place, on the weekday the read gives it, captioned "Your days." where the program follows the
 * trainee's own days and "Its days if you start today." where not. Null where it could not be drawn truly: no days in
 * the read, not one day a session, two sessions on one weekday, dates that run past seven days, or the reader running
 * this program now, whose real days are on Training.
 */
export function pageWeekBar(
  program: Pick<HouseProgram, 'listingId' | 'firstWeekDays' | 'followsOwnDays'>,
  days: readonly Pick<HouseProgramPageDay, 'name'>[],
  running: Pick<HouseProgramRunning, 'listingId'> | null,
  locale: string,
): PageWeekBar | null {
  if (running !== null && running.listingId === program.listingId) return null;
  const dates = program.firstWeekDays;
  if (dates.length === 0 || dates.length !== days.length || dates.length > 7) return null;
  const weekdays = dates.map(weekdayOf);
  if (new Set(weekdays).size !== weekdays.length) return null;
  const numbers = dates.map(dayNumber);
  if (Math.max(...numbers) - Math.min(...numbers) >= 7) return null;
  const sessions: Partial<Record<Weekday, string>> = {};
  weekdays.forEach((day, index) => (sessions[day] = String.fromCharCode(65 + index)));
  return {
    sessions,
    chosen: weekdays,
    planned: dates.length,
    caption: program.followsOwnDays
      ? $localize`Your days.`
      : $localize`Its days if you start today.`,
    spoken: weekdays.map(
      (day, index) =>
        $localize`:A weekday and the session a start today puts on it:${weekdayName(day, locale)}:day:: ${days[index].name}:session:`,
    ),
  };
}

/** The heading over the words the house wrote (the lead's call L222): "From {Coach}", or with no coach named one. */
export function fromCoachHeading(coach: string | null): string {
  return coach ? $localize`From ${coach}:coach:` : $localize`About this program`;
}

/** One of the six questions, a closed fold: its title and its answer's sentences. */
export interface PageQuestion {
  readonly key: 'miss' | 'stop' | 'new' | 'heavy' | 'home' | 'after';
  readonly title: string;
  readonly answer: readonly string[];
}

/** What the six answers are worked out from: the page's program, and the shelf's read beside it, null while unread. */
export interface QuestionFacts {
  readonly program: Pick<
    HouseProgram,
    'listingId' | 'startsHere' | 'maxes' | 'place' | 'equipment' | 'runName' | 'runPosition'
  >;
  readonly shelf:
    | readonly Pick<
        HouseProgram,
        'listingId' | 'name' | 'startsHere' | 'place' | 'runName' | 'runPosition'
      >[]
    | null;
}

/**
 * The start-here program the third answer names (L229): one on the shelf that is not this one, at this program's place
 * where the shelf has one there, else the first; null with none, on a start-here program, or the shelf unread.
 */
export function starterToName(facts: QuestionFacts): string | null {
  if (facts.program.startsHere || facts.shelf === null) return null;
  const starters = facts.shelf.filter(
    (other) => other.startsHere && other.listingId !== facts.program.listingId,
  );
  const here = starters.find(
    (other) => other.place !== null && other.place === facts.program.place,
  );
  return (here ?? starters[0])?.name ?? null;
}

/** The run's next block on the shelf, for the last answer; null with none, or the shelf unread. */
export function nextBlock(
  facts: QuestionFacts,
): { readonly name: string; readonly position: number; readonly run: string } | null {
  const { program, shelf } = facts;
  const key = runKey(program.runName);
  const position = program.runPosition;
  if (shelf === null || key === null || position === null) return null;
  const next = shelf.find(
    (other) =>
      other.listingId !== program.listingId &&
      runKey(other.runName) === key &&
      other.runPosition === position + 1,
  );
  return next ? { name: next.name, position: position + 1, run: program.runName ?? '' } : null;
}

/**
 * The six questions in the coachless plan's order, each answer saying only what a rule already keeps (the lead's call
 * L221; the third's title is L229's). "Can I do it at home?" is left out with no place and no equipment to name.
 */
export function pageQuestions(facts: QuestionFacts): PageQuestion[] {
  const program = facts.program;
  const paid = !program.startsHere;
  const questions: PageQuestion[] = [
    {
      key: 'miss',
      title: $localize`What if I miss a day?`,
      answer: [
        paid
          ? $localize`Nothing locks. A session you missed stays on Training with “Do it now” until the program’s last day. The program still ends on the day it was set to end.`
          : $localize`Nothing locks. A session you miss stays on Today, and you can move it to another day.`,
      ],
    },
    {
      key: 'stop',
      title: $localize`Can I stop?`,
      answer: [
        paid
          ? $localize`Yes. “Stop this program” is on Programs. Its sessions close that day and can’t be reopened, and everything you logged stays in your history. You can then start another program, or this one again from week 1, if it still fits the days left on your plan.`
          : $localize`Yes, from its card on Programs. Your workouts from it stay in your history, and you can start it again from week 1.`,
      ],
    },
  ];

  const starter = starterToName(facts);
  questions.push({
    key: 'new',
    title: $localize`I’ve never done these lifts`,
    answer: [
      $localize`Week 1 above shows each move. Its name opens its demo and “How to do it” gives its steps, wherever TB Gym has them.`,
      ...(starter === null
        ? []
        : [$localize`If lifting is new to you, start with ${starter}:program:: it is free.`]),
    ],
  });

  questions.push({
    key: 'heavy',
    title: $localize`What if it’s too heavy?`,
    answer: [
      ...(program.maxes.length > 0
        ? [
            $localize`Its weights are worked out from the max you type, so type a little less if you aren’t sure.`,
          ]
        : []),
      $localize`You log the weight you lifted, whatever the target says. If a set feels too heavy, go lighter.`,
    ],
  });

  const place =
    program.place === 'Home'
      ? $localize`Yes, it is written for home.`
      : program.place === 'Gym'
        ? $localize`It is written for a gym.`
        : null;
  const needs = equipmentLine(program);
  if (place !== null || needs !== null) {
    questions.push({
      key: 'home',
      title: $localize`Can I do it at home?`,
      answer: [place, needs].filter((line): line is string => line !== null),
    });
  }

  const next = nextBlock(facts);
  questions.push({
    key: 'after',
    title: $localize`What comes after?`,
    answer: next
      ? [
          $localize`${next.name}:next:, block ${next.position}:block: of ${next.run}:run:. It opens once this block has run to its last day.`,
        ]
      : [
          $localize`You can run it again from week 1, or choose another program on Programs.`,
          ...(paid ? [$localize`Like every start, it has to fit inside your plan.`] : []),
        ],
  });
  return questions;
}

// ---------- the price block, the foot and the try (CX20b8) ----------

/**
 * The block after the six questions (CX20b8; the coachless plan's 3.5 "the price block"): on Free what Pro adds, in
 * Membership's words (the lead's call L231), the shelf's price line and the days the Pro option on sale leaves to start
 * it, naming no seller (L230); unread, the price line alone. Under a Pro plan "Pro until {day}" and the day to start it
 * by; on Max with no Pro plan, why nothing is offered. A start-here program has none, but on Max.
 */
export type PlanBlock =
  | {
      readonly kind: 'free';
      readonly heading: string;
      readonly adds: string | null;
      readonly price: string;
      readonly days: string | null;
    }
  | { readonly kind: 'pro'; readonly heading: string; readonly startBy: string | null }
  | { readonly kind: 'max'; readonly waiting: boolean };

/** Max coaching them with no Pro plan (`coachedOnMax`), and whether they wait for a coach; null otherwise. */
export interface MaxReader {
  readonly waiting: boolean;
}

export function planBlock(
  page: Pick<HouseProgramPage, 'today' | 'pass' | 'running' | 'program' | 'startDaysOfferId'>,
  plans: HousePlans | null,
  max: MaxReader | null,
  locale: string,
): PlanBlock | null {
  if (max !== null) return { kind: 'max', waiting: max.waiting };
  const program = page.program;
  if (program.startsHere) return null;
  const pro = houseTierName('ProPlus');
  if (page.pass !== null) {
    return {
      kind: 'pro',
      heading: $localize`${pro}:tier: until ${programDay(page.pass.lastDay, page.today, locale)}:day:`,
      startBy: startByLine(program, page, locale),
    };
  }
  const price = priceLine(plans, locale).text;
  if (plans === null) return { kind: 'free', heading: pro, adds: null, price, days: null };
  return {
    kind: 'free',
    heading: pro,
    adds: addsToFree('ProPlus'),
    price,
    days: freeStartDaysLine(program, page.startDaysOfferId, plans),
  };
}

/**
 * The try on the page (Q7 (a); the lead's calls L233 and L239), from CX20a5's `tryDay`: "Try {session} free" to the
 * page before that session while none is held; "You started {session} on {day}." with "Carry on" there while its
 * workout runs; "You tried {session} on {day}." with "Open workout" once it is finished; and the session page's own
 * sentence for a try held with no workout of it in the record. The day is `triedOn`.
 */
export type PageTry =
  | {
      readonly kind: 'offer';
      readonly sessionId: string;
      readonly label: string;
      readonly name: string;
    }
  | { readonly kind: 'in-progress'; readonly sessionId: string; readonly line: string }
  | { readonly kind: 'done'; readonly workoutId: string; readonly line: string }
  | { readonly kind: 'used'; readonly line: string };

export function pageTry(
  tried: HouseProgramTry | null,
  program: string,
  today: string,
  locale: string,
): PageTry | null {
  if (tried === null) return null;
  if (tried.triedOn === null) {
    return {
      kind: 'offer',
      sessionId: tried.sessionId,
      label: tryWords(tried.name),
      name: tryName(tried.name, program),
    };
  }
  const day = programDay(tried.triedOn, today, locale);
  switch (tried.workout?.status) {
    case 'InProgress':
      return {
        kind: 'in-progress',
        sessionId: tried.sessionId,
        line: $localize`You started ${tried.name}:session: on ${day}:day:.`,
      };
    case 'Completed':
      return {
        kind: 'done',
        workoutId: tried.workout.workoutExecutionId,
        line: $localize`You tried ${tried.name}:session: on ${day}:day:.`,
      };
    default:
      return { kind: 'used', line: triedAlreadyLine(tried.name, program) };
  }
}

/**
 * What the foot says about paying on Free: "Get Pro to start" while asks are open and none waits (filled); "Paying
 * opens soon" while asks are closed (L232); an ask already waiting, with Membership; or nothing, with the plans unread
 * or no Pro option on sale, which the block's price line says.
 */
export type FreePay =
  | { readonly kind: 'get-pro' }
  | { readonly kind: 'soon' }
  | { readonly kind: 'asked'; readonly plan: string }
  | { readonly kind: 'none' };

export function freePay(plans: HousePlans | null): FreePay {
  if (plans === null) return { kind: 'none' };
  const asked = openAskOf(plans.asks);
  if (asked !== null) return { kind: 'asked', plan: houseTierName(asked.tier) };
  if (proOfferOnSale(plans.plans) === null) return { kind: 'none' };
  return plans.asksOpen ? { kind: 'get-pro' } : { kind: 'soon' };
}

/**
 * The foot (CX20b8), at most one filled control:
 * - none on Max with no Pro plan (default 20);
 * - `left-open`: this program's plan stopped with a workout of it open (CX20b4's sentence), "Finish that workout";
 * - `starter`: a start-here program, "Start it on Programs" (L235);
 * - `free`: what paying allows, and the try, filled while nothing else is (`tryFilled`);
 * - `running`: this program runs, "{program} runs until {day}." with "Open Training";
 * - `start`: "Start this program" where it can start, or only a max is missing (E25); the start sheet takes it;
 * - `refused`: any other refusal in the card's own words, with no button; a finished program holding its days, a
 *   program stopped or finished before, say what their state gives, nothing of an earlier run (L234).
 */
export type PageFoot =
  | {
      readonly kind: 'left-open';
      readonly sentence: string;
      readonly sessionId: string;
    }
  | { readonly kind: 'starter' }
  | {
      readonly kind: 'free';
      readonly pay: FreePay;
      readonly tried: PageTry | null;
      /** The try is the foot's filled control: paying is not open, or nothing about it is known. */
      readonly tryFilled: boolean;
    }
  | { readonly kind: 'running'; readonly name: string; readonly until: string }
  | { readonly kind: 'start' }
  | { readonly kind: 'refused'; readonly sentence: string };

export interface FootFacts {
  readonly page: Pick<
    HouseProgramPage,
    'today' | 'pass' | 'running' | 'finished' | 'program' | 'tryDay'
  >;
  readonly plans: HousePlans | null;
  readonly max: MaxReader | null;
  /** The shelf's programs, which a block's refusal names; the page's own program while the shelf is unread. */
  readonly programs: readonly HouseProgram[];
}

export function pageFoot(facts: FootFacts, locale: string): PageFoot | null {
  const { page, plans, max } = facts;
  const program = page.program;
  const mine = page.running?.listingId === program.listingId ? page.running : null;
  // On Max no foot at all (default 20): Max's line stands in the block's place.
  if (max !== null) return null;
  // Said on Free and on Pro, as the shelf's plan card says it (TRN-040).
  if (mine?.planEnded && mine.openWorkoutSessionId) {
    return {
      kind: 'left-open',
      sentence: mine.planCancelled
        ? leftOpenCancelledWords(mine.name)
        : leftOpenPausedWords(mine.name),
      sessionId: mine.openWorkoutSessionId,
    };
  }
  if (program.startsHere) return { kind: 'starter' };
  if (page.pass === null) {
    const pay = freePay(plans);
    const tried = pageTry(page.tryDay, program.name, page.today, locale);
    if (pay.kind === 'none' && tried === null) return null;
    return { kind: 'free', pay, tried, tryFilled: pay.kind === 'soon' || pay.kind === 'none' };
  }
  if (mine !== null) {
    return {
      kind: 'running',
      name: mine.name,
      until: programDay(mine.lastDay, page.today, locale),
    };
  }
  if (startOffered(program)) return { kind: 'start' };
  const sentence =
    program.refusal === null
      ? null
      : refusalWords(program.refusal, program, {
          today: page.today,
          locale,
          pass: page.pass,
          running: page.running,
          finished: page.finished,
          programs: facts.programs,
        });
  return sentence === null ? null : { kind: 'refused', sentence };
}

/**
 * "You finished it on {day}." over the foot of a program run before (the trainee fix plan's CX22c, the lead's call L294),
 * the day of the last run's last finished workout (CX22a's `lastRun`), on Free too; null with no run that reached its
 * end, and while this program runs or still holds its days, whose own words say it.
 */
export function ranBeforeLine(
  page: Pick<HouseProgramPage, 'today' | 'running' | 'finished' | 'program'>,
  locale: string,
): string | null {
  const run = page.program.lastRun;
  if (run === null) return null;
  if (page.running !== null && page.running.listingId === page.program.listingId) return null;
  if (page.finished?.programId === run.programId) return null;
  const day = programDay(run.lastWorkoutOn, page.today, locale);
  return $localize`You finished it on ${day}:day:.`;
}
