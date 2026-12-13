import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type {
  MediaAccessView,
  OwnExerciseView,
  OwnWorkoutExerciseView,
  OwnWorkoutSetView,
  OwnWorkoutView,
  PoolExerciseView,
  PreviousExercisePerformanceView,
  RecordSetActualRequest,
  WorkoutFinishSummaryView,
  WorkoutStartingLineView,
} from '../src/app/core/api/generated';
import { housePlansView, proPlusOffer } from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import {
  coachSourceView,
  gobletGuideView,
  keptOwnExercise,
  ownExercisesList,
  routineExerciseView,
  routinesView,
  routineView,
} from '../src/testing/own-workout-fixtures';
import {
  answerPlayers,
  type BatchAsks,
  type PlayerRequest,
  clipGrant,
  clipState,
  demoHandlers,
  expectClipProperties,
  expectLoops,
  expectPlaying,
  expectStill,
  linkGrant,
  pictureGrant,
  recordClip,
  watchMedia,
  YOUTUBE_FRAME,
  YOUTUBE_WATCH,
} from './demo-clip-support';
import { keepFasting } from './fasting';
import { chooseOption, kitSelect } from './kit-controls';
import { personFacing } from './axe-target-size';
import { answerHealthCheck, healthSheet, houseWorkspace } from './health-check';
import { expect, json, mockSession, SIGNED_IN_USER, test, waitForFonts } from './support';
import { docsPicture } from './docs-pictures';
import { expectWordsWhole } from './words-whole';
import { trainingWeek } from './client-day-fixtures';
import { endLine, starterEndView } from '../src/testing/program-end-fixtures';
import { liftHistory, liftSet } from '../src/testing/lift-history-fixtures';
import { programView } from '../src/testing/training-program-fixtures';

const membership = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const features = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'].map(
  (feature) => ({ feature, isAllowed: true, reason: 'Granted' }),
);
const dashboard = {
  clientProfileId: 'client-1',
  timeZoneId: 'Asia/Beirut',
  weekStartsOn: 'Monday',
  from: '2026-07-08',
  toExclusive: '2026-09-30',
  windowDayCount: 84,
  displayUnit: 'Kilogram',
  measurementDisplayUnit: 'Centimetre',
  bodyweight: {
    latest: { id: 'weight-1', measurementDate: '2026-09-28' },
    latestDisplayValue: 81.5,
    weeklyChange: {
      methodKey: 'BodyweightChangeWeeklyMean',
      methodVersion: '1.0',
      fromDate: '2026-09-21',
      firstWeekStart: '2026-09-21',
      firstWeekMeanKilograms: 82.4,
      firstWeekObservedDayCount: 1,
      latestWeekStart: '2026-09-28',
      latestWeekMeanKilograms: 81.5,
      latestWeekObservedDayCount: 1,
      deltaKilograms: -0.9,
      displayDelta: -0.9,
    },
    weeks: [{ weekStart: '2026-09-21', displayMean: 81.9, observedDayCount: 2 }],
    trend: { availability: 'Available', latestDisplayEstimate: 81.7 },
    observedDayCount: 2,
  },
  measurements: {
    measurements: [
      {
        measurementType: 'Waist',
        displayUnit: 'Centimetre',
        latestDate: '2026-09-27',
        latestDisplayValue: 90,
        change: {
          fromDate: '2026-09-14',
          fromValue: 91,
          toDate: '2026-09-27',
          toValue: 90,
          delta: -1,
        },
        observationCount: 2,
      },
    ],
    observedDayCount: 2,
  },
  photos: { poses: [], photoCount: 0, missingThumbnailCount: 0, previewPhotoCount: 0 },
  nutrition: {
    feature: 'Nutrition',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentFrom: '2026-09-23',
      recentToExclusive: '2026-09-30',
      recentDayCount: 7,
      recentLoggedDayCount: 5,
      recentCompletedDayCount: 4,
      windowLoggedDayCount: 30,
      windowCompletedDayCount: 24,
      lastLoggedDate: '2026-09-29',
    },
  },
  training: {
    feature: 'Training',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentDayCount: 7,
      recentCompletedWorkoutCount: 3,
      recentScheduledSessionCount: 4,
      windowCompletedWorkoutCount: 20,
      windowScheduledSessionCount: 24,
    },
  },
};
const progress = {
  clientProfileId: 'client-1',
  timeZoneId: 'Asia/Beirut',
  weekStartsOn: 'Monday',
  from: '2026-07-08',
  toExclusive: '2026-09-30',
  displayUnit: 'Kilogram',
  days: [
    {
      date: '2026-09-21',
      observation: {
        id: 'weight-0',
        measurementDate: '2026-09-21',
        valueKilograms: 82.4,
        enteredValue: 82.4,
        enteredUnit: 'Kilogram',
        source: 'Client',
        recordedByUserId: 'client-1',
        recordedAtUtc: '2026-09-21T08:00:00Z',
        status: 'Active',
        version: 1,
      },
      displayValue: 82.4,
      trendEstimate: 82.3,
      trendSampleCount: 3,
    },
    {
      date: '2026-09-28',
      observation: {
        id: 'weight-1',
        measurementDate: '2026-09-28',
        valueKilograms: 81.5,
        enteredValue: 81.5,
        enteredUnit: 'Kilogram',
        source: 'Client',
        recordedByUserId: 'client-1',
        recordedAtUtc: '2026-09-28T08:00:00Z',
        status: 'Active',
        version: 1,
      },
      displayValue: 81.5,
      trendEstimate: 81.7,
      trendSampleCount: 4,
    },
  ],
  weeks: [
    {
      weekStart: '2026-09-21',
      weekEndExclusive: '2026-09-28',
      meanKilograms: 81.9,
      displayMean: 81.9,
      observedDayCount: 2,
    },
  ],
  trend: {
    availability: 'Available',
    methodKey: 'EWMA',
    methodVersion: 1,
    timeConstantDays: 7,
    warmupDays: 7,
    minimumSampleCount: 2,
    sampleCount: 4,
    latestEstimateKilograms: 81.7,
    latestDisplayEstimate: 81.7,
  },
};

async function session(page: Page, extra: Record<string, (route: Route) => void>): Promise<void> {
  await mockSession(page, {
    memberships: [membership],
    user: { ...SIGNED_IN_USER, displayName: 'Maya Rahman' },
    extra: {
      'GET /api/client-access/me': (route) => json(route, 200, features),
      // A coach's client: the player and Progress ask who reads them (T3b).
      'GET /api/client-profile/me': (route) => json(route, 200, finishedProfile()),
      ...extra,
    },
  });
}

async function accessible(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return {
      width: root.scrollWidth,
      viewport: root.clientWidth,
      items: [...document.querySelectorAll<HTMLElement>('*')]
        .filter((item) => item.getBoundingClientRect().right > root.clientWidth + 1)
        .slice(0, 12)
        .map(
          (item) =>
            `${item.tagName}.${item.className} in ${item.parentElement?.tagName}.${item.parentElement?.className}`,
        ),
    };
  });
  expect(overflow.width, JSON.stringify(overflow)).toBeLessThanOrEqual(overflow.viewport);
  const violations = (await new AxeBuilder({ page }).analyze()).violations;
  expect(
    violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
    })),
  ).toEqual([]);
}

/** A box on the page, as the browser lays it out. */
interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}
const overlaps = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The player's status line after a confirmation (trainee fix plan CX45a): heard, not drawn, in the flow and never
 * fixed over the page, so no box of it (the line or its words) overlaps any of `covered`'s. Read by bounding boxes:
 * the old pill let taps through, so `elementFromPoint` never saw it.
 */
async function statusLineCovers(
  page: Page,
  words: string | RegExp,
  covered: string,
): Promise<void> {
  const line = page.locator('.save-status');
  await expect(line).toContainText(words);
  await expect(line.locator('.save-status-text')).toHaveCount(0);
  await expect(line).toHaveCSS('position', 'static');
  const boxes = await page.evaluate((selector) => {
    const box = (element: Element) => {
      const { top, bottom, left, right } = element.getBoundingClientRect();
      return { top, bottom, left, right };
    };
    const status = document.querySelector('.save-status')!;
    return {
      line: [status, ...status.querySelectorAll('span')].map(box),
      covered: [...document.querySelectorAll(selector)].map(box),
    };
  }, covered);
  expect(boxes.covered.length, `${covered} is on the page`).toBeGreaterThan(0);
  for (const part of boxes.line) {
    for (const under of boxes.covered) {
      expect(overlaps(part, under), JSON.stringify({ part, under })).toBe(false);
    }
  }
}

/**
 * A focused box in the player rings inside its own edge (CX45a): `outline-offset` -3px, and its caption ends
 * above it, so the ring never crosses the caption.
 */
async function ringsInside(page: Page, name: string): Promise<void> {
  const box = page.getByRole('spinbutton', { name, exact: true });
  await box.focus();
  await expect(box).toBeFocused();
  await expect(box).toHaveCSS('outline-offset', '-3px');
  await expect(box).toHaveCSS('outline-style', 'solid');
  const [caption, field] = await box.evaluate((input) => [
    input.previousElementSibling!.getBoundingClientRect().bottom,
    input.getBoundingClientRect().top,
  ]);
  expect(caption, `${name}'s caption ends above its box`).toBeLessThanOrEqual(field + 0.5);
}

for (const width of [390, 1440]) {
  test(`Progress at ${width}px shows chart, records, ranges and weight sheet`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await session(page, {
      'GET /api/progress/me/dashboard': (route) => json(route, 200, dashboard),
      'GET /api/progress/me': (route) => json(route, 200, progress),
      'GET /api/progress/me/span': (route) =>
        json(route, 200, { firstDate: '2026-09-21', lastDate: '2026-09-28' }),
      'GET /api/training/me/personal-records': (route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          items: [
            {
              exerciseId: 'squat',
              exerciseName: 'Back squat',
              kind: 'StrongestSet',
              date: '2026-09-27',
              load: 105,
              unit: 'Kilogram',
              repetitions: 5,
              estimatedMax: 122.5,
              ruleKey: 'StrengthRecords',
              ruleVersion: 2,
            },
            {
              exerciseId: 'squat',
              exerciseName: 'Back squat',
              kind: 'HeaviestWeight',
              date: '2026-09-28',
              load: 112.5,
              unit: 'Kilogram',
              repetitions: 1,
              estimatedMax: null,
              ruleKey: 'StrengthRecords',
              ruleVersion: 2,
            },
          ],
        }),
    });
    await page.goto('/progress/dashboard');
    await expect(page.getByRole('heading', { name: 'Your weight trend' })).toBeVisible();
    await expect(page.getByText('Back squat')).toBeVisible();
    // The person counts their weigh-ins, and each weight reads one decimal (CX45b2).
    await expect(page.locator('.context').filter({ hasText: 'Last weighed' })).toHaveText(
      'Last weighed 28 Sep · 2 weigh-ins in this period',
    );
    await expect(page.locator('.readings .reading-value')).toHaveText(['82.4 kg', '81.5 kg']);
    // One change on the card (CX42d): the weekly means' beside the figure, so the readings show no chip.
    await expect(page.locator('.weight-figure .delta')).toHaveText('↓ 0.9 kg since 21 Sep');
    await expect(page.locator('.readings .change')).toHaveCount(0);
    // Records by strength (T12b): each lift once, its PR with the estimate the server sent, then its
    // heaviest weight; the ⓘ beside the heading says what a record is.
    const records = page.locator('.record-list');
    await expect(records.locator('.record-mark')).toHaveText(['PR', 'Heaviest weight']);
    await expect(records.locator('.record-line strong')).toHaveText(['105 kg × 5', '112.5 kg × 1']);
    await expect(records.locator('.record-line time')).toHaveText(['Sun 27 Sep', 'Mon 28 Sep']);
    await expect(records.locator('.record-estimate')).toHaveText(['about 123 kg estimated max']);
    const about = page.getByRole('button', { name: 'What a personal record is' });
    await about.focus();
    await page.keyboard.press('Enter');
    await expect(about).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#records-about')).toContainText('So 110 kg × 15 beats 120 kg × 5.');
    await page.keyboard.press('Space');
    await expect(page.locator('#records-about')).toHaveCount(0);
    await page.getByRole('button', { name: '4 w' }).click();
    await expect(page.getByRole('button', { name: '4 w' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(page.getByText('Showing all recorded weight entries')).toBeVisible();
    // In All the card says where the weigh-ins begin and shows no change, so the readings' chip comes back.
    await expect(page.locator('.weight-figure .delta')).toHaveText('Recorded from 21 Sep 2026');
    await expect(page.locator('.readings .change')).toHaveText('−0.9 kg');
    await page.getByRole('button', { name: /Log weight/ }).click();
    await expect(page.getByRole('heading', { name: 'Log weight' })).toBeVisible();
    await page.keyboard.press('Escape');
    await waitForFonts(page);
    await accessible(page);
    await docsPicture(page, `r23-progress-${width}.png`, { fullPage: true });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await accessible(page);
  });
}

/** A Free trainee's own Progress as the server cuts it (notes plan N9b5, PRG-015): 90 days, no program, own workouts. */
const freeDashboard = {
  ...dashboard,
  from: '2026-07-02',
  windowDayCount: 90,
  reach: {
    methodKey: 'FreeProgressReach',
    methodVersion: '1.0',
    windowDays: 90,
    earliestShown: '2026-07-02',
  },
  nutrition: {
    feature: 'Nutrition',
    availability: 'Unavailable',
    reason: 'NoEntitlement',
    context: null,
  },
  training: {
    feature: 'Training',
    availability: 'Available',
    reason: 'Granted',
    context: {
      recentFrom: '2026-09-23',
      recentToExclusive: '2026-09-30',
      recentDayCount: 7,
      recentCompletedWorkoutCount: 0,
      recentScheduledSessionCount: 0,
      windowCompletedWorkoutCount: 0,
      windowScheduledSessionCount: 0,
      windowInProgressWorkoutCount: 0,
      lastCompletedDate: null,
      ownWorkoutsCounted: true,
      recentOwnCompletedWorkoutCount: 3,
      windowOwnCompletedWorkoutCount: 14,
      lastOwnCompletedDate: '2026-09-29',
    },
  },
};

for (const width of [390, 1440]) {
  test(`a Free trainee's Progress at ${width}px says how far back it reaches and counts their workouts (N9b5)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await traineeSession(page, {
      'GET /api/progress/me/dashboard': (route) => json(route, 200, freeDashboard),
      'GET /api/progress/me': (route) => json(route, 200, { ...progress, from: '2026-07-02' }),
      'GET /api/progress/me/span': (route) =>
        json(route, 200, {
          firstDate: '2026-09-21',
          lastDate: '2026-09-28',
          reach: freeDashboard.reach,
        }),
      'GET /api/training/me/personal-records': (route) =>
        json(route, 200, { isAllowed: true, accessReason: 'Granted', items: [] }),
    });
    await page.goto('/progress/dashboard');
    const reach = page.locator('[data-reach]');
    await expect(reach).toHaveText(
      'On Free, Progress shows your last 90 days. Everything you log is kept, and all of it shows here again on a paid plan. See Membership.',
    );
    // The sentence ends on the way to a paid plan (T6, V9), and 90 days offer every range.
    await expect(reach.getByRole('link', { name: 'Membership' })).toHaveAttribute('href', '/plan');
    await expect(page.getByRole('group', { name: 'Chart range' }).getByRole('button')).toHaveText([
      '4 w',
      '12 w',
      'All',
    ]);
    // The page's content sits on the shell's own margin, as the other tabs do: 16 px on a phone; on a
    // wide screen it is centred, at least the shell's 32 px in.
    const pageBox = await page.locator('.progress-page .house-sections').boundingBox();
    const main = await page.locator('main').boundingBox();
    const start = Math.round((pageBox?.x ?? 0) - (main?.x ?? 0));
    const end = Math.round(
      (main?.x ?? 0) + (main?.width ?? 0) - ((pageBox?.x ?? 0) + (pageBox?.width ?? 0)),
    );
    if (width === 390) expect([start, end]).toEqual([16, 16]);
    else expect(start >= 32 && Math.abs(start - end) <= 1, `${start} and ${end}`).toBe(true);
    const own = page.locator('[data-own-workouts]');
    await expect(own).toContainText('3 workouts finished in the last 7 days');
    await expect(own).toContainText('14 workouts finished in this period');
    await expect(page.locator('app-bar-chart')).toHaveCount(0);
    // Free holds no meal plans: one quiet line at the page's foot says where they come from, with no card
    // and no capital label (CX03b, CX42c), and leads to Food (CX17b1).
    await expect(page.locator('[data-meal-plans]')).toHaveText(
      'Meal plans come with Max, coached by TB Gym. Open Food',
    );
    await expect(
      page.locator('[data-meal-plans]').getByRole('link', { name: 'Open Food' }),
    ).toHaveAttribute('href', '/food');
    await expect(page.locator('section[aria-labelledby="nutrition-heading"]')).toHaveCount(0);
    await expect(page.locator('.eyebrow')).toHaveCount(0);
    await expect(page.getByText('Nutrition logging')).toHaveCount(0);
    // Under All the sentence stays, where "Showing all recorded weight entries" would be untrue.
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(reach).toBeVisible();
    await expect(page.getByText('Showing all recorded weight entries')).toHaveCount(0);
    await waitForFonts(page);
    await accessible(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expect(reach).toBeVisible();
    expect(await pastTheEdge(page, '[data-reach], [data-own-workouts]')).toEqual([]);
    await accessible(page);
  });
}

test('a Free trainee whose Progress reaches 30 days is offered no range, and Log weight sits at the weight line’s foot (T6, V9, CX42c)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const thirty = { ...freeDashboard.reach, windowDays: 30, earliestShown: '2026-09-01' };
  await traineeSession(page, {
    'GET /api/progress/me/dashboard': (route) =>
      json(route, 200, { ...freeDashboard, from: '2026-09-01', windowDayCount: 30, reach: thirty }),
    'GET /api/progress/me': (route) => json(route, 200, { ...progress, from: '2026-09-01' }),
    'GET /api/training/me/personal-records': (route) =>
      json(route, 200, { isAllowed: true, accessReason: 'Granted', items: [] }),
  });
  await page.goto('/progress/dashboard');
  const reach = page.locator('[data-reach]');
  await expect(reach).toHaveText(
    'On Free, Progress shows your last 30 days. Everything you log is kept, and all of it shows here again on a paid plan. See Membership.',
  );
  await expect(page.getByRole('group', { name: 'Chart range' })).toHaveCount(0);
  // The note alone heads the sections it sets, after Your lifts (L101); Log weight is the weight line's.
  await expect(page.locator('[data-period] [data-reach]')).toBeVisible();
  await expect(page.locator('.toolbar')).toHaveCount(0);
  const logWeight = page
    .locator('[data-weight-line] .card-foot')
    .getByRole('button', { name: '+ Log weight' });
  await expect(logWeight).toBeVisible();

  // A focus ring at the content's edge has room inside the page's clip, in any browser: Log weight's ring
  // (3 px, 3 px out) ends inside the page's own box, which clips sideways, and inside its card.
  const room = await page.evaluate(() => {
    const clip = document.querySelector('.progress-page')!.getBoundingClientRect();
    const button = document.querySelector('.card-foot .log-button')!.getBoundingClientRect();
    const card = document.querySelector('[data-weight-line]')!.getBoundingClientRect();
    const content = document.querySelector('.house-sections')!.getBoundingClientRect();
    return {
      start: content.left - clip.left,
      end: clip.right - button.right,
      inCard: Math.min(button.left - card.left, card.right - button.right),
    };
  });
  expect(room.end, 'room for the ring beside Log weight').toBeGreaterThanOrEqual(6);
  expect(room.start, 'room for a ring at the content’s start').toBeGreaterThanOrEqual(6);
  expect(room.inCard, 'room for the ring inside the weight line').toBeGreaterThanOrEqual(6);
  await logWeight.focus();
  await expect(logWeight).toBeFocused();
  const link = reach.getByRole('link', { name: 'Membership' });
  await link.focus();
  await expect(link).toBeFocused();
  await waitForFonts(page);
  await accessible(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  expect(
    await pastTheEdge(page, '[data-reach], [data-period], [data-weight-line] .card-foot'),
  ).toEqual([]);
  await accessible(page);
});

// The trainee fix plan's CX42c: a trainee's own Progress in TB Gym's own space puts the lifts first ("Your starting line"
// while one workout lies behind them), then the period's row, "Your workouts" with a count, "Your weight line" holding
// Log weight and All weigh-ins, one card of measurements and photos and the meal plans' line; no capital labels.

/** A lift's standing record as the records list sends it (TRN-019). */
const standing = (overrides: Record<string, unknown>) => ({
  exerciseId: 'goblet',
  exerciseName: 'Goblet squat',
  kind: 'StrongestSet',
  date: '2026-09-28',
  repetitions: 10,
  load: 24,
  unit: 'Kilogram',
  estimatedMax: null,
  ruleKey: 'StrengthRecords',
  ruleVersion: 2,
  ...overrides,
});
/** After the first workout: Goblet squat 24 kg × 10 and push-ups with no weight, one workout behind the list. */
const firstLifts = [
  standing({}),
  standing({
    exerciseId: 'push-up',
    exerciseName: 'Push-up',
    kind: 'MostReps',
    repetitions: 12,
    load: null,
    unit: null,
  }),
];
/** After a second workout with a record: 26 kg × 10 the PR, and 28 kg × 4 the heaviest weight. */
const laterLifts = [
  standing({ date: '2026-09-29', load: 26 }),
  standing({ kind: 'HeaviestWeight', date: '2026-09-29', repetitions: 4, load: 28 }),
  firstLifts[1],
];
const noWeighIns = { ...progress, days: [], weeks: [] };

type Scene = 'day-one' | 'first-workout' | 'record';

/** The trainee's Progress at each step: day one on Pro (no reach), then a first workout and a record on Free. */
async function houseProgress(page: Page, scene: Scene): Promise<void> {
  const counted = scene === 'day-one' ? 0 : scene === 'first-workout' ? 1 : 2;
  const dashboardView = {
    ...freeDashboard,
    ...(scene === 'day-one' ? { reach: undefined, from: '2026-07-08', windowDayCount: 84 } : {}),
    measurements:
      scene === 'day-one' ? { measurements: [], observedDayCount: 0 } : freeDashboard.measurements,
    training: {
      ...freeDashboard.training,
      context: {
        ...freeDashboard.training.context,
        recentOwnCompletedWorkoutCount: counted,
        windowOwnCompletedWorkoutCount: counted,
      },
    },
  };
  await traineeSession(page, {
    'GET /api/progress/me/dashboard': (route) => json(route, 200, dashboardView),
    'GET /api/progress/me': (route) =>
      json(route, 200, scene === 'day-one' ? noWeighIns : { ...progress, from: '2026-07-02' }),
    'GET /api/progress/me/span': (route) =>
      json(route, 200, { firstDate: '2026-09-21', lastDate: '2026-09-28' }),
    'GET /api/training/me/personal-records': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        items: scene === 'day-one' ? [] : scene === 'first-workout' ? firstLifts : laterLifts,
        startingLineOnly: scene === 'first-workout',
      }),
  });
  await page.goto('/progress/dashboard');
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
  await expect(page.locator('[data-lifts]')).toBeVisible();
}

/** Axe, with a target the pinned dock covers at the first scroll judged where a person reaches it. */
async function axeClean(page: Page): Promise<void> {
  const result = await new AxeBuilder({ page }).analyze();
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

const HOUSE_PARTS = '[data-lifts], [data-period], [data-workouts], [data-weight-line], [data-body]';

for (const { name, width, height, dark, large } of [
  { name: '390', width: 390, height: 844, dark: false, large: false },
  { name: '360-200', width: 360, height: 800, dark: false, large: true },
  { name: '390-dark', width: 390, height: 844, dark: true, large: false },
]) {
  test(`at ${name} a trainee’s day one reads Your lifts first, then the switch, the weight line and the optional body card (CX42c)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await houseProgress(page, 'day-one');
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expect(page.locator('.progress-page h2')).toHaveText([
      'Your lifts',
      'Your weight line',
      'Measure\u00adments and photos',
    ]);
    await expect(page.locator('.eyebrow')).toHaveCount(0);
    await expect(page.locator('.footnote')).toHaveCount(0);
    await expect(page.locator('[data-lifts] .lead-line')).toHaveText(
      'After your first workout, each move’s starting line shows here.',
    );
    await expect(page.getByRole('link', { name: 'Open Training' })).toHaveAttribute(
      'href',
      '/training/program',
    );
    await expect(page.locator('[data-period]').getByRole('button')).toHaveText([
      '4 w',
      '12 w',
      'All',
    ]);
    await expect(page.locator('[data-workouts]')).toHaveCount(0);
    await expect(page.locator('[data-weigh-in-optional]')).toHaveText(
      'Weighing in is optional. Once a week, at the same time of day, is enough to draw your line.',
    );
    await expect(page.locator('[data-weight-line] app-disclosure')).toHaveCount(0);
    await expect(page.locator('[data-body] .lead-line')).toHaveText(
      'Optional. Add them only if you want to.',
    );
    await expect(page.locator('[data-body] a')).toHaveText(['Add measurements', 'Add photos']);
    await expect(page.locator('[data-meal-plans]')).toHaveText(
      'Meal plans come with Max, coached by TB Gym. Open Food',
    );
    await waitForFonts(page);
    expect(await pastTheEdge(page, HOUSE_PARTS)).toEqual([]);
    // The page's foot ends above the dock's ground, scrolled to the end (CX09).
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const [line, ground] = await page.evaluate(() => [
      document.querySelector('[data-meal-plans]')!.getBoundingClientRect().bottom,
      document.querySelector('app-client-tabs')!.getBoundingClientRect().top,
    ]);
    expect(line, 'the meal plans’ line ends above the dock').toBeLessThanOrEqual(ground + 0.5);
    await axeClean(page);
    await page.screenshot({
      path: test.info().outputPath(`cx42c-day-one-${name}.png`),
      fullPage: true,
    });
  });

  test(`at ${name} after a first workout a trainee’s lifts read Your starting line, with no mark (CX42c)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await houseProgress(page, 'first-workout');
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const lifts = page.locator('[data-lifts]');
    await expect(lifts.getByRole('heading', { level: 2 })).toHaveText('Your starting line');
    await expect(lifts.getByRole('button', { name: 'What a personal record is' })).toBeVisible();
    await expect(lifts.locator('[data-starting-lines] .record-lift')).toHaveText([
      'Goblet squat',
      'Push-up',
    ]);
    await expect(lifts.locator('[data-starting-lines] strong')).toHaveText([
      'best 24 kg × 10',
      'best 12 reps',
    ]);
    await expect(lifts.locator('[data-starting-lines] time')).toHaveText([
      'Mon 28 Sep',
      'Mon 28 Sep',
    ]);
    await expect(lifts.locator('.record-mark')).toHaveCount(0);
    await expect(lifts.locator('[data-next-time]')).toHaveText(
      'Next time, these are the numbers to beat.',
    );
    await expect(page.locator('[data-workouts] [data-own-workouts]')).toContainText(
      '1 workout finished in the last 7 days',
    );
    // Free's note heads the sections it sets, after the lifts (L101).
    await expect(page.locator('[data-period] [data-reach]')).toContainText('your last 90 days');
    await expect(page.locator('[data-half="measurements"] h3')).toHaveText('Measure\u00adments');
    await expect(page.locator('[data-half="photos"]')).toHaveText('Add photos');
    await waitForFonts(page);
    expect(await pastTheEdge(page, HOUSE_PARTS)).toEqual([]);
    await axeClean(page);
    await page.screenshot({
      path: test.info().outputPath(`cx42c-first-workout-${name}.png`),
      fullPage: true,
    });
  });

  test(`at ${name} after a record a trainee’s lifts read Your lifts with their marks (CX42c)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await houseProgress(page, 'record');
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const lifts = page.locator('[data-lifts]');
    await expect(lifts.getByRole('heading', { level: 2 })).toHaveText('Your lifts');
    await expect(lifts.locator('.record-mark')).toHaveText(['PR', 'Heaviest weight', 'Most reps']);
    await expect(lifts.locator('.record-line strong')).toHaveText([
      '26 kg × 10',
      '28 kg × 4',
      '12',
    ]);
    await expect(lifts.locator('[data-next-time]')).toHaveCount(0);
    // All weigh-ins opens at the weight line's foot, with the way to Your entries.
    await page.locator('[data-weight-line] summary').filter({ hasText: 'All weigh-ins' }).click();
    await expect(page.locator('[data-weight-line] .all-entries li')).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'Open Your entries' })).toHaveAttribute(
      'href',
      '/progress',
    );
    await waitForFonts(page);
    expect(await pastTheEdge(page, HOUSE_PARTS)).toEqual([]);
    await axeClean(page);
    await page.screenshot({
      path: test.info().outputPath(`cx42c-record-${name}.png`),
      fullPage: true,
    });
  });
}

test('by keyboard a trainee’s Progress reads in its own order: the ⓘ, Open Training, the switch, Log weight, then Add measurements and Add photos (CX42c)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await houseProgress(page, 'day-one');
  const about = page.getByRole('button', { name: 'What a personal record is' });
  await about.focus();
  await page.keyboard.press('Enter');
  await expect(about).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-lifts] #records-about')).toBeVisible();

  const reached: string[] = [];
  for (let step = 0; step < 7; step++) {
    await page.keyboard.press('Tab');
    reached.push(
      await page.evaluate(() =>
        (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      ),
    );
  }
  expect(reached).toEqual([
    'Open Training',
    '4 w',
    '12 w',
    'All',
    '+ Log weight',
    'Add measurements',
    'Add photos',
  ]);
  await page.getByRole('button', { name: '+ Log weight' }).focus();
  await expect(page.getByRole('button', { name: '+ Log weight' })).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('cx42c-keyboard-390.png') });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Log weight' })).toBeVisible();
});

// The trainee fix plan's CX42d: the trend line drawn across the days between weigh-ins, one change on the weight card,
// and "Hide my weight line" on a trainee's own Progress in TB Gym's own space (PRG-016).

/** Weigh-ins two days apart, as the testers logged them: an estimate on each weigh-in's day, nothing between. */
const twoDaysApart = {
  ...progress,
  from: '2026-07-08',
  days: ['2026-09-24', '2026-09-25', '2026-09-26', '2026-09-27', '2026-09-28'].map(
    (date, index) => {
      const value = [82.6, null, 82.1, null, 81.5][index];
      return value === null
        ? {
            date,
            observation: null,
            displayValue: null,
            trendEstimate: null,
            trendSampleCount: null,
          }
        : {
            date,
            observation: {
              ...progress.days[0].observation,
              id: `weight-${date}`,
              measurementDate: date,
              valueKilograms: value,
              enteredValue: value,
            },
            displayValue: value,
            trendEstimate: value + 0.2,
            trendSampleCount: 3 + index,
          };
    },
  ),
  weeks: [
    {
      weekStart: '2026-09-21',
      weekEndExclusive: '2026-09-28',
      meanKilograms: 82.4,
      displayMean: 82.4,
      observedDayCount: 2,
    },
  ],
  trend: { ...progress.trend, warmupDays: 90 },
};

