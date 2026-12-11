import type { Browser, Page } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  asPlatformAdmin,
  biggerText,
  checkPage,
  houseSetting,
  LAPTOP,
  newContext,
  newTrainee,
  PHONE,
} from './journey-support';

/**
 * Journey 7's "a plan staff cancel mid-program, then bought again" (trainee fix plan T24b), walked live on T24a's
 * demo: a brand-new trainee at 360 × 800, the house's Owner at 1440 × 900, with the Worker delivering the notices.
 * A trainee's own Stop is CX20's (phase C) and not walked here.
 *
 * 1. The trainee gets Pro as journey 4 does: the platform admin fills the Whish number, the trainee asks and says
 *    the money is sent, and the Owner books it from Needs you with the exact USD 10 (CX02b1, CX02b2, SUB-020).
 * 2. Under Pro the trainee types their maxes, starts Strength Base 1 past the health self-check and finishes its
 *    first workout: mid-program, with a set logged (N9c4, CX15).
 * 3. The Owner cancels Pro from Service & access's Manage plan with a reason; Free is in front and Pro is history,
 *    its reason kept (SUB-006, COACH-20, TRN-034).
 * 4. The trainee reads it: Membership's Pro "Cancelled" in TB Gym's words with Free underneath, the notice "TB Gym
 *    cancelled your plan", Today without Strength Base 1, and the shelf asking for Pro again; the workout they
 *    finished stays theirs (CX02b, TRN-034, TRN-012).
 * 5. The trainee asks again and the Owner books again. The program is not resumed: the cancelled block holds no
 *    days, Today shows TB Gym’s Pro-on offer, and Strength Base 1 starts again from week 1 (TRN-034: Start closes the old
 *    block, kept as cancelled with its reason).
 * 6. Membership, the shelf and Today at 200% text.
 *
 * It spends one sign-up (newTrainee makes room for one and puts the week's figure back, so the week is full again as
 * T24a leaves it). It leaves that trainee with a cancelled Pro, a second Pro booked, two booked asks, two USD 10
 * receipts and Strength Base 1 started again, as journey 4 leaves its own trainee. It fills the Whish number, which
 * `afterAll` empties again whatever happened, so asks read closed as T24a leaves them. Joe's ask is never touched.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

/** T24a's sample Whish number (DemoWorkspaceCast.HouseWhishNumber), filled here and emptied again at the end. */
const WHISH = '+961 70 000 000';
/** The Whish account the trainee says the money came from: a sample of 6 to 20 digits. */
const TRAINEE_WHISH = '+961 71 345678';
/** Strength Base 1's four main lifts (DemoWorkspaceCast.House.cs) and the maxes typed for them, in kg, its unit. */
const MAXES: readonly (readonly [string, number])[] = [
  ['Back Squat', 60],
  ['Bench Press', 40],
  ['Deadlift', 80],
  ['Overhead Press', 30],
];
/** Why the Owner cancels: required, kept on the plan (SUB-006, TRN-013's audit reason). */
const REASON = 'Booked by mistake: the payment was for another trainee.';
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;
const CANCELLED_NOTE =
  'TB Gym cancelled this plan. You’re on Free, and everything you logged stays yours.';

type Trainee = Awaited<ReturnType<typeof newTrainee>>;

/** Handed from part to part (one worker, serial). */
let trainee: Trainee | undefined;
let person: { id: string; firstName: string; lastName: string } | undefined;
const askIds: string[] = [];
/** Set just before the admin saves the Whish number, so `afterAll` empties it whatever happened after. */
let whishFilled = false;
let errors: string[] = [];

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const fullName = () => `${person!.firstName} ${person!.lastName}`;
/** A name or number inside a pattern, as typed. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The browser's own line for a status the API answered is not a page error. */
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
/** A shelf card by its program's name, a level-2 heading outside "Start here.". */
const programCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });
const isStart = (url: string) =>
  /\/api\/training\/me\/house-programs\/[^/]+\/start$/.test(new URL(url).pathname);

function current(): Trainee {
  if (!trainee || !person)
    throw new Error('No trainee: the journey’s sign-up failed in beforeAll.');
  return trainee;
}

