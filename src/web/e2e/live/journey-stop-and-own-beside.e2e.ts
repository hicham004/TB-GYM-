import type { Browser, Locator, Page } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  checkPage,
  finishTodaysSessionThroughApi,
  newContext,
  newProTrainee,
  PHONE,
  startProgramThroughApi,
  type NewProTrainee,
} from './journey-support';

/**
 * Phase C's journey 3 (the trainee fix plan's CX46b1), walked live on CX46a's demo at 360 × 800: Stop, starting again,
 * and a workout of one's own beside a program (CX20b4, CX20b6, CX20a1, CX20a3).
 *
 * 1. A brand-new trainee on Pro (newProTrainee, L300) with Strength Base 1 started and its Day A finished today, both
 *    through the API as the start sheet and the player send them.
 * 2. Programs' plan card: Pro's end, the program's, and Strength Base 2 one line with the day it opens. "Stop this
 *    program" asks in sentences true for this trainee alone: what was logged stays, it can start again from week 1,
 *    the plan's end, and block 2's rule. "Keep going" stops nothing; the dialog by keyboard alone and at 200% text.
 * 3. "Stop program": the toast, Today without the program, the logbook still holding Day A, and Strength Base 2's line
 *    with no day (a stopped block opens nothing, CX20a3).
 * 4. Started again through the start sheet: the maxes saved before stand in its boxes, the self-check is asked on this
 *    phone, and week 1 starts again from today; Strength Base 2's line names the day the new run ends (CX20a1).
 * 5. Beside it, a workout of one's own from Training's foot: a set logged, Today's card saying "Also scheduled today",
 *    finished, and the program's session still due (TRN-045).
 * 6. The demo's people, read only: Carla a day after the stop, Sami's Stop with no way back, Ghadi's rest day.
 *
 * It spends one sign-up, and fills the house's Whish number for the booking alone (newProTrainee puts it back). It leaves
 * that trainee on Pro with a first run of Strength Base 1 stopped (its Day A kept), a second run started today and a
 * workout of their own finished. The demo's people are not changed.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

const PROGRAM = 'Strength Base 1';
/** Strength Base 1's four lifts (DemoWorkspaceCast.House.cs) and the maxes typed through the API, in kg, its unit. */
const MAXES: Readonly<Record<string, number>> = {
  'Back Squat': 80,
  'Bench Press': 60,
  Deadlift: 100,
  'Overhead Press': 40,
};
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;
const CLOSES =
  'Its sessions close today and can’t be reopened. Everything you logged stays in your history.';
const BLOCK_TWO = 'Block 2 of Strength Base opens only after block 1 has run to its last day.';
const NONE_FITS = 'No other program fits the days left on this plan.';
const PASSED = 'This one can’t start again on this plan: its last day to start has passed.';

/** Handed from part to part (one worker, serial). */
let trainee: NewProTrainee | undefined;
let errors: string[] = [];

/** The house's day in Beirut, as the server keeps it (yyyy-MM-dd). */
function houseToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());
}

/** A calendar day `days` after another. */
function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T12:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** A day as Programs says it (programDay): "Sat 12 Dec", with the year once it is not this year's. */
function dayWords(date: string): string {
  const at = new Date(`${date}T12:00:00Z`);
  const words = `${at.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${at.getUTCDate()} ${at.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}`;
  return date.slice(0, 4) === today.slice(0, 4) ? words : `${words} ${date.slice(0, 4)}`;
}

const today = houseToday();
/** Pro's 5 weeks booked today: its last day. */
const PLAN_LAST_DAY = addDays(today, 34);
/** A 4-week run started today: its last day, and the day after it, when block 2 may open. */
const RUN_LAST_DAY = addDays(today, 27);
const BLOCK_TWO_OPENS = addDays(today, 28);

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
const programCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });
const later = (page: Page) => page.locator('app-house-programs li.later');
const stopButton = (page: Page) => page.locator('[data-pass] [data-stop-program]');
const stopDialog = (page: Page) => page.getByRole('dialog', { name: `Stop ${PROGRAM}?` });
const isStart = (url: string) =>
  /\/api\/training\/me\/house-programs\/[^/]+\/start$/.test(new URL(url).pathname);

