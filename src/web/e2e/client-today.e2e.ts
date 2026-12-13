import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { finishedProfile, newTraineeProfile } from '../src/testing/intake-fixtures';
import {
  POOL_BENCH_PRESS,
  POOL_PLANK,
  poolPage,
  routinesView,
  routineView,
} from '../src/testing/own-workout-fixtures';
import { contrast } from '../src/app/core/theme/color';
import { personFacing } from './axe-target-size';
import {
  day,
  starterDay,
  starterDue,
  starterSession,
  sets,
  starterStanding,
  STATES,
  strengthB,
  TODAY,
  trainingWeek,
  upcoming,
} from './client-day-fixtures';
import { fastingKey, keepFasting } from './fasting';
import {
  afterStarterOfferView,
  BASE_ONE_LISTING_ID,
  BENCH_ID,
  offersView,
  proOnOfferView,
  stallOfferView,
} from '../src/testing/offer-fixtures';
import { housePlansView, proPlusOffer } from '../src/testing/house-program-fixtures';
import { keptOnThisPhone } from './health-check';
import { starterEndView } from '../src/testing/program-end-fixtures';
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
 * The client's layout and Today (Figma 339:2140) in a real browser: every training state, the
 * bottom tabs, keyboard order, 200% text and the automated accessibility scan, at 390px and at
 * desktop width. Every API call is a per-test mock; guards, interceptors and stores run unchanged.
 */
const CLIENT_MEMBERSHIP = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const SECOND_WORKSPACE = {
  ...CLIENT_MEMBERSHIP,
  tenantId: '00000000-0000-4000-8000-000000000004',
  tenantName: 'Beirut Barbell',
  tenantSlug: 'beirut-barbell',
};
const MAYA = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000bb',
  email: 'maya@example.test',
  displayName: 'Maya Rahman',
};
const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary', 'Sessions'];
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** Each day's line as a screen reader hears it, Monday first: the whole name, then what it holds (T6, V4). */
const dayLines = (...states: string[]) =>
  states.map((state, index) => WEEKDAYS[index] + ': ' + state);

/** A pack with seven sessions left (critique B10c), as `GET /api/client-plan/me` answers. */
const PERSONAL_TRAINING = {
  id: '00000000-0000-4000-8000-0000000000c3',
  name: 'Personal training',
  optionLabel: '10 sessions',
  description: null,
  startDate: '2026-09-01',
  lastDay: '2026-11-29',
  cancelledOn: null,
  status: 'Active',
  features: ['Sessions'],
  sessions: { count: 10, left: 7, used: 3, lapsed: 0, lapsedOn: null, sessions: [] },
};

const planRunning = {
  planEnded: false,
  endedOn: null,
  coachName: null,
  lastRequest: null,
  canAsk: false,
};
const planEnded = {
  ...planRunning,
  planEnded: true,
  endedOn: '2026-10-04',
  coachName: 'Hicham Haddad',
  canAsk: true,
};
const planEnding = {
  ...planRunning,
  endsOn: '2026-09-23',
  planId: 'plan',
  coachName: 'Hicham Haddad',
  canAsk: true,
};
const renewalAsked = {
  ...planEnded,
  lastRequest: { id: 'request', requestedOn: '2026-10-05', askAgainFrom: '2026-10-12' },
  canAsk: false,
};

const nutritionDay = {
  planId: 'plan',
  planDayId: 'plan-day',
  date: TODAY,
  targetCalories: 2050,
  targetProteinGrams: 120,
  targetCarbohydrateGrams: 230,
  targetFatGrams: 65,
  dailyLogId: 'log',
  dailyLogVersion: 3,
  logStatus: 'InProgress',
  selectedCalories: 900,
  selectedProteinGrams: 60,
  selectedCarbohydrateGrams: 100,
  selectedFatGrams: 30,
  slots: ['Breakfast', 'Lunch', 'Snack', 'Dinner'].map((name, order) => ({
    id: `slot-${order}`,
    name,
    order,
    choices: [],
    selectedChoiceId: order < 2 ? `choice-${order}` : null,
    actualServings: null,
  })),
  safetyNotice: 'General guidance only.',
};
const checkIns = {
  clientProfileId: 'maya',
  total: 1,
  items: [
    {
      assignment: {
        id: 'a',
        formId: 'f',
        formTitle: 'Weekly check-in',
        formVersionId: 'v',
        formVersionNumber: 1,
        clientProfileId: 'maya',
        dueDate: TODAY,
        assignedAtUtc: '2026-09-13T08:00:00Z',
        assignedByUserId: null,
      },
      response: {
        responseId: 'r',
        status: 'Submitted',
        submittedDate: TODAY,
        submittedAtUtc: '2026-09-20T04:12:00Z',
        reviewedAtUtc: null,
        isLate: false,
      },
    },
  ],
};
const coachMessage = {
  messageId: 'message',
  sequence: 12,
  senderUserId: 'hicham',
  isFromCaller: false,
  sentAtUtc: '2026-09-20T11:20:00Z',
  body: 'Thanks for the detail, Maya, especially about the shoulder. I’m looking at today’s session now and will come back to you within the hour.',
  isDeleted: false,
  deletionKind: null,
};
const conversations = {
  items: [
    {
      id: 'conversation',
      clientProfileId: 'maya',
      counterpart: { userId: 'hicham', displayName: 'Hicham Haddad', role: 'Coach' },
      callerRole: 'Client',
      canModerate: false,
      startedAtUtc: '2026-09-01T08:00:00Z',
      lastActivityAtUtc: '2026-09-20T11:20:00Z',
      lastSequence: 12,
      unreadCount: 1,
      lastReadSequence: 11,
      lastReadAtUtc: '2026-09-19T16:00:00Z',
      isAvailable: true,
      accessReason: 'Granted',
      isReadOnly: false,
      lastMessage: coachMessage,
      // The coach's newest message, which Today shows whoever spoke last (CLIENT-13).
      latestFromCounterpart: coachMessage,
    },
  ],
  hasMore: false,
  nextBeforeActivityAtUtc: null,
  nextBeforeConversationId: null,
};

async function openToday(
  page: Page,
  options: {
    state?: keyof typeof STATES;
    width?: number;
    height?: number;
    reasons?: Record<string, string>;
    memberships?: (typeof CLIENT_MEMBERSHIP)[];
    path?: string;
    /** The whole plan has run out (ADR 0029): Today shows the renewal card instead of training. */
    ended?: boolean;
    /** In the plan's last days (critique B14): the card sits under the day's workout. */
    ending?: boolean;
    /** What `GET /api/client-plan/me` answers, for a client with sessions in their plan. */
    plans?: object[];
    /** No coach for now (N9d1b): the coach's read answers 404 after the profile's. */
    waitingForCoach?: boolean;
    /** More answers, or other ones (CX34b2: a workout's read that never comes, as with no signal). */
    extra?: Record<string, (route: Route) => unknown>;
  } = {},
) {
  const state = options.ended
    ? { day: day([], false, 'Expired'), upcoming: upcoming(), heading: '' }
    : STATES[options.state ?? 'scheduled'];
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  const decisions = FEATURES.map((feature) => {
    const reason =
      options.reasons?.[feature] ?? (feature === 'Sessions' ? 'NoEntitlement' : 'Granted');
    return { feature, isAllowed: reason === 'Granted', reason };
  });
  await mockSession(page, {
    memberships: options.memberships ?? [CLIENT_MEMBERSHIP],
    user: MAYA,
    unreadMessages: 1,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, decisions),
      'GET /api/training/me/today': (route: Route) => json(route, 200, state.day),
      'GET /api/training/me/upcoming': (route: Route) => json(route, 200, state.upcoming),
      'GET /api/training/me/week': (route: Route) => json(route, 200, trainingWeek),
      // The client's own profile comes first: a coach's client is not self-directed (notes plan N9a2).
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route: Route) =>
        options.waitingForCoach
          ? json(route, 404, { title: 'Not Found' })
          : json(route, 200, { name: 'Hicham Haddad' }),
      'GET /api/nutrition/me/day': (route: Route) => json(route, 200, nutritionDay),
      'GET /api/checkins/me/assignments': (route: Route) => json(route, 200, checkIns),
      'GET /api/messaging/conversations': (route: Route) => json(route, 200, conversations),
      'GET /api/client-renewal/me': (route: Route) =>
        json(route, 200, options.ended ? planEnded : options.ending ? planEnding : planRunning),
      'POST /api/client-renewal/me/requests': (route: Route) =>
        json(
          route,
          201,
          options.ending
            ? { ...planEnding, canAsk: false, lastRequest: renewalAsked.lastRequest }
            : renewalAsked,
        ),
      'GET /api/client-plan/me': (route: Route) =>
        json(route, 200, {
          today: '2026-09-20',
          plans: options.plans ?? [],
          coachName: 'Hicham Haddad',
        }),
      ...(options.extra ?? {}),
    },
  });
  await page.goto(options.path ?? '/');
  await expect(page.locator('app-client-tabs')).toBeVisible();
  if (options.ended) {
    await expect(page.locator('#today-renewal-heading')).toBeVisible();
    await expect(page.locator('.row-skeleton')).toHaveCount(0);
    await expect(page.locator('.today-week-skeleton')).toHaveCount(0);
  } else if ((options.path ?? '/') === '/') {
    await expect(page.locator('#today-training-heading')).toHaveText(state.heading);
    await expect(page.locator('.row-skeleton')).toHaveCount(0);
  }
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

test('at 390px Today is the approved screen, with the tabs at the bottom', async ({ page }) => {
  await openToday(page);

  await expect(page).toHaveTitle('Today | TB Gym');
  await expect(page.locator('header.topbar')).toHaveCount(0);
  const tabs = page.locator('app-client-tabs');
  const box = await tabs.boundingBox();
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(844);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await expect(page).toHaveScreenshot('client-today-390.png');
});

test('at 1440px Today keeps one centred column and the tabs stay at the bottom', async ({
  page,
}) => {
  await openToday(page, { width: 1440, height: 900 });

  const column = await page.locator('.today').boundingBox();
  expect(column?.width).toBeLessThanOrEqual(720);
  expect(Math.abs((column?.x ?? 0) * 2 + (column?.width ?? 0) - 1440)).toBeLessThanOrEqual(2);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await expect(page).toHaveScreenshot('client-today-1440.png');
});

for (const state of Object.keys(STATES) as (keyof typeof STATES)[]) {
  test(`the ${state} state reads correctly and passes the scan at 390px`, async ({ page }) => {
    await openToday(page, { state });

    // Scheduled and in progress open the workout from its name (UI plan R7.2c), completed from View
    // workout; nothing on the card is filled, since the dock's plate is the day's one button.
    const name = page.locator('.today-card #today-training-heading a.today-open');
    await expect(name).toHaveCount(['scheduled', 'in progress'].includes(state) ? 1 : 0);
    if (['scheduled', 'in progress'].includes(state)) {
      await expect(name).toHaveText(STATES[state].heading);
      await expect(name).toHaveAttribute('href', /^\/training\/today\?sessionId=/);
    }
    await expect(page.locator('.today-card a.today-action')).toHaveCount(
      state === 'completed' ? 1 : 0,
    );
    await expect(page.locator('.today-card .tb-button--filled')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await expect(page.locator('.today-card')).toHaveScreenshot(
      `client-today-card-${state.replaceAll(' ', '-')}.png`,
    );
  });
}

test('an ended plan names the coach, asks once for a renewal and says so', async ({ page }) => {
  await openToday(page, { ended: true });

  const card = page.locator('app-today-renewal .today-card');
  await expect(page.locator('#today-renewal-heading')).toHaveText(
    'Your coaching plan with Hicham Haddad ended on Sun 4 Oct.',
  );
  await expect(page.locator('.today-card a.today-action')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await expect(card).toHaveScreenshot('client-today-card-plan-ended.png');

  const asked = page.waitForRequest(
    (request) =>
      request.method() === 'POST' && request.url().endsWith('/api/client-renewal/me/requests'),
  );
  await page.getByRole('button', { name: 'Ask to renew' }).click();
  await asked;
  const sent = page.locator('app-today-renewal [role="status"]');
  await expect(sent).toHaveText(
    'Renewal request sent on Mon 5 Oct. You can ask again from Mon 12 Oct.',
  );
  await expect(sent).toBeFocused();
  await expect(page.getByRole('button', { name: 'Ask to renew' })).toHaveCount(0);
  await expectNoAxeViolations(page);
  await expect(card).toHaveScreenshot('client-today-card-plan-ended-asked.png');
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a plan's last days keep the workout and offer Ask to renew`, async ({
    page,
  }) => {
    await openToday(page, { ending: true, width, height });

    await expect(page.locator('#today-renewal-heading')).toHaveText(
      'Your coaching plan with Hicham ends on Wed 23 Sep.',
    );
    await expect(page.locator('.today-card a.today-open')).toHaveCount(1);
    const workout = await page.locator('.today-card--hero').boundingBox();
    const card = await page.locator('app-today-renewal .today-card').boundingBox();
    expect(card!.y).toBeGreaterThan(workout!.y + workout!.height - 1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b14-today-ending-${width}.png`, fullPage: true });

    await page.getByRole('button', { name: 'Ask to renew' }).click();
    await expect(page.locator('app-today-renewal [role="status"]')).toHaveText(
      'Renewal request sent on Mon 5 Oct. You can ask again from Mon 12 Oct.',
    );
    await expect(page.locator('.today-card a.today-open')).toHaveCount(1);
  });
}

test('keyboard order runs from the skip link through Today to the dock: places, the plate, places', async ({
  page,
}) => {
  await openToday(page);

  // Today's heading takes focus on arrival; the skip link is the one stop before it.
  await expect(page.locator('h1')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('a.skip-link')).toBeFocused();

  const stops: string[] = [];
  const marks: string[] = [];
  for (let index = 0; index < 11; index++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => document.activeElement?.getAttribute('href') ?? ''));
    marks.push(await page.evaluate(() => document.activeElement?.className ?? ''));
  }
  // The card's one stop is the workout's name, the link its button was (UI plan R7.2c).
  expect(marks[2]).toBe('today-open');
  expect(stops).toEqual([
    '/notifications',
    '/me',
    '/training/today?sessionId=00000000-0000-4000-8000-00000000b001',
    '/nutrition/today',
    '/checkins/me',
    '/messages',
    // The dock (UI plan R7.2b): two places, the plate opening the day's workout, two places.
    '/training/program',
    '/nutrition/today',
    '/training/today?sessionId=00000000-0000-4000-8000-00000000b001',
    '/progress/dashboard',
    '/messages',
  ]);
});

test('the skip link appears on focus and moves focus to the page, not to a new URL', async ({
  page,
}) => {
  await openToday(page);
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('a.skip-link')).toBeFocused();
  await expect(page.locator('a.skip-link')).toBeInViewport();
  await page.keyboard.press('Enter');

  await expect(page.locator('main#main-content')).toBeFocused();
  await expect(page).toHaveURL(/\/$/);
});

test('200% text scrolls down, never sideways, and the tabs never cover the last part', async ({
  page,
}) => {
  await openToday(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  await expectNoHorizontalOverflow(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const last = await page.locator('app-today-coach-message').boundingBox();
  const tabs = await page.locator('app-client-tabs').boundingBox();
  expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual((tabs?.y ?? 0) + 1);
  // At 200% text the plate is drawn flat, a place in the dock's row with its word as a label (R7.2b).
  await expect(page.locator('app-client-tabs app-today-plate .flat .label')).toBeVisible();
  await expect(page.locator('app-client-tabs app-today-plate .flat .label')).toHaveText('Start');
});

test('the week names each day in one letter at 200% text, and no two names or rings touch (T6, V4)', async ({
  page,
}) => {
  await openToday(page);
  const week = page.locator('section.today-week');
  /** The left and right edges of each of the seven, Monday first. */
  const edges = (selector: string) =>
    week.locator(selector).evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { left: box.left, right: box.right };
      }),
    );
  const apart = async (label: string) => {
    for (const selector of ['.today-week-name', '.today-week-ring']) {
      const placed = await edges(selector);
      expect(placed).toHaveLength(7);
      for (let index = 0; index < 6; index += 1) {
        expect(placed[index].right, `${label}: ${selector} ${index + 1}`).toBeLessThan(
          placed[index + 1].left,
        );
      }
    }
  };

  // Ordinary text keeps three letters, even on a 320 px phone.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(week.locator('.today-week-short').first()).toBeVisible();
    await expect(week.locator('.today-week-letter').first()).toBeHidden();
    await expect(week.locator('.today-week-short').first()).toHaveText('Mon');
    await apart(`${width}px`);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(week.locator('.today-week-letter').first()).toBeVisible();
  await expect(week.locator('.today-week-short').first()).toBeHidden();
  await expect(week.locator('.today-week-letter').first()).toHaveText('M');
  await apart('200%');
  // The count moves under "This week" rather than squeeze beside it.
  const top = await week.locator('.today-week-top strong').boundingBox();
  const count = await week.locator('.today-week-top span').boundingBox();
  expect(count?.y ?? 0).toBeGreaterThan((top?.y ?? 0) + (top?.height ?? 0) - 1);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a client with a pack reads what is left, and it opens My plan`, async ({
    page,
  }) => {
    await openToday(page, {
      width,
      height,
      reasons: { Sessions: 'Granted' },
      plans: [PERSONAL_TRAINING],
    });

    const row = page.getByRole('link', { name: /1-on-1 sessions/ });
    await expect(row).toContainText('7 of 10 sessions with Hicham left, until 29 November');
    await expect(row).toHaveAttribute('href', '/plan');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: `test-results/b10c-today-${width}.png`, fullPage: true });
  });
}

test('a client with no pack is not asked about, and has no sessions row', async ({ page }) => {
  let asked = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/client-plan/me')) asked += 1;
  });
  await openToday(page);

  await expect(page.locator('a.row[href="/nutrition/today"]')).toBeVisible();
  await expect(page.locator('a[href="/plan"]')).toHaveCount(0);
  expect(asked).toBe(0);
});

