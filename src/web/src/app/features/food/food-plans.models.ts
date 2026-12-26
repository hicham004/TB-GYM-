import { formatNumber } from '@angular/common';
import type {
  HouseMealPlanDayView,
  HouseMealPlanOwnPlanView,
  HouseMealPlanPageView,
  HouseMealPlanShelfItemView,
  HouseMealPlanShelfView,
} from '../../core/api/generated';
import { houseTierName, type HouseTierKey } from '../../core/i18n/house-tier-names';
import { allergenText } from '../nutrition/recipe.models';
import { addDays, dayWords, decimal, kcalWords, macroWords } from './food-page.models';

/**
 * TB Gym's meal plans as a trainee of its own space reads them on Food (MP4e on NUT-021): the shelf, a plan's page and
 * the start sheet's words. Every number and every day the server holds is the server's: the closeness of each plan to
 * the reader's target, the closest one, the days a Start takes and every refusal. Nothing here is kept or sent anywhere.
 */

/** The most days a picked plan runs (MP4's decision 4; the server's `HouseMealPlanRules.MaximumPickDays`). */
export const MOST_PICK_DAYS = 84;

/** A plan on the shelf as its card says it. */
export interface ShelfPlan {
  readonly listingId: string;
  readonly name: string;
  /** Whom it suits, as the staff typed it; '' when they typed nothing. */
  readonly suits: string;
  /** "2,000 kcal a day". */
  readonly calories: string;
  /** "Protein 120 g · Carbs 220 g · Fat 65 g". */
  readonly macros: string;
  /** "7 days, then it repeats". */
  readonly days: string;
  /** "4 meals a day", from its first day; null for a first day with none. */
  readonly meals: string | null;
  /** "150 kcal under your target", "On your target"; null without a target. */
  readonly fit: string | null;
  readonly closest: boolean;
  /** The card's link for a screen reader, its visible words first: "See the plan: {name}". */
  readonly seeName: string;
}

/** The plan of the reader's own that runs, as the shelf names it. */
export interface RunningPlan {
  readonly name: string;
  readonly pickedByClient: boolean;
  /** Its last day: "Sun 24 Jan". */
  readonly until: string;
}

/** The shelf as `/food/plans` draws it. */
export interface FoodShelf {
  /** A paid plan of theirs covers Nutrition today, which Start needs. */
  readonly covered: boolean;
  readonly numbersOff: boolean;
  readonly hasTarget: boolean;
  /** The plan closest to the reader's target, under "Closest to your target"; null without a target. */
  readonly closest: ShelfPlan | null;
  /** Every other plan in the read's order; every plan without a target. */
  readonly others: readonly ShelfPlan[];
  /** The day a Start would begin (today, or the day after a stopped plan that still holds today); null while one runs. */
  readonly startsOn: string | null;
  readonly running: RunningPlan | null;
}

/** "150 kcal under your target", "120 kcal over your target", or "On your target" for less than half a kcal apart. */
export function fitWords(caloriesFromTarget: number | null, locale: string): string | null {
  if (caloriesFromTarget === null) return null;
  const apart = Math.round(Math.abs(caloriesFromTarget));
  if (apart === 0) {
    return $localize`:Meal plans; a plan's calories the same as the reader's target:On your target`;
  }
  return caloriesFromTarget < 0
    ? $localize`:Meal plans; a plan's calories under the reader's target:${kcalWords(apart, locale)}:kcal: under your target`
    : $localize`:Meal plans; a plan's calories over the reader's target:${kcalWords(apart, locale)}:kcal: over your target`;
}

/** "7 days, then it repeats"; a plan of one day is "The same day, every day". */
export function daysWords(dayCount: number): string {
  return dayCount === 1
    ? $localize`:Meal plans; a plan of one day:The same day, every day`
    : $localize`:Meal plans; a plan's days before it repeats:${dayCount}:days: days, then it repeats`;
}

/** "4 meals a day", "1 meal a day"; null for none. */
export function mealsWords(meals: number): string | null {
  if (meals < 1) return null;
  return meals === 1
    ? $localize`:Meal plans; one meal a day:1 meal a day`
    : $localize`:Meal plans; meals a day:${meals}:meals: meals a day`;
}

