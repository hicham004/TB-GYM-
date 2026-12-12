import type { Locator, Page } from '@playwright/test';
import { api, expect, requireLive, test, watchConsoleErrors } from './support';
import { checkPage, newProTrainee, PHONE, type NewProTrainee } from './journey-support';

/**
 * Phase C's journey 2 (the trainee fix plan's CX46b1), walked live on CX46a's demo at 360 × 800: the start sheet with
 * its days, its maxes and the calculator, and the first workout (CX20b1, CX20b2, CX20b3, CX20b4, CX20a6).
 *
 * 1. A brand-new trainee on Pro who has chosen no days (newProTrainee: Pro through the API, L300).
 * 2. The sheet by keyboard alone, then at 200% text: "Change" and the days question over it, the boxes, the
 *    calculator's panel, "Start today" refused with a box empty, and "Not now" giving focus back to the card.
 * 3. The shelf's card says when to start by; the sheet says the program's own days, the last day to start and the
 *    best lifts; "Start today" with a box empty is refused in place; a max worked out from a recent set and used;
 *    "Change" saves two days of the trainee's own, today's weekday and the one two days on, with the typed numbers
 *    kept; "Start today" past the health self-check opens Training with week 1 on the chosen days, which Your answers
 *    on Me holds too.
 * 4. The first session's player: a target says its share of the max, a set is logged and the workout finished.
 *
 * It spends one sign-up, and fills the house's Whish number for the booking alone (newProTrainee puts it back). It
 * leaves that trainee on Pro with Strength Base 1 started from today on their own days, four maxes saved (one worked
 * out from a set) and week 1's Day A finished. The demo's people are not touched.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

const PROGRAM = 'Strength Base 1';
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
/** Strength Base 1's four lifts (DemoWorkspaceCast.House.cs), in the sheet's order. */
const LIFTS = ['Back Squat', 'Bench Press', 'Deadlift', 'Overhead Press'] as const;
/** The maxes typed for the other three, in kg, the program's unit. */
const TYPED: readonly (readonly [string, string])[] = [
  ['Bench Press', '70'],
  ['Deadlift', '140'],
  ['Overhead Press', '45'],
];
const CALCULATOR = 'Work it out from a recent set, Back Squat';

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

/** A day as the app says it this year: "Sat 12 Dec". */
function dayWords(date: string): string {
  return `${shortDay(date)} ${new Date(`${date}T12:00:00Z`).getUTCDate()} ${new Date(
    `${date}T12:00:00Z`,
  ).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}`;
}

/** A weekday's short name: "Sat". */
const shortDay = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

const today = houseToday();
/** A Pro of 5 weeks booked today: a 4-week program fits if started by a week from today (8 days, today included). */
const LAST_START = addDays(today, 7);

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
const programCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });
const startButton = (page: Page) =>
  programCard(page, PROGRAM).getByRole('button', { name: `Start ${PROGRAM}` });
const startSheet = (page: Page) => page.getByRole('dialog', { name: `Start ${PROGRAM}` });
const daysQuestion = (page: Page) => page.getByRole('dialog', { name: 'Which days suit you?' });
const box = (sheet: Locator, lift: string) => sheet.getByLabel(lift, { exact: true });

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

/** The name the focused control is heard by, as the mocked suite reads it. */
function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const focused = document.activeElement as HTMLInputElement | null;
    if (!focused) return '';
    const label = focused.labels?.[0]?.textContent ?? focused.textContent ?? '';
    return (focused.getAttribute('aria-label') ?? label).replace(/\s+/g, ' ').trim();
  });
}

/** Tab until `target` holds focus, at most `limit` presses. */
async function tabTo(page: Page, target: Locator, limit = 30): Promise<void> {
  for (let press = 0; press < limit; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  trainee = await newProTrainee(browser, { firstName: 'Layal' });
  errors = watchConsoleErrors(trainee.page);
});

test.afterAll(async () => {
  await trainee?.context.close();
});

