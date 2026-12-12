import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, BrowserContext, Locator, Page } from '@playwright/test';
import { personFacing } from '../axe-target-size';
import {
  cutWords,
  fullAgain,
  houseTenantId,
  overlappingWords,
  roomForSignUps,
} from './journey-support';
import { ACCOUNTS, api, expect, LIVE_URL, requireLive, signIn, test, uniqueEmail } from './support';

/**
 * The trainee sweep (trainee fix plan T24c), beside the coaches' accessibility sweep: every screen a person training
 * with TB Gym sees, as Free, Pro and Max on T24a's demo, at 320 × 640, 360 × 800 with 100% and 200% text, 390 × 844
 * and 1440 × 900, light and dark; the signed-out door; and the house's staff screens at 390 and 1440 px. Each page:
 * axe clean (WCAG 2.0 to 2.2, A and AA, as the mocked suite reads it); nothing scrolls sideways; no card's words run
 * past its edge; no two words overlap (their text boxes compared, layer by layer, as journey-support does); where the
 * dock stands, no link or control shows under or beside it in the window as it stands, at first paint and scrolled
 * (CX09), and every dock place is named; and dark is really dark where the page is drawn dark. Every check is soft, so
 * one test names every page and check that failed.
 *
 * Who shows what, on the day the demo is built (T24a's summary): Fadi's Day A due (Free, a training day), Hiba's week
 * done today (Free), Rima's rest day (Free, and Free's other screens), Sami's Day B due in Strength Base 1 (Pro),
 * Mira on Max with a meal plan and, since CX46a, Strength Base 1 from Joelle with week 2's Day A due (a Max training
 * day), and Wael for Free's player. Each person's plate is checked, so a demo built on another day says so. Since CX46a
 * the demo also holds a Pro rest day (Ghadi) and phase C's other people; CX46c sweeps them. A Max rest day is not in
 * the demo on its own day, so it is not swept here (section 3 of the trainee fix plan lists it, T24c1).
 *
 * The player and its finish are a workout of one's own: the one workout every tier can start and finish without
 * spoiling a state another screen shows (a program's session cannot be undone). Its finish is state on the player
 * page, gone after a reload, so one workout on a phone is looked at in the four phone sizes, light and dark, and one
 * on a laptop in two. Each run starts two of them a person, far under the ten a day.
 *
 * It undoes what it changes, so it runs again on the same demo: each finished workout of one's own is removed from
 * the record, and the door's two sign-ups stay unconfirmed, the week's figure put back after them as journey-support
 * does.
 * People run side by side (`--workers 4`): each person's own tests run in order in one worker.
 */
requireLive();
test.describe.configure({ mode: 'parallel' });

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Where the stills go (TB_GYM_LIVE_STILLS): the window at first paint and at the page's end. */
const STILLS = process.env['TB_GYM_LIVE_STILLS'];

interface Size {
  readonly name: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly phone: boolean;
  readonly bigger: boolean;
}

interface Variant extends Size {
  readonly scheme: 'light' | 'dark';
}

const SIZES: readonly Size[] = [
  { name: '320', viewport: { width: 320, height: 640 }, phone: true, bigger: false },
  { name: '360', viewport: { width: 360, height: 800 }, phone: true, bigger: false },
  { name: '360-200', viewport: { width: 360, height: 800 }, phone: true, bigger: true },
  { name: '390', viewport: { width: 390, height: 844 }, phone: true, bigger: false },
  { name: '1440', viewport: { width: 1440, height: 900 }, phone: false, bigger: false },
];

const VARIANTS: readonly Variant[] = SIZES.flatMap((size) =>
  (['light', 'dark'] as const).map((scheme) => ({
    ...size,
    scheme,
    name: `${size.name}-${scheme}`,
  })),
);

const PHONE_VARIANTS = VARIANTS.filter((variant) => variant.phone);
const LAPTOP_VARIANTS = VARIANTS.filter((variant) => !variant.phone);

/** The staff's screens: 390 × 844 and 1440 × 900, light and dark. */
const STAFF_VARIANTS = VARIANTS.filter((variant) => /^(390|1440)-/.test(variant.name));

/** The dock's tone in dark (`_tokens.scss`, `--tb-bg`). */
const DARK_GROUND = 'rgb(15, 21, 19)';

/** Who signs in once in a worker: the context's cookies and storage, reused by every variant's context. */
type SignedIn = Awaited<ReturnType<BrowserContext['storageState']>>;
const signedIn = new Map<string, SignedIn>();

