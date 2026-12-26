import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { personFacing } from './axe-target-size';
import { houseWorkspace, keptOnThisPhone } from './health-check';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  mockSignedOut,
  NO_WEBSITE_SETTINGS,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * The client's Me page (M8) and the installable app (R2.5c) in a real browser: the page itself, the
 * two preferences that save on the account, the install offers, the manifest and the launch screen.
 * Every API call is a per-test mock; guards, interceptors and stores run unchanged.
 */
const ATLAS = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const BARBELL = {
  ...ATLAS,
  tenantId: '00000000-0000-4000-8000-000000000004',
  tenantName: 'Beirut Barbell',
  tenantSlug: 'beirut-barbell',
};
const MAYA = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000bb',
  email: 'maya@example.test',
  displayName: 'Maya Rahman',
  preferredWeightUnit: 'Kilogram',
};
const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'];
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const INSTALL = 'Add TB Gym to your home screen';

type User = typeof MAYA;
type Handler = (route: Route) => Promise<void> | void;

/** A signed-in client, with the reads Me makes answered. */
async function mockClient(
  page: Page,
  options: {
    user?: Partial<User>;
    memberships?: (typeof ATLAS)[];
    messaging?: 'Granted' | 'NoEntitlement';
    extra?: Record<string, Handler>;
  } = {},
) {
  const user: User = { ...MAYA, ...options.user };
  await mockSession(page, {
    memberships: options.memberships ?? [ATLAS],
    user,
    extra: {
      'GET /api/client-access/me': (route) =>
        json(
          route,
          200,
          FEATURES.map((feature) => ({
            feature,
            isAllowed: feature !== 'Messaging' || options.messaging !== 'NoEntitlement',
            reason:
              feature === 'Messaging' && options.messaging === 'NoEntitlement'
                ? 'NoEntitlement'
                : 'Granted',
          })),
        ),
      // The client's own profile comes first: a coach's client is not self-directed (notes plan N9a2).
      'GET /api/client-profile/me': (route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route) =>
        json(route, 200, { name: 'Lea Haddad', foundingCoach: false }),
      ...(options.extra ?? {}),
    },
  });
  return user;
}

async function openMe(
  page: Page,
  options: Parameters<typeof mockClient>[1] & { width?: number; height?: number } = {},
) {
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  const user = await mockClient(page, options);
  await page.goto('/me');
  await expect(page.getByRole('heading', { name: 'Me', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: user.displayName, level: 2 })).toBeVisible();
  await waitForFonts(page);
}

async function expectNoAxeViolations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    result.violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

/** What Chrome fires when a page can be installed; `outcome` is what the person then chooses. */
async function offerInstall(page: Page, outcome: 'accepted' | 'dismissed' = 'accepted') {
  await page.evaluate((choice) => {
    const marks = window as unknown as { prompted: number };
    marks.prompted = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: () => {
        marks.prompted += 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: choice }),
    });
    window.dispatchEvent(event);
  }, outcome);
}

const prompted = (page: Page) =>
  page.evaluate(() => (window as unknown as { prompted: number }).prompted);

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Me at ${width}px shows who you are, your coach and your settings`, async ({ page }) => {
    await openMe(page, { width, height });

    await expect(page).toHaveTitle('Me | TB Gym');
    await expect(page.getByRole('heading', { name: 'Me', level: 1 })).toBeFocused();
    await expect(page.locator('app-avatar').first()).toHaveText('MR');
    await expect(page.getByText('maya@example.test')).toBeVisible();
    await expect(page.getByRole('link', { name: /Your coach.*Lea Haddad/ })).toHaveAttribute(
      'href',
      '/messages',
    );
    await expect(page.getByRole('link', { name: /My plan/ })).toHaveAttribute('href', '/plan');
    await expect(page.getByRole('link', { name: /My profile/ })).toHaveAttribute(
      'href',
      '/profile',
    );
    await expect(page.getByRole('link', { name: /Notifications/ })).toHaveAttribute(
      'href',
      '/notifications/settings',
    );
    await expect(page.getByRole('link', { name: /Password and security/ })).toHaveAttribute(
      'href',
      '/account/security',
    );
    // Get help is linked from Me in TB Gym's own space alone (CX17b1): a coach's client's Me does not change.
    await expect(page.getByRole('link', { name: /Get help/ })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Device' })).toBeChecked();
    // On a phone and on a laptop alike, so it names no phone alone (trainee fix plan CX09).
    await expect(page.locator('.pref-hint').first()).toHaveText(
      'Device follows the light or dark setting of this phone or computer.',
    );
    // One unit for body weight and lifting weights alike (T4b). Maya never chose one, and kilograms are
    // only the default nobody chose, so neither is picked and the line says so (CLI-017, CX01).
    const weights = page.getByRole('group', { name: 'Weights' });
    await expect(weights.getByRole('radio', { name: 'kg' })).not.toBeChecked();
    await expect(weights.getByRole('radio', { name: 'lb' })).not.toBeChecked();
    await expect(page.locator('.pref-hint').nth(1)).toHaveText('Not chosen yet');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    // One coach: nothing to switch between.
    await expect(page.getByRole('heading', { name: 'Where you train' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Notifications/ })).toContainText(
      'Emails about your plan and quiet hours',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/r25c-me-${width}.png`, fullPage: true });
  });
}

// Notes plan N3b: a coach without the Founding coach badge draws Me's card exactly as before the
// badge existed. These baselines were taken on the tree before N3b changed the card; look before
// accepting a new one.
for (const [width, height, mode] of [
  [390, 844, 'system'],
  [1440, 900, 'system'],
  [390, 844, 'dark'],
] as const) {
  test(`a coach without the badge draws Me's card as before at ${width}px, ${mode}`, async ({
    page,
  }) => {
    await openMe(page, { width, height, user: { preferredThemeMode: mode } });
    await expect(page.getByRole('link', { name: /Your coach.*Lea Haddad/ })).toBeVisible();
    await expect(page.locator('.hero')).toHaveScreenshot(`me-coach-card-${width}-${mode}.png`);
  });
}

test('Me follows dark mode, because dark mode is chosen here', async ({ page }) => {
  await openMe(page, { user: { preferredThemeMode: 'dark' } });

  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  const surface = await page
    .locator('.rows')
    .first()
    .evaluate((rows) => getComputedStyle(rows).backgroundColor);
  expect(surface).toBe('rgb(22, 30, 27)');
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/r25c-me-dark-390.png', fullPage: true });
});

/** A client's own plans (critique B10a), as `GET /api/client-plan/me` answers. */
const ONLINE_COACHING = {
  id: '00000000-0000-4000-8000-0000000000c1',
  name: 'Online Coaching',
  optionLabel: '12 weeks',
  description:
    'Your own program, a weekly check-in and direct chat with your coach.\nAsk me anything.',
  startDate: '2026-10-05',
  lastDay: '2026-12-27',
  cancelledOn: null,
  status: 'Active',
  features: ['Training', 'Nutrition', 'CheckIns', 'Messaging'],
};

/** A session pack (critique B10c), with what it holds and what happened to each session. */
const PERSONAL_TRAINING = {
  ...ONLINE_COACHING,
  id: '00000000-0000-4000-8000-0000000000c3',
  name: 'Personal training',
  optionLabel: '10 sessions',
  description: null,
  startDate: '2026-10-01',
  lastDay: '2026-12-29',
  features: ['Sessions'],
  sessions: {
    count: 10,
    left: 7,
    used: 3,
    lapsed: 0,
    lapsedOn: null,
    sessions: [
      { day: '2026-10-14', outcome: 'Held', reason: null },
      { day: '2026-10-09', outcome: 'Charged', reason: 'No-show: you didn’t come' },
      { day: '2026-10-06', outcome: 'Held', reason: null },
    ],
  },
};

/** The client's renewal state (critique B14), as `GET /api/client-plan/me` carries it. */
const ASK = {
  planEnded: false,
  endedOn: null,
  endsOn: '2026-10-17',
  planId: ONLINE_COACHING.id,
  coachName: 'Hicham Haddad',
  lastRequest: null,
  canAsk: true,
};

async function openPlan(
  page: Page,
  plans: object[],
  options: Parameters<typeof mockClient>[1] & {
    width?: number;
    height?: number;
    renewal?: object;
  } = {},
) {
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  await mockClient(page, {
    ...options,
    extra: {
      'GET /api/client-plan/me': (route) =>
        json(route, 200, {
          today: '2026-10-15',
          plans,
          coachName: 'Hicham Haddad',
          renewal: options.renewal ?? null,
        }),
      'POST /api/client-renewal/me/requests': (route) =>
        json(route, 201, {
          ...options.renewal,
          canAsk: false,
          lastRequest: { id: 'request', requestedOn: '2026-10-15', askAgainFrom: '2026-10-22' },
        }),
    },
  });
  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'My plan', level: 1 })).toBeVisible();
  await waitForFonts(page);
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`My plan at ${width}px reads the plan`, async ({ page }) => {
    await openPlan(page, [ONLINE_COACHING], { width, height });

    await expect(page).toHaveTitle('My plan | TB Gym');
    await expect(page.getByRole('heading', { name: 'My plan', level: 1 })).toBeFocused();
    const plan = page.getByRole('region', { name: 'Online Coaching' });
    await expect(plan.getByText('Active · 73 days left')).toBeVisible();
    await expect(plan.getByText('12 weeks · Mon 5 Oct – Sun 27 Dec')).toBeVisible();
    await expect(plan.getByRole('listitem')).toHaveText([
      'Training',
      'Nutrition',
      'Check-ins',
      'Messaging',
    ]);
    await expect(plan.getByRole('heading', { name: 'About this plan' })).toBeVisible();
    await expect(plan.getByText('Ask me anything.')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b10a-plan-${width}.png`, fullPage: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`My plan at ${width}px says what is left on a pack and what happened`, async ({ page }) => {
    await openPlan(page, [PERSONAL_TRAINING], { width, height });

    const pack = page.getByRole('region', { name: 'Personal training' });
    await expect(
      pack.getByText('7 of 10 sessions with Hicham left, until 29 December'),
    ).toBeVisible();
    await expect(pack.getByRole('heading', { name: 'Sessions so far' })).toBeVisible();
    await expect(pack.locator('.sessions li')).toHaveText([
      /Wed 14 Oct\s+Held/,
      /Fri 9 Oct\s+Charged\s+No-show: you didn’t come/,
      /Tue 6 Oct\s+Held/,
    ]);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b10c-pack-${width}.png`, fullPage: true });
  });
}

test('a pack follows dark mode, and a long reason and 200% text stay inside the page', async ({
  page,
}) => {
  const reason =
    'Cancelled less than twenty-four hours before the session, so it is charged. '.repeat(4);
  await openPlan(
    page,
    [
      {
        ...PERSONAL_TRAINING,
        sessions: {
          ...PERSONAL_TRAINING.sessions,
          sessions: [{ day: '2026-10-09', outcome: 'Charged', reason }],
        },
      },
    ],
    { user: { preferredThemeMode: 'dark' } },
  );

  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/b10c-pack-dark-390.png', fullPage: true });

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expectNoHorizontalOverflow(page);
});

test('a long list of sessions opens on request', async ({ page }) => {
  const sessions = Array.from({ length: 8 }, (_, index) => ({
    day: `2026-10-${String(14 - index).padStart(2, '0')}`,
    outcome: 'Held',
    reason: null,
  }));
  await openPlan(page, [
    {
      ...PERSONAL_TRAINING,
      sessions: { ...PERSONAL_TRAINING.sessions, left: 2, used: 8, sessions },
    },
  ]);

  await expect(page.locator('.sessions li')).toHaveCount(5);
  await page.getByRole('button', { name: 'Show all 8' }).click();
  await expect(page.locator('.sessions li')).toHaveCount(8);
  await page.getByRole('button', { name: 'Show less' }).click();
  await expect(page.locator('.sessions li')).toHaveCount(5);
});

