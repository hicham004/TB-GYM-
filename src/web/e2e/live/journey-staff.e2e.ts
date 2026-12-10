import type { Browser, Page } from '@playwright/test';
import {
  ACCOUNTS,
  expect,
  LIVE_URL,
  requireLive,
  signIn,
  test,
  watchConsoleErrors,
} from './support';
import {
  asPlatformAdmin,
  biggerText,
  checkPage,
  houseView,
  LAPTOP,
  PHONE,
} from './journey-support';

/**
 * Journey 6 of the trainee fix plan's T24b, the staff, walked live on T24a's demo and read only: nothing here is
 * saved, so it needs nothing put back.
 *
 * 1. The house's Owner (Nadim) at 1440 × 900 on Today: money asks lead Needs you, Joe's with the money said sent
 *    (T24a), the trainees by tier in This month's panel, and Book plan opening its sheet, closed with Not now
 *    (CX02a2, CX02b1, T15b).
 * 2. The Owner's Clients: the trainees counted apart, the Tier chip and its held tiers, a trainee's business side
 *    only: no age, no last activity, a count of workouts in place of the starter's line (T15b, CX14e, CLI-013).
 * 3. The Owner on a trainee's page: Fadi's plan, "Trains on their own" with this week's workouts, the closed
 *    Training section in his coach's words, and Max's Mira with her coach named (CX14e, T15b, CLI-013).
 * 4. The Owner's This month and First weeks, twelve weeks with the quiet ones said (CX23b).
 * 5. The House page as TB Gym's platform admin, as T24a leaves it: the week full, someone waiting, no document asked
 *    for, the Whish number and Max's places empty (N9c2, CX02b1).
 * 6. The house's Coach (Joelle) at 1440 × 900: Today, her own trainees' starter lines on Clients and a trainee's page,
 *    This month without First weeks, and First weeks sending her to Today (CX14e, CX23b).
 * 7. The Owner and the Coach at 390 × 844, then the Owner's screens at 200% text.
 * 8. Atlas's Maya, a coach's client, at 390 × 844 and at 200% text: no Programs or Food place, her coach's name and
 *    words, My plan, and TB Gym's programs closed to her (CX16b1, CX02b2, CX03b2, CX17b1).
 *
 * Every part signs in afresh in its own context, so a part can fail alone. The counts that other journeys move (new
 * trainees this week, the tiers' totals) are read as patterns; the rows checked exactly are T24a's own trainees that
 * no journey changes (Fadi, Mira, Sami, Joe).
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

/** The staff's phone in the plan's words: 390 × 844. */
const STAFF_PHONE = {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
} as const;

/** The house's Coach as the client pages name her (DemoWorkspaceCast.HouseCoach). */
const COACH = 'Joelle Rizk';
/** T24a's trainees read here (DemoWorkspaceCast.House.cs HouseTrainees). */
const FADI = 'Fadi Mrad';
const MIRA = 'Mira Sleiman';
const SAMI = 'Sami Chidiac';
const JOE = 'Joe Bitar';
/** Joe's Whish number: the demo's "+961 71 {100 + index} {200 + index}" for the eighth trainee (index 7). */
const JOE_WHISH = '+961 71 107 207';
/** Fadi follows the starter and logged nothing (StartsToday): 4 weeks of 2 days. */
const FADI_STARTER = 'Full Body Starter · 0 of 8 done';
/** Today's and This month's trainees line (D15, T15): a tier with nobody on it is left out. */
const TRAINEES_LINE = /^\s*Trainees: \d+( · (Free|Pro|Max) \d+)+\s*$/;
/** Clients' lede in the house: no "clients" part while every row is a trainee (T15). */
const CLIENTS_LEDE =
  /^\s*(\d+ clients? · )?\d+ trainees? · (nobody needs attention|1 needs attention|\d+ need attention)( · (1 plan ends soon|\d+ plans end soon))?\s*$/;
/** First weeks' columns, in order (first-weeks.ts, first-weeks.models.ts). */
const FIRST_WEEKS_COLUMNS = [
  'Week',
  'Joined',
  'Trained in week 1',
  'Trained on 2 days in week 1',
  'Trained in week 2',
  'Trained in each of weeks 1 to 4',
  'Asked for a plan',
  'Paid',
];
/** The house's settings as T24a leaves them (DemoWorkspaceCast.HouseSettingsFilled), as the House page shows them. */
const SETTINGS: readonly (readonly [string, string])[] = [
  ['MinimumSignUpAge', '18'],
  ['WhishNumber', 'Empty'],
  ['MaxPlaces', 'Empty'],
  ['RoutinesOnFree', '3'],
  ['OwnExercisesPerTrainee', '7'],
  ['ContactWhatsApp', '+96170000000'],
  ['ContactWhatsAppHours', 'Every day, 9:00 to 21:00'],
  ['CoachCardName', 'Joelle'],
  ['CoachCardLineOne', 'Writes every TB Gym program, from the first session to the barbell.'],
  ['CoachCardLineTwo', 'Coaches the people on Max one to one.'],
];

