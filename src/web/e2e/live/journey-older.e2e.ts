import type { Browser, BrowserContext, Page } from '@playwright/test';
import {
  ACCOUNTS,
  acceptLegalDocuments,
  api,
  DEMO_PASSWORD,
  expect,
  memberships,
  requireLive,
  signIn,
  test,
  uniqueEmail,
  watchConsoleErrors,
} from './support';
import {
  asPlatformAdmin,
  biggerText,
  checkPage,
  fullAgain,
  houseSetting,
  houseTenantId,
  houseView,
  LAPTOP,
  newContext,
  PHONE,
  roomForSignUps,
  TRAINEE_PASSWORD,
} from './journey-support';

/**
 * T24b's journey 7: the older journeys that still apply. Walked live on a fresh T24a demo with nothing mocked, on a
 * phone of 360 x 800; the platform admin, Lea and Nadim work on a laptop.
 *
 * 1. Sign-up full, closed and open, as the House page sets them: /train, its form and sign-in's "No coach?" line
 *    (T1a, T1b, CX06a, CX13d). Nothing is sent.
 * 2. A coach's client joins TB Gym with the same account (decision 34). Lea invites a new Atlas client, who signs
 *    up at /train with "Sign up with this account". She lands in TB Gym's space, Me lists both spaces, and her
 *    coach's space is as it was.
 * 3. Two sign-ups wait in a full week (D13). Their forms go out while the week has room, and their links are
 *    opened once it is full again. The Worker lets them in oldest first, one place at a time (T1a). T24a's Tala
 *    waits ahead of both, so she is let in for good.
 * 4. Bilal reads what leaving TB Gym would do and stays. Then he closes his account from Me (CX03b2, CLI-027),
 *    and signing in again is refused. The week stays full.
 * 5. Amal follows Full Body Starter from tomorrow and does Day A today, a day early. It is dated today, and Day B
 *    comes next (TRN-039, T8).
 * 6. The main screens again at 200% text.
 * 7. Amal leaves TB Gym: what she reads, and Today after (CX03b2).
 *
 * Three house sign-ups are spent (Amal's form, Bilal's form, the Atlas client's join), plus one invitation. Each
 * week's figure the spec changes is put back in a finally, so the week reads full again.
 */
requireLive();

/**
 * Hala's last name, this run's own (letters only), so a rerun on the same demo finds one row of hers on Lea's list.
 */
const HALA_LAST = `Older${Date.now()
  .toString(36)
  .replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)])
  .slice(-4)}`;

/** Sign-in's way to /train (sign-in.html): two boxes a flex gap apart, so the text read has no space between. */
const TRAIN_LINE = /^\s*No coach\?\s*Train with TB Gym\s*$/;
test.use(PHONE);
test.describe.configure({ mode: 'serial' });

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
type Weekday = (typeof WEEKDAYS)[number];

const ALLOWANCE =
  'The house sign-up allowance (20 an hour per address, kept in the API process) is spent: restart the API.';
const NEXT = 'Next: open the link and choose a password. Nothing to pay.';
const WAITING_ON_TRAIN =
  'Your email is confirmed and your sign-up is waiting for a place. TB Gym lets you in as soon as a place opens, and emails you.';
const OPEN_LINE = 'People can sign up on the Train with TB Gym page now.';
const CLOSED_LINE =
  'Sign-up opens once new sign-ups a week is above 0 and the youngest age is filled.';
const LEAVE_HOUSE =
  'You lose access right away to the workouts and records you logged here. Any paid plan ends with no refund, and so does any program you follow. TB Gym keeps your record. You can sign up again later, as a new person. You can’t undo this.';
const ACCOUNT_CLOSED = 'Your TB Gym account is closed and your details are erased.';
const NO_SPACE_OPEN =
  'Your TB Gym account still works, but it is not linked to any coaching space. This happens after you leave, or when your coaching ends. To join a coaching space again, ask its coach for a new invitation. No coach? Train with TB Gym, free.';

interface SignUpStatus {
  readonly status: 'Open' | 'Full' | 'Closed';
  readonly minimumAge?: number | string | null;
  readonly opensAgainOn?: string | null;
  readonly formStamp?: string | null;
  readonly callerSignUp?: 'Joined' | 'Waiting' | null;
  readonly waitingUntil?: string | null;
}

interface HouseSignUp {
  readonly status: 'Open' | 'Full' | 'Closed';
  readonly weekEndsOnExclusive: string;
  readonly signUpsThisWeek: number | string;
  readonly waitingForConfirmation: number | string;
}

interface Space {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly role: string;
  readonly isHouse?: boolean;
}

interface StarterDay {
  readonly sessionId: string;
  readonly letter: string;
  readonly name: string;
  readonly day: string;
}

interface TrainingToday {
  readonly localDate: string;
  readonly starter?: {
    readonly startsOn: string;
    readonly doneToday?: StarterDay | null;
    readonly next?: StarterDay | null;
  } | null;
}

/** Someone on a phone of their own, handed from part to part (one worker, serial). */
interface Person {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly firstName: string;
  readonly email: string;
  readonly errors: string[];
}

let amal: Person | undefined;
let bilal: Person | undefined;
let hala: (Person & { readonly atlasName: string; readonly coach: string }) | undefined;
/** Day A's session page and the workout done from it, for the 200% part. */
let dayAId: string | undefined;
let workoutId: string | undefined;
/** The places taken once Bilal was let in: closing his account must leave the figure as it is. */
let takenAfter: number | undefined;

test.afterAll(async () => {
  for (const someone of [amal, bilal, hala]) await someone?.context.close().catch(() => undefined);
});

// ---------- Days and words ----------

const noon = (day: string): Date => new Date(`${day}T12:00:00Z`);

/** "Thursday": a house day's weekday, as Angular's 'EEEE' writes it in en-US. */
function weekdayOf(day: string): Weekday {
  return WEEKDAYS[(noon(day).getUTCDay() + 6) % 7];
}

function addDays(day: string, days: number): string {
  return new Date(noon(day).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** "Thu 10 Dec": a day as 'EEE d MMM' writes it in en-US (history, a past workout, "Done on"). */
function shortDay(day: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).formatToParts(noon(day));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}

/**
 * A day as `houseDay` writes it (core/i18n/house-dates.ts:9-11): "Thu 10 Dec" in today's year, else "7 Jan 2027".
 */
function houseDayWords(day: string, today: string): string {
  if (day.slice(0, 4) === today.slice(0, 4)) return shortDay(day);
  const parts = new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(noon(day));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')} ${part('month')} ${part('year')}`;
}

/** Today in Beirut, the house's day, as the browser's clock reads it. */
function beirutToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());
}

/** The house week's days in order, from its first. */
function weekOrder(weekStartsOn: string | null): Weekday[] {
  const first = Math.max(0, WEEKDAYS.indexOf((weekStartsOn ?? 'Monday') as Weekday));
  return [...WEEKDAYS.slice(first), ...WEEKDAYS.slice(0, first)];
}

const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const fullSentence = (weekday: string): string =>
  `This week’s places are taken. We open more on ${weekday}.`;

/** The waiting screen's first sentence while the week is full (trainee-waiting.ts:93). */
const FULL_WAITING =
  'Your email is confirmed, but this week’s places are taken. TB Gym lets you in as soon as a place opens, and emails you.';
/** The waiting screen's first sentence while sign-up is closed (trainee-waiting.ts:100). */
const CLOSED_WAITING =
  'Your email is confirmed, but TB Gym isn’t taking new sign-ups at the moment. You’ll get an email when a place opens.';

// ---------- Small helpers ----------

