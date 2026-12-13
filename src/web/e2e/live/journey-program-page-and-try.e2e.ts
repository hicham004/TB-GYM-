import type { Browser, Locator, Page } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import { checkPage, newContext, newTrainee, PHONE } from './journey-support';

/**
 * Phase C's journey 1 (the trainee fix plan's CX46b1), walked live on CX46a's demo at 360 × 800: a program's page and
 * "Try Day A free" (CX20b7, CX20b8; the owner's Q7 (a): Day A free, once a program).
 *
 * 1. A brand-new trainee on Free answers the first run as someone who has trained for years, on two days of their
 *    own, to get stronger: the pick is Strength Base 1, which needs Pro. "Try Day A free" is the accent button and
 *    "Start with Full Body Starter, free" is outlined; the try ends the first run with the answers and opens Day A's
 *    page with nothing started, whose way back is the program's page.
 * 2. The program's page, whole: the head, "Who it's for", week 1 on the bar on the days the first run chose (CX20a6),
 *    "Week 1, in full" with a demo opened, the later weeks in the sentence the server's rule allows (the demo's last
 *    week is lighter), the six questions opened one after another, the price block with no seller's name and the
 *    foot: "Paying opens soon" and the try, filled. Then at 200% text, and by keyboard alone.
 * 3. Programs: Strength Base 1's card leads where the page does; the starter's "See the week" opens its own page.
 * 4. The try from the page's foot: Day A's page, Start, the health self-check (asked before a first session on this
 *    phone, CX15), Day A as a workout of one's own with the coach's sets as guide text and no weight from a max, a set
 *    logged; the page says "You started Day A on {day}." with "Carry on", which carries on; the finish.
 * 5. After it: "You tried Day A on {day}." with "Open workout"; the session's page from the shelf's link says "You
 *    tried it on {day}." with no Start; a second start, forced through the API, is answered in the server's words.
 * 6. Zeina (CX46a), read only: a day after her try the page says so, and her logbook holds it with the program named.
 *
 * It spends one sign-up (newTrainee makes room for one and puts the week's figure back). It leaves that trainee on
 * Free with their answers kept and one finished workout, Day A of Strength Base 1, tried. Nothing of Zeina's changes.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial' });

const PROGRAM = 'Strength Base 1';
const STARTER = 'Full Body Starter';
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;
const TRIED_ALREADY = `You tried Day A of ${PROGRAM} already. The whole program comes with Pro.`;
const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

type Trainee = Awaited<ReturnType<typeof newTrainee>>;

/** Handed from part to part (one worker, serial). */
let trainee: Trainee | undefined;
let errors: string[] = [];
/** Strength Base 1's listing and Day A's session, read from the shelf. */
let listingId = '';
let dayASessionId = '';
/** The try's workout, once started. */
let triedWorkoutId = '';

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
  const at = new Date(`${date}T12:00:00Z`);
  const weekday = at.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const month = at.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  return `${weekday} ${at.getUTCDate()} ${month}`;
}

const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** The first run's two days: tomorrow's weekday and the one four days on, so Day A falls first, then Day B. */
const today = houseToday();
const DAY_A = weekdayOf(addDays(today, 1));
const DAY_B = weekdayOf(addDays(today, 4));

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
/** The browser's own line for a status the API answered is not a page error. */
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
/** A shelf card by its program's name, a level-2 heading. */
const programCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });
const pageRoot = (page: Page) => page.locator('app-house-program-page');
const foot = (page: Page) => pageRoot(page).locator('[data-program-foot]');
/** One weekday's letter on a week bar, and the session it holds. */
const barSession = (bar: Locator, day: string) =>
  bar
    .locator('app-week-bar .day')
    .filter({ has: bar.page().locator(`.letter[data-day="${day}"]`) });

function current(): Trainee {
  if (!trainee) throw new Error('No trainee: the journey’s sign-up failed in beforeAll.');
  return trainee;
}

