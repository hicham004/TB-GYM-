import type { Page, Route } from '@playwright/test';
import { housePrograms, starterView } from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { emptyDay } from '../src/testing/trainee-food-fixtures';
import { historyPage, programView } from '../src/testing/training-program-fixtures';
import {
  COACH_MEMBERSHIP,
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  mockSignedOut,
  test,
  waitForFonts,
} from './support';

/**
 * Visual guard for sign-in and coach registration, the two signed-out routes a visitor reaches from
 * the homepage. Both were migrated to the signed-out redesign (the shared `app-auth-frame`, the
 * homepage brand and the design-system form primitives), and these baselines were captured from
 * that design after inspection. Update a baseline only after inspecting the new image.
 *
 * `auth.e2e.ts` covers every signed-out screen's states, keyboard focus and accessibility; this file
 * keeps the pixel comparison for the two routes that have always had one.
 *
 * Signed in, it also checks where an address typed with nothing after it lands (trainee fix plan
 * CX03b): `/training`, `/nutrition` and `/checkins` open a client's own page and keep the staff's for
 * a coach, and `/training/programs` opens TB Gym's programs for a trainee of TB Gym's own space and
 * Training for any other client. `/nutrition` and `/food` open Food for a trainee of TB Gym's own space,
 * Meals for any other client and Meal plans for a coach (CX17b1). Those keep no baseline.
 */
const ROUTES: {
  name: string;
  path: string;
  ready: string;
  arrange: (page: Page) => Promise<void>;
}[] = [
  { name: 'sign-in', path: '/auth/sign-in', ready: 'h1', arrange: mockSignedOut },
  { name: 'coach-registration', path: '/auth/register', ready: 'h1', arrange: mockSignedOut },
];

async function open(page: Page, route: (typeof ROUTES)[number]): Promise<void> {
  await route.arrange(page);
  // Registration shows the time now in its time zone (audit AUTH-5); a still clock keeps the image still.
  await page.clock.setFixedTime(new Date('2026-10-20T17:47:00Z'));
  await page.goto(route.path);
  await expect(page.locator(route.ready).first()).toBeVisible();
  await waitForFonts(page);
  await page.evaluate(() => document.fonts.load('italic 400 14px "TB Home Serif"'));
}

for (const width of [1440, 390]) {
  for (const route of ROUTES) {
    test(`${route.name} at ${width}px matches its baseline`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await open(page, route);
      await expect(page).toHaveScreenshot(`${route.name}-${width}.png`, { fullPage: true });
    });
  }
}

/**
 * Enlarged text (200%) on a phone: the page reflows to one column without scrolling sideways, and
 * the way to the other form (registration from sign-in, sign-in from registration) is still one
 * readable link inside the screen.
 */