test('My plan follows dark mode and reads every state of a plan', async ({ page }) => {
  await openPlan(
    page,
    [
      { ...ONLINE_COACHING, status: 'Paused' },
      {
        ...ONLINE_COACHING,
        id: '00000000-0000-4000-8000-0000000000c2',
        name: 'Next block',
        startDate: '2026-12-28',
        lastDay: '2027-02-21',
        status: 'PendingPayment',
        description: null,
      },
    ],
    { user: { preferredThemeMode: 'dark' } },
  );

  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(page.getByText('It still ends on Sun 27 Dec.')).toBeVisible();
  await expect(page.getByText('Waiting for payment')).toBeVisible();
  await expect(page.getByText('It starts once your coach has your payment.')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/b10a-plan-dark-390.png', fullPage: true });
});

test('My plan keeps a long name and 200% text inside the page', async ({ page }) => {
  await openPlan(page, [
    {
      ...ONLINE_COACHING,
      name: 'Transformation with a very long name that a coach typed in without a thought',
      optionLabel: 'Student rate for the whole of the first year',
      lastDay: '2027-03-01',
    },
  ]);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });

  await expectNoHorizontalOverflow(page);
  await expect(page.getByText('5 Oct 2026 – 1 Mar 2027')).toBeVisible();
  await page.screenshot({ path: 'test-results/b10a-plan-200-390.png', fullPage: true });
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`My plan at ${width}px offers Ask to renew in a plan's last days`, async ({ page }) => {
    await openPlan(page, [{ ...ONLINE_COACHING, lastDay: '2026-10-17' }], {
      width,
      height,
      renewal: ASK,
    });

    const plan = page.getByRole('region', { name: 'Online Coaching' });
    await expect(
      plan.getByText('Your coaching plan with Hicham ends on Sat 17 Oct.'),
    ).toBeVisible();
    await expect(plan.getByRole('link', { name: 'Go to Today' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b14-plan-ending-${width}.png`, fullPage: true });

    await plan.getByRole('button', { name: 'Ask to renew' }).click();
    const sent = plan.getByRole('status');
    await expect(sent).toHaveText(
      'Renewal request sent on Thu 15 Oct. You can ask again from Thu 22 Oct.',
    );
    await expect(sent).toBeFocused();
    await expect(plan.getByRole('button', { name: 'Ask to renew' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b14-plan-asked-${width}.png`, fullPage: true });
  });

  test(`My plan at ${width}px asks about a plan that ran out, in place of Go to Today`, async ({
    page,
  }) => {
    await openPlan(page, [{ ...ONLINE_COACHING, status: 'Expired', lastDay: '2026-10-10' }], {
      width,
      height,
      renewal: { ...ASK, planEnded: true, endedOn: '2026-10-10', endsOn: null },
    });

    await expect(page.getByText('Ended', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ask to renew' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to Today' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b14-plan-ended-${width}.png`, fullPage: true });
  });
}

test('Ask to renew reads in dark mode, and 200% text stays inside the page', async ({ page }) => {
  await openPlan(page, [{ ...ONLINE_COACHING, lastDay: '2026-10-17' }], {
    renewal: ASK,
    user: { preferredThemeMode: 'dark' },
  });

  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/b14-plan-ending-dark-390.png', fullPage: true });

  await page.getByRole('button', { name: 'Ask to renew' }).click();
  await expect(page.getByRole('status')).toContainText('Renewal request sent');
  await expectNoAxeViolations(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await expectNoHorizontalOverflow(page);
});

test('the coaching plan that ended leads, with the ask, beside a pack that runs on', async ({
  page,
}) => {
  await openPlan(
    page,
    [{ ...ONLINE_COACHING, status: 'Expired', lastDay: '2026-10-10' }, PERSONAL_TRAINING],
    { renewal: { ...ASK, planEnded: true, endedOn: '2026-10-10', endsOn: null } },
  );

  const plans = page.locator('section.plan');
  await expect(plans.first().getByRole('button', { name: 'Ask to renew' })).toBeVisible();
  await expect(plans.nth(1).getByRole('button', { name: 'Ask to renew' })).toHaveCount(0);
  await expect(plans.nth(1).getByText('7 of 10 sessions with Hicham left')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/b14-plan-beside-pack-390.png', fullPage: true });
});

test('a pack that stands as the plan keeps its own line and gains the button', async ({ page }) => {
  await openPlan(page, [{ ...PERSONAL_TRAINING, lastDay: '2026-10-17' }], {
    renewal: { ...ASK, planId: PERSONAL_TRAINING.id },
  });

  const pack = page.getByRole('region', { name: 'Personal training' });
  await expect(pack.getByText('7 of 10 sessions with Hicham left, until 17 October')).toBeVisible();
  await expect(pack.getByText('Your coaching plan')).toHaveCount(0);
  await expect(pack.getByRole('button', { name: 'Ask to renew' })).toBeVisible();
  await expectNoAxeViolations(page);
});

test('a plan that ran out says what to do next, and Today is one tap away', async ({ page }) => {
  await openPlan(page, [{ ...ONLINE_COACHING, status: 'Expired', lastDay: '2026-10-10' }]);

  await expect(page.getByText('Ended', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to Today' })).toHaveAttribute('href', '/');
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/b10a-plan-ended-390.png', fullPage: true });
});

test('a client with no plan yet is told it will appear here', async ({ page }) => {
  await openPlan(page, []);

  await expect(page.getByRole('heading', { name: 'No plan yet' })).toBeVisible();
  await expect(page.getByText('Your coach will put your plan here.')).toBeVisible();
  await expectNoAxeViolations(page);
});

test('a coach you cannot message is shown, but not as a link', async ({ page }) => {
  await openMe(page, { messaging: 'NoEntitlement' });

  await expect(page.locator('.coach')).toContainText('Lea Haddad');
  await expect(page.getByRole('link', { name: /Your coach/ })).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test('a client with two coaches can switch between them from Me', async ({ page }) => {
  await openMe(page, { memberships: [ATLAS, BARBELL] });

  const open = page.locator('[aria-current="true"]');
  await expect(open).toContainText('Atlas Performance');
  await expect(open).toContainText('open now');
  await expect(page.getByRole('button', { name: /Switch to Beirut Barbell/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Where you train', level: 2 })).toBeVisible();
  await page.screenshot({ path: 'test-results/r25c-me-coaches-390.png', fullPage: true });
  await expectNoAxeViolations(page);
});

test('the weight unit saves on the account as soon as it is chosen, and sticks', async ({
  page,
}) => {
  let user: User = { ...MAYA };
  const saved: unknown[] = [];
  await openMe(page, {
    extra: {
      'GET /api/auth/me': (route) => json(route, 200, user),
      'PUT /api/auth/me/weight-unit': (route) => {
        const body = route.request().postDataJSON() as { unit: string };
        saved.push(body);
        // The server marks the unit chosen with its first save (T4a).
        user = { ...user, preferredWeightUnit: body.unit, weightUnitChosen: true };
        return json(route, 200, user);
      },
    },
  });

  await page.getByRole('radio', { name: 'lb' }).check();
  await expect(page.getByRole('radio', { name: 'lb' })).toBeChecked();
  await expect.poll(() => saved).toEqual([{ unit: 'Pound' }]);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'lb' })).toBeChecked();
  await expect(page.getByRole('alert')).toHaveText('');
});

// Found live, not in a mock: sign-in fetches the security token for nobody, the server binds a
// token to the signed-in person, and the first save after signing in was refused (400) without a
// fresh one. A mock accepts anything, so this pins the request order instead.
test('a save fetches a fresh security token first', async ({ page }) => {
  const order: string[] = [];
  let user: User = { ...MAYA };
  await openMe(page, {
    extra: {
      'GET /api/auth/csrf': (route) => {
        order.push('token');
        return json(route, 200, { token: 'e2e-csrf' });
      },
      'PUT /api/auth/me/weight-unit': (route) => {
        order.push('save');
        user = { ...user, preferredWeightUnit: 'Pound' };
        return json(route, 200, user);
      },
    },
  });
  order.length = 0;

  await page.getByRole('radio', { name: 'lb' }).check();

  await expect.poll(() => order).toEqual(['token', 'save']);
});

test.describe('when the account refuses a save', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 500 .*\/api\/auth\/me\/weight-unit/],
    },
  });

  test('the control goes back where the account has it, and says so', async ({ page }) => {
    await openMe(page, {
      extra: { 'PUT /api/auth/me/weight-unit': (route) => json(route, 500, { title: 'Nope' }) },
    });

    await page.getByRole('radio', { name: 'lb' }).check();
    await expect(page.getByRole('alert')).toHaveText('Couldn’t save your choice. Try again.');
    // The account never chose a unit, so a refused first pick goes back to neither (CX01).
    await expect(page.getByRole('radio', { name: 'kg' })).not.toBeChecked();
    await expect(page.getByRole('radio', { name: 'lb' })).not.toBeChecked();
    await expect(page.locator('.pref-hint').nth(1)).toHaveText('Not chosen yet');
    await expectNoAxeViolations(page);
  });
});

test.describe('a client whose coach cannot be read', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 403 .*\/api\/client-profile\/me\/coach/],
    },
  });

  test('is shown no coach line, and no error', async ({ page }) => {
    await openMe(page, {
      extra: {
        'GET /api/client-profile/me/coach': (route) => json(route, 403, { title: 'Forbidden' }),
      },
    });

    await expect(page.locator('.coach')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveText('');
    await expectNoAxeViolations(page);
  });
});

test.describe('a client waiting for a coach (N9d1b)', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 404 .*\/api\/client-profile\/me\/coach/],
    },
  });

  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [1440, 900, 'dark'],
  ] as const) {
    test(`reads Waiting for a new coach, with nothing to write to, at ${width}px, ${mode}`, async ({
      page,
    }) => {
      await openMe(page, {
        width,
        height,
        user: { preferredThemeMode: mode },
        extra: {
          // No coach for now: the server's 404 after the profile read.
          'GET /api/client-profile/me/coach': (route) => json(route, 404, { title: 'Not Found' }),
        },
      });

      const card = page.locator('[data-waiting-coach]');
      await expect(card).toHaveText(
        /Your coach\s*,?\s*Waiting for a new coach\.?\s*Your coaching space will tell you when you have one\./,
      );
      await expect(page.locator('a.coach')).toHaveCount(0);
      await expect(card.locator('app-avatar')).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveText('');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`n9d2-me-waiting-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }
});

test('light or dark is chosen on Me and applies at once', async ({ page }) => {
  let user: User = { ...MAYA };
  await openMe(page, {
    extra: {
      'GET /api/auth/me': (route) => json(route, 200, user),
      'PUT /api/auth/me/theme': (route) => {
        const { mode } = route.request().postDataJSON() as { mode: string };
        user = { ...user, preferredThemeMode: mode };
        return json(route, 200, user);
      },
    },
  });

  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
});

test('two choices in a row are saved one after the other, never at the same time', async ({
  page,
}) => {
  let user: User = { ...MAYA };
  const order: string[] = [];
  let themeSettled = false;
  await openMe(page, {
    extra: {
      'PUT /api/auth/me/theme': async (route) => {
        order.push('theme sent');
        await new Promise((resolve) => setTimeout(resolve, 400));
        const { mode } = route.request().postDataJSON() as { mode: string };
        user = { ...user, preferredThemeMode: mode };
        themeSettled = true;
        order.push('theme answered');
        return json(route, 200, user);
      },
      'PUT /api/auth/me/weight-unit': (route) => {
        order.push(themeSettled ? 'unit sent after theme' : 'unit sent while theme pending');
        const { unit } = route.request().postDataJSON() as { unit: string };
        user = { ...user, preferredWeightUnit: unit, weightUnitChosen: true };
        return json(route, 200, user);
      },
    },
  });

  await page.getByRole('radio', { name: 'Dark' }).check();
  await page.getByRole('radio', { name: 'lb' }).check();
  await expect.poll(() => order).toEqual(['theme sent', 'theme answered', 'unit sent after theme']);
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'lb' })).toBeChecked();
});

test('Me reflows at 200% text without sideways scrolling', async ({ page }) => {
  await openMe(page, { memberships: [ATLAS, BARBELL] });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  await expectNoHorizontalOverflow(page);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  // Closing the account is the last control (notes plan N9e). The tab bar sticks to the bottom, so it
  // must end above it.
  const last = page.getByRole('button', { name: 'Close your TB Gym account' });
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeVisible();
  const box = await last.boundingBox();
  const tabs = await page.locator('app-client-tabs').boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual((tabs?.y ?? 0) + 1);
});

/** A name in Arabic, as Nour signed up with it (trainee fix plan CX07a). */
const ARABIC_NAME = 'نور خليل';
/** What keeps two Arabic initials apart (U+200C), written by its code so it can be seen here. */
const ZERO_WIDTH_NON_JOINER = String.fromCodePoint(0x200c);

// Trainee fix plan CX07a: the card shows the name in a <bdi>, so an Arabic name keeps its reading order
// at the card's start, beside the email, instead of at its far end; its two initials stay two letters,
// a zero-width non-joiner between them, instead of joining into one shape.
for (const look of [
  { width: 390, height: 844, mode: 'system', big: false },
  { width: 360, height: 800, mode: 'system', big: true },
  { width: 390, height: 844, mode: 'dark', big: false },
] as const) {
  const what = `${look.width}px${look.big ? ' with 200% text' : ''}, ${look.mode}`;
  test(`an Arabic name on Me’s card starts where the email does and its initials stay apart at ${what}`, async ({
    page,
  }) => {
    await openMe(page, {
      width: look.width,
      height: look.height,
      user: { displayName: ARABIC_NAME, email: 'nour@example.test', preferredThemeMode: look.mode },
    });
    if (look.big) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    if (look.mode === 'dark')
      await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');

    const heading = page.locator('.hero #me-name');
    await expect(heading).not.toHaveAttribute('dir');
    await expect(heading.locator('bdi')).toHaveText(ARABIC_NAME);
    const avatar = page.locator('.hero app-avatar.face');
    expect(await avatar.evaluate((element) => element.textContent?.trim())).toBe(
      `ن${ZERO_WIDTH_NON_JOINER}خ`,
    );
    const card = await page.locator('.hero .who-text').evaluate((text) => {
      const name = text.querySelector('#me-name bdi') as HTMLElement;
      const email = text.querySelector('.email') as HTMLElement;
      const words = document.createRange();
      words.selectNodeContents(email);
      return {
        start: text.getBoundingClientRect().left,
        name: name.getBoundingClientRect().left,
        email: words.getBoundingClientRect().left,
        nameReadsRightToLeft: name.matches(':dir(rtl)'),
      };
    });
    expect(card.nameReadsRightToLeft).toBe(true);
    expect(Math.abs(card.name - card.email)).toBeLessThanOrEqual(2);
    expect(Math.abs(card.name - card.start)).toBeLessThanOrEqual(2);
    await expectNoHorizontalOverflow(page);
    if (!look.big) await expectNoAxeViolations(page);
    await page.screenshot({
      path: test
        .info()
        .outputPath(`cx07a-me-arabic-${look.width}${look.big ? '-200' : ''}-${look.mode}.png`),
      fullPage: true,
    });
  });
}

// ---------- closing the account (notes plan N9e) ----------

/**
 * Me with the close route answered: a wrong password first when asked, or a locked account (T2a2), then
 * closed; the session ends with it. `mode` sets the account's light or dark.
 */
async function openMeToClose(
  page: Page,
  options: {
    width?: number;
    height?: number;
    wrongPasswordFirst?: boolean;
    locked?: boolean;
    mode?: 'light' | 'dark';
  } = {},
) {
  const sent: string[] = [];
  let closed = false;
  const user = options.mode ? { ...MAYA, preferredThemeMode: options.mode } : MAYA;
  await openMe(page, {
    width: options.width,
    height: options.height,
    user: options.mode ? { preferredThemeMode: options.mode } : undefined,
    extra: {
      'GET /api/auth/me': (route) => json(route, 200, closed ? null : user),
      'POST /api/auth/account/close': (route) => {
        const { password } = route.request().postDataJSON() as { password: string };
        sent.push(password);
        if (options.locked) {
          return route.fulfill({
            status: 429,
            contentType: 'application/json',
            headers: { 'Retry-After': '840' },
            body: JSON.stringify({
              code: 'account_locked',
              message:
                'This account is locked after too many wrong passwords. Try again in 14 minutes.',
            }),
          });
        }
        if (options.wrongPasswordFirst && sent.length === 1) {
          return json(route, 400, {
            title: 'One or more validation errors occurred.',
            status: 400,
            errors: { password: ['That password isn’t right.'] },
          });
        }
        closed = true;
        return route.fulfill({ status: 204 });
      },
    },
  });
  return sent;
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Close account at ${width}px says what goes and what stays, then asks for the password`, async ({
    page,
  }) => {
    await openMeToClose(page, { width, height });
    const open = page.getByRole('button', { name: 'Close your TB Gym account' });
    await open.scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: 'Close your account', level: 2 })).toBeVisible();
    await page.screenshot({ path: `test-results/n9e-me-close-${width}.png`, fullPage: true });

    await open.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Close your TB Gym account?' })).toBeVisible();
    await expect(dialog.getByText('Kept, without your name')).toBeVisible();
    await expect(
      dialog.getByText('health details included, and your progress photos'),
    ).toBeVisible();
    await expect(dialog.getByLabel('Your password')).toHaveAttribute(
      'autocomplete',
      'current-password',
    );
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/n9e-me-close-dialog-${width}.png` });

    await dialog.getByRole('button', { name: 'Keep my account' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
  });
}

// The second review's note on the closing dialog (T2b): keeping the account is the filled button, and
// "Close my account" is outlined, its ink and border the danger colour in both modes.
for (const dark of [false, true]) {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    const mode = dark ? 'dark' : 'light';
    test(`the closing dialog at ${width}px in ${mode} fills Keep my account and outlines Close my account in the danger colour`, async ({
      page,
    }) => {
      await openMeToClose(page, { width, height, mode });
      await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
      await page.getByRole('button', { name: 'Close your TB Gym account' }).click();
      const dialog = page.getByRole('dialog');
      const keep = dialog.getByRole('button', { name: 'Keep my account' });
      const close = dialog.getByRole('button', { name: 'Close my account' });
      await expect(keep).toHaveClass(/tb-button--filled/);
      await expect(close).toHaveClass(/tb-button--outlined/);
      const danger = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--tb-danger)';
        document.querySelector('[role="dialog"]')?.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      });
      expect(danger).toBe(dark ? 'rgb(244, 163, 143)' : 'rgb(155, 58, 35)');
      const look = await close.evaluate((button) => {
        const style = getComputedStyle(button);
        return { color: style.color, border: style.borderTopColor };
      });
      expect(look).toEqual({ color: danger, border: danger });
      await expectNoAxeViolations(page);
      await page.screenshot({ path: `test-results/t2b-close-dialog-${width}-${mode}.png` });
    });
  }
}