/** The page stayed quiet since the last look. */
function expectQuiet(): void {
  expect(realErrors(errors.splice(0))).toEqual([]);
}

/** The program's page, drawn: its heading focused once the read is in. */
async function openProgramPage(page: Page): Promise<void> {
  await page.goto(`/training/house-programs/${listingId}`);
  await expect(page.getByRole('heading', { level: 1, name: PROGRAM })).toBeVisible({
    timeout: 30_000,
  });
}

/** Ends a counting rest with Skip when one runs, so the next tap has the room. */
async function skipRest(page: Page): Promise<void> {
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  trainee = await newTrainee(browser, { firstName: 'Nadine', endFirstRun: false });
  errors = watchConsoleErrors(trainee.page);
  const shelf = await api<{
    programs: {
      listingId: string;
      name: string;
      sampleWeek: { sessionId: string; name: string }[];
    }[];
  }>(trainee.page, 'GET', '/api/training/me/house-programs', { tenantId: trainee.tenantId });
  expect(shelf.status, JSON.stringify(shelf.body)).toBe(200);
  const base1 = shelf.body.programs.find((program) => program.name === PROGRAM);
  expect(base1, 'Strength Base 1 on the shelf').toBeDefined();
  listingId = base1!.listingId;
  dayASessionId = base1!.sampleWeek[0]!.sessionId;
  expect(base1!.sampleWeek[0]!.name).toBe('Day A');
});

test.afterAll(async () => {
  await trainee?.context.close();
});

test('the first run, answered as someone who has trained for years, picks Strength Base 1: “Try Day A free” is the accent button, and it ends the run with the answers and opens Day A’s page with nothing started (CX20b8, CX13c2)', async () => {
  test.setTimeout(240_000);
  const { page, tenantId } = current();
  const heading = page.getByRole('heading', { level: 1 });

  await expect(heading).toHaveText('How do you want to start?');
  await checkPage(page, 'j1-01-first-run-way');
  await page.locator('[data-way="follow"]').click();
  await expect(heading).toHaveText('How long have you trained?');
  await page.getByRole('button', { name: 'More than three years', exact: true }).click();

  await expect(heading).toHaveText('Which days suit you?');
  await expect(page.locator('[data-points-to]')).toHaveText(
    `That points to ${PROGRAM}: weights worked out from your best lifts.`,
  );
  await page.locator(`button.letter[data-day="${DAY_A}"]`).click();
  await page.locator(`button.letter[data-day="${DAY_B}"]`).click();
  await checkPage(page, 'j1-02-first-run-days');
  await page.locator('[data-next]').click();
  await expect(heading).toHaveText('What do you want most?');
  await page.getByRole('button', { name: 'Get stronger', exact: true }).click();

  // The reveal: the pick needs Pro, so its price, the try first in the accent and the free starter outlined.
  await expect(page).toHaveURL(/\/start\?step=reveal$/);
  await expect(heading).toHaveText('Your week.');
  const card = page.locator('[data-week-card]');
  await expect(card.locator('#first-run-program strong')).toHaveText(PROGRAM);
  await expect(card.locator('[data-price-line]')).toHaveText(
    'With Pro · USD 10 for 5 weeks · paying opens soon',
  );
  // Strength Base 1's week 4 is lighter, so its later weeks answer `SameLifts`: no "heavier", as its page says (CX47b).
  await expect(card.locator('[data-goal-line]')).toHaveText('Then the same moves each week.');
  await expect(page.locator('[data-open-week]')).toHaveCount(0);
  const tryDay = page.locator('[data-try-day]');
  await expect(tryDay).toHaveText('Try Day A free');
  await expect(tryDay).toHaveClass(/tb-button--accent/);
  const starter = page.locator('[data-start-with-starter]');
  await expect(starter).toHaveText(`Start with ${STARTER}, free`);
  await expect(starter).toHaveClass(/tb-button--outlined/);
  await checkPage(page, 'j1-03-reveal-paid-pick');

  // The try ends the first run with the answers alone and opens the page before Day A: nothing is started.
  await tryDay.click();
  await expect(page).toHaveURL(`/training/house-sessions/${dayASessionId}`, { timeout: 30_000 });
  await expect(heading).toHaveText('Day A');
  await expect(page.locator('[data-kicker]')).toHaveText(`${PROGRAM} · Week 1 · Free to try once`);
  await expect(page.locator('[data-start-session]')).toHaveText('Start Day A');
  const back = page.locator('[data-back]');
  await expect(back).toHaveText(PROGRAM);
  await expect(back).toHaveAttribute('href', `/training/house-programs/${listingId}`);
  await checkPage(page, 'j1-04-try-session-from-reveal');

  const run = await api<{ due: boolean }>(page, 'GET', '/api/client-profile/me/first-run', {
    tenantId,
  });
  expect(run.body.due, 'the first run is over').toBe(false);
  const own = await api<{ answers: { experience: string; days: string[]; goal: string } }>(
    page,
    'GET',
    '/api/client-profile/me',
    { tenantId },
  );
  expect(own.body.answers).toMatchObject({
    experience: 'MoreThanThreeYears',
    goal: 'GetStronger',
  });
  expect([...own.body.answers.days].sort()).toEqual([DAY_A, DAY_B].sort());
  const history = await api<{ items: unknown[] }>(page, 'GET', '/api/training/me/history', {
    tenantId,
  });
  expect(history.body.items, 'nothing started').toEqual([]);

  // Its way back is the program's page (L236).
  await back.click();
  await expect(page).toHaveURL(`/training/house-programs/${listingId}`);
  await expect(heading).toHaveText(PROGRAM);
  expectQuiet();
});

