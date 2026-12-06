import type { TraineeGoal } from '../../core/api/api.models';
import type { OwnTargetGoal } from '../../core/api/generated';
import { goalAim } from '../answers/answers.models';

/**
 * Which line words the goal:
 * - `aim`: the goal as CX13b words it after "You want" ("To lose fat").
 * - `reveal`: the first run's line under the program on the reveal (CX13c); none for feeling fitter.
 * - `target`: Food's daily target's goal (CX17b2), CX39a's Lose, Maintain or Gain, as "How this was worked out" names it.
 *
 * A later line that exists only for losing fat (Food's, CX17c) joins here, and gets nothing while fasting.
 */
export type GoalLine = 'aim' | 'reveal' | 'target';

/** Every line that words the goal while "I'm fasting" is on (Q14 (a)): no "losing fat" words. */
export function keepYourStrength(): string {
  return $localize`:A goal line while fasting|Said in place of the goal while I'm fasting is on:Keep your strength this month`;
}

/**
 * The one function that words a goal (the trainee fix plan's CX38a, L95), on every line but a question's own choices,
 * which keep their words (`goalChoiceWords`), as Me's "Your answers" keeps the person's own answer with its Change.
 * While the switch is off it gives CX13b's and CX13c's words as they are; while it is on it gives "Keep your strength
 * this month" whatever the goal, so no "lose fat" or "losing fat" shows. Null where the line does not show.
 */
export function goalWords(
  goal: TraineeGoal | OwnTargetGoal | null,
  line: GoalLine,
  fasting: boolean,
): string | null {
  if (goal === null) return null;
  if (fasting) return keepYourStrength();
  if (goal === 'Lose' || goal === 'Maintain' || goal === 'Gain') return targetLine(goal);
  switch (line) {
    case 'aim':
    case 'target':
      return goalAim(goal);
    case 'reveal':
      return revealLine(goal);
  }
}

/** A daily target's goal, off fasting (CX17b2): the set-up's choices keep their own first-person words. */
function targetLine(goal: OwnTargetGoal): string {
  switch (goal) {
    case 'Lose':
      return $localize`:A daily target's goal:Lose weight`;
    case 'Maintain':
      return $localize`:A daily target's goal:Keep your weight`;
    case 'Gain':
      return $localize`:A daily target's goal:Gain weight`;
  }
}

/** The goal's line on the reveal, off fasting (CX13c); none for feeling fitter. */
function revealLine(goal: TraineeGoal): string | null {
  switch (goal) {
    case 'LoseFat':
      return $localize`For losing fat, food matters as much as training.`;
    case 'BuildMuscle':
      return $localize`Then every muscle twice a week, a little heavier each time.`;
    case 'GetStronger':
      return $localize`Then the same moves, a little heavier each week.`;
    case 'FeelFitter':
      return null;
  }
}