test('a feature outside the plan has no tab and no row', async ({ page }) => {
  await openToday(page, { reasons: { Nutrition: 'NoEntitlement' } });

  await expect(page.locator('app-client-tabs a')).toHaveCount(4);
  await expect(page.locator('a[href="/nutrition/today"]')).toHaveCount(0);
});

test('the Me page switches workspace and signs out, and passes the scan', async ({ page }) => {
  await openToday(page, { memberships: [CLIENT_MEMBERSHIP, SECOND_WORKSPACE], path: '/me' });

  await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch to Beirut Barbell/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

/** TB Gym's own coaching space, whose trainees sign up with no coach (notes plan N9a2). */
const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};

/** The id of the workout of one's own the trainee is in the middle of (notes plan N9b3). */
const OWN_WORKOUT_ID = '00000000-0000-4000-8000-0000000000e1';
const ownSet = (id: string, position: number, isCompleted = false) => ({
  performanceId: id,
  position,
  actualRepetitions: isCompleted ? 10 : null,
  actualLoad: isCompleted ? 20 : null,
  actualLoadUnit: isCompleted ? 'Kilogram' : null,
  actualRpe: null,
  actualRir: null,
  isCompleted,
  clientNote: null,
});
const ownExercise = (
  id: string,
  name: string,
  position: number,
  sets: ReturnType<typeof ownSet>[],
) => ({
  performanceId: `${id}-performance`,
  exerciseId: id,
  exerciseName: name,
  position,
  mediaAssetIds: [],
  previousPerformance: null,
  sets,
});
/**
 * A workout of one's own still running, as Today's read carries it (TRN-033): started today, two
 * exercises from TB Gym's pool and three sets, one of them logged. The name stored is "Workout".
 */
const ownWorkout = (overrides: Record<string, unknown> = {}) => ({
  workoutExecutionId: OWN_WORKOUT_ID,
  name: 'Workout',
  date: TODAY,
  status: 'InProgress',
  startedAtUtc: '2026-09-20T07:40:00Z',
  completedAtUtc: null,
  version: 4,
  exercises: [
    ownExercise('goblet', 'Goblet squat', 1, [ownSet('goblet-1', 1, true), ownSet('goblet-2', 2)]),
    ownExercise('row', 'Seated cable row', 2, [ownSet('row-1', 1)]),
  ],
  notes: [],
  ...overrides,
});

interface TraineeToday {
  /** The day's training read, answered afresh on every read: by default nothing assigned or running. */
  readonly day?: () => object;
  /** The week's days over nothing scheduled: each may set `scheduled`, `completed` and `ownCompleted`. */
  readonly week?: readonly { scheduled?: number; completed?: number; ownCompleted?: number }[];
  /** CX14a's standing on the week's read, which draws Today's bar (CX14b2); a read without one draws the strip. */
  readonly standing?: () => object;
  /** Training is outside the trainee's plan. */
  readonly closed?: boolean;
  /** The training card's heading once it is drawn; the offer to start a workout by default. */
  readonly heading?: string;
  /**
   * The card carries on a workout of one's own: headed "Your workout" as the start card is (CX03b2), so the
   * wait is for its heading's link to the player, which only this card has.
   */
  readonly carryOn?: boolean;
  /**
   * Max coaches them (notes plan N9c5b): Training, Nutrition, Check-ins and Messaging are in their plan,
   * their profile says Max coaches them, and their coach's read names the house's Coach, or answers 404
   * while they wait for one.
   */
  readonly max?: 'coached' | 'waiting';
  /** The house's tier their own profile names (CX02a2); none by default. */
  readonly tier?: 'Free' | 'ProPlus' | 'Max';
  readonly extra?: Record<string, (route: Route) => Promise<void> | void>;
}

/** What a month of Max holds: the four features (N9c5a). */
const MAX_FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging'];

/**
 * Today for a trainee of the house: Training alone, nothing in it yet, and their own profile says they
 * coach themselves. Returns the reads of the coach's name, which must never be asked for (CLI-026),
 * unless Max coaches them (N9c5b).
 */
async function openTraineeToday(
  page: Page,
  width: number,
  height: number,
  options: TraineeToday = {},
): Promise<string[]> {
  const coachReads: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/client-profile/me/coach') {
      coachReads.push(request.url());
    }
  });
  const nothing = STATES['nothing assigned'];
  const training = options.closed ? 'NoEntitlement' : 'Granted';
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [HOUSE],
    user: MAYA,
    extra: {
      'GET /api/client-access/me': (route: Route) =>
        json(
          route,
          200,
          FEATURES.map((feature) =>
            options.max
              ? {
                  feature,
                  isAllowed: MAX_FEATURES.includes(feature),
                  reason: MAX_FEATURES.includes(feature) ? 'Granted' : 'NoEntitlement',
                }
              : {
                  feature,
                  isAllowed: feature === 'Training' && !options.closed,
                  reason: feature === 'Training' ? training : 'NoEntitlement',
                },
          ),
        ),
      'GET /api/client-profile/me': (route: Route) =>
        json(
          route,
          200,
          finishedProfile({
            selfDirected: true,
            ...(options.max ? { coachedByTheHouse: true } : {}),
            ...(options.tier ? { houseTier: options.tier } : {}),
          }),
        ),
      // Answered as for anyone, so only the count can tell it was asked.
      'GET /api/client-profile/me/coach': (route: Route) =>
        options.max === 'waiting'
          ? json(route, 404, { title: 'Not Found' })
          : json(route, 200, { name: options.max ? 'Nadim Khoury' : 'Lea Haddad' }),
      // Max's other features: no meal plan today and no check-in due.
      'GET /api/nutrition/me/day': (route: Route) => json(route, 200, null),
      'GET /api/checkins/me/assignments': (route: Route) =>
        json(route, 200, { clientProfileId: 'maya', total: 0, items: [] }),
      'GET /api/training/me/today': (route: Route) =>
        json(
          route,
          200,
          options.day?.() ?? (options.closed ? day([], false, 'NoEntitlement') : nothing.day),
        ),
      'GET /api/training/me/upcoming': (route: Route) => json(route, 200, nothing.upcoming),
      'GET /api/training/me/week': (route: Route) =>
        json(route, 200, {
          ...trainingWeek,
          isAllowed: !options.closed,
          accessReason: training,
          days: trainingWeek.days.map((one, index) => ({
            ...one,
            scheduled: 0,
            completed: 0,
            ...options.week?.[index],
          })),
          ...(options.standing ? { standing: options.standing() } : {}),
        }),
      'GET /api/client-renewal/me': (route: Route) => json(route, 200, planRunning),
      'GET /api/messaging/conversations': (route: Route) =>
        json(route, 200, {
          items: [],
          hasMore: false,
          nextBeforeActivityAtUtc: null,
          nextBeforeConversationId: null,
        }),
      ...options.extra,
    },
  });
  await page.goto('/');
  await expect(page.locator('app-client-tabs')).toBeVisible();
  const heading = page.locator('#today-training-heading');
  if (options.carryOn) await expect(heading.locator('a.today-open')).toHaveText('Your workout');
  else await expect(heading).toHaveText(options.heading ?? 'Your workout');
  await expect(page.locator('.row-skeleton')).toHaveCount(0);
  await waitForFonts(page);
  return coachReads;
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a self-directed trainee’s Today heads the page with the bell and Me alone, never asks for a coach, and offers no Messages`, async ({
    page,
  }) => {
    const coachReads = await openTraineeToday(page, width, height);

    // No chip and no mark: nobody stands where a coach would (CX03b2).
    await expect(page.locator('.today-coach')).toHaveCount(0);
    await expect(page.locator('.today-header')).not.toContainText('Self-directed');
    await expect(page.locator('.today-header')).not.toContainText('TB Gym coaching space');
    await expect(page.locator('.today-actions app-avatar')).toHaveCount(1);
    // In TB Gym's own space the initials carry the word Me, and the link's name starts with it.
    const me = page.getByRole('link', { name: 'Me: Maya Rahman', exact: true });
    await expect(me).toHaveAttribute('href', '/me');
    await expect(me.locator('app-avatar')).toHaveText('MR');
    const word = me.locator('.today-me-word');
    await expect(word).toBeVisible();
    await expect(word).toHaveText('Me');
    await expect(word).toHaveAttribute('aria-hidden', 'true');
    const avatarBox = (await me.locator('app-avatar').boundingBox())!;
    const wordBox = (await word.boundingBox())!;
    expect(wordBox.y, 'Me sits under the initials').toBeGreaterThanOrEqual(
      avatarBox.y + avatarBox.height - 1,
    );
    // The bell lines up with the initials, not with the initials and the word.
    const bellBox = (await page.locator('.today-bell').boundingBox())!;
    expect(Math.abs(bellBox.y - avatarBox.y)).toBeLessThanOrEqual(1);
    // With Training open and nothing in progress, the card offers a workout of their own (notes plan N9b3).
    await expect(page.locator('p[data-self-directed]')).toHaveText(
      'Pick exercises from TB Gym’s exercise library and log each set as you go.',
    );
    await expect(page.getByText('Your coach will put your program here.')).toHaveCount(0);
    await expect(page.getByText('Message your coach')).toHaveCount(0);
    await expect(page.locator('a[href="/messages"]')).toHaveCount(0);
    expect(coachReads).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9a2-today-trainee-${width}.png`),
      fullPage: true,
    });
  });
}

test('a coach’s client with nothing assigned still reads that their coach will put the program here', async ({
  page,
}) => {
  await openToday(page, { state: 'nothing assigned' });

  await expect(page.getByText('Your coach will put your program here.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Message your coach' })).toHaveAttribute(
    'href',
    '/messages',
  );
  await expect(page.locator('[data-self-directed]')).toHaveCount(0);
  await expect(page.locator('.today-coach .tb-visually-hidden')).toHaveText('Coached by');
  // A coach's client is never offered a workout of their own (notes plan N9b3).
  await expect(page.locator('[data-start-own]')).toHaveCount(0);
  // A coach's space: the initials alone, with no word under them (CX03b2).
  await expect(page.getByRole('link', { name: 'Me: Maya Rahman', exact: true })).toBeVisible();
  await expect(page.locator('a.today-me .today-me-word')).toHaveCount(0);
});

// Trainee fix plan CX03b2: the word under the initials makes the header taller, never wider.
for (const width of [320, 360] as const) {
  test(`at ${width}px with 200% text a trainee’s Me keeps its word under the initials, inside the header`, async ({
    page,
  }) => {
    await openTraineeToday(page, width, 780);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const me = page.locator('a.today-me');
    const word = me.locator('.today-me-word');
    await expect(word).toBeVisible();
    const actions = (await page.locator('.today-actions').boundingBox())!;
    const avatar = (await me.locator('app-avatar').boundingBox())!;
    const box = (await word.boundingBox())!;
    expect(box.y, 'Me sits under the initials').toBeGreaterThanOrEqual(
      avatar.y + avatar.height - 1,
    );
    expect(box.x, 'Me starts inside the header’s actions').toBeGreaterThanOrEqual(actions.x - 1);
    expect(box.x + box.width, 'Me ends inside the header’s actions').toBeLessThanOrEqual(
      actions.x + actions.width + 1,
    );
    expect(box.y + box.height, 'Me ends inside the header’s actions').toBeLessThanOrEqual(
      actions.y + actions.height + 1,
    );
    expect(
      await pastTheEdgeOf(page, '.today-header > *, .today-actions > *, .today-me-word'),
    ).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputPath(`cx03b2-today-me-200-percent-${width}.png`),
    });
  });
}

// Notes plan N9d1b: a coached client whose coach left waits for a new one. The coach's read answers 404,
// Today says so where the coach's chip goes, and no link leads to a chat nobody reads.
test.describe('a client waiting for a coach', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 404 .*\/api\/client-profile\/me\/coach/],
    },
  });

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}px Today says Waiting for a coach where the coach goes, and offers no chat`, async ({
      page,
    }) => {
      await openToday(page, { state: 'nothing assigned', width, height, waitingForCoach: true });

      const chip = page.locator('.today-coach[data-waiting-coach]');
      await expect(chip).toBeVisible();
      await expect(chip).toHaveText('Waiting for a coach');
      await expect(page.locator('.today-coach')).toHaveCount(1);
      await expect(chip.locator('app-avatar')).toHaveCount(0);
      await expect(page.locator('a.today-coach, .today-coach a')).toHaveCount(0);
      // The heading and the bell stay where they were: nothing in the header spills sideways.
      const header = await page.locator('.today-header').boundingBox();
      const box = await chip.boundingBox();
      expect(box!.x + box!.width).toBeLessThanOrEqual(header!.x + header!.width + 1);
      await expect(
        page.getByText(
          'Your coaching space will give you a new coach, who will put your program here.',
        ),
      ).toBeVisible();
      await expect(page.getByText('Your coach will put your program here.')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Message your coach' })).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`n9d2-today-waiting-${width}.png`),
        fullPage: true,
      });
    });
  }

  test('closed training offers no Contact your coach while waiting', async ({ page }) => {
    await openToday(page, { state: 'access closed', waitingForCoach: true });

    await expect(page.locator('.today-coach[data-waiting-coach]')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Contact your coach' })).toHaveCount(0);
  });

  test('200% text keeps the chip inside the page', async ({ page }) => {
    await openToday(page, { state: 'nothing assigned', waitingForCoach: true });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expect(page.locator('.today-coach[data-waiting-coach]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

// Notes plan N9b3, TRN-033: a trainee of TB Gym's own space starts a workout of their own from Today,
// carries on with the one in progress, and the week counts the ones they finished.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee with nothing in progress is offered to start a workout of their own`, async ({
    page,
  }) => {
    await openTraineeToday(page, width, height);

    const card = page.locator('section.today-card');
    await expect(card).toHaveClass(/today-card--hero/);
    await expect(card).toHaveAttribute('aria-labelledby', 'today-training-heading');
    await expect(card.locator('p[data-self-directed]')).toHaveText(
      'Pick exercises from TB Gym’s exercise library and log each set as you go.',
    );
    const start = card.getByRole('button', { name: 'Start a workout' });
    await expect(start).toBeVisible();
    await expect(start).toHaveAttribute('data-start-own', '');
    await expect(card.locator('.today-problem')).toHaveCount(0);
    // Nothing to carry on, so no link into the player.
    await expect(card.locator('a.today-action')).toHaveCount(0);
    // Nothing scheduled and nothing done yet: the week speaks of workouts, never of sessions.
    const week = page.locator('section.today-week');
    await expect(week.locator('[data-own-week]')).toHaveText('No workouts yet');
    await expect(week.locator('.today-week-days .tb-visually-hidden')).toHaveText(
      dayLines(...Array.from({ length: 7 }, () => 'No workout')),
    );
    await expect(week.locator('.today-week-ring.is-done')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9b3-today-start-${width}.png`),
      fullPage: true,
    });
  });
}

test('Start a workout refreshes the security token, starts one and opens the player on it', async ({
  page,
}) => {
  let started = false;
  const sent: unknown[] = [];
  const asked: string[] = [];
  const empty = ownWorkout({ exercises: [], version: 1 });
  await openTraineeToday(page, 390, 844, {
    // The player reads the day again once it opens, and finds the workout just started.
    day: () => ({ ...STATES['nothing assigned'].day, ownWorkout: started ? empty : null }),
    extra: {
      'POST /api/training/me/workouts': (route: Route) => {
        sent.push(route.request().postDataJSON());
        started = true;
        return json(route, 200, empty);
      },
    },
  });
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/csrf' || path === '/api/training/me/workouts') {
      asked.push(`${request.method()} ${path}`);
    }
  });

  await page.getByRole('button', { name: 'Start a workout' }).click();

  await expect(page).toHaveURL(`/training/today?sessionId=${OWN_WORKOUT_ID}`);
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your workout');
  await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
  // An empty start, after a fresh token: the first write after a sign-up would be refused without it.
  expect(sent).toEqual([{}]);
  expect(asked.slice(0, 2)).toEqual(['GET /api/auth/csrf', 'POST /api/training/me/workouts']);
});

test('with motion allowed, Start a workout grows the card into the player (W7)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Counts the view transitions the page starts, so the reveal is seen to run, not only its end.
  await page.addInitScript(() => {
    const start = Document.prototype.startViewTransition;
    const counted = window as unknown as { tbTransitions: number };
    counted.tbTransitions = 0;
    Document.prototype.startViewTransition = function (
      this: Document,
      ...args: Parameters<Document['startViewTransition']>
    ) {
      counted.tbTransitions += 1;
      return start.apply(this, args);
    };
  });
  let started = false;
  const empty = ownWorkout({ exercises: [], version: 1 });
  await openTraineeToday(page, 390, 844, {
    day: () => ({ ...STATES['nothing assigned'].day, ownWorkout: started ? empty : null }),
    extra: {
      'POST /api/training/me/workouts': (route: Route) => {
        started = true;
        return json(route, 200, empty);
      },
    },
  });

  await page.getByRole('button', { name: 'Start a workout' }).click();

  await expect(page).toHaveURL(`/training/today?sessionId=${OWN_WORKOUT_ID}`);
  await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { tbTransitions: number }).tbTransitions),
  ).toBe(1);
  // The reveal tidies up after itself once the player is in place.
  await expect(page.locator('html')).not.toHaveClass(/tb-player-reveal/);
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a workout of one’s own in progress is Today’s card, and its name opens it in the player`, async ({
    page,
  }) => {
    await openTraineeToday(page, width, height, {
      day: () => ({ ...STATES['nothing assigned'].day, ownWorkout: ownWorkout() }),
      carryOn: true,
    });

    const card = page.locator('section.today-card');
    await expect(card).toHaveClass(/today-card--hero/);
    await expect(card.locator('.today-state')).toHaveText('In progress · 1 of 3 sets logged');
    await expect(card.locator('.summary')).toHaveText('2 exercises · 3 sets');
    // No Carry on button: the name is the card's link (UI plan R7.2c).
    await expect(card.getByRole('link', { name: 'Carry on' })).toHaveCount(0);
    // Nobody named it: "Your workout", though the server stores "Workout" (CX03b2).
    const carryOn = card.getByRole('link', { name: 'Your workout', exact: true });
    await expect(carryOn).toHaveAttribute('href', `/training/today?sessionId=${OWN_WORKOUT_ID}`);
    await expect(card.locator('[data-start-own]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9b3-today-carry-on-${width}.png`),
      fullPage: true,
    });

    await carryOn.click();
    await expect(page).toHaveURL(`/training/today?sessionId=${OWN_WORKOUT_ID}`);
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
  });
}

