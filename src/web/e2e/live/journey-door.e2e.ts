import type { Browser, Locator, Page, Response } from '@playwright/test';
import {
  acceptLegalDocuments,
  api,
  expect,
  requireLive,
  test,
  uniqueEmail,
  watchConsoleErrors,
} from './support';
import {
  asPlatformAdmin,
  biggerText,
  checkPage,
  houseTenantId,
  PHONE,
  putBack,
  roomForSignUps,
  signUpsPerWeekNow,
  TRAINEE_PASSWORD,
} from './journey-support';

/**
 * T24b's journey 1, the door to a first finish, walked live on a fresh T24a demo with nothing mocked. A brand-new
 * trainee goes from the homepage to Day A finished and back on Today. First the platform admin makes room on the
 * House page, because T24a leaves this week full. Then:
 *
 * - the homepage's hero line (CX06b);
 * - /train with phase B's words (CX13d), {Coach}'s card (CX19c) and WhatsApp's line (CX30);
 * - the form, with an Arabic name and Arabic-Indic digits (CX07a);
 * - Check your email: Fix it and the resend's clock (CX07b);
 * - the emailed link, and the password page with one box (CX07b) and "Keep me signed in on this phone" ticked (CX08b1);
 * - the first run's questions and the reveal (CX13c);
 * - Today as the week, with START (CX14b);
 * - the day opened, not started (CX11b1), then the health self-check (CX15);
 * - Day A as {Coach}'s workout with its guide (CX11b2), and "kg or lb?" at the first weighted set (CX01);
 * - a note typed, then Finish: the starting line and "Next: …" (CX14d), the note kept (CX04);
 * - Today with the pair of plates done (CX14b).
 *
 * The journey runs three times: at 100% text, at 200% text, and by keyboard alone. The days are picked so that Day A
 * falls today (today's weekday and one three or four days away). Each test makes room for its own sign-up and puts
 * the week's sign-ups back as the demo had them, in a finally. The tap counts follow
 * artifacts/coachless-review/reports/live-journey.md section 2 and are printed with console.log.
 */
requireLive();
test.use(PHONE);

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

/** Nour's name as an Arabic keyboard types it (CX07a, as e2e/train.e2e.ts types it). */
const ARABIC_NAME = { first: 'نور', last: 'خليل' } as const;
const LEBANON = 'TB Gym’s own plans are for people who live in Lebanon.';
const NEXT = 'Next: open the link and choose a password. Nothing to pay.';
const JOINING =
  'Hi TB Gym, I have a question about joining.\n\nPlease don’t send health details on WhatsApp.';
const NO_EMAIL =
  'Hi TB Gym, I signed up, but the email with my link hasn’t come.\n\nPlease don’t send health details on WhatsApp.';
const HEALTH_LINE = 'Please don’t send health details on WhatsApp.';
const STOP_LINE =
  'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.';
/** A note with nothing about health in it, typed and never saved, so Finish sends it (CX04). */
const NOTE = 'First time with dumbbells. 8 kg felt right on the lunges.';

/** Full Body Starter's Day A as T24a writes it (DemoWorkspaceCast.House.cs HousePrograms, RPE 8, rest 90 s). */
const DAY_A = {
  moves: ['Walking Lunge', 'Bench Press', 'Barbell Row'],
  sets: ['3 × 8–10 · rest 1:30', '3 × 8–10 · rest 1:30', '3 × 8–12 · rest 1:30'],
  couldLift: [
    'Pick a weight you could lift about 12 times.',
    'Pick a weight you could lift about 12 times.',
    'Pick a weight you could lift about 14 times.',
  ],
  totalSets: 9,
  sessionNote:
    'Warm up for five minutes first. Pick a weight you could lift twice more on every set.',
  lungeNote: 'A light dumbbell in each hand, or none on your first day.',
} as const;

interface SignUpStatus {
  readonly status: string;
  readonly coach: { firstName: string; lineOne: string | null; lineTwo: string | null } | null;
  readonly contact: { whatsAppNumber: string; hours: string | null } | null;
}

interface FirstRunRead {
  readonly due: boolean;
  readonly today: string;
  readonly weekStartsOn: string | null;
  readonly freeStarter: unknown;
}

/** The two days picked: Day A today, Day B on the other, in the week's order for the days line. */
interface Days {
  readonly today: Weekday;
  readonly other: Weekday;
  readonly order: readonly Weekday[];
  readonly inOrder: readonly [Weekday, Weekday];
}

// ---------- Counting ----------

/**
 * Taps as live-journey.md section 2 counts them: a click or a box filled. Each one is counted once, and so is the
 * email's link. A target that is off the screen when it is tapped also counts as one scroll, kept apart.
 */
class Taps {
  private taps = 0;
  private scrolls = 0;
  private readonly began = Date.now();
  private readonly marks: string[] = [];
  private readonly title: string;

  constructor(title: string) {
    this.title = title;
  }

  async tap(target: Locator): Promise<void> {
    await this.scrolledTo(target);
    await target.click();
    this.taps++;
  }

  async fill(target: Locator, value: string): Promise<void> {
    await this.scrolledTo(target);
    await target.fill(value);
    this.taps++;
  }

  /** One tap into the box, then the keyboard types straight through (an Arabic keyboard's digits move on by themselves). */
  async typeIn(target: Locator, text: string): Promise<void> {
    await this.scrolledTo(target);
    await target.click();
    await target.page().keyboard.type(text);
    this.taps++;
  }

  /** Taps made outside the page: the email's link, a legal box ticked by the shared helper. */
  add(count = 1): void {
    this.taps += count;
  }

  mark(label: string): void {
    const seconds = Math.round((Date.now() - this.began) / 1000);
    this.marks.push(`  ${label}: ${this.taps} taps, ${this.scrolls} scrolls, ${seconds} s`);
  }

  print(): void {
    console.log([`[${this.title}] from the homepage:`, ...this.marks].join('\n'));
  }

  private async scrolledTo(target: Locator): Promise<void> {
    const seen = await target.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return box.top >= 0 && box.bottom <= window.innerHeight;
    });
    if (!seen) this.scrolls++;
  }
}

type Key = 'Tab' | 'Shift+Tab' | 'Enter' | 'Space' | 'ArrowRight' | 'ArrowLeft' | 'ArrowDown';

/** The keyboard test's keys, with Tab, Enter, Space and arrows counted apart, and characters typed counted apart too. */
class Keys {
  private readonly count = { tab: 0, enter: 0, space: 0, arrows: 0, typed: 0 };
  private readonly marks: string[] = [];
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async press(key: Key): Promise<void> {
    await this.page.keyboard.press(key);
    if (key === 'Tab' || key === 'Shift+Tab') this.count.tab++;
    else if (key === 'Enter') this.count.enter++;
    else if (key === 'Space') this.count.space++;
    else this.count.arrows++;
  }

