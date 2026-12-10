import type { TraineeGoal } from '../../core/api/api.models';
import { goalWords } from '../fasting/goal-words';

/**
 * The plate guide's words that depend on who reads (the trainee fix plan's CX17c; NUT-016): general guidance from two
 * public sources and the coachless plan's 3.6, with no person's data in it. The goal changes the order of its lines,
 * never an amount, and every line that words a goal comes through CX38a's `goalWords`.
 */

/** Lebanon's Cedar Food Guide, as FAO's page gives it (CX17c item 6), outside the app. */
export const CEDAR_GUIDE_URL =
  'https://www.fao.org/nutrition/education/dietary-guidelines/regions/countries/lebanon/en/';
/** Hoteit M et al., F1000Research 2021, 10:12, under CC BY 4.0 (CX17c item 5), outside the app. */
export const HOTEIT_URL = 'https://f1000research.com/articles/10-12';

/**
 * The goal's lines (CX17c item 3): "Losing fat? …" and "Building muscle? …" for everyone, the reader's own first when
 * their answer is to lose fat or to build muscle. While "I'm fasting" is on, `goalWords` gives both "Keep your strength
 * this month", said once, so no "Losing fat?" shows (Q14 (a)).
 */
export function plateGoalLines(goal: TraineeGoal | null, fasting: boolean): string[] {
  const order: readonly TraineeGoal[] =
    goal === 'BuildMuscle' ? ['BuildMuscle', 'LoseFat'] : ['LoseFat', 'BuildMuscle'];
  const lines: string[] = [];
  for (const each of order) {
    const line = goalWords(each, 'plate', fasting);
    if (line !== null && !lines.includes(line)) lines.push(line);
  }
  return lines;
}

/**
 * The Cedar guide's lead (CX17c item 6): its 2,000-calorie day while numbers show; an adult's day while they are off or
 * the check stands, since the check asks such a reader to keep away from calorie numbers.
 */
export function cedarLead(numbersShown: boolean): string {
  return numbersShown
    ? $localize`For a 2,000-calorie day, Lebanon’s Cedar Food Guide suggests:`
    : $localize`For an adult’s day, Lebanon’s Cedar Food Guide suggests:`;
}
