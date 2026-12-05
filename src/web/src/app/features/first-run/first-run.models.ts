import type {
  DayOfWeek,
  TraineeExperience,
  TraineeGoal,
  TraineePlace,
} from '../../core/api/api.models';
import type { FirstRunDaysFit, FirstRunLevelFit } from '../../core/api/generated';
import { houseDay } from '../../core/i18n/house-dates';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { addDays } from '../../ui/calendar';
import { WEEKDAYS, weekDays } from '../../ui/week-bar';
import type { FirstRun, FirstRunProgram } from '../answers/answers.models';
import type { HouseProgram } from '../training/house-programs.models';

/**
 * The first run's words and steps (the trainee fix plan's CX13c; the coachless plan's 3.3): the screens in order,
 * the first screen's line, what each answer changes under the bar, the reveal's start line, its "why", the coach's
 * line and the goal's. Pure functions of the server's reads: StarterMatch, StarterWeek and every date are the
 * server's, and nothing here is kept on the phone.
 */

/** One screen of the first run: the two ways, a question, or the reveal. */
export type FirstRunStep = 'way' | 'experience' | 'place' | 'days' | 'goal' | 'reveal';

/** A question the first run asks, one a screen. */
export type FirstRunQuestion = 'experience' | 'place' | 'days' | 'goal';

/** The questions in order: where they train only while it is asked (a home program to start here is offered). */
export function questionsOf(askPlace: boolean): FirstRunQuestion[] {
  return askPlace ? ['experience', 'place', 'days', 'goal'] : ['experience', 'days', 'goal'];
}

/** Every screen in order, as each is a history entry: the two ways, the questions, the reveal. */
export function stepsOf(askPlace: boolean): FirstRunStep[] {
  return ['way', ...questionsOf(askPlace), 'reveal'];
}

/** The screen an address's `?step=` names, or the first screen for anything else (the place while it is not asked). */
export function stepFrom(value: string | null | undefined, askPlace: boolean): FirstRunStep {
  return (stepsOf(askPlace) as readonly string[]).includes(value ?? '')
    ? (value as FirstRunStep)
    : 'way';
}

/** "1 of 4": where a question stands among them. */
export function counterWords(question: FirstRunQuestion, askPlace: boolean): string {
  const questions = questionsOf(askPlace);
  const at = questions.indexOf(question) + 1;
  return $localize`${at}:at: of ${questions.length}:count:`;
}

/**
 * Under "Follow a program": "Four questions, then Rami’s program for you. Free.", with "Three" while where they
 * train is not asked, and "TB Gym’s program" while the coach's card names nobody.
 */
export function followWords(askPlace: boolean, coach: string | null): string {
  if (coach !== null) {
    return askPlace
      ? $localize`Four questions, then ${coach}:coach:’s program for you. Free.`
      : $localize`Three questions, then ${coach}:coach:’s program for you. Free.`;
  }
  return askPlace
    ? $localize`Four questions, then TB Gym’s program for you. Free.`
    : $localize`Three questions, then TB Gym’s program for you. Free.`;
}

/**
 * The program an experience points to (the first run's `matches`, StarterMatch 1.0 on the server): at the place
 * picked while it is asked, a gym's before one is picked; the free starter where the read names none.
 */
export function pointedTo(
  run: Pick<FirstRun, 'askPlace' | 'matches' | 'freeStarter'>,
  experience: TraineeExperience | null,
  place: TraineePlace | null,
): FirstRunProgram | null {
  if (experience === null) return null;
  const where = run.askPlace ? (place ?? 'Gym') : null;
  const match = run.matches.find(
    (each) => each.experience === experience && (each.place ?? null) === where,
  );
  return match?.program ?? run.freeStarter;
}

/** A program's listing in the programs read (its facts and week 1), or null when the read lacks it. */
export function listingOf(
  programs: readonly HouseProgram[] | null,
  listingId: string | null | undefined,
): HouseProgram | null {
  if (!programs || !listingId) return null;
  return programs.find((program) => program.listingId === listingId) ?? null;
}

/** "Day A: Goblet squat, Push-up and Plank.": week 1's first session's moves, in one quiet line; null with none. */
export function movesLine(program: HouseProgram | null, locale: string): string | null {
  const first = program?.sampleWeek[0];
  if (!first || first.exercises.length === 0) return null;
  const moves = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(
    first.exercises.map((exercise) => exercise.name),
  );
  return $localize`Day A: ${moves}:moves:.`;
}

/** The pairs of plates the bar holds while days are picked: one a session, up to the days picked. */
export function plannedPairs(days: number, program: FirstRunProgram | null): number {
  return program === null ? days : Math.min(days, program.sessionsAWeek);
}

/** A weekday's whole name in the reader's language. */
export function weekdayName(day: DayOfWeek, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(day), 12)),
  );
}

