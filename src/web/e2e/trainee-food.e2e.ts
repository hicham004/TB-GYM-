import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type {
  AddFoodLogEntryRequest,
  FoodLogDayView,
  FoodLogEntryView,
  FoodLogFoodView,
} from '../src/app/core/api/generated';
import { housePlansView, proPlusOffer } from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import {
  BANANA_ENTRY,
  BANANA_FOOD,
  FOOD_TODAY,
  FOOD_WEEK_START,
  PITA_FOOD,
  TYPED_ENTRY,
} from '../src/testing/trainee-food-fixtures';
import { personFacing } from './axe-target-size';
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
}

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
    target: null,
  };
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
  } = {},
): Promise<Kitchen> {
  const tier = options.tier ?? 'Free';
  const kitchen: Kitchen = {
    entries: [...(options.entries ?? [])],
    numbersOff: options.numbersOff ?? false,
    version: options.numbersOff ? 4 : null,
    writes: [],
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

/** Every number Food could show: kcal, grams, or a figure in the week. */
async function numbersOnScreen(scope: Locator): Promise<string[]> {
  const text = (await scope.innerText()).replace(/\s+/g, ' ');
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
        expect
          .soft(await pastTheEdge(page, 'app-food-page *:not(.tb-visually-hidden)'), state)
          .toEqual([]);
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
      'With Pro: protein, carbs and fat.',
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
    // From Hide numbers: the doors' link, then the foot's.
    await page.getByRole('button', { name: 'Hide numbers' }).focus();
    await page.keyboard.press('Tab');
    await expect(food(page).getByRole('link', { name: 'Get Pro' })).toBeFocused();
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
      'Questions about your plan? Message TB Gym on WhatsApp at +96170123456 (opens in a new tab) · Mon–Sat, 9:00–18:00.',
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
    await expect(number).toHaveAttribute('href', 'https://wa.me/96170123456');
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
      expect
        .soft(await pastTheEdge(page, 'app-food-page *:not(.tb-visually-hidden)'), 'doors')
        .toEqual([]);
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