function current(): NewProTrainee {
  if (!trainee) throw new Error('No trainee: the journey’s sign-up failed in beforeAll.');
  return trainee;
}

function expectQuiet(): void {
  expect(realErrors(errors.splice(0))).toEqual([]);
}

/** Programs, from the dock, with Pro's pass drawn. */
async function openPrograms(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  await expect(page.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /, {
    timeout: 30_000,
  });
}

/** The dialog's two paragraphs, as heard: the message, then the note. */
async function dialogWords(dialog: Locator): Promise<string[]> {
  return (await dialog.locator('p.message').allTextContents()).map((line) =>
    line.replace(/\s+/g, ' ').trim(),
  );
}

/** The name the focused control is heard by. */
function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const focused = document.activeElement as HTMLElement | null;
    if (!focused) return '';
    return (focused.getAttribute('aria-label') ?? focused.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  });
}

/** Tab until `target` holds focus, at most `limit` presses. */
async function tabTo(page: Page, target: Locator, limit = 40): Promise<void> {
  for (let press = 0; press < limit; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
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

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  trainee = await newProTrainee(browser, { firstName: 'Nadine' });
  errors = watchConsoleErrors(trainee.page);
  await startProgramThroughApi(trainee.page, trainee.tenantId, PROGRAM, MAXES);
  expect(await finishTodaysSessionThroughApi(trainee.page, trainee.tenantId)).toBe('Day A');
});

test.afterAll(async () => {
  await trainee?.context.close();
});

test('Programs’ plan card while the first run runs: Pro’s end and the program’s, “Stop this program”, and Strength Base 2 one line with the day it opens (CX20b4, CX20a1)', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  await openPrograms(page);

  await expect(page.locator('[data-pass] .pass-title')).toHaveText(
    `Pro until ${dayWords(PLAN_LAST_DAY)}`,
  );
  await expect(page.locator('[data-pass] [data-running]')).toHaveText(
    `${PROGRAM} runs until ${dayWords(RUN_LAST_DAY)}.`,
  );
  await expect(stopButton(page)).toHaveText('Stop this program');
  await expect(stopButton(page)).toHaveAttribute('aria-label', `Stop this program, ${PROGRAM}`);
  // Block 2 waits for block 1's last day: one line, with the day it opens (CX20a1).
  await expect(later(page)).toHaveText([
    `Strength Base 2: comes after ${PROGRAM}. It opens on ${dayWords(BLOCK_TWO_OPENS)}.`,
  ]);
  await checkPage(page, 'j3-01-programs-running');
  expectQuiet();
});