/** The days picked, in full and in the house's week order: "Monday, Wednesday and Friday". */
export function daysInFull(
  days: readonly DayOfWeek[],
  weekStartsOn: string | null | undefined,
  locale: string,
): string {
  const chosen = new Set(days);
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(
    weekDays(weekStartsOn)
      .filter((day) => chosen.has(day))
      .map((day) => weekdayName(day, locale)),
  );
}

/**
 * The line under the bar on "Which days suit you?", as days are picked against the sessions the program holds a
 * week: a second day asked for, another day while fewer than its sessions, the days read back once they match, and
 * the days past its sessions left for workouts of one's own. Empty while none is picked.
 */
export function daysLine(
  days: readonly DayOfWeek[],
  program: FirstRunProgram | null,
  weekStartsOn: string | null | undefined,
  locale: string,
): string {
  const count = days.length;
  if (count === 0) return '';
  const sessions = program?.sessionsAWeek ?? null;
  if (program === null || sessions === null || sessions < 2) {
    if (count < 2) return $localize`Pick a second day: two days at least.`;
    if (program !== null && sessions !== null && count > sessions) return moreDays(program);
    return $localize`${daysInFull(days, weekStartsOn, locale)}:days:. You can move them any week.`;
  }
  if (count < sessions) {
    return count === 1
      ? $localize`${program.name}:program: is ${sessions}:count: days a week. Can you find a second day?`
      : $localize`${program.name}:program: is ${sessions}:count: days a week. Can you find another day?`;
  }
  if (count === sessions) {
    const named = daysInFull(days, weekStartsOn, locale);
    return count === 2
      ? $localize`${named}:days:. Two is enough to start; you can move them any week.`
      : $localize`${named}:days:. You can move them any week.`;
  }
  return moreDays(program);
}

function moreDays(program: FirstRunProgram): string {
  return program.sessionsAWeek === 1
    ? $localize`${program.name}:program: has 1 session a week. Your other days can be workouts of your own.`
    : $localize`${program.name}:program: has ${program.sessionsAWeek}:count: sessions a week. Your other days can be workouts of your own.`;
}

/** The reveal's start line: "Starts today, Wed 2 Dec", "Starts tomorrow, Thu 3 Dec" or "Starts Sat 5 Dec". */
export function startLine(startsOn: string, today: string, locale: string): string {
  const day = houseDay(startsOn, locale, today);
  if (startsOn === today) return $localize`Starts today, ${day}:day:`;
  if (startsOn === addDays(today, 1)) return $localize`Starts tomorrow, ${day}:day:`;
  return $localize`Starts ${day}:day:`;
}

/**
 * The button beside the start line (item 5): "Start today instead" while the week starts later and the server says
 * today may be asked for; once today was asked for, "Start on Thu 3 Dec instead", back to the day it offered first.
 * Null with neither: the week starts today by the days chosen, or today is not on offer.
 */
export function startToggleWords(
  week: { readonly startsOn: string; readonly startTodayApplies: boolean },
  today: string,
  laterDay: string | null,
  locale: string,
): string | null {
  if (week.startsOn !== today) {
    return week.startTodayApplies ? $localize`Start today instead` : null;
  }
  return laterDay !== null && laterDay !== today
    ? $localize`Start on ${houseDay(laterDay, locale, today)}:day: instead`
    : null;
}

/** The reveal's line while where they train is not asked (item 5): the starter is written for a gym. */
export function revealHomeLead(): string {
  return $localize`Written for a gym. No home program yet.`;
}

/** "Start with Full Body Starter, free": the free starter beside a pick that needs Pro (item 6). */
export function startWithWords(starter: string): string {
  return $localize`Start with ${starter}:program:, free`;
}

/** "Day A": the heading of a program's first day the reveal shows to read, with no day to fall on (item 6). */
export function readDayHeading(letter: string): string {
  return $localize`Day ${letter}:letter:`;
}

/** The weekday a house date falls on. */
export function weekdayOf(date: string): DayOfWeek {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return WEEKDAYS[(day + 6) % 7];
}

/** "Day A · Thursday": a session of the week by its letter and the weekday it lands on. */
export function dayHeading(letter: string, date: string, locale: string): string {
  return $localize`Day ${letter}:letter: · ${weekdayName(weekdayOf(date), locale)}:day:`;
}

/** The session's letter under each weekday that holds one (the reveal's bar), from the server's dates. */
export function weekLetters(
  sessions: readonly { readonly letter: string; readonly date: string }[],
): Partial<Record<DayOfWeek, string>> {
  const letters: Partial<Record<DayOfWeek, string>> = {};
  for (const session of sessions) {
    const day = weekdayOf(session.date);
    letters[day] = letters[day] ? `${letters[day]}${session.letter}` : session.letter;
  }
  return letters;
}

