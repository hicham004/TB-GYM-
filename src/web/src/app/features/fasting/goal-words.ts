import type { TraineeGoal } from '../../core/api/api.models';
import type { OwnTargetGoal } from '../../core/api/generated';
import { goalAim } from '../answers/answers.models';

/**
 * Which line words the goal:
 * - `aim`: the goal as CX13b words it after "You want" ("To lose fat").
 * - `reveal`: the first run's line under the program on the reveal (CX13c); none for feeling fitter.
 * - `target`: Food's daily target's goal (CX17b2), CX39a's Lose, Maintain or Gain, as "How this was worked out" names it.
 * - `plate`: the plate guide's line for a goal (CX17c): "Losing fat? …" or "Building muscle? …"; none for the others.
 */
export type GoalLine = 'aim' | 'reveal' | 'target' | 'plate';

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
    case 'plate':
      return plateLine(goal);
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

/**
 * The plate guide's line for a goal, off fasting (CX17c item 3): a goal changes the order of these lines, never an
 * amount; none for getting stronger or feeling fitter.
 */
function plateLine(goal: TraineeGoal): string | null {
  switch (goal) {
    case 'LoseFat':
      return $localize`Losing fat? Start each meal with the vegetables and the protein.`;
    case 'BuildMuscle':
      return $localize`Building muscle? Have a palm or two of protein at every meal.`;
    case 'GetStronger':
    case 'FeelFitter':
      return null;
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
