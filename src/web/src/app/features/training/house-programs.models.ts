import { formatDate, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import { houseTierName } from '../../core/i18n/house-tier-names';
import type {
  HouseProgramEquipment,
  HouseProgramLaterWeeksAnswer,
  HouseProgramLevel,
  HouseProgramMaxSource,
  HouseProgramPlace,
  HouseProgramMaxView,
  HouseProgramRunningView,
  HouseProgramSampleExerciseView,
  HouseProgramSampleSessionView,
  HouseProgramStartedView,
  HouseProgramsView,
  HouseProgramView,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { openAskOf, type HouseOffer, type HousePlans } from '../account/house-plans.models';
import { FEWEST_DAYS } from '../answers/answers.models';
import { duration, price } from '../commercial/products.models';
import { ownTrainingClosedWords } from './own-workout.models';
import { repsText } from './session-guide.models';
import { addDays, unitLabel } from './training-program.models';

/**
 * TB Gym's programs as a self-directed trainee of the house reads them (notes plan N9c4, TRN-034; trainee fix
 * plans CX16b and CX19b): what each promises, how long it runs, on how many days and for how long a session,
 * whom it is for, what it needs, a sample week, the maxes it works its weights out from, and whether it can
 * start now, or on Free what Pro costs; the programs to start here stand first. Pure
 * functions of the server's answer, so every line has a fixed test. The server decides what may start and
 * why not (N9c3); this only says it, in the house's words. Every day comes from the server, never the
 * browser's clock: `today` is the house's day.
 */

/** The trainee's max one lift of a program reads, in the program's unit; none until they type one. */
export interface HouseProgramMax {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly unit: TrainingLoadUnit;
  readonly value: number | null;
  readonly from: HouseProgramMaxSource | null;
  readonly on: string | null;
  /**
   * The max the program's last run used for this lift (CX22a's `lastRunValue`, TRN-051), in the program's unit; null
   * with no last run, for a lift that run did not read, or from an older server.
   */
  readonly lastRunValue: number | null;
}

/**
 * The trainee's newest run of a program that reached its end (CX22a's `lastRun`, TRN-051, the lead's call L280): a start
 * finished in TRN-030's sense with a workout done. A stopped or cancelled start, and one nothing was done in, is none.
 */
export interface HouseProgramLastRun {
  readonly programId: string;
  readonly startDate: string;
  /** The house day of its last finished workout. */
  readonly lastWorkoutOn: string;
}

export interface HouseSampleExercise {
  readonly exerciseId: string;
  readonly name: string;
  readonly isMainLift: boolean;
  readonly sets: number;
  readonly repetitionsMinimum: number | null;
  readonly repetitionsMaximum: number | null;
}

export interface HouseSampleSession {
  /** The session's id, which a try's link names (CX20b8). */
  readonly sessionId: string;
  readonly name: string;
  /** Days after the week's first: 0 is its first day. */
  readonly dayOffset: number;
  readonly exercises: readonly HouseSampleExercise[];
}

/** One program TB Gym offers, as the trainee may start it. "Started n times" is the staff's alone. */
export interface HouseProgram {
  readonly listingId: string;
  readonly templateId: string;
  /** The version read, sent back on Start so a program changed since is refused, never started blind. */
  readonly templateVersionId: string;
  readonly name: string;
  readonly description: string | null;
  readonly suits: string;
  /** One line under the name (CX19), or null. */
  readonly promise: string | null;
  readonly minutesPerSession: number | null;
  readonly level: HouseProgramLevel | null;
  readonly place: HouseProgramPlace | null;
  /** The program someone new starts with at its place; false while its newest version needs a max. */
  readonly startsHere: boolean;
  readonly runName: string | null;
  readonly runPosition: number | null;
  readonly weeks: number;
  readonly loadUnit: TrainingLoadUnit;
  readonly sampleWeek: readonly HouseSampleSession[];
  readonly maxes: readonly HouseProgramMax[];
  /** Each kind of equipment its exercises use, once, in the library's order (CX16a). */
  readonly equipment: readonly HouseProgramEquipment[];
  readonly canStart: boolean;
  readonly refusal: string | null;
  /** The first day it can start, when that is a known day: inclusive. */
  readonly opensOn: string | null;
  /** The last day it can start inside the pass: inclusive. */
  readonly lastStartDay: string | null;
  /**
   * The house's dates week 1's sessions fall on if it started today, in the sessions' order (`HouseProgramDays` 1.0,
   * TRN-044, CX20a6); none when the read sends none.
   */
  readonly firstWeekDays: readonly string[];
  /** Whether those dates are the trainee's own chosen weekdays. */
  readonly followsOwnDays: boolean;
  /** The sessions of its busiest week, the fewest weekdays it follows; null when the read sends none. */
  readonly daysNeeded: number | null;
  /**
   * How many days the Pro option the read names (`startDaysOfferId`) leaves to start it, 0 when the block is longer
   * than that option (SUB-022, CX20a1); null with none on sale, for the starter, or from an older server.
   */
  readonly startDays: number | null;
  /** The trainee's run of it that reached its end, the newest (CX22a); null with none or from an older server. */
  readonly lastRun: HouseProgramLastRun | null;
  /**
   * What its later weeks hold, the page's own answer (`HouseProgramLaterWeeks` 1.0, TRN-043, CX47a): the first run's
   * reveal says "heavier" only on `SameLiftsHeavier` (CX47b). Null for a one-week program or from an older server.
   */
  readonly laterWeeks: HouseProgramLaterWeeksAnswer | null;
}

export interface HouseProgramPass {
  readonly enrollmentId: string;
  readonly name: string;
  readonly startDate: string;
  readonly endDateExclusive: string;
  /** The pass's last day: the day before its exclusive end. */
  readonly lastDay: string;
}

export interface HouseProgramRunning {
  readonly programId: string;
  readonly name: string;
  readonly startDate: string;
  readonly endDateExclusive: string;
  readonly lastDay: string;
  /** Its own plan does not grant Training today, a paused one included (TRN-040, CX20a2). */
  readonly planEnded: boolean;
  /** That plan was cancelled, so finishing the workout left open lets another program start. */
  readonly planCancelled: boolean;
  /** The session of its oldest workout in progress, whether its plan grants or not; null with none. */
  readonly openWorkoutSessionId: string | null;
  /** The program on the list it was started from (CX20a3); null for a coach's program on Max. */
  readonly listingId: string | null;
  /** The version Stop sends (TRN-041). */
  readonly version: number;
}

/** A program whose every session is done, which still holds its days until its end (TRN-013, CX20a1's E5). */
export interface HouseProgramFinished {
  readonly programId: string;
  readonly name: string;
  readonly endDateExclusive: string;
  /** Its last day held: the day before its exclusive end. */
  readonly lastDay: string;
}

/** What `GET /api/training/me/house-programs` says. */
export interface HousePrograms {
  readonly today: string;
  readonly pass: HouseProgramPass | null;
  readonly running: HouseProgramRunning | null;
  /** Sent only with no program running (CX20a1's E5). */
  readonly finished: HouseProgramFinished | null;
  /** The Pro option each card's `startDays` is counted against: the shortest on sale (SUB-022); null with none. */
  readonly startDaysOfferId: string | null;
  /**
   * In the server's order (TRN-034, CX19a), which the page never sorts: the programs to start here first, a
   * gym's before home's; then by the staff's order, a run whole at its first block's; then the rest, those that
   * need no max first. A run's later blocks always follow their first block.
   */
  readonly programs: readonly HouseProgram[];
}

export interface HouseProgramStarted {
  readonly programId: string;
  readonly listingId: string;
  readonly name: string;
  readonly startDate: string;
  readonly endDateExclusive: string;
}

const nullableNumber = (value: null | number | string): number | null =>
  value === null || value === '' ? null : Number(value);

function toMax(view: HouseProgramMaxView): HouseProgramMax {
  return {
    exerciseId: view.exerciseId,
    exerciseName: view.exerciseName,
    unit: view.unit,
    value: nullableNumber(view.value),
    from: view.value === null ? null : view.from,
    on: view.value === null ? null : view.on,
    lastRunValue: nullableNumber(view.lastRunValue ?? null),
  };
}

function toExercise(view: HouseProgramSampleExerciseView): HouseSampleExercise {
  return {
    exerciseId: view.exerciseId,
    name: view.name,
    isMainLift: view.isMainLift,
    sets: Number(view.sets),
    repetitionsMinimum: nullableNumber(view.repetitionsMinimum),
    repetitionsMaximum: nullableNumber(view.repetitionsMaximum),
  };
}

function toSession(view: HouseProgramSampleSessionView): HouseSampleSession {
  return {
    sessionId: view.sessionId,
    name: view.name,
    dayOffset: Number(view.dayOffset),
    exercises: view.exercises.map(toExercise),
  };
}

export function toHouseProgram(view: HouseProgramView): HouseProgram {
  // CX20a6's three facts; a read without them (an older server) says no days, not followed and none needed.
  const days: Partial<
    Pick<HouseProgramView, 'firstWeekDays' | 'followsOwnDays' | 'daysNeeded' | 'startDays'>
  > = view;
  const runName = view.runName?.trim().replace(/\s+/g, ' ') || null;
  return {
    listingId: view.listingId,
    templateId: view.templateId,
    templateVersionId: view.templateVersionId,
    name: view.name,
    description: view.description?.trim() || null,
    suits: view.suits.trim(),
    promise: view.promise?.trim() || null,
    minutesPerSession: nullableNumber(view.minutesPerSession),
    level: view.level,
    place: view.place,
    startsHere: view.startsHere,
    runName,
    runPosition: runName === null ? null : nullableNumber(view.runPosition),
    weeks: Number(view.weeks),
    loadUnit: view.loadUnit,
    sampleWeek: view.sampleWeek.map(toSession),
    maxes: view.maxes.map(toMax),
    equipment: [...view.equipment],
    canStart: view.canStart,
    refusal: view.canStart ? null : view.refusal || 'unknown',
    opensOn: view.opensOn,
    lastStartDay: view.lastStartDay,
    firstWeekDays: [...(days.firstWeekDays ?? [])],
    followsOwnDays: days.followsOwnDays ?? false,
    daysNeeded: nullableNumber(days.daysNeeded ?? null),
    startDays: nullableNumber(days.startDays ?? null),
    lastRun: view.lastRun
      ? {
          programId: view.lastRun.programId,
          startDate: view.lastRun.startDate,
          lastWorkoutOn: view.lastRun.lastWorkoutOn,
        }
      : null,
    // CX47a's answer; a read without it (an older server) reads as no answer, so the reveal promises nothing heavier.
    laterWeeks: view.laterWeeks ?? null,
  };
}

function toRunning(view: HouseProgramRunningView): HouseProgramRunning {
  // CX20a2's and CX20a3's fields; a read without them (an older server) reads as a plan running, nothing left open,
  // and a program not started from the list, which offers no Stop.
  return {
    programId: view.programId,
    name: view.name,
    startDate: view.startDate,
    endDateExclusive: view.endDateExclusive,
    lastDay: addDays(view.endDateExclusive, -1),
    planEnded: view.planEnded ?? false,
    planCancelled: view.planCancelled ?? false,
    openWorkoutSessionId: view.openWorkoutSessionId ?? null,
    listingId: view.listingId ?? null,
    version: Number(view.version ?? 0),
  };
}

export function toHousePrograms(view: HouseProgramsView): HousePrograms {
  // CX20a1's two fields; a read without them (an older server) names no option and no finished program.
  const extra: Partial<Pick<HouseProgramsView, 'finished' | 'startDaysOfferId'>> = view;
  return {
    today: view.today,
    pass: view.pass ? { ...view.pass, lastDay: addDays(view.pass.endDateExclusive, -1) } : null,
    running: view.running ? toRunning(view.running) : null,
    finished: extra.finished
      ? {
          programId: extra.finished.programId,
          name: extra.finished.name,
          endDateExclusive: extra.finished.endDateExclusive,
          lastDay: addDays(extra.finished.endDateExclusive, -1),
        }
      : null,
    startDaysOfferId: extra.startDaysOfferId ?? null,
    programs: view.programs.map(toHouseProgram),
  };
}

export function toHouseProgramStarted(view: HouseProgramStartedView): HouseProgramStarted {
  return {
    programId: view.programId,
    listingId: view.listingId,
    name: view.name,
    startDate: view.startDate,
    endDateExclusive: view.endDateExclusive,
  };
}

// ---------- the lines a card shows ----------

/**
 * A day as the page writes it: "Thu 26 Nov" this year, "Thu 7 Jan 2027" in another. Noon keeps a bare
 * date on its own day in every time zone.
 */
export function programDay(date: string, today: string, locale: string): string {
  const format = date.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'EEE d MMM y';
  return formatDate(`${date}T12:00:00`, format, locale);
}

/** How many days of week 1 hold a session: its distinct days, 0 when it holds none. */
export function daysAWeek(program: HouseProgram): number {
  return new Set(program.sampleWeek.map((session) => session.dayOffset)).size;
}

/** A program's length as the fact line says it: "1 week", "4 weeks". Today's offer after the starter says it too. */
export function weeksPart(weeks: number): string {
  return weeks === 1 ? $localize`1 week` : $localize`${weeks}:weeks: weeks`;
}

/** The days of week 1 that hold a session as the fact line says them: "1 day a week", "2 days a week". */
export function daysAWeekPart(days: number): string {
  return days === 1 ? $localize`1 day a week` : $localize`${days}:days: days a week`;
}

/** Whom a program is for, in the coachless plan's words, whatever its place. */
export function levelWords(level: HouseProgramLevel): string {
  return level === 'UsedABarbell'
    ? $localize`for people who’ve used a barbell`
    : $localize`for people new to the gym`;
}

/** The place a card names: a home program's alone, since a gym is where the others are done. */
export function placeWord(place: HouseProgramPlace | null): string | null {
  return place === 'Home' ? $localize`at home` : null;
}

/**
 * "4 weeks · 2 days a week · about 50 minutes · for people who’ve used a barbell", each part only when known,
 * then "· at home" for a home program: "6 weeks" alone when week 1 holds no session and nothing else is set.
 */
export function factsLine(program: HouseProgram): string {
  const parts = [weeksPart(program.weeks)];
  const days = daysAWeek(program);
  if (days > 0) parts.push(daysAWeekPart(days));
  if (program.minutesPerSession !== null) {
    parts.push($localize`about ${program.minutesPerSession}:minutes: minutes`);
  }
  if (program.level !== null) parts.push(levelWords(program.level));
  const place = placeWord(program.place);
  if (place !== null) parts.push(place);
  return parts.join(' · ');
}

/** "Who it’s for" stands on a card with no level alone: the level's words would say it again. */
export function suitsShown(program: HouseProgram): string | null {
  return program.level === null ? program.suits : null;
}

/**
 * The programs drawn under "Start here." (CX19b), in the read's order: on Free and under Pro those the read
 * marks to start here (a gym's first, as the server sends them); none on Max, whose coach picks the program.
 */
export function startHerePrograms(
  programs: readonly HouseProgram[],
  onMax: boolean,
): readonly HouseProgram[] {
  return onMax ? [] : programs.filter((program) => program.startsHere);
}

/** What the shelf reads of the first run (CX13a's read): the house's day, the day a follow would start, the days kept. */
export interface ShelfFirstRun {
  readonly today: string;
  readonly startsOn: string | null;
  readonly askPlace: boolean;
  readonly answers: { readonly days: readonly string[] };
}

/**
 * The day a start-here card's follow starts on (CX13c item 11; the coachless plan's 3.5): the first run's `startsOn`
 * while days are kept and it falls after today, so "Start today" reads "Start on Thursday". Null keeps "Start today":
 * no days kept, today chosen, or the first run not read.
 */
export function starterStartDay(firstRun: ShelfFirstRun | null): string | null {
  if (firstRun === null || firstRun.answers.days.length === 0 || firstRun.startsOn === null) {
    return null;
  }
  return firstRun.startsOn > firstRun.today ? firstRun.startsOn : null;
}

/**
 * Whether "No home program yet. I want one" stands under the Start here cards (CX13c item 11): while a gym's program
 * stands there and none at home (the first run's `askPlace` false). None with no start-here card (on Max, or none
 * offered), and none when the first run could not be read.
 */
export function homeAskShown(
  startHere: readonly HouseProgram[],
  firstRun: ShelfFirstRun | null,
): boolean {
  if (firstRun === null || firstRun.askPlace) return false;
  return (
    startHere.some((program) => program.place === 'Gym') &&
    !startHere.some((program) => program.place === 'Home')
  );
}

/** The shelf's line before "I want one". */
export function shelfHomeLead(): string {
  return $localize`No home program yet.`;
}

/** What a kind of equipment is called in "What you need"; null for the kinds that add no word. */
export function equipmentWord(kind: HouseProgramEquipment): string | null {
  switch (kind) {
    case 'Barbell':
      return $localize`a barbell`;
    case 'Dumbbell':
      return $localize`dumbbells`;
    case 'Kettlebell':
      return $localize`a kettlebell`;
    case 'Machine':
      return $localize`gym machines`;
    case 'Cable':
      return $localize`a cable machine`;
    case 'Band':
      return $localize`a resistance band`;
    case 'SpecialtyBar':
      return $localize`a specialty bar`;
    // Nothing to bring (None, Bodyweight), or nothing the page can name (Other).
    case 'None':
    case 'Bodyweight':
    case 'Other':
      return null;
  }
}

/**
 * "What you need: a barbell, dumbbells and gym machines", in the read's order; "What you need: no equipment"
 * when every exercise needs none or the body alone; null when there is nothing to say (no kind, or Other).
 */
export function equipmentLine(program: Pick<HouseProgram, 'equipment'>): string | null {
  const kinds = [...new Set(program.equipment)];
  const words = kinds.map(equipmentWord).filter((word): word is string => word !== null);
  if (words.length > 0) return $localize`What you need: ${liftList(words)}:equipment:`;
  return kinds.length > 0 && kinds.every((kind) => kind === 'None' || kind === 'Bodyweight')
    ? $localize`What you need: no equipment`
    : null;
}

/** A run's block before this one, when it is on the shelf: the same run, one place earlier. */
export function blockBefore(
  program: HouseProgram,
  programs: readonly HouseProgram[],
): HouseProgram | null {
  if (program.runPosition === null || program.runPosition < 2) return null;
  const key = runKey(program.runName);
  const before = program.runPosition - 1;
  return (
    programs.find(
      (other) =>
        other.listingId !== program.listingId &&
        runKey(other.runName) === key &&
        other.runPosition === before,
    ) ?? null
  );
}

/** A run's later block said in one line: its name, the block before it, and the day it opens when known. */
export interface LaterBlock {
  readonly name: string;
  readonly before: string;
  /** "Sat 28 Nov", under Pro alone, when the server knows the day. */
  readonly opensOn: string | null;
}

/**
 * A run's later block (place 2 or more) whose block before is on the shelf is one line, not a card, while that
 * block stands in its way: always with no Pro plan (Free, Max), and under Pro while the server refuses it with
 * `house_program_block_not_open`. Null keeps a full card: no block before on the shelf, or under Pro one that
 * can start or is refused for another reason.
 */
export function laterBlock(
  program: HouseProgram,
  read: Pick<HousePrograms, 'today' | 'pass' | 'programs'>,
  locale: string,
): LaterBlock | null {
  const before = blockBefore(program, read.programs);
  if (before === null) return null;
  if (read.pass !== null && program.refusal !== 'house_program_block_not_open') return null;
  return {
    name: program.name,
    before: before.name,
    opensOn:
      read.pass !== null && program.opensOn
        ? programDay(program.opensOn, read.today, locale)
        : null,
  };
}

/** How many days an option on sale runs, to find the shortest. */
function lengthInDays(offer: HouseOffer): number {
  return offer.durationUnit === 'Day' ? offer.durationCount : offer.durationCount * 7;
}

/** The Pro option a card on Free names: the shortest on sale, then the cheapest; null when none is on sale. */
export function proOfferOnSale(plans: readonly HouseOffer[]): HouseOffer | null {
  const pro = plans.filter((offer) => offer.tier === 'ProPlus');
  // A stable sort: options of the same length and price keep the server's order.
  return (
    [...pro].sort(
      (a, b) => lengthInDays(a) - lengthInDays(b) || a.priceAmount - b.priceAmount,
    )[0] ?? null
  );
}

/** The foot of a card on Free: what Pro costs, and whether "Get Pro" leads to Membership. */
export interface PriceLine {
  readonly text: string;
  readonly getPro: boolean;
}

/**
 * The foot of a card on Free (CX16b, the coachless plan's default 5), from the house's plans read: "With Pro ·
 * USD 10 for 5 weeks", then " · paying opens soon" while asks are closed (nobody can ask before the Whish account
 * exists), or "Get Pro" while they are open, or nothing more while an ask is open, which the top line says. "With
 * Pro · not on sale yet" with no Pro option on sale; "With Pro" when the plans could not be read.
 */
export function priceLine(plans: HousePlans | null, locale: string): PriceLine {
  const pro = houseTierName('ProPlus');
  if (plans === null) return { text: $localize`With ${pro}:tier:`, getPro: false };
  const offer = proOfferOnSale(plans.plans);
  if (offer === null) {
    return { text: $localize`With ${pro}:tier: · not on sale yet`, getPro: false };
  }
  const cost = price(offer.priceAmount, offer.priceCurrency, locale);
  const length = duration(offer);
  if (openAskOf(plans.asks) === null && !plans.asksOpen) {
    return {
      text: $localize`With ${pro}:tier: · ${cost}:price: for ${length}:length: · paying opens soon`,
      getPro: false,
    };
  }
  return {
    text: $localize`With ${pro}:tier: · ${cost}:price: for ${length}:length:`,
    getPro: openAskOf(plans.asks) === null,
  };
}

/**
 * Under a card's price line on Free (T16b's item 1, the trainee's half; D2): how many days the Pro option the read
 * counts against (`startDaysOfferId`, the shortest on sale, SUB-022) leaves to start the program, the option named as
 * the price line names one (the lead's call L200): "With Pro for 5 weeks you have 8 days to start it.", or with none
 * "With Pro for 5 weeks it can’t start: the block is longer than the plan." (L201). Null with no days in the read
 * (the starter, nothing on sale), or when the plans read does not hold that option on sale.
 */
export function freeStartDaysLine(
  program: Pick<HouseProgram, 'startDays'>,
  offerId: string | null,
  plans: HousePlans | null,
): string | null {
  const days = program.startDays;
  if (days === null || offerId === null || plans === null) return null;
  const offer = plans.plans.find((item) => item.offerId === offerId && item.tier === 'ProPlus');
  if (!offer) return null;
  const option = $localize`${houseTierName('ProPlus')}:tier: for ${duration(offer)}:length:`;
  if (days <= 0) {
    return $localize`With ${option}:option: it can’t start: the block is longer than the plan.`;
  }
  return days === 1
    ? $localize`With ${option}:option: you have 1 day to start it.`
    : $localize`With ${option}:option: you have ${days}:days: days to start it.`;
}

/**
 * Under a paid card's button or refusal while a Pro plan runs (T16b's item 1; D2): "Start by Fri 4 Dec. It has to end
 * before your plan does." Only while that day is the house's today or later, and never on the card of the program
 * running (the lead's call L202); a card past it keeps its refusal's own words. Null otherwise.
 */
export function startByLine(
  program: Pick<HouseProgram, 'listingId' | 'lastStartDay'>,
  read: Pick<HousePrograms, 'today' | 'pass' | 'running'>,
  locale: string,
): string | null {
  const last = program.lastStartDay;
  if (read.pass === null || last === null || last < read.today) return null;
  if (read.running !== null && read.running.listingId === program.listingId) return null;
  return $localize`Start by ${programDay(last, read.today, locale)}:day:. It has to end before your plan does.`;
}

/** "Try Day A free": a paid program's first session, once, as a workout of one's own (Q7 (a), the lead's call L233). */
export function tryWords(session: string): string {
  return $localize`Try ${session}:session: free`;
}

/**
 * The try's accessible name where several programs offer one (the shelf, a program's page): its visible words first
 * (WCAG 2.5.3), then the program, as "See week 1, {program}" is named.
 */
export function tryName(session: string, program: string): string {
  return $localize`Try ${session}:session: free, ${program}:program:`;
}

/**
 * The try a paid card on Free offers (CX20b8): the catalogue's first sample session, which is week 1's Day A that the
 * server's try runs (CX11a2). Null on a start-here card or with no session; the server alone says whether it is used.
 */
export function cardTry(
  program: Pick<HouseProgram, 'name' | 'startsHere' | 'sampleWeek'>,
): { readonly sessionId: string; readonly label: string; readonly name: string } | null {
  const first = program.sampleWeek[0];
  if (program.startsHere || !first) return null;
  return {
    sessionId: first.sessionId,
    label: tryWords(first.name),
    name: tryName(first.name, program.name),
  };
}

/** A set's reps: "5", "8–12", or null when the program asks for none (the guide's words share it, CX11b2). */
export { repsText };

/** "3 × 5", "2 × 8–12", or "3 sets" when the program asks for no reps. */
export function setsText(exercise: HouseSampleExercise): string {
  const reps = repsText(exercise.repetitionsMinimum, exercise.repetitionsMaximum);
  if (reps !== null) return `${exercise.sets} × ${reps}`;
  return exercise.sets === 1 ? $localize`1 set` : $localize`${exercise.sets}:sets: sets`;
}

/** A max in its unit: "140 kg", "102.35 lb". */
export function maxValue(value: number, unit: TrainingLoadUnit, locale: string): string {
  return `${formatNumber(value, locale, '1.0-2')} ${unitLabel(unit)}`;
}

/** "A", "A and B", "A, B and C", as the server joins the lifts it is missing. */
export function liftList(names: readonly string[]): string {
  return new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' }).format(names);
}

/** A run's name compared as the server keys it: trimmed, single-spaced, any case. */
export function runKey(name: string | null): string | null {
  const key = name?.trim().replace(/\s+/g, ' ').toLowerCase();
  return key || null;
}

/** What the page knows beside a card: the read's day, the pass, the program running, the list. */
export interface RefusalContext {
  readonly today: string;
  readonly locale: string;
  readonly pass: HouseProgramPass | null;
  readonly running: HouseProgramRunning | null;
  /** A program finished that still holds its days, sent with none running (CX20a1). */
  readonly finished: HouseProgramFinished | null;
  readonly programs: readonly HouseProgram[];
}

/**
 * Why a program cannot start, in the house's words, from the server's code and the days it sent; null
 * when the card says nothing of its own (on Free its foot says what Pro costs instead).
 */
export function refusalWords(
  code: string,
  program: HouseProgram,
  context: RefusalContext,
): string | null {
  const day = (date: string) => programDay(date, context.today, context.locale);
  switch (code) {
    case 'house_program_needs_pass':
      return null;
    case 'house_program_block_not_open': {
      const position = program.runPosition ?? 1;
      const run = program.runName ?? '';
      const before = position - 1;
      if (program.opensOn) {
        return $localize`Block ${position}:position: of ${run}:run: opens on ${day(program.opensOn)}:day:, once block ${before}:before: has ended.`;
      }
      const key = runKey(program.runName);
      const offered = context.programs.some(
        (other) =>
          other.listingId !== program.listingId &&
          runKey(other.runName) === key &&
          other.runPosition === before,
      );
      return offered
        ? $localize`This is block ${position}:position: of ${run}:run:. Start block ${before}:before: first.`
        : $localize`This is block ${position}:position: of ${run}:run:, and block ${before}:before: isn’t offered now, so it can’t start yet.`;
    }
    case 'mesocycle_overlap': {
      if (program.opensOn) {
        // The day held last: the one before it opens (CX20a1). A finished program keeps its days (TRN-013), so it is
        // said as finished, never as running (L151, built here as CX20b4's item 8).
        const until = day(addDays(program.opensOn, -1));
        const holding = context.running
          ? $localize`“${context.running.name}:program:” runs until ${until}:day:.`
          : context.finished
            ? $localize`You finished “${context.finished.name}:program:”, and it keeps its days until ${until}:day:.`
            : $localize`The program you’re on runs until ${until}:day:.`;
        return program.lastStartDay && program.opensOn <= program.lastStartDay
          ? $localize`${holding}:holding: One program at a time: this one can start from ${day(program.opensOn)}:opens:.`
          : $localize`${holding}:holding: One program at a time.`;
      }
      // No day: a workout of a block whose plan was cancelled is still open (TRN-040). The plan card holds the way to
      // it; each card it holds back says the same sentence without the link (the lead's call L206).
      return leftOpenCancelledWords(context.running?.name ?? null);
    }
    case 'house_program_does_not_fit':
      return program.lastStartDay && context.pass
        ? $localize`This block runs ${program.weeks}:weeks: weeks and your ${houseTierName('ProPlus')}:tier: plan ends on ${day(context.pass.lastDay)}:passEnd:, so the last day to start it was ${day(program.lastStartDay)}:lastStart:. Start it on your next plan.`
        : $localize`This block runs ${program.weeks}:weeks: weeks, longer than your plan, so it can’t start under it.`;
    case 'house_program_needs_maxes': {
      const missing = program.maxes
        .filter((max) => max.value === null)
        .map((max) => max.exerciseName);
      const lifts = liftList(
        missing.length > 0 ? missing : program.maxes.map((max) => max.exerciseName),
      );
      const unit = unitLabel(program.loadUnit);
      return $localize`Type your max for ${lifts}:lifts: first, in ${unit}:unit:: this program works its weights out from it.`;
    }
    case 'house_program_unit':
      return $localize`This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.`;
    case 'house_program_not_offered':
      return $localize`TB Gym no longer offers this program.`;
    case 'training_closed':
      return ownTrainingClosedWords('');
    case 'house_program_daily_limit':
      // The web's own words, with no number (the lead's call L188).
      return $localize`You’ve started the most programs one day holds. Start the next one tomorrow.`;
    default:
      return $localize`This program can’t start right now.`;
  }
}

/**
 * Whether a card under Pro offers Start (CX20b1): the program can start, or a max is all that is missing, which the
 * start sheet asks for (E25). The server still decides at Start.
 */
export function startOffered(program: HouseProgram): boolean {
  return program.canStart || program.refusal === 'house_program_needs_maxes';
}

// ---------- a program run before (CX22c) ----------

/**
 * The start sheet's title (CX20b1): "Start {program}", or "Run {program} again" for a program with a run that reached
 * its end (the trainee fix plan's CX22c, CX22a's `lastRun`).
 */
export function startSheetTitle(program: Pick<HouseProgram, 'name' | 'lastRun'>): string {
  return program.lastRun !== null
    ? $localize`Run ${program.name}:program: again`
    : $localize`Start ${program.name}:program:`;
}

/** One box of the start sheet set against the max the program's last run used. */
export interface LastRunLift {
  readonly name: string;
  /** The number in the box now; null while it is empty. */
  readonly value: number | null;
  /** The max the last run used (CX22a's `lastRunValue`); null for a lift it did not read. */
  readonly lastRunValue: number | null;
}

/**
 * What a second run's weights will be (the trainee fix plan's CX22c item 5, the lead's call L293), from each box as it is
 * typed against the max the last run used, in the program's order. TB Gym raises nothing (TRN-051): every number is the
 * trainee's own. Every box as last time: "These are the maxes you ran it with last time, so every weight will be the
 * same. To run it heavier, raise a max here first."; some higher: "Heavier than last time on {lifts}."; any lower:
 * "Lighter than last time on {lifts}.", after the heavier one when there are both. Said only of the boxes it can be true
 * of: a box left empty, or a lift the last run did not read, is in no list, and the first sentence needs every box to
 * hold last time's number. Null with nothing to compare, and for a program worked out from no max.
 */
export function lastRunSentence(lifts: readonly LastRunLift[]): string | null {
  const compared = lifts.filter(
    (lift): lift is LastRunLift & { value: number; lastRunValue: number } =>
      lift.value !== null && lift.lastRunValue !== null,
  );
  if (compared.length === 0) return null;
  const heavier = compared.filter((lift) => lift.value > lift.lastRunValue);
  const lighter = compared.filter((lift) => lift.value < lift.lastRunValue);
  if (heavier.length === 0 && lighter.length === 0) {
    return compared.length === lifts.length
      ? $localize`These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.`
      : null;
  }
  const sentences: string[] = [];
  if (heavier.length > 0) {
    const names = liftList(heavier.map((lift) => lift.name));
    sentences.push($localize`Heavier than last time on ${names}:lifts:.`);
  }
  if (lighter.length > 0) {
    const names = liftList(lighter.map((lift) => lift.name));
    sentences.push($localize`Lighter than last time on ${names}:lifts:.`);
  }
  return sentences.join(' ');
}

/** "Last time 140 kg.", after a box's own line when its number differs from the last run's (CX22c item 5). */
export function lastTimeWords(value: number, unit: TrainingLoadUnit, locale: string): string {
  const max = maxValue(value, unit, locale);
  return $localize`Last time ${max}:max:.`;
}

/** Whether the read says Training is closed: the server then refuses every program with the same code. */
export function trainingClosed(read: HousePrograms): boolean {
  return read.programs.some((program) => program.refusal === 'training_closed');
}

// ---------- the plan card's program: running, finished, or a workout left open (CX20b4) ----------

/**
 * What the plan card says of the trainee's program (T16b's items 2 and 3, D2): the program running, with Stop where it
 * was started from the list and its plan runs; a workout left open when its plan stopped, with the way to it, drawn
 * whatever the plan; or a program finished that still holds its days.
 */
export type PlanCardProgram =
  | {
      readonly kind: 'running';
      readonly programId: string;
      readonly name: string;
      readonly lastDay: string;
      /** "Stop this program": started from the list (`listingId`), its plan running (the lead's call L203). */
      readonly stop: boolean;
      readonly version: number;
      /** The session of a workout of it in progress, for the link after Stop is refused for it (L208). */
      readonly openWorkoutSessionId: string | null;
    }
  | {
      readonly kind: 'left-open';
      readonly name: string;
      /** Its plan was cancelled, so finishing the workout lets another program start (L206); else paused (L209). */
      readonly cancelled: boolean;
      readonly sessionId: string;
    }
  | { readonly kind: 'finished'; readonly name: string; readonly lastDay: string };

export function planCardProgram(
  read: Pick<HousePrograms, 'running' | 'finished'>,
): PlanCardProgram | null {
  const running = read.running;
  if (running !== null) {
    if (running.planEnded && running.openWorkoutSessionId !== null) {
      return {
        kind: 'left-open',
        name: running.name,
        cancelled: running.planCancelled,
        sessionId: running.openWorkoutSessionId,
      };
    }
    return {
      kind: 'running',
      programId: running.programId,
      name: running.name,
      lastDay: running.lastDay,
      stop: running.listingId !== null && !running.planEnded,
      version: running.version,
      openWorkoutSessionId: running.openWorkoutSessionId,
    };
  }
  return read.finished
    ? { kind: 'finished', name: read.finished.name, lastDay: read.finished.lastDay }
    : null;
}

/**
 * T16b's programs-page sentence for a workout left open under a cancelled plan, where its "Then you can start another
 * program." is true (the lead's calls L206 and L209); the plan card and each card it holds back say it.
 */
export function leftOpenCancelledWords(program: string | null): string {
  return program === null
    ? $localize`Finish the workout you started first. Then you can start another program.`
    : $localize`Finish the workout you started in “${program}:program:” first. Then you can start another program.`;
}

/** The plan card's sentence for a workout left open under a plan paused, or one that stopped granting (L209). */
export function leftOpenPausedWords(program: string): string {
  return $localize`A workout you started in “${program}:program:” is still open. Its plan isn’t running now.`;
}

// ---------- Stop (CX20b4; TRN-041) ----------

/** The Stop dialog's words: its title, the message, and the note under it. */
export interface StopQuestion {
  readonly title: string;
  readonly message: string;
  readonly note: string | null;
}

/** Whether a card could start once the program running is stopped: held back by it alone, its last day not passed. */
function startsOnceStopped(program: HouseProgram, today: string): boolean {
  return (
    program.refusal === 'mesocycle_overlap' &&
    program.lastStartDay !== null &&
    program.lastStartDay >= today
  );
}

/**
 * The Stop dialog (T16b's item 3, the lead's call L204): only what the read shows to be true, in T16b's order. Always
 * "Its sessions close today …"; then what can start once it is stopped (another program, this one again, both, or
 * neither and no sentence); always "Your plan still ends on {day}." under a plan; the next block's sentence when the
 * program is a block of a run whose next block is on the list; "No other program fits …" when no other paid card's
 * last day to start is today or later; and "This one can't start again …" when its own has passed. "This one" is the
 * card the running program was started from; with none on the list nothing is said of it. The server still refuses
 * what cannot start.
 */
export function stopQuestion(
  read: Pick<HousePrograms, 'today' | 'pass' | 'running' | 'programs'>,
  locale: string,
): StopQuestion | null {
  const running = read.running;
  if (running === null) return null;
  const today = read.today;
  const own =
    running.listingId === null
      ? null
      : (read.programs.find((program) => program.listingId === running.listingId) ?? null);
  const others = read.programs.filter(
    (program) => program.listingId !== running.listingId && !program.startsHere,
  );
  const another = others.some((program) => startsOnceStopped(program, today));
  const again = own !== null && startsOnceStopped(own, today);

  const closes = $localize`Its sessions close today and can’t be reopened. Everything you logged stays in your history.`;
  const then =
    another && again
      ? $localize`You can start another program straight away, or this one again from week 1.`
      : another
        ? $localize`You can start another program straight away.`
        : again
          ? $localize`You can start this one again from week 1.`
          : null;

  const notes: string[] = [];
  if (read.pass !== null) {
    notes.push(
      $localize`Your plan still ends on ${programDay(read.pass.lastDay, today, locale)}:day:.`,
    );
  }
  if (own !== null && own.runPosition !== null && own.runName !== null) {
    const key = runKey(own.runName);
    const position = own.runPosition;
    const next = read.programs.some(
      (program) => runKey(program.runName) === key && program.runPosition === position + 1,
    );
    if (next) {
      notes.push(
        $localize`Block ${position + 1}:next: of ${own.runName}:run: opens only after block ${position}:position: has run to its last day.`,
      );
    }
  }
  if (!others.some((program) => program.lastStartDay !== null && program.lastStartDay >= today)) {
    notes.push($localize`No other program fits the days left on this plan.`);
  }
  if (own !== null && own.lastStartDay !== null && own.lastStartDay < today) {
    notes.push(
      $localize`This one can’t start again on this plan: its last day to start has passed.`,
    );
  }
  return {
    title: $localize`Stop ${running.name}:program:?`,
    message: then === null ? closes : `${closes} ${then}`,
    note: notes.length > 0 ? notes.join(' ') : null,
  };
}

/** A Stop the server refused: its words, whether the list is read again, and whether the plan card links the workout. */
export interface StopRefusal {
  readonly message: string;
  /** The read on screen is out of date: the page reads the list again. */
  readonly stale: boolean;
  /** Said above the list, focused, once read again; else under the plan card's running line. */
  readonly aboveList: boolean;
  /** 409 `program_workout_open`: the plan card adds "Finish that workout" under the sentence (L208). */
  readonly finishWorkout: boolean;
}

/** The words for a Stop the server refused (CX20b4 item 6, the lead's calls L205 and L208). */
export function programStopRefusal(error: unknown): StopRefusal {
  const said = (
    message: string,
    stale: boolean,
    aboveList: boolean,
    finishWorkout = false,
  ): StopRefusal => ({ message, stale, aboveList, finishWorkout });
  // The starter's Stop's words for a lost connection and a server fault (L205).
  if (!(error instanceof HttpErrorResponse) || error.status === 0) {
    return said($localize`Couldn’t stop it. Check your connection and try again.`, false, false);
  }
  if (error.status >= 500) return said($localize`Couldn’t stop it. Try again.`, false, false);
  // Training closed since the read, as built: reading again shows the page's closed state.
  if (error.status === 403) return said(ownTrainingClosedWords(''), true, true);
  const body = (error.error ?? null) as { code?: unknown; message?: unknown } | null;
  const code = typeof body?.code === 'string' ? body.code : null;
  if (error.status === 409 && code === 'program_workout_open') {
    // The server's sentence ("Finish the workout you started first."), under the running line with the way to it.
    const message =
      typeof body?.message === 'string' && body.message.trim()
        ? body.message
        : $localize`Finish the workout you started first.`;
    return said(message, true, false, true);
  }
  if (error.status === 404 || code === 'lifecycle_conflict' || code === 'concurrency_conflict') {
    return said(
      $localize`Your programs changed since you read them. Here they are again.`,
      true,
      true,
    );
  }
  return said(apiErrorMessage(error, $localize`Couldn’t stop it. Try again.`), false, false);
}

/**
 * Whether the pass card speaks of Max (notes plan N9c5b): TB Gym coaches the trainee, so their coach
 * picks their program, and with no Pro+ pass there is nothing for the page to offer. A running Pro+ pass
 * keeps its own card, since the trainee may still start under it; a profile not read (null) keeps Free's.
 */
export function coachedOnMax(read: HousePrograms, coachedByTheHouse: boolean | null): boolean {
  return read.pass === null && coachedByTheHouse === true;
}

// ---------- the start sheet (CX20b1) ----------

/** What the start sheet's days line reads of a program: CX20a6's three facts from the newest read. */
export type StartDays = Pick<HouseProgram, 'firstWeekDays' | 'followsOwnDays' | 'daysNeeded'>;

/** The start sheet's days line (the lead's call L181): the line, the sentence under it, and whether "Change" stands. */
export interface StartDaysLine {
  readonly text: string;
  /** "Choose which days you train, at least 3, and it follows them.", or null. */
  readonly sentence: string | null;
  readonly change: boolean;
}

/** The weekdays of a program's dates, by short name in the dates' order, each once: "Thu and Sat". */
export function weekdayList(dates: readonly string[], locale: string): string {
  const names = dates.map((date) => formatDate(`${date}T12:00:00`, 'EEE', locale));
  return liftList([...new Set(names)]);
}

/**
 * "Your days: Thu and Sat" where a start today follows the trainee's own weekdays; else "Its days if you start today:
 * Mon and Wed" with "Choose which days you train, at least {n}, and it follows them." ({n} the days it needs, never
 * under the two the days question keeps), and "Change" beside either. A program needing more than seven days a week
 * follows nobody's days: its line stands alone. Null with no days in the read, as for a program with no session.
 */
export function startDaysLine(days: StartDays, locale: string): StartDaysLine | null {
  if (days.firstWeekDays.length === 0) return null;
  const weekdays = weekdayList(days.firstWeekDays, locale);
  if (days.followsOwnDays) {
    return { text: $localize`Your days: ${weekdays}:days:`, sentence: null, change: true };
  }
  const text = $localize`Its days if you start today: ${weekdays}:days:`;
  const needed = days.daysNeeded;
  if (needed !== null && needed > 7) return { text, sentence: null, change: false };
  return {
    text,
    sentence:
      needed === null
        ? null
        : $localize`Choose which days you train, at least ${Math.max(needed, FEWEST_DAYS)}:count:, and it follows them.`,
    change: true,
  };
}

/**
 * The last day to start, from the card's `lastStartDay` and weeks (the coachless plan's 3.5, the lead's calls L184 and
 * L187): "Start today, or any day until Mon 28 Dec: all 4 weeks then fit inside your Pro."; on the last day itself
 * "Start today: it is the last day all 4 weeks fit inside your Pro."; a one-week program says its week. Null when the
 * read names no last day.
 */
export function lastStartLine(
  program: Pick<HouseProgram, 'lastStartDay' | 'weeks'>,
  today: string,
  locale: string,
): string | null {
  const last = program.lastStartDay;
  if (last === null) return null;
  const pro = houseTierName('ProPlus');
  const weeks = program.weeks;
  if (last <= today) {
    return weeks === 1
      ? $localize`Start today: it is the last day its week fits inside your ${pro}:tier:.`
      : $localize`Start today: it is the last day all ${weeks}:weeks: weeks fit inside your ${pro}:tier:.`;
  }
  const day = programDay(last, today, locale);
  return weeks === 1
    ? $localize`Start today, or any day until ${day}:day:: its week then fits inside your ${pro}:tier:.`
    : $localize`Start today, or any day until ${day}:day:: all ${weeks}:weeks: weeks then fit inside your ${pro}:tier:.`;
}

/** T16b's paragraph over the lifts, word for word, its example in the program's unit (the lead's call L185). */
export function trainingMaxWords(unit: TrainingLoadUnit): string {
  const label = unitLabel(unit);
  return $localize`Your training max is the heaviest weight you could lift once with good form on a normal day, not your best ever. The program takes a percentage of it: with 100 ${label}:unit:, a set at 80% is 80 ${label}:sameUnit:. Not sure? Type a little less. You can change it until you start. After that it holds for the whole block.`;
}

/** A refused Start: its words, whether the list is out of date, and whether the next press needs a new key. */
export interface StartRefusal {
  readonly message: string;
  /** The read on screen is out of date: the page reads the list again and says this above it. */
  readonly stale: boolean;
  /** The key was spent on another start: the next press makes a new one. */
  readonly newKey: boolean;
}

/** The words for a Start the server refused, from its code and the card's read. */
export function startRefusal(
  error: unknown,
  program: HouseProgram,
  context: RefusalContext,
): StartRefusal {
  const said = (message: string, stale = false, newKey = false): StartRefusal => ({
    message,
    stale,
    newKey,
  });
  if (!(error instanceof HttpErrorResponse) || error.status === 0) {
    return said($localize`Couldn’t start it. Check your connection and try again.`);
  }
  // Training closed since the read: reading again shows the page's closed state.
  if (error.status === 403) return said(ownTrainingClosedWords(''), true);
  if (error.status === 404) {
    return said($localize`TB Gym no longer offers this program. Pick another from the list.`, true);
  }
  const body = (error.error ?? null) as { code?: unknown } | null;
  const code = typeof body?.code === 'string' ? body.code : null;
  switch (code) {
    case 'house_program_changed':
      return said(
        $localize`TB Gym changed this program since you read it. Read it again, then start it.`,
        true,
      );
    case 'house_program_not_offered':
      return said(
        $localize`TB Gym no longer offers this program. Pick another from the list.`,
        true,
      );
    case 'idempotency_conflict':
      return said($localize`Couldn’t start it. Press Start again.`, false, true);
    // The card could start when it was read, so these depend on what the server holds now (another tab's
    // Start, a max, the pass): words from the old read would be wrong. Read again: each card says its own.
    case 'mesocycle_overlap':
    case 'house_program_block_not_open':
    case 'house_program_does_not_fit':
    case 'house_program_needs_maxes':
    case 'house_program_daily_limit':
      return said($localize`Your programs changed since you read them. Here they are again.`, true);
    case 'house_program_needs_pass':
      return said(
        $localize`Your ${houseTierName('ProPlus')}:tier: plan isn’t running now, so this program couldn’t start.`,
        true,
      );
    case null:
      return said(
        error.status >= 500
          ? $localize`Couldn’t start it. Try again.`
          : $localize`This program can’t start right now.`,
      );
    default:
      return said(
        refusalWords(code, program, context) ??
          apiErrorMessage(error, $localize`This program can’t start right now.`),
      );
  }
}

// ---------- typing a max ----------

/** The most a trainee may type for a max, as the server allows it (STR, N9c3): 500 kg or 1,100 lb. */
export const TRAINEE_MAX_LIMIT: Readonly<Record<TrainingLoadUnit, number>> = {
  Kilogram: 500,
  Pound: 1100,
};

/** Whether a number has two decimals at most; 102.35 is not exactly 10235 hundredths in floating point. */
function hasTwoDecimalsAtMost(value: number): boolean {
  const hundredths = value * 100;
  return Math.abs(hundredths - Math.round(hundredths)) < 1e-6;
}

/** What is wrong with a typed max, checked as the server checks it; null when it may be sent. */
export function maxProblem(value: number, unit: TrainingLoadUnit): string | null {
  return Number.isFinite(value) &&
    value > 0 &&
    value <= TRAINEE_MAX_LIMIT[unit] &&
    hasTwoDecimalsAtMost(value)
    ? null
    : $localize`Enter a max above 0 and at most 500 kg (1,100 lb), with two decimals at most.`;
}

/** The sentence under a lift's box: where the max shown came from. */
export function maxHelp(max: HouseProgramMax, today: string, locale: string): string {
  if (max.value === null) return $localize`Not typed yet.`;
  if (max.from === 'LastProgram') return $localize`From your last program.`;
  return max.on
    ? $localize`Typed ${programDay(max.on, today, locale)}:day:.`
    : $localize`Typed by you.`;
}

/** A max the sheet could not save: under its box (a 400 on the value), or in the summary. */
export interface MaxRefusal {
  readonly field: string | null;
  readonly message: string;
  /** The page's read is out of date (no pass any more, Training closed, not the house's lift). */
  readonly stale: boolean;
  /** The lift's key was spent on another number (409 `idempotency_conflict`): the next try makes a new one. */
  readonly newKey: boolean;
}

function firstMessage(value: unknown): string | null {
  const first = Array.isArray(value) ? (value as unknown[])[0] : null;
  return typeof first === 'string' && first.trim() ? first : null;
}

export function maxRefusal(error: unknown): MaxRefusal {
  const fallback = $localize`Your max couldn’t be saved. Try again.`;
  if (error instanceof HttpErrorResponse) {
    const body = (error.error ?? null) as { code?: unknown; errors?: unknown } | null;
    if (error.status === 400 && typeof body?.errors === 'object' && body.errors !== null) {
      const errors = body.errors as Record<string, unknown>;
      const value = firstMessage(errors['value'] ?? errors['Value']);
      if (value) return { field: value, message: value, stale: false, newKey: false };
    }
    if (error.status === 409 && body?.code === 'house_program_needs_pass') {
      return {
        field: null,
        message: $localize`Typing your max is for a program, which needs ${houseTierName('ProPlus')}:tier:.`,
        stale: true,
        newKey: false,
      };
    }
    // Said as a lost connection is: the next try goes under a new key (CX20a4's STR-022).
    if (error.status === 409 && body?.code === 'idempotency_conflict') {
      return { field: null, message: fallback, stale: false, newKey: true };
    }
    if (error.status === 404) {
      return {
        field: null,
        message: $localize`TB Gym’s programs changed since you opened this. Close it to read them again.`,
        stale: true,
        newKey: false,
      };
    }
    if (error.status === 403) {
      return { field: null, message: ownTrainingClosedWords(''), stale: true, newKey: false };
    }
  }
  return { field: null, message: apiErrorMessage(error, fallback), stale: false, newKey: false };
}