/** A Pro trainee's own Progress with three weigh-ins; `hidden` is the account's wish as the session holds it. */
async function weightLineProgress(page: Page, hidden = false): Promise<{ saves: boolean[] }> {
  const saves: boolean[] = [];
  let hides = hidden;
  await traineeSession(
    page,
    {
      'GET /api/progress/me/dashboard': (route) =>
        json(route, 200, {
          ...freeDashboard,
          reach: undefined,
          from: '2026-07-08',
          windowDayCount: 84,
          bodyweight: {
            ...freeDashboard.bodyweight,
            weeklyChange: { ...freeDashboard.bodyweight.weeklyChange, fromDate: '2026-09-24' },
          },
        }),
      'GET /api/progress/me': (route) => json(route, 200, twoDaysApart),
      'GET /api/training/me/personal-records': (route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          items: laterLifts,
          startingLineOnly: false,
        }),
      'PUT /api/auth/me/weight-line': (route) => {
        hides = (route.request().postDataJSON() as { hidden: boolean }).hidden;
        saves.push(hides);
        return json(route, 200, {
          ...SIGNED_IN_USER,
          displayName: 'Nour Khalil',
          hidesWeightLine: hides,
        });
      },
    },
    { hidesWeightLine: hidden },
  );
  await page.goto('/progress/dashboard');
  await expect(page.getByRole('heading', { level: 2, name: 'Your weight line' })).toBeVisible();
  return { saves };
}

