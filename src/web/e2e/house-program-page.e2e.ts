import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type { HouseProgramPageView } from '../src/app/core/api/generated';
import type { HousePlansView } from '../src/app/core/api/generated';
import {
  BASE_1_LISTING,
  HOUSE_TODAY,
  houseProgram,
  houseProgramPageView,
  housePlansView,
  houseSessionView,
  housePrograms,
  pageWeekOne,
  powerbuilding,
  proPass,
  proPlusAsk,
  proPlusOffer,
  ranBeforeProgram,
  runningBlock,
  SQUAT_DEMO_ID,
  SQUAT_ID,
  STARTER_LISTING,
  startedView,
  starterProgram,
  starterView,
  typedMaxView,
} from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { historyPage, programView } from '../src/testing/training-program-fixtures';
import { personFacing } from './axe-target-size';
import { demoHandlers, pictureGrant } from './demo-clip-support';
import { houseWorkspace, keepHealthCheck } from './health-check';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * A program's page (trainee fix plan CX20b7 and CX20b8, TRN-046) in a real browser: a self-directed trainee of the house
 * reads Strength Base 1 before starting or paying. The hero names it, "by Joelle" and its promise; "Who it's for" stands
 * always; the bar places week 1 as a start today would; "Week 1, in full" explains the sets once and opens every day,
 * each move's name opening its demo and "How to do it" its steps; the later weeks are one sentence; the house's words
 * stand under "From Joelle"; and six questions are closed folds. Free, Pro and Max read the same body; after it, their
 * plan's block (Pro's price on Free, "Pro until" under Pro, Max's line), and on Free and Pro the foot: one bar, held
 * above the dock while the window is at least 40 root ems high, with at most one filled control ("Get Pro to start" and
 * "Try Day A free" on Free, "Start this program" under Pro, which opens the start sheet). Its closed page, a program not
 * offered and a reader the programs are not open to say so. No check reads today's date: every day is the read's, and
 * the far-zone project runs these in Kiritimati.
 */

type Handler = (route: Route) => Promise<void> | void;
type Person = 'Free' | 'Pro' | 'Max';

const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
const TRAINEE = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000cc',
  displayName: 'Nour Khalil',
};
const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary', 'Sessions'];
const MAX_FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging'];
const JOELLE = { firstName: 'Joelle', lineOne: 'Coach since 2012', lineTwo: null };
const WORDS = 'Squat and row twice a week, adding a little each week.';
const TRY_SESSION = '00000000-0000-4000-8000-000000005001';
const TRY_WORKOUT = '00000000-0000-4000-8000-00000000fa01';
const MAX_WORDS = 'You’re on Max, so your coach picks your program and puts it on Training.';

/** Strength Base 1's page as each person reads it: the same body, their plan beside it. */
function pageFor(person: Person, overrides: Partial<HouseProgramPageView> = {}) {
  const base: Partial<HouseProgramPageView> =
    person === 'Pro'
      ? {
          pass: proPass(),
          program: houseProgram({
            weeks: 4,
            canStart: true,
            refusal: null,
            lastStartDay: '2026-11-27',
          }),
        }
      : person === 'Max'
        ? // A coach's program runs on Max, started from no listing.
          {
            program: houseProgram({ weeks: 4 }),
            running: runningBlock({ name: 'Joelle’s block', listingId: null }),
          }
        : // Pro for 4 weeks leaves it 8 days to start (CX20b4's days, said before paying).
          {
            program: houseProgram({ weeks: 4, startDays: 8 }),
            startDaysOfferId: proPlusOffer().offerId,
          };
  return houseProgramPageView({ ...base, ...overrides });
}

interface Options {
  readonly person?: Person;
  /** The page's read; 404 when told. */
  readonly page?: HouseProgramPageView | 404;
  /** The shelf's read; 404 when told. */
  readonly shelf?: 404;
  readonly coach?: boolean;
  /** What TB Gym sells and the trainee's asks (default: Pro for 4 weeks, asks open). */
  readonly plans?: HousePlansView;
  /** Max's coach read answers 404: TB Gym will give them a new coach. */
  readonly waitingForCoach?: boolean;
}

/** What the page sent: the starts and the maxes typed in its start sheet. */
interface Scene {
  readonly starts: unknown[];
  readonly maxes: unknown[];
}