/** The page stayed quiet since the last look. */
function expectQuiet(): void {
  expect(realErrors(errors.splice(0))).toEqual([]);
}

/** The house's Owner on a laptop, closed after `work`, with the page's console quiet throughout. */
async function asOwner<T>(browser: Browser, work: (owner: Page) => Promise<T>): Promise<T> {
  const context = await newContext(browser, LAPTOP);
  try {
    const owner = await context.newPage();
    const ownerErrors = watchConsoleErrors(owner);
    await signIn(owner, ACCOUNTS.houseOwner);
    await expect(owner.locator('#needs-heading')).toContainText('Needs you', { timeout: 30_000 });
    const result = await work(owner);
    expect(realErrors(ownerErrors)).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}

/**
 * On Membership: Ask for 5 weeks of Pro, then "I've paid" with the Whish account the money came from, as journey 4
 * walks it with every word checked. Answers the ask's id.
 */
async function askForPro(page: Page, tenantId: string, still: string): Promise<string> {
  const add = page.getByRole('region', { name: 'Plans you can add' });
  const pro = add.getByRole('article', { name: 'Pro', exact: true });
  await pro.getByRole('button', { name: 'Ask for 5 weeks, Pro', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Ask for Pro', exact: true });
  await expect(confirm.locator('[data-ask-choice]')).toHaveText('5 weeks · USD 10');
  const [asked] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/api/house-plans/me/asks'),
    ),
    confirm.getByRole('button', { name: 'Ask for it' }).click(),
  ]);
  expect([200, 201]).toContain(asked.status());
  await expect(confirm).toHaveCount(0);

  const card = page.locator('[data-open-ask]');
  await expect(card.getByText('Waiting for your payment', { exact: true })).toBeVisible();
  const asks = await api<{ asks: { id: string; outcome: unknown }[] }>(
    page,
    'GET',
    '/api/house-plans/me',
    { tenantId },
  );
  const askId = asks.body.asks.find((ask) => ask.outcome === null)?.id;
  expect(askId, 'the open ask').toBeDefined();

  await card.getByRole('button', { name: 'I’ve paid' }).click();
  const paid = page.getByRole('dialog', { name: 'I’ve paid' });
  await paid.getByLabel('Name on your Whish account').fill(fullName());
  await paid.getByLabel('Your Whish number').fill(TRAINEE_WHISH);
  await checkPage(page, still);
  const [sent] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith(`/api/house-plans/me/asks/${askId}/money-sent`),
    ),
    paid.getByRole('button', { name: 'Send', exact: true }).click(),
  ]);
  expect(sent.status()).toBe(200);
  await expect(paid).toHaveCount(0);
  await expect(card.getByText('Money sent', { exact: true })).toBeVisible();
  return askId!;
}

/** The Owner books the ask from its Needs you row with the exact USD 10, as journey 4 does. */
async function bookAsOwner(browser: Browser, askId: string, still: string): Promise<void> {
  await asOwner(browser, async (owner) => {
    const row = owner.locator(`li.need[data-key="PlanAskMoneySent:${person!.id}"]`);
    await expect(row.locator('.need-heading')).toHaveText(`${fullName()} says they’ve paid`);
    const book = row.getByRole('link', { name: `Book plan for ${fullName()}`, exact: true });
    await expect(book).toHaveAttribute('href', `/clients/${person!.id}/service?ask=${askId}`);
    await book.click();
    const sheet = owner.getByRole('dialog', { name: 'Book the plan' });
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(sheet.locator('.plan-line')).toHaveText('Pro, 5 weeks');
    await expect(sheet.locator('.sent')).toHaveText(
      new RegExp(
        `^\\s*${literal(person!.firstName)} says they sent it from ${literal(fullName())}, ${literal(TRAINEE_WHISH)} on .+\\.\\s*$`,
      ),
    );
    await expect(sheet.getByLabel('Amount received')).toHaveValue('10');
    await expect(sheet.locator('.unit')).toHaveText('USD');
    await checkPage(owner, still);
    const [booked] = await Promise.all([
      owner.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith(`/house-plan-asks/${askId}/book`),
      ),
      sheet.getByRole('button', { name: 'Book plan', exact: true }).click(),
    ]);
    expect(booked.status()).toBe(200);
    expect(booked.request().postDataJSON()).toMatchObject({ amount: 10, currencyCode: 'USD' });
    await expect(sheet).toBeHidden();
    await expect(owner.locator('.page-notice')).toHaveText(
      'The plan is booked and its payment recorded.',
    );
    await expect(
      owner.locator(`[aria-labelledby="asks-title"] li[data-ask="${askId}"] app-status-pill`),
    ).toHaveText('Booked');
  });
}

