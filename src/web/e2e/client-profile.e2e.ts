import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type { ClientProfileOverviewView } from '../src/app/core/api/generated';
import {
  checkInItem,
  personalRecords,
  profileOverview,
  programBlock,
  record,
} from '../src/testing/client-profile-fixtures';
import { attentionItem, COACH_NOW, MAYA, OWNER_ID } from '../src/testing/coach-today-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  OWNER_MEMBERSHIP,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * A client's page (R3.3b) in a real browser: Karim, owner of Atlas Performance, on Thu 1 Oct 2026
 * at 15:00 in Beirut, reading Maya Fakhoury's record as Maya's coach: only a client's own coach reads
 * their private side (N9d1a), so the owner reading Lea's Maya sees the business side alone (the cases
 * at the end). The page clock is pinned so "2 hours ago" stays true. Every read the page makes is
 * answered, so the console guard stays meaningful.
 */
const owner = { ...SIGNED_IN_USER, id: OWNER_ID, displayName: 'Karim Haddad' };
const ID = MAYA.clientProfileId;

const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging'];

const clientDetails = {
  id: ID,
  userId: '00000000-0000-4000-8000-0000000000b1',
  firstName: 'Maya',
  lastName: 'Fakhoury',
  email: 'maya.fakhoury@mail.example',
  phoneNumber: null,
  birthDate: null,
  heightCentimeters: 166,
  heightEnteredValue: 166,
  heightEnteredUnit: 'Centimetre',
  workType: null,
  averageDailySteps: null,
  trainingBackground: null,
  foodPreferences: null,
  foodAversions: null,
  goals: 'Lose 6 kg and feel strong for my wedding in December.',
  allergies: null,
  medications: null,
  previousInjuries: null,
  coachNotes: 'Wedding in mid-December. Loves hip thrusts, hates burpees.',
  onboardingStatus: 'Completed',
  onboardingCompletedAtUtc: '2026-07-14T09:00:00Z',
  isCoachBlocked: false,
  version: 3,
  assignedCoachUserId: OWNER_ID,
  assignedCoachName: 'Karim Haddad',
  mayCoach: true,
  release: null,
};

const commercial = {
  clientProfileId: ID,
  isRelationshipBlocked: false,
  featureAccess: FEATURES.map((feature) => ({
    feature,
    isAllowed: true,
    reason: 'Granted',
    enrollmentId: 'e-1',
    accessibleFrom: '2026-07-21',
    accessibleUntilExclusive: '2026-12-14',
  })),
  enrollments: [
    {
      id: 'e-1',
      productId: 'p-1',
      offerId: 'o-1',
      renewedFromEnrollmentId: null,
      productName: 'Online Coaching',
      offerLabel: '12 weeks',
      priceAmount: 330,
      priceCurrency: 'USD',
      paidAmount: 330,
      balanceAmount: 0,
      startDate: '2026-07-21',
      endDateExclusive: '2026-12-14',
      lastActiveDate: '2026-12-13',
      storedStatus: 'Active',
      effectiveStatus: 'Active',
      statusReason: null,
      features: FEATURES,
      payments: [],
      createdAtUtc: '2026-07-20T09:00:00Z',
      version: 1,
    },
  ],
};

const workspace = {
  id: OWNER_MEMBERSHIP.tenantId,
  name: 'Atlas Performance',
  slug: 'atlas-performance',
  timeZoneId: 'Asia/Beirut',
  defaultCulture: 'en-LB',
  defaultCurrencyCode: 'USD',
  weekStartsOn: 'Monday',
  currentDate: '2026-10-01',
  version: 1,
};

