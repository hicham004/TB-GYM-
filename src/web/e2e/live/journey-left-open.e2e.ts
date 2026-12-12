import type { Browser, Locator, Page } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  checkPage,
  LAPTOP,
  newContext,
  newProTrainee,
  PHONE,
  proThroughApi,
  startProgramThroughApi,
  type NewProTrainee,
} from './journey-support';

/**
 * Phase C's journey 4 (the trainee fix plan's CX46b1), walked live on CX46a's demo: a workout left open when its plan
 * stops (CX20b3, CX20b4, CX20b5, CX20a2; D2, L13), a brand-new trainee at 360 × 800 and the house's Owner at 1440 × 900.
 *
 * 1. A new trainee on Pro (newProTrainee, L300) with Strength Base 1 started through the API: Day A started in the
 *    player past the health self-check, one set logged, numbers typed in a second, and the player left open.
 * 2. The Owner cancels Pro with a reason, as journey-plan-cancelled does.
 * 3. In the open player the tick on the typed set is refused (409 `program_plan_closed`): it is said, the workout turns
 *    finish-only in place, and the typed numbers stay in their boxes.
 * 4. Today's card "Finish your workout" with its sentence and "Open workout", the plate reading CONTINUE; the player
 *    from there with the banner, every box and tick off, the logged set shown; both again at 200% text.
 * 5. On Free now: Programs' plan card with the sentence and "Finish that workout", every card reading its price; and
 *    Training's hero "One workout is still open." with "Finish it".
 * 6. Pro booked again through the API: the plan card keeps the sentence and its link, each card the workout holds back
 *    says it with no link, and Training's hero adds "Your plan is running.".
 * 7. Finished from Today's card: the logbook holds the set, Today is back on its start card, and Strength Base 1 starts
 *    again from week 1 through the start sheet.
 * 8. Tony (CX46a), read only: the same states two days after Tony's workout was started, on Free. Nothing of Tony's is
 *    finished (the lead's call L301).
 *
 * It spends one sign-up, and fills the house's Whish number for each booking alone (proThroughApi puts it back). It leaves
 * that trainee with a cancelled Pro, a second Pro booked, Day A finished with its one set, and Strength Base 1 started
 * again. Tony and the other demo people are not changed.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

const PROGRAM = 'Strength Base 1';
const MAXES: Readonly<Record<string, number>> = {
  'Back Squat': 70,
  'Bench Press': 50,
  Deadlift: 90,
  'Overhead Press': 35,
};
/** Why the Owner cancels: required, kept on the plan (SUB-006). */
const REASON = 'Booked the wrong plan: cancelled before booking the right one.';
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;
/** The player's banner (CX20b3, T16b's item 2). */
const BANNER =
  'This program’s plan isn’t running now. You can’t log more here. Finish the workout to keep what you logged.';
/**
 * The server's words for a set refused once the plan stopped (409 `program_plan_closed`, TRN-040), said on the set. It
 * sends them with a straight apostrophe, as most of its sentences are written, and the app shows the curly one.
 */
const PLAN_CLOSED =
  'This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.';
const PLAN_CLOSED_SENT = PLAN_CLOSED.replace('’', "'");
/** Today's finish-only card for a session of a program (CX20b5). */
const cardWords = (session: string) =>
  `“${session}” in ${PROGRAM} is still open. Its plan isn’t running now, so nothing more can be logged. Finish it to keep what you logged in your history.`;
/** A paid card's price on Free while the Whish number is empty, as T24a leaves it (default 5). */
const FREE_PRICE = 'With Pro · USD 10 for 5 weeks · paying opens soon';
/** The plan card's sentence, and each card the workout holds back (CX20b4, L206). */
const HELD = `Finish the workout you started in “${PROGRAM}” first. Then you can start another program.`;