test('by keyboard alone: the card opens the sheet; “Change” opens the days question over it; a box, its calculator’s panel and “Start today” refused with the boxes empty; “Not now” gives focus back to the card (CX20b1, CX20b2)', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await openPrograms(page);

  const start = startButton(page);
  await page.getByRole('heading', { level: 1, name: 'Programs' }).focus();
  await tabTo(page, start, 80);
  await page.keyboard.press('Enter');
  const sheet = startSheet(page);
  await expect(sheet).toBeVisible();

  const met: string[] = [];
  for (let press = 0; press < 5; press++) {
    await page.keyboard.press('Tab');
    met.push(
      (await page.evaluate(() =>
        document.activeElement?.classList.contains('tb-modal__body') ? '[body]' : '',
      )) || (await focusedName(page)),
    );
  }
  // The kit's order: the header's Close, the sheet's body (it scrolls at 360 × 800, so it takes a stop of its own and
  // the keys scroll it, CX20b1), then the sheet's own.
  expect(met).toEqual(['Close', '[body]', 'Change your days', 'Back Squat', CALCULATOR]);

  // "Change": the days question in a sheet of its own over this one; Escape closes it alone, nothing saved.
  const change = sheet.getByRole('button', { name: 'Change your days' });
  await change.focus();
  await page.keyboard.press('Enter');
  const question = daysQuestion(page);
  await expect(question).toBeVisible();
  await expect(sheet).toBeVisible();
  await checkPage(page, 'j2-01-keyboard-days-question');
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(change).toBeFocused();

  // The calculator's panel: the weight first; Escape closes the panel before the sheet.
  const workOut = sheet.getByRole('button', { name: CALCULATOR });
  await tabTo(page, workOut);
  await page.keyboard.press('Enter');
  const panel = sheet.getByRole('group', { name: CALCULATOR });
  await expect(panel.getByLabel('Weight')).toBeFocused();
  await checkPage(page, 'j2-02-keyboard-calculator');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(workOut).toBeFocused();
  await expect(sheet).toBeVisible();

  // "Start today" with every box empty: the summary says it, the first box takes focus, and nothing starts.
  await tabTo(page, sheet.getByRole('button', { name: 'Start today' }));
  await page.keyboard.press('Enter');
  await expect(sheet.locator('app-form-summary')).toContainText('Check the max marked above.');
  await expect(box(sheet, 'Back Squat')).toBeFocused();
  await checkPage(page, 'j2-03-keyboard-refused');

  // "Not now", nothing typed: the sheet closes and the card's Start has focus again.
  await tabTo(page, sheet.getByRole('button', { name: 'Not now' }));
  await page.keyboard.press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(start).toBeFocused();
  const own = await api<{ running: unknown }>(page, 'GET', '/api/training/me/house-programs', {
    tenantId: current().tenantId,
  });
  expect(own.body.running ?? null, 'nothing started').toBeNull();
  expectQuiet();
});

test('at 200% text the sheet, the days question over it and the calculator’s panel stay on the screen', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await openPrograms(page);
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
  try {
    await startButton(page).click();
    const sheet = startSheet(page);
    await expect(sheet).toBeVisible();
    await checkPage(page, 'j2-04-sheet-200');

    await sheet.getByRole('button', { name: 'Change your days' }).click();
    await expect(daysQuestion(page)).toBeVisible();
    await checkPage(page, 'j2-05-days-question-200');
    await page.keyboard.press('Escape');
    await expect(daysQuestion(page)).toHaveCount(0);

    await sheet.getByRole('button', { name: CALCULATOR }).click();
    const panel = sheet.getByRole('group', { name: CALCULATOR });
    await panel.getByLabel('Weight').fill('100');
    await panel.getByLabel('Reps').fill('5');
    await expect(panel.locator('[data-from-set-result]')).not.toBeEmpty();
    await checkPage(page, 'j2-06-calculator-200');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Not now' }).click();
    await expect(sheet).toHaveCount(0);
  } finally {
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  expectQuiet();
});