/** A name or number inside a pattern, as typed. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The browser's own line for a status the API answered is not a page error. */
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));

/** A row of Clients by its person's name. */
const clientRow = (page: Page, name: string) =>
  page.locator('li.client-row').filter({ has: page.getByRole('link', { name, exact: true }) });

/** A Needs you row by its heading. */
const needRow = (page: Page, heading: string) =>
  page.locator('li.need').filter({ has: page.locator('.need-heading', { hasText: heading }) });

/**
 * A fresh context of `size` signed in as `email`, closed after `work`, with the page's console quiet throughout.
 * journey-support's `newContext` takes its two sizes only, so the staff's 390 × 844 is made here the same way.
 */
async function signedIn<T>(
  browser: Browser,
  size: typeof LAPTOP | typeof STAFF_PHONE,
  email: string,
  work: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext({
    ...size,
    baseURL: LIVE_URL,
    locale: 'en-US',
    timezoneId: 'Asia/Beirut',
    reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    const errors = watchConsoleErrors(page);
    await signIn(page, email);
    const result = await work(page);
    expect(realErrors(errors), `the console stayed quiet for ${email}`).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}

/** The staff's Today once drawn, greeting the person signed in. */
async function staffToday(page: Page, firstName: string): Promise<void> {
  await expect(page.locator('#coach-today-heading')).toContainText(firstName, { timeout: 30_000 });
  await expect(page.locator('#needs-heading')).toContainText('Needs you');
}

/** Opens a client's page from Clients by the name's link, and answers its address. */
async function openClient(page: Page, name: string): Promise<string> {
  await clientRow(page, name).getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible({
    timeout: 30_000,
  });
  return new URL(page.url()).pathname;
}

test('the house’s Owner at 1440 × 900 reads Today: money asks lead Needs you with Joe’s money said sent, the trainees by tier, and Book plan opens its sheet without booking (CX02a2, CX02b1, T15b)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await signedIn(browser, LAPTOP, ACCOUNTS.houseOwner, async (owner) => {
    await staffToday(owner, 'Nadim');

    // Joe's ask (T24a: asked yesterday 18:00, the money said sent at 19:15): its words and its Book plan.
    const joe = needRow(owner, `${JOE} says they’ve paid`);
    await expect(joe).toHaveCount(1);
    await expect(joe).toHaveAttribute('data-kind', 'PlanAskMoneySent');
    await expect(joe.locator('.need-detail')).toHaveText(
      /^\s*Said .+ · asked (yesterday|\d+ days ago)\s*$/,
    );
    await expect(joe.locator('.tag')).toHaveText('Payment');
    const book = joe.getByRole('link', { name: `Book plan for ${JOE}`, exact: true });
    await expect(book).toHaveAttribute('href', /^\/clients\/[0-9a-f-]+\/service\?ask=[0-9a-f-]+$/);
    const joePath = /^(\/clients\/[0-9a-f-]+)\/service/.exec(
      (await book.getAttribute('href')) ?? '',
    )?.[1];
    expect(joePath, 'Joe’s page').toBeDefined();

    // Coach attention v10: money said sent ranks first, so only money asks stand above Joe's.
    const order = await owner.locator('li.need').evaluateAll((rows) =>
      rows.map((row) => ({
        kind: row.getAttribute('data-kind'),
        heading: row.querySelector('.need-heading')?.textContent?.trim() ?? '',
      })),
    );
    const at = order.findIndex((row) => row.heading === `${JOE} says they’ve paid`);
    expect(at).toBeGreaterThanOrEqual(0);
    expect(order.slice(0, at + 1).every((row) => row.kind === 'PlanAskMoneySent')).toBe(true);

    // Every house sign-up has a coach (HouseJoin), so nobody waits for one.
    await expect(owner.locator('#waiting-heading')).toHaveCount(0);
    // This month's panel counts the trainees by tier (D15, T15).
    await expect(owner.locator('section.month [data-trainees]')).toHaveText(TRAINEES_LINE);
    await expect(
      owner.locator('section.month').getByRole('link', { name: 'See this month and last' }),
    ).toHaveAttribute('href', '/month');
    await checkPage(owner, 'j6-01-owner-today');

    // Book plan opens the booking sheet at Joe's ask (CX02b1 item 6); Not now closes it and nothing is booked.
    const booked: string[] = [];
    owner.on('request', (request) => {
      if (request.method() === 'POST' && /\/book$/.test(new URL(request.url()).pathname)) {
        booked.push(request.url());
      }
    });
    await book.click();
    const sheet = owner.getByRole('dialog', { name: 'Book the plan' });
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(owner).toHaveURL(new RegExp(`${literal(joePath!)}/service$`));
    await expect(sheet.locator('.plan-line')).toHaveText('Pro, 5 weeks');
    await expect(sheet.locator('.sent')).toHaveText(
      new RegExp(
        `^\\s*Joe says they sent it from ${literal(JOE)}, ${literal(JOE_WHISH)} on .+\\.\\s*$`,
      ),
    );
    // The exact price in the plan's currency, as the receipt rule takes it (SUB-020).
    await expect(sheet.getByLabel('Amount received')).toHaveValue('10');
    await expect(sheet.locator('.unit')).toHaveText('USD');
    await checkPage(owner, 'j6-02-owner-book-sheet');
    await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(sheet).toBeHidden();

    // The ask is still open on Joe's Service & access, with where the money came from.
    const ask = owner.locator('[aria-labelledby="asks-title"] li.ask').filter({
      has: owner.locator('[data-sent]'),
    });
    await expect(ask.locator('[data-sent]')).toHaveText(
      new RegExp(`^\\s*Sent from ${literal(JOE)}, ${literal(JOE_WHISH)} on .+\\.\\s*$`),
    );
    await checkPage(owner, 'j6-03-owner-joe-service');
    expect(booked, 'Not now books nothing').toEqual([]);
  });
});