export function toShelfPlan(item: HouseMealPlanShelfItemView, locale: string): ShelfPlan {
  return {
    listingId: item.listingId,
    name: item.planName,
    suits: item.suits.trim(),
    calories: $localize`:Meal plans; a plan's daily calories:${kcalWords(decimal(item.calories) ?? 0, locale)}:kcal: a day`,
    macros:
      macroWords(
        decimal(item.proteinGrams) ?? 0,
        decimal(item.carbohydrateGrams) ?? 0,
        decimal(item.fatGrams) ?? 0,
        locale,
      ) ?? '',
    days: daysWords(decimal(item.dayCount) ?? 1),
    meals: mealsWords(decimal(item.firstDayMealCount) ?? 0),
    fit: fitWords(decimal(item.caloriesFromTarget ?? null), locale),
    closest: item.closest,
    seeName: $localize`:Meal plans; a card's link for a screen reader:See the plan: ${item.planName}:plan:`,
  };
}

export function toRunningPlan(plan: HouseMealPlanOwnPlanView, locale: string): RunningPlan {
  return {
    name: plan.planName,
    pickedByClient: plan.pickedByClient,
    until: dayWords(addDays(plan.endDateExclusive, -1), plan.startDate, locale),
  };
}

/**
 * The shelf's read as the page draws it: with a target, the plan the server marks closest first and the others in the
 * read's order; with none, every plan in that order; while numbers are off, none (the server sends none either).
 */
export function toFoodShelf(view: HouseMealPlanShelfView, locale: string): FoodShelf {
  const hasTarget = !view.numbersOff && decimal(view.targetCalories ?? null) !== null;
  const plans = view.numbersOff ? [] : view.plans.map((item) => toShelfPlan(item, locale));
  const closest = hasTarget ? (plans.find((plan) => plan.closest) ?? null) : null;
  return {
    covered: view.mealPlansCovered,
    numbersOff: view.numbersOff,
    hasTarget,
    closest,
    others: plans.filter((plan) => plan !== closest),
    startsOn: view.startsOn ?? null,
    running: view.running ? toRunningPlan(view.running, locale) : null,
  };
}

/** An option of a meal in the sample: its recipe's name, and "1 serving · 520 kcal". */
export interface SampleOption {
  readonly name: string;
  readonly amount: string;
}

/** A meal of the sample, as the client's day lists it: "Meal 1", its name and its options in the coach's order. */
export interface SampleMeal {
  readonly key: string;
  readonly kicker: string;
  readonly name: string;
  readonly options: readonly SampleOption[];
}

/** A day of the sample: its number for the day picker, and its meals. */
export interface SampleDay {
  readonly value: string;
  readonly meals: readonly SampleMeal[];
}

/** The plan's own daily target, which becomes the reader's while it runs. */
export interface PlanTarget {
  readonly calories: number;
  readonly protein: number;
  readonly carbs: number;
  readonly fat: number;
}

export interface PlanDetail {
  readonly summary: ShelfPlan;
  /** The plan's notes for the client, as typed; null with none. */
  readonly notes: string | null;
  /** "Contains gluten, milk", the coach's screens' words; null when its recipes declare none. */
  readonly allergens: string | null;
  readonly days: readonly SampleDay[];
  readonly target: PlanTarget;
}

/** A plan's page as `/food/plans/:listingId` draws it; no plan while numbers are off. */
export interface FoodPlanPage {
  readonly covered: boolean;
  readonly numbersOff: boolean;
  readonly plan: PlanDetail | null;
}

/** "1 serving · 520 kcal", "1.5 servings · 780 kcal". */
export function servingsWords(servings: number, calories: number, locale: string): string {
  const amount = formatNumber(servings, locale, '1.0-2');
  const kcal = kcalWords(calories, locale);
  return servings === 1
    ? $localize`:Meal plans; one serving of an option and its calories:${amount}:servings: serving · ${kcal}:kcal:`
    : $localize`:Meal plans; servings of an option and their calories:${amount}:servings: servings · ${kcal}:kcal:`;
}

function sampleDay(day: HouseMealPlanDayView, locale: string): SampleDay {
  const number = decimal(day.day) ?? 1;
  return {
    value: String(number),
    meals: day.meals.map((meal, index) => ({
      key: `${number}-${index}`,
      kicker: $localize`:Meal plans; a meal's number on a day of the sample:Meal ${index + 1}:meal:`,
      name: meal.name,
      options: meal.options.map((option) => ({
        name: option.recipeName,
        amount: servingsWords(decimal(option.servings) ?? 0, decimal(option.calories) ?? 0, locale),
      })),
    })),
  };
}