for (const route of ROUTES) {
  test(`${route.name} reflows at 200% text without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await open(page, route);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await expectNoHorizontalOverflow(page);
    const other = page.locator(
      route.name === 'sign-in' ? 'a[href="/auth/register"]' : 'a[href="/auth/sign-in"]',
    );
    await expect(other).toBeVisible();
    const box = await other.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  });
}

/**
 * Addresses typed with nothing after them (trainee fix plan CX03b): each lands on the reader's own
 * page, never on Today without a word. Every read the pages make is answered, so the console guard
 * stays meaningful.
 */
test.describe('addresses typed with nothing after them', () => {
  type Handler = (route: Route) => Promise<void> | void;

  /** A coach's client, in a coach's own space. */
  const COACHS_CLIENT = {
    tenantId: '00000000-0000-4000-8000-000000000003',
    tenantName: 'Atlas Performance',
    tenantSlug: 'atlas-performance',
    role: 'Client',
  };
  /** TB Gym's own coaching space, whose trainees train with no coach (notes plan N9a2). */
  const HOUSE = {
    tenantId: '00000000-0000-4000-8000-0000000000f1',
    tenantName: 'TB Gym coaching space',
    tenantSlug: 'tb-gym-coaching-space',
    role: 'Client',
    isHouse: true,
  };
  /** The workspace's day, which Meals and Check-ins to review read for their dates. */
  const WORKSPACE = {
    id: COACHS_CLIENT.tenantId,
    name: 'Atlas Performance',
    slug: 'atlas-performance',
    timeZoneId: 'Asia/Beirut',
    defaultCulture: 'en-LB',
    defaultCurrencyCode: 'USD',
    weekStartsOn: 'Monday',
    currentDate: '2026-10-01',
    version: 1,
  };
  const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'];
  /** The plan's answer for every feature: granted where named, left out elsewhere. */
  const access = (granted: string[]) =>
    FEATURES.map((feature) => ({
      feature,
      isAllowed: granted.includes(feature),
      reason: granted.includes(feature) ? 'Granted' : 'NoEntitlement',
    }));

  /** The page each typed address opens, its heading, and what it draws once its reads have answered. */
  async function expectLanding(
    page: Page,
    typed: string,
    landing: string,
    heading: string,
    ready: string,
  ): Promise<void> {
    await page.goto(typed);
    await expect(page).toHaveURL(landing);
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: ready, exact: true })).toBeVisible();
  }

  test('a coach’s client who types /training, /nutrition, /food, /checkins or /training/programs lands on Training, Meals, Meals, Check-ins and Training', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const reads: Record<string, Handler> = {
      'GET /api/client-access/me': (route) =>
        json(route, 200, access(['Training', 'Nutrition', 'CheckIns', 'Messaging'])),
      'GET /api/client-profile/me': (route) => json(route, 200, finishedProfile()),
      'GET /api/training/me/program': (route) => json(route, 200, programView()),
      'GET /api/training/me/history': (route) => json(route, 200, historyPage()),
      // No meal plan for the day: the page then reads the workspace's day.
      'GET /api/nutrition/me/day': (route) => json(route, 200, null),
      'GET /api/workspace': (route) => json(route, 200, WORKSPACE),
      'GET /api/checkins/me/assignments': (route) =>
        json(route, 200, { clientProfileId: 'maya', total: 0, items: [] }),
    };
    await mockSession(page, { memberships: [COACHS_CLIENT], extra: reads });

    await expectLanding(page, '/training', '/training/program', 'Training', 'Strength Foundations');
    await expectLanding(
      page,
      '/nutrition',
      '/nutrition/today',
      'Meals for the day',
      "Your coach hasn't set a meal plan for this day yet",
    );
    // Food is a trainee's of TB Gym's own space (CX17b1): a coach's client typing it opens Meals.
    await expectLanding(
      page,
      '/food',
      '/nutrition/today',
      'Meals for the day',
      "Your coach hasn't set a meal plan for this day yet",
    );
    await expectLanding(page, '/checkins', '/checkins/me', 'Check-ins', "You're all caught up");
    // Programs is the staff's: a coach's client opens their own Training instead.
    await expectLanding(
      page,
      '/training/programs',
      '/training/program',
      'Training',
      'Strength Foundations',
    );
  });

  test('a Free trainee of TB Gym who types /training/programs lands on TB Gym’s programs', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let profileReads = 0;
    await mockSession(page, {
      memberships: [HOUSE],
      extra: {
        'GET /api/client-access/me': (route) => json(route, 200, access(['Training'])),
        'GET /api/client-profile/me': (route) => {
          profileReads++;
          return json(route, 200, finishedProfile({ selfDirected: true }));
        },
        'GET /api/training/me/house-programs': (route) => json(route, 200, housePrograms()),
        // Since CX11b1 the shelf reads the trainee's starter beside its programs: none followed.
        'GET /api/training/me/starter': (route) => json(route, 200, starterView()),
      },
    });

    await expectLanding(
      page,
      '/training/programs',
      '/training/house-programs',
      'Programs',
      'Strength Base 1',
    );
    await expect(
      page.getByText(
        'Programs written by TB Gym’s coach. Follow one at a time; your own workouts stay open beside it.',
      ),
    ).toBeVisible();
    // The trainee's own profile decided it, read through the guard.
    expect(profileReads).toBeGreaterThan(0);
  });

  test('a trainee of TB Gym who types /nutrition or /food lands on Food', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockSession(page, {
      memberships: [HOUSE],
      extra: {
        'GET /api/client-access/me': (route) => json(route, 200, access(['Training'])),
        'GET /api/client-profile/me': (route) =>
          json(route, 200, finishedProfile({ selfDirected: true, houseTier: 'Free' })),
        'GET /api/nutrition/me/food-log': (route) => json(route, 200, emptyDay()),
      },
    });
    for (const typed of ['/nutrition', '/food']) {
      await page.goto(typed);
      await expect(page).toHaveURL('/food');
      await expect(
        page.getByRole('heading', { level: 1, name: 'Food', exact: true }),
      ).toBeVisible();
      // The check comes first on a phone that holds no answer (CX17b1 item 5).
      await expect(page.getByRole('button', { name: 'None of these apply' })).toBeVisible();
    }
  });

  test.describe('for a coach', () => {
    /**
     * Programs asks for TB Gym's programs for trainees (notes plan N9c4); outside TB Gym's own space
     * the server answers 404, which the browser logs, and the section shows nothing.
     */
    test.use({
      allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/training\/house-programs/] },
    });

    test('a coach who types /training, /nutrition, /food or /checkins keeps Programs, Meal plans and Check-ins to review', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      let houseReads = 0;
      await mockSession(page, {
        memberships: [COACH_MEMBERSHIP],
        extra: {
          'GET /api/training/templates': (route) =>
            json(route, 200, { items: [], total: 0, skip: 0, take: 100 }),
          'GET /api/training/program-drafts': (route) => json(route, 200, []),
          'GET /api/training/house-programs': (route) => {
            houseReads++;
            return json(route, 404, {});
          },
          'GET /api/nutrition/meal-plans': (route) =>
            json(route, 200, { items: [], total: 0, skip: 0, take: 100 }),
          'GET /api/nutrition/meal-plan-drafts': (route) => json(route, 200, []),
          'GET /api/checkins/to-review': (route) =>
            json(route, 200, { items: [], total: 0, maximum: 500 }),
          'GET /api/workspace': (route) =>
            json(route, 200, { ...WORKSPACE, id: COACH_MEMBERSHIP.tenantId }),
        },
      });

      await expectLanding(page, '/training', '/training/programs', 'Programs', 'No programs yet');
      await expect.poll(() => houseReads).toBeGreaterThan(0);
      await expectLanding(
        page,
        '/nutrition',
        '/nutrition/plans',
        'Meal plans',
        'No meal plans yet',
      );
      await expectLanding(page, '/food', '/nutrition/plans', 'Meal plans', 'No meal plans yet');
      await expectLanding(
        page,
        '/checkins',
        '/checkins/review',
        'Check-ins to review',
        'Nothing to review from clients with a plan',
      );
    });
  });
});