test.describe('when the account is locked', () => {
  test.use({ allowedConsoleErrors: { patterns: [/status of 429 .*\/api\/auth\/account\/close/] } });

  test('the lock is said under the password field in sign-in’s words, and the dialog stays', async ({
    page,
  }) => {
    const sent = await openMeToClose(page, { locked: true });
    await page.getByRole('button', { name: 'Close your TB Gym account' }).click();
    const dialog = page.getByRole('dialog');

    await dialog.getByLabel('Your password').fill('not-it-again');
    await dialog.getByRole('button', { name: 'Close my account' }).click();
    const sentence =
      'This account is locked after too many wrong passwords. Try again in 14 minutes.';
    await expect(dialog.getByLabel('Your password')).toHaveAccessibleDescription(sentence);
    await expect(dialog.getByLabel('Your password')).toBeFocused();
    await expect(dialog.locator('.close-error')).toHaveText('');
    await expect(page).toHaveURL('/me');
    expect(sent).toEqual(['not-it-again']);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: 'test-results/t2b-close-dialog-locked-390.png' });
  });
});

test.describe('when the first password is wrong', () => {
  test.use({ allowedConsoleErrors: { patterns: [/status of 400 .*\/api\/auth\/account\/close/] } });

  test('a wrong password is said under its field, and the right one closes the account and leaves for sign-in', async ({
    page,
  }) => {
    const sent = await openMeToClose(page, { wrongPasswordFirst: true });
    await page.getByRole('button', { name: 'Close your TB Gym account' }).click();
    const dialog = page.getByRole('dialog');

    await dialog.getByRole('button', { name: 'Close my account' }).click();
    await expect(dialog.getByText('Type your password to close your account.')).toBeVisible();
    expect(sent).toEqual([]);

    await dialog.getByLabel('Your password').fill('not-it');
    await dialog.getByRole('button', { name: 'Close my account' }).click();
    await expect(
      dialog.getByText('That password isn’t right. Type the one you sign in with.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await dialog.getByLabel('Your password').fill('Correct horse 12!');
    await dialog.getByRole('button', { name: 'Close my account' }).click();
    await expect(page).toHaveURL(/\/auth\/sign-in\?reason=account-closed/);
    await expect(
      page.getByText('Your TB Gym account is closed and your details are erased.'),
    ).toBeVisible();
    await expect(page.getByText('You were signed out.')).toHaveCount(0);
    expect(sent).toEqual(['not-it', 'Correct horse 12!']);
    await expectNoAxeViolations(page);
  });
});

test('someone with no coaching space left closes their account from Password and security', async ({
  page,
}) => {
  let closed = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSession(page, {
    memberships: [],
    user: MAYA,
    extra: {
      'GET /api/auth/me': (route) => json(route, 200, closed ? null : MAYA),
      'POST /api/auth/account/close': (route) => {
        closed = true;
        return route.fulfill({ status: 204 });
      },
    },
  });
  await page.goto('/account/security');
  await expect(
    page.getByRole('heading', { name: 'Password and security', level: 1 }),
  ).toBeVisible();
  const panel = page.getByRole('region', { name: 'Close your account' });
  await expect(panel.getByText('Erase your details from TB Gym for good.')).toBeVisible();
  await waitForFonts(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/n9e-security-close-390.png', fullPage: true });

  await panel.getByRole('button', { name: 'Close your TB Gym account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Your password').fill('Correct horse 12!');
  await dialog.getByRole('button', { name: 'Close my account' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in\?reason=account-closed/);
  await expect(
    page.getByText('Your TB Gym account is closed and your details are erased.'),
  ).toBeVisible();
});

test('someone who also coaches a space is not offered closing on Me', async ({ page }) => {
  await openMe(page, { memberships: [ATLAS, { ...BARBELL, role: 'Coach' }] });

  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close your TB Gym account' })).toHaveCount(0);
});

test('the closing dialog reflows at 200% text without sideways scrolling', async ({ page }) => {
  await openMeToClose(page);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await page.getByRole('button', { name: 'Close your TB Gym account' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Close your TB Gym account?' })).toBeVisible();

  await expectNoHorizontalOverflow(page);
  const submit = dialog.getByRole('button', { name: 'Close my account' });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeVisible();
  await page.screenshot({ path: 'test-results/n9e-me-close-dialog-200.png' });
});

test('Sign out leaves for the sign-in page', async ({ page }) => {
  await openMe(page, {
    extra: { 'POST /api/auth/logout': (route) => route.fulfill({ status: 204 }) },
  });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in/);
});

// ---------- the installable app ----------

test('where the browser can install the app, Me offers it and Install asks the browser', async ({
  page,
}) => {
  await openMe(page);
  const card = page.getByRole('region', { name: INSTALL });
  await expect(card).toHaveCount(0);

  await offerInstall(page);
  await expect(card).toBeVisible();
  await expect(card.getByText('Open it like any app')).toBeVisible();
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/r25c-me-install-390.png', fullPage: true });

  await card.getByRole('button', { name: 'Install app' }).click();
  await expect.poll(() => prompted(page)).toBe(1);
  await expect(card).toHaveCount(0);
});

test('a refused install ends the offer for this visit, since Chrome lets an event be used once', async ({
  page,
}) => {
  await openMe(page);
  await offerInstall(page, 'dismissed');
  const card = page.getByRole('region', { name: INSTALL });

  await card.getByRole('button', { name: 'Install app' }).click();
  await expect.poll(() => prompted(page)).toBe(1);
  await expect(card).toHaveCount(0);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE });

  test('Me shows iOS 26 and 27’s Share-menu steps and no Install button (CX29b2)', async ({
    page,
  }) => {
    await openMe(page);

    const card = page.getByRole('region', { name: INSTALL });
    // As seen: ⋯ beside "Tap"; as heard: "More" (L423).
    expect(
      await card.locator('li, .steps-note').evaluateAll((items) =>
        items.map((item) => {
          const copy = item.cloneNode(true) as Element;
          copy.querySelectorAll('.tb-visually-hidden').forEach((part) => part.remove());
          return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
        }),
      ),
    ).toEqual([
      'Tap ⋯, then Share',
      'Choose Add to Home Screen',
      'Keep Open as Web App on',
      'Tap Add',
      'If you see a Share button in the bar, tap it instead of ⋯.',
    ]);
    await expect(card.getByRole('list')).toMatchAriaSnapshot(`
      - list:
        - listitem: Tap More, then Share
        - listitem: Choose Add to Home Screen
        - listitem: Keep Open as Web App on
        - listitem: Tap Add
    `);
    await expect(card.getByRole('button')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: 'test-results/r25c-me-install-ios-390.png', fullPage: true });
  });

  test('an app already installed is not offered itself', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await openMe(page);

    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
  });
});

test('the manifest names the app, starts at sign-in and carries the icons Chrome needs', async ({
  request,
}) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.headers()['content-type']).toContain('manifest+json');
  const manifest = await response.json();

  expect(manifest).toMatchObject({
    id: '/',
    name: 'TB Gym',
    short_name: 'TB Gym',
    // True for everyone who installs it: coaches, their clients and trainees (trainee fix plan CX06b).
    description:
      'Plan, log and follow training week by week: for coaches, the people they coach, and anyone training with TB Gym.',
    start_url: '/auth/sign-in',
    scope: '/',
    display: 'standalone',
    background_color: '#fbfaf5',
    theme_color: '#f5f3ea',
  });
  expect(manifest.icons.map((icon: { purpose: string }) => icon.purpose)).toEqual([
    'any',
    'any',
    'maskable',
  ]);
  for (const icon of manifest.icons as { src: string; sizes: string; type: string }[]) {
    const file = await request.get(icon.src);
    expect(file.ok(), icon.src).toBe(true);
    expect(file.headers()['content-type']).toBe(icon.type);
    // The PNG header holds the real width and height, which must be what the manifest promises.
    const bytes = await file.body();
    expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(icon.sizes);
  }
});

test('the page links its manifest and icons, and Chromium finds nothing to stop an install', async ({
  page,
  context,
}) => {
  await mockSignedOut(page);
  await page.goto('/auth/sign-in');

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    'manifest.webmanifest',
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    'icons/apple-touch-icon.png',
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  const cdp = await context.newCDPSession(page);
  // Playwright's own browser context is incognito, the one reason a test cannot change. Nothing
  // else is listed: in particular no service worker is needed.
  await expect
    .poll(async () => {
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      return installabilityErrors
        .map((error) => error.errorId)
        .filter((id) => id !== 'in-incognito');
    })
    .toEqual([]);
});

// ---------- the launch screen ----------