test('“Stop this program” asks in the sentences true for this trainee alone, and “Keep going” stops nothing (CX20b4, L204)', async () => {
  test.setTimeout(120_000);
  const { page, tenantId } = current();
  await openPrograms(page);
  await stopButton(page).scrollIntoViewIfNeeded();
  await stopButton(page).click();
  const dialog = stopDialog(page);
  await expect(dialog).toBeVisible();
  // What was logged stays, it can start again (its last day to start is a week away), the plan's end, block 2's rule.
  expect(await dialogWords(dialog)).toEqual([
    `${CLOSES} You can start this one again from week 1.`,
    `Your plan still ends on ${dayWords(PLAN_LAST_DAY)}. ${BLOCK_TWO}`,
  ]);
  // Nothing true only for another trainee: no other program waits to start, and its last day has not passed.
  await expect(dialog).not.toContainText('another program');
  await expect(dialog).not.toContainText(NONE_FITS);
  await expect(dialog).not.toContainText(PASSED);
  // "Keep going" holds focus first: the safe answer.
  await expect(dialog.getByRole('button', { name: 'Keep going' })).toBeFocused();
  await checkPage(page, 'j3-02-stop-dialog');

  await dialog.getByRole('button', { name: 'Keep going' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-pass] [data-running]')).toBeVisible();
  const shelf = await api<{ running: { name: string } | null }>(
    page,
    'GET',
    '/api/training/me/house-programs',
    { tenantId },
  );
  expect(shelf.body.running?.name, 'nothing stopped').toBe(PROGRAM);
  expectQuiet();
});

test('the Stop dialog by keyboard alone and at 200% text: “Stop this program” by Tab and Enter, “Keep going” first, Escape closing it with focus back on Stop', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  await openPrograms(page);

  await page.getByRole('heading', { level: 1, name: 'Programs' }).focus();
  await tabTo(page, stopButton(page));
  await page.keyboard.press('Enter');
  const dialog = stopDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Keep going' })).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await focusedName(page)).toBe('Stop program');
  await checkPage(page, 'j3-03-stop-dialog-keyboard');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(stopButton(page)).toBeFocused();

  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
  try {
    await stopButton(page).scrollIntoViewIfNeeded();
    await stopButton(page).click();
    await expect(dialog).toBeVisible();
    await checkPage(page, 'j3-04-stop-dialog-200');
    await dialog.getByRole('button', { name: 'Keep going' }).click();
    await expect(dialog).toHaveCount(0);
  } finally {
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  expectQuiet();
});

test('“Stop program”: the toast, Today without the program, the logbook still holding Day A, and Strength Base 2’s line with no day (CX20b4, CX20a3, TRN-041)', async () => {
  test.setTimeout(180_000);
  const { page, tenantId } = current();
  await openPrograms(page);
  await stopButton(page).click();
  const dialog = stopDialog(page);
  const [stopped] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/house-programs\/started\/[^/]+\/stop$/.test(new URL(response.url()).pathname),
    ),
    dialog.getByRole('button', { name: 'Stop program' }).click(),
  ]);
  expect(stopped.status()).toBe(200);
  await expect(
    page.locator('.tb-toast__message', { hasText: `${PROGRAM} stopped.` }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeFocused();
  await expect(page.locator('[data-pass] [data-running], [data-stop-program]')).toHaveCount(0);
  // A stopped block opens nothing (CX20a3): block 2 still comes after block 1, with no day.
  await expect(later(page)).toHaveText([`Strength Base 2: comes after ${PROGRAM}.`]);
  // Strength Base 1 can start again, by the same day as before.
  const base1 = programCard(page, PROGRAM);
  await expect(base1.getByRole('button', { name: `Start ${PROGRAM}` })).toBeVisible();
  await expect(base1.locator('[data-start-by]')).toHaveText(
    `Start by ${dayWords(addDays(today, 7))}. It has to end before your plan does.`,
  );
  await checkPage(page, 'j3-05-programs-stopped');

  // Today: no program's session, and Pro still on (TB Gym's Pro-on offer asks for a program).
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Your workout\s*$/, {
    timeout: 30_000,
  });
  await expect(page.getByText(/Week \d+ of 4/)).toHaveCount(0);
  await checkPage(page, 'j3-06-today-stopped');

  // The logbook keeps Day A, named with its program.
  await page.goto('/training/program');
  const logbook = page.locator('ul.history li.history-item');
  await expect(logbook).toHaveCount(1, { timeout: 30_000 });
  await expect(logbook.first().locator('.history-title strong')).toHaveText('Day A');
  await expect(logbook.first().locator('.history-meta')).toContainText(PROGRAM);
  await checkPage(page, 'j3-07-logbook-day-a');
  const history = await api<{ items: { name: string; programName: string }[] }>(
    page,
    'GET',
    '/api/training/me/history',
    { tenantId },
  );
  expect(history.body.items).toEqual([
    expect.objectContaining({ name: 'Day A', programName: PROGRAM }),
  ]);
  expectQuiet();
});