for (const [width, height] of [
  [390, 844],
  [320, 640],
] as const) {
  test(`at ${width}px a workout of one’s own started by mistake is discarded from the player’s menu, and Today says so (T9c)`, async ({
    page,
  }) => {
    let discarded = false;
    const sent: unknown[] = [];
    await openTraineeToday(page, width, height, {
      day: () => ({
        ...STATES['nothing assigned'].day,
        ownWorkout: discarded ? null : ownWorkout(),
      }),
      carryOn: true,
      extra: {
        [`POST /api/training/me/workouts/${OWN_WORKOUT_ID}/discard`]: (route: Route) => {
          sent.push(route.request().postDataJSON());
          discarded = true;
          return route.fulfill({ status: 204 });
        },
      },
    });
    await page
      .locator('section.today-card')
      .getByRole('link', { name: 'Your workout', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();

    // The header's menu, a thumb's size, beside the clock; its one item in the danger colour.
    const more = page.locator('.player-top').getByRole('button', { name: 'More for this workout' });
    const box = (await more.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await pastTheEdgeOf(page, '.player-top > *')).toEqual([]);
    // At 200% text the title takes a row of its own under the ×, the clock and the menu, still readable.
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    expect(await pastTheEdgeOf(page, '.player-top > *')).toEqual([]);
    expect((await page.locator('.player-top h1').boundingBox())!.width).toBeGreaterThan(150);
    await expectNoHorizontalOverflow(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await more.click();
    const item = page.getByRole('button', { name: 'Discard workout' });
    await expect(item).toHaveClass(/danger/);
    await item.click();

    const question = page.getByRole('dialog', { name: 'Discard this workout?' });
    await expect(question).toContainText(
      'Its logged set goes with it. It won’t be in your history.',
    );
    const pane = page.locator('.tb-modal-pane').filter({ has: question });
    await expect(pane).toHaveAttribute('data-mode', 'dark');
    await expect(question.locator('.actions button')).toHaveText([
      'Keep training',
      'Discard workout',
    ]);
    await expect(question.getByRole('button', { name: 'Discard workout' })).toHaveClass(/danger/);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath(`t9c-discard-question-${width}.png`) });

    await question.getByRole('button', { name: 'Discard workout' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('app-toast-host')).toContainText('Workout discarded.');
    expect(sent).toEqual([{ version: 4 }]);
    // Today's read no longer carries it: the card offers a start again, with no link to the player.
    await expect(page.locator('section.today-card [data-start-own]')).toBeVisible();
    await expect(page.locator('#today-training-heading')).toHaveText('Your workout');
    await expect(page.locator('#today-training-heading a.today-open')).toHaveCount(0);
  });
}

/** What `selector` finds that runs past the screen's sides. */
function pastTheEdgeOf(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.left < -1 || box.right > width + 1;
      })
      .map((element) => `${element.tagName.toLowerCase()}.${element.className}`);
  }, selector);
}

test('a workout of one’s own started on an earlier day says when, and that it holds no exercise yet', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, {
    day: () => ({
      ...STATES['nothing assigned'].day,
      ownWorkout: ownWorkout({
        date: '2026-09-18',
        startedAtUtc: '2026-09-18T16:00:00Z',
        exercises: [],
      }),
    }),
    carryOn: true,
  });

  const card = page.locator('section.today-card');
  await expect(card.locator('.today-state')).toHaveText('Started Fri 18 Sep');
  await expect(card.locator('.summary')).toHaveText('No exercises yet');
  await expect(card.getByRole('link', { name: 'Your workout', exact: true })).toHaveAttribute(
    'href',
    `/training/today?sessionId=${OWN_WORKOUT_ID}`,
  );
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

test('the week counts a trainee’s own workouts, and each day says how many', async ({ page }) => {
  await openTraineeToday(page, 390, 844, {
    week: [{ ownCompleted: 1 }, {}, { ownCompleted: 2 }],
  });

  const week = page.locator('section.today-week');
  await expect(week.locator('[data-own-week]')).toHaveText('3 workouts done');
  await expect(week.locator('.today-week-days .tb-visually-hidden')).toHaveText(
    dayLines(
      '1 workout done',
      'No workout',
      '2 workouts done',
      'No workout',
      'No workout',
      'No workout',
      'No workout',
    ),
  );
  const rings = week.locator('.today-week-ring');
  await expect(rings.nth(0)).toHaveClass(/is-done/);
  await expect(rings.nth(1)).not.toHaveClass(/is-done/);
  await expect(rings.nth(2)).toHaveClass(/is-done/);
  await expect(week.locator('.today-week-ring.is-done')).toHaveCount(2);
  await expect(week.locator('.today-week-ring.is-planned')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

test('with a program’s sessions too, the week counts both, and a day with both says both', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, {
    week: [
      { scheduled: 1, completed: 1 },
      { ownCompleted: 1 },
      { scheduled: 1, completed: 1, ownCompleted: 1 },
      // A program started the day a workout of one's own was done (T6, V6): half a ring, no tick.
      { scheduled: 1, ownCompleted: 1 },
      {},
      {},
      { scheduled: 1 },
    ],
  });

  const week = page.locator('section.today-week');
  await expect(week.locator('[data-own-week]')).toHaveText('2 of 4 sessions done · 3 of your own');
  await expect(week.locator('.today-week-days .tb-visually-hidden')).toHaveText(
    dayLines(
      '1 of 1 sessions done',
      '1 workout done',
      '1 of 1 sessions done, and 1 workout of your own',
      '0 of 1 sessions done, and 1 workout of your own',
      'No workout',
      'No workout',
      '0 of 1 sessions done',
    ),
  );
  await expect(week.locator('.today-week-ring.is-done')).toHaveCount(3);
  const half = week.locator('.today-week-ring').nth(3);
  await expect(half).toHaveClass(/is-planned/);
  await expect(half).not.toHaveClass(/is-done/);
  await expect(half).toHaveAttribute('style', /--done:\s*50(?![\d.])/);
  await expect(week.locator('.today-week-ring').nth(6)).toHaveClass(/is-planned/);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

test('a trainee whose Training is closed is offered no start, only that their workouts will start here', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, { closed: true, heading: 'No workouts yet' });

  const card = page.locator('section.today-card');
  await expect(card.locator('p[data-self-directed]')).toHaveText('Your workouts will start here.');
  await expect(page.locator('[data-start-own]')).toHaveCount(0);
  await expect(card).not.toHaveClass(/today-card--hero/);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

// Notes plan N9b4: a trainee's start card links to TB Gym's pool; nobody else's Today does.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee’s start card links to TB Gym’s exercise library, and Browse exercises opens it`, async ({
    page,
  }) => {
    const poolReads: string[] = [];
    await openTraineeToday(page, width, height, {
      extra: {
        'GET /api/exercise-pool': (route: Route) => {
          poolReads.push(new URL(route.request().url()).searchParams.toString());
          return json(route, 200, poolPage([POOL_BENCH_PRESS, POOL_PLANK]));
        },
      },
    });

    const card = page.locator('section.today-card');
    await expect(card.getByRole('button', { name: 'Start a workout' })).toBeVisible();
    const browse = card.getByRole('link', { name: 'Browse exercises' });
    await expect(browse).toHaveAttribute('href', '/training/pool');
    await expect(browse).toHaveAttribute('data-browse-pool', '');
    // A plain link: only the card's own action grows into the player (W7).
    await expect(browse).not.toHaveClass(/today-action/);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);

    await browse.click();

    await expect(page).toHaveURL('/training/pool');
    await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible();
    await expect(page.locator('li.exercise h2')).toHaveText(['Bench press', 'Plank']);
    expect(poolReads).toEqual(['skip=0&take=50']);
  });
}

test('a coach’s client’s Today offers no Browse exercises', async ({ page }) => {
  await openToday(page, { state: 'nothing assigned' });

  await expect(page.getByText('Your coach will put your program here.')).toBeVisible();
  await expect(page.locator('[data-browse-pool]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Browse exercises' })).toHaveCount(0);
});

test('a trainee whose Training is closed is offered no Browse exercises either', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, { closed: true, heading: 'No workouts yet' });

  await expect(page.locator('p[data-self-directed]')).toHaveText('Your workouts will start here.');
  await expect(page.locator('[data-browse-pool]')).toHaveCount(0);
});

// Notes plan N9c5b: Max coaches a trainee of the house. Their coach is read and named as a coach's
// client's is, with Message your coach, while Start a workout, the pool and their own week stay theirs.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee Max coaches names their coach, keeps Start a workout and offers Message your coach`, async ({
    page,
  }) => {
    const coachReads = await openTraineeToday(page, width, height, { max: 'coached' });

    await expect(page.locator('.today-coach[data-self-directed]')).toHaveCount(0);
    const chip = page.locator('.today-coach');
    await expect(chip).toHaveCount(1);
    await expect(chip.locator('.tb-visually-hidden')).toHaveText('Coached by');
    await expect(chip.locator('app-avatar')).toHaveText('NK');
    // On a phone the chip is the mark alone, as a coach's client's is; wider, the name shows too.
    const name = chip.locator(':scope > span[dir="auto"]');
    await expect(name).toHaveText('Nadim Khoury');
    if (width === 390) await expect(name).toBeHidden();
    else await expect(name).toBeVisible();
    await expect(page.getByText('Self-directed')).toHaveCount(0);
    // TB Gym's own space: Me carries its word under the initials beside the coach's chip (CX03b2).
    await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
    // The coach's face, the bell and the initials start at one height, as in a coach's space.
    const faceTop = (await chip.locator('app-avatar').boundingBox())!.y;
    const bellTop = (await page.locator('.today-bell').boundingBox())!.y;
    const initialsTop = (await page.locator('a.today-me app-avatar').boundingBox())!.y;
    expect(Math.abs(bellTop - faceTop), 'the bell lines up with the coach').toBeLessThanOrEqual(1);
    expect(Math.abs(initialsTop - faceTop), 'Me lines up with the coach').toBeLessThanOrEqual(1);

    const card = page.locator('section.today-card');
    await expect(card).toHaveClass(/today-card--hero/);
    await expect(card.locator('p[data-self-directed]')).toHaveText(
      'Pick exercises from TB Gym’s exercise library and log each set as you go.',
    );
    await expect(card.getByRole('button', { name: 'Start a workout' })).toBeVisible();
    await expect(card.getByRole('link', { name: 'Browse exercises' })).toHaveAttribute(
      'href',
      '/training/pool',
    );
    await expect(card.locator('p.hint[data-max-coach]')).toHaveText(
      'Your coach will put your program here.',
    );
    await expect(card.getByRole('link', { name: 'Message your coach' })).toHaveAttribute(
      'href',
      '/messages',
    );
    // One link to write to the coach on the page, beside the Messages tab Max opens.
    await expect(page.getByRole('link', { name: 'Message your coach' })).toHaveCount(1);
    await expect(page.locator('app-client-tabs a[href="/messages"]')).toHaveCount(1);
    await expect(card.locator('.today-action')).toHaveCount(1);
    // Nothing scheduled and nothing done: their week still speaks of their own workouts.
    await expect(page.locator('section.today-week [data-own-week]')).toHaveText('No workouts yet');
    expect(coachReads).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9c5b-today-max-${width}.png`),
      fullPage: true,
    });
  });
}

test('at 390px a trainee Max coaches reads their coach’s line in dark mode and at 200% text', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openTraineeToday(page, 390, 844, { max: 'coached' });

  const card = page.locator('section.today-card');
  await expect(card.locator('[data-max-coach]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9c5b-today-max-390-dark.png'),
    fullPage: true,
  });

  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(card.getByRole('link', { name: 'Message your coach' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  // Every line stays inside the card, which hides what spills over.
  const box = await card.boundingBox();
  for (const part of [
    card.locator('[data-max-coach]'),
    card.getByRole('link', { name: 'Message your coach' }),
    card.getByRole('button', { name: 'Start a workout' }),
  ]) {
    const inner = await part.boundingBox();
    expect(inner!.x + inner!.width).toBeLessThanOrEqual(box!.x + box!.width + 1);
  }
  await page.screenshot({
    path: test.info().outputPath('n9c5b-today-max-390-dark-200.png'),
    fullPage: true,
  });
});

test.describe('a trainee Max coaches, waiting for a coach', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 404 .*\/api\/client-profile\/me\/coach/],
    },
  });

  test('Today says they wait for a coach, keeps Start a workout and offers no chat', async ({
    page,
  }) => {
    const coachReads = await openTraineeToday(page, 390, 844, { max: 'waiting' });

    const chip = page.locator('.today-coach[data-waiting-coach]');
    await expect(chip).toHaveText('Waiting for a coach');
    await expect(page.locator('.today-coach')).toHaveCount(1);
    const card = page.locator('section.today-card');
    await expect(card.getByRole('button', { name: 'Start a workout' })).toBeVisible();
    await expect(card.locator('p.hint[data-max-coach]')).toHaveText(
      'Your coaching space will give you a new coach, who will put your program here.',
    );
    await expect(page.getByText('Your coach will put your program here.')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Message your coach' })).toHaveCount(0);
    expect(coachReads).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('n9c5b-today-max-waiting-390.png'),
      fullPage: true,
    });
  });
});

test.describe('a start the server refuses', () => {
  test.use({
    allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/training\/me\/workouts/] },
  });

  test('ten started today says so on the card, and nothing opens', async ({ page }) => {
    await openTraineeToday(page, 390, 844, {
      extra: {
        'POST /api/training/me/workouts': (route: Route) =>
          json(route, 409, {
            code: 'own_workout_daily_limit',
            message:
              'You have started 10 workouts today, the most one day holds. Start the next one tomorrow.',
          }),
      },
    });

    await page.getByRole('button', { name: 'Start a workout' }).click();

    const problem = page.locator('.today-card .today-problem');
    await expect(problem).toHaveText(
      'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
    );
    await expect(problem).toHaveAttribute('role', 'alert');
    await expect(page).toHaveURL('/');
    // The button is there to try again tomorrow, no longer busy.
    await expect(page.getByRole('button', { name: 'Start a workout' })).not.toHaveAttribute(
      'aria-disabled',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
  });

  test('one already in progress on another phone turns the card into the workout to carry on, which says why and takes focus', async ({
    page,
  }) => {
    let refused = false;
    let reads = 0;
    await openTraineeToday(page, 390, 844, {
      day: () => {
        reads += 1;
        return { ...STATES['nothing assigned'].day, ownWorkout: refused ? ownWorkout() : null };
      },
      extra: {
        'POST /api/training/me/workouts': (route: Route) => {
          refused = true;
          return json(route, 409, {
            code: 'own_workout_in_progress',
            message:
              'You have a workout you have not finished. Carry on with it, or finish it first.',
          });
        },
      },
    });
    const before = reads;

    await page.getByRole('button', { name: 'Start a workout' }).click();

    // Today reads the day again and finds the one already running: headed "Your workout" as the start card
    // was, its heading now the link to the player (CX03b2).
    const heading = page.locator('#today-training-heading');
    await expect(heading.locator('a.today-open')).toHaveText('Your workout');
    await expect(
      page.locator('section.today-card').getByRole('link', { name: 'Your workout', exact: true }),
    ).toHaveAttribute('href', `/training/today?sessionId=${OWN_WORKOUT_ID}`);
    await expect(page.locator('[data-start-own]')).toHaveCount(0);
    // The card says why nothing started; focus moves to its heading, since Start is gone.
    const problem = page.locator('.today-card .today-problem');
    await expect(problem).toHaveText(
      'You have a workout you haven’t finished. Carry on with it, or finish it first.',
    );
    await expect(problem).toHaveAttribute('role', 'alert');
    await expect(heading).toBeFocused();
    expect(reads).toBe(before + 1);
    await expect(page).toHaveURL('/');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
  });
});

// Trainee fix plan T4b, build 2: a trainee Max coaches whose profile is not started is asked three quick questions
// above their workout (Max's alone since CX13c: a trainee off Max has the first run at /start); Save sends the unit to
// the account and the two answers through the intake, and the card goes.
test('a trainee Max coaches who has answered nothing is asked three quick questions at 390px and 320px, and Save puts them away', async ({
  page,
}) => {
  const sent: Record<string, unknown>[] = [];
  const units: string[] = [];
  page.on('request', (request) => {
    if (
      request.method() === 'PUT' &&
      new URL(request.url()).pathname === '/api/auth/me/weight-unit'
    ) {
      units.push((request.postDataJSON() as { unit: string }).unit);
    }
  });
  const max = { coachedByTheHouse: true, healthStepOpen: true };
  await openTraineeToday(page, 390, 844, {
    max: 'coached',
    extra: {
      'GET /api/client-profile/me': (route: Route) => json(route, 200, newTraineeProfile(max)),
      // The server keeps the answers and moves the profile on from NotStarted, so the card never returns.
      'PUT /api/client-profile/me/intake': (route: Route) => {
        const request = route.request().postDataJSON() as Record<string, unknown>;
        sent.push(request);
        return json(
          route,
          200,
          newTraineeProfile({
            ...max,
            goals: request['goals'] as string,
            trainingBackground: request['trainingBackground'] as string,
            onboardingStatus: 'InProgress',
            version: 5,
          }),
        );
      },
    },
  });

  const card = page.locator('app-today-first-run');
  const heading = page.locator('#today-training-heading');
  await expect(
    card.getByRole('heading', { level: 2, name: 'Three quick questions' }),
  ).toBeVisible();
  await expect(card.getByText('You can change these later from Me.')).toBeVisible();
  const unit = card.getByRole('group', { name: 'Your gym’s plates: kg or lb' });
  const goal = card.getByRole('group', { name: 'What are you training for?' });
  const background = card.getByRole('group', { name: 'How long have you trained?' });
  await expect(unit.getByRole('radio')).toHaveCount(2);
  await expect(goal.getByRole('radio')).toHaveCount(4);
  await expect(background.getByRole('radio')).toHaveCount(4);
  await expect(card.getByRole('radio', { checked: true })).toHaveCount(0);

  /** The columns a group's answers stand in, and the shortest answer's height. */
  const layout = (group: typeof goal) =>
    group.locator('label').evaluateAll((labels) => ({
      columns: new Set(labels.map((label) => Math.round(label.getBoundingClientRect().left))).size,
      shortest: Math.min(...labels.map((label) => label.getBoundingClientRect().height)),
    }));
  for (const [width, height, columns] of [
    [390, 844, 2],
    [320, 640, 1],
  ] as const) {
    await page.setViewportSize({ width, height });
    // Above the day's card, under the week.
    const cardBox = (await card.boundingBox())!;
    expect(cardBox.y + cardBox.height).toBeLessThanOrEqual((await heading.boundingBox())!.y);
    expect(await layout(goal)).toEqual({ columns, shortest: expect.any(Number) });
    expect((await layout(goal)).shortest).toBeGreaterThanOrEqual(44);
    expect(await layout(background)).toMatchObject({ columns });
    expect(await layout(unit)).toMatchObject({ columns });
    expect((await layout(unit)).shortest).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`t4b-first-run-${width}.png`),
      fullPage: true,
    });
  }

  // Each answer's whole card is its radio's target.
  await unit.getByRole('radio', { name: 'kg' }).check();
  await goal.getByRole('radio', { name: 'Build muscle' }).check();
  await background.getByRole('radio', { name: 'Under a year' }).check();
  await expect(card.getByRole('radio', { checked: true })).toHaveCount(3);
  await card.getByRole('button', { name: 'Save' }).click();

  await expect(card).toHaveCount(0);
  await expect(heading).toBeFocused();
  await expect(heading).toHaveText('Your workout');
  // The unit the account held by default is sent all the same: sending is what marks it chosen.
  expect(units).toEqual(['Kilogram']);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    goals: 'Build muscle',
    trainingBackground: 'Under a year',
    birthDate: '1996-04-02',
    version: 4,
  });
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

test('personal mode persists when the account screen reloads', async ({ page }) => {
  let user = { ...MAYA };
  await mockSession(page, {
    memberships: [CLIENT_MEMBERSHIP],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) =>
        json(
          route,
          200,
          FEATURES.map((feature) => ({ feature, isAllowed: true, reason: 'Granted' })),
        ),
      'GET /api/auth/me': (route: Route) => json(route, 200, user),
      'PUT /api/auth/me/theme': (route: Route) => {
        user = { ...user, preferredThemeMode: 'dark' };
        return json(route, 200, user);
      },
    },
  });
  await page.goto('/account/appearance');
  await page.getByRole('radio', { name: /Dark/ }).check();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await page.reload();
  await expect(page.getByRole('radio', { name: /Dark/ })).toBeChecked();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

// The trainee fix plan's T10b (D9): saved routines as outlined starts under Start a workout, three at most,
// "All routines" past them. The house keeps routines switched off unless a test answers the routines read.
const routineNamed = (name: string, index: number) =>
  routineView({ routineId: `routine-${index + 1}`, name });
const routinesRead = (...names: string[]) => ({
  'GET /api/training/me/routines': (route: Route) =>
    json(route, 200, routinesView(names.map(routineNamed))),
});

for (const [width, height, dark] of [
  [390, 844, false],
  [390, 844, true],
  [320, 640, false],
  [1440, 900, false],
] as const) {
  test(`at ${width}px${dark ? ' in dark mode' : ''} a trainee’s Today offers each routine under Start a workout (T10b)`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await openTraineeToday(page, width, height, {
      extra: routinesRead('Push day', 'Upper body strength with a long name that wraps'),
    });

    const card = page.locator('section.today-card');
    await expect(card.locator('[data-start-routine]')).toHaveText([
      'Push day',
      'Upper body strength with a long name that wraps',
    ]);
    await expect(card.getByRole('button', { name: 'Start Push day' })).toBeVisible();
    // Start a workout stays the card's one filled action; the routines are outlined in the hero's ink.
    await expect(card.locator('.today-action')).toHaveCount(1);
    await expect(card.locator('[data-start-routine].tb-button--outlined')).toHaveCount(2);
    await expect(card.locator('[data-all-routines]')).toHaveCount(0);
    for (const target of await card.locator('[data-start-routine]').all()) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`t10b-today-routines-${width}${dark ? '-dark' : ''}.png`),
      fullPage: true,
    });
  });
}

test('at 200% text a trainee’s routines on Today wrap and stay on the screen (T10b)', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, {
    extra: routinesRead('Push day', 'Upper body strength with a long name that wraps'),
  });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('t10b-today-routines-390-200.png'),
    fullPage: true,
  });
});

test('past three routines Today links All routines to Training’s list, and a routine starts the player (T10b)', async ({
  page,
}) => {
  const sent: unknown[] = [];
  let begun = false;
  const pushDay = {
    ...ownWorkout({ exercises: [], version: 1 }),
    name: 'Push day',
    sourceRoutineId: 'routine-1',
  };
  await openTraineeToday(page, 390, 844, {
    // The player reads the day again once it opens, and finds the workout just started.
    day: () => ({ ...STATES['nothing assigned'].day, ownWorkout: begun ? pushDay : null }),
    extra: {
      ...routinesRead('Push day', 'Legs', 'Pull', 'Core'),
      'POST /api/training/me/workouts': (route: Route) => {
        sent.push(route.request().postDataJSON());
        begun = true;
        return json(route, 200, pushDay);
      },
    },
  });

  const card = page.locator('section.today-card');
  await expect(card.locator('[data-start-routine]')).toHaveText(['Push day', 'Legs', 'Pull']);
  const all = card.getByRole('link', { name: 'All routines' });
  await expect(all).toHaveAttribute('href', '/training/program#routines');

  await card.getByRole('button', { name: 'Start Push day' }).click();
  await expect(page).toHaveURL(`/training/today?sessionId=${OWN_WORKOUT_ID}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Push day');
  expect(sent).toEqual([{ fromRoutineId: 'routine-1' }]);
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  });

  test('a coach’s client’s Today offers the app last with iOS 26 and 27’s steps, and "Not now" keeps it quiet after a reload', async ({
    page,
  }) => {
    await openToday(page);

    const offer = page.getByRole('region', { name: 'Add TB Gym to your home screen' });
    await expect(offer).toBeVisible();
    // After the coach's message: it never outranks the workout.
    const message = await page.locator('app-today-coach-message').boundingBox();
    const box = await offer.boundingBox();
    expect(box?.y ?? 0).toBeGreaterThan((message?.y ?? 0) + (message?.height ?? 0) - 1);
    // The four steps (CX29b2, L423), ⋯ heard as "More", and the quieter line under them.
    await expect(offer.getByRole('list')).toMatchAriaSnapshot(`
      - list:
        - listitem: Tap More, then Share
        - listitem: Choose Add to Home Screen
        - listitem: Keep Open as Web App on
        - listitem: Tap Add
    `);
    await expect(offer.locator('.steps-note')).toContainText(
      'If you see a Share button in the bar, tap it instead of',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: 'test-results/r25c-today-install-390.png', fullPage: true });

    await offer.getByRole('button', { name: 'Not now' }).click();
    await expect(offer).toHaveCount(0);
    await page.reload();
    await expect(page.locator('#today-training-heading')).toBeVisible();
    await expect(offer).toHaveCount(0);

    // Me is where it can always be found again.
    await page.locator('a.today-me').click();
    await expect(
      page.getByRole('region', { name: 'Add TB Gym to your home screen' }),
    ).toBeVisible();
  });
});