test.describe('the launch screen', () => {
  // Serving the page rewritten stops Vite's development client reaching its websocket; that, and
  // nothing else, is allowed to be logged.
  test.use({
    allowedConsoleErrors: { patterns: [/@vite\/client/] },
  });

  test('an installed app draws it from index.html until the script arrives', async ({ page }) => {
    await mockSignedOut(page);
    // The media condition cannot be emulated, so the page is served with it removed: this proves the
    // rule, the picture and the colours. That the screen is shown only when installed is the
    // browser's own `display-mode`. The installed app starts at sign-in: a visitor gets it rendered at
    // build time (audit UIQ-13), with nothing to wait for, and someone signed in gets the plain shell,
    // as every deep link does. The development server renders sign-in for everyone, so this opens
    // another address the shell serves.
    await page.route('**/main.js', () => new Promise<void>(() => undefined));
    await page.route('**/auth/register', async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback();
      const response = await route.fetch();
      const html = (await response.text()).replaceAll('(display-mode: standalone)', 'all');
      await route.fulfill({ response, body: html });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/auth/register', { waitUntil: 'commit' });
    await page.waitForSelector('app-root', { state: 'attached' });

    await expect
      .poll(() =>
        page.evaluate(() => {
          const before = getComputedStyle(document.querySelector('app-root')!, '::before');
          return [
            before.position,
            before.backgroundColor,
            before.backgroundImage.includes('icons/icon-192.png'),
          ];
        }),
      )
      .toEqual(['fixed', 'rgb(251, 250, 245)', true]);
  });
});

test('the app draws the same screen while it waits for the first answer, then Today, never the old bar', async ({
  page,
}) => {
  let answer!: () => void;
  const waiting = new Promise<void>((resolve) => (answer = resolve));
  await page.setViewportSize({ width: 390, height: 844 });
  await mockClient(page, {
    extra: {
      'GET /api/auth/me': async (route) => {
        await waiting;
        return json(route, 200, MAYA);
      },
    },
  });
  await page.goto('/me');

  const launch = page.getByRole('status').filter({ hasText: 'Loading TB Gym…' });
  await expect(launch).toBeVisible();
  const style = await launch.evaluate((element) => {
    const css = getComputedStyle(element);
    return [css.position, css.backgroundImage.includes('icons/icon-192.png')];
  });
  expect(style).toEqual(['fixed', true]);
  await expect(page.getByText('Checking session')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/r25c-launch-390.png' });

  answer();
  await expect(page.getByRole('heading', { name: 'Me', level: 1 })).toBeVisible();
  await expect(launch).toHaveCount(0);
});

// ---------- the coach's Founding coach badge (notes plan N3b) ----------

const FOUNDING = {
  'GET /api/client-profile/me/coach': (route: Route) =>
    json(route, 200, { name: 'Lea Haddad', foundingCoach: true }),
};

for (const [width, height, mode] of [
  [390, 844, 'system'],
  [1440, 900, 'system'],
  [390, 844, 'dark'],
  [1440, 900, 'dark'],
] as const) {
  test(`Me shows the coach’s Founding coach badge and its line at ${width}px, ${mode}`, async ({
    page,
  }) => {
    await openMe(page, { width, height, user: { preferredThemeMode: mode }, extra: FOUNDING });

    const coach = page.getByRole('link', { name: /Your coach.*Lea Haddad.*Founding coach/ });
    await expect(coach).toHaveAttribute('href', '/messages');
    await expect(coach.locator('app-status-pill')).toHaveText('Founding coach');
    await expect(coach.locator('.coach-founding')).toHaveText(
      'One of the first coaches on TB Gym. Not a check of qualifications',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: `test-results/n3b-me-founding-${width}-${mode}.png`,
      fullPage: true,
    });
  });
}

test('Me shows the badge on the plain card too, inside the card at 200% text', async ({ page }) => {
  await openMe(page, { messaging: 'NoEntitlement', extra: FOUNDING });
  const card = page.locator('.coach');
  await expect(card.locator('app-status-pill')).toHaveText('Founding coach');
  await expect(page.locator('a.coach')).toHaveCount(0);

  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(card.locator('.coach-founding')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  // The hero card hides what spills out of it, so the page's own check cannot see a clipped part.
  const outer = (await card.boundingBox())!;
  for (const part of [card.locator('app-status-pill'), card.locator('.coach-founding')]) {
    const inner = (await part.boundingBox())!;
    expect(inner.x).toBeGreaterThanOrEqual(outer.x - 0.5);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
  }
  await expectNoAxeViolations(page);
  await page.screenshot({ path: 'test-results/n3b-me-founding-plain-200.png', fullPage: true });
});

// ---------- what TB Gym shows about the coach (notes plan N4b) ----------

/** The coach's certificate lines the server shows this client, in the order TB Gym recorded them. */
const COACH_LINES = [
  {
    text: 'NASM CPT, 2019, shown to TB Gym on 1 Oct 2026',
    what: 'NASM CPT, 2019',
    shownOn: '2026-10-01',
  },
  {
    text: 'Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026',
    what: 'Owns Iron House gym in Hamra',
    shownOn: '2026-10-08',
  },
];

/** A line long enough to wrap on a phone, more so at 200% text. */
const LONG_LINE = {
  text: 'Owns Iron House gym in Hamra since 2015, with a strength floor, two lifting platforms and a turf lane, shown to TB Gym on 8 Oct 2026',
  what: 'Owns Iron House gym in Hamra since 2015, with a strength floor, two lifting platforms and a turf lane',
  shownOn: '2026-10-08',
};

/** The coach as the server answers with lines; the default mock above carries none. */
const coachWith = (lines: object[], foundingCoach = false) => ({
  'GET /api/client-profile/me/coach': (route: Route) =>
    json(route, 200, { name: 'Lea Haddad', foundingCoach, lines }),
});

/** The coach's card once read, not the place kept for it while it is read. */
const coachCard = (page: Page) => page.locator('.hero .coach:not(.coach--waiting)');

/**
 * The words of the lines that the card cuts across two rows: a column too narrow for a word breaks it
 * anywhere (`overflow-wrap: anywhere`), which keeps it inside the card but no longer reads as words.
 */
const cutWords = (lines: Locator) =>
  lines.evaluateAll((items) =>
    items.flatMap((item) => {
      const text = item.querySelector('bdi')?.firstChild;
      if (!(text instanceof Text)) return ['(no text)'];
      return Array.from(text.data.matchAll(/\S+/g)).flatMap((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        const rows = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
        return rows.size > 1 ? [word[0]] : [];
      });
    }),
  );

/**
 * Axe as a person meets Me: the lines push the rows below down, and a row the client's tab bar covers
 * at the first scroll is judged where a person reaches it (CLIENT-7). Anything else still fails.
 */
async function expectNoAxeViolationsWhereReached(page: Page) {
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

test.describe('what TB Gym shows about the coach (notes plan N4b)', () => {
  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [390, 844, 'dark'],
    [1440, 900, 'system'],
    [1440, 900, 'dark'],
  ] as const) {
    test(`Me shows the coach’s certificate lines under their name, inside the link, at ${width}px, ${mode}`, async ({
      page,
    }) => {
      await openMe(page, {
        width,
        height,
        user: { preferredThemeMode: mode },
        extra: coachWith(COACH_LINES),
      });

      // The lines join the card's name, and the card is still the way to Messages.
      const coach = page.getByRole('link', {
        name: /Your coach.*Lea Haddad.*NASM CPT, 2019, shown to TB Gym on 1 Oct 2026.*Owns Iron House gym in Hamra, shown to TB Gym on 8 Oct 2026.*Message/,
      });
      await expect(coach).toHaveAttribute('href', '/messages');
      const lines = coach.locator('[data-coach-line]');
      await expect(lines).toHaveText(COACH_LINES.map((line) => line.text));
      // Each is its sentence in a <bdi> and nothing else: no pill, no icon, no count.
      await expect(coach.locator('[data-coach-line] > bdi')).toHaveText(
        COACH_LINES.map((line) => line.text),
      );
      expect(await lines.evaluateAll((items) => items.map((item) => item.children.length))).toEqual(
        [1, 1],
      );
      await expect(coach.locator('app-status-pill')).toHaveCount(0);
      await expect(coach.locator('.coach-text app-icon, .coach-text svg')).toHaveCount(0);

      // Under the name, each on its own row, in quieter text than the name.
      const name = (await coach.locator('.coach-text strong').boundingBox())!;
      const first = (await lines.nth(0).boundingBox())!;
      const second = (await lines.nth(1).boundingBox())!;
      expect(first.y).toBeGreaterThanOrEqual(name.y + name.height - 0.5);
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 0.5);
      expect(Math.abs(first.x - name.x)).toBeLessThan(1);
      expect(Math.abs(second.x - name.x)).toBeLessThan(1);
      const [nameSize, lineSize] = await coach.evaluate((card) =>
        [card.querySelector('.coach-text strong')!, card.querySelector('[data-coach-line]')!].map(
          (element) => parseFloat(getComputedStyle(element).fontSize),
        ),
      );
      expect(lineSize).toBeLessThan(nameSize);

      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: `test-results/n4b-me-lines-${width}-${mode}.png`,
        fullPage: true,
      });
    });
  }

  test('the lines come after the Founding coach badge’s line, at 390px', async ({ page }) => {
    await openMe(page, { extra: coachWith(COACH_LINES, true) });

    const coach = page.getByRole('link', {
      name: /Your coach.*Lea Haddad.*Founding coach.*One of the first coaches on TB Gym.*NASM CPT, 2019.*Owns Iron House gym in Hamra/,
    });
    await expect(coach).toHaveAttribute('href', '/messages');
    // The one pill is the badge's own.
    await expect(coach.locator('app-status-pill')).toHaveText('Founding coach');
    await expect(coach.locator('[data-coach-line]')).toHaveText(
      COACH_LINES.map((line) => line.text),
    );
    const founding = (await coach.locator('.coach-founding').boundingBox())!;
    const first = (await coach.locator('[data-coach-line]').first().boundingBox())!;
    expect(first.y).toBeGreaterThanOrEqual(founding.y + founding.height - 0.5);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolationsWhereReached(page);
    await page.screenshot({ path: 'test-results/n4b-me-lines-founding-390.png', fullPage: true });
  });

  for (const messaging of ['Granted', 'NoEntitlement'] as const) {
    const card = messaging === 'Granted' ? 'link' : 'plain card';

    test(`the lines stay inside the ${card} at 200% text`, async ({ page }) => {
      await openMe(page, { messaging, extra: coachWith([COACH_LINES[0], LONG_LINE]) });
      const coach = coachCard(page);
      const lines = coach.locator('[data-coach-line]');
      await expect(lines).toHaveText([COACH_LINES[0].text, LONG_LINE.text]);
      await expect(page.locator('a.coach')).toHaveCount(messaging === 'Granted' ? 1 : 0);

      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await expect(lines.last()).toBeVisible();
      await expectNoHorizontalOverflow(page);
      // The hero card hides what spills out of it, so the page's own check cannot see a clipped line.
      const outer = (await coach.boundingBox())!;
      for (const line of await lines.all()) {
        const inner = (await line.boundingBox())!;
        expect(inner.x).toBeGreaterThanOrEqual(outer.x - 0.5);
        expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
        expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
      }
      const hero = (await page.locator('.hero').boundingBox())!;
      expect(outer.x + outer.width).toBeLessThanOrEqual(hero.x + hero.width + 0.5);
      expect(outer.y + outer.height).toBeLessThanOrEqual(hero.y + hero.height + 0.5);
      // And they still read as words: the column beside the face (and Message, on the link) keeps
      // room for a whole word, so none is cut across two rows. Soft, so the still shows a failure.
      expect.soft(await cutWords(lines)).toEqual([]);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: `test-results/n4b-me-lines-200-${messaging === 'Granted' ? 'link' : 'plain'}.png`,
        fullPage: true,
      });
    });
  }

  // With an empty list the server sends today, the card is the one the pixel guards above hold, to
  // the pixel: no wrapper, no hidden comma, nothing.
  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [1440, 900, 'system'],
    [390, 844, 'dark'],
  ] as const) {
    test(`a coach with no lines to show draws Me's card as before at ${width}px, ${mode}`, async ({
      page,
    }) => {
      await openMe(page, {
        width,
        height,
        user: { preferredThemeMode: mode },
        extra: coachWith([]),
      });
      await expect(page.getByRole('link', { name: /Your coach.*Lea Haddad/ })).toBeVisible();
      expect(
        await page
          .locator('a.coach .coach-text > *')
          .evaluateAll((children) =>
            children.map((child) => `${child.tagName}.${child.className}`),
          ),
      ).toEqual(['SPAN.coach-label', 'SPAN.tb-visually-hidden', 'STRONG.']);
      await expect(page.locator('.hero')).toHaveScreenshot(`me-coach-card-${width}-${mode}.png`);
    });
  }
});

// ---------- a self-directed trainee of TB Gym's own space (notes plan N9a2) ----------

/** TB Gym's own coaching space, whose trainees sign up with no coach. */
const HOUSE = {
  ...ATLAS,
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

/**
 * Training alone, as the house gives it, and the trainee's own profile says they coach themselves, on Free
 * (CX03b2: Me's card names the plan).
 */
const TRAINEE: Record<string, Handler> = {
  'GET /api/client-access/me': (route) =>
    json(
      route,
      200,
      FEATURES.map((feature) => ({
        feature,
        isAllowed: feature === 'Training',
        reason: feature === 'Training' ? 'Granted' : 'NoEntitlement',
      })),
    ),
  'GET /api/client-profile/me': (route) =>
    json(route, 200, finishedProfile({ selfDirected: true, houseTier: 'Free' })),
};

test.describe('a self-directed trainee of TB Gym’s own space (notes plan N9a2)', () => {
  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [1440, 900, 'system'],
    [390, 844, 'dark'],
  ] as const) {
    test(`Me at ${width}px, ${mode}, names their plan where a coach would be, as no link, and never asks for a coach`, async ({
      page,
    }) => {
      const coachReads: string[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/client-profile/me/coach') {
          coachReads.push(request.url());
        }
      });
      await openMe(page, {
        width,
        height,
        memberships: [HOUSE],
        user: { preferredThemeMode: mode },
        extra: TRAINEE,
      });

      const card = page.locator('.hero .coach[data-self-directed]');
      // The plan's name and its line, in place of "Self-directed" and the space's name (CX03b2).
      await expect(card.locator('.coach-text')).toHaveText('Free · training with TB Gym');
      // A self-directed reader's plans are Membership (CX02b); a coach's client keeps My plan.
      await expect(page.getByRole('link', { name: /^Membership/ })).toHaveAttribute(
        'href',
        '/plan',
      );
      await expect(page.getByRole('link', { name: /My plan/ })).toHaveCount(0);
      await expect(card.locator('.coach-label')).toHaveCount(0);
      await expect(card.locator('strong[data-house-tier]')).toHaveText(
        'Free · training with TB Gym',
      );
      await expect(card).not.toContainText('Self-directed');
      await expect(card).not.toContainText('TB Gym coaching space');
      await expect(card.locator('app-avatar')).toHaveText('TB');
      // Who at TB Gym sees what they log (D6), inside the card after the plan.
      await expect(card.locator('[data-who-sees]')).toHaveText(
        'TB Gym’s coach can see what you log: workouts, weigh-ins, measurements and photos.',
      );
      // Nobody's staff stands here: no Message, no badge and no certificate line.
      await expect(page.locator('a.coach')).toHaveCount(0);
      await expect(card.locator('.coach-action, app-status-pill, [data-coach-line]')).toHaveCount(
        0,
      );
      await expect(page.locator('a[href="/messages"]')).toHaveCount(0);
      expect(coachReads).toEqual([]);
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`n9a2-me-trainee-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }

  test('Me keeps the trainee’s card inside the page at 200% text', async ({ page }) => {
    await openMe(page, { memberships: [HOUSE], extra: TRAINEE });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const card = page.locator('.hero .coach[data-self-directed]');
    await expect(card.locator('strong')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    // The hero card hides what spills out of it, so the page's own check cannot see a clipped name.
    const outer = (await card.boundingBox())!;
    for (const inner of [card.locator('strong'), card.locator('[data-who-sees]')]) {
      const box = (await inner.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(outer.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
      expect(box.y + box.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
    }
  });

  for (const [tier, line] of [
    ['ProPlus', 'Pro · TB Gym’s programs and meal plans'],
    [null, 'Training with TB Gym'],
  ] as const) {
    test(`Me names ${tier ? 'Pro' : 'no plan'} on a trainee’s card as “${line}” (CX03b2)`, async ({
      page,
    }) => {
      await openMe(page, {
        memberships: [HOUSE],
        extra: {
          ...TRAINEE,
          'GET /api/client-profile/me': (route) =>
            json(route, 200, finishedProfile({ selfDirected: true, houseTier: tier })),
        },
      });

      const card = page.locator('.hero .coach[data-self-directed]');
      await expect(card.locator('strong[data-house-tier]')).toHaveText(line);
      await expect(card.locator('app-avatar')).toHaveText('TB');
      await expect(card.locator('[data-who-sees]')).toBeVisible();
      await expect(card).not.toContainText('Pro+');
      await expectNoHorizontalOverflow(page);
    });
  }

  test('Me’s Close your account says a trainee leaves TB Gym and any coach they have (CX03b2)', async ({
    page,
  }) => {
    await openMe(page, { memberships: [HOUSE], extra: TRAINEE });

    const close = page.getByRole('region', { name: 'Close your account' });
    await close.scrollIntoViewIfNeeded();
    await expect(close.locator('.close-lead')).toHaveText(
      'Leave TB Gym and any coach you have, and erase your details. You can’t undo this.',
    );
    await close.getByRole('button', { name: 'Close your TB Gym account' }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByText(
        'You stop training with TB Gym, and any coach you have elsewhere is told you left.',
      ),
    ).toBeVisible();
    await expect(dialog.getByText('You leave every coaching space')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});

// ---------- a trainee of the house whom Max coaches, and one on Free (notes plan N9c5b) ----------

/** TB Gym's coach for a Max trainee, as the coach's read names them. */
const HOUSE_COACH = 'Joelle Nassar';

/**
 * Max's four features granted, and a profile that is the house's (`selfDirected`) and coached by it
 * (`coachedByTheHouse`, N9c5a), with the Health step open.
 */
const MAX_TRAINEE: Record<string, Handler> = {
  'GET /api/client-access/me': (route) =>
    json(
      route,
      200,
      FEATURES.map((feature) => ({
        feature,
        isAllowed: feature !== 'ResourceLibrary',
        reason: feature !== 'ResourceLibrary' ? 'Granted' : 'NoEntitlement',
      })),
    ),
  'GET /api/client-profile/me': (route) =>
    json(
      route,
      200,
      finishedProfile({ selfDirected: true, coachedByTheHouse: true, healthStepOpen: true }),
    ),
  'GET /api/client-profile/me/coach': (route) =>
    json(route, 200, { name: HOUSE_COACH, foundingCoach: false, lines: [] }),
};

/** A trainee on Free alone: the house's, coached by nobody, the Health step closed (N9c5a). */
const FREE_TRAINEE: Record<string, Handler> = {
  ...TRAINEE,
  'GET /api/client-profile/me': (route) =>
    json(
      route,
      200,
      finishedProfile({
        selfDirected: true,
        coachedByTheHouse: false,
        healthStepOpen: false,
        houseTier: 'Free',
      }),
    ),
};

test.describe('a trainee of the house whom Max coaches, on Me (notes plan N9c5b)', () => {
  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [1440, 900, 'system'],
    [390, 844, 'dark'],
  ] as const) {
    test(`Me at ${width}px, ${mode}, reads their coach as a coach’s client does, with Message`, async ({
      page,
    }) => {
      const coachReads: string[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/client-profile/me/coach') {
          coachReads.push(request.url());
        }
      });
      await openMe(page, {
        width,
        height,
        memberships: [HOUSE],
        user: { preferredThemeMode: mode },
        extra: MAX_TRAINEE,
      });

      const coach = page.getByRole('link', { name: /Your coach.*Joelle Nassar.*Message/ });
      await expect(coach).toHaveAttribute('href', '/messages');
      await expect(coach.locator('.coach-label')).toHaveText('Your coach');
      await expect(coach.locator('.coach-text strong')).toHaveText(HOUSE_COACH);
      await expect(coach.locator('.coach-action')).toHaveText('Message');
      await expect(page.getByRole('link', { name: /^Membership/ })).toHaveAttribute(
        'href',
        '/plan',
      );
      await expect(page.locator('[data-self-directed]')).toHaveCount(0);
      await expect(page.getByText('Self-directed')).toHaveCount(0);
      expect(coachReads).toHaveLength(1);
      // The Health step is open on Max: My profile's row names it, as for a coach's client.
      await expect(page.getByRole('link', { name: /My profile/ }).locator('small')).toHaveText(
        'Your goals, health details and contact info',
      );
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c5b-me-max-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }

  test.describe('whose coach left', () => {
    test.use({
      allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/client-profile\/me\/coach/] },
    });

    test('Me at 390px reads N9d2’s Waiting for a new coach, with nothing to write to', async ({
      page,
    }) => {
      await openMe(page, {
        memberships: [HOUSE],
        extra: {
          ...MAX_TRAINEE,
          'GET /api/client-profile/me/coach': (route) => json(route, 404, { title: 'Not Found' }),
        },
      });

      const card = page.locator('[data-waiting-coach]');
      await expect(card).toHaveText(
        /Your coach\s*,?\s*Waiting for a new coach\.?\s*Your coaching space will tell you when you have one\./,
      );
      await expect(page.locator('a.coach, [data-self-directed]')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
    });
  });

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`a trainee on Free keeps Me’s self-directed card at ${width}px, and reads Your answers where My profile was (CX13b2)`, async ({
      page,
    }) => {
      const coachReads: string[] = [];
      page.on('request', (request) => {
        if (new URL(request.url()).pathname === '/api/client-profile/me/coach') {
          coachReads.push(request.url());
        }
      });
      await openMe(page, { width, height, memberships: [HOUSE], extra: FREE_TRAINEE });

      const card = page.locator('.hero .coach[data-self-directed]');
      await expect(card.locator('.coach-text')).toHaveText('Free · training with TB Gym');
      // A self-directed reader's plans are Membership (CX02b); a coach's client keeps My plan.
      await expect(page.getByRole('link', { name: /^Membership/ })).toHaveAttribute(
        'href',
        '/plan',
      );
      await expect(page.getByRole('link', { name: /My plan/ })).toHaveCount(0);
      await expect(page.locator('a.coach')).toHaveCount(0);
      expect(coachReads).toEqual([]);
      // Off Max, their profile is their answers, with no set-up (CX13b2).
      await expect(page.getByRole('link', { name: /My profile/ })).toHaveCount(0);
      const profile = page.getByRole('link', { name: /^Your answers/ });
      await expect(profile).toHaveAttribute('href', '/profile');
      await expect(profile.locator('small')).toHaveText('What you told TB Gym, and your details');
      await expect(profile).toHaveAccessibleName(
        /^Your answers\s*,\s*What you told TB Gym, and your details$/,
      );
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c5b-me-free-${width}.png`),
        fullPage: true,
      });
    });
  }

  test('Me ends Account with Get help, which opens the page (CX17b1)', async ({ page }) => {
    await openMe(page, { memberships: [HOUSE], extra: FREE_TRAINEE });
    const account = page.getByRole('region', { name: 'Account' });
    await expect(account.locator('a.row strong')).toHaveText([
      'Membership',
      'Your answers',
      'Notifications',
      'Password and security',
      'Get help',
    ]);
    const row = account.getByRole('link', { name: /^Get help/ });
    await expect(row).toHaveAttribute('href', '/get-help');
    await expect(row).toHaveAccessibleName(
      /^Get help\s*,\s*If food or training feels out of control$/,
    );
    await expect(row.locator('app-icon[name="info"]')).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolationsWhereReached(page);
    await row.click();
    await expect(page).toHaveURL('/get-help');
    await expect(page.getByRole('heading', { level: 1, name: 'Get help' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Call 1564' })).toHaveAttribute('href', 'tel:1564');
    await page.screenshot({
      path: test.info().outputPath('cx17b1b-me-get-help-390.png'),
      fullPage: true,
    });
  });
});

// ---------- a self-directed trainee's My plan: Free, the plans TB Gym sells, the ask (notes plan N9c2) ----------

/** Free, as `GET /api/client-plan/me` gives it to a trainee of the house (N9b1). */
const FREE = { name: 'Free', since: '2026-10-01', status: 'Active', features: ['Training'] };

/** The house's Whish number, in the form the House page keeps it. */
const WHISH = '+961 70 123456';

/** Two options of one of the house's paid plans, as `GET /api/house-plans/me` lists them. */
const PRO_4_WEEKS = {
  offerId: '00000000-0000-4000-8000-0000000000e1',
  productId: '00000000-0000-4000-8000-0000000000e0',
  tier: 'ProPlus',
  name: 'Pro+',
  description: 'A program TB Gym writes for you, changed every block, and a check-in each week.',
  optionLabel: '4 weeks',
  priceAmount: 47.5 as number | string,
  priceCurrency: 'USD',
  durationCount: 4,
  durationUnit: 'Week',
  features: ['Training', 'CheckIns'],
};
const PRO_TWO_BLOCKS = {
  ...PRO_4_WEEKS,
  offerId: '00000000-0000-4000-8000-0000000000e2',
  optionLabel: 'Two blocks',
  priceAmount: '89.75',
  durationCount: 8,
};

const ASK_ID = '00000000-0000-4000-8000-0000000000a1';

/** An ask of one option, as the house's read carries it. */
function askOf(offer: typeof PRO_4_WEEKS, overrides: object = {}): Record<string, unknown> {
  return {
    id: ASK_ID,
    offerId: offer.offerId,
    tier: 'ProPlus',
    planName: offer.name,
    optionLabel: offer.optionLabel,
    priceAmount: offer.priceAmount,
    priceCurrency: offer.priceCurrency,
    durationCount: offer.durationCount,
    durationUnit: offer.durationUnit,
    askedOn: '2026-10-15',
    state: 'Asked',
    moneySent: null,
    outcome: null,
    ...overrides,
  };
}

/** An ask TB Gym booked, with the plan it started, and one it closed with a reason the trainee reads. */
const BOOKED = askOf(PRO_4_WEEKS, {
  id: '00000000-0000-4000-8000-0000000000a2',
  askedOn: '2026-10-01',
  state: 'Booked',
  moneySent: { whishName: 'Rima Aboud', whishNumber: '+961 71 234567', sentOn: '2026-10-01' },
  outcome: {
    kind: 'Booked',
    decidedOn: '2026-10-02',
    reason: null,
    enrollmentId: '00000000-0000-4000-8000-0000000000c9',
    planStartDate: '2026-10-02',
    planLastDay: '2026-10-29',
    decidedByName: null,
  },
});
const CLOSED = askOf(PRO_TWO_BLOCKS, {
  id: '00000000-0000-4000-8000-0000000000a3',
  askedOn: '2026-08-10',
  state: 'Closed',
  outcome: {
    kind: 'Closed',
    decidedOn: '2026-08-20',
    reason: 'No money came from that Whish account. Ask again once it is sent.',
    enrollmentId: null,
    planStartDate: null,
    planLastDay: null,
    decidedByName: null,
  },
});

/** The plan BOOKED started, as the trainee's own plans list it. */
const BOOKED_PLAN = {
  id: '00000000-0000-4000-8000-0000000000c9',
  name: 'Pro+',
  optionLabel: '4 weeks',
  description: PRO_4_WEEKS.description,
  startDate: '2026-10-02',
  lastDay: '2026-10-29',
  cancelledOn: null,
  status: 'Active',
  features: ['Training', 'CheckIns'],
};

interface HouseRead {
  asksOpen: boolean;
  whishNumber: string | null;
  plans: object[];
  asks: object[];
  /** TB Gym's WhatsApp (CX02a2); absent reads as none. */
  contact?: { whatsAppNumber: string; hours: string | null } | null;
}

const ASKS_OFF: HouseRead = { asksOpen: false, whishNumber: null, plans: [], asks: [] };
/** Asks closed with Pro on sale, as the server reads it before the Whish account exists (CX16a). */
const ASKS_CLOSED_ON_SALE: HouseRead = { ...ASKS_OFF, plans: [PRO_4_WEEKS, PRO_TWO_BLOCKS] };
const ASKS_ON: HouseRead = {
  asksOpen: true,
  whishNumber: WHISH,
  plans: [PRO_4_WEEKS, PRO_TWO_BLOCKS],
  asks: [],
};

/** Free's row on Membership, as FREE reads on 15 Oct (CX02b). */
const FREE_LINE = 'Free · no end date · since Thu 1 Oct';

test('with asks closed, Membership’s prices and “Paying opens soon” follow dark mode and stay on the screen at 200% text', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openTraineePlan(page, { house: ASKS_CLOSED_ON_SALE });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  const offer = page.getByRole('article', { name: 'Pro+' });
  await expect(offer.locator('[data-paying-soon]')).toHaveText([
    'Paying opens soon',
    'Paying opens soon',
  ]);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolationsWhereReached(page);
  await page.screenshot({
    path: test.info().outputPath('cx16b-plan-asks-closed-390-dark-200.png'),
    fullPage: true,
  });
});