test('the Owner’s Clients at 1440 × 900: the trainees counted apart, the Tier chip with the tiers held, and each trainee’s business side only (T15b, CX14e, CLI-013)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await signedIn(browser, LAPTOP, ACCOUNTS.houseOwner, async (owner) => {
    await staffToday(owner, 'Nadim');
    await owner.getByRole('link', { name: 'Find a client' }).click();
    await expect(owner).toHaveURL(/\/clients$/);
    await expect(owner.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
    await expect(owner.locator('.lede')).toHaveText(CLIENTS_LEDE);
    // Current and former clients are the owner's two lists.
    await expect(owner.getByRole('navigation', { name: 'Client lists' })).toBeVisible();

    // Fadi, on Free, whom Joelle coaches: the Owner reads the business side alone (CLI-013).
    const fadi = clientRow(owner, FADI);
    await expect(fadi.locator('app-status-pill[data-tier]')).toHaveText('Free');
    await expect(fadi.locator('.coach')).toHaveText('Trains on their own');
    // A count, not the starter's line (CX14e): the starter is the private side.
    await expect(fadi.locator('.week-value')).toHaveText('No workouts');
    await expect(fadi.locator('.week .tb-visually-hidden')).toHaveText(
      'No workouts done in the last 7 days',
    );
    await expect(fadi.locator('.goal')).toHaveCount(0);
    await expect(fadi.locator('.fact.activity')).toHaveCount(0);

    // Mira, on Max: coached by Joelle, so the row names her.
    const mira = clientRow(owner, MIRA);
    await expect(mira.locator('app-status-pill[data-tier]')).toHaveText('Max');
    await expect(mira.locator('.coach')).toHaveText(`Coached by ${COACH}`);
    await expect(mira.locator('.fact.activity')).toHaveCount(0);

    // Sami, on Pro in Strength Base 1: the program's week as done of planned (client-profile.models.ts), no starter.
    const sami = clientRow(owner, SAMI);
    await expect(sami.locator('app-status-pill[data-tier]')).toHaveText('Pro');
    await expect(sami.locator('.coach')).toHaveText('Trains on their own');
    await expect(sami.locator('.week-value')).toHaveText(/^\s*\d+ of \d+\s*$/);
    await expect(sami.locator('.week-value.is-starter')).toHaveCount(0);
    await checkPage(owner, 'j6-04-owner-clients');

    // The Tier chip (T15b): Everyone, then the tiers these rows hold; the house invited no client of its own.
    await owner.getByRole('button', { name: 'Tier', exact: true }).click();
    await expect(owner.locator('.item-title')).toHaveText(['Everyone', 'Free', 'Pro', 'Max']);
    await checkPage(owner, 'j6-05-owner-tier-menu');
    await owner.getByRole('button', { name: 'Pro', exact: true }).click();
    await expect(owner).toHaveURL(/\/clients\?tier=proplus$/);
    await expect(owner.getByRole('button', { name: 'Tier: Pro', exact: true })).toBeVisible();
    await expect(sami).toBeVisible();
    await expect(fadi).toHaveCount(0);
    await expect(mira).toHaveCount(0);
    const tiers = await owner.locator('li.client-row app-status-pill[data-tier]').allTextContents();
    expect(new Set(tiers.map((tier) => tier.trim()))).toEqual(new Set(['Pro']));
    await expect(owner.locator('.lede')).toHaveText(CLIENTS_LEDE);
    await checkPage(owner, 'j6-06-owner-clients-pro');

    // Everyone again: the address forgets the tier.
    await owner.getByRole('button', { name: 'Tier: Pro', exact: true }).click();
    await owner.getByRole('button', { name: 'Everyone', exact: true }).click();
    await expect(owner).toHaveURL(/\/clients$/);
    await expect(fadi).toBeVisible();
  });
});

