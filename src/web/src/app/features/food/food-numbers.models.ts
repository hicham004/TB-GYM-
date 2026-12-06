import { formatDate, formatNumber } from '@angular/common';
import type {
  FormulaSex,
  OccupationActivityType,
  OwnNumbersView,
  OwnTargetGoal,
  OwnTargetGuard,
  OwnTargetPartRole,
  OwnTargetView,
  OwnTargetWeeklyCheckView,
} from '../../core/api/generated';
import type { SegmentOption } from '../../ui/segmented-control';
import {
  bodyweightShown,
  CENTIMETERS_PER_INCH,
  HEIGHT_CM,
  type MassUnit,
  POUNDS_TO_KILOGRAMS,
  rangeInOtherUnit,
} from '../../core/units/body-units';
import { goalWords } from '../fasting/goal-words';
import { dayWords, decimal, kcalNumber, kcalWords } from './food-page.models';

/**
 * Pro's numbers on Food (the trainee fix plan's CX17b2, NUT-017, NUT-018): the words for CX39a's target and CX39b's weekly
 * moves, in the second person. The server sends codes and numbers (CX39a's L121) and every figure here is its own: this
 * file rounds as the server's words do (kcal and grams whole, a body weight to one decimal) and joins words, nothing more.
 * None of it is kept, logged or counted.
 */

/** The plan's one fixed sentence for a floor (the coachless plan's 3.6), never in a warning tone. */
export function asLowAsItGoes(): string {
  return $localize`:Food; a target at its floor, never a warning:This is as low as TB Gym goes. A dietitian can set a plan for you.`;
}

/** LowBmi's sentence: below a BMI of 18.5 every goal keeps the weight steady. */
export function lowBmiWords(): string {
  return $localize`:Food; a target held by a low BMI:At your weight, your target keeps it steady. A dietitian can set a plan for you.`;
}

/** One line of the section: its words, and whether Get help follows it (a floor's or a low BMI's). */
export interface NumbersLine {
  readonly text: string;
  readonly getHelp: boolean;
}

/** The guard's sentence, with Get help; none where no guard bound. */
export function guardLine(guard: OwnTargetGuard | null): NumbersLine | null {
  switch (guard) {
    case 'SexFloor':
    case 'RestingFloor':
    case 'DeficitCap':
      return { text: asLowAsItGoes(), getHelp: true };
    case 'LowBmi':
      return { text: lowBmiWords(), getHelp: true };
    default:
      return null;
  }
}

/** Whole grams with a no-break space: "92 g". */
export function wholeGrams(value: number, locale: string): string {
  return $localize`:Food; whole grams, always with their unit:${formatNumber(Math.round(value), locale, '1.0-0')}:grams:\u00a0g`;
}

/** "Protein · 92 g of 125 g", or "Protein · 92 g" with no protein target. */
export function proteinLine(eaten: number, target: number | null, locale: string): string {
  return target === null
    ? $localize`:Food; the day's protein with no target:Protein · ${wholeGrams(eaten, locale)}:eaten:`
    : $localize`:Food; the day's protein of its target:Protein · ${wholeGrams(eaten, locale)}:eaten: of ${wholeGrams(target, locale)}:target:`;
}

/** "Calories · 647 kcal of 2,050 kcal": the one calorie number the read shows. */
export function caloriesLine(eaten: number, target: number, locale: string): string {
  return $localize`:Food; the day's calories of its target:Calories · ${kcalWords(eaten, locale)}:eaten: of ${kcalWords(target, locale)}:target:`;
}

/** Under protein while a BMI above 30 leaves it to a dietitian (`AdjustedWeightNeeded`). */
export function noProteinTargetWords(): string {
  return $localize`No protein target at your weight yet: a dietitian sets that one.`;
}

/** Under the calories while a number of one's own is in force. */
export function ownNumberWords(workedOut: number, locale: string): string {
  return $localize`:Food; a number of one's own, with TB Gym's under it:Your own number. TB Gym worked out ${kcalWords(workedOut, locale)}:kcal:.`;
}

/** In the week's place while a number of one's own is in force (CX39b weighs no week for it). */
export function ownNumberWeekWords(): string {
  return $localize`Your own number doesn’t move each week.`;
}

/**
 * The week's move from the read's latest check (CX39b), shown only for the house week it weighed: "This week" is said of
 * this week alone. A floor that held or stopped the move adds the plan's sentence, a low BMI its own.
 */