/** A trainee of the house on Membership: their plans with Free, and what the house sells, read from `house`. */
async function openTraineePlan(
  page: Page,
  options: {
    width?: number;
    height?: number;
    plans?: object[];
    house?: HouseRead | (() => HouseRead);
    extra?: Record<string, Handler>;
    /** The signed-in account, e.g. its light or dark choice (N9c5b). */
    user?: Partial<User>;
  } = {},
) {
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  const house = options.house ?? ASKS_OFF;
  await mockClient(page, {
    memberships: [HOUSE],
    user: options.user,
    extra: {
      ...TRAINEE,
      'GET /api/client-plan/me': (route) =>
        json(route, 200, {
          today: '2026-10-15',
          plans: options.plans ?? [],
          coachName: null,
          renewal: null,
          tier: 'Free',
          free: FREE,
        }),
      'GET /api/house-plans/me': (route) =>
        json(route, 200, {
          today: '2026-10-15',
          ...(typeof house === 'function' ? house() : house),
        }),
      ...(options.extra ?? {}),
    },
  });
  await page.goto('/plan');
  await expect(page.getByRole('heading', { name: 'Membership', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: FREE_LINE })).toBeVisible();
  await waitForFonts(page);
}

test('a coach’s client never reads what TB Gym sells on My plan', async ({ page }) => {
  const houseReads: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/house-plans/')) {
      houseReads.push(request.url());
    }
  });
  await openPlan(page, [ONLINE_COACHING]);

  await expect(page.getByRole('region', { name: /Online Coaching/ })).toBeVisible();
  await expect(page.getByText('What’s in your plan and the dates it runs.')).toBeVisible();
  await expect(page.locator('[data-free], [data-open-ask], [data-plans-to-add]')).toHaveCount(0);
  expect(houseReads).toEqual([]);
});