/** Handed from part to part (one worker, serial). */
let trainee: NewProTrainee | undefined;
let errors: string[] = [];
/** Day A's session, which the player and Today's card name in their addresses. */
let sessionId = '';

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
const programCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });
const setCards = (page: Page) => page.locator('section.workout-exercise .set-card');
const plate = (page: Page) => page.locator('app-client-tabs app-today-plate a.plate');
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function current(): NewProTrainee {
  if (!trainee) throw new Error('No trainee: the journey’s sign-up failed in beforeAll.');
  return trainee;
}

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

/** A demo person on a phone, closed after `work`, with the page's console quiet throughout. */
async function asPerson<T>(
  browser: Browser,
  email: string,
  work: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    const personErrors = watchConsoleErrors(page);
    await signIn(page, email);
    const result = await work(page);
    expect(realErrors(personErrors), `the console stayed quiet for ${email}`).toEqual([]);
    return result;
  } finally {
    await context.close();
  }
}

/** The finish-only player as it stands: the banner, every box and tick off, `logged` sets shown logged. */
async function expectFinishOnly(page: Page, logged: number): Promise<void> {
  await expect(page.locator('p[data-finish-only]')).toHaveText(BANNER, { timeout: 30_000 });
  for (const box of await page.locator('input[name="set-load"], input[name="set-reps"]').all()) {
    await expect(box).toBeDisabled();
  }
  for (const tick of await page.getByRole('button', { name: 'Log set' }).all()) {
    await expect(tick).toBeDisabled();
  }
  await expect(page.locator('.done-tick')).toHaveCount(logged);
  await expect(page.getByRole('button', { name: 'Finish workout', exact: true })).toBeEnabled();
}

/** Today's finish-only card for `session`, with "Open workout" and the plate reading CONTINUE. */
async function expectFinishCard(page: Page, session: string, link: string): Promise<Locator> {
  await expect(page.locator('#today-training-heading')).toHaveText(
    new RegExp(`^\\s*${literal(session)}\\s*$`),
    { timeout: 30_000 },
  );
  await expect(page.locator('.today-state').first()).toHaveText(/^\s*Finish your workout\s*$/);
  await expect(page.locator('p.today-finish-only[data-finish-only]')).toHaveText(
    cardWords(session),
  );
  const open = page.locator('a[data-open-workout]');
  await expect(open).toHaveText('Open workout');
  await expect(open).toHaveAttribute('href', `/training/today?sessionId=${link}`);
  await expect(plate(page)).toHaveAttribute('data-look', 'continue');
  return open;
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  trainee = await newProTrainee(browser, { firstName: 'Rania' });
  errors = watchConsoleErrors(trainee.page);
  await startProgramThroughApi(trainee.page, trainee.tenantId, PROGRAM, MAXES);
});

test.afterAll(async () => {
  await trainee?.context.close();
});

test('Day A started in the player past the health self-check, one set logged and numbers typed in a second, and the player left open (CX15)', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await page.goto('/training/program');
  await page
    .locator('section.hero')
    .getByRole('link', { name: 'Start workout', exact: true })
    .click();
  await expect(page).toHaveURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
  sessionId = new URL(page.url()).searchParams.get('sessionId') ?? '';
  expect(sessionId).not.toBe('');

  // The program started through the API, so this phone meets the self-check at the player's Start.
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  const health = page.getByRole('dialog', { name: 'Before you start' });
  await expect(health).toBeVisible({ timeout: 30_000 });
  for (let index = 0; index < 3; index++) {
    await health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await health.getByRole('button', { name: 'Continue' }).click();
  const status = page.locator('.save-status');
  await expect(status).toHaveText('Workout started.', { timeout: 30_000 });
  await expect(page.locator('.workout-exercise h2')).toHaveText('Back Squat');

  await setCards(page).first().getByRole('button', { name: 'Log set' }).click();
  const plates = page.getByRole('dialog', { name: 'kg or lb?' });
  await expect
    .poll(
      async () => (await plates.isVisible()) || SET_SAVED.test((await status.textContent()) ?? ''),
    )
    .toBe(true);
  if (await plates.isVisible()) await plates.locator('button[data-unit="Kilogram"]').click();
  await expect(status).toHaveText(SET_SAVED);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);

  // The second set's numbers typed, not ticked: the player stays open on them.
  const second = setCards(page).nth(1);
  await second.locator('input[name="set-load"]').fill('52.5');
  await second.locator('input[name="set-reps"]').fill('4');
  await checkPage(page, 'j4-01-player-open');
  expectQuiet();
});

