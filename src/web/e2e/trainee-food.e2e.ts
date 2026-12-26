import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type {
  AddFoodLogEntryRequest,
  ChooseOwnTargetRequest,
  FoodLogDayView,
  FoodLogEntryView,
  FoodLogFoodView,
  OwnNumbersView,
  WorkOutOwnTargetRequest,
} from '../src/app/core/api/generated';
import { bodyDataDocument, bodyDataView } from '../src/testing/body-data-fixtures';
import { housePlansView, proPlusOffer } from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import {
  BANANA_ENTRY,
  BANANA_FOOD,
  FOOD_TODAY,
  FOOD_WEEK_START,
  noTargetNumbers,
  ownMealPlans,
  ownNumbers,
  ownNumberTarget,
  PITA_FOOD,
  TYPED_ENTRY,
  weeklyCheck,
  workedOutTarget,
} from '../src/testing/trainee-food-fixtures';
import { personFacing } from './axe-target-size';
import { keepFasting } from './fasting';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  pastTheEdge,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * A trainee's Food (the trainee fix plan's CX17b1): the check before the first number, the day and its entries, the
 * add sheet (TB Gym's list and a typed food), Remove, the house's week, numbers off and on, Pro's macros, Max's meal
 * plan card, and a trainee whose access is paused. The server is a small kitchen in memory that answers as CX17a's
 * calorie log and CX39a's numbers off do: the browser works nothing out, and these checks hold it to that.
 */

const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};

/** Where this phone keeps the check's answer for the signed-in account. */
const CHECK_KEY = `tb.me:${SIGNED_IN_USER.id}:food-check`;

type Tier = 'Free' | 'ProPlus' | 'Max';

const CHICKEN_FOOD: FoodLogFoodView = {
  foodItemVersionId: 'version-chicken',
  name: 'Chicken breast, grilled',
  basisQuantity: 100,
  basisUnit: 'Gram',
  preparationBasis: 'Cooked',
  calories: 165,
  proteinGrams: 31,
  carbohydrateGrams: 0,
  fatGrams: 3.6,
};
const LIST = [BANANA_FOOD, PITA_FOOD, CHICKEN_FOOD];

interface Kitchen {
  entries: FoodLogEntryView[];
  numbersOff: boolean;
  version: number | null;
  /** Every write, its path and body, in order. */
  writes: { path: string; body: Record<string, unknown> }[];
  /** CX39a's target read as it now stands (CX17b2), on Pro and Max. */
  numbers: OwnNumbersView;
  /** The body-data yes is due (CX43a): a target write answers 409 until it is given. */
  bodyDataDue: boolean;
}

/** The plan's one fixed sentence (CX39a): a number under a target's floor. */
const PLAN_FLOOR = 'This is as low as TB Gym goes. A dietitian can set a plan for you.';
/** A Max meal plan's own targets on a day it covers. */
const MEAL_PLAN_TARGET = { calories: 1800, proteinGrams: 120, fromMealPlan: true };

const sum = (values: (number | string | null)[]) =>
  values.reduce<number>((total, value) => total + Number(value ?? 0), 0);

/** The day as CX17a answers it: Monday logged, today's entries, the rest of the week empty. */
function dayOf(kitchen: Kitchen, tier: Tier, mealPlanDay: boolean): FoodLogDayView {
  const macros = tier !== 'Free';
  const entries = kitchen.entries.map((entry) =>
    macros ? entry : { ...entry, proteinGrams: null, carbohydrateGrams: null, fatGrams: null },
  );
  const withMacros = entries.filter((entry) => entry.proteinGrams !== null);
  const planCalories = mealPlanDay ? 1450 : 0;
  const calories = sum(entries.map((entry) => entry.calories)) + planCalories;
  const protein = macros
    ? sum(withMacros.map((entry) => entry.proteinGrams)) + (mealPlanDay ? 120 : 0)
    : null;
  return {
    date: FOOD_TODAY,
    today: FOOD_TODAY,
    weekStart: FOOD_WEEK_START,
    macrosShown: macros,
    entries,
    totals: {
      calories,
      proteinGrams: protein,
      carbohydrateGrams: macros ? sum(withMacros.map((entry) => entry.carbohydrateGrams)) : null,
      fatGrams: macros ? sum(withMacros.map((entry) => entry.fatGrams)) : null,
      items: entries.length,
      itemsWithoutMacros: entries.length - withMacros.length,
    },
    week: [
      {
        date: FOOD_WEEK_START,
        calories: 1840,
        proteinGrams: macros ? 92 : null,
        carbohydrateGrams: macros ? 210 : null,
        fatGrams: macros ? 61 : null,
        items: 4,
        mealPlanDay: false,
      },
      {
        date: FOOD_TODAY,
        calories,
        proteinGrams: protein,
        carbohydrateGrams: null,
        fatGrams: null,
        items: entries.length,
        mealPlanDay,
      },
    ],
    numbersOff: kitchen.numbersOff,
    numbersOffVersion: kitchen.version,
    target: dayTarget(kitchen, tier, mealPlanDay),
  };
}

/** The day's target as CX39a puts it on the read: none on Free or with numbers off; a meal plan's own on its day. */
function dayTarget(kitchen: Kitchen, tier: Tier, mealPlanDay: boolean) {
  if (tier === 'Free' || kitchen.numbersOff) return null;
  if (mealPlanDay) return MEAL_PLAN_TARGET;
  const target = kitchen.numbers.target;
  return target
    ? { calories: target.shownCalories, proteinGrams: target.proteinGrams, fromMealPlan: false }
    : null;
}

/** A target as CX39a works it out from the answers (a 0.75% loss lets the deficit cap bind), kept on the server. */
function workedOutFrom(request: WorkOutOwnTargetRequest) {
  const capped = Number(request.pacePercent) === 0.75;
  return workedOutTarget({
    id: `target-${request.idempotencyKey}`,
    effectiveOn: FOOD_TODAY,
    guard: capped ? 'DeficitCap' : null,
    shownCalories: capped ? 2000 : 2300,
    shownCaloriesAsSet: capped ? 2000 : 2300,
  });
}

/** The entry CX17a keeps for an add, its figures worked out on the server. */
function entryFor(request: AddFoodLogEntryRequest, id: string): FoodLogEntryView {
  if (request.foodItemVersionId) {
    const food = LIST.find((each) => each.foodItemVersionId === request.foodItemVersionId)!;
    const share = Number(request.amount) / Number(food.basisQuantity);
    const times = (value: number | string | null) =>
      value === null ? null : Math.round(Number(value) * share * 100) / 100;
    return {
      id,
      name: food.name,
      amount: Number(request.amount),
      unit: food.basisUnit,
      calories: times(food.calories)!,
      proteinGrams: times(food.proteinGrams),
      carbohydrateGrams: times(food.carbohydrateGrams),
      fatGrams: times(food.fatGrams),
      fromList: true,
      loggedAtUtc: '2026-12-03T09:00:00Z',
      correctsEntryId: null,
    };
  }
  return {
    id,
    name: request.name!,
    amount: null,
    unit: null,
    calories: Number(request.calories),
    proteinGrams: request.proteinGrams ?? null,
    carbohydrateGrams: request.carbohydrateGrams ?? null,
    fatGrams: request.fatGrams ?? null,
    fromList: false,
    loggedAtUtc: '2026-12-03T09:05:00Z',
    correctsEntryId: null,
  };
}