/**
 * Strength Base 1's Start on the shelf: the start sheet (CX20b1), with the maxes typed in it when `typeMaxes` says so,
 * then the health self-check when this phone has not answered it yet (CX15: only the date stays on the phone, so a
 * second Start on the same phone is not asked again).
 */
async function startStrengthBase1(page: Page, still: string, typeMaxes = false): Promise<void> {
  const base1 = programCard(page, 'Strength Base 1');
  await base1.getByRole('button', { name: 'Start Strength Base 1' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start Strength Base 1' });
  await expect(sheet.locator('[data-last-start-line]')).toHaveText(
    /^\s*Start today(, or any day until .+: all 4 weeks then fit|: it is the last day all 4 weeks fit) inside your Pro\.\s*$/,
  );
  if (typeMaxes) {
    for (const [lift, kilograms] of MAXES) {
      await sheet.getByLabel(lift, { exact: true }).fill(String(kilograms));
    }
  }
  await checkPage(page, still);
  const started = page.waitForResponse(
    (response) => response.request().method() === 'POST' && isStart(response.url()),
  );
  await sheet.getByRole('button', { name: 'Start today' }).click();
  const health = page.getByRole('dialog', { name: 'Before you start' });
  await expect
    .poll(async () => (await health.isVisible()) || /\/training\/program$/.test(page.url()), {
      timeout: 30_000,
    })
    .toBe(true);
  if (await health.isVisible()) {
    for (let index = 0; index < 3; index++) {
      await health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
    }
    await health.getByRole('button', { name: 'Continue' }).click();
  }
  expect((await started).status()).toBe(200);
  await expect(page).toHaveURL(/\/training\/program$/);
  await expect(
    page.getByText('Strength Base 1 started. Its sessions are on Today and Training.'),
  ).toBeVisible();
  // Week 1's first day is today: Day A.
  await expect(page.locator('section.hero .hero-today')).toHaveText(/^\s*Today:\s*Day A\s*$/);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  trainee = await newTrainee(browser, { firstName: 'Celine' });
  errors = watchConsoleErrors(trainee.page);
  const own = await api<{ id: string; firstName: string; lastName: string }>(
    trainee.page,
    'GET',
    '/api/client-profile/me',
    { tenantId: trainee.tenantId },
  );
  expect(own.status, JSON.stringify(own.body)).toBe(200);
  person = { id: own.body.id, firstName: own.body.firstName, lastName: own.body.lastName };
});

test.afterAll(async ({ browser }) => {
  try {
    // As T24a leaves it: empty, so asks for a paid plan read closed and prices "paying opens soon".
    if (whishFilled) {
      await asPlatformAdmin(browser, (admin) => houseSetting(admin, 'WhishNumber', null));
    }
  } finally {
    await trainee?.context.close();
  }
});

test('a new trainee gets Pro as journey 4 does: the Whish number filled, the ask and I’ve paid, and the Owner books it with the exact USD 10 (CX02b1, CX02b2, SUB-020)', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const { page, tenantId } = current();

  // Setup only: journey 4 walks the House page's sheet; here the platform admin's own request fills it.
  whishFilled = true;
  await asPlatformAdmin(browser, (admin) => houseSetting(admin, 'WhishNumber', WHISH));

  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  await programCard(page, 'Strength Base 1')
    .getByRole('link', { name: 'Get Pro, to start Strength Base 1', exact: true })
    .click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();
  askIds.push(await askForPro(page, tenantId, 'j7-41-first-paid-sheet'));
  await checkPage(page, 'j7-42-first-money-sent');

  await bookAsOwner(browser, askIds[0]!, 'j7-43-owner-book-first');

  // The Worker delivers "TB Gym booked your plan" and Membership reads again (E10).
  await expect(page.locator('[data-open-ask]')).toHaveCount(0, { timeout: 180_000 });
  const plan = page.getByRole('region', { name: /^Pro 5 weeks · / });
  await expect(plan.locator('app-status-pill')).toHaveText(/^\s*Active · \d+ days left\s*$/);
  await expect(plan.getByRole('link', { name: 'Choose a program' })).toBeVisible();
  await checkPage(page, 'j7-44-membership-pro');
  expectQuiet();
});