test('the Owner on a trainee’s page at 1440 × 900: Fadi’s plan and this week’s workouts, Training closed in his coach’s words, and Mira’s coach named (CX14e, T15b, CLI-013)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await signedIn(browser, LAPTOP, ACCOUNTS.houseOwner, async (owner) => {
    await staffToday(owner, 'Nadim');
    await owner.getByRole('link', { name: 'Find a client' }).click();
    const fadiPath = await openClient(owner, FADI);
    const header = owner.locator('.identity-card');

    // Free names no end, and the Owner's line counts this house week's workouts (CX14e: the business side).
    await expect(header.locator('.plan-row app-status-pill')).toHaveText('Free');
    await expect(header.locator('.plan-row .plan-line')).toHaveText([
      'Free · no end date',
      'Trains on their own · No workouts this week',
    ]);
    await expect(header.locator('[data-trainee-week]')).toHaveCount(0);
    await expect(header.locator('.goal')).toHaveCount(0);
    await expect(header.locator('[data-no-messages]')).toHaveText('Free and Pro have no Messages.');
    // The Owner coaches nobody here: the business side's two sections alone (N9d1a).
    await expect(
      owner.getByRole('navigation', { name: 'Client sections' }).getByRole('link'),
    ).toHaveText(['Overview', 'Service & access']);
    await checkPage(owner, 'j6-07-owner-fadi');

    // Training typed in the address: closed, in the named coach's words (T15).
    await owner.goto(`${fadiPath}/training`);
    const why = owner.locator('section.why');
    await expect(owner.locator('#closed-section-title')).toHaveText('Fadi trains on their own');
    await expect(why.locator('p')).toHaveText(
      `${COACH} sees what Fadi logs and books their plans. As the owner you see Fadi’s plan and payments.`,
    );
    await checkPage(owner, 'j6-08-owner-fadi-training-closed');
    await why.getByRole('link', { name: 'Service & access' }).click();
    await expect(owner).toHaveURL(new RegExp(`${literal(fadiPath)}/service$`));
    await expect(owner.locator('#plan-title')).toHaveText('Free');
    await checkPage(owner, 'j6-09-owner-fadi-service');

    // Mira on Max: the plan, her coach named, and her messages go through Joelle.
    await owner
      .getByRole('navigation', { name: 'Breadcrumb' })
      .getByRole('link', { name: 'Clients' })
      .click();
    const miraPath = await openClient(owner, MIRA);
    await expect(header.locator('.plan-row .plan-line')).toHaveText([
      /^\s*Max · 5 weeks · until .+$/,
      `Coached by ${COACH}`,
    ]);
    await expect(header.locator('.messaging-note')).toHaveText(`Messages go through ${COACH}.`);
    await checkPage(owner, 'j6-10-owner-mira');
    await owner.goto(`${miraPath}/nutrition`);
    await expect(owner.locator('#closed-section-title')).toHaveText(`${COACH} coaches Mira`);
    await expect(why.locator('p')).toHaveText(
      'As the owner you see Mira’s plan, payments and sessions. Their training, nutrition, check-ins and progress open only to their coach.',
    );
    await checkPage(owner, 'j6-11-owner-mira-nutrition-closed');
  });
});