// UI plan R7.2c, §5 M0 "The card": the workout's name is the card's link, and the keyboard reaches the
// workout from it; its ring is the hero's own ink, at 3:1 on the card in light and dark.
for (const mode of ['light', 'dark'] as const) {
  test(`${mode}: the keyboard reaches the workout from the card’s name, ringed at 3:1 on the card`, async ({
    page,
  }) => {
    if (mode === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
    await openToday(page);
    const name = page.locator('section.today-card #today-training-heading a.today-open');
    await expect(name).toHaveText('Upper Body — Strength B');

    // Today's heading takes focus on arrival; Notifications and Me come before the card.
    await expect(page.locator('h1')).toBeFocused();
    for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab');
    await expect(name).toBeFocused();
    const colours = await page.evaluate(() => {
      const canvas = document.createElement('canvas').getContext('2d')!;
      const toHex = (value: string) => {
        canvas.fillStyle = '#000000';
        canvas.fillStyle = value;
        return canvas.fillStyle;
      };
      const link = document.querySelector<HTMLElement>('section.today-card a.today-open')!;
      const card = getComputedStyle(link.closest('section.today-card')!);
      const ring = getComputedStyle(link);
      return {
        style: ring.outlineStyle,
        width: parseFloat(ring.outlineWidth),
        ring: toHex(ring.outlineColor),
        brand: toHex(card.getPropertyValue('--tb-brand').trim()),
        strong: toHex(card.getPropertyValue('--tb-brand-strong').trim()),
      };
    });
    expect(colours.style).toBe('solid');
    expect(colours.width).toBeGreaterThanOrEqual(2);
    expect(contrast(colours.ring, colours.brand)).toBeGreaterThanOrEqual(3);
    expect(contrast(colours.ring, colours.strong)).toBeGreaterThanOrEqual(3);

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/training/today?sessionId=00000000-0000-4000-8000-00000000b001');
  });
}

test('a tap anywhere on the card opens the workout: the name’s link covers it', async ({
  page,
}) => {
  await openToday(page, { state: 'in progress' });
  // The summary is not a link of its own: a tap on it lands on the name's link, stretched over it.
  const summary = (await page.locator('section.today-card .summary').boundingBox())!;
  await page.mouse.click(summary.x + summary.width / 2, summary.y + summary.height / 2);
  await expect(page).toHaveURL('/training/today?sessionId=00000000-0000-4000-8000-00000000b001');
});

test('with motion, a workout of one’s own finished from the plate: the tick draws and the plate turns once, centred, nothing before the tick (R7.2c)', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let finished = false;
  const running = ownWorkout();
  await openTraineeToday(page, 390, 844, {
    day: () => ({ ...STATES['nothing assigned'].day, ownWorkout: finished ? null : running }),
    carryOn: true,
    extra: {
      [`POST /api/training/me/workouts/${OWN_WORKOUT_ID}/complete`]: (route: Route) => {
        finished = true;
        return json(route, 200, {
          id: OWN_WORKOUT_ID,
          status: 'Completed',
          startedAtUtc: running.startedAtUtc,
          completedAtUtc: '2026-09-20T08:25:00Z',
          version: 5,
          finishSummary: {
            durationSeconds: 1500,
            completedSetCount: 1,
            totalSetCount: 3,
            volume: [{ unit: 'Kilogram', loadTimesRepetitions: 200 }],
            personalRecords: [],
            startingLines: [],
          },
        });
      },
    },
  });
  const plate = page.locator('app-client-tabs app-today-plate a.plate');
  // A workout of one's own begun: CONTINUE, with no arc.
  await expect(plate).toHaveAttribute('data-look', 'continue');
  await plate.click();
  await expect(page).toHaveURL(`/training/today?sessionId=${OWN_WORKOUT_ID}`);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  await expect(page.getByRole('heading', { name: /Workout done/ })).toBeVisible();

  // Hold the plate's moves at their start once the dock is back.
  await page.evaluate(() => {
    document.addEventListener(
      'animationstart',
      (event) => {
        const target = event.target as Element;
        if (target.closest('app-today-plate')) {
          for (const animation of target.getAnimations()) animation.pause();
        }
      },
      true,
    );
  });
  await page.locator('a.finish-home').click();
  await expect(page).toHaveURL('/');
  await expect(plate).toHaveAttribute('data-look', 'done');
  const moves = () =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((animation) => {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          return target instanceof Element && target.closest('app-today-plate') !== null;
        })
        .map((animation) =>
          (animation as CSSAnimation).animationName.replace(/^.*?(tb-plate-\w+)$/, '$1'),
        )
        .sort(),
    );
  await expect.poll(moves).toEqual(['tb-plate-tick', 'tb-plate-turn']);

  // Nothing of the tick shows before it draws: its dash is out of the path, round caps and all.
  const start = await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      if (target instanceof Element && target.closest('app-today-plate')) animation.currentTime = 0;
    }
    const tick = document.querySelector<SVGPathElement>('app-client-tabs .p-tick')!;
    const style = getComputedStyle(tick);
    return {
      length: tick.getTotalLength(),
      offset: parseFloat(style.strokeDashoffset),
      dash: style.strokeDasharray.split(/[ ,]+/).map(parseFloat),
      cap: parseFloat(style.strokeWidth) / 2,
    };
  });
  const [dash, gap] = start.dash;
  expect(dash).toBeGreaterThan(start.length);
  expect(start.offset).toBeGreaterThanOrEqual(dash + start.cap);
  expect(start.offset + start.length).toBeLessThanOrEqual(dash + gap - start.cap);

  // Half way through the turn the plate stands where it did: the link, its picture, the dock's centre.
  const geometry = () =>
    page.evaluate(() => {
      const box = (selector: string) => {
        const { x, width, y, height } = document.querySelector(selector)!.getBoundingClientRect();
        return { centre: Math.round((x + width / 2) * 10) / 10, y: Math.round(y), height };
      };
      return {
        dock: box('app-client-tabs nav.client-tabs').centre,
        link: box('app-client-tabs a.plate'),
        round: box('app-client-tabs a.plate .round'),
      };
    });
  const before = await geometry();
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      if (target instanceof Element && target.closest('app-today-plate')) {
        animation.currentTime = 300;
      }
    }
  });
  const turning = await geometry();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.querySelector('app-client-tabs g.turn')!).transform,
    ),
  ).not.toBe('none');
  expect(turning).toEqual(before);
  expect(Math.abs(turning.link.centre - turning.dock)).toBeLessThanOrEqual(1);

  // Once: when the turn ends the picture rests, and nothing plays again.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      const target = (animation.effect as KeyframeEffect | null)?.target;
      if (target instanceof Element && target.closest('app-today-plate')) animation.finish();
    }
  });
  await expect(page.locator('app-client-tabs g.turn')).not.toHaveClass(/m-finish/);
  await expect.poll(moves).toEqual([]);
});

// ---------- a trainee's plan on Today: one line, and on Pro the programs card (trainee fix plan CX02b) ----------

/** A trainee's own plans as `GET /api/client-plan/me` gives them on 15 Oct, with Free beside them. */
function ownPlans(plans: object[]) {
  return {
    today: '2026-10-15',
    plans,
    coachName: null,
    renewal: null,
    tier: 'Free',
    free: { name: 'Free', since: '2026-09-01', status: 'Active', features: ['Training'] },
  };
}

/** A Pro plan running until Thu 29 Oct, sold under the house's own product name. */
const RUNNING_PRO = {
  id: '00000000-0000-4000-8000-0000000000c9',
  name: 'Pro+ Programs',
  optionLabel: '4 weeks',
  description: null,
  startDate: '2026-10-02',
  lastDay: '2026-10-29',
  cancelledOn: null,
  status: 'Active',
  features: ['Training'],
  houseTier: 'ProPlus',
};

/** TB Gym's Pro-on offer for that plan (CX21a's read): Pro until Thu 29 Oct and no program holds days. */
const PRO_ON_OFFERS = offersView(proOnOfferView(RUNNING_PRO.lastDay), { today: '2026-10-15' });

/** What the house sells on 15 Oct, with the asks given. */
function housePlans(asks: object[] = []) {
  return { today: '2026-10-15', asksOpen: true, whishNumber: null, plans: [], asks, contact: null };
}

/** A Pro ask the trainee said they paid for. */
const MONEY_SENT_ASK = {
  id: '00000000-0000-4000-8000-0000000000a1',
  offerId: '00000000-0000-4000-8000-0000000000e1',
  tier: 'ProPlus',
  planName: 'Pro+ Programs',
  optionLabel: '4 weeks',
  priceAmount: '47.5',
  priceCurrency: 'USD',
  durationCount: 4,
  durationUnit: 'Week',
  askedOn: '2026-10-14',
  state: 'MoneySent',
  moneySent: { whishName: 'Maya Haddad', whishNumber: '+961 71 234567', sentOn: '2026-10-14' },
  outcome: null,
};