test.describe('a self-directed trainee’s Membership (notes plan N9c2, CX02b)', () => {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}px, with asks switched off, shows Free as a plan with no end, and nothing to buy`, async ({
      page,
    }) => {
      await openTraineePlan(page, { width, height });

      await expect(
        page.getByText('What you train on with TB Gym, and the dates each plan runs.'),
      ).toBeVisible();
      // Free is one row (CX02b): its name, no end and since when, then what it holds in a sentence.
      const free = page.getByRole('region', { name: FREE_LINE });
      await expect(free.getByRole('heading', { name: FREE_LINE, level: 2 })).toBeVisible();
      await expect(
        free.getByText(
          'Your own workouts from TB Gym’s exercises. It keeps running beside any plan you add.',
        ),
      ).toBeVisible();
      await expect(free).not.toContainText(/days left|Ends /);
      await expect(page).toHaveTitle('Membership | TB Gym');
      await expect(page.getByRole('heading', { name: 'Membership', level: 1 })).toBeFocused();
      await expect(page.locator('[data-plans-to-add]')).toHaveCount(0);
      await expect(page.getByText('Pay by Whish.', { exact: false })).toHaveCount(0);
      await expect(page.getByText('No plan yet')).toHaveCount(0);
      await expect(page.getByText('Your coach will put your plan here.')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c2-plan-asks-off-${width}.png`),
        fullPage: true,
      });
    });

    test(`at ${width}px, with asks closed, lists Pro’s options and prices with “Paying opens soon”, and nothing to ask`, async ({
      page,
    }) => {
      const writes: string[] = [];
      // Any write to the API: an ask, a money-sent, anything (the chat hub's handshake is not one).
      page.on('request', (request) => {
        const path = new URL(request.url()).pathname;
        if (request.method() !== 'GET' && path.startsWith('/api/')) writes.push(path);
      });
      await openTraineePlan(page, { width, height, house: ASKS_CLOSED_ON_SALE });

      const add = page.getByRole('region', { name: 'Plans you can add' });
      const offer = add.getByRole('article', { name: 'Pro+' });
      await expect(offer.locator('.option-text')).toHaveText([
        '4 weeks USD 47.50',
        'Two blocks 8 weeks USD 89.75',
      ]);
      await expect(offer.locator('[data-paying-soon]')).toHaveText([
        'Paying opens soon',
        'Paying opens soon',
      ]);
      await expect(add.getByRole('button')).toHaveCount(0);
      await expect(page.getByText(/Ask for/)).toHaveCount(0);
      await expect(page.getByText(WHISH)).toHaveCount(0);
      // Nothing can be paid yet, so the heading has no "Pay by Whish" under it (T24b1).
      await expect(add.getByText('Pay by Whish.', { exact: false })).toHaveCount(0);
      await expect(offer.getByRole('link', { name: 'See the programs' })).toHaveAttribute(
        'href',
        '/training/house-programs',
      );
      await offer.locator('.option').first().click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(writes).toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`cx16b-plan-asks-closed-${width}.png`),
        fullPage: true,
      });
    });

    test(`at ${width}px, with asks switched on, lists one plan’s two options, each with its own Ask for`, async ({
      page,
    }) => {
      await openTraineePlan(page, { width, height, house: ASKS_ON });

      const add = page.getByRole('region', { name: 'Plans you can add' });
      await expect(
        add.getByText(
          'Pay by Whish. A plan starts once TB Gym has your money, or when your current plan ends if that is later. Free keeps running underneath.',
        ),
      ).toBeVisible();
      const offer = add.getByRole('article', { name: 'Pro+' });
      await expect(offer.getByRole('heading', { name: 'Pro+', level: 3 })).toBeVisible();
      await expect(offer.getByText(PRO_4_WEEKS.description)).toBeVisible();
      await expect(offer.locator('[data-adds]')).toHaveText(
        'Adds to Free: TB Gym’s programs, one at a time. Also includes Check-ins.',
      );
      await expect(offer.getByRole('link', { name: 'See the programs' })).toHaveAttribute(
        'href',
        '/training/house-programs',
      );
      await expect(offer.locator('.option-text')).toHaveText([
        '4 weeks USD 47.50',
        'Two blocks 8 weeks USD 89.75',
      ]);
      await expect(offer.getByRole('button')).toHaveText(['Ask for 4 weeks', 'Ask for Two blocks']);
      // Each name starts with the words on its button, so voice control finds it (WCAG 2.5.3).
      await expect(
        offer.getByRole('button', { name: 'Ask for 4 weeks, Pro+', exact: true }),
      ).toBeVisible();
      await expect(
        offer.getByRole('button', { name: 'Ask for Two blocks, Pro+', exact: true }),
      ).toBeVisible();
      // Free first, then what can be added.
      const order = await page
        .locator('[data-free], [data-plans-to-add]')
        .evaluateAll((nodes) => nodes.map((node) => node.hasAttribute('data-free')));
      expect(order).toEqual([true, false]);
      await expectNoHorizontalOverflow(page);
      // The last Ask for may sit under the dock at the first scroll: checked where a person reaches it.
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c2-plan-asks-on-${width}.png`),
        fullPage: true,
      });
    });

    test(`at ${width}px, lists the asks TB Gym booked or closed after the plan it booked`, async ({
      page,
    }) => {
      await openTraineePlan(page, {
        width,
        height,
        plans: [BOOKED_PLAN],
        house: { ...ASKS_ON, asks: [BOOKED, CLOSED] },
      });

      await expect(
        page.getByRole('region', { name: 'Pro+ 4 weeks · Fri 2 Oct – Thu 29 Oct' }),
      ).toBeVisible();
      const earlier = page.getByRole('region', { name: 'Earlier asks' });
      const rows = earlier.locator('li.earlier-ask');
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0).locator('.ask-name')).toHaveText('Pro+, 4 weeks');
      await expect(rows.nth(0).locator('app-status-pill')).toHaveText('Booked');
      await expect(rows.nth(0)).toContainText('USD 47.50 · asked Thu 1 Oct');
      await expect(rows.nth(0)).toContainText('Booked Fri 2 Oct: runs Fri 2 Oct – Thu 29 Oct.');
      await expect(rows.nth(1).locator('.ask-name')).toHaveText('Pro+, Two blocks');
      await expect(rows.nth(1).locator('app-status-pill')).toHaveText('Closed');
      await expect(rows.nth(1)).toContainText('USD 89.75 · asked Mon 10 Aug');
      await expect(rows.nth(1)).toContainText('TB Gym closed this ask on Thu 20 Aug.');
      await expect(rows.nth(1).locator('.ask-reason')).toHaveText(
        'No money came from that Whish account. Ask again once it is sent.',
      );
      // The paid plan, Free, what can be added, then the asks of before.
      const order = await page
        .locator('section.plan, [data-free], [data-plans-to-add], [data-earlier-asks]')
        .evaluateAll((nodes) =>
          nodes.map((node) =>
            node.hasAttribute('data-free')
              ? 'free'
              : node.hasAttribute('data-plans-to-add')
                ? 'add'
                : node.hasAttribute('data-earlier-asks')
                  ? 'earlier'
                  : 'plan',
          ),
        );
      expect(order).toEqual(['plan', 'free', 'add', 'earlier']);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c2-plan-earlier-asks-${width}.png`),
        fullPage: true,
      });
    });
  }

  test('asks for an option, then says the money was sent, and the card follows each step', async ({
    page,
  }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const asks: Record<string, unknown>[] = [];
    const sent: { ask: unknown[]; paid: unknown[] } = { ask: [], paid: [] };
    await openTraineePlan(page, {
      house: () => ({ ...ASKS_ON, asks }),
      extra: {
        'POST /api/house-plans/me/asks': (route) => {
          sent.ask.push(route.request().postDataJSON());
          const ask = askOf(PRO_TWO_BLOCKS);
          asks.unshift(ask);
          return json(route, 201, ask);
        },
        [`POST /api/house-plans/me/asks/${ASK_ID}/money-sent`]: (route) => {
          const body = route.request().postDataJSON() as { whishName: string; whishNumber: string };
          sent.paid.push(body);
          asks[0] = {
            ...asks[0],
            state: 'MoneySent',
            moneySent: {
              whishName: body.whishName,
              whishNumber: body.whishNumber,
              sentOn: '2026-10-15',
            },
          };
          return json(route, 200, asks[0]);
        },
      },
    });

    await page.getByRole('button', { name: 'Ask for Two blocks, Pro+' }).click();
    const confirm = page.getByRole('dialog', { name: 'Ask for Pro+' });
    await expect(confirm).toBeVisible();
    await expect(confirm.locator('[data-ask-choice]')).toHaveText(
      'Two blocks · 8 weeks · USD 89.75',
    );
    await expect(
      confirm.getByText(
        'You pay TB Gym by Whish, then tell us here. The plan starts once TB Gym has your money, or when your current plan ends if that is later. Free keeps running underneath.',
      ),
    ).toBeVisible();
    await expect(
      confirm.getByText('You can ask for something else once TB Gym books or closes this ask.'),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('n9c2-plan-ask-sheet-390.png') });
    await confirm.getByRole('button', { name: 'Ask for it' }).click();

    await expect(confirm).toHaveCount(0);
    expect(sent.ask).toEqual([{ offerId: PRO_TWO_BLOCKS.offerId }]);
    const card = page.getByRole('region', {
      name: 'Your ask Pro+, Two blocks · USD 89.75 for 8 weeks',
    });
    await expect(card.getByText('Waiting for your payment', { exact: true })).toBeVisible();
    const news = card.getByRole('status');
    await expect(news).toHaveText('Asked. Send the money by Whish, then tell TB Gym here.');
    await expect(news).toBeFocused();
    await expect(
      card.getByText(`Send USD 89.75 by Whish to ${WHISH}, then tell TB Gym you sent it.`),
    ).toBeVisible();
    await expect(
      card.getByText('Nothing changes until TB Gym books it. Free keeps running.'),
    ).toBeVisible();
    // One ask at a time: nothing more to ask for until TB Gym books or closes this one.
    await expect(page.locator('[data-plans-to-add]')).toHaveCount(0);
    // The ask, then Free's row.
    const order = await page
      .locator('section.plan, [data-free]')
      .evaluateAll((nodes) => nodes.map((node) => node.hasAttribute('data-open-ask')));
    expect(order).toEqual([true, false]);

    await card.getByRole('button', { name: 'Copy the Whish number' }).click();
    await expect(page.getByText('Copied the Whish number.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(WHISH);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-asked-390.png'),
      fullPage: true,
    });

    await card.getByRole('button', { name: 'I’ve paid' }).click();
    const paid = page.getByRole('dialog', { name: 'I’ve paid' });
    await expect(
      paid.getByText(
        'Tell TB Gym which Whish account the USD 89.75 came from, so they can find it.',
      ),
    ).toBeVisible();
    await expect(paid.getByText('You can say this once for this ask.')).toBeVisible();
    await paid.getByRole('button', { name: 'Send' }).click();
    await expect(
      paid.getByText('Enter the name on the Whish account you sent the money from.'),
    ).toBeVisible();
    await expect(paid.getByLabel('Name on your Whish account')).toBeFocused();
    expect(sent.paid).toEqual([]);
    await paid.getByLabel('Name on your Whish account').fill('  Rima   Aboud ');
    await paid.getByLabel('Your Whish number').fill(' +961   71 234567 ');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('n9c2-plan-paid-sheet-390.png') });
    await paid.getByRole('button', { name: 'Send' }).click();

    await expect(paid).toHaveCount(0);
    expect(sent.paid).toEqual([{ whishName: 'Rima Aboud', whishNumber: '+961 71 234567' }]);
    await expect(card.getByText('Money sent', { exact: true })).toBeVisible();
    await expect(news).toHaveText(
      'You said you sent it on Thu 15 Oct from Rima Aboud, +961 71 234567.',
    );
    await expect(news).toBeFocused();
    await expect(
      card.getByText(
        'TB Gym checks its Whish account by hand and books your plan once the money is there. You’ll get a notification when it does.',
      ),
    ).toBeVisible();
    await expect(card.getByRole('button')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-money-sent-390.png'),
      fullPage: true,
    });
  });

  test('at 1440px, the open ask leads with the Whish number to send the money to', async ({
    page,
  }) => {
    await openTraineePlan(page, {
      width: 1440,
      height: 900,
      plans: [BOOKED_PLAN],
      house: { ...ASKS_ON, asks: [askOf(PRO_4_WEEKS), CLOSED] },
    });

    // The option's name is its length, so the card says the length once.
    const card = page.getByRole('region', {
      name: 'Your ask Pro+, 4 weeks · USD 47.50',
      exact: true,
    });
    await expect(card.getByRole('button', { name: 'I’ve paid' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Copy the Whish number' })).toBeVisible();
    await expect(page.locator('[data-plans-to-add]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-asked-1440.png'),
      fullPage: true,
    });
  });

  test('the trainee’s page keeps inside the screen at 200% text', async ({ page }) => {
    await openTraineePlan(page, {
      plans: [BOOKED_PLAN],
      house: { ...ASKS_ON, asks: [askOf(PRO_4_WEEKS), BOOKED, CLOSED] },
    });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expect(page.getByRole('region', { name: /^Your ask/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Earlier asks' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-200-percent-390.png'),
      fullPage: true,
    });
  });

  test('the Ask sheet scrolls from the keyboard at 200% text, its words being one focusable region', async ({
    page,
  }) => {
    await openTraineePlan(page, { house: ASKS_ON });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await page.getByRole('button', { name: 'Ask for Two blocks, Pro+' }).click();
    const confirm = page.getByRole('dialog', { name: 'Ask for Pro+' });
    const words = confirm.getByRole('region', { name: 'The plan you ask for' });
    await expect(words).toContainText('Free keeps running underneath.');
    await expect(words).toHaveAttribute('tabindex', '0');
    // The words outgrow the sheet at 200% text, so its body scrolls: the region is how a keyboard does it.
    const body = confirm.locator('.tb-modal__body');
    await expect
      .poll(() => body.evaluate((element) => element.scrollHeight > element.clientHeight))
      .toBe(true);
    await words.focus();
    await expect(words).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-ask-sheet-200-percent-390.png'),
    });
  });

  test('a 20-digit Whish number wraps inside the card at 200% text, never cut off', async ({
    page,
  }) => {
    const long = '96170123456789012345';
    const asks: Record<string, unknown>[] = [askOf(PRO_TWO_BLOCKS)];
    await openTraineePlan(page, { house: () => ({ ...ASKS_ON, whishNumber: long, asks }) });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    // The card clips what overflows it, so the page never scrolls sideways: the number's own edges are read.
    const inside = async () => {
      const card = page.locator('[data-open-ask] .plan-head');
      const box = (await card.boundingBox())!;
      const numbers = card.locator('.whish-number');
      await expect(numbers).not.toHaveCount(0);
      for (const number of await numbers.all()) {
        const edge = await number.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            right: rect.right,
            scroll: element.scrollWidth - element.clientWidth,
          };
        });
        expect(edge.left).toBeGreaterThanOrEqual(box.x);
        expect(edge.right).toBeLessThanOrEqual(box.x + box.width);
        expect(edge.scroll).toBeLessThanOrEqual(0);
      }
    };
    await expect(page.locator('[data-open-ask] strong.whish-number')).toHaveText(long);
    await inside();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-long-whish-200-percent-390.png'),
      fullPage: true,
    });

    // The trainee's own 20-digit number, once they said they sent the money from it.
    asks[0] = {
      ...asks[0],
      state: 'MoneySent',
      moneySent: { whishName: 'Rima Aboud', whishNumber: long, sentOn: '2026-10-15' },
    };
    await page.reload();
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(page.locator('[data-open-ask] bdi.whish-number')).toHaveText(long);
    await inside();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputPath('n9c2-plan-long-whish-sent-200-percent-390.png'),
      fullPage: true,
    });
  });

  test.describe('when the server refuses or fails', () => {
    test.use({
      allowedConsoleErrors: {
        patterns: [
          /status of 409 .*\/api\/house-plans\/me\/asks/,
          /status of 500 .*\/api\/house-plans\/me/,
        ],
      },
    });

    test('a refused ask says the server’s words in the sheet, and the page reads the plans again', async ({
      page,
    }) => {
      let reads = 0;
      const message =
        'You already asked for Pro+, 4 weeks. TB Gym books it once your money is there, or closes the ask, before you can ask for anything else.';
      await openTraineePlan(page, {
        house: () => {
          reads += 1;
          return reads === 1 ? ASKS_ON : { ...ASKS_ON, asks: [askOf(PRO_4_WEEKS)] };
        },
        extra: {
          'POST /api/house-plans/me/asks': (route) =>
            json(route, 409, { code: 'house_plan_ask_open', message }),
        },
      });

      await page.getByRole('button', { name: 'Ask for Two blocks, Pro+' }).click();
      const confirm = page.getByRole('dialog', { name: 'Ask for Pro+' });
      await confirm.getByRole('button', { name: 'Ask for it' }).click();
      const summary = confirm.getByRole('alert');
      await expect(summary).toHaveText(message);
      await expect(summary).toBeFocused();
      await expectNoAxeViolations(page);
      await confirm.getByRole('button', { name: 'Not now' }).click();

      await expect(confirm).toHaveCount(0);
      await expect(
        page.getByRole('region', { name: 'Your ask Pro+, 4 weeks · USD 47.50', exact: true }),
      ).toBeVisible();
      await expect(page.locator('[data-plans-to-add]')).toHaveCount(0);
      expect(reads).toBe(2);
    });

    test('a failed read of the plans for sale says so in their place alone, and Try again reads them', async ({
      page,
    }) => {
      let reads = 0;
      await openTraineePlan(page, {
        extra: {
          'GET /api/house-plans/me': (route) => {
            reads += 1;
            return reads === 1
              ? json(route, 500, { title: 'Nope' })
              : json(route, 200, { today: '2026-10-15', ...ASKS_ON });
          },
        },
      });

      const failed = page.locator('[data-house-failed]');
      await expect(failed.getByRole('alert')).toHaveText(
        'The plans TB Gym sells couldn’t be loaded.',
      );
      await expect(page.getByText('Your plan couldn’t be loaded.')).toHaveCount(0);
      await expectNoAxeViolations(page);
      await failed.getByRole('button', { name: 'Try again' }).click();

      await expect(page.getByRole('region', { name: 'Plans you can add' })).toBeVisible();
      await expect(failed).toHaveCount(0);
      expect(reads).toBe(2);
    });
  });
});

// ---------- a trainee's Membership: Pro's programs and TB Gym's WhatsApp (trainee fix plan CX02b) ----------

/** TB Gym's WhatsApp, as the house's read carries it to every trainee not blocked (CX02a2, CX30). */
const CONTACT = { whatsAppNumber: '+961 70 555111', hours: 'Mon to Sat, 9:00 to 18:00' };

/** The chat TB Gym's WhatsApp opens (CX30): a place's ready message, then the health line after a blank line. */
const whatsAppChat = (message: string) =>
  `https://wa.me/96170555111?text=${encodeURIComponent(
    `${message}\n\nPlease don’t send health details on WhatsApp.`,
  )}`;

/** BOOKED_PLAN as Pro, the tier its enrollment was sold as. */
const PRO_PLAN = { ...BOOKED_PLAN, houseTier: 'ProPlus' };