test('under Pro the trainee types their maxes in the start sheet, starts Strength Base 1 past the health self-check and finishes its first workout, mid-program (N9c4, CX15, CX20b1)', async () => {
  test.setTimeout(240_000);
  const { page } = current();

  await page
    .getByRole('region', { name: /^Pro 5 weeks · / })
    .getByRole('link', { name: 'Choose a program' })
    .click();
  await expect(page).toHaveURL(/\/training\/house-programs$/);
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /);
  // The maxes are typed in the start sheet, so Start stands while they are missing (CX20b1).
  await expect(
    programCard(page, 'Strength Base 1').getByRole('button', { name: 'Start Strength Base 1' }),
  ).toBeVisible();
  await checkPage(page, 'j7-45-programs-pro');

  await startStrengthBase1(page, 'j7-46-start-sheet', true);
  await checkPage(page, 'j7-47-training-started');

  // Its first workout: Start workout, one set logged, Finish.
  await page
    .locator('section.hero')
    .getByRole('link', { name: 'Start workout', exact: true })
    .click();
  await expect(page).toHaveURL(/\/training\/today\?sessionId=/);
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  const status = page.locator('.save-status');
  await expect(status).toHaveText('Workout started.');
  await expect(page.locator('.workout-exercise h2')).toHaveText('Back Squat');
  const firstSet = page.locator('.set-card').first();
  await firstSet.getByRole('button', { name: 'Log set' }).click();
  // A percentage of a kg max names kg, so "kg or lb?" is a guard only (CX01).
  const plates = page.getByRole('dialog', { name: 'kg or lb?' });
  await expect
    .poll(
      async () => (await plates.isVisible()) || SET_SAVED.test((await status.textContent()) ?? ''),
    )
    .toBe(true);
  if (await plates.isVisible()) {
    await plates.locator('button[data-unit="Kilogram"]').click();
  }
  await expect(status).toHaveText(SET_SAVED);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  await expect(page.getByRole('region', { name: 'Workout summary' })).toBeVisible({
    timeout: 30_000,
  });
  await checkPage(page, 'j7-48-first-workout-finished');

  // Today: week 1's Day A done; a program runs, so no Pro-on offer.
  await page.goto('/');
  await expect(page.locator('.today-state').first()).toHaveText(
    /^\s*Week 1 of 4 · Completed today\s*$/,
    { timeout: 30_000 },
  );
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Day A\s*$/);
  await expect(page.locator('[data-offer]')).toHaveCount(0);
  await checkPage(page, 'j7-49-today-day-a-done');
  expectQuiet();
});