test('the Owner’s This month and First weeks at 1440 × 900: the house’s twelve weeks, counted where five or more joined and quiet where fewer did (CX23b)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await signedIn(browser, LAPTOP, ACCOUNTS.houseOwner, async (owner) => {
    await staffToday(owner, 'Nadim');
    await owner.getByRole('link', { name: 'See this month and last' }).click();
    await expect(owner).toHaveURL(/\/month$/);
    await expect(owner.getByRole('heading', { level: 1, name: 'This month' })).toBeVisible();
    await expect(owner).toHaveTitle('This month | TB Gym');
    await expect(owner.locator('#numbers-heading')).toHaveText('Your coaching space');
    await expect(owner.locator('[data-trainees]')).toHaveText(TRAINEES_LINE);
    const link = owner.locator('[data-first-weeks]').getByRole('link', {
      name: 'New trainees, week by week',
    });
    await expect(link).toHaveAttribute('href', '/month/first-weeks');
    await checkPage(owner, 'j6-12-owner-month');

    await link.click();
    await expect(owner).toHaveURL(/\/month\/first-weeks$/);
    await expect(owner).toHaveTitle('First weeks | TB Gym');
    await expect(owner.getByRole('heading', { level: 1, name: 'First weeks' })).toBeVisible();
    await expect(owner.locator('.lede')).toHaveText(
      'The people who joined TB Gym each week, and what they did in their first four weeks. Counts only, on TB Gym’s calendar.',
    );
    const table = owner.locator('table.week-table');
    await expect(table.locator('thead th')).toHaveText(FIRST_WEEKS_COLUMNS);
    // The house's last twelve weeks, this one included (TraineeFirstWeeksContracts).
    await expect(table.locator('tbody tr')).toHaveCount(12);
    await expect(table.locator('tbody th.week').first()).toHaveText(/^\s*Week of .+$/);
    // T24a: three weeks ago six joined (counted); one and two weeks ago two each (fewer than 5, no counts).
    const counted = table.locator('tbody tr[data-kind="counted"]');
    await expect(counted.first()).toBeVisible();
    for (const row of await counted.all()) {
      await expect(row.locator('td[data-measure]')).toHaveCount(6);
    }
    const fewer = table.locator('tbody tr[data-kind="fewer"]');
    await expect(fewer.first()).toBeVisible();
    await expect(fewer.first().locator('td.across')).toHaveText('Fewer than 5 joined');
    await expect(fewer.first().locator('td[data-measure]')).toHaveCount(0);
    await checkPage(owner, 'j6-13-owner-first-weeks');

    await owner.getByRole('link', { name: 'This month', exact: true }).click();
    await expect(owner).toHaveURL(/\/month$/);
  });
});

test('the House page as the platform admin at 1440 × 900 reads the house as T24a leaves it: the week full, no document asked for, the Whish number and Max’s places empty (N9c2, CX02b1)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await asPlatformAdmin(browser, async (admin) => {
    const errors = watchConsoleErrors(admin);
    // The figures the page is checked against, as the House page reads them.
    const house = await houseView(admin);
    const perWeek = house.settings.find((item) => item.setting === 'SignUpsPerWeek')?.value;
    const taken = house.signUp?.signUpsThisWeek;
    expect(perWeek, 'sign-ups a week is filled').toBeTruthy();
    expect(
      Number(taken),
      'the week is full, as T24a and every journey leave it',
    ).toBeGreaterThanOrEqual(Number(perWeek));

    await admin.goto('/admin/house');
    await expect(admin.getByRole('heading', { level: 1, name: 'House' })).toBeVisible();
    await expect(
      admin.locator('[data-house]').getByRole('link', { name: 'TB Gym coaching space' }),
    ).toHaveAttribute('href', /^\/admin\/billing\/[0-9a-f-]+$/);
    const signUp = admin.locator('[data-sign-up]');
    await expect(signUp.locator('.panel-head app-status-pill')).toHaveText('Full this week');
    await expect(admin.locator('[data-sign-up-line]')).toHaveText(
      'This week’s places are taken. Sign-up opens again on Monday.',
    );
    const tile = (label: string) =>
      signUp
        .locator('app-stat-tile')
        .filter({ has: admin.locator('.label', { hasText: new RegExp(`^${label}$`) }) });
    await expect(tile('Places taken').locator('.value')).toHaveText(String(taken));
    await expect(tile('Places taken').locator('.context')).toHaveText(`of ${perWeek} this week`);
    // T24a leaves Tala confirmed into a full week. The Worker lets a waiting sign-up in whenever a journey's
    // newTrainee opens room, so how many wait now is recorded, not asserted.
    const waiting = tile('Waiting');
    await expect(waiting.locator('.value')).toHaveText(/^\s*\d+\s*$/);
    await expect(waiting.locator('.context')).toHaveText(
      'Email not confirmed yet, or confirmed into a full week',
    );
    test.info().annotations.push({
      type: 'House page: waiting',
      description: (await waiting.locator('.value').textContent())?.trim() ?? '',
    });
    await expect(admin.locator('[data-documents]')).toHaveText(
      'No document is published for people who sign up, so they are asked for none.',
    );
    await expect(admin.locator('li[data-setting="SignUpsPerWeek"] [data-value]')).toHaveText(
      String(perWeek),
    );
    for (const [setting, shown] of SETTINGS) {
      await expect(admin.locator(`li[data-setting="${setting}"] [data-value]`), setting).toHaveText(
        shown,
      );
    }
    await checkPage(admin, 'j6-14-admin-house');
    expect(realErrors(errors)).toEqual([]);
  });
});

