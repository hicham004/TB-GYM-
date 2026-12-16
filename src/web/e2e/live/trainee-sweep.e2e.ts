import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, BrowserContext, Locator, Page, Response } from '@playwright/test';
import { personFacing } from '../axe-target-size';
import { kitSelect } from '../kit-controls';
import { brokenWords } from '../words-whole';
import {
  cutWords,
  fullAgain,
  houseExerciseId,
  houseTenantId,
  overlappingWords,
  putBackOwnWorkout,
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
 * day), and Wael at both of Free's limits for Free's player. Phase C's nine (CX46a, swept since CX46c): Jana's stalled
 * lift, Zeina's Day A tried, Rawad's last starter session due, Yara's starter finished, Tony's workout left open under
 * a plan the house cancelled, Marwan's program finished with a second plan, Roula's last session due, Carla's program
 * stopped, and Ghadi's Pro rest day. Each person's plate and the state each screen names are checked, so a demo built
 * on another day, or one a journey has changed, says so by name. A Max rest day is not in the demo on its own day, so
 * it is not swept here (section 3 of the trainee fix plan lists it, T24c1).
 *
 * The player and its finish are a workout of one's own: the one workout every tier can start and finish without
 * spoiling a state another screen shows (a program's session cannot be undone). Its finish is state on the player
 * page, gone after a reload, so one workout on a phone is looked at in the four phone sizes, light and dark, and one
 * on a laptop in two. Each run starts two of them a person, far under the ten a day. Rawad's last starter session is
 * the one finish of a program's session swept (CX46c): it is a workout of one's own too, so removing it takes the
 * starter's end back. A paid program's completing finish is not swept (the lead's call L309): CX46b2b walks Roula's.
 *
 * Sheets and dialogs are swept as pages, each after its person's screens, and closed with nothing saved (the lead's
 * call L310): Carla's start sheet, Marwan's second run, Ghadi's Stop, Wael's picker at the limit with "Your
 * exercises", Tony's finish-only player (read and left unfinished, L311) and the Owner's offer sheet.
 *
 * Phase G's screens (CX48c), on CX48a's Layal: Free with four workouts of Layal's own, Progress's twelve lifts and
 * "Show all 13 lifts", Back Squat's and Plank's lift pages, Back Squat's exercise page with "Also called" and "Your
 * history", and the library with Legs chosen; Marwan's Back Squat with Pro's estimate; the player holding a hold and a
 * walk, a workout of Layal's own started through the API with Plank and Layal's walk and discarded once looked at (the
 * lead's call L433). The staff: the house's Owner with Plank's editor open ("How a trainee logs it") and Layal's page,
 * which keeps Layal's training to the coach the house named (N9d1a), so Joelle reads the lift history's timed sets
 * (the lead's call L441); and Atlas's Owner, read only, with a price option's sheet open on Plans you sell, its title
 * whole at 360 px with 200% text too (CX47c1).
 *
 * It undoes what it changes, so it runs again on the same demo: each finished workout is removed from the record, and
 * the door's two sign-ups stay unconfirmed, the week's figure put back after them as journey-support does. No offer is
 * answered, no program started or stopped, no exercise removed.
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

type AxeViolation = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'][number];

/**
 * A target in an open sheet, cut at the edge of the sheet's scrolling list where the sweep holds it (scrolled to its
 * foot, a row half under the search box), is checked again where a person reaches it: scrolled into the middle of
 * the list, as `personFacing` does for one under the dock (CX46c). A target still too small or crowded there fails.
 * The list is put back where it stood, so the stills and the other checks read the same place.
 */
async function reachedInASheet(page: Page, violations: AxeViolation[]): Promise<AxeViolation[]> {
  const kept: AxeViolation[] = [];
  for (const violation of violations) {
    if (violation.id !== 'target-size') {
      kept.push(violation);
      continue;
    }
    const nodes: AxeViolation['nodes'] = [];
    for (const node of violation.nodes) {
      const selector = node.target.join(' ');
      const target = page.locator(selector).first();
      const inASheet = await target
        .evaluate((element) => {
          const sheet = element.closest<HTMLElement>('[role="dialog"]');
          return !!sheet && sheet.checkVisibility();
        })
        .catch(() => false);
      if (!inASheet) {
        nodes.push(node);
        continue;
      }
      const stood = await target.evaluate((element) => {
        const places: { top: number; index: number }[] = [];
        const ancestors: HTMLElement[] = [];
        for (let at = element.parentElement; at; at = at.parentElement) ancestors.push(at);
        ancestors.forEach((at, index) => places.push({ top: at.scrollTop, index }));
        element.scrollIntoView({ block: 'center' });
        return places;
      });
      const again = await new AxeBuilder({ page })
        .include(selector)
        .withRules(['target-size'])
        .analyze();
      await target.evaluate((element, places) => {
        const ancestors: HTMLElement[] = [];
        for (let at = element.parentElement; at; at = at.parentElement) ancestors.push(at);
        for (const place of places) ancestors[place.index]!.scrollTop = place.top;
      }, stood);
      if (again.violations.length > 0) nodes.push(node);
    }
    if (nodes.length > 0) kept.push({ ...violation, nodes });
  }
  return kept;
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
  const violations = await reachedInASheet(page, await personFacing(page, result.violations));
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
const PROGRAM = 'Strength Base 1';
const STARTER = 'Full Body Starter';

/** A program on the shelf as the trainee's read holds it (`house-programs.models.ts`), the parts the sweep reads. */
interface ShelfProgram {
  readonly listingId: string;
  readonly name: string;
  readonly firstWeekDays: readonly string[];
  readonly followsOwnDays: boolean;
  readonly maxes: readonly { readonly exerciseName: string; readonly value: number | null }[];
}

async function shelfOf(page: Page): Promise<readonly ShelfProgram[]> {
  const tenantId = await houseTenantId(page);
  const shelf = await api<{ programs?: ShelfProgram[] }>(
    page,
    'GET',
    '/api/training/me/house-programs',
    { tenantId },
  );
  expect(shelf.status, JSON.stringify(shelf.body)).toBe(200);
  return shelf.body.programs ?? [];
}

async function onTheShelf(page: Page, name: string): Promise<ShelfProgram> {
  const listing = (await shelfOf(page)).find((program) => program.name === name);
  expect(listing, `${name} on the shelf`).toBeDefined();
  return listing!;
}

/** A program's page (the trainee fix plan's CX20b7), its listing read from the shelf as the trainee reads it. */
function programPage(key: string, name: string): Screen {
  return {
    key,
    path: async (page) => `/training/house-programs/${(await onTheShelf(page, name)).listingId}`,
    ready: (page) => page.locator('[data-hero] h1'),
  };
}

/** Strength Base 1's page, and the starter's (Rima's, CX46c). */
const PROGRAM_PAGE = programPage('program-page', PROGRAM);
const STARTER_PAGE = programPage('starter-page', STARTER);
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

/** The id of an exercise of TB Gym's library, as the picker finds it, for the trainee signed in. */
async function exerciseIdOf(page: Page, name: string): Promise<string> {
  return houseExerciseId(page, await houseTenantId(page), name);
}

/** A lift's page (the trainee fix plan's CX37b), once its workouts are drawn. */
function liftPage(key: string, name: string): Screen {
  return {
    key,
    path: async (page) => `/progress/lifts/${await exerciseIdOf(page, name)}`,
    ready: (page) => page.locator('[data-workout]'),
  };
}

/** Back Squat's and Plank's lift pages (CX48c). */
const LIFT_SQUAT = liftPage('lift-back-squat', 'Back Squat');
const LIFT_PLANK = liftPage('lift-plank', 'Plank');

/** Back Squat's page in the exercise library, its history drawn (CX35b1, CX37b). */
const SQUAT_PAGE: Screen = {
  key: 'exercise-back-squat',
  path: async (page) => `/training/pool/${await exerciseIdOf(page, 'Back Squat')}`,
  ready: (page) => page.locator('[data-your-history] .last-set'),
};

/** The exercise library with Legs chosen in the Muscle filter, kept in the address (CX35b1). */
const LIBRARY_LEGS: Screen = {
  key: 'library-legs',
  path: '/training/pool?part=Legs',
  ready: (page) => page.locator('.results .summary'),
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
  /**
   * The plate's look (`PlateLook`) on the day the demo is built, read on the person's first screen, so the sweep reads
   * the state it names; a pattern where the build day's weekday chooses between two rest-day looks (CX48c).
   */
  readonly look?: string | RegExp;
  /** The plan Membership names (its card's heading). */
  readonly plan?: string;
  /** The state a screen shows on the demo's day, by the screen's key, each check soft (CX46c). */
  readonly day?: Readonly<Record<string, (page: Page) => Promise<void>>>;
  /** Sheets, dialogs and the player opened after the screens, in order (CX46c). */
  readonly opened?: readonly Opened[];
  /** In the player: the picker at the exercises' limit and "Your exercises", and the finish at the routines' (Wael). */
  readonly atTheLimits?: boolean;
  /** The starter's last session finished through Today's card, then removed (Rawad, CX46c). */
  readonly starterFinish?: boolean;
  /** The player holding Plank and the walk, a workout of one's own discarded once looked at (Layal, CX48c, L433). */
  readonly holdAndWalk?: boolean;
}

/**
 * A sheet, a dialog or the player, opened from where the person's screens leave the page, swept as a page in the
 * variant and closed with nothing saved (the lead's calls L310 and L311).
 */
interface Opened {
  readonly key: string;
  /** Opens it and checks, softly, that it says what the demo's day holds. */
  readonly open: (page: Page) => Promise<void>;
  /** Closes it with nothing saved; none where leaving the page is the close (the player left unfinished). */
  readonly close?: (page: Page) => Promise<void>;
  /** The page behind it is drawn dark in a dark variant (every one here). */
  readonly darkPage?: boolean;
}

/** The house's day in Beirut, as the server keeps it (yyyy-MM-dd). */
function houseToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());
}

function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T12:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

const dayPart = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });

/** A day as `programDay` writes it (house-programs.models.ts): "Sat 12 Dec" this year, "Sat 12 Dec 2027" in another. */
function programDayWords(date: string): string {
  const words = `${dayPart(date, { weekday: 'short' })} ${Number(date.slice(8, 10))} ${dayPart(date, { month: 'short' })}`;
  return date.slice(0, 4) === houseToday().slice(0, 4) ? words : `${words} ${date.slice(0, 4)}`;
}

const why =
  'as the demo leaves it on the day it is built (rebuild the demo today, not on the house week’s first day, and before a journey walks it)';
const plateOf = (page: Page) => page.locator('app-client-tabs app-today-plate a.plate');
const offerOf = (page: Page) => page.locator('[data-offer]');
const todayHeading = (page: Page) => page.locator('#today-training-heading');
const trainingHero = (page: Page) => page.locator('section.hero');
/** A program's card on Programs by its name. */
const shelfCard = (page: Page, name: string) =>
  page
    .locator('app-house-programs li.program')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });

/** Today's offer card of `kind` (CX21b1's `data-offer`), soft. */
const offerIs = (kind: string, person: string) => async (page: Page) => {
  await expect.soft(offerOf(page), `${person}’s offer ${why}`).toHaveAttribute('data-offer', kind);
};

/** Programs opened afresh, its cards drawn. */
async function openPrograms(page: Page): Promise<void> {
  await page.goto('/training/house-programs');
  await settle(page, heading('Programs')(page), true);
  await expect(shelfCard(page, PROGRAM)).toBeVisible({ timeout: 15_000 });
}

/**
 * Carla's start sheet, from Strength Base 1's card after the stop (CX20b1): its days line reading Carla's two days and
 * each box holding the max of Carla's first start; closed with "Not now".
 */
const CARLA_START: Opened = {
  key: 'start-sheet',
  darkPage: true,
  open: async (page) => {
    const listing = await onTheShelf(page, PROGRAM);
    await openPrograms(page);
    await shelfCard(page, PROGRAM)
      .getByRole('button', { name: `Start ${PROGRAM}`, exact: true })
      .click();
    const sheet = page.getByRole('dialog', { name: `Start ${PROGRAM}` });
    await expect(sheet).toBeVisible();
    expect.soft(listing.followsOwnDays, `Carla’s days are Carla’s own ${why}`).toBe(true);
    const days = [
      ...new Set(listing.firstWeekDays.map((day) => dayPart(day, { weekday: 'short' }))),
    ];
    expect.soft(days, `Carla’s two days ${why}`).toHaveLength(2);
    for (const day of days) {
      await expect
        .soft(sheet.locator('[data-days-line]'), `Carla’s days line names ${day}`)
        .toContainText(day);
    }
    for (const max of listing.maxes) {
      await expect
        .soft(
          sheet.getByLabel(max.exerciseName, { exact: true }),
          `${max.exerciseName} holds the max of Carla’s first start ${why}`,
        )
        .toHaveValue(max.value === null ? '' : String(Number(max.value)));
    }
    await page.waitForTimeout(400);
  },
  close: async (page) => {
    const sheet = page.getByRole('dialog', { name: `Start ${PROGRAM}` });
    await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(sheet).toHaveCount(0);
  },
};