const dashboard = {
  clientProfileId: ID,
  timeZoneId: 'Asia/Beirut',
  weekStartsOn: 'Monday',
  from: '2026-08-10',
  toExclusive: '2026-10-05',
  windowDayCount: 56,
  displayUnit: 'Kilogram',
  measurementDisplayUnit: 'Centimetre',
  bodyweight: {
    latest: { id: 'weight-1', measurementDate: '2026-10-01' },
    latestDisplayValue: 71.2,
    weeklyChange: {
      methodKey: 'BodyweightChangeWeeklyMean',
      methodVersion: '1.0',
      fromDate: '2026-08-12',
      firstWeekStart: '2026-08-10',
      firstWeekMeanKilograms: 74.8,
      firstWeekObservedDayCount: 1,
      latestWeekStart: '2026-09-28',
      latestWeekMeanKilograms: 71.4,
      latestWeekObservedDayCount: 1,
      deltaKilograms: -3.4,
      displayDelta: -3.4,
    },
    weeks: [
      { weekStart: '2026-09-07', displayMean: 72.6, observedDayCount: 6 },
      { weekStart: '2026-09-14', displayMean: 72.2, observedDayCount: 7 },
      { weekStart: '2026-09-21', displayMean: 71.8, observedDayCount: 6 },
      { weekStart: '2026-09-28', displayMean: 71.4, observedDayCount: 4 },
    ],
    trend: { availability: 'Available', latestDisplayEstimate: 71.5 },
    observedDayCount: 40,
  },
  measurements: {
    measurements: [
      {
        measurementType: 'Waist',
        displayUnit: 'Centimetre',
        latestDate: '2026-09-27',
        latestDisplayValue: 73.2,
        change: {
          fromDate: '2026-08-14',
          fromValue: 75.5,
          toDate: '2026-09-27',
          toValue: 73.2,
          delta: -2.3,
        },
        observationCount: 4,
      },
    ],
    observedDayCount: 4,
  },
  photos: { poses: [], photoCount: 0, missingThumbnailCount: 0, previewPhotoCount: 0 },
  nutrition: {
    feature: 'Nutrition',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentFrom: '2026-09-28',
      recentToExclusive: '2026-10-05',
      recentDayCount: 7,
      recentLoggedDayCount: 6,
      recentCompletedDayCount: 4,
      windowLoggedDayCount: 40,
      windowCompletedDayCount: 30,
      lastLoggedDate: '2026-10-01',
    },
  },
  training: {
    feature: 'Training',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentDayCount: 7,
      recentCompletedWorkoutCount: 2,
      recentScheduledSessionCount: 5,
      windowCompletedWorkoutCount: 27,
      windowScheduledSessionCount: 30,
      windowInProgressWorkoutCount: 0,
      lastCompletedDate: '2026-09-30',
    },
  },
};

function observation(date: string, kilograms: number) {
  return {
    date,
    observation: {
      id: `weight-${date}`,
      measurementDate: date,
      valueKilograms: kilograms,
      enteredValue: kilograms,
      enteredUnit: 'Kilogram',
      source: 'Client',
      recordedByUserId: ID,
      recordedAtUtc: `${date}T05:00:00Z`,
      status: 'Active',
      version: 1,
    },
    displayValue: kilograms,
    trendEstimate: kilograms + 0.2,
    trendSampleCount: 5,
  };
}

const progress = {
  clientProfileId: ID,
  timeZoneId: 'Asia/Beirut',
  weekStartsOn: 'Monday',
  from: '2026-08-10',
  toExclusive: '2026-10-05',
  displayUnit: 'Kilogram',
  days: [
    observation('2026-09-08', 72.8),
    observation('2026-09-12', 72.5),
    observation('2026-09-16', 72.3),
    observation('2026-09-20', 72.0),
    observation('2026-09-24', 71.7),
    observation('2026-09-28', 71.5),
    observation('2026-10-01', 71.2),
  ],
  weeks: [
    {
      weekStart: '2026-09-07',
      weekEndExclusive: '2026-09-14',
      meanKilograms: 72.6,
      displayMean: 72.6,
      observedDayCount: 2,
    },
    {
      weekStart: '2026-09-14',
      weekEndExclusive: '2026-09-21',
      meanKilograms: 72.2,
      displayMean: 72.2,
      observedDayCount: 2,
    },
    {
      weekStart: '2026-09-21',
      weekEndExclusive: '2026-09-28',
      meanKilograms: 71.8,
      displayMean: 71.8,
      observedDayCount: 2,
    },
    {
      weekStart: '2026-09-28',
      weekEndExclusive: '2026-10-05',
      meanKilograms: 71.4,
      displayMean: 71.4,
      observedDayCount: 2,
    },
  ],
  trend: {
    isEstimate: true,
    availability: 'Available',
    methodKey: 'BodyweightTrendEwma',
    methodVersion: '2.0',
    timeConstantDays: 10,
    warmupDays: 7,
    minimumSampleCount: 3,
    sampleCount: 7,
    windowStart: '2026-08-10',
    windowEndExclusive: '2026-10-05',
    latestEstimateKilograms: 71.5,
    latestDisplayEstimate: 71.5,
  },
};

type Handlers = Record<string, (route: Route) => unknown>;