export function weekLines(
  check: OwnTargetWeeklyCheckView | null | undefined,
  weekStart: string,
  locale: string,
): readonly NumbersLine[] {
  if (!check || check.weekStart !== weekStart) return [];
  const lines: NumbersLine[] = [];
  const say = (text: string) => lines.push({ text, getHelp: false });
  const stays = $localize`This week your target stays the same.`;
  switch (check.outcome) {
    case 'Moved': {
      const move = decimal(check.moveCalories) ?? 0;
      const size = kcalWords(Math.abs(move), locale);
      say(
        move < 0
          ? $localize`:Food; the week's move down:This week your target moved down ${size}:kcal:, from your weigh-ins and what you logged in the two weeks before.`
          : $localize`:Food; the week's move up:This week your target moved up ${size}:kcal:, from your weigh-ins and what you logged in the two weeks before.`,
      );
      if (check.stoppedAtFloor) lines.push({ text: asLowAsItGoes(), getHelp: true });
      break;
    }
    case 'Held':
      say(stays);
      break;
    case 'PausedWeighIns':
      say(
        $localize`This week your target stays the same: it moves only with a few weigh-ins in two weeks.`,
      );
      break;
    case 'PausedFood':
      say(
        $localize`This week your target stays the same: it moves only when most days are logged.`,
      );
      break;
    case 'AtFloor':
      say(stays);
      lines.push({ text: asLowAsItGoes(), getHelp: true });
      break;
    default:
      return [];
  }
  if (check.guard === 'LowBmi') lines.push({ text: lowBmiWords(), getHelp: true });
  return lines;
}

/** A row of "How this was worked out": what it is, its value, and the method's key and version as the read sends them. */
export interface HowRow {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly method: string | null;
}

export interface HowWords {
  /** "From your answers of Thu 3 Dec and your weigh-in of Wed 2 Dec." */
  readonly from: string;
  readonly rows: readonly HowRow[];
}

/** A weight in the person's unit to one decimal, as Progress shows a weigh-in (PRG-001): "78.0 kg", "171.6 lb". */
export function weightWords(kilograms: number, unit: MassUnit, locale: string): string {
  // The read sends kilograms; the person reads their own unit, written, as Progress shows every weigh-in.
  return unit === 'Pound'
    ? $localize`:Food; a body weight in pounds:${bodyweightShown(kilograms / POUNDS_TO_KILOGRAMS, locale)}:weight: lb`
    : $localize`:Food; a body weight in kilograms:${bodyweightShown(kilograms, locale)}:weight: kg`;
}

/** "Female", "Male", or what no answer means to the formula. */
export function sexWords(sex: FormulaSex | null): string {
  switch (sex) {
    case 'Female':
      return $localize`Female`;
    case 'Male':
      return $localize`Male`;
    default:
      return $localize`Not given, so the formula uses its figure for men`;
  }
}

/** The set-up's kinds of day: version 2's four, in the second person (the coach's sheet keeps "On their feet"). */
export interface KindOfDay {
  readonly value: OccupationActivityType;
  readonly label: string;
  readonly hint: string;
}

export function kindsOfDay(): readonly KindOfDay[] {
  return [
    {
      value: 'Seated',
      label: $localize`Seated`,
      hint: $localize`Mostly sitting: a desk, driving.`,
    },
    { value: 'Mixed', label: $localize`Mixed`, hint: $localize`Up and about for part of the day.` },
    {
      value: 'OnTheirFeet',
      label: $localize`On your feet`,
      hint: $localize`Teaching, retail, nursing, serving.`,
    },
    {
      value: 'HeavyManual',
      label: $localize`Heavy manual`,
      hint: $localize`Building, farm, moving loads.`,
    },
  ];
}

function kindWords(kind: OccupationActivityType): string {
  return kindsOfDay().find((each) => each.value === kind)?.label ?? kind;
}

/** "Sex used by the formula": no answer sends no sex. */
export type SexAnswer = FormulaSex | 'none';

export function sexChoices(): readonly SegmentOption[] {
  return [
    { value: 'Female', label: $localize`Female` },
    { value: 'Male', label: $localize`Male` },
    { value: 'none', label: $localize`Prefer not to say` },
  ];
}