/** Console errors, leaving out the browser's own "Failed to load resource" lines (a refused read the app answers). */
function realErrors(errors: readonly string[]): string[] {
  return errors.filter((error) => !error.startsWith('Failed to load resource'));
}

function expectQuiet(errors: readonly string[], where: string): void {
  expect(realErrors(errors), `console errors on ${where}`).toEqual([]);
}

async function newPerson(browser: Browser, firstName: string): Promise<Person> {
  const context = await newContext(browser);
  const page = await context.newPage();
  return {
    context,
    page,
    firstName,
    email: uniqueEmail(firstName.toLowerCase()),
    errors: watchConsoleErrors(page),
  };
}

/** Where sign-up stands for whoever this page is (a visitor, or someone signed in). */
async function statusOf(page: Page): Promise<SignUpStatus> {
  const read = await api<SignUpStatus>(page, 'GET', '/api/auth/register/trainee');
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

async function callerOf(page: Page): Promise<string | null> {
  return (await statusOf(page)).callerSignUp ?? null;
}

/** This week's sign-up as the House page reads it. */
async function houseSignUp(admin: Page): Promise<HouseSignUp> {
  const house = await api<{ signUp: HouseSignUp | null }>(
    admin,
    'GET',
    '/api/platform-admin/house',
  );
  expect(house.status, JSON.stringify(house.body)).toBe(200);
  expect(house.body.signUp, 'the house has a sign-up week').not.toBeNull();
  return house.body.signUp as HouseSignUp;
}

async function placesTaken(admin: Page): Promise<number> {
  return Number((await houseSignUp(admin)).signUpsThisWeek);
}

/** The week's sign-ups as stored, for the finally to put back (fullAgain keeps the larger of it and the places taken). */
async function storedPerWeek(admin: Page): Promise<number> {
  const row = (await houseView(admin)).settings.find((item) => item.setting === 'SignUpsPerWeek');
  return Number(row?.value ?? 0);
}

/** The places taken + 1: one place for the Worker's next sweep to give. Answers the places taken before. */
async function onePlaceMore(admin: Page): Promise<number> {
  const taken = await placesTaken(admin);
  await houseSetting(admin, 'SignUpsPerWeek', String(taken + 1));
  return taken;
}

/** Waits for the Worker's sweep to give that place: the places taken go up by one. */
async function placeGiven(admin: Page, before: number): Promise<void> {
  await expect
    .poll(() => placesTaken(admin), {
      message:
        'The Worker let nobody in within 150 s: is it running, with TraineeSignUps__SweepIntervalSeconds=60?',
      timeout: 150_000,
      intervals: [5_000],
    })
    .toBe(before + 1);
}

/** The form's stamp, read on /train while the week has room; a send must wait three seconds after it. */
async function readStamp(page: Page): Promise<string> {
  await page.goto('/train');
  const status = await statusOf(page);
  expect(status.status, JSON.stringify(status)).toBe('Open');
  expect(status.formStamp, 'the form stamp').toBeTruthy();
  return status.formStamp as string;
}

/** The form as /train/sign-up sends it (journey-support's signUpAndConfirm); answers the emailed link. */
async function sendForm(someone: Person, formStamp: string): Promise<string> {
  const sent = await api<{ developmentConfirmationUrl: string | null }>(
    someone.page,
    'POST',
    '/api/auth/register/trainee',
    {
      body: {
        firstName: someone.firstName,
        lastName: 'Live',
        email: someone.email,
        birthDate: '1996-05-14',
        formStamp,
        website: null,
        legalDocumentIds: [],
      },
    },
  );
  expect(sent.status, sent.status === 429 ? ALLOWANCE : JSON.stringify(sent.body)).toBe(202);
  const link = sent.body.developmentConfirmationUrl;
  test.skip(!link, 'The API returned no development link (a production mail provider sends it).');
  return link as string;
}

/** The emailed link opened as the password page sends it, "Keep me signed in" ticked (journey-support). */
async function confirmByApi(page: Page, link: string): Promise<void> {
  const query = new URL(link).searchParams;
  const userId = query.get('userId') as string;
  const code = query.get('code') as string;
  const check = await api<{ documents: { id: string }[] }>(
    page,
    'POST',
    '/api/auth/confirm-email/check',
    { body: { userId, code } },
  );
  expect(check.status, JSON.stringify(check.body)).toBe(200);
  const confirmed = await api(page, 'POST', '/api/auth/confirm-email', {
    body: {
      userId,
      code,
      password: TRAINEE_PASSWORD,
      legalDocumentIds: check.body.documents.map((document) => document.id),
      keepSignedIn: true,
    },
  });
  expect([200, 204], JSON.stringify(confirmed.body)).toContain(confirmed.status);
  await page.evaluate(() => localStorage.setItem('tb.kept-signed-in', '1'));
}

/** Signs in past the page, so reading Tala's sign-up draws none of her screens. */
async function signInByApi(page: Page, email: string, password: string): Promise<void> {
  const send = () =>
    api(page, 'POST', '/api/auth/login', { body: { email, password, rememberMe: false } });
  let login = await send();
  if (login.status === 429) {
    await page.waitForTimeout(61_000);
    login = await send();
  }
  expect([200, 204], JSON.stringify(login.body)).toContain(login.status);
}

/**
 * The tab hidden and shown again, as a phone does when the person comes back to it: the waiting screen reads the
 * spaces again then (no-space.ts:68-73, T1b).
 */
async function showTab(page: Page): Promise<void> {
  await page.evaluate(() => {
    const say = (state: DocumentVisibilityState) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => state,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    say('hidden');
    say('visible');
    delete (document as unknown as { visibilityState?: unknown }).visibilityState;
  });
}

/** A waiting sign-up that is still waiting is closed, so no run leaves one ahead of the next run's in line. */
async function closeIfWaiting(someone: Person | undefined): Promise<void> {
  if (!someone) return;
  try {
    if ((await callerOf(someone.page)) !== 'Waiting') return;
    await api(someone.page, 'POST', '/api/auth/account/close', {
      body: { password: TRAINEE_PASSWORD },
    });
  } catch {
    // Not signed in, or never confirmed: nothing of theirs waits in line.
  }
}

/** Opens sign-in and waits for its read of TB Gym's sign-up and for the page to be live. */
async function openSignIn(page: Page, path = '/auth/sign-in'): Promise<void> {
  const read = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/auth/register/trainee') &&
      response.request().method() === 'GET',
    { timeout: 30_000 },
  );
  await page.goto(path);
  await read;
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({
    timeout: 30_000,
  });
}

/** The House page's sheet for new sign-ups a week (N9a2), as the platform admin taps it. */
async function perWeekOnTheHousePage(admin: Page, value: number, label: string): Promise<void> {
  const perWeek = admin.locator('li[data-setting="SignUpsPerWeek"]');
  await perWeek.getByRole('button', { name: 'Change new sign-ups a week' }).click();
  const sheet = admin.getByRole('dialog', { name: 'Change new sign-ups a week', exact: true });
  await sheet.getByLabel('New sign-ups a week').fill(String(value));
  await checkPage(admin, label);
  const [saved] = await Promise.all([
    admin.waitForResponse(
      (response) =>
        response.url().endsWith('/api/platform-admin/house/settings/SignUpsPerWeek') &&
        response.request().method() === 'PUT',
    ),
    sheet.getByRole('button', { name: 'Save' }).click(),
  ]);
  expect(saved.status(), await saved.text()).toBe(200);
  await expect(admin.getByRole('dialog')).toHaveCount(0);
  await expect(
    admin.getByText(
      value === 0
        ? 'New sign-ups a week is now 0, so sign-up is closed.'
        : `New sign-ups a week is now ${value}.`,
    ),
  ).toBeVisible();
  await expect(perWeek.locator('[data-value]')).toHaveText(String(value));
}

