import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type { CoachTodayView } from '../src/app/core/api/generated';
import {
  attentionItem,
  COACH_NOW,
  coachMonth,
  coachTodayHouseView,
  coachTodayView,
  coachTodayWaitingView,
  emptyCoachTodayView,
  LYNN,
  MAYA_BUSINESS,
  OWNER_ID,
  RAMI,
} from '../src/testing/coach-today-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  OWNER_MEMBERSHIP,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';
import { personFacing } from './axe-target-size';

/**
 * Coach Today (R3.2) in a real browser: Karim, owner of Atlas Performance, on Thu 1 Oct 2026 at
 * 15:00 in Beirut. The page clock is pinned so "35 minutes ago" stays true.
 */
const owner = { ...SIGNED_IN_USER, id: OWNER_ID, displayName: 'Karim Haddad' };

/** TB Gym's own space, as the server marks it (`isHouse`), where trainees ask for plans (D14); Karim owns it here. */
const HOUSE_OWNER = {
  ...OWNER_MEMBERSHIP,
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

async function openToday(
  page: Page,
  width: number,
  height: number,
  view: CoachTodayView = coachTodayView(),
  membership: typeof OWNER_MEMBERSHIP = OWNER_MEMBERSHIP,
) {
  await page.clock.setFixedTime(new Date(COACH_NOW));
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [membership],
    user: owner,
    extra: { 'GET /api/coach-today': (route: Route) => json(route, 200, view) },
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Karim.');
  await waitForFonts(page);
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  // A control under the phone's dock is judged where a person reaches it (UI plan R9.3a, R9.3b).
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Coach Today at ${width}px leads with who needs the coach`, async ({ page }) => {
    await openToday(page, width, height);

    await expect(page).toHaveTitle('Today | TB Gym');
    await expect(page.locator('.needs')).toHaveText(
      '7 clients have something for you today, listed under Needs you.',
    );
    const rows = page.locator('li.need');
    await expect(rows).toHaveCount(7);
    await expect(rows.first()).toContainText('Maya Fakhoury sent a check-in');
    // Lea coaches Maya (C8): the owner reads who reviews it and opens her page (notes plan N9d2).
    await expect(rows.first()).toContainText('Lea Khoury reviews it.');
    await expect(page.getByRole('link', { name: 'See client Maya Fakhoury' })).toHaveAttribute(
      'href',
      '/clients/c-maya',
    );
    await expect(page.getByRole('link', { name: 'Reply for Sara Mansour' })).toHaveAttribute(
      'href',
      '/messages?conversation=conv-sara',
    );
    // One filled button, on the first row the owner can act on, not See client (N9d2).
    await expect(page.locator('.coach-today .tb-button--filled:visible')).toHaveText([
      /Reply\s*for Sara Mansour/,
    ]);
    // This month: each currency on its own line, never added together (critique B4b, SUB-016).
    await expect(page.locator('section.month .money-line')).toHaveText([
      /LBP 4,500,000\s*1 payment/,
      /USD 2,340\s*7 payments/,
    ]);
    await expect(
      page.getByRole('link', { name: 'Renew for Rita Daher', exact: true }),
    ).toHaveAttribute('href', '/clients/c-rita/service?renew=e-rita');
    await expect(
      page.getByRole('button', { name: 'End coaching with Elie Azar', exact: true }),
    ).toBeVisible();
    if (width < 768) {
      // On a phone the feed sits under Needs you, folded with its count.
      const fold = page.locator('app-disclosure.feed-fold summary');
      await expect(fold).toContainText('What your clients did');
      await fold.click();
    }
    await expect(page.locator('li.event').first()).toContainText(
      'Rami Tabet finished Lower A in 58 min',
    );
    await expect(page.locator('li.event').first()).toContainText('35 minutes ago');
    // Each record by its kind (T12b): Rami's PR, then a heaviest weight, and one more.
    await expect(page.locator('li.event').first().locator('.record .pr')).toHaveText([
      'PR',
      'Heaviest weight',
    ]);
    await expect(page.locator('li.event').first().locator('.record').nth(1)).toContainText(
      'Romanian deadlift 107.5 kg × 8',
    );
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r32-coach-today-${width}.png`, fullPage: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Coach Today at ${width}px says when sessions run out, and how many were held`, async ({
    page,
  }) => {
    await openToday(
      page,
      width,
      height,
      coachTodayView({
        attention: [
          attentionItem('SessionsRunningOut', MAYA_BUSINESS, {
            sessionsLeft: 2,
            date: '2026-10-29',
            subjectId: 'pack-maya',
          }),
        ],
        month: coachMonth({ sessionsHeld: 12 }),
      }),
    );

    const item = page.locator('li.need');
    await expect(item).toContainText('Maya Fakhoury has 2 sessions left');
    await expect(item).toContainText('Last day Thu 29 Oct');
    await expect(page.getByRole('link', { name: 'Renew pack for Maya Fakhoury' })).toHaveAttribute(
      'href',
      '/clients/c-maya/service?renew=pack-maya',
    );
    const held = page.locator('.month-part').filter({ hasText: '1-on-1 sessions held' });
    await expect(held.locator('.month-value')).toHaveText('12');
    await expect(held).toContainText('Held by your coaching space');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/b10c-coach-today-${width}.png`, fullPage: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Coach Today at ${width}px puts weights to apply last, dark and light (N6d)`, async ({
    page,
  }) => {
    // Rami did every set of three step lifts, and one of Lynn's two weights keeps last time's: the
    // coach's weekly homework, after everything else, each opening the client's Weights to apply.
    // Both are Karim's: weights are read only for the clients the caller coaches (notes plan N9d1a).
    const view = coachTodayView();
    const attention = [
      ...view.attention,
      attentionItem('WeightsToApply', RAMI, { count: 3, stepUps: 3, date: '2026-10-02' }),
      attentionItem('WeightsToApply', LYNN, { count: 2, stepUps: 1, date: '2026-10-06' }),
    ];
    await page.emulateMedia({ colorScheme: 'dark' });
    await openToday(page, width, height, { ...view, attention });

    const rows = page.locator('li.need');
    await expect(rows).toHaveCount(9);
    const rami = rows.nth(7);
    await expect(rami).toContainText('Rami Tabet has 3 lifts ready to step up');
    await expect(rami).toContainText('Next workout tomorrow');
    await expect(rami.locator('.tag')).toHaveText('Weights');
    await expect(rami.getByRole('link', { name: 'Review weights for Rami Tabet' })).toHaveAttribute(
      'href',
      '/clients/c-rami/training?action=weights',
    );
    const lynn = rows.nth(8);
    await expect(lynn).toContainText('Lynn Bou Khalil has 2 weights to apply');
    await expect(lynn).toContainText('Next workout Tue 6 Oct');
    await expect(
      lynn.getByRole('link', { name: 'Review weights for Lynn Bou Khalil' }),
    ).toHaveAttribute('href', '/clients/c-lynn/training?action=weights');
    await lynn.scrollIntoViewIfNeeded();
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/n6d-coach-today-dark-${width}.png` });

    await page.emulateMedia({ colorScheme: 'light' });
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/n6d-coach-today-${width}.png` });
  });
}

test('Coach Today at 390px names no maxes to review, dark and light (N10a)', async ({ page }) => {
  // Lynn's last program is over, so No program says she has none running and when she joined. No
  // row says that logged sets suggest a max or offers to review one (decision 19's note, 7 Nov 2026).
  const view = coachTodayView();
  const attention = view.attention.map((item) =>
    item.kind === 'NoProgram' ? { ...item, date: '2026-03-01', subjectId: 'block-ended' } : item,
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await openToday(page, 390, 844, { ...view, attention });

  const rows = page.locator('li.need');
  await expect(rows).toHaveCount(7);
  const between = rows.last();
  await expect(between).toContainText('Lynn Bou Khalil has no program running');
  await expect(between).toContainText('Joined Sun 1 Mar');
  await expect(between.locator('.tag')).toHaveText('Program');
  await expect(
    between.getByRole('link', { name: 'Assign program for Lynn Bou Khalil' }),
  ).toHaveAttribute('href', '/clients/c-lynn/training?action=assign');
  await expect(rows.locator('.tag').filter({ hasText: 'Maxes' })).toHaveCount(0);
  await expect(page.locator('a[href*="action=maxes"]')).toHaveCount(0);
  await expect(page.getByText(/suggest|review maxes/i)).toHaveCount(0);
  await between.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/n10a-coach-today-dark-390.png' });

  await page.emulateMedia({ colorScheme: 'light' });
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/n10a-coach-today-390.png' });
});

test('the sidebar calls the page Today and marks it current', async ({ page }) => {
  await openToday(page, 1440, 900);

  // Today is the coach's plate (UI plan R9.2b), named for where it leads and what it counts.
  const today = page.locator('.sidebar a[href="/"]');
  await expect(today).toHaveAttribute('aria-current', 'page');
  await expect(today).toHaveAccessibleName(/^Today: \d+ clients? needs? you$|^Today: all clear$/);
});

test('Coach Today follows dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openToday(page, 1440, 900);

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  const surface = await page
    .locator('section.queue')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(surface).toBe('rgb(22, 30, 27)');
  await axe(page);
  await page.screenshot({ path: 'test-results/r32-coach-today-dark-1440.png', fullPage: true });
});

/** A colour token resolved where the footers sit, in the mode shown. */
async function inkOf(page: Page, token: string): Promise<string> {
  return page.locator('section.queue').evaluate((section, name) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${name})`;
    section.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}

