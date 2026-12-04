import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type { CoachMonthReportView } from '../src/app/core/api/generated';
import {
  coachMonthReport,
  coachOwnMonthReport,
  emptyMonthReport,
  ownerAloneWaitingMonthReport,
  waitingMonthReport,
} from '../src/testing/month-fixtures';
import { COACH_NOW, coachTodayView, OWNER_ID } from '../src/testing/coach-today-fixtures';
import { emptyFirstWeeksView, firstWeeksView } from '../src/testing/first-weeks-fixtures';
import type { TraineeFirstWeeksView } from '../src/app/core/api/generated';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  OWNER_MEMBERSHIP,
  pastTheEdge,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * This month (critique B10d) in a real browser: Karim, owner of Atlas Performance, and each coach's
 * numbers as a table on a wide window and as cards on a phone, with nothing scrolling sideways.
 */
const owner = { ...SIGNED_IN_USER, id: OWNER_ID, displayName: 'Karim Haddad' };

/** TB Gym's own space (`isHouse`), where the page also counts the trainees (D15, T15). */
const HOUSE_OWNER = {
  ...OWNER_MEMBERSHIP,
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

async function openMonth(
  page: Page,
  width: number,
  height: number,
  view: CoachMonthReportView = coachMonthReport(),
  membership: typeof OWNER_MEMBERSHIP = OWNER_MEMBERSHIP,
  firstWeeks: TraineeFirstWeeksView = firstWeeksView(),
) {
  await page.clock.setFixedTime(new Date(COACH_NOW));
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [membership],
    user: owner,
    extra: {
      'GET /api/coach-month': (route: Route) => json(route, 200, view),
      'GET /api/coach-month/first-weeks': (route: Route) => json(route, 200, firstWeeks),
      'GET /api/coach-today': (route: Route) => json(route, 200, coachTodayView()),
    },
  });
  await page.goto('/month');
  await expect(page.getByRole('heading', { level: 1, name: 'This month' })).toBeVisible();
  await expect(page.locator('app-skeleton')).toHaveCount(0);
  await waitForFonts(page);
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    result.violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`This month at ${width}px says the month beside the last, with each coach`, async ({
    page,
  }) => {
    await openMonth(page, width, height);

    await expect(page).toHaveTitle('This month | TB Gym');
    await expect(page.locator('.money-line')).toHaveText([
      /EUR 0\s*September: EUR 90\.50/,
      /LBP 4,500,000\s*1 payment\s*Nothing in September/,
      /USD 2,340\s*7 payments\s*September: USD 1,980/,
    ]);
    await expect(page.locator('[data-count="sessions"]')).toContainText('12');
    await expect(page.locator('[data-count="sessions"]')).toContainText('September: 9');

    const table = page.getByRole('table', { name: 'By coach' });
    await expect(table.getByRole('row')).toHaveCount(6);
    await expect(table.getByRole('rowheader', { name: 'Total' })).toBeVisible();
    await expect(table.getByRole('rowheader', { name: /Hadi Nasr/ })).toContainText(
      'Left the team',
    );

    // The month switches every row together.
    await page.getByRole('radio', { name: 'September' }).click();
    await expect(table.getByRole('row', { name: /Hadi Nasr/ })).toContainText('EUR 90.50');
    await page.getByRole('radio', { name: 'October so far' }).click();

    await page.getByText('How these are counted').click();
    await expect(page.locator('.how dt').first()).toHaveText('Money received');

    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/b10d-month-${width}.png`, fullPage: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`This month at ${width}px invites with nothing to count yet`, async ({ page }) => {
    await openMonth(page, width, height, emptyMonthReport());

    await expect(page.getByRole('heading', { name: 'Nothing to count yet' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Clients' })).toHaveAttribute(
      'href',
      '/clients',
    );
    await expect(page.locator('.numbers')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/b10d-month-empty-${width}.png`, fullPage: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`This month at ${width}px counts what came in while clients waited for a coach (N9d1b)`, async ({
    page,
  }) => {
    await openMonth(page, width, height, waitingMonthReport());

    const table = page.getByRole('table', { name: 'By coach' });
    // The header, four coaches, No coach and the Total.
    await expect(table.getByRole('row')).toHaveCount(7);
    const noCoach = table.getByRole('row', { name: /No coach/ });
    await expect(noCoach.getByRole('rowheader')).toHaveText(
      /No coach\s*While clients waited for a coach/,
    );
    await expect(noCoach.locator('app-avatar')).toHaveCount(0);
    await expect(noCoach.getByRole('cell').first()).toHaveText('USD 300');
    // Last among the rows, just above the Total.
    await expect(table.locator('tbody tr').last()).toHaveAttribute('data-no-coach', '');
    await expect(table.getByRole('row', { name: /Total/ }).getByRole('cell').first()).toHaveText(
      /LBP 4,500,000\s*USD 2,340/,
    );

    // It switches with the month like every other row.
    await page.getByRole('radio', { name: 'September' }).click();
    await expect(noCoach.getByRole('cell').first()).toHaveText('USD 280');
    await page.getByRole('radio', { name: 'October so far' }).click();

    await page.getByText('How these are counted').click();
    await expect(page.locator('.how')).toContainText(
      'While a client waits for a coach, it counts on the No coach line.',
    );

    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/n9d2-month-no-coach-${width}.png`,
      fullPage: true,
    });
  });
}

test('This month shows an owner alone their row beside the No coach line (N9d1b)', async ({
  page,
}) => {
  await openMonth(page, 390, 844, ownerAloneWaitingMonthReport());

  const table = page.getByRole('table', { name: 'By coach' });
  // The header, You, No coach and the Total: the two rows add up to it.
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table.getByRole('row', { name: /You/ }).getByRole('cell').first()).toHaveText(
    'USD 900',
  );
  await expect(
    table
      .getByRole('row', { name: /No coach/ })
      .getByRole('cell')
      .first(),
  ).toHaveText('USD 300');
  await expect(table.getByRole('row', { name: /Total/ }).getByRole('cell').first()).toHaveText(
    'USD 1,200',
  );
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

test('This month reflows at 200% text with every number under its own name', async ({ page }) => {
  await openMonth(page, 1440, 900);
  await page.addStyleTag({ content: 'html { font-size: 200%; }' });

  const lea = page.getByRole('row', { name: /Lea Khoury/ });
  await expect(lea).toContainText('USD 1,440');
  const money = await lea.getByRole('cell').first().boundingBox();
  const sessions = await lea.getByRole('cell').nth(1).boundingBox();
  expect(sessions!.y).toBeGreaterThan(money!.y);
  await expectNoHorizontalOverflow(page);
});

test('This month on a coach’s page has no rows of anyone else', async ({ page }) => {
  await openMonth(page, 1440, 900, coachOwnMonthReport());

  await expect(page.locator('.numbers-head')).toContainText('Your numbers');
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByText('Omar Saleh')).toHaveCount(0);
});

test('Today’s This month opens the page, under Today in the sidebar', async ({ page }) => {
  await openMonth(page, 1440, 900);
  await page.goto('/');

  await page.getByRole('link', { name: 'See this month and last' }).click();

  await expect(page).toHaveURL(/\/month$/);
  await expect(page.locator('[data-destination="overview"]')).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(page.getByRole('heading', { level: 1, name: 'This month' })).toBeFocused();
});

/** The house's month page with Karim's trainees today by tier (D15, T15). */
const HOUSE_MONTH = coachMonthReport({ trainees: { total: 300, free: 280, proPlus: 15, max: 5 } });

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`This month in TB Gym’s own space at ${width}px names today’s trainees by tier`, async ({
    page,
  }) => {
    await openMonth(page, width, height, HOUSE_MONTH, HOUSE_OWNER);

    await expect(page.locator('.numbers [data-trainees]')).toHaveText(
      'Trainees: 300 · Free 280 · Pro 15 · Max 5',
    );
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/t15b-month-${width}.png`, fullPage: true });
  });
}

