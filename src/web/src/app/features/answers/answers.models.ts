import type {
  DayOfWeek,
  TraineeAnswers,
  TraineeExperience,
  TraineeGoal,
  TraineePlace,
} from '../../core/api/api.models';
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
