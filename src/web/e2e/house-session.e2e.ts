import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type { HouseSessionView, OwnWorkoutView } from '../src/app/core/api/generated';
import {
  HOUSE_TODAY,
  houseSessionView,
  starterSessionId,
} from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import {
  coachSourceView,
  ownExerciseView,
  ownWorkoutView,
} from '../src/testing/own-workout-fixtures';
import { personFacing } from './axe-target-size';
import { demoHandlers, pictureGrant } from './demo-clip-support';
import {
  answerHealthCheck,
  healthCheckKey,
  healthSheet,
  houseWorkspace,
  keepHealthCheck,
  keptOnThisPhone,
} from './health-check';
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
 * A session of TB Gym's program before it starts (the trainee fix plan's CX11b1, TRN-038) in a real browser: its
 * program and week, its moves with the sets, reps and rest the session writes, "could lift about" once, last time,
 * each move's demo and how it is done, and one filled action at its foot. Start opens the player on a workout of
 * one's own named after it, after an antiforgery read of its own. A trainee this phone has not seen answer the health
 * self-check first (CX15); the others keep its date. No check reads today's date: every day on the page is the read's.
 */

type Handler = (route: Route) => Promise<void> | void;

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
const SIZES = [
  [390, 844],
  [1440, 900],
] as const;
const DAY_A = starterSessionId(1, 'Day A');
const STARTED = 'own-day-a';
/** The goblet squat's demo, a picture. */
const GRANTS = [pictureGrant('00000000-0000-4000-8000-00000000ad01')];

interface Scene {
  readonly calls: string[];
  readonly starts: unknown[];
}

async function openSession(
  page: Page,
  width: number,
  height: number,
  view: HouseSessionView = houseSessionView(),
  options: { asksHealthCheck?: boolean } = {},
): Promise<Scene> {
  await page.setViewportSize({ width, height });
  // This phone answered the health self-check today unless the test asks it (CX15).
  if (!options.asksHealthCheck) await keepHealthCheck(page, TRAINEE.id, HOUSE_TODAY);
  const scene: Scene = { calls: [], starts: [] };
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) scene.calls.push(`${request.method()} ${url.pathname}`);
  });
  let workout: OwnWorkoutView | null = null;
  const handlers: Record<string, Handler> = {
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
      json(route, 200, finishedProfile({ selfDirected: true })),
    [`GET /api/training/me/house-sessions/${DAY_A}`]: (route) => json(route, 200, view),
    ...houseWorkspace(HOUSE_TODAY),
    ...demoHandlers(Buffer.alloc(0), GRANTS),
    // Start, as CX11a3's server answers it: a workout of one's own named after the session, its moves in it.
    'POST /api/training/me/workouts': (route) => {
      scene.starts.push(route.request().postDataJSON());
      workout = ownWorkoutView({
        workoutExecutionId: STARTED,
        name: 'Day A',
        date: HOUSE_TODAY,
        version: 1,
        source: coachSourceView({ sessionId: DAY_A }),
        exercises: [ownExerciseView({ sets: [] })],
      });
      return json(route, 200, workout);
    },
    'GET /api/training/me/today': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: HOUSE_TODAY,
        workouts: [],
        ownWorkout: workout,
      }),
    'GET /api/training/me/upcoming': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: HOUSE_TODAY,
        timeZoneId: 'Asia/Beirut',
        hasAssignedProgram: false,
        hasVisibleSessions: false,
        searchThrough: '2027-02-12',
        nextSession: null,
        unfinishedWorkouts: [],
        nextSkip: null,
        todayCoverage: { activeBlock: null, nextBlockStartDate: null },
      }),
  };
  await mockSession(page, { memberships: [HOUSE], user: TRAINEE, extra: handlers });
  await page.goto(`/training/house-sessions/${DAY_A}`);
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

/** Each write came after an antiforgery read of its own, since the write before it. */
function tokenBeforeEachWrite(calls: readonly string[]): boolean {
  let fresh = false;
  let writes = 0;
  for (const call of calls) {
    if (call === 'GET /api/auth/csrf') fresh = true;
    else if (/^(POST|PUT|PATCH|DELETE) /.test(call) && call !== 'POST /api/media/access') {
      if (!fresh) return false;
      fresh = false;
      writes++;
    }
  }
  return writes > 0;
}