/**
 * Today's waiting screen (T1b) in the given state, its words built from the server's own read: the weekday the week
 * opens again and the last day the sign-up is kept (trainee-waiting.ts:83-104, 208-213).
 */
async function expectWaiting(page: Page, status: 'Full' | 'Closed'): Promise<void> {
  const waiting = page.locator('[data-trainee-waiting]');
  await expect(waiting).toHaveAttribute('data-status', status, { timeout: 30_000 });
  const read = await statusOf(page);
  expect(read.status).toBe(status);
  expect(read.callerSignUp).toBe('Waiting');
  const keep = read.waitingUntil
    ? ` We keep your sign-up until ${houseDayWords(read.waitingUntil, beirutToday())}.`
    : '';
  await expect(waiting.getByRole('heading', { level: 1 })).toHaveText(
    status === 'Full' ? 'Your place is waiting' : 'Sign-up is closed right now',
  );
  await expect(waiting.locator(':scope > p')).toHaveText(
    status === 'Full'
      ? `${FULL_WAITING} Sign-up opens again on ${weekdayOf(read.opensAgainOn as string)}.${keep}`
      : `${CLOSED_WAITING}${keep}`,
  );
  await expect(waiting.getByRole('button', { name: 'Finish signing up' })).toHaveCount(0);
  // The device keeps Beirut's clock, so no line for one abroad.
  await expect(waiting.locator('[data-clock]')).toHaveCount(0);
}

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const stackOf = (page: Page) => page.locator('.auth-stack[data-status]');
const signUpPanel = (admin: Page) => admin.locator('[data-sign-up]');
const tileValue = (admin: Page, label: string) =>
  signUpPanel(admin)
    .locator('app-stat-tile')
    .filter({ has: admin.locator('.label', { hasText: new RegExp(`^${label}$`) }) })
    .locator('.value');

// ---------- 1. Full, closed and open ----------

test('sign-up full, closed and open: /train, its form and sign-in, as the House page sets them (T1a, T1b, CX06a, CX13d)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const adminContext = await newContext(browser, LAPTOP);
  const visitorContext = await newContext(browser);
  try {
    const admin = await adminContext.newPage();
    const visitor = await visitorContext.newPage();
    const errors = watchConsoleErrors(visitor);
    await signIn(admin, ACCOUNTS.platformAdmin);
    const stored = await storedPerWeek(admin);
    const taken = await placesTaken(admin);
    expect(taken, 'T24a fills this week').toBeGreaterThan(0);
    try {
      // Full, as T24a leaves the week: places for exactly those taken.
      await houseSetting(admin, 'SignUpsPerWeek', String(taken));

      await visitor.goto('/train');
      await expect(stackOf(visitor)).toHaveAttribute('data-status', 'Full', { timeout: 30_000 });
      const full = await statusOf(visitor);
      expect(full.status).toBe('Full');
      const opens = weekdayOf(full.opensAgainOn as string);
      await expect(stackOf(visitor).locator('[data-full]')).toHaveText(fullSentence(opens));
      await expect(stackOf(visitor).locator('[data-waiting]')).toHaveCount(0);
      await expect(visitor.locator('a.train-start')).toHaveCount(0);
      await expect(
        visitor.getByText('No card. No app store. It opens in your browser.'),
      ).toHaveCount(0);
      // WhatsApp's line takes the pill's place, and TB Gym's coach still shows (CX30, CX19c).
      await expect(stackOf(visitor).locator('app-house-whatsapp')).toBeVisible();
      await expect(visitor.locator('app-house-coach-card.train-coach')).toBeVisible();
      await expect(
        stackOf(visitor).getByRole('link', { name: 'Sign in', exact: true }),
      ).toHaveAttribute('href', /^\/auth\/sign-in\?returnUrl=(%2F|\/)train$/);
      await checkPage(visitor, 'j7-01-train-full');

      await visitor.goto('/train/sign-up');
      const formFull = visitor.locator('[data-full]');
      await expect(formFull.locator('p').first()).toHaveText(fullSentence(opens), {
        timeout: 30_000,
      });
      await expect(formFull.getByRole('link', { name: 'Back to Train with TB Gym' })).toBeVisible();
      await expect(visitor.locator('form.auth-form')).toHaveCount(0);
      await checkPage(visitor, 'j7-02-form-full');

      // While anyone may still sign up and wait, sign-in offers the way (sign-in.html:133-139).
      await openSignIn(visitor);
      await expect(visitor.locator('[data-train]')).toHaveText(TRAIN_LINE);
      await checkPage(visitor, 'j7-03-sign-in-full');

      // The House page reads the same week, then closes it: new sign-ups a week set to 0.
      await admin.goto('/admin/house');
      await expect(admin.getByRole('heading', { name: 'House', level: 1 })).toBeVisible({
        timeout: 30_000,
      });
      const pill = signUpPanel(admin).locator('.panel-head app-status-pill');
      const line = signUpPanel(admin).locator('[data-sign-up-line]');
      await expect(pill).toHaveText('Full this week');
      await expect(line).toHaveText(
        `This week’s places are taken. Sign-up opens again on ${opens}.`,
      );
      await checkPage(admin, 'j7-04-house-full');
      await perWeekOnTheHousePage(admin, 0, 'j7-05-house-sheet-closing');
      await expect(pill).toHaveText('Closed');
      await expect(line).toHaveText(CLOSED_LINE);
      await checkPage(admin, 'j7-06-house-closed');

      // Closed: no coach, no WhatsApp, nothing of the house to a stranger, and out of search (train.ts:186-190).
      await visitor.goto('/train');
      await expect(stackOf(visitor)).toHaveAttribute('data-status', 'Closed', { timeout: 30_000 });
      await expect(stackOf(visitor).locator('[data-closed]')).toHaveText('Sign-up opens soon.');
      await expect(stackOf(visitor).locator('.auth-muted')).toHaveText(
        'If a coach invited you, open the link in their email instead.',
      );
      await expect(visitor.locator('app-house-coach-card')).toHaveCount(0);
      await expect(visitor.locator('app-house-whatsapp')).toHaveCount(0);
      await expect(visitor.locator('a.train-start')).toHaveCount(0);
      await expect(visitor.locator('meta[name="robots"]').first()).toHaveAttribute(
        'content',
        /noindex/,
      );
      await expect(
        stackOf(visitor).getByRole('link', { name: 'Sign in', exact: true }),
      ).toHaveAttribute('href', '/auth/sign-in');
      await checkPage(visitor, 'j7-07-train-closed');

      await visitor.goto('/train/sign-up');
      await expect(visitor.locator('[data-closed] p.auth-message')).toHaveText(
        'Sign-up opens soon.',
        {
          timeout: 30_000,
        },
      );
      await expect(visitor.locator('.auth-eyebrow')).toHaveText('TB Gym');
      await expect(
        visitor.locator('[data-closed]').getByRole('link', { name: 'Back to Train with TB Gym' }),
      ).toBeVisible();
      await checkPage(visitor, 'j7-08-form-closed');

      await openSignIn(visitor);
      await expect(visitor.locator('[data-train]')).toHaveCount(0);
      await checkPage(visitor, 'j7-09-sign-in-closed');

      // Open with room. Two places more than taken: the Worker may let Tala in meanwhile (D13), and the page
      // must still read open after it.
      await perWeekOnTheHousePage(admin, taken + 2, 'j7-10-house-sheet-opening');
      await expect(pill).toHaveText('Open');
      await expect(line).toHaveText(OPEN_LINE);
      await checkPage(admin, 'j7-11-house-open');

      await visitor.goto('/train');
      await expect(stackOf(visitor)).toHaveAttribute('data-status', 'Open', { timeout: 30_000 });
      const start = visitor.locator('a.train-start');
      await expect(start).toHaveText('Start free');
      await expect(visitor.locator('[data-logbook]')).toHaveText(
        'Only want a logbook? Start without a plan',
      );
      await expect(
        visitor.getByText('No card. No app store. It opens in your browser.'),
      ).toBeVisible();
      await expect(visitor.locator('app-house-coach-card.train-coach')).toBeVisible();
      await expect(visitor.locator('.train-below app-house-whatsapp')).toBeVisible();
      await expect(
        stackOf(visitor).getByRole('link', { name: 'Sign in', exact: true }),
      ).toHaveAttribute('href', /^\/auth\/sign-in\?returnUrl=(%2F|\/)train$/);
      await checkPage(visitor, 'j7-12-train-open');

      await start.click();
      await expect(visitor).toHaveURL(/\/train\/sign-up$/);
      await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
      const open = await statusOf(visitor);
      await expect(
        visitor.getByText(
          `Sign-up is open to people aged ${open.minimumAge} or older. For example, 27 3 1990.`,
        ),
      ).toBeVisible();
      await expect(visitor.getByLabel('Email')).toBeVisible();
      await expect(visitor.locator('[data-next]')).toHaveText(NEXT);
      await checkPage(visitor, 'j7-13-form-open');
      // Nothing is sent: this part spends no sign-up.
      expectQuiet(errors, 'the visitor’s pages');
    } finally {
      await fullAgain(browser, stored);
    }
  } finally {
    await adminContext.close();
    await visitorContext.close();
  }
});

