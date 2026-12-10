import { randomUUID } from 'node:crypto';
import type { Browser, Locator, Page, Request } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  biggerText,
  checkPage,
  newContext,
  newTrainee,
  PHONE,
  type NewTrainee,
} from './journey-support';

/**
 * Journey 5 of the trainee fix plan's T24b, first half: words, "I'm fasting" and Me, walked live on T24a's demo at
 * 360 × 800 by a brand-new trainee on Free, then read on T24a's own trainees.
 *
 * 1. Typed addresses (CX03b1): /training opens Training, /nutrition opens Food, /checkins the Check-ins page with Max's
 *    card and Back to Today, /training/programs TB Gym's programs; none is a dead end.
 * 2. Today's Me link, the word under the initials, and Me (CX03b2): the plan line and who sees what is logged, the
 *    Account rows with TB Gym's WhatsApp between Membership and Your answers (CX30); Your answers as the first run
 *    kept them, one changed in its sheet and saved on the server (CX13b).
 * 3. "I'm fasting" (CX38a, CX38b): Me's switch, kept on this phone and never sent; its lines on Me, on Today's card
 *    and in the player (a workout of one's own started and discarded); none on Free's Food; Your answers keeps the
 *    person's own goal. Off again, nothing is left. On 10 Dec 2026 it is not Ramadan, so Today offers nothing.
 * 4. A newcomer's Training is the logbook and Progress reads in the house's order (CX42b, CX42c): the empty lines
 *    first, then one set of Back Squat logged and finished as the starting line, on the finish, in the logbook, on the
 *    workout's page and on Progress; a first weigh-in with its sparse chart, then Hide my weight line and Show (CX42d).
 * 5. At 200% text: Today, Me with the switch on, Your answers, Today with the lines, Training, Progress, Food and
 *    Check-ins; signing out and in again finds the switch off.
 * 6. Read only, each in a context of its own that is closed after: Sami on Pro (Today's plate line and Food's While
 *    you fast, the numbers' split and the goal line while fasting) and Mira on Max (Food's meal-plan line), each switch
 *    turned off again; Wael's logbook and lifts, Sami's weight line with its trend line and one change figure.
 *
 * One sign-up for the whole file (newTrainee makes the week's room and puts the figure back). The new trainee's own
 * rows change (answers, a discarded and a finished workout, kg chosen, a weigh-in, the weight line hidden then shown);
 * T24a's trainees change nothing on the server: the switch and Food's check answer live on the phone, in contexts
 * that are thrown away. The server's clock never moves.
 */
requireLive();

test.use(PHONE);

const NAME = 'Noura';
/** newTrainee's last name (journey-support.ts, signUpAndConfirm). */
const LAST_NAME = 'Live';

const FASTING_HINT =
  'Today suggests when to train around iftar, and to keep your first week lighter. Kept only on this phone: signing out turns it off.';
const ASK_DOCTOR =
  'Have diabetes, or take medicine for blood sugar or blood pressure? Ask your doctor before training while fasting.';
const STOP_LINE = 'Feel faint, shaky or confused? Stop training at once.';
const SOURCES =
  /^\s*Sources: Aspetar’s Ramadan guidelines \(opens in a new tab\)\s+·\s+The British Dietetic Association \(opens in a new tab\)\s*$/;
const ASPETAR = 'https://pubmed.ncbi.nlm.nih.gov/37682254/';
const BDA = 'https://www.bda.uk.com/resource/sport-and-exercise-during-ramadan.html';
const FASTING_TIME = 'Fasting: train 1 to 2 hours before iftar, or about 3 hours after.';
const WEEK_ONE = 'First week of fasting: keep your sessions lighter than usual.';
const WHATSAPP_CHAT = `https://wa.me/96170000000?text=${encodeURIComponent(
  'Hi TB Gym, I have a question about my membership.\n\nPlease don’t send health details on WhatsApp.',
)}`;
const FREE_CHECK =
  'Numbers aren’t right for everyone. If you’re pregnant or breastfeeding, take medicine for diabetes or another condition, or have had an eating disorder, please don’t use calorie numbers. A doctor or dietitian can set yours.';
const PRO_CHECK =
  'Numbers aren’t right for everyone. If you’re pregnant or breastfeeding, take medicine for diabetes or another condition, or have had an eating disorder, please don’t use calorie numbers. Your plate still works, and a doctor or dietitian can set yours.';
const MAX_LINE =
  'With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and Pro you train on your own.';
const MEAL_PLANS_LINE = 'Meal plans come with Max, coached by TB Gym.';
const UNIT_LINE =
  'Body weight and lifting weights start in this unit. You can switch inside a workout.';
const PLATE_LINE =
  'Your plate: half vegetables, a quarter protein, a quarter rice or bread. More in Food.';
const PLATE_LINE_FASTING =
  'Your plate while you fast: the same plate at iftar and suhoor, with protein at both. More in Food.';
const NEXT_TIME = 'Next time, these are the numbers to beat.';
const STARTING_LINE = 'Your starting line: 1 move, 1 set.';

/** Progress's sections in TB Gym's own space, by their data attribute, in the house's order (CX42c). */
const HOUSE_PARTS = ['lifts', 'period', 'workouts', 'weight-line', 'body', 'meal-plans'];

interface FirstRunRead {
  readonly due: boolean;
  readonly askPlace: boolean;
  readonly today: string;
  readonly weekStartsOn: string;
  readonly version: number | string;
  readonly answers: { readonly experience: string | null } | null;
}

/** Handed from part to part (one worker, serial). */
let trainee: NewTrainee | undefined;
/** The house's day when the first run ended, as the server read it. */
let houseDay = '';
/** Whether the first run asked where they train (it then keeps "At a gym"). */
let placeAsked = false;
/** The house's first day of the week, which orders Your days. */
let weekStartsOn = 'Monday';
let errors: string[] = [];

const dock = (page: Page): Locator => page.locator('app-client-tabs nav.client-tabs');
/** The dock's plate while it leads to Today (no session due on it). */
const plate = (page: Page): Locator => dock(page).locator('a[href="/"]');
const dockLink = (page: Page, name: string): Locator =>
  dock(page).getByRole('link', { name, exact: true });