  async type(text: string): Promise<void> {
    await this.page.keyboard.type(text);
    this.count.typed += [...text].length;
  }

  mark(label: string): void {
    const { tab, enter, space, arrows, typed } = this.count;
    this.marks.push(
      `  ${label}: ${tab} Tab, ${enter} Enter, ${space} Space, ${arrows} arrows, ${typed} characters`,
    );
  }

  print(): void {
    console.log(['[keyboard] from /train:', ...this.marks].join('\n'));
  }
}

/**
 * Tab (or Shift+Tab, whichever way the target lies from the focus) until `target` has the focus, counting each key.
 * It fails when `most` keys do not reach it: that is a place the keyboard cannot reach.
 */
async function tabTo(keys: Keys, target: Locator, most = 80): Promise<void> {
  await target.waitFor();
  for (let step = 0; step < most; step++) {
    const where = await target.evaluate((element) => {
      const active = document.activeElement;
      if (active === element) return 'here';
      if (!active || active === document.body) return 'after';
      return active.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_PRECEDING
        ? 'before'
        : 'after';
    });
    if (where === 'here') return;
    await keys.press(where === 'before' ? 'Shift+Tab' : 'Tab');
  }
  await expect(target, `reached by Tab within ${most} keys`).toBeFocused();
}

// ---------- Reads and small helpers ----------

/** What /train itself reads: the week's status, the coach's card and TB Gym's WhatsApp. */
async function signUpStatus(page: Page): Promise<SignUpStatus> {
  const answer = await page.request.get('/api/auth/register/trainee');
  expect(answer.status()).toBe(200);
  return (await answer.json()) as SignUpStatus;
}

/** The status read with the parts this journey needs; the T24a demo fills both. */
async function openWithCoachAndContact(page: Page): Promise<{
  coach: NonNullable<SignUpStatus['coach']>;
  contact: NonNullable<SignUpStatus['contact']>;
}> {
  const status = await signUpStatus(page);
  expect(status.status, JSON.stringify(status)).toBe('Open');
  expect(status.coach, 'T24a fills the coach card (CX19c)').not.toBeNull();
  expect(status.contact, 'T24a fills TB Gym’s WhatsApp (CX30)').not.toBeNull();
  return { coach: status.coach!, contact: status.contact! };
}

/** The wa.me address with its ready message, as whatsAppChat (core/website/website-settings.ts) makes it. */
function chatLink(number: string, message: string): string {
  return `https://wa.me/${number.replace(/\D/g, '')}?text=${encodeURIComponent(message)}`;
}

/** The form's 202, the one answer that counts: the form waits out its three seconds by itself. */
function accepted(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/auth/register/trainee') &&
      response.request().method() === 'POST' &&
      response.status() === 202,
    { timeout: 30_000 },
  );
}

function dateBoxes(page: Page): { day: Locator; month: Locator; year: Locator } {
  return {
    day: page.getByLabel('Day', { exact: true }),
    month: page.getByLabel('Month', { exact: true }),
    year: page.getByLabel('Year', { exact: true }),
  };
}

const plateOf = (page: Page): Locator => page.locator('app-client-tabs app-today-plate a.plate');
const barOf = (page: Page): Locator => page.locator('section.today-week--bar app-week-bar');
const healthSheet = (page: Page): Locator => page.getByRole('dialog', { name: 'Before you start' });

/** Today's weekday, and a second day three or four days off, so Day A falls today and Day B on a named day. */
function daysToPick(today: string, weekStartsOn: string | null): Days {
  const index = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const otherIndex = index + 3 <= 6 ? index + 3 : index - 3;
  const first = Math.max(0, WEEKDAYS.indexOf((weekStartsOn ?? 'Monday') as Weekday));
  const order = [...WEEKDAYS.slice(first), ...WEEKDAYS.slice(0, first)];
  const [a, b] = [WEEKDAYS[index], WEEKDAYS[otherIndex]];
  const inOrder: [Weekday, Weekday] = order.indexOf(a) < order.indexOf(b) ? [a, b] : [b, a];
  return { today: a, other: b, order, inOrder };
}

/** The first run's read, for the house's today and its week's first day. */
async function firstRunRead(page: Page): Promise<FirstRunRead> {
  const tenantId = await houseTenantId(page);
  const run = await api<FirstRunRead>(page, 'GET', '/api/client-profile/me/first-run', {
    tenantId,
  });
  expect(run.status, JSON.stringify(run.body)).toBe(200);
  expect(run.body.due, 'the first run is due for a new trainee').toBe(true);
  expect(run.body.freeStarter, 'the house offers Full Body Starter to start here').not.toBeNull();
  return run.body;
}

/**
 * Console errors, leaving out the browser's own "Failed to load resource" lines. A visitor's 401 on the session read
 * is one of those, and the app answers it itself. invite-and-onboard.e2e.ts reads the errors the same way.
 */
function realErrors(errors: readonly string[]): string[] {
  return errors.filter((error) => !error.startsWith('Failed to load resource'));
}

// ---------- Step 1: the House page ----------

/**
 * The platform admin raises the week's sign-ups through the House page at 1440 x 900 (N9a2's sheet). The new figure
 * is the places taken + 2: one place for Tala, whom the Worker's sweep lets in as soon as there is room (D13), and one
 * for this sign-up, as roomForSignUps counts it.
 */
async function raiseOnTheHousePage(browser: Browser): Promise<void> {
  await asPlatformAdmin(browser, async (admin) => {
    await admin.goto('/admin/house');
    await expect(admin.getByRole('heading', { name: 'House', level: 1 })).toBeVisible();
    const signUp = admin.locator('[data-sign-up]');
    // T24a leaves this week full on purpose, and every journey puts the figure back after its sign-ups. Soft, so a
    // run after one that was stopped midway still walks the door.
    await expect.soft(signUp.locator('app-status-pill')).toHaveText('Full this week');
    const taken = Number(
      (await signUp.locator('app-stat-tile .value').first().textContent())?.trim(),
    );
    expect(Number.isInteger(taken), 'Places taken reads a number').toBe(true);
    await checkPage(admin, 'door-01-house-full-1440');

    const perWeek = admin.locator('li[data-setting="SignUpsPerWeek"]');
    await perWeek.getByRole('button', { name: 'Change new sign-ups a week' }).click();
    const sheet = admin.getByRole('dialog', { name: 'Change new sign-ups a week', exact: true });
    const raised = taken + 2;
    await sheet.getByLabel('New sign-ups a week').fill(String(raised));
    await checkPage(admin, 'door-01-house-sheet-1440');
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
    await expect(admin.getByText(`New sign-ups a week is now ${raised}.`)).toBeVisible();
    await expect(perWeek.locator('[data-value]')).toHaveText(String(raised));
    await expect(signUp.locator('app-status-pill')).toHaveText('Open');
    await checkPage(admin, 'door-01-house-open-1440');
  });
}