// ---------- 2. A coach's client joins TB Gym ----------

test('a coach’s client joins TB Gym with the same account and keeps both spaces (decision 34)', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const leaContext = await newContext(browser, LAPTOP);
  try {
    const lea = await leaContext.newPage();
    await signIn(lea, ACCOUNTS.coachLea);
    const [atlasSpace] = await memberships(lea);
    const coach = (await api<{ displayName: string }>(lea, 'GET', '/api/auth/me')).body.displayName;
    const email = uniqueEmail('hala');

    // Lea invites a new client, as invite-and-onboard.e2e.ts does: nobody another spec reads.
    const invited = await api<{ developmentActionUrl: string | null }>(
      lea,
      'POST',
      '/api/invitations',
      {
        tenantId: atlasSpace.tenantId,
        body: {
          email,
          firstName: 'Hala',
          lastName: HALA_LAST,
          phoneNumber: null,
          birthDate: '1994-03-14',
        },
      },
    );
    expect(invited.status, JSON.stringify(invited.body)).toBe(201);
    const link = invited.body.developmentActionUrl;
    test.skip(!link, 'The API returned no development link (a production mail provider sends it).');

    const context = await newContext(browser);
    const page = await context.newPage();
    const errors = watchConsoleErrors(page);
    hala = {
      context,
      page,
      firstName: 'Hala',
      email,
      errors,
      atlasName: atlasSpace.tenantName,
      coach,
    };
    const address = new URL(link as string);
    await page.goto(`${address.pathname}${address.search}`);
    await expect(page.getByRole('heading', { name: /Join your coach/ })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel('Display name').fill(`Hala ${HALA_LAST}`);
    await page.getByLabel('Password', { exact: true }).fill(TRAINEE_PASSWORD);
    await acceptLegalDocuments(page);
    await page.getByRole('button', { name: 'Create account and join' }).click();
    await expect(page).toHaveURL(/\/profile/, { timeout: 30_000 });
    await checkPage(page, 'j7-14-atlas-profile');
    const atlasProfile = await api<{ id: string }>(page, 'GET', '/api/client-profile/me', {
      tenantId: atlasSpace.tenantId,
    });
    expect(atlasProfile.status, JSON.stringify(atlasProfile.body)).toBe(200);

    // The door, signed in: "Sign up with this account", the names and the date, and one tap (N9a2).
    const stored = await roomForSignUps(browser, 1);
    try {
      await page.goto('/train');
      await expect(stackOf(page)).toHaveAttribute('data-status', 'Open', { timeout: 30_000 });
      const join = stackOf(page).getByRole('link', { name: 'Sign up with this account' });
      await expect(join).toBeVisible();
      await expect(page.locator('a.train-start')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(0);
      await checkPage(page, 'j7-15-train-signed-in');
      await join.click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign up to train.', {
        timeout: 30_000,
      });
      await expect(page.locator('p.train-account')).toHaveText(`Sign up using ${email}.`);
      await expect(page.getByLabel('Email')).toHaveCount(0);
      await page.getByLabel('First name').fill('Hala');
      await page.getByLabel('Last name').fill(HALA_LAST);
      await page.getByLabel('Day', { exact: true }).fill('14');
      await page.getByLabel('Month', { exact: true }).fill('3');
      await page.getByLabel('Year', { exact: true }).fill('1994');
      await acceptLegalDocuments(page);
      await checkPage(page, 'j7-16-form-signed-in');
      // The form refuses a send within three seconds of opening it (T2a's stamp); a person takes longer.
      await page.waitForTimeout(3_300);
      const [joined] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.url().endsWith('/api/auth/register/trainee') &&
            response.request().method() === 'POST',
        ),
        page.getByRole('button', { name: 'Sign up', exact: true }).click(),
      ]);
      expect(joined.status(), joined.status() === 429 ? ALLOWANCE : await joined.text()).toBe(200);
      expect(((await joined.json()) as { joined: boolean }).joined).toBe(true);
      // The app selects TB Gym's space, and Today hands a new trainee to the first run (CX13c).
      await page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
    } finally {
      await fullAgain(browser, stored);
    }
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How do you want to start?');
    await checkPage(page, 'j7-17-start');
    await page.locator('[data-way="log"]').click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.today-header h1')).toHaveText('Today, Hala.');
    // TB Gym's space: Me's word under the initials and no coach's chip (CX03b2).
    await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
    await expect(page.locator('.today-coach')).toHaveCount(0);
    await checkPage(page, 'j7-18-house-today');

    const spaces = await api<Space[]>(page, 'GET', '/api/tenants');
    expect(spaces.body.map((space) => space.role)).toEqual(['Client', 'Client']);
    const house = spaces.body.find((space) => space.isHouse === true) as Space;
    expect(house, 'a member of the house').toBeDefined();
    expect(spaces.body.some((space) => space.tenantId === atlasSpace.tenantId)).toBe(true);

    // Me lists both spaces; closing reads the trainee's words while TB Gym's space is open (CX03b2).
    await page.locator('a.today-me').click();
    await expect(page).toHaveURL(/\/me$/);
    const where = page.getByRole('region', { name: 'Where you train' });
    await expect(where.locator('.row.is-current strong')).toHaveText(house.tenantName, {
      timeout: 30_000,
    });
    await expect(where.locator('.row.is-current small')).toHaveText('Client · open now');
    const toAtlas = where.getByRole('button', {
      name: new RegExp(`^Switch to\\s+${literal(atlasSpace.tenantName)}`),
    });
    await expect(toAtlas).toBeVisible();
    await expect(page.locator('app-close-account .close-lead')).toHaveText(
      'Leave TB Gym and any coach you have, and erase your details. You can’t undo this.',
    );
    await checkPage(page, 'j7-19-me-two-spaces');

    // Her coach's space is as it was: Lea's chip on Today, and the client's words on Me.
    await toAtlas.click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(page.locator('.today-coach')).toContainText(coach, { timeout: 30_000 });
    await expect(page.locator('a.today-me .today-me-word')).toHaveCount(0);
    await expect(page.locator('.today-header h1')).toHaveText('Today, Hala.');
    await checkPage(page, 'j7-20-atlas-today');
    await page.locator('a.today-me').click();
    await expect(page).toHaveURL(/\/me$/);
    await expect(page.locator('app-close-account .close-lead')).toHaveText(
      'Leave every coaching space and erase your details from TB Gym. You can’t undo this.',
      { timeout: 30_000 },
    );
    await expect(where.locator('.row.is-current strong')).toHaveText(atlasSpace.tenantName);
    await checkPage(page, 'j7-21-me-atlas-open');

    // The door again: already training with TB Gym, and Open Today selects its space.
    await page.goto('/train');
    await expect(stackOf(page).locator('.auth-message--success')).toHaveText(
      'You’re already training with TB Gym.',
      { timeout: 30_000 },
    );
    await checkPage(page, 'j7-22-train-joined');
    await stackOf(page).getByRole('link', { name: 'Open Today' }).click();
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me', { timeout: 30_000 });

    // Neither space learns of the other (CLI-001): two records, each staff reading only its own.
    const again = await api<{ id: string }>(page, 'GET', '/api/client-profile/me', {
      tenantId: atlasSpace.tenantId,
    });
    expect(again.body.id, 'the coach’s record of her is the one she had').toBe(
      atlasProfile.body.id,
    );
    const houseProfile = await api<{ id: string }>(page, 'GET', '/api/client-profile/me', {
      tenantId: house.tenantId,
    });
    expect(houseProfile.status, JSON.stringify(houseProfile.body)).toBe(200);
    expect(houseProfile.body.id).not.toBe(atlasProfile.body.id);
    const leaRead = await api(lea, 'GET', `/api/clients/${atlasProfile.body.id}`, {
      tenantId: atlasSpace.tenantId,
    });
    expect(leaRead.status, JSON.stringify(leaRead.body)).toBe(200);
    expect(JSON.stringify(leaRead.body)).not.toContain(house.tenantId);
    expect(JSON.stringify(leaRead.body)).not.toContain(houseProfile.body.id);
    await lea.goto('/clients?show=new');
    const row = lea.locator('.clients li.client-row', { hasText: `Hala ${HALA_LAST}` });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await expect(row.locator('[data-not-set-up]')).toHaveText('Not set up yet');
    await expect(row).not.toContainText('TB Gym');
    await checkPage(lea, 'j7-23-lea-clients');

    const nadimContext = await newContext(browser, LAPTOP);
    try {
      const nadim = await nadimContext.newPage();
      await signIn(nadim, ACCOUNTS.houseOwner);
      const houseRead = await api(nadim, 'GET', `/api/clients/${houseProfile.body.id}`, {
        tenantId: house.tenantId,
      });
      expect(houseRead.status, JSON.stringify(houseRead.body)).toBe(200);
      expect(JSON.stringify(houseRead.body)).not.toContain(atlasSpace.tenantId);
      expect(JSON.stringify(houseRead.body)).not.toContain(atlasProfile.body.id);
    } finally {
      await nadimContext.close();
    }
    expectQuiet(errors, 'Hala’s pages');
  } finally {
    await leaContext.close();
  }
});