test('the three footers read as links in the link ink, light and dark (notes plan N5)', async ({
  page,
}) => {
  // Decision 19, option 4E: underlined in the link ink, the stronger ink on hover, never a fill.
  const base = coachTodayView();
  const activity = Array.from({ length: 9 }, (_, index) => ({
    ...base.activity[2],
    subjectId: `w-${index}`,
  }));
  await openToday(page, 1440, 900, coachTodayView({ activity }));
  const help = page.locator('.queue-foot').getByRole('button', { name: 'How these statuses work' });
  const footers = [
    help,
    page.getByRole('link', { name: 'See this month and last' }),
    page.getByRole('button', { name: 'Show all 9' }),
  ];
  const clear = 'rgba(0, 0, 0, 0)';

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('section.queue')).toHaveCSS(
      'background-color',
      colorScheme === 'dark' ? 'rgb(22, 30, 27)' : 'rgb(255, 255, 255)',
    );
    const ink = await inkOf(page, '--tb-accent-ink');
    const strong = await inkOf(page, '--tb-accent-ink-strong');
    expect(ink).not.toBe(strong);
    for (const footer of footers) {
      await expect(footer).toHaveCSS('text-decoration-line', 'underline');
      await expect(footer).toHaveCSS('color', ink);
      await expect(footer).toHaveCSS('background-color', clear);
      await footer.hover();
      await expect(footer).toHaveCSS('color', strong);
      await expect(footer).toHaveCSS('background-color', clear);
      await page.mouse.move(0, 0);
    }
  }

  // Pressed, the help takes no fill either; let go elsewhere, so nothing opens.
  await help.hover();
  await page.mouse.down();
  await expect(help).toHaveCSS('background-color', clear);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // The ⓘ on the help alone, before its words and outside its name.
  await expect(help.locator('app-icon')).toHaveAttribute('aria-hidden', 'true');
  const [glyph, words] = await Promise.all([
    help.locator('app-icon').boundingBox(),
    help.locator('span').boundingBox(),
  ]);
  expect(glyph!.x + glyph!.width).toBeLessThanOrEqual(words!.x);
  for (const footer of footers.slice(1)) await expect(footer.locator('app-icon')).toHaveCount(0);
});