test('the house’s Owner at 1440 × 900 cancels Pro from Service & access with a reason, as journey-plan-cancelled does (SUB-006)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { clientProfileId, firstName, lastName } = current();
  const fullName = `${firstName} ${lastName}`;
  await asOwner(browser, async (owner) => {
    await owner.getByRole('link', { name: 'Find a client' }).click();
    await owner.getByLabel('Search clients').fill(fullName);
    await owner.locator(`a.name[href="/clients/${clientProfileId}"]`).click();
    await expect(owner.getByRole('heading', { level: 1, name: fullName })).toBeVisible({
      timeout: 30_000,
    });
    await owner
      .getByRole('navigation', { name: 'Client sections' })
      .getByRole('link', { name: 'Service & access' })
      .click();
    await expect(owner.locator('#plan-title')).toHaveText('Pro');
    const menu = owner.locator('section.hero app-client-actions');
    await menu.getByRole('button', { name: 'Manage plan' }).click();
    await menu
      .locator('button.item')
      .filter({ has: owner.locator('.item-title', { hasText: /^Cancel plan$/ }) })
      .click();
    const dialog = owner.getByRole('dialog', { name: 'Cancel plan' });
    await dialog.getByLabel('Why are you cancelling it?').fill(REASON);
    await checkPage(owner, 'j4-02-owner-cancel-dialog');
    const [cancelled] = await Promise.all([
      owner.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /\/enrollments\/[^/]+\/cancel$/.test(new URL(response.url()).pathname),
      ),
      dialog.getByRole('button', { name: 'Cancel plan', exact: true }).click(),
    ]);
    expect(cancelled.status()).toBe(200);
    await expect(owner.locator('.page-notice')).toHaveText('Pro is cancelled.');
    await expect(owner.locator('#plan-title')).toHaveText('Free');
  });
});

test('in the open player the tick on the typed set is refused with program_plan_closed: it is said, the workout turns finish-only in place, and the typed numbers stay (CX20b3, CX20a2)', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  const second = setCards(page).nth(1);
  const [refused] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        /\/api\/training\/me\/workouts\/[^/]+\/sets\/[^/]+$/.test(new URL(response.url()).pathname),
    ),
    second.getByRole('button', { name: 'Log set' }).click(),
  ]);
  expect(refused.status()).toBe(409);
  const said = (await refused.json()) as { code?: string; message?: string };
  expect(said.code).toBe('program_plan_closed');
  expect(said.message).toBe(PLAN_CLOSED_SENT);

  // Finish-only in place, with no read: the banner, the boxes off with the numbers kept, one set logged.
  await expectFinishOnly(page, 1);
  await expect(second.locator('input[name="set-load"]')).toHaveValue('52.5');
  await expect(second.locator('input[name="set-reps"]')).toHaveValue('4');
  // The refusal is said on the set, in the server's words.
  await expect(second.locator('p.player-error')).toHaveText(PLAN_CLOSED);
  await checkPage(page, 'j4-03-player-refused-finish-only');
  // The browser's own line for the 409 is not a page error.
  expectQuiet();
});

test('Today’s card “Finish your workout” with its sentence and “Open workout”, the plate reading CONTINUE; the player from there finish-only; both at 200% text (CX20b5, CX20b3)', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await page.goto('/');
  const open = await expectFinishCard(page, 'Day A', sessionId);
  await checkPage(page, 'j4-04-today-finish-card');

  await open.click();
  await expect(page).toHaveURL(new RegExp(`/training/today\\?sessionId=${sessionId}$`));
  await expectFinishOnly(page, 1);
  await checkPage(page, 'j4-05-player-finish-only');

  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
  try {
    await checkPage(page, 'j4-06-player-finish-only-200');
    await page.goto('/');
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
    await expectFinishCard(page, 'Day A', sessionId);
    await checkPage(page, 'j4-07-today-finish-card-200');
  } finally {
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  expectQuiet();
});