/** Food for a trainee of the house on a tier, with this phone's answer to the check kept or not. */
async function openFood(
  page: Page,
  options: {
    tier?: Tier;
    width?: number;
    dark?: boolean;
    /** This phone already holds "None of these apply". */
    checked?: boolean;
    numbersOff?: boolean;
    entries?: FoodLogEntryView[];
    mealPlanDay?: boolean;
    /** TB Gym paused the trainee's access: every food read answers 403. */
    paused?: boolean;
    /** The house's plans read (`GET /api/house-plans/me`): asks off and nothing on sale unless a test says. */
    plans?: object;
    /** CX39a's target read: a target worked out unless a test says. */
    numbers?: OwnNumbersView;
    /** The body-data yes is due (a consent published, no yes yet). */
    bodyDataDue?: boolean;
  } = {},
): Promise<Kitchen> {
  const tier = options.tier ?? 'Free';
  const kitchen: Kitchen = {
    entries: [...(options.entries ?? [])],
    numbersOff: options.numbersOff ?? false,
    version: options.numbersOff ? 4 : null,
    writes: [],
    numbers: options.numbers ?? ownNumbers(),
    bodyDataDue: options.bodyDataDue ?? false,
  };
  let next = 1;
  const granted = tier === 'Max' ? ['Training', 'Nutrition', 'Messaging'] : ['Training'];
  await page.setViewportSize({ width: options.width ?? 390, height: 844 });
  await page.emulateMedia({ colorScheme: options.dark ? 'dark' : 'light' });
  if (options.checked) {
    await page.addInitScript((key) => localStorage.setItem(key, 'none'), CHECK_KEY);
  }
  const day = () => dayOf(kitchen, tier, options.mealPlanDay ?? false);
  await mockSession(page, {
    memberships: [HOUSE],
    extra: {
      'GET /api/client-access/me': (route: Route) =>
        json(
          route,
          200,
          ['Training', 'Nutrition', 'Messaging'].map((feature) => ({
            feature,
            isAllowed: !options.paused && granted.includes(feature),
            reason: options.paused
              ? 'RelationshipBlocked'
              : granted.includes(feature)
                ? 'Granted'
                : 'NoEntitlement',
            enrollmentId: null,
            accessibleFrom: null,
            accessibleUntilExclusive: null,
          })),
        ),
      'GET /api/client-profile/me': (route: Route) =>
        json(
          route,
          200,
          finishedProfile({
            selfDirected: true,
            coachedByTheHouse: tier === 'Max',
            houseTier: options.paused ? null : tier,
          }),
        ),
      'GET /api/nutrition/me/food-log': (route: Route) =>
        options.paused
          ? json(route, 403, { code: 'house_trainee_blocked' })
          : json(route, 200, day()),
      // Food's meal plan card reads the shelf beside the day (MP4f): a day the meal plan covers is their coach's plan's.
      'GET /api/nutrition/me/meal-plans': (route: Route) =>
        json(route, 200, ownMealPlans(options.mealPlanDay ? {} : { running: null })),
      'GET /api/nutrition/me/foods': (route: Route) => {
        const url = new URL(route.request().url());
        const query = (url.searchParams.get('query') ?? '').toLowerCase();
        const take = Number(url.searchParams.get('take') ?? 25);
        const items = LIST.filter((food) => food.name.toLowerCase().includes(query));
        return json(route, 200, {
          total: items.length,
          skip: 0,
          take,
          items: items.slice(0, take),
        });
      },
      'POST /api/nutrition/me/food-log/entries': (route: Route) => {
        const body = route.request().postDataJSON() as AddFoodLogEntryRequest;
        kitchen.writes.push({ path: 'add', body: body as unknown as Record<string, unknown> });
        kitchen.entries.push(entryFor(body, `entry-${next++}`));
        return json(route, 200, day());
      },
      ...(options.plans
        ? { 'GET /api/house-plans/me': (route: Route) => json(route, 200, options.plans) }
        : {}),
      'GET /api/nutrition/me/target': (route: Route) =>
        tier === 'Free'
          ? json(route, 403, { code: 'house_numbers_need_pro' })
          : json(route, 200, {
              ...kitchen.numbers,
              numbersOff: kitchen.numbersOff,
              numbersOffVersion: kitchen.version,
              target: kitchen.numbersOff ? null : kitchen.numbers.target,
            }),
      'POST /api/nutrition/me/target': (route: Route) => {
        const body = route.request().postDataJSON() as WorkOutOwnTargetRequest;
        kitchen.writes.push({ path: 'target', body: body as unknown as Record<string, unknown> });
        if (kitchen.bodyDataDue) {
          return json(route, 409, {
            code: 'body_data_consent_required',
            message: 'Say yes to TB Gym keeping your body data first.',
          });
        }
        // As CX39a's read: the latest target's answers are the next set-up's starting values.
        kitchen.numbers = {
          ...kitchen.numbers,
          target: workedOutFrom(body),
          start: {
            ...kitchen.numbers.start,
            ...(body.heightCentimeters ? { heightCentimeters: body.heightCentimeters } : {}),
            sex: body.sex ?? null,
            kindOfWork: body.kindOfWork,
            averageDailySteps: body.averageDailySteps,
            workoutsPerWeek: body.workoutsPerWeek,
            goal: body.goal,
            pacePercent: body.pacePercent ?? null,
          },
          missing: [],
          latestWeeklyCheck: null,
        };
        return json(route, 200, kitchen.numbers);
      },
      'POST /api/nutrition/me/target/own': (route: Route) => {
        const body = route.request().postDataJSON() as ChooseOwnTargetRequest;
        kitchen.writes.push({ path: 'own', body: body as unknown as Record<string, unknown> });
        const target = kitchen.numbers.target;
        const over = target?.kind === 'OwnNumber' ? target.over! : target;
        if (!over)
          return json(route, 409, {
            code: 'target_needed',
            message: 'Work out your numbers first.',
          });
        if (Number(body.calories) < Number(over.floorCalories)) {
          return json(route, 409, { code: 'own_target_under_floor', message: PLAN_FLOOR });
        }
        kitchen.numbers = {
          ...kitchen.numbers,
          target: ownNumberTarget(Number(body.calories), over),
        };
        return json(route, 200, kitchen.numbers);
      },
      'POST /api/nutrition/me/target/weekly-check': (route: Route) => {
        kitchen.writes.push({ path: 'weekly-check', body: route.request().postDataJSON() });
        const before = kitchen.numbers.target!;
        kitchen.numbers = {
          ...kitchen.numbers,
          weeklyCheckDue: false,
          latestWeeklyCheck: weeklyCheck('Moved'),
          target: { ...before, shownCalories: 2200, shownCaloriesAsSet: 2200 },
        };
        return json(route, 200, kitchen.numbers);
      },
      'GET /api/progress/me/body-data-consent': (route: Route) =>
        json(route, 200, bodyDataView(kitchen.bodyDataDue ? bodyDataDocument() : null)),
      'POST /api/legal/consents': (route: Route) => {
        kitchen.writes.push({ path: 'yes', body: route.request().postDataJSON() });
        kitchen.bodyDataDue = false;
        return json(route, 200, { id: 'acceptance-1' });
      },
      'PUT /api/nutrition/me/numbers': (route: Route) => {
        const body = route.request().postDataJSON() as { numbersOff: boolean; version: number };
        kitchen.writes.push({ path: 'numbers', body });
        kitchen.numbersOff = body.numbersOff;
        kitchen.version = (kitchen.version ?? 0) + 1;
        return json(route, 200, {
          numbersOff: kitchen.numbersOff,
          numbersOffVersion: kitchen.version,
        });
      },
    },
  });
  // Remove's address names the entry; a route added later is matched first.
  await page.route(/\/api\/nutrition\/me\/food-log\/entries\/[^/]+\/remove$/, (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2)!;
    kitchen.writes.push({
      path: `remove ${id}`,
      body: route.request().postDataJSON() as Record<string, unknown>,
    });
    kitchen.entries = kitchen.entries.filter((entry) => entry.id !== id);
    return json(route, 200, day());
  });
  await page.goto('/food');
  await expect(page.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible();
  await waitForFonts(page);
  return kitchen;
}