// ---------- Steps 2 to 15, by touch ----------

interface Walk {
  readonly page: Page;
  readonly taps: Taps;
  /** Each still's prefix: door-100 or door-200. */
  readonly label: string;
}

interface FormTyping {
  /** The date typed straight into Day, as an Arabic keyboard writes it. */
  readonly date: string;
  /** What the three boxes then hold. */
  readonly shown: readonly [string, string, string];
  readonly birthDate: string;
  /** A first try with a mistyped address, put right with Fix it. */
  readonly fixIt: boolean;
}

/** Steps 2 and 3: the homepage's hero line, one tap to /train, and /train's words, {Coach}'s card and WhatsApp's line. */
async function homeToTrain(
  walk: Walk,
  coach: NonNullable<SignUpStatus['coach']>,
  contact: NonNullable<SignUpStatus['contact']>,
): Promise<void> {
  const { page, taps, label } = walk;
  await page.goto('/');
  await expect(page.locator('p.hero__door')).toHaveText('Training on your own? Start free→');
  await checkPage(page, `${label}-02-home`);
  await taps.tap(page.locator('a.hero__door-link'));
  await expect(page).toHaveURL(/\/train$/);
  taps.mark('/train');

  // Phase B's words (CX13d).
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first week, in a minute.');
  await expect(page.locator('.auth-lead')).toHaveText(
    'Sign up, answer a few questions, and TB Gym’s coach puts a week of training on the days you choose. Free, and it stays free.',
  );
  await expect(page.locator('.auth-stack[data-status]')).toHaveAttribute('data-status', 'Open');
  await expect(page.locator('a.train-start')).toHaveText('Start free');
  await expect(page.locator('[data-logbook]')).toContainText('Start without a plan');

  // {Coach}'s card (CX19c), as the settings name it.
  const card = page.locator('app-house-coach-card.train-coach');
  await expect(card.locator('[data-coach-name]')).toHaveText(`${coach.firstName}, TB Gym’s coach`);
  await expect(card.locator('[data-coach-line]')).toHaveText(
    [coach.lineOne, coach.lineTwo].filter((line): line is string => line !== null),
  );

  // WhatsApp's line just before the clock while open (CX30), the number a wa.me link with the joining message.
  const whatsApp = page.locator('.train-below app-house-whatsapp');
  await expect(whatsApp).toContainText('Questions first? WhatsApp us at');
  await expect(whatsApp).toContainText(contact.whatsAppNumber);
  if (contact.hours) await expect(whatsApp).toContainText(`· ${contact.hours}.`);
  await expect(whatsApp).toContainText(HEALTH_LINE);
  const number = whatsApp.locator('a.contact-number');
  await expect(number).toHaveAttribute('href', chatLink(contact.whatsAppNumber, JOINING));
  await expect(number).toHaveAttribute('target', '_blank');
  await expect(page.locator('[data-clock]')).toBeVisible();
  expect(
    await page.evaluate(() => {
      const line = document.querySelector('.train-below app-house-whatsapp');
      const clock = document.querySelector('[data-clock]');
      return (
        !!line &&
        !!clock &&
        !!(line.compareDocumentPosition(clock) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    }),
    'WhatsApp’s line stands just before the clock',
  ).toBe(true);
  await checkPage(page, `${label}-03-train`);
}

/** Check your email as the form's own answer leaves it (CX07b): the address, Spam, Fix it, the clock, WhatsApp. */
async function expectCheckYourEmail(
  page: Page,
  email: string,
  contact: NonNullable<SignUpStatus['contact']>,
): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Check your email.' })).toBeFocused();
  await expect(page).toHaveURL(/\/train\/sign-up\?sent=1$/);
  await expect(
    page.getByText(`We sent a link to ${email}. It works once, for one day.`),
  ).toBeVisible();
  await expect(
    page.getByText('Not there after a minute? Look in Spam or Promotions.'),
  ).toBeVisible();
  await expect(page.locator('[data-fix]')).toContainText('Wrong address?');
  // The form's own link went just now, so Send it again rests two minutes with the time left on it.
  const resend = page.getByRole('button', { name: 'Send it again' });
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveText(/^\s*Send it again\s+in [12]:\d\d\s*$/);
  const noEmail = page.locator('app-house-whatsapp', { hasText: 'Still nothing after 5 minutes?' });
  await expect(noEmail.locator('a.contact-number')).toHaveAttribute(
    'href',
    chatLink(contact.whatsAppNumber, NO_EMAIL),
  );
}

/** Steps 4 and 5: the form with an Arabic name and Arabic-Indic digits (CX07a), then Check your email (CX07b). */
async function theForm(
  walk: Walk,
  contact: NonNullable<SignUpStatus['contact']>,
  typing: FormTyping,
): Promise<{ email: string; link: string }> {
  const { page, taps, label } = walk;
  await taps.tap(page.locator('a.train-start'));
  await expect(page).toHaveURL(/\/train\/sign-up$/);
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('Create your account.');
  await expect(page.locator('form app-date-input + [data-lebanon]')).toHaveText(LEBANON);
  await expect(page.locator('form button[type="submit"] + [data-next]')).toHaveText(NEXT);
  // No password and no box on the form: both wait for the proven mailbox.
  await expect(page.getByLabel('Password')).toHaveCount(0);
  await expect(page.locator('fieldset[data-legal]')).toHaveCount(0);

  const email = uniqueEmail('door');
  const firstTry = typing.fixIt ? uniqueEmail('door-typo') : email;
  await taps.typeIn(page.getByLabel('First name'), ARABIC_NAME.first);
  await taps.typeIn(page.getByLabel('Last name'), ARABIC_NAME.last);
  await taps.fill(page.getByLabel('Email'), firstTry);
  const boxes = dateBoxes(page);
  await taps.typeIn(boxes.day, typing.date);

  for (const [box, name] of [
    [page.getByLabel('First name'), ARABIC_NAME.first],
    [page.getByLabel('Last name'), ARABIC_NAME.last],
  ] as const) {
    await expect(box).toHaveValue(name);
    await expect(box).toHaveAttribute('dir', 'auto');
    expect(await box.evaluate((element) => element.matches(':dir(rtl)'))).toBe(true);
  }
  await expect(boxes.day).toHaveValue(typing.shown[0]);
  await expect(boxes.month).toHaveValue(typing.shown[1]);
  await expect(boxes.year).toHaveValue(typing.shown[2]);
  await expect(boxes.year).toBeFocused();
  await expect(page.locator('app-date-input .tb-field__support--error')).toHaveCount(0);
  await expect(page.locator('#train-hollow')).toHaveValue('');
  await checkPage(page, `${label}-04-form`);

  const send = page.getByRole('button', { name: 'Email me the link', exact: true });
  let [answer] = await Promise.all([accepted(page), taps.tap(send)]);
  // Sent as typed: the Arabic name kept, the digits read as 14 March 1996 (CX07a).
  expect(answer.request().postDataJSON()).toMatchObject({
    firstName: ARABIC_NAME.first,
    lastName: ARABIC_NAME.last,
    email: firstTry,
    birthDate: typing.birthDate,
  });
  await expectCheckYourEmail(page, firstTry, contact);
  await checkPage(page, `${label}-05-check-your-email`);

  if (typing.fixIt) {
    taps.mark('"Check your email" (the first, before Fix it)');
    // Wrong address: Fix it brings the form back with everything typed kept and the email box focused.
    await taps.tap(page.getByRole('button', { name: 'Fix it' }));
    await expect(heading).toHaveText('Create your account.');
    await expect(page.getByLabel('First name')).toHaveValue(ARABIC_NAME.first);
    await expect(boxes.year).toHaveValue(typing.shown[2]);
    await expect(page.getByLabel('Email')).toHaveValue(firstTry);
    await expect(page.getByLabel('Email')).toBeFocused();
    await checkPage(page, `${label}-05-fix-it`);
    await taps.fill(page.getByLabel('Email'), email);
    [answer] = await Promise.all([accepted(page), taps.tap(send)]);
    await expectCheckYourEmail(page, email, contact);
    await checkPage(page, `${label}-05-check-your-email-again`);
  }
  taps.mark('"Check your email"');

  const body = (await answer.json()) as { developmentConfirmationUrl: string | null };
  expect(
    body.developmentConfirmationUrl,
    'the development confirmation link (the demo runs the capture mail adapter)',
  ).toBeTruthy();
  return { email, link: body.developmentConfirmationUrl as string };
}

/** Steps 6 and 7: the emailed link, the password page's one box and "Keep me signed in" ticked (CX07b, CX08b1). */
async function thePassword(walk: Walk, email: string, link: string): Promise<void> {
  const { page, taps, label } = walk;
  // The API writes its own public origin into the link; the page opens at the origin under test, as a mail opens it.
  const address = new URL(link);
  await page.goto(`${address.pathname}${address.search}`);
  taps.add();
  await expect(
    page.getByText(`Choose a password for ${email}. You’ll use it to sign in.`),
  ).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(1);
  await expect(page.getByLabel('Keep me signed in on this phone')).toBeChecked();
  await expect(page.getByText('Not your phone? Untick this.')).toBeVisible();
  await checkPage(page, `${label}-06-password`);

  // A fresh demo publishes no legal document, so there is nothing to tick; any there is counts as a tap.
  taps.add(await page.locator('fieldset[data-legal] input[type="checkbox"]').count());
  await acceptLegalDocuments(page);
  await taps.fill(page.getByLabel('Password', { exact: true }), TRAINEE_PASSWORD);
  await taps.tap(page.getByRole('button', { name: 'Confirm and sign in' }));

  // Today hands the new trainee to the first run (CX13c).
  await page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
  expect(page.url()).not.toContain('code=');
  taps.mark('first signed-in screen');

  // Kept on this phone (CX08b1): the sign-in cookie lasts about 30 days, and the phone holds the nameless mark.
  const cookie = (await page.context().cookies()).find((item) =>
    /^(__Host-)?tb-gym\.auth$/.test(item.name),
  );
  expect(cookie, 'the sign-in cookie').toBeDefined();
  const daysLeft = (cookie!.expires * 1000 - Date.now()) / 86_400_000;
  expect(daysLeft).toBeGreaterThan(29.9);
  expect(daysLeft).toBeLessThan(30.1);
  expect(await page.evaluate(() => localStorage.getItem('tb.kept-signed-in'))).toBe('1');
}

/** Step 8: the first run's three questions and the reveal (CX13c); the days put Day A today. */
async function theFirstRun(walk: Walk, coach: string): Promise<Days> {
  const { page, taps, label } = walk;
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('How do you want to start?', { timeout: 30_000 });
  await expect(page.locator('app-client-tabs')).toHaveCount(0);
  const run = await firstRunRead(page);
  const days = daysToPick(run.today, run.weekStartsOn);
  // Where they train is asked only while the house offers a program at home; T24a's are all for a gym.
  await expect(page.locator('[data-follow-line]')).toHaveText(
    `Three questions, then ${coach}’s program for you. Free.`,
  );
  await checkPage(page, `${label}-07-start`);

  await taps.tap(page.locator('[data-way="follow"]'));
  await expect(heading).toHaveText('How long have you trained?');
  await expect(page.locator('[data-counter]')).toHaveText('1 of 3');
  await checkPage(page, `${label}-08-trained`);
  await taps.tap(page.getByRole('button', { name: 'Never, or not for years', exact: true }));
  await expect(heading).toHaveText(/Where will you train\?|Which days suit you\?/);
  if ((await heading.textContent())?.includes('Where')) {
    await taps.tap(page.getByRole('button', { name: 'A gym', exact: true }));
  }

  await expect(heading).toHaveText('Which days suit you?');
  for (const day of [days.today, days.other]) {
    const letter = page.locator(`button.letter[data-day="${day}"]`);
    await taps.tap(letter);
    await expect(letter).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.locator('[data-line]')).toHaveText(
    `${days.inOrder[0]} and ${days.inOrder[1]}. Two is enough to start; you can move them any week.`,
  );
  await checkPage(page, `${label}-09-days`);
  await taps.tap(page.locator('[data-next]'));

  await expect(heading).toHaveText('What do you want most?');
  await checkPage(page, `${label}-10-goal`);
  await taps.tap(page.getByRole('button', { name: 'Get stronger', exact: true }));

  // The reveal: the week starts today, {Coach}'s program, Day A today and Day B on the other day.
  await expect(heading).toHaveText('Your week.');
  const card = page.locator('[data-week-card]');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-start-line]')).toHaveText(/^\s*Starts today, /);
  await expect(card.locator('#first-run-program strong')).toHaveText('Full Body Starter');
  await expect(card.locator('[data-by]')).toHaveText(`· by ${coach}`);
  await expect(card.locator('[data-why]')).toContainText('Why this one:');
  await expect(card.locator('[data-wrote]')).toHaveText(
    `${coach} wrote it for exactly that start.`,
  );
  // The starter's later weeks are the same lifts, no heavier, as its page says (CX47b, L321, L325).
  await expect(card.locator('[data-goal-line]')).toHaveText('Then the same moves each week.');
  await expect(page.locator('[data-day-open] h2')).toHaveText(`Day A · ${days.today}`);
  await expect(page.locator('[data-day-folded]')).toContainText(`Day B · ${days.other}`);
  await checkPage(page, `${label}-11-your-week`);
  await taps.tap(page.locator('[data-open-week]'));
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  return days;
}

