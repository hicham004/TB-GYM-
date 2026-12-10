import type { BrowserContext, Locator, Page, Response } from '@playwright/test';
import {
  ACCOUNTS,
  api,
  DEMO_PASSWORD,
  expect,
  requireLive,
  test,
  watchConsoleErrors,
} from './support';
import { biggerText, checkPage, newTrainee, PHONE, type NewTrainee } from './journey-support';

/**
 * Journey 2 of the trainee fix plan's T24b, coming back, walked live on T24a's demo at 360 x 800. One brand-new
 * trainee of the house, Hala, and her phone (one browser context) go through four parts in order:
 *
 * 1. The phone closed and opened again: the password page's box kept her signed in for 30 days (CX08a item 1,
 *    CX08b1 items 1 and 3), the browser's session cookies go and `/` opens Today, not the homepage (CLI-019, CLI-024).
 *    The live origin answers `/` by the sign-in cookie's name, as nginx.conf does (R6.2a, audit AUTH-12).
 * 2. The 30 days run out unused (the browser drops the sign-in cookie, the nameless mark stays): the build's `/` and
 *    `/train` hold no bar; `/train` never draws one; `/` greets her with "Welcome back." and "Open my week" (CX08b2
 *    item 4, CX14b item 8), floating over the window's foot with the page's end clear of it; sign-in's box starts
 *    ticked from the mark with "Not your phone? Untick this." (CX08b1 item 5); the third wrong password says the lock
 *    before it comes (CX08b1 item 7); the right one opens Today, kept 30 days again, the mark kept (CX08b1 item 3).
 * 3. Not her phone any more: someone else of the house (Wael, a demo trainee whose state a sign-in does not change)
 *    signs in on it, unticks the box, keeps nothing past the browser, and Hala's things and the mark go (CX08b1
 *    items 2, 3 and 5); the closed browser comes back to the homepage with no bar, and sign-in's box unticked.
 * 4. By keyboard alone at 200% text (the coachless plan's default 15): Hala ticks the box at sign-in, which leaves the
 *    mark as the password page did (CX08b1 item 3); once the 30 days run out again, the bar comes first after the skip
 *    link, its parts apart, and Tab and Enter alone bring her back to Today (CX08b2 item 4).
 *
 * Wrong passwords: three in part 2, then the right one, which clears Identity's count (five in a row lock the account
 * for 15 minutes, WorkerDependencyInjection.cs), so the account is never locked. The spec fills no house setting:
 * newTrainee makes room for her and puts the week's figure back, so /train reads Full as T24a left it.
 *
 * Trap: once the sign-in cookie is gone, only the pre-rendered addresses (`/`, `/train`, `/auth/sign-in`) may be
 * opened before signing in. Any other address is the app's shell, whose session check answers nobody and wipes the
 * mark (CLI-019, AuthStore.loadSession), so the bar would never show.
 */
requireLive();

test.use(PHONE);
test.describe.configure({ mode: 'serial', timeout: 240_000 });

/** The sign-in cookie: tb-gym.auth from a Development API, __Host-tb-gym.auth elsewhere (DependencyInjection.cs). */
const SIGN_IN_COOKIE = /^(__Host-)?tb-gym\.auth$/;
/** The nameless mark of a sign-in kept on this phone by someone who trains with TB Gym (kept-on-this-phone.ts). */
const MARK = 'tb.kept-signed-in';
const WRONG_PASSWORD = 'Not-The-Password-2026!';
const LOCK_AHEAD =
  'Five wrong passwords in a row lock the account for 15 minutes. Not sure? Reset your password.';
const JUST_SIGNED_UP = 'Just signed up? Open the link we emailed you to choose your password.';
const NOT_YOUR_PHONE = 'Not your phone? Untick this.';

/** Hala and her phone, handed from each part to the next (one worker, serial). */
let hala: NewTrainee | undefined;
/** Her account's id, for the things kept on this phone under it (`tb.me:<id>:<name>`). */
let halaId: string | undefined;

test.afterAll(async () => {
  await hala?.context.close();
});

function trainee(): NewTrainee {
  expect(hala, 'part 1 signed Hala up').toBeDefined();
  return hala as NewTrainee;
}

type StoredCookie = Awaited<ReturnType<BrowserContext['cookies']>>[number];