test('started again through the start sheet: the maxes saved before in its boxes, the self-check on this phone, week 1 from today, and Strength Base 2’s line naming the day the new run ends (CX20b1, CX15, CX20a1)', async () => {
  test.setTimeout(240_000);
  const { page } = current();
  await openPrograms(page);
  await programCard(page, PROGRAM)
    .getByRole('button', { name: `Start ${PROGRAM}` })
    .click();
  const sheet = page.getByRole('dialog', { name: `Start ${PROGRAM}` });
  await expect(sheet).toBeVisible();
  for (const [lift, value] of Object.entries(MAXES)) {
    await expect(sheet.getByLabel(lift, { exact: true })).toHaveValue(String(value));
  }
  await expect(sheet.locator('[data-last-start-line]')).toHaveText(
    `Start today, or any day until ${dayWords(addDays(today, 7))}: all 4 weeks then fit inside your Pro.`,
  );
  await checkPage(page, 'j3-08-start-again-sheet');

  const started = page.waitForResponse(
    (response) => response.request().method() === 'POST' && isStart(response.url()),
  );
  await sheet.getByRole('button', { name: 'Start today' }).click();
  // The self-check's date lives on the phone (CX15): this one never answered it, the first run having started by API.
  const health = page.getByRole('dialog', { name: 'Before you start' });
  await expect(health).toBeVisible({ timeout: 30_000 });
  for (let index = 0; index < 3; index++) {
    await health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await health.getByRole('button', { name: 'Continue' }).click();
  expect((await started).status()).toBe(200);
  await expect(page).toHaveURL(/\/training\/program$/);
  await expect(
    page.getByText(`${PROGRAM} started. Its sessions are on Today and Training.`),
  ).toBeVisible();
  await expect(page.locator('section.hero .hero-today')).toHaveText(/^\s*Today:\s*Day A\s*$/);
  await checkPage(page, 'j3-09-training-started-again');

  // Block 2 now opens the day after the new run's last day (CX20a1: the newest start decides).
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.locator('[data-pass] [data-running]')).toHaveText(
    `${PROGRAM} runs until ${dayWords(RUN_LAST_DAY)}.`,
  );
  await expect(later(page)).toHaveText([
    `Strength Base 2: comes after ${PROGRAM}. It opens on ${dayWords(BLOCK_TWO_OPENS)}.`,
  ]);
  await checkPage(page, 'j3-10-programs-running-again');
  expectQuiet();
});

test('beside the running program, a workout of one’s own from Training’s foot: a set logged, Today’s card saying “Also scheduled today: Day A”, finished, and Day A still due (CX20b6, TRN-045)', async () => {
  test.setTimeout(240_000);
  const { page } = current();
  await page.goto('/training/program');
  const foot = page.locator('.house-next[data-own-beside]');
  await expect(foot.getByRole('button', { name: 'Start a workout of your own' })).toBeVisible({
    timeout: 30_000,
  });
  await checkPage(page, 'j3-11-training-own-beside');
  await foot.getByRole('button', { name: 'Start a workout of your own' }).click();
  await page.waitForURL(
    (url) => url.pathname === '/training/today' && url.searchParams.has('sessionId'),
  );
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');

  // One of TB Gym's exercises, kg, a set typed and logged.
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add an exercise' });
  await picker.getByRole('button', { name: 'Add Bench Press', exact: true }).click();
  await expect(
    picker.getByRole('button', { name: 'Add Bench Press again', exact: true }),
  ).toBeVisible();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker).toHaveCount(0);
  const kg = page
    .getByRole('group', { name: 'Your gym’s plates: kg or lb' })
    .getByRole('radio', { name: 'kg' });
  await kg.click();
  const set = page.locator('section.workout-exercise .set-card').first();
  await set.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('50');
  await set.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('8');
  await set.getByRole('button', { name: 'Log set' }).click();
  await expect(page.locator('.save-status')).toHaveText(SET_SAVED);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);

  // Today: the workout of one's own leads, and the program's session due today stays named beside it.
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Your workout\s*$/, {
    timeout: 30_000,
  });
  const also = page.locator('a[data-also-today]');
  await expect(also).toHaveText(/^\s*Also scheduled today:\s*Day A\s*$/);
  await expect(also).toHaveAttribute('href', /^\/training\/today\?sessionId=/);
  await checkPage(page, 'j3-12-today-also-scheduled');

  // Finished from the player; then Day A is still today's.
  await page.locator('#today-training-heading a.today-open').click();
  await page.waitForURL((url) => url.pathname === '/training/today');
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  await expect(page.getByRole('region', { name: 'Workout summary' })).toBeVisible({
    timeout: 30_000,
  });
  await page.goto('/');
  await expect(page.locator('.today-state').first()).toHaveText(/^\s*Week 1 of 4 · Today\s*$/, {
    timeout: 30_000,
  });
  await expect(page.locator('#today-training-heading')).toHaveText(/^\s*Day A\s*$/);
  await checkPage(page, 'j3-13-today-day-a-still-due');
  expectQuiet();
});

