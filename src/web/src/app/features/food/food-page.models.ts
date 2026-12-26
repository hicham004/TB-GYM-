import { formatDate, formatNumber } from '@angular/common';
import type {
  FoodLogDayView,
  FoodLogEntryView,
  FoodLogFoodView,
  FoodLogWeekDayView,
  FoodQuantityUnit,
} from '../../core/api/generated';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { asciiDigits } from '../../ui/ascii-digits';
import type { HousePlans } from '../account/house-plans.models';
import { priceLine, type PriceLine } from '../training/house-programs.models';

/**
 * Food's day and week for a trainee of TB Gym's own space (the trainee fix plan's CX17b1, NUT-016), as the calorie
 * log's read gives them. Every number is the server's: nothing is worked out here but its words (the coachless review's
 * B27 saw one banana as 89 kcal in a search and 99 once saved). Words only for what this phone shows; none of it is
 * kept or sent anywhere.
 */

/** This phone's answer to Food's check (CLI-019): kept under the account, the answer alone. */
export const FOOD_CHECK = 'food-check';
export const FOOD_CHECK_NONE = 'none';

/**
 * The check's words (CX17b1 item 5). On Pro and Max, whose Food holds the plate guide, it ends with the coachless plan's
 * "Your plate still works, and a doctor or dietitian can set yours." (CX17c item 8); Free has no plate guide.
 */
export function foodCheckWords(macrosShown: boolean): string {
  return macrosShown
    ? $localize`:Food's check on Pro and Max:Numbers aren’t right for everyone. If you’re pregnant or breastfeeding, take medicine for diabetes or another condition, or have had an eating disorder, please don’t use calorie numbers. Your plate still works, and a doctor or dietitian can set yours.`
    : $localize`:Food's check on Free:Numbers aren’t right for everyone. If you’re pregnant or breastfeeding, take medicine for diabetes or another condition, or have had an eating disorder, please don’t use calorie numbers. A doctor or dietitian can set yours.`;
}

/** What stands where the day and the week are: the check, numbers off, or the numbers. */
export type FoodShows = 'check' | 'off' | 'numbers';

/**
 * Numbers off come first (NUT-017); with them on, nothing shows before this phone holds an answer to the check; and
 * "Show numbers" with no answer here asks the check first.
 */
export function foodShows(numbersOff: boolean, checked: boolean, checking: boolean): FoodShows {
  if (checking) return 'check';
  if (numbersOff) return 'off';
  return checked ? 'numbers' : 'check';
}

export interface FoodEntryRow {
  readonly id: string;
  readonly name: string;
  /** "120 g", "1 serving"; null for a typed food given no amount. */
  readonly amount: string | null;
  readonly kcal: string;
  /** "Protein 1.3 g · Carbs 27 g · Fat 0.4 g" on Pro and Max, for an item that has them. */
  readonly macros: string | null;
  readonly removeLabel: string;
}

export interface FoodWeekDay {
  readonly date: string;
  /** The weekday's letter: "M". */
  readonly letter: string;
  /** "1,840" where something was logged, else null. */
  readonly kcal: string | null;
  /** "P 92 g" on Pro and Max where something was logged. */
  readonly protein: string | null;
  readonly today: boolean;
  /** What a screen reader hears: "Monday 30 November: 1,840 kcal", or "… nothing logged". */
  readonly label: string;
}

/** A day of the house's week the add sheet may log on: today, and the earlier days of the week. */
export interface FoodDayChoice {
  readonly value: string;
  readonly label: string;
}

export interface FoodDay {
  readonly date: string;
  readonly today: string;
  readonly macrosShown: boolean;
  readonly numbersOff: boolean;
  /** The preference's version for the next change; null before the first one is kept (CX39a). */
  readonly numbersOffVersion: number | null;
  /** "Today · Thu 3 Dec". */
  readonly heading: string;
  /** "1,840 kcal today", or "Nothing logged yet today." */
  readonly total: string;
  /** "Protein 92 g · Carbs 210 g · Fat 61 g" on Pro and Max. */
  readonly macros: string | null;
  readonly entries: readonly FoodEntryRow[];
  readonly week: readonly FoodWeekDay[];
  /** A day the trainee's meal plan covers (Max): it is logged on Meals, and Food takes no new item on it. */
  readonly mealPlanDay: boolean;
  /** Today first, then this week's earlier days, newest first. */
  readonly days: readonly FoodDayChoice[];
  /** The house week's first day, so "This week" is said of the week a check weighed (CX17b2). */
  readonly weekStart: string;
  /** The day's totals as the server counted them (CX17b2's "{eaten} of {target}"); protein 0 where none was counted. */
  readonly eatenCalories: number;
  readonly eatenProtein: number;
  /** The day's target on Pro and Max while numbers are on (CX39a): the target in force, or a Max meal plan's own. */
  readonly target: FoodDayTarget | null;
}