test('This month’s trainees line reflows at 200% text at 360px', async ({ page }) => {
  await openMonth(page, 360, 800, HOUSE_MONTH, HOUSE_OWNER);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  await expectNoHorizontalOverflow(page);
  await expect(page.locator('.numbers [data-trainees]')).toBeVisible();
  await page.screenshot({ path: 'test-results/t15b-month-200-360.png', fullPage: true });
});

test('This month with trainees follows dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openMonth(page, 390, 844, HOUSE_MONTH, HOUSE_OWNER);

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await expect(page.locator('.numbers [data-trainees]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

// Trainee fix plan CX23b: the house's first weeks, the house's Owner's alone (L34), drawn as This month is.
const HOUSE_COACH = { ...HOUSE_OWNER, role: 'Coach' };

/** From the house's This month to its first weeks by the link, as the house's Owner. */
async function openFirstWeeks(
  page: Page,
  width: number,
  height: number,
  view: TraineeFirstWeeksView = firstWeeksView(),
) {
  await openMonth(page, width, height, HOUSE_MONTH, HOUSE_OWNER, view);
  await page.getByRole('link', { name: 'New trainees, week by week' }).click();
  await expect(page).toHaveURL(/\/month\/first-weeks$/);
  await expect(page.getByRole('heading', { level: 1, name: 'First weeks' })).toBeVisible();
  await expect(page.locator('app-skeleton')).toHaveCount(0);
  await waitForFonts(page);
}

test('First weeks at 1440px opens from This month and draws a row a week, under Today in the sidebar', async ({
  page,
}) => {
  await openFirstWeeks(page, 1440, 900);

  await expect(page).toHaveTitle('First weeks | TB Gym');
  await expect(page.getByRole('heading', { level: 1, name: 'First weeks' })).toBeFocused();
  await expect(page.locator('[data-destination="overview"]')).toHaveAttribute(
    'aria-current',
    'true',
  );
  const table = page.getByRole('table', { name: 'First weeks' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Week',
    'Joined',
    'Trained in week 1',
    'Trained on 2 days in week 1',
    'Trained in week 2',
    'Trained in each of weeks 1 to 4',
    'Asked for a plan',
    'Paid',
  ]);
  await expect(table.getByRole('rowheader')).toHaveCount(12);
  // A table on a wide window: a week's numbers on one line.
  const counted = table.getByRole('row', { name: /Week of Mon 16 Nov/ });
  await expect(counted.getByRole('cell')).toHaveText([
    '8',
    '5',
    '3',
    '4 so far',
    '2 so far',
    '1 so far',
    '1 so far',
  ]);
  const joined = await counted.getByRole('cell').first().boundingBox();
  const paid = await counted.getByRole('cell').last().boundingBox();
  expect(Math.abs(paid!.y - joined!.y)).toBeLessThan(2);
  await expect(table.getByRole('row', { name: /Week of Mon 23 Nov/ }).getByRole('cell')).toHaveText(
    ['Fewer than 5 joined'],
  );
  await expect(table.getByRole('row', { name: /Week of Mon 9 Nov/ }).getByRole('cell')).toHaveText([
    'Nobody joined',
  ]);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.getByText('How these are counted').click();
  await expect(page.locator('.how dt')).toHaveCount(6);
  await axe(page);

  // Back to This month.
  await page.locator('a.back').click();
  await expect(page).toHaveURL(/\/month$/);
});

test('First weeks at 390px draws each week as a small card, every number under its own name', async ({
  page,
}) => {
  await openFirstWeeks(page, 390, 844);

  const counted = page.getByRole('row', { name: /Week of Mon 16 Nov/ });
  const joined = await counted.getByRole('cell').first().boundingBox();
  const week = await counted.getByRole('rowheader').boundingBox();
  const last = await counted.getByRole('cell').last().boundingBox();
  expect(joined!.y).toBeGreaterThan(week!.y);
  expect(last!.y).toBeGreaterThan(joined!.y);
  await expect(counted.getByRole('cell').first()).toHaveText('8');
  expect(await pastTheEdge(page, '.week-table tbody th, .week-table td')).toEqual([]);
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

test('First weeks reflows at 200% text on a 360px phone, no line cut', async ({ page }) => {
  await openFirstWeeks(page, 360, 800);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  await expect(page.getByRole('row', { name: /Week of Mon 16 Nov/ })).toBeVisible();
  expect(await pastTheEdge(page, '.week-table tbody th, .week-table td, .lede, h1')).toEqual([]);
  await expectNoHorizontalOverflow(page);
});

test('First weeks follows dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openFirstWeeks(page, 390, 844);

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

test('First weeks says nobody has joined yet in a house with no joiner', async ({ page }) => {
  await openFirstWeeks(page, 390, 844, emptyFirstWeeksView());

  await expect(page.getByRole('heading', { name: 'Nobody has joined yet' })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await axe(page);
});

for (const [who, membership] of [
  ['a house Coach', HOUSE_COACH],
  ['the Owner of a coach’s space', OWNER_MEMBERSHIP],
] as const) {
  test(`This month gives ${who} no way to the first weeks`, async ({ page }) => {
    await openMonth(page, 1440, 900, HOUSE_MONTH, membership);

    await expect(page.locator('.numbers')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New trainees, week by week' })).toHaveCount(0);
  });
}

test('First weeks typed in a coach’s space is the not-found page', async ({ page }) => {
  await openMonth(page, 1440, 900, coachMonthReport(), OWNER_MEMBERSHIP);
  await page.goto('/month/first-weeks');

  await expect(page.getByRole('heading', { level: 1, name: 'This page isn’t here' })).toBeVisible();
  await expect(page).toHaveTitle('Page not found | TB Gym');
});

test('First weeks typed by a house Coach lands on Today', async ({ page }) => {
  await openMonth(page, 1440, 900, HOUSE_MONTH, HOUSE_COACH);
  await page.goto('/month/first-weeks');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'First weeks' })).toHaveCount(0);
});