async function openPage(
  page: Page,
  width: number,
  height: number,
  options: Options = {},
  address = `/training/house-programs/${BASE_1_LISTING}`,
): Promise<Scene> {
  await page.setViewportSize({ width, height });
  const person = options.person ?? 'Free';
  const scene: Scene = { starts: [], maxes: [] };
  const handlers: Record<string, Handler> = {
    'GET /api/client-access/me': (route) =>
      json(
        route,
        200,
        FEATURES.map((feature) => {
          const granted =
            person === 'Max' ? MAX_FEATURES.includes(feature) : feature === 'Training';
          return { feature, isAllowed: granted, reason: granted ? 'Granted' : 'NoEntitlement' };
        }),
      ),
    'GET /api/client-profile/me': (route) =>
      json(
        route,
        200,
        finishedProfile({ selfDirected: true, coachedByTheHouse: person === 'Max' }),
      ),
    'GET /api/client-profile/me/coach': (route) =>
      options.waitingForCoach
        ? json(route, 404, { title: 'Not Found', status: 404 })
        : json(route, 200, { name: 'Joelle Haddad', foundingCoach: false, lines: [] }),
    'GET /api/training/me/house-programs': (route) =>
      options.shelf === 404
        ? json(route, 404, { title: 'Not Found', status: 404 })
        : json(route, 200, housePrograms(person === 'Pro' ? { pass: proPass() } : {})),
    [`GET /api/training/me/house-programs/${BASE_1_LISTING}`]: (route) =>
      options.page === 404
        ? json(route, 404, { title: 'Not Found', status: 404 })
        : json(route, 200, options.page ?? pageFor(person)),
    [`GET /api/training/me/house-programs/${STARTER_LISTING}`]: (route) =>
      json(
        route,
        200,
        houseProgramPageView({
          program: starterProgram(),
          weekOne: [...pageWeekOne(), { ...pageWeekOne()[0], sessionId: 'day-c', name: 'Day C' }],
          laterWeeks: 'SameLifts',
          tryDay: null,
        }),
      ),
    'GET /api/house/coach': (route) =>
      options.coach === false ? route.fulfill({ status: 204 }) : json(route, 200, JOELLE),
    'GET /api/house-plans/me': (route) => json(route, 200, options.plans ?? housePlansView()),
    'GET /api/training/me/starter': (route) => json(route, 200, starterView()),
    // "Start this program" (CX20b8): the start sheet's max, then the start, then Training.
    'POST /api/strength/me/maxes': (route) => {
      const body = route.request().postDataJSON() as { value: number };
      scene.maxes.push(body);
      return json(route, 200, typedMaxView({ value: body.value }));
    },
    [`POST /api/training/me/house-programs/${BASE_1_LISTING}/start`]: (route) => {
      scene.starts.push(route.request().postDataJSON());
      return json(route, 200, startedView());
    },
    'GET /api/training/me/program': (route) => json(route, 200, programView()),
    'GET /api/training/me/history': (route) => json(route, 200, historyPage()),
    'GET /api/training/me/upcoming': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: HOUSE_TODAY,
        timeZoneId: 'Asia/Beirut',
        hasAssignedProgram: true,
        hasVisibleSessions: true,
        searchThrough: '2027-01-14',
        nextSession: null,
        unfinishedWorkouts: [],
        nextSkip: null,
        todayCoverage: null,
      }),
    // "Try Day A free" opens the page before that session, a try of Strength Base 1 (CX20b8).
    [`GET /api/training/me/house-sessions/${TRY_SESSION}`]: (route) =>
      json(
        route,
        200,
        houseSessionView({
          sessionId: TRY_SESSION,
          name: 'Day A',
          kind: 'Try',
          listingId: BASE_1_LISTING,
          programName: 'Strength Base 1',
        }),
      ),
    ...houseWorkspace(HOUSE_TODAY),
    ...demoHandlers(Buffer.alloc(0), [pictureGrant(SQUAT_DEMO_ID)]),
  };
  // This phone answered the health self-check today (CX15): Start goes straight on.
  await keepHealthCheck(page, TRAINEE.id, HOUSE_TODAY);
  await mockSession(page, { memberships: [HOUSE], user: TRAINEE, extra: handlers });
  await page.goto(address);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await waitForFonts(page);
  return scene;
}

async function expectNoAxeViolations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

/**
 * No two lines of words cross anywhere on the page (CX06a's check), line by line. Read at the page's end, where a held
 * foot stands in its own place: above that, the page scrolls under it by design (its ground is opaque).
 */
async function expectNoOverlappingWords(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const crossings = await page.evaluate(() => {
    const root = document.querySelector('app-house-program-page')!;
    const boxes = [
      ...root.querySelectorAll<HTMLElement>(
        'a, button, h1, h2, h3, h4, p, li, summary, .caption, app-week-bar .letter, app-week-bar .session',
      ),
    ]
      .filter((element) => !element.closest('.tb-visually-hidden'))
      .filter((element) => element.getClientRects().length > 0 && element.textContent?.trim())
      .map((element) => ({ element, lines: [...element.getClientRects()] }));
    const found: string[] = [];
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
        const crosses = a.lines.some((one) =>
          b.lines.some(
            (two) =>
              Math.min(one.right, two.right) - Math.max(one.left, two.left) > 1 &&
              Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 1,
          ),
        );
        if (crosses) {
          found.push(`${a.element.textContent?.trim()} / ${b.element.textContent?.trim()}`);
        }
      }
    }
    return found;
  });
  expect(crossings).toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/**
 * The foot's place (L238): held, it stands on the dock (or the window's foot) at the top of the page and the page
 * scrolls under it; else it flows at the page's end. Either way, at the page's end it stands after the last fold, so
 * nothing hides behind it, and its controls are the page's last by keyboard.
 */
