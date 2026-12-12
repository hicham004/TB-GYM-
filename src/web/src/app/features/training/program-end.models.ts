import { formatNumber } from '@angular/common';
import type {
  ProgramEndKind,
  ProgramEndLinkView,
  ProgramEndView,
  ProgramProgressLineView,
  ProgramProgressMarkView,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { houseDay } from '../../core/i18n/house-dates';
import { bestSet } from './starting-lines.models';

/**
 * A program's end in words (TRN-050, the trainee fix plan's CX22b on CX22a's facts): the end the server read, a lift's
 * first numbers against its last, and {Coach}'s sentence to everyone who finishes. The finish, Today's card and Training
 * (CX22c) say a line here, so they say it one way. Pure functions of the server's answer: no number is worked out and
 * none is compared here, and every day is the house's. Said, never marked (ADR 0043). {Coach}'s label stays in the end's
 * part, where the first name keeps its own direction.
 */

/** A workout's strongest set on a line, and the house day it was done; the load null with no weight. */
export interface ProgramEndMark {
  readonly on: string;
  readonly repetitions: number;
  readonly load: number | null;
}

/** One lift's first numbers against its last (`ProgramProgress` v1), as the server gives it. */
export interface ProgramEndLine {
  readonly key: string;
  readonly exerciseName: string;
  /** Null on a line with no weight. */
  readonly unit: TrainingLoadUnit | null;
  readonly first: ProgramEndMark;
  readonly last: ProgramEndMark;
  /** Sent only when stronger than both the first and the last (L279). */
  readonly best: ProgramEndMark | null;
  readonly stronger: boolean;
  /** The one line a finish and Today say (L281). */
  readonly headline: boolean;
}

/** A program on the shelf an end points to, by its listing: its page is `/training/house-programs/{listingId}`. */
export interface ProgramEndLink {
  readonly listingId: string;
  readonly name: string;
}

/** The end's facts (CX22a's `ProgramEndView`). */
export interface ProgramEnd {
  readonly kind: ProgramEndKind;
  /** The program's id, or the follow's. */
  readonly id: string;
  readonly name: string;
  /** The house's day the end was read on. */
  readonly today: string;
  readonly weekCount: number;
  readonly sessionCount: number;
  readonly doneCount: number;
  readonly firstWorkoutOn: string | null;
  readonly lastWorkoutOn: string | null;
  /** House weeks from the first finished workout's to the last's, both counted (L282); null with none. */
  readonly weeksTaken: number | null;
  readonly lines: readonly ProgramEndLine[];
  readonly again: ProgramEndLink | null;
  readonly next: ProgramEndLink | null;
}

const decimalOrNull = (value: null | number | string | undefined): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

function mapMark(view: ProgramProgressMarkView): ProgramEndMark {
  return { on: view.on, repetitions: Number(view.repetitions), load: decimalOrNull(view.load) };
}

function mapLink(view: ProgramEndLinkView | null | undefined): ProgramEndLink | null {
  return view ? { listingId: view.listingId, name: view.name } : null;
}

function mapLine(view: ProgramProgressLineView): ProgramEndLine {
  const unit = view.unit ?? null;
  return {
    key: `${view.exerciseId}:${unit ?? 'none'}`,
    exerciseName: view.exerciseName,
    unit,
    first: mapMark(view.first),
    last: mapMark(view.last),
    best: view.best ? mapMark(view.best) : null,
    stronger: view.stronger,
    headline: view.headline,
  };
}

/** The end a finish or a read carries; a missing or null one is none, as a finish that ends nothing carries. */
export function mapProgramEnd(view: ProgramEndView | null | undefined): ProgramEnd | null {
  if (!view) return null;
  const weeks = decimalOrNull(view.weeksTaken);
  return {
    kind: view.kind,
    id: view.id,
    name: view.name,
    today: view.today,
    weekCount: Number(view.weekCount),
    sessionCount: Number(view.sessionCount),
    doneCount: Number(view.doneCount),
    firstWorkoutOn: view.firstWorkoutOn ?? null,
    lastWorkoutOn: view.lastWorkoutOn ?? null,
    weeksTaken: weeks,
    lines: (view.lines ?? []).map(mapLine),
    again: mapLink(view.again),
    next: mapLink(view.next),
  };
}

/** The line the server marks as the one to say (L281), or null when no lift ended stronger. */
export function endHeadline(end: ProgramEnd): ProgramEndLine | null {
  return end.lines.find((line) => line.headline) ?? null;
}

/** A set, "day 1" and a day each stay on one line when a line wraps at 200% text. */
const whole = (words: string) => words.replace(/ /g, '\u00a0');

/**
 * A line's numbers (CX22b item 1, the lead's call L285): "8 kg × 10 on day 1, 14 kg × 10 today", each set as the starting
 * line writes one, in the unit lifted, "12 reps" with no weight. "on day 1" only when the first mark is on the run's first
 * workout day and "today" only when the last mark is today's; any other day is named as Today names one ("on Thu 3 Dec"),
 * so the sentence is always true. Each set keeps its spaces unbroken, so a narrow line wraps between the parts, never
 * inside "8 kg × 10" (as Next up's best, CX21b2). The lift's name goes before it, in its own direction, where it is drawn.
 */
export function endLineWords(
  line: ProgramEndLine,
  end: Pick<ProgramEnd, 'firstWorkoutOn'>,
  today: string,
  locale: string,
): string {
  return lineWords(line, end, today, locale, true);
}

/**
 * A row of Training's finished program (the trainee fix plan's CX22c item 1, the lead's call L291): CX22b's line with
 * its last day named, "8 kg × 10 on day 1, 14 kg × 10 on Sat 19 Dec", and "· best 16 kg × 10" after it when the server
 * sends a best, which it does only when the best stands above both (L279). A last lighter than the first is written as
 * it is: said, never marked (ADR 0043).
 */
export function endRowWords(
  line: ProgramEndLine,
  end: Pick<ProgramEnd, 'firstWorkoutOn'>,
  today: string,
  locale: string,
): string {
  const words = lineWords(line, end, today, locale, false);
  if (line.best === null) return words;
  const best = whole(bestSet(line.best.repetitions, line.best.load, line.unit, locale));
  return $localize`:A lift's first and last numbers at a program's end, then its best:${words}:line: · best\u00a0${best}:best:`;
}

function lineWords(
  line: ProgramEndLine,
  end: Pick<ProgramEnd, 'firstWorkoutOn'>,
  today: string,
  locale: string,
  sayToday: boolean,
): string {
  const first = whole(bestSet(line.first.repetitions, line.first.load, line.unit, locale));
  const last = whole(bestSet(line.last.repetitions, line.last.load, line.unit, locale));
  const dayOne = end.firstWorkoutOn !== null && line.first.on === end.firstWorkoutOn;
  const lastToday = sayToday && line.last.on === today;
  const firstDay = whole(houseDay(line.first.on, locale, today));
  const lastDay = whole(houseDay(line.last.on, locale, today));
  if (dayOne && lastToday) {
    return $localize`:A lift's first numbers against today's at a program's end:${first}:first: on day\u00a01, ${last}:last: today`;
  }
  if (dayOne) {
    return $localize`:A lift's first numbers against its last at a program's end:${first}:first: on day\u00a01, ${last}:last: on ${lastDay}:lastDay:`;
  }
  if (lastToday) {
    return $localize`:A lift's first numbers against today's at a program's end:${first}:first: on ${firstDay}:firstDay:, ${last}:last: today`;
  }
  return $localize`:A lift's first numbers against its last at a program's end:${first}:first: on ${firstDay}:firstDay:, ${last}:last: on ${lastDay}:lastDay:`;
}

/** The weeks as {Coach}'s sentence opens with them: "Two" to "Twelve" in words, figures beyond (L286). */
function weeksWord(weeks: number, locale: string): string {
  switch (weeks) {
    case 2:
      return $localize`:Two weeks, opening {Coach}'s sentence at the starter's end:Two`;
    case 3:
      return $localize`:Three weeks, opening {Coach}'s sentence at the starter's end:Three`;
    case 4:
      return $localize`:Four weeks, opening {Coach}'s sentence at the starter's end:Four`;
    case 5:
      return $localize`:Five weeks, opening {Coach}'s sentence at the starter's end:Five`;
    case 6:
      return $localize`:Six weeks, opening {Coach}'s sentence at the starter's end:Six`;
    case 7:
      return $localize`:Seven weeks, opening {Coach}'s sentence at the starter's end:Seven`;
    case 8:
      return $localize`:Eight weeks, opening {Coach}'s sentence at the starter's end:Eight`;
    case 9:
      return $localize`:Nine weeks, opening {Coach}'s sentence at the starter's end:Nine`;
    case 10:
      return $localize`:Ten weeks, opening {Coach}'s sentence at the starter's end:Ten`;
    case 11:
      return $localize`:Eleven weeks, opening {Coach}'s sentence at the starter's end:Eleven`;
    case 12:
      return $localize`:Twelve weeks, opening {Coach}'s sentence at the starter's end:Twelve`;
    default:
      return formatNumber(weeks, locale, '1.0-0');
  }
}

/**
 * {Coach}'s sentence at the starter's end (CX22b item 1, the lead's call L286), counted in the house weeks the person
 * took: "Three weeks ago these moves were new. Now they’re yours."; one house week, "These moves were new this week. Now
 * they’re yours."; null when no workout was finished, which no starter's end holds.
 */
export function endCoachSentence(weeksTaken: number | null, locale: string): string | null {
  if (weeksTaken === null || weeksTaken < 1) return null;
  if (weeksTaken === 1) {
    return $localize`:{Coach}'s sentence at the starter's end, one week:These moves were new this week. Now they’re yours.`;
  }
  const weeks = weeksWord(weeksTaken, locale);
  return $localize`:{Coach}'s sentence at the starter's end:${weeks}:weeks: weeks ago these moves were new. Now they’re yours.`;
}

/**
 * The way back into a program run before (the trainee fix plan's CX22c, the lead's call L289): "Run it again, heavier",
 * on Training, on the finish that completes a program, on its card and on its page's foot. "Heavier" is the trainee's
 * own act: TB Gym raises nothing (TRN-051), and the start sheet says whether the weights will be heavier.
 */
export function runAgainWords(): string {
  return $localize`Run it again, heavier`;
}

/** Its accessible name, with the program named: "Run {program} again, heavier". */
export function runAgainName(program: string): string {
  return $localize`Run ${program}:program: again, heavier`;
}