for (const [width, height, mode] of [
  [390, 844, 'system'],
  [1440, 900, 'system'],
  [390, 844, 'dark'],
] as const) {
  test(`at ${width}px, ${mode}, a trainee on Pro with no program reads TB Gym’s Pro-on offer, which holds the filled button (CX21b1)`, async ({
    page,
  }) => {
    await openTraineeToday(page, width, height, {
      tier: 'ProPlus',
      extra: {
        'GET /api/auth/me': (route: Route) =>
          json(route, 200, { ...MAYA, preferredThemeMode: mode }),
        'GET /api/client-plan/me': (route: Route) => json(route, 200, ownPlans([RUNNING_PRO])),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, housePlans()),
        'GET /api/training/me/offers': (route: Route) => json(route, 200, PRO_ON_OFFERS),
      },
    });

    const card = page.locator('[data-offer="ProOn"]');
    // The tier's name (Q3), never the product's; the coachless plan's words (L262).
    await expect(card.locator('.label')).toHaveText('TB Gym offer');
    await expect(card.getByRole('heading', { level: 2 })).toHaveText('Pro is on until Thu 29 Oct.');
    const choose = card.getByRole('link', { name: 'Choose your program' });
    await expect(choose).toHaveAttribute('href', '/training/house-programs');
    await expect(choose).toHaveClass(/tb-button--filled/);
    // One filled button on the page: Start a workout steps back to an outline.
    await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--outlined/);
    // The card says the plan already, so no line repeats it.
    await expect(page.locator('[data-plan-line]')).toHaveCount(0);
    if (mode === 'dark') await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx02b-today-pro-${width}-${mode}.png`),
      fullPage: true,
    });
  });
}

test('a trainee who said they paid reads one line on Today, which opens Membership', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, {
    tier: 'Free',
    extra: {
      'GET /api/client-plan/me': (route: Route) => json(route, 200, ownPlans([])),
      'GET /api/house-plans/me': (route: Route) => json(route, 200, housePlans([MONEY_SENT_ASK])),
    },
  });

  const line = page.locator('[data-plan-line]');
  await expect(line).toHaveText(
    'You told TB Gym you paid for Pro. It’s booked once the money is there.',
  );
  await expect(page.locator('[data-offer]')).toHaveCount(0);
  await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--filled/);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx02b-today-line-390.png'),
    fullPage: true,
  });
  await line.getByRole('link').click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();
});

test('a trainee’s Today keeps the Pro-on offer inside the screen at 200% text', async ({
  page,
}) => {
  await openTraineeToday(page, 360, 780, {
    tier: 'ProPlus',
    extra: {
      'GET /api/client-plan/me': (route: Route) => json(route, 200, ownPlans([RUNNING_PRO])),
      'GET /api/house-plans/me': (route: Route) => json(route, 200, housePlans()),
      'GET /api/training/me/offers': (route: Route) => json(route, 200, PRO_ON_OFFERS),
    },
  });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  await expect(page.locator('[data-offer="ProOn"]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: test.info().outputPath('cx02b-today-pro-200-percent-360.png'),
    fullPage: true,
  });
});

// ---------- Today is the week: TB Gym's starter on Today (the trainee fix plan's CX14b1) ----------

/** CX19c's card settings, naming {Coach}. */
const RAMI_CARD = { firstName: 'Rami', lineOne: null, lineTwo: null };
const STARTER_DAY_A = starterSession().sessionId;
const STARTER_DAY_B = starterSession({
  sessionId: '00000000-0000-4000-8000-00000000c0b1',
  letter: 'B',
  name: 'Day B',
  day: '2026-09-22',
});
/** Each of the starter's days on Sunday 20 Sep: its card's heading, and a line only it says. */
const STARTER_STATES = {
  'first day, Day A due': {
    day: () => starterDay({ startsOn: TODAY, due: starterDue() }),
    standing: () =>
      starterStanding({
        target: 1,
        pairs: [{ letter: 'A', day: TODAY, done: false, moved: false }],
      }),
    heading: 'Today · Day A',
    says: 'last time 8 kg × 10',
    line: 'Week 1 of Full Body Starter · 0 of 1 done',
  },
  'Thursday’s session still here': {
    day: () =>
      starterDay({
        due: starterDue({ stillHere: true, day: '2026-09-17', moveTo: '2026-09-21' }),
      }),
    standing: () => starterStanding(),
    heading: 'Day A',
    says: 'Thursday’s session is still here.',
    line: 'Week 1 of Full Body Starter · 0 of 2 done',
  },
  'Day A done today': {
    day: () =>
      starterDay({
        doneToday: starterSession(),
        next: STARTER_DAY_B,
        weekDoneCount: 1,
        doneCount: 1,
        firstDoneOn: TODAY,
      }),
    standing: () =>
      starterStanding({
        target: 1,
        done: 1,
        doneOn: TODAY,
        pairs: [{ letter: 'A', day: TODAY, done: true, moved: false }],
      }),
    heading: 'Day A done.',
    says: 'Next: Tuesday · Day B',
    line: 'Week 1 of Full Body Starter · 1 of 1 done',
  },
  'week 1 done today': {
    day: () =>
      starterDay({
        doneToday: { ...STARTER_DAY_B, day: TODAY },
        weekDoneToday: true,
        weekDoneCount: 2,
        doneCount: 2,
        firstDoneOn: '2026-09-17',
        next: starterSession({ weekNumber: 2, day: '2026-09-22' }),
      }),
    standing: () =>
      starterStanding({
        done: 2,
        doneOn: TODAY,
        pairs: [
          { letter: 'A', day: '2026-09-17', done: true, moved: false },
          { letter: 'B', day: TODAY, done: true, moved: false },
        ],
      }),
    heading: 'Week 1 done.',
    says: '2 of 2. That’s the whole week.',
    line: 'Week 1 of Full Body Starter · 2 of 2 done',
  },
  'a rest day after the first session': {
    day: () =>
      starterDay({
        next: STARTER_DAY_B,
        weekDoneCount: 1,
        doneCount: 1,
        firstDoneOn: '2026-09-19',
      }),
    standing: () =>
      starterStanding({
        target: 1,
        done: 1,
        doneOn: '2026-09-19',
        pairs: [{ letter: 'A', day: '2026-09-19', done: true, moved: false }],
      }),
    heading: 'Rest day.',
    says: 'Next: Tuesday · Day B, about 35 minutes.',
    line: 'Week 1 of Full Body Starter · 1 of 1 done',
  },
  'a paused week': {
    day: () => starterDay({ next: STARTER_DAY_B, paused: true, firstDoneOn: '2026-09-17' }),
    standing: () => starterStanding({ paused: true, pairs: [] }),
    heading: 'This week is paused.',
    says: 'Day B is next, on Tuesday.',
    line: 'Week 1 of Full Body Starter · paused this week',
  },
  'a new week': {
    day: () => starterDay({ next: STARTER_DAY_B, newWeek: true, firstDoneOn: '2026-09-17' }),
    standing: () =>
      starterStanding({
        target: 1,
        done: 1,
        doneOn: '2026-09-17',
        pairs: [{ letter: 'A', day: '2026-09-17', done: true, moved: false }],
      }),
    heading: 'New week.',
    says: 'Day B is Tuesday.',
    line: 'Week 1 of Full Body Starter · 1 of 1 done',
  },
  'the day before the start': {
    day: () => starterDay({ startsOn: '2026-09-21', next: starterSession({ day: '2026-09-21' }) }),
    // Before the house week holding the start day, the week is the trainee's own (CX14a): their days a week.
    standing: () =>
      starterStanding({
        kind: 'Logger',
        target: 2,
        programName: null,
        week: null,
        weeks: null,
        pairs: [],
      }),
    heading: 'Tomorrow · Day A',
    says: 'about 35 minutes · 4 moves',
    line: '0 of 2 this week',
  },
} as const;
type StarterState = keyof typeof STARTER_STATES;

/** A trainee of the house who follows the starter, with {Coach} named on the card settings. */
async function openStarterToday(
  page: Page,
  state: StarterState,
  width = 390,
  height = 844,
  extra: TraineeToday['extra'] = {},
) {
  await openTraineeToday(page, width, height, {
    day: STARTER_STATES[state].day,
    standing: STARTER_STATES[state].standing,
    heading: STARTER_STATES[state].heading,
    extra: { 'GET /api/house/coach': (route: Route) => json(route, 200, RAMI_CARD), ...extra },
  });
}

const slug = (state: string) =>
  state
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

for (const state of Object.keys(STARTER_STATES) as StarterState[]) {
  test(`at 390px a starter’s day, ${state}, reads its card and passes the scan (CX14b)`, async ({
    page,
  }) => {
    await openStarterToday(page, state);

    const card = page.locator('section.today-card');
    await expect(card).toContainText(STARTER_STATES[state].says);
    // The bar above the card, in place of the strip, with its line (CX14b2).
    const bar = page.locator('section.today-week--bar');
    await expect(bar.locator('[data-week-line]')).toHaveText(STARTER_STATES[state].line);
    await expect(page.locator('.today-week-days')).toHaveCount(0);
    // R11: no count of a miss, no red, no streak.
    await expect(card).not.toContainText(/missed|overdue|streak|late/i);
    await expect(bar).not.toContainText(/missed|overdue|streak|late|%/i);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx14b-today-starter-${slug(state)}-390.png`),
      fullPage: true,
    });
  });

  test(`at 360px in dark mode and at 200% text a starter’s day, ${state}, stays inside the card (CX14b)`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openStarterToday(page, state, 360, 780);
    const card = page.locator('section.today-card');
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx14b-today-starter-${slug(state)}-360-dark.png`),
      fullPage: true,
    });

    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expect(card).toContainText(STARTER_STATES[state].says);
    await expectNoHorizontalOverflow(page);
    const box = (await card.boundingBox())!;
    for (const part of await card.locator('h2, p, li, figure, button').all()) {
      const inner = await part.boundingBox();
      if (inner === null) continue;
      expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width + 1);
    }
    await page.screenshot({
      path: test.info().outputPath(`cx14b-today-starter-${slug(state)}-360-dark-200.png`),
      fullPage: true,
    });
  });
}

test('at 390px a starter’s training day matches its baseline: the session, its moves, {Coach}’s line and START (CX14b)', async ({
  page,
}) => {
  await openStarterToday(page, 'first day, Day A due');

  const card = page.locator('section.today-card');
  await expect(card).toHaveClass(/today-card--hero/);
  const name = page.locator('#today-training-heading a.today-open');
  await expect(name).toHaveAttribute('href', `/training/house-sessions/${STARTER_DAY_A}`);
  const moves = card.getByRole('list', { name: 'This session’s moves' });
  await expect(moves.locator('.starter-move')).toHaveText([
    'Goblet squat · 2 × 10',
    'Push-up · 2 × 6–12',
    'One-arm dumbbell row · 2 × 8–10',
    'Glute bridge · 2 × 12',
  ]);
  await expect(moves.locator('.starter-last')).toHaveText([
    'last time 8 kg × 10',
    'first time',
    'last time 12 kg × 10',
    'first time',
  ]);
  const line = card.locator('[data-coach-line]');
  await expect(line.locator('blockquote')).toHaveText('Twice a week is enough to start.');
  await expect(line.locator('figcaption')).toHaveText('— Rami, to everyone starting out');
  // The plate is the day's one button: START, to the session's page.
  const plate = page.locator('app-client-tabs app-today-plate a.plate');
  await expect(plate).toHaveAttribute('data-look', 'start');
  await expect(plate).toHaveAttribute('href', `/training/house-sessions/${STARTER_DAY_A}`);
  await expect(plate).toHaveAttribute('aria-label', 'Start workout: Day A');
  await expect(card.getByRole('button')).toHaveCount(0);
  await expect(page).toHaveScreenshot('client-today-starter-390.png');
  // The keyboard reaches the card's link, then leaves the card for the page below it.
  await name.focus();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement?.closest('section.today-card'))).toBe(
    null,
  );
});

test('at 390px a starter’s rest day matches its baseline: the next session, {Coach}’s soreness line and a workout of one’s own (CX14b)', async ({
  page,
}) => {
  await openStarterToday(page, 'a rest day after the first session');

  const card = page.locator('section.today-card');
  await expect(card).not.toHaveClass(/today-card--hero/);
  const next = card.locator('.starter-next');
  await expect(next.getByRole('link', { name: 'Day B' })).toHaveAttribute(
    'href',
    `/training/house-sessions/${STARTER_DAY_B.sessionId}`,
  );
  await expect(card.locator('[data-coach-line] figcaption')).toHaveText(
    '— Rami, to everyone after session one',
  );
  const own = card.getByRole('button', { name: 'Start a workout of your own' });
  await expect(card.locator('[data-starter-own]')).toHaveText(
    'At the gym today anyway? Start a workout of your own',
  );
  await expect(page.locator('app-client-tabs app-today-plate a.plate')).toHaveAttribute(
    'data-look',
    'quiet',
  );
  await expect(page).toHaveScreenshot('client-today-starter-rest-390.png');
  // The keyboard order inside the card: Day B's page, then the workout of one's own.
  await next.getByRole('link', { name: 'Day B' }).focus();
  await page.keyboard.press('Tab');
  await expect(own).toBeFocused();
});

// ---------- Today is the week: the bar, Pause this week and the move (the trainee fix plan's CX14b2) ----------

const STARTER_FOLLOW = '00000000-0000-4000-8000-00000000f011';
const PAUSE_URL = `/api/training/me/starter/${STARTER_FOLLOW}/pauses/2026-09-14`;
/** What CX11a3's routes answer; Today reads the day and the week again rather than reading this. */
const STARTER_ANSWER = {
  isAllowed: true,
  accessReason: 'Granted',
  today: TODAY,
  follow: null,
  sessions: [],
  nextSessionId: null,
  doneCount: 0,
  sessionCount: 0,
  isFinished: false,
  finishedOn: null,
};

test('at 390px the keyboard reaches the week’s options, then the card’s link, then Move (CX14b2)', async ({
  page,
}) => {
  await openStarterToday(page, 'Thursday’s session still here');

  const options = page.getByRole('button', { name: 'This week’s options' });
  const name = page.locator('#today-training-heading a.today-open');
  const move = page.getByRole('button', { name: 'Move it to Monday' });
  await expect(move).toBeVisible();
  // The bar stands above the card, its options under its line.
  const bar = (await page.locator('section.today-week--bar').boundingBox())!;
  const card = (await page.locator('section.today-card').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(card.y + 1);
  await options.focus();
  await page.keyboard.press('Tab');
  await expect(name).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(move).toBeFocused();
  await page.screenshot({
    path: test.info().outputPath('cx14b2-today-move-focused-390.png'),
    fullPage: true,
  });
});

test('at 390px a starter’s week pauses and carries on by keyboard, sent with the version, the bar and the card redrawn with no reload (CX14b2)', async ({
  page,
}) => {
  let paused = false;
  const sent: { method: string; body: unknown }[] = [];
  const rest = STARTER_STATES['a rest day after the first session'];
  const pausedWeek = STARTER_STATES['a paused week'];
  const change = (to: boolean) => (route: Route) => {
    sent.push({ method: route.request().method(), body: route.request().postDataJSON() });
    paused = to;
    return json(route, 200, STARTER_ANSWER);
  };
  await openTraineeToday(page, 390, 844, {
    day: () => (paused ? pausedWeek : rest).day(),
    standing: () => (paused ? pausedWeek : rest).standing(),
    heading: rest.heading,
    extra: {
      'GET /api/house/coach': (route: Route) => json(route, 200, RAMI_CARD),
      [`PUT ${PAUSE_URL}`]: change(true),
      [`DELETE ${PAUSE_URL}`]: change(false),
    },
  });
  await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));

  const heading = page.locator('#today-training-heading');
  const line = page.locator('section.today-week--bar [data-week-line]');
  const options = page.getByRole('button', { name: 'This week’s options' });
  await expect(line).toHaveText(rest.line);
  await options.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  const pause = page.getByRole('button', { name: 'Pause this week' });
  await expect(pause).toBeFocused();
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx14b2-today-options-open-390.png'),
    fullPage: true,
  });
  await page.keyboard.press('Enter');

  await expect(heading).toHaveText('This week is paused.');
  await expect(line).toHaveText(pausedWeek.line);
  await expect(page.locator('section.today-week--bar .plate')).toHaveCount(0);
  await expect(options).toBeFocused();
  expect(sent).toEqual([{ method: 'PUT', body: { version: 3 } }]);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx14b2-today-paused-390.png'),
    fullPage: true,
  });

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Carry on this week' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText('Rest day.');
  await expect(line).toHaveText(rest.line);
  expect(sent).toEqual([
    { method: 'PUT', body: { version: 3 } },
    { method: 'DELETE', body: { version: 3 } },
  ]);
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
});

test('at 390px a session still here moves to the day named, sent with the version, and the card reads the new day (CX14b2)', async ({
  page,
}) => {
  let moved = false;
  const sent: unknown[] = [];
  const still = STARTER_STATES['Thursday’s session still here'];
  const dayB = { sessionId: STARTER_DAY_B.sessionId, letter: 'B', name: 'Day B' };
  await openTraineeToday(page, 390, 844, {
    day: () => (moved ? starterDay({ due: starterDue(dayB) }) : still.day()),
    standing: () =>
      moved
        ? starterStanding({
            target: 1,
            pairs: [{ letter: 'B', day: TODAY, done: false, moved: false }],
          })
        : still.standing(),
    heading: still.heading,
    extra: {
      'GET /api/house/coach': (route: Route) => json(route, 200, RAMI_CARD),
      [`PUT /api/training/me/starter/${STARTER_FOLLOW}/moves/${STARTER_DAY_A}`]: (route: Route) => {
        sent.push(route.request().postDataJSON());
        moved = true;
        return json(route, 200, STARTER_ANSWER);
      },
    },
  });

  await page.getByRole('button', { name: 'Move it to Monday' }).click();

  const heading = page.locator('#today-training-heading');
  await expect(heading).toHaveText('Today · Day B');
  await expect(heading).toBeFocused();
  await expect(page.getByRole('button', { name: /^Move it to/ })).toHaveCount(0);
  expect(sent).toEqual([{ movedTo: '2026-09-21', version: 3 }]);
  await expect(page.locator('section.today-week--bar [data-week-line]')).toHaveText(
    'Week 1 of Full Body Starter · 0 of 1 done',
  );
  await page.screenshot({
    path: test.info().outputPath('cx14b2-today-moved-390.png'),
    fullPage: true,
  });
});

test('a week read with no standing, as a coach’s client’s, keeps the strip and no week’s options (CX14b2)', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844);
  await expect(page.locator('.today-week-days')).toBeVisible();
  await expect(page.locator('app-week-bar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'This week’s options' })).toHaveCount(0);
});

test('a rest day of a trainee’s program says a session of this week still here, linked to Training, and the plate stays quiet (CX14b)', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, {
    heading: 'Rest day',
    extra: {
      'GET /api/training/me/upcoming': (route: Route) =>
        json(
          route,
          200,
          upcoming({
            stillHere: { sessionId: 'lower-b', date: '2026-09-17', name: 'Lower B' },
          }),
        ),
    },
  });

  const line = page.locator('section.today-card [data-still-here]');
  await expect(line).toHaveText('Lower B is still here. Do it today; the week ends today.');
  await expect(line.getByRole('link', { name: 'Lower B' })).toHaveAttribute(
    'href',
    '/training/program',
  );
  await expect(page.getByRole('link', { name: 'View training' })).toHaveCount(0);
  await expect(page.locator('app-client-tabs app-today-plate a.plate')).toHaveAttribute(
    'data-look',
    'quiet',
  );
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx14b-today-program-still-here-390.png'),
    fullPage: true,
  });
});

// ---------- the trainee fix plan's CX22b: the day TB Gym's starter is finished (the lead's call L287) ----------

test.describe('the day the starter is finished (CX22b)', () => {
  const END_PATH = `/api/training/me/starter/${STARTER_FOLLOW}/end`;
  /**
   * The starter's last session, Day B of week 3, done today: the week and the starter with it, and the day read's week
   * done today, as the server says it.
   */
  const finishedDay = () => ({
    ...starterDay({
      programWeek: 3,
      doneToday: starterSession({ weekNumber: 3, letter: 'B', name: 'Day B' }),
      weekDoneToday: true,
      weekDoneCount: 2,
      doneCount: 6,
      firstDoneOn: '2026-09-03',
      finished: true,
    }),
    week: { trainedToday: 1, trainedBeforeToday: true, weekDoneOn: TODAY },
  });
  /** The day before in the last week: Day A of week 3 done, Day B still to come. */
  const dayBefore = () =>
    starterDay({
      programWeek: 3,
      doneToday: starterSession({ weekNumber: 3 }),
      weekDoneCount: 1,
      doneCount: 5,
      firstDoneOn: '2026-09-03',
      next: starterSession({ weekNumber: 3, letter: 'B', name: 'Day B', day: '2026-09-22' }),
    });
  const lastWeek = (done: number) =>
    starterStanding({
      week: 3,
      target: 2,
      done,
      doneOn: TODAY,
      pairs: [
        { letter: 'A', day: done === 2 ? '2026-09-17' : TODAY, done: true, moved: false },
        { letter: 'B', day: done === 2 ? TODAY : '2026-09-22', done: done === 2, moved: false },
      ],
    });
  /** Today on the day, with the end's read answered as given; returns its reads. */
  async function openFinished(
    page: Page,
    width: number,
    height: number,
    end: (route: Route) => Promise<void> | void = (route) =>
      json(route, 200, { isAllowed: true, accessReason: 'Granted', end: starterEndView() }),
    coach: (route: Route) => Promise<void> | void = (route) => json(route, 200, RAMI_CARD),
  ): Promise<string[]> {
    const endReads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === END_PATH) endReads.push(request.url());
    });
    await openTraineeToday(page, width, height, {
      day: finishedDay,
      standing: () => lastWeek(2),
      heading: 'Full Body Starter finished.',
      extra: { [`GET ${END_PATH}`]: end, 'GET /api/house/coach': coach },
    });
    return endReads;
  }
  const part = (page: Page) => page.locator('section.today-card app-program-end');

  test('at 390px the card says the starter is finished, a lift’s day 1 against today, {Coach}’s sentence and the program after it; axe clean, and the keyboard reaches “See Strength Base 1”', async ({
    page,
  }) => {
    const endReads = await openFinished(page, 390, 844);

    const card = page.locator('section.today-card');
    await expect(card).toHaveClass(/today-card--hero/);
    const heading = page.locator('#today-training-heading');
    await expect(heading.locator('em')).toHaveText('finished.');
    await expect(heading.locator('bdi')).toHaveAttribute('dir', 'auto');
    await expect(part(page).locator('[data-end-line]')).toHaveText(
      'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 today',
    );
    await expect(part(page).locator('[data-end-coach] blockquote')).toHaveText(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    await expect(part(page).locator('[data-end-coach] figcaption')).toHaveText(
      '— Rami, to everyone who finishes it',
    );
    const next = part(page).getByRole('link', { name: 'See Strength Base 1', exact: true });
    await expect(next).toHaveAttribute('href', '/training/house-programs/listing-strength-base-1');
    await expect(next).toHaveClass(/tb-button--outlined/);
    // None of {Coach}'s three lines, and not the week's words: the end speaks for the day.
    await expect(card.locator('[data-coach-line]')).toHaveCount(0);
    await expect(card).not.toContainText(/Week 3 done|That’s the whole week/);
    // Nothing counted, no streak, no percentage (R11).
    await expect(card).not.toContainText(/streak|%|missed/i);
    // The plate keeps the week's face on the day the week is done (CX14c) and the bar its line, as built.
    await expect(page.locator('app-client-tabs app-today-plate a.plate')).toHaveAttribute(
      'data-look',
      'week',
    );
    await expect(page.locator('section.today-week--bar [data-week-line]')).toHaveText(
      'Week 3 of Full Body Starter · 2 of 2 done',
    );
    expect(endReads).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx22b-today-finished-390.png'),
      fullPage: true,
    });
    // By keyboard, from the top of the page to the program after it.
    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press('Tab');
      if (await next.evaluate((link) => link === document.activeElement)) break;
    }
    await expect(next).toBeFocused();
    await page.screenshot({
      path: test.info().outputPath('cx22b-today-finished-keyboard-390.png'),
      fullPage: true,
    });
  });

  for (const look of ['dark', 'light'] as const) {
    test(`at 360px with 200% text, ${look}, the line wraps whole inside the card and axe stays clean`, async ({
      page,
    }) => {
      if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      await openFinished(page, 360, 780);
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

      const card = page.locator('section.today-card');
      await expect(part(page).locator('[data-end-line]')).toBeVisible();
      await expectNoHorizontalOverflow(page);
      const box = (await card.boundingBox())!;
      for (const inner of await card.locator('h2, p, figure, a').all()) {
        const edge = await inner.boundingBox();
        if (edge === null) continue;
        expect(edge.x + edge.width).toBeLessThanOrEqual(box.x + box.width + 1);
      }
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx22b-today-finished-360-200-${look}.png`),
        fullPage: true,
      });
    });
  }

  test('with {Coach}’s card empty the sentence stands unlabelled', async ({ page }) => {
    await openFinished(page, 390, 844, undefined, (route) => route.fulfill({ status: 204 }));

    await expect(part(page).locator('[data-end-coach] blockquote')).toHaveText(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    await expect(part(page).locator('[data-end-coach] figcaption')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test.describe('the end’s read failing', () => {
    test.use({ allowedConsoleErrors: { patterns: [/status of 503 .*\/end$/] } });

    test('leaves the heading standing alone', async ({ page }) => {
      const endReads = await openFinished(page, 390, 844, (route) =>
        route.fulfill({ status: 503, body: '' }),
      );

      expect(endReads).toHaveLength(1);
      await expect(part(page)).toHaveCount(0);
      await expect(page.locator('section.today-card [data-coach-line]')).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  });

  test('the day before, a session done in the last week reads as built and asks for no end', async ({
    page,
  }) => {
    const endReads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === END_PATH) endReads.push(request.url());
    });
    await openTraineeToday(page, 390, 844, {
      day: dayBefore,
      standing: () => lastWeek(1),
      heading: 'Day A done.',
      extra: { 'GET /api/house/coach': (route: Route) => json(route, 200, RAMI_CARD) },
    });

    await expect(page.locator('section.today-card')).toContainText('Next: Tuesday · Day B');
    await expect(page.locator('app-program-end')).toHaveCount(0);
    expect(endReads).toEqual([]);
  });
});

// ---------- the trainee fix plan's CX14d: a logger's Next up, and at most one ask on Today ----------

/** What Chrome fires when a page can be installed, as Me's specs fake it: the install banner then has something to offer. */
async function offerInstall(page: Page): Promise<void> {
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: () => Promise.resolve(),
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(event);
  });
}