async function openProfile(
  page: Page,
  width: number,
  height: number,
  options: {
    path?: string;
    overview?: ClientProfileOverviewView;
    details?: Record<string, unknown>;
    requests?: string[];
    /**
     * Answer the business reads alone, as the server does for a reader who does not coach the client
     * (N9d1a): a private read would then get the double's 404, which the console guard reports.
     */
    businessOnly?: boolean;
    /** More reads and writes for the page under test, answered like the rest. */
    extra?: Handlers;
    /** The workspace the reader is in: Atlas Performance unless a test says otherwise. */
    membership?: typeof OWNER_MEMBERSHIP;
  } = {},
) {
  await page.clock.setFixedTime(new Date(COACH_NOW));
  await page.setViewportSize({ width, height });
  const business: Handlers = {
    [`GET /api/clients/${ID}`]: (route) =>
      json(route, 200, { ...clientDetails, ...options.details }),
    [`GET /api/commercial/clients/${ID}`]: (route) => json(route, 200, commercial),
    'GET /api/workspace': (route) => json(route, 200, workspace),
    [`GET /api/clients/${ID}/overview`]: (route) =>
      json(route, 200, options.overview ?? profileOverview({ client: KARIMS_MAYA })),
  };
  const reads: Handlers = options.businessOnly
    ? { ...business, ...options.extra }
    : { ...business, ...privateReads(), ...options.extra };
  if (options.requests) {
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith('/api/')) options.requests!.push(url.pathname);
    });
  }
  await mockSession(page, {
    memberships: [options.membership ?? OWNER_MEMBERSHIP],
    user: owner,
    extra: reads,
  });
  await page.goto(options.path ?? `/clients/${ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Maya Fakhoury' })).toBeVisible();
  await waitForFonts(page);
}

/** The reads of Maya's private side, answered for her coach. */
function privateReads(): Handlers {
  return {
    [`GET /api/progress/clients/${ID}/dashboard`]: (route) => json(route, 200, dashboard),
    [`GET /api/progress/clients/${ID}`]: (route) => json(route, 200, progress),
    [`GET /api/progress/clients/${ID}/span`]: (route) =>
      json(route, 200, { firstDate: '2026-08-12', lastDate: '2026-10-01' }),
    [`GET /api/training/clients/${ID}/personal-records`]: (route) =>
      json(
        route,
        200,
        personalRecords([
          record('Back Squat', 5, 60, '2026-09-28'),
          record('Back Squat', 1, 70, '2026-09-30', 'Kilogram', 'HeaviestWeight'),
          record('Dumbbell Bench Press', 12, 16, '2026-10-01'),
          record('Romanian Deadlift', 8, 62.5, '2026-09-29'),
          record('Overhead Press', 6, 20, '2026-09-30'),
        ]),
      ),
    [`GET /api/training/clients/${ID}/mesocycles`]: (route) => json(route, 200, [programBlock()]),
    [`GET /api/checkins/clients/${ID}/assignments`]: (route) =>
      json(route, 200, {
        clientProfileId: ID,
        total: 2,
        items: [
          checkInItem(
            'last',
            '2026-09-24',
            'Reviewed',
            '2026-09-24T07:00:00Z',
            '2026-09-26T12:00:00Z',
          ),
          checkInItem('next', '2026-10-08', null),
        ],
      }),
  };
}

async function axe(page: Page) {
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

/** Maya as Today and the overview name her when Karim coaches her. */
const KARIMS_MAYA = { ...MAYA, assignedCoachUserId: OWNER_ID, assignedCoachName: 'Karim Haddad' };

const WAITING = profileOverview({
  client: KARIMS_MAYA,
  status: 'NeedsAttention',
  attention: [
    attentionItem('CheckInToReview', KARIMS_MAYA, {
      count: 1,
      since: '2026-10-01T09:00:00Z',
      subjectId: 'assignment-9',
    }),
    attentionItem('UnreadMessages', KARIMS_MAYA, {
      count: 2,
      since: '2026-10-01T08:00:00Z',
      subjectId: 'conversation-4',
    }),
    attentionItem('PlanEndingSoon', KARIMS_MAYA, { date: '2026-10-06', subjectId: 'e-1' }),
  ],
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`a client's Overview at ${width}px tells the story and passes axe`, async ({ page }) => {
    await openProfile(page, width, height, { overview: WAITING });

    await expect(page).toHaveTitle('Client overview | TB Gym');
    // The person first: face, name, goal, plan.
    await expect(page.locator('.goal')).toHaveText(
      'Lose 6 kg and feel strong for my wedding in December.',
    );
    await expect(page.locator('app-status-pill').first()).toHaveText('Active · 73 days left');
    // Karim coaches Maya, so Karim messages Maya, and no line names another coach.
    await expect(page.getByRole('button', { name: 'Message Maya' })).toBeVisible();
    await expect(page.locator('.messaging-note')).toHaveCount(0);
    await expect(page.locator('.plan-row')).not.toContainText('Coached by');
    await expect(page.locator('.notes')).toContainText('Only you see these, as Maya’s coach.');

    // What needs the coach comes before anything else, with one filled action.
    const needs = page.locator('.needs');
    await expect(needs.locator('.need-heading')).toHaveText([
      'Check-in ready to review',
      '2 unread messages',
      'Plan ends in 5 days',
    ]);
    await expect(needs.locator('.tb-button--filled')).toHaveCount(1);
    await expect(needs.getByRole('link', { name: 'Reply' })).toHaveAttribute(
      'href',
      '/messages?conversation=conversation-4',
    );

    // Then the week, the weight, the records, the check-in and the notes.
    await expect(page.locator('.week .week-count')).toContainText('2 of 5');
    await expect(page.locator('.strip .day')).toHaveCount(7);
    await expect(page.locator('.weight .figure')).toContainText('71.4');
    // Four exercises, each with its lines by kind (T12b): Back squat's PR, then its heaviest weight.
    await expect(page.locator('.record')).toHaveCount(4);
    await expect(page.locator('.record').first().locator('.record-mark')).toHaveText([
      'PR',
      'Heaviest weight',
    ]);
    await expect(page.locator('.record').first().locator('.record-estimate')).toHaveText(
      'about 70 kg estimated max',
    );
    await expect(page.locator('.checkin')).toContainText('Next one due Thu 8 Oct');
    await expect(page.locator('.notes')).toContainText('Wedding in mid-December.');

    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r33b-profile-${width}.png`, fullPage: true });
  });
}

test('a client with nothing waiting says so, rather than leaving an empty list', async ({
  page,
}) => {
  await openProfile(page, 1440, 900);

  await expect(page.locator('.needs')).toContainText('Nothing needs you right now.');
  await expect(page.locator('.needs .need')).toHaveCount(0);
});

test('Actions holds the rest, opens on a key, moves with the arrows and closes on Escape', async ({
  page,
}) => {
  await openProfile(page, 1440, 900);
  const actions = page.getByRole('button', { name: 'Actions' });

  await expect(actions).toHaveAttribute('aria-expanded', 'false');
  await actions.focus();
  await page.keyboard.press('Enter');
  await expect(actions).toHaveAttribute('aria-expanded', 'true');
  const items = page.locator('app-client-actions a.item');
  await expect(items).toHaveCount(3);
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await axe(page);
  await page.screenshot({ path: 'test-results/r33b-profile-actions-1440.png' });

  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(actions).toBeFocused();

  // An item is a real link to where the work happens.
  await actions.click();
  await expect(page.getByRole('link', { name: /Assign program/ })).toHaveAttribute(
    'href',
    `/clients/${ID}/training?action=assign`,
  );
  await expect(page.getByRole('link', { name: /Plan and payments/ })).toHaveAttribute(
    'href',
    `/clients/${ID}/service`,
  );
});

test('Edit details names health while the client’s Health step is open (N9c5a)', async ({
  page,
}) => {
  await openProfile(page, 1440, 900);
  await page.getByRole('button', { name: 'Actions' }).click();
  await expect(page.getByRole('link', { name: /Edit details/ })).toContainText(
    'Goals, health and contact details',
  );
});

test('Edit details leaves health out for a trainee of TB Gym’s own space off Max (N9c5a)', async ({
  page,
}) => {
  // Their Health step is closed, so the hint does not offer it.
  await openProfile(page, 390, 844, { details: { healthStepOpen: false } });
  await page.getByRole('button', { name: 'Actions' }).click();
  const editIntake = page.getByRole('link', { name: /Edit details/ });
  await expect(editIntake).toContainText('Goals and contact details');
  await expect(editIntake).not.toContainText('health');
  await expect(editIntake).toHaveAttribute('href', `/clients/${ID}/intake`);
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

test('the Overview and Progress follow dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openProfile(page, 1440, 900, { overview: WAITING });

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await axe(page);
  await page.screenshot({ path: 'test-results/r33b-profile-dark-1440.png', fullPage: true });

  await page.getByRole('link', { name: 'Progress', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Weight trend' })).toBeVisible();
  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await waitForFonts(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r33b-progress-dark-1440.png', fullPage: true });
});

test('the Overview reads right to left', async ({ page }) => {
  await openProfile(page, 1440, 900, { overview: WAITING });
  await useRtl(page);

  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r33b-profile-rtl-1440.png', fullPage: true });
});

for (const width of [390, 1440]) {
  test(`the Overview reflows at 200% text at ${width}px`, async ({ page }) => {
    await openProfile(page, width, 900, { overview: WAITING });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    await expect(page.getByRole('button', { name: 'Message Maya' })).toBeVisible();
    await expect(page.locator('.needs .need')).toHaveCount(3);
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Progress at ${width}px reads in the coach’s words, short and without empty days`, async ({
    page,
  }) => {
    const requests: string[] = [];
    await openProfile(page, width, height, { path: `/clients/${ID}/progress`, requests });

    await expect(page).toHaveTitle('Client progress | TB Gym');
    // One page heading (the client's name); the rest are sections.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 2, name: 'Weight trend' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Strength records' })).toBeVisible();
    await expect(page.locator('.record-list > li')).toHaveCount(4);
    // The coach reads the same marks and the same number as the client (T12b), with no ⓘ.
    await expect(page.locator('.record-list .record-mark')).toHaveCount(5);
    await expect(page.locator('.records-about-toggle')).toHaveCount(0);
    await expect(page.locator('app-trend-chart')).toBeVisible();
    // A coach reads how often the client weighs (CX45b2), and the weight to one decimal.
    const weighed = page.locator('.context').filter({ hasText: 'Last weighed' });
    await expect(weighed).toContainText('Last weighed 1 Oct · 7 of');
    await expect(weighed).toContainText('days recorded');
    await expect(weighed).not.toContainText('in this period');
    await expect(page.locator('.weight-figure [data-figure]')).toHaveText('71.2');
    // The client's own wording and self-service links are not here.
    await expect(page.getByText('Your weight trend')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Log weight/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Manage' })).toHaveCount(0);
    await expect(page.getByText('Maya has no progress photos in this period.')).toBeVisible();

    // The entry tools are one collapsed section, and nothing of them is read until it is opened.
    const entries = page.locator('.entries details');
    await expect(entries).not.toHaveAttribute('open', '');
    await expect(entries.locator('summary')).toContainText('Entries and corrections');
    expect(
      requests.filter((path) => path.endsWith('/measurements') || path.endsWith('/photos')),
    ).toEqual([]);

    // Short: the page used to run to 10,000 px with a row for every empty day.
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(pageHeight).toBeLessThan(width === 390 ? 3600 : 2800);

    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r33b-progress-${width}.png`, fullPage: true });
  });
}

/**
 * The trainee fix plan's CX42d, for every reader (L102): the trend line joins the estimates across the days between
 * weigh-ins (the server sends every day of the range, an estimate only on a weigh-in's), the card shows one change,
 * and a measurement reads one decimal. "Hide my weight line" is the person's own, never in a coach's read.
 */
function everyDay(): typeof progress {
  const days: (typeof progress)['days'] = [];
  const logged = new Map(progress.days.map((day) => [day.date, day]));
  for (let date = new Date('2026-09-08T00:00:00Z'); date <= new Date('2026-10-01T00:00:00Z');) {
    const iso = date.toISOString().slice(0, 10);
    days.push(
      logged.get(iso) ??
        ({
          date: iso,
          observation: null,
          displayValue: null,
          trendEstimate: null,
          trendSampleCount: null,
        } as unknown as (typeof progress)['days'][number]),
    );
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return { ...progress, days };
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a coach’s read draws the trend line across the days between weigh-ins, with one change, no switch and measurements to one decimal (CX42d)`, async ({
    page,
  }) => {
    await openProfile(page, width, height, {
      path: `/clients/${ID}/progress`,
      extra: { [`GET /api/progress/clients/${ID}`]: (route) => json(route, 200, everyDay()) },
    });

    const line = page.locator('app-trend-chart path.trend-line');
    await expect(line).toHaveAttribute('d', /^M[^M]+$/);
    expect(await line.evaluate((path: SVGPathElement) => path.getTotalLength())).toBeGreaterThan(
      300,
    );
    await expect(page.locator('app-trend-chart .legend')).toContainText('Trend estimate');
    await expect(page.locator('.weight-figure .delta')).toHaveText('↓ 3.4 kg since 12 Aug');
    await expect(page.locator('app-trend-chart .change')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /weight line/ })).toHaveCount(0);
    await expect(page.locator('.measurement-list strong')).toHaveText(['73.2 cm']);
    await expect(page.locator('.measurement-list .measurement-delta')).toHaveText(
      '−2.3 cm since 14 Aug',
    );
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.locator('app-trend-chart').screenshot({
      path: test.info().outputPath(`cx42d-coach-line-${width}.png`),
    });
  });
}