test('the house’s Coach at 1440 × 900: Today with the money asks, her trainees’ starter lines on Clients and a trainee’s page, This month with no First weeks, and First weeks sending her to Today (CX14e, CX23b, CLI-013)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await signedIn(browser, LAPTOP, ACCOUNTS.houseCoach, async (coach) => {
    await staffToday(coach, 'Joelle');
    // Any staff member acts on a money ask (Coach attention v10).
    await expect(needRow(coach, `${JOE} says they’ve paid`)).toHaveCount(1);
    // The clients waiting for a coach are the owner's alone (N9d2).
    await expect(coach.locator('#waiting-heading')).toHaveCount(0);
    await expect(coach.locator('section.month [data-trainees]')).toHaveText(TRAINEES_LINE);
    await checkPage(coach, 'j6-15-coach-today');

    await coach.getByRole('link', { name: 'Find a client' }).click();
    await expect(coach).toHaveURL(/\/clients$/);
    await expect(coach.locator('.lede')).toHaveText(CLIENTS_LEDE);
    await expect(coach.getByRole('navigation', { name: 'Client lists' })).toHaveCount(0);
    await expect(coach.getByRole('button', { name: 'Tier', exact: true })).toBeVisible();
    // Her own trainee: his age, the starter's whole count (CX14e), and his last activity.
    const fadi = clientRow(coach, FADI);
    await expect(fadi.locator('.age')).toHaveText('Age 31');
    await expect(fadi.locator('.coach')).toHaveText('Trains on their own');
    await expect(fadi.locator('.week-value')).toHaveText(FADI_STARTER);
    await expect(fadi.locator('.week .tb-visually-hidden')).toHaveText(
      'Full Body Starter: 0 of 8 sessions done',
    );
    await expect(fadi.locator('.fact.activity')).toHaveCount(1);
    // Mira is hers: no "Coached by" on her own client's row.
    const mira = clientRow(coach, MIRA);
    await expect(mira.locator('app-status-pill[data-tier]')).toHaveText('Max');
    await expect(mira.locator('.coach')).toHaveCount(0);
    await checkPage(coach, 'j6-16-coach-clients');

    await openClient(coach, FADI);
    const header = coach.locator('.identity-card');
    await expect(header.locator('.plan-row .plan-line')).toHaveText([
      'Free · no end date',
      FADI_STARTER,
    ]);
    await expect(header.locator('[data-trainee-week]')).toHaveText(FADI_STARTER);
    await expect(header.locator('[data-no-messages]')).toHaveText('Free and Pro have no Messages.');
    await expect(
      coach.getByRole('navigation', { name: 'Client sections' }).getByRole('link'),
    ).toHaveText([
      'Overview',
      'Training',
      'Nutrition',
      'Check-ins',
      'Progress',
      'Service & access',
    ]);
    await checkPage(coach, 'j6-17-coach-fadi');

    // This month is hers too, her own numbers, with no First weeks (CX23b, L34).
    await coach.goto('/');
    await staffToday(coach, 'Joelle');
    await coach.getByRole('link', { name: 'See this month and last' }).click();
    await expect(coach).toHaveURL(/\/month$/);
    await expect(coach.locator('#numbers-heading')).toHaveText('Your numbers');
    await expect(coach.locator('[data-first-weeks]')).toHaveCount(0);
    await checkPage(coach, 'j6-18-coach-month');

    // First weeks typed in the address: the Owner's alone, so the Coach lands on Today.
    await coach.goto('/month/first-weeks');
    await coach.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await staffToday(coach, 'Joelle');
    await expect(coach.locator('table.week-table')).toHaveCount(0);
    await checkPage(coach, 'j6-19-coach-first-weeks-to-today');
  });
});