for (const { name, width, height, dark, large } of [
  { name: '390', width: 390, height: 844, dark: false, large: false },
  { name: '360-200', width: 360, height: 800, dark: false, large: true },
  { name: '390-dark', width: 390, height: 844, dark: true, large: false },
]) {
  test(`at ${name} three weigh-ins two days apart draw the trend line, the card shows one change, and the line hides and shows (CX42d)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    const { saves } = await weightLineProgress(page);
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const card = page.locator('[data-weight-line]');
    // The line joins the three estimates across the days between them, with a drawn length, and is named.
    const line = card.locator('app-trend-chart path.trend-line');
    await expect(line).toHaveAttribute('d', /^M[^M]+$/);
    expect(await line.evaluate((path: SVGPathElement) => path.getTotalLength())).toBeGreaterThan(
      100,
    );
    await expect(card.locator('.legend')).toContainText('Trend estimate');
    // One change: the weekly means' beside the figure, and none between the readings.
    await expect(card.locator('.weight-figure .delta')).toHaveText('↓ 0.9 kg since 24 Sep');
    await expect(card.locator('.readings .change')).toHaveCount(0);
    await expect(card.locator('.readings .reading-value')).toHaveText(['82.6 kg', '81.5 kg']);
    await expect(card.locator('.card-foot').getByRole('button')).toHaveText([
      '+ Log weight',
      'Hide my weight line',
    ]);
    await waitForFonts(page);
    expect(await pastTheEdge(page, HOUSE_PARTS)).toEqual([]);
    await axeClean(page);
    await card.screenshot({ path: test.info().outputPath(`cx42d-line-${name}.png`) });

    await card.getByRole('button', { name: 'Hide my weight line' }).click();
    await expect(card.locator('[data-weight-hidden]')).toHaveText('Your weight line is hidden.');
    expect(saves).toEqual([true]);
    for (const part of ['[data-figure]', '.context', 'app-trend-chart', '.date-span', 'summary']) {
      await expect(card.locator(part), part).toHaveCount(0);
    }
    await expect(card).not.toContainText('81.5');
    await expect(card.locator('.card-foot').getByRole('button')).toHaveText([
      '+ Log weight',
      'Show my weight line',
    ]);
    // The heading takes focus, since the button pressed is gone; the switch still sets the other sections.
    await expect(card.getByRole('heading', { name: 'Your weight line' })).toBeFocused();
    await expect(page.locator('[data-period]').getByRole('button')).toHaveText([
      '4 w',
      '12 w',
      'All',
    ]);
    expect(await pastTheEdge(page, HOUSE_PARTS)).toEqual([]);
    await axeClean(page);
    await card.screenshot({ path: test.info().outputPath(`cx42d-hidden-${name}.png`) });

    await card.getByRole('button', { name: 'Show my weight line' }).click();
    await expect(card.locator('.weight-figure [data-figure]')).toHaveText('81.5');
    await expect(card.locator('app-trend-chart path.trend-line')).toHaveAttribute('d', /^M/);
    expect(saves).toEqual([true, false]);
    await expect(card.getByRole('heading', { name: 'Your weight line' })).toBeFocused();
  });
}

test('an account that hid its weight line opens Progress with it hidden, and by keyboard shows and hides it again (CX42d)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { saves } = await weightLineProgress(page, true);
  const card = page.locator('[data-weight-line]');
  await expect(card.locator('[data-weight-hidden]')).toHaveText('Your weight line is hidden.');
  await expect(card.locator('[data-figure]')).toHaveCount(0);
  await expect(card.locator('app-trend-chart')).toHaveCount(0);

  const logWeight = card.getByRole('button', { name: '+ Log weight' });
  await logWeight.focus();
  await page.keyboard.press('Tab');
  await expect(card.getByRole('button', { name: 'Show my weight line' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card.locator('.weight-figure [data-figure]')).toHaveText('81.5');
  await expect(card.getByRole('heading', { name: 'Your weight line' })).toBeFocused();

  // From the heading, through the chart's slider and Chart values, to the card's foot: Log weight, then Hide.
  const reached: string[] = [];
  for (let step = 0; step < 5; step++) {
    await page.keyboard.press('Tab');
    reached.push(
      await page.evaluate(() =>
        (document.activeElement?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      ),
    );
  }
  expect(reached[reached.indexOf('+ Log weight') + 1]).toBe('Hide my weight line');
  await card.getByRole('button', { name: 'Hide my weight line' }).focus();
  await page.screenshot({ path: test.info().outputPath('cx42d-keyboard-390.png') });
  await page.keyboard.press('Enter');
  await expect(card.locator('[data-weight-hidden]')).toBeVisible();
  expect(saves).toEqual([false, true]);
});

// The trainee fix plan's CX37b (STR-028, L379-L382): a lift's own page under Progress, opened from Progress's
// lifts, with its records, its line and its workouts newest first, each its workout's page; on Free, no estimate.

/** Goblet squat in two workouts on Free: 22 and 24 kg on Mon 28 Sep, then 26 kg × 10 and 28 kg × 4. */
const gobletSets = [
  liftSet({ workoutExecutionId: 'w-g2', date: '2026-09-29', load: '26.000', repetitions: 10 }),
  liftSet({ workoutExecutionId: 'w-g2', date: '2026-09-29', load: '28.000', repetitions: 4 }),
  liftSet({ workoutExecutionId: 'w-g1', date: '2026-09-28', load: '22.000', repetitions: 10 }),
  liftSet({ workoutExecutionId: 'w-g1', date: '2026-09-28', load: '24.000', repetitions: 10 }),
].map((set) => ({ ...set, prescribedExerciseId: 'goblet', actualExerciseId: 'goblet' }));

/** The newest of those workouts on its own page: the two goblet sets, nothing left to log. */
const gobletWorkout = {
  isAllowed: true,
  accessReason: 'Granted',
  program: null,
  own: {
    workoutExecutionId: 'w-g2',
    name: 'Workout',
    date: '2026-09-29',
    status: 'Completed',
    startedAtUtc: '2026-09-29T17:30:00Z',
    completedAtUtc: '2026-09-29T18:10:00Z',
    version: 4,
    exercises: [
      {
        performanceId: 'perf-goblet',
        exerciseId: 'goblet',
        exerciseName: 'Goblet squat',
        position: 1,
        mediaAssetIds: [],
        previousPerformance: null,
        sets: [
          [26, 10],
          [28, 4],
        ].map(([load, reps], index) => ({
          performanceId: `goblet-set-${index + 1}`,
          position: index + 1,
          actualRepetitions: reps,
          actualLoad: load,
          actualLoadUnit: 'Kilogram',
          actualRpe: null,
          actualRir: null,
          isCompleted: true,
          clientNote: null,
          isCorrected: false,
        })),
      },
    ],
    notes: [],
  },
  programName: null,
  startedOn: '2026-09-29',
  plannedOn: null,
  summary: {
    durationSeconds: 2400,
    completedSetCount: 2,
    totalSetCount: 2,
    volume: [],
    personalRecords: [],
    startingLines: [],
    finishedProgram: null,
  },
  actions: {
    canLog: false,
    canFinish: false,
    canDiscard: false,
    canRemove: false,
    canCorrect: false,
  },
  nextNotesSkip: null,
};

test('a trainee opens a lift from Progress, reads its records, line and workouts, opens a workout and comes back; Show all lifts reads the rest (CX37b)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bench = standing({
    exerciseId: 'bench',
    exerciseName: 'Bench press',
    load: 60,
    repetitions: 5,
  });
  const recordReads: string[] = [];
  await traineeSession(page, {
    'GET /api/progress/me/dashboard': (route) => json(route, 200, freeDashboard),
    'GET /api/progress/me': (route) => json(route, 200, { ...progress, from: '2026-07-02' }),
    'GET /api/progress/me/span': (route) =>
      json(route, 200, { firstDate: '2026-09-21', lastDate: '2026-09-28' }),
    'GET /api/training/me/personal-records': (route) => {
      const all = new URL(route.request().url()).searchParams.get('all') === 'true';
      recordReads.push(all ? 'all' : 'some');
      return json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        items: all ? [...laterLifts, bench] : laterLifts,
        startingLineOnly: false,
        moreExercises: all ? 0 : 1,
      });
    },
    'GET /api/training/me/exercises/goblet/history': (route) =>
      json(
        route,
        200,
        liftHistory(gobletSets, {
          exerciseId: 'goblet',
          exerciseName: 'Goblet squat',
          records: laterLifts
            .filter((record) => record.exerciseId === 'goblet')
            .map((record) => ({ ...record, load: String(record.load) })),
        }),
      ),
    'GET /api/training/me/workouts/w-g2': (route) => json(route, 200, gobletWorkout),
    'GET /api/training/me/program': (route) => json(route, 200, programView({ program: null })),
  });
  await page.goto('/progress/dashboard');
  const lifts = page.locator('[data-lifts]');
  await expect(lifts.getByRole('link')).toHaveText(['Goblet squat', 'Push-up']);

  // Show all 3 lifts reads every lift once (L382) and takes the person to the first one it added.
  await lifts.getByRole('button', { name: 'Show all 3 lifts' }).click();
  await expect(lifts.getByRole('link')).toHaveText(['Goblet squat', 'Push-up', 'Bench press']);
  await expect(lifts.getByRole('link', { name: 'Bench press' })).toBeFocused();
  await expect(lifts.getByRole('button', { name: /^Show all/ })).toHaveCount(0);
  expect(recordReads).toEqual(['some', 'all']);

  await lifts.getByRole('link', { name: 'Goblet squat' }).click();
  await expect(page).toHaveURL('/progress/lifts/goblet');
  await expect(page.getByRole('heading', { level: 1, name: 'Goblet squat' })).toBeVisible();
  await expect(page.locator('[data-back]')).toHaveText('Progress');
  await expect(page.locator('[data-about]')).toHaveAttribute('href', '/training/pool/goblet');
  await expect(page.locator('.lift-page h2')).toHaveText([
    'Your records',
    'Heaviest weight',
    'Your workouts',
  ]);
  await expect(page.locator('[data-lift-records] li')).toHaveCount(2);
  await expect(page.locator('[data-lift-records]')).not.toContainText(/e1RM|Estimated/);
  const line = page.locator('[data-lift-line]');
  await expect(line.locator('[data-span]')).toHaveText(
    'Your last 2 workouts · Mon 28 Sep to Tue 29 Sep',
  );
  await expect(line.locator('app-sparkline')).toContainText(
    'Heaviest weight in your last 2 workouts, from 24 kg to 28 kg.',
  );
  const rows = page.locator('[data-workout]');
  await expect(rows).toHaveText([
    /^Tue 29 Sep\s*,?\s*26 kg × 10\s*·?\s*,?\s*28 kg × 4$/,
    /^Mon 28 Sep\s*,?\s*22 kg × 10\s*·?\s*,?\s*24 kg × 10$/,
  ]);
  await expect(page.locator('[data-more]')).toHaveCount(0);
  await waitForFonts(page);
  expect(await pastTheEdge(page, '.lift-page section, .lift-page .row')).toEqual([]);
  await axeClean(page);
  await page.screenshot({ path: test.info().outputPath('cx37b-lift-390.png'), fullPage: true });

  // A row is its workout's page (L381); Back comes to the lift again.
  await rows.first().click();
  await expect(page).toHaveURL('/training/workouts/w-g2');
  await expect(page.getByText('Goblet squat').first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/progress/lifts/goblet');
  await expect(page.locator('[data-workout]')).toHaveCount(2);
});

const workoutSet = (position: number, id: string) => ({
  prescriptionId: `prescription-${id}`,
  performanceId: `set-${id}`,
  position,
  setType: 'Normal',
  prescribedRepetitionsMinimum: 5,
  prescribedRepetitionsMaximum: 5,
  prescribedLoad: 100,
  prescribedLoadUnit: 'Kilogram',
  prescribedTargetRpe: 8,
  prescribedTargetRir: null,
  restSeconds: 60,
  tempo: null,
  coachNotes: null,
  actualRepetitions: null,
  actualLoad: null,
  actualLoadUnit: null,
  actualRpe: null,
  actualRir: null,
  isCompleted: false,
  clientNote: null,
});
const workoutExercise = (name: string, id: string) => ({
  prescriptionId: `exercise-prescription-${id}`,
  performanceId: `exercise-performance-${id}`,
  prescribedExerciseId: id,
  prescribedExerciseName: name,
  actualExerciseId: id,
  actualExerciseName: name,
  wasSubstituted: false,
  modificationPolicy: 'Locked',
  alternatives: [],
  coachNotes: 'Use a steady pace.',
  mediaAssetIds: [],
  // Last time differs from today's target, so the row shows which one it starts from (TRN-029).
  previousPerformance: {
    date: '2026-09-23',
    bestLoad: 95,
    unit: 'Kilogram',
    repetitions: 6,
    rpe: 8,
    sets: [{ position: 1, repetitions: 6, load: 95, loadUnit: 'Kilogram', rpe: 8 }],
  },
  sets: [workoutSet(1, id)],
});
const workout = {
  sessionId: 'session-1',
  mesocycleId: 'mesocycle-1',
  workoutExecutionId: 'workout-1',
  name: 'Full Body Strength',
  coachNotes: 'Move well.',
  status: 'InProgress',
  startedAtUtc: '2026-09-30T08:00:00Z',
  executionVersion: 1,
  exercises: [workoutExercise('Back squat', 'squat'), workoutExercise('Row', 'row')],
  notes: [],
};
// Notes plan N6a: a last time + step set (TRN-032), 10 reps at 7 kg to start and 2 kg a step, done
// at 5 kg × 12 last time. A workout of its own, so the r22 test keeps its fixture and its pictures.
const stepWorkout = {
  ...workout,
  sessionId: 'session-2',
  workoutExecutionId: 'workout-2',
  name: 'Upper Accessories',
  exercises: [
    {
      ...workoutExercise('Lateral raise', 'raise'),
      previousPerformance: {
        date: '2026-09-23',
        bestLoad: 5,
        unit: 'Kilogram',
        repetitions: 12,
        rpe: null,
        sets: [{ position: 1, repetitions: 12, load: 5, loadUnit: 'Kilogram', rpe: null }],
      },
      sets: [
        {
          ...workoutSet(1, 'raise'),
          prescribedRepetitionsMinimum: 10,
          prescribedRepetitionsMaximum: 10,
          prescribedLoad: 7,
          loadStrategy: 'LastTimeStep',
          loadStep: 2,
          prescribedTargetRpe: null,
        },
      ],
    },
  ],
};
const nothingUnfinished = {
  isAllowed: true,
  accessReason: 'Granted',
  localDate: '2026-09-30',
  timeZoneId: 'Asia/Beirut',
  hasAssignedProgram: true,
  hasVisibleSessions: true,
  searchThrough: '2026-12-29',
  nextSession: null,
  unfinishedWorkouts: [],
  nextSkip: null,
  todayCoverage: null,
};

/**
 * Notes plan N9b4: an exercise's uploaded video plays like a GIF, muted, looping and inline, where a
 * client trains. Nothing is committed (the repo is public): each worker records its own one-second
 * WebM before the checks that need it, and they serve it from the grant's own address.
 */
let clip: Buffer;
/** The coach gave Maya's back squat an uploaded clip; the r22 pictures keep `workout` as it was. */
const SQUAT_CLIP = 'clip-squat';
const clipWorkout = {
  ...workout,
  exercises: [{ ...workoutExercise('Back squat', 'squat'), mediaAssetIds: [SQUAT_CLIP] }],
};

/**
 * The shown exercise's clip, right under its name: a workout names its demos by id alone. The name and the clip sit
 * in the exercise's first group (CX45a), no longer straight under the section.
 */
function exerciseClip(page: Page): Locator {
  return page.locator(
    'section.workout-exercise header.exercise-heading + app-demo-clip.exercise-clip',
  );
}

/** A video that waits for its own play: it loads its first data, and never starts by itself. */
async function expectWaitsForPlay(video: Locator): Promise<void> {
  await expect(video).toHaveJSProperty('autoplay', false);
  await expect
    .poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState))
    .toBeGreaterThanOrEqual(1);
  await expect(video).toHaveJSProperty('paused', true);
  expect((await clipState(video)).played, 'it has not played by itself').toBe(0);
}

/**
 * Maya's player on the workout with the clip, motion as the test set it. Records each batch grant's
 * ids, the antiforgery reads and media requests in the order the page made them, and how many of those
 * came before the player read its workout (`settled`): the session's own token read at start-up is
 * among them, and the clip, drawn from that read's answer, asks for nothing before it.
 */
async function openClipWorkout(
  page: Page,
): Promise<{ batches: BatchAsks; reads: string[]; settled: number }> {
  const batches: BatchAsks = [];
  const reads: string[] = [];
  let settled = -1;
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/csrf' || path.startsWith('/api/media/')) {
      reads.push(`${request.method()} ${path}`);
    } else if (path === '/api/training/me/today' && settled < 0) {
      settled = reads.length;
    }
  });
  await session(page, {
    'GET /api/training/me/today': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-09-30',
        workouts: [clipWorkout],
      }),
    'GET /api/training/me/upcoming': (route) => json(route, 200, nothingUnfinished),
    // The batch grant for the clip, its bytes, and its own grant for Watch demo 1.
    ...demoHandlers(clip, [clipGrant(SQUAT_CLIP)], batches),
  });
  await page.clock.install({ time: new Date('2026-09-30T08:30:00Z') });
  await page.goto('/training/today');
  await expect(page.getByRole('heading', { level: 2, name: 'Back squat' })).toBeVisible();
  expect(settled, 'the player read its workout').toBeGreaterThanOrEqual(0);
  return { batches, reads, settled };
}

/**
 * Whether every batch grant came after an antiforgery read of the page's own, made once the player had
 * read its workout: the session's start-up read alone never counts (a grant sent with a stale token is
 * the 400 a write meets right after signing in).
 */
function freshTokenBeforeEachBatch(reads: readonly string[], settled: number): boolean {
  const batches = reads.flatMap((read, index) =>
    read === 'POST /api/media/access' ? [index] : [],
  );
  return (
    batches.length > 0 &&
    batches.every((batch) => reads.slice(settled, batch).includes('GET /api/auth/csrf'))
  );
}

test.describe('Workout player', () => {
  // Fast-forwarding the page clock through a rest skips a minute in which the realtime hub sends
  // nothing, so SignalR logs its server timeout and reconnects, as it does after a phone was locked.
  test.use({
    allowedConsoleErrors: {
      patterns: [/Server timeout elapsed without receiving a message from the server/],
    },
  });

  for (const width of [390, 1440]) {
    test(`Workout player at ${width}px logs a PR and finishes`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      let squatPuts = 0;
      await session(page, {
        'GET /api/training/me/today': (route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-09-30',
            workouts: [workout],
          }),
        'GET /api/training/me/upcoming': (route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-09-30',
            timeZoneId: 'Asia/Beirut',
            hasAssignedProgram: true,
            hasVisibleSessions: true,
            searchThrough: '2026-12-29',
            nextSession: null,
            unfinishedWorkouts: [],
            nextSkip: null,
            todayCoverage: null,
          }),
        'PUT /api/training/me/workouts/workout-1/sets/set-squat': (route) => {
          squatPuts += 1;
          return json(route, 200, {
            workoutExecutionId: 'workout-1',
            executionVersion: 2,
            setPerformanceId: 'set-squat',
            actualRepetitions: 5,
            actualLoad: 105,
            actualLoadUnit: 'Kilogram',
            actualRpe: null,
            actualRir: null,
            isCompleted: true,
            clientNote: null,
            isPersonalRecord: true,
            personalRecordRuleKey: 'StrengthRecords',
            personalRecordRuleVersion: 2,
            recordKind: 'StrongestSet',
            estimatedMax: 122.5,
          });
        },
        'POST /api/training/me/workouts/workout-1/complete': (route) =>
          json(route, 200, {
            id: 'workout-1',
            status: 'Completed',
            version: 3,
            finishSummary: {
              durationSeconds: 1800,
              completedSetCount: 1,
              totalSetCount: 2,
              volume: [{ unit: 'Kilogram', loadTimesRepetitions: 525 }],
              personalRecords: [
                {
                  setPerformanceId: 'set-squat',
                  exerciseName: 'Back squat',
                  kind: 'StrongestSet',
                  load: 105,
                  unit: 'Kilogram',
                  repetitions: 5,
                  estimatedMax: 122.5,
                  ruleKey: 'StrengthRecords',
                  ruleVersion: 2,
                },
              ],
              startingLines: [],
            },
          }),
      });
      // The clock runs as usual until the rest below is fast-forwarded.
      await page.clock.install({ time: new Date('2026-09-30T08:30:00Z') });
      await page.goto('/training/today');
      await expect(page.getByRole('heading', { name: 'Back squat' })).toBeVisible();
      await expect(page.locator('.previous-performance')).toContainText('95 kg × 6');
      // The row starts at the coach's 100 kg × 5, not last time's 95 × 6.
      await expect(page.getByRole('spinbutton', { name: 'Actual load', exact: true })).toHaveValue(
        '100',
      );
      await expect(
        page.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }),
      ).toHaveValue('5');
      await expect(page.getByRole('radio', { name: 'kg' })).toBeChecked();
      // The barbell (motion plan W11): Plates reads the row's 100 kg as 20 and 20 a side, and its
      // steppers move the sheet's own weight, never the set's.
      await page.getByRole('button', { name: 'Plates' }).click();
      const plates = page.getByRole('dialog', { name: 'Plates' });
      // The words once, visibly; the live region repeats them for a screen reader.
      const perSide = plates.locator('.per-side');
      await expect(perSide).toHaveText('Per side: 20, 20');
      await expect(plates.locator('.bar-line span')).toHaveText('20 kg bar');
      await plates.getByRole('button', { name: 'More weight' }).click();
      await expect(perSide).toHaveText('Per side: 20, 20, 1.25');
      await plates.getByRole('button', { name: 'Use 15 kg bar' }).click();
      await expect(perSide).toHaveText('Per side: 20, 20, 2.5, 1.25');
      await accessible(page);
      await plates.getByRole('button', { name: 'Close' }).click();
      await expect(plates).toHaveCount(0);
      await expect(page.getByRole('spinbutton', { name: 'Actual load', exact: true })).toHaveValue(
        '100',
      );
      // The player fills the screen: no tab bar over Finish workout.
      await expect(page.getByRole('navigation', { name: 'Client navigation' })).toHaveCount(0);
      await waitForFonts(page);
      await accessible(page);
      await docsPicture(page, `r22-workout-${width}.png`, { fullPage: true });
      // The set's More options row is the kit's fold: on the light card it reads in the card's ink
      // and rings in the brand, not in the player's dark tokens.
      await page.getByRole('button', { name: 'Log set' }).focus();
      // The target weight's tap (W11) is the next stop, then the fold.
      await page.keyboard.press('Tab');
      await expect(page.locator('.target-weight').first()).toBeFocused();
      await page.keyboard.press('Tab');
      const moreOptions = page.locator('.set-note summary');
      await expect(moreOptions).toBeFocused();
      await expect(moreOptions).toHaveCSS('color', 'rgb(20, 41, 30)');
      await expect(moreOptions).toHaveCSS('outline-color', 'rgb(21, 61, 51)');
      // A focused box rings inside its own edge, never over its caption or the − and + beside it (CX45a).
      await ringsInside(page, 'Actual load');
      await ringsInside(page, 'Actual repetitions');
      const load = page.getByRole('spinbutton', { name: 'Actual load', exact: true });
      await load.fill('105');
      if (width === 1440) {
        // By keyboard alone, Enter in the box logs the set as ✓ does (CX45a); Shift+Enter sends nothing.
        await load.press('Shift+Enter');
        await expect(load).toBeFocused();
        await load.press('Enter');
      } else {
        await page.getByRole('button', { name: 'Log set' }).click();
      }
      await expect(page.getByText('PR', { exact: true })).toBeVisible();
      // The record's sentence names its kind and the set (T12b), heard and not drawn over the header (CX45a); the
      // estimate is never said in the player.
      await statusLineCovers(page, 'New PR: 105 kg × 5', '.player-top .eyebrow, .player-top h1');
      await expect(page.locator('.logged-set')).toHaveText('105 kg × 5');
      expect(squatPuts).toBe(1);
      if (width === 1440)
        await expect(page.getByRole('button', { name: 'Edit set' })).toBeFocused();
      await expect(page.getByRole('timer')).toBeVisible();
      await page.clock.fastForward(61_000);
      await expect(page.getByText('Rest is over', { exact: true })).toBeVisible();
      await accessible(page);
      await page.getByRole('button', { name: 'Dismiss' }).click();
      // One accent ends the exercise (trainee fix plan T5a, V5): while a next exercise waits, Finish is
      // grey before Next; on the last, Finish is the accent.
      const finish = page.getByRole('button', { name: 'Finish workout' });
      const actions = page.locator('.player-actions button');
      await expect(actions).toHaveText(['Finish workout', /Next exercise/]);
      await expect(finish).toHaveClass(/finish-quiet/);
      await page.getByRole('button', { name: /Next exercise/ }).click();
      await expect(page.getByRole('heading', { name: 'Row' })).toBeVisible();
      await expect(actions).toHaveText(['Previous exercise', 'Finish workout']);
      await expect(finish).not.toHaveClass(/finish-quiet/);
      await finish.click();
      await page.getByRole('button', { name: 'Confirm finish' }).click();
      await expect(page.getByRole('heading', { name: /Workout done/ })).toBeVisible();
      await expect(page.getByText('525')).toBeVisible();
      // A program's summary keeps its eyebrow, its name and "n / m" (T5a changed only one's own).
      const summary = page.getByRole('region', { name: 'Workout summary' });
      await expect(summary.locator(':scope > p')).toHaveText([
        'SESSION COMPLETE',
        'Full Body Strength',
      ]);
      await expect(summary.locator('[data-stat="sets"] strong')).toHaveText('1 / 2');
      // One line a kind a lift (T12b), counted as the number shows, its word agreeing with it (CX04).
      await expect(summary.locator('[data-stat="records"] strong')).toHaveText('1');
      await expect(summary.locator('[data-stat="records"]')).toHaveText(/^1\s*record$/);
      // Nothing started here: Back squat was logged before.
      await expect(summary.getByRole('heading', { name: 'Your starting line' })).toHaveCount(0);
      await expect(summary.locator('.pr-list .pr-mark')).toHaveText(['PR']);
      await expect(summary.locator('.pr-list .pr-figures')).toHaveText(['105 kg × 5']);
      await waitForFonts(page);
      await accessible(page);
      await docsPicture(page, `r22-workout-finish-${width}.png`, { fullPage: true });
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await accessible(page);
    });
  }

  // Trainee fix plan CX34b1 (TRN-059): a ✓ that meets no signal is drawn logged with "Waiting for a signal." and a
  // line under the workout's heading; Finish says it waits for it; the signal back, it is sent by itself under the same
  // key, saved once, with one polite line. By keyboard, at 390 px, at 360 px with 200% text and dark.
  test.describe('a set with no signal (CX34b1)', () => {
    // The browser logs each refused send itself; anything else still fails through the guard.
    test.use({
      allowedConsoleErrors: { patterns: [/ERR_INTERNET_DISCONNECTED .*\/sets\/set-squat$/] },
    });
    for (const { name, width, height, dark, large } of [
      { name: '390', width: 390, height: 844, dark: false, large: false },
      { name: '360-200', width: 360, height: 800, dark: false, large: true },
      { name: '390-dark', width: 390, height: 844, dark: true, large: false },
    ]) {
      test(`at ${name} a set with no signal waits on the phone, Finish waits for it, and it is saved once the signal is back`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        if (dark) await page.emulateMedia({ colorScheme: 'dark' });
        let signal = false;
        const keys: string[] = [];
        let saved = 0;
        await session(page, {
          'GET /api/training/me/today': (route) =>
            json(route, 200, {
              isAllowed: true,
              accessReason: 'Granted',
              localDate: '2026-09-30',
              workouts: [workout],
            }),
          'GET /api/training/me/upcoming': (route) => json(route, 200, nothingUnfinished),
          // Before a write sent with no answer goes again, the workout is read by its address.
          'GET /api/training/me/workouts/workout-1': (route) =>
            json(route, 200, {
              isAllowed: true,
              accessReason: 'Granted',
              program: workout,
              own: null,
              programName: 'Strength block',
              startedOn: '2026-09-30',
              plannedOn: '2026-09-30',
              summary: null,
              actions: {
                canLog: true,
                canFinish: true,
                canDiscard: false,
                canRemove: false,
                canCorrect: false,
              },
              nextNotesSkip: null,
            }),
          'PUT /api/training/me/workouts/workout-1/sets/set-squat': (route) => {
            keys.push(
              (route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey,
            );
            if (!signal) return route.abort('internetdisconnected');
            saved += 1;
            return json(route, 200, {
              workoutExecutionId: 'workout-1',
              executionVersion: 2,
              setPerformanceId: 'set-squat',
              actualRepetitions: 5,
              actualLoad: 100,
              actualLoadUnit: 'Kilogram',
              actualRpe: 8,
              actualRir: null,
              isCompleted: true,
              clientNote: null,
              isPersonalRecord: false,
            });
          },
        });
        await page.goto('/training/today');
        await expect(page.getByRole('heading', { name: 'Back squat' })).toBeVisible();
        if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        const card = page.locator('.set-card').first();
        const log = page.getByRole('button', { name: 'Log set' });
        await log.focus();
        await page.keyboard.press('Enter');

        await expect(card.locator('[data-set-waiting]')).toHaveText(
          'Waiting for a signal. It’s sent by itself.',
        );
        await expect(page.locator('[data-waiting-line]')).toHaveText(
          '1 set is waiting for a signal. It’s sent by itself.',
        );
        await expect(card.locator('.logged-set')).toHaveText('100 kg × 5');
        await expect(page.getByText('Tap the tick')).toHaveCount(0);
        await expect(page.locator('#training-error-summary')).toHaveText('');
        await accessible(page);

        await page.getByRole('button', { name: 'Finish workout' }).click();
        await expect(page.locator('#training-error-summary')).toHaveText(
          'A set is still waiting for a signal. Finish once it’s saved.',
        );
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.screenshot({ path: test.info().outputPath(`cx34b1-waiting-${name}.png`) });

        signal = true;
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
        await expect(card.locator('[data-set-waiting]')).toHaveCount(0);
        await expect(card.locator('.logged-set')).toHaveText('100 kg × 5');
        expect(saved).toBe(1);
        // Every attempt carried the ✓'s one key, so TB Gym writes it once.
        expect(new Set(keys).size).toBe(1);
        expect(keys.length).toBeGreaterThanOrEqual(3);
        await accessible(page);
      });
    }
  });

  // Notes plan N6a, TRN-029 v2: a last time + step set counts only with the reps the client did, so
  // its reps box starts empty and ✓ asks for them before anything is sent (decision 22).
  test('A last time + step set at 390px asks for the reps before it logs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const puts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT') puts.push(new URL(request.url()).pathname);
    });
    await session(page, {
      'GET /api/training/me/today': (route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          workouts: [stepWorkout],
        }),
      'GET /api/training/me/upcoming': (route) => json(route, 200, nothingUnfinished),
      'PUT /api/training/me/workouts/workout-2/sets/set-raise': (route) =>
        json(route, 200, {
          workoutExecutionId: 'workout-2',
          executionVersion: 2,
          setPerformanceId: 'set-raise',
          actualRepetitions: 10,
          actualLoad: 7,
          actualLoadUnit: 'Kilogram',
          actualRpe: null,
          actualRir: null,
          isCompleted: true,
          clientNote: null,
          isPersonalRecord: false,
          personalRecordRuleKey: null,
          personalRecordRuleVersion: null,
          recordKind: null,
          estimatedMax: null,
        }),
    });
    await page.clock.install({ time: new Date('2026-09-30T08:20:00Z') });
    await page.goto('/training/today');
    await expect(page.getByRole('heading', { name: 'Lateral raise' })).toBeVisible();
    const reps = page.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
    // Neither the coach's 10 nor last time's 12; the weight starts at the coach's 7 kg.
    await expect(reps).toHaveValue('');
    await expect(page.getByRole('spinbutton', { name: 'Actual load', exact: true })).toHaveValue(
      '7',
    );
    await expect(page.locator('.set-previous')).toHaveText('Last time 5 kg × 12');
    // The Target line stays the client's; the step is the coach's (decision 21).
    const target = page.locator('.prescription');
    await expect(target).toContainText('Target: 10 reps · 7 kg');
    await expect(target).not.toContainText(/last time|\+/i);

    await page.getByRole('button', { name: 'Log set' }).click();
    const summary = page.locator('#training-error-summary');
    await expect(summary).toHaveText('Type your reps first.');
    await expect(summary).toBeFocused();
    await expect(page.locator('.set-card .player-error')).toHaveText('Type your reps first.');
    await expect(reps).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('timer')).toHaveCount(0);
    expect(puts).toEqual([]);
    await waitForFonts(page);
    await accessible(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await accessible(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = ''));

    await reps.fill('10');
    await expect(reps).not.toHaveAttribute('aria-invalid');
    const sent = page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().endsWith('/sets/set-raise'),
    );
    await page.getByRole('button', { name: 'Log set' }).click();
    expect((await sent).postDataJSON()).toMatchObject({
      repetitions: 10,
      load: 7,
      loadUnit: 'Kilogram',
      isCompleted: true,
      version: 1,
    });
    // Heard, not drawn (CX45a): the line holds the words, in the flow, over nothing of the header.
    await statusLineCovers(page, 'Set saved.', '.player-top .eyebrow, .player-top h1');
    await expect(summary).toHaveText('');
    await expect(page.locator('.logged-set')).toHaveText('7 kg × 10');
    await expect(page.getByRole('timer')).toBeVisible();
    expect(puts).toEqual(['/api/training/me/workouts/workout-2/sets/set-raise']);
    await accessible(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await accessible(page);
  });

  // Notes plan N6c, STR-020: the coach applied 2 kg on the raise after every set of 12 was done, so the workout
  // says why under Last time; the Target line stays the client's own.
  for (const width of [390, 1440]) {
    test(`A weight the coach applied says why at ${width}px (N6c)`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const applied = {
        ...stepWorkout,
        exercises: [
          {
            ...stepWorkout.exercises[0],
            weightNote: {
              move: 'StepUp',
              increases: [2],
              unit: 'Kilogram',
              lastTimeDay: '2026-09-23',
              workingSets: 1,
              repetitionsAsked: 12,
              reason: null,
              exertionDisplay: 'Rpe',
            },
          },
        ],
      };
      await session(page, {
        'GET /api/training/me/today': (route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-09-30',
            workouts: [applied],
          }),
        'GET /api/training/me/upcoming': (route) => json(route, 200, nothingUnfinished),
      });
      await page.clock.install({ time: new Date('2026-09-30T08:20:00Z') });
      await page.goto('/training/today');
      await expect(page.getByRole('heading', { name: 'Lateral raise' })).toBeVisible();
      const note = page.locator('.weight-note');
      await expect(note).toHaveText('Up 2 kg · 1 × 12 done on Wed 23 Sep');
      await expect(note.locator('strong')).toHaveText('Up 2 kg');
      await expect(page.locator('.prescription')).not.toContainText(/Up 2|last time|\+/i);
      await waitForFonts(page);
      await accessible(page);
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await accessible(page);
    });
  }

  // Notes plan N9b4, C20's fourth slice: the demo the coach uploaded plays like a GIF under the
  // exercise's name, muted, looping and inline, with a pause of its own (WCAG 2.2.2); Watch demo
  // still opens it bigger, with the browser's controls.
  test.describe('with a clip the coach uploaded (N9b4)', () => {
    test.beforeAll(async ({ browser }) => {
      clip ??= await recordClip(browser);
    });

    for (const width of [390, 1440]) {
      test(`at ${width}px the clip loops under the exercise’s name, muted, and its own button pauses it`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        // Motion allowed, as on most phones: the clips read it once, as the page starts.
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const { batches, reads, settled } = await openClipWorkout(page);

        const shown = exerciseClip(page);
        const video = shown.locator('video');
        await expect(shown).toHaveAttribute('data-clip-state', 'ready');
        await expect(video).toHaveAttribute('src', `/api/media/${SQUAT_CLIP}/content`);
        await expect(video).toHaveAttribute('aria-label', 'How to do Back squat');
        await expectClipProperties(video);
        await expectPlaying(video);
        await expectLoops(video);
        // One batch grant for it, right after an antiforgery read of its own (made once the player had
        // read its workout, never the session's start-up read), then its bytes; nothing else.
        expect(batches).toEqual([[SQUAT_CLIP]]);
        expect(freshTokenBeforeEachBatch(reads, settled), reads.join(', ')).toBe(true);
        const batch = reads.indexOf('POST /api/media/access');
        expect(reads[batch - 1], reads.join(', ')).toBe('GET /api/auth/csrf');
        expect(reads.slice(batch + 1)).not.toEqual([]);
        expect(new Set(reads.slice(batch + 1))).toEqual(
          new Set([`GET /api/media/${SQUAT_CLIP}/content`]),
        );
        await waitForFonts(page);
        await accessible(page);

        // Watch demo 1 still opens it bigger, muted and looping too, with the browser's controls for
        // the sound and the whole screen; it starts by itself while the clips play.
        await page.getByRole('button', { name: 'Watch demo 1' }).click();
        const overlay = page.getByRole('dialog', { name: 'Exercise demo' });
        const bigger = overlay.locator('video');
        await expect(bigger).toHaveAttribute('src', `/api/media/${SQUAT_CLIP}/content`);
        await expectClipProperties(bigger, { controls: true });
        await expect(bigger).toHaveJSProperty('autoplay', true);
        await expectPlaying(bigger);
        expect(reads).toContain(`POST /api/media/${SQUAT_CLIP}/access`);
        await overlay.getByRole('button', { name: 'Close media' }).click();
        await expect(overlay).toHaveCount(0);

        // The clip's own button pauses it and says what it does next; the bigger view then waits too.
        const toggle = shown.locator('[data-clip-toggle]');
        await expect(toggle).toHaveAccessibleName('Pause the demo');
        await toggle.click();
        await expect(video).toHaveJSProperty('paused', true);
        await expect(toggle).toHaveAccessibleName('Play the demo');
        await expect(toggle).toBeFocused();
        await page.getByRole('button', { name: 'Watch demo 1' }).click();
        await expectClipProperties(bigger, { controls: true });
        await expectWaitsForPlay(bigger);
        await overlay.getByRole('button', { name: 'Close media' }).click();
        await expect(overlay).toHaveCount(0);
        await expect(video).toHaveJSProperty('paused', true);
        await toggle.click();
        await expectPlaying(video);
        await expect(toggle).toHaveAccessibleName('Pause the demo');
        expect(batches, 'its grant is kept, never asked again').toEqual([[SQUAT_CLIP]]);

        // At 200% text the clip stays small at the start of the line, its button inside it.
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
        expect
          .soft(
            await pastTheEdge(
              page,
              '.exercise-heading, .exercise-clip, .exercise-clip video, .exercise-clip button, .exercise-actions button',
            ),
          )
          .toEqual([]);
        const clipBox = await shown.boundingBox();
        const toggleBox = await toggle.boundingBox();
        expect(clipBox && toggleBox, 'the clip and its button are drawn').toBeTruthy();
        expect(toggleBox!.x).toBeGreaterThanOrEqual(clipBox!.x - 1);
        expect(toggleBox!.y).toBeGreaterThanOrEqual(clipBox!.y - 1);
        expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(
          clipBox!.x + clipBox!.width + 1,
        );
        expect(toggleBox!.y + toggleBox!.height).toBeLessThanOrEqual(
          clipBox!.y + clipBox!.height + 1,
        );
        await accessible(page);
      });
    }

    test('under reduced motion the clip is a still on its first frame, and a press plays it', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      // The project's reduced motion stays on: the clip loads when seen, but never starts by itself.
      const { batches, reads, settled } = await openClipWorkout(page);

      const shown = exerciseClip(page);
      const video = shown.locator('video');
      await expect(shown).toHaveAttribute('data-clip-state', 'ready');
      await expectClipProperties(video);
      await expectStill(video);
      expect(batches).toEqual([[SQUAT_CLIP]]);
      expect(freshTokenBeforeEachBatch(reads, settled), reads.join(', ')).toBe(true);
      const toggle = shown.locator('[data-clip-toggle]');
      await expect(toggle).toHaveAccessibleName('Play the demo');
      await accessible(page);

      // The bigger view starts as the clips do: it waits for a press of its own.
      await page.getByRole('button', { name: 'Watch demo 1' }).click();
      const overlay = page.getByRole('dialog', { name: 'Exercise demo' });
      const bigger = overlay.locator('video');
      await expectClipProperties(bigger, { controls: true });
      await expectWaitsForPlay(bigger);
      await overlay.getByRole('button', { name: 'Close media' }).click();
      await expect(overlay).toHaveCount(0);
      await expectStill(video);

      await toggle.click();
      await expectPlaying(video);
      await expect(toggle).toHaveAccessibleName('Pause the demo');
      await expectLoops(video);
      await accessible(page);
    });
  });
});

// Notes plan N9b3, TRN-033: a trainee of TB Gym's own space logs a workout of their own in the player.
// Nothing is prescribed, so nothing is targeted; its exercises come from TB Gym's pool, picked in the
// player's dark sheet, each with one empty set to log.

/** TB Gym's own coaching space, whose trainees train with no coach (notes plan N9a2). */
const house = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
const OWN = 'own-1';
const OWN_ROUTE = `/api/training/me/workouts/${OWN}`;
/** Add set's and Remove last set's body: sent by the phone's queue under a key (CX34a, CX34b3). */
const keyed = (version: number) => ({ version, idempotencyKey: expect.any(String) });
const poolExercise = (
  id: string,
  name: string,
  equipment: PoolExerciseView['equipment'],
  movementPattern: PoolExerciseView['movementPattern'],
  muscle: PoolExerciseView['muscles'][number]['muscle'],
  demos: PoolExerciseView['demos'] = [],
): PoolExerciseView => ({
  id,
  name,
  otherNames: [],
  classification: 'Strength',
  typeName: null,
  equipment,
  movementPattern,
  muscles: [{ muscle, role: 'Primary' }],
  instructions: null,
  demos,
});
/** TB Gym's pool as `GET /api/exercise-pool` answers it, in name order (LIB-006). */
const POOL = [
  poolExercise('goblet', 'Goblet squat', 'Dumbbell', 'Squat', 'Quadriceps', [
    { mediaAssetId: 'media-goblet', kind: 'VideoLink' },
  ]),
  poolExercise('row', 'Seated cable row', 'Cable', 'HorizontalPull', 'Back'),
];
/** A set of the row `row` names (see `ownExercise`): `set-goblet-1`, or `set-goblet-2-1` in a second row. */
const ownSet = (row: string, position: number, logged = false): OwnWorkoutSetView => ({
  performanceId: `set-${row}-${position}`,
  position,
  actualRepetitions: logged ? 10 : null,
  actualLoad: logged ? 20 : null,
  actualLoadUnit: logged ? 'Kilogram' : null,
  actualRpe: null,
  actualRir: null,
  isCompleted: logged,
  clientNote: null,
});
/**
 * A row of the workout. The server gives each row an id of its own, so an exercise added a second time
 * is a second row: `row` is the exercise's id for its first (`perf-goblet`), with a count after it for
 * the next (`perf-goblet-2`).
 */
const ownExercise = (
  exercise: PoolExerciseView,
  position: number,
  sets: OwnWorkoutSetView[] = [],
  row: string = exercise.id,
): OwnWorkoutExerciseView => ({
  performanceId: `perf-${row}`,
  exerciseId: exercise.id,
  exerciseName: exercise.name,
  position,
  mediaAssetIds: exercise.demos.map((demo) => demo.mediaAssetId),
  previousPerformance: null,
  sets,
});
/** The stored name is "Workout" (OwnWorkoutRule.Name); it runs on the house's day. */
const ownWorkout = (
  exercises: OwnWorkoutExerciseView[] = [],
  version = 1,
  notes: OwnWorkoutView['notes'] = [],
): OwnWorkoutView => ({
  workoutExecutionId: OWN,
  name: 'Workout',
  date: '2026-09-30',
  status: 'InProgress',
  startedAtUtc: '2026-09-30T08:00:00Z',
  completedAtUtc: null,
  version,
  exercises,
  notes,
});
/** A trainee's upcoming read: no program and nothing unfinished (CLI-026). */
const noProgram = {
  ...nothingUnfinished,
  hasAssignedProgram: false,
  hasVisibleSessions: false,
  todayCoverage: { activeBlock: null, nextBlockStartDate: null },
};

/** N9b4: an uploaded picture, a YouTube link and an uploaded clip among TB Gym's exercises. */
const BENCH_PICTURE = 'picture-bench';
const LUNGE_CLIP = 'clip-lunge';
const WALKING_LUNGE = poolExercise('lunge', 'Walking lunge', 'Bodyweight', 'Locomotion', 'Glutes', [
  { mediaAssetId: LUNGE_CLIP, kind: 'Video' },
]);
/**
 * TB Gym's pool with a demo of each kind, in name order: the picture first, then the link, then enough
 * exercises with none that the clip's row, last, starts below a phone's fold in the picker.
 */
const CLIP_POOL = [
  poolExercise('bench', 'Dumbbell bench press', 'Dumbbell', 'HorizontalPush', 'Chest', [
    { mediaAssetId: BENCH_PICTURE, kind: 'Picture' },
  ]),
  POOL[0],
  ...[
    'Hip thrust',
    'Kettlebell swing',
    'Lat pulldown',
    'Leg press',
    'Nordic curl',
    'Overhead press',
    'Pull-up',
    'Push-up',
    'Romanian deadlift',
  ].map((name) =>
    poolExercise(name.toLowerCase().replace(/\W+/g, '-'), name, 'Bodyweight', 'Other', 'FullBody'),
  ),
  POOL[1],
  poolExercise('side-plank', 'Side plank', 'None', 'Other', 'Abdominals'),
  WALKING_LUNGE,
];
/** Each demo's grant as the server gives it: a clip and a picture are uploads, a link opens on YouTube. */
function poolGrants(pool: readonly PoolExerciseView[]): MediaAccessView[] {
  return pool.flatMap((exercise) =>
    exercise.demos.map(({ mediaAssetId, kind }) =>
      kind === 'Video'
        ? clipGrant(mediaAssetId)
        : kind === 'Picture'
          ? pictureGrant(mediaAssetId)
          : linkGrant(mediaAssetId),
    ),
  );
}

/**
 * N9b2's routes for one workout of one's own, as the server answers them: every change answers the
 * whole workout on its next version, Today's read carries it while it runs, and the pool is searched by
 * name, a page at a time. Records each write's route and body, each pool read's query, and Today's
 * reads. `refuseNextAdd` makes the next exercise added meet a stale version, as when another phone
 * changed the workout first; `holdNextAdd` keeps the next one unanswered until it is let go, as on a
 * slow phone. An exercise added again is a second row with ids of its own (`perf-goblet-2`).
 *
 * The pool's demos are granted as the server grants them (N9b4): a workout names its exercise's demos
 * by id alone, so the player's clip asks the batch grant for them, which answers an upload and never a
 * link; `grantAsks` records each batch's ids. `pool` replaces TB Gym's two exercises, and `clip` is the
 * recorded WebM an uploaded video's bytes are (a pool with no video needs none).
 */
/**
 * Watch demo 1 on a YouTube link in the player's overlay (UI plan R8.1): our own tile, then the
 * player after a press, wide and at least 200 by 200 px, sending this page's origin alone; the
 * overlay's close takes the frame away, so the sound stops, and gives the focus back.
 */
async function expectLinkPlaysInOverlay(
  page: Page,
  players: readonly PlayerRequest[],
  picture: string,
): Promise<void> {
  const watchDemo = page.getByRole('button', { name: 'Watch demo 1' });
  await watchDemo.click();
  const overlay = page.getByRole('dialog', { name: 'Exercise demo' });
  const press = overlay.locator('button[data-player-press]');
  await expect(press).toHaveAccessibleName('Play Goblet squat, plays from YouTube');
  await expect(overlay.locator('iframe')).toHaveCount(0);
  await expect(overlay.locator('a[data-watch-external]')).toHaveAttribute('href', YOUTUBE_WATCH);
  await accessible(page);
  expect(players).toEqual([]);

  await press.click();
  const frame = overlay.locator('iframe[data-player-frame]');
  await expect(frame).toHaveAttribute('src', YOUTUBE_FRAME);
  await expect(frame).toHaveAccessibleName('Goblet squat on YouTube');
  await expect(frame.contentFrame().getByText('A stand-in player')).toBeVisible();
  expect(players).toEqual([{ url: YOUTUBE_FRAME, referer: `${new URL(page.url()).origin}/` }]);
  const size = await frame.boundingBox();
  expect(size?.width ?? 0).toBeGreaterThanOrEqual(200);
  expect(size?.height ?? 0).toBeGreaterThanOrEqual(200);
  // The whole player is on the screen, with the close above it and the fallback under it.
  const viewport = page.viewportSize()!;
  expect((size?.y ?? 0) + (size?.height ?? 0)).toBeLessThanOrEqual(viewport.height);
  await expect(overlay.locator('a[data-watch-external]')).toBeInViewport();
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath(picture) });

  await overlay.getByRole('button', { name: 'Close media' }).click();
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(watchDemo).toBeFocused();
}

function ownServer(
  start: OwnWorkoutView | null = null,
  options: {
    pool?: readonly PoolExerciseView[];
    clip?: Buffer;
    /** The trainee's own exercises a workout may take (T11b), never listed in the pool's read. */
    own?: readonly PoolExerciseView[];
    /** The lines the finish says the workout started (CX04); none unless a test says so. */
    startingLines?: readonly WorkoutStartingLineView[];
    /**
     * What the finish says comes next (CX14a's letter, next and came back), the program it ends (CX22a) and whether it
     * is the trainee's first (CX29b1); nothing unless a test says so.
     */
    finish?: Pick<
      WorkoutFinishSummaryView,
      'starterLetter' | 'next' | 'cameBack' | 'programEnd' | 'firstWorkout'
    >;
  } = {},
) {
  const pool = options.pool ?? POOL;
  /** What a workout may take: TB Gym's pool and the trainee's own (TRN-033, LIB-008). */
  const known = [...pool, ...(options.own ?? [])];
  const grantAsks: BatchAsks = [];
  let workout = start;
  let todayReads = 0;
  let refuseNextAdd = false;
  let held: Promise<void> | null = null;
  /** With no signal (CX34b3), a set’s add, removal and ✓ and the workout’s read meet none: refused by the browser. */
  let signal = true;
  const noSignal = (route: Route) => (signal ? null : route.abort('internetdisconnected'));
  /** The rows made of each exercise so far, so a row's id is never given twice. */
  const rowsMade = new Map<string, number>();
  for (const item of start?.exercises ?? []) {
    rowsMade.set(item.exerciseId, (rowsMade.get(item.exerciseId) ?? 0) + 1);
  }
  const writes: { route: string; body: unknown }[] = [];
  const poolReads: string[] = [];
  const current = (): OwnWorkoutView => {
    if (!workout) throw new Error('No workout of one’s own is running.');
    return workout;
  };
  const written = (route: Route) =>
    writes.push({
      route: `${route.request().method()} ${new URL(route.request().url()).pathname}`,
      body: route.request().postDataJSON(),
    });
  const changed = (exercises: OwnWorkoutExerciseView[]): OwnWorkoutView => ({
    ...current(),
    version: Number(current().version) + 1,
    exercises,
  });
  const answer = (route: Route, next: OwnWorkoutView) => {
    workout = next;
    return json(route, 200, next);
  };
  const handlers: Record<string, (route: Route) => Promise<void> | void> = {
    // A pool with no uploaded video serves no clip, so no bytes stand for one.
    ...demoHandlers(options.clip ?? Buffer.alloc(0), poolGrants(pool), grantAsks),
    'GET /api/training/me/today': (route) => {
      todayReads += 1;
      return json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-09-30',
        workouts: [],
        ownWorkout: workout?.status === 'InProgress' ? workout : null,
      });
    },
    'GET /api/training/me/upcoming': (route) => json(route, 200, noProgram),
    // The workout by its address, which the phone’s queue reads before it sends again what met no signal (CX34b1).
    [`GET ${OWN_ROUTE}`]: (route) =>
      noSignal(route) ??
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        program: null,
        own: current(),
        programName: null,
        startedOn: '2026-09-30',
        plannedOn: null,
        summary: null,
        actions: {
          canLog: true,
          canFinish: true,
          canDiscard: true,
          canRemove: false,
          canCorrect: false,
        },
        nextNotesSkip: null,
      }),
    'GET /api/exercise-pool': (route) => {
      const asked = new URL(route.request().url()).searchParams;
      poolReads.push(asked.toString());
      const text = (asked.get('query') ?? '').toLowerCase();
      const found = pool.filter((exercise) => exercise.name.toLowerCase().includes(text));
      const skip = Number(asked.get('skip') ?? 0);
      return json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        total: found.length,
        items: found.slice(skip, skip + Number(asked.get('take') ?? 50)),
      });
    },
    'POST /api/training/me/workouts': (route) => {
      written(route);
      return answer(route, ownWorkout());
    },
    [`POST ${OWN_ROUTE}/exercises`]: async (route) => {
      written(route);
      if (held) {
        const answerWhenLetGo = held;
        held = null;
        await answerWhenLetGo;
      }
      if (refuseNextAdd) {
        refuseNextAdd = false;
        workout = { ...current(), version: Number(current().version) + 1 };
        return json(route, 409, {
          code: 'concurrency_conflict',
          message: 'Training data was changed by another request.',
        });
      }
      const { exerciseId } = route.request().postDataJSON() as { exerciseId: string };
      const exercise = known.find((item) => item.id === exerciseId)!;
      const made = (rowsMade.get(exerciseId) ?? 0) + 1;
      rowsMade.set(exerciseId, made);
      const row = made === 1 ? exerciseId : `${exerciseId}-${made}`;
      const exercises = current().exercises;
      return answer(
        route,
        changed([...exercises, ownExercise(exercise, exercises.length + 1, [], row)]),
      );
    },
    [`POST ${OWN_ROUTE}/complete`]: (route) => {
      written(route);
      const sets = current().exercises.flatMap((exercise) => exercise.sets);
      const done = sets.filter((set) => set.isCompleted);
      const finished: OwnWorkoutView = {
        ...current(),
        status: 'Completed',
        completedAtUtc: '2026-09-30T08:25:00Z',
        version: Number(current().version) + 1,
      };
      workout = finished;
      return json(route, 200, {
        id: OWN,
        status: 'Completed',
        startedAtUtc: finished.startedAtUtc,
        completedAtUtc: finished.completedAtUtc,
        version: finished.version,
        finishSummary: {
          durationSeconds: 1500,
          completedSetCount: done.length,
          totalSetCount: sets.length,
          volume: done.length
            ? [
                {
                  unit: 'Kilogram',
                  loadTimesRepetitions: done.reduce(
                    (total, set) => total + Number(set.actualLoad) * Number(set.actualRepetitions),
                    0,
                  ),
                },
              ]
            : [],
          personalRecords: [],
          startingLines: options.startingLines ?? [],
          ...options.finish,
        },
      });
    },
  };
  // Each exercise's first row and a second, added again.
  for (const row of known.flatMap((exercise) => [exercise.id, `${exercise.id}-2`])) {
    const performanceId = `perf-${row}`;
    handlers[`POST ${OWN_ROUTE}/exercises/${performanceId}/sets`] = (route) => {
      if (!signal) return noSignal(route)!;
      written(route);
      return answer(
        route,
        changed(
          current().exercises.map((item) =>
            item.performanceId === performanceId
              ? { ...item, sets: [...item.sets, ownSet(row, item.sets.length + 1)] }
              : item,
          ),
        ),
      );
    };
    handlers[`DELETE ${OWN_ROUTE}/exercises/${performanceId}`] = (route) => {
      written(route);
      return answer(
        route,
        changed(current().exercises.filter((item) => item.performanceId !== performanceId)),
      );
    };
    for (const position of [1, 2, 3]) {
      const setId = `set-${row}-${position}`;
      handlers[`DELETE ${OWN_ROUTE}/sets/${setId}`] = (route) => {
        if (!signal) return noSignal(route)!;
        written(route);
        return answer(
          route,
          changed(
            current().exercises.map((item) => ({
              ...item,
              sets: item.sets.filter((set) => set.performanceId !== setId),
            })),
          ),
        );
      };
      handlers[`PUT ${OWN_ROUTE}/sets/${setId}`] = (route) => {
        if (!signal) return noSignal(route)!;
        written(route);
        const sent = route.request().postDataJSON() as RecordSetActualRequest;
        const logged = {
          actualRepetitions: sent.repetitions,
          actualLoad: sent.load,
          actualLoadUnit: sent.loadUnit,
          actualRpe: sent.rpe,
          actualRir: sent.rir,
          isCompleted: sent.isCompleted,
          clientNote: sent.clientNote,
          // A hold's or a walk's time (CX36a2); a set of reps sends none.
          actualDurationSeconds: sent.durationSeconds ?? null,
        };
        workout = changed(
          current().exercises.map((item) => ({
            ...item,
            sets: item.sets.map((set) =>
              set.performanceId === setId ? { ...set, ...logged } : set,
            ),
          })),
        );
        return json(route, 200, {
          workoutExecutionId: OWN,
          executionVersion: workout.version,
          setPerformanceId: setId,
          ...logged,
          isPersonalRecord: false,
        });
      };
    }
  }
  return {
    handlers,
    writes,
    poolReads,
    grantAsks,
    todayReads: () => todayReads,
    refuseNextAdd: () => {
      refuseNextAdd = true;
    },
    /** Cuts the signal, or brings it back (CX34b3). */
    signal: (on: boolean) => {
      signal = on;
    },
    /** The workout as TB Gym holds it now. */
    workout: () => current(),
    /** Keeps the next exercise added unanswered; the function returned lets it go. */
    holdNextAdd: (): (() => void) => {
      let letGo: (() => void) | undefined;
      held = new Promise<void>((resolve) => (letGo = resolve));
      return () => letGo?.();
    },
  };
}

/**
 * A trainee of the house signed in: Training alone is in their plan, and they coach themselves. Their
 * account never chose kg or lb unless `account` says otherwise (T4b).
 */
async function traineeSession(
  page: Page,
  extra: Record<string, (route: Route) => Promise<void> | void>,
  account: Partial<typeof SIGNED_IN_USER> = {},
): Promise<void> {
  await mockSession(page, {
    memberships: [house],
    user: { ...SIGNED_IN_USER, displayName: 'Nour Khalil', ...account },
    extra: {
      'GET /api/client-access/me': (route) =>
        json(
          route,
          200,
          ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary', 'Sessions'].map(
            (feature) => ({
              feature,
              isAllowed: feature === 'Training',
              reason: feature === 'Training' ? 'Granted' : 'NoEntitlement',
            }),
          ),
        ),
      'GET /api/client-profile/me': (route) =>
        json(route, 200, finishedProfile({ selfDirected: true })),
      ...extra,
    },
  });
}

/** Each kg or lb sent as the account's unit (`PUT /api/auth/me/weight-unit`), which the session's mock answers. */
function weightUnitSaves(page: Page): unknown[] {
  const saves: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/api/auth/me/weight-unit')) {
      saves.push(request.postDataJSON());
    }
  });
  return saves;
}

/** The sheet or dialog named `name` is drawn on the night's colours, as everything over the player is. */
async function expectDark(page: Page, name: string): Promise<void> {
  const pane = page.locator('.tb-modal-pane').filter({ has: page.getByRole('dialog', { name }) });
  await expect(pane).toHaveAttribute('data-mode', 'dark');
  await expect(pane.locator('app-modal-surface')).toHaveCSS('background-color', 'rgb(22, 30, 27)');
}

/**
 * What `selector` finds that runs past the screen's sides or past its own box. At 200% text a control
 * wraps or grows; it never pushes anything off the screen (WCAG 1.4.10).
 */
function pastTheEdge(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((selector) => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return (
          box.left < -1 || box.right > width + 1 || element.scrollWidth > element.clientWidth + 1
        );
      })
      .map(
        (element) =>
          `${element.tagName.toLowerCase()}.${element.className} "${element.textContent?.trim().slice(0, 40)}"`,
      );
  }, selector);
}

/** The colour a button is filled with, as the browser draws it. */
function background(locator: Locator): Promise<string> {
  return locator.evaluate((element) => getComputedStyle(element).backgroundColor);
}

/** Each set logged or changed (`PUT …/sets/…`) that the server was sent. */
function setPuts(server: ReturnType<typeof ownServer>): string[] {
  return server.writes.map((write) => write.route).filter((route) => route.startsWith('PUT '));
}

/** A trainee's Today with nothing else due, for a test that walks into the player from it (CX05b). */
const traineeToday: Record<string, (route: Route) => Promise<void> | void> = {
  'GET /api/client-profile/me/coach': (route) => json(route, 200, { name: 'Lea Haddad' }),
  'GET /api/nutrition/me/day': (route) => json(route, 200, null),
  'GET /api/checkins/me/assignments': (route) =>
    json(route, 200, { clientProfileId: 'nour', total: 0, items: [] }),
  'GET /api/training/me/week': (route) => json(route, 200, trainingWeek),
  'GET /api/client-renewal/me': (route) =>
    json(route, 200, {
      planEnded: false,
      endedOn: null,
      coachName: null,
      lastRequest: null,
      canAsk: false,
    }),
  'GET /api/messaging/conversations': (route) =>
    json(route, 200, {
      items: [],
      hasMore: false,
      nextBeforeActivityAtUtc: null,
      nextBeforeConversationId: null,
    }),
};

test.describe('The phone’s Back over the player (CX05b)', () => {
  test('closes a demo in the picker, the picker, then Finish workout? and stays; the next Back is Today, inside TB Gym', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The picker's demo plays from its opening press (CX35b2): the player is answered here, never YouTube.
    await answerPlayers(page);
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1, true)])], 2));
    await traineeSession(page, { ...server.handlers, ...traineeToday });
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET' && request.url().includes('/api/training/')) {
        writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
      }
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/');
    await page
      .locator('section.today-card')
      .getByRole('link', { name: 'Your workout', exact: true })
      .click();
    const player = `/training/today?sessionId=${OWN}`;
    await expect(page).toHaveURL(player);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();

    // A demo opened in the picker: Back closes it alone, then the picker, focus back on its button.
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const picker = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(picker.locator('button.pick')).toHaveCount(2);
    await picker.locator('app-exercise-demo button').first().click();
    const demo = page.getByRole('dialog', { name: 'Goblet squat' });
    await expect(demo).toBeVisible();
    await page.goBack();
    await expect(demo).toHaveCount(0);
    await expect(picker).toBeVisible();
    await expect(page).toHaveURL(player);
    await page.goBack();
    await expect(picker).toHaveCount(0);
    await expect(page).toHaveURL(player);
    await expect(page.getByRole('button', { name: 'Add an exercise' })).toBeFocused();

    // "Finish workout?" closed by Back is its safe answer: the workout keeps running.
    await page.getByRole('button', { name: 'Finish workout' }).click();
    const finish = page.getByRole('dialog', { name: 'Finish workout?' });
    await expect(finish).toBeVisible();
    await page.goBack();
    await expect(finish).toHaveCount(0);
    await expect(page).toHaveURL(player);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    expect(writes).toEqual([]);

    // Nothing open: Back leaves the player for Today, the entry before it kept (B5).
    await page.goBack();
    await expect(page).toHaveURL('/');
    await expect(page.locator('section.today-card')).toBeVisible();
  });

  test('numbers typed and not logged wait while the app is open: ×, then the workout again shows them unticked (CX05b2)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(
      ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1, true), ownSet('goblet', 2)])], 2),
    );
    await traineeSession(page, { ...server.handlers, ...traineeToday });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/');
    const openWorkout = () =>
      page
        .locator('section.today-card')
        .getByRole('link', { name: 'Your workout', exact: true })
        .click();
    await openWorkout();
    const second = page.locator('.set-card[data-set-id="set-goblet-2"]');
    const weight = second.getByRole('spinbutton', { name: 'Actual weight', exact: true });
    const reps = second.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
    await weight.fill('60');
    await reps.fill('8');

    // × goes to Today and asks nothing: the numbers wait while the app is open.
    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('section.today-card')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toHaveCount(0);

    await openWorkout();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(weight).toHaveValue('60');
    await expect(reps).toHaveValue('8');
    await expect(second.locator('.logged-set')).toHaveCount(0);
    expect(setPuts(server)).toEqual([]);
  });
});

// Trainee fix plan CX45a: the player's small slips on a phone on its side and on the way back to it.
test.describe('The player on its side and coming back (CX45a)', () => {
  test.beforeAll(async ({ browser }) => {
    clip ??= await recordClip(browser);
  });

  const HOW_TO =
    'Stand tall, feet under the hips.\nStep forward and lower the back knee to just above the floor.\nPush through the front heel to stand.';

  /** A trainee's walking lunge with its clip and How to do it, its first set not logged, then the goblet squat. */
  async function openOwn(page: Page) {
    const server = ownServer(
      ownWorkout(
        [
          { ...ownExercise(WALKING_LUNGE, 1, [ownSet('lunge', 1)]), instructions: HOW_TO },
          ownExercise(POOL[0], 2, [ownSet('goblet', 1)]),
        ],
        4,
      ),
      { pool: CLIP_POOL, clip },
    );
    await traineeSession(page, server.handlers, { weightUnitChosen: true });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Walking lunge' })).toBeVisible();
    await expect(exerciseClip(page)).toHaveAttribute('data-clip-state', 'ready');
    return server;
  }

  /** Maya's back squat with its clip, How to do it, the coach's note, Last time, a weight note and its Target. */
  async function openProgram(page: Page) {
    const squat = {
      ...clipWorkout.exercises[0],
      instructions: 'Brace, sit between the heels, drive up through the whole foot.',
      weightNote: {
        move: 'StepUp',
        increases: [2.5],
        unit: 'Kilogram',
        lastTimeDay: '2026-09-23',
        workingSets: 1,
        repetitionsAsked: 5,
        reason: null,
        exertionDisplay: 'Rpe',
      },
    };
    await session(page, {
      'GET /api/training/me/today': (route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          workouts: [{ ...clipWorkout, exercises: [squat, workoutExercise('Row', 'row')] }],
        }),
      'GET /api/training/me/upcoming': (route) => json(route, 200, nothingUnfinished),
      ...demoHandlers(clip, [clipGrant(SQUAT_CLIP)], []),
    });
    await page.clock.install({ time: new Date('2026-09-30T08:30:00Z') });
    await page.goto('/training/today');
    await expect(page.getByRole('heading', { level: 2, name: 'Back squat' })).toBeVisible();
    await expect(page.locator('.prescription').first()).toContainText('Target:');
    await expect(page.locator('.previous-performance')).toBeVisible();
    await expect(page.locator('.weight-note')).toBeVisible();
    await expect(exerciseClip(page)).toHaveAttribute('data-clip-state', 'ready');
  }

  /** The window's boxes of the first set's ✓ and two boxes, and of the exercise's heading, at the page's top. */
  async function firstScreen(page: Page) {
    await waitForFonts(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    return page.evaluate(() => {
      const box = (selector: string) => {
        const { top, bottom, left, right } = document
          .querySelector(selector)!
          .getBoundingClientRect();
        return { top, bottom, left, right };
      };
      return {
        scrolled: window.scrollY,
        height: window.innerHeight,
        width: document.documentElement.clientWidth,
        heading: box('.exercise-heading'),
        card: box('.set-card'),
        controls: [
          box('.set-card .log-set'),
          box('.set-card input[name="set-load"]'),
          box('.set-card input[name="set-reps"]'),
        ],
      };
    });
  }

  for (const [kind, open] of [
    ['a workout of one’s own with a clip and How to do it', openOwn],
    ['a coach’s program set with its Target under Last time', openProgram],
  ] as const) {
    for (const [width, height] of [
      [844, 390],
      [667, 375],
    ]) {
      test(`${kind}: at ${width} × ${height} the first set, its ✓ and its boxes are on the first screen, beside the exercise`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await open(page);
        const seen = await firstScreen(page);
        expect(seen.scrolled).toBe(0);
        for (const control of seen.controls) {
          expect(control.top, JSON.stringify(seen)).toBeGreaterThanOrEqual(0);
          expect(control.bottom, JSON.stringify(seen)).toBeLessThanOrEqual(seen.height);
          expect(control.right, JSON.stringify(seen)).toBeLessThanOrEqual(seen.width);
        }
        // Two columns starting on one line: the sets sit beside the exercise, not under it.
        expect(seen.card.left).toBeGreaterThanOrEqual(seen.heading.right);
        expect(Math.abs(seen.card.top - seen.heading.top)).toBeLessThan(24);
        await accessible(page);
      });
    }
  }

  test('keeps one column at 844 × 390 with 200% text, and on a phone held upright', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await openProgram(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    let seen = await firstScreen(page);
    expect(seen.card.top, JSON.stringify(seen)).toBeGreaterThanOrEqual(seen.heading.bottom);
    expect(Math.abs(seen.card.left - seen.heading.left)).toBeLessThan(2);
    await accessible(page);

    await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    await page.setViewportSize({ width: 390, height: 844 });
    seen = await firstScreen(page);
    expect(seen.card.top, JSON.stringify(seen)).toBeGreaterThanOrEqual(seen.heading.bottom);
    expect(Math.abs(seen.card.left - seen.heading.left)).toBeLessThan(2);
  });

  test('at 844 × 390, scrolled to the sets, Add set is heard and covers none of the set’s boxes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await openOwn(page);
    await page.getByRole('button', { name: 'Add set' }).click();
    await expect(page.locator('.set-card')).toHaveCount(2);
    await page.evaluate(() =>
      document.querySelector('.set-card')!.scrollIntoView({ block: 'start' }),
    );
    await statusLineCovers(page, 'Set added.', '.set-card input, .set-card button');
    await accessible(page);
  });

  test('comes back by the plate’s CONTINUE on the exercise last shown, never by a reload', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(
      ownWorkout(
        [
          ownExercise(POOL[0], 1, [ownSet('goblet', 1)]),
          ownExercise(POOL[1], 2, [ownSet('row', 1)]),
        ],
        2,
      ),
    );
    await traineeSession(page, { ...server.handlers, ...traineeToday }, { weightUnitChosen: true });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/');
    await page
      .locator('section.today-card')
      .getByRole('link', { name: 'Your workout', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    // Its only set logged (rima-beginner 22): T5a alone would open the cable row next time.
    await page.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('10');
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(page.locator('.logged-set')).toHaveCount(1);
    expect(setPuts(server)).toEqual([`PUT ${OWN_ROUTE}/sets/set-goblet-1`]);
    // Its rest skipped (CX12): while one counts, the plate opens the player on the exercise it names itself.
    await page.getByRole('button', { name: 'Skip' }).click();

    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await expect(page).toHaveURL('/');
    const plate = page.locator('app-client-tabs app-today-plate a.plate');
    await expect(plate).toHaveAttribute('data-look', 'continue');
    await plate.click();
    await expect(page).toHaveURL(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(page.getByText('EXERCISE 1 OF 2')).toBeVisible();
  });
});

test.describe('A workout of one’s own (N9b3)', () => {
  for (const width of [390, 1440]) {
    test(`at ${width}px a trainee starts one, adds an exercise from TB Gym’s exercise library, logs it and finishes`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      // The trainee's first workout: Goblet squat's line in kilograms starts here (CX04).
      const server = ownServer(null, {
        startingLines: [
          {
            exerciseId: 'goblet',
            exerciseName: 'Goblet squat',
            unit: 'Kilogram',
            setCount: 1,
            repetitions: 10,
            load: 20,
          },
        ],
      });
      let profileReads = 0;
      const unitSaves = weightUnitSaves(page);
      await traineeSession(page, {
        ...server.handlers,
        'GET /api/client-profile/me': (route) => {
          profileReads += 1;
          return json(route, 200, finishedProfile({ selfDirected: true }));
        },
      });
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto('/training/today');

      // Nothing running and no program: a trainee is offered a workout of their own, never a coach's line.
      await expect(page.getByRole('heading', { name: 'No workout in progress' })).toBeVisible();
      await expect(
        page.getByText(
          'Start one, add exercises from TB Gym’s exercise library and log each set as you go.',
        ),
      ).toBeVisible();
      await expect(page.getByText('Nothing assigned yet')).toHaveCount(0);
      await waitForFonts(page);
      await accessible(page);
      await page.getByRole('button', { name: 'Start a workout' }).click();

      await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your workout');
      await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
      await expect(
        page.getByText(
          'Add your first exercise from TB Gym’s exercise library, then log its sets.',
        ),
      ).toBeVisible();
      await expect(page.locator('.save-status')).toContainText('Workout started.');
      // The Start button went with the empty state: focus moves to the first thing to do.
      await expect(page.getByRole('button', { name: 'Add an exercise' })).toBeFocused();
      expect(server.writes).toEqual([{ route: 'POST /api/training/me/workouts', body: {} }]);
      expect(profileReads).toBe(1);
      await accessible(page);

      // The pool in the kit's sheet, dark over the player.
      await page.getByRole('button', { name: 'Add an exercise' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
      await expect(sheet.locator('button.pick')).toHaveCount(2);
      await expectDark(page, 'Add an exercise');
      await expect(
        sheet.getByRole('button', { name: 'Add Goblet squat', exact: true }),
      ).toBeVisible();
      await expect(
        sheet.getByRole('button', { name: 'Add Seated cable row', exact: true }),
      ).toBeVisible();
      await expect(sheet.locator('.detail')).toHaveText([
        'Dumbbell · Front of thighs',
        'Cable · Back',
      ]);
      const demo = sheet.getByRole('button', { name: 'Watch the Goblet squat demo' });
      await expect(demo).toBeVisible();
      // A client's thumb (plan §2 rule 6): the demo beside a row is 44 px a side, measured as drawn.
      const demoBox = await demo.boundingBox();
      expect(demoBox, 'the demo button is drawn').not.toBeNull();
      expect(demoBox!.width).toBeGreaterThanOrEqual(44);
      expect(demoBox!.height).toBeGreaterThanOrEqual(44);
      expect(server.poolReads).toEqual(['skip=0&take=50']);
      await accessible(page);

      // A search goes to the server; a cleared box shows the pool again without asking.
      const search = sheet.getByRole('searchbox', { name: 'Search exercises' });
      await search.fill('row');
      await expect(sheet.locator('button.pick')).toHaveCount(1);
      await expect(sheet.locator('button.pick')).toHaveAccessibleName('Add Seated cable row');
      await search.fill('zzz');
      await expect(sheet.getByText('No exercise matches “zzz”.')).toBeVisible();
      await sheet.getByRole('button', { name: 'Show all exercises' }).click();
      await expect(sheet.locator('button.pick')).toHaveCount(2);
      await expect(search).toBeFocused();
      expect(server.poolReads).toEqual([
        'skip=0&take=50',
        'skip=0&take=50&query=row',
        'skip=0&take=50&query=zzz',
      ]);

      // One press adds the exercise, then one empty set to log; the picker stays open for the next.
      const setAdded = page.waitForRequest(
        (request) =>
          request.method() === 'POST' && request.url().endsWith('/exercises/perf-goblet/sets'),
      );
      await sheet.getByRole('button', { name: 'Add Goblet squat', exact: true }).click();
      await setAdded;
      await expect(sheet.getByRole('button', { name: 'Add Goblet squat again' })).toBeVisible();
      await expect(sheet.locator('.mark.added')).toHaveText('Added');
      await expect(sheet.locator('p.tb-visually-hidden[role="status"]')).toHaveText(
        'Goblet squat added.',
      );
      expect(server.writes.slice(1)).toEqual([
        { route: `POST ${OWN_ROUTE}/exercises`, body: { exerciseId: 'goblet', version: 1 } },
        { route: `POST ${OWN_ROUTE}/exercises/perf-goblet/sets`, body: keyed(2) },
      ]);
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toHaveCount(0);

      // Nothing is prescribed and the account never chose a unit, so no target and kg or lb is never
      // assumed (TRN-016).
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      await expect(page.getByText('EXERCISE 1 OF 1')).toBeVisible();
      await expect(page.locator('.set-card')).toHaveCount(1);
      await expect(page.locator('.prescription')).toHaveCount(0);
      await expect(page.getByText('Target:')).toHaveCount(0);
      await expect(page.getByRole('radio', { name: 'kg' })).not.toBeChecked();
      await expect(page.getByRole('radio', { name: 'lb' })).not.toBeChecked();
      await expect(
        page.getByRole('group', { name: 'Sets of Goblet squat' }).getByRole('button'),
      ).toHaveText(['Add set', 'Remove last set']);
      await expect(page.getByRole('button', { name: 'Remove exercise' })).toBeVisible();
      await accessible(page);

      // Finishing with nothing logged is asked about in its own words: finish it empty, or discard it (T9c).
      await page.getByRole('button', { name: 'Finish workout' }).click();
      // The kit's dialog (T5b, E14): named by its question, and focus is inside it.
      const question = page.getByRole('dialog', { name: 'Finish workout?' });
      await expect(question.getByRole('heading', { name: 'Finish workout?' })).toBeFocused();
      await expect(question).toContainText(
        'Nothing is logged yet. Finish it empty, or discard it.',
      );
      await expect(question).not.toContainText('sets logged');
      await accessible(page);
      await question.getByRole('button', { name: 'Keep training' }).click();
      await expect(question).toHaveCount(0);

      // A load typed with no unit is asked "kg or lb?" at ✓, never refused (TRN-016, CX01).
      await expect(page.getByRole('group', { name: 'Your gym’s plates: kg or lb' })).toBeVisible();
      await page.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('20');
      await page.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('10');
      await page.getByRole('button', { name: 'Log set' }).click();
      const units = page.getByRole('dialog', { name: 'kg or lb?' });
      await expect(units.getByRole('heading', { name: 'kg or lb?' })).toBeFocused();
      await expect(units).toContainText('Pick what your gym’s plates say.');
      await expect(units).toContainText('Change it any time on Me.');
      await expect(units.getByRole('button', { name: /^(20 kg|45 lb)$/ })).toHaveText([
        '20 kg',
        '45 lb',
      ]);
      expect(setPuts(server)).toEqual([]);
      await accessible(page);
      if (width === 390) {
        // At 360 px with 200% text the two plates stand one under the other, nothing past the edge.
        await page.setViewportSize({ width: 360, height: 800 });
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
        const [kgPlate, lbPlate] = await Promise.all([
          units.getByRole('button', { name: '20 kg' }).boundingBox(),
          units.getByRole('button', { name: '45 lb' }).boundingBox(),
        ]);
        expect(lbPlate!.y).toBeGreaterThanOrEqual(kgPlate!.y + kgPlate!.height);
        await accessible(page);
        // At 320 px with the text as it comes, the two sit side by side.
        await page.evaluate(() => (document.documentElement.style.fontSize = ''));
        await page.setViewportSize({ width: 320, height: 700 });
        const [kg320, lb320] = await Promise.all([
          units.getByRole('button', { name: '20 kg' }).boundingBox(),
          units.getByRole('button', { name: '45 lb' }).boundingBox(),
        ]);
        expect(lb320!.y).toBe(kg320!.y);
        expect(lb320!.x).toBeGreaterThanOrEqual(kg320!.x + kg320!.width);
        await page.setViewportSize({ width, height: 844 });
      }

      // "20 kg" is a tap on kg: the first unit picked is saved as the account's too, while none was chosen
      // (TRN-029 v3), and the same tap logs the set in it.
      const unitSaved = page.waitForRequest(
        (request) =>
          request.method() === 'PUT' && request.url().endsWith('/api/auth/me/weight-unit'),
      );
      const logged = page.waitForRequest(
        (request) => request.method() === 'PUT' && request.url().endsWith('/sets/set-goblet-1'),
      );
      await units.getByRole('button', { name: '20 kg' }).click();
      await expect(units).toHaveCount(0);
      expect((await unitSaved).postDataJSON()).toEqual({ unit: 'Kilogram' });
      await expect(page.getByRole('radio', { name: 'kg' })).toBeChecked();
      expect((await logged).postDataJSON()).toMatchObject({
        repetitions: 10,
        load: 20,
        loadUnit: 'Kilogram',
        isCompleted: true,
        version: 3,
      });
      await expect(page.locator('.save-status')).toContainText('Set saved.');
      await expect(page.locator('.logged-set')).toHaveText('20 kg × 10');
      await expect(page.getByText('Select kg or lb before saving a load.')).toHaveCount(0);
      // Nothing is prescribed, yet a set of one's own rests too (CX12): 1:30 until a length is chosen. Skip ends it.
      await expect(page.getByRole('timer')).toContainText(/1:(30|29)/);
      await page.getByRole('button', { name: 'Skip' }).click();
      await expect(page.getByRole('timer')).toHaveCount(0);

      // With every set logged it counts them, and promises nothing about afterwards: a finished workout of
      // one's own can still be corrected or removed from its page (T9c).
      await page.getByRole('button', { name: 'Finish workout' }).click();
      await expect(question.locator('.message')).toHaveText('1 of 1 sets logged.');
      await expect(question).not.toContainText('Nothing is logged yet');
      const finished = page.waitForRequest(
        (request) => request.method() === 'POST' && request.url().endsWith(`${OWN_ROUTE}/complete`),
      );
      await question.getByRole('button', { name: 'Confirm finish' }).click();
      expect((await finished).postDataJSON()).toEqual({ version: 4 });
      await expect(page.getByRole('heading', { name: /Workout done/ })).toBeVisible();
      const summary = page.getByRole('region', { name: 'Workout summary' });
      // No session was set out for it and its name is only "Workout": no eyebrow, no name line, and
      // its sets are counted without "of" (trainee fix plan T5a).
      await expect(summary.getByText('SESSION COMPLETE')).toHaveCount(0);
      await expect(summary.locator('.eyebrow')).toHaveCount(0);
      await expect(summary.locator(':scope > p:not(.start-next, .finish-line)')).toHaveCount(0);
      // In TB Gym's own space the tiles are one line, with no volume (trainee fix plan CX14d).
      await expect(summary.locator('.finish-line')).toHaveText('25 min · 1 set · 1 move');
      await expect(summary.locator('[data-stat]')).toHaveCount(0);
      // A first workout is its starting line, said and never counted as "0 records" (CX04), and "Workout
      // done." holds the focus Finish workout had (B26).
      await expect(page.getByRole('heading', { name: /Workout done/ })).toBeFocused();
      await expect(
        summary.getByRole('heading', { name: 'Your starting line: 1 move, 1 set.' }),
      ).toBeVisible();
      await expect(summary.locator('.start-list li')).toHaveText([
        /^Goblet squat\s*1 set · 20 kg × 10$/,
      ]);
      await expect(summary.locator('.start-next')).toHaveText(
        'Next time, these are the numbers to beat.',
      );
      // Once: logging and finishing sent no other unit.
      expect(unitSaves).toEqual([{ unit: 'Kilogram' }]);
      await waitForFonts(page);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`n9b3-own-finish-${width}.png`),
        fullPage: true,
      });
    });
  }

  test('an account that chose lb opens a new exercise on lb and logs in it, asking nothing more (TRN-029 v3)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3));
    const unitSaves = weightUnitSaves(page);
    await traineeSession(page, server.handlers, {
      preferredWeightUnit: 'Pound',
      weightUnitChosen: true,
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);

    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    // Nothing in the workout names a unit: the account's is shown.
    await expect(page.getByRole('radio', { name: 'lb' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'kg' })).not.toBeChecked();
    await page.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('45');
    await page.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('10');
    const logged = page.waitForRequest(
      (request) => request.method() === 'PUT' && request.url().endsWith('/sets/set-goblet-1'),
    );
    await page.getByRole('button', { name: 'Log set' }).click();
    expect((await logged).postDataJSON()).toMatchObject({
      repetitions: 10,
      load: 45,
      loadUnit: 'Pound',
      isCompleted: true,
      version: 3,
    });
    await expect(page.locator('.logged-set')).toHaveText('45 lb × 10');
    await expect(page.getByText('Select kg or lb before saving a load.')).toHaveCount(0);
    expect(unitSaves).toEqual([]);
    await accessible(page);
  });

  test('at 200% text the picker and a set’s buttons stay on a phone’s screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3));
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await waitForFonts(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await expect(
      page.getByRole('group', { name: 'Sets of Goblet squat' }).getByRole('button'),
    ).toHaveText(['Add set', 'Remove last set']);
    await page.screenshot({ path: test.info().outputPath('n9b3-own-200-player.png') });
    expect
      .soft(
        await pastTheEdge(page, '.own-sets, .own-sets button, .own-add, .exercise-actions button'),
      )
      .toEqual([]);
    await accessible(page);

    // The pool over a workout that already holds an exercise: its row says so ("In this workout").
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(2);
    await expect(sheet.getByRole('button', { name: 'Add Goblet squat again' })).toBeVisible();
    const picker =
      '[role="dialog"], .tb-modal__header, .tb-modal__body, .tb-modal__footer, .tb-modal__footer button, app-pool-picker .search, app-pool-picker li, app-pool-picker button, app-pool-picker .name, app-pool-picker .detail';
    await page.screenshot({ path: test.info().outputPath('n9b3-own-200-picker.png') });
    expect.soft(await pastTheEdge(page, picker), 'with “In this workout”').toEqual([]);
    await accessible(page);

    // An exercise added while the picker is open is marked "Added", and its row keeps its name too.
    await sheet.getByRole('button', { name: 'Add Seated cable row', exact: true }).click();
    await expect(sheet.locator('.mark.added')).toHaveText('Added');
    await page.screenshot({ path: test.info().outputPath('n9b3-own-200-picker-added.png') });
    expect.soft(await pastTheEdge(page, picker), 'with “Added”').toEqual([]);
    await accessible(page);

    // Added again once the first has its set, the mark counts, its widest: it still wraps on the row,
    // never past it.
    await expect(sheet.locator('p.tb-visually-hidden[role="status"]')).toHaveText(
      'Seated cable row added.',
    );
    await sheet.getByRole('button', { name: 'Add Seated cable row again' }).click();
    await expect(sheet.locator('.mark.added')).toHaveText('Added ×2');
    await page.screenshot({ path: test.info().outputPath('n9b3-own-200-picker-added-2.png') });
    expect.soft(await pastTheEdge(page, picker), 'with “Added ×2”').toEqual([]);
    await accessible(page);
  });

  test('with no demo in the list, the picker’s cards reach the sheet’s edge (T6, V1)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The second of the pool alone: an exercise with no demo.
    const server = ownServer(ownWorkout(), { pool: [POOL[1]] });
    await traineeSession(page, server.handlers);
    await page.goto(`/training/today?sessionId=${OWN}`);
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    const row = sheet.locator('li.row');
    await expect(row).toHaveCount(1);

    await expect(sheet.locator('.demo-slot')).toHaveCount(0);
    const card = await row.locator('button.pick').boundingBox();
    const line = await row.boundingBox();
    expect(
      Math.abs((card?.x ?? 0) + (card?.width ?? 0) - ((line?.x ?? 0) + (line?.width ?? 0))),
    ).toBeLessThanOrEqual(1);
    await accessible(page);
  });

  test('the last row’s words open inside the sheet’s body, above Done, its own line under the search (trainee fix plan CX09, B18)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // A list longer than the sheet, the last exercise with TB Gym's words on how to do it.
    const names = [
      'Air squat',
      'Bear crawl',
      'Box jump',
      'Burpee',
      'Crunch',
      'Dead bug',
      'Glute bridge',
      'Jumping jack',
      'Mountain climber',
      'Plank',
      'Push-up',
    ];
    const lunge = {
      ...poolExercise('lunge', 'Walking lunge', 'Bodyweight', 'Squat', 'Quadriceps'),
      instructions:
        'Stand tall, feet under the hips.\nStep forward and lower the back knee to just above the floor.\nPush through the front heel to stand, and step through with the other leg.',
    };
    const pool = [
      ...names.map((name, index) =>
        poolExercise(`bodyweight-${index}`, name, 'Bodyweight', 'Squat', 'Quadriceps'),
      ),
      lunge,
    ];
    const server = ownServer(ownWorkout(), { pool });
    await traineeSession(page, server.handlers);
    await page.goto(`/training/today?sessionId=${OWN}`);
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(pool.length);
    const body = sheet.locator('.tb-modal__body');
    // The list's foot: the last row shows above Done, and nothing under it.
    await body.evaluate((element) => (element.scrollTop = element.scrollHeight));
    const row = pickerRow(sheet, 'Walking lunge');
    await expect(row).toBeInViewport();

    await row.getByRole('button', { name: 'How to do Walking lunge' }).click();
    const words = row.locator('p.how');
    await expect(words).toBeVisible();
    const view = (await body.boundingBox())!;
    const shown = (await words.boundingBox())!;
    const foot = (await sheet.locator('.tb-modal__footer').boundingBox())!;
    const done = (await sheet.getByRole('button', { name: 'Done', exact: true }).boundingBox())!;
    expect(shown.y).toBeGreaterThanOrEqual(view.y);
    expect(shown.y + shown.height).toBeLessThanOrEqual(view.y + view.height + 0.5);
    expect(shown.y + shown.height).toBeLessThanOrEqual(foot.y + 0.5);
    expect(shown.y + shown.height).toBeLessThanOrEqual(done.y);
    // The row's own line stays clear of the search that stays above the list.
    const search = (await sheet.locator('.top').boundingBox())!;
    const line = (await row.locator('button.pick').boundingBox())!;
    expect(line.y).toBeGreaterThanOrEqual(search.y + search.height - 1);

    // Closed again, nothing moves. The body is scrolled up past the words first, so taking their height away
    // cannot pull its foot, and so its scroll, back up: any scroll on closing would show.
    await body.evaluate((element, height) => (element.scrollTop -= height + 40), shown.height);
    const before = await body.evaluate((element) => element.scrollTop);
    expect(before).toBeGreaterThan(0);
    // From the keyboard, on the button that kept the focus: a click would scroll the button, now partly under
    // the body's foot, into view itself.
    const toggle = row.getByRole('button', { name: 'How to do Walking lunge' });
    await expect(toggle).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(words).toHaveCount(0);
    expect(await body.evaluate((element) => element.scrollTop)).toBe(before);
    await accessible(page);
  });

  test('the same exercise picked twice is marked “Added ×2”, said again, and each comes with a set of its own', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(ownWorkout());
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(2);
    const said = sheet.locator('p.tb-visually-hidden[role="status"]');
    await sheet.getByRole('button', { name: 'Add Goblet squat', exact: true }).click();
    await expect(sheet.locator('.mark.added')).toHaveText('Added');
    await expect(said).toHaveText('Goblet squat added.');

    // A second press, once the first has its set, adds a second row: seen on the row and heard.
    await sheet.getByRole('button', { name: 'Add Goblet squat again' }).click();
    await expect(sheet.locator('.mark.added')).toHaveText('Added ×2');
    await expect(said).toHaveText('Goblet squat added again.');
    expect(server.writes).toEqual([
      { route: `POST ${OWN_ROUTE}/exercises`, body: { exerciseId: 'goblet', version: 1 } },
      { route: `POST ${OWN_ROUTE}/exercises/perf-goblet/sets`, body: keyed(2) },
      { route: `POST ${OWN_ROUTE}/exercises`, body: { exerciseId: 'goblet', version: 3 } },
      { route: `POST ${OWN_ROUTE}/exercises/perf-goblet-2/sets`, body: keyed(4) },
    ]);
    await accessible(page);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toHaveCount(0);

    // The player shows the first one this visit added, where to start (trainee fix plan T5a); each row
    // holds the one set it came with.
    await expect(page.getByText('EXERCISE 1 OF 2')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(page.locator('.set-card')).toHaveCount(1);
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByText('EXERCISE 2 OF 2')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(page.locator('.set-card')).toHaveCount(1);
  });

  test('two exercises picked before the first is answered each come with a set of their own', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(ownWorkout());
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(2);
    // On a slow phone: the second row is pressed while the first's answer is still on its way.
    const letGo = server.holdNextAdd();
    const firstSent = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith(`${OWN_ROUTE}/exercises`),
    );
    await sheet.getByRole('button', { name: 'Add Goblet squat', exact: true }).click();
    await firstSent;
    await sheet.getByRole('button', { name: 'Add Seated cable row', exact: true }).click();
    letGo();

    // Each change waits for the one before it, and for the set the phone’s queue adds to the row before (CX34b3);
    // each set goes to the row its own press added.
    await expect.poll(() => server.writes.length).toBe(4);
    expect(server.writes).toEqual([
      { route: `POST ${OWN_ROUTE}/exercises`, body: { exerciseId: 'goblet', version: 1 } },
      { route: `POST ${OWN_ROUTE}/exercises/perf-goblet/sets`, body: keyed(2) },
      { route: `POST ${OWN_ROUTE}/exercises`, body: { exerciseId: 'row', version: 3 } },
      { route: `POST ${OWN_ROUTE}/exercises/perf-row/sets`, body: keyed(4) },
    ]);
    await expect(sheet.locator('.mark.added')).toHaveText(['Added', 'Added']);
    await expect(sheet.locator('p.tb-visually-hidden[role="status"]')).toHaveText(
      'Seated cable row added.',
    );
    await expect(sheet.locator('.problem')).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toHaveCount(0);

    // The player shows the first one this visit added (trainee fix plan T5a), and each has the one
    // empty set it came with.
    await expect(page.getByText('EXERCISE 1 OF 2')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(page.locator('.set-card')).toHaveCount(1);
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByText('EXERCISE 2 OF 2')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Seated cable row' })).toBeVisible();
    await expect(page.locator('.set-card')).toHaveCount(1);
    await accessible(page);
  });

  test('a logged set or an exercise with one is taken away only when asked, and a noted exercise stays', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const note = {
      id: 'note-1',
      exercisePerformanceId: 'perf-row',
      authorUserId: SIGNED_IN_USER.id,
      authorRole: 'Client' as const,
      text: 'Seat on the fourth hole.',
      createdAtUtc: '2026-09-30T08:05:00Z',
    };
    const server = ownServer(
      ownWorkout(
        [
          ownExercise(POOL[0], 1, [ownSet('goblet', 1, true), ownSet('goblet', 2, true)]),
          ownExercise(POOL[1], 2, [ownSet('row', 1)]),
        ],
        5,
        [note],
      ),
    );
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    // Every set of the goblet squat is logged, so the player opens on the row, the first exercise with
    // a set to log (trainee fix plan T5a); Previous exercise goes back to it.
    await expect(page.getByText('EXERCISE 2 OF 2')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Seated cable row' })).toBeVisible();
    await page.getByRole('button', { name: 'Previous exercise' }).click();
    await expect(page.getByText('EXERCISE 1 OF 2')).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(page.locator('.logged-set')).toHaveText(['20 kg × 10', '20 kg × 10']);

    // The last set is logged, so it is asked about, in the dark, and "Keep it" sends nothing.
    await page.getByRole('button', { name: 'Remove last set' }).click();
    const askSet = page.getByRole('dialog', { name: 'Remove set 2?' });
    await expect(askSet).toContainText(
      'It’s logged. Once it’s removed, it’s gone from this workout.',
    );
    await expectDark(page, 'Remove set 2?');
    await accessible(page);
    await askSet.getByRole('button', { name: 'Keep it' }).click();
    await expect(askSet).toHaveCount(0);
    expect(server.writes).toEqual([]);

    await page.getByRole('button', { name: 'Remove last set' }).click();
    await page
      .getByRole('dialog', { name: 'Remove set 2?' })
      .getByRole('button', { name: 'Remove set' })
      .click();
    await expect(page.locator('.save-status')).toContainText('Set removed.');
    await expect(page.locator('.set-card')).toHaveCount(1);

    // The exercise still holds a logged set, which goes with it.
    await page.getByRole('button', { name: 'Remove exercise' }).click();
    const askExercise = page.getByRole('dialog', { name: 'Remove Goblet squat?' });
    await expect(askExercise).toContainText('Its logged set goes with it.');
    await expectDark(page, 'Remove Goblet squat?');
    await askExercise.getByRole('button', { name: 'Remove exercise' }).click();
    await expect(page.locator('.save-status')).toContainText('Goblet squat removed.');
    await expect(page.getByRole('heading', { level: 2, name: 'Seated cable row' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add an exercise' })).toBeFocused();

    // A note names the row, so it stays and the page says why; its set, not logged, goes unasked.
    await expect(page.locator('.own-stays')).toHaveText(
      'This exercise has a note, so it stays in this workout.',
    );
    await expect(page.getByRole('button', { name: 'Remove exercise' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove last set' }).click();
    await expect(page.locator('.own-no-sets')).toHaveText('No sets yet. Add one to log it.');
    await expect(page.getByRole('button', { name: 'Add set' })).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add set' }).click();
    await expect(page.locator('.set-card')).toHaveCount(1);
    // Heard, not drawn, in the flow over nothing of the header (CX45a).
    await statusLineCovers(page, 'Set added.', '.player-top .eyebrow, .player-top h1');
    expect(server.writes).toEqual([
      { route: `DELETE ${OWN_ROUTE}/sets/set-goblet-2`, body: keyed(5) },
      { route: `DELETE ${OWN_ROUTE}/exercises/perf-goblet`, body: { version: 6 } },
      { route: `DELETE ${OWN_ROUTE}/sets/set-row-1`, body: keyed(7) },
      { route: `POST ${OWN_ROUTE}/exercises/perf-row/sets`, body: keyed(8) },
    ]);
    await accessible(page);
  });

  // Trainee fix plan T5a, the player's basics (items 1 to 7): what a trainee meets first in a workout
  // of their own. The account chose kg, so nothing asks for a unit.
  test.describe('a coach’s workout (the trainee fix plan’s CX11b2, TRN-038)', () => {
    /**
     * Day A of Full Body Starter, started from its session: Goblet squat's warm-up of 10 (rest 1:00) and two sets of
     * 10–12 leaving about 2 (rest 1:30), its guide read live with the workout; nothing prescribed, no last time.
     */
    const coachWorkout = (): OwnWorkoutView => ({
      ...ownWorkout(
        [
          {
            ...ownExercise(POOL[0], 1, [
              ownSet('goblet', 1),
              ownSet('goblet', 2),
              ownSet('goblet', 3),
            ]),
            guide: gobletGuideView(),
          },
        ],
        3,
      ),
      name: 'Day A',
      source: coachSourceView(),
    });
    const routinesOn = {
      'GET /api/training/me/routines': (route: Route) => json(route, 200, routinesView([])),
    };
    /** Each pair of the boxes `selector` finds that cross one another by more than a pixel. */
    const crossing = (page: Page, selector: string) =>
      page.evaluate((selector) => {
        const boxes = [...document.querySelectorAll<HTMLElement>(selector)].map((element) => ({
          name: `${element.className} "${element.textContent?.trim().slice(0, 30)}"`,
          box: element.getBoundingClientRect(),
        }));
        const crossed: string[] = [];
        boxes.forEach((a, index) =>
          boxes.slice(index + 1).forEach((b) => {
            const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
            const tall = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
            if (wide > 1 && tall > 1) crossed.push(`${a.name} × ${b.name}`);
          }),
        );
        return crossed;
      }, selector);

    test('at 390px it names its program and week, reads its guide, rests on it and finishes with no name box', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const server = ownServer(coachWorkout());
      await traineeSession(page, { ...server.handlers, ...routinesOn });
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);

      await expect(page.locator('.player-top .eyebrow')).toHaveText('Full Body Starter · Week 1');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Day A');
      await expect(page.locator('.guide-sets')).toHaveText('2 × 10–12 + 1 warm-up set');
      await expect(page.locator('.guide-could-lift')).toHaveText(
        'Pick a weight you could lift about 14 times.',
      );
      await expect(page.locator('.exercise-about .coach-note')).toHaveText('Sit back, chest up.');
      await expect(page.locator('.guide-line')).toHaveText([
        'Guide: warm-up · 10 reps · rest 1:00',
        'Guide: 10–12 reps · about 2 reps left · rest 1:30',
        'Guide: 10–12 reps · about 2 reps left · rest 1:30',
      ]);
      await expect(page.getByText('Target:')).toHaveCount(0);
      // The reps start at the guide's lowest; nothing done before, so no weight (TRN-029 v4).
      const sets = page.locator('.set-card');
      await expect(sets.nth(1).getByRole('spinbutton', { name: 'Actual repetitions' })).toHaveValue(
        '10',
      );
      await expect(sets.nth(1).getByRole('spinbutton', { name: 'Actual weight' })).toHaveValue('');
      await waitForFonts(page);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath('cx11b2-guide-390.png'),
        fullPage: true,
      });

      // ✓ on the warm-up: its guide's rest runs, a minute.
      await sets.nth(0).getByRole('button', { name: 'Log set' }).click();
      await expect(page.locator('[role="timer"]')).toContainText(/0:5\d|1:00/);
      expect(setPuts(server)).toEqual([`PUT ${OWN_ROUTE}/sets/set-goblet-1`]);
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath('cx11b2-rest-390.png') });

      // Finish asks no name: the workout keeps its session's. The guide's reps were never typed, so nothing waits.
      await page.getByRole('button', { name: 'Finish workout' }).click();
      const question = page.getByRole('dialog', { name: 'Finish workout?' });
      await expect(question).toBeVisible();
      await expect(question.getByRole('textbox')).toHaveCount(0);
      await question.getByRole('button', { name: 'Confirm finish' }).click();
      await expect(page.locator('.finish-summary')).toBeVisible();
      expect(server.writes.at(-1)).toEqual({
        route: `POST ${OWN_ROUTE}/complete`,
        body: { version: 4 },
      });
    });

    test('at 360px with 200% text its eyebrow, guide and set lines wrap inside the screen, none over another', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 780 });
      const server = ownServer(coachWorkout());
      await traineeSession(page, server.handlers);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.locator('.guide-sets')).toBeVisible();
      await waitForFonts(page);
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

      await expect(page.locator('.guide-line')).toHaveCount(3);
      const guide =
        '.player-top .eyebrow, .player-top h1, .exercise-heading h2, .guide-sets, .guide-could-lift, .exercise-about .coach-note';
      expect.soft(await pastTheEdge(page, `${guide}, .guide-line`)).toEqual([]);
      expect.soft(await crossing(page, guide)).toEqual([]);
      await page.screenshot({
        path: test.info().outputPath('cx11b2-guide-360-200.png'),
        fullPage: true,
      });
      await accessible(page);
    });
  });

  test.describe('the player’s basics (T5a)', () => {
    const kg = { weightUnitChosen: true };
    const load = (scope: Page | Locator) =>
      scope.getByRole('spinbutton', { name: 'Actual weight', exact: true });
    const reps = (scope: Page | Locator) =>
      scope.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
    const setLogged = (page: Page, setId: string) =>
      page.waitForRequest(
        (request) => request.method() === 'PUT' && request.url().endsWith(`/sets/${setId}`),
      );

    // TB Gym's own space reads a set in plain words (trainee fix plan CX03b2); a coach's client keeps
    // Load, RPE and Reps left (the Workout player's tests above).
    test('at 390px a set reads Weight, and More options How hard and Reps you had left, each box named by its words (CX03b2)', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3));
      await traineeSession(page, server.handlers, kg);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your workout');
      const card = page.locator('.set-card[data-set-id="set-goblet-1"]');
      await expect(card.locator('.set-step label > span')).toHaveText(['Weight (kg)', 'Reps']);
      await expect(load(card)).toBeVisible();
      await expect(card.getByText('Load', { exact: true })).toHaveCount(0);

      await card.getByText('More options').click();
      const rpe = card.getByRole('spinbutton', { name: 'How hard', exact: true });
      const rir = card.getByRole('spinbutton', { name: 'Reps you had left', exact: true });
      await expect(card.locator('.effort label > span')).toHaveText([
        'How hard (optional)',
        'Reps you had left (optional)',
      ]);
      await expect(rpe).toHaveAccessibleDescription('RPE, 5 to 10 in half steps');
      await expect(rir).toHaveAccessibleDescription('0 to 5, in half steps');
      await expect(card.getByRole('spinbutton', { name: 'Actual RPE' })).toHaveCount(0);

      // The refusal says the range in the same words, before anything is sent.
      await load(card).fill('20');
      await reps(card).fill('10');
      await rpe.fill('8.3');
      await expect(rpe).toHaveAttribute('aria-invalid', 'true');
      // Focused, the refused box keeps its red edge in view: the 3px ring sits just inside it (CX45a).
      await rpe.focus();
      await expect(rpe).toHaveCSS('border-top-color', 'rgb(163, 38, 27)');
      await expect(rpe).toHaveCSS('border-top-width', '2px');
      await expect(rpe).toHaveCSS('outline-offset', '-5px');
      await expect(rpe).toHaveCSS('outline-width', '3px');
      await card.getByRole('button', { name: 'Log set' }).click();
      await expect(card.locator('.player-error')).toHaveText(
        'How hard is a number from 5 to 10 in half steps, like 8 or 8.5.',
      );
      await rir.fill('6');
      await card.getByRole('button', { name: 'Log set' }).click();
      await expect(card.locator('.player-error')).toHaveText(
        'Reps you had left is a number from 0 to 5 in half steps, like 2 or 1.5.',
      );
      expect(setPuts(server)).toEqual([]);
      await waitForFonts(page);
      await accessible(page);
    });

    test('at 390px an empty workout’s accent is Add an exercise, Discard stands grey where Finish was, and the picker gives focus back to the add', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const server = ownServer(ownWorkout());
      await traineeSession(page, server.handlers, kg);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();

      const add = page.getByRole('button', { name: 'Add an exercise' });
      const finish = page.getByRole('button', { name: 'Finish workout' });
      await expect(add).toHaveClass(/own-add-first/);
      // An empty workout has nothing to finish: Discard stands grey where Finish was, until an exercise is in (T9c).
      const discard = page
        .locator('.player-actions')
        .getByRole('button', { name: 'Discard workout' });
      await expect(page.locator('.player-actions button')).toHaveText(['Discard workout']);
      await expect(finish).toHaveCount(0);
      await expect(discard).toHaveClass(/discard-button/);
      const accent = await background(add);
      expect(await background(discard)).not.toBe(accent);
      // Its words are in the player's danger colour, drawn for the night.
      await expect(discard).toHaveCSS('color', 'rgb(244, 163, 143)');
      await waitForFonts(page);
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath('t5a-own-empty-390.png') });

      // With an exercise in, the add is the dashed one again, Finish takes the accent, and the picker,
      // however it closed, gave the focus back to the add.
      await add.click();
      const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
      await sheet.getByRole('button', { name: 'Add Goblet squat', exact: true }).click();
      await expect.poll(() => server.writes.length).toBe(2);
      await sheet.getByRole('button', { name: 'Done' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      await expect(add).toBeFocused();
      await expect(add).not.toHaveClass(/own-add-first/);
      await expect(discard).toHaveCount(0);
      await expect(finish).not.toHaveClass(/finish-quiet/);
      await page.mouse.move(0, 0);
      expect(await background(finish)).toBe(accent);
      await accessible(page);
    });

    test('at 390px a set added under a logged one starts from its numbers and says “Same as set 1”', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3));
      await traineeSession(page, server.handlers, kg);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      await expect(page.getByRole('radio', { name: 'kg' })).toBeChecked();
      const first = page.locator('.set-card[data-set-id="set-goblet-1"]');
      // Nothing last time and nothing above it: the first set's line has nothing to show.
      await expect(first.locator('.set-previous')).toHaveText(/^Last time\s*—$/);
      await load(first).fill('22.5');
      await reps(first).fill('8');
      const logged = setLogged(page, 'set-goblet-1');
      await first.getByRole('button', { name: 'Log set' }).click();
      expect((await logged).postDataJSON()).toMatchObject({
        repetitions: 8,
        load: 22.5,
        loadUnit: 'Kilogram',
        isCompleted: true,
        version: 3,
      });
      await expect(first.locator('.logged-set')).toHaveText('22.5 kg × 8');

      // Add set: set 2 holds set 1's numbers, and its line says where they came from.
      await page.getByRole('button', { name: 'Add set' }).click();
      const second = page.locator('.set-card[data-set-id="set-goblet-2"]');
      await expect(second).toBeVisible();
      await expect(load(second)).toHaveValue('22.5');
      await expect(reps(second)).toHaveValue('8');
      const line = second.locator('.set-previous');
      await expect(line).toHaveText('Same as set 1');
      await expect(line).toHaveClass(/set-copied/);
      expect(server.writes.map((write) => write.route)).toEqual([
        `PUT ${OWN_ROUTE}/sets/set-goblet-1`,
        `POST ${OWN_ROUTE}/exercises/perf-goblet/sets`,
      ]);
      await waitForFonts(page);
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath('t5a-own-same-as-set-1-390.png') });

      // A different number typed is no longer set 1's: the line is last time's again.
      await reps(second).fill('6');
      await expect(line).toHaveText(/^Last time\s*—$/);
      await expect(second.locator('.set-copied')).toHaveCount(0);
      await accessible(page);
    });

    test('at 390px ✓ on a set with nothing typed asks for the reps and sends nothing, and a weight alone logs', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3));
      await traineeSession(page, server.handlers, kg);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      await expect(load(page)).toHaveValue('');
      await expect(reps(page)).toHaveValue('');

      await page.getByRole('button', { name: 'Log set' }).click();
      const summary = page.locator('#training-error-summary');
      await expect(page.locator('.set-card .player-error')).toHaveText('Type your reps first.');
      await expect(summary).toHaveText('Type your reps first.');
      await expect(summary).toBeFocused();
      await expect(reps(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(reps(page)).toHaveAttribute('aria-describedby', 'set-error-set-goblet-1');
      await expect(page.locator('.logged-set')).toHaveCount(0);
      await waitForFonts(page);
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath('t5a-own-nothing-typed-390.png') });
      expect(setPuts(server)).toEqual([]);
      expect(server.writes).toEqual([]);

      // A weight alone is something to log.
      await load(page).fill('20');
      await expect(reps(page)).not.toHaveAttribute('aria-invalid');
      const logged = setLogged(page, 'set-goblet-1');
      await page.getByRole('button', { name: 'Log set' }).click();
      const body = (await logged).postDataJSON() as RecordSetActualRequest;
      expect(body).toMatchObject({ load: 20, loadUnit: 'Kilogram', isCompleted: true, version: 3 });
      expect(body.repetitions ?? null).toBeNull();
      // One way of writing a set (CX36b1, L366): a weight alone reads "20 kg".
      await expect(page.locator('.logged-set')).toHaveText('20 kg');
      expect(setPuts(server)).toEqual([`PUT ${OWN_ROUTE}/sets/set-goblet-1`]);
    });

    // The trainee fix plan's CX36b1 (TRN-055): a hold logs in seconds with an added weight or none, cardio in minutes
    // alone, each set written as it was done; Plates shows only on a set of reps whose equipment takes plates.
    test('at 390px a hold logs in seconds and a walk in minutes, each written as done, with no Plates on either (CX36b1)', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const plank = poolExercise('plank', 'Plank', 'None', 'Other', 'Abdominals');
      const walk = poolExercise('incline-walk', 'Incline walk', 'Other', 'Locomotion', 'FullBody');
      const server = ownServer(
        ownWorkout(
          [
            {
              ...ownExercise(plank, 1, [ownSet('plank', 1)]),
              loggedAs: 'Seconds',
              takesPlates: false,
              bodyweight: true,
            },
            {
              ...ownExercise(walk, 2, [ownSet('incline-walk', 1)]),
              loggedAs: 'Minutes',
              takesPlates: true,
              bodyweight: false,
            },
          ],
          3,
        ),
        { pool: [...POOL, plank], own: [walk] },
      );
      await traineeSession(page, server.handlers, kg);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Plank' })).toBeVisible();

      const hold = page.locator('.set-card[data-set-id="set-plank-1"]');
      await expect(hold.locator('.set-step label > span')).toHaveText([
        'Added weight (kg)',
        'Seconds',
      ]);
      const added = hold.getByRole('spinbutton', { name: 'Added weight', exact: true });
      await expect(added).toHaveAttribute('placeholder', 'Bodyweight');
      await expect(hold.getByRole('spinbutton', { name: 'Actual repetitions' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Plates' })).toHaveCount(0);
      await hold.getByText('More options').click();
      await expect(hold.locator('.effort label > span')).toHaveText(['How hard (optional)']);
      await waitForFonts(page);
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath('cx36b1-hold-390.png') });

      // ✓ with no seconds asks for them and sends nothing.
      await hold.getByRole('button', { name: 'Log set' }).click();
      await expect(hold.locator('.player-error')).toHaveText('Type the seconds first.');
      expect(setPuts(server)).toEqual([]);

      await added.fill('10');
      await hold.getByRole('spinbutton', { name: 'Seconds', exact: true }).fill('45');
      const heldSet = setLogged(page, 'set-plank-1');
      await hold.getByRole('button', { name: 'Log set' }).click();
      const holdBody = (await heldSet).postDataJSON() as RecordSetActualRequest;
      expect(holdBody).toMatchObject({
        repetitions: null,
        load: 10,
        loadUnit: 'Kilogram',
        durationSeconds: 45,
        isCompleted: true,
        version: 3,
      });
      await expect(hold.locator('.logged-set')).toHaveText('45 s · 10 kg');

      await page.getByRole('button', { name: 'Next exercise' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Incline walk' })).toBeVisible();
      const cardio = page.locator('.set-card[data-set-id="set-incline-walk-1"]');
      await expect(cardio.locator('.set-step label > span')).toHaveText(['Minutes']);
      await expect(cardio.getByRole('spinbutton', { name: 'Added weight' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Plates' })).toHaveCount(0);
      const minutes = cardio.getByRole('spinbutton', { name: 'Minutes', exact: true });
      await cardio.getByRole('button', { name: 'More minutes' }).click();
      await expect(minutes).toHaveValue('1');
      await minutes.fill('25');
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath('cx36b1-walk-390.png') });
      const walked = setLogged(page, 'set-incline-walk-1');
      await minutes.press('Enter');
      const walkBody = (await walked).postDataJSON() as RecordSetActualRequest;
      expect(walkBody).toMatchObject({
        repetitions: null,
        load: null,
        loadUnit: null,
        rpe: null,
        durationSeconds: 1500,
        isCompleted: true,
      });
      await expect(cardio.locator('.logged-set')).toHaveText('25 min');
      expect(setPuts(server)).toEqual([
        `PUT ${OWN_ROUTE}/sets/set-plank-1`,
        `PUT ${OWN_ROUTE}/sets/set-incline-walk-1`,
      ]);
    });

    test('at 390px a weight far above last time is asked about first: Fix it sends nothing and goes back to the weight, Log it logs it', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const lastTime: PreviousExercisePerformanceView = {
        date: '2026-09-23',
        bestLoad: 80,
        unit: 'Kilogram',
        repetitions: 8,
        rpe: null,
        sets: [{ position: 1, repetitions: 8, load: 80, loadUnit: 'Kilogram', rpe: null }],
      };
      const server = ownServer(
        ownWorkout(
          [{ ...ownExercise(POOL[0], 1, [ownSet('goblet', 1)]), previousPerformance: lastTime }],
          3,
        ),
      );
      await traineeSession(page, server.handlers, kg);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      await expect(page.locator('.set-previous')).toHaveText('Last time 80 kg × 8');
      await expect(load(page)).toHaveValue('80');

      // 800 for 80: a slip of a zero, asked about before anything is sent.
      await load(page).fill('800');
      const logSet = page.getByRole('button', { name: 'Log set' });
      await logSet.click();
      const ask = page.getByRole('dialog', { name: 'Is that right?' });
      await expect(ask).toContainText('800 kg is far above your last 80 kg.');
      await expect(ask.getByRole('button')).toContainText(['Fix it', 'Log it']);
      await expectDark(page, 'Is that right?');
      // The kit's dialog fades in.
      await page.waitForTimeout(600);
      await page.screenshot({ path: test.info().outputPath('t5a-own-far-ask-390.png') });
      await accessible(page);
      expect(setPuts(server)).toEqual([]);

      // Fix it: nothing is sent, the set stays as it was, and its weight is ready to be typed over.
      await ask.getByRole('button', { name: 'Fix it' }).click();
      await expect(ask).toHaveCount(0);
      const box = page.locator('input[data-set-focus="input"][data-set-id="set-goblet-1"]');
      await expect(box).toBeFocused();
      await expect(load(page)).toHaveValue('800');
      await expect(page.locator('.logged-set')).toHaveCount(0);
      expect(setPuts(server)).toEqual([]);

      // Escape is the safe answer too.
      await logSet.click();
      await expect(ask).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(ask).toHaveCount(0);
      await expect(box).toBeFocused();
      expect(setPuts(server)).toEqual([]);

      // Log it logs it as typed.
      await logSet.click();
      const logged = setLogged(page, 'set-goblet-1');
      await ask.getByRole('button', { name: 'Log it' }).click();
      expect((await logged).postDataJSON()).toMatchObject({
        repetitions: 8,
        load: 800,
        loadUnit: 'Kilogram',
        isCompleted: true,
        version: 3,
      });
      await expect(ask).toHaveCount(0);
      await expect(page.locator('.logged-set')).toHaveText('800 kg × 8');
      expect(setPuts(server)).toEqual([`PUT ${OWN_ROUTE}/sets/set-goblet-1`]);
      await accessible(page);
    });

    for (const width of [390, 1440]) {
      test(`at ${width}px one accent ends each exercise: Finish grey before Next exercise, and Finish on the last`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        const server = ownServer(
          ownWorkout(
            [
              ownExercise(POOL[0], 1, [ownSet('goblet', 1)]),
              ownExercise(POOL[1], 2, [ownSet('row', 1)]),
            ],
            4,
          ),
        );
        await traineeSession(page, server.handlers, kg);
        await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
        await page.goto(`/training/today?sessionId=${OWN}`);
        await expect(page.getByText('EXERCISE 1 OF 2')).toBeVisible();
        await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();

        const actions = page.locator('.player-actions button');
        const finish = page.getByRole('button', { name: 'Finish workout' });
        const next = page.getByRole('button', { name: /Next exercise/ });
        await expect(actions).toHaveText(['Finish workout', /^Next exercise\s*→$/]);
        await expect(finish).toHaveClass(/finish-quiet/);
        await expect(next).toHaveClass(/next-button/);
        const quiet = await background(finish);
        const accent = await background(next);
        expect(quiet).not.toBe(accent);
        await waitForFonts(page);
        await accessible(page);
        await page.locator('.player-actions').scrollIntoViewIfNeeded();
        await page.screenshot({ path: test.info().outputPath(`t5a-own-order-first-${width}.png`) });

        await next.click();
        await expect(page.getByText('EXERCISE 2 OF 2')).toBeVisible();
        await expect(
          page.getByRole('heading', { level: 2, name: 'Seated cable row' }),
        ).toBeVisible();
        await expect(actions).toHaveText(['Previous exercise', 'Finish workout']);
        await expect(finish).not.toHaveClass(/finish-quiet/);
        await page.mouse.move(0, 0);
        expect(await background(finish)).toBe(accent);
        expect(await background(page.getByRole('button', { name: 'Previous exercise' }))).toBe(
          quiet,
        );
        await accessible(page);
        await page.locator('.player-actions').scrollIntoViewIfNeeded();
        await page.screenshot({ path: test.info().outputPath(`t5a-own-order-last-${width}.png`) });
      });
    }
  });

  // Trainee fix plan CX34b3 (TRN-060, the coachless review's B15): with no signal, Add set draws a set at once and it
  // is logged on the phone; the last taken away goes with nothing sent; the signal back, one set is added and logged
  // once. By keyboard, at 390 px, at 360 px with 200% text and dark.
  test.describe('Add set with no signal (CX34b3)', () => {
    // The browser logs each refused send itself; anything else still fails through the guard.
    test.use({
      allowedConsoleErrors: {
        patterns: [/ERR_INTERNET_DISCONNECTED .*\/api\/training\/me\/workouts\/own-1/],
      },
    });
    for (const { name, width, height, dark, large } of [
      { name: '390', width: 390, height: 844, dark: false, large: false },
      { name: '360-200', width: 360, height: 800, dark: false, large: true },
      { name: '390-dark', width: 390, height: 844, dark: true, large: false },
    ]) {
      test(`at ${name} two sets added with no signal are drawn at once, the last goes with nothing sent, and the other is added and logged once`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        if (dark) await page.emulateMedia({ colorScheme: 'dark' });
        const goblet = POOL[0];
        const server = ownServer(
          ownWorkout([ownExercise(goblet, 1, [ownSet('goblet', 1, true)])], 2),
        );
        await traineeSession(page, server.handlers, { weightUnitChosen: true });
        await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
        await page.goto(`/training/today?sessionId=${OWN}`);
        await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
        if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
        server.signal(false);
        const cards = page.locator('.set-card');

        const addSet = page.getByRole('button', { name: 'Add set' });
        await addSet.focus();
        await page.keyboard.press('Enter');
        await expect(cards).toHaveCount(2);
        await addSet.focus();
        await page.keyboard.press('Enter');
        await expect(cards).toHaveCount(3);
        await expect(page.locator('.save-status')).toContainText('Set added.');
        await expect(page.locator('#training-error-summary')).toHaveText('');

        for (const card of [cards.nth(1), cards.nth(2)]) {
          await card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('8');
          await card.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('22');
          await card.getByRole('button', { name: 'Log set' }).focus();
          await page.keyboard.press('Enter');
          await expect(card.locator('[data-set-waiting]')).toHaveText(
            'Waiting for a signal. It’s sent by itself.',
          );
        }
        await expect(page.locator('[data-waiting-line]')).toHaveText(
          '2 sets are waiting for a signal. They’re sent by themselves.',
        );
        await accessible(page);
        expect(await pastTheEdge(page, '.set-card, [data-waiting-line]')).toEqual([]);
        // Nothing scrolls sideways.
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await page.screenshot({ path: test.info().outputPath(`cx34b3-waiting-${name}.png`) });

        await page.getByRole('button', { name: 'Remove last set' }).click();
        const ask = page.getByRole('dialog', { name: 'Remove set 3?' });
        await ask.getByRole('button', { name: 'Remove set' }).click();
        await expect(cards).toHaveCount(2);
        await expect(page.locator('[data-waiting-line]')).toHaveText(
          '1 set is waiting for a signal. It’s sent by itself.',
        );
        expect(server.writes).toEqual([]);

        server.signal(true);
        await page.evaluate(() => window.dispatchEvent(new Event('online')));
        await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
        await expect(cards.nth(1).locator('[data-set-waiting]')).toHaveCount(0);
        await expect(cards.nth(1)).toHaveAttribute('data-set-id', 'set-goblet-2');
        await expect(cards.nth(1).locator('.logged-set')).toHaveText('22 kg × 8');
        // One set added and logged once, under the add's one key: the set taken away never went.
        await expect.poll(() => server.writes.length).toBe(2);
        expect(server.writes).toEqual([
          { route: `POST ${OWN_ROUTE}/exercises/perf-goblet/sets`, body: keyed(2) },
          {
            route: `PUT ${OWN_ROUTE}/sets/set-goblet-2`,
            body: expect.objectContaining({
              repetitions: 8,
              load: 22,
              isCompleted: true,
              version: 3,
            }),
          },
        ]);
        expect(server.workout().exercises[0].sets.map((set) => set.isCompleted)).toEqual([
          true,
          true,
        ]);
        await accessible(page);
      });
    }
  });

  test.describe('a change the server refuses', () => {
    test.use({
      allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/training\/me\/workouts\//] },
    });

    test('an exercise refused because the workout moved on says so in the picker, and the next press sends the new version', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const server = ownServer(ownWorkout());
      server.refuseNextAdd();
      await traineeSession(page, server.handlers);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
      const reads = server.todayReads();

      await page.getByRole('button', { name: 'Add an exercise' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
      await sheet.getByRole('button', { name: 'Add Seated cable row', exact: true }).click();
      // The workout is read again, so the words can say it is up to date. They sit with the search,
      // which stays in view while the list scrolls.
      const problem = sheet.locator('.top .problem');
      await expect(problem).toHaveText(
        'This workout changed on another phone or tab. It’s up to date now, so try again.',
      );
      await expect(problem).toHaveAttribute('role', 'alert');
      expect(server.todayReads()).toBe(reads + 1);
      await expect(
        sheet.getByRole('button', { name: 'Add Seated cable row', exact: true }),
      ).toBeVisible();
      await accessible(page);

      const setAdded = page.waitForRequest(
        (request) =>
          request.method() === 'POST' && request.url().endsWith('/exercises/perf-row/sets'),
      );
      await sheet.getByRole('button', { name: 'Add Seated cable row', exact: true }).click();
      await setAdded;
      await expect(sheet.getByRole('button', { name: 'Add Seated cable row again' })).toBeVisible();
      await expect(problem).toHaveCount(0);
      expect(server.writes.map((write) => write.body)).toEqual([
        { exerciseId: 'row', version: 1 },
        { exerciseId: 'row', version: 2 },
        keyed(3),
      ]);
    });
  });
});

/** The picker's row of the exercise named `name`, found by its button while it is not yet added. */
function pickerRow(sheet: Locator, name: string): Locator {
  return sheet
    .locator('li.row')
    .filter({ has: sheet.page().locator(`button.pick[aria-label="Add ${name}"]`) });
}

// Notes plan N9b4, C20's fourth slice: where a trainee trains on their own, an exercise's uploaded video
// plays like a GIF too, in the player and as a thumbnail in the picker, granted only once it is seen.
// The trainee fix plan's T10b (D9): while the house keeps routines, Finish workout? asks the workout's name, and
// the finish screen saves it as a routine, every dialog dark over the player.
// The trainee fix plan's CX14d: the finish in TB Gym's own space says one line, counts its starting line, says what
// comes next after a coach's workout, and asks a logger their days a week once.
test.describe('The finish says what comes next (the trainee fix plan’s CX14d)', () => {
  /** Goblet squat with both sets logged, ready to finish. */
  const logged = () =>
    ownWorkout(
      [ownExercise(POOL[0], 1, [ownSet('goblet', 1, true), ownSet('goblet', 2, true)])],
      3,
    );
  /** Day A of Full Body Starter, started from its session, both sets logged (CX11b2). */
  const coachLogged = (): OwnWorkoutView => ({
    ...logged(),
    name: 'Day A',
    source: coachSourceView(),
  });
  const startingLine: WorkoutStartingLineView = {
    exerciseId: 'goblet',
    exerciseName: 'Goblet squat',
    unit: 'Kilogram',
    setCount: 2,
    repetitions: 10,
    load: 20,
  };
  const summary = (page: Page) => page.getByRole('region', { name: 'Workout summary' });
  async function finish(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Finish workout' }).click();
    await page.getByRole('button', { name: 'Confirm finish' }).click();
    await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
  }
  /** A trainee on Free with no starter and no program, who has given no days a week (CX13a's answers). */
  const logger = (version = 9, kept: { daysPerWeek?: number | null } = {}) =>
    finishedProfile({
      selfDirected: true,
      version,
      answers: {
        experience: 'UnderAYear',
        place: null,
        days: [],
        daysPerWeek: kept.daysPerWeek ?? null,
        daysPerWeekNotSure: false,
        goal: 'GetStronger',
      },
    });
  const finishParts =
    '.finish-summary h2, .finish-summary .finish-line, .finish-summary h3, .start-list li, .start-next, .finish-next, app-finish-days h3, app-finish-days button, app-finish-days p, .finish-home';

  for (const [width, height, text] of [
    [390, 844, ''],
    [360, 780, '32px'],
  ] as const) {
    test(`at ${width}px${text ? ' with 200% text' : ''} a coach’s workout finishes as “Day A done.” with its starting line counted and what comes next`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const server = ownServer(coachLogged(), {
        startingLines: [startingLine],
        finish: {
          starterLetter: 'A',
          next: { date: '2026-10-03', name: 'Full Body Starter', letter: 'B' },
          cameBack: false,
        },
      });
      await traineeSession(page, server.handlers);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      if (text)
        await page.evaluate((size) => (document.documentElement.style.fontSize = size), text);

      await finish(page);

      const done = summary(page);
      await expect(done.getByRole('heading', { level: 2 })).toHaveText('Day A done.');
      await expect(done.locator('.finish-line')).toHaveText('25 min · 2 sets · 1 move');
      await expect(done.locator('[data-stat]')).toHaveCount(0);
      await expect(
        done.getByRole('heading', { name: 'Your starting line: 1 move, 2 sets.' }),
      ).toBeVisible();
      await expect(done.locator('[data-finish-next]')).toHaveText('Next: Saturday · Day B');
      await expect(done.locator('[data-came-back]')).toHaveCount(0);
      // The default profile keeps no answers: nothing is asked.
      await expect(done.getByRole('group', { name: /days a week/ })).toHaveCount(0);
      await waitForFonts(page);
      expect.soft(await pastTheEdge(page, finishParts)).toEqual([]);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx14d-coach-finish-${width}${text ? '-200' : ''}.png`),
        fullPage: true,
      });
    });

    test(`at ${width}px${text ? ' with 200% text' : ''} a logger’s first finish asks their days a week, answered by keyboard`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const server = ownServer(logged(), { startingLines: [startingLine] });
      const sent: unknown[] = [];
      await traineeSession(page, {
        ...server.handlers,
        'GET /api/client-profile/me': (route) => json(route, 200, logger()),
        'PUT /api/client-profile/me/answers': (route) => {
          const body = route.request().postDataJSON() as { daysPerWeek: number | null };
          sent.push(body);
          return json(route, 200, logger(10, { daysPerWeek: body.daysPerWeek }));
        },
      });
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
      if (text)
        await page.evaluate((size) => (document.documentElement.style.fontSize = size), text);

      await finish(page);

      const done = summary(page);
      await expect(done.getByRole('heading', { level: 2 })).toHaveText('Workout done.');
      await expect(done.locator('[data-finish-next]')).toHaveCount(0);
      const group = done.getByRole('group', { name: 'How many days a week do you want to train?' });
      await expect(group.getByRole('button')).toHaveText(['2', '3', '4', 'Not sure yet']);
      for (const row of await group.getByRole('button').all()) {
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
      await waitForFonts(page);
      expect.soft(await pastTheEdge(page, finishParts)).toEqual([]);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx14d-logger-question-${width}${text ? '-200' : ''}.png`),
        fullPage: true,
      });

      // By keyboard: from "Workout done." to the first answer, then the next, and Enter sends it.
      await page.keyboard.press('Tab');
      await expect(group.getByRole('button', { name: '2', exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(group.getByRole('button', { name: '3', exact: true })).toBeFocused();
      await page.keyboard.press('Enter');

      const kept = done.locator('[data-days-kept]');
      await expect(kept).toHaveText('3 days a week. Today counts your week from now.');
      await expect(kept).toBeFocused();
      await expect(group).toHaveCount(0);
      expect(sent).toEqual([
        {
          experience: 'UnderAYear',
          place: null,
          days: null,
          daysPerWeek: 3,
          daysPerWeekNotSure: null,
          goal: 'GetStronger',
          version: 9,
        },
      ]);
      await expect(done.getByRole('link', { name: 'Back to Today' })).toBeVisible();
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx14d-logger-answered-${width}${text ? '-200' : ''}.png`),
        fullPage: true,
      });
    });
  }
});