export function toFoodPlanPage(view: HouseMealPlanPageView, locale: string): FoodPlanPage {
  const detail = view.numbersOff ? null : (view.plan ?? null);
  return {
    covered: view.mealPlansCovered,
    numbersOff: view.numbersOff,
    plan:
      detail === null
        ? null
        : {
            summary: toShelfPlan(detail.summary, locale),
            notes: detail.notes && detail.notes.trim() !== '' ? detail.notes : null,
            allergens: allergenText(detail.allergens) || null,
            days: detail.days.map((day) => sampleDay(day, locale)),
            target: {
              calories: decimal(detail.summary.calories) ?? 0,
              protein: decimal(detail.summary.proteinGrams) ?? 0,
              carbs: decimal(detail.summary.carbohydrateGrams) ?? 0,
              fat: decimal(detail.summary.fatGrams) ?? 0,
            },
          },
  };
}

/** What the start sheet says before Start: the days it takes, why it ends then, and the target it brings. */
export interface StartLines {
  /** "From Thu 26 Dec to Sun 24 Jan"; "From Thu 26 Dec" when the paid plan's end is not known; null with no first day. */
  readonly dates: string | null;
  /** "It runs until your Pro ends." or "12 weeks is the longest a meal plan runs." */
  readonly why: string;
  /** "While it runs, your daily target is the plan’s: 2,000 kcal · Protein 120 g · Carbs 220 g · Fat 65 g." */
  readonly target: string;
}

/**
 * The start sheet's words, as the server will place the plan (MP4's decision 4): from `startsOn` through the last day
 * the reader's access to Nutrition covers (`accessEndsExclusive`, the access read's end), 12 weeks at most. A later plan
 * of theirs can end it sooner, which the server's answer names when it lands.
 */
export function startLines(
  target: PlanTarget,
  startsOn: string | null,
  accessEndsExclusive: string | null,
  tier: HouseTierKey,
  locale: string,
): StartLines {
  const plan = houseTierName(tier);
  const macros = macroWords(target.protein, target.carbs, target.fat, locale) ?? '';
  const targetLine = $localize`:Meal plans; the start sheet, the daily target a plan brings:While it runs, your daily target is the plan’s: ${kcalWords(target.calories, locale)}:kcal: · ${macros}:macros:.`;
  const longest = startsOn === null ? null : addDays(startsOn, MOST_PICK_DAYS);
  const endExclusive =
    longest === null || accessEndsExclusive === null
      ? null
      : accessEndsExclusive < longest
        ? accessEndsExclusive
        : longest;
  if (startsOn === null || endExclusive === null || endExclusive <= startsOn) {
    return {
      dates:
        startsOn === null
          ? null
          : $localize`:Meal plans; the start sheet, the first day alone:From ${dayWords(startsOn, startsOn, locale)}:first:`,
      why: $localize`:Meal plans; the start sheet, when a plan ends when its end is not known:It runs until your ${plan}:tier: ends, 12 weeks at most.`,
      target: targetLine,
    };
  }
  const first = dayWords(startsOn, startsOn, locale);
  const last = dayWords(addDays(endExclusive, -1), startsOn, locale);
  return {
    dates: $localize`:Meal plans; the start sheet, the first and last day:From ${first}:first: to ${last}:last:`,
    why:
      endExclusive === accessEndsExclusive
        ? $localize`:Meal plans; the start sheet, a plan ends with the paid plan:It runs until your ${plan}:tier: ends.`
        : $localize`:Meal plans; the start sheet, a plan ends after 12 weeks:12 weeks is the longest a meal plan runs.`,
    target: targetLine,
  };
}

/** Where a refused Start leads: the numbers, Get help, the plan that runs, or the door to Pro. */
export type StartWay = 'numbers' | 'help' | 'plan' | 'pro';

/** A Start the server refused, in its words, with its way on. */
export interface StartRefusal {
  readonly message: string;
  readonly way: StartWay;
}

/**
 * The refusals the page says under the plan, each with its way on (MP4e): no target yet to the numbers, a plan under
 * the lowest TB Gym goes with Get help, a plan that runs to it, and meal plans off the reader's plan with the door to
 * Pro. Null for anything else, which the start sheet says itself.
 */
export function startRefusal(code: string | null, message: string): StartRefusal | null {
  switch (code) {
    case 'target_needed':
      return { message, way: 'numbers' };
    case 'meal_plan_under_floor':
      return { message, way: 'help' };
    case 'meal_plan_running':
      return { message, way: 'plan' };
    case 'meal_plans_need_pro':
      return { message, way: 'pro' };
    default:
      return null;
  }
}