test('the program’s page reads Strength Base 1 whole: the head, week 1 on the trainee’s days, a demo, the later weeks, six questions, the price with no seller and the foot with the try filled (CX20b7, CX20b8, CX20a6)', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await openProgramPage(page);
  const root = pageRoot(page);

  await expect(root.locator('[data-back]')).toHaveText('Programs');
  const hero = root.locator('[data-hero]');
  await expect(hero.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(hero.locator('[data-by-coach]')).toHaveText(/^\s*by \S.*$/);
  await expect(hero.locator('[data-promise]')).not.toBeEmpty();
  await expect(hero.locator('[data-free]')).toHaveCount(0);
  await expect(root.locator('[data-who] h2')).toHaveText('Who it’s for');
  await expect(root.locator('[data-facts]')).toHaveText(/^4 weeks · 2 days a week · /);

  // Week 1 on the bar as a start today would place it, on the first run's days: A first, then B (CX20a6).
  const bar = root.locator('[data-week-bar]');
  await expect(bar.locator('[data-week-caption]')).toHaveText('Your days.');
  for (const day of WEEKDAYS) {
    await expect(barSession(bar, day).locator('.session')).toHaveText(
      day === DAY_A ? 'A' : day === DAY_B ? 'B' : '',
    );
  }
  await expect(bar.locator('[data-week-days] li')).toHaveText([
    `${DAY_A}: Day A`,
    `${DAY_B}: Day B`,
  ]);
  await checkPage(page, 'j1-05-page-head');

  // Week 1 in full: the sets explained once, Day A and Day B both laid out, a move's demo opened.
  await expect(root.locator('[data-week-one] h2')).toHaveText('Week 1, in full');
  await expect(root.locator('[data-sets-explained]')).toHaveCount(1);
  await expect(root.locator('[data-program-day] h3')).toHaveText(['Day A', 'Day B']);
  for (const day of await root.locator('[data-program-day]').all()) {
    await expect(day.locator('[data-move]').first()).toBeVisible();
  }
  // A move's name opens its demo where TB Gym's library holds one; the development demo uploads no clips, so there
  // the names stand plain (the mocked spec opens one), and that is noted on the test rather than failed.
  const demos = root.locator('[data-program-day] h4 button');
  if ((await demos.count()) > 0) {
    const demo = demos.first();
    const move = ((await demo.textContent()) ?? '').trim();
    await demo.click();
    const demoSheet = page.getByRole('dialog', { name: new RegExp(move) });
    await expect(demoSheet).toBeVisible();
    await checkPage(page, 'j1-06-page-demo');
    await page.keyboard.press('Escape');
    await expect(demoSheet).toHaveCount(0);
  } else {
    await expect(root.locator('[data-program-day] h4').first()).not.toBeEmpty();
    test.info().annotations.push({
      type: 'no demo',
      description: 'The demo’s library holds no clips: every move’s name on the page is plain.',
    });
  }

  // The later weeks keep week 1's lifts, but the demo's week 4 is lighter: "The same lifts.", never "a little heavier
  // each week" (HouseProgramLaterWeeks 1.0).
  const later = root.locator('[data-later-weeks]');
  await expect(later.locator('h2')).toHaveText('Weeks 2 to 4');
  await expect(later.locator('p')).toHaveText('The same lifts.');
  await checkPage(page, 'j1-07-page-week-one');

  // The six questions, opened one after another.
  const questions = root.locator('[data-questions] app-disclosure');
  await expect(questions).toHaveCount(6);
  await expect(root.locator('[data-questions] summary')).toHaveText([
    'What if I miss a day?',
    'Can I stop?',
    'I’ve never done these lifts',
    'What if it’s too heavy?',
    'Can I do it at home?',
    'What comes after?',
  ]);
  for (const question of await questions.all()) {
    await question.locator('summary').click();
    await expect(question.locator('.answer').first()).toBeVisible();
  }
  await expect(root.locator('[data-question="miss"]')).toContainText(
    'Nothing locks. A session you missed stays on Training with “Do it now” until the program’s last day.',
  );
  await expect(root.locator('[data-question="heavy"]')).toContainText(
    'Its weights are worked out from the max you type, so type a little less if you aren’t sure.',
  );
  await checkPage(page, 'j1-08-page-questions');

  // The price block: Pro, Membership's sentence, the price with paying not open yet and the days to start; no seller.
  const block = root.locator('[data-plan-block="free"]');
  await expect(block.locator('h2')).toHaveText('Pro');
  await expect(block.locator('[data-plan-adds]')).toHaveText(
    'Adds to Free: TB Gym’s programs, one at a time.',
  );
  await expect(block.locator('[data-plan-price]')).toHaveText(
    'With Pro · USD 10 for 5 weeks · paying opens soon',
  );
  await expect(block.locator('[data-plan-days]')).toHaveText(
    'With Pro for 5 weeks you have 8 days to start it.',
  );
  await expect(block).not.toContainText(/\+961|Whish|Nadim/);

  // The foot: paying is not open, so the try is the one filled button of the page.
  await expect(foot(page).locator('[data-paying-soon]')).toHaveText('Paying opens soon');
  await expect(foot(page).locator('[data-get-pro-start]')).toHaveCount(0);
  const tryDay = foot(page).locator('[data-try-day]');
  await expect(tryDay).toHaveText('Try Day A free');
  await expect(tryDay).toHaveAccessibleName(`Try Day A free, ${PROGRAM}`);
  await expect(tryDay).toHaveAttribute('href', `/training/house-sessions/${dayASessionId}`);
  await expect(tryDay).toHaveClass(/tb-button--filled/);
  await expect(root.locator('.tb-button--filled')).toHaveCount(1);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await checkPage(page, 'j1-09-page-price-and-foot');
  expectQuiet();
});