/**
 * Why the program was picked, from how long they trained and StarterMatch's level fit: each true for every answer
 * that gives it ("you’ve trained for years" is not true of one year). A newcomer is never given a program below
 * their level, but every pair has its words.
 */
export function reasonWords(experience: TraineeExperience, levelFit: FirstRunLevelFit): string {
  const below = levelFit === 'Below';
  switch (experience) {
    case 'NeverOrNotForYears':
      return $localize`you’re starting fresh`;
    case 'UnderAYear':
      return $localize`you’ve trained for under a year`;
    case 'OneToThreeYears':
      return below
        ? $localize`you’ve trained for a year or more, and it’s the nearest TB Gym has to your level for now`
        : $localize`you’ve trained for a year or more`;
    case 'MoreThanThreeYears':
      return below
        ? $localize`you’ve trained for more than three years, and it’s the nearest TB Gym has to your level for now`
        : $localize`you’ve trained for more than three years`;
  }
}

/** The days clause after the reason, from the days chosen against the program's days a week; null with none given. */
export function daysClause(daysFit: FirstRunDaysFit, programDays: number): string | null {
  switch (daysFit) {
    case 'Same':
      return programDays === 1
        ? $localize`it’s 1 day a week, as you chose`
        : $localize`it’s ${programDays}:count: days a week, as you chose`;
    case 'Fewer':
      return $localize`it’s ${programDays}:count: days a week, more than you chose`;
    case 'More':
      return $localize`it leaves your other days for workouts of your own`;
    case 'NotGiven':
      return null;
  }
}

/** The days fit worked out here, as StarterMatch does, for a program the reveal shows beside the pick. */
export function daysFitOf(chosen: number, programDays: number): FirstRunDaysFit {
  if (chosen === 0) return 'NotGiven';
  return chosen < programDays ? 'Fewer' : chosen === programDays ? 'Same' : 'More';
}

/** What the reveal says of why: the pick's reason, or the free starter's beside a pick that needs Pro. */
export type FirstRunReason =
  | {
      readonly kind: 'pick';
      readonly experience: TraineeExperience;
      readonly levelFit: FirstRunLevelFit;
    }
  | { readonly kind: 'beside'; readonly pickName: string };

/**
 * "Why this one: you’re starting fresh, and it’s 2 days a week, as you chose." For the free starter beside a pick
 * that needs Pro: "Why this one: it’s free, while Strength Base 1 comes with Pro, and …".
 */
export function whyLine(
  reason: FirstRunReason,
  daysFit: FirstRunDaysFit,
  programDays: number,
): string {
  const why =
    reason.kind === 'pick'
      ? reasonWords(reason.experience, reason.levelFit)
      : $localize`it’s free, while ${reason.pickName}:program: comes with ${houseTierName('ProPlus')}:tier:`;
  const days = daysClause(daysFit, programDays);
  return days === null
    ? $localize`Why this one: ${why}:reason:.`
    : $localize`Why this one: ${why}:reason:, and ${days}:days:.`;
}

/** "Rami wrote it for exactly that start.", or TB Gym's coach while the card names nobody. */
export function wroteLine(coach: string | null): string {
  return coach === null
    ? $localize`TB Gym’s coach wrote it for exactly that start.`
    : $localize`${coach}:coach: wrote it for exactly that start.`;
}

/** The goal's line on the reveal; none for feeling fitter. */
export function goalLine(goal: TraineeGoal | null): string | null {
  switch (goal) {
    case 'LoseFat':
      return $localize`For losing fat, food matters as much as training.`;
    case 'BuildMuscle':
      return $localize`Then every muscle twice a week, a little heavier each time.`;
    case 'GetStronger':
      return $localize`Then the same moves, a little heavier each week.`;
    case 'FeelFitter':
    case null:
      return null;
  }
}

/** "· by Rami" after the program's name on the green card, or "· by TB Gym’s coach" while the card names nobody. */
export function byLine(coach: string | null): string {
  return coach === null ? $localize`· by TB Gym’s coach` : $localize`· by ${coach}:coach:`;
}

/** The end's refusals the page answers in its own way (CLI-032); anything else is said in its words. */
export type EndRefusalKind = 'start-day' | 'not-offered' | 'closed' | 'conflict' | 'key' | 'other';

export function endRefusalKind(code: string | null): EndRefusalKind {
  switch (code) {
    case 'first_run_start_day':
      return 'start-day';
    case 'first_run_not_offered':
      return 'not-offered';
    case 'first_run_closed':
      return 'closed';
    case 'concurrency_conflict':
      return 'conflict';
    case 'idempotency_conflict':
      return 'key';
    default:
      return 'other';
  }
}