for (const [width, height, text] of [
  [390, 844, ''],
  [360, 780, '200%'],
] as const) {
  test(`at ${width}px${text ? ` with ${text} text` : ''} a logger’s start card names Next up, the routine started longest ago, its start first (CX14d)`, async ({
    page,
  }) => {
    await openTraineeToday(page, width, height, {
      extra: {
        'GET /api/training/me/routines': (route: Route) =>
          json(
            route,
            200,
            routinesView(
              [
                ['Push day', '2026-10-12'],
                ['Legs', '2026-10-14'],
                ['Core', '2026-10-13'],
                ['Pull day', '2026-10-05'],
              ].map(([name, lastStartedOn], index) =>
                routineView({ routineId: `routine-${index + 1}`, name, lastStartedOn }),
              ),
              { limit: 50, isFreeLimit: false, canSave: true },
            ),
          ),
      },
    });
    if (text) await page.addStyleTag({ content: `html { font-size: ${text} !important; }` });

    const card = page.locator('section.today-card');
    await expect(card.locator('[data-next-up]')).toHaveText(
      'Next up · Pull day · last done Mon 5 Oct',
    );
    // Next up's start first, even past the first three saved; the others in the order saved.
    await expect(card.locator('[data-start-routine]')).toHaveText(['Pull day', 'Push day', 'Legs']);
    await expect(card.locator('[data-all-routines]')).toBeVisible();
    await expect(card.locator('.today-action')).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx14d-today-next-up-${width}${text ? '-200' : ''}.png`),
      fullPage: true,
    });
  });
}

// The trainee fix plan's CX21b2 (the lead's call L273): Next up ends with the routine's best set, from the routines
// read Today already makes; at 320 px it wraps, its set whole, never sideways.
for (const [width, height] of [
  [320, 640],
  [390, 844],
] as const) {
  test(`at ${width}px Next up ends with the routine’s best set, wrapped and never sideways (CX21b2)`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/')) requests.push(new URL(request.url()).pathname);
    });
    await openTraineeToday(page, width, height, {
      extra: {
        'GET /api/training/me/routines': (route: Route) =>
          json(
            route,
            200,
            routinesView([
              routineView({
                routineId: 'routine-1',
                name: 'Push day',
                lastStartedOn: '2026-10-12',
              }),
              routineView({
                routineId: 'routine-2',
                name: 'Pull day',
                lastStartedOn: '2026-10-05',
                best: {
                  exerciseId: 'deadlift',
                  exerciseName: 'Romanian deadlift',
                  repetitions: 3,
                  load: '125',
                  unit: 'Kilogram',
                },
              }),
            ]),
          ),
      },
    });

    const nextUp = page.locator('section.today-card [data-next-up]');
    await expect(nextUp).toHaveText(
      'Next up · Pull day · last done Mon 5 Oct · best Romanian deadlift 125 kg × 3',
    );
    // The set keeps its load, unit and reps on one line whatever wraps before it.
    const setLines = await nextUp.locator('[data-next-up-best]').evaluate((span) => {
      const set = span.lastChild!;
      const range = document.createRange();
      range.selectNodeContents(set);
      return new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top))).size;
    });
    expect(setLines).toBe(1);
    // It wraps at 320 px, and nothing goes past the screen's edge.
    if (width === 320) {
      const box = (await nextUp.boundingBox())!;
      const line = await nextUp.evaluate((p) => parseFloat(getComputedStyle(p).lineHeight));
      expect(box.height).toBeGreaterThan(line * 1.5);
    }
    // No request is added: the best rides on the routines read.
    expect(requests.filter((path) => path === '/api/training/me/routines')).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx21b2-today-next-up-best-${width}.png`),
      fullPage: true,
    });
  });
}

test('a trainee on Free with nothing else to ask is offered no install on Today: it moved to the first finish (CX29b2, L422)', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844);
  await offerInstall(page);

  await expect(page.locator('app-today-also')).toBeAttached();
  await expect(page.locator('app-today-plan-line')).toBeAttached();
  await expect(page.getByRole('region', { name: 'Add TB Gym to your home screen' })).toHaveCount(0);
  await expect(page.locator('app-install-card')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx29b2-today-no-install-390.png'),
    fullPage: true,
  });
});

test('on Pro with no program the Pro-on offer is the one ask, and the app’s offer waits (CX14d, CX21b1)', async ({
  page,
}) => {
  await openTraineeToday(page, 390, 844, {
    tier: 'ProPlus',
    extra: {
      'GET /api/client-plan/me': (route: Route) => json(route, 200, ownPlans([RUNNING_PRO])),
      'GET /api/house-plans/me': (route: Route) => json(route, 200, housePlans()),
      'GET /api/training/me/offers': (route: Route) => json(route, 200, PRO_ON_OFFERS),
    },
  });
  await offerInstall(page);

  await expect(page.locator('[data-offer="ProOn"]')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Add TB Gym to your home screen' })).toHaveCount(0);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx14d-today-ask-pro-390.png'),
    fullPage: true,
  });
});

// ---------- the trainee fix plan's CX38a: "I'm fasting" on Today ----------