// The trainee fix plan's CX29b1: a trainee's first finish in TB Gym's own space asks once to put their chosen days in
// their calendar, the file on every browser but Android's, Google's link on Android.
test.describe('The calendar ask at a first finish (the trainee fix plan’s CX29b1)', () => {
  const ANDROID =
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  /** Goblet squat with both sets logged, ready to finish. */
  const logged = () =>
    ownWorkout(
      [ownExercise(POOL[0], 1, [ownSet('goblet', 1, true), ownSet('goblet', 2, true)])],
      3,
    );
  /** A logger on Free who chose Saturday and Monday. */
  const chose = finishedProfile({
    selfDirected: true,
    answers: {
      experience: 'UnderAYear',
      place: null,
      days: ['Monday', 'Saturday'],
      daysPerWeek: 2,
      daysPerWeekNotSure: false,
      goal: 'GetStronger',
    },
  });
  const summary = (page: Page) => page.getByRole('region', { name: 'Workout summary' });
  const ask = (page: Page) =>
    summary(page).getByRole('group', { name: 'Want a reminder before Saturday’s session?' });
  const FILE = `/api/client-profile/me/training-calendar?at=11:00&tenantId=${house.tenantId}`;
  const askParts =
    '.finish-summary h2, app-finish-calendar h3, app-finish-calendar label, app-finish-calendar input, app-finish-calendar a, app-finish-calendar button, app-finish-calendar p, .finish-home';

  /** The workout's finish on Wednesday 30 September 2026: it began at 08:00 UTC, 11:00 in Beirut. */
  async function finishFirst(
    page: Page,
    width: number,
    height: number,
    options: { firstWorkout?: boolean; profile?: ReturnType<typeof finishedProfile> } = {},
  ): Promise<string[]> {
    await page.setViewportSize({ width, height });
    const server = ownServer(logged(), { finish: { firstWorkout: options.firstWorkout ?? true } });
    const files: string[] = [];
    await traineeSession(page, {
      ...server.handlers,
      'GET /api/client-profile/me': (route) => json(route, 200, options.profile ?? chose),
      'GET /api/client-profile/me/training-calendar': (route) => {
        files.push(new URL(route.request().url()).search);
        return route.fulfill({
          status: 200,
          headers: {
            'Content-Type': 'text/calendar; charset=utf-8',
            'Content-Disposition': 'attachment; filename="training.ics"',
            'Cache-Control': 'no-store',
          },
          body: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n',
        });
      },
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    return files;
  }

  async function finish(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Finish workout' }).click();
    await page.getByRole('button', { name: 'Confirm finish' }).click();
    await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
  }

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 780, '200%'],
  ] as const) {
    test(`at ${width}px, ${look}, a first finish asks before Saturday’s session from when the workout began, axe clean`, async ({
      page,
    }) => {
      if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      await finishFirst(page, width, height);
      if (look === '200%')
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

      await finish(page);

      const group = ask(page);
      await expect(group).toBeVisible();
      await expect(group.getByLabel('Session time')).toHaveValue('11:00');
      const add = group.getByRole('link', { name: 'Add to my calendar' });
      await expect(add).toHaveAttribute('href', FILE);
      expect(await add.getAttribute('target')).toBeNull();
      expect(await add.getAttribute('download')).toBeNull();
      await expect(group.getByRole('button', { name: 'Not now' })).toBeVisible();
      // A logger who chose weekdays is never asked a count.
      await expect(summary(page).locator('[data-days-question]')).toHaveCount(0);
      if (look === '200%') {
        // The two stack under the heading, wrapped whole.
        const [first, second] = [
          (await add.boundingBox())!,
          (await group.getByRole('button', { name: 'Not now' }).boundingBox())!,
        ];
        expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
      }
      for (const control of [add, group.getByRole('button', { name: 'Not now' })]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      }
      await waitForFonts(page);
      expect.soft(await pastTheEdge(page, askParts)).toEqual([]);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx29b1-ask-${width}-${look}.png`),
        fullPage: true,
      });
    });
  }

  test('by keyboard: from “Workout done.” to the box, the button and “Not now”, which goes on to Back to Today', async ({
    page,
  }) => {
    await finishFirst(page, 390, 844);
    await finish(page);
    const group = ask(page);
    const box = group.getByLabel('Session time');
    const add = group.getByRole('link', { name: 'Add to my calendar' });

    await page.keyboard.press('Tab');
    await expect(box).toBeFocused();
    // The kit's typed time is one stop (plan §2 rule 8: no picker the browser draws).
    await page.keyboard.press('Tab');
    await expect(add).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(group.getByRole('button', { name: 'Not now' })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(group).toHaveCount(0);
    await expect(summary(page).getByRole('link', { name: 'Back to Today' })).toBeFocused();
    await accessible(page);
  });

  test('the box’s time travels in the address; the press hands the file over and the ask becomes one line', async ({
    page,
  }) => {
    const files = await finishFirst(page, 390, 844);
    await finish(page);
    const group = ask(page);
    const add = group.getByRole('link', { name: 'Add to my calendar' });

    // Typed as a number pad types it, read as the kit reads a time before the box is left.
    await group.getByLabel('Session time').fill('730');
    await expect(add).toHaveAttribute(
      'href',
      `/api/client-profile/me/training-calendar?at=07:30&tenantId=${house.tenantId}`,
    );
    const download = page.waitForEvent('download');
    await add.click();
    expect((await download).suggestedFilename()).toBe('training.ics');

    const line = summary(page).locator('[data-calendar-added]');
    await expect(line).toHaveText('Save the events in your calendar.');
    await expect(line).toBeFocused();
    await expect(group).toHaveCount(0);
    expect(files).toEqual([`?at=07:30&tenantId=${house.tenantId}`]);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx29b1-added.png'), fullPage: true });
  });

  test.describe('on Android', () => {
    test.use({ userAgent: ANDROID });

    test('the button opens Google’s “add event” link in a new tab', async ({ page }) => {
      await finishFirst(page, 390, 844);
      await finish(page);

      const add = ask(page).getByRole('link', { name: 'Add to my calendar' });
      await expect(add).toHaveAttribute('target', '_blank');
      await expect(add).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(add).toHaveAttribute(
        'href',
        'https://calendar.google.com/calendar/render?action=TEMPLATE&text=Training%20%C2%B7%20TB%20Gym' +
          '&dates=20261003T110000%2F20261003T120000&ctz=Asia%2FBeirut' +
          '&recur=RRULE%3AFREQ%3DWEEKLY%3BBYDAY%3DMO%2CSA',
      );
    });
  });

  for (const [who, options] of [
    ['at a second finish', { firstWorkout: false }],
    [
      'of a trainee Max coaches',
      { profile: finishedProfile({ ...chose, coachedByTheHouse: true }) },
    ],
  ] as const) {
    test(`nothing is asked ${who}`, async ({ page }) => {
      await finishFirst(page, 390, 844, options);
      await finish(page);
      await expect(summary(page).getByRole('heading', { level: 2 })).toHaveText('Workout done.');
      await expect(summary(page).locator('app-finish-calendar')).toHaveCount(0);
      await expect(summary(page).locator('[data-days-question]')).toHaveCount(0);
    });
  }
});

// The trainee fix plan's CX29b2: the install moment at a first finish in TB Gym's own space, once the calendar ask is
// answered or at once where none is asked; iOS 26 and 27's steps on an iPhone, Install where the browser offers it.
test.describe('The install moment at a first finish (the trainee fix plan’s CX29b2)', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
  const KEEP = 'Keep TB Gym on your home screen';
  const logged = () =>
    ownWorkout(
      [ownExercise(POOL[0], 1, [ownSet('goblet', 1, true), ownSet('goblet', 2, true)])],
      3,
    );
  /** A logger on Free who chose Saturday and Monday: the calendar ask comes first. */
  const chose = finishedProfile({
    selfDirected: true,
    answers: {
      experience: 'UnderAYear',
      place: null,
      days: ['Monday', 'Saturday'],
      daysPerWeek: 2,
      daysPerWeekNotSure: false,
      goal: 'GetStronger',
    },
  });
  /** A trainee Max coaches: no calendar ask, so the card comes at once. */
  const max = finishedProfile({ ...chose, coachedByTheHouse: true });
  const summary = (page: Page) => page.getByRole('region', { name: 'Workout summary' });
  const calendar = (page: Page) =>
    summary(page).getByRole('group', { name: 'Want a reminder before Saturday’s session?' });
  const card = (page: Page) => summary(page).getByRole('region', { name: KEEP });
  const cardParts =
    '.finish-summary h2, app-install-card h3, app-install-card li, app-install-card p, app-install-card button, .finish-home';

  /** What Chrome fires when a page can be installed, as Me's specs fake it; `prompted` counts the presses. */
  async function offerInstall(page: Page): Promise<void> {
    await page.evaluate(() => {
      const marks = window as unknown as { prompted: number };
      marks.prompted = 0;
      const event = new Event('beforeinstallprompt', { cancelable: true });
      Object.assign(event, {
        prompt: () => {
          marks.prompted += 1;
          return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(event);
    });
  }

  /** The steps as a sighted reader sees them: the words but for those only a screen reader hears. */
  const seenSteps = (page: Page) =>
    card(page)
      .locator('li, .steps-note')
      .evaluateAll((items) =>
        items.map((item) => {
          const copy = item.cloneNode(true) as Element;
          copy.querySelectorAll('.tb-visually-hidden').forEach((part) => part.remove());
          return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
        }),
      );

  async function finishFirst(
    page: Page,
    width: number,
    height: number,
    options: { firstWorkout?: boolean; profile?: ReturnType<typeof finishedProfile> } = {},
  ): Promise<void> {
    await page.setViewportSize({ width, height });
    const server = ownServer(logged(), { finish: { firstWorkout: options.firstWorkout ?? true } });
    await traineeSession(page, {
      ...server.handlers,
      'GET /api/client-profile/me': (route) => json(route, 200, options.profile ?? chose),
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
  }

  async function finish(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Finish workout' }).click();
    await page.getByRole('button', { name: 'Confirm finish' }).click();
    await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
  }

  async function look(page: Page, width: number, kind: string, shade: string): Promise<void> {
    if (shade === '200%') {
      // At 200% text the steps and the buttons wrap whole.
      await expectWordsWhole(card(page).locator('h3, li, p, button'));
    }
    await waitForFonts(page);
    expect.soft(await pastTheEdge(page, cardParts)).toEqual([]);
    await accessible(page);
    await page.screenshot({
      path: test.info().outputPath(`cx29b2-finish-${kind}-${width}-${shade}.png`),
      fullPage: true,
    });
  }

  test.describe('on an iPhone', () => {
    test.use({ userAgent: IPHONE });

    for (const [width, height, shade] of [
      [390, 844, 'light'],
      [390, 844, 'dark'],
      [360, 780, '200%'],
    ] as const) {
      test(`at ${width}px, ${shade}, after the calendar ask’s “Not now” the card shows iOS 26 and 27’s steps and takes focus`, async ({
        page,
      }) => {
        if (shade === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
        await finishFirst(page, width, height);
        if (shade === '200%')
          await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
        await finish(page);

        // The calendar ask first; the card waits for its answer.
        await expect(calendar(page)).toBeVisible();
        await expect(card(page)).toHaveCount(0);
        await calendar(page).getByRole('button', { name: 'Not now' }).click();

        await expect(card(page)).toBeVisible();
        await expect(card(page).getByRole('heading', { level: 3 })).toBeFocused();
        expect(await seenSteps(page)).toEqual([
          'Tap ⋯, then Share',
          'Choose Add to Home Screen',
          'Keep Open as Web App on',
          'Tap Add',
          'If you see a Share button in the bar, tap it instead of ⋯.',
        ]);
        // Heard whole: ⋯ is "More", and the marks are not read.
        await expect(card(page).getByRole('list')).toMatchAriaSnapshot(`
          - list:
            - listitem: Tap More, then Share
            - listitem: Choose Add to Home Screen
            - listitem: Keep Open as Web App on
            - listitem: Tap Add
        `);
        await expect(card(page).getByRole('button')).toHaveText(['Not now']);
        await expect(card(page).getByText('It opens straight to your week.')).toHaveCount(0);
        await look(page, width, 'ios', shade);
      });
    }

    test('by keyboard: the ask’s “Not now” hands focus to the card’s heading, then its “Not now” on to Back to Today', async ({
      page,
    }) => {
      await finishFirst(page, 390, 844);
      await finish(page);

      // From "Workout done.": the box, the calendar's button and its "Not now".
      for (let stop = 0; stop < 3; stop++) await page.keyboard.press('Tab');
      await expect(calendar(page).getByRole('button', { name: 'Not now' })).toBeFocused();
      await page.keyboard.press('Enter');

      const heading = card(page).getByRole('heading', { level: 3 });
      await expect(heading).toBeFocused();
      await page.screenshot({
        path: test.info().outputPath('cx29b2-finish-ios-keyboard-heading.png'),
        fullPage: true,
      });
      await page.keyboard.press('Tab');
      await expect(card(page).getByRole('button', { name: 'Not now' })).toBeFocused();
      await page.keyboard.press('Enter');

      await expect(card(page)).toHaveCount(0);
      await expect(summary(page).getByRole('link', { name: 'Back to Today' })).toBeFocused();
      // "Not now" kept the banner's month on this phone.
      expect(
        await page.evaluate(() => localStorage.getItem('tb.install-banner.dismissed-at')),
      ).not.toBeNull();
      await accessible(page);
    });
  });

  for (const [width, height, shade] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 780, '200%'],
  ] as const) {
    test(`at ${width}px, ${shade}, where the browser installs, a trainee Max coaches meets the card at once and Install asks the browser`, async ({
      page,
    }) => {
      if (shade === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      await finishFirst(page, width, height, { profile: max });
      await offerInstall(page);
      if (shade === '200%')
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await finish(page);

      await expect(summary(page).locator('app-finish-calendar')).toHaveCount(0);
      await expect(card(page)).toBeVisible();
      await expect(card(page).getByText('It opens straight to your week.')).toBeVisible();
      await expect(card(page).getByRole('button')).toHaveText(['Install app', 'Not now']);
      // "Workout done." keeps focus: the card is no arrival.
      await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
      for (const control of [
        card(page).getByRole('button', { name: 'Install app' }),
        card(page).getByRole('button', { name: 'Not now' }),
      ]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await look(page, width, 'prompt', shade);

      await card(page).getByRole('button', { name: 'Install app' }).click();
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { prompted: number }).prompted))
        .toBe(1);
      await expect(card(page)).toHaveCount(0);
      await expect(summary(page).getByRole('link', { name: 'Back to Today' })).toBeFocused();
    });
  }

  test('nothing is offered at a later finish, though the browser could install', async ({
    page,
  }) => {
    await finishFirst(page, 390, 844, { firstWorkout: false, profile: max });
    await offerInstall(page);
    await finish(page);

    await expect(summary(page).getByRole('heading', { level: 2 })).toHaveText('Workout done.');
    await expect(summary(page).locator('app-install-card')).toHaveCount(0);
  });
});

// The trainee fix plan's CX22b: the finish of the starter's last session says the starter is finished, a lift's day 1
// against today, {Coach}'s sentence to everyone who finishes it and the program after it; no card of its own (M9).
test.describe('The starter’s last finish (the trainee fix plan’s CX22b)', () => {
  /** Day B of week 3, the starter's last session, started from its page with both sets logged (CX11b2). */
  const lastSession = (): OwnWorkoutView => ({
    ...ownWorkout(
      [ownExercise(POOL[0], 1, [ownSet('goblet', 1, true), ownSet('goblet', 2, true)])],
      3,
    ),
    name: 'Day B',
    source: coachSourceView(),
  });
  /** The end the finish carries on Wed 30 Sep, the page's day: three house weeks from Thu 17 Sep. */
  const theEnd = () =>
    starterEndView({
      today: '2026-09-30',
      firstWorkoutOn: '2026-09-17',
      lastWorkoutOn: '2026-09-30',
      lines: [
        endLine({
          exerciseId: 'goblet',
          first: { on: '2026-09-17', repetitions: 10, load: 8 },
          last: { on: '2026-09-30', repetitions: 10, load: 12 },
        }),
      ],
    });
  const summary = (page: Page) => page.getByRole('region', { name: 'Workout summary' });
  const endParts =
    '.finish-summary h2, .finish-summary .finish-line, app-program-end p, app-program-end figure, app-program-end figcaption, app-program-end a, .finish-home';
  /** The player on Wed 30 Sep with the last session logged, its finish ending the starter; returns the card's reads. */
  async function openLast(
    page: Page,
    width: number,
    height: number,
    coach: (route: Route) => Promise<void> | void = (route) =>
      json(route, 200, { firstName: 'Joelle', lineOne: null, lineTwo: null }),
  ): Promise<string[]> {
    const coachReads: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/house/coach') coachReads.push(request.url());
    });
    await page.setViewportSize({ width, height });
    const server = ownServer(lastSession(), {
      finish: { starterLetter: 'B', next: null, cameBack: false, programEnd: theEnd() },
    });
    await traineeSession(page, { ...server.handlers, 'GET /api/house/coach': coach });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    return coachReads;
  }
  async function finish(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Finish workout' }).click();
    await page.getByRole('button', { name: 'Confirm finish' }).click();
    await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
  }

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 780, '200%'],
  ] as const) {
    test(`at ${width}px, ${look}, the last finish reads “Full Body Starter finished.”, the lift’s day 1 against today, Joelle’s sentence and “See Strength Base 1”, axe clean`, async ({
      page,
    }) => {
      if (look === 'dark') await page.emulateMedia({ colorScheme: 'dark' });
      const coachReads = await openLast(page, width, height);
      if (look === '200%')
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

      await finish(page);

      const done = summary(page);
      const heading = done.getByRole('heading', { level: 2 });
      await expect(heading).toHaveText('Full Body Starter finished.');
      await expect(heading.locator('em')).toHaveText('finished.');
      await expect(heading.locator('bdi')).toHaveAttribute('dir', 'auto');
      const end = done.locator('app-program-end');
      await expect(end.locator('[data-end-line]')).toHaveText(
        'Goblet squat: 8 kg × 10 on day 1, 12 kg × 10 today',
      );
      await expect(end.locator('[data-end-coach] blockquote')).toHaveText(
        'Three weeks ago these moves were new. Now they’re yours.',
      );
      await expect(end.locator('[data-end-coach] figcaption')).toHaveText(
        '— Joelle, to everyone who finishes it',
      );
      const next = end.getByRole('link', { name: 'See Strength Base 1', exact: true });
      await expect(next).toHaveAttribute(
        'href',
        '/training/house-programs/listing-strength-base-1',
      );
      // The end sits right under the one line, and says nothing of what comes next itself.
      const line = (await done.locator('.finish-line').boundingBox())!;
      const part = (await end.boundingBox())!;
      expect(part.y).toBeGreaterThanOrEqual(line.y + line.height - 1);
      await expect(done.locator('[data-finish-next]')).toHaveCount(0);
      // No card of its own (M9), and nothing counted up.
      await expect(page.locator('app-share-teaser')).toHaveCount(0);
      await expect(done).not.toContainText(/streak|%|Program complete/);
      expect(coachReads).toHaveLength(1);
      await waitForFonts(page);
      expect.soft(await pastTheEdge(page, endParts)).toEqual([]);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx22b-last-finish-${width}-${look}.png`),
        fullPage: true,
      });
    });
  }

  test('by keyboard, from the focused heading to “See Strength Base 1”', async ({ page }) => {
    await openLast(page, 390, 844);
    await finish(page);

    const next = summary(page).getByRole('link', { name: 'See Strength Base 1', exact: true });
    for (let step = 0; step < 6; step += 1) {
      await page.keyboard.press('Tab');
      if (await next.evaluate((link) => link === document.activeElement)) break;
    }
    await expect(next).toBeFocused();
    await page.screenshot({
      path: test.info().outputPath('cx22b-last-finish-keyboard-390.png'),
      fullPage: true,
    });
  });

  test('with {Coach}’s card empty, the sentence stands unlabelled', async ({ page }) => {
    await openLast(page, 390, 844, (route) => route.fulfill({ status: 204 }));
    await finish(page);

    const coach = summary(page).locator('app-program-end [data-end-coach]');
    await expect(coach.locator('blockquote')).toHaveText(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    await expect(coach.locator('figcaption')).toHaveCount(0);
    await accessible(page);
  });
});