/** Step 9: Today as the week (CX14b). Day A is due today, the plate reads START, and {Coach}'s line is there. */
async function todayWithStart(page: Page, label: string, coach: string): Promise<void> {
  await expect(page.locator('#today-training-heading')).toHaveText('Today · Day A', {
    timeout: 30_000,
  });
  await expect(page.locator('#today-training-heading a.today-open')).toHaveAttribute(
    'href',
    /^\/training\/house-sessions\//,
  );
  const moves = page.locator('ul.starter-moves li');
  await expect(moves).toHaveCount(3);
  await expect(moves.first()).toContainText('Walking Lunge');
  await expect(page.getByText('Nothing is recorded until you start the workout.')).toBeVisible();
  const bar = barOf(page);
  await expect(bar.locator('rect.plate[data-state="today"]')).toHaveCount(2);
  // The count is the program week's (StarterWeek.cs: WeekSessionCount), so 2 even when Day B falls in next week.
  await expect(bar.locator('[data-week-line]')).toHaveText(
    'Week 1 of Full Body Starter · 0 of 2 done',
  );
  await expect(plateOf(page)).toHaveAttribute('data-look', 'start');
  await expect(plateOf(page)).toHaveAttribute('aria-label', 'Start workout: Day A');
  const said = page.locator('figure[data-coach-line]');
  await expect(said.locator('.coach-quote')).toHaveText('Twice a week is enough to start.');
  await expect(said.locator('figcaption')).toContainText(`${coach}, to everyone starting out`);
  await checkPage(page, `${label}-12-today-start`);
}