async function signInCookie(context: BrowserContext): Promise<StoredCookie | undefined> {
  return (await context.cookies()).find((cookie) => SIGN_IN_COOKIE.test(cookie.name));
}

/** The sign-in cookie lasts about 30 days (CX08a, audit AUTH-3): OnSigningIn dates a persistent ticket so. */
async function expectKeptThirtyDays(context: BrowserContext, when: string): Promise<void> {
  const cookie = await signInCookie(context);
  expect(cookie, `the sign-in cookie ${when}`).toBeDefined();
  const daysLeft = ((cookie as StoredCookie).expires * 1000 - Date.now()) / 86_400_000;
  expect(daysLeft, `days left on the sign-in cookie ${when}`).toBeGreaterThan(29.9);
  expect(daysLeft, `days left on the sign-in cookie ${when}`).toBeLessThan(30.1);
}

function markOn(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), MARK);
}

/**
 * The phone's browser closed and opened again: its session cookies and each tab's session storage go, the 30-day
 * cookie and local storage stay. A new tab stands for the reopened browser.
 */
async function closeAndReopen(context: BrowserContext): Promise<Page> {
  const lasting = (await context.cookies()).filter((cookie) => cookie.expires !== -1);
  for (const open of context.pages()) await open.close();
  await context.clearCookies();
  if (lasting.length > 0) await context.addCookies(lasting);
  return context.newPage();
}

/** Thirty days unused: the browser has dropped the sign-in cookie; local storage, the mark with it, stays. */
async function signInRunsOut(context: BrowserContext): Promise<Page> {
  for (const open of context.pages()) await open.close();
  await context.clearCookies();
  return context.newPage();
}

/** The document the live origin sends for `path`, with this context's cookies, as nginx.conf chooses it. */
async function documentAt(page: Page, path: string): Promise<string> {
  const answer = await page.request.get(path);
  expect(answer.status(), path).toBe(200);
  return answer.text();
}

/** A document's words with its tags taken out and its spaces folded. */
function pageText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The browser's own resource lines for statuses this spec provokes on purpose (the wrong passwords' 401s). */
const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));

const wayBack = (page: Page) => page.getByRole('region', { name: 'Welcome back' });

/** Today in the house (CX14b): its heading names the trainee, "Me" sits under the initials (CX03b2). */
async function expectToday(page: Page, firstName: string): Promise<void> {
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.today-title h1')).toHaveText(`Today, ${firstName}.`);
  await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
  await expect(page.locator('app-home')).toHaveCount(0);
  await expect(wayBack(page)).toHaveCount(0);
}

function loginAnswer(page: Page): Promise<Response> {
  return page.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/login');
}

/**
 * Sends sign-in's form as it stands and answers the login's status. A refusal by the network's limit (30 a minute
 * for every public sign-in route, `too_many_attempts`) waits the minute out once, as support.ts's signIn does; the
 * page counts only 401s, so the lock's sentence still comes at the third wrong password.
 */
async function sendSignIn(page: Page): Promise<number> {
  const button = page.getByRole('button', { name: 'Sign in', exact: true });
  for (let attempt = 0; ; attempt++) {
    await expect(button).toBeEnabled({ timeout: 30_000 });
    const [answer] = await Promise.all([loginAnswer(page), button.click()]);
    if (answer.status() === 429 && attempt === 0) {
      const body = (await answer.json().catch(() => null)) as { code?: string } | null;
      if (body?.code === 'too_many_attempts') {
        await page.waitForTimeout(61_000);
        continue;
      }
    }
    // A refusal: the page has taken the answer in once the button reads Sign in again. A sign-in leaves the page.
    if (answer.status() !== 200) await expect(button).toBeEnabled({ timeout: 30_000 });
    return answer.status();
  }
}

/** The bar floats over the window's foot, 12 px in from each edge (home-way-back.scss), and takes no focus itself. */
async function expectBarAtTheFoot(page: Page): Promise<void> {
  const bar = wayBack(page);
  const box = (await bar.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height - 12 + 1);
  expect(box.x).toBeGreaterThanOrEqual(12 - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width - 12 + 1);
  expect(await bar.evaluate((region) => region.contains(document.activeElement))).toBe(false);
}

