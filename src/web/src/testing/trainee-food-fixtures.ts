import type {
  FoodLogDayView,
  FoodLogEntryView,
  FoodLogFoodPage,
  FoodLogFoodView,
  FoodLogWeekDayView,
} from '../app/core/api/generated';

/**
 * A trainee's Food (the trainee fix plan's CX17b1), as CX17a's calorie log and CX39a's numbers off answer it. The
 * house's week starts on Monday 30 November 2026; its today is Thursday 3 December. Every figure is a sample.
 */
export const FOOD_TODAY = '2026-12-03';
export const FOOD_WEEK_START = '2026-11-30';

export const BANANA_ENTRY: FoodLogEntryView = {
  id: 'entry-banana',
  name: 'Banana',
  amount: 120,
  unit: 'Gram',
  calories: 106.8,
  proteinGrams: 1.32,
  carbohydrateGrams: 27.36,
  fatGrams: 0.36,
  fromList: true,
  loggedAtUtc: '2026-12-03T07:12:00Z',
  correctsEntryId: null,
};

export const TYPED_ENTRY: FoodLogEntryView = {
  id: 'entry-typed',
  name: 'Mum’s mujaddara',
  amount: null,
  unit: null,
  calories: 540,
  proteinGrams: null,
  carbohydrateGrams: null,
  fatGrams: null,
  fromList: false,
  loggedAtUtc: '2026-12-03T12:40:00Z',
  correctsEntryId: null,
};

function weekDay(
  date: string,
  calories: number,
  protein: number | null,
  items: number,
  mealPlanDay = false,
): FoodLogWeekDayView {
  return {
    date,
    calories,
    proteinGrams: protein,
    carbohydrateGrams: protein === null ? null : 0,
    fatGrams: protein === null ? null : 0,
    items,
    mealPlanDay,
  };
}

/** Free: calories alone, macros hidden by the server. Monday and today logged, Tuesday and Wednesday not. */
export function freeDay(overrides: Partial<FoodLogDayView> = {}): FoodLogDayView {
  const entries = [
    { ...BANANA_ENTRY, proteinGrams: null, carbohydrateGrams: null, fatGrams: null },
    TYPED_ENTRY,
  ];
  return {
    date: FOOD_TODAY,
    today: FOOD_TODAY,
    weekStart: FOOD_WEEK_START,
    macrosShown: false,
    entries,
    totals: {
      calories: 646.8,
      proteinGrams: null,
      carbohydrateGrams: null,
      fatGrams: null,
      items: 2,
      itemsWithoutMacros: 2,
    },
    week: [
      weekDay('2026-11-30', 1840, null, 4),
      weekDay('2026-12-01', 0, null, 0),
      weekDay('2026-12-02', 0, null, 0),
      weekDay(FOOD_TODAY, 646.8, null, 2),
    ],
    numbersOff: false,
    numbersOffVersion: null,
    target: null,
    ...overrides,
  };
}

/** Pro: protein, carbs and fat too. */
export function proDay(overrides: Partial<FoodLogDayView> = {}): FoodLogDayView {
  return freeDay({
    macrosShown: true,
    entries: [BANANA_ENTRY, TYPED_ENTRY],
    totals: {
      calories: 646.8,
      proteinGrams: 1.32,
      carbohydrateGrams: 27.36,
      fatGrams: 0.36,
      items: 2,
      itemsWithoutMacros: 1,
    },
    week: [
      weekDay('2026-11-30', 1840, 92, 4),
      weekDay('2026-12-01', 0, null, 0),
      weekDay('2026-12-02', 0, null, 0),
      weekDay(FOOD_TODAY, 646.8, 1.32, 2),
    ],
    ...overrides,
  });
}

/** Max on a day its meal plan covers: the meal plan's log is counted, and Food takes no new item. */
export function maxMealPlanDay(overrides: Partial<FoodLogDayView> = {}): FoodLogDayView {
  return proDay({
    entries: [],
    totals: {
      calories: 1450,
      proteinGrams: 120,
      carbohydrateGrams: 150,
      fatGrams: 40,
      items: 0,
      itemsWithoutMacros: 0,
    },
    week: [
      weekDay('2026-11-30', 1840, 92, 4),
      weekDay('2026-12-01', 0, null, 0),
      weekDay('2026-12-02', 0, null, 0),
      weekDay(FOOD_TODAY, 1450, 120, 0, true),
    ],
    ...overrides,
  });
}

/** An empty day: nothing logged this week. */
export function emptyDay(overrides: Partial<FoodLogDayView> = {}): FoodLogDayView {
  return freeDay({
    entries: [],
    totals: {
      calories: 0,
      proteinGrams: null,
      carbohydrateGrams: null,
      fatGrams: null,
      items: 0,
      itemsWithoutMacros: 0,
    },
    week: [],
    ...overrides,
  });
}

export const BANANA_FOOD: FoodLogFoodView = {
  foodItemVersionId: 'version-banana',
  name: 'Banana',
  basisQuantity: 100,
  basisUnit: 'Gram',
  preparationBasis: 'Raw',
  calories: 89,
  proteinGrams: null,
  carbohydrateGrams: null,
  fatGrams: null,
};

export const PITA_FOOD: FoodLogFoodView = {
  foodItemVersionId: 'version-pita',
  name: 'Pita bread',
  basisQuantity: 1,
  basisUnit: 'Serving',
  preparationBasis: 'AsSold',
  calories: 165,
  proteinGrams: null,
  carbohydrateGrams: null,
  fatGrams: null,
};

export function foodPage(items: readonly FoodLogFoodView[], total = items.length): FoodLogFoodPage {
  return { total, skip: 0, take: 25, items: [...items] };
}