test('the sheet: the card’s last day to start, the program’s own days, a box empty refused, a max worked out from a set, two days of one’s own through “Change” with the numbers kept, and Start today past the self-check onto those days (CX20b1, CX20b2, CX20b4, CX20a6)', async () => {
  test.setTimeout(240_000);
  const { page, tenantId } = current();
  await openPrograms(page);

  const card = programCard(page, PROGRAM);
  await expect(card.locator('[data-start-by]')).toHaveText(
    `Start by ${dayWords(LAST_START)}. It has to end before your plan does.`,
  );
  await checkPage(page, 'j2-07-programs-pro');

  await startButton(page).click();
  const sheet = startSheet(page);
  // No days chosen: the program's own, today and three days on, with the way to choose.
  await expect(sheet.locator('[data-days-line]')).toHaveText(
    `Its days if you start today: ${shortDay(today)} and ${shortDay(addDays(today, 3))}`,
  );
  await expect(sheet.locator('[data-days-sentence]')).toHaveText(
    'Choose which days you train, at least 2, and it follows them.',
  );
  await expect(sheet.getByRole('button', { name: 'Change your days' })).toBeVisible();
  await expect(sheet.locator('[data-last-start-line]')).toHaveText(
    `Start today, or any day until ${dayWords(LAST_START)}: all 4 weeks then fit inside your Pro.`,
  );
  await expect(sheet.getByRole('heading', { name: 'Your best lifts' })).toBeVisible();
  await expect(sheet.locator('[data-training-max-words]')).toContainText(
    'Your training max is the heaviest weight you could lift once with good form on a normal day',
  );
  for (const lift of LIFTS) await expect(box(sheet, lift)).toHaveValue('');
  await checkPage(page, 'j2-08-sheet-first');

  // "Start today" with the boxes empty: the summary and the first box's own sentence; the box takes focus.
  await sheet.getByRole('button', { name: 'Start today' }).click();
  await expect(sheet.locator('app-form-summary')).toContainText('Check the max marked above.');
  await expect(box(sheet, 'Back Squat')).toBeFocused();
  await expect(sheet.locator('[data-max]').first()).toContainText(/Enter a max above 0/);

  // The calculator under Back Squat: 100 kg × 5 read back, then used.
  await sheet.getByRole('button', { name: CALCULATOR }).click();
  const panel = sheet.getByRole('group', { name: CALCULATOR });
  await panel.getByLabel('Weight').fill('100');
  await panel.getByLabel('Reps').fill('5');
  await expect(panel.locator('[data-from-set-result]')).toHaveText(
    'Estimated max 116.67 kg. Training max at 90%: 105 kg.',
  );
  await checkPage(page, 'j2-09-calculator');
  const [fromSet] = await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === 'POST' && /from-set/.test(response.url()),
    ),
    panel.getByRole('button', { name: 'Use 105 kg' }).click(),
  ]);
  expect(fromSet.status()).toBe(200);
  await expect(box(sheet, 'Back Squat')).toHaveValue('105');
  await expect(panel).toHaveCount(0);
  await expect(sheet.locator('[data-max]').first()).toContainText(
    'Worked out today from 100 kg × 5.',
  );
  for (const [lift, value] of TYPED) await box(sheet, lift).fill(value);

  // "Change": today's weekday and the one two days on, saved; the line follows and the numbers stay.
  const dayA = weekdayOf(today);
  const dayB = weekdayOf(addDays(today, 2));
  await sheet.getByRole('button', { name: 'Change your days' }).click();
  const question = daysQuestion(page);
  await expect(question).toBeVisible();
  await expect(question.locator('button.letter[aria-pressed="true"]')).toHaveCount(0);
  await question.locator(`button.letter[data-day="${dayA}"]`).click();
  await question.locator(`button.letter[data-day="${dayB}"]`).click();
  await checkPage(page, 'j2-10-days-chosen');
  await question.getByRole('button', { name: 'Save' }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByText('Your answer was saved.')).toBeVisible();
  await expect(sheet.locator('[data-days-line]')).toHaveText(
    `Your days: ${shortDay(today)} and ${shortDay(addDays(today, 2))}`,
  );
  await expect(sheet.locator('[data-days-sentence]')).toHaveCount(0);
  await expect(box(sheet, 'Back Squat')).toHaveValue('105');
  for (const [lift, value] of TYPED) await expect(box(sheet, lift)).toHaveValue(value);
  await checkPage(page, 'j2-11-sheet-own-days');

  // "Start today": the self-check (a first session on this phone), then Training.
  const started = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /\/api\/training\/me\/house-programs\/[^/]+\/start$/.test(new URL(response.url()).pathname),
  );
  await sheet.getByRole('button', { name: 'Start today' }).click();
  const health = page.getByRole('dialog', { name: 'Before you start' });
  await expect(health).toBeVisible({ timeout: 30_000 });
  await checkPage(page, 'j2-12-health-check');
  for (let index = 0; index < 3; index++) {
    await health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await health.getByRole('button', { name: 'Continue' }).click();
  expect((await started).status()).toBe(200);
  await expect(page).toHaveURL(/\/training\/program$/);
  await expect(
    page.getByText(`${PROGRAM} started. Its sessions are on Today and Training.`),
  ).toBeVisible();

  // Week 1 on the chosen days: Day A today, Day B two days on (its own days put it three days on).
  await expect(page.locator('section.hero .hero-today')).toHaveText(/^\s*Today:\s*Day A\s*$/);
  const weekRow = (name: string) =>
    page
      .locator('ul.sessions li')
      .filter({ has: page.locator('.session-text strong', { hasText: new RegExp(`^${name}$`) }) })
      .first()
      .locator('.session-day');
  await expect(weekRow('Day A')).toHaveText(dayWords(today));
  await expect(weekRow('Day B')).toHaveText(dayWords(addDays(today, 2)));
  await checkPage(page, 'j2-13-training-week-one');

  // The maxes saved, the one worked out from the set among them.
  const maxes = await api<{
    programs: {
      name: string;
      maxes: { exerciseName: string; value: number | string | null; from: string | null }[];
    }[];
  }>(page, 'GET', '/api/training/me/house-programs', { tenantId });
  const base1 = maxes.body.programs.find((program) => program.name === PROGRAM);
  expect(base1?.maxes.map((max) => [max.exerciseName, Number(max.value)])).toEqual([
    ['Back Squat', 105],
    ['Bench Press', 70],
    ['Deadlift', 140],
    ['Overhead Press', 45],
  ]);

  // Your answers on Me hold the same two days: Me from Today's link at the top right (the dock holds no Me).
  await page.goto('/');
  await page.locator('a.today-me').click();
  await page.waitForURL((url) => url.pathname === '/me');
  await page.locator('a.row[href="/profile"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers' })).toBeVisible();
  const days = page.locator('[data-answer="days"]');
  await expect(days).toContainText(shortDay(today));
  await expect(days).toContainText(shortDay(addDays(today, 2)));
  await checkPage(page, 'j2-14-your-answers');
  const own = await api<{ answers: { days: string[] } }>(page, 'GET', '/api/client-profile/me', {
    tenantId,
  });
  expect([...own.body.answers.days].sort()).toEqual([dayA, dayB].sort());
  expectQuiet();
});

test('the first session’s player: a target says its share of the max, a set is logged, and the workout is finished (CX20b3, STR-024)', async () => {
  test.setTimeout(240_000);
  const { page } = current();
  await page.goto('/training/program');
  await page
    .locator('section.hero')
    .getByRole('link', { name: 'Start workout', exact: true })
    .click();
  await expect(page).toHaveURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Start workout', exact: true }).click();
  const status = page.locator('.save-status');
  await expect(status).toHaveText('Workout started.');
  await expect(page.locator('.workout-exercise h2')).toHaveText('Back Squat');
  // The weight worked out from the 105 kg max, and its share said after it.
  await expect(page.locator('.workout-exercise').first()).toContainText(
    /\d+% of your 105\u00A0kg\u00A0max/,
  );
  await checkPage(page, 'j2-15-player-share');

  const firstSet = page.locator('.set-card').first();
  await firstSet.getByRole('button', { name: 'Log set' }).click();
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
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  await expect(page.getByRole('region', { name: 'Workout summary' })).toBeVisible({
    timeout: 30_000,
  });
  await checkPage(page, 'j2-16-first-workout-finished');
  expectQuiet();
});