test('the staff at 390 × 844: the Owner’s Today, Clients and First weeks as cards, and the Coach’s Today, Clients and a trainee’s page', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await signedIn(browser, STAFF_PHONE, ACCOUNTS.houseOwner, async (owner) => {
    await staffToday(owner, 'Nadim');
    await expect(needRow(owner, `${JOE} says they’ve paid`)).toHaveCount(1);
    // On a phone the feed sits folded under Needs you (critique B4b).
    await expect(owner.locator('app-disclosure.feed-fold summary .label')).toHaveText(
      'What your clients did',
    );
    await checkPage(owner, 'j6-20-owner-today-390');

    await owner.getByRole('link', { name: 'Find a client' }).click();
    await expect(owner).toHaveURL(/\/clients$/);
    await expect(clientRow(owner, FADI).locator('app-status-pill[data-tier]')).toHaveText('Free');
    await expect(owner.getByRole('button', { name: 'Tier', exact: true })).toBeVisible();
    await checkPage(owner, 'j6-21-owner-clients-390');

    await owner.goto('/month/first-weeks');
    await expect(owner.getByRole('heading', { level: 1, name: 'First weeks' })).toBeVisible();
    await expect(owner.locator('table.week-table tbody tr')).toHaveCount(12);
    await checkPage(owner, 'j6-22-owner-first-weeks-390');
  });

  await signedIn(browser, STAFF_PHONE, ACCOUNTS.houseCoach, async (coach) => {
    await staffToday(coach, 'Joelle');
    await checkPage(coach, 'j6-23-coach-today-390');

    await coach.getByRole('link', { name: 'Find a client' }).click();
    await expect(coach).toHaveURL(/\/clients$/);
    await expect(clientRow(coach, FADI).locator('.week-value')).toHaveText(FADI_STARTER);
    await checkPage(coach, 'j6-24-coach-clients-390');

    await openClient(coach, FADI);
    await expect(coach.locator('[data-trainee-week]')).toHaveText(FADI_STARTER);
    await checkPage(coach, 'j6-25-coach-fadi-390');
  });
});

test('at 200% text at 390 × 844, the Owner’s Today, Clients, a trainee’s page, This month and First weeks stay on the screen', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await signedIn(browser, STAFF_PHONE, ACCOUNTS.houseOwner, async (owner) => {
    await staffToday(owner, 'Nadim');
    await biggerText(owner);

    await owner.goto('/');
    await staffToday(owner, 'Nadim');
    await checkPage(owner, 'j6-26-owner-today-200');

    await owner.goto('/clients');
    await expect(owner.getByRole('heading', { level: 1, name: 'Clients' })).toBeVisible();
    await expect(owner.getByRole('button', { name: 'Tier', exact: true })).toBeVisible();
    await checkPage(owner, 'j6-27-owner-clients-200');

    await openClient(owner, FADI);
    await expect(owner.locator('.identity-card .plan-row .plan-line')).toHaveText([
      'Free · no end date',
      'Trains on their own · No workouts this week',
    ]);
    await checkPage(owner, 'j6-28-owner-fadi-200');

    await owner.goto('/month');
    await expect(owner.getByRole('heading', { level: 1, name: 'This month' })).toBeVisible();
    await expect(owner.locator('[data-trainees]')).toHaveText(TRAINEES_LINE);
    // Listed in section 3 (T24b2, This month at 200% text): a count's label and its last month's note are wider
    // than their column; the screen is every space's owner's, so it is listed, not changed here.
    await checkPage(owner, 'j6-29-owner-month-200', { knownCut: '.part-label, .part-note' });

    await owner.goto('/month/first-weeks');
    await expect(owner.locator('table.week-table tbody tr')).toHaveCount(12);
    await checkPage(owner, 'j6-30-owner-first-weeks-200');
  });
});