/** The set-up's goals, its choices' own words: they stay as they are while fasting (CX38a L95). */
export function goalChoices(): readonly SegmentOption[] {
  return [
    { value: 'Lose', label: $localize`Lose weight` },
    { value: 'Maintain', label: $localize`Keep my weight` },
    { value: 'Gain', label: $localize`Gain weight` },
  ];
}

/** The paces CX39a takes, a share of body weight a week: Lose 0.25, 0.5 or 0.75; Gain 0.25 or 0.5; none to keep it. */
export function pacesFor(goal: OwnTargetGoal | null): readonly number[] {
  switch (goal) {
    case 'Lose':
      return [0.25, 0.5, 0.75];
    case 'Gain':
      return [0.25, 0.5];
    default:
      return [];
  }
}

/** The pace picked when a goal is chosen and the one held does not fit it (the server's first pick: 0.5 and 0.25). */
export function paceAfterGoal(goal: OwnTargetGoal | null, held: number | null): number | null {
  const paces = pacesFor(goal);
  if (paces.length === 0) return null;
  if (held !== null && paces.includes(held)) return held;
  return goal === 'Lose' ? 0.5 : 0.25;
}

export function percentWords(value: number, locale: string): string {
  return $localize`:Food; a pace as a percent:${formatNumber(value, locale, '1.0-2')}:percent:%`;
}

function partWords(
  role: OwnTargetPartRole,
  value: number,
  locale: string,
): Omit<HowRow, 'key' | 'method'> {
  switch (role) {
    case 'RestingEstimate':
      return { label: $localize`What your body burns at rest`, value: kcalWords(value, locale) };
    case 'Activity':
      return {
        label: $localize`How active you are`,
        value: $localize`:Food; the activity multiplier:× ${formatNumber(value, locale, '1.2-3')}:multiplier:`,
      };
    case 'Burn':
      return { label: $localize`What you burn in a day`, value: kcalWords(value, locale) };
    case 'GoalAdjustment': {
      const rounded = Math.round(value);
      const size = kcalNumber(Math.abs(rounded), locale);
      return {
        label: $localize`For your goal`,
        value:
          rounded < 0
            ? $localize`:Food; a daily cut for the goal:−${size}:kcal: kcal a day`
            : rounded > 0
              ? $localize`:Food; a daily rise for the goal:+${size}:kcal: kcal a day`
              : $localize`:Food; no change for the goal:0 kcal a day`,
      };
    }
  }
}

function floorWords(kind: OwnTargetGuard): string {
  return kind === 'RestingFloor'
    ? $localize`What your body burns at rest. TB Gym never sets a target under it.`
    : $localize`TB Gym never sets a target under 1,200 kcal a day for women, or 1,500 for men or when sex isn’t given.`;
}

/**
 * "How this was worked out" (CX17b2 item 2), from the read's parts and inputs in its order: the day each was given, each
 * input with its unit, each part with its method's key and version as sent, the floor, protein, then the number shown.
 * A number of one's own explains TB Gym's target under it. The goal's line is `goalWords`'s, so while fasting it reads
 * "Keep your strength this month" and names no pace.
 */