test.describe('A rest after each set of one’s own (the trainee fix plan’s CX12)', () => {
  /** Mid-session on the house's day: every rest is read against this instant, which only the test moves. */
  const T0 = new Date('2026-09-30T08:10:00Z').getTime();
  const chip = (page: Page) => page.locator('.exercise-actions app-menu.rest-length button.chip');
  const timer = (page: Page) => page.getByRole('timer');

  for (const width of [390, 1440]) {
    test(`rests 1:30 after a set, and the exercise’s chip sets the next rest: 2:00, then none, at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const server = ownServer(
        ownWorkout(
          [
            ownExercise(POOL[0], 1, [
              ownSet('goblet', 1),
              ownSet('goblet', 2),
              ownSet('goblet', 3),
            ]),
          ],
          2,
        ),
      );
      await traineeSession(page, server.handlers, { weightUnitChosen: true });
      await page.clock.setFixedTime(T0);
      await page.goto(`/training/today?sessionId=${OWN}`);
      await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();

      // The chip comes first among the exercise's tools, 44 px for a thumb, reading the length until chosen.
      await expect(chip(page)).toHaveText('Rest 1:30');
      await expect(page.locator('.exercise-actions > :first-child')).toHaveClass(/rest-length/);
      expect((await chip(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);

      await page.getByRole('spinbutton', { name: 'Actual weight', exact: true }).first().fill('20');
      await page
        .getByRole('spinbutton', { name: 'Actual repetitions', exact: true })
        .first()
        .fill('10');
      await page.getByRole('button', { name: 'Log set' }).first().click();
      await expect(timer(page)).toContainText('1:30');
      await expect(page.locator('.logged-set')).toHaveCount(1);
      await waitForFonts(page);
      await page.screenshot({ path: test.info().outputPath(`cx12-rest-${width}.png`) });
      await page.getByRole('button', { name: 'Skip' }).click();
      await expect(timer(page)).toHaveCount(0);

      // The eight lengths, the current one marked; axe with the list open.
      await chip(page).click();
      const list = page.locator(`#${await chip(page).getAttribute('aria-controls')}`);
      await expect(list.locator('.item-title')).toHaveText([
        'No timer',
        '0:30',
        '1:00',
        '1:30',
        '2:00',
        '3:00',
        '4:00',
        '5:00',
      ]);
      await expect(list.locator('[aria-current="true"] .item-title')).toHaveText('1:30');
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath(`cx12-chip-open-${width}.png`) });
      await list.getByRole('button', { name: '2:00' }).click();
      await expect(chip(page)).toHaveText('Rest 2:00');
      await expect(chip(page)).toBeFocused();

      // The next set rests 2:00.
      await page.getByRole('button', { name: 'Log set' }).first().click();
      await expect(page.locator('.logged-set')).toHaveCount(2);
      await expect(timer(page)).toContainText('2:00');
      await page.getByRole('button', { name: 'Skip' }).click();

      // "No timer": the next set rests nowhere.
      await chip(page).click();
      await list.getByRole('button', { name: 'No timer' }).click();
      await expect(chip(page)).toHaveText('No rest timer');
      await page.getByRole('button', { name: 'Log set' }).first().click();
      await expect(page.locator('.logged-set')).toHaveCount(3);
      await expect(timer(page)).toHaveCount(0);
      // Nothing about a rest is sent: only the three sets.
      expect(server.writes.map((write) => write.route)).toEqual([
        `PUT ${OWN_ROUTE}/sets/set-goblet-1`,
        `PUT ${OWN_ROUTE}/sets/set-goblet-2`,
        `PUT ${OWN_ROUTE}/sets/set-goblet-3`,
      ]);
      await accessible(page);

      if (width === 390) {
        // At 360 px with 200% text the chip wraps inside the tools' row, nothing past the edge.
        await page.setViewportSize({ width: 360, height: 800 });
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
        await chip(page).scrollIntoViewIfNeeded();
        expect(await pastTheEdge(page, '.exercise-actions, .exercise-actions *')).toEqual([]);
        await accessible(page);
        await page.screenshot({ path: test.info().outputPath('cx12-chip-360-200.png') });
        await chip(page).click();
        await expect(list).toBeVisible();
        await accessible(page);
        await page.screenshot({ path: test.info().outputPath('cx12-chip-open-360-200.png') });
      }
    });
  }

  test('counts down on the plate as “Continue your workout, resting”, and a tap opens the player on its exercise', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const server = ownServer(
      ownWorkout(
        [
          ownExercise(POOL[0], 1, [ownSet('goblet', 1)]),
          ownExercise(POOL[1], 2, [ownSet('row', 1)]),
        ],
        2,
      ),
    );
    await traineeSession(page, { ...server.handlers, ...traineeToday }, { weightUnitChosen: true });
    await page.clock.setFixedTime(T0);
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await page.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('10');
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(timer(page)).toContainText('1:30');
    // The rest follows the exercise shown.
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Seated cable row' })).toBeVisible();

    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await expect(page).toHaveURL('/');
    const plate = page.locator('app-client-tabs app-today-plate a.plate');
    await expect(plate).toHaveAttribute('data-look', 'resting');
    await expect(plate).toHaveAttribute('aria-label', 'Continue your workout, resting');
    await expect(plate).toHaveAttribute(
      'href',
      `/training/today?sessionId=${OWN}&exercise=perf-row`,
    );
    await expect(page.locator('app-client-tabs .p-time')).toHaveText('1:30');
    await page.clock.setFixedTime(T0 + 30_000);
    await expect(page.locator('app-client-tabs .p-time')).toHaveText('1:00');
    await expect(plate).toHaveAttribute('aria-label', 'Continue your workout, resting');
    await waitForFonts(page);
    await page.screenshot({
      path: test.info().outputPath('cx12-plate-resting-390.png'),
      clip: { x: 0, y: 844 - 220, width: 390, height: 220 },
    });

    await plate.click();
    await expect(page).toHaveURL(new RegExp(`/training/today\\?sessionId=${OWN}`));
    await expect(page.getByRole('heading', { level: 2, name: 'Seated cable row' })).toBeVisible();
    await expect(timer(page)).toContainText('1:00');
  });
});