test('Atlas’s Maya at 390 × 844, a coach’s client, reads what she read before: no Programs or Food in her dock, Lea’s name and words, My plan, and TB Gym’s programs closed to her (CX16b1, CX02b2, CX03b2, CX17b1)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await signedIn(browser, STAFF_PHONE, ACCOUNTS.maya, async (maya) => {
    await expect(maya.getByRole('heading', { level: 1, name: 'Today, Maya.' })).toBeVisible({
      timeout: 30_000,
    });

    // Her dock is a coach's client's: Training, Nutrition, the plate, Progress, Messages; no Programs, no Food.
    const dock = maya.locator('app-client-tabs nav.client-tabs');
    await expect(dock.locator('a')).toHaveCount(5);
    // The plate leads to Today, or to her workout of today once Today's read has drawn it (the demo gives her one).
    await expect(dock.locator('a').nth(2)).toHaveAttribute(
      'href',
      /^\/(training\/today\?sessionId=[\w-]+)?$/,
    );
    const places = await dock
      .locator('a')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect([...places.slice(0, 2), ...places.slice(3)]).toEqual([
      '/training/program',
      '/nutrition/today',
      '/progress/dashboard',
      '/messages',
    ]);

    // Her coach stands beside the heading, and the latest from her is Lea's, in Lea's name (CX03b2: no chip only in
    // the house). Read only: the card is not opened, so nothing is marked read.
    // The avatar's initials (LK) stand inside the same box, before the words.
    await expect(maya.locator('.today-coach')).toHaveText(/^\s*LK\s*Coached by\s*Lea Khoury\s*$/);
    await expect(maya.locator('.today-me-word')).toHaveCount(0);
    await expect(maya.locator('.today-week--bar')).toHaveCount(0);
    const latest = maya.locator('app-today-coach-message');
    await expect(latest.locator('.coach-name')).toHaveText('Lea Khoury');
    await expect(latest.locator('.coach-meta')).toHaveText(/^\s*Your coach\s*·\s*\S[\s\S]*$/);
    await checkPage(maya, 'j6-31-maya-today');

    // Me: her coach to write to, My plan (not Membership), and no TB Gym WhatsApp.
    await maya.locator('a.today-me').click();
    await expect(maya).toHaveURL(/\/me$/);
    const coachCard = maya.locator('section.hero a.coach');
    await expect(coachCard).toHaveAttribute('href', '/messages');
    await expect(coachCard).toContainText('Your coach');
    await expect(coachCard).toContainText('Lea Khoury');
    await expect(maya.locator('[data-self-directed]')).toHaveCount(0);
    await expect(maya.locator('[data-whatsapp-item]')).toHaveCount(0);
    const account = maya.getByRole('region', { name: 'Account', exact: true });
    await expect(account.getByText('Membership', { exact: true })).toHaveCount(0);
    await checkPage(maya, 'j6-32-maya-me');

    await account.getByRole('link', { name: /^My plan/ }).click();
    await expect(maya).toHaveURL(/\/plan$/);
    await expect(maya.getByRole('heading', { level: 1, name: 'My plan' })).toBeVisible();
    await expect(maya).toHaveTitle('My plan | TB Gym');
    await expect(maya.locator('.lede')).toHaveText('What’s in your plan and the dates it runs.');
    await expect(maya.locator('[data-plans-to-add], [data-free], [data-open-ask]')).toHaveCount(0);
    // Her coach's words: nothing on her plan speaks as TB Gym.
    await expect(maya.locator('main')).not.toContainText('TB Gym');
    await checkPage(maya, 'j6-33-maya-plan');

    // Food typed in: a coach's client's food is Nutrition (CX17b1).
    await maya.goto('/food');
    await maya.waitForURL((url) => url.pathname === '/nutrition/today', { timeout: 30_000 });
    await checkPage(maya, 'j6-34-maya-food-to-nutrition');

    // TB Gym's programs typed in: closed to a coach's client (the server answers 404, filtered as the browser's line).
    await maya.goto('/training/house-programs');
    const gone = maya.locator('[data-programs-gone]');
    await expect(gone.getByRole('heading', { name: 'Programs aren’t open here' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(gone.getByRole('link', { name: 'Back to Training' })).toHaveAttribute(
      'href',
      '/training/program',
    );
    await checkPage(maya, 'j6-35-maya-programs-gone');

    // At 200% text: Today and Me.
    await biggerText(maya);
    await maya.goto('/');
    await expect(maya.getByRole('heading', { level: 1, name: 'Today, Maya.' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(maya.locator('app-today-coach-message .coach-name')).toHaveText('Lea Khoury');
    await checkPage(maya, 'j6-36-maya-today-200');
    await maya.goto('/me');
    await expect(maya.locator('section.hero a.coach')).toContainText('Lea Khoury');
    await checkPage(maya, 'j6-37-maya-me-200');
  });
});
