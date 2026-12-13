import type {
  BodyweightUnit,
  DayOfWeek,
  TraineeAnswers,
  TraineeExperience,
  TraineeGoal,
  TraineePlace,
} from '../../core/api/api.models';
import { toTraineeAnswers } from '../../core/api/api-client';
import type {
  ChangeTraineeAnswersRequest,
  FirstRunDaysFit,
  FirstRunLevelFit,
  FirstRunPlaceFit,
  FirstRunPreviewRequest,
  FirstRunPreviewView,
  FirstRunProgramView,
  FirstRunView,
} from '../../core/api/generated';
import { weekDays, WEEKDAYS } from '../../ui/week-bar';

/**
 * A trainee's answers in words (the trainee fix plan's CX13b; the coachless plan's 3.3): each code's words as
 * the questions list them, the days as the house's week orders them, and the staff's read-only card. The server
 * keeps the answers as codes (CLI-032) and decides everything; nothing here is kept on the phone.
 */

/** How long a trainee has trained, in the order the question lists them. */
export const EXPERIENCES: readonly TraineeExperience[] = [
  'NeverOrNotForYears',
  'UnderAYear',
  'OneToThreeYears',
  'MoreThanThreeYears',
];

/** Where a trainee trains, in the order the question lists them. */
export const PLACES: readonly TraineePlace[] = ['Gym', 'HomeWithDumbbells', 'HomeWithNothing'];

/** What a trainee wants most, in the order the question lists them. */
export const GOALS: readonly TraineeGoal[] = [
  'LoseFat',
  'BuildMuscle',
  'GetStronger',
  'FeelFitter',
];

/** An answer to "How long have you trained?". */
export function experienceWords(experience: TraineeExperience): string {
  switch (experience) {
    case 'NeverOrNotForYears':
      return $localize`Never, or not for years`;
    case 'UnderAYear':
      return $localize`Under a year`;
    case 'OneToThreeYears':
      return $localize`One to three years`;
    case 'MoreThanThreeYears':
      return $localize`More than three years`;
  }
}

/** An answer to "Where will you train?". */
export function placeWords(place: TraineePlace): string {
  switch (place) {
    case 'Gym':
      return $localize`A gym`;
    case 'HomeWithDumbbells':
      return $localize`At home, with dumbbells`;
    case 'HomeWithNothing':
      return $localize`At home, with nothing`;
  }
}

/** Where they train, as a sentence about them reads it: "Trains · At a gym". */
export function placeWhere(place: TraineePlace): string {
  return place === 'Gym' ? $localize`At a gym` : placeWords(place);
}

/** An answer to "What do you want most?" as its own choice reads it; CX38a's `goalWords` will word every other goal line. */
export function goalChoiceWords(goal: TraineeGoal): string {
  switch (goal) {
    case 'LoseFat':
      return $localize`Lose fat`;
    case 'BuildMuscle':
      return $localize`Build muscle`;
    case 'GetStronger':
      return $localize`Get stronger`;
    case 'FeelFitter':
      return $localize`Feel fitter`;
  }
}

/** The goal as an aim, after "You want" or "Wants": "To lose fat". */
export function goalAim(goal: TraineeGoal): string {
  switch (goal) {
    case 'LoseFat':
      return $localize`To lose fat`;
    case 'BuildMuscle':
      return $localize`To build muscle`;
    case 'GetStronger':
      return $localize`To get stronger`;
    case 'FeelFitter':
      return $localize`To feel fitter`;
  }
}

/** A day of 2024-01-01's week (a Monday), at UTC noon, to read its name in the reader's language. */
function sample(day: DayOfWeek): Date {
  return new Date(Date.UTC(2024, 0, 1 + WEEKDAYS.indexOf(day), 12));
}

/**
 * The days chosen, by their short names in the reader's language and in the house's week order: "Thu, Sat".
 * All seven read "Every day".
 */
export function chosenDaysWords(
  days: readonly DayOfWeek[],
  weekStartsOn: string | null | undefined,
  locale: string,
): string {
  const chosen = new Set(days);
  if (WEEKDAYS.every((day) => chosen.has(day))) return $localize`Every day`;
  const short = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const names = weekDays(weekStartsOn)
    .filter((day) => chosen.has(day))
    .map((day) => short.format(sample(day)));
  return new Intl.ListFormat(locale, { style: 'short', type: 'unit' }).format(names);
}

