import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type { HouseProgramPageView } from '../src/app/core/api/generated';
import {
  BASE_1_LISTING,
  HOUSE_TODAY,
  houseProgram,
  houseProgramPageView,
  housePlansView,
  housePrograms,
  pageWeekOne,
  proPass,
  runningBlock,
  SQUAT_DEMO_ID,
  STARTER_LISTING,
  starterProgram,
  starterView,
} from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { personFacing } from './axe-target-size';
import { demoHandlers, pictureGrant } from './demo-clip-support';
import { houseWorkspace } from './health-check';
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
 * A program's page (trainee fix plan CX20b7, TRN-046) in a real browser: a self-directed trainee of the house reads
 * Strength Base 1 before starting or paying. The hero names it, "by Joelle" and its promise; "Who it's for" stands
 * always; the bar places week 1 as a start today would; "Week 1, in full" explains the sets once and opens every day,
 * each move's name opening its demo and "How to do it" its steps; the later weeks are one sentence; the house's words
 * stand under "From Joelle"; and six questions are closed folds. Free, Pro and Max read the same page with nothing to
 * press but the way back, a demo and the folds. Its closed page, a program not offered and a reader the programs are not
 * open to say so. No check reads today's date: every day is the read's, and the far-zone project runs these in Kiritimati.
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
        : { program: houseProgram({ weeks: 4 }) };
  return houseProgramPageView({ ...base, ...overrides });
}

interface Options {
  readonly person?: Person;
  /** The page's read; 404 when told. */
  readonly page?: HouseProgramPageView | 404;
  /** The shelf's read; 404 when told. */
  readonly shelf?: 404;
  readonly coach?: boolean;
}

async function openPage(
  page: Page,
  width: number,
  height: number,
  options: Options = {},
  address = `/training/house-programs/${BASE_1_LISTING}`,
): Promise<void> {
  await page.setViewportSize({ width, height });
  const person = options.person ?? 'Free';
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
      json(route, 200, { name: 'Joelle Haddad', foundingCoach: false, lines: [] }),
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
    'GET /api/house-plans/me': (route) => json(route, 200, housePlansView()),
    'GET /api/training/me/starter': (route) => json(route, 200, starterView()),
    ...houseWorkspace(HOUSE_TODAY),
    ...demoHandlers(Buffer.alloc(0), [pictureGrant(SQUAT_DEMO_ID)]),
  };
  await mockSession(page, { memberships: [HOUSE], user: TRAINEE, extra: handlers });
  await page.goto(address);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await waitForFonts(page);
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

/** No two lines of words cross anywhere on the page (CX06a's check), line by line. */
async function expectNoOverlappingWords(page: Page): Promise<void> {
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
    test(`on ${person} at ${look.name}, the page reads Strength Base 1 in full, with nothing to press but the way back, the demos and the folds`, async ({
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
      // Nothing to press but the way back, the demos and the folds: no price, no foot, no Start.
      await expect(root.locator('.tb-button')).toHaveCount(0);
      await expect(root).not.toContainText('With Pro');

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNothingBesideTheDock(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx20b7-page-${person.toLowerCase()}-${look.name}.png`),
        fullPage: true,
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
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx20b7-page-starter-390.png'),
    fullPage: true,
  });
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