async function stateOf(browser: Browser, email: string): Promise<SignedIn> {
  const kept = signedIn.get(email);
  if (kept) return kept;
  const context = await browser.newContext({
    baseURL: LIVE_URL,
    locale: 'en-US',
    timezoneId: 'Asia/Beirut',
    reducedMotion: 'reduce',
  });
  try {
    await signIn(await context.newPage(), email);
    const state = await context.storageState();
    signedIn.set(email, state);
    return state;
  } finally {
    await context.close();
  }
}

/** A context of `variant`, signed in as `email` when given, 200% text from the first paint when the variant says. */
async function contextOf(
  browser: Browser,
  variant: Variant,
  email?: string,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: variant.viewport,
    deviceScaleFactor: 1,
    ...(variant.phone ? { hasTouch: true, isMobile: true } : {}),
    colorScheme: variant.scheme,
    baseURL: LIVE_URL,
    locale: 'en-US',
    timezoneId: 'Asia/Beirut',
    reducedMotion: 'reduce',
    storageState: email ? await stateOf(browser, email) : undefined,
  });
  if (variant.bigger) {
    await context.addInitScript(() => {
      const apply = () => document.documentElement.style.setProperty('font-size', '200%');
      if (document.documentElement) apply();
      document.addEventListener('DOMContentLoaded', apply);
    });
  }
  return context;
}

/** The page put into another variant where it stands: the window, the scheme and the text size (the player, the finish). */
async function become(page: Page, variant: Variant): Promise<void> {
  await page.setViewportSize(variant.viewport);
  await page.emulateMedia({ colorScheme: variant.scheme });
  await page.evaluate((bigger) => {
    document.documentElement.style.fontSize = bigger ? '200%' : '';
  }, variant.bigger);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  // The sheets and cards measure themselves on resize; a frame or two lets them settle.
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts.ready);
}

type Tier = 'free' | 'pro' | 'max';

/** The dock's places in order, the plate third (UI plan §5 M0; client-navigation.ts). */
const DOCK_NAMES: Record<Tier, readonly (string | RegExp)[]> = {
  free: ['Training', 'Programs', /\S/, 'Food', 'Progress'],
  pro: ['Training', 'Programs', /\S/, 'Food', 'Progress'],
  max: ['Training', 'Food', /\S/, 'Progress', /^Messages/],
};

const dockLinks = (page: Page): Locator => page.locator('app-client-tabs nav.client-tabs a');

/**
 * The controls of the page shown under or beside the dock (CX09, as `e2e/client-dock.e2e.ts` reads it): any link,
 * button or form control in `main` whose part over the dock's host finds anything but the host at one of nine points.
 */
function shownBesideTheDock(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('app-client-tabs');
    if (!host) return ['no dock'];
    const ground = host.getBoundingClientRect();
    const shown: string[] = [];
    const controls = document.querySelectorAll<HTMLElement>(
      'main :is(a[href], button, input, select, textarea, summary, [role="button"], [tabindex="0"])',
    );
    for (const control of controls) {
      for (const rect of control.getClientRects()) {
        // Inside the window's last pixel: a point in it rounds out of the window, where elementFromPoint finds nothing.
        const top = Math.max(rect.top, ground.top, 0);
        const bottom = Math.min(rect.bottom, ground.bottom, innerHeight - 1);
        const left = Math.max(rect.left, ground.left, 0);
        const right = Math.min(rect.right, ground.right, innerWidth - 1);
        if (bottom - top < 1 || right - left < 1) continue;
        const misses = [0.1, 0.5, 0.9].flatMap((down) =>
          [0.1, 0.5, 0.9].filter((across) => {
            const found = document.elementFromPoint(
              left + (right - left) * across,
              top + (bottom - top) * down,
            );
            return !found || !host.contains(found);
          }),
        );
        if (misses.length > 0) {
          const name = (control.getAttribute('aria-label') ?? control.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40);
          shown.push(`${control.tagName.toLowerCase()} "${name}" at ${Math.round(top)} px`);
        }
      }
    }
    return shown;
  });
}

/** The page's ground as `main` paints it, read through a probe. */
function groundOf(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--tb-bg)';
    (document.querySelector('main') ?? document.body).append(probe);
    const tone = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return tone;
  });
}