/** Marwan's second run (CX22c): "Run Strength Base 1 again" with its sentence about the weights; "Not now". */
const MARWAN_AGAIN: Opened = {
  key: 'run-again-sheet',
  darkPage: true,
  open: async (page) => {
    await openPrograms(page);
    await shelfCard(page, PROGRAM)
      .getByRole('button', { name: `Run ${PROGRAM} again, heavier`, exact: true })
      .click();
    const sheet = page.getByRole('dialog', { name: `Run ${PROGRAM} again` });
    await expect(sheet).toBeVisible();
    await expect
      .soft(sheet.locator('[data-last-run-words]'), `Marwan’s sheet says what the weights will be`)
      .toHaveText(/\S/);
    await page.waitForTimeout(400);
  },
  close: async (page) => {
    const sheet = page.getByRole('dialog', { name: `Run ${PROGRAM} again` });
    await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(sheet).toHaveCount(0);
  },
};

/** Ghadi's "Stop Strength Base 1?" (CX20b4), answered "Keep going". */
const GHADI_STOP: Opened = {
  key: 'stop-dialog',
  darkPage: true,
  open: async (page) => {
    await openPrograms(page);
    const stop = page.locator('[data-pass] [data-stop-program]');
    await stop.scrollIntoViewIfNeeded();
    await stop.click();
    await expect(page.getByRole('dialog', { name: `Stop ${PROGRAM}?` })).toBeVisible();
    await page.waitForTimeout(400);
  },
  close: async (page) => {
    const dialog = page.getByRole('dialog', { name: `Stop ${PROGRAM}?` });
    await dialog.getByRole('button', { name: 'Keep going', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-pass] [data-running]')).toBeVisible();
  },
};

/** Tony's workout left open, opened from Today's card: finish-only with its banner, read and left unfinished (L311). */
const TONY_PLAYER: Opened = {
  key: 'player-finish-only',
  darkPage: true,
  open: async (page) => {
    await page.goto('/');
    await settle(page, todayHeading(page), true);
    await page.locator('a[data-open-workout]').click();
    await expect(page.locator('.player-top')).toBeVisible({ timeout: 30_000 });
    await expect
      .soft(page.locator('p[data-finish-only]'), `Tony’s player is finish-only ${why}`)
      .toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
  },
};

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
      STARTER_PAGE,
      PROGRESS,
      MEMBERSHIP,
      ME,
      YOUR_ANSWERS,
      NOTIFICATIONS,
    ],
    food: true,
    look: 'dinner',
  },
  // Free's player: Wael logs alone, kg chosen, at both of Free's limits since CX46a (three routines, seven exercises).
  {
    key: 'free-wael',
    email: ACCOUNTS.houseLogsAlone,
    tier: 'free',
    screens: [],
    player: true,
    atTheLimits: true,
  },
  // Free with a stalled lift: Bench Press the same for three workouts, the stall's offer on Today (CX21b1).
  {
    key: 'free-jana',
    email: ACCOUNTS.houseStalled,
    tier: 'free',
    screens: [TODAY, TRAINING, PROGRAMS],
    look: 'dinner',
    day: { today: offerIs('Stall', 'Jana') },
  },
  // Free with Day A of Strength Base 1 tried yesterday (Q7 (a)): the page says so.
  {
    key: 'free-zeina',
    email: ACCOUNTS.houseTriedDayA,
    tier: 'free',
    screens: [PROGRAMS, PROGRAM_PAGE],
    look: 'dinner',
    day: {
      'program-page': async (page) => {
        await expect
          .soft(
            page.locator('[data-program-foot] [data-try-line]'),
            `Zeina’s try, used yesterday, ${why}`,
          )
          .toHaveText(`You tried Day A on ${programDayWords(addDays(houseToday(), -1))}.`);
      },
    },
  },
  // Free on the starter's last session: week 4's Day B due, "After this: Strength Base 1." under it (CX21b1).
  {
    key: 'free-rawad',
    email: ACCOUNTS.houseStarterLastDay,
    tier: 'free',
    screens: [TODAY, PROGRAMS],
    look: 'start',
    day: {
      today: async (page) => {
        await offerIs('AfterStarter', 'Rawad')(page);
        await expect
          .soft(offerOf(page).locator('[data-offer-again-link]'), 'Rawad’s offer has no link')
          .toHaveCount(0);
      },
    },
    starterFinish: true,
  },
  // Free with the starter finished last week: the start card, the offer with its link, every session done.
  {
    key: 'free-yara',
    email: ACCOUNTS.houseStarterFinished,
    tier: 'free',
    screens: [TODAY, TRAINING, PROGRAMS],
    look: 'quiet',
    day: {
      today: async (page) => {
        await offerIs('AfterStarter', 'Yara')(page);
        await expect
          .soft(offerOf(page).locator('[data-offer-again-link]'), `Yara’s offer’s link ${why}`)
          .toHaveCount(1);
      },
      programs: async (page) => {
        await expect
          .soft(page.locator('[data-starter="finished"]'), `Yara’s starter is finished ${why}`)
          .toBeVisible();
      },
    },
  },
  // Free again: a workout of Strength Base 1 left open when the house cancelled Tony's Pro (CX20a2), finish-only.
  {
    key: 'free-tony',
    email: ACCOUNTS.houseLeftOpen,
    tier: 'free',
    screens: [TODAY, TRAINING, PROGRAMS, MEMBERSHIP, PROGRAM_PAGE],
    look: 'continue',
    day: {
      today: async (page) => {
        await expect
          .soft(page.locator('.today-state').first(), `Tony’s Today ${why}`)
          .toHaveText(/^\s*Finish your workout\s*$/);
      },
      training: async (page) => {
        await expect
          .soft(trainingHero(page).locator('[data-left-open]'), `Tony’s Training ${why}`)
          .toHaveText('One workout is still open.');
      },
      // The page's foot holds the workout first (CX20b4's sentence), in Free's try's place.
      'program-page': async (page) => {
        await expect
          .soft(
            page.locator('[data-program-foot] [data-left-open]'),
            `Tony’s page holds the workout first ${why}`,
          )
          .toHaveText(
            `Finish the workout you started in “${PROGRAM}” first. Then you can start another program.`,
          );
      },
    },
    opened: [TONY_PLAYER],
  },
  // Pro, Strength Base 1 finished two weeks ago and a second plan booked: "Run it again, heavier" (CX22c).
  {
    key: 'pro-marwan',
    email: ACCOUNTS.houseProgramDone,
    tier: 'pro',
    screens: [TODAY, TRAINING, PROGRAMS, MEMBERSHIP, NOTIFICATIONS, PROGRAM_PAGE, LIFT_SQUAT],
    look: 'quiet',
    plan: 'Pro',
    day: {
      today: offerIs('ProOn', 'Marwan'),
      // Pro draws the estimate (CX37b, D10).
      'lift-back-squat': async (page) => {
        await expect
          .soft(
            page.locator('[data-lift-line] h2'),
            `Marwan’s Back Squat draws the estimate ${why}`,
          )
          .toHaveText('Estimated max');
        await expect
          .soft(page.locator('[data-lift-records] .record-estimate'), 'Marwan’s PR’s estimate')
          .toHaveText(/^about \d+ kg estimated max$/);
      },
      training: async (page) => {
        await expect
          .soft(trainingHero(page).locator('.hero-eyebrow'), `Marwan’s Training ${why}`)
          .toHaveText(/^\s*Program complete\s*$/);
      },
      'program-page': async (page) => {
        await expect
          .soft(
            page.locator('[data-ran-before]'),
            `Marwan’s page says when Marwan finished it ${why}`,
          )
          .toHaveText(/^You finished it on .+\.$/);
        await expect
          .soft(page.locator('[data-program-foot] [data-start-program]'), 'Marwan’s foot')
          .toHaveText(/^\s*Run it again, heavier\s*$/);
      },
    },
    opened: [MARWAN_AGAIN],
  },
  // Pro on Strength Base 1's last session: week 4's Day B due (CX46b2b walks its finish, never the sweep).
  {
    key: 'pro-roula',
    email: ACCOUNTS.houseProgramLastDay,
    tier: 'pro',
    screens: [TODAY, TRAINING, PROGRAMS],
    look: 'start',
    day: {
      today: async (page) => {
        await expect
          .soft(todayHeading(page), `Roula’s Today names Day B ${why}`)
          .toHaveText(/^\s*Day B\s*$/);
        await expect
          .soft(page.locator('.today-state').first(), `Roula’s Day B is week 4’s ${why}`)
          .toHaveText(/^\s*Week 4 of 4 · Today\s*$/);
      },
      training: async (page) => {
        await expect
          .soft(
            trainingHero(page).locator('.hero-eyebrow'),
            `Roula’s Strength Base 1 is not complete ${why}`,
          )
          .toHaveText(/^\s*Week 4 of 4\s*$/);
      },
    },
  },
  // Pro on again after Strength Base 1 was stopped: no program; its card starts again like any other (CX20b4).
  {
    key: 'pro-carla',
    email: ACCOUNTS.houseProgramStopped,
    tier: 'pro',
    screens: [TODAY, TRAINING, PROGRAMS, PROGRAM_PAGE],
    look: 'dinner',
    day: {
      today: offerIs('ProOn', 'Carla'),
      training: async (page) => {
        await expect
          .soft(trainingHero(page), `Carla holds no program on Training ${why}`)
          .toHaveCount(0);
      },
      programs: async (page) => {
        await expect
          .soft(
            shelfCard(page, PROGRAM).getByRole('button', { name: `Start ${PROGRAM}`, exact: true }),
            `Carla can start Strength Base 1 ${why}`,
          )
          .toBeVisible();
      },
      'program-page': async (page) => {
        await expect
          .soft(page.locator('[data-program-foot] [data-start-program]'), 'Carla’s foot')
          .toHaveText(/^\s*Start this program\s*$/);
      },
    },
    opened: [CARLA_START],
  },
  // Pro on a rest day of Strength Base 1, "At the gym today anyway?" under it (CX20b6).
  {
    key: 'pro-ghadi',
    email: ACCOUNTS.houseProRestDay,
    tier: 'pro',
    screens: [TODAY, TRAINING, PROGRAMS],
    // A rest day either way: the dinner face after a session earlier this house week, else the next session's weekday,
    // as the weekday the demo is built on falls (CX48c).
    look: /^(dinner|next)$/,
    day: {
      today: async (page) => {
        await expect
          .soft(todayHeading(page), `Ghadi has no session today ${why}`)
          .toHaveText(/^\s*Rest day\s*$/);
        await expect
          .soft(page.locator('[data-starter-own]'), 'Ghadi’s way to a workout of one’s own')
          .toContainText('At the gym today anyway?');
      },
    },
    opened: [GHADI_STOP],
  },
  // Free on the gym floor (CX48a): four workouts of Layal's own over three weeks, Plank held in seconds, an incline walk
  // of Layal's own in minutes, Back Squat rising and thirteen lifts with records; phase G's screens (CX48c).
  {
    key: 'free-layal',
    email: ACCOUNTS.houseGymFloor,
    tier: 'free',
    screens: [TODAY, TRAINING, PROGRESS, LIFT_SQUAT, LIFT_PLANK, SQUAT_PAGE, LIBRARY_LEGS],
    // No program, so no next session: the dinner face once Layal's workout two days back falls in this house week (from
    // Wednesday), the quiet plate on a Monday or a Tuesday.
    look: /^(quiet|dinner)$/,
    day: {
      progress: async (page) => {
        await expect
          .soft(page.locator('[data-all-lifts]'), `Layal’s Progress lists twelve lifts ${why}`)
          .toHaveText('Show all 13 lifts', { timeout: 15_000 });
      },
      // Free draws no estimate (D10): the heaviest weight; a hold its longest hold.
      'lift-back-squat': async (page) => {
        await expect
          .soft(page.locator('[data-lift-line] h2'), 'Layal’s Back Squat draws the heaviest weight')
          .toHaveText('Heaviest weight');
      },
      'lift-plank': async (page) => {
        await expect
          .soft(page.locator('[data-lift-line] h2'), 'Layal’s Plank draws the longest hold')
          .toHaveText('Longest hold');
      },
      'exercise-back-squat': async (page) => {
        await expect
          .soft(page.locator('[data-also-called]'), 'Back Squat’s other names (CX48a)')
          .toHaveText('Also called Squat · سكوات · skwat');
        await expect
          .soft(page.locator('[data-your-history]').getByRole('heading', { name: 'Your history' }))
          .toBeVisible();
      },
      'library-legs': async (page) => {
        await expect
          .soft(page.getByRole('button', { name: 'Muscle: Legs', exact: true }), 'Legs chosen')
          .toBeVisible();
      },
    },
    holdAndWalk: true,
  },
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
  if (screen === person.screens[0] && person.look) {
    await expect
      .soft(plateOf(page), `${person.key}’s plate ${why}`)
      .toHaveAttribute('data-look', person.look, { timeout: 10_000 });
  }
  const own = person.day?.[screen.key];
  if (own) await own(page);
  if (screen === PROGRAM_PAGE && !own) {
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
    // Searched for, since the picker lists a page at a time: with the trainer partner's 1,307 loaded, Back Squat is
    // past the first page (CX48c).
    await picker.getByRole('searchbox', { name: 'Search exercises' }).fill('Back Squat');
    await picker
      .getByRole('button', { name: 'Add Back Squat', exact: true })
      .click({ timeout: 15_000 });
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

/**
 * Wael in the player (CX21b3): the picker at the exercises' limit, its foot shown, then "Your exercises" from "Manage
 * your exercises", each swept in every variant given and closed with "Done", nothing removed.
 */
async function theLimitsInThePlayer(
  page: Page,
  person: Person,
  variants: readonly Variant[],
): Promise<void> {
  const picker = page.getByRole('dialog', { name: 'Add an exercise' });
  const manage = picker.locator('[data-manage-own]');
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await expect(picker).toBeVisible();
  // The foot shows where TB Gym's list ends: on a long library (the trainer partner's 1,307) a search ends it there,
  // since the picker lists a page at a time (CX48c).
  const more = picker.getByRole('button', { name: 'Show more exercises' });
  await expect(picker.locator('[data-library-list], .note').first()).toBeVisible({
    timeout: 15_000,
  });
  if (await more.isVisible()) {
    await picker.getByRole('searchbox', { name: 'Search exercises' }).fill('Back Squat');
    await expect(more).toHaveCount(0, { timeout: 15_000 });
  }
  await expect
    .soft(manage, `${person.key}’s picker at the exercises’ limit ${why}`)
    .toBeVisible({ timeout: 15_000 });
  const foot = picker.locator('[data-own-limit], [data-add-own]').first();
  for (const variant of variants) {
    await become(page, variant);
    await foot.scrollIntoViewIfNeeded();
    await sweepPage(page, `${person.key}/picker-limit/${variant.name}`, {
      darkPage: true,
      variant,
    });
  }

  const sheet = page.getByRole('dialog', { name: 'Your exercises' });
  if (await manage.isVisible()) {
    await manage.click();
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    for (const variant of variants) {
      await become(page, variant);
      await sweepPage(page, `${person.key}/your-exercises/${variant.name}`, {
        darkPage: true,
        variant,
      });
    }
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(sheet).toHaveCount(0);
  }
  await picker.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(picker).toHaveCount(0);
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
    if (person.atTheLimits) await theLimitsInThePlayer(page, person, variants);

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
    if (person.atTheLimits) {
      // Free's routines limit with Pro's price where "Save as a routine" stood (CX21b2).
      await expect
        .soft(summary.locator('[data-routine-limit]'), `${person.key}’s finish at the limit ${why}`)
        .toBeVisible({ timeout: 15_000 });
    }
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

interface StarterRead {
  readonly isFinished: boolean;
  readonly doneCount: number | string;
  readonly sessionCount: number | string;
}

async function starterOf(page: Page, tenantId: string): Promise<StarterRead> {
  const read = await api<StarterRead>(page, 'GET', '/api/training/me/starter', { tenantId });
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  return read.body;
}

const isSetSaved = (response: Response) =>
  response.request().method() === 'PUT' &&
  /\/api\/training\/me\/workouts\/[^/]+\/sets\/[^/]+$/.test(new URL(response.url()).pathname);

/** The health self-check, answered No three times, when this phone has not answered it yet (CX15). */
async function passHealthCheck(page: Page): Promise<void> {
  const sheet = page.getByRole('dialog', { name: 'Before you start' });
  await expect
    .poll(
      async () => (await sheet.isVisible()) || /\/training\/today\?sessionId=/.test(page.url()),
      { timeout: 30_000 },
    )
    .toBe(true);
  if (!(await sheet.isVisible())) return;
  for (let index = 0; index < 3; index++) {
    await sheet.locator('fieldset').nth(index).getByRole('radio', { name: 'No' }).check();
  }
  await sheet.getByRole('button', { name: 'Continue' }).click();
}

/** The move on screen's first set logged as its boxes stand (last time's weight), kg chosen when asked. */
async function logTheFirstSet(page: Page): Promise<void> {
  const plates = page.getByRole('group', { name: 'Your gym’s plates: kg or lb' });
  if ((await plates.count()) > 0) {
    const kg = plates.getByRole('radio', { name: 'kg' });
    if (!(await kg.isChecked())) await kg.click();
  }
  const card = page.locator('section.workout-exercise .set-card').first();
  const tick = card.getByRole('button', { name: 'Log set' });
  await expect(tick).toBeVisible({ timeout: 10_000 });
  const weight = card.getByRole('spinbutton', { name: 'Actual weight', exact: true });
  const reps = card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
  if ((await weight.count()) > 0 && (await weight.inputValue()) === '') await weight.fill('20');
  if ((await reps.inputValue()) === '') await reps.fill('8');
  const saved = page.waitForResponse(isSetSaved, { timeout: 30_000 });
  await tick.click();
  const unit = page.getByRole('dialog', { name: 'kg or lb?' });
  const first = await Promise.race([
    saved.then(() => 'saved' as const),
    unit.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'unit' as const),
  ]);
  if (first === 'unit') await unit.locator('button[data-unit="Kilogram"]').click();
  expect((await saved).status()).toBe(200);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
}

/**
 * Rawad's last starter session (CX22b) started from Today past the self-check, a set a move logged and finished:
 * "Full Body Starter finished." and Today's card that day, each looked at in every variant given; then the workout is
 * removed (T9b), which takes the starter's end back, so Rawad is as built and the sweep runs again.
 */
async function starterFinish(
  browser: Browser,
  person: Person,
  variants: readonly Variant[],
): Promise<void> {
  const context = await contextOf(browser, variants[0], person.email);
  try {
    const page = await context.newPage();
    await page.goto('/');
    await settle(page, todayHeading(page), true);
    const tenantId = await houseTenantId(page);
    const before = await starterOf(page, tenantId);
    expect(
      [before.isFinished, Number(before.doneCount), Number(before.sessionCount)],
      `${person.key}’s starter, seven of eight done, ${why}`,
    ).toEqual([false, 7, 8]);

    let workoutId: string | null = null;
    try {
      // From Today's card: the session's name is its link (R7.2c), to the session's page and its Start.
      await todayHeading(page).locator('a.today-open').click();
      await expect(page).toHaveURL(/\/training\/house-sessions\/[^/?]+$/, { timeout: 30_000 });
      await page.getByRole('button', { name: /^Start Day [AB]$/ }).click();
      await passHealthCheck(page);
      await page.waitForURL(/\/training\/today\?sessionId=/, { timeout: 30_000 });
      workoutId = new URL(page.url()).searchParams.get('sessionId');
      expect(workoutId, 'the started workout’s id').toBeTruthy();
      await expect(page.locator('.player-top')).toBeVisible({ timeout: 30_000 });

      const read = await api<{ own?: { exercises: readonly unknown[] } | null }>(
        page,
        'GET',
        `/api/training/me/workouts/${workoutId}`,
        { tenantId },
      );
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      const moves = read.body.own?.exercises.length ?? 0;
      expect(moves, 'the session’s moves').toBeGreaterThan(0);
      for (let index = 0; index < moves; index++) {
        await logTheFirstSet(page);
        if (index < moves - 1) await page.getByRole('button', { name: /^Next exercise/ }).click();
      }

      await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
      const question = page.getByRole('dialog', { name: 'Finish workout?' });
      await question.getByRole('button', { name: 'Confirm finish' }).click();
      const summary = page.getByRole('region', { name: 'Workout summary' });
      await expect(summary).toBeVisible({ timeout: 30_000 });
      await expect
        .soft(summary.locator('[data-finish-end]'), `${person.key}’s finish ends the starter`)
        .toHaveText(/^\s*Full Body Starter\s*finished\.\s*$/);
      await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
      for (const variant of variants) {
        await become(page, variant);
        await expect(summary).toBeVisible();
        await sweepPage(page, `${person.key}/starter-finish/${variant.name}`, {
          darkPage: true,
          variant,
        });
      }

      // Today that day: the same words on the day's card, beside the finish.
      await page.goto('/');
      await settle(page, todayHeading(page), true);
      await expect
        .soft(
          page.locator('[data-starter-finished]'),
          `${person.key}’s Today says the starter is finished`,
        )
        .toHaveText(/^\s*Full Body Starter\s*finished\.\s*$/);
      for (const variant of variants) {
        await become(page, variant);
        await sweepPage(page, `${person.key}/today-starter-finished/${variant.name}`, {
          dock: person.tier,
          darkPage: true,
          variant,
        });
      }
    } finally {
      if (workoutId) await putBackOwnWorkout(page, tenantId, workoutId);
    }
    const after = await starterOf(page, tenantId);
    expect(
      [after.isFinished, Number(after.doneCount)],
      `${person.key}’s starter put back as built`,
    ).toEqual([false, 7]);
  } finally {
    await context.close();
  }
}

/** Layal's walk, an exercise of Layal's own logged in minutes (CX48a). */
const WALK = 'Incline Walk';

interface OwnWorkoutRead {
  readonly workoutExecutionId: string;
  readonly version: number | string;
  readonly exercises: readonly { readonly performanceId: string }[];
}

/**
 * A workout of one's own holding Plank and Layal's walk, started through the API with a first set each, as the picker
 * adds them (the lead's call L433), and opened in the player. One a stopped run left open is discarded first.
 */
async function startHoldAndWalk(page: Page): Promise<OwnWorkout> {
  const tenantId = await houseTenantId(page);
  const plankId = await houseExerciseId(page, tenantId, 'Plank');
  const own = await api<{ exercises: { exerciseId: string; name: string }[] }>(
    page,
    'GET',
    '/api/exercise-library/me/own',
    { tenantId },
  );
  expect(own.status, JSON.stringify(own.body)).toBe(200);
  const walk = own.body.exercises.find((item) => item.name === WALK);
  expect(walk, `Layal’s ${WALK} ${why}`).toBeDefined();

  const ok = <T>(result: { status: number; body: T }, what: string): T => {
    expect(result.status, `${what}: ${JSON.stringify(result.body)}`).toBeLessThan(300);
    return result.body;
  };
  let started = await api<OwnWorkoutRead>(page, 'POST', '/api/training/me/workouts', {
    tenantId,
    body: {},
  });
  if (started.status >= 300) {
    const today = await api<{ ownWorkout?: { workoutExecutionId: string } | null }>(
      page,
      'GET',
      '/api/training/me/today',
      { tenantId },
    );
    const left = today.body.ownWorkout?.workoutExecutionId;
    if (left) await putBackOwnWorkout(page, tenantId, left);
    started = await api<OwnWorkoutRead>(page, 'POST', '/api/training/me/workouts', {
      tenantId,
      body: {},
    });
  }
  let workout = ok(started, 'a workout of one’s own started');
  const id = workout.workoutExecutionId;
  for (const exerciseId of [plankId, walk!.exerciseId]) {
    workout = ok(
      await api<OwnWorkoutRead>(page, 'POST', `/api/training/me/workouts/${id}/exercises`, {
        tenantId,
        body: { exerciseId, version: Number(workout.version) },
      }),
      'an exercise added',
    );
    const added = workout.exercises[workout.exercises.length - 1]!;
    workout = ok(
      await api<OwnWorkoutRead>(
        page,
        'POST',
        `/api/training/me/workouts/${id}/exercises/${added.performanceId}/sets`,
        { tenantId, body: { version: Number(workout.version) } },
      ),
      'its first set added',
    );
  }
  await page.goto(`/training/today?sessionId=${id}`);
  await expect(page.locator('.player-top')).toBeVisible({ timeout: 30_000 });
  return { id, tenantId };
}

/** The player moved to the exercise named, by "Next exercise" or "Previous exercise". */
async function showInThePlayer(page: Page, name: string, forward: boolean): Promise<void> {
  const shown = page.locator('section.workout-exercise h2');
  await expect(shown).toBeVisible({ timeout: 15_000 });
  if (((await shown.textContent()) ?? '').trim() !== name) {
    await page
      .getByRole('button', { name: forward ? /^Next exercise/ : 'Previous exercise' })
      .click();
  }
  await expect(shown).toHaveText(name);
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

/**
 * The player holding a hold and a walk (CX36b1), each looked at in every variant given: Plank asks "Added weight (kg)",
 * "Bodyweight" while empty, and "Seconds"; the walk one box, "Minutes". Nothing is logged, and the workout is discarded
 * (T9a), so Layal is as built and the sweep runs again.
 */
async function holdAndWalkPlayer(
  browser: Browser,
  person: Person,
  variants: readonly Variant[],
): Promise<void> {
  const context = await contextOf(browser, variants[0], person.email);
  try {
    const page = await context.newPage();
    await page.goto('/');
    await settle(page, todayHeading(page), true);
    const workout = await startHoldAndWalk(page);
    try {
      const firstSet = page.locator('section.workout-exercise .set-card').first();
      await showInThePlayer(page, 'Plank', false);
      await expect
        .soft(firstSet.locator('.set-step label > span'), 'Plank’s boxes')
        .toHaveText(['Added weight (kg)', 'Seconds']);
      await expect
        .soft(
          firstSet.getByRole('spinbutton', { name: 'Added weight', exact: true }),
          'Plank’s added weight says “Bodyweight” while empty',
        )
        .toHaveAttribute('placeholder', 'Bodyweight');
      for (const variant of variants) {
        await become(page, variant);
        await sweepPage(page, `${person.key}/player-hold/${variant.name}`, {
          darkPage: true,
          variant,
        });
      }

      await become(page, variants[0]);
      await showInThePlayer(page, WALK, true);
      await expect
        .soft(firstSet.locator('.set-step label > span'), 'the walk’s one box')
        .toHaveText(['Minutes']);
      for (const variant of variants) {
        await become(page, variant);
        await sweepPage(page, `${person.key}/player-walk/${variant.name}`, {
          darkPage: true,
          variant,
        });
      }
    } finally {
      await putBackOwnWorkout(page, workout.tenantId, workout.id);
    }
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
            // The sheets as pages: the page behind is inert, so the checks take the visible dialog (T24c1).
            for (const opened of person.opened ?? []) {
              await opened.open(page);
              await sweepPage(page, `${person.key}/${opened.key}/${variant.name}`, {
                darkPage: opened.darkPage,
                variant,
              });
              await opened.close?.(page);
            }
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

    if (person.holdAndWalk) {
      test(`${person.key}: the player holding a hold and a walk on a phone, in four sizes, light and dark`, async ({
        browser,
      }) => {
        test.setTimeout(600_000);
        await holdAndWalkPlayer(browser, person, PHONE_VARIANTS);
      });

      test(`${person.key}: the player holding a hold and a walk on a laptop, light and dark`, async ({
        browser,
      }) => {
        test.setTimeout(300_000);
        await holdAndWalkPlayer(browser, person, LAPTOP_VARIANTS);
      });
    }

    if (person.starterFinish) {
      test(`${person.key}: the starter’s last finish and Today that day on a phone, in four sizes, light and dark`, async ({
        browser,
      }) => {
        test.setTimeout(600_000);
        await starterFinish(browser, person, PHONE_VARIANTS);
      });

      test(`${person.key}: the starter’s last finish and Today that day on a laptop, light and dark`, async ({
        browser,
      }) => {
        test.setTimeout(300_000);
        await starterFinish(browser, person, LAPTOP_VARIANTS);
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
          // The answer's words are read on their way to the page: once Check your email is drawn the browser may no
          // longer hold them (a loaded machine lost that race, CX46c).
          let words = '';
          await page.route('**/api/auth/register/trainee', async (route) => {
            const response = await route.fetch();
            words = await response.text();
            await route.fulfill({ response });
          });
          const [answer] = await Promise.all([
            page.waitForResponse(
              (response) =>
                response.url().endsWith('/api/auth/register/trainee') &&
                response.request().method() === 'POST',
              { timeout: 30_000 },
            ),
            page.getByRole('button', { name: 'Email me the link', exact: true }).click(),
          ]);
          await page.unroute('**/api/auth/register/trainee');
          expect(answer.status(), words).toBe(202);
          link ||=
            (JSON.parse(words) as { developmentConfirmationUrl: string | null })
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
  /** Waits for the screen's late parts and checks, softly, what it says on the demo's day (CX48c). */
  readonly day?: (page: Page) => Promise<void>;
  /** A sheet opened on the screen once it is swept, swept as a page and closed with nothing saved (CX46c). */
  readonly opened?: Opened;
}

/** A trainee's page as the house's staff open it, found by the first name: Fadi's, Tony's and Marwan's. */
function traineePage(firstName: string): (page: Page) => Promise<string> {
  return async (page) => {
    const tenantId = await houseTenantId(page);
    const clients = await api<{ id: string; displayName?: string; name?: string }[]>(
      page,
      'GET',
      '/api/clients',
      { tenantId },
    );
    expect(clients.status, JSON.stringify(clients.body)).toBe(200);
    const trainee = clients.body.find((client) =>
      new RegExp(`\\b${firstName}\\b`).test(
        client.displayName ?? client.name ?? JSON.stringify(client),
      ),
    );
    expect(trainee, `${firstName} among the house’s clients`).toBeDefined();
    return `/clients/${trainee!.id}`;
  };
}

/** The staff's Programs, once its trainees' section and Strength Base 1's row are drawn (CX20b9). */
const listingRow = (page: Page) =>
  page
    .locator('app-house-listings .row')
    .filter({ has: page.getByRole('heading', { level: 3, name: PROGRAM, exact: true }) });

const STAFF_PROGRAMS: StaffScreen = {
  key: 'programs',
  path: '/training/programs',
  ready: (page) => page.getByRole('heading', { name: 'Programs trainees can start' }),
};

/** Strength Base 1's offer sheet ("Edit for trainees", CX20b9), closed with "Not now" and nothing typed. */
const OFFER_SHEET: Opened = {
  key: 'offer-sheet',
  open: async (page) => {
    await listingRow(page)
      .getByRole('button', { name: `Edit for trainees, ${PROGRAM}`, exact: true })
      .click();
    await expect(page.getByRole('dialog', { name: 'Edit for trainees' })).toBeVisible();
    await page.waitForTimeout(400);
  },
  close: async (page) => {
    const sheet = page.getByRole('dialog', { name: 'Edit for trainees' });
    await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(sheet).toHaveCount(0);
  },
};

/**
 * Plank's editor in the staff's Exercises (CX36a2): "How a trainee logs it" reads "Seconds (a hold)"; closed with "Not
 * now" and nothing typed.
 */
const PLANK_EDITOR: Opened = {
  key: 'plank-editor',
  open: async (page) => {
    await page.locator('input[name="exercise-search"]').fill('Plank');
    // The search's answer redraws the list (250 ms after typing): a menu opened before it closes with its card.
    await expect(page.locator('main p.lede[role="status"]')).toHaveText(/match/, {
      timeout: 15_000,
    });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
    const more = page.getByRole('button', { name: 'More for Plank', exact: true }).first();
    await expect(more).toBeVisible({ timeout: 15_000 });
    await more.click();
    const edit = page.locator('.tb-menu-pane .item').filter({ hasText: /^Edit/ });
    await expect(edit).toBeVisible({ timeout: 10_000 });
    await edit.click();
    const editor = page.getByRole('dialog', { name: 'Edit Plank' });
    await expect(editor).toBeVisible();
    await expect
      .soft(kitSelect(editor, 'How a trainee logs it').locator('.value'), 'Plank is a hold')
      .toHaveText('Seconds (a hold)');
    await page.waitForTimeout(400);
  },
  close: async (page) => {
    const editor = page.getByRole('dialog', { name: 'Edit Plank' });
    await editor.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(editor).toHaveCount(0);
  },
};

/**
 * Layal's lift history on Plank, as the coach the house named for Layal reads it (the lead's call L441): the holds
 * written in seconds (CX36b2). Closed with its close button.
 */
const LAYAL_HOLDS: Opened = {
  key: 'lift-history-plank',
  open: async (page) => {
    await page.locator('[data-other]').click();
    const sheet = page.getByRole('dialog', { name: /^How Layal has done on/ });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('Another exercise').fill('Plank');
    const plank = sheet
      .locator('label.choice')
      .filter({ has: page.locator('.choice-text', { hasText: /^Plank$/ }) })
      .first();
    // The chooser shows the search's first eight in the library's order of names: on the trainer partner's library
    // Plank is the tenth of nineteen, so a coach cannot choose it there (listed in section 3, CX48c).
    await expect
      .soft(
        plank,
        'Plank among the chooser’s eight matches (on the partner’s library it is the tenth: section 3, CX48c)',
      )
      .toBeVisible({ timeout: 15_000 });
    if (!(await plank.isVisible())) return;
    await plank.click();
    const rows = sheet.locator('[data-performance] .set');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    await expect
      .soft(sheet.locator('[data-performance]').first(), `Layal’s holds in seconds ${why}`)
      .toContainText(/\d+ s|\d+ min/);
    await page.waitForTimeout(400);
  },
  close: async (page) => {
    const sheet = page.getByRole('dialog', { name: /^How Layal has done on/ });
    // The sheet's own Close at its foot (the header's × shares the name).
    await sheet.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(sheet).toHaveCount(0);
  },
};

/**
 * A price option's sheet on Atlas's Plans you sell ("Change price"), its title's words whole (CX47c1); closed with "Not
 * now" and nothing typed.
 */
const CHANGE_PRICE: Opened = {
  key: 'change-price-sheet',
  open: async (page) => {
    // The first price option on sale: its menu, "More for {length} at {price}".
    await page
      .getByRole('button', { name: /^More for .+ at / })
      .first()
      .click();
    await page.getByRole('button', { name: 'Change price', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Change price' });
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(400);
    expect
      .soft(await brokenWords(sheet.locator('.tb-modal__title')), 'the sheet’s title is whole')
      .toEqual([]);
  },
  close: async (page) => {
    const sheet = page.getByRole('dialog', { name: 'Change price' });
    await sheet.getByRole('button', { name: 'Not now', exact: true }).click();
    await expect(sheet).toHaveCount(0);
  },
};

/** Layal's page as the house's staff open it (CX48a's Layal). */
const LAYAL_PAGE = traineePage('Layal');

/** A coach's phone at 360 px with 200% text, light and dark: where a sheet's title once broke (CX47c1). */
const STAFF_BIGGER = VARIANTS.filter((variant) => variant.name.startsWith('360-200-'));

const STAFF: readonly {
  key: string;
  email: string;
  screens: readonly StaffScreen[];
  /** The variants the screens are swept in: the staff's 390 and 1440 unless given. */
  variants?: readonly Variant[];
}[] = [
  {
    key: 'owner-nadim',
    email: ACCOUNTS.houseOwner,
    screens: [
      { key: 'today', path: '/', ready: (page) => page.locator('#needs-heading') },
      { key: 'clients', path: '/clients', ready: heading('Clients') },
      { key: 'trainee', path: traineePage('Fadi'), ready: (page) => page.locator('main h1') },
      { key: 'trainee-tony', path: traineePage('Tony'), ready: (page) => page.locator('main h1') },
      {
        key: 'trainee-marwan',
        path: traineePage('Marwan'),
        ready: (page) => page.locator('main h1'),
      },
      { key: 'this-month', path: '/month', ready: heading('This month') },
      { key: 'first-weeks', path: '/month/first-weeks', ready: heading('First weeks') },
      { ...STAFF_PROGRAMS, opened: OFFER_SHEET },
      {
        key: 'plans-you-sell',
        path: '/products',
        ready: (page) => page.getByRole('heading', { name: 'Plans you sell', exact: true }),
      },
      {
        key: 'exercises',
        path: '/training/exercises',
        ready: (page) => page.getByRole('heading', { name: 'Exercises', exact: true }),
        opened: PLANK_EDITOR,
      },
      // Layal's training is the house's coach's to read (N9d1a): the page says who reads it (the lead's call L441).
      {
        key: 'trainee-layal',
        path: LAYAL_PAGE,
        ready: (page) => page.locator('main h1'),
        day: async (page) => {
          await expect(page.locator('app-skeleton')).toHaveCount(0, { timeout: 30_000 });
          await expect
            .soft(page.locator('section.why h2'), `Layal trains on their own ${why}`)
            .toHaveText('Layal trains on their own');
        },
      },
    ],
  },
  {
    key: 'coach-joelle',
    email: ACCOUNTS.houseCoach,
    screens: [
      { key: 'today', path: '/', ready: (page) => page.locator('#coach-today-heading') },
      { key: 'clients', path: '/clients', ready: heading('Clients') },
      STAFF_PROGRAMS,
      {
        key: 'trainee-layal-training',
        path: async (page) => `${await LAYAL_PAGE(page)}/training`,
        ready: (page) => page.getByRole('heading', { name: 'Strength history', exact: true }),
        opened: LAYAL_HOLDS,
      },
    ],
  },
  // Atlas's Owner, read only: Plans you sell's price options, a coach's screen CX47c1 changed.
  {
    key: 'atlas-owner-karim',
    email: ACCOUNTS.owner,
    screens: [
      {
        key: 'plans-you-sell',
        path: '/products',
        ready: (page) => page.getByRole('heading', { name: 'Plans you sell', exact: true }),
        opened: CHANGE_PRICE,
      },
    ],
    variants: [...STAFF_BIGGER, ...STAFF_VARIANTS],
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
    for (const variant of staff.variants ?? STAFF_VARIANTS) {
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
            await screen.day?.(page);
            await sweepPage(page, `${staff.key}/${screen.key}/${variant.name}`, { variant });
            if (screen.opened) {
              await screen.opened.open(page);
              await sweepPage(page, `${staff.key}/${screen.opened.key}/${variant.name}`, {
                variant,
              });
              await screen.opened.close?.(page);
            }
          }
        } finally {
          await context.close();
        }
      });
    }
  }
});