const fastingBox = (page: Page): Locator => page.getByRole('checkbox', { name: 'I’m fasting' });
const answerRow = (page: Page, key: string): Locator =>
  page.locator(`[data-your-answers] li.row[data-answer="${key}"]`);
const accountRows = (page: Page): Locator =>
  page.getByRole('region', { name: 'Account', exact: true });
/** The browser's own line for a status the API answered is not a page error. */
const realErrors = (lines: string[]): string[] =>
  lines.filter((line) => !/Failed to load resource/.test(line));

function current(): NewTrainee {
  if (!trainee) throw new Error('No trainee: the journey’s sign-up failed in beforeAll.');
  return trainee;
}

/** The page stayed quiet since the last look. */
function expectQuiet(): void {
  expect(realErrors(errors.splice(0))).toEqual([]);
}

/** Today, drawn: the day's card heading is there. */
async function onToday(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
}

async function toToday(page: Page): Promise<void> {
  await plate(page).click();
  await onToday(page);
}

/** Me from Today's link at the top right (the dock holds no Me). */
async function toMe(page: Page): Promise<void> {
  await page.locator('a.today-me').click();
  await page.waitForURL((url) => url.pathname === '/me');
  await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
}

async function toYourAnswers(page: Page): Promise<void> {
  await accountRows(page).locator('a.row[href="/profile"]').click();
  await page.waitForURL((url) => url.pathname === '/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Your answers' })).toBeVisible();
  await expect(answerRow(page, 'goal')).toBeVisible();
}

async function toDock(page: Page, name: string, path: string): Promise<void> {
  await dockLink(page, name).click();
  await page.waitForURL((url) => url.pathname === path);
}

/** The requests that would change something on the server (anything but a GET to /api) while `act` runs. */
async function writesDuring(page: Page, act: () => Promise<void>): Promise<string[]> {
  const writes: string[] = [];
  const seen = (request: Request) => {
    const url = new URL(request.url());
    if (request.method() !== 'GET' && url.pathname.startsWith('/api/')) {
      writes.push(`${request.method()} ${url.pathname}`);
    }
  };
  page.on('request', seen);
  try {
    await act();
    // Room for anything sent after the tap.
    await page.waitForTimeout(1_000);
  } finally {
    page.off('request', seen);
  }
  return writes;
}

/** Turns Me's "I'm fasting" on or off by a tap; nothing may reach the server. */
async function setFasting(page: Page, on: boolean): Promise<void> {
  const box = fastingBox(page);
  const writes = await writesDuring(page, async () => {
    await box.click();
    if (on) await expect(box).toBeChecked();
    else await expect(box).not.toBeChecked();
  });
  expect(writes, 'the switch is kept on this phone alone').toEqual([]);
}

/** What this phone keeps of the switch for any account: `tb.me:<account id>:fasting` in either storage. */
async function keptFasting(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const values: string[] = [];
    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let index = 0; index < store.length; index++) {
        const key = store.key(index);
        if (key?.startsWith('tb.me:') && key.endsWith(':fasting')) {
          values.push(store.getItem(key) ?? '');
        }
      }
    }
    return values;
  });
}

/** Whether a house day falls in Ramadan by Umm al-Qura, as the app reads it (ramadan.ts). */
function inRamadan(day: string): boolean {
  const month = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
    calendar: 'islamic-umalqura',
    numberingSystem: 'latn',
    timeZone: 'UTC',
    month: 'numeric',
  })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((part) => part.type === 'month')?.value;
  return month === '9';
}

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The first run's Tuesday and Saturday as Your answers words them, from the house's first day. */
function daysInWeekOrder(start: string): string {
  const at = (day: string) => (WEEK.indexOf(day) - WEEK.indexOf(start) + 7) % 7;
  return at('Tuesday') < at('Saturday') ? 'Tue, Sat' : 'Sat, Tue';
}

/** Progress's top-level parts in the order drawn, by data attribute (any other child by its tag). */
async function houseOrder(page: Page): Promise<string[]> {
  return page
    .locator('.house-sections')
    .evaluate(
      (root, parts) =>
        Array.from(root.children).map(
          (child) =>
            parts.find((part) => child.hasAttribute(`data-${part}`)) ?? child.tagName.toLowerCase(),
        ),
      HOUSE_PARTS,
    );
}

// The player, as journey-gym-floor.e2e.ts drives it.
const isSetSave = (url: URL): boolean =>
  /^\/api\/training\/me\/workouts\/[^/]+\/sets\/[^/]+$/.test(url.pathname);
const isSetAdd = (url: URL): boolean =>
  /^\/api\/training\/me\/workouts\/[^/]+\/exercises\/[^/]+\/sets$/.test(url.pathname);
const setCards = (page: Page): Locator => page.locator('section.workout-exercise .set-card');

/** Today's start card: "Start a workout" opens an empty workout of one's own in the player. */
async function startOwnWorkout(page: Page): Promise<void> {
  const card = page.locator('section.today-card');
  await expect(card.getByRole('heading', { name: 'Your workout' })).toBeVisible();
  await card.getByRole('button', { name: 'Start a workout' }).click();
  await playerOpened(page);
}

async function playerOpened(page: Page): Promise<void> {
  await page.waitForURL(
    (url) => url.pathname === '/training/today' && url.searchParams.has('sessionId'),
  );
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
  await expect(page.getByRole('heading', { level: 2, name: 'No exercises yet' })).toBeVisible();
}

/** The empty player's Discard: asked once, nothing kept, back on Today. */
async function discardWorkout(page: Page): Promise<void> {
  await page.locator('.player-actions').getByRole('button', { name: 'Discard workout' }).click();
  const question = page.getByRole('dialog', { name: 'Discard this workout?' });
  await expect(question).toContainText('Nothing in it is kept.');
  await question.getByRole('button', { name: 'Discard workout' }).click();
  await onToday(page);
  await expect(page.locator('app-toast-host')).toContainText('Workout discarded.');
}