/** Step 10: START opens Day A's page and starts nothing (CX11b1, CX14b). */
async function theSessionPage(walk: Walk, writes: string[]): Promise<void> {
  const { page, taps, label } = walk;
  const since = writes.length;
  await taps.tap(plateOf(page));
  await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/);
  await expect(page.locator('[data-kicker]')).toHaveText('Full Body Starter · Week 1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');
  await expect(page.locator('[data-lede]')).toHaveText('3 moves.');
  await expect(page.locator('[data-session-note]')).toHaveText(DAY_A.sessionNote);
  await expect(page.locator('[data-move] h2')).toHaveText([...DAY_A.moves]);
  await expect(page.locator('[data-sets]')).toHaveText([...DAY_A.sets]);
  await expect.soft(page.locator('[data-could-lift]')).toHaveText([...DAY_A.couldLift]);
  await expect(page.locator('[data-move-note]')).toHaveText(DAY_A.lungeNote);
  await expect(page.locator('[data-back]')).toHaveText('Today');
  // Off Today, the plate reads TODAY and leads back.
  await expect(plateOf(page)).toHaveAttribute('data-look', 'today');
  await expect(plateOf(page)).toHaveAttribute('aria-label', 'Today: Day A is due');
  await checkPage(page, `${label}-13-day-a`);
  expect(
    writes.slice(since).filter((write) => write.includes('/api/training/')),
    'opening the day starts nothing',
  ).toEqual([]);
}

/** Step 11: Start Day A asks the health self-check first (CX15); three Noes and Continue open the player. */
async function theHealthCheck(walk: Walk): Promise<string> {
  const { page, taps, label } = walk;
  await taps.tap(page.getByRole('button', { name: 'Start Day A', exact: true }));
  const sheet = healthSheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Three questions. Only the date stays on this phone.');
  await expect(sheet.locator('fieldset')).toHaveCount(3);
  await checkPage(page, `${label}-14-health-check`);
  for (let index = 0; index < 3; index++) {
    await taps.tap(sheet.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }));
  }
  await taps.tap(sheet.locator('[data-health-continue]'));
  await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
  const workoutId = new URL(page.url()).searchParams.get('sessionId');
  expect(workoutId, 'the started workout’s id').toBeTruthy();
  return workoutId as string;
}

/**
 * Steps 12 to 14. Day A plays as {Coach}'s workout, with its guide and no target (CX11b2). "kg or lb?" comes at the
 * first weighted set (CX01). Two sets are logged and a note typed, then Finish shows "Day A done.", the starting line
 * and "Next: …" (CX14d). The typed note goes with the finish (CX04).
 */