/** A number of days a week kept alone: "3 days a week" (2 to 7, so never one). */
export function daysAWeekWords(count: number, locale: string): string {
  const days = new Intl.NumberFormat(locale).format(count);
  return $localize`${days}:count: days a week`;
}

/**
 * The days a week as they are kept: the days chosen ("Thu, Sat"), a count kept alone ("3 days a week") or the
 * "Not sure yet" mark; null while none is.
 */
export function daysAnswerWords(
  answers: TraineeAnswers,
  weekStartsOn: string | null | undefined,
  locale: string,
): string | null {
  if (answers.days.length > 0) return chosenDaysWords(answers.days, weekStartsOn, locale);
  if (answers.daysPerWeek !== null) return daysAWeekWords(answers.daysPerWeek, locale);
  if (answers.daysPerWeekNotSure) return $localize`Not sure yet`;
  return null;
}

/** Whether any answer is kept, the days a week's mark among them. */
export function anyAnswerKept(answers: TraineeAnswers): boolean {
  return (
    answers.experience !== null ||
    answers.place !== null ||
    answers.days.length > 0 ||
    answers.daysPerWeek !== null ||
    answers.daysPerWeekNotSure ||
    answers.goal !== null
  );
}

/** What a missing answer reads. */
export function notAnsweredYet(): string {
  return $localize`Not answered yet`;
}

/** One answer on the staff's card: what it is, and its words or null while it is not given. */
export interface TheirAnswerRow {
  readonly key: 'experience' | 'place' | 'days' | 'goal';
  readonly label: string;
  readonly value: string | null;
}

/**
 * The staff's read-only card, "Their answers" (UI plan C3): how long they have trained, where (only once kept,
 * since the question is not always asked), their days and what they want.
 */
export function theirAnswerRows(
  answers: TraineeAnswers,
  weekStartsOn: string | null | undefined,
  locale: string,
): TheirAnswerRow[] {
  const rows: TheirAnswerRow[] = [
    {
      key: 'experience',
      label: $localize`Trained`,
      value: answers.experience === null ? null : experienceWords(answers.experience),
    },
  ];
  if (answers.place !== null) {
    rows.push({ key: 'place', label: $localize`Trains`, value: placeWhere(answers.place) });
  }
  rows.push(
    {
      key: 'days',
      label: $localize`Days`,
      value: daysAnswerWords(answers, weekStartsOn, locale),
    },
    {
      key: 'goal',
      label: $localize`Wants`,
      value: answers.goal === null ? null : goalAim(answers.goal),
    },
  );
  return rows;
}

// ---------- Your answers (CX13b2) ----------

/** No answer kept: what a profile without answers reads as, and the first run's start. */
export const NO_ANSWERS: TraineeAnswers = {
  experience: null,
  place: null,
  days: [],
  daysPerWeek: null,
  daysPerWeekNotSure: false,
  goal: null,
};

/** One of the four questions a trainee answers (CLI-032), on Your answers and in the first run (CX13c). */
export type AnswerQuestionKey = 'experience' | 'place' | 'days' | 'goal';

/** A row of Your answers: one of the four answers, or the gym's plates (the account's kg or lb, CLI-017). */
export type YourAnswerKey = AnswerQuestionKey | 'unit';

/** A question as it is asked (the coachless plan's 3.3), and the title of its sheet. */
export function questionWords(key: YourAnswerKey): string {
  switch (key) {
    case 'experience':
      return $localize`How long have you trained?`;
    case 'place':
      return $localize`Where will you train?`;
    case 'days':
      return $localize`Which days suit you?`;
    case 'goal':
      return $localize`What do you want most?`;
    case 'unit':
      return $localize`Your gym’s plates: kg or lb`;
  }
}

/** One row of Your answers: what it is, its words (null while not given), what it is used for, and its Change. */
export interface YourAnswerRow {
  readonly key: YourAnswerKey;
  readonly label: string;
  readonly value: string | null;
  /** What the answer is used for; the plates' own line says what the unit does. */
  readonly use: string;
  /** What follows "Change" in the button's name: "Change your days". */
  readonly changeName: string;
}

export interface YourAnswerOptions {
  /** Whether the first run asks where they train (a home program is offered, CX13a's `askPlace`). */
  readonly placeAsked: boolean;
  /** The account's chosen kg or lb, or null while never chosen (CLI-017). */
  readonly unit: BodyweightUnit | null;
  /** The reader's Food holds the plate guide (Pro and Max, CX17c), whose goal lines read the goal. */
  readonly plateGuide?: boolean;
  readonly weekStartsOn: string | null | undefined;
  readonly locale: string;
}

