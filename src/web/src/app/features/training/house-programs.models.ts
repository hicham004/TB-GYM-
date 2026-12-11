import { formatDate, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import { houseTierName } from '../../core/i18n/house-tier-names';
import type {
  HouseProgramEquipment,
  HouseProgramLevel,
  HouseProgramMaxSource,
  HouseProgramPlace,
  HouseProgramMaxView,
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
}

/** What `GET /api/training/me/house-programs` says. */
export interface HousePrograms {
  readonly today: string;
  readonly pass: HouseProgramPass | null;
  readonly running: HouseProgramRunning | null;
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
    name: view.name,
    dayOffset: Number(view.dayOffset),
    exercises: view.exercises.map(toExercise),
  };
}

export function toHouseProgram(view: HouseProgramView): HouseProgram {
  // CX20a6's three facts; a read without them (an older server) says no days, not followed and none needed.
  const days: Partial<Pick<HouseProgramView, 'firstWeekDays' | 'followsOwnDays' | 'daysNeeded'>> =
    view;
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
  };
}

export function toHousePrograms(view: HouseProgramsView): HousePrograms {
  return {
    today: view.today,
    pass: view.pass ? { ...view.pass, lastDay: addDays(view.pass.endDateExclusive, -1) } : null,
    running: view.running
      ? { ...view.running, lastDay: addDays(view.running.endDateExclusive, -1) }
      : null,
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
  const parts = [
    program.weeks === 1 ? $localize`1 week` : $localize`${program.weeks}:weeks: weeks`,
  ];
  const days = daysAWeek(program);
  if (days > 0) {
    parts.push(days === 1 ? $localize`1 day a week` : $localize`${days}:days: days a week`);
  }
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
export function equipmentLine(program: HouseProgram): string | null {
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

/** "Day 4 · Upper B": the week's first day is day 1. */
export function sessionLine(session: HouseSampleSession): string {
  return $localize`Day ${session.dayOffset + 1}:day: · ${session.name}:session:`;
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
        const until = day(addDays(program.opensOn, -1));
        const holding = context.running
          ? $localize`“${context.running.name}:program:” runs until ${until}:day:.`
          : $localize`The program you’re on runs until ${until}:day:.`;
        return program.lastStartDay && program.opensOn <= program.lastStartDay
          ? $localize`${holding}:holding: One program at a time: this one can start from ${day(program.opensOn)}:opens:.`
          : $localize`${holding}:holding: One program at a time.`;
      }
      // No day: a workout of a block whose plan ended is still open. No read lists that workout now, so the
      // page never sends the trainee to finish it; it says what holds the days.
      return context.running
        ? $localize`A workout you started in “${context.running.name}:program:” is still open, and its plan has ended, so another program can’t start yet.`
        : $localize`A workout you started in the program you’re on is still open, and its plan has ended, so another program can’t start yet.`;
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

/** Whether the read says Training is closed: the server then refuses every program with the same code. */
export function trainingClosed(read: HousePrograms): boolean {
  return read.programs.some((program) => program.refusal === 'training_closed');
}

/**
 * Whether the program running is one whose plan has ended while a workout of it is still open: the server
 * then refuses a program it would otherwise weigh with `mesocycle_overlap` and no day (N9c3), so its days
 * hold no end the page could name. A block whose plan ended with no workout open is never listed running:
 * the next Start closes it.
 */
export function runningStranded(read: HousePrograms): boolean {
  return (
    read.running !== null &&
    read.programs.some(
      (program) => program.refusal === 'mesocycle_overlap' && program.opensOn === null,
    )
  );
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