/** The picker: one of TB Gym's exercises added with its first set, then Done. */
async function addExercise(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add an exercise' });
  const setAdded = page.waitForResponse(
    (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
  );
  await picker.getByRole('button', { name: `Add ${name}`, exact: true }).click();
  expect((await setAdded).status()).toBeLessThan(300);
  await expect(
    picker.getByRole('button', { name: `Add ${name} again`, exact: true }),
  ).toBeVisible();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

/** kg on the player's plates choice, so "kg or lb?" (journey 1's) stays out of this journey. */
async function chooseKilograms(page: Page): Promise<void> {
  const kg = page
    .getByRole('group', { name: 'Your gym’s plates: kg or lb' })
    .getByRole('radio', { name: 'kg' });
  await kg.click();
  await expect(kg).toBeChecked();
}

/** A context of its own for one of T24a's trainees, signed in on a phone, closed after `work`. */
async function asHouseTrainee(
  browser: Browser,
  email: string,
  work: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    const seen = watchConsoleErrors(page);
    await signIn(page, email);
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(page.locator('a.today-me')).toBeVisible({ timeout: 30_000 });
    await work(page);
    expect(realErrors(seen)).toEqual([]);
  } finally {
    await context.close();
  }
}

test.describe('a new trainee on Free', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    // The first run is ended through its API with answers and no program, as "Just log my workouts" after the
    // questions ends it, so Your answers has something to show (journey 1 walks the first run itself).
    trainee = await newTrainee(browser, { firstName: NAME, endFirstRun: false });
    errors = watchConsoleErrors(trainee.page);
    const { page, tenantId } = trainee;
    const run = await api<FirstRunRead>(page, 'GET', '/api/client-profile/me/first-run', {
      tenantId,
    });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(run.body.due).toBe(true);
    houseDay = run.body.today;
    placeAsked = run.body.askPlace;
    weekStartsOn = run.body.weekStartsOn;
    const ended = await api(page, 'POST', '/api/client-profile/me/first-run', {
      tenantId,
      body: {
        answers: {
          experience: 'UnderAYear',
          place: placeAsked ? 'Gym' : null,
          days: ['Tuesday', 'Saturday'],
          goal: 'LoseFat',
        },
        starterListingId: null,
        startsOn: null,
        version: run.body.version,
        idempotencyKey: randomUUID(),
      },
    });
    expect(ended.status, JSON.stringify(ended.body)).toBe(200);
    await page.goto('/');
    await onToday(page);
  });

  test.afterAll(async () => {
    await trainee?.context.close();
  });

  test('typed addresses open the trainee’s own pages, each with a way on (CX03b1)', async () => {
    const { page } = current();

    // /training: Training, a trainee's own workouts.
    await page.goto('/training');
    await page.waitForURL((url) => url.pathname === '/training/program');
    await expect(page.getByRole('heading', { level: 1, name: 'Training' })).toBeVisible();
    await expect(page.locator('.training .page-head .kicker')).toHaveText('Your workouts');
    await expect(page.locator('[data-own-row]')).toBeVisible({ timeout: 30_000 });
    await expect.soft(dockLink(page, 'Training')).toHaveAttribute('aria-current', 'page');
    await checkPage(page, 'j5-01-typed-training');

    // /nutrition: Food, with Free's check before any number, and no plate guide on Free.
    await page.goto('/nutrition');
    await page.waitForURL((url) => url.pathname === '/food');
    await expect(page.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible();
    await expect(page.locator('#food-check-words')).toHaveText(FREE_CHECK);
    await expect(page.locator('[data-plate-guide]')).toHaveCount(0);
    await checkPage(page, 'j5-02-typed-nutrition');

    // /checkins: the trainee's own Check-ins, Max's card in place of a lede, and the way back to Today.
    await page.goto('/checkins');
    await page.waitForURL((url) => url.pathname === '/checkins/me');
    await expect(page.getByRole('heading', { level: 1, name: 'Check-ins' })).toBeVisible();
    const card = page.locator('app-max-feature-card');
    await expect(card.getByRole('heading', { name: 'Check-ins come with Max' })).toBeVisible();
    await expect(card).toContainText(MAX_LINE);
    await expect(page.locator('.checkins-home .page-lede')).toHaveCount(0);
    await checkPage(page, 'j5-03-typed-checkins');
    await card.getByRole('link', { name: 'Back to Today' }).click();
    await onToday(page);

    // /training/programs: the staff's address opens TB Gym's programs for a trainee of the house.
    await page.goto('/training/programs');
    await page.waitForURL((url) => url.pathname === '/training/house-programs');
    await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
    await expect(page.locator('app-house-programs li.program').first()).toBeVisible({
      timeout: 30_000,
    });
    await expect.soft(dockLink(page, 'Programs')).toHaveAttribute('aria-current', 'page');
    await checkPage(page, 'j5-04-typed-programs');
    expectQuiet();
  });

  test('Today’s Me and Me: the plan line, TB Gym’s WhatsApp, and Your answers with one changed (CX03b2, CX30, CX13b)', async () => {
    const { page, tenantId } = current();

    // Today: the initials with "Me" under them, named for the person; no coach in the house.
    await toToday(page);
    const me = page.locator('a.today-me');
    await expect(page.getByRole('link', { name: `Me: ${NAME} ${LAST_NAME}` })).toBeVisible();
    await expect(me.locator('.today-me-word')).toHaveText('Me');
    await expect(me.locator('.today-me-word')).toHaveAttribute('aria-hidden', 'true');
    await expect.soft(me.locator('app-avatar')).toContainText('NL');
    await expect(page.locator('.today-coach')).toHaveCount(0);
    await checkPage(page, 'j5-05-today');

    // Me: the plan where a coach would be, and who sees what is logged.
    await toMe(page);
    const plan = page.locator('[data-self-directed]');
    await expect(plan.locator('[data-house-tier]')).toHaveText('Free · training with TB Gym');
    await expect(plan.locator('[data-who-sees]')).toHaveText(
      'TB Gym’s coach can see what you log: workouts, weigh-ins, measurements and photos.',
    );

    // The Account rows: Membership, TB Gym's WhatsApp (one row, a ready chat in a new tab), Your answers.
    const account = accountRows(page);
    const whatsApp = account.locator('a[data-whatsapp-row]');
    await expect(whatsApp).toBeVisible({ timeout: 30_000 });
    await expect(whatsApp).toHaveCount(1);
    await expect(whatsApp.locator('strong')).toHaveText('Questions about your plan or paying?');
    await expect(whatsApp.locator('small')).toHaveText(
      'WhatsApp TB Gym at +96170000000 · Every day, 9:00 to 21:00',
    );
    await expect(whatsApp).toHaveAttribute('href', WHATSAPP_CHAT);
    await expect(whatsApp).toHaveAttribute('target', '_blank');
    await expect(whatsApp).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(account.locator('[data-whatsapp-item] .row-note')).toHaveText(
      'Please don’t send health details on WhatsApp.',
    );
    const hrefs = await account
      .locator('li:not([hidden]) a.row')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(hrefs.slice(0, 3)).toEqual(['/plan', WHATSAPP_CHAT, '/profile']);
    await expect(account.locator('a.row[href="/plan"] strong')).toHaveText('Membership');
    await expect(account.locator('a.row[href="/profile"] strong')).toHaveText('Your answers');
    await expect(account.locator('a.row[href="/profile"] small')).toHaveText(
      'What you told TB Gym, and your details',
    );

    // Preferences: the unit not chosen yet, and "I'm fasting" off with its hint as the box's description.
    await expect(page.getByText('Not chosen yet · asked at your first weighted set')).toBeVisible();
    await expect(fastingBox(page)).not.toBeChecked();
    await expect(fastingBox(page)).toHaveAccessibleDescription(FASTING_HINT);
    await expect(page.locator('[data-fasting-lines]')).toHaveCount(0);
    await checkPage(page, 'j5-06-me');

    // Your answers: what the first run kept, each with what it is used for.
    await toYourAnswers(page);
    await expect(page).toHaveTitle('Your answers | TB Gym');
    await expect(page.locator('.page .lede')).toHaveText(
      'What you told TB Gym, and what each answer is used for.',
    );
    const keys = await page
      .locator('[data-your-answers] li.row')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-answer')));
    expect(keys).toEqual(
      placeAsked
        ? ['experience', 'place', 'days', 'goal', 'unit']
        : ['experience', 'days', 'goal', 'unit'],
    );
    await expect(answerRow(page, 'experience').locator('.label')).toHaveText('You’ve trained');
    await expect(answerRow(page, 'experience').locator('.value')).toHaveText('Under a year');
    await expect(answerRow(page, 'experience').locator('.use')).toHaveText(
      'Used to pick your program',
    );
    if (placeAsked) {
      await expect(answerRow(page, 'place').locator('.value')).toHaveText('At a gym');
    }
    // Short day names in the house's week order (Tue before Sat from a Sunday or Monday start).
    await expect(answerRow(page, 'days').locator('.value')).toHaveText(
      daysInWeekOrder(weekStartsOn),
    );
    await expect(answerRow(page, 'goal').locator('.value')).toHaveText('To lose fat');
    await expect(answerRow(page, 'goal').locator('.use')).toHaveText(
      'Used to explain your program',
    );
    await expect(answerRow(page, 'unit').locator('.value')).toHaveText('Not chosen yet');
    await expect(answerRow(page, 'unit').locator('.use')).toHaveText(
      'Asked at your first weighted set',
    );
    await expect
      .soft(page.locator('[data-answer-the-questions]'))
      .toHaveText('Answer the questions');
    await checkPage(page, 'j5-07-your-answers');

    // One changed: how long they've trained, in its sheet, with the current answer marked.
    await answerRow(page, 'experience')
      .getByRole('button', { name: 'Change how long you’ve trained' })
      .click();
    const sheet = page.getByRole('dialog', { name: 'How long have you trained?' });
    await expect(sheet.locator('button.choice[aria-pressed="true"]')).toHaveText('Under a year');
    const choice = sheet.getByRole('button', { name: 'One to three years', exact: true });
    await choice.click();
    await expect(choice).toHaveAttribute('aria-pressed', 'true');
    await checkPage(page, 'j5-08-answer-sheet');
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === '/api/client-profile/me/answers',
    );
    await sheet.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await saved).status()).toBe(200);
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('app-toast-host')).toContainText('Your answer was saved.');
    await expect(answerRow(page, 'experience').locator('.value')).toHaveText('One to three years');
    // Kept on the server, as the first run reads it.
    const run = await api<FirstRunRead>(page, 'GET', '/api/client-profile/me/first-run', {
      tenantId,
    });
    expect(run.body.answers?.experience).toBe('OneToThreeYears');
    await checkPage(page, 'j5-09-answer-saved');

    // Back to Me by the page's own link.
    await page.locator('a.back').click();
    await page.waitForURL((url) => url.pathname === '/me');
    expectQuiet();
  });

  test('I’m fasting: Me’s switch kept on this phone alone, its lines on Today and in the player, none on Free’s Food; off leaves nothing (CX38a, CX38b)', async () => {
    test.setTimeout(180_000);
    const { page } = current();

    // Before: no lines, and no offer outside Ramadan (10 Dec 2026 is not Ramadan by Umm al-Qura).
    await toToday(page);
    await expect(page.locator('app-fasting-day')).toHaveCount(0);
    await expect(page.locator('[data-fasting-ask]')).toHaveCount(inRamadan(houseDay) ? 1 : 0);

    // On, from Me: its two lines and the sources, kept on this phone as the house day it was turned on.
    await toMe(page);
    await setFasting(page, true);
    const lines = page.locator('[data-fasting-lines]');
    await expect(lines.locator(':scope > p')).toHaveText([ASK_DOCTOR, STOP_LINE, SOURCES]);
    await expect(
      lines.getByRole('link', { name: 'Aspetar’s Ramadan guidelines (opens in a new tab)' }),
    ).toHaveAttribute('href', ASPETAR);
    await expect(
      lines.getByRole('link', { name: 'The British Dietetic Association (opens in a new tab)' }),
    ).toHaveAttribute('href', BDA);
    expect(await keptFasting(page)).toEqual([houseDay]);
    await checkPage(page, 'j5-10-me-fasting-on');

    // Your answers keeps the person's own goal while fasting (L95): only the other lines change.
    await toYourAnswers(page);
    await expect(answerRow(page, 'goal').locator('.value')).toHaveText('To lose fat');
    await checkPage(page, 'j5-11-answers-while-fasting');

    // Today: when to train around iftar, and the first week lighter; no "lose fat" anywhere.
    await toToday(page);
    const day = page.locator('app-fasting-day');
    await expect(day.locator('[data-fasting-time]')).toHaveText(FASTING_TIME);
    await expect(day.locator('[data-fasting-week-one]')).toHaveText(WEEK_ONE);
    await expect(page.locator('main')).not.toContainText(/los(e|ing) fat/i);
    await checkPage(page, 'j5-12-today-fasting');

    // The player: the stop line in a workout of one's own, a note and not an alert; then discarded.
    await startOwnWorkout(page);
    const note = page.locator('[data-fasting-line]');
    await expect(note).toHaveText(STOP_LINE);
    await expect(note).toHaveAttribute('role', 'note');
    await expect(page.locator('[data-stop-line]')).toHaveCount(0);
    await checkPage(page, 'j5-13-player-fasting');
    await discardWorkout(page);

    // Food on Free: no plate guide, so no While you fast, no split and no iftar or suhoor at all.
    await toDock(page, 'Food', '/food');
    await expect(page.locator('#food-check-words')).toHaveText(FREE_CHECK);
    await expect(page.locator('[data-food-foot]')).toBeVisible();
    await expect(
      page.locator(
        '[data-plate-fasting], [data-fasting-split], [data-meal-plan-fasting], [data-plate-guide]',
      ),
    ).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/iftar|suhoor/i);
    await checkPage(page, 'j5-14-food-free-fasting');
    // Past the check (answered on this phone alone), Free's day and log read as on any day: no fasting line, no
    // split, no iftar or suhoor (CX38b: Free's log does not change).
    await page.locator('[data-none-apply]').click();
    await expect(page.locator('#food-day-heading')).toBeFocused({ timeout: 30_000 });
    await expect(page.locator('[data-day]')).toBeVisible();
    await expect(
      page.locator(
        '[data-plate-fasting], [data-fasting-split], [data-meal-plan-fasting], [data-plate-guide]',
      ),
    ).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/iftar|suhoor/i);
    await checkPage(page, 'j5-14b-food-free-day-fasting');

    // Off from Me: nothing sent, the lines gone from Me and Today, the phone keeping only "off".
    await toToday(page);
    await toMe(page);
    await setFasting(page, false);
    await expect(page.locator('[data-fasting-lines]')).toHaveCount(0);
    expect(await keptFasting(page)).toEqual(['off']);
    await toToday(page);
    await expect(page.locator('app-fasting-day')).toHaveCount(0);
    await checkPage(page, 'j5-15-today-fasting-off');
    expectQuiet();
  });

  test('a newcomer’s Training is the logbook and Progress reads in the house’s order; the first workout is the starting line; the weight line hides and shows (CX42b, CX42c, CX42d)', async () => {
    test.setTimeout(240_000);
    const { page, tenantId } = current();

    // Training on day one: the row of actions alone, the logbook's empty line, no empty state.
    await toDock(page, 'Training', '/training/program');
    const row = page.locator('[data-own-row]');
    await expect(row.locator('[data-start-own]')).toHaveText('Start a workout', {
      timeout: 30_000,
    });
    await expect(row.locator('[data-start-own]')).toHaveClass(/tb-button--filled/);
    await expect(row.locator('[data-browse-pool]')).toHaveText('Browse exercises');
    await expect(row.locator('[data-browse-pool]')).toHaveClass(/tb-button--outlined/);
    await expect(page.locator('#history-heading')).toHaveText('Your logbook');
    await expect(page.locator('.empty-line')).toHaveText(
      'Each workout you finish is kept here, with its sets and any records. Your first one sets your starting line.',
    );
    await expect(page.locator('.training app-empty-state')).toHaveCount(0);
    await expect(page.locator('.history-item')).toHaveCount(0);
    await checkPage(page, 'j5-16-training-day-one');

    // Progress on day one: lifts first, the period, no workouts yet, the weight line, then the optional parts.
    await toDock(page, 'Progress', '/progress/dashboard');
    await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
    await expect(page.locator('.progress-page .page-head p')).toHaveText(
      'Small entries add up. See what has changed.',
    );
    const lifts = page.locator('[data-lifts]');
    await expect(lifts.locator('#records-heading')).toHaveText('Your lifts', { timeout: 30_000 });
    await expect(lifts.locator('.lead-line')).toHaveText(
      'After your first workout, each move’s starting line shows here.',
    );
    await expect(page.locator('[data-meal-plans]')).toBeVisible();
    await expect
      .poll(() => houseOrder(page))
      .toEqual(['lifts', 'period', 'weight-line', 'body', 'meal-plans']);
    const range = page.getByRole('group', { name: 'Chart range' });
    await expect(range.getByRole('button')).toHaveText(['4 w', '12 w', 'All']);
    await expect(range.getByRole('button', { name: '12 w' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('[data-reach]')).toHaveCount(0);
    const weight = page.locator('[data-weight-line]');
    await expect(weight.locator('#weight-heading')).toHaveText('Your weight line');
    await expect(weight.locator('[data-weigh-in-optional]')).toHaveText(
      'Weighing in is optional. Once a week, at the same time of day, is enough to draw your line.',
    );
    await expect(weight.locator('[data-hide-weight-line]')).toHaveCount(0);
    await expect(weight.getByRole('button', { name: '+ Log weight' })).toBeVisible();
    const body = page.locator('[data-body]');
    await expect(body.locator('h2')).toHaveText(/^\s*Measure\u00AD?ments and photos\s*$/);
    await expect(body.locator('.lead-line')).toHaveText('Optional. Add them only if you want to.');
    await expect(body.locator('[data-add-measurements]')).toBeVisible();
    await expect(body.locator('[data-add-photos]')).toBeVisible();
    await expect(page.locator('[data-meal-plans]')).toContainText(MEAL_PLANS_LINE);
    await expect(page.locator('[data-meal-plans] [data-open-food]')).toHaveText('Open Food');
    // No capital labels in TB Gym's own space: neither THE LONG VIEW nor a section's eyebrow.
    await expect(page.locator('.progress-page .eyebrow')).toHaveCount(0);
    await checkPage(page, 'j5-17-progress-day-one');

    // Open Training, then the row's Start a workout: no fasting line now it is off.
    await lifts.locator('[data-open-training]').click();
    await page.waitForURL((url) => url.pathname === '/training/program');
    await page.locator('[data-own-row] [data-start-own]').click();
    await playerOpened(page);
    await expect(page.locator('[data-fasting-line]')).toHaveCount(0);

    // One set of Back Squat, 40 kg × 5, then Finish: the finish names the starting line.
    await addExercise(page, 'Back Squat');
    await chooseKilograms(page);
    const card = setCards(page).first();
    await card.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('40');
    await card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('5');
    const setSaved = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && isSetSave(new URL(response.url())),
    );
    await card.getByRole('button', { name: 'Log set' }).click();
    expect((await setSaved).status()).toBe(200);
    await expect(card.locator('.logged-set')).toHaveText('40 kg × 5');
    // The rest that follows a set of one's own is skipped, so Finish has the room.
    await page
      .getByRole('timer', { name: 'Rest timer' })
      .getByRole('button', { name: 'Skip' })
      .click({ timeout: 5_000 })
      .catch(() => undefined);
    await page.getByRole('button', { name: 'Finish workout' }).click();
    await page
      .getByRole('dialog', { name: 'Finish workout?' })
      .getByRole('button', { name: 'Confirm finish' })
      .click();
    const summary = page.getByRole('region', { name: 'Workout summary' });
    await expect(summary.locator('[data-starting-heading]')).toHaveText(STARTING_LINE, {
      timeout: 30_000,
    });
    await expect(summary.locator('[data-finish-line]')).toHaveText(/^\s*.+ · 1 set · 1 move\s*$/);
    await expect(summary.locator('.start-list li')).toHaveCount(1);
    await expect(summary.locator('.start-list li .start-exercise')).toHaveText('Back Squat');
    await expect(summary.locator('.start-list li .start-figures')).toHaveText('1 set · 40 kg × 5');
    await expect(summary.locator('.start-next')).toHaveText(NEXT_TIME);
    await checkPage(page, 'j5-18-finished');
    await summary.locator('a.finish-home').click();
    await onToday(page);

    // The logbook: the workout, its sets, "Your own workout", its starting line, and no record marked.
    await toDock(page, 'Training', '/training/program');
    const items = page.locator('.history-item');
    await expect(items).toHaveCount(1, { timeout: 30_000 });
    const item = items.first();
    await expect(item.locator('.history-title strong')).toHaveText('Your workout');
    await expect(item.locator('.history-meta')).toContainText('1 of 1 sets');
    await expect(item.locator('.history-meta')).toContainText('Your own workout');
    await expect(item.locator('[data-starting-line]')).toHaveText(STARTING_LINE);
    await expect(item.locator('.records')).toHaveCount(0);
    // The logbook's empty line is gone (Your routines keeps its own "None yet.": nothing was saved as one).
    await expect(page.getByText(/^\s*Each workout you finish is kept here/)).toHaveCount(0);
    await checkPage(page, 'j5-19-logbook');

    // The workout's own page says the same starting line; its back link is Training.
    await item.locator('a[data-open-workout]').click();
    await page.waitForURL((url) => url.pathname.startsWith('/training/workouts/'));
    const starting = page.locator('section[data-starting-lines]');
    await expect(starting.locator('#past-starting-heading')).toHaveText(STARTING_LINE, {
      timeout: 30_000,
    });
    await expect(starting.locator('.start-exercise')).toHaveText('Back Squat');
    await expect(starting.locator('.start-figures')).toHaveText('1 set · 40 kg × 5');
    await checkPage(page, 'j5-20-past-workout');
    await page.locator('a.back').click();
    await page.waitForURL((url) => url.pathname === '/training/program');

    // Progress: "Your starting line" with the numbers to beat, and Your workouts drawn once it holds one.
    await toDock(page, 'Progress', '/progress/dashboard');
    await expect(lifts.locator('#records-heading')).toHaveText('Your starting line', {
      timeout: 30_000,
    });
    const line = lifts.locator('[data-starting-lines] li');
    await expect(line).toHaveCount(1);
    await expect(line.locator('.record-lift')).toHaveText('Back Squat');
    await expect(line.locator('.record-line strong')).toHaveText('best 40 kg × 5');
    await expect(lifts.locator('[data-next-time]')).toHaveText(NEXT_TIME);
    await expect(page.locator('[data-workouts] [data-own-workouts] strong')).toHaveText('1');
    await expect.poll(() => houseOrder(page)).toEqual(HOUSE_PARTS);
    await checkPage(page, 'j5-21-progress-starting-line');

    // A first weigh-in. No body-data question while no consent version is in force (T24a publishes none).
    const consent = await api<{ due: boolean }>(page, 'GET', '/api/progress/me/body-data-consent', {
      tenantId,
    });
    expect(consent.status, JSON.stringify(consent.body)).toBe(200);
    expect(consent.body.due, 'a body-data consent version is in force; T24a leaves none').toBe(
      false,
    );
    await weight.getByRole('button', { name: '+ Log weight' }).click();
    const sheet = page.getByRole('dialog', { name: 'Log weight' });
    await expect(sheet).toContainText(
      'The same time of day, such as the morning, makes weights easier to compare.',
    );
    await sheet.getByRole('spinbutton', { name: 'Weight', exact: true }).fill('72.5');
    // kg, the unit the player made the account's.
    await expect.soft(sheet.getByRole('radio', { name: 'kg' })).toBeChecked();
    await checkPage(page, 'j5-22-log-weight');
    const logged = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/progress/me/bodyweight',
    );
    await sheet.getByRole('button', { name: 'Save weight' }).click();
    expect((await logged).status()).toBeLessThan(300);
    // No document in force, so Save asked nothing (the sheet's yes asks only while one is due, CX43b).
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('app-toast-host')).toContainText('Weight logged for today.');
    await expect(weight.locator('[data-figure]')).toHaveText('72.5');
    await expect(weight.locator('.context')).toHaveText(
      /^\s*Last weighed \d{1,2} [A-Z][a-z]{2} · 1 weigh-in in this period\s*$/,
    );
    const chart = weight.locator('app-trend-chart');
    await expect(chart.locator('.hint')).toHaveText('Log 2 more weigh-ins to see your trend line.');
    await expect(chart.locator('.legend')).not.toContainText('Trend estimate');
    await expect(chart.locator('.readings')).toHaveCount(0);
    await expect(weight.locator('[data-hide-weight-line]')).toHaveText('Hide my weight line');
    await expect(weight.locator('app-disclosure.all-entries')).toBeVisible();
    await checkPage(page, 'j5-23-weight-logged');

    // Hide my weight line: saved on the account, nothing of the weight drawn, + Log weight kept, focus on the heading.
    const hidden = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === '/api/auth/me/weight-line',
    );
    await weight.locator('[data-hide-weight-line]').click();
    expect((await hidden).status()).toBe(200);
    await expect(weight.locator('[data-weight-hidden]')).toHaveText('Your weight line is hidden.');
    await expect(weight.locator('[data-figure]')).toHaveCount(0);
    await expect(weight.locator('app-trend-chart')).toHaveCount(0);
    await expect(weight.locator('app-disclosure.all-entries')).toHaveCount(0);
    await expect(weight.getByRole('button', { name: '+ Log weight' })).toBeVisible();
    await expect(weight.locator('#weight-heading')).toBeFocused();
    await checkPage(page, 'j5-24-weight-hidden');

    // Still hidden after a reload; Show my weight line brings it all back.
    await page.reload();
    await expect(weight.locator('[data-weight-hidden]')).toBeVisible({ timeout: 30_000 });
    const shown = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new URL(response.url()).pathname === '/api/auth/me/weight-line',
    );
    await weight.locator('[data-show-weight-line]').click();
    expect((await shown).status()).toBe(200);
    await expect(weight.locator('[data-figure]')).toHaveText('72.5');
    await expect(weight.locator('[data-hide-weight-line]')).toBeVisible();
    await expect(weight.locator('[data-weight-hidden]')).toHaveCount(0);
    await expect(weight.locator('#weight-heading')).toBeFocused();
    await checkPage(page, 'j5-25-weight-shown');
    expectQuiet();
  });

  test('at 200% text: Today, Me with the switch on, Your answers, Training, Progress, Food and Check-ins; signing out and in finds the switch off', async () => {
    test.setTimeout(240_000);
    const { page, email, password } = current();
    await biggerText(page);

    await toToday(page);
    await checkPage(page, 'j5-30-today-200');

    // Me: the unit now chosen (kg, in the player), and the switch on with its lines.
    await toMe(page);
    await expect.soft(page.getByText(UNIT_LINE)).toBeVisible();
    await setFasting(page, true);
    await expect(page.locator('[data-fasting-lines]')).toBeVisible();
    await checkPage(page, 'j5-31-me-fasting-200');

    await toYourAnswers(page);
    await expect.soft(answerRow(page, 'unit').locator('.value')).toHaveText('kg');
    await expect.soft(answerRow(page, 'unit').locator('.use')).toHaveText(UNIT_LINE);
    await expect(answerRow(page, 'goal').locator('.value')).toHaveText('To lose fat');
    await checkPage(page, 'j5-32-answers-200');

    await toToday(page);
    await expect(page.locator('app-fasting-day [data-fasting-time]')).toHaveText(FASTING_TIME);
    await checkPage(page, 'j5-33-today-fasting-200');

    await toDock(page, 'Training', '/training/program');
    await expect(page.locator('.history-item')).toHaveCount(1, { timeout: 30_000 });
    await checkPage(page, 'j5-34-training-200');

    await toDock(page, 'Progress', '/progress/dashboard');
    await expect(page.locator('[data-weight-line] [data-figure]')).toHaveText('72.5', {
      timeout: 30_000,
    });
    await checkPage(page, 'j5-35-progress-200');

    // Food's check was answered on this phone while fasting: the day itself.
    await toDock(page, 'Food', '/food');
    await expect(page.locator('[data-day] #food-day-heading')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#food-check-words')).toHaveCount(0);
    await checkPage(page, 'j5-36-food-200');

    await page.goto('/checkins');
    await page.waitForURL((url) => url.pathname === '/checkins/me');
    await expect(
      page
        .locator('app-max-feature-card')
        .getByRole('heading', { name: 'Check-ins come with Max' }),
    ).toBeVisible();
    await checkPage(page, 'j5-37-checkins-200');

    // Sign out: the phone forgets the switch; signed in again it is off.
    await toToday(page);
    await toMe(page);
    expectQuiet();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL((url) => url.pathname === '/auth/sign-in', { timeout: 30_000 });
    expect(await keptFasting(page)).toEqual([]);
    await signIn(page, email, password);
    await onToday(page);
    await expect(page.locator('app-fasting-day')).toHaveCount(0);
    await toMe(page);
    await expect(fastingBox(page)).not.toBeChecked();
    await expect(page.locator('[data-fasting-lines]')).toHaveCount(0);
    await checkPage(page, 'j5-38-me-signed-in-again-200');
    expectQuiet();
  });
});

