import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type {
  FirstRunPreviewRequest,
  FirstRunView,
  HouseProgramView,
} from '../src/app/core/api/generated';
import {
  endedProfile,
  FIRST_RUN_TODAY,
  firstRunView,
  paidPreviewView,
  previewView,
} from '../src/testing/first-run-fixtures';
import {
  BASE_1_LISTING,
  houseProgram,
  housePlansView,
  housePrograms,
  houseSessionView,
  proPass,
  secondBlock,
  starterProgram,
  starterSessionId,
  starterView,
  STARTER_LISTING,
} from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { personFacing } from './axe-target-size';
import { STATES, trainingWeek } from './client-day-fixtures';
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
 * The first run (the trainee fix plan's CX13c, CLI-032) in a real browser: Today hands a trainee of TB Gym's own space
 * whom Max does not coach to `/start` while their first run is due; one question with two ways, the questions one a
 * screen on the week's barbell, the reveal of their week, and one lime button that opens it. Full screen, no dock;
 * each screen a history entry, and the end leaves no question behind Today. The house's day is Wed 2 Dec 2026.
 */

const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
const TRAINEE = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000cd',
  displayName: 'Rana Aoun',
};
const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary', 'Sessions'];
const GRANTS = [pictureGrant('00000000-0000-4000-8000-00000000ad01')];
const DAYS = ['Day A', 'Day B', 'Day C'] as const;

interface Scene {
  readonly previews: FirstRunPreviewRequest[];
  readonly ends: Record<string, unknown>[];
  /** Each "I want one" sent (CX13a's home ask). */
  readonly homeAsks: number[];
}

interface Options {
  readonly width?: number;
  readonly height?: number;
  readonly run?: Partial<FirstRunView>;
  /** The reveal's read: the free starter for a newcomer unless said. */
  readonly preview?: (request: FirstRunPreviewRequest) => unknown;
  /** The trainee holds Pro (the programs read's pass). */
  readonly pro?: boolean;
  /** What the house sells: asks closed with Pro on sale unless said. */
  readonly plans?: unknown;
  /** The programs read's programs: the fixtures' four, each answering `SameLifts` as the demo's do, unless said. */
  readonly programs?: HouseProgramView[];
}

/** Strength Base 1's Day A, the paid pick's first sample session. */
const TRY_SESSION = '00000000-0000-4000-8000-000000005001';

async function openFirstRun(page: Page, options: Options = {}): Promise<Scene> {
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  const scene: Scene = { previews: [], ends: [], homeAsks: [] };
  let profile = finishedProfile({ selfDirected: true, firstRunDue: true });
  const sessions = Object.fromEntries(
    DAYS.map((name) => [
      `GET /api/training/me/house-sessions/${starterSessionId(1, name)}`,
      (route: Route) =>
        json(route, 200, houseSessionView({ sessionId: starterSessionId(1, name), name })),
    ]),
  );
  // A paid pick's Day A, which the reveal's "Try Day A free" opens on Free (CX20b8, Q7 (a)).
  sessions[`GET /api/training/me/house-sessions/${TRY_SESSION}`] = (route: Route) =>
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
    );
  await mockSession(page, {
    memberships: [HOUSE],
    user: TRAINEE,
    extra: {
      'GET /api/client-access/me': (route: Route) =>
        json(
          route,
          200,
          FEATURES.map((feature) => ({
            feature,
            isAllowed: feature === 'Training',
            reason: feature === 'Training' ? 'Granted' : 'NoEntitlement',
          })),
        ),
      'GET /api/client-profile/me': (route: Route) => json(route, 200, profile),
      'GET /api/client-profile/me/first-run': (route: Route) =>
        json(route, 200, firstRunView({ due: profile.firstRunDue === true, ...options.run })),
      'POST /api/client-profile/me/first-run/preview': (route: Route) => {
        const request = route.request().postDataJSON() as FirstRunPreviewRequest;
        scene.previews.push(request);
        return json(route, 200, (options.preview ?? previewView)(request));
      },
      // The end, as CX13a's server answers it: the own profile with the first run no longer due.
      'POST /api/client-profile/me/first-run': (route: Route) => {
        scene.ends.push(route.request().postDataJSON() as Record<string, unknown>);
        profile = endedProfile(profile) as typeof profile;
        return json(route, 200, profile);
      },
      'POST /api/client-profile/me/home-program': (route: Route) => {
        scene.homeAsks.push(scene.homeAsks.length + 1);
        return route.fulfill({ status: 204 });
      },
      'GET /api/training/me/house-programs': (route: Route) =>
        json(
          route,
          200,
          housePrograms({
            today: FIRST_RUN_TODAY,
            pass: options.pro ? proPass() : null,
            ...(options.programs ? { programs: options.programs } : {}),
          }),
        ),
      'GET /api/house-plans/me': (route: Route) =>
        json(
          route,
          200,
          options.plans ?? housePlansView({ today: FIRST_RUN_TODAY, asksOpen: false }),
        ),
      // Programs reads the starter too (CX11b1), once "See it on Programs" opens it: none followed.
      'GET /api/training/me/starter': (route: Route) =>
        json(route, 200, starterView({ today: FIRST_RUN_TODAY })),
      ...sessions,
      ...demoHandlers(Buffer.alloc(0), GRANTS),
      ...houseWorkspace(FIRST_RUN_TODAY),
      // Today, once the run has ended: nothing assigned, nothing this week.
      'GET /api/training/me/today': (route: Route) =>
        json(route, 200, STATES['nothing assigned'].day),
      'GET /api/training/me/upcoming': (route: Route) =>
        json(route, 200, STATES['nothing assigned'].upcoming),
      'GET /api/training/me/week': (route: Route) =>
        json(route, 200, {
          ...trainingWeek,
          days: trainingWeek.days.map((one) => ({ ...one, scheduled: 0, completed: 0 })),
        }),
      'GET /api/client-renewal/me': (route: Route) =>
        json(route, 200, {
          planEnded: false,
          endedOn: null,
          coachName: null,
          lastRequest: null,
          canAsk: false,
        }),
      'GET /api/messaging/conversations': (route: Route) =>
        json(route, 200, {
          items: [],
          hasMore: false,
          nextBeforeActivityAtUtc: null,
          nextBeforeConversationId: null,
        }),
    },
  });
  await page.goto('/');
  // Today hands them over, in place of its own entry.
  await expect(page).toHaveURL('/start');
  await expect(heading(page)).toHaveText('How do you want to start?');
  await waitForFonts(page);
  return scene;
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const counter = (page: Page) => page.locator('[data-counter]');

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