const food = (page: Page) => page.locator('app-food-page');
/**
 * Everything on Food but the kit's fold, whose row bleeds 8 px into the panel's padding by design (`ui/disclosure.ts`):
 * its own `<details>` reads wider than its box, though nothing passes the screen's edge, which its row is checked for.
 */
const ON_FOOD = 'app-food-page *:not(.tb-visually-hidden):not(app-disclosure):not(details)';
const toast = (page: Page) => page.locator('app-toast-host');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Add food' });

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

/**
 * Every number Food could show: kcal, grams, or a figure in the week. The plate guide's servings ("A serving: 1/2 cup
 * (100 g)") are a dish's size, kept while numbers are off (CX17c), so they are not counted.
 */
async function numbersOnScreen(scope: Locator): Promise<string[]> {
  const text = (await scope.innerText()).replace(/\s+/g, ' ').replace(/A serving: [^)]*\)/g, '');
  return text.match(/\d[\d,.]*\s*(kcal|g\b)|P \d+/g) ?? [];
}

test.describe('a trainee’s Food', () => {
  test('asks the check before any number, then keeps “None of these apply” on this phone', async ({
    page,
  }) => {
    const kitchen = await openFood(page, { entries: [BANANA_ENTRY] });
    const check = food(page).locator('[data-food-check]');
    await expect(check).toContainText('Numbers aren’t right for everyone.');
    expect(await numbersOnScreen(food(page))).toEqual([]);
    await expect(food(page).locator('[data-total], [data-week]')).toHaveCount(0);

    await check.getByRole('button', { name: 'None of these apply' }).click();
    await expect(food(page).locator('[data-total]')).toHaveText('107 kcal today');
    await expect(food(page).locator('#food-day-heading')).toBeFocused();
    // Numbers were on: nothing to send.
    expect(kitchen.writes).toEqual([]);
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key) ?? sessionStorage.getItem(key),
        CHECK_KEY,
      ),
    ).toBe('none');

    await page.reload();
    await expect(food(page).locator('[data-total]')).toHaveText('107 kcal today');
    await expect(food(page).locator('[data-food-check]')).toHaveCount(0);
  });

  test('“One applies” turns numbers off on the server, and Show numbers asks the check again', async ({
    page,
  }) => {
    const kitchen = await openFood(page, { entries: [BANANA_ENTRY] });
    await page.getByRole('button', { name: 'One applies' }).click();
    await expect(page.getByRole('heading', { name: 'Numbers are off.' })).toBeFocused();
    await expect(food(page)).toContainText('What you logged is kept.');
    expect(await numbersOnScreen(food(page))).toEqual([]);
    expect(kitchen.writes).toEqual([
      { path: 'numbers', body: { numbersOff: true, version: null } },
    ]);

    await page.getByRole('button', { name: 'Show numbers' }).click();
    await expect(food(page).locator('[data-food-check]')).toBeVisible();
    expect(kitchen.writes).toHaveLength(1);
    await page.getByRole('button', { name: 'None of these apply' }).click();
    await expect(food(page).locator('[data-total]')).toHaveText('107 kcal today');
    expect(kitchen.writes[1]).toEqual({ path: 'numbers', body: { numbersOff: false, version: 1 } });
  });

  test('on Free: adds from TB Gym’s list and types one, takes one back, and reads the week', async ({
    page,
  }) => {
    const kitchen = await openFood(page, { checked: true });
    await expect(food(page).locator('[data-total]')).toHaveText('Nothing logged yet today.');

    await page.getByRole('button', { name: 'Add food' }).click();
    await sheet(page).getByLabel('Search TB Gym’s foods').fill('ban');
    await sheet(page)
      .getByRole('button', { name: /Banana/ })
      .click();
    await expect(sheet(page).locator('[data-picked]')).toContainText('89 kcal per 100 g');
    await sheet(page).getByLabel('Amount (g)').fill('120');
    await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(sheet(page)).toBeHidden();
    await expect(toast(page)).toContainText('Added to today.');
    await expect(food(page).locator('[data-total]')).toHaveText('107 kcal today');
    expect(kitchen.writes[0].body).toEqual({
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      date: FOOD_TODAY,
      foodItemVersionId: 'version-banana',
      amount: 120,
    });

    await page.getByRole('button', { name: 'Add food' }).click();
    await sheet(page).getByRole('button', { name: 'Type it yourself' }).click();
    // Free logs calories alone: no macros asked.
    await expect(sheet(page).getByLabel('Protein (g), optional')).toHaveCount(0);
    await sheet(page).getByLabel('What you ate').fill('Manakish za’atar');
    await sheet(page).getByLabel('Calories (kcal)').fill('450');
    await sheet(page).locator('app-select button.trigger').click();
    await page.getByRole('option', { name: 'Mon 30 Nov' }).click();
    await sheet(page).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(toast(page)).toContainText('Added to Mon 30 Nov.');
    expect(kitchen.writes[1].body).toMatchObject({
      date: FOOD_WEEK_START,
      name: 'Manakish za’atar',
      calories: 450,
    });

    const today = food(page).locator('.strip-day[aria-current="date"]');
    await expect(today.locator('.tb-visually-hidden')).toHaveText(
      /Thursday 3 December: \d[\d,]* kcal \(today\)/,
    );
    await expect(food(page).locator('.strip-day').first()).toContainText('1,840');
    await expect(food(page).locator('.strip-day')).toHaveCount(7);

    await page.getByRole('button', { name: 'Remove Banana' }).click();
    await expect(toast(page)).toContainText('Removed Banana.');
    expect(kitchen.writes[2]).toEqual({
      path: 'remove entry-1',
      body: { idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) },
    });
    await expect(page.getByRole('button', { name: 'Remove Banana' })).toHaveCount(0);
    await expect(food(page).locator('#food-day-heading')).toBeFocused();
  });

  test('Hide numbers and Show numbers send the read’s version, and hide every number between', async ({
    page,
  }) => {
    const kitchen = await openFood(page, { checked: true, entries: [BANANA_ENTRY, TYPED_ENTRY] });
    await page.getByRole('button', { name: 'Hide numbers' }).click();
    await expect(page.getByRole('heading', { name: 'Numbers are off.' })).toBeVisible();
    expect(await numbersOnScreen(food(page))).toEqual([]);
    await expect(page.getByRole('button', { name: 'Add food' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Show numbers' }).click();
    await expect(food(page).locator('[data-total]')).toHaveText('647 kcal today');
    expect(kitchen.writes).toEqual([
      { path: 'numbers', body: { numbersOff: true, version: null } },
      { path: 'numbers', body: { numbersOff: false, version: 1 } },
    ]);
  });

  test('on Pro: protein, carbs and fat for the day, each item, the week, and a typed food', async ({
    page,
  }) => {
    await openFood(page, { tier: 'ProPlus', checked: true, entries: [BANANA_ENTRY, TYPED_ENTRY] });
    await expect(food(page).locator('[data-day-macros]')).toHaveText(
      'Protein 1.3 g · Carbs 27.4 g · Fat 0.4 g',
    );
    await expect(food(page).locator('.strip-day').first()).toContainText('P 92 g');
    await expect(food(page).locator('[data-meal-plan]')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add food' }).click();
    await sheet(page).getByRole('button', { name: 'Type it yourself' }).click();
    await expect(sheet(page).getByLabel('Protein (g), optional')).toBeVisible();
    await expect(sheet(page).getByLabel('Carbs (g), optional')).toBeVisible();
    await expect(sheet(page).getByLabel('Fat (g), optional')).toBeVisible();
  });

  test('on Max: the meal plan leads, and a day it covers takes no new item', async ({ page }) => {
    await openFood(page, { tier: 'Max', checked: true, mealPlanDay: true });
    const card = food(page).locator('[data-meal-plan]');
    await expect(card.getByRole('heading', { name: 'Your meal plan' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Open your meal plan' })).toHaveAttribute(
      'href',
      '/nutrition/today',
    );
    await expect(food(page).locator('[data-total]')).toHaveText('1,450 kcal today');
    await expect(page.getByRole('button', { name: 'Add food' })).toHaveCount(0);
    await expect(food(page)).toContainText('Your meal plan covers this day. Log it there.');
    // No coach's name or card on Food.
    await expect(food(page)).not.toContainText('Coach');
  });

  test.describe('paused', () => {
    test.use({
      allowedConsoleErrors: { patterns: [/status of 403 .*\/api\/nutrition\/me\/food-log/] },
    });

    test('a trainee whose access TB Gym paused reads that Food is closed, and no number', async ({
      page,
    }) => {
      await openFood(page, { paused: true, checked: true });
      await expect(food(page).locator('[data-food-closed]')).toHaveText(
        'TB Gym has paused your access, so Food is closed.',
      );
      expect(await numbersOnScreen(food(page))).toEqual([]);
      await expect(page.getByRole('button', { name: 'Add food' })).toHaveCount(0);
    });
  });

  test('by keyboard: the check, Add food, the sheet and back', async ({ page }) => {
    await openFood(page, {});
    await page.getByRole('button', { name: 'None of these apply' }).focus();
    await page.keyboard.press('Enter');
    await expect(food(page).locator('#food-day-heading')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Add food' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    // The sheet takes the focus, and gives it back to Add food as it closes.
    await expect(sheet(page).locator(':focus')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Add food' })).toBeFocused();
  });

  for (const look of [
    { name: '390', width: 390, text: null, dark: false },
    { name: '360-200', width: 360, text: '200%', dark: false },
    { name: 'dark-390', width: 390, text: null, dark: true },
  ] as const) {
    test(`at ${look.name}: the day, the check, numbers off and the sheet pass axe, never scroll sideways and keep inside the screen`, async ({
      page,
    }) => {
      test.slow();
      await openFood(page, {
        tier: 'ProPlus',
        width: look.width,
        dark: look.dark,
        entries: [BANANA_ENTRY, TYPED_ENTRY],
      });
      if (look.text)
        await page.addStyleTag({ content: `html { font-size: ${look.text} !important; }` });
      const inside = async (state: string) => {
        await expectNoHorizontalOverflow(page);
        expect.soft(await pastTheEdge(page, ON_FOOD), state).toEqual([]);
        await axe(page);
        await page.screenshot({
          path: `test-results/cx17b1-food-${state}-${look.name}.png`,
          fullPage: true,
        });
      };
      await inside('check');
      await page.getByRole('button', { name: 'None of these apply' }).click();
      await expect(food(page).locator('[data-total]')).toBeVisible();
      await inside('day');
      await page.getByRole('button', { name: 'Add food' }).click();
      await sheet(page).getByRole('button', { name: 'Type it yourself' }).click();
      await expect(sheet(page).getByLabel('What you ate')).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect
        .soft(await pastTheEdge(page, '.tb-modal-pane *:not(.tb-visually-hidden)'), 'sheet')
        .toEqual([]);
      await axe(page);
      await page.screenshot({ path: `test-results/cx17b1-food-sheet-${look.name}.png` });
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toBeHidden();
      await page.getByRole('button', { name: 'Hide numbers' }).click();
      await expect(page.getByRole('heading', { name: 'Numbers are off.' })).toBeVisible();
      await inside('off');
    });
  }
});

// ---------- Pro's numbers (CX17b2) ----------

const numbersSection = (page: Page) => food(page).locator('[data-numbers]');
const setupSheet = (page: Page) => page.getByRole('dialog', { name: 'Your daily target' });
const ownSheet = (page: Page) => page.getByRole('dialog', { name: 'Your own number' });
const yesDialog = (page: Page) => page.locator('.tb-modal-pane--dialog [role="dialog"]');
const lines = (page: Page) => numbersSection(page).locator('[data-numbers-line]');
/** The kit's fold opens on its summary, a native disclosure rather than a button. */
const howFold = (page: Page) =>
  numbersSection(page).locator('summary', { hasText: 'How this was worked out' });

test.describe('Pro’s numbers', () => {
  test('from the set-up to a target, How this was worked out, Change your answers, and a guard’s sentence opening Get help', async ({
    page,
  }) => {
    const kitchen = await openFood(page, {
      tier: 'ProPlus',
      checked: true,
      entries: [BANANA_ENTRY],
      numbers: noTargetNumbers(),
    });
    const card = food(page).locator('[data-target-setup]');
    await expect(card.getByRole('heading', { name: 'Your daily target' })).toBeVisible();
    await expect(numbersSection(page)).toHaveCount(0);
    await card.getByRole('button', { name: 'Start' }).click();

    const setup = setupSheet(page);
    await setup.getByRole('radio', { name: 'Male', exact: true }).check();
    await setup.getByRole('radio', { name: /^Mixed/ }).check();
    await expect(setup.locator('[data-weigh-in]')).toHaveText('81.4 kg · Mon 30 Nov');
    await expect(setup.locator('[data-height]')).toHaveCount(0);
    await setup.getByRole('button', { name: 'Work out my target' }).click();
    await expect(setup).toBeHidden();
    await expect(toast(page)).toContainText('Your target is ready.');
    await expect(numbersSection(page).locator('.figure')).toHaveText([
      'Protein · 1 g of 131 g',
      'Calories · 107 kcal of 2,300 kcal',
    ]);
    await expect(numbersSection(page).locator('#food-numbers-heading')).toBeFocused();
    expect(kitchen.writes.map((write) => write.path)).toEqual(['target']);
    expect(kitchen.writes[0].body).toMatchObject({
      sex: 'Male',
      kindOfWork: 'Mixed',
      averageDailySteps: 8000,
      workoutsPerWeek: 3,
      goal: 'Lose',
      pacePercent: 0.5,
    });

    await howFold(page).click();
    const how = numbersSection(page).locator('[data-how]');
    await expect(how.locator('[data-how-row="weight"]')).toContainText('82.0 kg');
    await expect(how.locator('[data-how-row="target"]')).toContainText(
      '2,300 kcal, to the nearest 50 kcal',
    );
    await expect(how).toContainText('These are estimates from your answers, not measurements.');
    await expect(how).not.toContainText(/\bAI\b/);

    await numbersSection(page).getByRole('button', { name: 'Change your answers' }).click();
    await expect(setup.getByRole('radio', { name: 'Male', exact: true })).toBeChecked();
    await expect(setup.locator('[data-replaces-own]')).toHaveCount(0);
    await setup.getByRole('radio', { name: '0.75%' }).check();
    await setup.getByRole('button', { name: 'Work out my target' }).click();
    await expect(setup).toBeHidden();
    await expect(numbersSection(page).locator('[data-calories]')).toHaveText(
      'Calories · 107 kcal of 2,000 kcal',
    );
    await expect(lines(page)).toHaveText([`${PLAN_FLOOR} Get help`]);
    await lines(page).getByRole('link', { name: 'Get help' }).click();
    await expect(page).toHaveURL('/get-help');
    await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
  });

  test('sends the week’s check once when it is due, and says the week’s move', async ({ page }) => {
    const kitchen = await openFood(page, {
      tier: 'ProPlus',
      checked: true,
      entries: [BANANA_ENTRY],
      numbers: ownNumbers({ weeklyCheckDue: true }),
    });
    await expect(lines(page)).toHaveText([
      'This week your target moved down 100 kcal, from your weigh-ins and what you logged in the two weeks before.',
    ]);
    await expect(numbersSection(page).locator('[data-calories]')).toHaveText(
      'Calories · 107 kcal of 2,200 kcal',
    );
    expect(kitchen.writes.map((write) => write.path)).toEqual(['weekly-check']);
  });

  test.describe('where the server refuses', () => {
    // The refusals these tests ask for: a number under the floor, and a target write while the yes is due.
    test.use({
      allowedConsoleErrors: {
        patterns: [/status of 409 \(Conflict\) .*\/api\/nutrition\/me\/target(\/own)?$/],
      },
    });

    test('a number of one’s own: refused under the floor, kept, read as one’s own, and back to TB Gym’s target', async ({
      page,
    }) => {
      const kitchen = await openFood(page, {
        tier: 'ProPlus',
        checked: true,
        entries: [BANANA_ENTRY],
      });
      const own = numbersSection(page).getByRole('button', { name: 'Use my own number' });
      await expect(own).toHaveClass(/tb-button--text/);
      await own.click();

      const sheet = ownSheet(page);
      const box = sheet.getByLabel('Calories a day (kcal)');
      await expect(box).toHaveValue('');
      await box.fill('1200');
      await sheet.getByRole('button', { name: 'Use this number' }).click();
      const floor = sheet.locator('[data-own-floor]');
      await expect(floor).toHaveText(`${PLAN_FLOOR} Get help`);
      await expect(floor.getByRole('link', { name: 'Get help' })).toHaveAttribute(
        'href',
        '/get-help',
      );
      await expect(box).toHaveValue('1200');

      await box.fill('2000');
      await expect(floor).toHaveCount(0);
      await sheet.getByRole('button', { name: 'Use this number' }).click();
      await expect(sheet).toBeHidden();
      await expect(toast(page)).toContainText('Your own number is in use.');
      await expect(numbersSection(page).locator('[data-calories]')).toHaveText(
        'Calories · 107 kcal of 2,000 kcal',
      );
      await expect(numbersSection(page).locator('[data-own]')).toHaveText(
        'Your own number. TB Gym worked out 2,300 kcal.',
      );
      await expect(lines(page)).toHaveText(['Your own number doesn’t move each week.']);
      await expect(numbersSection(page).locator('[data-protein]')).toHaveText(
        'Protein · 1 g of 131 g',
      );

      await numbersSection(page).getByRole('button', { name: 'Change your answers' }).click();
      const setup = setupSheet(page);
      await expect(setup.locator('[data-replaces-own]')).toHaveText(
        'Working out your target replaces your own number.',
      );
      await setup.getByRole('button', { name: 'Work out my target' }).click();
      await expect(setup).toBeHidden();
      await expect(numbersSection(page).locator('[data-own]')).toHaveCount(0);
      await expect(numbersSection(page).locator('[data-calories]')).toHaveText(
        'Calories · 107 kcal of 2,300 kcal',
      );
      expect(kitchen.writes.map((write) => write.path)).toEqual(['own', 'own', 'target']);
      expect(kitchen.writes[1].body).toMatchObject({ calories: 2000 });
    });

    test('asks the body-data yes over the set-up on the server’s 409, then sends the same answers again', async ({
      page,
    }) => {
      const kitchen = await openFood(page, {
        tier: 'ProPlus',
        checked: true,
        bodyDataDue: true,
      });
      await numbersSection(page).getByRole('button', { name: 'Change your answers' }).click();
      const setup = setupSheet(page);
      await setup.getByRole('button', { name: 'Work out my target' }).click();
      await expect(yesDialog(page)).toBeVisible();
      await yesDialog(page).getByRole('button', { name: 'Yes, keep them' }).click();
      await expect(setup).toBeHidden();
      await expect(toast(page)).toContainText('Your target is ready.');
      expect(kitchen.writes.map((write) => write.path)).toEqual(['target', 'yes', 'target']);
      expect(kitchen.writes[2].body).toEqual(kitchen.writes[0].body);
    });
  });

  test('says the yes’s line beside Log your weight while the yes is due and no weigh-in is kept', async ({
    page,
  }) => {
    await openFood(page, {
      tier: 'ProPlus',
      checked: true,
      bodyDataDue: true,
      numbers: noTargetNumbers({ latestWeighIn: null, missing: ['WeighIn'] }),
    });
    await food(page).getByRole('button', { name: 'Start' }).click();
    const setup = setupSheet(page);
    await expect(setup.locator('[data-yes-line]')).toHaveText(
      'Your target needs your weight, and TB Gym keeps it only after your yes.',
    );
    await expect(setup.getByRole('button', { name: 'Log your weight' })).toBeVisible();
  });

  test('Hide numbers hides the section, the set-up with it', async ({ page }) => {
    await openFood(page, { tier: 'ProPlus', checked: true, entries: [BANANA_ENTRY] });
    await expect(numbersSection(page)).toBeVisible();
    await page.getByRole('button', { name: 'Hide numbers' }).click();
    await expect(page.getByRole('heading', { name: 'Numbers are off.' })).toBeVisible();
    await expect(food(page).locator('[data-numbers], [data-target-setup]')).toHaveCount(0);
    expect(await numbersOnScreen(food(page))).toEqual([]);
  });

  test('on Max, a day the meal plan covers shows the plan’s own targets, and no app target', async ({
    page,
  }) => {
    await openFood(page, { tier: 'Max', checked: true, mealPlanDay: true });
    const plan = food(page).locator('[data-meal-plan-targets]');
    await expect(plan.getByRole('heading', { name: 'Your meal plan’s targets' })).toBeVisible();
    await expect(plan.locator('.figure')).toHaveText(['Protein · 120 g', 'Calories · 1,800 kcal']);
    await expect(food(page).locator('[data-numbers], [data-target-setup]')).toHaveCount(0);
    await expect(food(page)).not.toContainText(/Use my own number|How this was worked out/);
    await expect(food(page)).not.toContainText(/coach/i);
  });

  test('a Max day no meal plan covers reads as Pro', async ({ page }) => {
    await openFood(page, { tier: 'Max', checked: true, entries: [BANANA_ENTRY] });
    await expect(numbersSection(page).locator('[data-calories]')).toHaveText(
      'Calories · 107 kcal of 2,300 kcal',
    );
    await expect(food(page).locator('[data-meal-plan-targets]')).toHaveCount(0);
    await expect(food(page)).not.toContainText(/coach/i);
  });

  for (const look of [
    { name: '390', width: 390, text: null, dark: false },
    { name: '360-200', width: 360, text: '200%', dark: false },
    { name: 'dark-390', width: 390, text: null, dark: true },
  ] as const) {
    test(`at ${look.name}: the numbers, the set-up and the own number pass axe, never scroll sideways and keep inside the screen`, async ({
      page,
    }) => {
      test.slow();
      await openFood(page, {
        tier: 'ProPlus',
        checked: true,
        width: look.width,
        dark: look.dark,
        entries: [BANANA_ENTRY, TYPED_ENTRY],
        numbers: ownNumbers({
          target: workedOutTarget({ guard: 'DeficitCap' }),
          missing: ['Height'],
        }),
      });
      if (look.text)
        await page.addStyleTag({ content: `html { font-size: ${look.text} !important; }` });
      await expect(numbersSection(page)).toBeVisible();
      await howFold(page).click();
      await expect(numbersSection(page).locator('[data-how-row="target"]')).toBeVisible();
      await expectNoHorizontalOverflow(page);
      expect.soft(await pastTheEdge(page, ON_FOOD), 'numbers').toEqual([]);
      await axe(page);
      await page.screenshot({
        path: `test-results/cx17b2-numbers-${look.name}.png`,
        fullPage: true,
      });

      for (const [open, dialog, name] of [
        ['Change your answers', setupSheet(page), 'setup'],
        ['Use my own number', ownSheet(page), 'own'],
      ] as const) {
        await numbersSection(page).getByRole('button', { name: open }).click();
        await expect(dialog).toBeVisible();
        await expectNoHorizontalOverflow(page);
        expect
          .soft(await pastTheEdge(page, '.tb-modal-pane *:not(.tb-visually-hidden)'), name)
          .toEqual([]);
        await axe(page);
        await page.screenshot({ path: `test-results/cx17b2-${name}-${look.name}.png` });
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
      }
    });
  }
});

// ---------- the doors and Get help (CX17b1b, items 7 and 8) ----------

/** Pro on sale with asks open, and TB Gym's WhatsApp with its hours, as the house's plans read sends them. */
const PLANS_WITH_CONTACT = {
  ...housePlansView(),
  contact: { whatsAppNumber: '+96170123456', hours: 'Mon–Sat, 9:00–18:00' },
};
const SIGNS = [
  'Eating much less than you need',
  'Skipping meals to make up for food',
  'Training to burn food off',
  'Feeling out of control around food',
];
const help = (page: Page) => page.locator('app-get-help');

test.describe('Food’s doors and Get help', () => {
  test('on Free: what Pro adds with Pro’s price and Get Pro to Membership, then Max’s meal plan with no See Max', async ({
    page,
  }) => {
    await openFood(page, { checked: true, plans: housePlansView() });
    const pro = food(page).locator('[data-door-pro]');
    await expect(pro.locator('p')).toHaveText([
      'With Pro: protein, carbs and fat, a daily target worked out for you, a guide to filling your plate, and meal plans.',
      'With Pro · USD 47.50 for 4 weeks',
    ]);
    await expect(food(page).locator('[data-door-max] p')).toHaveText(
      'A meal plan made for you comes with Max.',
    );
    // Max stays off (default 20): the plans read lists no Max plan, so nothing leads there.
    await expect(food(page).getByRole('link', { name: 'See Max' })).toHaveCount(0);
    expect(await numbersOnScreen(food(page).locator('[data-food-doors]'))).toEqual([]);
    await pro.getByRole('link', { name: 'Get Pro' }).click();
    await expect(page).toHaveURL('/plan');
    await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();
  });

  test('while the check stands the doors stay, with asks closed saying paying opens soon', async ({
    page,
  }) => {
    await openFood(page, { plans: housePlansView({ asksOpen: false }) });
    await expect(food(page).locator('[data-food-check]')).toBeVisible();
    await expect(food(page).locator('[data-price-line]')).toHaveText(
      'With Pro · USD 47.50 for 4 weeks · paying opens soon',
    );
    await expect(food(page).getByRole('link', { name: 'Get Pro' })).toHaveCount(0);
  });

  test('on Pro the Max door alone, and See Max to Membership once a Max plan is listed', async ({
    page,
  }) => {
    await openFood(page, {
      tier: 'ProPlus',
      checked: true,
      plans: housePlansView({
        plans: [proPlusOffer(), proPlusOffer({ offerId: 'max-4', tier: 'Max', name: 'Max' })],
      }),
    });
    await expect(food(page).locator('[data-door-pro]')).toHaveCount(0);
    await expect(food(page).locator('[data-door-max] p')).toHaveText(
      'A meal plan made for you comes with Max.',
    );
    await expect(food(page).getByRole('link', { name: 'See Max' })).toHaveAttribute(
      'href',
      '/plan',
    );
  });

  test('on Max no door, and the foot still links Get help', async ({ page }) => {
    await openFood(page, { tier: 'Max', checked: true });
    await expect(food(page).locator('[data-total]')).toBeVisible();
    await expect(
      food(page).locator('[data-food-foot]').getByRole('link', { name: 'Get help' }),
    ).toHaveAttribute('href', '/get-help');
    await expect(food(page).locator('[data-food-doors]')).toHaveCount(0);
  });

  test('the foot’s Get help opens Get help by keyboard: the signs, the Lifeline and Call 1564, TB Gym’s WhatsApp, no place lit', async ({
    page,
  }) => {
    await openFood(page, { checked: true, plans: PLANS_WITH_CONTACT });
    await expect(food(page).locator('[data-food-foot]')).toHaveText(
      'General guidance, not medical advice. Get help',
    );
    // From Hide numbers: the doors' links, then the foot's.
    await page.getByRole('button', { name: 'Hide numbers' }).focus();
    await page.keyboard.press('Tab');
    await expect(food(page).getByRole('link', { name: 'Get Pro' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(food(page).getByRole('link', { name: 'See the meal plans' })).toBeFocused();
    await page.keyboard.press('Tab');
    const foot = food(page).locator('[data-food-foot]').getByRole('link', { name: 'Get help' });
    await expect(foot).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL('/get-help');
    await expect(page).toHaveTitle('Get help | TB Gym');
    await expect(help(page).getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    await expect(help(page).locator('.lede')).toHaveText(
      'If food or training feels out of control, you don’t have to figure it out alone.',
    );
    await expect(help(page).locator('[data-signs] li')).toHaveText(SIGNS);
    await expect(help(page).locator('#help-lifeline')).toHaveText(
      'The National Lifeline, 1564, is Lebanon’s line for emotional support and suicide prevention: free, confidential, 24/7.',
    );
    await expect(help(page).locator('[data-contact] p')).toHaveText([
      'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab) · Mon–Sat, 9:00–18:00.',
      'Please don’t send health details on WhatsApp.',
    ]);
    await expect(page.locator('app-client-tabs a[aria-current]')).toHaveCount(0);
    await expect(help(page)).not.toContainText('Coach');

    await help(page).locator('h1').focus();
    await page.keyboard.press('Tab');
    const call = help(page).getByRole('link', { name: 'Call 1564' });
    await expect(call).toBeFocused();
    await expect(call).toHaveAttribute('href', 'tel:1564');
    await page.keyboard.press('Tab');
    const number = help(page).locator('a.contact-number');
    await expect(number).toBeFocused();
    // The chat opens on the plans message, the health line after a blank line (CX30).
    await expect(number).toHaveAttribute(
      'href',
      `https://wa.me/96170123456?text=${encodeURIComponent(
        'Hi TB Gym, I have a question about TB Gym’s plans.\n\nPlease don’t send health details on WhatsApp.',
      )}`,
    );
    await expect(number).toHaveAttribute('target', '_blank');
  });

  test('Get help shows no WhatsApp line where the house sends no contact', async ({ page }) => {
    await openFood(page, { checked: true });
    await food(page).locator('[data-food-foot]').getByRole('link', { name: 'Get help' }).click();
    await expect(help(page).getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    await expect(help(page).getByRole('link', { name: 'Call 1564' })).toBeVisible();
    await expect(help(page).locator('[data-contact]')).toHaveCount(0);
    await expect(help(page)).not.toContainText('WhatsApp');
  });

  for (const look of [
    { name: '390', width: 390, text: null, dark: false },
    { name: '360-200', width: 360, text: '200%', dark: false },
    { name: 'dark-390', width: 390, text: null, dark: true },
  ] as const) {
    test(`at ${look.name}: the doors and Get help pass axe, never scroll sideways and keep inside the screen`, async ({
      page,
    }) => {
      test.slow();
      await openFood(page, {
        checked: true,
        width: look.width,
        dark: look.dark,
        entries: [BANANA_ENTRY],
        plans: PLANS_WITH_CONTACT,
      });
      const big = look.text
        ? () => page.addStyleTag({ content: `html { font-size: ${look.text} !important; }` })
        : async () => undefined;
      await big();
      await expect(food(page).locator('[data-door-pro]')).toBeVisible();
      await food(page).locator('[data-food-foot]').scrollIntoViewIfNeeded();
      await expectNoHorizontalOverflow(page);
      expect.soft(await pastTheEdge(page, ON_FOOD), 'doors').toEqual([]);
      await axe(page);
      await page.screenshot({
        path: `test-results/cx17b1b-food-doors-${look.name}.png`,
        fullPage: true,
      });

      await food(page).locator('[data-food-foot]').getByRole('link', { name: 'Get help' }).click();
      await expect(help(page).locator('[data-contact]')).toBeVisible();
      await big();
      await expectNoHorizontalOverflow(page);
      expect
        .soft(await pastTheEdge(page, 'app-get-help *:not(.tb-visually-hidden)'), 'get help')
        .toEqual([]);
      await axe(page);
      await page.screenshot({
        path: `test-results/cx17b1b-get-help-${look.name}.png`,
        fullPage: true,
      });
    });
  }
});

// ---------- the plate guide (CX17c) ----------

/** Where this phone keeps the protein palms for the signed-in account. */
const PALMS_KEY = `tb.me:${SIGNED_IN_USER.id}:food-palms`;
const guide = (page: Page) => food(page).locator('app-plate-guide');
const palmsStatus = (page: Page) => guide(page).locator('[data-palms-count]');
const palm = (page: Page, n: number) =>
  guide(page).getByRole('button', { name: `Palm ${n}`, exact: true });

/** The boxes of the plate's labels and drawing that cross one another: none, at any text size. */
async function plateOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const boxes = [
      ...document.querySelectorAll<Element>(
        'app-plate-guide [data-plate], app-plate-guide .label span',
      ),
    ].map((element) => ({
      name: element.textContent?.trim() || 'the plate',
      box: element.getBoundingClientRect(),
    }));
    const crossing: string[] = [];
    boxes.forEach((first, index) => {
      for (const second of boxes.slice(index + 1)) {
        const a = first.box;
        const b = second.box;
        if (
          a.left < b.right - 1 &&
          b.left < a.right - 1 &&
          a.top < b.bottom - 1 &&
          b.top < a.bottom - 1
        ) {
          crossing.push(`${first.name} × ${second.name}`);
        }
      }
    });
    return crossing;
  });
}

test.describe('the plate guide', () => {
  test('Pro and Max read the guide after the day, and Free never does', async ({ page }) => {
    await openFood(page, { tier: 'ProPlus', checked: true, entries: [BANANA_ENTRY] });
    await expect(guide(page).getByRole('heading', { level: 2, name: 'Your plate.' })).toBeVisible();
    await expect(guide(page)).toContainText('Use your hand to size a meal: it’s always with you.');
    await expect(guide(page).locator('[data-goal-line]')).toHaveText([
      'Losing fat? Start each meal with the vegetables and the protein.',
      'Building muscle? Have a palm or two of protein at every meal.',
    ]);
    await expect(guide(page).locator('[data-dish]')).toHaveCount(10);
    await expect(guide(page).locator('[data-dish-numbers]').first()).toHaveText(
      '113 kcal · protein 5.4 g · carbs 21.8 g · fat 0.5 g',
    );
    await expect(guide(page).locator('[data-cedar-lead]')).toHaveText(
      'For a 2,000-calorie day, Lebanon’s Cedar Food Guide suggests:',
    );
    await expect(guide(page).getByRole('link', { name: 'Read the guide' })).toHaveAttribute(
      'href',
      'https://www.fao.org/nutrition/education/dietary-guidelines/regions/countries/lebanon/en/',
    );
    await expect(guide(page)).not.toContainText(/coach/i);
    // After the day and Hide numbers, before the doors.
    const order = await page.evaluate(() => {
      const names = ['data-day', 'data-hide-numbers', 'data-plate-guide', 'data-food-doors'];
      return [...document.querySelectorAll(names.map((name) => `[${name}]`).join(', '))].map(
        (element) => names.find((name) => element.hasAttribute(name)),
      );
    });
    expect(order).toEqual(['data-day', 'data-hide-numbers', 'data-plate-guide', 'data-food-doors']);

    await openFood(page, { tier: 'Max', checked: true, mealPlanDay: true });
    await expect(guide(page).locator('[data-plate-guide]')).toBeVisible();

    await openFood(page, { tier: 'Free', checked: true, entries: [BANANA_ENTRY] });
    await expect(food(page).locator('[data-day]')).toBeVisible();
    await expect(food(page).locator('[data-food-doors]')).toContainText(
      'With Pro: protein, carbs and fat, a daily target worked out for you, a guide to filling your plate, and meal plans.',
    );
    await expect(guide(page)).toHaveCount(0);
    await expect(food(page)).not.toContainText('Your plate');
  });

  test('stands first with no number while numbers are off, and after the check while it stands', async ({
    page,
  }) => {
    await openFood(page, { tier: 'ProPlus', numbersOff: true, entries: [BANANA_ENTRY] });
    await expect(guide(page).locator('[data-plate-guide]')).toBeVisible();
    const first = await page.evaluate(() =>
      [...document.querySelectorAll('[data-plate-guide], [data-numbers-off]')].map((element) =>
        element.hasAttribute('data-plate-guide') ? 'guide' : 'off',
      ),
    );
    expect(first).toEqual(['guide', 'off']);
    await expect(guide(page).locator('[data-dish-numbers]')).toHaveCount(0);
    await expect(guide(page).locator('[data-cedar-lead]')).toHaveText(
      'For an adult’s day, Lebanon’s Cedar Food Guide suggests:',
    );
    expect(await numbersOnScreen(food(page))).toEqual([]);

    await openFood(page, { tier: 'ProPlus', entries: [BANANA_ENTRY] });
    await expect(food(page).locator('[data-food-check]')).toContainText(
      'Your plate still works, and a doctor or dietitian can set yours.',
    );
    await expect(guide(page).locator('[data-plate-guide]')).toBeVisible();
    expect(await numbersOnScreen(food(page))).toEqual([]);
  });

  test('ticks the palms by keyboard, keeps them on this phone for the house’s day, through a reload', async ({
    page,
  }) => {
    await openFood(page, { tier: 'ProPlus', checked: true });
    await expect(palmsStatus(page)).toHaveText('Protein today · 0 of 4');
    await palm(page, 2).focus();
    await page.keyboard.press('Enter');
    await expect(palmsStatus(page)).toHaveText('Protein today · 2 of 4');
    await expect(palm(page, 2)).toHaveAttribute('aria-pressed', 'true');
    await expect(palm(page, 3)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(palm(page, 4)).toBeFocused();
    await page.keyboard.press('Space');
    await expect(palmsStatus(page)).toHaveText('Protein today · 4 of 4');
    await page.keyboard.press('Space');
    await expect(palmsStatus(page)).toHaveText('Protein today · 3 of 4');
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key) ?? sessionStorage.getItem(key),
        PALMS_KEY,
      ),
    ).toBe(`${FOOD_TODAY}|3`);

    await page.reload();
    await expect(palmsStatus(page)).toHaveText('Protein today · 3 of 4');
    await expect(guide(page)).toContainText(
      'Your palm ticks stay only on this phone. Signing out wipes them.',
    );
  });

  test.describe('on a touch screen', () => {
    test.use({ hasTouch: true });

    test('a tap ticks up to a palm, and a tap on the last one takes it back', async ({ page }) => {
      await openFood(page, { tier: 'ProPlus', checked: true });
      await palm(page, 3).tap();
      await expect(palmsStatus(page)).toHaveText('Protein today · 3 of 4');
      await palm(page, 3).tap();
      await expect(palmsStatus(page)).toHaveText('Protein today · 2 of 4');
      await palm(page, 1).tap();
      await expect(palmsStatus(page)).toHaveText('Protein today · 1 of 4');
      // Each palm is a 44 px target at the least.
      for (const n of [1, 2, 3, 4]) {
        const box = (await palm(page, n).boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      }
    });
  });

  for (const look of [
    { name: '390', width: 390, text: null, dark: false },
    { name: '360-200', width: 360, text: '200%', dark: false },
    { name: 'dark-390', width: 390, text: null, dark: true },
    { name: '320', width: 320, text: null, dark: false },
  ] as const) {
    test(`at ${look.name}: the guide passes axe, never scrolls sideways, keeps inside the screen and no label crosses another`, async ({
      page,
    }) => {
      test.slow();
      await openFood(page, {
        tier: 'ProPlus',
        checked: true,
        width: look.width,
        dark: look.dark,
        entries: [BANANA_ENTRY],
      });
      if (look.text)
        await page.addStyleTag({ content: `html { font-size: ${look.text} !important; }` });
      await expect(guide(page).locator('[data-plate-guide]')).toBeVisible();
      await guide(page).locator('[data-plate-guide]').scrollIntoViewIfNeeded();
      await expectNoHorizontalOverflow(page);
      expect.soft(await pastTheEdge(page, ON_FOOD), 'guide').toEqual([]);
      expect(await plateOverlaps(page)).toEqual([]);
      // Two palms a row once the text is twice the size, four in one row otherwise: never three and one.
      const tops = await guide(page)
        .locator('[data-palm]')
        .evaluateAll((palms) => palms.map((each) => Math.round(each.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(look.text ? 2 : 1);
      await axe(page);
      await page.screenshot({
        path: `test-results/cx17c-plate-guide-${look.name}.png`,
        fullPage: true,
      });
      await guide(page)
        .locator('[data-plate-guide]')
        .screenshot({
          path: `test-results/cx17c-plate-${look.name}.png`,
        });
    });
  }

  test('the plate at 390 px, light', async ({ page }) => {
    await openFood(page, { tier: 'ProPlus', checked: true });
    const plate = guide(page).locator('[data-plate-guide] .figure');
    await plate.scrollIntoViewIfNeeded();
    await expect(plate).toHaveScreenshot('plate-guide-390.png');
  });
});

// ---------- while I'm fasting (CX38b) ----------

const fastingPart = (page: Page) => guide(page).locator('[data-plate-fasting]');
const FASTING_LINES = [
  'Iftar: break your fast, then fill your plate as usual.',
  'Suhoor: the same plate, with protein. Try not to miss it.',
  'Drink water through the evening, between iftar and suhoor.',
];
const SPLIT = 'While you fast, split it between iftar and suhoor, with protein at both.';

test.describe('Food while I’m fasting', () => {
  test.beforeEach(async ({ page }) => {
    await keepFasting(page, SIGNED_IN_USER.id, { fasting: FOOD_TODAY });
  });

  test('Pro reads the same plate at iftar and suhoor above the plate, the target the same number split between them, and no losing words', async ({
    page,
  }) => {
    await openFood(page, { tier: 'ProPlus', checked: true, entries: [BANANA_ENTRY] });
    await expect(
      fastingPart(page).getByRole('heading', { level: 2, name: 'While you fast' }),
    ).toBeVisible();
    await expect(fastingPart(page).locator('[data-plate-fasting-lines] li')).toHaveText(
      FASTING_LINES,
    );
    const sources = fastingPart(page).locator('[data-plate-fasting-sources] a');
    await expect(sources).toHaveText([
      'Aspetar’s Ramadan guidelines (opens in a new tab)',
      'The British Dietetic Association (opens in a new tab)',
    ]);
    for (const link of await sources.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
    // Above the plate, and the plate, its palms and the ten dishes as they are.
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('[data-plate-fasting], [data-plate-guide]')].map((element) =>
        element.hasAttribute('data-plate-fasting') ? 'fasting' : 'plate',
      ),
    );
    expect(order).toEqual(['fasting', 'plate']);
    await expect(guide(page).locator('[data-palm]')).toHaveCount(4);
    await expect(guide(page).locator('[data-dish]')).toHaveCount(10);
    await expect(guide(page).locator('[data-goal-line]')).toHaveText([
      'Keep your strength this month',
    ]);
    await expect(guide(page).locator('[data-plate-cautions]')).toContainText(
      'Pregnant or breastfeeding? Don’t aim to lose fat now; ask your doctor.',
    );

    await expect(numbersSection(page).locator('.figure')).toHaveText([
      'Protein · 1 g of 131 g',
      'Calories · 107 kcal of 2,300 kcal',
    ]);
    await expect(numbersSection(page).locator('[data-fasting-split]')).toHaveText(SPLIT);
    await howFold(page).click();
    const how = numbersSection(page).locator('[data-how]');
    await expect(how.locator('[data-how-row="goal"]')).toContainText(
      'Keep your strength this month',
    );
    await expect(how.locator('[data-how-row="target"]')).toContainText(
      '2,300 kcal, to the nearest 50 kcal',
    );
    await expect(numbersSection(page)).not.toContainText(/\blos(e|ing)\b/i);
    await expect(food(page).locator('[data-meal-plan-fasting]')).toHaveCount(0);
    await expect(food(page)).not.toContainText(/coach/i);
  });

  test('Max reads under the meal plan that the coach doesn’t see it, and the same plate in the guide', async ({
    page,
  }) => {
    await openFood(page, { tier: 'Max', checked: true, mealPlanDay: true });
    const card = food(page).locator('[data-meal-plan]');
    await expect(card.locator('[data-meal-plan-fasting]')).toHaveText(
      'Your coach doesn’t see I’m fasting. Tell them in Messages, so your meal plan fits.',
    );
    await expect(fastingPart(page)).toBeVisible();
    await expect(food(page).locator('[data-fasting-split]')).toHaveCount(0);
    await axe(page);
    await page.screenshot({ path: 'test-results/cx38b-food-max-390.png', fullPage: true });
  });

  test('Free’s log does not change: no part, no line, no iftar or suhoor', async ({ page }) => {
    await openFood(page, { tier: 'Free', checked: true, entries: [BANANA_ENTRY] });
    await expect(food(page).locator('[data-day]')).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
    await expect(food(page)).not.toContainText(/iftar|suhoor|while you fast/i);
    await expect(food(page).locator('[data-fasting-split], [data-meal-plan-fasting]')).toHaveCount(
      0,
    );
  });

  for (const look of [
    { name: '390', width: 390, text: null, dark: false },
    { name: '360-200', width: 360, text: '200%', dark: false },
    { name: 'dark-390', width: 390, text: null, dark: true },
  ] as const) {
    test(`at ${look.name}: the fasting part and the split pass axe, never scroll sideways and keep inside the screen`, async ({
      page,
    }) => {
      test.slow();
      await openFood(page, {
        tier: 'ProPlus',
        checked: true,
        width: look.width,
        dark: look.dark,
        entries: [BANANA_ENTRY],
      });
      if (look.text)
        await page.addStyleTag({ content: `html { font-size: ${look.text} !important; }` });
      await expect(numbersSection(page).locator('[data-fasting-split]')).toBeVisible();
      await expect(fastingPart(page)).toBeVisible();
      await fastingPart(page).scrollIntoViewIfNeeded();
      await expectNoHorizontalOverflow(page);
      expect.soft(await pastTheEdge(page, ON_FOOD), 'fasting').toEqual([]);
      await axe(page);
      await page.screenshot({
        path: `test-results/cx38b-food-fasting-${look.name}.png`,
        fullPage: true,
      });
      await fastingPart(page).screenshot({
        path: `test-results/cx38b-fasting-part-${look.name}.png`,
      });
    });
  }
});