test.describe('“I’m fasting” on a trainee’s Today (the trainee fix plan’s CX38a)', () => {
  /** A day of Ramadan 1448 by the Umm al-Qura calendar, as the house's day reads it. */
  const RAMADAN_DAY = '2027-02-20';
  /** A day after it, in Shawwal. */
  const AFTER_RAMADAN = '2027-03-20';
  const TIMING = 'Fasting: train 1 to 2 hours before iftar, or about 3 hours after.';
  const WEEK_ONE = 'First week of fasting: keep your sessions lighter than usual.';
  const DIABETES =
    'Have diabetes, or take medicine for blood sugar or blood pressure? Ask your doctor before training while fasting.';
  const INSTALL = 'Add TB Gym to your home screen';
  const nothingOn = (localDate: string) => () => ({
    ...STATES['nothing assigned'].day,
    localDate,
  });

  /** Every request that could carry the switch to the server: none may. */
  function writes(page: Page): string[] {
    const sent: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (!path.startsWith('/api/')) return;
      if (request.method() !== 'GET' || /fasting/i.test(request.postData() ?? '')) {
        sent.push(`${request.method()} ${path}`);
      }
    });
    return sent;
  }

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [360, 780, '200%'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} a day of Ramadan offers “I’m fasting” in the ask’s place; pressing it turns it on and the card says when to train`, async ({
      page,
    }) => {
      if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      const sent = writes(page);
      await openTraineeToday(page, width, height, { day: nothingOn(RAMADAN_DAY) });
      if (look === '200%') {
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      }
      await offerInstall(page);

      const offer = page.getByRole('region', { name: 'Fasting this month?' });
      await expect(offer).toBeVisible();
      await expect(offer.locator('p')).toHaveText(
        'Turn on I’m fasting, and Today suggests when to train around iftar.',
      );
      await expect(offer.getByRole('button')).toHaveText(['I’m fasting', 'Not now']);
      // One ask: the app's offer waits behind it.
      await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
      await expect(page.locator('app-fasting-day')).toHaveCount(0);
      // Under the day's card, ahead of Also today, where the one ask stands (CX14d).
      const card = (await page.locator('section.today-card').boundingBox())!;
      const box = (await offer.boundingBox())!;
      const also = (await page.locator('app-today-also').boundingBox())!;
      expect(box.y).toBeGreaterThan(card.y + card.height - 1);
      expect(also.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx38a-today-offer-${width}-${look}.png`),
        fullPage: true,
      });

      await offer.getByRole('button', { name: 'I’m fasting' }).click();

      const on = page.locator('[data-fasting-ask="on"]');
      await expect(on.locator('h2')).toHaveText('I’m fasting is on. You can turn it off on Me.');
      await expect(on.locator('h2')).toBeFocused();
      await expect(on.locator('p')).toHaveText(DIABETES);
      await expect(on.getByRole('button')).toHaveCount(0);
      // The start card says when to train, and lighter in the first week.
      await expect(page.locator('section.today-card app-fasting-day p')).toHaveText([
        TIMING,
        WEEK_ONE,
      ]);
      await expect(page.locator('app-fasting-day [aria-live], app-fasting-day [role]')).toHaveCount(
        0,
      );
      expect((await keptOnThisPhone(page))[fastingKey(MAYA.id)]).toBe(RAMADAN_DAY);
      expect(sent).toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx38a-today-on-${width}-${look}.png`),
        fullPage: true,
      });
    });
  }

  test('“Not now” puts the offer away until the next Ramadan, and no install banner takes its place (CX29b2)', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, { day: nothingOn(RAMADAN_DAY) });
    await offerInstall(page);

    await page
      .getByRole('region', { name: 'Fasting this month?' })
      .getByRole('button', { name: 'Not now' })
      .click();

    await expect(page.locator('app-fasting-offer')).toHaveCount(0);
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
    await expect(page.locator('#today-training-heading')).toBeFocused();
    const kept = await keptOnThisPhone(page);
    expect(kept[fastingKey(MAYA.id, 'fasting.offer')]).toBe('1448');
    expect(kept[fastingKey(MAYA.id)]).toBeUndefined();
    await expect(page.locator('app-fasting-day')).toHaveCount(0);

    await page.reload();
    await expect(page.locator('#today-training-heading')).toHaveText('Your workout');
    await expect(page.locator('app-fasting-offer')).toHaveCount(0);
  });

  test('a day outside Ramadan offers nothing, and no install banner either (CX29b2)', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, { day: nothingOn(AFTER_RAMADAN) });
    await offerInstall(page);

    await expect(page.locator('app-today-also')).toBeAttached();
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
    await expect(page.locator('app-fasting-offer')).toHaveCount(0);
  });

  for (const [answer, kept, lines] of [
    ['Keep it on', { fasting: RAMADAN_DAY, 'fasting.end': RAMADAN_DAY }, [TIMING]],
    ['Turn it off', { fasting: 'off' }, []],
  ] as const) {
    test(`once Ramadan has ended Today asks whether they still fast: “${answer}”`, async ({
      page,
    }) => {
      await keepFasting(page, MAYA.id, { fasting: RAMADAN_DAY });
      await openTraineeToday(page, 390, 844, { day: nothingOn(AFTER_RAMADAN) });

      const end = page.getByRole('region', { name: 'Ramadan has ended. Still fasting?' });
      await expect(end).toBeVisible();
      await expect(end.getByRole('button')).toHaveText(['Turn it off', 'Keep it on']);
      // Still on until answered: the start card says when to train, past its first week.
      await expect(page.locator('app-fasting-day p')).toHaveText([TIMING]);
      await expectNoAxeViolations(page);
      if (answer === 'Keep it on') {
        await page.screenshot({
          path: test.info().outputPath('cx38a-today-end-390.png'),
          fullPage: true,
        });
      }

      await end.getByRole('button', { name: answer }).click();

      await expect(page.locator('app-fasting-offer')).toHaveCount(0);
      await expect(page.locator('#today-training-heading')).toBeFocused();
      await expect(page.locator('app-fasting-day p')).toHaveText([...lines]);
      const phone = await keptOnThisPhone(page);
      for (const [name, value] of Object.entries(kept)) {
        expect(phone[fastingKey(MAYA.id, name as 'fasting' | 'fasting.end')]).toBe(value);
      }
    });
  }
});

test.describe('Today’s plate line (the trainee fix plan’s CX17c)', () => {
  const PLATE_LINE =
    'Your plate: half vegetables, a quarter protein, a quarter rice or bread. More in Food.';

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [360, 780, '200%'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} a Pro trainee reads the plate in one quiet line, its “More in Food” a 44 px link to Food clear of the dock`, async ({
      page,
    }) => {
      if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      await openTraineeToday(page, width, height, { tier: 'ProPlus' });
      if (look === '200%') {
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      }
      const line = page.locator('.today-below [data-plate-line]');
      await expect(line).toHaveText(PLATE_LINE);
      const link = line.getByRole('link', { name: 'More in Food' });
      await expect(link).toHaveAttribute('href', '/food');
      await link.scrollIntoViewIfNeeded();
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      // Nothing is drawn over it: the dock takes the page's ground (CX09).
      expect(
        await link.evaluate((element) => {
          const { left, top, width: w, height: h } = element.getBoundingClientRect();
          const hit = document.elementFromPoint(left + w / 2, top + h / 2);
          return hit !== null && element.contains(hit);
        }),
      ).toBe(true);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx17c-today-plate-line-${width}-${look}.png`),
        fullPage: true,
      });
    });
  }

  test('a Free trainee reads no plate line', async ({ page }) => {
    await openTraineeToday(page, 390, 844, { tier: 'Free' });
    // Today has drawn what goes under the day (where Pro's line stands), so the line's absence is an answer.
    await expect(page.locator('.today-below')).not.toHaveClass(/today-below--waiting/);
    await expect(page.locator('app-today-plan-line')).toBeAttached();
    await expect(page.locator('[data-plate-line]')).toHaveCount(0);
    await expect(page.locator('app-client-today')).not.toContainText('Your plate');
  });
});

test.describe('Today’s plate line while I’m fasting (the trainee fix plan’s CX38b)', () => {
  const FASTING_LINE =
    'Your plate while you fast: the same plate at iftar and suhoor, with protein at both. More in Food.';

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [360, 780, '200%'],
    [390, 844, 'dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} a Pro trainee reads the same plate at iftar and suhoor, “More in Food” a 44 px link to Food`, async ({
      page,
    }) => {
      await keepFasting(page, MAYA.id, { fasting: TODAY });
      if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      await openTraineeToday(page, width, height, { tier: 'ProPlus' });
      if (look === '200%') {
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      }
      const line = page.locator('.today-below [data-plate-line]');
      await expect(line).toHaveText(FASTING_LINE);
      const link = line.getByRole('link', { name: 'More in Food' });
      await expect(link).toHaveAttribute('href', '/food');
      await link.scrollIntoViewIfNeeded();
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(
        await link.evaluate((element) => {
          const { left, top, width: w, height: h } = element.getBoundingClientRect();
          const hit = document.elementFromPoint(left + w / 2, top + h / 2);
          return hit !== null && element.contains(hit);
        }),
      ).toBe(true);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx38b-today-plate-line-${width}-${look}.png`),
        fullPage: true,
      });
    });
  }

  test('a Max trainee reads it too, and a Free trainee reads no plate line while fasting', async ({
    page,
  }) => {
    await keepFasting(page, MAYA.id, { fasting: TODAY });
    await openTraineeToday(page, 390, 844, { tier: 'Max', max: 'coached' });
    await expect(page.locator('.today-below [data-plate-line]')).toHaveText(FASTING_LINE);

    await openTraineeToday(page, 390, 844, { tier: 'Free' });
    await expect(page.locator('.today-below')).not.toHaveClass(/today-below--waiting/);
    await expect(page.locator('app-today-plan-line')).toBeAttached();
    await expect(page.locator('[data-plate-line]')).toHaveCount(0);
    await expect(page.locator('app-client-today')).not.toContainText('Your plate');
  });
});

// The trainee fix plan's CX20b5 (TRN-040, T16b's item 2): a program's workout left open when its plan stopped, which
// Upcoming's first page marks finish-only (CX20a2), said on Today's card with its way to the player; the plate keeps a
// workout begun's look (L210).
test.describe('a workout left open when its plan stopped (CX20b5)', () => {
  const LEFT_OPEN_ID = '00000000-0000-4000-8000-00000000b009';
  const SENTENCE =
    '“Day B” in Strength Base 1 is still open. Its plan isn’t running now, so nothing more can be logged. Finish it to keep what you logged in your history.';
  const leftOpen = (extra: Record<string, unknown> = {}) =>
    upcoming({
      hasAssignedProgram: false,
      hasVisibleSessions: false,
      todayCoverage: null,
      unfinishedWorkouts: [
        {
          date: '2026-09-18',
          timeZoneId: 'Asia/Beirut',
          workout: strengthB({
            sessionId: LEFT_OPEN_ID,
            name: 'Day B',
            coachNotes: null,
            status: 'InProgress',
            workoutExecutionId: '00000000-0000-4000-8000-00000000e009',
            startedAtUtc: '2026-09-18T07:00:00Z',
            executionVersion: 3,
            exercises: [{ sets: sets(4, 2) }, { sets: sets(3) }],
          }),
          hasMoreNotes: false,
          finishOnly: true,
          programName: 'Strength Base 1',
          ...extra,
        },
      ],
    });

  /** No two lines of words on Today's card cross (CX06a's check, read for the card). */
  async function expectNoOverlappingWords(page: Page): Promise<void> {
    const crossings = await page.evaluate(() => {
      const card = document.querySelector('section.today-card');
      const boxes = [...(card?.querySelectorAll<HTMLElement>('h2, p, a') ?? [])]
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => ({ element, box: element.getBoundingClientRect() }));
      const found: string[] = [];
      for (const [index, a] of boxes.entries()) {
        for (const b of boxes.slice(index + 1)) {
          if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
          const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
          const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
          if (across > 1 && down > 1) {
            found.push(`${a.element.textContent?.trim()} / ${b.element.textContent?.trim()}`);
          }
        }
      }
      return found;
    });
    expect(crossings).toEqual([]);
  }

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 800, '200% dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} Today says Finish your workout with T16b’s sentence and Open workout, and the plate reads it as a workout begun`, async ({
      page,
    }) => {
      if (look !== 'light') await page.emulateMedia({ colorScheme: 'dark' });
      await openTraineeToday(page, width, height, {
        heading: 'Day B',
        tier: 'Free',
        extra: { 'GET /api/training/me/upcoming': (route: Route) => json(route, 200, leftOpen()) },
      });
      if (look === '200% dark') {
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      }

      const card = page.locator('section.today-card');
      await expect(card).toHaveClass(/today-card--hero/);
      await expect(card.locator('.today-state')).toHaveText('Finish your workout');
      await expect(card.locator('.summary')).toHaveText('2 exercises · 7 sets');
      await expect(card.locator('[data-finish-only]')).toHaveText(SENTENCE);
      const name = card.getByRole('link', { name: 'Day B', exact: true });
      await expect(name).toHaveAttribute('href', `/training/today?sessionId=${LEFT_OPEN_ID}`);
      const open = card.getByRole('link', { name: 'Open workout', exact: true });
      await expect(open).toHaveAttribute('href', `/training/today?sessionId=${LEFT_OPEN_ID}`);
      await expect(card).not.toContainText('Also scheduled today');
      await expect(card.locator('button, a.tb-button')).toHaveCount(0);
      // A 44px target, as the card's other text links.
      expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      // The plate: a workout begun, CONTINUE with its arc on Today, flat at 200% text (L210).
      const plate = page.locator('app-client-tabs app-today-plate a.plate');
      await expect(plate).toHaveAttribute(
        'aria-label',
        'Continue workout: Day B, 2 of 7 sets logged',
      );
      await expect(plate).toHaveAttribute('href', `/training/today?sessionId=${LEFT_OPEN_ID}`);
      if (look === '200% dark') {
        await expect(page.locator('app-client-tabs app-today-plate .flat .label')).toHaveText(
          'Continue',
        );
      }

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNoAxeViolations(page);
      await card.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({
        path: test
          .info()
          .outputPath(`cx20b5-today-left-open-${width}-${look.replace(/\W+/g, '-')}.png`),
      });

      // By keyboard from the card's name to Open workout, clear of the dock, and into the player.
      await name.focus();
      await page.keyboard.press('Tab');
      await expect(open).toBeFocused();
      const dock = (await page.locator('app-client-tabs nav.client-tabs').boundingBox())!;
      const box = (await open.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`/training/today?sessionId=${LEFT_OPEN_ID}`);
    });
  }

  test('without a program’s name the sentence starts at the session, and an unmarked one reads Started as before', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      heading: 'Day B',
      extra: {
        'GET /api/training/me/upcoming': (route: Route) =>
          json(route, 200, leftOpen({ programName: null })),
      },
    });
    await expect(page.locator('section.today-card [data-finish-only]')).toHaveText(
      '“Day B” is still open. Its plan isn’t running now, so nothing more can be logged. Finish it to keep what you logged in your history.',
    );

    await openTraineeToday(page, 390, 844, {
      heading: 'Day B',
      extra: {
        'GET /api/training/me/upcoming': (route: Route) =>
          json(route, 200, leftOpen({ finishOnly: false, programName: null })),
      },
    });
    const card = page.locator('section.today-card');
    await expect(card.locator('.today-state')).toHaveText('Started Fri 18 Sep');
    await expect(card.locator('[data-finish-only], [data-open-workout]')).toHaveCount(0);
  });

  test('a workout of one’s own in progress leads it, as it leads any earlier session (L212)', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      day: () => ({ ...STATES['nothing assigned'].day, ownWorkout: ownWorkout() }),
      carryOn: true,
      extra: { 'GET /api/training/me/upcoming': (route: Route) => json(route, 200, leftOpen()) },
    });
    const card = page.locator('section.today-card');
    await expect(card.locator('.today-state')).toHaveText('In progress · 1 of 3 sets logged');
    await expect(card.locator('[data-finish-only]')).toHaveCount(0);
    await expect(page.locator('app-client-tabs app-today-plate a.plate')).toHaveAttribute(
      'href',
      `/training/today?sessionId=${OWN_WORKOUT_ID}`,
    );
  });
});