/** The screen as a person meets it: no dock, nothing past the sides, nothing axe objects to. */
async function expectScreen(page: Page, name: string) {
  await expect(page.locator('app-client-tabs')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
}

const pick = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const day = (page: Page, name: string) => page.locator(`button.letter[data-day="${name}"]`).click();

for (const [width, height, dark] of [
  [390, 844, false],
  [390, 844, true],
  [320, 640, false],
] as const) {
  test(`at ${width}px${dark ? ' in dark mode' : ''} a due trainee answers the questions, sees their week and opens it`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    const scene = await openFirstRun(page, { width, height });
    const tag = `cx13c-${width}${dark ? '-dark' : ''}`;

    await expect(page).toHaveTitle('Your first week | TB Gym');
    await expect(page.locator('[data-way]')).toHaveCount(2);
    await expect(page.locator('[data-follow-line]')).toHaveText(
      'Three questions, then TB Gym’s program for you. Free.',
    );
    await expectScreen(page, `${tag}-way`);

    await page.locator('[data-way="follow"]').click();
    await expect(heading(page)).toHaveText('How long have you trained?');
    await expect(heading(page)).toBeFocused();
    await expect(counter(page)).toHaveText('1 of 3');
    await expectScreen(page, `${tag}-experience`);

    await pick(page, 'Under a year');
    await expect(heading(page)).toHaveText('Which days suit you?');
    await expect(page.locator('[data-points-to]')).toHaveText(
      'That points to Full Body Starter: you pick each weight by feel.',
    );
    await day(page, 'Thursday');
    await expect(page.locator('[data-next]')).toHaveCount(0);
    await day(page, 'Saturday');
    await expect(page.locator('[data-line]')).toHaveText(
      'Full Body Starter is 3 days a week. Can you find another day?',
    );
    await expectScreen(page, `${tag}-days`);

    await page.locator('[data-next]').click();
    await expect(heading(page)).toHaveText('What do you want most?');
    await expect(counter(page)).toHaveText('3 of 3');
    await pick(page, 'Build muscle');

    await expect(page).toHaveURL('/start?step=reveal');
    await expect(heading(page)).toHaveText('Your week.');
    await expect(page.locator('[data-start-line]')).toHaveText('Starts tomorrow, Thu 3 Dec');
    const card = page.locator('[data-week-card]');
    await expect(card.locator('[data-by]')).toHaveText('· by TB Gym’s coach');
    await expect(card.locator('[data-why]')).toHaveText(
      'Why this one: you’ve trained for under a year, and it’s 3 days a week, more than you chose.',
    );
    // The starter's later weeks are the same lifts, no heavier, as its page says (CX47b, L321, L325).
    await expect(card.locator('[data-goal-line]')).toHaveText('Then every muscle twice a week.');
    const open = page.locator('[data-day-open]');
    await expect(open.getByRole('heading', { level: 2 })).toHaveText('Day A · Thursday');
    await expect(open.getByText('Goblet squat')).toBeVisible();
    await expect(page.locator('[data-day-folded]')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Open my week' })).toBeVisible();
    await expectScreen(page, `${tag}-reveal`);

    await page.getByRole('button', { name: 'Open my week' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('#today-training-heading')).toBeVisible();
    await expect(page.locator('app-client-tabs')).toHaveCount(1);
    expect(scene.ends).toHaveLength(1);
    expect(scene.ends[0]).toMatchObject({
      answers: {
        experience: 'UnderAYear',
        place: null,
        days: ['Thursday', 'Saturday'],
        goal: 'BuildMuscle',
      },
      starterListingId: STARTER_LISTING,
      startsOn: '2026-12-03',
      version: 4,
    });

    // Back from Today leaves for what came before the first run, never a question.
    await page.goBack().catch(() => null);
    expect(page.url()).not.toContain('/start');
  });
}

test('at 360px with 200% text every screen of the first run reflows, its week too', async ({
  page,
}) => {
  await openFirstRun(page, { width: 360, height: 780 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  await expectNoHorizontalOverflow(page);
  await page.locator('[data-way="follow"]').click();
  await expect(heading(page)).toHaveText('How long have you trained?');
  await expectNoHorizontalOverflow(page);
  await pick(page, 'Never, or not for years');
  await day(page, 'Monday');
  await day(page, 'Wednesday');
  await day(page, 'Friday');
  await expect(page.locator('[data-line]')).toHaveText(
    'Monday, Wednesday, and Friday. You can move them any week.',
  );
  await expectNoHorizontalOverflow(page);
  await page.locator('[data-next]').click();
  await pick(page, 'Feel fitter');
  await expect(heading(page)).toHaveText('Your week.');
  await expect(page.locator('[data-week-card]')).toBeVisible();
  await expect(page.locator('[data-goal-line]')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Open my week' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Open my week' })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('cx13c-360-200.png'), fullPage: true });
});

test('a keyboard alone gets from the first screen to the week', async ({ page }) => {
  const scene = await openFirstRun(page);

  await page.locator('[data-way="follow"]').focus();
  await page.keyboard.press('Enter');
  await expect(heading(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Under a year' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(heading(page)).toHaveText('Which days suit you?');
  await expect(heading(page)).toBeFocused();
  // The bar is one tab stop; the arrows move along it and Space picks.
  await page.keyboard.press('Tab');
  await expect(page.locator('button.letter[data-day="Monday"]')).toBeFocused();
  await page.keyboard.press('Space');
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(page.locator('button.letter[aria-pressed="true"]')).toHaveCount(2);
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-next]')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(heading(page)).toHaveText('What do you want most?');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Lose fat' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(heading(page)).toHaveText('Your week.');
  await expect(heading(page)).toBeFocused();
  await page.getByRole('button', { name: 'Open my week' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/');
  expect(scene.ends[0]).toMatchObject({
    answers: { days: ['Monday', 'Thursday'], goal: 'LoseFat' },
  });
});

test('the phone’s Back steps back through the questions with the answers kept; a reload starts again', async ({
  page,
}) => {
  await openFirstRun(page);
  await page.locator('[data-way="follow"]').click();
  await pick(page, 'Under a year');
  await expect(heading(page)).toHaveText('Which days suit you?');

  await page.goBack();
  await expect(page).toHaveURL('/start?step=experience');
  await expect(page.getByRole('button', { name: 'Under a year' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.goForward();
  await expect(heading(page)).toHaveText('Which days suit you?');
  await page.locator('[data-back]').click();
  await expect(heading(page)).toHaveText('How long have you trained?');

  // Nothing is kept on the phone: a reload at a later step opens the first screen, with no dock.
  await page.locator('[data-choice="UnderAYear"]').click();
  await expect(page).toHaveURL('/start?step=days');
  await page.reload();
  await expect(heading(page)).toHaveText('How do you want to start?');
  await expect(page).toHaveURL('/start');
  await expect(page.locator('app-client-tabs')).toHaveCount(0);
});

test('“Just log my workouts” ends the run with nothing and opens Today, which stays Today', async ({
  page,
}) => {
  const scene = await openFirstRun(page);

  await page.locator('[data-way="log"]').click();

  await expect(page).toHaveURL('/');
  await expect(page.locator('#today-training-heading')).toBeVisible();
  expect(scene.ends).toEqual([
    {
      answers: null,
      starterListingId: null,
      startsOn: null,
      version: 4,
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    },
  ]);
  await page.reload();
  await expect(page.locator('#today-training-heading')).toBeVisible();
  await expect(page).toHaveURL('/');
});

/** "Follow a program" as someone who has trained for years, on Tuesday and Friday, to get stronger. */
async function toPaidReveal(page: Page): Promise<void> {
  await page.locator('[data-way="follow"]').click();
  await pick(page, 'More than three years');
  await expect(page.locator('[data-points-to]')).toHaveText(
    'That points to Strength Base 1: weights worked out from your best lifts.',
  );
  await day(page, 'Tuesday');
  await day(page, 'Friday');
  await page.locator('[data-next]').click();
  await pick(page, 'Get stronger');
  await expect(heading(page)).toHaveText('Your week.');
}

for (const [width, height, dark, large] of [
  [390, 844, false, false],
  [360, 780, true, true],
] as const) {
  test(`at ${width}px${dark ? ' in dark mode' : ''}${large ? ' with 200% text' : ''} a pick that needs Pro shows its card and price, then the free starter is the week opened`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    const scene = await openFirstRun(page, { width, height, preview: paidPreviewView });
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const tag = `cx13c2-paid-${width}${dark ? '-dark' : ''}${large ? '-200' : ''}`;
    await toPaidReveal(page);

    const card = page.locator('[data-week-card]');
    await expect(card.locator('#first-run-program strong')).toHaveText('Strength Base 1');
    await expect(card.locator('[data-price-line]')).toHaveText(
      'With Pro · USD 47.50 for 4 weeks · paying opens soon',
    );
    // The pick's own later weeks: the same lifts, so no "heavier" (CX47b, L321).
    await expect(card.locator('[data-goal-line]')).toHaveText('Then the same moves each week.');
    await expect(page.locator('[data-start-line]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open my week' })).toHaveCount(0);
    const read = page.locator('[data-read-day]');
    await expect(read.getByRole('heading', { level: 2 })).toHaveText('Day A');
    await expect(read.getByRole('listitem')).toHaveText([
      'Back squat · 3 × 5',
      'Barbell row · 2 × 8–12',
    ]);
    await expect(page.locator('[data-day-open], [data-day-folded]')).toHaveCount(0);
    expect(scene.previews).toHaveLength(1);
    // "Try Day A free" first, in the accent (CX20b8, L237); the free starter beside it, stepped back to an outline.
    const tryDay = page.getByRole('button', { name: 'Try Day A free' });
    await expect(tryDay).toHaveClass(/tb-button--accent/);
    await expect(
      page.getByRole('button', { name: 'Start with Full Body Starter, free' }),
    ).toHaveClass(/tb-button--outlined/);
    await expectScreen(page, `${tag}-card`);

    await page.getByRole('button', { name: 'Start with Full Body Starter, free' }).click();
    await expect(card.locator('#first-run-program strong')).toHaveText('Full Body Starter');
    await expect(card.locator('[data-why]')).toHaveText(
      'Why this one: it’s free, while Strength Base 1 comes with Pro, and it’s 3 days a week, more than you chose.',
    );
    await expect(heading(page)).toBeFocused();
    expect(scene.previews).toHaveLength(2);
    expect(scene.previews[1]).toMatchObject({ listingId: STARTER_LISTING });
    await expectScreen(page, `${tag}-starter`);
    await page.getByRole('button', { name: 'Open my week' }).click();
    await expect(page).toHaveURL('/');
    expect(scene.ends[0]).toMatchObject({ starterListingId: STARTER_LISTING });
  });
}

test('the reveal says “a little heavier” only where the revealed program’s weeks rise, the pick’s own answer on Free (CX47b)', async ({
  page,
}) => {
  await openFirstRun(page, {
    preview: paidPreviewView,
    programs: [starterProgram(), houseProgram({ laterWeeks: 'SameLiftsHeavier' }), secondBlock()],
  });
  await toPaidReveal(page);
  const card = page.locator('[data-week-card]');
  await expect(card.locator('#first-run-program strong')).toHaveText('Strength Base 1');
  await expect(card.locator('[data-goal-line]')).toHaveText(
    'Then the same moves, a little heavier each week.',
  );
  await expectScreen(page, 'cx47b-rising-pick');

  // The free starter beside it reads its own answer, the same lifts.
  await page.getByRole('button', { name: 'Start with Full Body Starter, free' }).click();
  await expect(card.locator('#first-run-program strong')).toHaveText('Full Body Starter');
  await expect(card.locator('[data-goal-line]')).toHaveText('Then the same moves each week.');
});

test('the starter whose weeks rise keeps “a little heavier each time” for Build muscle (CX47b)', async ({
  page,
}) => {
  await openFirstRun(page, {
    programs: [starterProgram({ laterWeeks: 'SameLiftsHeavier' }), houseProgram()],
  });
  await page.locator('[data-way="follow"]').click();
  await pick(page, 'Under a year');
  await day(page, 'Thursday');
  await day(page, 'Saturday');
  await page.locator('[data-next]').click();
  await pick(page, 'Build muscle');
  await expect(heading(page)).toHaveText('Your week.');
  await expect(page.locator('[data-week-card] [data-goal-line]')).toHaveText(
    'Then every muscle twice a week, a little heavier each time.',
  );
});

test('on Free “Try Day A free” ends the run with the answers alone and opens Day A’s page, whose way back is the program’s', async ({
  page,
}) => {
  const scene = await openFirstRun(page, { preview: paidPreviewView });
  await toPaidReveal(page);

  const tryDay = page.getByRole('button', { name: 'Try Day A free' });
  await tryDay.focus();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/training/house-sessions/${TRY_SESSION}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
  expect(scene.ends).toHaveLength(1);
  expect(scene.ends[0]).toMatchObject({ starterListingId: null, startsOn: null });
  expect(scene.ends[0]).toHaveProperty('answers.experience', 'MoreThanThreeYears');
  // The try's way back is its program's page (L236), whatever opened it.
  const back = page.locator('[data-back]');
  await expect(back).toHaveText('Strength Base 1');
  await expect(back).toHaveAttribute('href', `/training/house-programs/${BASE_1_LISTING}`);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('cx20b8-reveal-try-session-390.png') });
});

test('on Pro a pick that needs Pro ends with “See it on Programs”, which opens the shelf', async ({
  page,
}) => {
  const scene = await openFirstRun(page, { preview: paidPreviewView, pro: true });
  await toPaidReveal(page);

  await expect(page.locator('[data-price-line]')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Start with Full Body Starter, free' }),
  ).toHaveCount(0);
  // Under Pro the reveal keeps "See it on Programs": no try.
  await expect(page.getByRole('button', { name: 'Try Day A free' })).toHaveCount(0);
  await expectScreen(page, 'cx13c2-paid-pro-390');
  await page.getByRole('button', { name: 'See it on Programs' }).click();

  await expect(page).toHaveURL('/training/house-programs');
  expect(scene.ends[0]).toMatchObject({ starterListingId: null, startsOn: null });
  expect(scene.ends[0]).toHaveProperty('answers.experience', 'MoreThanThreeYears');
});

test('“Start today instead” starts the week today and offers the first day back; “I want one” says its thanks', async ({
  page,
}) => {
  const scene = await openFirstRun(page);
  await page.locator('[data-way="follow"]').click();
  await pick(page, 'Under a year');
  await day(page, 'Thursday');
  await day(page, 'Saturday');
  await page.locator('[data-next]').click();
  await pick(page, 'Build muscle');
  await expect(page.locator('[data-start-line]')).toHaveText('Starts tomorrow, Thu 3 Dec');

  // By keyboard: the toggle keeps the focus while the week is read again.
  const toggle = page.locator('[data-start-toggle]');
  await expect(toggle).toHaveText('Start today instead');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-start-line]')).toHaveText('Starts today, Wed 2 Dec');
  await expect(toggle).toHaveText('Start on Thu 3 Dec instead');
  await expect(toggle).toBeFocused();
  await expect(page.locator('[data-day-open] h2')).toHaveText('Day A · Wednesday');
  expect(scene.previews.at(-1)).toMatchObject({ startsOn: FIRST_RUN_TODAY });

  const ask = page.locator('[data-home-ask]');
  await expect(ask).toHaveText('Written for a gym. No home program yet. I want one');
  await ask.getByRole('button', { name: 'I want one' }).click();
  await expect(ask).toHaveText(
    'Written for a gym. No home program yet. Thanks. TB Gym has noted it.',
  );
  await expect(page.locator('[data-home-ask-thanks]')).toBeFocused();
  expect(scene.homeAsks).toHaveLength(1);
  await expectScreen(page, 'cx13c2-start-today-390');

  await page.getByRole('button', { name: 'Open my week' }).click();
  await expect(page).toHaveURL('/');
  expect(scene.ends[0]).toMatchObject({ startsOn: FIRST_RUN_TODAY });
});