test('the house’s Owner cancels Pro from Service & access with a reason: Free is in front, and Pro is history with its reason (SUB-006, COACH-20)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  current();

  await asOwner(browser, async (owner) => {
    // From Today to the trainee's page by taps; the search narrows a long list, the id picks this run's trainee.
    await owner.getByRole('link', { name: 'Find a client' }).click();
    await expect(owner).toHaveURL(/\/clients$/);
    await owner.getByLabel('Search clients').fill(fullName());
    const link = owner.locator(`a.name[href="/clients/${person!.id}"]`);
    const row = owner.locator('li.client-row').filter({ has: link });
    await expect(row.locator('app-status-pill[data-tier]')).toHaveText('Pro');
    await link.click();
    await expect(owner.getByRole('heading', { level: 1, name: fullName() })).toBeVisible({
      timeout: 30_000,
    });
    const header = owner.locator('.identity-card');
    await expect(header.locator('.plan-row app-status-pill')).toHaveText(
      /^\s*Active · \d+ days left\s*$/,
    );
    // The Owner's line counts this house week's workouts: the one just finished (CX14e).
    await expect(header.locator('.plan-row .plan-line')).toHaveText([
      /^\s*Pro · 5 weeks · until .+$/,
      'Trains on their own · 1 workout this week',
    ]);
    await owner
      .getByRole('navigation', { name: 'Client sections' })
      .getByRole('link', { name: 'Service & access' })
      .click();
    await expect(owner).toHaveURL(new RegExp(`/clients/${person!.id}/service$`));
    // Pro is in front while it runs, Free underneath (T15).
    await expect(owner.locator('#plan-title')).toHaveText('Pro');
    await checkPage(owner, 'j7-50-owner-service-pro');

    const menu = owner.locator('section.hero app-client-actions');
    await menu.getByRole('button', { name: 'Manage plan' }).click();
    const cancelItem = menu.locator('button.item').filter({
      has: owner.locator('.item-title', { hasText: /^Cancel plan$/ }),
    });
    await expect(cancelItem.locator('.item-hint')).toHaveText('Closes it from today');
    await cancelItem.click();

    const dialog = owner.getByRole('dialog', { name: 'Cancel plan' });
    await expect(
      dialog.getByText(`Cancel Pro? ${person!.firstName} loses what it includes from today.`),
    ).toBeVisible();
    await expect(
      dialog.getByText(
        'Payments stay on record. You can’t undo this; renew or start another plan instead.',
      ),
    ).toBeVisible();
    await dialog.getByLabel('Why are you cancelling it?').fill(REASON);
    await checkPage(owner, 'j7-51-owner-cancel-dialog');
    const [cancelled] = await Promise.all([
      owner.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /\/enrollments\/[^/]+\/cancel$/.test(new URL(response.url()).pathname),
      ),
      dialog.getByRole('button', { name: 'Cancel plan', exact: true }).click(),
    ]);
    expect(cancelled.status()).toBe(200);
    expect(cancelled.request().postDataJSON()).toMatchObject({ reason: REASON });
    await expect(dialog).toBeHidden();
    await expect(owner.locator('.page-notice')).toHaveText('Pro is cancelled.');

    // Free is in front now; Pro is history however its dates fall (client-service.models otherPlans).
    await expect(owner.locator('#plan-title')).toHaveText('Free');
    await expect(header.locator('.plan-row app-status-pill')).toHaveText('Free');
    await expect(header.locator('.plan-row .plan-line').first()).toHaveText('Free · no end date');
    const others = owner.getByRole('region', { name: 'Other plans' });
    const pro = others.locator('button.row').filter({
      has: owner.locator('.row-name', { hasText: /^Pro$/ }),
    });
    await expect(pro.locator('app-status-pill')).toHaveText('Cancelled');
    await checkPage(owner, 'j7-52-owner-service-cancelled');

    // Pro's own card: the day it was cancelled and the reason kept.
    await pro.click();
    await expect(owner.locator('#plan-title')).toHaveText('Pro');
    await expect(owner.locator('section.hero .eyebrow')).toHaveText(/^\s*Cancelled .+$/);
    await expect(owner.locator('section.hero .facts')).toContainText(`Reason: ${REASON}`);
    await checkPage(owner, 'j7-53-owner-pro-cancelled-card');
  });
});