test.describe('a trainee’s Membership (trainee fix plan CX02b)', () => {
  for (const [width, mode] of [
    [320, 'system'],
    [390, 'system'],
    [390, 'dark'],
  ] as const) {
    test(`at ${width}px, ${mode}, a running Pro plan offers TB Gym’s programs, with TB Gym’s WhatsApp under it`, async ({
      page,
    }) => {
      await openTraineePlan(page, {
        width,
        plans: [PRO_PLAN],
        house: { ...ASKS_ON, contact: CONTACT },
        user: { preferredThemeMode: mode },
      });

      const plan = page.getByRole('region', { name: /^Pro\+ 4 weeks/ });
      await expect(plan.getByRole('link', { name: 'Choose a program' })).toHaveAttribute(
        'href',
        '/training/house-programs',
      );
      // The contact follows the plan still to end, once on the page, its number a WhatsApp link.
      const contact = page.locator('[data-contact]');
      await expect(contact).toHaveCount(1);
      await expect(contact).toContainText(
        'Questions about your plan? Message TB Gym on WhatsApp at +961 70 555111 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.',
      );
      await expect(contact).toContainText('Please don’t send health details on WhatsApp.');
      await expect(contact.getByRole('link')).toHaveAttribute(
        'href',
        whatsAppChat('Hi TB Gym, I have a question about my membership.'),
      );
      const order = await page
        .locator('section.plan, [data-contact], [data-free], [data-plans-to-add]')
        .evaluateAll((nodes) =>
          nodes.map((node) =>
            node.matches('[data-contact]')
              ? 'contact'
              : node.matches('[data-free]')
                ? 'free'
                : node.matches('[data-plans-to-add]')
                  ? 'add'
                  : 'plan',
          ),
        );
      expect(order).toEqual(['plan', 'contact', 'free', 'add']);
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx02b-membership-pro-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }

  test('the money sent, the contact moves onto the ask and asks what is wrong', async ({
    page,
  }) => {
    await openTraineePlan(page, {
      plans: [PRO_PLAN],
      house: {
        ...ASKS_ON,
        contact: { ...CONTACT, hours: null },
        asks: [
          askOf(PRO_4_WEEKS, {
            state: 'MoneySent',
            moneySent: {
              whishName: 'Rima Aboud',
              whishNumber: '+961 71 234567',
              sentOn: '2026-10-15',
            },
          }),
        ],
      },
    });

    const card = page.getByRole('region', { name: /^Your ask/ });
    await expect(card.locator('[data-contact]')).toContainText(
      'Something wrong, or it’s taking long? Message TB Gym on WhatsApp at +961 70 555111 (opens in a new tab).',
    );
    await expect(page.locator('[data-contact]')).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
  });

  test('Membership keeps inside the screen at 200% text', async ({ page }) => {
    await openTraineePlan(page, {
      width: 360,
      height: 780,
      plans: [PRO_PLAN],
      house: { ...ASKS_ON, contact: CONTACT },
    });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expect(page.getByRole('link', { name: 'Choose a program' })).toBeVisible();
    await expect(page.locator('[data-contact]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputPath('cx02b-membership-200-percent-360.png'),
      fullPage: true,
    });
  });
});

// ---------- TB Gym's WhatsApp for every trainee of the house (trainee fix plan CX30) ----------

const PLANS_LINE =
  'Questions about TB Gym’s plans or paying? Message TB Gym on WhatsApp at +961 70 555111 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.';

test.describe('TB Gym’s WhatsApp for a Free trainee with nothing open (trainee fix plan CX30)', () => {
  for (const [width, height, mode, text] of [
    [390, 844, 'system', 100],
    [390, 844, 'dark', 100],
    [360, 780, 'system', 200],
  ] as const) {
    test(`Membership at ${width}px, ${mode}, ${text}% text, says the third sentence at the foot of the plans to add, and the ask sheet names it`, async ({
      page,
    }) => {
      await openTraineePlan(page, {
        width,
        height,
        house: { ...ASKS_ON, contact: CONTACT },
        user: { preferredThemeMode: mode },
      });
      if (text === 200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

      const add = page.getByRole('region', { name: 'Plans you can add' });
      const contact = page.locator('[data-contact]');
      await expect(contact).toHaveCount(1);
      await expect(add.locator('[data-contact]')).toHaveCount(1);
      await expect(contact.locator('p').first()).toHaveText(PLANS_LINE);
      await expect(contact.locator('p').last()).toHaveText(
        'Please don’t send health details on WhatsApp.',
      );
      const link = contact.getByRole('link', { name: '+961 70 555111 (opens in a new tab)' });
      await expect(link).toHaveAttribute(
        'href',
        whatsAppChat('Hi TB Gym, I have a question about TB Gym’s plans.'),
      );
      await expect(link).toHaveAttribute('target', '_blank');
      // Quiet text, never a button: the page's one filled button is not this.
      await expect(contact.getByRole('button')).toHaveCount(0);
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await contact.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: test.info().outputPath(`cx30-membership-free-${width}-${mode}-${text}.png`),
        fullPage: true,
      });

      await page.getByRole('button', { name: 'Ask for Two blocks, Pro+' }).click();
      const dialog = page.getByRole('dialog');
      const line = dialog.locator('[data-contact]');
      await expect(line.locator('p').first()).toHaveText(
        'Questions first? Ask us on WhatsApp at +961 70 555111 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.',
      );
      await expect(line.getByRole('link')).toHaveAttribute(
        'href',
        whatsAppChat('Hi TB Gym, I have a question about paying for Pro.'),
      );
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`cx30-ask-sheet-${width}-${mode}-${text}.png`),
      });
    });
  }

  test('with nothing on sale, the third sentence sits under Free', async ({ page }) => {
    await openTraineePlan(page, { house: { ...ASKS_OFF, contact: CONTACT } });

    const contact = page.locator('[data-contact]');
    await expect(contact).toHaveCount(1);
    await expect(contact.locator('p').first()).toHaveText(PLANS_LINE);
    const previous = await contact.evaluate((node) =>
      node.previousElementSibling?.hasAttribute('data-free'),
    );
    expect(previous).toBe(true);
    await expectNoAxeViolationsWhereReached(page);
  });
});

test.describe('Me’s WhatsApp row for a trainee of TB Gym’s own space (trainee fix plan CX30)', () => {
  for (const [width, height, mode, text] of [
    [390, 844, 'system', 100],
    [390, 844, 'dark', 100],
    [360, 780, 'system', 200],
  ] as const) {
    test(`Me at ${width}px, ${mode}, ${text}% text, puts the row right under Membership`, async ({
      page,
    }) => {
      await openMe(page, {
        width,
        height,
        memberships: [HOUSE],
        user: { preferredThemeMode: mode },
        extra: {
          ...FREE_TRAINEE,
          'GET /api/house-plans/me': (route) =>
            json(route, 200, { today: '2026-10-15', ...ASKS_ON, contact: CONTACT }),
        },
      });
      if (text === 200) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

      const account = page.getByRole('region', { name: 'Account' });
      const row = account.getByRole('link', { name: /^Questions about your plan or paying\?/ });
      await expect(row).toBeVisible();
      await expect(row).toHaveAccessibleName(
        /^Questions about your plan or paying\?\s*,\s*WhatsApp TB Gym at \+961 70 555111 · Mon to Sat, 9:00 to 18:00\s*\(opens in a new tab\)$/,
      );
      await expect(row).toHaveAttribute(
        'href',
        whatsAppChat('Hi TB Gym, I have a question about my membership.'),
      );
      await expect(row).toHaveAttribute('target', '_blank');
      await expect(row).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(account.locator('a.row strong')).toHaveText([
        'Membership',
        'Questions about your plan or paying?',
        'Your answers',
        'Notifications',
        'Password and security',
        'Get help',
      ]);
      await expect(account.locator('li[data-whatsapp-item] p.row-note')).toHaveText(
        'Please don’t send health details on WhatsApp.',
      );
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await row.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: test.info().outputPath(`cx30-me-row-${width}-${mode}-${text}.png`),
        fullPage: true,
      });
    });
  }

  test('Me shows no row while the house sends no contact', async ({ page }) => {
    await openMe(page, { memberships: [HOUSE], extra: FREE_TRAINEE });
    const account = page.getByRole('region', { name: 'Account' });
    await expect(account.locator('a.row strong')).toHaveText([
      'Membership',
      'Your answers',
      'Notifications',
      'Password and security',
      'Get help',
    ]);
    await expect(account.locator('li[data-whatsapp-item]')).toBeHidden();
    await expect(page.getByText('WhatsApp')).toHaveCount(0);
  });

  test('a coach’s client’s Me reads nothing of the house and shows no row', async ({ page }) => {
    const reads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/house-plans/me') reads.push(request.url());
    });
    await openMe(page, {
      memberships: [ATLAS],
      extra: {
        'GET /api/house-plans/me': (route) =>
          json(route, 200, { today: '2026-10-15', ...ASKS_ON, contact: CONTACT }),
      },
    });
    await expect(page.getByRole('link', { name: /My plan/ })).toBeVisible();
    await expect(page.locator('li[data-whatsapp-item]')).toHaveCount(0);
    await expect(page.getByText('WhatsApp')).toHaveCount(0);
    expect(reads).toEqual([]);
  });
});

// ---------- a trainee's My plan while every place on Max is taken (notes plan N9c5b) ----------

/** A month of Max, as `GET /api/house-plans/me` lists it while Max is open and every place is taken. */
const MAX_MONTH = {
  offerId: '00000000-0000-4000-8000-0000000000e3',
  productId: '00000000-0000-4000-8000-0000000000e4',
  tier: 'Max',
  name: 'Max',
  description: 'TB Gym coaches you: your program, your food, a check-in each week and messages.',
  optionLabel: 'A month',
  priceAmount: 120 as number | string,
  priceCurrency: 'USD',
  durationCount: 4,
  durationUnit: 'Week',
  features: ['Training', 'Nutrition', 'CheckIns', 'Messaging'],
  placeOpen: false as boolean | null,
};

/** Max listed first, as the server orders the plans by name, then Pro+'s two options. */
const ASKS_ON_FULL: HouseRead = { ...ASKS_ON, plans: [MAX_MONTH, PRO_4_WEEKS, PRO_TWO_BLOCKS] };

/** An ask for a month of Max: waiting for its place unless a test says otherwise. */
const maxAsk = (overrides: object = {}) =>
  askOf(MAX_MONTH, { tier: 'Max', placeOpen: false, ...overrides });

const FULL_LINE =
  'Every place on Max is taken right now. You can still ask: your ask waits in line, and you send money only once a place opens for you.';
const WAITS_WORDS =
  'Every place on Max is taken right now, so your ask waits in line, in the order asked. Don’t send money yet: once a place opens for you, this page shows where to send it. Free keeps running underneath.';
const ASKED_IN_LINE =
  'Asked. You’re in line for a place on Max; don’t send money until this page says one is open.';
const NOT_OPEN =
  'A Max place isn’t open for you yet. Your ask is kept in line; don’t send money until a place opens.';

const maxCard = (page: Page) =>
  page.getByRole('region', { name: 'Your ask Max, A month · USD 120 for 4 weeks', exact: true });