// ---------- 3. Waiting in a full week, let in by the Worker ----------

test('two sign-ups wait in a full week, and the Worker lets them in oldest first as places open (T1a, T1b, D13)', async ({
  browser,
}) => {
  test.setTimeout(900_000);
  const adminContext = await newContext(browser, LAPTOP);
  const talaContext = await newContext(browser);
  const admin = await adminContext.newPage();
  await signIn(admin, ACCOUNTS.platformAdmin);
  const stored = await storedPerWeek(admin);
  const a = await newPerson(browser, 'Amal');
  const b = await newPerson(browser, 'Bilal');
  amal = a;
  bilal = b;
  try {
    // Both forms go out while the week has room (a form is only stamped then). An unconfirmed sign-up takes no
    // place, so the week is full again before either link is opened.
    let links: [string, string] = ['', ''];
    const taken = await placesTaken(admin);
    await houseSetting(admin, 'SignUpsPerWeek', String(taken + 2));
    try {
      const [stampA, stampB] = await Promise.all([readStamp(a.page), readStamp(b.page)]);
      await a.page.waitForTimeout(3_300);
      links = [await sendForm(a, stampA), await sendForm(b, stampB)];
    } finally {
      await houseSetting(
        admin,
        'SignUpsPerWeek',
        String(Math.max(stored, await placesTaken(admin))),
      );
    }
    expect((await houseSignUp(admin)).status, 'the week is full again').toBe('Full');

    // Amal opens her link first, so she is ahead of Bilal in line.
    await confirmByApi(a.page, links[0]);
    await a.page.goto('/');
    const opens = weekdayOf((await statusOf(a.page)).opensAgainOn as string);
    await expectWaiting(a.page, 'Full');
    await checkPage(a.page, 'j7-24-amal-waiting');

    // Bilal opens his on the password page, as a mail opens it.
    const address = new URL(links[1]);
    await b.page.goto(`${address.pathname}${address.search}`);
    await expect(
      b.page.getByText(`Choose a password for ${b.email}. You’ll use it to sign in.`),
    ).toBeVisible({ timeout: 30_000 });
    await expect(b.page.getByLabel('Keep me signed in on this phone')).toBeChecked();
    await checkPage(b.page, 'j7-25-bilal-password');
    await acceptLegalDocuments(b.page);
    await b.page.getByLabel('Password', { exact: true }).fill(TRAINEE_PASSWORD);
    await b.page.getByRole('button', { name: 'Confirm and sign in' }).click();
    await b.page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expectWaiting(b.page, 'Full');
    await checkPage(b.page, 'j7-26-bilal-waiting');

    // /train says the same to him, with WhatsApp's line in the pill's place.
    await b.page.goto('/train');
    await expect(stackOf(b.page)).toHaveAttribute('data-status', 'Full', { timeout: 30_000 });
    await expect(stackOf(b.page).locator('[data-full]')).toHaveText(fullSentence(opens));
    await expect(stackOf(b.page).locator('[data-waiting]')).toHaveText(WAITING_ON_TRAIN);
    await expect(stackOf(b.page).locator('app-house-whatsapp')).toBeVisible();
    await checkPage(b.page, 'j7-27-train-waiting');

    // The waiting screen at 200% text, on a second phone of his.
    const bigger = await newContext(browser);
    try {
      const page = await bigger.newPage();
      await biggerText(page);
      await signIn(page, b.email, TRAINEE_PASSWORD);
      await expectWaiting(page, 'Full');
      await checkPage(page, 'j7-28-bilal-waiting-200');
    } finally {
      await bigger.close();
    }

    // The House page counts them under Waiting.
    await admin.goto('/admin/house');
    await expect(signUpPanel(admin).locator('.panel-head app-status-pill')).toHaveText(
      'Full this week',
      { timeout: 30_000 },
    );
    await expect
      .poll(async () => Number((await tileValue(admin, 'Waiting').textContent())?.trim()))
      .toBeGreaterThanOrEqual(2);
    await checkPage(admin, 'j7-29-house-two-waiting');

    // Closed while he waits: his screen says so, and his sign-up is kept.
    const full = (await houseView(admin)).settings.find(
      (item) => item.setting === 'SignUpsPerWeek',
    )?.value;
    try {
      await houseSetting(admin, 'SignUpsPerWeek', '0');
      await b.page.goto('/');
      await expectWaiting(b.page, 'Closed');
      await checkPage(b.page, 'j7-30-bilal-waiting-closed');
    } finally {
      await houseSetting(admin, 'SignUpsPerWeek', full ?? null);
    }
    await b.page.reload();
    await expectWaiting(b.page, 'Full');

    // Tala (T24a) confirmed into the full week before both of them; she may already be in, if a journey before
    // this one opened room while the Worker swept (journey-support's roomForSignUps leaves a place for her).
    const tala = await talaContext.newPage();
    await tala.goto('/train');
    await signInByApi(tala, ACCOUNTS.houseWaiting, DEMO_PASSWORD);
    const talaWaited = (await callerOf(tala)) === 'Waiting';
    test.info().annotations.push({
      type: 'Tala',
      description: talaWaited ? 'was waiting, let in here for good' : 'was already in',
    });

    // One place at a time, until Amal is in: whoever confirmed first goes first (TraineeAdmission.cs:67).
    for (let round = 1; (await callerOf(a.page)) !== 'Joined'; round++) {
      expect(round, 'Amal is let in within four places given').toBeLessThanOrEqual(4);
      expect(await callerOf(b.page), 'Bilal confirmed after Amal, so he still waits').toBe(
        'Waiting',
      );
      await placeGiven(admin, await onePlaceMore(admin));
      if (round === 1 && talaWaited) {
        expect(await callerOf(tala), 'Tala confirmed before both, so she goes first').toBe(
          'Joined',
        );
      }
    }
    expect(await callerOf(b.page), 'one place, one person: Bilal still waits').toBe('Waiting');
    expect((await houseSignUp(admin)).status, 'the place given, the week is full again').toBe(
      'Full',
    );

    // Amal opens Today and is handed to the first run (CX13c).
    await a.page.goto('/');
    await a.page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
    await expect(a.page.getByRole('heading', { level: 1 })).toHaveText('How do you want to start?');
    await checkPage(a.page, 'j7-31-amal-in');

    // A place for Bilal. His waiting screen is still open: back on the tab, it reads his spaces again (T1b).
    await placeGiven(admin, await onePlaceMore(admin));
    expect(await callerOf(b.page)).toBe('Joined');
    await showTab(b.page);
    await b.page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
    await checkPage(b.page, 'j7-32-bilal-in');
    await b.page.locator('[data-way="log"]').click();
    await b.page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await expect(b.page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    await expect(b.page.locator('.today-header h1')).toHaveText('Today, Bilal.');
    await checkPage(b.page, 'j7-33-bilal-today');
    takenAfter = await placesTaken(admin);
    expect((await houseSignUp(admin)).status).toBe('Full');
    expectQuiet(a.errors, 'Amal’s pages');
    expectQuiet(b.errors, 'Bilal’s pages');
  } finally {
    // Nobody of this run is left waiting ahead of the next run's sign-ups, and the week reads full.
    await closeIfWaiting(a);
    await closeIfWaiting(b);
    try {
      await fullAgain(browser, stored);
    } finally {
      await talaContext.close();
      await adminContext.close();
    }
  }
});

// ---------- 4. Leaving's words, then closing the account ----------

test('Bilal reads what leaving TB Gym would do and stays, then closes his account from Me; signing in again is refused (CX03b2, CLI-027)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  test.skip(!bilal || takenAfter === undefined, 'needs Bilal, let in by the Worker');
  const { page, email, errors } = bilal as Person;

  await page.locator('a.today-me').click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(page.locator('[data-self-directed] [data-house-tier]')).toHaveText(
    'Free · training with TB Gym',
    { timeout: 30_000 },
  );
  const block = page.locator('app-close-account section.close-account');
  await expect(block.locator('h2')).toHaveText('Close your account');
  await expect(block.locator('.close-lead')).toHaveText(
    'Leave TB Gym and any coach you have, and erase your details. You can’t undo this.',
  );
  await checkPage(page, 'j7-34-me');

  // Password and security: Leave TB Gym's words, read and not taken.
  await page.getByRole('link', { name: /^Password and security/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Password and security', {
    timeout: 30_000,
  });
  const leave = page.locator('section[aria-labelledby="leave-heading"]');
  await expect(leave.locator('h2')).toHaveText('Leave TB Gym');
  await expect(leave.locator('p.quiet')).toHaveText(
    'Stop training with TB Gym. Your account and any coach you have aren’t affected. To erase your details too, close your account on Me.',
  );
  // With a space, closing lives on Me, not here (account-security.html:109-112).
  await expect(page.locator('app-close-account section.panel')).toHaveCount(0);
  await checkPage(page, 'j7-35-security');
  await leave.locator('[data-leave]').click();
  const leaving = page.getByRole('dialog', { name: 'Leave TB Gym?' });
  await expect(leaving.locator('p.message')).toHaveText(LEAVE_HOUSE, { timeout: 30_000 });
  await expect(leaving.getByText('TB Gym will see this. Up to 500 characters.')).toBeVisible();
  await checkPage(page, 'j7-36-leave-dialog');
  await page.getByRole('button', { name: 'Stay', exact: true }).click();
  await expect(leaving).toHaveCount(0);

  // Me: Close your TB Gym account, its words, and the password asked again.
  await page.goto('/me');
  await page.locator('[data-close-account]').click();
  const closing = page.getByRole('dialog', { name: 'Close your TB Gym account?' });
  await expect(closing.locator('p.close-text').first()).toHaveText(
    'You stop training with TB Gym, and any coach you have elsewhere is told you left.',
    { timeout: 30_000 },
  );
  await expect(closing.locator('.close-label')).toHaveText(['Erased', 'Kept, without your name']);
  await expect(
    closing.getByText(
      'You can’t undo this. You can sign up again with the same email later, as a new person.',
    ),
  ).toBeVisible();
  await checkPage(page, 'j7-37-close-dialog');
  const confirm = page.locator('[data-confirm-close]');
  await expect(confirm).toHaveText('Close my account');
  await confirm.click();
  await expect(closing.getByText('Type your password to close your account.')).toBeVisible();
  await closing.locator('#close-account-password').fill('not the password at all');
  await confirm.click();
  await expect(
    closing.getByText('That password isn’t right. Type the one you sign in with.'),
  ).toBeVisible({ timeout: 30_000 });
  // Listed in section 3 (T24b2, the close-account dialog's refusal): at 360 × 800 the sentence lies under the
  // dialog's footer until the body is scrolled; the dialog is staff's too, so it is listed, not changed here.
  const refusal = closing.getByText('That password isn’t right. Type the one you sign in with.');
  await refusal.scrollIntoViewIfNeeded();
  await expect(refusal).toBeInViewport();
  await checkPage(page, 'j7-38-close-wrong-password');
  await closing.locator('#close-account-password').fill(TRAINEE_PASSWORD);
  const [closed] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/auth/account/close') &&
        response.request().method() === 'POST',
    ),
    confirm.click(),
  ]);
  expect([200, 204], await closed.text()).toContain(closed.status());
  await page.waitForURL(
    (url) =>
      url.pathname === '/auth/sign-in' && url.searchParams.get('reason') === 'account-closed',
    { timeout: 30_000 },
  );
  await expect(page.locator('[data-account-closed]')).toHaveText(ACCOUNT_CLOSED);
  // The phone forgets it chose to stay signed in (close-account.ts:132-142).
  expect(await page.evaluate(() => localStorage.getItem('tb.kept-signed-in'))).toBeNull();
  await checkPage(page, 'j7-39-account-closed');

  // The old email and password sign nobody in: the address is gone and the password with it.
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(TRAINEE_PASSWORD);
  const [refused] = await Promise.all([
    page.waitForResponse((response) => response.url().endsWith('/api/auth/login')),
    page.getByRole('button', { name: 'Sign in', exact: true }).click(),
  ]);
  expect(refused.ok(), 'the closed account signs nobody in').toBe(false);
  const said = page.locator('#sign-in-summary');
  await expect(said).toContainText('Email or password is incorrect.');
  await expect(said.locator('[data-just-signed-up]')).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/sign-in/);
  await checkPage(page, 'j7-40-sign-in-refused');
  expectQuiet(errors, 'Bilal’s pages');

  // His place this week stays taken: the closing keeps a sign-up that was let in (AccountClosureService.cs:352-359).
  await asPlatformAdmin(browser, async (admin) => {
    const signUp = await houseSignUp(admin);
    expect(signUp.status).toBe('Full');
    expect(Number(signUp.signUpsThisWeek)).toBe(takenAfter);
  });
});