test('a coach logs a weight for the client from Entries and corrections, in the client’s name', async ({
  page,
}) => {
  const posted: unknown[] = [];
  await openProfile(page, 1440, 900, {
    path: `/clients/${ID}/progress`,
    extra: {
      [`GET /api/progress/clients/${ID}/measurements`]: (route) =>
        json(route, 200, {
          clientProfileId: ID,
          timeZoneId: 'Asia/Beirut',
          displayUnit: 'Centimetre',
          from: '2025-10-02',
          toExclusive: '2026-10-02',
          days: [],
        }),
      [`GET /api/progress/clients/${ID}/photos`]: (route) =>
        json(route, 200, {
          clientProfileId: ID,
          from: '2025-10-02',
          toExclusive: '2026-10-02',
          photos: [],
        }),
      [`POST /api/progress/clients/${ID}/bodyweight`]: (route) => {
        const body = route.request().postDataJSON() as { measurementDate: string | null };
        posted.push(body);
        return json(route, 200, {
          id: 'weight-new',
          measurementDate: body.measurementDate ?? '2026-10-01',
          valueKilograms: 71,
          enteredValue: 71,
          enteredUnit: 'Kilogram',
          source: 'Coach',
          recordedByUserId: OWNER_ID,
          recordedAtUtc: '2026-10-01T12:00:00Z',
          status: 'Active',
          version: 1,
        });
      },
    },
  });

  await page.locator('.entries summary').click();
  await expect(page.getByRole('tab', { name: 'Weight' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Measurements' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Photos' })).toBeVisible();
  // Entered by the client, theirs alone to change (F6); and how the trend is worked out, without the method code.
  await expect(page.locator('[data-weighin]').first()).toContainText(
    'Entered by Maya · only they can change it',
  );
  await page.locator('.how summary').click();
  await expect(page.locator('.how')).toContainText('Smoothed average, version 2.0');
  await expect(page.locator('.how')).not.toContainText('BodyweightTrendEwma');

  await page.locator('[data-log-weight]').click();
  const sheet = page.getByRole('dialog', { name: 'Log weight for Maya' });
  await expect(sheet).toContainText('Recorded as a coach’s entry for Maya.');
  await sheet.getByLabel('Weight').fill('71');
  // Today already has the client's own weigh-in: the sheet says so and offers no correction (F6).
  await expect(sheet).toContainText(
    '71.2 kg is already logged for Thu 1 Oct. Maya entered it. Only they can change it.',
  );
  await expect(sheet.getByRole('button', { name: 'Correct that weight' })).toHaveCount(0);
  await sheet.getByRole('button', { name: /Day you weighed/ }).click();
  await sheet.locator('button.day[data-date="2026-09-30"]').click();
  await sheet.getByRole('button', { name: 'Save weight' }).click();

  await expect(sheet).toBeHidden();
  await expect(page.locator('app-toast-host')).toContainText('Weight logged for Wed 30 Sep.');
  expect(posted).toEqual([{ value: 71, unit: 'Kilogram', measurementDate: '2026-09-30' }]);
  await page.screenshot({ path: 'test-results/r53c-coach-entries-1440.png', fullPage: true });
  await axe(page);
});