async function thePlayer(walk: Walk, days: Days): Promise<void> {
  const { page, taps, label } = walk;
  await expect(page.locator('.player-top .coach-eyebrow')).toHaveText('Full Body Starter · Week 1');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');
  await expect(page.locator('[data-stop-line]')).toHaveText(STOP_LINE);
  await expect(page.locator('.workout-exercise h2')).toHaveText('Walking Lunge');
  await expect(page.locator('.guide-sets')).toHaveText('3 × 8–10');
  await expect.soft(page.locator('.guide-could-lift')).toHaveText(DAY_A.couldLift[0]);
  await expect(page.locator('.exercise-about .coach-note')).toHaveText(DAY_A.lungeNote);
  await expect(page.locator('.guide-line')).toHaveCount(3);
  await expect
    .soft(page.locator('.guide-line').first())
    .toHaveText('Guide: 8–10 reps · about 2 reps left · rest 1:30');
  await expect(page.getByText('Target:')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Your gym’s plates: kg or lb' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'kg' })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'lb' })).not.toBeChecked();
  const sets = page.locator('.set-card');
  const first = sets.nth(0);
  // The reps start at the guide's lowest; nothing done before, so no weight (TRN-029 v4).
  await expect(
    first.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }),
  ).toHaveValue('8');
  await expect(first.getByRole('spinbutton', { name: 'Actual weight', exact: true })).toHaveValue(
    '',
  );
  await checkPage(page, `${label}-15-player`);

  // The first weighted set asks kg or lb (CX01); 20 kg saves the account's unit and logs the set in it.
  await taps.fill(first.getByRole('spinbutton', { name: 'Actual weight', exact: true }), '8');
  await taps.tap(first.getByRole('button', { name: 'Log set' }));
  const units = page.getByRole('dialog', { name: 'kg or lb?' });
  await expect(units.getByRole('heading', { name: 'kg or lb?' })).toBeFocused();
  await expect(units).toContainText('Pick what your gym’s plates say.');
  await expect(units).toContainText('Change it any time on Me.');
  await expect(units.getByRole('button', { name: /^(20 kg|45 lb)$/ })).toHaveText([
    '20 kg',
    '45 lb',
  ]);
  await checkPage(page, `${label}-16-kg-or-lb`);
  await taps.tap(units.getByRole('button', { name: '20 kg' }));
  await expect(units).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'kg' })).toBeChecked();
  await expect(page.locator('.logged-set').first()).toHaveText('8 kg × 8');
  taps.mark('first logged set');

  // The guide's rest runs (1:30); Skip ends it.
  await expect(page.getByRole('timer')).toBeVisible();
  await expect.soft(page.getByRole('timer')).toContainText(/1:(30|29|28|27|26)/);
  await checkPage(page, `${label}-17-rest`);
  await taps.tap(page.getByRole('button', { name: 'Skip' }));
  await expect(page.getByRole('timer')).toHaveCount(0);

  // Set 2 holds set 1's numbers in a coach's workout of one's own (T5a); one tap logs it.
  const second = sets.nth(1);
  const secondWeight = second.getByRole('spinbutton', { name: 'Actual weight', exact: true });
  await expect.soft(second.locator('.set-copied')).toHaveText('Same as set 1');
  if ((await secondWeight.inputValue()) !== '8') await taps.fill(secondWeight, '8');
  await taps.tap(second.getByRole('button', { name: 'Log set' }));
  await expect(page.locator('.logged-set')).toHaveText(['8 kg × 8', '8 kg × 8']);
  await taps.tap(page.getByRole('button', { name: 'Skip' }));

  // A note typed and never saved: Finish takes it (CX04), and the question says where it goes.
  await taps.tap(page.locator('.workout-footer summary', { hasText: 'Workout note' }));
  await taps.fill(page.getByRole('textbox', { name: 'Workout note' }), NOTE);
  await checkPage(page, `${label}-18-note`);
  await taps.tap(page.getByRole('button', { name: 'Finish workout' }));
  const question = page.getByRole('dialog', { name: 'Finish workout?' });
  await expect(question.getByRole('heading', { name: 'Finish workout?' })).toBeFocused();
  await expect(question.locator('.message')).toHaveText(
    `2 of ${DAY_A.totalSets} sets logged. The empty ones can’t be logged afterwards. Your note is saved with the workout.`,
  );
  // A coach's workout keeps its session's name: no name box (CX11b2).
  await expect(question.getByRole('textbox')).toHaveCount(0);
  await checkPage(page, `${label}-19-finish-question`);
  await taps.tap(question.getByRole('button', { name: 'Confirm finish' }));

  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary.locator('[data-finish-day]')).toHaveText('Day A done.', { timeout: 30_000 });
  await expect(summary.locator('[data-finish-line]')).toHaveText(/· 2 sets · 1 move$/);
  await expect(summary.locator('[data-starting-heading]')).toHaveText(
    'Your starting line: 1 move, 2 sets.',
  );
  await expect(summary.locator('.start-list li')).toHaveCount(1);
  await expect(summary.locator('.start-list li').first()).toContainText('Walking Lunge');
  await expect.soft(summary.locator('.start-list li').first()).toContainText('8 kg × 8');
  await expect(summary.locator('.start-next')).toHaveText(
    'Next time, these are the numbers to beat.',
  );
  await expect(summary.locator('[data-came-back]')).toHaveCount(0);
  await expect(summary.locator('[data-finish-next]')).toHaveText(`Next: ${days.other} · Day B`);
  await checkPage(page, `${label}-20-finished`);
  await taps.tap(summary.locator('a.finish-home'));
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
}

/** Step 15: Today with Day A done, the pair of plates filled, the next day named, and the plate reading done (CX14b). */
async function todayAfterTheFinish(page: Page, label: string, days: Days): Promise<void> {
  await expect(page.locator('#today-training-heading')).toHaveText('Day A done.', {
    timeout: 30_000,
  });
  await expect(page.locator('.starter-next')).toHaveText(`Next: ${days.other} · Day B`);
  const bar = barOf(page);
  await expect(bar.locator('rect.plate[data-state="done"]')).toHaveCount(2);
  await expect(bar.locator('rect.plate[data-state="today"]')).toHaveCount(0);
  await expect(bar.locator('[data-week-line]')).toHaveText(
    'Week 1 of Full Body Starter · 1 of 2 done',
  );
  await expect(plateOf(page)).toHaveAttribute('data-look', 'done');
  await expect(plateOf(page)).toHaveAttribute('aria-label', 'Today: workout done');
  // {Coach}'s "Twice a week" line is said only while no session was ever finished.
  await expect(page.locator('figure[data-coach-line]')).toHaveCount(0);
  await checkPage(page, `${label}-21-today-done`);
}

/** The note typed before Finish is kept with the workout (CX04), as the past workout's page reads it. */
async function noteKept(page: Page, label: string, workoutId: string): Promise<void> {
  await page.goto(`/training/workouts/${workoutId}`);
  await expect(page.locator('section.notes .note-text')).toHaveText([NOTE], { timeout: 30_000 });
  await checkPage(page, `${label}-22-past-workout`);
}

/** Steps 2 to 15 by touch, then the note kept, on the phone `page`. */
async function walkTheDoor(
  page: Page,
  label: string,
  typing: FormTyping,
  title: string,
): Promise<void> {
  const taps = new Taps(title);
  const walk: Walk = { page, taps, label };
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET')
      writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  const { coach, contact } = await openWithCoachAndContact(page);

  await homeToTrain(walk, coach, contact);
  const { email, link } = await theForm(walk, contact, typing);
  await thePassword(walk, email, link);
  const days = await theFirstRun(walk, coach.firstName);
  await todayWithStart(page, label, coach.firstName);
  await theSessionPage(walk, writes);
  const workoutId = await theHealthCheck(walk);
  await thePlayer(walk, days);
  await todayAfterTheFinish(page, label, days);
  taps.mark('Today after the finish');
  taps.print();
  await noteKept(page, label, workoutId);
}

// ---------- The three tests ----------