for (const [width, height] of SIZES) {
  test(`at ${width}px the session says its program, its moves and Start, and the keyboard reaches Start last`, async ({
    page,
  }) => {
    await openSession(page, width, height);

    await expect(page.locator('[data-kicker]')).toHaveText('Full Body Starter · Week 1');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');
    await expect(page.locator('[data-lede]')).toHaveText(
      '2 moves. Pick weights you could lift about 14 times.',
    );
    await expect(page.locator('[data-session-note]')).toHaveText(
      'Easy does it: the first week teaches the moves.',
    );
    await expect(page.getByRole('heading', { level: 2 })).toHaveText([
      'Goblet squat',
      'Dumbbell row',
    ]);
    await expect(page.locator('[data-sets]')).toHaveText([
      '3 × 10–12 + 1 warm-up set · rest 1:30',
      '3 × 10–12 · rest 1:30',
    ]);
    await expect(page.locator('[data-move-note]')).toHaveText('Sit back, chest up.');
    await expect(page.locator('[data-last-time]')).toHaveText('Last time · 10 Nov22.5 kg × 10');
    const start = page.getByRole('button', { name: 'Start Day A', exact: true });
    await expect(start).toHaveClass(/tb-button--filled/);
    // Opened straight from its address: the way back is Today.
    await expect(page.locator('[data-back]')).toHaveText('Today');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx11b1-session-${width}.png`),
      fullPage: true,
    });

    // By keyboard, in reading order: the way back, the squat's demo and words, then Start, its ring showing.
    await page.locator('[data-back]').focus();
    const order: string[] = [];
    for (let step = 0; step < 8; step++) {
      const name = await page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        return active?.closest('app-house-session')
          ? (active.getAttribute('aria-label') ?? active.textContent ?? '')
              .replace(/\s+/g, ' ')
              .trim()
          : null;
      });
      if (name === null) break;
      order.push(name);
      if (name === 'Start Day A') break;
      await page.keyboard.press('Tab');
    }
    expect(order[0]).toBe('Today');
    expect(order.at(-1)).toBe('Start Day A');
    expect(order).toContain('How to do it');
    await expect(start).toBeFocused();
    expect(
      await start.evaluate((element) => getComputedStyle(element).outlineStyle !== 'none'),
    ).toBe(true);
  });
}

test('Start opens the player on a workout named after the session, after an antiforgery read', async ({
  page,
}) => {
  const scene = await openSession(page, 390, 844);
  scene.calls.splice(0);

  await page.getByRole('button', { name: 'Start Day A', exact: true }).click();

  await expect(page).toHaveURL(`/training/today?sessionId=${STARTED}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
  expect(scene.starts).toEqual([{ fromHouseSessionId: DAY_A }]);
  expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  // The date was kept: nothing asked, so no stop line either.
  await expect(page.locator('[data-stop-line]')).toHaveCount(0);
});

test('on Free at 390px Start Day A asks the health self-check first; three No open the player with the stop line (CX15)', async ({
  page,
}) => {
  const scene = await openSession(page, 390, 844, houseSessionView(), { asksHealthCheck: true });
  scene.calls.splice(0);

  await page.getByRole('button', { name: 'Start Day A', exact: true }).click();
  const sheet = healthSheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('fieldset')).toHaveCount(3);
  expect(scene.starts).toEqual([]);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx15-session-sheet-390.png') });

  await answerHealthCheck(page);
  await expect(page).toHaveURL(`/training/today?sessionId=${STARTED}`);
  await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
  await expect(page.locator('[data-stop-line]')).toHaveText(
    'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.',
  );
  expect(scene.starts).toEqual([{ fromHouseSessionId: DAY_A }]);
  expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  const kept = await keptOnThisPhone(page);
  expect(Object.entries(kept).filter(([key]) => key.includes('health'))).toEqual([
    [healthCheckKey(TRAINEE.id), HOUSE_TODAY],
  ]);
  await page.screenshot({ path: test.info().outputPath('cx15-player-stop-line-390.png') });
});

test('closed, the health self-check starts nothing and Start Day A asks again (CX15)', async ({
  page,
}) => {
  const scene = await openSession(page, 390, 844, houseSessionView(), { asksHealthCheck: true });
  const start = page.getByRole('button', { name: 'Start Day A', exact: true });

  await start.click();
  await expect(healthSheet(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(healthSheet(page)).toHaveCount(0);
  await expect(start).toBeFocused();
  expect(scene.starts).toEqual([]);
  expect(Object.keys(await keptOnThisPhone(page)).filter((key) => key.includes('health'))).toEqual(
    [],
  );

  await start.click();
  await expect(healthSheet(page)).toBeVisible();
});

test('at 360px with 200% text in dark, the session wraps inside the screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openSession(page, 360, 780);
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  await expect(page.getByRole('button', { name: 'Start Day A', exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx11b1-session-360-dark-200.png'),
    fullPage: true,
  });
});

test('at 390px a try’s way back names its program and leads to its page; a starter’s keeps “Today” (CX20b8, L236)', async ({
  page,
}) => {
  await openSession(
    page,
    390,
    844,
    houseSessionView({
      kind: 'Try',
      listingId: '00000000-0000-4000-8000-00000000d101',
      programName: 'Strength Base 1',
    }),
  );
  const back = page.locator('[data-back]');
  await expect(back).toHaveText('Strength Base 1');
  await expect(back).toHaveAttribute(
    'href',
    '/training/house-programs/00000000-0000-4000-8000-00000000d101',
  );
  await expect(page.locator('[data-kicker]')).toContainText('Free to try once');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx20b8-session-try-back-390.png') });

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await openSession(page, 390, 844);
  await expect(page.locator('[data-back]')).toHaveText('Today');
});

test('at 390px a session done opens its workout, and the starter not followed sends to its card', async ({
  page,
}) => {
  await openSession(
    page,
    390,
    844,
    houseSessionView({
      workout: { workoutExecutionId: 'workout-1', status: 'Completed', startedOn: '2026-11-12' },
      canStart: false,
      refusal: 'starter_session_done',
    }),
  );
  await expect(page.locator('[data-foot-line]')).toHaveText('Done on Thu 12 Nov.');
  await expect(page.getByRole('link', { name: 'Open workout' })).toHaveAttribute(
    'href',
    '/training/workouts/workout-1',
  );
  await expect(page.locator('[data-start-session]')).toHaveCount(0);
  await expectNoAxeViolations(page);

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await openSession(
    page,
    390,
    844,
    houseSessionView({ canStart: false, refusal: 'starter_not_followed' }),
  );
  await expect(page.locator('[data-foot-line]')).toHaveText(
    'Start Full Body Starter from its card first.',
  );
  await expect(page.locator('[data-to-programs]')).toHaveAttribute(
    'href',
    '/training/house-programs',
  );
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx11b1-session-follow-first-390.png'),
    fullPage: true,
  });
});
