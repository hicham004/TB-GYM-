import type {
  FoodLogDayView,
  FoodLogEntryView,
  FoodLogFoodPage,
  FoodLogFoodView,
  FoodLogWeekDayView,
  HouseMealPlanShelfView,
  OwnNumbersView,
  OwnTargetView,
  OwnTargetWeeklyCheckView,
  OwnTargetWeeklyOutcome,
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

/**
 * Pro's numbers (the trainee fix plan's CX17b2), as CX39a's target read and CX39b's weekly check answer them: a target
 * worked out on 9 November 2026 from Sami's answers and his weigh-in of the day before. Every figure is a sample.
 */
export function workedOutTarget(overrides: Partial<OwnTargetView> = {}): OwnTargetView {
  return {
    id: 'target-worked-out',
    kind: 'WorkedOut',
    methodKey: 'SelfServeTarget',
    methodVersion: '1.0',
    effectiveOn: '2026-11-09',
    targetCalories: 2288.6,
    shownCalories: 2300,
    proteinGrams: 131.2,
    proteinMissing: null,
    floorCalories: 1767.5,
    floorKind: 'RestingFloor',
    guard: null,
    working: {
      inputs: {
        weighInDate: '2026-11-08',
        weightKilograms: 82,
        heightCentimeters: 178,
        heightSource: 'Profile',
        ageYears: 34,
        sex: 'Male',
        kindOfWork: 'Mixed',
        averageDailySteps: 8000,
        workoutsPerWeek: 4,
      },
      parts: [
        { role: 'RestingEstimate', key: 'MifflinStJeor', version: '1.0', value: 1767.5 },
        { role: 'Activity', key: 'OccupationStepsPal', version: '2.0', value: 1.55 },
        { role: 'Burn', key: 'BmrTimesPal', version: '1.0', value: 2739.63 },
        { role: 'GoalAdjustment', key: 'WeeklyWeightChange', version: '1.0', value: -451 },
      ],
      bmi: 25.9,
      goal: 'Lose',
      pacePercent: 0.5,
      goalAdjustment: -451,
      proteinGramsPerKilogram: 1.6,
      proteinWeightKilograms: 82,
    },
    over: null,
    caloriesAsSet: 2288.6,
    shownCaloriesAsSet: 2300,
    ...overrides,
  };
}

/** A number of the person's own over the worked-out target. */
export function ownNumberTarget(calories = 2000, over = workedOutTarget()): OwnTargetView {
  return {
    id: 'target-own',
    kind: 'OwnNumber',
    methodKey: 'PersonChosenTarget',
    methodVersion: '1.0',
    effectiveOn: FOOD_TODAY,
    targetCalories: calories,
    shownCalories: calories,
    proteinGrams: over.proteinGrams,
    proteinMissing: over.proteinMissing,
    floorCalories: over.floorCalories,
    floorKind: over.floorKind,
    guard: null,
    working: null,
    over,
    caloriesAsSet: calories,
    shownCaloriesAsSet: calories,
  };
}

/** A week weighed by CX39b, this house week unless told. */
export function weeklyCheck(
  outcome: OwnTargetWeeklyOutcome,
  overrides: Partial<OwnTargetWeeklyCheckView> = {},
): OwnTargetWeeklyCheckView {
  return {
    id: 'check-1',
    methodKey: 'SelfServeWeeklyMove',
    methodVersion: '1.0',
    weekStart: FOOD_WEEK_START,
    outcome,
    beforeCalories: 2288.6,
    afterCalories: outcome === 'Moved' ? 2188.6 : 2288.6,
    shownCalories: outcome === 'Moved' ? 2200 : 2300,
    moveCalories: outcome === 'Moved' ? -100 : 0,
    floorCalories: 1767.5,
    stoppedAtFloor: false,
    guard: null,
    facts: {
      windowStart: '2026-11-16',
      windowEnd: FOOD_WEEK_START,
      weighIns: [],
      firstHalfLoggedDays: 6,
      secondHalfLoggedDays: 7,
      meanIntakeCalories: 2250,
      bmi: 25.6,
      energyCalories: -500,
      burnedCalories: 2750,
      wantedCalories: 2299,
    },
    ...overrides,
  };
}

/** The target read with a worked-out target in force and nothing missing. */
export function ownNumbers(overrides: Partial<OwnNumbersView> = {}): OwnNumbersView {
  return {
    numbersOff: false,
    numbersOffVersion: null,
    target: workedOutTarget(),
    start: {
      heightCentimeters: 178,
      sex: 'Male',
      kindOfWork: 'Mixed',
      averageDailySteps: 8000,
      workoutsPerWeek: 4,
      goal: 'Lose',
      pacePercent: 0.5,
      proteinGramsPerKilogram: 1.6,
    },
    latestWeighIn: { date: '2026-11-30', kilograms: 81.4 },
    missing: [],
    weeklyCheckDue: false,
    latestWeeklyCheck: null,
    ...overrides,
  };
}

/** The target read before any target: the profile's height and steps, the first run's days and goal as first picks. */
export function noTargetNumbers(overrides: Partial<OwnNumbersView> = {}): OwnNumbersView {
  return ownNumbers({
    target: null,
    start: {
      heightCentimeters: 178,
      sex: null,
      kindOfWork: null,
      averageDailySteps: 8000,
      workoutsPerWeek: 3,
      goal: 'Lose',
      pacePercent: 0.5,
      proteinGramsPerKilogram: null,
    },
    ...overrides,
  });
}

/** Pro's day with the target in force on it (CX39a's day target on the calorie log's read). */
export function proTargetDay(overrides: Partial<FoodLogDayView> = {}): FoodLogDayView {
  return proDay({
    target: { calories: 2300, proteinGrams: 131.2, fromMealPlan: false },
    ...overrides,
  });
}

/**
 * The shelf's read behind Food's card (MP4f), with nothing of theirs on the shelf: their coach's meal plan runs from the
 * week's Monday for four weeks, as Max's day the meal plan covers says; `running: null` for none.
 */
export function ownMealPlans(
  overrides: Partial<HouseMealPlanShelfView> = {},
): HouseMealPlanShelfView {
  return {
    mealPlansCovered: true,
    numbersOff: false,
    targetCalories: null,
    plans: [],
    running: {
      planId: 'plan-from-coach',
      planName: 'Everyday plates',
      startDate: FOOD_WEEK_START,
      endDateExclusive: '2026-12-28',
      pickedByClient: false,
      listingId: null,
      stopped: false,
      version: 3,
      stopsFrom: null,
    },
    endedLast: null,
    startsOn: null,
    today: FOOD_TODAY,
    ...overrides,
  };
}