/**
 * Journey 1 at 100% text, on a 360 x 800 phone. It proves:
 * - the House page's sign-ups-a-week sheet (N9a2), used to make room for this week;
 * - the homepage's hero line (CX06b), and /train with phase B's words (CX13d), {Coach}'s card (CX19c) and WhatsApp's line (CX30);
 * - the form with an Arabic name and Arabic-Indic digits (CX07a);
 * - Check your email with Fix it and the resend's clock (CX07b);
 * - the password page's one box (CX07b), "Keep me signed in on this phone" and its 30-day cookie (CX08b1);
 * - the first run and its reveal (CX13c), and Today as the week with START (CX14b);
 * - the day opened and not started (CX11b1), then the health self-check (CX15);
 * - Day A as {Coach}'s workout with its guide (CX11b2), and "kg or lb?" (CX01);
 * - the starting line and "Next: …" (CX14d), the note kept (CX04), and Today with the pair of plates done (CX14b).
 */
test('the door to a first finish at 100% text: room made on the House page, an Arabic name, Fix it, the first run, Day A and Today done', async ({
  browser,
  page,
}) => {
  test.setTimeout(600_000);
  const errors = watchConsoleErrors(page);
  const stored = await signUpsPerWeekNow(browser);
  try {
    await raiseOnTheHousePage(browser);
    await walkTheDoor(
      page,
      'door-100',
      { date: '١٤٠٣١٩٩٦', shown: ['14', '03', '1996'], birthDate: '1996-03-14', fixIt: true },
      '100% text',
    );
    expect.soft(realErrors(errors), 'no console errors').toEqual([]);
  } finally {
    await putBack(browser, stored);
  }
});

/**
 * Journey 1 again at 200% text, a phone's largest text setting, on the same 360 x 800 phone. It proves the same rows
 * as the test above (CX06b, CX13d, CX19c, CX30, CX07a, CX07b, CX08b1, CX13c, CX14b, CX11b1, CX15, CX11b2, CX01,
 * CX14d, CX04), now with nothing cut, sideways or overlapping at that size. The date is typed with spaces
 * ('١٤ ٣ ١٩٩٦'), as e2e/train.e2e.ts's 200% case types it. Room is made by the API rather than on the House page.
 * There is no Fix it detour.
 */
test('the door to a first finish at 200% text', async ({ browser, page }) => {
  test.setTimeout(600_000);
  const errors = watchConsoleErrors(page);
  const stored = await signUpsPerWeekNow(browser);
  try {
    await roomForSignUps(browser);
    await biggerText(page);
    await walkTheDoor(
      page,
      'door-200',
      { date: '١٤ ٣ ١٩٩٦', shown: ['14', '3', '1996'], birthDate: '1996-03-14', fixIt: false },
      '200% text',
    );
    expect.soft(realErrors(errors), 'no console errors').toEqual([]);
  } finally {
    await putBack(browser, stored);
  }
});

/**
 * Journey 1 by keyboard alone, from /train's Start free to Today after the finish. It proves keyboard reach for CX13d,
 * CX07a (the date typed straight through, Tab from Year to the button, Enter sends), CX07b (Enter in the password
 * box), CX13c, CX14b (the plate by Tab), CX11b1, CX15, CX45a (Enter in a set's box logs it), CX01, CX04 and CX14d.
 *
 * Tab, Shift+Tab, Enter and Space do almost everything. Arrows are needed in two places, both native or WAI-ARIA
 * patterns, and are counted apart:
 * - "Which days suit you?" is one toolbar with one Tab stop, so only its first day is reachable by Tab (week-bar.ts);
 * - each health question is a pair of native radios, and Tab lands on Yes, so only an arrow reaches No.
 * The emailed link is opened in the mail app, outside the page, so it is opened by address here.
 */