async function stills(page: Page, label: string): Promise<void> {
  if (!STILLS) return;
  const file = join(STILLS, `${label.replace(/[^\w./-]+/g, '-')}.png`);
  mkdirSync(join(file, '..'), { recursive: true });
  await page.screenshot({ path: file });
  const moved = await page.evaluate(() => {
    const end = document.documentElement.scrollHeight - innerHeight;
    if (end <= 2) return false;
    window.scrollTo({ top: end, behavior: 'instant' });
    return true;
  });
  if (moved) {
    await page.screenshot({ path: file.replace(/\.png$/, '-end.png') });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
}

interface SweepOptions {
  /** The tier whose dock stands under the page; none where the page has no dock (the player, the door, staff). */
  readonly dock?: Tier;
  /** The page is drawn dark in a dark variant (every trainee screen but `/train` and `/auth`, which stay light). */
  readonly darkPage?: boolean;
  readonly variant: Variant;
}

/** Every check on the page as it stands, each soft, each named by `label`. */
async function sweepPage(page: Page, label: string, options: SweepOptions): Promise<void> {
  await page.evaluate(() => document.fonts.ready);

  if (options.dock) {
    // At first paint, then a third, two thirds and the whole way down (CX09's mocked check, live).
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (const share of [0, 1 / 3, 2 / 3, 1]) {
      await page.evaluate(
        (top) => window.scrollTo({ top, behavior: 'instant' }),
        Math.round(end * share),
      );
      expect
        .soft(
          await shownBesideTheDock(page),
          `nothing shows beside the dock on ${label} at ${Math.round(share * 100)}% scrolled`,
        )
        .toEqual([]);
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const expected = DOCK_NAMES[options.dock];
    const links = dockLinks(page);
    expect.soft(links, `the dock's places on ${label}`).toHaveCount(expected.length);
    const count = Math.min(await links.count(), expected.length);
    for (let index = 0; index < count; index++) {
      const name = expected[index];
      await expect
        .soft(links.nth(index), `the dock's place ${index + 1} is named on ${label}`)
        .toHaveAccessibleName(name, { timeout: 2_000 });
      // A place shows its name in words; the plate's words are its picture, named for a screen reader alone.
      if (index !== 2) {
        await expect
          .soft(
            links.nth(index).locator('.label').first(),
            `the dock's place ${index + 1} shows its name on ${label}`,
          )
          .toBeVisible({ timeout: 2_000 });
      }
    }
  }

  if (options.darkPage && options.variant.scheme === 'dark') {
    expect.soft(await groundOf(page), `${label} is drawn dark`).toBe(DARK_GROUND);
  }

  // A part that failed to load says so in an alert: a page swept as it stands shows none.
  const alerts = await page
    .locator('main [role="alert"]')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility() && element.textContent?.trim())
        .map((element) => element.textContent!.trim().slice(0, 80)),
    );
  expect.soft(alerts, `no alert on ${label}`).toEqual([]);

  await stills(page, label);

  const result = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const violations = await personFacing(page, result.violations);
  expect
    .soft(
      violations.map(
        (violation) =>
          `${violation.id}: ${violation.nodes
            .slice(0, 4)
            .map((node) => node.target.join(' '))
            .join(', ')}`,
      ),
      `axe on ${label}`,
    )
    .toEqual([]);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect.soft(sideways, `nothing scrolls sideways on ${label}`).toBeLessThanOrEqual(0);
  expect.soft(await cutWords(page), `no card's words run past its edge on ${label}`).toEqual([]);
  expect.soft(await overlappingWords(page), `no two words overlap on ${label}`).toEqual([]);
}

/** Waits for a signed-in trainee page: its marker, the dock's places and the plate's day, the network quiet. */
async function settle(page: Page, ready: Locator, dock: boolean): Promise<void> {
  await expect(ready.first()).toBeVisible({ timeout: 30_000 });
  if (dock) {
    await expect(dockLinks(page)).toHaveCount(5, { timeout: 20_000 });
    await page
      .locator('app-client-tabs app-today-plate a.plate:not([data-look="bare"])')
      .waitFor({ timeout: 10_000 })
      .catch(() => undefined);
  }
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
}

const heading = (name: string) => (page: Page) =>
  page.getByRole('heading', { level: 1, name, exact: true });

interface Screen {
  readonly key: string;
  /** A fixed address, or one read once the page is signed in (after Today). */
  readonly path: string | ((page: Page) => Promise<string>);
  readonly ready: (page: Page) => Locator;
}