test('the trainee reads it: Membership’s Pro cancelled in TB Gym’s words with Free underneath, the notice, Today without Strength Base 1, the shelf asking for Pro again, and the finished workout kept (CX02b, TRN-034, TRN-012)', async () => {
  // The Worker delivers the notice (every 5 s by default).
  test.setTimeout(300_000);
  const { page, tenantId } = current();

  // Membership: the plan that ended last stands alone once none runs (OwnPlans.Shown), in TB Gym's words.
  await page.goto('/plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible({
    timeout: 30_000,
  });
  const cancelledPlan = page.getByRole('region', { name: /^Pro 5 weeks · / });
  await expect(cancelledPlan.locator('app-status-pill')).toHaveText(/^\s*Cancelled .+$/);
  await expect(cancelledPlan.locator('.plan-note')).toHaveText(CANCELLED_NOTE);
  await expect(cancelledPlan.locator('[data-choose-program]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: /^Free · no end date · since / })).toBeVisible();
  // Asks are open (the Whish number is filled), so Pro can be asked for again.
  await expect(
    page
      .getByRole('region', { name: 'Plans you can add' })
      .getByRole('button', { name: 'Ask for 5 weeks, Pro', exact: true }),
  ).toBeVisible();
  // The ask still reads Booked with the plan's dates, as the ask's outcome alone says it; what it should say of a
  // plan TB Gym cancelled is listed in section 3 (T24b2, Earlier asks after a cancel), not settled here.
  const earlier = page.getByRole('region', { name: 'Earlier asks' });
  await expect(earlier.locator('li.earlier-ask app-status-pill')).toHaveText(['Booked']);
  await checkPage(page, 'j7-54-membership-cancelled');

  // The server agrees: the cancelled Pro is the one paid plan it shows.
  const own = await api<{ plans: { houseTier: string | null; status: string }[] }>(
    page,
    'GET',
    '/api/client-plan/me',
    { tenantId },
  );
  expect(own.status).toBe(200);
  expect(own.body.plans).toEqual([
    expect.objectContaining({ houseTier: 'ProPlus', status: 'Cancelled' }),
  ]);

  // The notice, in TB Gym's words, opening Membership (D11).
  const notice = page.getByRole('link', { name: /TB Gym cancelled your plan/ });
  await expect(async () => {
    await page.goto('/notifications');
    await expect(notice).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 180_000, intervals: [5_000] });
  await expect(notice).toHaveAttribute('href', '/plan');
  await expect(notice).toContainText(
    'Your own workouts keep going, and everything you logged stays yours. Open Membership.',
  );
  await checkPage(page, 'j7-55-notifications-cancelled');

  // Today leaves out a program whose own plan no longer grants (TRN-034): a workout of one's own instead.
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Your workout\s*$/, {
    timeout: 30_000,
  });
  await expect(page.locator('[data-start-own]')).toBeVisible();
  await expect(page.locator('[data-offer], [data-plan-line]')).toHaveCount(0);
  await expect(page.getByText(/Week \d+ of 4/)).toHaveCount(0);
  await checkPage(page, 'j7-56-today-after-cancel');

  // The shelf: no pass, Strength Base 1 priced with Get Pro, block 2 one line after it.
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  await expect(page.locator('[data-pass]')).toHaveCount(0);
  const base1 = programCard(page, 'Strength Base 1');
  await expect(base1.locator('[data-price-line]')).toHaveText('With Pro · USD 10 for 5 weeks');
  await expect(
    base1.getByRole('link', { name: 'Get Pro, to start Strength Base 1', exact: true }),
  ).toHaveAttribute('href', '/plan');
  await expect(page.locator('[data-start-program]')).toHaveCount(0);
  await expect(page.locator('app-house-programs li.later')).toHaveText([
    'Strength Base 2: comes after Strength Base 1.',
  ]);
  await checkPage(page, 'j7-57-programs-after-cancel');

  // What was logged stays theirs (TRN-012): the finished Day A is in their history (no screen lists it here).
  const history = await api<{ items: { name: string; programName: string }[] }>(
    page,
    'GET',
    '/api/training/me/history',
    { tenantId },
  );
  expect(history.status).toBe(200);
  expect(history.body.items).toEqual([
    expect.objectContaining({ name: 'Day A', programName: 'Strength Base 1' }),
  ]);
  expectQuiet();
});