test('a former client’s Overview shows how coaching ended and offers nothing to change', async ({
  page,
}) => {
  await openProfile(page, 1440, 900, {
    details: {
      release: {
        releasedAtUtc: '2026-09-20T10:00:00Z',
        reason: 'Moved to Dubai for work.',
        releasedByName: 'Karim Haddad',
        departureKind: 'ReleasedByOwner',
      },
    },
  });

  await expect(page.locator('app-status-pill').first()).toHaveText('Former client');
  await expect(page.getByText('Coaching ended on Sun 20 Sep 2026 by Karim Haddad.')).toBeVisible();
  await expect(page.getByText('Moved to Dubai for work.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Message/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit notes' })).toHaveCount(0);
  // The owner keeps the whole record to read (ADR 0027, F10).
  await expect(page.locator('app-section-nav a')).toHaveText([
    'Overview',
    'Training',
    'Nutrition',
    'Check-ins',
    'Progress',
    'Service & access',
  ]);
  await expect(page.locator('.notes')).toContainText('Only you see these.');
  await axe(page);
});

// ---------- the owner on a client they do not coach (N9d1a, N9d1b) ----------

/** Maya as the server sends her to the owner while Lea coaches her: the private side withheld. */
const LEAS_MAYA = { ...MAYA, mayCoach: false };
const leasDetails = {
  ...clientDetails,
  heightCentimeters: null,
  heightEnteredValue: null,
  heightEnteredUnit: null,
  goals: null,
  coachNotes: null,
  assignedCoachUserId: MAYA.assignedCoachUserId,
  assignedCoachName: 'Lea Khoury',
  mayCoach: false,
};
/** Maya once Lea has left and before the owner gives her a coach: nobody coaches her. */
const WAITING_MAYA = {
  ...MAYA,
  assignedCoachUserId: null,
  assignedCoachName: null,
  mayCoach: false,
};
const waitingDetails = { ...leasDetails, assignedCoachUserId: null, assignedCoachName: '' };