export function howWords(
  target: OwnTargetView,
  unit: MassUnit,
  fasting: boolean,
  today: string,
  locale: string,
): HowWords | null {
  const workedOut = target.kind === 'OwnNumber' ? target.over : target;
  const working = workedOut?.working;
  if (!workedOut || !working) return null;
  const inputs = working.inputs;
  const weight = decimal(inputs.weightKilograms) ?? 0;
  const height = decimal(inputs.heightCentimeters) ?? 0;
  const steps = decimal(inputs.averageDailySteps) ?? 0;
  const workouts = decimal(inputs.workoutsPerWeek) ?? 0;
  const pace = decimal(working.pacePercent);
  const goal = goalWords(working.goal, 'target', fasting) ?? '';
  const rows: HowRow[] = [
    {
      key: 'weight',
      label: $localize`Your weight`,
      value: weightWords(weight, unit, locale),
      method: null,
    },
    {
      key: 'height',
      label: $localize`Your height`,
      value:
        inputs.heightSource === 'Profile'
          ? $localize`:Food; a height from the profile:${formatNumber(height, locale, '1.0-1')}:height: cm, from your profile`
          : $localize`:Food; a height given with the answers:${formatNumber(height, locale, '1.0-1')}:height: cm`,
      method: null,
    },
    {
      key: 'age',
      label: $localize`Your age`,
      value: $localize`:Food; an age in years:${formatNumber(decimal(inputs.ageYears) ?? 0, locale, '1.0-0')}:age: years`,
      method: null,
    },
    {
      key: 'sex',
      label: $localize`Sex used by the formula`,
      value: sexWords(inputs.sex),
      method: null,
    },
    {
      key: 'kind',
      label: $localize`Your kind of day`,
      value: kindWords(inputs.kindOfWork),
      method: null,
    },
    {
      key: 'steps',
      label: $localize`Steps a day, on average`,
      value: formatNumber(steps, locale, '1.0-0'),
      method: null,
    },
    {
      key: 'workouts',
      label: $localize`Workouts a week`,
      value: formatNumber(workouts, locale, '1.0-0'),
      method: null,
    },
    {
      key: 'goal',
      label: $localize`Your goal`,
      value:
        fasting || pace === null
          ? goal
          : $localize`:Food; a goal with its pace:${goal}:goal:, ${percentWords(pace, locale)}:pace: of your weight a week`,
      method: null,
    },
    ...working.parts.map((part) => ({
      key: part.role,
      ...partWords(part.role, decimal(part.value) ?? 0, locale),
      method: `${part.key} ${part.version}`,
    })),
    {
      key: 'floor',
      label: $localize`Your floor`,
      value: $localize`:Food; the floor:${kcalWords(decimal(workedOut.floorCalories) ?? 0, locale)}:kcal: a day. ${floorWords(workedOut.floorKind)}:why:`,
      method: null,
    },
    {
      key: 'protein',
      label: $localize`Protein`,
      value: proteinHow(workedOut, decimal(working.proteinGramsPerKilogram) ?? 0, locale),
      method: null,
    },
    {
      key: 'target',
      label: $localize`Your daily target`,
      value: $localize`:Food; the target as worked out:${kcalWords(decimal(workedOut.shownCaloriesAsSet) ?? 0, locale)}:kcal:, to the nearest 50 kcal`,
      method: `${workedOut.methodKey} ${workedOut.methodVersion}`,
    },
  ];
  return {
    from: $localize`:Food; when the target's answers and weigh-in were given:From your answers of ${dayWords(workedOut.effectiveOn, today, locale)}:answered: and your weigh-in of ${dayWords(inputs.weighInDate, today, locale)}:weighed:.`,
    rows,
  };
}

function proteinHow(target: OwnTargetView, perKilogram: number, locale: string): string {
  const grams = decimal(target.proteinGrams);
  if (grams === null) {
    return $localize`No target above a BMI of 30 until a dietitian sets it.`;
  }
  return $localize`:Food; protein as worked out:${formatNumber(perKilogram, locale, '1.1-1')}:rate: g for each kg of your weight: ${wholeGrams(grams, locale)}:grams: a day`;
}

/** The section as Food draws it on Pro, and on Max on a day no meal plan covers. */
export interface NumbersSection {
  readonly protein: string;
  /** Under protein with no protein target (`AdjustedWeightNeeded`). */
  readonly noProtein: string | null;
  readonly calories: string;
  /** "Your own number. TB Gym worked out 2,050 kcal." while one is in force. */
  readonly own: string | null;
  readonly lines: readonly NumbersLine[];
  readonly how: HowWords | null;
  /** The number of one's own in force, the own-number sheet's start. */
  readonly ownCalories: number | null;
}

/** The day's figures the section needs, from CX17a's read (the day's totals and its target). */
export interface DayFigures {
  readonly today: string;
  readonly weekStart: string;
  readonly eatenCalories: number;
  readonly eatenProtein: number;
  /** The day's target from the food log's read; the target read's own number stands in while the day is read again. */
  readonly calories: number;
  readonly protein: number | null;
}

/**
 * "Your numbers." from the target read and the day: protein first, the calories as one number, then what the target is
 * (a number of one's own with TB Gym's under it), the guard's sentence while no week was weighed for it, the week's
 * move, and how it was worked out. No percent, no "over", nothing red.
 */