test.describe('a trainee’s Membership while every place on Max is taken (notes plan N9c5b)', () => {
  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [1440, 900, 'system'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px, ${mode}, Max says every place is taken under what it includes, and its Ask for stays`, async ({
      page,
    }) => {
      await openTraineePlan(page, {
        width,
        height,
        house: ASKS_ON_FULL,
        user: { preferredThemeMode: mode },
      });

      const add = page.getByRole('region', { name: 'Plans you can add' });
      const max = add.getByRole('article', { name: 'Max', exact: true });
      await expect(max.locator('[data-adds]')).toHaveText(
        'Adds to Free: coached by TB Gym, with your program, meals, check-ins and messages.',
      );
      const line = max.locator('[data-place-line]');
      await expect(line).toHaveText(FULL_LINE);
      const ask = max.getByRole('button', { name: 'Ask for A month, Max', exact: true });
      await expect(ask).toHaveText('Ask for A month');
      await expect(ask).toHaveAccessibleDescription(FULL_LINE);
      // Pro+ says nothing of places.
      const pro = add.getByRole('article', { name: 'Pro+', exact: true });
      await expect(pro.locator('[data-place-line]')).toHaveCount(0);
      await expect(
        pro.getByRole('button', { name: 'Ask for 4 weeks, Pro+', exact: true }),
      ).toHaveAccessibleDescription('');
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      // The last Ask for may sit under the dock at the first scroll: checked where a person reaches it.
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c5b-plan-max-full-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }

  test('asks for Max in line: the sheet says not to send money yet, and the card shows nothing to pay', async ({
    page,
  }) => {
    const asks: Record<string, unknown>[] = [];
    const sent: unknown[] = [];
    await openTraineePlan(page, {
      house: () => ({ ...ASKS_ON_FULL, asks }),
      extra: {
        'POST /api/house-plans/me/asks': (route) => {
          sent.push(route.request().postDataJSON());
          const ask = maxAsk();
          asks.unshift(ask);
          return json(route, 201, ask);
        },
      },
    });

    await page.getByRole('button', { name: 'Ask for A month, Max', exact: true }).click();
    const confirm = page.getByRole('dialog', { name: 'Ask for Max' });
    await expect(confirm.locator('[data-ask-choice]')).toHaveText('A month · 4 weeks · USD 120');
    const words = confirm.getByRole('region', { name: 'The plan you ask for' });
    await expect(words.locator('[data-ask-waits]')).toHaveText(WAITS_WORDS);
    await expect(words).not.toContainText('You pay TB Gym by Whish');
    await expect(
      words.getByText('You can ask for something else once TB Gym books or closes this ask.'),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('n9c5b-plan-max-ask-sheet-390.png') });
    await confirm.getByRole('button', { name: 'Ask for it' }).click();

    await expect(confirm).toHaveCount(0);
    expect(sent).toEqual([{ offerId: MAX_MONTH.offerId }]);
    const card = maxCard(page);
    await expect(card.getByText('Waiting for a place', { exact: true })).toBeVisible();
    await expect(card.locator('app-status-pill')).toHaveClass(/\binfo\b/);
    const news = card.getByRole('status');
    await expect(news).toHaveText(ASKED_IN_LINE);
    await expect(news).toBeFocused();
    await expect(
      card.getByText('Nothing changes until TB Gym books it. Free keeps running.'),
    ).toBeVisible();
    // Nothing says to send money: no Whish number, no Copy, no I've paid.
    await expect(card.getByRole('button')).toHaveCount(0);
    await expect(card).not.toContainText(WHISH);
    await expect(card).not.toContainText('If you already sent the money');
    await expect(page.locator('[data-plans-to-add]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c5b-plan-max-waiting-390.png'),
      fullPage: true,
    });

    // Read again later, the card says the server's own sentence where it stands.
    await page.reload();
    await expect(maxCard(page).getByRole('status')).toHaveText(NOT_OPEN);
    await expect(maxCard(page).getByRole('button')).toHaveCount(0);
  });

  for (const [width, height, mode] of [
    [1440, 900, 'system'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px, ${mode}, a Max ask waiting for its place reads the server’s sentence, with nothing to pay`, async ({
      page,
    }) => {
      await openTraineePlan(page, {
        width,
        height,
        house: { ...ASKS_ON_FULL, asks: [maxAsk()] },
        user: { preferredThemeMode: mode },
      });

      const card = maxCard(page);
      await expect(card.getByText('Waiting for a place', { exact: true })).toBeVisible();
      await expect(card.getByRole('status')).toHaveText(NOT_OPEN);
      await expect(card.getByRole('button')).toHaveCount(0);
      await expect(card).not.toContainText(WHISH);
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c5b-plan-max-waiting-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }

  test('a Max ask whose place is open reads as Pro+’s, with where to send the money and I’ve paid', async ({
    page,
  }) => {
    await openTraineePlan(page, {
      house: { ...ASKS_ON_FULL, asks: [maxAsk({ placeOpen: true })] },
    });

    const card = maxCard(page);
    await expect(card.getByText('Waiting for your payment', { exact: true })).toBeVisible();
    await expect(card.locator('[data-place-open]')).toHaveText(
      'A place on Max is open for you now.',
    );
    await expect(
      card.getByText(`Send USD 120 by Whish to ${WHISH}, then tell TB Gym you sent it.`),
    ).toBeVisible();
    // Said first, then where to send the money.
    const order = await card
      .locator('[data-place-open], .whish')
      .evaluateAll((nodes) => nodes.map((node) => node.hasAttribute('data-place-open')));
    expect(order).toEqual([true, false]);
    await expect(card.getByRole('button', { name: 'Copy the Whish number' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'I’ve paid' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c5b-plan-max-place-open-390.png'),
      fullPage: true,
    });
  });

  test('the waiting card keeps its pill and its sentence inside it at 200% text', async ({
    page,
  }) => {
    await openTraineePlan(page, { house: { ...ASKS_ON_FULL, asks: [maxAsk()] } });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const card = maxCard(page);
    const news = card.getByRole('status');
    await expect(news).toHaveText(NOT_OPEN);
    await expectNoHorizontalOverflow(page);
    // The card clips what overflows it, so the page never scrolls sideways: each part's own edges are read.
    const box = (await card.locator('.plan-head').boundingBox())!;
    for (const part of [card.locator('app-status-pill'), news, card.locator('#ask-line')]) {
      const edge = (await part.boundingBox())!;
      expect(edge.x).toBeGreaterThanOrEqual(box.x - 0.5);
      expect(edge.x + edge.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
      expect(edge.y + edge.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
    }
    await page.screenshot({
      path: test.info().outputPath('n9c5b-plan-max-waiting-200-percent-390.png'),
      fullPage: true,
    });
  });

  for (const [width, height, mode] of [
    [390, 844, 'system'],
    [1440, 900, 'system'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px, ${mode}, Max names TB Gym’s coach on its card under its name, and Pro+ names nobody (CX19c)`, async ({
      page,
    }) => {
      await openTraineePlan(page, {
        width,
        height,
        house: ASKS_ON_FULL,
        user: { preferredThemeMode: mode },
        extra: {
          'GET /api/house/coach': (route) =>
            json(route, 200, {
              firstName: 'Rami',
              lineOne: 'Personal trainer since 2015',
              lineTwo: 'I write every block around the lifts you already know.',
            }),
        },
      });

      const add = page.getByRole('region', { name: 'Plans you can add' });
      const max = add.getByRole('article', { name: 'Max', exact: true });
      const card = max.locator('h3 + app-house-coach-card');
      await expect(card.locator('[data-coach-name]')).toHaveText('Rami, TB Gym’s coach');
      await expect(card.locator('[data-coach-line]')).toHaveText([
        'Personal trainer since 2015',
        'I write every block around the lifts you already know.',
      ]);
      // The build ships no photo, and no initials stand in for one.
      await expect(card.locator('img')).toHaveCount(0);
      await expect(page.locator('app-house-coach-card')).toHaveCount(1);
      await expect(
        add.getByRole('article', { name: 'Pro+', exact: true }).locator('app-house-coach-card'),
      ).toHaveCount(0);
      if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await page.screenshot({
        path: test.info().outputPath(`cx19c-plan-max-coach-${width}-${mode}.png`),
        fullPage: true,
      });
    });
  }

  test('Max’s coach card wraps inside the screen at 200% text on a 360px phone (CX19c)', async ({
    page,
  }) => {
    await openTraineePlan(page, {
      width: 360,
      house: ASKS_ON_FULL,
      extra: {
        'GET /api/house/coach': (route) =>
          json(route, 200, {
            firstName: 'Rami',
            lineOne: 'Personal trainer since 2015',
            lineTwo: null,
          }),
      },
    });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const max = page.getByRole('article', { name: 'Max', exact: true });
    const card = max.locator('app-house-coach-card');
    await expect(card).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const box = (await max.boundingBox())!;
    const inner = (await card.boundingBox())!;
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
  });

  test('the full Max card and its Ask for keep inside the screen at 200% text', async ({
    page,
  }) => {
    await openTraineePlan(page, { house: ASKS_ON_FULL });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const max = page.getByRole('article', { name: 'Max', exact: true });
    await expect(max.locator('[data-place-line]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const box = (await max.boundingBox())!;
    const line = (await max.locator('[data-place-line]').boundingBox())!;
    expect(line.x + line.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
  });

  test.describe('when the server refuses I’ve paid', () => {
    test.use({
      allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/house-plans\/me\/asks/] },
    });

    for (const [code, message] of [
      ['house_max_place_not_open', NOT_OPEN],
      [
        'house_max_closed',
        'Max isn’t taking anyone right now. Your ask is kept; don’t send money until it opens again.',
      ],
    ] as const) {
      test(`${code} says the server’s words in the sheet, and the page reads the ask again without I’ve paid`, async ({
        page,
      }) => {
        let reads = 0;
        await openTraineePlan(page, {
          house: () => {
            reads += 1;
            return {
              ...ASKS_ON_FULL,
              asks: [reads === 1 ? maxAsk({ placeOpen: true }) : maxAsk()],
            };
          },
          extra: {
            [`POST /api/house-plans/me/asks/${ASK_ID}/money-sent`]: (route) =>
              json(route, 409, { code, message }),
          },
        });

        const card = maxCard(page);
        await card.getByRole('button', { name: 'I’ve paid' }).click();
        const paid = page.getByRole('dialog', { name: 'I’ve paid' });
        await paid.getByLabel('Name on your Whish account').fill('Rima Aboud');
        await paid.getByLabel('Your Whish number').fill('+961 71 234567');
        await paid.getByRole('button', { name: 'Send' }).click();
        const summary = paid.getByRole('alert');
        await expect(summary).toHaveText(message);
        await expect(summary).toBeFocused();
        await expectNoAxeViolations(page);
        await page.screenshot({
          path: test.info().outputPath(`n9c5b-plan-max-refused-${code}-390.png`),
        });
        await paid.getByRole('button', { name: 'Not now' }).click();

        await expect(paid).toHaveCount(0);
        await expect(card.getByRole('button', { name: 'I’ve paid' })).toHaveCount(0);
        await expect(card.getByText('Waiting for a place', { exact: true })).toBeVisible();
        const news = card.getByRole('status');
        await expect(news).toHaveText(NOT_OPEN);
        await expect(news).toBeFocused();
        expect(reads).toBe(2);
      });
    }
  });
});

// ---------- the website's link is the coach's alone (notes plan N2) ----------

test.describe('TB Gym’s website from a client’s side (notes plan N2)', () => {
  const TODAY = '2026-09-20';

  /**
   * What the homepage reads at /about, and a client's Today with training alone and nothing
   * assigned, which is where Back to Today leads.
   */
  const WEBSITE_AND_TODAY: Record<string, Handler> = {
    'GET /api/website/settings': (route) => json(route, 200, NO_WEBSITE_SETTINGS),
    'GET /api/website/contact-form': (route) => json(route, 200, { stamp: 'e2e-stamp' }),
    'GET /api/client-access/me': (route) =>
      json(
        route,
        200,
        FEATURES.map((feature) => ({
          feature,
          isAllowed: feature === 'Training',
          reason: feature === 'Training' ? 'Granted' : 'NoEntitlement',
        })),
      ),
    'GET /api/training/me/today': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: TODAY,
        workouts: [],
      }),
    'GET /api/training/me/upcoming': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: TODAY,
        timeZoneId: 'Asia/Beirut',
        hasAssignedProgram: false,
        hasVisibleSessions: true,
        searchThrough: '2026-12-19',
        nextSession: null,
        unfinishedWorkouts: [],
        nextSkip: null,
        todayCoverage: { activeBlock: null, nextBlockStartDate: null },
      }),
    'GET /api/training/me/week': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: TODAY,
        weekStart: '2026-09-14',
        days: ['14', '15', '16', '17', '18', '19', '20'].map((date) => ({
          date: `2026-09-${date}`,
          scheduled: 0,
          completed: 0,
        })),
      }),
    'GET /api/client-renewal/me': (route) =>
      json(route, 200, {
        planEnded: false,
        endedOn: null,
        coachName: null,
        lastRequest: null,
        canAsk: false,
      }),
    'GET /api/client-plan/me': (route) =>
      json(route, 200, { today: TODAY, plans: [], coachName: 'Lea Haddad' }),
    // Today looks for the coach's newest message.
    'GET /api/messaging/conversations': (route) =>
      json(route, 200, {
        items: [],
        hasMore: false,
        nextBeforeActivityAtUtc: null,
        nextBeforeConversationId: null,
      }),
  };

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`a client’s Me at ${width}px has no link to TB Gym’s website or to What changed`, async ({
      page,
    }) => {
      await openMe(page, { width, height });

      await expect(page.getByRole('link', { name: /Password and security/ })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
      await expect(page.getByRole('link', { name: /TB Gym website/ })).toHaveCount(0);
      await expect(page.getByRole('link', { name: /What changed/ })).toHaveCount(0);
      await expect(page.getByText('TB Gym website')).toHaveCount(0);
      await expect(page.getByText('What changed')).toHaveCount(0);
      await expect(page.locator('a[href="/about"]')).toHaveCount(0);
      await expect(page.locator('a[href="/changelog"]')).toHaveCount(0);
      // Nor do the client's tabs: the tabs are there, and the page holds no such address.
      await expect(page.locator('app-client-tabs')).toBeVisible();
      await expect(page.locator('#website-menu-heading')).toHaveCount(0);
    });
  }

  test('a client who types /about at 390px sees the homepage without the tabs, and Back to Today in its menu returns to Today with them', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockClient(page, { extra: WEBSITE_AND_TODAY });
    await page.goto('/about');
    await waitForFonts(page);

    await expect(page.getByRole('heading', { level: 1, name: /Coach both/ })).toBeVisible();
    await expect(page).toHaveURL('/about');
    // The page fills the window as a visitor sees it: no tabs under it, no bar over it.
    await expect(page.locator('app-client-tabs')).toHaveCount(0);
    await expect(page.locator('.frame-tabs')).toHaveCount(0);
    await expect(page.locator('.topbar')).toHaveCount(0);
    // Signed in, the page offers no sign-up and no sign-in.
    await expect(page.locator('a[href="/auth/register"]')).toHaveCount(0);
    await expect(page.locator('a[href="/auth/sign-in"]')).toHaveCount(0);
    await expect(page.getByText('Start your coaching space')).toHaveCount(0);
    // Nor a door to TB Gym's own sign-up (trainee fix plan CX06b).
    await expect(page.locator('a[href^="/train"]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    // In the installed app there is no browser Back: this row is the way out.
    const header = page.locator('app-home-header');
    await header.getByRole('button', { name: 'Menu' }).click();
    await expect(page.locator('#home-menu a')).toHaveText([
      'The week',
      "What's inside",
      'For gyms',
      'Back to Today',
    ]);
    const back = page.locator('#home-menu').getByRole('link', { name: 'Back to Today' });
    await expect(back).toBeVisible();
    await expect(back).toBeInViewport({ ratio: 1 });
    await expect(back).toHaveAttribute('href', '/');
    await page.screenshot({ path: 'test-results/n2-client-about-menu-390.png' });
    await back.click();

    await expect(page).toHaveURL('/');
    await expect(page).toHaveTitle('Today | TB Gym');
    await expect(page.locator('app-client-tabs')).toBeVisible();
    await expect(page.locator('app-client-tabs a[aria-current="page"]')).toHaveAttribute(
      'href',
      '/',
    );
    await expect(page.locator('#today-training-heading')).toHaveText('Nothing assigned yet');
    await expect(page.locator('app-home-header')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  });
});

// ---------- "I'm fasting" on a trainee's Me (the trainee fix plan's CX38a item 2) ----------

test.describe('“I’m fasting” on a trainee’s Me (trainee fix plan CX38a)', () => {
  const FASTING_KEY = `tb.me:${MAYA.id}:fasting`;
  const HINT =
    'Today suggests when to train around iftar, and to keep your first week lighter. Kept only on this phone: signing out turns it off.';

  for (const [width, height, look] of [
    [390, 844, 'system'],
    [360, 780, '200%'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px${look === 'system' ? '' : `, ${look},`} the box turns on from the keyboard, keeps the day on this phone and sends nothing`, async ({
      page,
    }) => {
      const sent: string[] = [];
      page.on('request', (request) => {
        const path = new URL(request.url()).pathname;
        if (!path.startsWith('/api/')) return;
        if (request.method() !== 'GET' || /fasting/i.test(request.postData() ?? '')) {
          sent.push(`${request.method()} ${path}`);
        }
      });
      await openMe(page, {
        width,
        height,
        memberships: [HOUSE],
        user: { preferredThemeMode: look === 'dark' ? 'dark' : 'system' },
        // A day of Ramadan 1448 in the house's time zone, which the switch keeps as its first day.
        extra: { ...TRAINEE, ...houseWorkspace('2027-02-20') },
      });
      if (look === '200%') {
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      }

      const box = page.locator('app-fasting-switch');
      const fasting = box.getByRole('checkbox', { name: 'I’m fasting' });
      await expect(fasting).not.toBeChecked();
      await expect(fasting).toHaveAccessibleDescription(HINT);
      await expect(box.locator('[data-fasting-lines]')).toHaveCount(0);

      await fasting.focus();
      await page.keyboard.press('Space');

      await expect(fasting).toBeChecked();
      await expect(box.locator('[data-fasting-lines] > p')).toHaveText([
        'Have diabetes, or take medicine for blood sugar or blood pressure? Ask your doctor before training while fasting.',
        'Feel faint, shaky or confused? Stop training at once.',
        'Sources: Aspetar’s Ramadan guidelines (opens in a new tab) · The British Dietetic Association (opens in a new tab)',
      ]);
      const sources = box.locator('[data-fasting-sources] a');
      await expect(sources).toHaveCount(2);
      for (const link of await sources.all()) {
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      }
      await expect(sources.first()).toHaveAttribute(
        'href',
        'https://pubmed.ncbi.nlm.nih.gov/37682254/',
      );
      await expect(sources.last()).toHaveAttribute(
        'href',
        'https://www.bda.uk.com/resource/sport-and-exercise-during-ramadan.html',
      );
      // Text to read, never an alert.
      await expect(box.locator('[role="alert"], [aria-live]')).toHaveCount(0);
      expect((await keptOnThisPhone(page))[FASTING_KEY]).toBe('2027-02-20');
      expect(sent).toEqual([]);
      if (look === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolationsWhereReached(page);
      await box.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: test.info().outputPath(`cx38a-me-fasting-${width}-${look}.png`),
        fullPage: true,
      });

      await page.keyboard.press('Space');
      await expect(fasting).not.toBeChecked();
      await expect(box.locator('[data-fasting-lines]')).toHaveCount(0);
      expect((await keptOnThisPhone(page))[FASTING_KEY]).toBe('off');
      expect(sent).toEqual([]);
    });
  }

  test('sits after Weights; a Max trainee has it, a coach’s client does not', async ({ page }) => {
    await openMe(page, {
      memberships: [HOUSE],
      extra: {
        ...TRAINEE,
        ...houseWorkspace('2027-02-20'),
        'GET /api/client-profile/me': (route) =>
          json(
            route,
            200,
            finishedProfile({ selfDirected: true, coachedByTheHouse: true, houseTier: 'Max' }),
          ),
      },
    });
    await expect(page.locator('app-fasting-switch')).toBeVisible();
    const weights = (await page.getByRole('group', { name: 'Weights' }).boundingBox())!;
    const fasting = (await page.locator('app-fasting-switch').boundingBox())!;
    expect(fasting.y).toBeGreaterThanOrEqual(weights.y + weights.height - 1);

    await openMe(page);
    await expect(page.getByRole('heading', { name: 'Me', level: 1 })).toBeVisible();
    await expect(page.locator('app-fasting-switch')).toHaveCount(0);
  });
});