/** The overview the server answers then: the week kept, the last activity and workout withheld. */
function businessOverview(
  client: ClientProfileOverviewView['client'],
  attention: ClientProfileOverviewView['attention'] = [],
): ClientProfileOverviewView {
  return profileOverview({
    client,
    lastActivityKind: null,
    lastActivityAtUtc: null,
    lastWorkout: null,
    attention,
  });
}

/** A read or write of the client's private side, which only their coach may make. */
const isPrivate = (path: string) =>
  /^\/api\/(training|nutrition|progress|strength|checkins)\//.test(path) ||
  /^\/api\/clients\/[^/]+\/(intake|complete-onboarding|coach-notes)$/.test(path);

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the owner on Lea’s client at ${width}px sees the business side alone, asks for nothing private and passes axe`, async ({
    page,
  }) => {
    const requests: string[] = [];
    await openProfile(page, width, height, {
      details: leasDetails,
      businessOnly: true,
      requests,
      overview: businessOverview(LEAS_MAYA, [
        attentionItem('CheckInToReview', LEAS_MAYA, { count: 1, since: '2026-10-01T09:00:00Z' }),
        attentionItem('PlanEndingSoon', LEAS_MAYA, { date: '2026-10-06', subjectId: 'e-1' }),
      ]),
    });

    await expect(page.locator('.plan-row')).toContainText('Coached by Lea Khoury');
    await expect(page.locator('.messaging-note')).toHaveText('Messages go through Lea Khoury.');
    await expect(page.getByRole('button', { name: 'Message Maya' })).toHaveCount(0);
    await expect(page.locator('app-section-nav a')).toHaveText(['Overview', 'Service & access']);

    // Why first, then what needs doing and the week's counts, and nothing of the private side.
    const why = page.locator('.overview > section').first();
    await expect(why.getByRole('heading', { level: 2 })).toHaveText('Lea Khoury coaches Maya');
    await expect(why).toContainText(
      'As the owner you see Maya’s plan, payments and sessions. Their training, nutrition, check-ins and progress open only to their coach.',
    );
    await expect(why.getByRole('link', { name: 'Service & access' })).toHaveAttribute(
      'href',
      `/clients/${ID}/service`,
    );
    const needs = page.locator('.needs');
    await expect(needs.locator('.need-detail')).toHaveText([
      'Lea Khoury reviews it.',
      'Last day Tue 6 Oct',
    ]);
    await expect(needs.getByRole('link')).toHaveText(['Renew plan']);
    await expect(page.locator('.week .week-count')).toContainText('2 of 5');
    for (const card of ['weight', 'records', 'checkin', 'notes']) {
      await expect(page.locator(`section.${card}`)).toHaveCount(0);
    }
    await expect(page.getByText('Last activity')).toHaveCount(0);

    await page.getByRole('button', { name: 'Actions' }).click();
    await expect(page.locator('app-client-actions a.item .item-title')).toHaveText([
      'Plan and payments',
    ]);
    await page.keyboard.press('Escape');

    expect(requests.filter(isPrivate)).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/n9d2-owner-overview-${width}.png`,
      fullPage: true,
    });
  });
}

