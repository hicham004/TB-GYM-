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
 * the start sheet's words; since MP4f Food's card, the plan that runs and the stop sheet's day. Every number and every
 * day the server holds is the server's: the closeness of each plan to the reader's target, the closest one, the days a
 * Start takes, the day a Stop frees, the house's today and every refusal. Nothing here is kept or sent anywhere.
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

/** What Stop needs and says for the running plan they picked (MP4f on MP4d's Stop). */
export interface StopPlan {
  readonly planId: string;
  readonly name: string;
  /** The plan's row version as read, which Stop sends. */
  readonly version: number;
  /** "From tomorrow, you log what you eat on Food again.", on the day the server says a Stop now frees. */
  readonly from: string;
  /** The Stop button's name for a screen reader, its visible words first: "Stop this plan: {name}". */
  readonly stopName: string;
}

/** The plan of the reader's own that runs, as the shelf names it. */
export interface RunningPlan {
  readonly planId: string;
  readonly name: string;
  readonly pickedByClient: boolean;
  /** Its listing while TB Gym still offers it on the shelf; null otherwise. */
  readonly listingId: string | null;
  /** Its last day: "Sun 24 Jan". */
  readonly until: string;
  /** "Runs until Sun 24 Jan.", or "Starts tomorrow and runs until Sun 24 Jan." for one that begins after today. */
  readonly runs: string;
  /** Stop's plan for a plan they picked; null for their coach's, which only the coach ends (MP4's decision 7). */
  readonly stop: StopPlan | null;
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
  /** "Starts tomorrow." when a Start would begin after today (MP4f); null when it begins today or one runs. */
  readonly starts: string | null;
  readonly running: RunningPlan | null;
}

/**
 * Food's card "Your meal plan" (MP4f), from the shelf's read: the plan that runs with its last day, and Stop for a plan
 * they picked; once nothing runs, the plan that ended last with the day it ended, and Start again while TB Gym still
 * offers it; with neither, nothing but the way to the shelf.
 */