test.describe('Routines at the finish (T10b)', () => {
  for (const [width, large] of [
    [390, false],
    [390, true],
    [1440, false],
  ] as const) {
    test(`at ${width}px${large ? ' at 200% text' : ''} Finish workout? asks the name, and the finish screen saves the workout as a routine`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const server = ownServer(
        ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1, true)])], 3),
      );
      const saves: unknown[] = [];
      await traineeSession(page, {
        ...server.handlers,
        'GET /api/training/me/routines': (route) => json(route, 200, routinesView([])),
        'POST /api/training/me/routines': (route) => {
          saves.push(route.request().postDataJSON());
          return json(route, 200, routineView({ name: 'Push day' }));
        },
      });
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto('/training/today');
      // The eyebrow is drawn only once the workout of one's own is: the title reads Your workout before it too.
      await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your workout');
      await waitForFonts(page);
      if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const suffix = `${width}${large ? '-200' : ''}`;

      await page.getByRole('button', { name: 'Finish workout' }).click();
      const question = page.getByRole('dialog', { name: 'Finish workout?' });
      await expect(question.locator('.message')).toHaveText('1 of 1 sets logged.');
      const name = question.getByRole('textbox', { name: 'Name this workout (optional)' });
      await expect(name).toHaveValue('');
      await expectDark(page, 'Finish workout?');
      await name.fill('Push day');
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath(`t10b-finish-question-${suffix}.png`) });
      const finished = page.waitForRequest(
        (request) => request.method() === 'POST' && request.url().endsWith(`${OWN_ROUTE}/complete`),
      );
      await question.getByRole('button', { name: 'Confirm finish' }).click();
      expect((await finished).postDataJSON()).toEqual({ version: 3, name: 'Push day' });

      const summary = page.getByRole('region', { name: 'Workout summary' });
      await expect(summary.locator(':scope > p[dir="auto"]')).toHaveText('Push day');
      const save = summary.getByRole('button', { name: 'Save as a routine' });
      await expect(save).toBeVisible();
      expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`t10b-finish-summary-${suffix}.png`),
        fullPage: true,
      });

      await save.click();
      const sheet = page.getByRole('dialog', { name: 'Save as a routine' });
      await expectDark(page, 'Save as a routine');
      await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('Push day');
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`t10b-finish-save-sheet-${suffix}.png`),
      });
      await sheet.getByRole('button', { name: 'Save routine' }).click();
      await expect(sheet).toHaveCount(0);
      await expect(
        summary.getByText('Saved as a routine. Start it from Today or Training.'),
      ).toBeVisible();
      expect(saves).toEqual([{ name: 'Push day', fromWorkoutId: OWN }]);
    });
  }
});