/**
 * Your answers' rows (UI plan M8; the coachless plan's R12): each answer with what the first run uses it for, where
 * they train only while it is asked or kept, and the gym's plates last.
 */
export function yourAnswerRows(
  answers: TraineeAnswers,
  options: YourAnswerOptions,
): YourAnswerRow[] {
  const rows: YourAnswerRow[] = [
    {
      key: 'experience',
      label: $localize`You’ve trained`,
      value: answers.experience === null ? null : experienceWords(answers.experience),
      use: $localize`Used to pick your program`,
      changeName: $localize`how long you’ve trained`,
    },
  ];
  if (options.placeAsked || answers.place !== null) {
    rows.push({
      key: 'place',
      label: $localize`Where you train`,
      value: answers.place === null ? null : placeWhere(answers.place),
      use: $localize`Used to pick your program’s moves`,
      changeName: $localize`where you train`,
    });
  }
  rows.push(
    {
      key: 'days',
      label: $localize`Your days`,
      value: daysAnswerWords(answers, options.weekStartsOn, options.locale),
      // The chosen weekdays also make the calendar file (CX29b1, L420).
      use: $localize`Used for your week and reminders`,
      changeName: $localize`your days`,
    },
    {
      key: 'goal',
      label: $localize`You want`,
      value: answers.goal === null ? null : goalAim(answers.goal),
      use: options.plateGuide
        ? $localize`Used to explain your program and your plate`
        : $localize`Used to explain your program`,
      changeName: $localize`what you want`,
    },
    {
      key: 'unit',
      label: $localize`Your gym’s plates`,
      value: options.unit === null ? $localize`Not chosen yet` : unitStamp(options.unit),
      use: options.unit === null ? $localize`Asked at your first weighted set` : unitLine(),
      changeName: $localize`your gym’s plates`,
    },
  );
  return rows;
}

/** "kg" or "lb". */
export function unitStamp(unit: BodyweightUnit): string {
  return unit === 'Pound' ? $localize`lb` : $localize`kg`;
}

/** Me's own line under a chosen unit (CX01), said again beside the gym's plates. */
export function unitLine(): string {
  return $localize`Body weight and lifting weights start in this unit. You can switch inside a workout.`;
}

/** The fewest days a week the days are kept with (CLI-032's two). */
export const FEWEST_DAYS = 2;

/** The refusal of fewer than two days, in the server's words. */
export function twoDaysWords(): string {
  return $localize`Choose two days or more.`;
}

/**
 * The answers with one question's answer taken from a sheet's draft. The days replace a count or the mark only once
 * two or more are picked; with fewer the days a week stay as they are kept.
 */
export function withAnswer(
  answers: TraineeAnswers,
  key: AnswerQuestionKey,
  draft: TraineeAnswers,
): TraineeAnswers {
  switch (key) {
    case 'experience':
      return { ...answers, experience: draft.experience };
    case 'place':
      return { ...answers, place: draft.place };
    case 'goal':
      return { ...answers, goal: draft.goal };
    case 'days':
      return draft.days.length >= FEWEST_DAYS
        ? {
            ...answers,
            days: draft.days,
            daysPerWeek: draft.days.length,
            daysPerWeekNotSure: false,
          }
        : answers;
  }
}

/** Whether a draft would change the answer to `key`; days compare as sets. */
export function answerChanged(
  answers: TraineeAnswers,
  key: AnswerQuestionKey,
  draft: TraineeAnswers,
): boolean {
  const next = withAnswer(answers, key, draft);
  if (key !== 'days') return next[key] !== answers[key];
  const before = new Set(answers.days);
  return next.days.length !== answers.days.length || next.days.some((day) => !before.has(day));
}

/**
 * The change request (CX13a's `PUT …/me/answers`): the answers as they now stand, with the days a week sent one way
 * of three (the days, else a count alone, else the mark), and the profile's version read.
 */
export function toChangeRequest(
  answers: TraineeAnswers,
  version: number,
): ChangeTraineeAnswersRequest {
  const days = answers.days.length > 0;
  return {
    experience: answers.experience,
    place: answers.place,
    days: days ? [...answers.days] : null,
    daysPerWeek: days ? null : answers.daysPerWeek,
    daysPerWeekNotSure: !days && answers.daysPerWeekNotSure ? true : null,
    goal: answers.goal,
    version,
  };
}