const TODAY: Screen = {
  key: 'today',
  path: '/',
  ready: (page) => page.locator('#today-training-heading'),
};
const TRAINING: Screen = { key: 'training', path: '/training/program', ready: heading('Training') };
const PROGRAMS: Screen = {
  key: 'programs',
  path: '/training/house-programs',
  ready: heading('Programs'),
};
/** Strength Base 1's page (the trainee fix plan's CX20b7), its listing read from the shelf as the trainee reads it. */
const PROGRAM_PAGE: Screen = {
  key: 'program-page',
  path: async (page) => {
    const tenantId = await houseTenantId(page);
    const shelf = await api<{ programs?: { listingId: string; name: string }[] }>(
      page,
      'GET',
      '/api/training/me/house-programs',
      { tenantId },
    );
    expect(shelf.status, JSON.stringify(shelf.body)).toBe(200);
    const listing = shelf.body.programs?.find((program) => program.name === 'Strength Base 1');
    expect(listing, 'Strength Base 1 on the shelf').toBeDefined();
    return `/training/house-programs/${listing!.listingId}`;
  },
  ready: (page) => page.locator('[data-hero] h1'),
};
const PROGRESS: Screen = {
  key: 'progress',
  path: '/progress/dashboard',
  ready: heading('Progress'),
};
const MEMBERSHIP: Screen = { key: 'membership', path: '/plan', ready: heading('Membership') };
const ME: Screen = { key: 'me', path: '/me', ready: heading('Me') };
const YOUR_ANSWERS: Screen = {
  key: 'your-answers',
  path: '/profile',
  ready: heading('Your answers'),
};
// Max's coach's intake while Mira's profile is not set up (T24a), "My profile" once it is.
const MY_PROFILE: Screen = {
  key: 'my-profile',
  path: '/profile',
  ready: (page) =>
    page.getByRole('heading', { level: 1, name: /^(Set up your profile|My profile)$/ }),
};
const NOTIFICATIONS: Screen = {
  key: 'notifications',
  path: '/notifications',
  ready: heading('Notifications'),
};
const MESSAGES: Screen = {
  key: 'messages',
  path: '/messages',
  ready: (page) => page.locator('main h1'),
};

interface Person {
  readonly key: string;
  readonly email: string;
  readonly tier: Tier;
  /** The screens read as they stand; `food` adds Food's check and its day. */
  readonly screens: readonly Screen[];
  readonly food?: boolean;
  /** Starts and finishes a workout of one's own after the screens, for the player and its finish. */
  readonly player?: boolean;
  /** The plate's look on Today (`PlateLook`) on the day T24a's demo is built, so the sweep reads the state it names. */
  readonly look?: string;
  /** The plan Membership names (its card's heading). */
  readonly plan?: string;
}

const PEOPLE: readonly Person[] = [
  // Free on a training day: Day A due today, nothing logged.
  {
    key: 'free-fadi',
    email: ACCOUNTS.houseStartsToday,
    tier: 'free',
    screens: [TODAY],
    look: 'start',
  },
  // Free with the week done today (the full ring).
  {
    key: 'free-hiba',
    email: ACCOUNTS.houseWeekDone,
    tier: 'free',
    screens: [TODAY],
    look: 'week',
  },
  // Free on a rest day, with Food's log: Free's every other screen.
  {
    key: 'free-rima',
    email: ACCOUNTS.houseRestDay,
    tier: 'free',
    screens: [
      TODAY,
      TRAINING,
      PROGRAMS,
      PROGRAM_PAGE,
      PROGRESS,
      MEMBERSHIP,
      ME,
      YOUR_ANSWERS,
      NOTIFICATIONS,
    ],
    food: true,
    look: 'dinner',
  },
  // Free's player: Wael logs alone, kg chosen.
  { key: 'free-wael', email: ACCOUNTS.houseLogsAlone, tier: 'free', screens: [], player: true },
  // Pro on a training day: Strength Base 1, week 2, Day B due.
  {
    key: 'pro-sami',
    email: ACCOUNTS.housePro,
    tier: 'pro',
    screens: [
      TODAY,
      TRAINING,
      PROGRAMS,
      PROGRAM_PAGE,
      PROGRESS,
      MEMBERSHIP,
      ME,
      YOUR_ANSWERS,
      NOTIFICATIONS,
    ],
    food: true,
    player: true,
    look: 'start',
    plan: 'Pro',
  },
  // Max: coached by Joelle, a meal plan and Strength Base 1 from Joelle, week 2's Day A due (CX46a); no Programs place,
  // My profile for Your answers, and a program's page reached by its address (CX20b7).
  {
    key: 'max-mira',
    email: ACCOUNTS.houseMax,
    tier: 'max',
    look: 'start',
    screens: [
      TODAY,
      TRAINING,
      PROGRAM_PAGE,
      PROGRESS,
      MEMBERSHIP,
      ME,
      MY_PROFILE,
      NOTIFICATIONS,
      MESSAGES,
    ],
    food: true,
    player: true,
  },
];