// The trainee fix plan's CX21b2: at the finish of a workout of one's own, on Free, how many routines are saved before
// the limit, and at the limit what Pro keeps and costs in Save's place. The finish is always dark.
test.describe('What Free keeps of routines, at the finish (CX21b2)', () => {
  const threeKept = () =>
    routinesView([
      routineView(),
      routineView({ routineId: 'routine-2' }),
      routineView({ routineId: 'routine-3' }),
    ]);
  /** Pro at USD 10 for 5 weeks before paying opens, as the shelf's cards say it. */
  const proBeforePaying = () =>
    housePlansView({
      asksOpen: false,
      whishNumber: null,
      plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
      contact: null,
    });

  /** A finished workout of one's own at `width` px, the routines read answering `routines`. */
  async function finish(
    page: Page,
    width: number,
    routines: ReturnType<typeof routinesView>,
    more: Record<string, (route: Route) => Promise<void> | void> = {},
  ) {
    await page.setViewportSize({ width, height: 844 });
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1, true)])], 3));
    await traineeSession(page, {
      ...server.handlers,
      'GET /api/training/me/routines': (route) => json(route, 200, routines),
      ...more,
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/training/today');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await waitForFonts(page);
    await page.getByRole('button', { name: 'Finish workout' }).click();
    await page
      .getByRole('dialog', { name: 'Finish workout?' })
      .getByRole('button', { name: 'Confirm finish' })
      .click();
    return page.getByRole('region', { name: 'Workout summary' });
  }

  for (const width of [320, 390]) {
    test(`at ${width}px the finish counts the routines saved under Save as a routine`, async ({
      page,
    }) => {
      const summary = await finish(page, width, routinesView([]));
      const save = summary.getByRole('button', { name: 'Save as a routine' });
      const count = summary.locator('[data-routine-count]');
      await expect(count).toHaveText('Routines saved: 0 of 3');
      expect((await count.boundingBox())!.y).toBeGreaterThan((await save.boundingBox())!.y);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx21b2-finish-count-${width}.png`),
        fullPage: true,
      });
    });

    test(`at ${width}px at Free’s limit the finish says what Pro keeps and costs, and Back to Today stays where it stood`, async ({
      page,
    }) => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const summary = await finish(page, width, threeKept(), {
        'GET /api/house-plans/me': async (route) => {
          await held;
          return json(route, 200, proBeforePaying());
        },
      });

      // The sentence at once, before the plans answer; the price's place is held meanwhile.
      await expect(summary.locator('[data-routine-limit]')).toHaveText(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
      await expect(summary.getByRole('button', { name: 'Save as a routine' })).toHaveCount(0);
      // Held at two lines of the price's size while empty.
      expect((await summary.locator('[data-routine-price]').boundingBox())!.height).toBeGreaterThan(
        40,
      );
      await expect(summary.locator('[data-price-line]')).toHaveCount(0);
      const home = summary.getByRole('link', { name: 'Back to Today' });
      const before = (await home.boundingBox())!;

      release();
      await expect(summary.locator('[data-price-line]')).toHaveText(
        'With Pro · USD 10 for 5 weeks · paying opens soon',
      );
      await expect(summary.locator('[data-get-pro]')).toHaveCount(0);
      const after = (await home.boundingBox())!;
      expect(after.y).toBe(before.y);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx21b2-finish-limit-${width}.png`),
        fullPage: true,
      });
    });
  }
});

// The trainee fix plan's T11b (D4): while the house keeps exercises of one's own on, the picker lists the trainee's
// own above TB Gym's, and "Can't find it? Add your own exercise" opens a sheet, dark over the player, whose new
// exercise goes into the workout at once.
test.describe('Exercises of one’s own in the picker (T11b)', () => {
  /** An exercise of one's own as a workout takes it: a name alone, no equipment, muscles, words or demo. */
  const own = (id: string, name: string): PoolExerciseView => ({
    ...poolExercise(id, name, 'Other', 'Other', 'Abdominals'),
    muscles: [],
  });
  const SLED = own('sled', 'Sled push');
  const ZERCHER = own('zercher', 'Zercher squat');

  for (const [width, large] of [
    [390, false],
    [390, true],
    [1440, false],
  ] as const) {
    test(`at ${width}px${large ? ' at 200% text' : ''} the picker lists them above TB Gym’s, and one made in its sheet goes into the workout`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3), {
        own: [SLED, ZERCHER],
      });
      const adds: unknown[] = [];
      await traineeSession(page, {
        ...server.handlers,
        'GET /api/exercise-library/me/own': (route) =>
          json(
            route,
            200,
            ownExercisesList([
              keptOwnExercise('Sled push', { exerciseId: 'sled', type: 'Conditioning' }),
            ]),
          ),
        'POST /api/exercise-library/me/own': (route) => {
          adds.push(route.request().postDataJSON());
          return json(route, 200, keptOwnExercise('Zercher squat', { exerciseId: 'zercher' }));
        },
      });
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto('/training/today');
      // The eyebrow is drawn only once the workout of one's own is: the title reads Your workout before it too.
      await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your workout');
      await waitForFonts(page);
      if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const suffix = `${width}${large ? '-200' : ''}`;

      await page.getByRole('button', { name: 'Add an exercise' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
      await expect(sheet.getByRole('heading', { level: 3 })).toHaveText([
        'Your exercises',
        'TB Gym’s exercises',
      ]);
      await expect(sheet.locator('[data-own-list] .name')).toHaveText(['Sled push']);
      await expect(sheet.locator('[data-own-list] .detail')).toHaveText(['Conditioning']);
      await expect(sheet.locator('[data-library-list] button.pick')).toHaveCount(2);
      await expect(sheet.locator('[data-own-offer]')).toContainText('Can’t find it?');
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath(`t11b-picker-${suffix}.png`) });
      const picker =
        '[role="dialog"], .tb-modal__body, app-pool-picker li, app-pool-picker button, app-pool-picker .name, app-pool-picker .detail, app-pool-picker h3, app-own-exercise-offer, app-own-exercise-offer p';
      if (large) expect.soft(await pastTheEdge(page, picker)).toEqual([]);

      // One of one's own, pressed, goes in as any exercise does, with its one empty set.
      const sledSet = page.waitForRequest(
        (request) =>
          request.method() === 'POST' && request.url().endsWith('/exercises/perf-sled/sets'),
      );
      await sheet.getByRole('button', { name: 'Add Sled push', exact: true }).click();
      await sledSet;
      await expect(sheet.locator('p.tb-visually-hidden[role="status"]')).toHaveText(
        'Sled push added.',
      );

      // A search that finds nothing of TB Gym's: "Can't find it?" opens the sheet with what was searched for.
      await sheet.getByRole('searchbox', { name: 'Search exercises' }).fill('zercher');
      await expect(sheet.getByText('No exercise matches “zercher”.')).toBeVisible();
      await sheet.getByRole('button', { name: 'Add your own exercise' }).click();
      const added = page.getByRole('dialog', { name: 'Add your own exercise' });
      await expectDark(page, 'Add your own exercise');
      await expect(added.getByRole('textbox', { name: 'Name' })).toHaveValue('zercher');
      await expect(
        added.getByText('Only you can pick it. It isn’t added to TB Gym’s exercises.'),
      ).toBeVisible();
      await expect(added.locator('[data-own-used]')).toHaveText('1 of 7 used');
      // How it is logged starts on reps and weight (CX36b2, L369).
      await expect(kitSelect(added, 'How you log it').locator('.value')).toHaveText(
        'Reps and weight',
      );
      await added.getByRole('textbox', { name: 'Name' }).fill('Zercher squat');
      await accessible(page);
      await page.screenshot({ path: test.info().outputPath(`t11b-add-sheet-${suffix}.png`) });
      if (large) {
        expect
          .soft(
            await pastTheEdge(
              page,
              '.tb-modal__body, .tb-modal__footer, .tb-modal__footer button, app-own-exercise p, app-own-exercise input',
            ),
          )
          .toEqual([]);
      }

      const zercherSet = page.waitForRequest(
        (request) =>
          request.method() === 'POST' && request.url().endsWith('/exercises/perf-zercher/sets'),
      );
      await added.getByRole('button', { name: 'Add exercise' }).click();
      await zercherSet;
      await expect(added).toHaveCount(0);
      // Its row in the picker takes focus, said as added again now that it is in the workout.
      await expect(sheet.getByRole('button', { name: 'Add Zercher squat again' })).toBeFocused();
      expect(adds).toEqual([{ name: 'Zercher squat', type: 'Strength', logging: 'Reps' }]);
      await expect(sheet.locator('[data-own-list] .name')).toHaveText(['Zercher squat']);
      await expect(sheet.locator('[data-own-list] .mark.added')).toHaveText('Added');
      await expect(sheet.locator('p.tb-visually-hidden[role="status"]')).toHaveText(
        'Zercher squat added.',
      );
      expect(
        server.writes
          .filter((write) => write.route === `POST ${OWN_ROUTE}/exercises`)
          .map((write) => write.body),
      ).toEqual([
        { exerciseId: 'sled', version: 3 },
        { exerciseId: 'zercher', version: 5 },
      ]);
      // The pool's own read never lists one of one's own.
      expect(server.poolReads.every((read) => !read.includes('own'))).toBe(true);
      await accessible(page);
    });
  }

  // CX36b2 (L369): the sheet asks how one's own is logged, under Type; a walk made there is sent in minutes.
  test('at 390px a walk made in the sheet is sent logged in minutes, chosen under Type', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const TREADMILL = own('treadmill', 'Treadmill walk');
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3), {
      own: [SLED, TREADMILL],
    });
    const adds: unknown[] = [];
    await traineeSession(page, {
      ...server.handlers,
      'GET /api/exercise-library/me/own': (route) =>
        json(
          route,
          200,
          ownExercisesList([
            keptOwnExercise('Sled push', { exerciseId: 'sled', type: 'Conditioning' }),
          ]),
        ),
      'POST /api/exercise-library/me/own': (route) => {
        const body = route.request().postDataJSON() as Pick<
          OwnExerciseView,
          'name' | 'type' | 'logging'
        >;
        adds.push(body);
        return json(
          route,
          200,
          keptOwnExercise(body.name, {
            exerciseId: 'treadmill',
            type: body.type,
            logging: body.logging,
          }),
        );
      },
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/training/today');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await waitForFonts(page);

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await sheet.getByRole('searchbox', { name: 'Search exercises' }).fill('treadmill');
    await sheet.getByRole('button', { name: 'Add your own exercise' }).click();
    const added = page.getByRole('dialog', { name: 'Add your own exercise' });
    await added.getByRole('textbox', { name: 'Name' }).fill('Treadmill walk');
    await chooseOption(added, 'Type', 'Conditioning');
    await chooseOption(added, 'How you log it', 'Minutes (cardio)');
    await expect(kitSelect(added, 'How you log it').locator('.value')).toHaveText(
      'Minutes (cardio)',
    );
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx36b2-add-walk-390.png') });

    const walkSet = page.waitForRequest(
      (request) =>
        request.method() === 'POST' && request.url().endsWith('/exercises/perf-treadmill/sets'),
    );
    await added.getByRole('button', { name: 'Add exercise' }).click();
    await walkSet;
    await expect(added).toHaveCount(0);
    expect(adds).toEqual([{ name: 'Treadmill walk', type: 'Conditioning', logging: 'Minutes' }]);
  });

  // CX47c2 (L330): the picker's box says "Search", which 200% text no longer cuts at 360 px; its name stays whole.
  test('at 360px with 200% text the picker’s box says “Search”, whole, and keeps its name', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3), {
      own: [SLED],
    });
    await traineeSession(page, {
      ...server.handlers,
      'GET /api/exercise-library/me/own': (route) =>
        json(
          route,
          200,
          ownExercisesList([
            keptOwnExercise('Sled push', { exerciseId: 'sled', type: 'Conditioning' }),
          ]),
        ),
    });
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/training/today');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await waitForFonts(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    const search = sheet.getByRole('searchbox', { name: 'Search exercises' });
    await expect(search).toHaveAttribute('placeholder', 'Search');
    // The placeholder drawn in the box's font fits inside its padding.
    const room = await search.evaluate((input: HTMLInputElement) => {
      const style = getComputedStyle(input);
      const context = document.createElement('canvas').getContext('2d')!;
      context.font = style.font;
      return {
        text: context.measureText(input.placeholder).width,
        box:
          input.clientWidth -
          parseFloat(style.paddingInlineStart) -
          parseFloat(style.paddingInlineEnd),
      };
    });
    expect(room.text, '“Search” fits its box').toBeLessThanOrEqual(room.box);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx47c2-picker-search-360-200.png') });
  });

  // CX35b1 (L343, L344): Arabic typed in the picker's box sits right to left, and a search that finds nothing
  // says what to try in plain words, whole at 200% text.
  test('at 360px with 200% text the picker sets Arabic right to left and says what to try when nothing matches', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3));
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto('/training/today');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await waitForFonts(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    const search = sheet.getByRole('searchbox', { name: 'Search exercises' });
    await expect(search).toHaveAttribute('dir', 'auto');
    await search.fill('ارجل');
    await expect(sheet.getByText('No exercise matches “ارجل”.')).toBeVisible();
    // Sent as typed; the box draws it from the right.
    expect(server.poolReads.at(-1)).toBe(
      new URLSearchParams({ skip: '0', take: '50', query: 'ارجل' }).toString(),
    );
    expect(await search.evaluate((input) => getComputedStyle(input).direction)).toBe('rtl');
    // The magnifier keeps its room on the page's start side, so the browser's clear button never covers it.
    const room = await search.evaluate((input) => {
      const icon = input.parentElement!.querySelector('app-icon')!.getBoundingClientRect();
      return {
        icon: icon.right - input.getBoundingClientRect().left,
        padding: parseFloat(getComputedStyle(input).paddingLeft),
      };
    });
    expect(room.icon, 'the icon sits inside the box’s left padding').toBeLessThanOrEqual(
      room.padding,
    );
    const hint = sheet.getByText('Try a body part, like legs, or a move, like squat.');
    await expect(hint).toBeVisible();
    expect(await pastTheEdge(page, '.note, .note p, .note button')).toEqual([]);
    // Its lines break between words only.
    await expectWordsWhole(sheet.locator('.note p'));
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx35b1-picker-no-match-360-200.png') });
  });
});

// The trainee fix plan's CX21b3: at the limit of exercises of one's own, "Manage your exercises" under the limit's
// sentence opens "Your exercises" over the picker, where one is removed in place, and "Add your own exercise" comes
// back with the name searched for (L274 to L277).
test.describe('“Manage your exercises” at the limit, in the picker (CX21b3)', () => {
  test.use({
    allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/exercise-library\/me\/own\//] },
  });
  const ZERCHER: PoolExerciseView = {
    ...poolExercise('zercher', 'Zercher squat', 'Other', 'Other', 'Abdominals'),
    muscles: [],
  };
  /** Seven of one's own, the owner's number (D4), in the server's order of name. */
  const SEVEN = [
    keptOwnExercise('Battle ropes', { exerciseId: 'ropes', type: 'Conditioning' }),
    keptOwnExercise('Couch stretch', { exerciseId: 'couch', type: 'Mobility' }),
    keptOwnExercise('Farmer carry', { exerciseId: 'carry' }),
    keptOwnExercise('Landmine press', { exerciseId: 'landmine', version: 2 }),
    keptOwnExercise('Nordic curl', { exerciseId: 'nordic' }),
    keptOwnExercise('Sled push', { exerciseId: 'sled', type: 'Conditioning', version: 3 }),
    keptOwnExercise('Tibialis raise', { exerciseId: 'tibialis' }),
  ];
  const BOTH = [
    'Workouts you did with it stay in your history.',
    'Routines that have it start without it.',
  ];

  /** Tab, as a keyboard alone would, until `target` holds focus. */
  async function tabTo(page: Page, target: Locator): Promise<void> {
    for (let step = 0; step < 30; step += 1) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(target).toBeFocused();
  }

  for (const [width, large] of [
    [390, false],
    [390, true],
    [1440, false],
  ] as const) {
    test(`at ${width}px${large ? ' at 200% text' : ''} “Manage your exercises” removes one in place, by keyboard too, and “Add your own exercise” comes back`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 3), {
        own: [ZERCHER],
      });
      let kept = [...SEVEN];
      let listReads = 0;
      const deletes: { id: string; body: unknown }[] = [];
      const adds: unknown[] = [];
      const handlers: Record<string, (route: Route) => Promise<void> | void> = {
        ...server.handlers,
        'GET /api/exercise-library/me/own': (route) => {
          listReads += 1;
          return json(route, 200, ownExercisesList(kept));
        },
        // A routine of theirs names the sled push: its question says the routine starts without it.
        'GET /api/training/me/routines': (route) =>
          json(
            route,
            200,
            routinesView([
              routineView({
                name: 'Pull day',
                exercises: [routineExerciseView({ exerciseId: 'sled', exerciseName: 'Sled push' })],
              }),
            ]),
          ),
        'POST /api/exercise-library/me/own': (route) => {
          adds.push(route.request().postDataJSON());
          const made = keptOwnExercise('Zercher squat', { exerciseId: 'zercher' });
          kept = [...kept, made];
          return json(route, 200, made);
        },
      };
      for (const item of SEVEN) {
        handlers[`DELETE /api/exercise-library/me/own/${item.exerciseId}`] = (route) => {
          const body = route.request().postDataJSON() as { version: number };
          deletes.push({ id: item.exerciseId, body });
          if (item.exerciseId === 'landmine' && body.version === 2) {
            // Renamed on another phone meanwhile: its version moved on.
            kept = kept.map((each) =>
              each.exerciseId === 'landmine' ? { ...each, version: 5 } : each,
            );
            return json(route, 409, { code: 'concurrency_conflict', title: 'Changed elsewhere.' });
          }
          kept = kept.filter((each) => each.exerciseId !== item.exerciseId);
          return route.fulfill({ status: 204 });
        };
      }
      await traineeSession(page, handlers);
      await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
      await page.goto('/training/today');
      await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
      await waitForFonts(page);
      if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      const suffix = `${width}${large ? '-200' : ''}`;
      const sheetParts =
        '.tb-modal__body, .tb-modal__footer, .tb-modal__footer button, app-own-exercises p, app-own-exercises li, app-own-exercises button, app-own-exercises .name, app-own-exercises h3';

      // A search nobody's exercise matches, at the limit: the sentence, and the way out of it under it.
      await page.getByRole('button', { name: 'Add an exercise' }).click();
      const picker = page.getByRole('dialog', { name: 'Add an exercise' });
      await picker.getByRole('searchbox', { name: 'Search exercises' }).fill('zercher');
      await expect(picker.getByText('No exercise matches “zercher”.')).toBeVisible();
      await expect(picker.locator('[data-own-limit]')).toHaveText(
        'You can keep 7 exercises of your own. Remove one to add another.',
      );
      await expect(picker.getByRole('button', { name: 'Add your own exercise' })).toHaveCount(0);
      const manage = picker.getByRole('button', { name: 'Manage your exercises' });
      await expect(manage).toHaveAttribute('aria-haspopup', 'dialog');
      await axeClean(page);
      await page.screenshot({ path: test.info().outputPath(`cx21b3-limit-${suffix}.png`) });
      if (large) {
        expect
          .soft(
            await pastTheEdge(
              page,
              'app-own-exercise-offer, app-own-exercise-offer p, app-own-exercise-offer button',
            ),
          )
          .toEqual([]);
      }

      // By keyboard alone: Enter opens the sheet, dark, and Escape closes it with focus kept in the picker.
      await manage.focus();
      await page.keyboard.press('Enter');
      const sheet = page.getByRole('dialog', { name: 'Your exercises' });
      await expectDark(page, 'Your exercises');
      await expect(sheet.locator('[data-own-used]')).toHaveText('7 of 7 used');
      await expect(sheet.locator('[data-own-row] .name')).toHaveText(
        SEVEN.map((each) => each.name),
      );
      await expect(sheet.getByRole('button', { name: 'Done' })).toBeVisible();
      await axeClean(page);
      await page.screenshot({ path: test.info().outputPath(`cx21b3-sheet-${suffix}.png`) });
      if (large) expect.soft(await pastTheEdge(page, sheetParts)).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await expect(manage).toBeFocused();

      // "Remove" on the one a routine names asks in its row's place, both sentences; "Keep it" puts the row back.
      await page.keyboard.press('Enter');
      await expect(sheet).toBeVisible();
      await tabTo(page, sheet.getByRole('button', { name: 'Remove Sled push' }));
      await page.keyboard.press('Enter');
      const question = sheet.getByRole('group', { name: 'Remove Sled push?' });
      await expect(question.locator('p')).toHaveText(BOTH);
      await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
      await axeClean(page);
      await page.screenshot({ path: test.info().outputPath(`cx21b3-question-${suffix}.png`) });
      if (large) expect.soft(await pastTheEdge(page, sheetParts)).toEqual([]);
      await page.keyboard.press('Enter');
      await expect(question).toHaveCount(0);
      await expect(sheet.getByRole('button', { name: 'Remove Sled push' })).toBeFocused();
      expect(deletes).toEqual([]);

      // A removal refused as changed elsewhere is said under its row, and the list is read again.
      const readsBefore = listReads;
      await sheet.getByRole('button', { name: 'Remove Landmine press' }).click();
      await expect(
        sheet.getByRole('group', { name: 'Remove Landmine press?' }).locator('p'),
      ).toHaveText([BOTH[0]]);
      await sheet.getByRole('button', { name: 'Remove exercise' }).click();
      await expect(sheet.locator('[data-own-row="landmine"] [role="alert"]')).toHaveText(
        'This exercise changed on another phone or tab. It’s up to date now, so try again.',
      );
      await expect.poll(() => listReads).toBe(readsBefore + 1);
      await expect(sheet.locator('[data-own-used]')).toHaveText('7 of 7 used');
      await axeClean(page);
      await page.screenshot({ path: test.info().outputPath(`cx21b3-refused-${suffix}.png`) });

      // "Remove" again on the sled push and "Remove exercise", by keyboard: one DELETE with its version.
      await sheet.getByRole('button', { name: 'Remove Sled push' }).focus();
      await page.keyboard.press('Enter');
      await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(question.getByRole('button', { name: 'Remove exercise' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(sheet.locator('[data-own-row="sled"]')).toHaveCount(0);
      await expect(sheet.locator('[data-own-used]')).toHaveText('6 of 7 used');
      await expect(sheet.locator('[data-own-said]')).toHaveText('Exercise removed.');
      await expect(sheet.getByRole('button', { name: 'Remove Tibialis raise' })).toBeFocused();
      expect(deletes).toEqual([
        { id: 'landmine', body: { version: 2 } },
        { id: 'sled', body: { version: 3 } },
      ]);
      // Under the sheet the picker follows at once: the limit gives way to the offer.
      await expect(picker.locator('[data-own-limit]')).toHaveCount(0);
      await expect(picker.locator('[data-own-offer]')).toContainText('Can’t find it?');
      await axeClean(page);
      await page.screenshot({ path: test.info().outputPath(`cx21b3-removed-${suffix}.png`) });
      if (large) expect.soft(await pastTheEdge(page, sheetParts)).toEqual([]);

      // "Done": "Add your own exercise" has focus, its sheet starts with the name searched for, and the new one goes in.
      await tabTo(page, sheet.getByRole('button', { name: 'Done' }));
      await page.keyboard.press('Enter');
      await expect(sheet).toHaveCount(0);
      const offer = picker.getByRole('button', { name: 'Add your own exercise' });
      await expect(offer).toBeFocused();
      await page.keyboard.press('Enter');
      const added = page.getByRole('dialog', { name: 'Add your own exercise' });
      await expect(added.getByRole('textbox', { name: 'Name' })).toHaveValue('zercher');
      await expect(added.locator('[data-own-used]')).toHaveText('6 of 7 used');
      await added.getByRole('textbox', { name: 'Name' }).fill('Zercher squat');
      const zercherSet = page.waitForRequest(
        (request) =>
          request.method() === 'POST' && request.url().endsWith('/exercises/perf-zercher/sets'),
      );
      await added.getByRole('button', { name: 'Add exercise' }).click();
      await zercherSet;
      await expect(added).toHaveCount(0);
      expect(adds).toEqual([{ name: 'Zercher squat', type: 'Strength', logging: 'Reps' }]);
      await expect(picker.getByRole('button', { name: 'Add Zercher squat again' })).toBeFocused();
      // Seven kept again: the limit, and its way out, are back.
      await expect(picker.locator('[data-own-limit]')).toBeVisible();
      await expect(manage).toBeVisible();
      await axeClean(page);
    });
  }
});