test('the trainee asks again and the Owner books again: Strength Base 1 is not resumed but starts again from week 1, the cancelled block closed by Start (TRN-034)', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const { page, tenantId } = current();

  // Get Pro from the shelf again, to Membership's Ask for.
  await programCard(page, 'Strength Base 1')
    .getByRole('link', { name: 'Get Pro, to start Strength Base 1', exact: true })
    .click();
  await expect(page).toHaveURL(/\/plan$/);
  askIds.push(await askForPro(page, tenantId, 'j7-58-second-paid-sheet'));
  await bookAsOwner(browser, askIds[1]!, 'j7-59-owner-book-second');

  await expect(page.locator('[data-open-ask]')).toHaveCount(0, { timeout: 180_000 });
  // The new Pro alone is shown now: a running plan hides the one that ended (OwnPlans.Shown).
  const plan = page.getByRole('region', { name: /^Pro 5 weeks · / });
  await expect(plan).toHaveCount(1);
  await expect(plan.locator('app-status-pill')).toHaveText(/^\s*Active · \d+ days left\s*$/);
  const earlier = page.getByRole('region', { name: 'Earlier asks' });
  // Two Booked asks with the same dates: the cancelled one is not told apart (section 3, T24b2).
  await expect(earlier.locator('li.earlier-ask app-status-pill')).toHaveText(['Booked', 'Booked']);
  await checkPage(page, 'j7-60-membership-pro-again');
  const own = await api<{
    today: string;
    plans: { houseTier: string | null; status: string; startDate: string }[];
  }>(page, 'GET', '/api/client-plan/me', { tenantId });
  expect(own.body.plans).toEqual([
    expect.objectContaining({ houseTier: 'ProPlus', status: 'Active', startDate: own.body.today }),
  ]);

  // Today: no program runs (the cancelled block stays shut under its own plan), so TB Gym's Pro-on offer asks for one (CX21b1).
  await page.goto('/');
  const proCard = page.locator('[data-offer="ProOn"]');
  await expect(proCard.getByRole('heading', { level: 2 })).toHaveText(
    /^\s*Pro is on until .+\.\s*$/,
    { timeout: 30_000 },
  );
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Your workout\s*$/);
  await checkPage(page, 'j7-61-today-pro-again');

  // The shelf: the pass, nothing running, Strength Base 1 startable again.
  await proCard.getByRole('link', { name: 'Choose your program' }).click();
  await expect(page).toHaveURL(/\/training\/house-programs$/);
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /);
  await expect(page.locator('[data-running], [data-left-open], [data-stop-program]')).toHaveCount(
    0,
  );
  const base1 = programCard(page, 'Strength Base 1');
  await expect(base1.getByRole('button', { name: 'Start Strength Base 1' })).toBeVisible();
  // TRN-034: the next block opens "on the day its pass was cancelled", so under Pro block 2 is a card of its own.
  await expect(programCard(page, 'Strength Base 2')).toHaveCount(1);
  await expect(page.locator('app-house-programs li.later')).toHaveCount(0);
  await checkPage(page, 'j7-62-programs-pro-again');

  // Start again: the old block is closed as cancelled first, and the new one starts today at week 1, Day A.
  await startStrengthBase1(page, 'j7-63-start-again-sheet');
  await checkPage(page, 'j7-64-training-started-again');

  await page.goto('/');
  await expect(page.locator('.today-state').first()).toHaveText(/^\s*Week 1 of 4 · Today\s*$/, {
    timeout: 30_000,
  });
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Day A\s*$/);
  await expect(page.locator('[data-offer]')).toHaveCount(0);
  await checkPage(page, 'j7-65-today-week-one-again');

  // Block 2 as the shelf has it now. Its opening day is the earliest end of block 1's starts (HousePrograms.Opening),
  // and the cancelled start ended on the cancel day, so it may read as open behind a running program rather than as
  // "comes after Strength Base 1": recorded for the lead, not asserted (see the notes' suspected defect).
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.locator('[data-pass] [data-running]')).toHaveText(
    /^\s*Strength Base 1 runs until .+\.\s*$/,
  );
  const later = page.locator('app-house-programs li.later');
  const base2 = programCard(page, 'Strength Base 2');
  await expect(later.or(base2)).toHaveCount(1);
  test.info().annotations.push({
    type: 'Strength Base 2 after the restart',
    description:
      (await later.count()) > 0
        ? `one line: ${(await later.textContent())?.trim()}`
        : `a card: ${(await base2.locator('p').allTextContents()).map((line) => line.trim()).join(' | ')}`,
  });
  await checkPage(page, 'j7-66-programs-running-again');
  expectQuiet();
});

test('at 200% text, Membership, the shelf and Today after the rebuy stay on the screen', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await biggerText(page);

  await page.goto('/plan');
  await expect(page.getByRole('region', { name: /^Pro 5 weeks · / })).toBeVisible({
    timeout: 30_000,
  });
  await checkPage(page, 'j7-67-membership-200');

  await page.goto('/training/house-programs');
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /);
  await checkPage(page, 'j7-68-programs-200');

  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Day A\s*$/, {
    timeout: 30_000,
  });
  await checkPage(page, 'j7-69-today-200');
  expectQuiet();
});