// ---------- 5. A session done early ----------

test('Day A done a day early is dated the day it was done, and Day B comes next (TRN-039, T8)', async () => {
  test.setTimeout(300_000);
  test.skip(!amal, 'needs Amal, let in by the Worker');
  const { page, errors } = amal as Person;
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('How do you want to start?', { timeout: 30_000 });
  const houseId = await houseTenantId(page);
  const run = await api<{ due: boolean; today: string; weekStartsOn: string | null }>(
    page,
    'GET',
    '/api/client-profile/me/first-run',
    { tenantId: houseId },
  );
  expect(run.status, JSON.stringify(run.body)).toBe(200);
  expect(run.body.due).toBe(true);
  const today = run.body.today;
  const tomorrow = addDays(today, 1);
  const later = addDays(today, 4);
  const order = weekOrder(run.body.weekStartsOn);
  const picked = [weekdayOf(tomorrow), weekdayOf(later)];
  const inOrder = [...picked].sort((x, y) => order.indexOf(x) - order.indexOf(y));
  // Day B's day once Day A is done early: the later day picked, or tomorrow when today ends the house week, since
  // the start's week then holds only Day B (DOMAIN-RULES TRN-039).
  const dayBOn = order[6] === weekdayOf(today) ? tomorrow : later;

  // The first run, with today not picked: the week starts tomorrow.
  await page.locator('[data-way="follow"]').click();
  await expect(heading).toHaveText('How long have you trained?');
  await page.getByRole('button', { name: 'Never, or not for years', exact: true }).click();
  await expect(heading).toHaveText(/Where will you train\?|Which days suit you\?/);
  if ((await heading.textContent())?.includes('Where')) {
    await page.getByRole('button', { name: 'A gym', exact: true }).click();
  }
  await expect(heading).toHaveText('Which days suit you?');
  for (const day of picked) {
    const letter = page.locator(`button.letter[data-day="${day}"]`);
    await letter.click();
    await expect(letter).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.locator('[data-line]')).toHaveText(
    `${inOrder[0]} and ${inOrder[1]}. Two is enough to start; you can move them any week.`,
  );
  await checkPage(page, 'j7-41-days');
  await page.locator('[data-next]').click();
  await expect(heading).toHaveText('What do you want most?');
  await page.getByRole('button', { name: 'Get stronger', exact: true }).click();
  await expect(heading).toHaveText('Your week.');
  await expect(page.locator('[data-week-card]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-start-line]')).toHaveText(
    `Starts tomorrow, ${houseDayWords(tomorrow, today)}`,
  );
  await expect.soft(page.locator('[data-start-toggle]')).toHaveText('Start today instead');
  await expect(page.locator('[data-day-open] h2')).toHaveText(`Day A · ${weekdayOf(tomorrow)}`);
  await expect(page.locator('[data-day-folded]')).toContainText(`Day B · ${weekdayOf(later)}`);
  await checkPage(page, 'j7-42-your-week');
  await page.locator('[data-open-week]').click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });

  // Today before the start day: "Tomorrow · Day A", and the day's page one tap away (CX14b).
  const todayHeading = page.locator('#today-training-heading');
  await expect(todayHeading).toHaveText('Tomorrow · Day A', { timeout: 30_000 });
  await expect
    .soft(page.locator('#today-training-heading + p.summary'))
    .toHaveText(/^\s*(about \d+ minutes · )?3 moves\s*$/);
  await checkPage(page, 'j7-43-today-tomorrow');
  await todayHeading.getByRole('link', { name: 'Day A' }).click();
  await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/);
  dayAId = new URL(page.url()).pathname.split('/').pop();
  await expect(page.locator('[data-kicker]')).toHaveText('Full Body Starter · Week 1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');
  // Any session of the program may be started any day (TRN-038): nothing stands in the way.
  await expect(page.locator('[data-foot-line]')).toHaveCount(0);
  const start = page.locator('[data-start-session]');
  await expect(start).toHaveText('Start Day A');
  await checkPage(page, 'j7-44-day-a-early');

  // The health self-check, then one set logged and the workout finished.
  await start.click();
  const sheet = page.getByRole('dialog', { name: 'Before you start' });
  await expect(sheet).toBeVisible();
  for (let index = 0; index < 3; index++) {
    await sheet.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).click();
  }
  await sheet.locator('[data-health-continue]').click();
  await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
  workoutId = new URL(page.url()).searchParams.get('sessionId') ?? undefined;
  expect(workoutId, 'the started workout’s id').toBeTruthy();
  await expect(page.locator('.player-top .coach-eyebrow')).toHaveText('Full Body Starter · Week 1');
  await expect(page.locator('.workout-exercise h2')).toHaveText('Walking Lunge');
  await checkPage(page, 'j7-45-player');
  const first = page.locator('.set-card').first();
  await first.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('8');
  await first.getByRole('button', { name: 'Log set' }).click();
  const units = page.getByRole('dialog', { name: 'kg or lb?' });
  await units.getByRole('button', { name: '20 kg' }).click();
  await expect(page.locator('.logged-set').first()).toHaveText('8 kg × 8');
  await expect(page.getByRole('timer')).toBeVisible();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Finish workout' }).click();
  const question = page.getByRole('dialog', { name: 'Finish workout?' });
  await question.getByRole('button', { name: 'Confirm finish' }).click();
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary.locator('[data-finish-day]')).toHaveText('Day A done.', { timeout: 30_000 });
  // Done ahead of its day, not after it: no "Back at it" (CX14d).
  await expect(summary.locator('[data-came-back]')).toHaveCount(0);

  // The server's day: Day A counts done today and frees tomorrow; Day B is next (TRN-039).
  const day = await api<TrainingToday>(page, 'GET', '/api/training/me/today', {
    tenantId: houseId,
  });
  expect(day.status, JSON.stringify(day.body)).toBe(200);
  expect(day.body.localDate).toBe(today);
  const starter = day.body.starter;
  expect(starter, 'the starter on the day').toBeTruthy();
  expect(starter?.startsOn, 'the week starts tomorrow, so Day A was done a day early').toBe(
    tomorrow,
  );
  expect(starter?.doneToday?.letter).toBe('A');
  expect(starter?.doneToday?.day, 'a session done shows on the day it was done').toBe(today);
  expect(starter?.next?.letter, 'Day A done early frees its day: Day B comes next').toBe('B');
  const nextOn = starter?.next?.day as string;
  expect(nextOn > today, 'Day B is on a later day').toBe(true);
  expect.soft(nextOn, 'Day B on the day TRN-039 places it').toBe(dayBOn);
  const dayB = weekdayOf(nextOn);
  await expect(summary.locator('[data-finish-next]')).toHaveText(`Next: ${dayB} · Day B`);
  await checkPage(page, 'j7-46-finished-early');
  await summary.locator('a.finish-home').click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });

  // Today: Day A done, Day B next.
  await expect(todayHeading).toHaveText('Day A done.', { timeout: 30_000 });
  await expect(page.locator('.starter-next')).toHaveText(`Next: ${dayB} · Day B`);
  await checkPage(page, 'j7-47-today-done-early');

  // History dates it today, the day it was done (T8's WorkoutDay).
  const history = await api<{
    items: { workoutExecutionId: string; name: string; startedOn: string }[];
  }>(page, 'GET', '/api/training/me/history', { tenantId: houseId });
  expect(history.status, JSON.stringify(history.body)).toBe(200);
  const done = history.body.items.find((item) => item.workoutExecutionId === workoutId);
  expect(done?.name).toBe('Day A');
  expect(done?.startedOn, 'dated the day it was done, not the day it was placed on').toBe(today);

  // Day A's page: "Done on" today, and the workout's own page.
  await page.goto(`/training/house-sessions/${dayAId}`);
  await expect(page.locator('[data-foot-line]')).toHaveText(`Done on ${shortDay(today)}.`, {
    timeout: 30_000,
  });
  await expect(page.locator('[data-start-session]')).toHaveCount(0);
  await checkPage(page, 'j7-48-day-a-done-on');
  await page.locator('[data-open-workout]').click();
  await expect(page).toHaveURL(new RegExp(`/training/workouts/${workoutId}$`));
  await expect(page.locator('p.when')).toHaveText(
    new RegExp(`^\\s*${literal(shortDay(today))}( · \\d+ min)?\\s*$`),
    { timeout: 30_000 },
  );
  await checkPage(page, 'j7-49-past-workout');

  // Training's logbook, from the dock.
  await dock(page).locator('a[href="/training/program"]').click();
  await expect(page.locator('#history-heading')).toHaveText('Your logbook', { timeout: 30_000 });
  const row = page.locator('li.history-item').first();
  await expect(row.locator('.history-title strong')).toHaveText('Day A');
  await expect(row.locator('.history-date')).toHaveText(shortDay(today));
  await checkPage(page, 'j7-50-logbook');
  expectQuiet(errors, 'Amal’s pages');
});