export function numbersSection(
  numbers: OwnNumbersView,
  day: DayFigures,
  unit: MassUnit,
  fasting: boolean,
  locale: string,
): NumbersSection | null {
  const target = numbers.target;
  if (!target) return null;
  const own = target.kind === 'OwnNumber';
  const workedOut = own ? target.over : target;
  const lines: NumbersLine[] = [];
  if (own) {
    lines.push({ text: ownNumberWeekWords(), getHelp: false });
  } else {
    // A guard bound when the target was set; once a week is weighed, the week's sentences say what holds it.
    const guard = numbers.latestWeeklyCheck ? null : guardLine(target.guard);
    if (guard) lines.push(guard);
    lines.push(...weekLines(numbers.latestWeeklyCheck, day.weekStart, locale));
  }
  const missingProtein =
    (target.proteinMissing ?? workedOut?.proteinMissing) === 'AdjustedWeightNeeded';
  return {
    protein: proteinLine(day.eatenProtein, day.protein, locale),
    noProtein: day.protein === null && missingProtein ? noProteinTargetWords() : null,
    calories: caloriesLine(day.eatenCalories, day.calories, locale),
    own: own && workedOut ? ownNumberWords(decimal(workedOut.shownCalories) ?? 0, locale) : null,
    lines,
    how: howWords(target, unit, fasting, day.today, locale),
    ownCalories: own ? decimal(target.targetCalories) : null,
  };
}

/** A Max meal plan's own targets (CX17b2 item 4): protein first, no eaten line, since the day is logged on Meals. */
export function mealPlanTargetLines(
  calories: number,
  protein: number | null,
  locale: string,
): readonly string[] {
  return [
    ...(protein === null
      ? []
      : [
          $localize`:Food; a meal plan's protein target:Protein · ${wholeGrams(protein, locale)}:grams:`,
        ]),
    $localize`:Food; a meal plan's calorie target:Calories · ${kcalWords(calories, locale)}:kcal:`,
  ];
}

/** The latest weigh-in as the set-up shows it: "78.0 kg · Wed 2 Dec". */
export function weighInWords(
  weighIn: { readonly date: string; readonly kilograms: number | string },
  unit: MassUnit,
  today: string,
  locale: string,
): string {
  return $localize`:Food; the latest weigh-in and its day:${weightWords(decimal(weighIn.kilograms) ?? 0, unit, locale)}:weight: · ${dayWords(weighIn.date, today, locale)}:day:`;
}

// ---------- the set-up's and the own number's checks, the server's bounds (it decides) ----------

export type HeightUnit = 'Centimeter' | 'Inch';

export function heightProblems(value: number | null, unit: HeightUnit, locale: string): string[] {
  const centimeters =
    value === null || Number.isNaN(value)
      ? null
      : unit === 'Inch'
        ? value * CENTIMETERS_PER_INCH
        : value;
  if (centimeters !== null && centimeters >= HEIGHT_CM.min && centimeters <= HEIGHT_CM.max)
    return [];
  if (unit === 'Inch') {
    const range = rangeInOtherUnit(HEIGHT_CM, CENTIMETERS_PER_INCH);
    return [
      $localize`:Food; a height in inches out of range:Give your height, from ${formatNumber(range.low, locale, '1.0-1')}:low: to ${formatNumber(range.high, locale, '1.0-1')}:high: in.`,
    ];
  }
  return [$localize`Give your height, from 50 to 300 cm.`];
}

/** Centimetres for the request, to a tenth: inches are turned into centimetres, never written to the profile (L117). */
export function heightCentimeters(value: number, unit: HeightUnit): number {
  const centimeters = unit === 'Inch' ? value * CENTIMETERS_PER_INCH : value;
  return Math.round(centimeters * 10) / 10;
}

function wholeIn(value: number | null, min: number, max: number): boolean {
  return value !== null && Number.isInteger(value) && value >= min && value <= max;
}

export function stepsProblems(value: number | null): string[] {
  return wholeIn(value, 0, 100_000) ? [] : [$localize`Give your steps a day, from 0 to 100,000.`];
}

export function workoutsProblems(value: number | null): string[] {
  return wholeIn(value, 0, 7) ? [] : [$localize`Give your workouts a week, from 0 to 7.`];
}

/** CX39a's bound on a number of one's own: whole calories from 1 to 20,000. The floor is the server's to check. */
export function ownCaloriesProblems(value: number | null): string[] {
  return wholeIn(value, 1, 20_000)
    ? []
    : [$localize`Give a whole number of calories, from 1 to 20,000.`];
}

/** "Thu 3 Dec": the set-up's weigh-in day and the How's days use Membership's day words. */
export function shortDay(date: string, locale: string): string {
  return formatDate(date, 'EEE d MMM', locale);
}