test('the door to a first finish by keyboard alone, from /train’s Start free to Today after the finish', async ({
  browser,
  page,
}) => {
  test.setTimeout(600_000);
  const errors = watchConsoleErrors(page);
  const stored = await signUpsPerWeekNow(browser);
  try {
    await roomForSignUps(browser);
    const keys = new Keys(page);
    const { coach } = await openWithCoachAndContact(page);
    const heading = page.getByRole('heading', { level: 1 });

    // /train to Check your email.
    await page.goto('/train');
    await expect(heading).toHaveText('Your first week, in a minute.');
    await checkPage(page, 'door-keys-01-train');
    await tabTo(keys, page.locator('a.train-start'));
    await keys.press('Enter');
    await expect(page).toHaveURL(/\/train\/sign-up$/);
    await expect(heading).toHaveText('Create your account.');
    await checkPage(page, 'door-keys-02-form');
    await tabTo(keys, page.getByLabel('First name'));
    await keys.type('Rana');
    await keys.press('Tab');
    await expect(page.getByLabel('Last name')).toBeFocused();
    await keys.type('Haddad');
    await keys.press('Tab');
    await expect(page.getByLabel('Email')).toBeFocused();
    const email = uniqueEmail('door-keys');
    await keys.type(email);
    await keys.press('Tab');
    const boxes = dateBoxes(page);
    await expect(boxes.day).toBeFocused();
    // Straight through with no Tab: each box moves on once full (CX07a).
    await keys.type('14051996');
    await expect(boxes.day).toHaveValue('14');
    await expect(boxes.month).toHaveValue('05');
    await expect(boxes.year).toHaveValue('1996');
    await expect(boxes.year).toBeFocused();
    // Tab from Year passes the trap box by for the button, and Enter sends.
    await keys.press('Tab');
    await expect(
      page.getByRole('button', { name: 'Email me the link', exact: true }),
    ).toBeFocused();
    const [answer] = await Promise.all([accepted(page), keys.press('Enter')]);
    await expect(page.getByRole('heading', { level: 1, name: 'Check your email.' })).toBeFocused();
    await expect(
      page.getByText(`We sent a link to ${email}. It works once, for one day.`),
    ).toBeVisible();
    await checkPage(page, 'door-keys-03-check-your-email');
    keys.mark('"Check your email"');
    const link = ((await answer.json()) as { developmentConfirmationUrl: string | null })
      .developmentConfirmationUrl;
    expect(link, 'the development confirmation link').toBeTruthy();

    // The link, then the password: Enter in the box sends it.
    const address = new URL(link as string);
    await page.goto(`${address.pathname}${address.search}`);
    await expect(
      page.getByText(`Choose a password for ${email}. You’ll use it to sign in.`),
    ).toBeVisible();
    await expect(page.getByLabel('Keep me signed in on this phone')).toBeChecked();
    await checkPage(page, 'door-keys-04-password');
    for (const box of await page.locator('fieldset[data-legal] input[type="checkbox"]').all()) {
      await tabTo(keys, box);
      await keys.press('Space');
    }
    await tabTo(keys, page.getByLabel('Password', { exact: true }));
    await keys.type(TRAINEE_PASSWORD);
    await keys.press('Enter');
    await page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
    keys.mark('first signed-in screen');

    // The first run.
    await expect(heading).toHaveText('How do you want to start?', { timeout: 30_000 });
    const run = await firstRunRead(page);
    const days = daysToPick(run.today, run.weekStartsOn);
    await checkPage(page, 'door-keys-05-start');
    await tabTo(keys, page.locator('[data-way="follow"]'));
    await keys.press('Enter');
    await expect(heading).toHaveText('How long have you trained?');
    await tabTo(keys, page.getByRole('button', { name: 'Never, or not for years', exact: true }));
    await keys.press('Enter');
    await expect(heading).toHaveText(/Where will you train\?|Which days suit you\?/);
    if ((await heading.textContent())?.includes('Where')) {
      await tabTo(keys, page.getByRole('button', { name: 'A gym', exact: true }));
      await keys.press('Enter');
    }
    await expect(heading).toHaveText('Which days suit you?');
    // One Tab stop for the whole week; the arrows move along it and Space picks (week-bar.ts move()).
    await tabTo(keys, page.locator('button.letter[tabindex="0"]'));
    for (const day of [days.today, days.other]) {
      for (let step = 0; step < 7; step++) {
        const at = await page.evaluate(
          () => (document.activeElement as HTMLElement | null)?.dataset['day'] ?? null,
        );
        if (at === day) break;
        await keys.press(
          days.order.indexOf(day) > days.order.indexOf(at as Weekday) ? 'ArrowRight' : 'ArrowLeft',
        );
      }
      const letter = page.locator(`button.letter[data-day="${day}"]`);
      await expect(letter).toBeFocused();
      await keys.press('Space');
      await expect(letter).toHaveAttribute('aria-pressed', 'true');
    }
    await checkPage(page, 'door-keys-06-days');
    await tabTo(keys, page.locator('[data-next]'));
    await keys.press('Enter');
    await expect(heading).toHaveText('What do you want most?');
    await tabTo(keys, page.getByRole('button', { name: 'Get stronger', exact: true }));
    await keys.press('Enter');
    await expect(heading).toHaveText('Your week.');
    await expect(page.locator('[data-day-open] h2')).toHaveText(`Day A · ${days.today}`);
    await checkPage(page, 'door-keys-07-your-week');
    await tabTo(keys, page.locator('[data-open-week]'));
    await keys.press('Enter');
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });

    // Today, the plate, Day A's page.
    await todayWithStart(page, 'door-keys-08', coach.firstName);
    await tabTo(keys, plateOf(page));
    await keys.press('Enter');
    await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');
    await checkPage(page, 'door-keys-09-day-a');
    await tabTo(keys, page.getByRole('button', { name: 'Start Day A', exact: true }));
    await keys.press('Enter');

    // The self-check: Tab enters each pair of radios on Yes; only an arrow moves to No and picks it.
    const sheet = healthSheet(page);
    await expect(sheet).toBeVisible();
    await checkPage(page, 'door-keys-10-health-check');
    for (let index = 0; index < 3; index++) {
      const group = sheet.locator('fieldset').nth(index);
      await tabTo(keys, group.getByRole('radio', { name: 'Yes' }));
      await keys.press('ArrowDown');
      await expect(group.getByRole('radio', { name: 'No' })).toBeChecked();
    }
    await tabTo(keys, sheet.locator('[data-health-continue]'));
    await keys.press('Enter');
    await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
    const workoutId = new URL(page.url()).searchParams.get('sessionId') as string;

    // The player: Enter in a set's box logs it (CX45a); kg or lb by Tab and Enter (CX01).
    await expect(page.locator('.workout-exercise h2')).toHaveText('Walking Lunge');
    await checkPage(page, 'door-keys-11-player');
    const sets = page.locator('.set-card');
    await tabTo(keys, sets.nth(0).getByRole('spinbutton', { name: 'Actual weight', exact: true }));
    await keys.type('8');
    await keys.press('Enter');
    const units = page.getByRole('dialog', { name: 'kg or lb?' });
    await expect(units.getByRole('heading', { name: 'kg or lb?' })).toBeFocused();
    await checkPage(page, 'door-keys-12-kg-or-lb');
    await tabTo(keys, units.getByRole('button', { name: '20 kg' }));
    await keys.press('Enter');
    await expect(units).toHaveCount(0);
    await expect(page.locator('.logged-set').first()).toHaveText('8 kg × 8');
    keys.mark('first logged set');

    const secondWeight = sets
      .nth(1)
      .getByRole('spinbutton', { name: 'Actual weight', exact: true });
    await tabTo(keys, secondWeight);
    if ((await secondWeight.inputValue()) === '') await keys.type('8');
    await keys.press('Enter');
    await expect(page.locator('.logged-set')).toHaveCount(2);

    // The note, typed and left unsaved, then Finish.
    await tabTo(keys, page.locator('.workout-footer summary', { hasText: 'Workout note' }));
    await keys.press('Enter');
    await tabTo(keys, page.getByRole('textbox', { name: 'Workout note' }));
    await keys.type(NOTE);
    await tabTo(keys, page.getByRole('button', { name: 'Finish workout' }));
    await keys.press('Enter');
    const question = page.getByRole('dialog', { name: 'Finish workout?' });
    await expect(question.getByRole('heading', { name: 'Finish workout?' })).toBeFocused();
    await expect(question.locator('.message')).toContainText(
      'Your note is saved with the workout.',
    );
    await checkPage(page, 'door-keys-13-finish-question');
    await tabTo(keys, question.getByRole('button', { name: 'Confirm finish' }));
    await keys.press('Enter');
    const summary = page.getByRole('region', { name: 'Workout summary' });
    await expect(summary.locator('[data-finish-day]')).toHaveText('Day A done.', {
      timeout: 30_000,
    });
    await expect(summary.locator('[data-finish-next]')).toHaveText(`Next: ${days.other} · Day B`);
    await checkPage(page, 'door-keys-14-finished');
    await tabTo(keys, summary.locator('a.finish-home'));
    await keys.press('Enter');
    await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
    await todayAfterTheFinish(page, 'door-keys-15', days);
    keys.mark('Today after the finish');
    keys.print();

    await noteKept(page, 'door-keys-16', workoutId);
    expect.soft(realErrors(errors), 'no console errors').toEqual([]);
  } finally {
    await putBack(browser, stored);
  }
});