test('on Free now: Programs’ plan card with the sentence and “Finish that workout”, every card reading its price; Training’s hero “One workout is still open.” with “Finish it” (CX20b4, CX20b5)', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  const pass = page.locator('[data-pass]');
  await expect(pass.locator('[data-left-open]')).toHaveText(HELD, { timeout: 30_000 });
  await expect(pass.locator('.pass-title')).toHaveCount(0);
  const finish = pass.getByRole('link', { name: 'Finish that workout' });
  await expect(finish).toHaveAttribute('href', `/training/today?sessionId=${sessionId}`);
  // Free's cards: a price line each, and no Start.
  await expect(programCard(page, PROGRAM).locator('[data-price-line]')).toHaveText(FREE_PRICE);
  await expect(page.locator('[data-start-program]')).toHaveCount(0);
  await checkPage(page, 'j4-08-programs-free-left-open');

  await page.goto('/training/program');
  const hero = page.locator('section.hero');
  await expect(hero.locator('[data-left-open]')).toHaveText('One workout is still open.', {
    timeout: 30_000,
  });
  const finishIt = hero.locator('a[data-finish-it]');
  await expect(finishIt).toHaveText('Finish it');
  await expect(finishIt).toHaveAttribute('aria-label', 'Finish it: Day A');
  await expect(finishIt).toHaveAttribute('href', `/training/today?sessionId=${sessionId}`);
  await expect(hero.locator('[data-plan-running]')).toHaveCount(0);
  await checkPage(page, 'j4-09-training-hero-left-open');
  expectQuiet();
});

test('Pro booked again: the plan card keeps the sentence and its link, each card the workout holds back says it with no link, and Training’s hero adds “Your plan is running.” (CX20b4, CX20b5, L206)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const trainee = current();
  const { page } = trainee;
  await proThroughApi(browser, trainee, {
    id: trainee.clientProfileId,
    firstName: trainee.firstName,
    lastName: trainee.lastName,
  });

  await page.goto('/training/house-programs');
  const pass = page.locator('[data-pass]');
  await expect(pass.locator('.pass-title')).toHaveText(/^\s*Pro until /, { timeout: 30_000 });
  await expect(pass.locator('[data-left-open]')).toHaveText(HELD);
  await expect(pass.getByRole('link', { name: 'Finish that workout' })).toBeVisible();
  const base1 = programCard(page, PROGRAM);
  await expect(base1.locator('[data-refusal]')).toHaveText(HELD);
  await expect(base1.locator('[data-start-program], a[href^="/training/today"]')).toHaveCount(0);
  test.info().annotations.push({
    type: 'cards held back under Pro again',
    description: (
      await page.locator('app-house-programs li.program [data-refusal]').count()
    ).toString(),
  });
  await checkPage(page, 'j4-10-programs-pro-again-left-open');

  await page.goto('/training/program');
  const hero = page.locator('section.hero');
  await expect(hero.locator('[data-left-open]')).toHaveText('One workout is still open.', {
    timeout: 30_000,
  });
  await expect(hero.locator('[data-plan-running]')).toHaveText('Your plan is running.');
  await expect(hero.locator('a[data-choose-program]')).toHaveAttribute(
    'href',
    '/training/house-programs',
  );
  await checkPage(page, 'j4-11-training-hero-plan-running');
  expectQuiet();
});