/**
 * The state the sweep says it reads: the plate's look on Today and the plan Membership names. A demo built on another
 * day (or a day later) shows other states, and the sweep would pass without looking at the ones it names.
 */
async function expectTheDemosDay(page: Page, person: Person, screen: Screen): Promise<void> {
  const why =
    'as T24a’s demo leaves it on the day it is built (rebuild the demo today, not on the house week’s first day)';
  if (screen === TODAY && person.look) {
    await expect
      .soft(page.locator('app-client-tabs app-today-plate a.plate'), `${person.key}’s plate ${why}`)
      .toHaveAttribute('data-look', person.look, { timeout: 10_000 });
  }
  if (screen === PROGRAM_PAGE) {
    // The page's block and foot by the person's plan (CX20b8): Free's price and its try, Pro's running program, Max's
    // line with no foot.
    const block = page.locator('[data-plan-block]');
    const foot = page.locator('[data-program-foot]');
    if (person.tier === 'free') {
      await expect.soft(block.locator('h2'), `${person.key}’s block`).toHaveText('Pro');
      await expect
        .soft(foot.locator('[data-try-day]'), `${person.key}’s try ${why}`)
        .toHaveText('Try Day A free');
    } else if (person.tier === 'pro') {
      await expect
        .soft(foot.locator('[data-foot-running]'), `${person.key}’s foot ${why}`)
        .toContainText('Strength Base 1 runs until');
    } else {
      await expect.soft(block, `${person.key}’s block`).toHaveAttribute('data-plan-block', 'max');
      await expect.soft(foot, `${person.key} has no foot`).toHaveCount(0);
    }
  }
  if (screen === MEMBERSHIP && person.plan) {
    await expect
      .soft(
        page.getByRole('heading', { level: 2, name: person.plan, exact: true }),
        `${person.key}’s Membership names ${person.plan} ${why}`,
      )
      .toBeVisible({ timeout: 10_000 });
  }
}

/** Food: its check while this phone has not answered it, then the day once "None of these apply". */
async function sweepFood(page: Page, person: Person, variant: Variant): Promise<void> {
  await page.goto('/food');
  await settle(
    page,
    page.locator('[data-food-check], [data-day], [data-food-closed], [data-food-failed]'),
    true,
  );
  await expect.soft(page.locator('[data-food-failed]'), 'Food loads').toHaveCount(0);
  const check = page.locator('[data-food-check]');
  if (await check.isVisible()) {
    await sweepPage(page, `${person.key}/food-check/${variant.name}`, {
      dock: person.tier,
      darkPage: true,
      variant,
    });
    await check.getByRole('button', { name: 'None of these apply' }).click();
    await expect(page.locator('[data-day]')).toBeVisible({ timeout: 15_000 });
    await settle(page, page.locator('[data-day]'), true);
  }
  await sweepPage(page, `${person.key}/food/${variant.name}`, {
    dock: person.tier,
    darkPage: true,
    variant,
  });
}

interface OwnWorkout {
  readonly id: string;
  readonly tenantId: string;
}

/** A workout of one's own started (or the one already running, after a stopped run), open in the player. */
async function startOwnWorkout(page: Page): Promise<OwnWorkout> {
  const tenantId = await houseTenantId(page);
  const started = await api<{ workoutExecutionId?: string }>(
    page,
    'POST',
    '/api/training/me/workouts',
    { tenantId, body: {} },
  );
  let id = started.body?.workoutExecutionId;
  if (started.status !== 200 || !id) {
    const today = await api<{ ownWorkout?: { workoutExecutionId: string } | null }>(
      page,
      'GET',
      '/api/training/me/today',
      { tenantId },
    );
    id = today.body.ownWorkout?.workoutExecutionId;
    expect(
      id,
      `a workout of one's own (${started.status}: ${JSON.stringify(started.body)})`,
    ).toBeTruthy();
  }
  await page.goto(`/training/today?sessionId=${id}`);
  await expect(page.locator('.player-top')).toBeVisible({ timeout: 30_000 });
  return { id: id!, tenantId };
}