/** "Welcome back.", "Open my week" and Hide stand apart, inside the window (as home.e2e.ts checks them mocked). */
async function expectBarPartsApart(page: Page): Promise<void> {
  const bar = wayBack(page);
  const width = page.viewportSize()!.width;
  const parts = [
    bar.locator('p'),
    bar.getByRole('link', { name: 'Open my week', exact: true }),
    bar.getByRole('button', { name: 'Hide', exact: true }),
  ];
  const boxes = await Promise.all(parts.map(async (part) => (await part.boundingBox())!));
  for (const [index, one] of boxes.entries()) {
    expect(one.x).toBeGreaterThanOrEqual(0);
    expect(one.x + one.width).toBeLessThanOrEqual(width);
    for (const other of boxes.slice(index + 1)) {
      const apart =
        one.x + one.width <= other.x ||
        other.x + other.width <= one.x ||
        one.y + one.height <= other.y ||
        other.y + other.height <= one.y;
      expect(apart, 'the bar’s parts stand apart').toBe(true);
    }
  }
}

/** At the page's end the footer's last link stops above the bar: the finale gains the bar's height (CX08b2). */
async function expectFootClearOfTheBar(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect
    .poll(async () => {
      const bar = await wayBack(page).boundingBox();
      const last = await page.locator('.foot__links a').last().boundingBox();
      return !!bar && !!last && last.y + last.height <= bar.y;
    })
    .toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/**
 * Moves the focus to `target` by keyboard alone: forward from the page's start when nothing holds the focus, else
 * backward from where the page put it. Every page arrival focuses the first heading in <main> (RouteHeadingFocus),
 * which on the homepage is the hero's, below the skip link, the bar and the header.
 */
async function keyboardTo(page: Page, target: Locator, most = 15): Promise<void> {
  const atStart = await page.evaluate(
    () => document.activeElement === null || document.activeElement === document.body,
  );
  for (let step = 0; step < most; step++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press(atStart ? 'Tab' : 'Shift+Tab');
  }
  await expect(target).toBeFocused();
}

/** The bar's words and its link, as CX08b2 and CX14b built them. */
async function expectBarWords(page: Page): Promise<void> {
  const bar = wayBack(page);
  await expect(bar).toBeVisible({ timeout: 30_000 });
  await expect(bar.locator('p')).toHaveText('Welcome back.');
  await expect(bar.getByRole('link', { name: 'Open my week', exact: true })).toHaveAttribute(
    'href',
    '/auth/sign-in',
  );
  await expect(bar.getByRole('button', { name: 'Hide', exact: true })).toBeVisible();
}

/**
 * Part 1 (CX08a item 1, CX08b1 items 1 and 3, CLI-019; nginx.conf's cookie map, R6.2a and audit AUTH-12): the
 * password page's box, ticked, signs the new trainee in for 30 days and leaves the mark; the phone's browser closed
 * and opened again drops the session cookies, and `/` opens Today.
 */
test('a phone closed and opened again opens Today: the password page kept the new trainee signed in for 30 days', async ({
  browser,
}) => {
  hala = await newTrainee(browser, { firstName: 'Hala' });
  const { context, page: signedUp } = hala;
  // newTrainee confirms with keepSignedIn: true, as the password page sends it with its box ticked, and leaves the
  // mark as the page does (confirm-email.ts, KeptOnThisPhone.signedIn).
  await expectKeptThirtyDays(context, 'after the password page');
  expect(await markOn(signedUp)).toBe('1');
  const me = await api<{ id: string } | null>(signedUp, 'GET', '/api/auth/me');
  expect(me.status).toBe(200);
  halaId = me.body?.id;
  expect(halaId, 'the signed-in account').toBeTruthy();
  // The origin reads the sign-in cookie by its name: someone signed in gets the app's shell at `/`, never the
  // homepage the build rendered for nobody (whose heading is #home-title).
  expect(await documentAt(signedUp, '/')).not.toContain('id="home-title"');

  const page = await closeAndReopen(context);
  const errors = watchConsoleErrors(page);
  expect(await signInCookie(context), 'the 30-day cookie outlives the browser').toBeDefined();
  expect(
    (await context.cookies())
      .filter((cookie) => cookie.expires === -1)
      .map((cookie) => cookie.name),
    'no session cookie is left',
  ).toEqual([]);

  await page.goto('/');
  await expectToday(page, 'Hala');
  // Nothing on this phone was wiped: the session check named her.
  expect(await markOn(page)).toBe('1');
  await checkPage(page, 'journey-2 1 Today after the phone was closed');
  expect(realErrors(errors)).toEqual([]);
});

/**
 * Part 2 (CX08b2 item 4, CX14b item 8, CX08b1 items 3, 5 and 7, CLI-019): the 30 days run out with the mark kept.
 * The build's `/` and `/train` hold no bar, `/train` never draws one, `/` greets her once live; "Open my week" opens
 * sign-in with its box ticked from the mark; three wrong passwords, the third saying the lock before it comes; the
 * right one opens Today, kept 30 days again.
 */
test('the 30 days run out with the mark kept: the bar at / alone, Open my week, sign-in ticked from the mark, the third wrong password says the lock, then Today', async () => {
  const { context, email, password } = trainee();
  const page = await signInRunsOut(context);
  const errors = watchConsoleErrors(page);
  expect(await signInCookie(context), 'the sign-in cookie is gone').toBeUndefined();

  // With no sign-in cookie the origin sends the pages the build rendered for nobody, and neither holds the bar: the
  // build cannot see the mark (CX08b2: never drawn in the build-time render).
  const home = await documentAt(page, '/');
  expect(home).toContain('id="home-title"');
  expect(pageText(home)).not.toMatch(/Welcome back/);
  const train = pageText(await documentAt(page, '/train'));
  expect(train).toContain('Your first week, in a minute.');
  expect(train).not.toMatch(/Welcome back/);

  // `/train`, pre-rendered too, asks nobody about the session (so the mark stays) and draws no bar: the bar greets at
  // the homepage alone. Its own way back is Sign in, back to /train (CX08b1 item 6 then opens Today).
  await page.goto('/train');
  await expect(page.locator('[data-clock]')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first week, in a minute.');
  await expect(wayBack(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toHaveAttribute(
    'href',
    /^\/auth\/sign-in\?returnUrl=%2Ftrain$/,
  );
  await checkPage(page, 'journey-2 2 train with the mark');
  expect(await markOn(page)).toBe('1');

  // The homepage greets her once the app is live, over the foot of the window.
  await page.goto('/');
  await expect(page.locator('#home-title')).toBeVisible();
  await expectBarWords(page);
  await expectBarAtTheFoot(page);
  await expectBarPartsApart(page);
  await checkPage(page, 'journey-2 2 home with the bar');
  await expectFootClearOfTheBar(page);

  await wayBack(page).getByRole('link', { name: 'Open my week', exact: true }).click();
  await page.waitForURL((url) => url.pathname === '/auth/sign-in');
  expect(new URL(page.url()).search, 'the bar opens sign-in with no returnUrl').toBe('');
  await expect(page.locator('main h1')).toHaveText('Welcome back.');
  const keep = page.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
  await expect(keep).toBeChecked();
  await expect(keep).toHaveAccessibleDescription(NOT_YOUR_PHONE);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled();
  await checkPage(page, 'journey-2 2 sign-in ticked from the mark');

  // Three wrong passwords: the first two in plain words, the third says the fifth locks the account. The page counts
  // its own refusals (CX08b1 item 7); the right password after them clears the server's count.
  const lines = page.locator('#sign-in-summary > span');
  const lockAhead = page.locator('[data-lock-ahead]');
  await page.getByLabel('Email').fill(email);
  for (const refusal of [1, 2]) {
    await page.getByLabel('Password', { exact: true }).fill(WRONG_PASSWORD);
    expect(await sendSignIn(page), `wrong password ${refusal}`).toBe(401);
    await expect(lines.nth(0)).toHaveText('Email or password is incorrect.');
    await expect(page.locator('[data-just-signed-up]')).toHaveText(JUST_SIGNED_UP);
    await expect(lockAhead, `wrong password ${refusal}`).toHaveCount(0);
  }
  await page.getByLabel('Password', { exact: true }).fill(WRONG_PASSWORD);
  expect(await sendSignIn(page), 'wrong password 3').toBe(401);
  await expect(lines.nth(0)).toHaveText('Email or password is incorrect.');
  await expect(lines.nth(1)).toHaveText(LOCK_AHEAD);
  await expect(lines.nth(2)).toHaveText(JUST_SIGNED_UP);
  await expect(lockAhead.getByRole('link', { name: 'Reset your password' })).toHaveAttribute(
    'href',
    '/auth/forgot-password',
  );
  // A refusal leaves the box as it stood: still ticked from the mark.
  await expect(keep).toBeChecked();
  expect(await markOn(page)).toBe('1');
  await checkPage(page, 'journey-2 2 sign-in the third wrong password');

  await page.getByLabel('Password', { exact: true }).fill(password);
  expect(await sendSignIn(page), 'the right password').toBe(200);
  await expectToday(page, 'Hala');
  // Ticked by someone who trains with TB Gym: 30 days again, and the mark stays (CX08b1 item 3).
  await expectKeptThirtyDays(context, 'after signing in from the bar');
  expect(await markOn(page)).toBe('1');
  await checkPage(page, 'journey-2 2 Today after the way back');
  expect(realErrors(errors)).toEqual([]);
});

/**
 * Part 3 (CX08b1 items 2, 3 and 5, Q8's "Not your phone? Untick this.", CLI-019): someone else signs in on Hala's
 * phone, unticks the box and keeps nothing past the browser; Hala's things and the mark go; the browser closed and
 * opened again shows the homepage with no bar, and sign-in's box starts unticked.
 */
test('not her phone: someone else unticks the box, the mark and her things go, and the closed browser opens the homepage with no bar', async () => {
  const { context } = trainee();
  const page = await signInRunsOut(context);
  const errors = watchConsoleErrors(page);

  // The pre-rendered sign-in, opened straight: once the app is live its box is ticked from the mark.
  await page.goto('/auth/sign-in');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  const keep = page.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
  await expect(keep).toBeChecked();
  await expect(keep).toHaveAccessibleDescription(NOT_YOUR_PHONE);
  await checkPage(page, 'journey-2 3 pre-rendered sign-in ticked from the mark');

  // Something this phone keeps about Hala, in both storages (as a real keep would, while her mark holds), so the
  // check after Wael's sign-in has something to see go.
  const hersBefore = await page.evaluate((prefix) => {
    localStorage.setItem(`${prefix}journey-probe`, '1');
    sessionStorage.setItem(`${prefix}journey-probe`, '1');
    return [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((key) =>
      key.startsWith(prefix),
    );
  }, `tb.me:${halaId}:`);
  expect(hersBefore, 'something kept about Hala before Wael signs in').toHaveLength(2);

  await keep.uncheck();
  await page.getByLabel('Email').fill(ACCOUNTS.houseLogsAlone);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  expect(await sendSignIn(page), 'Wael signs in').toBe(200);
  await expectToday(page, 'Wael');
  // Unticked: the browser session alone, and no mark (any sign-in not kept by a trainee removes it).
  const cookie = await signInCookie(context);
  expect(cookie, 'the sign-in cookie').toBeDefined();
  expect((cookie as StoredCookie).expires, 'a browser-session cookie').toBe(-1);
  expect(await markOn(page)).toBeNull();
  // Whatever this phone kept about Hala went when another account signed in.
  const hers = await page.evaluate(
    (prefix) =>
      [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((key) =>
        key.startsWith(prefix),
      ),
    `tb.me:${halaId}:`,
  );
  expect(hers).toEqual([]);
  expect(realErrors(errors)).toEqual([]);

  const reopened = await closeAndReopen(context);
  const reopenedErrors = watchConsoleErrors(reopened);
  expect(await signInCookie(context), 'the browser session ended with the browser').toBeUndefined();
  await reopened.goto('/');
  await expect(reopened.locator('#home-title')).toBeVisible({ timeout: 30_000 });
  await expect(reopened.locator('.home.home--live')).toHaveCount(1, { timeout: 30_000 });
  await expect(wayBack(reopened)).toHaveCount(0);
  await checkPage(reopened, 'journey-2 3 home after an unticked sign-in');

  await reopened.goto('/auth/sign-in');
  await expect(reopened.getByRole('button', { name: 'Sign in', exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await expect(
    reopened.getByRole('checkbox', { name: 'Keep me signed in', exact: true }),
  ).not.toBeChecked();
  await expect(reopened.locator('#sign-in-remember-help')).toHaveCount(0);
  expect(realErrors(reopenedErrors)).toEqual([]);
});

/**
 * Part 4 (the coachless plan's default 15: 360 x 800, 200% text, keyboard alone; CX08b1 item 3, CX08b2 item 4): Hala
 * ticks "Keep me signed in" at sign-in by keyboard, which leaves the mark as the password page did; once the 30 days
 * run out again, the bar comes first after the skip link, and Tab and Enter alone bring her back to Today.
 */
test('by keyboard alone at 200% text: the box ticked at sign-in leaves the mark, and the way back needs no pointer', async () => {
  const { context, email, password } = trainee();
  const signInPage = await signInRunsOut(context);
  await biggerText(signInPage);
  const firstErrors = watchConsoleErrors(signInPage);

  await signInPage.goto('/auth/sign-in');
  const button = signInPage.getByRole('button', { name: 'Sign in', exact: true });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  const keep = signInPage.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
  // Nobody is greeted on this phone since part 3: the box starts unticked.
  await expect(keep).not.toBeChecked();
  // Arrival starts at the page's heading (RouteHeadingFocus), then the form in order.
  await expect(signInPage.locator('main h1')).toBeFocused();
  await signInPage.keyboard.press('Tab');
  await expect(signInPage.getByLabel('Email')).toBeFocused();
  await signInPage.keyboard.type(email);
  await signInPage.keyboard.press('Tab');
  await expect(signInPage.getByLabel('Password', { exact: true })).toBeFocused();
  await signInPage.keyboard.type(password);
  await signInPage.keyboard.press('Tab');
  await expect(signInPage.getByRole('button', { name: 'Show password' })).toBeFocused();
  await signInPage.keyboard.press('Tab');
  await expect(keep).toBeFocused();
  await signInPage.keyboard.press('Space');
  await expect(keep).toBeChecked();
  await signInPage.keyboard.press('Tab');
  await expect(signInPage.getByRole('link', { name: 'Forgot password?' })).toBeFocused();
  await signInPage.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await checkPage(signInPage, 'journey-2 4 sign-in ticked by keyboard at 200% text');
  const [ticked] = await Promise.all([loginAnswer(signInPage), signInPage.keyboard.press('Enter')]);
  expect(ticked.status()).toBe(200);
  await expectToday(signInPage, 'Hala');
  // Sign-in's box, ticked by an account holding a Client membership of the house, leaves the mark too.
  expect(await markOn(signInPage)).toBe('1');
  await expectKeptThirtyDays(context, 'after a sign-in ticked by keyboard');
  expect(realErrors(firstErrors)).toEqual([]);

  // The 30 days run out again; biggerText's script holds 200% text on every page of this phone.
  const page = await signInRunsOut(context);
  const errors = watchConsoleErrors(page);
  await page.goto('/');
  await expectBarWords(page);
  await expectBarAtTheFoot(page);
  await expectBarPartsApart(page);
  await checkPage(page, 'journey-2 4 home with the bar at 200% text');

  // In the page's order the bar comes right after the skip link and before the header (CX08b2 item 4).
  const open = wayBack(page).getByRole('link', { name: 'Open my week', exact: true });
  const skip = page.locator('.home .skip-link');
  await keyboardTo(page, open);
  await page.keyboard.press('Shift+Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(wayBack(page).getByRole('button', { name: 'Hide', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForURL((url) => url.pathname === '/auth/sign-in');
  await expect(page.locator('main h1')).toHaveText('Welcome back.');
  await expect(page.locator('main h1')).toBeFocused();
  const remembered = page.getByRole('checkbox', { name: 'Keep me signed in', exact: true });
  await expect(remembered).toBeChecked();
  await expect(remembered).toHaveAccessibleDescription(NOT_YOUR_PHONE);
  await checkPage(page, 'journey-2 4 sign-in from the bar at 200% text');

  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.keyboard.type(email);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
  await page.keyboard.type(password);
  // Enter in the password field sends the form.
  const [back] = await Promise.all([loginAnswer(page), page.keyboard.press('Enter')]);
  expect(back.status()).toBe(200);
  await expectToday(page, 'Hala');
  expect(await markOn(page)).toBe('1');
  await expectKeptThirtyDays(context, 'after the way back by keyboard');
  await checkPage(page, 'journey-2 4 Today at 200% text');
  expect(realErrors(errors)).toEqual([]);
});