test('an empty coaching space invites the first client instead of showing zeros', async ({
  page,
}) => {
  await openToday(page, 390, 844, emptyCoachTodayView());

  await expect(page.getByText('Your coaching space is ready')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Invite your first client' })).toHaveAttribute(
    'href',
    '/invitations',
  );
  await expect(page.locator('section.month')).toHaveCount(0);
  await axe(page);
});

for (const width of [390, 1440]) {
  test(`Coach Today reflows at 200% text at ${width}px`, async ({ page }) => {
    await openToday(page, width, 900);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    await expect(page.getByRole('link', { name: 'See client Maya Fakhoury' })).toBeVisible();
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Coach Today at ${width}px lists the clients waiting for a coach first, dark and light (N9d2)`, async ({
    page,
  }) => {
    // Rana Saad left the team, so Ziad waits for a coach, and Dana accepted her invitation after she
    // had gone (C8, notes plan N9d1b): the owner gives each one a coach from here.
    await page.emulateMedia({ colorScheme: 'dark' });
    await openToday(page, width, height, coachTodayWaitingView());

    await expect(page.locator('.needs')).toHaveText(
      '9 clients have something for you today, listed under Needs you. 2 clients are waiting for a coach.',
    );
    const panels = page.locator('.coach-today section.panel');
    const waiting = panels.first();
    await expect(waiting.locator('h2')).toHaveText(/Waiting for a coach\s*2/);
    await expect(waiting).toContainText(
      'Nobody sees their training until you give them a coach. Their plan keeps running and they can still log.',
    );
    const rows = waiting.locator('li');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('Ziad Khalil');
    await expect(rows.nth(0)).toContainText('Since Mon 28 Sep · Coached by Rana Saad before');
    await expect(rows.nth(1)).toContainText('Dana Aoun');
    await expect(rows.nth(1)).toContainText('Since Thu 1 Oct · No coach yet');
    await expect(
      page.getByRole('link', { name: 'Choose a coach for Ziad Khalil', exact: true }),
    ).toHaveAttribute('href', '/clients/c-ziad/service?action=coach');
    await expect(
      page.getByRole('link', { name: 'Choose a coach for Dana Aoun', exact: true }),
    ).toHaveAttribute('href', '/clients/c-dana/service?action=coach');
    // The first Choose a coach is Today's one filled button while anybody waits (N9d2).
    await expect(page.locator('.coach-today .tb-button--filled:visible')).toHaveText([
      /Choose a coach\s*for Ziad Khalil/,
    ]);
    await expect(panels.nth(1).locator('h2')).toContainText('Needs you');

    // A waiting client's items: who follows up the private one, and Waiting for a coach on the rest.
    const overdue = page.locator('li.need[data-key="CheckInOverdue:c-ziad"]');
    await expect(overdue).toContainText(
      'It was due Mon 28 Sep · Their new coach follows up once you choose one.',
    );
    await expect(overdue.getByRole('link', { name: 'See client Ziad Khalil' })).toHaveAttribute(
      'href',
      '/clients/c-ziad',
    );
    await expect(page.locator('li.need[data-key="NoPlan:c-dana"]')).toContainText(
      'Today · no plan yet · Waiting for a coach',
    );
    await expect(page.locator('section.month .no-coach')).toHaveText(
      /No coach\s*1 of 2 clients active/,
    );

    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/n9d2-coach-today-waiting-dark-${width}.png` });

    await page.emulateMedia({ colorScheme: 'light' });
    await expect(waiting).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/n9d2-coach-today-waiting-${width}.png`,
      fullPage: true,
    });
  });

  test(`Coach Today's waiting list reflows at 200% text at ${width}px (N9d2)`, async ({ page }) => {
    await openToday(page, width, height, coachTodayWaitingView());
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    await expect(
      page.getByRole('link', { name: 'Choose a coach for Dana Aoun', exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: `test-results/n9d2-coach-today-waiting-200-${width}.png` });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Coach Today at ${width}px in the house leads with a trainee’s payment, dark and light (D14)`, async ({
    page,
  }) => {
    // Lina said she sent the money two hours ago, so her ask leads; Karl asked three days ago and has said nothing,
    // so his follows the renewal request (Coach attention v10). Nobody coaches either, and neither waits for a coach.
    await page.emulateMedia({ colorScheme: 'dark' });
    await openToday(page, width, height, coachTodayHouseView(), HOUSE_OWNER);

    await expect(page.locator('.needs')).toHaveText(
      '9 clients have something for you today, listed under Needs you.',
    );
    const rows = page.locator('li.need');
    await expect(rows).toHaveCount(9);
    const lina = rows.first();
    await expect(lina).toHaveAttribute('data-key', 'PlanAskMoneySent:c-lina');
    await expect(lina.locator('.need-heading')).toHaveText('Lina Saab says they’ve paid');
    await expect(lina.locator('.need-detail')).toHaveText('Said 2 hours ago · asked yesterday');
    await expect(lina.locator('.tag')).toHaveText('Payment');
    await expect(lina.getByRole('link', { name: 'Book plan for Lina Saab' })).toHaveAttribute(
      'href',
      '/clients/c-lina/service?ask=ask-lina',
    );
    const karl = rows.nth(4);
    await expect(karl).toHaveAttribute('data-key', 'PlanAskWaiting:c-karl');
    await expect(karl.locator('.need-heading')).toHaveText('Karl Daou asked for a plan');
    await expect(karl.locator('.need-detail')).toHaveText(
      'Asked 3 days ago · no money said sent yet',
    );
    await expect(karl.locator('.tag')).toHaveText('Plan ask');
    await expect(karl.getByRole('link', { name: 'Open ask for Karl Daou' })).toHaveAttribute(
      'href',
      '/clients/c-karl/service?ask=ask-karl',
    );
    // Book plan is Today's one filled button: the money said sent is the first row the Owner acts on.
    await expect(page.locator('.coach-today .tb-button--filled:visible')).toHaveText([
      /Book plan\s*for Lina Saab/,
    ]);
    await expect(rows.filter({ hasText: 'Waiting for a coach' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/cx02b1-coach-today-house-dark-${width}.png` });

    await page.emulateMedia({ colorScheme: 'light' });
    await karl.scrollIntoViewIfNeeded();
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/cx02b1-coach-today-house-${width}.png` });

    // How these statuses work tells the two asks here, in the house.
    await page
      .locator('.queue-foot')
      .getByRole('button', { name: 'How these statuses work' })
      .click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.locator('dt').filter({ hasText: 'Says they’ve paid' })).toHaveCount(1);
    await expect(sheet.locator('dt').filter({ hasText: 'Asked for a plan' })).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await axe(page);
  });

  test(`Coach Today's house asks reflow at 200% text at ${width}px (D14)`, async ({ page }) => {
    await openToday(page, width, height, coachTodayHouseView(), HOUSE_OWNER);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    await expect(page.getByRole('link', { name: 'Book plan for Lina Saab' })).toBeVisible();
    const karl = page.getByRole('link', { name: 'Open ask for Karl Daou' });
    await karl.scrollIntoViewIfNeeded();
    await expect(karl).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `test-results/cx02b1-coach-today-house-200-${width}.png` });
  });
}