/**
 * The reveal's read with these answers (CX13a's preview, which writes nothing), or null while they are not whole:
 * how long they trained, two days or more and a goal, and where they train while it is asked or kept.
 */
export function toPreviewRequest(
  answers: TraineeAnswers,
  placeNeeded: boolean,
): FirstRunPreviewRequest | null {
  if (answers.experience === null || answers.goal === null) return null;
  if (answers.days.length < FEWEST_DAYS) return null;
  if (placeNeeded && answers.place === null) return null;
  return {
    experience: answers.experience,
    place: placeNeeded ? answers.place : null,
    days: [...answers.days],
    goal: answers.goal,
  };
}

/** "Your program keeps running. {name} is on Programs for after it." */
export function programKeepsRunning(name: string): string {
  return $localize`Your program keeps running. ${name}:program: is on Programs for after it.`;
}

// ---------- the first run's reads, owned (CX13a) ----------

/** A program the first run names. */
export interface FirstRunProgram {
  readonly listingId: string;
  readonly name: string;
  readonly startsHere: boolean;
  readonly readsMaxes: boolean;
  readonly sessionsAWeek: number;
}

/** The first run's read (`GET …/me/first-run`), for a current trainee of the house whom Max does not coach. */
export interface FirstRun {
  readonly due: boolean;
  readonly mayRun: boolean;
  readonly ended: boolean;
  /** The starter they follow now, or null. */
  readonly following: {
    readonly followId: string;
    readonly listingId: string;
    readonly name: string;
  } | null;
  /** Whether where they train is asked: a start-here program at home is offered. */
  readonly askPlace: boolean;
  readonly today: string;
  readonly weekStartsOn: DayOfWeek;
  readonly startsOn: string | null;
  readonly freeStarter: FirstRunProgram | null;
  readonly matches: readonly {
    readonly experience: TraineeExperience;
    readonly place: TraineePlace | null;
    readonly program: FirstRunProgram | null;
  }[];
  readonly rule: string;
  readonly ruleVersion: string;
  readonly version: number;
  readonly answers: TraineeAnswers;
}

/** The reveal's read with a set of answers (`POST …/me/first-run/preview`). */
export interface FirstRunPreview {
  readonly pick: FirstRunProgram | null;
  readonly levelFit: FirstRunLevelFit | null;
  readonly placeFit: FirstRunPlaceFit | null;
  readonly daysFit: FirstRunDaysFit | null;
  readonly freeStarter: FirstRunProgram | null;
  readonly rule: string;
  readonly ruleVersion: string;
  readonly week: {
    readonly listingId: string;
    readonly startsOn: string;
    readonly startTodayApplies: boolean;
    readonly sessions: readonly {
      readonly letter: string;
      readonly sessionId: string;
      readonly name: string;
      readonly date: string;
    }[];
    readonly placing: string;
    readonly placingVersion: string;
  } | null;
}

function toProgram(value: FirstRunProgramView | null | undefined): FirstRunProgram | null {
  return value ? { ...value, sessionsAWeek: Number(value.sessionsAWeek) } : null;
}

export function toFirstRun(value: FirstRunView): FirstRun {
  return {
    due: value.due,
    mayRun: value.mayRun,
    ended: value.ended,
    following: value.following ?? null,
    askPlace: value.askPlace,
    today: value.today,
    weekStartsOn: value.weekStartsOn,
    startsOn: value.startsOn ?? null,
    freeStarter: toProgram(value.freeStarter),
    matches: value.matches.map((match) => ({
      experience: match.experience,
      place: match.place ?? null,
      program: toProgram(match.program),
    })),
    rule: value.rule,
    ruleVersion: value.ruleVersion,
    version: Number(value.version),
    answers: toTraineeAnswers(value.answers) ?? NO_ANSWERS,
  };
}

export function toFirstRunPreview(value: FirstRunPreviewView): FirstRunPreview {
  return {
    pick: toProgram(value.pick),
    levelFit: value.levelFit ?? null,
    placeFit: value.placeFit ?? null,
    daysFit: value.daysFit ?? null,
    freeStarter: toProgram(value.freeStarter),
    rule: value.rule,
    ruleVersion: value.ruleVersion,
    week: value.week ? { ...value.week, sessions: value.week.sessions } : null,
  };
}