async function expectFootPlace(page: Page, held: boolean, lastByKeyboard = true): Promise<void> {
  const foot = page.locator('[data-program-foot]');
  expect(await foot.evaluate((element) => getComputedStyle(element).position)).toBe(
    held ? 'sticky' : 'static',
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  const box = (await foot.boundingBox())!;
  const height = page.viewportSize()!.height;
  if (held) {
    // The dock's host is its opaque ground (CX09), taller than its bar: the foot stands on it.
    const dock = await page.locator('app-client-tabs').boundingBox();
    const floor = dock && dock.y > box.y ? dock.y : height;
    expect(Math.abs(box.y + box.height - floor)).toBeLessThanOrEqual(1);
    // Opaque: the page's own ground, so what scrolls under it does not show through.
    expect(await foot.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toMatch(
      /rgba\(0, 0, 0, 0\)|transparent/,
    );
  } else {
    expect(box.y).toBeGreaterThan(height);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = (await page.locator('[data-questions] summary').last().boundingBox())!;
  const end = (await foot.boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(end.y + 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (!lastByKeyboard) return;
  const lastControl = await page.evaluate(() => {
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'app-house-program-page :is(a[href], button:not([disabled]), summary)',
      ),
    ].filter((element) => element.getClientRects().length > 0);
    return controls.at(-1)?.closest('[data-program-foot]') !== null;
  });
  expect(lastControl).toBe(true);
}

/** The block after the questions and the foot, as each person's plan gives them (CX20b8). */
async function expectPlanAndFoot(page: Page, person: Person): Promise<void> {
  const root = page.locator('app-house-program-page');
  const block = root.locator('[data-plan-block]');
  const foot = root.locator('[data-program-foot]');
  if (person === 'Free') {
    await expect(block.locator('h2')).toHaveText('Pro');
    await expect(block.locator('[data-plan-adds]')).toHaveText(
      'Adds to Free: TB Gym’s programs, one at a time.',
    );
    await expect(block.locator('[data-plan-price]')).toHaveText('With Pro · USD 47.50 for 4 weeks');
    await expect(block.locator('[data-plan-days]')).toHaveText(
      'With Pro for 4 weeks you have 8 days to start it.',
    );
    // No seller is named (L230): the block says the plan, never who takes the money.
    await expect(block).not.toContainText('+961');
    const getPro = foot.locator('[data-get-pro-start]');
    await expect(getPro).toHaveText('Get Pro to start');
    await expect(getPro).toHaveAttribute('href', '/plan');
    await expect(getPro).toHaveAccessibleName('Get Pro to start Strength Base 1');
    await expect(getPro).toHaveClass(/tb-button--filled/);
    const tryDay = foot.locator('[data-try-day]');
    await expect(tryDay).toHaveText('Try Day A free');
    await expect(tryDay).toHaveAccessibleName('Try Day A free, Strength Base 1');
    await expect(tryDay).toHaveAttribute('href', `/training/house-sessions/${TRY_SESSION}`);
    await expect(tryDay).toHaveClass(/tb-button--outlined/);
  } else if (person === 'Pro') {
    await expect(block.locator('h2')).toHaveText('Pro until Fri 11 Dec');
    await expect(block.locator('[data-plan-start-by]')).toHaveText(
      'Start by Fri 27 Nov. It has to end before your plan does.',
    );
    const start = foot.locator('[data-start-program]');
    await expect(start).toHaveText('Start this program');
    await expect(start).toHaveClass(/tb-button--filled/);
    await expect(root.locator('[data-try-day]')).toHaveCount(0);
  } else {
    await expect(block).toHaveText(MAX_WORDS);
    await expect(foot).toHaveCount(0);
    await expect(root).not.toContainText('With Pro');
  }
  // One filled control a page, the foot's; none on Max.
  await expect(root.locator('.tb-button--filled')).toHaveCount(person === 'Max' ? 0 : 1);
}

/**
 * Every link, button and summary of the page whose box meets the dock's host and shows there (CX09's check): a point of
 * the meeting (a 3 × 3 grid) that finds the page rather than the dock's ground.
 */
function shownBesideTheDock(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('app-client-tabs');
    if (!host) return [];
    const ground = host.getBoundingClientRect();
    const shown: string[] = [];
    const controls = document.querySelectorAll<HTMLElement>(
      'main :is(a[href], button, summary, [tabindex="0"])',
    );
    for (const control of controls) {
      for (const rect of control.getClientRects()) {
        const top = Math.max(rect.top, ground.top, 0);
        const bottom = Math.min(rect.bottom, ground.bottom, innerHeight);
        const left = Math.max(rect.left, ground.left, 0);
        const right = Math.min(rect.right, ground.right, innerWidth);
        if (bottom - top < 1 || right - left < 1) continue;
        const misses = [0.1, 0.5, 0.9].flatMap((down) =>
          [0.1, 0.5, 0.9].filter((across) => {
            const found = document.elementFromPoint(
              left + (right - left) * across,
              top + (bottom - top) * down,
            );
            // A point in the window's last fraction of a pixel finds nothing at all: nothing shows there.
            return found !== null && !host.contains(found);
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

/** At first paint, a third and two thirds of the way down, and at the page's end: nothing shows beside the dock. */
async function expectNothingBesideTheDock(page: Page): Promise<void> {
  for (const share of [0, 1 / 3, 2 / 3, 1]) {
    await page.evaluate((share) => {
      const room = document.documentElement.scrollHeight - innerHeight;
      window.scrollTo(0, Math.round(room * share));
    }, share);
    expect
      .soft(await shownBesideTheDock(page), `scrolled ${Math.round(share * 100)} %`)
      .toEqual([]);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

const LOOKS = [
  { name: '390', width: 390, height: 844, dark: false, text: 100 },
  { name: '390-dark', width: 390, height: 844, dark: true, text: 100 },
  { name: '360-dark-200', width: 360, height: 800, dark: true, text: 200 },
  { name: '1440', width: 1440, height: 900, dark: false, text: 100 },
] as const;

for (const person of ['Free', 'Pro', 'Max'] as const) {
  for (const look of LOOKS) {
    test(`on ${person} at ${look.name}, the page reads Strength Base 1 in full, then its plan’s block and its foot`, async ({
      page,
    }) => {
      if (look.dark) await page.emulateMedia({ colorScheme: 'dark' });
      await openPage(page, look.width, look.height, { person });
      if (look.text !== 100) {
        await page.evaluate((text) => {
          document.documentElement.style.fontSize = `${text}%`;
        }, look.text);
      }

      const root = page.locator('app-house-program-page');
      await expect(root.locator('[data-back]')).toHaveText('Programs');
      const hero = root.locator('[data-hero]');
      await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Strength Base 1');
      await expect(hero.getByRole('heading', { level: 1 })).toBeFocused();
      await expect(hero.locator('[data-by-coach]')).toHaveText('by Joelle');
      await expect(root.locator('[data-who] h2')).toHaveText('Who it’s for');
      await expect(root.locator('[data-suits]')).toHaveText('New to the barbell, two days a week.');
      await expect(root.locator('[data-facts]')).toHaveText('4 weeks · 2 days a week');
      await expect(root.locator('[data-needs]')).toHaveText('What you need: a barbell');
      // Started today, week 1 falls on Sat 14 and Tue 17 Nov; the bar's week starts on Monday.
      const bar = root.locator('[data-week-bar]');
      await expect(bar.locator('app-week-bar .session')).toHaveText(['', 'B', '', '', '', 'A', '']);
      await expect(bar.locator('[data-week-caption]')).toHaveText('Its days if you start today.');
      await expect(root.locator('[data-sets-explained]')).toHaveText(
        '3 × 5: lift it 5 times, rest, then do that twice more.',
      );
      await expect(root.locator('[data-program-day] h3')).toHaveText(['Day A', 'Day B']);
      await expect(root.locator('[data-later-weeks]')).toHaveText(
        /Weeks 2 to 4\s*The same lifts, a little heavier each week\./,
      );
      await expect(root.locator('[data-from-coach] h2')).toHaveText('From Joelle');
      await expect(root.locator('[data-from-coach] p')).toHaveText(WORDS);
      await expect(root.locator('[data-questions] summary')).toHaveCount(6);
      await expectPlanAndFoot(page, person);
      // At 360 px with 200% text the window is under 40 root ems high: the foot flows at the page's end.
      if (person !== 'Max') await expectFootPlace(page, look.text === 100);

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNothingBesideTheDock(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx20b8-page-${person.toLowerCase()}-${look.name}.png`),
        fullPage: true,
      });
      // The window as the trainee sees it first: the foot held above the dock, or not yet in sight.
      await page.screenshot({
        path: test.info().outputPath(`cx20b8-page-${person.toLowerCase()}-${look.name}-window.png`),
      });

      if (look.text === 200) {
        // The hero's name wraps whole words. The bar's seven letters cannot share one row here (seven 2.5rem
        // letters at 200% text are wider than the screen), so the kit wraps them as on the first run: two rows at
        // most, every letter inside the bar's own box.
        const letters = await bar
          .locator('app-week-bar .letter')
          .evaluateAll((all) => all.map((letter) => letter.getBoundingClientRect()));
        expect(new Set(letters.map((letter) => letter.top)).size).toBeLessThanOrEqual(2);
        const barBox = (await bar.locator('app-week-bar').boundingBox())!;
        for (const letter of letters) {
          expect(letter.left).toBeGreaterThanOrEqual(barBox.x - 1);
          expect(letter.right).toBeLessThanOrEqual(barBox.x + barBox.width + 1);
        }
        const brokenWord = await hero.locator('h1').evaluate((heading) => {
          const range = document.createRange();
          const text = heading.querySelector('bdi')!.firstChild!;
          const words = (text.textContent ?? '').split(' ');
          let at = 0;
          return words.some((word) => {
            range.setStart(text, at);
            range.setEnd(text, at + word.length);
            at += word.length + 1;
            return range.getClientRects().length > 1;
          });
        });
        expect(brokenWord).toBe(false);
      }
    });
  }
}

test('at 390px the page of a program the reader runs shows no bar, its real days being on Training', async ({
  page,
}) => {
  await openPage(page, 390, 844, {
    person: 'Pro',
    page: pageFor('Pro', { running: runningBlock({ listingId: BASE_1_LISTING }) }),
  });

  await expect(page.locator('[data-week-one] h2')).toHaveText('Week 1, in full');
  await expect(page.locator('[data-week-bar]')).toHaveCount(0);
  // Its foot says so, with the way to Training (CX20b8).
  const foot = page.locator('[data-program-foot]');
  await expect(foot.locator('[data-foot-running]')).toHaveText(
    'Strength Base 1 runs until Fri 27 Nov.',
  );
  await expect(foot.locator('[data-open-training]')).toHaveAttribute('href', '/training/program');
});

test('at 390px with no coach named, the words stand under “About this program” and no “by” line', async ({
  page,
}) => {
  await openPage(page, 390, 844, { coach: false });

  await expect(page.locator('[data-by-coach]')).toHaveCount(0);
  await expect(page.locator('[data-from-coach] h2')).toHaveText('About this program');
  await expectNoAxeViolations(page);
});

test('at 390px a start-here program reads “Free” on its hero, from “See the week” on the shelf', async ({
  page,
}) => {
  await openPage(page, 390, 844, {}, '/training/house-programs');
  await page.getByRole('link', { name: 'See the week, Full Body Starter', exact: true }).click();

  await expect(page).toHaveURL(`/training/house-programs/${STARTER_LISTING}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Full Body Starter');
  await expect(page.locator('[data-free]')).toHaveText('Free');
  await expect(page.locator('[data-program-day] h3')).toHaveText(['Day A', 'Day B', 'Day C']);
  await expect(page.locator('[data-later-weeks]')).toHaveText(/Weeks 2 to 3\s*The same lifts\./);
  await page.locator('[data-question="miss"] summary').click();
  await expect(page.locator('[data-question="miss"]')).toContainText(
    'A session you miss stays on Today, and you can move it to another day.',
  );
  // No price block; its foot leads to its card on Programs, which holds its follow (CX20b8, L235).
  await expect(page.locator('[data-plan-block]')).toHaveCount(0);
  const toCard = page.locator('[data-program-foot] [data-to-card]');
  await expect(toCard).toHaveText('Start it on Programs');
  await expect(toCard).toHaveAttribute(
    'href',
    `/training/house-programs#program-${STARTER_LISTING}`,
  );
  await expect(toCard).toHaveClass(/tb-button--filled/);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx20b8-page-starter-390.png'),
    fullPage: true,
  });

  await toCard.click();
  await expect(page).toHaveURL(`/training/house-programs#program-${STARTER_LISTING}`);
  const card = page.locator(`[data-program="${STARTER_LISTING}"]`);
  await expect(card).toBeInViewport();
  await expect(card.getByRole('button', { name: 'Start Full Body Starter today' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('cx20b8-page-starter-to-card-390.png') });
});

test('by keyboard from the shelf’s link: a demo, “How to do it”, a fold, and back with the browser’s Back', async ({
  page,
}) => {
  await openPage(page, 390, 844, {}, '/training/house-programs');
  const link = page.getByRole('link', { name: 'See week 1, Strength Base 1', exact: true });
  await link.focus();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/training/house-programs/${BASE_1_LISTING}`);
  const heading = page.getByRole('heading', { level: 1, name: 'Strength Base 1' });
  await expect(heading).toBeFocused();
  // The way back stands first, before the heading.
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('[data-back]')).toBeFocused();
  // Nothing in the head, the facts or the still bar takes a Tab: the next stop is the squat's name.
  await page.keyboard.press('Tab');
  // The squat's name opens its demo.
  const demo = page.locator('[data-program-day]').first().locator('h4 button').first();
  await expect(demo).toBeFocused();
  await expect(demo).toHaveText('Back squat');
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: /Back squat/ });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(demo).toBeFocused();
  await page.keyboard.press('Tab');
  const how = page
    .locator('[data-program-day]')
    .first()
    .locator('summary', { hasText: 'How to do it' });
  await expect(how).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-program-day]').first().locator('.how-text')).toHaveText(
    /Bar on your upper back\./,
  );
  // On to the first fold.
  const miss = page.locator('[data-question="miss"] summary');
  for (let step = 0; step < 12; step++) {
    if (await miss.evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(miss).toBeFocused();
  expect(await miss.evaluate((element) => getComputedStyle(element).outlineStyle !== 'none')).toBe(
    true,
  );
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-question="miss"]')).toContainText(
    'Nothing locks. A session you missed stays on Training with “Do it now” until the program’s last day.',
  );
  const dock = await page.locator('app-client-tabs nav.client-tabs').boundingBox();
  const box = (await miss.boundingBox())!;
  if (dock) expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
  await page.screenshot({ path: test.info().outputPath('cx20b7-page-keyboard-390.png') });

  await page.goBack();
  await expect(page).toHaveURL('/training/house-programs');
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
});

/** The other feet (CX20b8), each said in its own words, at 390 px and at 360 px with 200% text in dark. */
const FEET: readonly {
  readonly name: string;
  readonly options: Options;
  readonly check: (foot: Locator) => Promise<void>;
  /** False when the foot holds words alone: nothing to reach by keyboard. */
  readonly controls?: boolean;
}[] = [
  {
    name: 'free-paying-soon',
    options: { plans: housePlansView({ asksOpen: false }) },
    check: async (foot) => {
      await expect(foot.locator('[data-paying-soon]')).toHaveText('Paying opens soon');
      await expect(foot.locator('[data-get-pro-start]')).toHaveCount(0);
      // Nothing else to press, so the try is the filled one (L232).
      await expect(foot.locator('[data-try-day]')).toHaveClass(/tb-button--filled/);
    },
  },
  {
    name: 'free-asked',
    options: { plans: housePlansView({ asks: [proPlusAsk()] }) },
    check: async (foot) => {
      await expect(foot.locator('[data-asked]')).toHaveText(
        'You asked for Pro. Membership shows where it stands.',
      );
      await expect(foot.locator('[data-my-plan]')).toHaveAttribute('href', '/plan');
      await expect(foot.locator('[data-get-pro-start]')).toHaveCount(0);
      await expect(foot.locator('[data-try-day]')).toHaveClass(/tb-button--outlined/);
    },
  },
  {
    name: 'free-try-started',
    options: {
      page: pageFor('Free', {
        tryDay: {
          sessionId: TRY_SESSION,
          name: 'Day A',
          triedOn: '2026-11-13',
          workout: {
            workoutExecutionId: TRY_WORKOUT,
            status: 'InProgress',
            startedOn: '2026-11-13',
          },
        },
      }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-try-line]')).toHaveText('You started Day A on Fri 13 Nov.');
      const carryOn = foot.locator('[data-try-carry-on]');
      await expect(carryOn).toHaveText('Carry on');
      await expect(carryOn).toHaveAttribute('href', `/training/house-sessions/${TRY_SESSION}`);
      await expect(foot.locator('[data-try-day]')).toHaveCount(0);
    },
  },
  {
    name: 'free-try-done',
    options: {
      page: pageFor('Free', {
        tryDay: {
          sessionId: TRY_SESSION,
          name: 'Day A',
          triedOn: '2026-11-12',
          workout: {
            workoutExecutionId: TRY_WORKOUT,
            status: 'Completed',
            startedOn: '2026-11-12',
          },
        },
      }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-try-line]')).toHaveText('You tried Day A on Thu 12 Nov.');
      await expect(foot.locator('[data-open-workout]')).toHaveAttribute(
        'href',
        `/training/workouts/${TRY_WORKOUT}`,
      );
      await expect(foot.locator('[data-get-pro-start]')).toHaveText('Get Pro to start');
    },
  },
  {
    name: 'free-try-used',
    options: {
      page: pageFor('Free', {
        tryDay: { sessionId: TRY_SESSION, name: 'Day A', triedOn: '2026-11-12', workout: null },
      }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-try-line]')).toHaveText(
        'You tried Day A of Strength Base 1 already. The whole program comes with Pro.',
      );
      await expect(
        foot.locator('[data-try-day], [data-try-carry-on], [data-open-workout]'),
      ).toHaveCount(0);
    },
  },
  {
    name: 'free-left-open',
    options: {
      page: pageFor('Free', {
        running: runningBlock({
          listingId: BASE_1_LISTING,
          planEnded: true,
          planCancelled: true,
          openWorkoutSessionId: TRY_WORKOUT,
        }),
      }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-left-open]')).toHaveText(
        'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
      );
      await expect(foot.locator('[data-finish-workout]')).toHaveAttribute(
        'href',
        `/training/today?sessionId=${TRY_WORKOUT}`,
      );
    },
  },
  {
    name: 'pro-running',
    options: {
      person: 'Pro',
      page: pageFor('Pro', {
        running: runningBlock({ listingId: BASE_1_LISTING }),
        program: houseProgram({ weeks: 4, refusal: 'mesocycle_overlap' }),
      }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-foot-running]')).toHaveText(
        'Strength Base 1 runs until Fri 27 Nov.',
      );
      await expect(foot.locator('[data-open-training]')).toHaveClass(/tb-button--filled/);
    },
  },
  {
    name: 'pro-refused',
    controls: false,
    options: {
      person: 'Pro',
      page: pageFor('Pro', {
        program: powerbuilding({ refusal: 'house_program_does_not_fit', lastStartDay: null }),
      }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-foot-refusal]')).toHaveText(
        'This block runs 6 weeks, longer than your plan, so it can’t start under it.',
      );
      await expect(foot.locator('a, button')).toHaveCount(0);
    },
  },
  {
    // Run to its end before (CX22c, L289, L294): the day it ended above the foot's one action.
    name: 'pro-ran-before',
    options: {
      person: 'Pro',
      page: pageFor('Pro', { program: ranBeforeProgram({ weeks: 4 }) }),
    },
    check: async (foot) => {
      await expect(foot.locator('[data-ran-before]')).toHaveText('You finished it on Fri 23 Oct.');
      const start = foot.getByRole('button', { name: 'Run Strength Base 1 again, heavier' });
      await expect(start).toHaveText('Run it again, heavier');
      await expect(start).toHaveClass(/tb-button--filled/);
    },
  },
  {
    name: 'free-ran-before',
    options: {
      page: pageFor('Free', {
        program: ranBeforeProgram({
          weeks: 4,
          startDays: 8,
          canStart: false,
          refusal: 'house_program_needs_pass',
          lastStartDay: null,
        }),
      }),
    },
    check: async (foot) => {
      await expect(foot.locator(':scope > :first-child')).toHaveText(
        'You finished it on Fri 23 Oct.',
      );
      await expect(foot.locator('[data-start-program]')).toHaveCount(0);
      await expect(foot.locator('[data-get-pro-start]')).toBeVisible();
    },
  },
];

for (const foot of FEET) {
  for (const look of LOOKS.filter((item) => item.name === '390' || item.name === '360-dark-200')) {
    test(`at ${look.name} the foot of ${foot.name} says its own words (CX20b8)`, async ({
      page,
    }) => {
      if (look.dark) await page.emulateMedia({ colorScheme: 'dark' });
      await openPage(page, look.width, look.height, foot.options);
      if (look.text !== 100) {
        await page.evaluate((text) => {
          document.documentElement.style.fontSize = `${text}%`;
        }, look.text);
      }

      await foot.check(page.locator('[data-program-foot]'));
      await expect(page.locator('app-house-program-page .tb-button--filled')).toHaveCount(
        await page.locator('[data-program-foot] .tb-button--filled').count(),
      );
      expect(
        await page.locator('app-house-program-page .tb-button--filled').count(),
      ).toBeLessThanOrEqual(1);
      await expectFootPlace(page, look.text === 100, foot.controls !== false);
      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNothingBesideTheDock(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx20b8-foot-${foot.name}-${look.name}.png`),
      });
    });
  }
}

test('on Free at 390px by keyboard, the foot comes after the folds; “Try Day A free” opens Day A, whose way back is this page', async ({
  page,
}) => {
  await openPage(page, 390, 844);
  const lastFold = page.locator('[data-questions] summary').last();
  await lastFold.focus();
  await page.keyboard.press('Tab');
  const getPro = page.locator('[data-get-pro-start]');
  await expect(getPro).toBeFocused();
  // Held above the dock and wholly in sight.
  const dock = await page.locator('app-client-tabs nav.client-tabs').boundingBox();
  const box = (await getPro.boundingBox())!;
  if (dock) expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
  await page.keyboard.press('Tab');
  const tryDay = page.locator('[data-try-day]');
  await expect(tryDay).toBeFocused();
  expect(await tryDay.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
    'none',
  );
  await page.screenshot({ path: test.info().outputPath('cx20b8-page-free-keyboard-390.png') });
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/training/house-sessions/${TRY_SESSION}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
  const back = page.locator('[data-back]');
  await expect(back).toHaveText('Strength Base 1');
  await page.screenshot({ path: test.info().outputPath('cx20b8-try-session-390.png') });
  await back.click();
  await expect(page).toHaveURL(`/training/house-programs/${BASE_1_LISTING}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Strength Base 1' })).toBeVisible();
});

test('at 390px a control reached by keyboard above the held foot stops clear of it', async ({
  page,
}) => {
  await openPage(page, 390, 844);
  const foot = page.locator('[data-program-foot]');
  // Tab down the page from the way back: every stop above the foot is seen whole above it.
  await page.locator('[data-back]').focus();
  for (let step = 0; step < 30; step++) {
    await page.keyboard.press('Tab');
    const inFoot = await page.evaluate(
      () => document.activeElement?.closest('[data-program-foot]') !== null,
    );
    if (inFoot) break;
    // Two frames: the browser's own scroll, then the page's, clear of the foot.
    await page.evaluate(
      () =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
    );
    const under = await page.evaluate(() => {
      const active = document.activeElement as HTMLElement;
      const foot = document.querySelector('[data-program-foot]')!;
      return active.getBoundingClientRect().bottom - foot.getBoundingClientRect().top;
    });
    expect(under, `stop ${step + 1}`).toBeLessThanOrEqual(1);
  }
  await expect(foot.locator('[data-get-pro-start]')).toBeFocused();
});

test('under Pro at 390px by keyboard, “Start this program” opens the start sheet, which starts it and opens Training', async ({
  page,
}) => {
  const scene = await openPage(page, 390, 844, { person: 'Pro' });
  const start = page.locator('[data-start-program]');
  await page.locator('[data-questions] summary').last().focus();
  await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  await page.keyboard.press('Enter');

  const sheet = page.getByRole('dialog', { name: 'Start Strength Base 1' });
  await expect(sheet).toBeVisible();
  // The house's week starts on Monday: the sheet's days are the page's (CX20a5's weekStartsOn).
  await expect(sheet.locator('[data-days-line]')).toHaveText(
    'Its days if you start today: Sat and Tue',
  );
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx20b8-page-start-sheet-390.png') });
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(start).toBeFocused();
  expect(scene.starts).toEqual([]);

  await page.keyboard.press('Enter');
  await expect(sheet).toBeVisible();
  await sheet.getByLabel('Back squat', { exact: true }).fill('140');
  await sheet.getByRole('button', { name: 'Start today' }).click();
  await expect(page).toHaveURL(/\/training\/program$/);
  await expect(
    page.getByText('Strength Base 1 started. Its sessions are on Today and Training.'),
  ).toBeVisible();
  expect(scene.maxes).toEqual([expect.objectContaining({ exerciseId: SQUAT_ID, value: 140 })]);
  expect(scene.starts).toEqual([
    {
      templateVersionId: houseProgram().templateVersionId,
      idempotencyKey: expect.any(String),
    },
  ]);
});

test.describe('on Max waiting for a coach', () => {
  // The coach's read answers 404 while TB Gym finds a new coach (N9d1b): the browser logs its own line for it.
  test.use({
    allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/client-profile\/me\/coach/] },
  });

  test('at 390px the page says TB Gym will give them a new coach, and has no foot', async ({
    page,
  }) => {
    await openPage(page, 390, 844, { person: 'Max', waitingForCoach: true });

    await expect(page.locator('[data-plan-block="max"]')).toHaveText(
      'You’re on Max. TB Gym will give you a new coach, who picks your program.',
    );
    await expect(page.locator('[data-program-foot]')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b8-page-max-waiting-390.png'),
      fullPage: true,
    });
  });
});

test.describe('the page’s other states', () => {
  // A listing not offered and a reader the programs are not open to answer 404, as built (CX20a5): the browser
  // logs its own "Failed to load resource" line for the page's read and the shelf's.
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 404 .*\/api\/training\/me\/house-programs(\/[0-9a-f-]+)?$/],
    },
  });

  test('at 390px with Training closed, the reason alone in the trainee’s words', async ({
    page,
  }) => {
    await openPage(page, 390, 844, {
      page: houseProgramPageView({
        isAllowed: false,
        accessReason: 'Blocked',
        today: null,
        weekStartsOn: null,
        program: null,
        weekOne: [],
        laterWeeks: null,
        tryDay: null,
      }),
    });

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Training is closed for now');
    await expect(page.locator('[data-hero], [data-questions]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b7-page-closed-390.png') });
  });

  test('at 390px a program TB Gym doesn’t offer now leads back to Programs', async ({ page }) => {
    await openPage(page, 390, 844, { page: 404 });

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'TB Gym doesn’t offer this program now.',
    );
    const programs = page.locator('[data-not-offered]').getByRole('link', { name: 'Programs' });
    await expect(programs).toHaveAttribute('href', '/training/house-programs');
    await expect(page.locator('[data-back]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b7-page-not-offered-390.png') });
    await programs.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
  });

  test('at 390px a reader the programs are not open to reads the shelf’s own words', async ({
    page,
  }) => {
    await openPage(page, 390, 844, { page: 404, shelf: 404 });

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Programs aren’t open here');
    await expect(page.getByRole('link', { name: 'Back to Training' })).toHaveAttribute(
      'href',
      '/training/program',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b7-page-gone-390.png') });
  });
});

test('under Pro at 390px by keyboard, “Run it again, heavier” opens “Run Strength Base 1 again” with last time’s maxes (CX22c)', async ({
  page,
}) => {
  const scene = await openPage(page, 390, 844, {
    person: 'Pro',
    page: pageFor('Pro', { program: ranBeforeProgram({ weeks: 4 }) }),
  });
  const start = page.locator('[data-start-program]');
  await page.locator('[data-questions] summary').last().focus();
  await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('cx22c-page-foot-keyboard-390.png') });
  await page.keyboard.press('Enter');

  const sheet = page.getByRole('dialog', { name: 'Run Strength Base 1 again' });
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-last-run-words]')).toHaveText(
    'These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.',
  );
  await expect(sheet.getByLabel('Back squat', { exact: true })).toHaveValue('100');
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx22c-page-sheet-390.png') });
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(start).toBeFocused();
  expect(scene.starts).toEqual([]);
});