test('finished from Today’s card: the logbook holds the set, Today is back on its start card, and Strength Base 1 starts again from week 1 through the start sheet (TRN-040, CX20b1)', async () => {
  test.setTimeout(240_000);
  const { page, tenantId } = current();
  await page.goto('/');
  const open = await expectFinishCard(page, 'Day A', sessionId);
  await open.click();
  await expectFinishOnly(page, 1);
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  await expect(page.getByRole('region', { name: 'Workout summary' })).toBeVisible({
    timeout: 30_000,
  });
  await checkPage(page, 'j4-12-finished');

  // The logbook holds Day A with its one set.
  const history = await api<{
    items: { name: string; programName: string; completedSetCount: number }[];
  }>(page, 'GET', '/api/training/me/history', { tenantId });
  expect(history.body.items).toEqual([
    expect.objectContaining({ name: 'Day A', programName: PROGRAM, completedSetCount: 1 }),
  ]);
  await page.goto('/training/program');
  const logbook = page.locator('ul.history li.history-item');
  await expect(logbook.first().locator('.history-title strong')).toHaveText('Day A', {
    timeout: 30_000,
  });
  await expect(logbook.first().locator('.history-meta')).toContainText(/^\s*1 of \d+ sets/);

  // Today: the start card again, nothing left open.
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Your workout\s*$/, {
    timeout: 30_000,
  });
  await expect(page.locator('[data-finish-only]')).toHaveCount(0);
  await expect(plate(page)).not.toHaveAttribute('data-look', 'continue');
  await checkPage(page, 'j4-13-today-start-card');

  // Programs: the cards can start, and Strength Base 1 starts again from week 1.
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /, {
    timeout: 30_000,
  });
  await expect(page.locator('[data-left-open], [data-refusal]')).toHaveCount(0);
  await programCard(page, PROGRAM)
    .getByRole('button', { name: `Start ${PROGRAM}` })
    .click();
  const sheet = page.getByRole('dialog', { name: `Start ${PROGRAM}` });
  for (const [lift, value] of Object.entries(MAXES)) {
    await expect(sheet.getByLabel(lift, { exact: true })).toHaveValue(String(value));
  }
  await checkPage(page, 'j4-14-start-again-sheet');
  const [started] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/training\/me\/house-programs\/[^/]+\/start$/.test(new URL(response.url()).pathname),
    ),
    sheet.getByRole('button', { name: 'Start today' }).click(),
  ]);
  // The self-check was answered on this phone at the player's Start, so it is not asked again.
  expect(started.status()).toBe(200);
  await expect(page).toHaveURL(/\/training\/program$/);
  await expect(page.locator('section.hero .hero-today')).toHaveText(/^\s*Today:\s*Day A\s*$/);
  await checkPage(page, 'j4-15-training-week-one-again');
  expectQuiet();
});

test('Tony, read only, two days after the workout was started and a day after the cancel: Today’s card, the player’s banner, Training’s hero and the plan card’s sentence with its link, on Free (CX46a, L301)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await asPerson(browser, ACCOUNTS.houseLeftOpen, async (tony) => {
    const link = await tony
      .locator('a[data-open-workout]')
      .getAttribute('href', { timeout: 30_000 })
      .then((href) => new URL(href ?? '', 'http://x').searchParams.get('sessionId') ?? '');
    const open = await expectFinishCard(tony, 'Day B', link);
    await checkPage(tony, 'j4-16-tony-today');

    await open.click();
    await expectFinishOnly(tony, 1);
    await checkPage(tony, 'j4-17-tony-player');

    await tony.goto('/training/program');
    const hero = tony.locator('section.hero');
    await expect(hero.locator('[data-left-open]')).toHaveText('One workout is still open.', {
      timeout: 30_000,
    });
    await expect(hero.locator('a[data-finish-it]')).toHaveAttribute(
      'href',
      `/training/today?sessionId=${link}`,
    );
    await checkPage(tony, 'j4-18-tony-training');

    await dock(tony).getByRole('link', { name: 'Programs', exact: true }).click();
    const pass = tony.locator('[data-pass]');
    await expect(pass.locator('[data-left-open]')).toHaveText(HELD, { timeout: 30_000 });
    await expect(pass.getByRole('link', { name: 'Finish that workout' })).toHaveAttribute(
      'href',
      `/training/today?sessionId=${link}`,
    );
    await expect(programCard(tony, PROGRAM).locator('[data-price-line]')).toHaveText(FREE_PRICE);
    await checkPage(tony, 'j4-19-tony-programs');
  });
});