test('at 200% text the program’s page, its folds and its foot stay on the screen', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  await openProgramPage(page);
  // This page alone: the root's size goes back before the next part.
  await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
  try {
    await checkPage(page, 'j1-10-page-200');
    const questions = pageRoot(page).locator('[data-questions] app-disclosure');
    for (const question of await questions.all()) await question.locator('summary').click();
    await foot(page).scrollIntoViewIfNeeded();
    await checkPage(page, 'j1-11-page-200-folds-and-foot');
  } finally {
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
  }
  expectQuiet();
});

test('by keyboard alone the page’s way back, a fold and the foot’s try are reached, and Day A’s way back leads to the page again', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  await openProgramPage(page);
  const root = pageRoot(page);
  const heading = root.getByRole('heading', { level: 1 });
  await expect(heading).toBeFocused();

  // The way back stands before the heading.
  await page.keyboard.press('Shift+Tab');
  await expect(root.locator('[data-back]')).toBeFocused();
  await page.keyboard.press('Tab');

  // On to the first fold, opened with Enter, its ring showing and clear of the dock.
  const miss = root.locator('[data-question="miss"] summary');
  for (let step = 0; step < 40; step++) {
    if (await miss.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(miss).toBeFocused();
  expect(await miss.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(root.locator('[data-question="miss"] .answer').first()).toBeVisible();
  const dockBox = await dock(page).boundingBox();
  const missBox = (await miss.boundingBox())!;
  if (dockBox) expect(missBox.y + missBox.height).toBeLessThanOrEqual(dockBox.y + 1);

  // The last fold, then the foot's try: the page's last stop.
  const after = root.locator('[data-question="after"] summary');
  for (let step = 0; step < 12; step++) {
    if (await after.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(after).toBeFocused();
  await page.keyboard.press('Tab');
  const tryDay = foot(page).locator('[data-try-day]');
  await expect(tryDay).toBeFocused();
  expect(await tryDay.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
    'none',
  );
  const tryBox = (await tryDay.boundingBox())!;
  if (dockBox) expect(tryBox.y + tryBox.height).toBeLessThanOrEqual(dockBox.y + 1);
  await checkPage(page, 'j1-12-page-keyboard-try');

  // Enter opens Day A's page; its way back, by keyboard, is the program's page.
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/training/house-sessions/${dayASessionId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
  const back = page.locator('[data-back]');
  await expect(back).toHaveText(PROGRAM);
  await back.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/training/house-programs/${listingId}`);
  await expect(heading).toBeVisible();
  expectQuiet();
});

test('Programs: Strength Base 1’s card holds “See week 1” and “Try Day A free”, leading where the page does; the starter’s “See the week” opens its page, “Free” on its head and its foot to its card (CX20b7, CX20b8)', async () => {
  test.setTimeout(120_000);
  const { page } = current();
  await page.goto('/');
  await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible({
    timeout: 30_000,
  });

  const base1 = programCard(page, PROGRAM);
  const seeWeek = base1.locator('[data-see-week]');
  await expect(seeWeek).toHaveText('See week 1');
  await expect(seeWeek).toHaveAttribute('href', `/training/house-programs/${listingId}`);
  const tryDay = base1.locator('[data-try-day]');
  await expect(tryDay).toHaveText('Try Day A free');
  await expect(tryDay).toHaveAttribute('href', `/training/house-sessions/${dayASessionId}`);
  await expect(base1.locator('[data-price-line]')).toHaveText(
    'With Pro · USD 10 for 5 weeks · paying opens soon',
  );
  await checkPage(page, 'j1-13-programs-free');

  await seeWeek.click();
  await expect(page).toHaveURL(`/training/house-programs/${listingId}`);
  await expect(page.getByRole('heading', { level: 1, name: PROGRAM })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();

  // The starter: its page has "Free" on the head and sends a start to its card.
  await page.getByRole('link', { name: `See the week, ${STARTER}`, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: STARTER })).toBeVisible({
    timeout: 30_000,
  });
  const root = pageRoot(page);
  await expect(root.locator('[data-hero] [data-free]')).toHaveText('Free');
  await expect(root.locator('[data-plan-block]')).toHaveCount(0);
  const toCard = foot(page).locator('[data-to-card]');
  await expect(toCard).toHaveText('Start it on Programs');
  await expect(toCard).toHaveAttribute('href', /^\/training\/house-programs#program-/);
  await checkPage(page, 'j1-14-starter-page');
  expectQuiet();
});

test('the try from the page’s foot: Day A’s page, Start, the health self-check, Day A as a workout of one’s own with the coach’s sets as guide text, a set logged, “Carry on” from the page, and the finish (CX20b8, CX15, CX11b2)', async () => {
  test.setTimeout(240_000);
  const { page, tenantId } = current();
  await openProgramPage(page);
  await foot(page).locator('[data-try-day]').click();
  await expect(page).toHaveURL(`/training/house-sessions/${dayASessionId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();

  // Start: the self-check first, asked on this phone before a first session (CX15).
  await page.locator('[data-start-session]').click();
  const health = page.getByRole('dialog', { name: 'Before you start' });
  await expect(health).toBeVisible({ timeout: 30_000 });
  await checkPage(page, 'j1-15-health-check');
  for (let index = 0; index < 3; index++) {
    await health.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await health.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
  triedWorkoutId = new URL(page.url()).searchParams.get('sessionId') ?? '';
  expect(triedWorkoutId).not.toBe('');

  // A workout of one's own named after the session: the coach's sets as guide text, no weight from a max.
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Day A');
  const exercise = page.locator('section.workout-exercise').first();
  await expect(exercise.locator('.guide-sets')).toBeVisible();
  await expect(exercise.locator('.guide-line').first()).toContainText('Guide:');
  await expect(page.locator('.target-load')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/% of your .* max/);
  await checkPage(page, 'j1-16-try-player');

  // A set logged: the weight and reps typed, as a workout of one's own asks for them.
  const plates = page
    .getByRole('group', { name: 'Your gym’s plates: kg or lb' })
    .getByRole('radio', { name: 'kg' });
  if (await plates.isVisible().catch(() => false)) await plates.click();
  const card = exercise.locator('.set-card').first();
  await card.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('40');
  await card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('5');
  await card.getByRole('button', { name: 'Log set' }).click();
  const unitQuestion = page.getByRole('dialog', { name: 'kg or lb?' });
  const status = page.locator('.save-status');
  await expect
    .poll(
      async () =>
        (await unitQuestion.isVisible()) || SET_SAVED.test((await status.textContent()) ?? ''),
    )
    .toBe(true);
  if (await unitQuestion.isVisible()) {
    await unitQuestion.locator('button[data-unit="Kilogram"]').click();
  }
  await expect(status).toHaveText(SET_SAVED);
  await skipRest(page);

  // Meanwhile the program's page says the try was started, and "Carry on" opens Day A's page, which carries on.
  await openProgramPage(page);
  await expect(foot(page).locator('[data-try-line]')).toHaveText(
    `You started Day A on ${dayWords(today)}.`,
  );
  const carryOn = foot(page).locator('[data-try-carry-on]');
  await expect(carryOn).toHaveText('Carry on');
  await expect(foot(page).locator('[data-try-day]')).toHaveCount(0);
  await checkPage(page, 'j1-17-page-try-started');
  await carryOn.click();
  await expect(page).toHaveURL(`/training/house-sessions/${dayASessionId}`);
  const sessionCarryOn = page.locator('[data-carry-on]');
  await expect(sessionCarryOn).toHaveText('Carry on');
  await expect(page.locator('[data-start-session]')).toHaveCount(0);
  await checkPage(page, 'j1-18-session-carry-on');
  await sessionCarryOn.click();
  await expect(page).toHaveURL(`/training/today?sessionId=${triedWorkoutId}`);

  // The finish.
  await expect(exercise.locator('.logged-set').first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Finish workout?' });
  await confirm.getByRole('button', { name: 'Confirm finish' }).click();
  await expect(page.getByRole('region', { name: 'Workout summary' })).toBeVisible({
    timeout: 30_000,
  });
  await checkPage(page, 'j1-19-try-finished');

  const history = await api<{
    items: { workoutExecutionId: string; name: string; programName: string | null }[];
  }>(page, 'GET', '/api/training/me/history', { tenantId });
  expect(history.body.items).toEqual([
    expect.objectContaining({
      workoutExecutionId: triedWorkoutId,
      name: 'Day A',
      programName: PROGRAM,
      isOwnWorkout: true,
    }),
  ]);
  expectQuiet();
});

test('after the try the page says “You tried Day A on {day}.” with “Open workout”; the session’s page from the shelf’s link says it was tried and offers no Start; a second start is answered in the server’s words (CX20b8, Q7 (a))', async () => {
  test.setTimeout(180_000);
  const { page } = current();
  await openProgramPage(page);
  await expect(foot(page).locator('[data-try-line]')).toHaveText(
    `You tried Day A on ${dayWords(today)}.`,
  );
  const openWorkout = foot(page).locator('[data-open-workout]');
  await expect(openWorkout).toHaveText('Open workout');
  await expect(openWorkout).toHaveAttribute('href', `/training/workouts/${triedWorkoutId}`);
  await expect(foot(page).locator('[data-try-day], [data-try-carry-on]')).toHaveCount(0);
  await checkPage(page, 'j1-20-page-tried');
  await openWorkout.click();
  await expect(page).toHaveURL(`/training/workouts/${triedWorkoutId}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Day A', {
    timeout: 30_000,
  });
  await checkPage(page, 'j1-21-tried-workout');

  // The shelf's link still leads to Day A's page, which says the try was used and offers no Start.
  await page.goto('/training/house-programs');
  await programCard(page, PROGRAM).locator('[data-try-day]').click();
  await expect(page).toHaveURL(`/training/house-sessions/${dayASessionId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
  await expect(page.locator('[data-foot-line]')).toHaveText(`You tried it on ${dayWords(today)}.`);
  await expect(page.locator('[data-start-session]')).toHaveCount(0);
  await expect(page.locator('[data-session-foot] [data-open-workout]')).toHaveAttribute(
    'href',
    `/training/workouts/${triedWorkoutId}`,
  );
  await checkPage(page, 'j1-22-session-tried');

  // A second start, forced past the screens: once a program (Q7 (a)), in the server's words.
  const again = await api<{ title?: string; detail?: string; code?: string }>(
    page,
    'POST',
    '/api/training/me/workouts',
    { tenantId: current().tenantId, body: { fromHouseSessionId: dayASessionId } },
  );
  expect(again.status, JSON.stringify(again.body)).toBe(409);
  expect(JSON.stringify(again.body)).toContain('try_day_used');
  expect(JSON.stringify(again.body)).toContain(TRIED_ALREADY);
  expectQuiet();
});

test('Zeina, read only: a day after her try the page says “You tried Day A on {day}.”, and her logbook holds that workout with the program named (CX46a)', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  await asZeina(browser, async (page) => {
    await openProgramPage(page);
    const yesterday = dayWords(addDays(today, -1));
    await expect(foot(page).locator('[data-try-line]')).toHaveText(
      `You tried Day A on ${yesterday}.`,
    );
    await expect(foot(page).locator('[data-open-workout]')).toHaveText('Open workout');
    await checkPage(page, 'j1-23-zeina-page');

    await page.goto('/training/program');
    const row = page
      .locator('li.history-item')
      .filter({ has: page.locator('.history-title strong', { hasText: /^Day A$/ }) });
    await expect(row.first()).toBeVisible({ timeout: 30_000 });
    await expect(row.first().locator('.history-meta')).toContainText(PROGRAM);
    await row.first().scrollIntoViewIfNeeded();
    await checkPage(page, 'j1-24-zeina-logbook');
  });
});

/** Zeina on a phone of her own, quiet throughout; nothing of hers is changed. */
async function asZeina(browser: Browser, work: (page: Page) => Promise<void>): Promise<void> {
  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    const zeinaErrors = watchConsoleErrors(page);
    await signIn(page, ACCOUNTS.houseTriedDayA);
    await work(page);
    expect(realErrors(zeinaErrors)).toEqual([]);
  } finally {
    await context.close();
  }
}
