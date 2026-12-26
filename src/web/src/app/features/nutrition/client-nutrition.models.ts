import { formatDate, formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import type {
  AllergenCode,
  CalculateNutritionTargetsRequest,
  ClientEnrollmentView,
  ClientNutritionPlanSummary,
  CoachClientProgramView,
  EnergyModelView,
  FeatureAccessReason,
  FormulaSex,
  NutritionCalculationRecord,
  OccupationActivityType,
} from '../../core/api/generated';
import { HEIGHT_CM, WEIGHT_KG } from '../../core/units/body-units';
import { dayWords } from '../progress/progress-entries.models';
import { ALLERGEN_LABELS } from './nutrition.models';

/**
 * What the coach's Nutrition tab for one client shows and asks (R5.3d): the targets worked out, the
 * meal plan running, the allergens declared, and the three sheets that change them. Every number is
 * worked out by the server (NUT-007, NUT-008); this file only turns a typed value into a request,
 * checks it against the server's own limits in words, and turns an answer into sentences.
 */

export type FormulaKey = 'MifflinStJeor' | 'KatchMcArdle' | 'HarrisBenedictRevised';

const toNumber = (value: number | string): number => Number(value);
const optionalNumber = (value: number | string | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

// ------------------------------------------------------------------------------------------------
// What the coach picks from
// ------------------------------------------------------------------------------------------------

export const AGE_YEARS = { min: 18, max: 120 } as const;
export const STEPS_PER_DAY = { min: 0, max: 100_000 } as const;
/** The server's range for a body-fat percentage in the Katch-McArdle formula. */
export const FORMULA_BODY_FAT = { min: 1, max: 70 } as const;
/** A typed goal stays within what a coach could mean; the server only needs a positive target. */
export const GOAL_KCAL = { min: -2000, max: 2000 } as const;
export const PROTEIN_GRAMS = { min: 0, max: 600 } as const;
export const FAT_PERCENT = { min: 0, max: 100 } as const;

export interface GoalPick {
  readonly kcal: number;
  readonly label: string;
}

/** Common adjustments from what the person burns; none of them is a rule, and a number can be typed. */
export const GOAL_PICKS: readonly GoalPick[] = [
  { kcal: -500, label: $localize`Lose faster` },
  { kcal: -300, label: $localize`Lose steadily` },
  { kcal: 0, label: $localize`Hold weight` },
  { kcal: 250, label: $localize`Gain slowly` },
  { kcal: 400, label: $localize`Gain` },
];

/** Protein in grams for each kilogram of body weight, as coaches usually think of it. */
export const PROTEIN_PER_KG: readonly number[] = [1.6, 1.8, 2, 2.2];

export const FAT_PICKS: readonly number[] = [20, 25, 30, 35];

export interface WorkKind {
  readonly value: OccupationActivityType;
  readonly label: string;
  readonly hint: string;
  /** "seated work", as the line under the result names it. */
  readonly phrase: string;
}

/**
 * Every kind of work either energy model takes. Version 1 takes Seated, Mixed and Physical; version 2
 * splits Physical in two, since it spanned a waiter and a farm labourer (critique B8a). The server says
 * which kinds the model in force takes.
 */
export const WORK_KINDS: readonly WorkKind[] = [
  {
    value: 'Seated',
    label: $localize`Seated`,
    hint: $localize`Mostly sitting: a desk, driving.`,
    phrase: $localize`seated work`,
  },
  {
    value: 'Mixed',
    label: $localize`Mixed`,
    hint: $localize`Up and about for part of the day.`,
    phrase: $localize`mixed work`,
  },
  {
    value: 'OnTheirFeet',
    label: $localize`On their feet`,
    hint: $localize`Teaching, retail, nursing, serving.`,
    phrase: $localize`work on their feet`,
  },
  {
    value: 'HeavyManual',
    label: $localize`Heavy manual`,
    hint: $localize`Building, farm, moving loads.`,
    phrase: $localize`heavy manual work`,
  },
  {
    value: 'Physical',
    label: $localize`Physical`,
    hint: $localize`On their feet or lifting for most of it.`,
    phrase: $localize`physical work`,
  },
];

/** The kinds of work a model takes, in the order the sheet lists them. */
export function workKindsFor(values: readonly OccupationActivityType[]): WorkKind[] {
  return WORK_KINDS.filter((kind) => values.includes(kind.value));
}

export interface FormulaChoice {
  readonly value: FormulaKey;
  readonly label: string;
  readonly hint: string;
}

export const FORMULAS: readonly FormulaChoice[] = [
  {
    value: 'MifflinStJeor',
    label: $localize`Mifflin-St Jeor`,
    hint: $localize`The usual choice. Needs weight, height, age and sex.`,
  },
  {
    value: 'KatchMcArdle',
    label: $localize`Katch-McArdle`,
    hint: $localize`Starts from lean mass, so it needs their body fat.`,
  },
  {
    value: 'HarrisBenedictRevised',
    label: $localize`Harris-Benedict (revised)`,
    // What the evidence says (Frankenfield 2005; critique B8b).
    hint: $localize`Older; less often within 10% of a measured value than Mifflin-St Jeor, and runs higher for heavier clients.`,
  },
];

export function formulaName(key: string): string {
  return FORMULAS.find((item) => item.value === key)?.label ?? key;
}

/** "seated work", "work on their feet". */
export function workPhrase(kind: OccupationActivityType): string {
  return WORK_KINDS.find((item) => item.value === kind)?.phrase ?? kind;
}

// ------------------------------------------------------------------------------------------------
// The sheet that works targets out
// ------------------------------------------------------------------------------------------------

/**
 * Energy version 2's own multiplier (critique B8b): the table's, one of the coach's picks, or one they
 * type. The table is the default; a pick or a typed one is recorded as `CoachChosenPal`.
 */
export type PalMode = 'table' | 'pick' | 'typed';

/** What the coach types, as the sheet holds it: a missing number is null. */
export interface TargetsValues {
  weight: number | null;
  height: number | null;
  age: number | null;
  sex: FormulaSex | null;
  work: OccupationActivityType | null;
  steps: number | null;
  /** Energy version 2: workouts a week, 0 to 7, filled in from their program. */
  workouts: number | null;
  /** Energy version 2: where the multiplier comes from. */
  palMode: PalMode;
  /** The pick's multiplier, or the one typed; unread while the table's is used. */
  chosenPal: number | null;
  /** Why the coach chose their own multiplier, if they say. */
  palReason: string;
  /** Kilocalories a day above (plus) or below (minus) what they burn. */
  goal: number | null;
  protein: number | null;
  /** Percent of the calorie target that comes from fat. */
  fat: number | null;
  formula: FormulaKey;
  bodyFat: number | null;
}

export type TargetsField =
  | Exclude<keyof TargetsValues, 'formula' | 'palMode' | 'chosenPal' | 'palReason'>
  | 'pal'
  | 'palReason';

/** Where a prefilled number came from, so a coach knows what they are checking. */
export interface Starting {
  readonly weight: { value: number; on: string } | null;
  readonly height: number | null;
  readonly age: number | null;
  readonly steps: number | null;
  /** Energy version 2: the workouts of their program's current week, when one is running. */
  readonly workouts?: number | null;
}

export function emptyTargets(): TargetsValues {
  return {
    weight: null,
    height: null,
    age: null,
    sex: null,
    work: null,
    steps: null,
    workouts: null,
    palMode: 'table',
    chosenPal: null,
    palReason: '',
    goal: 0,
    protein: null,
    fat: 25,
    formula: 'MifflinStJeor',
    bodyFat: null,
  };
}

/** The values a sheet opens with: what the record already knows, and what the last calculation chose. */
export function startingTargets(
  starting: Starting,
  last: WorkedOut | null,
  model: EnergyModel = ENERGY_VERSION_ONE,
): TargetsValues {
  const values = emptyTargets();
  // Weight, height, age and steps are today's facts about them: a missing one is left to be typed,
  // never filled from an old calculation.
  values.weight = starting.weight?.value ?? null;
  values.height = starting.height;
  values.age = starting.age;
  values.steps = starting.steps;
  const versionTwo = isVersionTwo(model);
  // The program's current week says how often they train; without one, what the coach said last time.
  values.workouts = versionTwo ? (starting.workouts ?? last?.inputs?.workouts ?? null) : null;
  if (last?.inputs) {
    // The choices that were the coach's own carry over; a new calculation starts from them. A kind of
    // work the model in force does not take (version 1's Physical under version 2) is chosen again.
    values.sex = last.inputs.sex;
    values.work = model.kinds.some((kind) => kind.value === last.inputs?.work)
      ? last.inputs.work
      : null;
    values.goal = last.goalAdjustment;
    values.fat = last.inputs.fatPercent;
    values.formula = last.inputs.formula;
    values.bodyFat = last.inputs.bodyFat;
    values.protein =
      values.weight !== null && last.inputs.weight > 0
        ? Math.round((last.protein / last.inputs.weight) * values.weight)
        : last.protein;
    if (versionTwo && last.inputs.chosenPal !== null) {
      values.palMode = model.chosen?.picks.some((pick) => pick.pal === last.inputs?.chosenPal)
        ? 'pick'
        : 'typed';
      values.chosenPal = last.inputs.chosenPal;
      values.palReason = last.inputs.chosenReason ?? '';
    }
  }
  return values;
}

// ------------------------------------------------------------------------------------------------
// The energy model in force (critique B8a, B8b; NUT-015)
// ------------------------------------------------------------------------------------------------

/** One of the coach's own multipliers, with the plain words it is chosen by. */
export interface PalPick {
  readonly pal: number;
  readonly words: string;
}

/**
 * What the model new calculations use takes, as the server says (`GET /api/nutrition/energy-model`):
 * version 1 its three kinds of work, version 2 four, workouts a week and the coach's own multiplier.
 */
export interface EnergyModel {
  readonly version: number;
  readonly kinds: readonly WorkKind[];
  /** Version 2's: workouts a week go from 0 to this; null for version 1, which takes none. */
  readonly maxWorkouts: number | null;
  /** Version 2's "Or choose the multiplier yourself"; null for version 1. */
  readonly chosen: {
    readonly min: number;
    readonly max: number;
    readonly picks: readonly PalPick[];
  } | null;
}

/** Version 1, as every server is until B8c and as the sheet asks when nothing else is known. */
export const ENERGY_VERSION_ONE: EnergyModel = {
  version: 1,
  kinds: workKindsFor(['Seated', 'Mixed', 'Physical']),
  maxWorkouts: null,
  chosen: null,
};

export function mapEnergyModel(view: EnergyModelView): EnergyModel {
  const maxWorkouts = view.maximumWorkoutsPerWeek;
  return {
    version: toNumber(view.version),
    kinds: workKindsFor(view.kindsOfWork),
    maxWorkouts: maxWorkouts === null ? null : toNumber(maxWorkouts),
    chosen: view.coachChosen
      ? {
          min: toNumber(view.coachChosen.minimum),
          max: toNumber(view.coachChosen.maximum),
          picks: view.coachChosen.picks.map((pick) => ({
            pal: toNumber(pick.pal),
            words: pick.words,
          })),
        }
      : null,
  };
}

/** Version 2 asks for workouts a week and offers the coach's own multiplier. */
export function isVersionTwo(model: EnergyModel): boolean {
  return model.maxWorkouts !== null;
}

/** The coach's own multiplier as it would be sent, or null for the table's. */
export function chosenPalOf(values: TargetsValues): number | null {
  return values.palMode === 'table' ? null : values.chosenPal;
}

/**
 * The workouts of the week a program is in today, as the sheet fills them in (critique B8a): only a
 * program running today counts, and only up to the 7 the model takes.
 */
export function programWorkouts(program: CoachClientProgramView, today: string): number | null {
  if (!program.isAllowed) return null;
  const running = program.blocks.find(
    (block) =>
      block.status === 'Active' && block.startDate <= today && today < block.endDateExclusive,
  );
  const week = running?.currentWeekNumber;
  if (!running || week === null || week === undefined) return null;
  const current = running.weeks.find((item) => toNumber(item.weekNumber) === toNumber(week));
  return current ? Math.min(current.sessions.length, 7) : null;
}

/** "× 1.725", the multiplier to as many decimals as it has, at least two. */
export function palWords(pal: number, locale = 'en'): string {
  return `× ${formatNumber(pal, locale, '1.2-3')}`;
}

/** Grams of protein for a body weight at a number of grams for each kilogram. */
export function proteinFor(weightKg: number, perKg: number): number {
  return Math.round(weightKg * perKg);
}

/** Grams for each kilogram, to one decimal, for the line under the protein box. */
export function perKilogram(grams: number, weightKg: number): number | null {
  if (!(weightKg > 0)) return null;
  return Math.round((grams / weightKg) * 10) / 10;
}

function rangeWords(min: number, max: number): string {
  const format = new Intl.NumberFormat('en');
  return `${format.format(min)} and ${format.format(max)}`;
}

/** The server's limit on the reason for a coach's own multiplier (`CoachChosenPal`). */
export const PAL_REASON_LIMIT = 500;

/** Each box's messages, in words and in the units shown, using the server's own limits. */
export function targetErrors(
  values: TargetsValues,
  model: EnergyModel = ENERGY_VERSION_ONE,
): Record<TargetsField, string[]> {
  const errors: Record<TargetsField, string[]> = {
    weight: [],
    height: [],
    age: [],
    sex: [],
    work: [],
    steps: [],
    workouts: [],
    pal: [],
    palReason: [],
    goal: [],
    protein: [],
    fat: [],
    bodyFat: [],
  };
  // Version 2's own boxes, in the server's words (critique B8a).
  if (model.maxWorkouts !== null) {
    const workouts = values.workouts;
    if (
      !isNumber(workouts) ||
      !Number.isInteger(workouts) ||
      workouts < 0 ||
      workouts > model.maxWorkouts
    ) {
      errors.workouts.push(
        $localize`Say how many workouts a week they do, from 0 to ${model.maxWorkouts}:max:.`,
      );
    }
  }
  if (model.chosen && values.palMode !== 'table') {
    const pal = values.chosenPal;
    const { min, max } = model.chosen;
    const low = formatNumber(min, 'en', '1.2-2');
    const high = formatNumber(max, 'en', '1.2-2');
    if (!isNumber(pal)) {
      errors.pal.push($localize`Type the multiplier, from ${low}:low: to ${high}:high:.`);
    } else if (pal < min) {
      errors.pal.push(
        $localize`A multiplier of ${pal}:pal: is under ${low}:low:, the lowest FAO/WHO/UNU’s scale gives a healthy adult’s whole day. Choose one from ${low}:low: to ${high}:high:.`,
      );
    } else if (pal > max) {
      errors.pal.push(
        $localize`A multiplier of ${pal}:pal: is over ${high}:high:, the highest FAO/WHO/UNU’s scale gives a whole day that can be kept up. Choose one from ${low}:low: to ${high}:high:.`,
      );
    } else if (Math.abs(pal * 1000 - Math.round(pal * 1000)) > 1e-6) {
      errors.pal.push($localize`Type the multiplier with at most three decimals, like 1.725.`);
    }
    if (values.palReason.trim().length > PAL_REASON_LIMIT) {
      errors.palReason.push($localize`Keep the reason to ${PAL_REASON_LIMIT}:limit: characters.`);
    }
  }
  if (!isNumber(values.weight)) {
    errors.weight.push($localize`Enter their weight.`);
  } else if (values.weight < WEIGHT_KG.min || values.weight > WEIGHT_KG.max) {
    errors.weight.push(
      $localize`Weight has to be between ${rangeWords(WEIGHT_KG.min, WEIGHT_KG.max)}:range: kg.`,
    );
  }
  if (!isNumber(values.height)) {
    errors.height.push($localize`Enter their height.`);
  } else if (values.height < HEIGHT_CM.min || values.height > HEIGHT_CM.max) {
    errors.height.push(
      $localize`Height has to be between ${rangeWords(HEIGHT_CM.min, HEIGHT_CM.max)}:range: cm.`,
    );
  }
  if (!isNumber(values.age) || !Number.isInteger(values.age)) {
    errors.age.push($localize`Enter their age in whole years.`);
  } else if (values.age < AGE_YEARS.min || values.age > AGE_YEARS.max) {
    errors.age.push(
      $localize`Age has to be between ${rangeWords(AGE_YEARS.min, AGE_YEARS.max)}:range:. The formulas are for adults.`,
    );
  }
  if (values.sex === null) {
    errors.sex.push($localize`Choose female or male: the formulas ask for one.`);
  }
  if (values.work === null) {
    errors.work.push($localize`Choose the kind of work they do.`);
  }
  if (!isNumber(values.steps) || !Number.isInteger(values.steps)) {
    errors.steps.push($localize`Enter their steps a day. A rough number is fine.`);
  } else if (values.steps < STEPS_PER_DAY.min || values.steps > STEPS_PER_DAY.max) {
    errors.steps.push(
      $localize`Steps a day have to be between ${rangeWords(STEPS_PER_DAY.min, STEPS_PER_DAY.max)}:range:.`,
    );
  }
  if (!isNumber(values.goal) || !Number.isInteger(values.goal)) {
    errors.goal.push($localize`Enter the calories a day above or below what they burn.`);
  } else if (values.goal < GOAL_KCAL.min || values.goal > GOAL_KCAL.max) {
    errors.goal.push(
      $localize`Between −${Math.abs(GOAL_KCAL.min).toLocaleString('en')}:low: and +${GOAL_KCAL.max.toLocaleString('en')}:high: calories a day.`,
    );
  }
  if (!isNumber(values.protein) || !Number.isInteger(values.protein)) {
    errors.protein.push($localize`Enter the grams of protein a day.`);
  } else if (values.protein < PROTEIN_GRAMS.min || values.protein > PROTEIN_GRAMS.max) {
    errors.protein.push(
      $localize`Protein has to be between ${PROTEIN_GRAMS.min}:low: and ${PROTEIN_GRAMS.max}:high: grams.`,
    );
  }
  if (!isNumber(values.fat)) {
    errors.fat.push($localize`Enter the share of calories that comes from fat.`);
  } else if (values.fat < FAT_PERCENT.min || values.fat > FAT_PERCENT.max) {
    errors.fat.push($localize`Fat has to be between 0 and 100 percent of calories.`);
  }
  if (values.formula === 'KatchMcArdle') {
    if (!isNumber(values.bodyFat)) {
      errors.bodyFat.push($localize`This formula needs their body fat.`);
    } else if (values.bodyFat < FORMULA_BODY_FAT.min || values.bodyFat > FORMULA_BODY_FAT.max) {
      errors.bodyFat.push(
        $localize`Body fat has to be between ${FORMULA_BODY_FAT.min}:low: and ${FORMULA_BODY_FAT.max}:high: percent.`,
      );
    }
  }
  return errors;
}

function isNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

export function problemCount(errors: Readonly<Record<string, readonly string[]>>): number {
  return Object.values(errors).reduce((total, messages) => total + messages.length, 0);
}

/**
 * The request for values that passed `targetErrors`. Eating below what they burn is how it is told apart.
 * Version 2 also sends the workouts a week, and the coach's own multiplier with their reason when they
 * chose one; version 1 refuses both, so it is sent neither.
 */
export function calculationRequest(
  values: TargetsValues,
  model: EnergyModel = ENERGY_VERSION_ONE,
): CalculateNutritionTargetsRequest {
  const request: CalculateNutritionTargetsRequest = {
    bmrMethodKey: values.formula,
    weightKilograms: values.weight!,
    heightCentimeters: values.height!,
    ageYears: values.age!,
    sex: values.sex!,
    bodyFatPercentage: values.formula === 'KatchMcArdle' ? values.bodyFat : null,
    occupationType: values.work!,
    averageDailySteps: values.steps!,
    coachGoalAdjustment: values.goal!,
    calorieTarget: null,
    proteinGrams: values.protein!,
    fatPercentage: values.fat!,
    // The wider protein review range applies while eating below what they burn (NUT-008).
    isEnergyDeficit: values.goal! < 0,
  };
  if (!isVersionTwo(model)) return request;
  const chosen = model.chosen ? chosenPalOf(values) : null;
  const reason = values.palReason.trim();
  return {
    ...request,
    workoutsPerWeek: values.workouts!,
    chosenPal: chosen,
    chosenPalReason: chosen !== null && reason !== '' ? reason : null,
  };
}

// ------------------------------------------------------------------------------------------------
// What was worked out
// ------------------------------------------------------------------------------------------------

export interface CalculationInputs {
  readonly formula: FormulaKey;
  readonly weight: number;
  readonly height: number;
  readonly age: number;
  readonly sex: FormulaSex;
  readonly bodyFat: number | null;
  readonly work: OccupationActivityType;
  readonly steps: number;
  /** Energy version 2's; null for version 1, which takes none. */
  readonly workouts: number | null;
  /** The coach's own multiplier and why, when they chose one (version 2). */
  readonly chosenPal: number | null;
  readonly chosenReason: string | null;
  readonly fatPercent: number;
}

/**
 * What the server says beside a calculation's numbers (critique B8a), shown as it wrote them: how the
 * multiplier came about, what the steps are worth inside it, and the goal's rate and share.
 */
export interface EnergyWords {
  /** "Counts as low active: × 1.68 (…)" or "Chosen by the coach: × 1.55 (…)"; null for version 1. */
  readonly activity: string | null;
  /** The coach's reason for their own multiplier, when they gave one. */
  readonly reason: string | null;
  /** "Their 5,000 steps are inside that, worth about 180 calories a day at 97 kg." */
  readonly walking: string | null;
  /** "−500 a day ≈ 0.5 kg a week, 84% of what they burn". */
  readonly goal: string | null;
}

/** The coach's own macros over a calculation (NUT-008, INV-2): why, and the targets they changed. */
export interface Adjustment {
  readonly reason: string;
  readonly adjustedAtUtc: string;
  readonly fromId: string;
  readonly fromCalories: number;
  readonly fromProtein: number;
  readonly fromCarbohydrate: number;
  readonly fromFat: number;
}

/** One worked-out set of targets, as the page shows it. */
export interface WorkedOut {
  readonly id: string;
  readonly calculatedAtUtc: string;
  readonly calories: number;
  readonly protein: number;
  readonly carbohydrate: number;
  readonly fat: number;
  /** What the body burns at rest, and the multiple for how active they are, then both together. */
  readonly restingNeed: number;
  readonly activity: number;
  readonly maintenance: number;
  readonly goalAdjustment: number;
  readonly formula: string;
  readonly warnings: readonly string[];
  /** The server's words beside the numbers; each is null where it says nothing. */
  readonly words: EnergyWords;
  /** Null when an older record's numbers could not be read back. */
  readonly inputs: CalculationInputs | null;
  /** Set when these are the coach's own macros rather than the formula's. */
  readonly adjustment: Adjustment | null;
}

export function mapWorkedOut(record: NutritionCalculationRecord): WorkedOut {
  const result = record.result;
  const given = record.inputs;
  const adjusted = record.adjustment ?? null;
  return {
    id: result.id,
    calculatedAtUtc: record.calculatedAtUtc,
    calories: toNumber(result.calorieTarget),
    protein: toNumber(result.proteinGrams),
    carbohydrate: toNumber(result.carbohydrateGrams),
    fat: toNumber(result.fatGrams),
    restingNeed: toNumber(result.bmrEstimate),
    activity: toNumber(result.activityModelPal),
    maintenance: toNumber(result.tdeeEstimate),
    goalAdjustment: toNumber(result.coachGoalAdjustment),
    formula: result.bmrMethodKey,
    warnings: result.warnings,
    words: {
      activity: result.activity?.words ?? null,
      reason: result.activity?.reason ?? null,
      walking: result.walking?.words ?? null,
      goal: result.goal?.words ?? null,
    },
    inputs: given
      ? {
          formula: given.bmrMethodKey as FormulaKey,
          weight: toNumber(given.weightKilograms),
          height: toNumber(given.heightCentimeters),
          age: toNumber(given.ageYears),
          sex: given.sex,
          bodyFat: given.bodyFatPercentage === null ? null : toNumber(given.bodyFatPercentage),
          work: given.occupationType,
          steps: toNumber(given.averageDailySteps),
          workouts: optionalNumber(given.workoutsPerWeek),
          chosenPal: optionalNumber(given.chosenPal),
          chosenReason: given.chosenPalReason ?? null,
          fatPercent: toNumber(given.fatPercentage),
        }
      : null,
    adjustment: adjusted
      ? {
          reason: adjusted.reason,
          adjustedAtUtc: adjusted.adjustedAtUtc,
          fromId: adjusted.adjustedFromCalculationId,
          fromCalories: toNumber(adjusted.fromCalorieTarget),
          fromProtein: toNumber(adjusted.fromProteinGrams),
          fromCarbohydrate: toNumber(adjusted.fromCarbohydrateGrams),
          fromFat: toNumber(adjusted.fromFatGrams),
        }
      : null,
  };
}

// ------------------------------------------------------------------------------------------------
// The coach's own macros (NUT-008: manual coach overrides win, INV-2)
// ------------------------------------------------------------------------------------------------

/** The server's bounds on one macro a day (CoachMacroOverride); a bound on typing, not a rule. */
export const MACRO_GRAMS = { min: 0, max: 1_000 } as const;
export const ADJUST_REASON_LIMIT = 500;

export interface MacroValues {
  protein: number | null;
  carbohydrate: number | null;
  fat: number | null;
}

export type MacroField = keyof MacroValues | 'reason';

/** The calories a day that grams make at 4, 4 and 9 kcal a gram, the macro split's own factors. */
export function macroCalories(values: MacroValues): number | null {
  const { protein, carbohydrate, fat } = values;
  if (!isNumber(protein) || !isNumber(carbohydrate) || !isNumber(fat)) return null;
  return protein * 4 + carbohydrate * 4 + fat * 9;
}

/** Each box's messages, with the server's bounds; the macros must make more than 0 calories. */
export function macroErrors(values: MacroValues, reason: string): Record<MacroField, string[]> {
  const errors: Record<MacroField, string[]> = {
    protein: [],
    carbohydrate: [],
    fat: [],
    reason: [],
  };
  const names: Record<keyof MacroValues, string> = {
    protein: $localize`protein`,
    carbohydrate: $localize`carbs`,
    fat: $localize`fat`,
  };
  for (const field of ['protein', 'carbohydrate', 'fat'] as const) {
    const value = values[field];
    if (!isNumber(value)) {
      errors[field].push($localize`Enter the grams of ${names[field]}:macro: a day, or 0.`);
    } else if (value < MACRO_GRAMS.min || value > MACRO_GRAMS.max) {
      errors[field].push(
        $localize`Between ${MACRO_GRAMS.min}:low: and ${MACRO_GRAMS.max.toLocaleString('en')}:high: grams a day.`,
      );
    }
  }
  const calories = macroCalories(values);
  if (calories !== null && calories <= 0 && problemCount(errors) === 0) {
    errors.protein.push(
      $localize`The macros add up to 0 calories. Give at least one of them some grams.`,
    );
  }
  const text = reason.trim();
  if (!text) {
    errors.reason.push($localize`Say why, so it is on record.`);
  } else if (text.length > ADJUST_REASON_LIMIT) {
    errors.reason.push(
      $localize`Keep the reason to ${ADJUST_REASON_LIMIT}:limit: characters or fewer.`,
    );
  }
  return errors;
}

export interface MacroShares {
  readonly protein: number;
  readonly carbohydrate: number;
  readonly fat: number;
}

/**
 * Each macro's share of the calories, in whole percents that add up to 100. Protein and carbohydrate
 * are 4 kcal a gram and fat 9 (NUT-008); the rounding hands the leftover to the largest remainder.
 */
export function macroShares(numbers: {
  protein: number;
  carbohydrate: number;
  fat: number;
}): MacroShares {
  const kcal = [numbers.protein * 4, numbers.carbohydrate * 4, numbers.fat * 9];
  const total = kcal.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return { protein: 0, carbohydrate: 0, fat: 0 };
  const raw = kcal.map((value) => (value / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((total, value) => total + value, 0);
  const order = raw
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of order) {
    if (left <= 0) break;
    floors[index] += 1;
    left -= 1;
  }
  return { protein: floors[0], carbohydrate: floors[1], fat: floors[2] };
}

/**
 * The server's protein and fat warnings (NUT-008; fat since critique B5c2) in a coach's words. They keep
 * the server's numbers (the ranges are its rules, not ours), and anything it says that is not a known
 * sentence is shown as it came.
 */
export function warningWords(warning: string): string {
  const protein =
    /^Protein is ([\d.]+) g\/kg\/day, outside the [^.]*? range of ([\d.]+)-([\d.]+) g\/kg\/day\./.exec(
      warning,
    );
  if (protein) {
    const [, actual, low, high] = protein;
    return $localize`Protein works out at ${actual}:actual: g for each kilogram a day, outside the usual ${low}:low: to ${high}:high: range. This is a flag for you to look at, not a rule.`;
  }
  const share =
    /^Fat is ([\d.]+)% of calories, under the coaching review floor of ([\d.]+)%\./.exec(warning);
  if (share) {
    const [, actual, floor] = share;
    return $localize`Fat is ${actual}:actual:% of the calories, under the usual ${floor}:floor:%. This is a flag for you to look at, not a rule.`;
  }
  const perKg =
    /^Fat is ([\d.]+) g\/kg\/day, under the coaching review floor of ([\d.]+) g\/kg\/day\./.exec(
      warning,
    );
  if (perKg) {
    const [, actual, floor] = perKg;
    return $localize`Fat works out at ${actual}:actual: g for each kilogram a day, under the usual ${floor}:floor: g. This is a flag for you to look at, not a rule.`;
  }
  // The energy floors, while energy version 2 is in force (critique B8a).
  const resting =
    /^The target, ([\d,.]+) calories a day, is under what their body burns at rest \(([\d,.]+)\)\./.exec(
      warning,
    );
  if (resting) {
    const [, target, rest] = resting;
    return $localize`The target, ${target}:target: calories a day, is under what their body burns at rest (${rest}:rest:). This is a flag for you to look at, not a rule.`;
  }
  const floor =
    /^The target, ([\d,.]+) calories a day, is under ([\d,.]+), the floor most calculators keep for (women|men)\./.exec(
      warning,
    );
  if (floor) {
    const [, target, least, who] = floor;
    return who === 'men'
      ? $localize`The target, ${target}:target: calories a day, is under ${least}:floor:, the floor most calculators keep for men. This is a flag for you to look at, not a rule.`
      : $localize`The target, ${target}:target: calories a day, is under ${least}:floor:, the floor most calculators keep for women. This is a flag for you to look at, not a rule.`;
  }
  return warning;
}

/** The workspace's calendar day of an instant. */
export function dayInZone(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(instant));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function signedKcal(value: number): string {
  const rounded = Math.round(value);
  const digits = new Intl.NumberFormat('en').format(Math.abs(rounded));
  return rounded < 0 ? `−${digits}` : rounded > 0 ? `+${digits}` : '0';
}

/** "70 kg, 168 cm, 29 years, female, seated work, 8,000 steps a day, 4 workouts a week". */
export function inputsLine(inputs: CalculationInputs): string {
  const steps = new Intl.NumberFormat('en').format(inputs.steps);
  const sex = inputs.sex === 'Female' ? $localize`female` : $localize`male`;
  const workouts =
    inputs.workouts === null
      ? ''
      : inputs.workouts === 1
        ? $localize`, 1 workout a week`
        : $localize`, ${inputs.workouts}:workouts: workouts a week`;
  const fat =
    inputs.formula === 'KatchMcArdle' && inputs.bodyFat !== null
      ? $localize`, ${inputs.bodyFat}:fat: percent body fat`
      : '';
  return $localize`${inputs.weight}:weight: kg, ${inputs.height}:height: cm, ${inputs.age}:age: years, ${sex}:sex:, ${workPhrase(inputs.work)}:work:, ${steps}:steps: steps a day${workouts}:workouts:${fat}:fat:`;
}

// ------------------------------------------------------------------------------------------------
// Meal plans
// ------------------------------------------------------------------------------------------------

export type PlanState = 'running' | 'coming' | 'ended' | 'stopped';

export interface PlanRow {
  readonly id: string;
  readonly name: string;
  readonly start: string;
  readonly endExclusive: string;
  readonly lastDay: string;
  readonly days: number;
  readonly state: PlanState;
  readonly version: number;
  readonly calories: number;
  readonly protein: number;
  readonly carbohydrate: number;
  readonly fat: number;
  /** The coach's calculation behind its targets; null for a plan the client picked from the house's shelf (NUT-021). */
  readonly calculationId: string | null;
  /**
   * The client picked it from the house's shelf (NUT-021): its targets are the plan's own, and a stop ends it from the
   * first day with nothing logged, so it may still hold today once stopped.
   */
  readonly pickedByClient: boolean;
  /** When it was stopped, by a coach or by the client who picked it, and why (NCM-1); null for a plan never stopped. */
  readonly stoppedAtUtc: string | null;
  readonly stopReason: string | null;
  /** The notes the client reads, as the plan copied them when it was assigned (NUT-019); null for none. */
  readonly notes: string | null;
}

export function addDaysIso(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return moved.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function mapPlan(plan: ClientNutritionPlanSummary, today: string): PlanRow {
  const start = plan.startDate;
  const endExclusive = plan.endDateExclusive;
  const stoppedAtUtc = plan.stoppedAtUtc ?? null;
  // A stopped pick stays active with the days logged on it (NUT-021): running while it holds today, stopped after.
  const state: PlanState =
    plan.status === 'Cancelled'
      ? 'stopped'
      : endExclusive <= today
        ? stoppedAtUtc
          ? 'stopped'
          : 'ended'
        : start > today
          ? 'coming'
          : 'running';
  return {
    id: plan.id,
    name: plan.mealPlanName,
    start,
    endExclusive,
    lastDay: addDaysIso(endExclusive, -1),
    days: daysBetween(start, endExclusive),
    state,
    version: toNumber(plan.version),
    calories: toNumber(plan.calorieTarget),
    protein: toNumber(plan.proteinGrams),
    carbohydrate: toNumber(plan.carbohydrateGrams),
    fat: toNumber(plan.fatGrams),
    calculationId: plan.calculationSnapshotId ?? null,
    pickedByClient: plan.pickedByClient ?? false,
    stoppedAtUtc,
    stopReason: plan.stopReason ?? null,
    notes: plan.notes ?? null,
  };
}

/**
 * A plan the coach may still stop: one running or coming (NUT-011 cancels only an active plan) that no one stopped yet,
 * since a stopped pick keeps the day logged today (NUT-021).
 */
export function canStop(plan: PlanRow): boolean {
  return (plan.state === 'running' || plan.state === 'coming') && plan.stoppedAtUtc === null;
}

export const STOP_REASON_LIMIT = 500;

export function stopReasonErrors(reason: string): string[] {
  const text = reason.trim();
  if (!text) return [$localize`Say why, so it is on record.`];
  if (text.length > STOP_REASON_LIMIT) {
    return [$localize`Keep the reason to ${STOP_REASON_LIMIT}:limit: characters or fewer.`];
  }
  return [];
}

/**
 * "Stopped Tue 20 Oct: Assigned the wrong dates." in the workspace's days, for a stopped plan and for a stopped pick that
 * still holds today.
 */
export function stoppedWords(
  plan: PlanRow,
  timeZone: string,
  today: string,
  locale: string,
): string | null {
  if (plan.state !== 'stopped' && plan.stoppedAtUtc === null) return null;
  const when = plan.stoppedAtUtc ? workedOutOn(plan.stoppedAtUtc, timeZone, today, locale) : null;
  const reason = plan.stopReason?.trim() ?? '';
  if (when && reason) return $localize`Stopped ${when}:day:: ${reason}:reason:`;
  if (when) return $localize`Stopped ${when}:day:.`;
  return reason ? $localize`Stopped: ${reason}:reason:` : null;
}

/**
 * The plan the client is on, or the next one coming, with every other plan newest first. A plan the
 * coach stopped is kept in the list with its state, never hidden: it was assigned.
 */
export function splitPlans(plans: readonly PlanRow[]): {
  current: PlanRow | null;
  others: PlanRow[];
} {
  const live = plans.filter((plan) => plan.state === 'running' || plan.state === 'coming');
  const current =
    live.find((plan) => plan.state === 'running') ??
    [...live].sort((a, b) => a.start.localeCompare(b.start))[0] ??
    null;
  const others = plans
    .filter((plan) => plan !== current)
    .sort((a, b) => b.start.localeCompare(a.start));
  return { current, others };
}

export function planStateWords(plan: PlanRow, today: string, locale: string): string {
  switch (plan.state) {
    case 'running':
      return $localize`Day ${daysBetween(plan.start, today) + 1}:day: of ${plan.days}:days:`;
    case 'coming':
      return $localize`Starts ${dayWords(plan.start, today, locale)}:day:`;
    case 'ended':
      return $localize`Ended`;
    case 'stopped':
      return $localize`Stopped`;
  }
}

export function planDates(plan: PlanRow, today: string, locale: string): string {
  return `${dayWords(plan.start, today, locale)} – ${dayWords(plan.lastDay, today, locale)}`;
}

/** A plan of this many days from a start day, as "Runs Sat 10 Oct – Fri 23 Oct". */
export function runsWords(start: string, days: number, today: string, locale: string): string {
  const last = addDaysIso(start, days - 1);
  return $localize`Runs ${dayWords(start, today, locale)}:start: – ${dayWords(last, today, locale)}:end:`;
}

export interface NutritionCover {
  readonly id: string;
  readonly label: string;
  readonly start: string;
  /** The last day it covers. */
  readonly last: string;
}

/** The plans a meal plan may sit under: those with Nutrition that have not ended or been cancelled. */
export function nutritionCovers(
  enrollments: readonly Omit<ClientEnrollmentView, 'sessions'>[],
): NutritionCover[] {
  return enrollments
    .filter(
      (item) =>
        item.features.includes('Nutrition') &&
        item.storedStatus !== 'Cancelled' &&
        item.storedStatus !== 'Expired',
    )
    .map((item) => ({
      id: item.id,
      label: item.productName,
      start: item.startDate,
      last: item.lastActiveDate,
    }))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * What stops a meal plan starting on a day, judged before anything is sent (the server judges again):
 * the plan has to sit inside the paid Nutrition dates, and an active plan of theirs cannot overlap.
 */
export function startIssue(
  cover: NutritionCover | null,
  plans: readonly PlanRow[],
  start: string,
  days: number,
  today: string,
  locale: string,
  name: string,
): string | null {
  if (cover === null) {
    return $localize`${name}:name:’s plan has no Nutrition to assign this under.`;
  }
  const last = addDaysIso(start, days - 1);
  if (start < cover.start || last > cover.last) {
    const latest = addDaysIso(cover.last, -(days - 1));
    const window = `${dayWords(cover.start, today, locale)} – ${dayWords(cover.last, today, locale)}`;
    return latest < cover.start
      ? $localize`This meal plan is ${days}:days: days long, longer than ${name}:name:’s Nutrition (${window}:window:). Renew their plan first.`
      : $localize`${name}:name:’s Nutrition covers ${window}:window:, so a ${days}:days:-day meal plan can start ${dayWords(cover.start, today, locale)}:first: to ${dayWords(latest, today, locale)}:latest:.`;
  }
  const clash = plans.find(
    (plan) =>
      (plan.state === 'running' || plan.state === 'coming') &&
      start < plan.endExclusive &&
      plan.start <= last,
  );
  if (clash) {
    return $localize`${name}:name: already has ${clash.name}:plan: from ${dayWords(clash.start, today, locale)}:start: to ${dayWords(clash.lastDay, today, locale)}:end:. A new one can start on ${dayWords(clash.endExclusive, today, locale)}:day: or later.`;
  }
  return null;
}

// ------------------------------------------------------------------------------------------------
// The server's refusals, in words
// ------------------------------------------------------------------------------------------------

export function nutritionClosed(reason: FeatureAccessReason, name: string): string {
  switch (reason) {
    case 'NoEntitlement':
      return $localize`Nutrition isn’t part of ${name}:name:’s plan.`;
    case 'Expired':
      return $localize`${name}:name:’s plan has ended, so their nutrition isn’t shown.`;
    case 'Cancelled':
      return $localize`${name}:name:’s plan was cancelled, so their nutrition isn’t shown.`;
    case 'Paused':
      return $localize`${name}:name:’s plan is paused, so their nutrition isn’t shown.`;
    case 'PaymentRequired':
      return $localize`${name}:name:’s plan is waiting for payment, so their nutrition isn’t shown.`;
    case 'NotStarted':
      return $localize`${name}:name:’s plan hasn’t started yet, so their nutrition isn’t shown.`;
    case 'RelationshipBlocked':
      return $localize`You have blocked ${name}:name:, so their nutrition isn’t shown.`;
    case 'MembershipInactive':
      return $localize`${name}:name: is no longer with you, so their nutrition isn’t shown.`;
    case 'PlatformBlocked':
      return $localize`${name}:name:’s access is blocked, so their nutrition isn’t shown.`;
    default:
      return $localize`${name}:name:’s nutrition isn’t available right now.`;
  }
}

/** The stable code a refusal carries, when it carries one. */
export function refusalCode(error: unknown): string | null {
  return error instanceof HttpErrorResponse
    ? ((error.error as { code?: string } | null)?.code ?? null)
    : null;
}

/** A box's value, or null for an empty or half-typed one (`valueAsNumber` is NaN there). */
export function numberOrNull(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

/** The text a refusal carries, with .NET's "(Parameter 'input')" tail taken off. */
export function refusalText(message: string): string {
  return message.replace(/\s*\(Parameter '[^']*'\)\s*$/, '').trim();
}

/**
 * What the server's known refusals of a calculation mean for the coach. A refusal not listed here is
 * shown as the server wrote it, without its parameter note.
 */
export function calculationRefusal(message: string): string {
  const text = refusalText(message);
  if (/protein and fat calories cannot exceed/i.test(text)) {
    return $localize`Protein and fat together come to more calories than the target. Lower the protein or the fat share, or raise the goal.`;
  }
  if (/katch-mcardle requires/i.test(text)) {
    return $localize`That formula needs their body fat. Enter it, or choose another formula.`;
  }
  if (/calorie target must be positive/i.test(text)) {
    return $localize`The goal takes the target to zero or below. Choose a smaller difference from what they burn.`;
  }
  return text;
}

/** A stop the server refused, in the coach's words; a plan stopped elsewhere is not a refusal. */
export function stopRefusal(code: string | null, message: string): string {
  if (code === 'nutrition_plan_conflict') {
    return $localize`This meal plan changed since the page read it. Close this and look at it again before you stop it.`;
  }
  return refusalText(message);
}

/** The coach's macros the server refused; the sheet checks the same bounds first. */
export function adjustRefusal(message: string): string {
  const text = refusalText(message);
  if (/must be 0 to/i.test(text)) {
    return $localize`Each macro is 0 to ${MACRO_GRAMS.max.toLocaleString('en')}:max: grams a day.`;
  }
  if (/more than 0 calories/i.test(text)) {
    return $localize`The macros add up to 0 calories. Give at least one of them some grams.`;
  }
  return text;
}

export function assignRefusal(
  code: string | null,
  message: string,
  name: string,
  window: string,
): string {
  const text = refusalText(message);
  if (code === 'nutrition_plan_conflict' || /conflicts with current nutrition state/i.test(text)) {
    return $localize`${name}:name: already has a meal plan on some of these days. Pick a start after it ends.`;
  }
  if (/inside its nutrition entitlement/i.test(text)) {
    return $localize`That meal plan would run past ${name}:name:’s Nutrition (${window}:window:). Start it earlier, or renew their plan first.`;
  }
  if (/only a published meal-plan version/i.test(text)) {
    return $localize`That meal plan is not published, so it cannot be assigned.`;
  }
  return text;
}

// ------------------------------------------------------------------------------------------------
// Allergens
// ------------------------------------------------------------------------------------------------

export function allergenName(code: AllergenCode): string {
  return ALLERGEN_LABELS.find((item) => item.code === code)?.label ?? code;
}

/** The allergens in the order the list names them, whatever order the server sent. */
export function inListOrder(codes: readonly AllergenCode[]): AllergenCode[] {
  const wanted = new Set(codes);
  return ALLERGEN_LABELS.map((item) => item.code).filter((code) => wanted.has(code));
}

export function sameAllergens(a: readonly AllergenCode[], b: readonly AllergenCode[]): boolean {
  return a.length === b.length && inListOrder(a).join() === inListOrder(b).join();
}

/** "Milk, peanuts and sesame". */
export function allergenList(codes: readonly AllergenCode[]): string {
  const names = inListOrder(codes).map((code) => allergenName(code).replace(/ \(.*\)$/, ''));
  if (names.length === 0) return '';
  const lower = names.map((name, index) => (index === 0 ? name : name.toLowerCase()));
  return new Intl.ListFormat('en-GB', { style: 'long', type: 'conjunction' }).format(lower);
}

// ------------------------------------------------------------------------------------------------
// The workspace's days
// ------------------------------------------------------------------------------------------------

export function workedOutOn(
  instant: string,
  timeZone: string,
  today: string,
  locale: string,
): string {
  const day = dayInZone(instant, timeZone);
  return day === today ? $localize`today` : dayWords(day, today, locale);
}

export function longDay(date: string, locale: string): string {
  return formatDate(date, 'EEEE d MMMM y', locale);
}