test('a private section reached by address says why in its place, and asks for nothing private', async ({
  page,
}) => {
  const requests: string[] = [];
  // Where a check-in on Today or a bookmark would open.
  await openProfile(page, 1440, 900, {
    path: `/clients/${ID}/checkins/assignment-9`,
    details: leasDetails,
    businessOnly: true,
    requests,
    overview: businessOverview(LEAS_MAYA),
  });

  const why = page.locator('.section-content section.why');
  await expect(why.getByRole('heading', { level: 2 })).toHaveText('Lea Khoury coaches Maya');
  await expect(why.getByRole('link', { name: 'Service & access' })).toHaveAttribute(
    'href',
    `/clients/${ID}/service`,
  );
  await expect(page.locator('app-client-checkin-review')).toHaveCount(0);
  await axe(page);
  await page.screenshot({ path: 'test-results/n9d2-owner-private-section-1440.png' });

  // Leaving it asks nothing of the page that was never drawn.
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${ID}$`));
  await expect(page.locator('.overview section.why')).toContainText('Lea Khoury coaches Maya');
  expect(requests.filter(isPrivate)).toEqual([]);
});

for (const width of [390, 1440]) {
  test(`a waiting client at ${width}px says nobody coaches them yet, offers no chat, and the way to choose a coach`, async ({
    page,
  }) => {
    const requests: string[] = [];
    await openProfile(page, width, 900, {
      details: waitingDetails,
      businessOnly: true,
      requests,
      overview: businessOverview(WAITING_MAYA, [
        attentionItem('CheckInOverdue', WAITING_MAYA, { count: 1, date: '2026-09-28' }),
      ]),
    });

    await expect(page.locator('.plan-row')).toContainText('Waiting for a coach');
    await expect(page.locator('.plan-row')).not.toContainText('Coached by');
    await expect(page.getByRole('button', { name: /Message/ })).toHaveCount(0);
    await expect(page.locator('.messaging-note')).toHaveCount(0);
    const why = page.locator('.overview section.why');
    await expect(why.getByRole('heading', { level: 2 })).toHaveText('Maya is waiting for a coach');
    await expect(why).toContainText(
      'Nobody sees Maya’s training, nutrition, check-ins and progress until you give them a coach, yourself included. Their plan keeps running and they can still log.',
    );
    await expect(why.getByRole('link', { name: 'Choose a coach' })).toHaveAttribute(
      'href',
      `/clients/${ID}/service?action=coach`,
    );
    // The one filled action on the page.
    await expect(page.locator('.client-workspace .tb-button--filled')).toHaveText([
      'Choose a coach',
    ]);
    await expect(page.locator('.need-detail')).toHaveText([
      'Their new coach follows up once you choose one.',
    ]);

    expect(requests.filter(isPrivate)).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/n9d2-waiting-${width}.png`, fullPage: true });
  });
}