export interface MealPlanCard {
  readonly kind: 'none' | 'running' | 'ended';
  /** The plan that runs, or the one that ended last; null with none. */
  readonly name: string | null;
  /** "Runs until Sun 24 Jan." or "Ended on Sun 24 Jan."; null with none. */
  readonly when: string | null;
  /** Stop's plan, under a plan they picked that runs; null otherwise. */
  readonly stop: StopPlan | null;
  /** On Max, under a plan they picked that runs: their coach can end it and give one of their own. */
  readonly coachLine: boolean;
  /** "Start it again" leads to this listing: the plan that ended last, while it is still offered; null otherwise. */
  readonly againListingId: string | null;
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

/** "Runs until Sun 24 Jan."; a plan that begins after today: "Starts tomorrow and runs until Sun 24 Jan.". */
export function runsWords(
  startDate: string,
  endDateExclusive: string,
  today: string | null,
  locale: string,
): string {
  const last = dayWords(addDays(endDateExclusive, -1), today ?? startDate, locale);
  if (today === null || startDate <= today) {
    return $localize`:Meal plans; a plan of theirs that holds today, its last day:Runs until ${last}:last:.`;
  }
  return startDate === addDays(today, 1)
    ? $localize`:Meal plans; a plan of theirs that begins tomorrow:Starts tomorrow and runs until ${last}:last:.`
    : $localize`:Meal plans; a plan of theirs that begins on a later day:Starts ${dayWords(startDate, today, locale)}:first: and runs until ${last}:last:.`;
}

/** The stop sheet's day (MP4f): "From today, you log what you eat on Food again.", tomorrow, or a later day. */
export function stopFromWords(
  stopsFrom: string | null,
  today: string | null,
  locale: string,
): string {
  if (stopsFrom === null) {
    return $localize`:Meal plans; the stop sheet, when the day a stop frees is not known:From the first day you haven’t logged, you log what you eat on Food again.`;
  }
  if (today !== null && stopsFrom <= today) {
    return $localize`:Meal plans; the stop sheet, a stop that frees today:From today, you log what you eat on Food again.`;
  }
  if (today !== null && stopsFrom === addDays(today, 1)) {
    return $localize`:Meal plans; the stop sheet, a stop that frees tomorrow:From tomorrow, you log what you eat on Food again.`;
  }
  return $localize`:Meal plans; the stop sheet, a stop that frees a later day:From ${dayWords(stopsFrom, today ?? stopsFrom, locale)}:day:, you log what you eat on Food again.`;
}

/** "Starts tomorrow." or "Starts Sat 28 Dec." when a Start would begin after today; null when it begins today. */
export function startsWords(
  startsOn: string | null,
  today: string | null,
  locale: string,
): string | null {
  if (startsOn === null || today === null || startsOn <= today) return null;
  return startsOn === addDays(today, 1)
    ? $localize`:Meal plans; a Start that would begin tomorrow:Starts tomorrow.`
    : $localize`:Meal plans; a Start that would begin on a later day:Starts ${dayWords(startsOn, today, locale)}:day:.`;
}

/**
 * The day the plan that ended last ended, from its days: "Ended on Sun 24 Jan." (its last day); "Ends today." for a
 * stopped plan that still holds today; "Stopped before its first day." for a pick a stop withdrew whole.
 */
export function endedWords(
  plan: HouseMealPlanOwnPlanView,
  today: string | null,
  locale: string,
): string {
  if (plan.endDateExclusive <= plan.startDate) {
    return $localize`:Meal plans; the plan that ended last, stopped before it held a day:Stopped before its first day.`;
  }
  const lastDay = addDays(plan.endDateExclusive, -1);
  if (today !== null && lastDay === today) {
    return $localize`:Meal plans; the plan that ended last, a stopped plan whose last day is today:Ends today.`;
  }
  if (today !== null && lastDay > today) {
    return $localize`:Meal plans; the plan that ended last, a stopped plan whose last day is to come:Ends ${dayWords(lastDay, today, locale)}:day:.`;
  }
  return $localize`:Meal plans; the plan that ended last, its last day:Ended on ${dayWords(lastDay, today ?? lastDay, locale)}:day:.`;
}

export function toRunningPlan(
  plan: HouseMealPlanOwnPlanView,
  today: string | null,
  locale: string,
): RunningPlan {
  return {
    planId: plan.planId,
    name: plan.planName,
    pickedByClient: plan.pickedByClient,
    listingId: plan.listingId ?? null,
    until: dayWords(addDays(plan.endDateExclusive, -1), today ?? plan.startDate, locale),
    runs: runsWords(plan.startDate, plan.endDateExclusive, today, locale),
    stop: plan.pickedByClient
      ? {
          planId: plan.planId,
          name: plan.planName,
          version: decimal(plan.version) ?? 0,
          from: stopFromWords(plan.stopsFrom ?? null, today, locale),
          stopName: $localize`:Meal plans; the Stop button's name for a screen reader:Stop this plan: ${plan.planName}:plan:`,
        }
      : null,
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
  const today = view.today ?? null;
  return {
    covered: view.mealPlansCovered,
    numbersOff: view.numbersOff,
    hasTarget,
    closest,
    others: plans.filter((plan) => plan !== closest),
    startsOn: view.startsOn ?? null,
    starts: view.running ? null : startsWords(view.startsOn ?? null, today, locale),
    running: view.running ? toRunningPlan(view.running, today, locale) : null,
  };
}

/**
 * Food's card from the shelf's read (MP4f): the plan that runs, Stop under a pick and, on Max, the line that their coach
 * can give their own; else the plan that ended last, with Start again while TB Gym still offers it; else none.
 */
export function mealPlanCard(
  view: HouseMealPlanShelfView,
  max: boolean,
  locale: string,
): MealPlanCard {
  const today = view.today ?? null;
  if (view.running) {
    const running = toRunningPlan(view.running, today, locale);
    return {
      kind: 'running',
      name: running.name,
      when: running.runs,
      stop: running.stop,
      coachLine: max && running.pickedByClient,
      againListingId: null,
    };
  }
  if (view.endedLast) {
    return {
      kind: 'ended',
      name: view.endedLast.planName,
      when: endedWords(view.endedLast, today, locale),
      stop: null,
      coachLine: false,
      againListingId: view.endedLast.listingId ?? null,
    };
  }
  return {
    kind: 'none',
    name: null,
    when: null,
    stop: null,
    coachLine: false,
    againListingId: null,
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