test.describe('T24a’s trainees, read only', () => {
  test('Sami on Pro and Mira on Max: I’m fasting on Today’s plate line and on Food, then off (CX38b)', async ({
    browser,
  }) => {
    test.setTimeout(240_000);

    await asHouseTrainee(browser, ACCOUNTS.housePro, async (page) => {
      const plateLine = page.locator('[data-plate-line]');
      await expect(plateLine).toHaveText(PLATE_LINE, { timeout: 30_000 });
      await checkPage(page, 'j5-40-sami-today');

      // On from Me, then back: the plate line names iftar and suhoor.
      await toMe(page);
      await setFasting(page, true);
      await page.goBack();
      await expect(plateLine).toHaveText(PLATE_LINE_FASTING, { timeout: 30_000 });
      await checkPage(page, 'j5-41-sami-today-fasting');

      // More in Food: While you fast above the plate, the goal line kept to strength, the check still first.
      await plateLine.getByRole('link', { name: 'More in Food' }).click();
      await page.waitForURL((url) => url.pathname === '/food');
      const fast = page.locator('[data-plate-fasting]');
      await expect(fast.getByRole('heading', { name: 'While you fast' })).toBeVisible({
        timeout: 30_000,
      });
      await expect(fast.locator('[data-plate-fasting-lines] li')).toHaveText([
        'Iftar: break your fast, then fill your plate as usual.',
        'Suhoor: the same plate, with protein. Try not to miss it.',
        'Drink water through the evening, between iftar and suhoor.',
      ]);
      await expect(
        fast.getByRole('link', { name: 'Aspetar’s Ramadan guidelines (opens in a new tab)' }),
      ).toHaveAttribute('href', ASPETAR);
      await expect(
        fast.getByRole('link', { name: 'The British Dietetic Association (opens in a new tab)' }),
      ).toHaveAttribute('href', BDA);
      await expect(page.locator('[data-goal-line]')).toHaveText(['Keep your strength this month']);
      await expect(page.locator('#food-check-words')).toHaveText(PRO_CHECK);
      await checkPage(page, 'j5-42-sami-food-fasting');

      // None of these apply (kept on this phone alone): the numbers, split between iftar and suhoor.
      await page.locator('[data-none-apply]').click();
      await expect(page.locator('[data-fasting-split]')).toHaveText(
        'While you fast, split it between iftar and suhoor, with protein at both.',
        { timeout: 30_000 },
      );
      // The month's one goal line still stands; "lose fat" stays only in the pregnancy caution, for everyone.
      await expect(page.locator('[data-goal-line]')).toHaveText(['Keep your strength this month']);
      await checkPage(page, 'j5-43-sami-food-numbers-fasting');

      // Off again: the plain plate line, and Food's goal lines as they were.
      await page.goBack();
      await expect(plateLine).toBeVisible({ timeout: 30_000 });
      await toMe(page);
      await setFasting(page, false);
      await page.goBack();
      await expect(plateLine).toHaveText(PLATE_LINE, { timeout: 30_000 });
      await plateLine.getByRole('link', { name: 'More in Food' }).click();
      await page.waitForURL((url) => url.pathname === '/food');
      await expect(page.locator('[data-goal-line]')).toHaveText(
        [
          'Losing fat? Start each meal with the vegetables and the protein.',
          'Building muscle? Have a palm or two of protein at every meal.',
        ],
        { timeout: 30_000 },
      );
      await expect(page.locator('[data-plate-fasting], [data-fasting-split]')).toHaveCount(0);
      await checkPage(page, 'j5-44-sami-food-off');
    });

    await asHouseTrainee(browser, ACCOUNTS.houseMax, async (page) => {
      await toMe(page);
      await setFasting(page, true);
      await page.goBack();
      await expect(page.locator('[data-plate-line]')).toHaveText(PLATE_LINE_FASTING, {
        timeout: 30_000,
      });
      // Max's meal plan: the coach does not see the switch, so Food says to tell them.
      await toDock(page, 'Food', '/food');
      await expect(page.locator('[data-meal-plan] [data-meal-plan-fasting]')).toHaveText(
        'Your coach doesn’t see I’m fasting. Tell them in Messages, so your meal plan fits.',
        { timeout: 30_000 },
      );
      await expect(page.locator('[data-plate-fasting]')).toBeVisible();
      await checkPage(page, 'j5-45-mira-food-fasting');
      await page.goBack();
      await expect(page.locator('a.today-me')).toBeVisible({ timeout: 30_000 });
      await toMe(page);
      await setFasting(page, false);
      await expect(page.locator('[data-fasting-lines]')).toHaveCount(0);
    });
  });

  test('one with history: Wael’s logbook and lifts, Sami’s weight line with its trend and one change figure (CX42b, CX42c, CX42d)', async ({
    browser,
  }) => {
    test.setTimeout(180_000);

    await asHouseTrainee(browser, ACCOUNTS.houseLogsAlone, async (page) => {
      await toDock(page, 'Training', '/training/program');
      await expect(page.locator('.training .page-head .kicker')).toHaveText('Your workouts');
      await expect(page.locator('#history-heading')).toHaveText('Your logbook');
      await expect(page.locator('#routines-heading')).toHaveText('Your routines', {
        timeout: 30_000,
      });
      const items = page.locator('.history-item');
      await expect(items.nth(1)).toBeVisible({ timeout: 30_000 });
      await expect.soft(items.first().locator('.history-meta')).toContainText('Your own workout');
      await expect(page.locator('.history-item .records li').first()).toBeVisible();
      await checkPage(page, 'j5-46-wael-training');

      await toDock(page, 'Progress', '/progress/dashboard');
      const lifts = page.locator('[data-lifts]');
      await expect(lifts.locator('#records-heading')).toHaveText('Your lifts', { timeout: 30_000 });
      await expect(lifts.locator('.record-list > li').first()).toBeVisible();
      await expect(page.locator('[data-workouts] [data-own-workouts]')).toBeVisible();
      const weight = page.locator('[data-weight-line]');
      await expect(weight.locator('[data-weigh-in-optional]')).toBeVisible();
      await expect(weight.locator('[data-hide-weight-line]')).toHaveCount(0);
      await expect(page.locator('[data-meal-plans]')).toBeVisible();
      await expect.poll(() => houseOrder(page)).toEqual(HOUSE_PARTS);
      await checkPage(page, 'j5-47-wael-progress');
    });

    await asHouseTrainee(browser, ACCOUNTS.housePro, async (page) => {
      await toDock(page, 'Progress', '/progress/dashboard');
      const weight = page.locator('[data-weight-line]');
      await expect(weight.locator('[data-figure]')).toBeVisible({ timeout: 30_000 });
      const chart = weight.locator('app-trend-chart');
      // Three weigh-ins or more: the line drawn and named, no hint.
      await expect(chart.locator('.legend')).toContainText('Trend estimate');
      await expect(chart.locator('path.trend-line').first()).toHaveAttribute('d', /L/);
      await expect(chart.locator('.hint')).toHaveCount(0);
      // One change figure on the card: beside the weight, or between the readings, never both.
      const beside = await weight.locator('.weight-figure .delta-mark').count();
      await expect(chart.locator('.readings .change')).toHaveCount(beside > 0 ? 0 : 1);
      await expect(weight.locator('[data-hide-weight-line]')).toHaveText('Hide my weight line');
      await checkPage(page, 'j5-48-sami-progress');
    });
  });
});