/**
 * The finished workout taken out of the record (ADR 0042's remove), so the next run on this demo finds the person's
 * Today, Training and Progress as T24a left them.
 */
async function removeOwnWorkout(page: Page, workout: OwnWorkout): Promise<void> {
  const path = `/api/training/me/workouts/${workout.id}`;
  const read = await api<{ own?: { version: number } | null }>(page, 'GET', path, {
    tenantId: workout.tenantId,
  });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  const removed = await api(page, 'POST', `${path}/remove`, {
    tenantId: workout.tenantId,
    body: { version: read.body.own?.version },
  });
  expect(removed.status, `the finished workout removed: ${JSON.stringify(removed.body)}`).toBe(204);
}

/** Back Squat added from the picker with its first set, the set logged at 40 kg × 5, and the rest skipped. */
async function logOneSet(page: Page): Promise<void> {
  const exercise = page.getByRole('heading', { level: 2, name: 'Back Squat' });
  if (!(await exercise.isVisible())) {
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const picker = page.getByRole('dialog', { name: 'Add an exercise' });
    await picker.getByRole('button', { name: 'Add Back Squat', exact: true }).click();
    await expect(
      picker.getByRole('button', { name: 'Add Back Squat again', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await picker.getByRole('button', { name: 'Done' }).click();
    await expect(picker).toHaveCount(0);
    await expect(exercise).toBeVisible();
  }
  const plates = page.getByRole('group', { name: 'Your gym’s plates: kg or lb' });
  if (await plates.isVisible()) await plates.getByRole('radio', { name: 'kg' }).click();
  const card = page.locator('section.workout-exercise .set-card').first();
  const tick = card.getByRole('button', { name: 'Log set' });
  // The ✓ draws a moment after the card: waited for, so the set is logged (a rerun finds it logged already).
  await tick.waitFor({ state: 'visible', timeout: 10_000 }).catch(() => undefined);
  if (await tick.isVisible()) {
    await card.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('40');
    await card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('5');
    await tick.click();
    const unit = page.getByRole('dialog', { name: 'kg or lb?' });
    if (await unit.isVisible().catch(() => false)) {
      await unit.getByRole('button', { name: /kg/ }).first().click();
    }
  }
  const rest = page.getByRole('timer', { name: 'Rest timer' });
  await rest
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  await expect(rest).toHaveCount(0);
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

/** The player with a set logged, then "Finish workout?", then the finish, each looked at in every variant given. */
async function playerAndFinish(
  browser: Browser,
  person: Person,
  variants: readonly Variant[],
): Promise<void> {
  const context = await contextOf(browser, variants[0], person.email);
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
    const workout = await startOwnWorkout(page);
    await logOneSet(page);
    for (const variant of variants) {
      await become(page, variant);
      await sweepPage(page, `${person.key}/player/${variant.name}`, { darkPage: true, variant });
    }

    await become(page, variants[0]);
    await page.getByRole('button', { name: 'Finish workout' }).click();
    const question = page.getByRole('dialog', { name: 'Finish workout?' });
    await expect(question).toBeVisible();
    await page.waitForTimeout(400);
    await sweepPage(page, `${person.key}/finish-question/${variants[0].name}`, {
      darkPage: true,
      variant: variants[0],
    });
    await question.getByRole('button', { name: 'Confirm finish' }).click();
    const summary = page.getByRole('region', { name: 'Workout summary' });
    await expect(summary).toBeVisible({ timeout: 30_000 });
    // The finish counts the set logged above (CX14d's line), so the sweep looks at a real finish.
    await expect
      .soft(summary.locator('[data-finish-line]'), 'the finish counts the logged set')
      .toHaveText(/ · [1-9]\d* sets? · /);
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
    for (const variant of variants) {
      await become(page, variant);
      await expect(summary).toBeVisible();
      await sweepPage(page, `${person.key}/finish/${variant.name}`, { darkPage: true, variant });
    }
    await removeOwnWorkout(page, workout);
  } finally {
    await context.close();
  }
}

for (const person of PEOPLE) {
  test.describe(`${person.key}`, () => {
    test.describe.configure({ mode: 'default' });

    if (person.screens.length > 0 || person.food) {
      for (const variant of VARIANTS) {
        test(`${person.key} at ${variant.name}: every screen passes the sweep`, async ({
          browser,
        }) => {
          test.setTimeout(420_000);
          const context = await contextOf(browser, variant, person.email);
          try {
            const page = await context.newPage();
            for (const screen of person.screens) {
              await page.goto(
                typeof screen.path === 'string' ? screen.path : await screen.path(page),
              );
              await settle(page, screen.ready(page), true);
              await expectTheDemosDay(page, person, screen);
              await sweepPage(page, `${person.key}/${screen.key}/${variant.name}`, {
                dock: person.tier,
                darkPage: true,
                variant,
              });
            }
            if (person.food) await sweepFood(page, person, variant);
          } finally {
            await context.close();
          }
        });
      }
    }

    if (person.player) {
      test(`${person.key}: the player and its finish on a phone, in four sizes, light and dark`, async ({
        browser,
      }) => {
        test.setTimeout(600_000);
        await playerAndFinish(browser, person, PHONE_VARIANTS);
      });

      test(`${person.key}: the player and its finish on a laptop, light and dark`, async ({
        browser,
      }) => {
        test.setTimeout(300_000);
        await playerAndFinish(browser, person, LAPTOP_VARIANTS);
      });
    }
  });
}

test.describe('the door, signed out', () => {
  test.describe.configure({ mode: 'default' });

  for (const variant of VARIANTS) {
    test(`at ${variant.name}, as T24a leaves the week (full): /train, the form's place and Check your email from an earlier link`, async ({
      browser,
    }) => {
      test.setTimeout(240_000);
      const context = await contextOf(browser, variant);
      try {
        const page = await context.newPage();
        await page.goto('/train');
        await settle(page, page.locator('.auth-stack[data-status="Full"]'), false);
        await sweepPage(page, `door/train-full/${variant.name}`, { variant });
        await page.goto('/train/sign-up');
        await settle(page, page.locator('[data-full]'), false);
        await sweepPage(page, `door/form-full/${variant.name}`, { variant });
        await page.goto('/train/sign-up?sent=1');
        await settle(
          page,
          page.getByRole('heading', { level: 1, name: 'Check your email.' }),
          false,
        );
        await sweepPage(page, `door/check-your-email-earlier/${variant.name}`, { variant });
      } finally {
        await context.close();
      }
    });
  }

  test('with room this week: /train open, the form, Check your email as the form leaves it, and the password page, in every variant', async ({
    browser,
  }) => {
    test.setTimeout(1_200_000);
    const stored = await roomForSignUps(browser, 2);
    let link = '';
    try {
      for (const variant of VARIANTS) {
        const context = await contextOf(browser, variant);
        try {
          const page = await context.newPage();
          await page.goto('/train');
          await settle(page, page.locator('.auth-stack[data-status="Open"]'), false);
          await sweepPage(page, `door/train/${variant.name}`, { variant });
          await page.goto('/train/sign-up');
          await settle(
            page,
            page.getByRole('heading', { level: 1, name: 'Create your account.' }),
            false,
          );
          await sweepPage(page, `door/form/${variant.name}`, { variant });
        } finally {
          await context.close();
        }
      }

      // Check your email is the form's own answer: one sign-up on a phone, looked at in the four phone sizes, light
      // and dark, and one on a laptop.
      for (const variants of [PHONE_VARIANTS, LAPTOP_VARIANTS]) {
        const context = await contextOf(browser, variants[0]);
        try {
          const page = await context.newPage();
          await page.goto('/train/sign-up');
          await expect(
            page.getByRole('heading', { level: 1, name: 'Create your account.' }),
          ).toBeVisible({ timeout: 30_000 });
          // The form's stamp refuses a send in its first three seconds (sign_up_form_too_fast).
          await page.waitForTimeout(3_300);
          await page.getByLabel('First name').fill('Sweep');
          await page.getByLabel('Last name').fill('Live');
          await page.getByLabel('Email').fill(uniqueEmail('sweep'));
          await page.getByLabel('Day', { exact: true }).fill('14');
          await page.getByLabel('Month', { exact: true }).fill('05');
          await page.getByLabel('Year', { exact: true }).fill('1996');
          const [answer] = await Promise.all([
            page.waitForResponse(
              (response) =>
                response.url().endsWith('/api/auth/register/trainee') &&
                response.request().method() === 'POST',
              { timeout: 30_000 },
            ),
            page.getByRole('button', { name: 'Email me the link', exact: true }).click(),
          ]);
          expect(answer.status(), await answer.text()).toBe(202);
          link ||=
            ((await answer.json()) as { developmentConfirmationUrl: string | null })
              .developmentConfirmationUrl ?? '';
          const sent = page.getByRole('heading', { level: 1, name: 'Check your email.' });
          await expect(sent).toBeVisible({ timeout: 15_000 });
          for (const variant of variants) {
            await become(page, variant);
            await expect(sent).toBeVisible();
            await sweepPage(page, `door/check-your-email/${variant.name}`, { variant });
          }
        } finally {
          await context.close();
        }
      }
    } finally {
      await fullAgain(browser, stored);
    }

    // The emailed link's page, never confirmed: the place stays free.
    expect(link, 'the development confirmation link').toBeTruthy();
    const address = new URL(link);
    for (const variant of VARIANTS) {
      const context = await contextOf(browser, variant);
      try {
        const page = await context.newPage();
        await page.goto(`${address.pathname}${address.search}`);
        await settle(page, page.getByText(/Choose a password for /), false);
        // The frame's line for coaches stays off a trainee's door (T24c's review).
        await expect
          .soft(page.locator('.auth__summary'), 'the password page leaves out the coaches’ line')
          .toHaveCount(0);
        await sweepPage(page, `door/password/${variant.name}`, { variant });
      } finally {
        await context.close();
      }
    }
  });
});

interface StaffScreen {
  readonly key: string;
  readonly path: string | ((page: Page) => Promise<string>);
  readonly ready: (page: Page) => Locator;
}

/** A trainee's page as the house's staff open it: Fadi's, whom no other spec changes. */
async function fadiPage(page: Page): Promise<string> {
  const tenantId = await houseTenantId(page);
  const clients = await api<{ id: string; displayName?: string; name?: string }[]>(
    page,
    'GET',
    '/api/clients',
    { tenantId },
  );
  expect(clients.status, JSON.stringify(clients.body)).toBe(200);
  const fadi = clients.body.find((client) =>
    /Fadi/.test(client.displayName ?? client.name ?? JSON.stringify(client)),
  );
  expect(fadi, 'Fadi among the house’s clients').toBeDefined();
  return `/clients/${fadi!.id}`;
}

const STAFF: readonly { key: string; email: string; screens: readonly StaffScreen[] }[] = [
  {
    key: 'owner-nadim',
    email: ACCOUNTS.houseOwner,
    screens: [
      { key: 'today', path: '/', ready: (page) => page.locator('#needs-heading') },
      { key: 'clients', path: '/clients', ready: heading('Clients') },
      { key: 'trainee', path: fadiPage, ready: (page) => page.locator('main h1') },
      { key: 'this-month', path: '/month', ready: heading('This month') },
      { key: 'first-weeks', path: '/month/first-weeks', ready: heading('First weeks') },
    ],
  },
  {
    key: 'coach-joelle',
    email: ACCOUNTS.houseCoach,
    screens: [
      { key: 'today', path: '/', ready: (page) => page.locator('#coach-today-heading') },
      { key: 'clients', path: '/clients', ready: heading('Clients') },
    ],
  },
  {
    key: 'admin',
    email: ACCOUNTS.platformAdmin,
    screens: [{ key: 'house', path: '/admin/house', ready: heading('House') }],
  },
];

test.describe('the house’s staff', () => {
  test.describe.configure({ mode: 'default' });

  for (const staff of STAFF) {
    for (const variant of STAFF_VARIANTS) {
      test(`${staff.key} at ${variant.name}: every screen passes the sweep`, async ({
        browser,
      }) => {
        test.setTimeout(300_000);
        const context = await contextOf(browser, variant, staff.email);
        try {
          const page = await context.newPage();
          await page.goto('/');
          await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });
          for (const screen of staff.screens) {
            const path = typeof screen.path === 'string' ? screen.path : await screen.path(page);
            await page.goto(path);
            await settle(page, screen.ready(page), false);
            await sweepPage(page, `${staff.key}/${screen.key}/${variant.name}`, { variant });
          }
        } finally {
          await context.close();
        }
      });
    }
  }
});