test('Coach Today outside the house tells no money ask in How these statuses work (D14)', async ({
  page,
}) => {
  await openToday(page, 390, 844);

  await page
    .locator('.queue-foot')
    .getByRole('button', { name: 'How these statuses work' })
    .click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'How these statuses work' })).toBeVisible();
  await expect(sheet.getByText('Says they’ve paid')).toHaveCount(0);
  await expect(sheet.getByText('Asked for a plan')).toHaveCount(0);
});

/** The house's This month with Karim's trainees by tier (D15, T15), under the active clients they are in. */
const TRAINEES = { total: 300, free: 280, proPlus: 15, max: 5 };

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Today in TB Gym’s own space at ${width}px counts the trainees by tier on This month`, async ({
    page,
  }) => {
    await openToday(
      page,
      width,
      height,
      coachTodayHouseView({ month: coachMonth({ trainees: TRAINEES }) }),
      HOUSE_OWNER,
    );

    const line = page.locator('section.month [data-trainees]');
    await line.scrollIntoViewIfNeeded();
    await expect(line).toHaveText('Trainees: 300 · Free 280 · Pro 15 · Max 5');
    await expect(page.locator('section.month .month-value').first()).toHaveText('9 of 12 clients');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/t15b-today-month-${width}.png`, fullPage: true });
  });
}

test('Today’s trainees line reflows at 200% text at 360px and follows dark mode', async ({
  page,
}) => {
  await openToday(
    page,
    360,
    800,
    coachTodayHouseView({ month: coachMonth({ trainees: TRAINEES }) }),
    HOUSE_OWNER,
  );
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
  await expect(page.locator('section.month [data-trainees]')).toBeVisible();
  await page.screenshot({ path: 'test-results/t15b-today-month-200-360.png', fullPage: true });

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addStyleTag({ content: 'html { font-size: 100% !important; }' });
  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await axe(page);
});