// The trainee fix plan's CX20b6 (TRN-045, T16b's item 4): a trainee whom Max does not coach starts a workout of their
// own from a program's card, and a program's session due stays due beside one open; Max and a coach's client change
// nothing.
test.describe('a workout of one’s own beside a program (CX20b6)', () => {
  const SESSION_B = '00000000-0000-4000-8000-00000000b001';

  /** No two lines of words on Today's card cross (CX06a's check, read for the card). */
  async function expectNoOverlappingWords(page: Page): Promise<void> {
    const crossings = await page.evaluate(() => {
      const card = document.querySelector('section.today-card');
      const boxes = [...(card?.querySelectorAll<HTMLElement>('h2, p, a, span, button') ?? [])]
        .filter((element) => element.getClientRects().length > 0)
        // Line by line: a span that wraps spans both lines' width in its bounding box, not in its line boxes.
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
  const look = (name: string) => name.replace(/\W+/g, '-');

  for (const [width, height, mode] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 800, '200% dark'],
  ] as const) {
    test(`at ${width}px${mode === 'light' ? '' : `, ${mode},`} a session due offers the link alone, reached by keyboard from the name, and starts a workout of one’s own`, async ({
      page,
    }) => {
      if (mode !== 'light') await page.emulateMedia({ colorScheme: 'dark' });
      let started = false;
      const sent: unknown[] = [];
      const empty = ownWorkout({ exercises: [], version: 1 });
      await openTraineeToday(page, width, height, {
        heading: 'Upper Body — Strength B',
        tier: 'ProPlus',
        day: () => ({ ...STATES.scheduled.day, ownWorkout: started ? empty : null }),
        extra: {
          'GET /api/training/me/upcoming': (route: Route) =>
            json(route, 200, STATES.scheduled.upcoming),
          'POST /api/training/me/workouts': (route: Route) => {
            sent.push(route.request().postDataJSON());
            started = true;
            return json(route, 200, empty);
          },
        },
      });
      if (mode === '200% dark') {
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      }

      const card = page.locator('section.today-card');
      await expect(card).toHaveClass(/today-card--hero/);
      const offer = card.locator('[data-starter-own]');
      await expect(offer).toHaveText('Start a workout of your own');
      const own = offer.getByRole('button', { name: 'Start a workout of your own' });
      await expect(own).toHaveClass(/tb-button--link/);
      // The plate stays the day's one button: the card's only button is the link-styled one.
      await expect(card.locator('button, a.tb-button')).toHaveCount(1);
      await expect(page.locator('app-client-tabs app-today-plate a.plate')).toHaveAttribute(
        'aria-label',
        'Start workout: Upper Body — Strength B',
      );
      // On the hero's ground the link takes the hero's ink.
      const [ink, heading] = await Promise.all([
        own.evaluate((element) => getComputedStyle(element).color),
        card.locator('h2').evaluate((element) => getComputedStyle(element).color),
      ]);
      expect(ink).toBe(heading);
      expect((await own.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNoAxeViolations(page);
      await card.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({
        path: test.info().outputPath(`cx20b6-today-scheduled-${width}-${look(mode)}.png`),
      });

      // By keyboard from the card's name (and the more-sessions link, none here) to the link, clear of the dock.
      await card.locator('a.today-open').focus();
      await page.keyboard.press('Tab');
      await expect(own).toBeFocused();
      const dock = (await page.locator('app-client-tabs nav.client-tabs').boundingBox())!;
      const box = (await own.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.screenshot({
        path: test.info().outputPath(`cx20b6-today-scheduled-${width}-${look(mode)}-focused.png`),
      });
      await page.keyboard.press('Enter');

      await expect(page).toHaveURL(`/training/today?sessionId=${OWN_WORKOUT_ID}`);
      await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
      expect(sent).toEqual([{}]);
    });
  }

  for (const state of ['completed', 'rest day'] as const) {
    test(`at 390px a ${state} keeps the lead-in before the link`, async ({ page }) => {
      await openTraineeToday(page, 390, 844, {
        heading: STATES[state].heading,
        tier: 'ProPlus',
        day: () => STATES[state].day,
        extra: {
          'GET /api/training/me/upcoming': (route: Route) =>
            json(route, 200, STATES[state].upcoming),
        },
      });
      const card = page.locator('section.today-card');
      await expect(card.locator('[data-starter-own]')).toHaveText(
        'At the gym today anyway? Start a workout of your own',
      );
      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx20b6-today-${look(state)}-390.png`),
      });
    });
  }

  for (const [width, height, mode] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 800, '200% dark'],
  ] as const) {
    test(`at ${width}px${mode === 'light' ? '' : `, ${mode},`} a workout of one’s own open names the session still due, reached by keyboard and opening the player there`, async ({
      page,
    }) => {
      if (mode !== 'light') await page.emulateMedia({ colorScheme: 'dark' });
      await openTraineeToday(page, width, height, {
        carryOn: true,
        tier: 'ProPlus',
        day: () => ({ ...STATES.scheduled.day, ownWorkout: ownWorkout() }),
        extra: {
          'GET /api/training/me/upcoming': (route: Route) =>
            json(route, 200, STATES.scheduled.upcoming),
        },
      });
      if (mode === '200% dark') {
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      }

      const card = page.locator('section.today-card');
      await expect(card.locator('.today-state')).toHaveText('In progress · 1 of 3 sets logged');
      const also = card.getByRole('link', {
        name: 'Also scheduled today: Upper Body — Strength B',
      });
      await expect(also).toHaveAttribute('href', `/training/today?sessionId=${SESSION_B}`);
      await expect(card.locator('[data-starter-own]')).toHaveCount(0);
      // The plate carries on the workout of one's own.
      await expect(page.locator('app-client-tabs app-today-plate a.plate')).toHaveAttribute(
        'href',
        `/training/today?sessionId=${OWN_WORKOUT_ID}`,
      );
      expect((await also.boundingBox())!.height).toBeGreaterThanOrEqual(44);

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await expectNoAxeViolations(page);
      await card.evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({
        path: test.info().outputPath(`cx20b6-today-own-also-${width}-${look(mode)}.png`),
      });

      await card.locator('a.today-open').focus();
      await page.keyboard.press('Tab');
      await expect(also).toBeFocused();
      const dock = (await page.locator('app-client-tabs nav.client-tabs').boundingBox())!;
      const box = (await also.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`/training/today?sessionId=${SESSION_B}`);
    });
  }

  test('a trainee Max coaches reads a session due with no link (L215)', async ({ page }) => {
    await openTraineeToday(page, 390, 844, {
      heading: 'Upper Body — Strength B',
      max: 'coached',
      day: () => STATES.scheduled.day,
      extra: {
        'GET /api/training/me/upcoming': (route: Route) =>
          json(route, 200, STATES.scheduled.upcoming),
      },
    });
    await expect(page.locator('section.today-card [data-starter-own]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Start a workout of your own' })).toHaveCount(0);
  });
});

// ---------- the trainee fix plan's CX21b1: TB Gym's offers from the log in Today's one ask ----------

test.describe('TB Gym’s offers in a trainee’s Today (the trainee fix plan’s CX21b1)', () => {
  /** A day of Ramadan 1448 by the Umm al-Qura calendar, as the house's day reads it. */
  const RAMADAN_DAY = '2027-02-20';
  const INSTALL = 'Add TB Gym to your home screen';
  /** Pro on sale at USD 10 for 5 weeks, asks closed unless said: paying opens soon. */
  const selling = (overrides: Parameters<typeof housePlansView>[0] = {}) =>
    housePlansView({
      today: TODAY,
      asksOpen: false,
      whishNumber: null,
      plans: [proPlusOffer({ priceAmount: '10', durationCount: 5, optionLabel: '5 weeks' })],
      ...overrides,
    });
  const answering =
    (offer: Parameters<typeof offersView>[0], today = TODAY) =>
    (route: Route) =>
      json(route, 200, offersView(offer, { today }));
  const card = (page: Page) => page.locator('app-today-offer section[data-offer]');
  /** The week of a follower of the starter in its last week, resting today after one session (StarterWeek 2.0). */
  const lastWeek = () =>
    starterStanding({
      week: 3,
      weeks: 3,
      target: 1,
      done: 1,
      doneOn: '2026-09-19',
      pairs: [{ letter: 'A', day: '2026-09-19', done: true, moved: false }],
    });
  const restingInLastWeek = {
    day: () =>
      starterDay({
        next: starterSession({ letter: 'B', name: 'Day B', weekNumber: 3, day: '2026-09-22' }),
        programWeek: 3,
        weekDoneCount: 1,
        doneCount: 5,
        firstDoneOn: '2026-09-03',
      }),
    standing: lastWeek,
    heading: 'Rest day.',
  };

  const KINDS = {
    'Pro on': {
      kind: 'ProOn',
      offer: proOnOfferView('2026-10-11'),
      tier: 'ProPlus',
      heading: 'Pro is on until Sun 11 Oct.',
      lines: [] as string[],
      link: { name: 'Choose your program', href: '/training/house-programs' },
    },
    'after the starter': {
      kind: 'AfterStarter',
      offer: afterStarterOfferView(),
      tier: 'Free',
      heading: 'After this: Strength Base 1.',
      lines: [
        '4 weeks · 2 days a week · for people who’ve used a barbell.',
        'With Pro · USD 10 for 5 weeks · paying opens soon.',
        'or run the starter again, a little heavier, free.',
      ],
      link: {
        name: 'See Strength Base 1',
        href: `/training/house-programs/${BASE_ONE_LISTING_ID}`,
      },
    },
    'a stall': {
      kind: 'Stall',
      offer: stallOfferView(),
      tier: 'Free',
      heading: 'Your Bench press has been 65 kg × 6 for three workouts.',
      lines: ['A program can get it moving again. Week 1 is free to read.'],
      link: { name: 'See the programs', href: '/training/house-programs' },
    },
  } as const;

  for (const [name, form] of Object.entries(KINDS)) {
    for (const [width, height, look] of [
      [320, 720, 'light'],
      [390, 844, 'light'],
      [1440, 900, 'light'],
      [320, 720, 'dark'],
      [390, 844, 'dark'],
      [1440, 900, 'dark'],
      [360, 780, '200%'],
    ] as const) {
      test(`at ${width}px, ${look}, ${name}: labelled “TB Gym offer”, its words, its link and “Not interested”, axe and target size clean`, async ({
        page,
      }) => {
        if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
        await openTraineeToday(page, width, height, {
          tier: form.tier,
          extra: {
            'GET /api/training/me/offers': answering(form.offer),
            'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
          },
        });
        if (look === '200%') {
          await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        }

        const offer = card(page);
        await expect(offer).toHaveAttribute('data-offer', form.kind);
        await expect(page.getByRole('region', { name: form.heading })).toBeVisible();
        await expect(offer.locator('.label')).toHaveText('TB Gym offer');
        await expect(offer.getByRole('heading', { level: 2 })).toHaveText(form.heading);
        for (const line of form.lines) await expect(offer).toContainText(line);
        const link = offer.getByRole('link', { name: form.link.name, exact: true });
        await expect(link).toHaveAttribute('href', form.link.href);
        await expect(offer.getByRole('button', { name: 'Not interested' })).toBeVisible();
        // Never a way to buy on the card (L266), and never two asks.
        await expect(offer).not.toContainText('Get Pro');
        await expect(page.locator('[data-fasting-ask], app-install-card')).toHaveCount(0);
        await expectNoHorizontalOverflow(page);
        await expectNoAxeViolations(page);
        await page.screenshot({
          path: test.info().outputPath(`cx21b1-today-${form.kind}-${width}-${look}.png`),
          fullPage: true,
        });
      });
    }
  }

  test('at 390px the starter’s offer in its last week matches its baseline: plain “run the starter again”, beside the bar’s last week', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      ...restingInLastWeek,
      extra: {
        'GET /api/house/coach': (route: Route) => json(route, 200, RAMI_CARD),
        'GET /api/training/me/offers': answering(afterStarterOfferView()),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
      },
    });

    const offer = card(page);
    await expect(page.locator('section.today-week--bar [data-week-line]')).toHaveText(
      'Week 3 of Full Body Starter · 1 of 1 done',
    );
    await expect(offer.locator('[data-offer-again]')).toHaveText(
      'or run the starter again, a little heavier, free.',
    );
    await expect(offer.locator('[data-offer-again-link]')).toHaveCount(0);
    // The plate stays the day's one filled button; the card's link is outlined.
    await expect(offer.getByRole('link', { name: 'See Strength Base 1' })).toHaveClass(
      /tb-button--outlined/,
    );
    await expect(offer).toHaveScreenshot('client-today-offer-starter-390.png');
  });

  test('once the starter is finished, “run the starter again” is a link to the Programs place (L269)', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      extra: {
        'GET /api/training/me/offers': answering(afterStarterOfferView({ starterFinished: true })),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
      },
    });

    const again = card(page).getByRole('link', { name: 'run the starter again' });
    await expect(again).toHaveAttribute('href', '/training/house-programs');
    await expect(card(page).locator('[data-offer-again]')).toHaveText(
      'or run the starter again, a little heavier, free.',
    );
    await expectNoAxeViolations(page);
  });

  test('Pro on stands alone in the slot: the fasting ask and the install banner wait (L261)', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      tier: 'ProPlus',
      day: () => ({ ...STATES['nothing assigned'].day, localDate: RAMADAN_DAY }),
      extra: {
        'GET /api/training/me/offers': answering(proOnOfferView('2027-03-13'), RAMADAN_DAY),
      },
    });
    await offerInstall(page);

    await expect(card(page)).toHaveAttribute('data-offer', 'ProOn');
    await expect(page.locator('[data-fasting-ask]')).toHaveCount(0);
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
    await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--outlined/);
  });

  test('in Ramadan the fasting ask comes before the starter’s offer, which takes the slot once “Not now” is pressed', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      day: () => ({ ...STATES['nothing assigned'].day, localDate: RAMADAN_DAY }),
      extra: {
        'GET /api/training/me/offers': answering(afterStarterOfferView(), RAMADAN_DAY),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
      },
    });
    await offerInstall(page);

    const fasting = page.getByRole('region', { name: 'Fasting this month?' });
    await expect(fasting).toBeVisible();
    await expect(card(page)).toHaveCount(0);
    await fasting.getByRole('button', { name: 'Not now' }).click();
    await expect(fasting).toHaveCount(0);
    await expect(card(page)).toHaveAttribute('data-offer', 'AfterStarter');
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
  });

  test('the starter’s offer comes before the install banner and leaves Start a workout filled', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      extra: {
        'GET /api/training/me/offers': answering(afterStarterOfferView()),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
      },
    });
    await offerInstall(page);

    await expect(card(page)).toHaveAttribute('data-offer', 'AfterStarter');
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
    await expect(page.locator('[data-start-own]')).toHaveClass(/tb-button--filled/);
    // Under the day's card, ahead of Also today.
    const day = await page.locator('section.today-card').boundingBox();
    const box = await card(page).boundingBox();
    const also = await page.locator('app-today-also').boundingBox();
    expect(box!.y).toBeGreaterThan(day!.y + day!.height - 1);
    expect(also!.y).toBeGreaterThanOrEqual(box!.y + box!.height - 1);
  });

  test('“Not interested” sends one PUT for the kind and subject read; the card goes, the focus lands on the day’s card and no banner takes the slot; a reload reading none shows none', async ({
    page,
  }) => {
    let answered = false;
    const puts: string[] = [];
    const sent: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path === '/api/auth/csrf' || request.method() === 'PUT')
        sent.push(`${request.method()} ${path}`);
    });
    await openTraineeToday(page, 390, 844, {
      extra: {
        'GET /api/training/me/offers': (route: Route) =>
          json(route, 200, offersView(answered ? null : stallOfferView(), { today: TODAY })),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
        [`PUT /api/training/me/offers/Stall/${BENCH_ID}/not-interested`]: (route: Route) => {
          puts.push(new URL(route.request().url()).pathname);
          answered = true;
          return route.fulfill({ status: 204 });
        },
      },
    });
    await offerInstall(page);

    await expect(card(page)).toHaveAttribute('data-offer', 'Stall');
    await card(page).getByRole('button', { name: 'Not interested' }).click();
    await expect(card(page)).toHaveCount(0);
    expect(puts).toEqual([`/api/training/me/offers/Stall/${BENCH_ID}/not-interested`]);
    // The token is read before the answer is sent.
    expect(sent.slice(-2)).toEqual([
      'GET /api/auth/csrf',
      `PUT /api/training/me/offers/Stall/${BENCH_ID}/not-interested`,
    ]);
    await expect(page.locator('#today-training-heading')).toBeFocused();
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);

    await page.reload();
    await expect(page.locator('#today-training-heading')).toHaveText('Your workout');
    await expect(page.locator('app-today-plan-line')).toBeAttached();
    await expect(card(page)).toHaveCount(0);
    expect(puts).toHaveLength(1);
  });

  test('by keyboard, after the day’s card: the card’s link, then “Not interested”', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      extra: {
        'GET /api/training/me/offers': answering(stallOfferView()),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
      },
    });

    await expect(card(page)).toBeVisible();
    await page.locator('[data-start-own]').focus();
    const order: string[] = [];
    for (let step = 0; step < 6 && order.length < 2; step++) {
      await page.keyboard.press('Tab');
      const inCard = await page.evaluate(() =>
        document.activeElement?.closest('app-today-offer')
          ? (document.activeElement.textContent ?? '').trim()
          : null,
      );
      if (inCard) order.push(inCard);
    }
    expect(order).toEqual(['See the programs', 'Not interested']);
  });

  test('says the price without “paying opens soon” once asks are open, with no “Get Pro” on the card', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      extra: {
        'GET /api/training/me/offers': answering(afterStarterOfferView()),
        'GET /api/house-plans/me': (route: Route) =>
          json(route, 200, selling({ asksOpen: true, whishNumber: '+961 70 123456' })),
      },
    });

    await expect(card(page).locator('[data-offer-price]')).toHaveText(
      'With Pro · USD 10 for 5 weeks.',
    );
    await expect(card(page)).not.toContainText('Get Pro');
  });

  test('with no Pro option on sale neither the starter’s offer nor a stall shows, and no banner (L265, CX29b2)', async ({
    page,
  }) => {
    await openTraineeToday(page, 390, 844, {
      extra: {
        'GET /api/training/me/offers': answering(stallOfferView()),
        'GET /api/house-plans/me': (route: Route) =>
          json(route, 200, selling({ plans: [proPlusOffer({ tier: 'Max' })] })),
      },
    });
    await offerInstall(page);

    await expect(page.locator('app-today-plan-line')).toBeAttached();
    await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
  });

  test('on Max no card shows, whatever the read says', async ({ page }) => {
    await openTraineeToday(page, 390, 844, {
      max: 'coached',
      extra: { 'GET /api/training/me/offers': answering(stallOfferView()) },
    });

    await expect(page.locator('app-today-plan-line')).toBeAttached();
    await expect(card(page)).toHaveCount(0);
  });

  test('a workout of one’s own in progress shows no card (L268)', async ({ page }) => {
    await openTraineeToday(page, 390, 844, {
      day: () => ({
        ...STATES['nothing assigned'].day,
        ownWorkout: ownWorkout({ exercises: [] }),
      }),
      carryOn: true,
      extra: {
        'GET /api/training/me/offers': answering(stallOfferView()),
        'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
      },
    });

    await expect(page.locator('app-today-plan-line')).toBeAttached();
    await expect(card(page)).toHaveCount(0);
  });

  test('a coach’s client’s Today asks for no offer and keeps the banner at the page’s foot', async ({
    page,
  }) => {
    const asked: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/training/me/offers')) {
        asked.push(request.url());
      }
    });
    await openToday(page);
    await offerInstall(page);

    const banner = page.getByRole('region', { name: INSTALL });
    await expect(banner).toBeVisible();
    expect(await banner.evaluate((element) => !!element.closest('.today-below'))).toBe(false);
    await expect(card(page)).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test.describe('when an answer or a read fails', () => {
    test.use({
      allowedConsoleErrors: {
        patterns: [
          /status of 500 .*\/api\/training\/me\/offers\//,
          /status of 500 .*\/api\/house-plans\/me/,
        ],
      },
    });

    test('a failed “Not interested” keeps the card and says so under its buttons', async ({
      page,
    }) => {
      await openTraineeToday(page, 390, 844, {
        extra: {
          'GET /api/training/me/offers': answering(afterStarterOfferView()),
          'GET /api/house-plans/me': (route: Route) => json(route, 200, selling()),
          [`PUT /api/training/me/offers/AfterStarter/${BASE_ONE_LISTING_ID}/not-interested`]: (
            route: Route,
          ) => json(route, 500, { title: 'Server error' }),
        },
      });

      await card(page).getByRole('button', { name: 'Not interested' }).click();
      await expect(card(page).getByRole('alert')).toHaveText(
        'Couldn’t save that. Check your connection and try again.',
      );
      await expect(card(page)).toHaveAttribute('data-offer', 'AfterStarter');
      await expectNoAxeViolations(page);
    });

    test('with the house’s plans unread neither the starter’s offer nor a stall shows, and no banner (CX29b2)', async ({
      page,
    }) => {
      await openTraineeToday(page, 390, 844, {
        extra: {
          'GET /api/training/me/offers': answering(afterStarterOfferView()),
          'GET /api/house-plans/me': (route: Route) => json(route, 500, { title: 'Server error' }),
        },
      });
      await offerInstall(page);

      await expect(page.locator('app-today-plan-line')).toBeAttached();
      await expect(page.getByRole('region', { name: INSTALL })).toHaveCount(0);
      await expect(card(page)).toHaveCount(0);
    });
  });
});

/**
 * Sets in chalk, everywhere (the trainee fix plan's CX34b2): sets logged with no signal and kept on this phone are named
 * on Today above the day's card, and a sign-out from Me asks first. The phone's copy is put in before the app loads; the
 * workout's read, which the queue makes before sending a write it sent before, never answers, as with no signal.
 */
test.describe('sets waiting on this phone (CX34b2)', () => {
  const WAITING_WORKOUT = '00000000-0000-4000-8000-0000000000e9';
  const LINE = '2 sets are waiting for a signal. They’re sent by themselves.';

  async function keepTwoSets(page: Page): Promise<void> {
    const kept = (setPerformanceId: string) => ({
      key: `00000000-0000-4000-8000-${setPerformanceId.padStart(12, '0')}`,
      tenantId: CLIENT_MEMBERSHIP.tenantId,
      workoutExecutionId: WAITING_WORKOUT,
      sessionId: '00000000-0000-4000-8000-0000000000ea',
      setPerformanceId,
      body: {
        repetitions: 8,
        load: 60,
        loadUnit: 'Kilogram',
        rpe: 8,
        rir: null,
        isCompleted: true,
      },
      version: 3,
      queuedAt: '2026-09-20T07:50:00.000Z',
      sent: true,
      optionsOpen: false,
    });
    const value = JSON.stringify({ v: 1, writes: [kept('a1'), kept('a2')] });
    await page.addInitScript(
      ([key, copy]) => {
        // Put in once: a page shown again keeps what the app left.
        if (sessionStorage.getItem(key) === null) sessionStorage.setItem(key, copy);
      },
      [`tb.me:${MAYA.id}:sets-waiting`, value],
    );
  }

  const noSignal = {
    // Held unanswered, as a request with no signal is: the queue keeps the sets and says nothing more.
    [`GET /api/training/me/workouts/${WAITING_WORKOUT}`]: () => new Promise<void>(() => undefined),
  };

  for (const look of [
    { name: '390px', width: 390, zoom: false, dark: false },
    { name: '360px with 200% text', width: 360, zoom: true, dark: false },
    { name: '390px in dark', width: 390, zoom: false, dark: true },
  ]) {
    test(`at ${look.name} Today names them in one line above the day’s card, and passes the scan`, async ({
      page,
    }) => {
      if (look.dark) await page.emulateMedia({ colorScheme: 'dark' });
      await keepTwoSets(page);
      await openToday(page, { width: look.width, height: 800, extra: noSignal });
      if (look.zoom) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

      const line = page.locator('[data-sets-waiting]');
      await expect(line).toHaveText(LINE);
      // Heard once on its status line, which is not the line itself.
      await expect(page.locator('app-today-sets-waiting [role="status"]')).toHaveText(LINE);
      const lineBox = (await line.boundingBox())!;
      const cardBox = (await page.locator('[data-day-card]').boundingBox())!;
      expect(lineBox.y + lineBox.height).toBeLessThanOrEqual(cardBox.y);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test
          .info()
          .outputPath(
            `cx34b2-today-${look.width}${look.zoom ? '-200' : ''}${look.dark ? '-dark' : ''}.png`,
          ),
      });
    });
  }

  test('a sign-out from Me asks first; Stay keeps the sets and the person signed in', async ({
    page,
  }) => {
    await keepTwoSets(page);
    await openToday(page, { path: '/me', extra: noSignal });
    await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    const question = page.getByRole('dialog', { name: 'Sign out with sets not saved?' });
    await expect(question).toBeVisible();
    await expect(question).toContainText(
      '2 sets you logged haven’t reached TB Gym yet. If you sign out now, they’re lost.',
    );
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx34b2-sign-out-question.png') });

    await question.getByRole('button', { name: 'Stay' }).click();
    await expect(question).toHaveCount(0);
    await expect(page).toHaveURL(/\/me$/);
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeFocused();
    const kept = await page.evaluate(
      (key) => sessionStorage.getItem(key),
      `tb.me:${MAYA.id}:sets-waiting`,
    );
    expect(JSON.parse(kept ?? '{}').writes).toHaveLength(2);
  });
});