/** TB Gym's own coaching space, run by its owner: its trainees ask for plans there (CX02b, D14). */
const HOUSE_OWNER = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Owner',
  isHouse: true,
};

for (const width of [390, 1440]) {
  test(`a trainee of TB Gym’s own space at ${width}px says they’ve paid, booked at the ask`, async ({
    page,
  }) => {
    // Maya as a trainee with no coach: she asked yesterday and said two hours ago that she sent the money.
    await openProfile(page, width, 900, {
      membership: HOUSE_OWNER,
      details: waitingDetails,
      businessOnly: true,
      overview: businessOverview(WAITING_MAYA, [
        attentionItem('PlanAskMoneySent', WAITING_MAYA, {
          since: '2026-10-01T10:00:00Z',
          date: '2026-09-30',
          subjectId: 'ask-maya',
        }),
      ]),
    });

    const need = page.locator('.needs li.need[data-kind="PlanAskMoneySent"]');
    await expect(need.locator('.need-heading')).toHaveText('Maya says they’ve paid');
    await expect(need.locator('.need-detail')).toHaveText('Said 2 hours ago · asked yesterday');
    await expect(need.locator('.tag')).toHaveText('Payment');
    await expect(need.getByRole('link', { name: 'Book plan' })).toHaveAttribute(
      'href',
      `/clients/${ID}/service?ask=ask-maya`,
    );
    await expect(page.locator('.needs').getByText('See client')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/cx02b-trainee-overview-${width}.png`,
      fullPage: true,
    });
  });
}

test('the owner’s side of a waiting client follows dark mode, reflows at 200% text and reads right to left', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openProfile(page, 390, 844, {
    path: `/clients/${ID}/progress`,
    details: waitingDetails,
    businessOnly: true,
    overview: businessOverview(WAITING_MAYA),
  });

  await expect(page.locator('.section-content section.why')).toContainText(
    'Maya is waiting for a coach',
  );
  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await axe(page);
  await page.screenshot({
    path: 'test-results/n9d2-waiting-progress-dark-390.png',
    fullPage: true,
  });

  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
  await expect(page.getByRole('link', { name: 'Choose a coach' })).toBeVisible();
  await useRtl(page);
  await expectNoHorizontalOverflow(page);
});

test('a former client the owner did not coach when coaching ended keeps the plan side alone', async ({
  page,
}) => {
  const requests: string[] = [];
  await openProfile(page, 1440, 900, {
    details: {
      ...leasDetails,
      release: {
        releasedAtUtc: '2026-09-20T10:00:00Z',
        reason: 'Moved to Dubai for work.',
        releasedByName: 'Karim Haddad',
        departureKind: 'ReleasedByOwner',
      },
    },
    businessOnly: true,
    requests,
  });

  await expect(page.locator('app-status-pill').first()).toHaveText('Former client');
  await expect(page.locator('app-section-nav a')).toHaveText(['Overview', 'Service & access']);
  // Not even the intake to read, so no Actions at all.
  await expect(page.getByRole('button', { name: 'Actions' })).toHaveCount(0);
  await expect(page.locator('.overview h2')).toHaveText(['Former client']);
  await expect(page.getByText('Coaching ended on Sun 20 Sep 2026 by Karim Haddad.')).toBeVisible();
  await expect(
    page.getByText(
      'You keep Maya’s plan and payments. Their training, check-ins and progress stay closed: you did not coach them when coaching ended.',
    ),
  ).toBeVisible();
  await expect(page.locator('section.notes')).toHaveCount(0);
  expect(requests.filter(isPrivate)).toEqual([]);
  await axe(page);
});