// ---------- 6. 200% text ----------

test('the main screens again at 200% text', async ({ browser }) => {
  test.setTimeout(300_000);
  test.skip(!amal || !hala || !dayAId || !workoutId, 'needs the earlier parts');

  // A visitor: /train and its form while the week is full, and sign-in after a closing.
  const visitorContext = await newContext(browser);
  try {
    const visitor = await visitorContext.newPage();
    const errors = watchConsoleErrors(visitor);
    await biggerText(visitor);
    await visitor.goto('/train');
    await expect(stackOf(visitor)).toHaveAttribute('data-status', 'Full', { timeout: 30_000 });
    await checkPage(visitor, 'j7-60-train-full-200');
    await visitor.goto('/train/sign-up');
    await expect(visitor.locator('[data-full]')).toBeVisible({ timeout: 30_000 });
    await checkPage(visitor, 'j7-61-form-full-200');
    await openSignIn(visitor, '/auth/sign-in?reason=account-closed');
    await expect(visitor.locator('[data-account-closed]')).toHaveText(ACCOUNT_CLOSED);
    await checkPage(visitor, 'j7-62-sign-in-closed-200');
    expectQuiet(errors, 'the visitor’s pages at 200%');
  } finally {
    await visitorContext.close();
  }

  // Amal: Today, Day A's page, the workout and the logbook.
  const { page, errors } = amal as Person;
  await biggerText(page);
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toHaveText('Day A done.', {
    timeout: 30_000,
  });
  await checkPage(page, 'j7-63-today-200');
  await page.goto(`/training/house-sessions/${dayAId}`);
  await expect(page.locator('[data-foot-line]')).toHaveText(/^\s*Done on .+\.\s*$/, {
    timeout: 30_000,
  });
  await checkPage(page, 'j7-64-day-a-200');
  await page.goto(`/training/workouts/${workoutId}`);
  await expect(page.locator('p.when')).toBeVisible({ timeout: 30_000 });
  await checkPage(page, 'j7-65-past-workout-200');
  await page.goto('/training/program');
  await expect(page.locator('#history-heading')).toHaveText('Your logbook', { timeout: 30_000 });
  await checkPage(page, 'j7-66-logbook-200');
  expectQuiet(errors, 'Amal’s pages at 200%');

  // Hala: Me with both spaces, then her coach's Today.
  const client = hala as NonNullable<typeof hala>;
  await biggerText(client.page);
  await client.page.goto('/me');
  const where = client.page.getByRole('region', { name: 'Where you train' });
  await expect(where).toBeVisible({ timeout: 30_000 });
  await checkPage(client.page, 'j7-67-me-two-spaces-200');
  await where
    .getByRole('button', { name: new RegExp(`^Switch to\\s+${literal(client.atlasName)}`) })
    .click();
  await client.page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  await expect(client.page.locator('.today-coach')).toContainText(client.coach, {
    timeout: 30_000,
  });
  await checkPage(client.page, 'j7-68-atlas-today-200');
  expectQuiet(client.errors, 'Hala’s pages at 200%');
});