/** The food log's day target (CX39a): its calories and protein, and whether a meal plan set them. */
export interface FoodDayTarget {
  readonly calories: number;
  readonly protein: number | null;
  readonly fromMealPlan: boolean;
}

/** The server's decimals arrive as numbers or strings (exact decimals in the OpenAPI document). */
export function decimal(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

export function kcalNumber(value: number, locale: string): string {
  return formatNumber(Math.round(value), locale, '1.0-0');
}

export function kcalWords(value: number, locale: string): string {
  return $localize`:Food; calories, always with their unit:${kcalNumber(value, locale)}:kcal: kcal`;
}

/** Grams with a no-break space, so a narrow line never leaves the "g" alone. */
export function gramWords(value: number, locale: string): string {
  return $localize`:Food; grams, always with their unit:${formatNumber(value, locale, '1.0-1')}:grams:\u00a0g`;
}

/** "Protein 92 g · Carbs 210 g · Fat 61 g": protein first, each name bound to its grams, so it wraps only at a dot. */
export function macroWords(
  protein: number | null,
  carbs: number | null,
  fat: number | null,
  locale: string,
): string | null {
  if (protein === null || carbs === null || fat === null) return null;
  return $localize`:Food; a day's or an item's protein, carbs and fat:Protein\u00a0${gramWords(protein, locale)}:protein: · Carbs\u00a0${gramWords(carbs, locale)}:carbs: · Fat\u00a0${gramWords(fat, locale)}:fat:`;
}

/** "120 g", "250 ml", "1 serving", "2 servings". */
export function amountWords(amount: number, unit: FoodQuantityUnit, locale: string): string {
  const quantity = formatNumber(amount, locale, '1.0-2');
  switch (unit) {
    case 'Gram':
      return $localize`:Food; an amount in grams:${quantity}:amount: g`;
    case 'Millilitre':
      return $localize`:Food; an amount in millilitres:${quantity}:amount: ml`;
    case 'Serving':
      return amount === 1
        ? $localize`:Food; one serving:${quantity}:amount: serving`
        : $localize`:Food; several servings:${quantity}:amount: servings`;
  }
}

/** The amount box's label for a food of the list, in that food's own unit. */
export function amountLabel(unit: FoodQuantityUnit): string {
  switch (unit) {
    case 'Gram':
      return $localize`Amount (g)`;
    case 'Millilitre':
      return $localize`Amount (ml)`;
    case 'Serving':
      return $localize`Servings`;
  }
}

/** A day the way Membership writes it: "Thu 3 Dec" this year, "3 Dec 2025" in another. */
export function dayWords(date: string, today: string, locale: string): string {
  return date.slice(0, 4) === today.slice(0, 4)
    ? formatDate(date, 'EEE d MMM', locale)
    : formatDate(date, 'd MMM y', locale);
}

/** The ISO day `days` after `date`, in calendar days. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function entryRow(entry: FoodLogEntryView, macrosShown: boolean, locale: string): FoodEntryRow {
  const amount = decimal(entry.amount ?? null);
  return {
    id: entry.id,
    name: entry.name,
    amount: amount !== null && entry.unit ? amountWords(amount, entry.unit, locale) : null,
    kcal: kcalWords(decimal(entry.calories) ?? 0, locale),
    macros: macrosShown
      ? macroWords(
          decimal(entry.proteinGrams ?? null),
          decimal(entry.carbohydrateGrams ?? null),
          decimal(entry.fatGrams ?? null),
          locale,
        )
      : null,
    removeLabel: $localize`:Food; an item's Remove button for a screen reader:Remove ${entry.name}:food:`,
  };
}

function weekDay(
  date: string,
  found: FoodLogWeekDayView | undefined,
  today: string,
  macrosShown: boolean,
  locale: string,
): FoodWeekDay {
  const calories = decimal(found?.calories ?? null) ?? 0;
  const logged = found !== undefined && (calories > 0 || (decimal(found.items) ?? 0) > 0);
  const protein = logged && macrosShown ? decimal(found.proteinGrams ?? null) : null;
  const named = formatDate(date, 'EEEE d MMMM', locale);
  const said = logged
    ? protein !== null
      ? $localize`:Food; a week's day for a screen reader, on Pro and Max:${named}:day:: ${kcalWords(calories, locale)}:kcal:, ${gramWords(protein, locale)}:grams: protein`
      : $localize`:Food; a week's day for a screen reader:${named}:day:: ${kcalWords(calories, locale)}:kcal:`
    : $localize`:Food; a week's day with nothing logged, for a screen reader:${named}:day:: nothing logged`;
  return {
    date,
    letter: formatDate(date, 'EEEEE', locale),
    kcal: logged ? kcalNumber(calories, locale) : null,
    protein:
      protein !== null
        ? // Whole grams in the week's narrow day; its spoken label keeps the tenth.
          $localize`:Food; a week's day's protein, short:P ${gramWords(Math.round(protein), locale)}:grams:`
        : null,
    today: date === today,
    label:
      date === today ? $localize`:Food; the week's day that is today:${said}:day: (today)` : said,
  };
}

/** The read as Food shows it. */
export function toFoodDay(view: FoodLogDayView, locale: string): FoodDay {
  const macrosShown = view.macrosShown;
  const totals = view.totals;
  const calories = decimal(totals.calories) ?? 0;
  const byDate = new Map(view.week.map((day) => [day.date, day]));
  const thisDay = byDate.get(view.date);
  const logged = calories > 0 || (decimal(totals.items) ?? 0) > 0;
  const week = Array.from({ length: 7 }, (_, index) => addDays(view.weekStart, index)).map((date) =>
    weekDay(date, byDate.get(date), view.today, macrosShown, locale),
  );
  const days: FoodDayChoice[] = [{ value: view.today, label: $localize`Today` }];
  for (let date = addDays(view.today, -1); date >= view.weekStart; date = addDays(date, -1)) {
    days.push({ value: date, label: dayWords(date, view.today, locale) });
  }
  const version = decimal(view.numbersOffVersion ?? null);
  return {
    date: view.date,
    today: view.today,
    macrosShown,
    numbersOff: view.numbersOff === true,
    numbersOffVersion: version,
    heading: $localize`:Food; the day's heading:Today · ${dayWords(view.date, view.today, locale)}:day:`,
    total: logged
      ? $localize`:Food; the day's total:${kcalWords(calories, locale)}:kcal: today`
      : $localize`Nothing logged yet today.`,
    macros:
      macrosShown && logged
        ? macroWords(
            decimal(totals.proteinGrams ?? null) ?? 0,
            decimal(totals.carbohydrateGrams ?? null) ?? 0,
            decimal(totals.fatGrams ?? null) ?? 0,
            locale,
          )
        : null,
    entries: view.entries.map((entry) => entryRow(entry, macrosShown, locale)),
    week,
    mealPlanDay: thisDay?.mealPlanDay === true,
    days,
    weekStart: view.weekStart,
    eatenCalories: calories,
    eatenProtein: decimal(totals.proteinGrams ?? null) ?? 0,
    target: view.target
      ? {
          calories: decimal(view.target.calories) ?? 0,
          protein: decimal(view.target.proteinGrams),
          fromMealPlan: view.target.fromMealPlan,
        }
      : null,
  };
}

/**
 * Food's doors (CX17b1 item 8; the coachless plan's default 5, prices at each Free limit): on Free, what Pro adds, with
 * the shelf's price line; on Free and Pro, the meal plan Max holds; on Max, none. Each tier's name comes from the one
 * source. Pro's sentence names only what is built: the daily target since CX17b2, the plate guide since CX17c, meal
 * plans since MP4e, whose shelf the door also opens.
 */
export interface FoodDoors {
  /**
   * Free alone: "With Pro: protein, carbs and fat, a daily target worked out for you, a guide to filling your plate,
   * and meal plans." over CX16b2's price line, whose `getPro` links Membership.
   */
  readonly pro: { readonly line: string; readonly price: PriceLine } | null;
  /** Free and Pro: "A meal plan made for you comes with Max."; "See Max" only while the plans read lists a Max plan. */
  readonly max: { readonly line: string; readonly seeMax: boolean } | null;
}

/**
 * The doors for who reads: a trainee whom Max does not coach gets them, Free (the food log's `macrosShown` false, as
 * CX17a gives it to Free alone) both, Pro the Max door alone; Max, a coach's client and an unknown reader none.
 * `plans` is the house's plans read, null while it could not be read: the price line then says "With Pro" alone and
 * "See Max" stays away. Max stays off until CX40 and CX41 (default 20), so the server lists no Max plan before then.
 */
export function foodDoors(
  voice: ClientVoice,
  macrosShown: boolean,
  plans: HousePlans | null,
  locale: string,
): FoodDoors | null {
  if (voice !== 'trainee') return null;
  const pro = houseTierName('ProPlus');
  const max = houseTierName('Max');
  return {
    pro: macrosShown
      ? null
      : {
          line: $localize`:Food; Free's door, what Pro adds:With ${pro}:tier:: protein, carbs and fat, a daily target worked out for you, a guide to filling your plate, and meal plans.`,
          price: priceLine(plans, locale),
        },
    max: {
      line: $localize`:Food; the door to Max on Free and Pro:A meal plan made for you comes with ${max}:tier:.`,
      seeMax: plans?.plans.some((offer) => offer.tier === 'Max') === true,
    },
  };
}

/** One of TB Gym's foods as the add sheet lists it. */
export interface FoodPick {
  readonly versionId: string;
  readonly name: string;
  readonly unit: FoodQuantityUnit;
  /** "52 kcal per 100 g", "180 kcal per serving": the list's own numbers, while numbers show. */
  readonly line: string;
}

export function toFoodPick(view: FoodLogFoodView, locale: string): FoodPick {
  const basis = decimal(view.basisQuantity) ?? 1;
  const kcal = kcalWords(decimal(view.calories) ?? 0, locale);
  const line =
    view.basisUnit === 'Serving' && basis === 1
      ? $localize`:Food; a listed food's calories for one serving:${kcal}:kcal: per serving`
      : $localize`:Food; a listed food's calories for its basis:${kcal}:kcal: per ${amountWords(basis, view.basisUnit, locale)}:basis:`;
  return { versionId: view.foodItemVersionId, name: view.name, unit: view.basisUnit, line };
}

/**
 * A number typed in any script (CX07a's `asciiDigits`, and the Arabic decimal sign): "١٢٫٥" reads 12.5, "1,200" reads
 * 1200; null for nothing typed, NaN for anything else.
 */
export function typedNumber(text: string): number | null {
  const plain = asciiDigits(text).replace(/\s+/g, '').replace(/٫/g, '.');
  if (plain === '') return null;
  if (/^\d+(\.\d+)?$/.test(plain) || /^\.\d+$/.test(plain)) return Number(plain);
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain)) return Number(plain.replace(/,/g, ''));
  return Number.NaN;
}