test('Carla, read only, a day after the stop: Today and Programs with Strength Base 1 startable, and its page reading “Start this program” (CX46a, CX20b8)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  await asPerson(browser, ACCOUNTS.houseProgramStopped, async (carla) => {
    await expect(carla.locator('#today-training-heading')).toHaveText(/^\s*Your workout\s*$/, {
      timeout: 30_000,
    });
    await expect(carla.getByText(/Week \d+ of 4/)).toHaveCount(0);
    await checkPage(carla, 'j3-14-carla-today');

    await dock(carla).getByRole('link', { name: 'Programs', exact: true }).click();
    await expect(carla.locator('[data-pass] .pass-title')).toHaveText(/^\s*Pro until /, {
      timeout: 30_000,
    });
    await expect(carla.locator('[data-pass] [data-running], [data-stop-program]')).toHaveCount(0);
    const base1 = programCard(carla, PROGRAM);
    await expect(base1.getByRole('button', { name: `Start ${PROGRAM}` })).toBeVisible();
    await expect(base1.locator('[data-start-by]')).toHaveText(
      /^\s*Start by .+\. It has to end before your plan does\.\s*$/,
    );
    await expect(later(carla)).toHaveText([`Strength Base 2: comes after ${PROGRAM}.`]);
    await checkPage(carla, 'j3-15-carla-programs');

    await carla
      .getByRole('link', { name: new RegExp(`, ${PROGRAM}$`) })
      .first()
      .click();
    await expect(carla.getByRole('heading', { level: 1, name: PROGRAM })).toBeVisible({
      timeout: 30_000,
    });
    await expect(carla.getByRole('button', { name: 'Start this program' })).toBeVisible();
    await checkPage(carla, 'j3-16-carla-program-page');
  });
});

test('Sami, read only: “Stop Strength Base 1?” says no other program fits and this one can’t start again, and nothing about starting again; “Keep going” (CX20b4)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await asPerson(browser, ACCOUNTS.housePro, async (sami) => {
    await expect(sami.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    await dock(sami).getByRole('link', { name: 'Programs', exact: true }).click();
    await expect(sami.locator('[data-pass] [data-running]')).toBeVisible({ timeout: 30_000 });
    await stopButton(sami).scrollIntoViewIfNeeded();
    await stopButton(sami).click();
    const dialog = stopDialog(sami);
    await expect(dialog).toBeVisible();
    const [message, note] = await dialogWords(dialog);
    expect(message).toBe(CLOSES);
    expect(note).toMatch(new RegExp(`^Your plan still ends on .+\\. ${BLOCK_TWO}`));
    expect(note).toContain(NONE_FITS);
    expect(note).toContain(PASSED);
    await expect(dialog).not.toContainText('start this one again');
    await expect(dialog).not.toContainText('another program straight away');
    await checkPage(sami, 'j3-17-sami-stop-dialog');
    await dialog.getByRole('button', { name: 'Keep going' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(sami.locator('[data-pass] [data-running]')).toBeVisible();
  });
});

test('Ghadi, read only: a Pro rest day with “At the gym today anyway?” and its way to a workout of one’s own (CX46a, CX20b6)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await asPerson(browser, ACCOUNTS.houseProRestDay, async (ghadi) => {
    await expect(ghadi.locator('#today-training-heading')).toHaveText(/^\s*Rest day\s*$/, {
      timeout: 30_000,
    });
    const own = ghadi.locator('[data-starter-own]');
    await expect(own).toContainText('At the gym today anyway?');
    await expect(own.getByRole('button', { name: 'Start a workout of your own' })).toBeVisible();
    await checkPage(ghadi, 'j3-18-ghadi-rest-day');
  });
});