// ---------- 7. Leaving TB Gym ----------

test('Amal leaves TB Gym: what she reads, and Today after (CX03b2)', async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(!amal, 'needs Amal, let in by the Worker');
  // A phone of hers at 100% text (the 200% part set her first phone's text larger for good).
  const context = await newContext(browser);
  try {
    const page = await context.newPage();
    const errors = watchConsoleErrors(page);
    await signIn(page, (amal as Person).email, TRAINEE_PASSWORD);
    await page.goto('/account/security');
    const leave = page.locator('section[aria-labelledby="leave-heading"]');
    await expect(leave.locator('h2')).toHaveText('Leave TB Gym', { timeout: 30_000 });
    await leave.locator('[data-leave]').click();
    const leaving = page.getByRole('dialog', { name: 'Leave TB Gym?' });
    await expect(leaving.locator('p.message')).toHaveText(LEAVE_HOUSE, { timeout: 30_000 });
    const [left] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/client-profile/me/leave') &&
          response.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Leave permanently', exact: true }).click(),
    ]);
    expect(left.ok(), await left.text()).toBe(true);

    // No space left: Today says so, and offers TB Gym again while it takes sign-ups (no-space.html, CX03b2).
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    const none = page.locator('[data-no-workspace]');
    await expect(none.getByRole('heading', { level: 1 })).toHaveText(
      'You are not part of a coaching space right now',
      { timeout: 30_000 },
    );
    await expect(none.locator(':scope > p')).toHaveText(NO_SPACE_OPEN);
    await expect(none.getByRole('link', { name: 'Train with TB Gym' })).toBeVisible();
    await checkPage(page, 'j7-69-no-space');

    // Closing now lives on Password and security too (CLI-027), and leaving is gone from it.
    await page.goto('/account/security');
    const panel = page.locator('app-close-account section.panel');
    await expect(panel.locator('h2')).toHaveText('Close your account', { timeout: 30_000 });
    await expect(panel.locator('p.quiet')).toHaveText(
      'Erase your details from TB Gym for good. You can’t undo this.',
    );
    await expect(page.locator('section[aria-labelledby="leave-heading"]')).toHaveCount(0);
    await checkPage(page, 'j7-70-security-no-space');

    // /train reads the full week to her: her place this week was used, and leaving does not give it back.
    await page.goto('/train');
    await expect(stackOf(page)).toHaveAttribute('data-status', 'Full', { timeout: 30_000 });
    await checkPage(page, 'j7-71-train-after-leaving');
    expectQuiet(errors, 'Amal’s pages after leaving');
  } finally {
    await context.close();
  }
  await asPlatformAdmin(browser, async (admin) => {
    expect((await houseSignUp(admin)).status, 'the week is still full').toBe('Full');
  });
});