/** The bounds CX17a keeps (FoodLogRule), so a box says what is wrong before anything is sent; the server decides. */
export const FOOD_NAME_MAX = 200;
export const FOOD_CALORIES_MAX = 20_000;
export const FOOD_MACRO_MAX = 10_000;
export const FOOD_AMOUNT_MAX = 100_000;

export function nameProblems(name: string): string[] {
  const trimmed = name.trim();
  return trimmed === '' || trimmed.length > FOOD_NAME_MAX
    ? [$localize`Give the food a name of up to 200 characters.`]
    : [];
}

export function caloriesProblems(value: number | null): string[] {
  return value === null || Number.isNaN(value) || value < 0 || value > FOOD_CALORIES_MAX
    ? [$localize`Give the calories, from 0 to 20,000.`]
    : [];
}

export function amountProblems(value: number | null): string[] {
  return value === null || Number.isNaN(value) || value <= 0 || value > FOOD_AMOUNT_MAX
    ? [$localize`Give an amount above 0 and up to 100,000.`]
    : [];
}

/** Protein, carbs and fat: all three or none, each from 0 to 10,000 g (CX17a). */
export function macroProblems(values: readonly (number | null)[]): string[] {
  const given = values.filter((value) => value !== null);
  if (given.length === 0) return [];
  if (given.some((value) => Number.isNaN(value) || value < 0 || value > FOOD_MACRO_MAX)) {
    return [$localize`Protein, carbs and fat each run from 0 to 10,000 g.`];
  }
  return given.length === values.length
    ? []
    : [$localize`Give protein, carbs and fat together, or none of them.`];
}