test.describe('Demo clips in a workout of one’s own (N9b4)', () => {
  test.beforeAll(async ({ browser }) => {
    clip ??= await recordClip(browser);
  });

  test('a pool exercise’s uploaded clip loops in the player, and a link’s exercise shows no clip', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const players = await answerPlayers(page);
    const server = ownServer(
      ownWorkout(
        [
          ownExercise(WALKING_LUNGE, 1, [ownSet('lunge', 1)]),
          ownExercise(POOL[0], 2, [ownSet('goblet', 1)]),
        ],
        4,
      ),
      { pool: CLIP_POOL, clip },
    );
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Walking lunge' })).toBeVisible();

    // The workout names its demos by id alone, so the player asks the batch grant for them.
    const shown = exerciseClip(page);
    const video = shown.locator('video');
    await expect(shown).toHaveAttribute('data-clip-state', 'ready');
    await expect(video).toHaveAttribute('src', `/api/media/${LUNGE_CLIP}/content`);
    await expect(video).toHaveAttribute('aria-label', 'How to do Walking lunge');
    await expectClipProperties(video);
    await expectPlaying(video);
    await expectLoops(video);
    await expect(shown.locator('[data-clip-toggle]')).toHaveAccessibleName('Pause the demo');
    expect(server.grantAsks).toEqual([[LUNGE_CLIP]]);
    await waitForFonts(page);
    await accessible(page);

    // The goblet squat's demo is a YouTube link, which the batch grant never answers: the clip shows
    // nothing, and Watch demo 1 stays to open it on YouTube.
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
    await expect(exerciseClip(page)).toHaveAttribute('data-clip-state', 'none');
    await expect(exerciseClip(page)).toBeHidden();
    expect(server.grantAsks).toEqual([[LUNGE_CLIP], ['media-goblet']]);
    await expect(page.getByRole('button', { name: 'Watch demo 1' })).toBeVisible();
    await accessible(page);

    // Watch demo 1 plays it in the overlay after a press (UI plan R8.1): our tile first, nothing of
    // YouTube's asked for before the press, the video's page kept as the fallback.
    await expectLinkPlaysInOverlay(page, players, 'r81-player-overlay-1440.png');
  });

  test('on a phone, Watch demo plays a link in the overlay after a press, and closing it stops it (R8.1)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const players = await answerPlayers(page);
    const server = ownServer(ownWorkout([ownExercise(POOL[0], 1, [ownSet('goblet', 1)])], 4), {
      pool: CLIP_POOL,
      clip,
    });
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();

    await expectLinkPlaysInOverlay(page, players, 'r81-player-overlay-390.png');
  });

  test('in the picker a clip loops as a square thumbnail once seen, a picture shows, a link keeps its button, and one button pauses them', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const server = ownServer(ownWorkout(), { pool: CLIP_POOL, clip });
    const media = watchMedia(page);
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
    // No exercise, no clip: nothing is granted yet.
    expect(media).toEqual([]);

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(CLIP_POOL.length);
    // The picker's read is still the one N9b3 pinned: no filter goes with it.
    expect(server.poolReads).toEqual(['skip=0&take=50']);

    // A picture stays a picture: a square thumbnail beside its row, hidden from assistive technology
    // like every thumbnail, since the row's button names the exercise.
    const picture = pickerRow(sheet, 'Dumbbell bench press').locator('app-demo-clip.row-clip');
    await expect(picture).toHaveAttribute('data-clip-state', 'ready');
    await expect(picture).toHaveAttribute('aria-hidden', 'true');
    const image = picture.locator('img');
    await expect(image).toHaveAttribute('src', `/api/media/${BENCH_PICTURE}/content`);
    await expect(image).toHaveAttribute('alt', '');
    await expect
      .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBeGreaterThan(0);

    // A YouTube link keeps its button, which opens it on YouTube: a list never asks a link's grant.
    const goblet = pickerRow(sheet, 'Goblet squat');
    await expect(goblet.getByRole('button', { name: 'Watch the Goblet squat demo' })).toBeVisible();
    await expect(goblet.locator('app-demo-clip')).toHaveCount(0);
    // An exercise with no demo shows none.
    await expect(pickerRow(sheet, 'Seated cable row').locator('.demo-slot > *')).toHaveCount(0);

    // The clip's row is below the fold: nothing is asked for it until it is seen.
    const thumbnail = pickerRow(sheet, 'Walking lunge').locator('app-demo-clip.row-clip');
    await expect(thumbnail).toHaveAttribute('data-clip-state', 'waiting');
    expect(server.grantAsks).toEqual([[BENCH_PICTURE]]);
    expect(media.filter((request) => request.path.includes(LUNGE_CLIP))).toEqual([]);
    await thumbnail.scrollIntoViewIfNeeded();
    await expect(thumbnail).toHaveAttribute('data-clip-state', 'ready');
    await expect(thumbnail).toHaveAttribute('aria-hidden', 'true');
    await expect(thumbnail.locator('button')).toHaveCount(0);
    const video = thumbnail.locator('video');
    await expect(video).not.toHaveAttribute('aria-label');
    await expectClipProperties(video);
    await expectPlaying(video);
    await expectLoops(video);
    // Its own batch, once seen, and its bytes after the grant.
    expect(server.grantAsks).toEqual([[BENCH_PICTURE], [LUNGE_CLIP]]);
    const granted = media.findIndex((request) => request.assetIds?.includes(LUNGE_CLIP));
    const bytes = media.findIndex((request) => request.path === `/api/media/${LUNGE_CLIP}/content`);
    expect(granted).toBeGreaterThanOrEqual(0);
    expect(bytes).toBeGreaterThan(granted);
    const box = await thumbnail.boundingBox();
    expect(box, 'the thumbnail is drawn').not.toBeNull();
    expect(Math.abs(box!.width - box!.height), 'the thumbnail is square').toBeLessThanOrEqual(1);

    // One button beside the search pauses every thumbnail, and plays them again (WCAG 2.2.2).
    const pauseAll = sheet.locator('.top .find > app-demo-clips-toggle button');
    await expect(pauseAll).toHaveText('Pause demos');
    await pauseAll.click();
    await expect(video).toHaveJSProperty('paused', true);
    await expect(pauseAll).toHaveText('Play demos');
    await expect(pauseAll).toBeFocused();
    await accessible(page);
    await pauseAll.click();
    await expectPlaying(video);
    await expect(pauseAll).toHaveText('Pause demos');

    // A search sends just the words N9b3 pinned, and the kept grant is not asked again.
    const search = sheet.getByRole('searchbox', { name: 'Search exercises' });
    await search.fill('lunge');
    await expect(sheet.locator('button.pick')).toHaveCount(1);
    await expect
      .poll(() => server.poolReads)
      .toEqual(['skip=0&take=50', 'skip=0&take=50&query=lunge']);
    await expect(sheet.locator('app-demo-clip.row-clip')).toHaveAttribute(
      'data-clip-state',
      'ready',
    );
    expect(server.grantAsks).toEqual([[BENCH_PICTURE], [LUNGE_CLIP]]);

    // Added, it loops in the player too, on the grant the picker kept.
    await sheet.getByRole('button', { name: 'Add Walking lunge', exact: true }).click();
    await expect(sheet.locator('.mark.added')).toHaveText('Added');
    await expect.poll(() => server.writes.length).toBe(2);
    expect(server.writes).toEqual([
      { route: `POST ${OWN_ROUTE}/exercises`, body: { exerciseId: 'lunge', version: 1 } },
      { route: `POST ${OWN_ROUTE}/exercises/perf-lunge/sets`, body: keyed(2) },
    ]);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Walking lunge' })).toBeVisible();
    const inPlayer = exerciseClip(page).locator('video');
    await expectClipProperties(inPlayer);
    await expectPlaying(inPlayer);
    expect(server.grantAsks).toEqual([[BENCH_PICTURE], [LUNGE_CLIP]]);
    await accessible(page);
  });

  test('under reduced motion and at 200% text the picker’s thumbnails are stills that keep their place', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The project's reduced motion stays on.
    const server = ownServer(ownWorkout(), { pool: CLIP_POOL, clip });
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
    await waitForFonts(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(CLIP_POOL.length);
    // Paused from the start for a person who asked for reduced motion: the one button offers to play.
    const playAll = sheet.locator('.top .find > app-demo-clips-toggle button');
    await expect(playAll).toHaveText('Play demos');
    const thumbnail = pickerRow(sheet, 'Walking lunge').locator('app-demo-clip.row-clip');
    await thumbnail.scrollIntoViewIfNeeded();
    await expect(thumbnail).toHaveAttribute('data-clip-state', 'ready');
    const video = thumbnail.locator('video');
    await expectClipProperties(video);
    await expectStill(video);
    expect(server.grantAsks).toEqual([[BENCH_PICTURE], [LUNGE_CLIP]]);

    await page.screenshot({ path: test.info().outputPath('n9b4-picker-200.png') });
    expect
      .soft(
        await pastTheEdge(
          page,
          '[role="dialog"], .tb-modal__header, .tb-modal__body, .tb-modal__footer, .tb-modal__footer button, app-pool-picker .find, app-pool-picker .search, app-demo-clips-toggle button, app-pool-picker li, app-pool-picker button.pick, app-pool-picker .name, app-pool-picker .detail, app-pool-picker .demo-slot, app-pool-picker app-demo-clip',
        ),
      )
      .toEqual([]);
    await accessible(page);

    // A press plays them all.
    await playAll.click();
    await expectPlaying(video);
    await expect(playAll).toHaveText('Pause demos');
  });
});

// The trainee fix plan's CX35b2 (MED-021): in the picker, the press on a row's demo is the press. A link's sheet
// opens with its provider's player already playing, no tile first; an upload's looping thumbnail is that button,
// and its sheet shows it bigger with the browser's controls. Coaches' demo sheets keep MED-016's tile.
test.describe('Demos on a tap in the picker (the trainee fix plan’s CX35b2)', () => {
  test.beforeAll(async ({ browser }) => {
    clip ??= await recordClip(browser);
  });

  /** The picker over an empty workout of one's own, with a picture, a YouTube link and a clip among TB Gym's. */
  async function openPicker(page: Page, { large = false } = {}) {
    const players = await answerPlayers(page);
    const server = ownServer(ownWorkout(), { pool: CLIP_POOL, clip });
    await traineeSession(page, server.handlers);
    await page.clock.install({ time: new Date('2026-09-30T08:10:00Z') });
    await page.goto(`/training/today?sessionId=${OWN}`);
    await expect(page.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
    if (large) {
      await waitForFonts(page);
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    }
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const sheet = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(sheet.locator('button.pick')).toHaveCount(CLIP_POOL.length);
    return { players, server, sheet };
  }

  const PARTS =
    '[role="dialog"], .tb-modal__header, .tb-modal__body, .tb-modal__footer, app-video-player, [data-player-box], iframe, a[data-watch-external], video';

  for (const look of [
    { name: '390px', width: 390, height: 844, large: false, dark: false },
    { name: '360px with 200% text', width: 360, height: 800, large: true, dark: false },
    { name: '390px, dark', width: 390, height: 844, large: false, dark: true },
  ]) {
    test(`at ${look.name} a link’s demo plays from the press that opens it, and a clip’s thumbnail opens it bigger with controls`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: look.width, height: look.height });
      await page.emulateMedia({
        colorScheme: look.dark ? 'dark' : 'light',
        reducedMotion: look.large ? 'reduce' : 'no-preference',
      });
      const { players, server, sheet } = await openPicker(page, { large: look.large });
      const shot = (name: string) =>
        page.screenshot({ path: test.info().outputPath(`cx35b2-${name}-${look.width}.png`) });

      // A link: one press, and its sheet opens with YouTube's player in it, no tile first.
      const watch = pickerRow(sheet, 'Goblet squat').getByRole('button', {
        name: 'Watch the Goblet squat demo',
      });
      expect(players).toEqual([]);
      await watch.click();
      const demo = page.getByRole('dialog', { name: 'Goblet squat' });
      const frame = demo.locator('iframe[data-player-frame]');
      await expect(frame).toHaveAttribute('src', YOUTUBE_FRAME);
      await expect(demo.locator('button[data-player-press]')).toHaveCount(0);
      await expect(frame).toHaveAccessibleName('Goblet squat on YouTube');
      await expect(frame.contentFrame().getByText('A stand-in player')).toBeVisible();
      expect(players).toEqual([{ url: YOUTUBE_FRAME, referer: `${new URL(page.url()).origin}/` }]);
      const size = await frame.boundingBox();
      expect(size?.width ?? 0).toBeGreaterThanOrEqual(200);
      expect(size?.height ?? 0).toBeGreaterThanOrEqual(200);
      await expect(demo.locator('a[data-watch-external]')).toHaveAttribute('href', YOUTUBE_WATCH);
      expect.soft(await pastTheEdge(page, PARTS)).toEqual([]);
      await accessible(page);
      await shot(`link${look.dark ? '-dark' : ''}${look.large ? '-200' : ''}`);

      // Closing it takes the player away, which stops the sound; the picker stays, focus on the button.
      await demo.getByRole('button', { name: 'Close' }).click();
      await expect(page.locator('iframe')).toHaveCount(0);
      await expect(demo).toHaveCount(0);
      await expect(sheet).toBeVisible();
      await expect(watch).toBeFocused();

      // An upload: its looping thumbnail is the button, named for its exercise, beside the row's own.
      const row = pickerRow(sheet, 'Walking lunge');
      const thumbnail = row.getByRole('button', { name: 'Watch the Walking lunge demo' });
      // At the list's foot, clear of the search that stays above it (at 200% text it fills half the sheet).
      await thumbnail.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      const looping = thumbnail.locator('app-demo-clip.row-clip');
      await expect(looping).toHaveAttribute('data-clip-state', 'ready');
      await expect(looping).toHaveAttribute('aria-hidden', 'true');
      const box = await thumbnail.boundingBox();
      expect(box, 'the thumbnail is drawn').not.toBeNull();
      expect(Math.abs(box!.width - box!.height), 'the button is the square').toBeLessThanOrEqual(1);
      expect(box!.width).toBeGreaterThanOrEqual(44);
      if (look.large) await expectStill(looping.locator('video'));
      else await expectPlaying(looping.locator('video'));
      await expect(
        row.getByRole('button', { name: 'Add Walking lunge', exact: true }),
      ).toBeVisible();
      await shot(`thumbnail${look.dark ? '-dark' : ''}${look.large ? '-200' : ''}`);

      await thumbnail.click();
      const bigger = page.getByRole('dialog', { name: 'Walking lunge' });
      const video = bigger.locator('video');
      await expect(video).toHaveAttribute('src', `/api/media/${LUNGE_CLIP}/content`);
      await expect(video).toHaveJSProperty('controls', true);
      await expect(video).toHaveJSProperty('muted', true);
      await expect(video).toHaveJSProperty('loop', true);
      await expect(video).toHaveAccessibleName('How to do Walking lunge');
      // Reduced motion keeps it still until its play control (MED-018); otherwise it plays.
      if (look.large) await expect(video).toHaveJSProperty('autoplay', false);
      else await expectPlaying(video);
      expect.soft(await pastTheEdge(page, PARTS)).toEqual([]);
      await accessible(page);
      await shot(`bigger${look.dark ? '-dark' : ''}${look.large ? '-200' : ''}`);
      await bigger.getByRole('button', { name: 'Close' }).click();
      await expect(bigger).toHaveCount(0);
      await expect(thumbnail).toBeFocused();

      // A picture opens the same way, as a picture; nothing was added by any of it.
      await pickerRow(sheet, 'Dumbbell bench press')
        .getByRole('button', { name: 'Watch the Dumbbell bench press demo' })
        .click();
      const picture = page.getByRole('dialog', { name: 'Dumbbell bench press' }).locator('img');
      await expect(picture).toHaveAttribute('src', `/api/media/${BENCH_PICTURE}/content`);
      await expect(picture).toHaveAttribute('alt', 'How to do Dumbbell bench press');
      expect(server.writes).toEqual([]);
    });
  }

  test('by keyboard: Tab to the demo’s button, Enter opens it playing, Escape closes it with focus back on the button', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { players, sheet } = await openPicker(page);
    const add = sheet.getByRole('button', { name: 'Add Goblet squat', exact: true });
    const watch = pickerRow(sheet, 'Goblet squat').getByRole('button', {
      name: 'Watch the Goblet squat demo',
    });
    await add.focus();
    await page.keyboard.press('Tab');
    await expect(watch).toBeFocused();

    await page.keyboard.press('Enter');
    const demo = page.getByRole('dialog', { name: 'Goblet squat' });
    await expect(demo.locator('iframe[data-player-frame]')).toHaveAttribute('src', YOUTUBE_FRAME);
    expect(players).toHaveLength(1);
    // The focus stays in the sheet, never inside the provider's frame, where Escape would not reach us.
    expect(
      await page.evaluate(() => document.activeElement?.closest('[role="dialog"]')?.textContent),
    ).toContain('Goblet squat');
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('IFRAME');

    await page.keyboard.press('Escape');
    await expect(demo).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(watch).toBeFocused();

    // The clip's thumbnail is reached the same way, after its row's button.
    const thumbnail = pickerRow(sheet, 'Walking lunge').getByRole('button', {
      name: 'Watch the Walking lunge demo',
    });
    await sheet.getByRole('button', { name: 'Add Walking lunge', exact: true }).focus();
    await page.keyboard.press('Tab');
    await expect(thumbnail).toBeFocused();
    await page.keyboard.press('Enter');
    const bigger = page.getByRole('dialog', { name: 'Walking lunge' });
    await expect(bigger.locator('video')).toHaveJSProperty('controls', true);
    await page.keyboard.press('Escape');
    await expect(bigger).toHaveCount(0);
    await expect(thumbnail).toBeFocused();
  });
});

test.describe('The health self-check over the player (the trainee fix plan’s CX15)', () => {
  /** Full Body Strength as the player shows it before its start: nothing running yet. */
  const planned = {
    ...workout,
    workoutExecutionId: null,
    status: null,
    startedAtUtc: null,
    executionVersion: null,
  };
  const STOP_LINE =
    'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.';

  /** A Pro trainee's program session on the player, before Start workout; the starts sent. */
  async function openPlanned(page: Page, width: number, height: number): Promise<unknown[]> {
    await page.setViewportSize({ width, height });
    const sent: unknown[] = [];
    await traineeSession(page, {
      ...houseWorkspace('2026-09-30'),
      'GET /api/training/me/today': (route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          workouts: [sent.length > 0 ? workout : planned],
          ownWorkout: null,
        }),
      'GET /api/training/me/upcoming': (route) => json(route, 200, nothingUnfinished),
      'POST /api/training/me/sessions/session-1/start': (route) => {
        sent.push(route.request().postDataJSON());
        return json(route, 200, {
          id: 'workout-1',
          status: 'InProgress',
          version: 1,
          startedAtUtc: '2026-09-30T08:00:00Z',
          completedAtUtc: null,
        });
      },
    });
    await page.clock.install({ time: new Date('2026-09-30T08:30:00Z') });
    await page.goto('/training/today');
    await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
    await waitForFonts(page);
    return sent;
  }

  test('at 390px Start workout asks first in the night’s colours; three No start it, and the stop line leads the workout', async ({
    page,
  }) => {
    const sent = await openPlanned(page, 390, 844);

    await page.getByRole('button', { name: 'Start workout' }).click();
    await expect(healthSheet(page)).toBeVisible();
    await expectDark(page, 'Before you start');
    expect(sent).toEqual([]);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx15-player-sheet-390.png') });

    await answerHealthCheck(page);
    const line = page.locator('[data-stop-line]');
    await expect(line).toHaveText(STOP_LINE);
    await expect(line).toHaveAttribute('role', 'note');
    expect(sent).toEqual([{}]);
    await expect(page.getByRole('heading', { level: 2, name: 'Back squat' })).toBeVisible();
    // The line comes first in the workout, before its first exercise.
    const [lineTop, exerciseTop] = await Promise.all([
      line.evaluate((element) => element.getBoundingClientRect().top),
      page
        .getByRole('heading', { level: 2, name: 'Back squat' })
        .evaluate((element) => element.getBoundingClientRect().top),
    ]);
    expect(lineTop).toBeLessThan(exerciseTop);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx15-player-stop-line-390.png') });
  });

  test('at 360px with 200% text the sheet and the stop line wrap inside the screen', async ({
    page,
  }) => {
    await openPlanned(page, 360, 780);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await page.getByRole('button', { name: 'Start workout' }).click();
    await expect(healthSheet(page)).toBeVisible();
    expect(await pastTheEdge(page, '.tb-modal-pane fieldset, .tb-modal-pane label')).toEqual([]);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx15-player-sheet-360-200.png') });

    await answerHealthCheck(page);
    await expect(page.locator('[data-stop-line]')).toHaveText(STOP_LINE);
    expect(await pastTheEdge(page, '[data-stop-line]')).toEqual([]);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx15-player-stop-line-360-200.png') });
  });

  test('closed, nothing starts and no stop line shows', async ({ page }) => {
    const sent = await openPlanned(page, 390, 844);
    const start = page.getByRole('button', { name: 'Start workout' });

    await start.click();
    await healthSheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(healthSheet(page)).toHaveCount(0);
    await expect(start).toBeFocused();
    expect(sent).toEqual([]);
    await expect(page.locator('[data-stop-line]')).toHaveCount(0);
  });
});

test.describe('The fasting line in the player (the trainee fix plan’s CX38a)', () => {
  const FASTING_LINE = 'Feel faint, shaky or confused? Stop training at once.';

  /** Full Body Strength running in the player, with "I'm fasting" kept on this phone since `fasting`. */
  async function openRunning(
    page: Page,
    width: number,
    height: number,
    options: { fasting?: string; coachsSpace?: boolean } = {},
  ): Promise<void> {
    await page.setViewportSize({ width, height });
    if (options.fasting) {
      await keepFasting(page, SIGNED_IN_USER.id, { fasting: options.fasting });
    }
    const reads = {
      'GET /api/training/me/today': (route: Route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          workouts: [workout],
          ownWorkout: null,
        }),
      'GET /api/training/me/upcoming': (route: Route) => json(route, 200, nothingUnfinished),
    };
    if (options.coachsSpace) await session(page, reads);
    else await traineeSession(page, { ...houseWorkspace('2026-09-30'), ...reads });
    await page.clock.install({ time: new Date('2026-09-30T08:30:00Z') });
    await page.goto('/training/today');
    await expect(page.getByRole('heading', { level: 2, name: 'Back squat' })).toBeVisible();
    await waitForFonts(page);
  }

  for (const [width, height, text] of [
    [390, 844, ''],
    [360, 780, '200%'],
  ] as const) {
    test(`at ${width}px${text ? ` with ${text} text` : ''} the line leads the workout as a quiet note while it is on`, async ({
      page,
    }) => {
      await openRunning(page, width, height, { fasting: '2026-09-28' });
      if (text) await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

      const line = page.locator('[data-fasting-line]');
      await expect(line).toHaveText(FASTING_LINE);
      await expect(line).toHaveAttribute('role', 'note');
      await expect(line).not.toHaveAttribute('aria-live', /.*/);
      // Before the first exercise, as the self-check's stop line stands.
      const [lineTop, exerciseTop] = await Promise.all([
        line.evaluate((element) => element.getBoundingClientRect().top),
        page
          .getByRole('heading', { level: 2, name: 'Back squat' })
          .evaluate((element) => element.getBoundingClientRect().top),
      ]);
      expect(lineTop).toBeLessThan(exerciseTop);
      expect(await pastTheEdge(page, '[data-fasting-line]')).toEqual([]);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx38a-player-fasting-${width}${text ? '-200' : ''}.png`),
      });
    });
  }

  test('off, the player has no fasting line', async ({ page }) => {
    await openRunning(page, 390, 844);
    await expect(page.locator('[data-fasting-line]')).toHaveCount(0);
  });

  test('in a coach’s space the player has no fasting line, even while this phone keeps it on', async ({
    page,
  }) => {
    await openRunning(page, 390, 844, { fasting: '2026-09-28', coachsSpace: true });
    await expect(page.locator('[data-fasting-line]')).toHaveCount(0);
  });
});

test.describe('A workout left open when its plan stopped (the trainee fix plan’s CX20b3)', () => {
  const BANNER =
    'This program’s plan isn’t running now. You can’t log more here. Finish the workout to keep what you logged.';
  const SHARE = { percent: 70, max: 140, unit: 'Kilogram' };
  /**
   * Day B of Strength Base 1, started on Monday and left open when the plan was cancelled: Back squat's first set
   * logged at 70% of a 140 kg max, its second not, then Row.
   */
  const leftOpen = {
    ...workout,
    name: 'Day B',
    exercises: [
      {
        ...workoutExercise('Back squat', 'squat'),
        coachNotes: null,
        instructions: 'Sit between your heels, then stand up tall.',
        sets: [
          {
            ...workoutSet(1, 'squat'),
            prescribedLoad: 97.5,
            maxShare: SHARE,
            actualRepetitions: 5,
            actualLoad: 97.5,
            actualLoadUnit: 'Kilogram',
            isCompleted: true,
          },
          { ...workoutSet(2, 'squat-2'), prescribedLoad: 97.5, maxShare: SHARE },
        ],
      },
      workoutExercise('Row', 'row'),
    ],
  };
  const TARGET =
    'Target: 5 reps · 97.5 kg · 70% of your 140 kg max · RPE 8 · about 2 reps left · rest 1:00';

  /**
   * The player at Day B's address, as Upcoming's first page marks it finish-only (CX20a2); the finishes sent. Day B
   * starts today unless told when (CX47c2: one started two days before shows no time).
   */
  async function openLeftOpen(
    page: Page,
    width: number,
    height: number,
    startedAtUtc = leftOpen.startedAtUtc,
  ): Promise<unknown[]> {
    await page.setViewportSize({ width, height });
    const finishes: unknown[] = [];
    await traineeSession(page, {
      ...houseWorkspace('2026-09-30'),
      // Today's read leaves out a program's workout whose plan stopped.
      'GET /api/training/me/today': (route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          workouts: [],
          ownWorkout: null,
        }),
      'GET /api/training/me/upcoming': (route) =>
        json(route, 200, {
          ...nothingUnfinished,
          unfinishedWorkouts: [
            {
              date: '2026-09-28',
              timeZoneId: 'Asia/Beirut',
              workout: { ...leftOpen, startedAtUtc },
              hasMoreNotes: false,
              finishOnly: true,
              programName: 'Strength Base 1',
            },
          ],
        }),
      'POST /api/training/me/workouts/workout-1/complete': (route) => {
        finishes.push(route.request().postDataJSON());
        return json(route, 200, {
          id: 'workout-1',
          status: 'Completed',
          version: 2,
          startedAtUtc: '2026-09-28T08:00:00Z',
          completedAtUtc: '2026-09-30T08:40:00Z',
          finishSummary: {
            durationSeconds: 1800,
            completedSetCount: 1,
            totalSetCount: 3,
            volume: [{ unit: 'Kilogram', loadTimesRepetitions: 487.5 }],
            personalRecords: [],
            startingLines: [],
          },
        });
      },
    });
    await page.clock.install({ time: new Date('2026-09-30T08:30:00Z') });
    await page.goto('/training/today?sessionId=session-1');
    await expect(page.locator('[data-finish-only]')).toHaveText(BANNER);
    await waitForFonts(page);
    return finishes;
  }

  /** What is off in Back squat's open set, and what stays. */
  async function expectFinishOnly(page: Page): Promise<void> {
    const banner = page.locator('[data-finish-only]');
    await expect(banner).toHaveAttribute('role', 'note');
    await expect(banner).not.toHaveAttribute('aria-live', /.*/);
    // First above the exercise.
    const [bannerBottom, exerciseTop] = await Promise.all([
      banner.evaluate((element) => element.getBoundingClientRect().bottom),
      page
        .getByRole('heading', { level: 2, name: 'Back squat' })
        .evaluate((element) => element.getBoundingClientRect().top),
    ]);
    expect(bannerBottom).toBeLessThan(exerciseTop);
    const open = page.locator('.set-card').nth(1);
    await expect(open.getByRole('spinbutton', { name: 'Actual weight' })).toBeDisabled();
    await expect(open.getByRole('spinbutton', { name: 'Actual repetitions' })).toBeDisabled();
    await expect(open.getByRole('button', { name: 'Log set' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Edit set' })).toBeDisabled();
    await expect(page.getByRole('radio', { name: 'kg' })).toBeDisabled();
    await expect(page.locator('textarea[name="workout-note"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Finish workout' })).toBeEnabled();
    await expect(open.locator('.prescription')).toHaveText(TARGET);
    await expect(open.locator('.prescription button.target-weight')).toHaveText('97.5 kg');
  }

  for (const [width, height, large] of [
    [390, 844, false],
    [360, 780, true],
  ] as const) {
    test(`at ${width}px${large ? ' with 200% text' : ''} its address opens it finish-only: the banner, the boxes off, Finish on, nothing sideways`, async ({
      page,
    }) => {
      await openLeftOpen(page, width, height);
      if (large) await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await expectFinishOnly(page);
      await expect(page.locator('[data-stop-line], [data-fasting-line]')).toHaveCount(0);
      expect(
        await pastTheEdge(page, '[data-finish-only], .set-card, .prescription, .max-share'),
      ).toEqual([]);
      // The share wraps whole: one line of its own or on the target's, never split, "140 kg max" kept together.
      const phrase = page.locator('.set-card').nth(1).locator('[data-max-share]');
      await phrase.scrollIntoViewIfNeeded();
      const lines = await phrase.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      });
      expect(lines).toBe(1);
      // The weight holds the dot before the share: no target's dot stands alone on a line.
      const loneDot = await page.locator('.set-card .prescription').evaluateAll((targets) =>
        targets.some((target) => {
          const glyphs: { top: number; text: string }[] = [];
          const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
          for (
            let node = walker.nextNode() as Text | null;
            node;
            node = walker.nextNode() as Text | null
          ) {
            for (let at = 0; at < node.length; at += 1) {
              const range = document.createRange();
              range.setStart(node, at);
              range.setEnd(node, at + 1);
              const rect = range.getClientRects()[0];
              if (rect && rect.width > 0 && node.data[at].trim())
                glyphs.push({ top: rect.top, text: node.data[at] });
            }
          }
          return glyphs.some(
            (dot) =>
              dot.text === '·' &&
              !glyphs.some((other) => other.text !== '·' && Math.abs(other.top - dot.top) < 4),
          );
        }),
      );
      expect(loneDot).toBe(false);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx20b3-finish-only-${width}${large ? '-200' : ''}.png`),
        fullPage: true,
      });
    });
  }

  test('by keyboard the disabled controls are passed over to Finish workout, and its question finishes it on its version', async ({
    page,
  }) => {
    const finishes = await openLeftOpen(page, 390, 844);
    const finish = page.getByRole('button', { name: 'Finish workout' });
    const reached: string[] = [];
    await page.locator('body').focus();
    for (let step = 0; step < 40; step += 1) {
      await page.keyboard.press('Tab');
      const name = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        return element
          ? (element.getAttribute('aria-label') ?? element.textContent ?? '')
              .replace(/\s+/g, ' ')
              .trim()
          : '';
      });
      reached.push(name);
      if (await finish.evaluate((element) => element === document.activeElement)) break;
    }
    await expect(finish).toBeFocused();
    expect(reached).not.toContain('Log set');
    expect(reached).not.toContain('Edit set');
    expect(reached).not.toContain('Actual weight');
    expect(reached).toContain('97.5 kg');
    await page.screenshot({ path: test.info().outputPath('cx20b3-keyboard-finish-390.png') });

    await page.keyboard.press('Enter');
    const question = page.getByRole('dialog', { name: 'Finish workout?' });
    await expect(question).toContainText(
      '1 of 3 sets logged. You can’t change this workout afterwards.',
    );
    await expectDark(page, 'Finish workout?');
    const confirm = question.getByRole('button', { name: 'Confirm finish' });
    for (
      let step = 0;
      step < 6 && !(await confirm.evaluate((e) => e === document.activeElement));
      step += 1
    ) {
      await page.keyboard.press('Tab');
    }
    await expect(confirm).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.finish-summary h2')).toBeFocused();
    expect(finishes).toEqual([{ version: 1 }]);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath('cx20b3-finished-390.png') });
  });

  // CX47c2 (L332): a workout started on an earlier day shows no time; its "Started for {day}" says enough.
  for (const [width, height, large] of [
    [390, 844, false],
    [360, 780, true],
  ] as const) {
    test(`at ${width}px${large ? ' with 200% text' : ''}, dark, started two days before it shows no time in the header and says “Started for Mon 28 Sep”`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await openLeftOpen(page, width, height, '2026-09-28T08:00:00Z');
      if (large) await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await expect(page.locator('.started-date')).toHaveText('Started for Mon 28 Sep');
      await expect(page.locator('.player-top .clock')).toHaveCount(0);
      await expect(page.locator('.player-top')).not.toContainText(/\d+:\d\d/);
      await expect(page.locator('[data-finish-only]')).toHaveText(BANNER);
      await accessible(page);
      await page.screenshot({
        path: test.info().outputPath(`cx47c2-earlier-day-${width}${large ? '-200' : ''}.png`),
        fullPage: true,
      });
    });
  }

  test('started today, its clock runs in the header as built (CX47c2)', async ({ page }) => {
    await openLeftOpen(page, 390, 844);
    const clock = page.locator('.player-top .clock');
    // Started at 08:00 and opened at 08:30 under the page's clock.
    await expect(clock).toHaveText(/^Workout time 30:[0-5]\d\s*$/);
    const before = (await clock.textContent())!;
    await page.clock.runFor(5000);
    await expect(clock).not.toHaveText(before);
    await expect(clock).toHaveText(/^Workout time 30:\d\d\s*$/);
  });
});
