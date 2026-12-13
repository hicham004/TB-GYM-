import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type { OwnWorkoutView } from '../src/app/core/api/generated';
import {
  housePlansView,
  housePrograms,
  proPlusOffer,
  starterView,
} from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { houseProgramEndView } from '../src/testing/program-end-fixtures';
import {
  coachSourceView,
  POOL_BENCH_PRESS,
  POOL_PLANK,
  poolPage,
  routineExerciseView,
  routinesView,
  routineView,
} from '../src/testing/own-workout-fixtures';
import {
  historyItem,
  historyPage,
  nextProgramView,
  programSession,
  programView,
} from '../src/testing/training-program-fixtures';
import { personFacing } from './axe-target-size';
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
import { expectWordsWhole } from './words-whole';

/**
 * The past workout's heading whole, a workout of one's own's "Your workout" beside the header's menu, the two
 * never over each other (CX42b, CX47c1).
 */
async function expectPastHeadingWhole(page: Page) {
  const heading = page.getByRole('heading', { level: 1 });
  await expectWordsWhole(heading);
  const menu = page.getByRole('button', { name: 'More for this workout' });
  if ((await menu.count()) === 0) return;
  const [words, button] = [(await heading.boundingBox())!, (await menu.boundingBox())!];
  expect(button.y).toBeLessThan(words.y + words.height);
  expect(button.x).toBeGreaterThanOrEqual(words.x + words.width - 1);
}

const membership = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const user = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000bb',
  displayName: 'Maya Fakhoury',
};
const decisions = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'].map(
  (feature) => ({ feature, isAllowed: true, reason: 'Granted' }),
);

async function openTraining(page: Page, width: number, height: number, program = programView()) {
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [membership],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, decisions),
      'GET /api/training/me/program': (route: Route) => json(route, 200, program),
      'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
      // With no program the page asks who reads it: a coach's client here (notes plan N9b3).
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
    },
  });
  await page.goto('/training/program');
  await expect(page.getByRole('heading', { name: 'Training', level: 1 })).toBeVisible();
  if (program.isAllowed) await expect(page.getByText('Personal record:')).toBeAttached();
  await waitForFonts(page);
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  // A target the sticky tab bar covers at the first scroll is judged where a person reaches it (CLIENT-7).
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the Training tab at ${width}px leads with the program and today's workout`, async ({
    page,
  }) => {
    await openTraining(page, width, height);

    await expect(page.getByRole('link', { name: 'Training' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const hero = page.locator('.hero');
    await expect(hero.locator('.hero-eyebrow')).toHaveText('Week 3 of 4');
    await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Strength Foundations');
    await expect(hero.getByRole('link', { name: 'Start workout' })).toHaveAttribute(
      'href',
      '/training/today?sessionId=s6',
    );
    await expect(page.getByRole('heading', { name: 'This week' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Finished workouts' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r25b-training-${width}.png`, fullPage: true });
  });
}

// Critique B18: a program the coach shows before its first day.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`the next program sits under the weeks at ${width}px, read week by week with nothing to start`, async ({
    page,
  }) => {
    await openTraining(
      page,
      width,
      height,
      programView({ nextProgram: nextProgramView(), nextProgramStartDate: '2026-10-12' }),
    );

    const section = page.locator('section[aria-labelledby="next-program-heading"]');
    await expect(section.getByRole('heading', { name: 'Next program' })).toBeVisible();
    await expect(section.locator('.block-dates')).toHaveText('Summer Strength · Starts Mon 12 Oct');
    const week = section.getByRole('button', { name: /Week 1/ });
    await expect(week).toContainText('2 sessions');
    await week.click();
    await expect(section.locator('.session')).toHaveCount(2);
    await expect(section.getByRole('link')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/b18-next-program-${width}.png`, fullPage: true });

    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expectNoHorizontalOverflow(page);
  });
}

// Critique B19: the server sends no finished program, so the page is the one with nothing assigned.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`with finished programs kept back the client keeps their workouts at ${width}px`, async ({
    page,
  }) => {
    await openTraining(page, width, height, programView({ program: null }));

    await expect(page.getByRole('heading', { name: 'Nothing assigned yet' })).toBeVisible();
    await expect(page.locator('.hero')).toHaveCount(0);
    await expect(page.getByText('Program finished')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Finished workouts' })).toBeVisible();
    await expect(page.locator('.history-item').first()).toBeVisible();
    // A coach's client starts no workout of their own, from nothing or from history (notes plan N9b3).
    await expect(page.locator('[data-start-own], [data-start-from]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/b19-kept-back-${width}.png` });
  });
}

test('a next program with a very long name wraps instead of pushing the phone page sideways', async ({
  page,
}) => {
  await openTraining(
    page,
    390,
    844,
    programView({ nextProgram: nextProgramView({ name: 'Hypertrophy'.repeat(14) }) }),
  );

  await expect(page.getByRole('heading', { name: 'Next program' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('before a paid plan begins the program shown early takes the closed page’s place', async ({
  page,
}) => {
  await openTraining(
    page,
    390,
    844,
    programView({
      isAllowed: false,
      accessReason: 'NotStarted',
      nextProgramStartDate: '2026-10-12',
      program: nextProgramView(),
    }),
  );

  const hero = page.locator('.hero');
  await expect(hero.locator('.hero-eyebrow')).toHaveText('Starts Mon 12 Oct');
  await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Summer Strength');
  await expect(hero.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Training is not available' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Finished workouts' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

test('an earlier week opens and closes from the keyboard, and shows what was missed', async ({
  page,
}) => {
  await openTraining(page, 390, 844);

  const week = page.getByRole('button', { name: /Week 2/ });
  await expect(week).toHaveAttribute('aria-expanded', 'false');
  await week.focus();
  await page.keyboard.press('Enter');
  await expect(week).toHaveAttribute('aria-expanded', 'true');
  const body = page.locator('#week-2');
  await expect(body.locator('.session-tag')).toHaveText(['Done', 'Missed']);
  await axe(page);

  await page.keyboard.press('Space');
  await expect(week).toHaveAttribute('aria-expanded', 'false');
  await expect(body).toHaveCount(0);
});

test('the page reflows at 200% text without sideways scrolling', async ({ page }) => {
  await openTraining(page, 390, 844);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
  await expect(page.locator('a.hero-action')).toBeVisible();
});

// Notes plan N9b3, TRN-033: a trainee of TB Gym's own space has no program; Training offers a workout of
// their own, from nothing or from any finished workout, and history names their own ones as theirs.

/** TB Gym's own coaching space, whose trainees train with no coach (notes plan N9a2). */
const house = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
const traineeDecisions = [
  'Training',
  'Nutrition',
  'CheckIns',
  'Messaging',
  'ResourceLibrary',
  'Sessions',
].map((feature) => ({
  feature,
  isAllowed: feature === 'Training',
  reason: feature === 'Training' ? 'Granted' : 'NoEntitlement',
}));
/** A finished workout of one's own: no program holds it, so its program's name is empty. */
const ownFinished = historyItem({
  workoutExecutionId: 'own-past',
  name: 'Workout',
  programName: '',
  isOwnWorkout: true,
  date: '2026-09-29',
  completedAtUtc: '2026-09-29T18:10:00Z',
  durationSeconds: 2400,
  completedSetCount: 6,
  totalSetCount: 6,
  volume: [{ unit: 'Kilogram', loadTimesRepetitions: 1450 }],
  personalRecords: [
    {
      setPerformanceId: 'own-set-3',
      exerciseName: 'Goblet squat',
      kind: 'StrongestSet',
      repetitions: 10,
      load: 24,
      unit: 'Kilogram',
      estimatedMax: 32,
      ruleKey: 'StrengthRecords',
      ruleVersion: 2,
    },
  ],
});
/** What a start answers: copied from a finished workout, its exercise still in the pool with an empty set. */
const started = (fromWorkoutId: string | null): OwnWorkoutView => ({
  workoutExecutionId: 'own-new',
  name: 'Workout',
  date: '2026-09-30',
  status: 'InProgress',
  startedAtUtc: '2026-09-30T08:00:00Z',
  completedAtUtc: null,
  version: 1,
  exercises: fromWorkoutId
    ? [
        {
          performanceId: 'perf-goblet',
          exerciseId: 'goblet',
          exerciseName: 'Goblet squat',
          position: 1,
          mediaAssetIds: [],
          previousPerformance: null,
          sets: [
            {
              performanceId: 'set-goblet-1',
              position: 1,
              actualRepetitions: null,
              actualLoad: null,
              actualLoadUnit: null,
              actualRpe: null,
              actualRir: null,
              isCompleted: false,
              clientNote: null,
            },
          ],
        },
      ]
    : [],
  notes: [],
});

/** Training for a trainee of the house: no program, their own finished workout and a program's. */
async function openTraineeTraining(
  page: Page,
  width: number,
  height: number,
  extra: Record<string, (route: Route) => Promise<void> | void> = {},
) {
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [house],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, traineeDecisions),
      'GET /api/training/me/program': (route: Route) =>
        json(route, 200, programView({ program: null })),
      'GET /api/training/me/history': (route: Route) =>
        json(route, 200, historyPage([ownFinished, historyItem()])),
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: true })),
      ...extra,
    },
  });
  await page.goto('/training/program');
  await expect(page.getByRole('heading', { name: 'Training', level: 1 })).toBeVisible();
  // After the first finished workout the actions lead alone, with no picture and no heading (T10b, V8).
  await expect(page.locator('[data-own-row]')).toBeVisible();
  await expect(page.locator('.history-item')).toHaveCount(2);
  await waitForFonts(page);
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee’s Training offers a workout of their own, and history names their own`, async ({
    page,
  }) => {
    await openTraineeTraining(page, width, height);

    await expect(page.getByRole('heading', { name: 'Train on your own' })).toHaveCount(0);
    await expect(page.locator('.kicker')).toHaveText('Your workouts');
    await expect(page.getByRole('button', { name: 'Start a workout' })).toHaveAttribute(
      'data-start-own',
      '',
    );
    await expect(page.getByRole('heading', { name: 'Nothing assigned yet' })).toHaveCount(0);
    await expect(page.getByText('Your coach will put your program here.')).toHaveCount(0);

    // Their own workout is named as theirs, "Your workout" while nobody named it (CX03b2), with no empty
    // program name trailing it.
    const [own, program] = [
      page.locator('.history-item').nth(0),
      page.locator('.history-item').nth(1),
    ];
    await expect(own.locator('.history-top strong')).toHaveText('Your workout');
    await expect(program.locator('.history-top strong')).toHaveText('Upper A');
    await expect(own.locator('.history-meta > :last-child')).toHaveText('Your own workout');
    await expect(own.locator('.history-meta bdi')).toHaveCount(0);
    await expect(program.locator('.history-meta bdi')).toHaveText('Strength Foundations');
    await expect(program.locator('.history-meta')).not.toContainText('Your own workout');
    // Any finished workout can be started again, each button named for its own workout. The name's
    // hidden part is a block of its own, so the name may hold a space before its colon.
    const startFrom = own.locator('[data-start-from]');
    await expect(startFrom).toHaveText('Start from this workout: Your workout, Tue 29 Sep');
    await expect(startFrom).toHaveAccessibleName(
      /^Start from this workout ?: Your workout, Tue 29 Sep$/,
    );
    await expect(program.locator('[data-start-from]')).toHaveAccessibleName(
      /^Start from this workout ?: Upper A, Mon 28 Sep$/,
    );
    await expect(page.locator('[data-start-from]')).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`n9b3-training-trainee-${width}.png`),
      fullPage: true,
    });
  });
}

for (const { button, press, body, first } of [
  {
    button: 'Start a workout',
    press: (page: Page) => page.getByRole('button', { name: 'Start a workout' }),
    body: {},
    first: 'No exercises yet',
  },
  {
    button: 'Start from this workout',
    press: (page: Page) => page.locator('.history-item').first().locator('[data-start-from]'),
    body: { fromWorkoutId: 'own-past' },
    first: 'Goblet squat',
  },
]) {
  test(`“${button}” starts a workout of one’s own and opens the player on it`, async ({ page }) => {
    const sent: unknown[] = [];
    const view = started('fromWorkoutId' in body ? body.fromWorkoutId : null);
    await openTraineeTraining(page, 390, 844, {
      'POST /api/training/me/workouts': (route: Route) => {
        sent.push(route.request().postDataJSON());
        return json(route, 200, view);
      },
      // The player's reads, once it opens on the workout just started.
      'GET /api/training/me/today': (route: Route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          workouts: [],
          ownWorkout: view,
        }),
      'GET /api/training/me/upcoming': (route: Route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-09-30',
          timeZoneId: 'Asia/Beirut',
          hasAssignedProgram: false,
          hasVisibleSessions: false,
          searchThrough: '2026-12-29',
          nextSession: null,
          unfinishedWorkouts: [],
          nextSkip: null,
          todayCoverage: { activeBlock: null, nextBlockStartDate: null },
        }),
    });

    await press(page).click();

    await expect(page).toHaveURL('/training/today?sessionId=own-new');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await expect(page.getByRole('heading', { level: 2, name: first })).toBeVisible();
    expect(sent).toEqual([body]);
  });
}

// Notes plan N9b4: a trainee's Training links to TB Gym's exercise library; a coach's client's never does.
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee’s Training links to TB Gym’s exercise library beside Start a workout, and Browse exercises opens it`, async ({
    page,
  }) => {
    const poolReads: string[] = [];
    await openTraineeTraining(page, width, height, {
      'GET /api/exercise-pool': (route: Route) => {
        poolReads.push(new URL(route.request().url()).searchParams.toString());
        return json(route, 200, poolPage([POOL_BENCH_PRESS, POOL_PLANK]));
      },
    });

    const actions = page.locator('.own-actions');
    await expect(actions.getByRole('button', { name: 'Start a workout' })).toBeVisible();
    const browse = actions.getByRole('link', { name: 'Browse exercises' });
    await expect(browse).toHaveAttribute('href', '/training/pool');
    await expect(browse).toHaveAttribute('data-browse-pool', '');
    await expect(page.getByRole('link', { name: 'Browse exercises' })).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await axe(page);

    await browse.click();

    await expect(page).toHaveURL('/training/pool');
    await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible();
    await expect(page.locator('li.exercise h2')).toHaveText(['Bench press', 'Plank']);
    expect(poolReads).toEqual(['skip=0&take=50']);
  });
}

test('a coach’s client’s Training offers no Browse exercises', async ({ page }) => {
  await openTraining(page, 390, 844, programView({ program: null }));

  await expect(page.getByRole('heading', { name: 'Nothing assigned yet' })).toBeVisible();
  await expect(page.locator('[data-browse-pool]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Browse exercises' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'TB Gym’s programs' })).toHaveCount(0);
});

test('a trainee with no program starts their own workouts on Training, and finds TB Gym’s programs in the dock (CX16b)', async ({
  page,
}) => {
  await openTraineeTraining(page, 390, 844);

  await expect(page.locator('.own-actions').locator(':scope > *')).toHaveText([
    'Start a workout',
    'Browse exercises',
  ]);
  await expect(page.getByRole('link', { name: 'TB Gym’s programs' })).toHaveCount(0);
  await expect(page.locator('main a[href^="/training/house-programs"]')).toHaveCount(0);
  // The dock's Programs place leads there instead, and Training is the lit place.
  const dock = page.getByRole('navigation', { name: 'Client navigation' });
  await expect(dock.getByRole('link', { name: 'Programs', exact: true })).toHaveAttribute(
    'href',
    '/training/house-programs',
  );
  await expect(dock.getByRole('link', { name: 'Training', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Start a workout stays the one filled action.
  await expect(page.locator('.own-actions .tb-button--filled')).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

// Notes plan N9c4: a trainee's started program of TB Gym's, its early start, its closed plan, and the way
// to TB Gym's programs; a coach's client's Training never asks about any of it.

/**
 * A program of TB Gym's the trainee started: this week holds a later session they may start before its day. Its own
 * plan grants unless told; the read says when it does not (CX20a2's `planClosed`).
 */
function houseProgram(planGrants = true) {
  const view = programView();
  view.program!.planClosed = !planGrants;
  const week = view.program!.weeks[2];
  view.program!.weeks[2] = {
    ...week,
    sessions: [
      ...week.sessions,
      { ...programSession('s7', 'Upper B', '2026-10-02', 'Upcoming'), canStartEarly: true },
      programSession('s8', 'Lower B', '2026-10-03', 'Upcoming'),
    ],
  };
  return view;
}

/** The session of the workout left open when its plan stopped (CX20b5): Upper A, started on Tue 29 Sep. */
const LEFT_OPEN_SESSION = 's5-left-open';

/**
 * What the upcoming read says: the trainee's program counts while its plan grants (TRN-034); under a stopped plan its
 * first page lists a workout left open first, marked finish-only (TRN-040, CX20a2), when `leftOpen` says so.
 */
const upcoming = (hasAssignedProgram: boolean, leftOpen = false) => ({
  isAllowed: true,
  accessReason: 'Granted',
  localDate: '2026-09-30',
  timeZoneId: 'Asia/Beirut',
  hasAssignedProgram,
  hasVisibleSessions: hasAssignedProgram,
  searchThrough: '2026-12-29',
  nextSession: null,
  unfinishedWorkouts: leftOpen
    ? [
        {
          date: '2026-09-29',
          timeZoneId: 'Asia/Beirut',
          workout: {
            sessionId: LEFT_OPEN_SESSION,
            mesocycleId: 'block-1',
            workoutExecutionId: 'w-left-open',
            name: 'Upper A',
            coachNotes: null,
            status: 'InProgress',
            startedAtUtc: '2026-09-29T07:00:00Z',
            executionVersion: 3,
            exercises: [],
            notes: [],
          },
          hasMoreNotes: false,
          finishOnly: true,
          programName: 'Strength Foundations',
        },
      ]
    : [],
  nextSkip: null,
  todayCoverage: null,
});

/** The early session once started, as the player reads it from today's list. */
const startedEarly = {
  isAllowed: true,
  accessReason: 'Granted',
  localDate: '2026-09-30',
  ownWorkout: null,
  workouts: [
    {
      sessionId: 's7',
      mesocycleId: 'block-1',
      workoutExecutionId: 'w-s7',
      name: 'Upper B',
      coachNotes: null,
      status: 'InProgress',
      startedAtUtc: '2026-09-30T08:00:00Z',
      executionVersion: 1,
      exercises: [
        {
          prescriptionId: 'exercise-prescription-1',
          performanceId: 'exercise-1',
          prescribedExerciseId: 'row',
          prescribedExerciseName: 'Barbell row',
          actualExerciseId: 'row',
          actualExerciseName: 'Barbell row',
          wasSubstituted: false,
          modificationPolicy: 'Locked',
          alternatives: [],
          coachNotes: null,
          mediaAssetIds: [],
          previousPerformance: null,
          sets: [
            {
              prescriptionId: 'set-prescription-1',
              performanceId: 'set-1',
              position: 1,
              setType: 'Normal',
              prescribedRepetitionsMinimum: 8,
              prescribedRepetitionsMaximum: 12,
              prescribedLoad: null,
              prescribedLoadUnit: 'Kilogram',
              loadStrategy: 'None',
              loadStep: null,
              prescribedTargetRpe: null,
              prescribedTargetRir: null,
              restSeconds: 90,
              tempo: null,
              coachNotes: null,
              actualRepetitions: null,
              actualLoad: null,
              actualLoadUnit: null,
              actualRpe: null,
              actualRir: null,
              isCompleted: false,
              clientNote: null,
            },
          ],
        },
      ],
      notes: [],
    },
  ],
};

const CLOSED_WORDS =
  'This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.';
/** Start now's name, its session named for a screen reader: the hidden part is a block of its own. */
const START_NOW_UPPER_B = /^Start now ?, Upper B$/;

/**
 * Training for a trainee of the house whose program of TB Gym's runs, every call made once the page has
 * loaded recorded in order: the app's own first antiforgery token is not counted as a write's.
 */
async function openHouseProgram(
  page: Page,
  width: number,
  height: number,
  options: {
    planGrants?: boolean;
    /** Under a stopped plan, Upcoming lists a workout left open in it (CX20b5). */
    leftOpen?: boolean;
    /** The house's tier the trainee's own profile names (SUB-019); none unless told. */
    tier?: 'Free' | 'ProPlus' | 'Max';
    extra?: Record<string, (route: Route) => Promise<void> | void>;
    /** This phone has not answered the health self-check (CX15); it keeps the day's date unless told. */
    asksHealthCheck?: boolean;
  } = {},
) {
  if (!options.asksHealthCheck) await keepHealthCheck(page, user.id, '2026-09-30');
  const calls: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) calls.push(`${request.method()} ${url.pathname}`);
  });
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [house],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, traineeDecisions),
      'GET /api/training/me/program': (route: Route) =>
        json(route, 200, houseProgram(options.planGrants ?? true)),
      'GET /api/training/me/history': (route: Route) =>
        json(route, 200, historyPage([ownFinished, historyItem()])),
      'GET /api/client-profile/me': (route: Route) =>
        json(
          route,
          200,
          finishedProfile({
            selfDirected: true,
            ...(options.tier ? { houseTier: options.tier } : {}),
          }),
        ),
      'GET /api/training/me/upcoming': (route: Route) =>
        json(route, 200, upcoming(options.planGrants ?? true, options.leftOpen ?? false)),
      ...houseWorkspace('2026-09-30'),
      ...options.extra,
    },
  });
  await page.goto('/training/program');
  await expect(page.getByRole('heading', { name: 'Training', level: 1 })).toBeVisible();
  await expect(page.locator('.hero h2')).toHaveText('Strength Foundations');
  await expect(page.getByText('Personal record:').first()).toBeAttached();
  await waitForFonts(page);
  // The session's own first token was fetched as the app started: it is not one of the writes'.
  expect(calls).toContain('GET /api/auth/csrf');
  calls.length = 0;
  return calls;
}

test.describe('a trainee’s program of TB Gym’s (notes plan N9c4)', () => {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}px it offers Start now on a later session of this week and workouts of one’s own at its foot`, async ({
      page,
    }) => {
      await openHouseProgram(page, width, height);

      const week = page.locator('section[aria-labelledby="focus-heading"]');
      const startNow = week.getByRole('button', { name: START_NOW_UPPER_B });
      await expect(startNow).toBeVisible();
      await expect(startNow).toHaveText('Start now, Upper B');
      await expect(page.locator('[data-start-early]')).toHaveCount(1);
      await expect(week.locator('.session').nth(3).getByRole('button')).toHaveCount(0);
      // Today's session leads, as for anyone.
      await expect(
        page.locator('.hero').getByRole('link', { name: 'Start workout' }),
      ).toBeVisible();

      // TB Gym's programs are the dock's Programs place (CX16b, L216): nothing of them at the foot.
      await expect(page.getByRole('link', { name: 'TB Gym’s programs' })).toHaveCount(0);
      await expect(page.locator('main a[href^="/training/house-programs"]')).toHaveCount(0);
      await expect(page.getByText('See what’s next')).toHaveCount(0);
      // Beside a running program a trainee starts workouts of their own (TRN-045, CX20b6); history stands.
      await expect(page.locator('.house-next > *')).toHaveText([
        'Start a workout of your own',
        'Browse exercises',
      ]);
      await expect(page.locator('[data-start-from]')).toHaveCount(2);
      await expect(page.locator('.history-item')).toHaveCount(2);
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c4-training-house-${width}.png`),
        fullPage: true,
      });
      // The week alone, Start now in view (a full page puts the tab bar over it).
      await week.screenshot({
        path: test.info().outputPath(`n9c4-training-start-now-${width}.png`),
      });

      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await expectNoHorizontalOverflow(page);
      await expect(startNow).toBeVisible();
    });
  }

  test('Start now starts the session after a fresh token and opens the player on it', async ({
    page,
  }) => {
    const sent: unknown[] = [];
    const calls = await openHouseProgram(page, 390, 844, {
      extra: {
        'POST /api/training/me/sessions/s7/start': (route: Route) => {
          sent.push(route.request().postDataJSON());
          return json(route, 200, {
            id: 'w-s7',
            status: 'InProgress',
            version: 1,
            startedAtUtc: '2026-09-30T08:00:00Z',
            completedAtUtc: null,
          });
        },
        'GET /api/training/me/today': (route: Route) => json(route, 200, startedEarly),
      },
    });

    expect(calls).not.toContain('GET /api/auth/csrf');

    await page.getByRole('button', { name: START_NOW_UPPER_B }).click();

    await expect(page).toHaveURL('/training/today?sessionId=s7');
    await expect(page.getByRole('heading', { level: 1, name: 'Upper B' })).toBeVisible();
    // Nothing was asked first.
    expect(sent).toEqual([{}]);
    // A token fetched after the press, before the write: the app's first one was cleared on load.
    const start = calls.indexOf('POST /api/training/me/sessions/s7/start');
    expect(start).toBeGreaterThan(-1);
    expect(calls.slice(0, start)).toContain('GET /api/auth/csrf');
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual([
      'POST /api/training/me/sessions/s7/start',
    ]);
  });

  test('Start now asks the health self-check first; three No start the session and the player says the stop line (CX15)', async ({
    page,
  }) => {
    const sent: unknown[] = [];
    const calls = await openHouseProgram(page, 390, 844, {
      asksHealthCheck: true,
      extra: {
        'POST /api/training/me/sessions/s7/start': (route: Route) => {
          sent.push(route.request().postDataJSON());
          return json(route, 200, {
            id: 'w-s7',
            status: 'InProgress',
            version: 1,
            startedAtUtc: '2026-09-30T08:00:00Z',
            completedAtUtc: null,
          });
        },
        'GET /api/training/me/today': (route: Route) => json(route, 200, startedEarly),
      },
    });

    const startNow = page.getByRole('button', { name: START_NOW_UPPER_B });
    await startNow.click();
    const sheet = healthSheet(page);
    await expect(sheet).toBeVisible();
    expect(sent).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(startNow).toBeFocused();
    expect(sent).toEqual([]);

    await startNow.click();
    await answerHealthCheck(page);
    await expect(page).toHaveURL('/training/today?sessionId=s7');
    await expect(page.getByRole('heading', { level: 1, name: 'Upper B' })).toBeVisible();
    await expect(page.locator('[data-stop-line]')).toHaveText(
      'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.',
    );
    expect(sent).toEqual([{}]);
    expect(calls.filter((call) => call.startsWith('POST'))).toEqual([
      'POST /api/training/me/sessions/s7/start',
    ]);
    const kept = await keptOnThisPhone(page);
    expect(Object.entries(kept).filter(([key]) => key.includes('health'))).toEqual([
      [healthCheckKey(user.id), '2026-09-30'],
    ]);
  });

  test.describe('a start the server refuses', () => {
    test.use({
      allowedConsoleErrors: {
        patterns: [/status of 409 .*\/api\/training\/me\/sessions\/s7\/start/],
      },
    });

    test('is said under the session, and the page stays', async ({ page }) => {
      await openHouseProgram(page, 390, 844, {
        extra: {
          'POST /api/training/me/sessions/s7/start': (route: Route) =>
            json(route, 409, { code: 'program_plan_closed', message: 'Server wording' }),
        },
      });

      await page.getByRole('button', { name: START_NOW_UPPER_B }).click();

      const session = page.locator('section[aria-labelledby="focus-heading"] .session').nth(2);
      await expect(session.getByRole('alert')).toHaveText(CLOSED_WORDS);
      await expect(page.getByRole('alert')).toHaveCount(1);
      await expect(page).toHaveURL('/training/program');
      await expect(page.getByRole('button', { name: START_NOW_UPPER_B })).toBeEnabled();
      await expectNoHorizontalOverflow(page);
      await axe(page);
    });
  });

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`at ${width}px a program whose plan stopped says its sessions are closed and offers nothing new, in the dark too`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await openHouseProgram(page, width, height, { planGrants: false });

      const hero = page.locator('.hero');
      await expect(hero.locator('[data-plan-closed]')).toHaveText(CLOSED_WORDS);
      await expect(hero.getByRole('link')).toHaveCount(0);
      await expect(hero.getByRole('button')).toHaveCount(0);
      const week = page.locator('section[aria-labelledby="focus-heading"]');
      await expect(week.getByRole('link')).toHaveCount(0);
      await expect(page.locator('[data-start-early]')).toHaveCount(0);
      await page.getByRole('button', { name: /Week 2/ }).click();
      await expect(page.locator('#week-2 .session.is-Missed')).toBeVisible();
      await expect(page.getByRole('button', { name: /Do it now/ })).toHaveCount(0);
      // With no program running, a workout of their own; TB Gym's programs are the dock's place (CX16b).
      await expect(page.getByRole('link', { name: 'TB Gym’s programs' })).toHaveCount(0);
      await expect(
        page.locator('.house-next').getByRole('button', { name: 'Start a workout' }),
      ).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c4-training-closed-${width}-dark.png`),
        fullPage: true,
      });
    });
  }

  test('beside a finished program a trainee starts a workout of their own from its foot, and from history', async ({
    page,
  }) => {
    const sent: unknown[] = [];
    const view = started(null);
    const finished = programView();
    finished.program!.phase = 'Finished';
    finished.program!.currentWeekNumber = null;
    await openHouseProgram(page, 390, 844, {
      extra: {
        'GET /api/training/me/program': (route: Route) => json(route, 200, finished),
        // A trainee's finished program reads its end (CX22c): nothing to say here, and no way on.
        'GET /api/training/me/programs/block-1/end': (route: Route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            end: houseProgramEndView({ id: 'block-1', lines: [], again: null, next: null }),
          }),
        'POST /api/training/me/workouts': (route: Route) => {
          sent.push(route.request().postDataJSON());
          return json(route, 200, view);
        },
        // The player's reads, once it opens on the workout just started.
        'GET /api/training/me/today': (route: Route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-09-30',
            workouts: [],
            ownWorkout: view,
          }),
        'GET /api/training/me/upcoming': (route: Route) => json(route, 200, upcoming(false)),
      },
    });

    await expect(page.locator('.hero-eyebrow')).toHaveText('Program finished');
    const foot = page.locator('.house-next');
    await expect(foot.getByRole('button', { name: 'Start a workout' })).toBeVisible();
    await expect(foot.getByRole('link', { name: 'Browse exercises' })).toHaveAttribute(
      'href',
      '/training/pool',
    );
    // Two actions, no third: TB Gym's programs are the dock's Programs place (CX16b).
    await expect(foot.locator(':scope > *')).toHaveText(['Start a workout', 'Browse exercises']);
    await expect(page.getByRole('link', { name: 'TB Gym’s programs' })).toHaveCount(0);
    await expect(page.locator('.history-item [data-start-from]')).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath('n9c4-training-finished-own-390.png'),
      fullPage: true,
    });

    await foot.getByRole('button', { name: 'Start a workout' }).click();

    await expect(page).toHaveURL('/training/today?sessionId=own-new');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    expect(sent).toEqual([{}]);
  });

  test('a coach’s client’s Training never asks about a plan behind the program, nor links TB Gym’s programs', async ({
    page,
  }) => {
    const calls: string[] = [];
    page.on('request', (request) => calls.push(new URL(request.url()).pathname));
    await openTraining(page, 390, 844);

    await expect(page.locator('.hero').getByRole('link', { name: 'Start workout' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'TB Gym’s programs' })).toHaveCount(0);
    expect(calls).toContain('/api/client-profile/me');
    // One read of the upcoming week, the dock's for its plate (UI plan R7.2b): none from Training's
    // page, which training-program.spec.ts pins for the page itself.
    await expect(page.locator('app-client-tabs a.plate')).toHaveAttribute('data-look', 'quiet');
    await page.waitForLoadState('networkidle');
    expect(calls.filter((path) => path === '/api/training/me/upcoming')).toHaveLength(1);
  });
});

test.describe('a start the server refuses', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [
        /status of 409 .*\/api\/training\/me\/workouts/,
        /status of 500 .*\/api\/client-profile\/me/,
      ],
    },
  });

  test('one already in progress is said under the workout it was asked from, with Carry on', async ({
    page,
  }) => {
    await openTraineeTraining(page, 390, 844, {
      'POST /api/training/me/workouts': (route: Route) =>
        json(route, 409, {
          code: 'own_workout_in_progress',
          message:
            'You have a workout you have not finished. Carry on with it, or finish it first.',
        }),
    });
    const own = page.locator('.history-item').nth(0);

    await own.locator('[data-start-from]').click();

    const problem = own.locator('.own-problem');
    await expect(problem.getByRole('alert')).toHaveText(
      'You have a workout you haven’t finished. Carry on with it, or finish it first.',
    );
    await expect(problem.getByRole('link', { name: 'Carry on' })).toHaveAttribute(
      'href',
      '/training/today',
    );
    // Said once, where it was asked.
    await expect(page.locator('.own-problem')).toHaveCount(1);
    await expect(page).toHaveURL('/training/program');
    await expectNoHorizontalOverflow(page);
    await axe(page);
  });

  test('when the profile cannot say who reads, the page says it couldn’t load the training, and Try again reads it (T3)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let profileFails = true;
    await mockSession(page, {
      memberships: [house],
      user,
      extra: {
        'GET /api/client-access/me': (route: Route) => json(route, 200, traineeDecisions),
        'GET /api/training/me/program': (route: Route) =>
          json(route, 200, programView({ program: null })),
        'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
        'GET /api/client-profile/me': (route: Route) =>
          profileFails
            ? json(route, 500, { title: 'Server error' })
            : json(route, 200, finishedProfile({ selfDirected: true })),
      },
    });
    await page.goto('/training/program');

    const failed = page.locator('[data-profile-failed]');
    await expect(failed).toHaveAttribute('role', 'alert');
    await expect(failed).toContainText('We couldn’t load your training.');
    await expect(page.getByRole('heading', { name: 'No workouts yet' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Nothing assigned yet' })).toHaveCount(0);
    await expect(page.locator('[data-start-own], [data-start-from]')).toHaveCount(0);
    await expect(page.locator('.history-item')).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await axe(page);

    profileFails = false;
    await failed.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('[data-start-own]')).toBeVisible();
    await expect(failed).toHaveCount(0);
  });
});

// The trainee fix plan's T9c: a past workout's page, opened from history's name and day. A finished workout of
// one's own is removed from its header's menu and its logged sets corrected from theirs (D5); the page follows
// the person's mode, under the tab bar with Training the tab in use.

/** T9a's read of the trainee's finished workout of their own: Goblet squat with a record, then a set left. */
function ownPast(
  overrides: {
    corrected?: number;
    version?: number;
    kind?: 'StrongestSet' | 'HeaviestWeight' | 'MostReps';
  } = {},
) {
  const logged = (
    id: string,
    position: number,
    load: number,
    reps: number,
    isCorrected = false,
  ) => ({
    performanceId: id,
    position,
    actualRepetitions: reps,
    actualLoad: load,
    actualLoadUnit: 'Kilogram',
    actualRpe: null,
    actualRir: null,
    isCompleted: true,
    clientNote: null,
    isCorrected,
  });
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: null,
    own: {
      workoutExecutionId: 'own-past',
      name: 'Workout',
      date: '2026-09-29',
      status: 'Completed',
      startedAtUtc: '2026-09-29T17:30:00Z',
      completedAtUtc: '2026-09-29T18:10:00Z',
      version: overrides.version ?? 9,
      exercises: [
        {
          performanceId: 'perf-goblet',
          exerciseId: 'goblet',
          exerciseName: 'Goblet squat',
          position: 1,
          mediaAssetIds: [],
          previousPerformance: null,
          sets: [
            logged('own-set-1', 1, 20, 12),
            logged('own-set-2', 2, 22, 10),
            logged(
              'own-set-3',
              3,
              overrides.corrected ?? 24,
              10,
              overrides.corrected !== undefined,
            ),
          ],
        },
        {
          performanceId: 'perf-plank',
          exerciseId: 'plank',
          exerciseName: 'Plank',
          position: 2,
          mediaAssetIds: [],
          previousPerformance: null,
          sets: [
            {
              performanceId: 'own-set-4',
              position: 1,
              actualRepetitions: null,
              actualLoad: null,
              actualLoadUnit: null,
              actualRpe: null,
              actualRir: null,
              isCompleted: false,
              clientNote: null,
              isCorrected: false,
            },
          ],
        },
      ],
      notes: [
        {
          id: 'note-1',
          exercisePerformanceId: null,
          authorUserId: user.id,
          authorRole: 'Client',
          text: 'Short on time, so Plank waits for next time.',
          createdAtUtc: '2026-09-29T18:05:00Z',
        },
      ],
    },
    programName: null,
    startedOn: '2026-09-29',
    plannedOn: null,
    summary: {
      durationSeconds: 2400,
      completedSetCount: 3,
      totalSetCount: 4,
      volume: [],
      personalRecords: [
        {
          setPerformanceId: 'own-set-3',
          exerciseName: 'Goblet squat',
          kind: overrides.kind ?? 'StrongestSet',
          repetitions: 10,
          load: overrides.corrected ?? 24,
          unit: 'Kilogram',
          // SetStrength v1: load × (1 + 10 ÷ 30), on a PR alone.
          estimatedMax:
            (overrides.kind ?? 'StrongestSet') === 'StrongestSet'
              ? Math.round(((overrides.corrected ?? 24) * 4000) / 3) / 1000
              : null,
          ruleKey: 'StrengthRecords',
          ruleVersion: 2,
        },
      ],
      startingLines: [],
      finishedProgram: null,
    },
    actions: {
      canLog: false,
      canFinish: false,
      canDiscard: false,
      canRemove: true,
      canCorrect: true,
    },
    nextNotesSkip: null,
  };
}

const PAST_ROUTE = 'GET /api/training/me/workouts/own-past';

/** From Training's history to the workout's page, by the row's name and day. */
async function openPastWorkout(page: Page) {
  await page.locator('.history-item a.history-top').first().click();
  await expect(page).toHaveURL('/training/workouts/own-past');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your workout', exact: true }),
  ).toBeVisible();
  await waitForFonts(page);
}

for (const [width, height] of [
  [390, 844],
  [320, 640],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee opens a finished workout of their own from history (T9c)`, async ({
    page,
  }) => {
    await openTraineeTraining(page, width, height, {
      [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
    });
    const link = page.locator('.history-item a.history-top').first();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await openPastWorkout(page);

    await expect(page.locator('.kicker')).toHaveText('Your own workout');
    await expect(page.locator('.when')).toHaveText('Tue 29 Sep · 40 min');
    await expect(page.locator('.exercise h2')).toHaveText(['Goblet squat', 'Plank']);
    await expect(page.locator('.set .figures')).toHaveText([
      '20 kg × 12',
      '22 kg × 10',
      '24 kg × 10',
    ]);
    await expect(page.locator('.set .pr-badge')).toHaveCount(1);
    await expect(page.getByText('Not logged')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start from this workout' })).toBeVisible();
    // Training stays the tab in use, as on its other pages.
    await expect(
      page.locator('app-client-tabs').getByRole('link', { name: 'Training' }),
    ).toHaveAttribute('aria-current', 'true');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`t9c-past-workout-${width}.png`),
      fullPage: true,
    });
  });
}

test('at 390px a coach’s workout reads its program on history’s row and on its page, as a program’s does (CX11b2)', async ({
  page,
}) => {
  const coachFinished = {
    ...ownFinished,
    name: 'Day A',
    programName: 'Full Body Starter',
  };
  const past = ownPast();
  await openTraineeTraining(page, 390, 844, {
    'GET /api/training/me/history': (route: Route) =>
      json(route, 200, historyPage([coachFinished, historyItem()])),
    [PAST_ROUTE]: (route: Route) =>
      json(route, 200, {
        ...past,
        own: { ...past.own, name: 'Day A', source: coachSourceView() },
        programName: 'Full Body Starter',
      }),
  });

  const row = page.locator('.history-item').nth(0);
  await expect(row.locator('.history-top strong')).toHaveText('Day A');
  await expect(row.locator('.history-meta bdi')).toHaveText('Full Body Starter');
  await expect(row.locator('.history-meta')).not.toContainText('Your own workout');
  // Its actions stay a workout of one's own's.
  await expect(row.locator('[data-start-from]')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('cx11b2-history-390.png') });

  await row.locator('a.history-top').click();
  await expect(page).toHaveURL('/training/workouts/own-past');
  await expect(page.getByRole('heading', { level: 1, name: 'Day A', exact: true })).toBeVisible();
  await expect(page.locator('.kicker')).toHaveText('Full Body Starter');
  await expect(page.getByRole('button', { name: 'Start from this workout' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More for this workout' })).toBeVisible();
  await waitForFonts(page);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('cx11b2-past-workout-390.png'),
    fullPage: true,
  });
});

test('at 390px in dark mode and at 200% text a past workout’s page keeps its words apart (T9c)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openTraineeTraining(page, 390, 844, {
    [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
  });
  await openPastWorkout(page);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('t9c-past-workout-390-dark.png'),
    fullPage: true,
  });

  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
  await expectPastHeadingWhole(page);
  // Each set's menu stays beside its line, never past the screen's edge.
  const menus = page.locator('.set button[aria-label^="More for set"]');
  await expect(menus).toHaveCount(3);
  const rights = await menus.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().right),
  );
  for (const right of rights) expect(right).toBeLessThanOrEqual(390);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('t9c-past-workout-390-200.png'),
    fullPage: true,
  });
});

// The trainee fix plan's T12b: one mark a set, by its kind; on a narrow phone "Heaviest weight" wraps under the
// set, never beside it, on the past workout's page and in Training's history.
test('at 320px a set’s mark goes under the set, never beside it (T12b)', async ({ page }) => {
  await openTraineeTraining(page, 320, 720, {
    [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast({ kind: 'HeaviestWeight' })),
  });
  const history = page.locator('.history-item').first().locator('.records li');
  await expect(history.locator('.pr-badge')).toHaveText('PR');
  await expect(history).toHaveAttribute('data-record-kind', 'StrongestSet');
  const under = async (line: Locator, mark: Locator, set: Locator) => {
    const [markBox, setBox] = [await mark.boundingBox(), await set.boundingBox()];
    expect(markBox && setBox).toBeTruthy();
    // The mark starts below the set's line, at the line's start.
    expect(markBox!.y).toBeGreaterThanOrEqual(setBox!.y + setBox!.height - 1);
    const lineBox = await line.boundingBox();
    expect(markBox!.x).toBeLessThanOrEqual(lineBox!.x + 16);
  };
  await under(history, history.locator('.pr-badge'), history.locator('b'));

  await openPastWorkout(page);
  const marked = page.locator('.set').filter({ has: page.locator('.pr-badge') });
  await expect(marked).toHaveCount(1);
  await expect(marked.locator('.pr-badge')).toHaveText('Heaviest weight');
  await expect(marked.locator('.set-line')).toContainText(', heaviest weight');
  await under(marked.locator('.set-line'), marked.locator('.pr-badge'), marked.locator('.figures'));
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('t12b-past-workout-320.png'),
    fullPage: true,
  });
});

// The trainee fix plan's T10b (D9): a trainee's saved routines on Training, and Save as a routine on a past
// workout's page. The house keeps routines switched off unless a test answers the routines read.

const routinesOn = (list = routinesView([routineView(), longRoutine()])) => ({
  'GET /api/training/me/routines': (route: Route) => json(route, 200, list),
});
/** A routine with a long name, which wraps at 320 px, never pushing the page sideways. */
const longRoutine = () =>
  routineView({
    routineId: 'routine-2',
    name: 'Upper body strength with a long name that wraps',
    version: 2,
    lastStartedOn: null,
    exercises: [
      routineExerciseView(),
      routineExerciseView({ exerciseId: 'plank', exerciseName: 'Plank', position: 2, sets: 2 }),
    ],
  });

for (const [width, height] of [
  [390, 844],
  [320, 640],
  [1440, 900],
] as const) {
  test(`at ${width}px a trainee’s Training leads with its actions, then Your routines, then Your logbook (T10b, CX42b)`, async ({
    page,
  }) => {
    await openTraineeTraining(page, width, height, routinesOn());

    await expect(page.locator('.kicker')).toHaveText('Your workouts');
    await expect(page.locator('app-empty-state')).toHaveCount(0);
    await expect(page.locator('h2')).toHaveText(['Your routines', 'Your logbook']);
    const cards = page.locator('.routine');
    await expect(cards.locator('.routine-name')).toHaveText([
      'Push day',
      'Upper body strength with a long name that wraps',
    ]);
    await expect(cards.first().locator('.routine-meta')).toHaveText(
      /^1 exercise\s*·\s*, last done Sun 15 Nov$/,
    );
    await expect(cards.nth(1).locator('.routine-meta')).toHaveText('2 exercises');
    // The name's hidden part is a block of its own, so the name may hold a space before its colon (as T9c's).
    await expect(cards.first().getByRole('button', { name: /^Start ?: Push day$/ })).toBeVisible();
    await expect(cards.first().getByRole('button', { name: 'More for Push day' })).toBeVisible();
    // Every Start and menu is a thumb's 44 px.
    for (const target of await page.locator('.routine button').all()) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`t10b-training-routines-${width}.png`),
      fullPage: true,
    });
  });
}

test('at 390px in dark mode and at 200% text a trainee’s routines keep their words apart (T10b)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openTraineeTraining(page, 390, 844, routinesOn());
  await expect(page.locator('.routine')).toHaveCount(2);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('t10b-training-routines-390-dark.png'),
    fullPage: true,
  });

  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
  // Each routine's menu keeps its 44 px beside a long name, never past the screen's edge.
  const menus = page.locator('.routine button[aria-label^="More for"]');
  const rights = await menus.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().right),
  );
  for (const right of rights) expect(right).toBeLessThanOrEqual(390);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('t10b-training-routines-390-200.png'),
    fullPage: true,
  });
});

test('a trainee renames a routine, removes it, and starts a workout from one (T10b)', async ({
  page,
}) => {
  const sent: { route: string; body: unknown }[] = [];
  const record = (route: Route) =>
    sent.push({
      route: `${route.request().method()} ${new URL(route.request().url()).pathname}`,
      body: route.request().postDataJSON(),
    });
  const view = { ...started(null), name: 'Push', exercises: started('own-past').exercises };
  await openTraineeTraining(page, 390, 844, {
    ...routinesOn(),
    'PUT /api/training/me/routines/routine-1': (route: Route) => {
      record(route);
      return json(route, 200, routineView({ name: 'Push', version: 2 }));
    },
    'DELETE /api/training/me/routines/routine-2': (route: Route) => {
      record(route);
      return route.fulfill({ status: 204 });
    },
    'POST /api/training/me/workouts': (route: Route) => {
      record(route);
      return json(route, 200, view);
    },
    'GET /api/training/me/today': (route: Route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-09-30',
        workouts: [],
        ownWorkout: view,
      }),
    'GET /api/training/me/upcoming': (route: Route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-09-30',
        timeZoneId: 'Asia/Beirut',
        hasAssignedProgram: false,
        hasVisibleSessions: false,
        searchThrough: '2026-12-29',
        nextSession: null,
        unfinishedWorkouts: [],
        nextSkip: null,
        todayCoverage: { activeBlock: null, nextBlockStartDate: null },
      }),
  });

  await page.getByRole('button', { name: 'More for Push day' }).click();
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Rename routine' });
  await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('Push day');
  await axe(page);
  await page.screenshot({ path: test.info().outputPath('t10b-rename-390.png') });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Push');
  await sheet.getByRole('button', { name: 'Rename' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.routine-name').first()).toHaveText('Push');

  await page
    .getByRole('button', { name: 'More for Upper body strength with a long name that wraps' })
    .click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  const question = page.getByRole('dialog', {
    name: 'Remove Upper body strength with a long name that wraps?',
  });
  await expect(question).toContainText('Workouts you did from it stay in your history.');
  await axe(page);
  await page.screenshot({ path: test.info().outputPath('t10b-remove-routine-390.png') });
  await question.getByRole('button', { name: 'Remove routine' }).click();
  await expect(page.locator('.routine')).toHaveCount(1);
  await expect(page.getByText('Routine removed.')).toBeVisible();

  await page.getByRole('button', { name: /^Start ?: Push$/ }).click();
  await expect(page).toHaveURL('/training/today?sessionId=own-new');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Push');
  expect(sent).toEqual([
    { route: 'PUT /api/training/me/routines/routine-1', body: { version: 1, name: 'Push' } },
    { route: 'DELETE /api/training/me/routines/routine-2', body: { version: 2 } },
    { route: 'POST /api/training/me/workouts', body: { fromRoutineId: 'routine-1' } },
  ]);
});

for (const [width, height, dark] of [
  [390, 844, false],
  [390, 844, true],
  [1440, 900, false],
] as const) {
  test(`at ${width}px${dark ? ' in dark mode' : ''} a past workout of one’s own offers Save as a routine under its start (T10b)`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    const saves: unknown[] = [];
    await openTraineeTraining(page, width, height, {
      ...routinesOn(routinesView([routineView()])),
      [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
      'POST /api/training/me/routines': (route: Route) => {
        saves.push(route.request().postDataJSON());
        return json(route, 200, routineView({ routineId: 'routine-3', name: 'Legs' }));
      },
    });
    await openPastWorkout(page);

    const offer = page.locator('.offer');
    await expect(offer.getByRole('button')).toHaveText([
      'Start from this workout',
      'Save as a routine',
    ]);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`t10b-past-save-${width}${dark ? '-dark' : ''}.png`),
      fullPage: true,
    });

    await offer.getByRole('button', { name: 'Save as a routine' }).click();
    const sheet = page.getByRole('dialog', { name: 'Save as a routine' });
    await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('');
    await sheet.getByRole('textbox', { name: 'Name' }).fill('Legs');
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`t10b-past-save-sheet-${width}${dark ? '-dark' : ''}.png`),
    });
    await sheet.getByRole('button', { name: 'Save routine' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByText('Routine saved. Start it from Today or Training.')).toBeVisible();
    expect(saves).toEqual([{ name: 'Legs', fromWorkoutId: 'own-past' }]);
  });
}

// The trainee fix plan's CX21b2: at Free's limit what Pro keeps and costs, before it the count, under Pro neither.

/** Pro on sale at USD 10 for 5 weeks, asks closed (paying opens soon) unless `open`. */
const proOnSale = (open = false) => ({
  'GET /api/house-plans/me': (route: Route) =>
    json(
      route,
      200,
      housePlansView({
        asksOpen: open,
        whishNumber: open ? '+961 70 123456' : null,
        plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
        contact: null,
      }),
    ),
});
const threeKept = () =>
  routinesView([
    routineView(),
    routineView({ routineId: 'routine-2' }),
    routineView({ routineId: 'routine-3' }),
  ]);

for (const [width, height, dark] of [
  [320, 640, false],
  [390, 844, false],
  [1440, 900, false],
  [320, 640, true],
  [390, 844, true],
  [1440, 900, true],
] as const) {
  test(`at ${width}px${dark ? ' in dark mode' : ''} a past workout’s page at Free’s limit says what Pro keeps and costs in Save’s place (T10b, CX21b2)`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await openTraineeTraining(page, width, height, {
      ...routinesOn(threeKept()),
      ...proOnSale(),
      [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
    });
    await openPastWorkout(page);

    await expect(page.getByRole('button', { name: 'Save as a routine' })).toHaveCount(0);
    await expect(page.locator('[data-routine-count]')).toHaveCount(0);
    await expect(page.locator('[data-routine-limit]')).toHaveText(
      'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
    );
    await expect(page.locator('[data-price-line]')).toHaveText(
      'With Pro · USD 10 for 5 weeks · paying opens soon',
    );
    await expect(page.locator('[data-get-pro]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`cx21b2-past-limit-${width}${dark ? '-dark' : ''}.png`),
      fullPage: true,
    });
  });
}

test('at 360px with 200% text a past workout’s page keeps the limit and its price apart and each set’s menu in its row, nothing sideways (CX21b2, CX48b2b)', async ({
  page,
}) => {
  await openTraineeTraining(page, 360, 800, {
    ...routinesOn(threeKept()),
    ...proOnSale(true),
    [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
  });
  await openPastWorkout(page);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectPastHeadingWhole(page);

  const limit = page.locator('[data-routine-limit]');
  const price = page.locator('[data-price-line]');
  const getPro = page.locator('a[data-get-pro]');
  await expect(price).toHaveText('With Pro · USD 10 for 5 weeks');
  const [limitBox, priceBox, linkBox] = [
    (await limit.boundingBox())!,
    (await price.boundingBox())!,
    (await getPro.boundingBox())!,
  ];
  // One under the other, never over each other.
  expect(priceBox.y).toBeGreaterThanOrEqual(limitBox.y + limitBox.height - 1);
  expect(linkBox.y).toBeGreaterThanOrEqual(priceBox.y + priceBox.height - 1);
  expect(linkBox.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalOverflow(page);
  // Each set's menu keeps its square inside its line's row, so inside the screen (CX48b2b: shrunk with the line,
  // its button ran past the card and, with a longer line, the screen's edge).
  const menus = page.locator('.set button[aria-label^="More for set"]');
  await expect(menus).toHaveCount(3);
  const edges = await menus.evaluateAll((items) =>
    items.map((item) => ({
      button: item.getBoundingClientRect().right,
      row: item.closest('.set-row')!.getBoundingClientRect().right,
    })),
  );
  for (const { button, row } of edges) {
    expect(button).toBeLessThanOrEqual(row + 0.5);
    expect(button).toBeLessThanOrEqual(360);
  }
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('cx21b2-past-limit-360-200.png'),
    fullPage: true,
  });
});

test('at Free’s limit with asks open, Get Pro on a past workout’s page opens Membership (CX21b2)', async ({
  page,
}) => {
  await openTraineeTraining(page, 390, 844, {
    ...routinesOn(threeKept()),
    ...proOnSale(true),
    [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
  });
  await openPastWorkout(page);

  await expect(page.locator('[data-price-line]')).toHaveText('With Pro · USD 10 for 5 weeks');
  const getPro = page.getByRole('link', { name: 'Get Pro, to keep 50 routines' });
  await expect(getPro).toHaveText('Get Pro');
  expect((await getPro.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await axe(page);
  await getPro.click();
  await expect(page).toHaveURL('/plan');
  await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();
});

test('before Free’s limit a past workout’s page counts the routines saved under Save, and under Pro says nothing (CX21b2)', async ({
  page,
}) => {
  await openTraineeTraining(page, 390, 844, {
    ...routinesOn(routinesView([routineView(), routineView({ routineId: 'routine-2' })])),
    [PAST_ROUTE]: (route: Route) => json(route, 200, ownPast()),
  });
  await openPastWorkout(page);

  const save = page.getByRole('button', { name: 'Save as a routine' });
  const count = page.locator('[data-routine-count]');
  await expect(count).toHaveText('Routines saved: 2 of 3');
  expect((await count.boundingBox())!.y).toBeGreaterThan((await save.boundingBox())!.y);
  await expect(page.locator('[data-routine-limit]')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: test.info().outputPath('cx21b2-past-count-390.png') });

  // Under Pro: the button, no count, and no plans read.
  let plansRead = 0;
  await page.route('**/api/house-plans/me', (route) => {
    plansRead += 1;
    return route.fallback();
  });
  await page.route('**/api/training/me/routines', (route) =>
    json(
      route,
      200,
      routinesView([routineView()], { limit: 50, isFreeLimit: false, canSave: true }),
    ),
  );
  await page.reload();
  await expect(save).toBeVisible();
  await expect(page.locator('[data-routine-count]')).toHaveCount(0);
  expect(plansRead).toBe(0);
});

test('a trainee corrects a set, then removes the workout, and Training says so (T9c)', async ({
  page,
}) => {
  const sent: { route: string; body: unknown }[] = [];
  let corrected = false;
  await openTraineeTraining(page, 390, 844, {
    [PAST_ROUTE]: (route: Route) =>
      json(route, 200, ownPast(corrected ? { corrected: 80, version: 10 } : {})),
    'PUT /api/training/me/workouts/own-past/sets/own-set-3/correction': (route: Route) => {
      sent.push({ route: 'correct', body: route.request().postDataJSON() });
      corrected = true;
      return json(route, 200, ownPast({ corrected: 80, version: 10 }));
    },
    'POST /api/training/me/workouts/own-past/remove': (route: Route) => {
      sent.push({ route: 'remove', body: route.request().postDataJSON() });
      return route.fulfill({ status: 204 });
    },
  });
  await openPastWorkout(page);

  // The record set: its menu, "Correct this set", then the sheet in the person's mode.
  await page.getByRole('button', { name: 'More for set 3 of Goblet squat' }).click();
  await page.getByRole('button', { name: 'Correct this set' }).click();
  const sheet = page.getByRole('dialog', { name: 'Correct this set' });
  await expect(sheet.locator('[data-was]')).toHaveText('Was 24 kg × 10.');
  await expect(sheet.getByRole('spinbutton', { name: 'Weight' })).toHaveValue('24');
  await axe(page);
  await page.screenshot({ path: test.info().outputPath('t9c-correct-set-390.png') });
  await sheet.getByRole('spinbutton', { name: 'Weight' }).fill('80');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('app-toast-host')).toContainText('Set corrected.');
  await expect(page.locator('.set').nth(2)).toContainText('80 kg × 10');
  await expect(page.locator('.set').nth(2).locator('[data-corrected]')).toHaveText('Corrected');
  expect(sent[0]).toEqual({
    route: 'correct',
    body: { repetitions: 10, load: 80, loadUnit: 'Kilogram', rpe: null, rir: null, version: 9 },
  });

  // Removing it, from the header's menu only, asks in the danger colour.
  await page.locator('.head').getByRole('button', { name: 'More for this workout' }).click();
  await page.getByRole('button', { name: 'Remove workout' }).click();
  const question = page.getByRole('dialog', { name: 'Remove this workout?' });
  await expect(question).toContainText(
    'It leaves your history, and its sets stop counting for your records and last time.',
  );
  await expect(question.getByRole('button', { name: 'Remove workout' })).toHaveClass(/danger/);
  await axe(page);
  await question.getByRole('button', { name: 'Remove workout' }).click();
  await expect(page).toHaveURL('/training/program');
  await expect(page.locator('app-toast-host')).toContainText('Workout removed.');
  expect(sent[1]).toEqual({ route: 'remove', body: { version: 10 } });
});

/**
 * The past workout with its Plank held (CX36b1, TRN-055): 45 s with 10 kg at RPE 8, or the seconds a correction left,
 * marked corrected.
 */
function heldPast(seconds = 45, version = 9) {
  const read = ownPast({ version });
  const [goblet, plank] = read.own.exercises;
  return {
    ...read,
    own: {
      ...read.own,
      exercises: [
        goblet,
        {
          ...plank,
          loggedAs: 'Seconds' as const,
          takesPlates: false,
          bodyweight: true,
          sets: [
            {
              ...plank.sets[0],
              actualLoad: 10,
              actualLoadUnit: 'Kilogram' as const,
              actualRpe: 8,
              isCompleted: true,
              actualDurationSeconds: seconds,
              isCorrected: seconds !== 45,
            },
          ],
        },
      ],
    },
  };
}

test('a trainee corrects a hold on its page: its seconds, weight and how hard, the five values sent (CX36b1)', async ({
  page,
}) => {
  const sent: unknown[] = [];
  let corrected = false;
  await openTraineeTraining(page, 390, 844, {
    [PAST_ROUTE]: (route: Route) => json(route, 200, corrected ? heldPast(60, 10) : heldPast()),
    'PUT /api/training/me/workouts/own-past/sets/own-set-4/correction': (route: Route) => {
      sent.push(route.request().postDataJSON());
      corrected = true;
      return json(route, 200, heldPast(60, 10));
    },
  });
  await openPastWorkout(page);
  await expect(page.locator('.set').nth(3)).toContainText('45 s · 10 kg · RPE 8');

  await page.getByRole('button', { name: 'More for set 1 of Plank' }).click();
  await page.getByRole('button', { name: 'Correct this set' }).click();
  const sheet = page.getByRole('dialog', { name: 'Correct this set' });
  await expect(sheet.locator('[data-was]')).toHaveText('Was 45 s · 10 kg.');
  const seconds = sheet.getByRole('spinbutton', { name: 'Seconds' });
  await expect(seconds).toHaveValue('45');
  await expect(sheet.getByRole('spinbutton', { name: 'Weight' })).toHaveValue('10');
  await expect(sheet.getByRole('spinbutton', { name: 'How hard (optional)' })).toHaveValue('8');
  await expect(sheet.getByRole('spinbutton', { name: 'Reps' })).toHaveCount(0);
  await axe(page);
  await page.screenshot({ path: test.info().outputPath('cx36b1-correct-hold-390.png') });

  // A hold with no seconds is said, not sent.
  await seconds.fill('');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toContainText('Type the seconds first.');
  expect(sent).toEqual([]);

  await seconds.fill('60');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('app-toast-host')).toContainText('Set corrected.');
  await expect(page.locator('.set').nth(3)).toContainText('1 min · 10 kg · RPE 8');
  expect(sent).toEqual([
    {
      repetitions: null,
      load: 10,
      loadUnit: 'Kilogram',
      rpe: 8,
      rir: null,
      version: 9,
      durationSeconds: 60,
    },
  ]);
});

test.describe('a past workout not there (T9c)', () => {
  test.use({
    allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/training\/me\/workouts\//] },
  });

  test('says it isn’t in the history, with the way back to Training', async ({ page }) => {
    await openTraineeTraining(page, 390, 844);
    await page.goto('/training/workouts/gone-1');
    const empty = page.locator('app-empty-state');
    await expect(empty.getByRole('heading', { level: 1 })).toHaveText(
      'This workout isn’t in your history',
    );
    await expect(empty.getByRole('link', { name: 'Back to Training' })).toHaveAttribute(
      'href',
      '/training/program',
    );
    await axe(page);
  });
});

// The trainee fix plan's CX42b: a trainee's Training is the logbook (the row with no picture, "Your logbook", a first
// workout's starting line on its row), and every client's past workout's page says "Your starting line".

/** Goblet squat's starting line in the trainee's first workout: 3 sets, the strongest 24 kg × 10. */
const gobletLine = {
  exerciseId: 'goblet',
  exerciseName: 'Goblet squat',
  unit: 'Kilogram' as const,
  setCount: 3,
  repetitions: 10,
  load: 24,
};
/** Push-ups, a lift with no weight, which the second workout started beside its Goblet squat record. */
const pushUpLine = {
  exerciseId: 'push-up',
  exerciseName: 'Push-up',
  unit: null,
  setCount: 2,
  repetitions: 12,
  load: null,
};
/** The first workout: no record, only its starting line. */
const firstOwn = historyItem({
  ...ownFinished,
  personalRecords: [],
  startingLines: [gobletLine],
});
/** A second workout, the day after: a Goblet squat PR, and Push-ups started. */
const secondOwn = historyItem({
  ...ownFinished,
  workoutExecutionId: 'own-second',
  date: '2026-09-30',
  completedAtUtc: '2026-09-30T18:10:00Z',
  startingLines: [pushUpLine],
});
/** The first workout's page: its sets as T9a reads them, with no record and its starting line. */
function firstPast() {
  const past = ownPast();
  return {
    ...past,
    summary: { ...past.summary, personalRecords: [], startingLines: [gobletLine] },
  };
}

async function openLogbook(
  page: Page,
  width: number,
  height: number,
  items: ReturnType<typeof historyItem>[],
  extra: Record<string, (route: Route) => Promise<void> | void> = {},
) {
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [house],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, traineeDecisions),
      'GET /api/training/me/program': (route: Route) =>
        json(route, 200, programView({ program: null })),
      'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage(items)),
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: true })),
      ...extra,
    },
  });
  await page.goto('/training/program');
  await expect(page.getByRole('heading', { name: 'Training', level: 1 })).toBeVisible();
  await expect(page.locator('[data-own-row]')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Your logbook' })).toBeVisible();
  await waitForFonts(page);
}

const LOGBOOK_LINE =
  'Each workout you finish is kept here, with its sets and any records. Your first one sets your starting line.';

for (const { name, width, height, dark, large } of [
  { name: '390', width: 390, height: 844, dark: false, large: false },
  { name: '360-200', width: 360, height: 800, dark: false, large: true },
  { name: '390-dark', width: 390, height: 844, dark: true, large: false },
]) {
  test(`at ${name} a trainee’s day one leads with the row and the logbook’s first line, with no picture (CX42b)`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await openLogbook(page, width, height, []);
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expect(page.locator('app-empty-state')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Train on your own' })).toHaveCount(0);
    await expect(page.locator('[data-own-row] > *')).toHaveText([
      'Start a workout',
      'Browse exercises',
    ]);
    await expect(page.locator('[data-own-row] .tb-button--filled')).toHaveText('Start a workout');
    await expect(page.locator('main h2')).toHaveText(['Your logbook']);
    await expect(page.locator('section[aria-labelledby="history-heading"] .empty-line')).toHaveText(
      LOGBOOK_LINE,
    );
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`cx42b-day-one-${name}.png`),
      fullPage: true,
    });
  });

  test(`at ${name} the logbook says a first workout’s starting line, and a later one’s after its records (CX42b)`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await openLogbook(page, width, height, [secondOwn, firstOwn]);
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const [second, first] = [
      page.locator('.history-item').nth(0),
      page.locator('.history-item').nth(1),
    ];
    await expect(first.locator('.records')).toHaveCount(0);
    await expect(first.locator('[data-starting-line]')).toHaveText(
      'Your starting line: 1 move, 3 sets.',
    );
    await expect(second.locator('.records li')).toHaveCount(1);
    await expect(second.locator('[data-starting-line]')).toHaveText(
      'Your starting line: 1 move, 2 sets.',
    );
    // Said after the row's records, and never marked.
    expect(
      await second
        .locator('[data-starting-line]')
        .evaluate((line) => line.previousElementSibling?.matches('ul.records') ?? false),
    ).toBe(true);
    await expect(page.locator('[data-starting-line] .pr-badge')).toHaveCount(0);
    await expect(page.locator('app-empty-state')).toHaveCount(0);
    if (large) {
      // Wrapped whole inside its row at 200% text.
      const [line, row] = [
        await first.locator('[data-starting-line]').boundingBox(),
        await first.boundingBox(),
      ];
      expect(line!.x + line!.width).toBeLessThanOrEqual(row!.x + row!.width + 1);
    }
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`cx42b-logbook-${name}.png`),
      fullPage: true,
    });
  });

  test(`at ${name} a first workout’s page says Your starting line after its exercises (CX42b)`, async ({
    page,
  }) => {
    if (dark) await page.emulateMedia({ colorScheme: 'dark' });
    await openLogbook(page, width, height, [firstOwn], {
      [PAST_ROUTE]: (route: Route) => json(route, 200, firstPast()),
    });
    await openPastWorkout(page);
    if (large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    const starting = page.locator('[data-starting-lines]');
    await expect(starting.getByRole('heading', { level: 2 })).toHaveText(
      'Your starting line: 1 move, 3 sets.',
    );
    await expect(starting.locator('li')).toHaveText([/^Goblet squat\s*3 sets · best 24 kg × 10$/]);
    await expect(page.locator('main h2')).toHaveText([
      'Goblet squat',
      'Plank',
      'Your starting line: 1 move, 3 sets.',
      'Workout notes',
    ]);
    // No "Next time" line: the page may be weeks old.
    await expect(page.getByText('these are the numbers to beat')).toHaveCount(0);
    await expect(page.locator('.set .pr-badge')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`cx42b-past-workout-${name}.png`),
      fullPage: true,
    });
  });
}

test('by keyboard a trainee reaches the row, then a logbook row, and its page with the starting line (CX42b)', async ({
  page,
}) => {
  await openLogbook(page, 390, 844, [firstOwn], {
    [PAST_ROUTE]: (route: Route) => json(route, 200, firstPast()),
  });

  await page.getByRole('heading', { name: 'Training', level: 1 }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Start a workout' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Browse exercises' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.history-item a.history-top')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/training/workouts/own-past');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Your starting line: 1 move, 3 sets.' }),
  ).toBeVisible();
  await page.screenshot({
    path: test.info().outputPath('cx42b-past-workout-keyboard.png'),
    fullPage: true,
  });
});

test('at 390px a coach’s client’s Training keeps Finished workouts, and their workout’s page says Your starting line (CX42b)', async ({
  page,
}) => {
  const benchLine = {
    exerciseId: 'bench',
    exerciseName: 'Bench press',
    unit: 'Kilogram' as const,
    setCount: 1,
    repetitions: 6,
    load: 62.5,
  };
  const benchSet = {
    prescriptionId: 'set-prescription-1',
    performanceId: 'set-9',
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 6,
    prescribedRepetitionsMaximum: 6,
    prescribedLoad: 60,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'Direct',
    loadStep: null,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: 90,
    tempo: null,
    coachNotes: null,
    actualRepetitions: 6,
    actualLoad: 62.5,
    actualLoadUnit: 'Kilogram',
    actualRpe: null,
    actualRir: null,
    isCompleted: true,
    clientNote: null,
  };
  const programPast = {
    isAllowed: true,
    accessReason: 'Granted',
    own: null,
    program: {
      sessionId: 'session-5',
      mesocycleId: 'block-1',
      workoutExecutionId: 'w-s5',
      name: 'Upper A',
      coachNotes: null,
      status: 'Completed',
      startedAtUtc: '2026-09-28T17:00:00Z',
      executionVersion: 4,
      exercises: [
        {
          prescriptionId: 'exercise-prescription-1',
          performanceId: 'exercise-1',
          prescribedExerciseId: 'bench',
          prescribedExerciseName: 'Bench press',
          actualExerciseId: 'bench',
          actualExerciseName: 'Bench press',
          wasSubstituted: false,
          modificationPolicy: 'Locked',
          alternatives: [],
          coachNotes: null,
          mediaAssetIds: [],
          previousPerformance: null,
          sets: [benchSet],
        },
      ],
      notes: [],
    },
    programName: 'Strength Foundations',
    startedOn: '2026-09-28',
    plannedOn: '2026-09-28',
    summary: {
      durationSeconds: 3120,
      completedSetCount: 1,
      totalSetCount: 1,
      volume: [],
      personalRecords: [],
      startingLines: [benchLine],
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
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSession(page, {
    memberships: [membership],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, decisions),
      'GET /api/training/me/program': (route: Route) => json(route, 200, programView()),
      'GET /api/training/me/history': (route: Route) =>
        json(
          route,
          200,
          historyPage([historyItem({ personalRecords: [], startingLines: [benchLine] })]),
        ),
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
      'GET /api/training/me/workouts/w-s5': (route: Route) => json(route, 200, programPast),
    },
  });
  await page.goto('/training/program');
  await expect(page.getByRole('heading', { name: 'Finished workouts' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your logbook' })).toHaveCount(0);
  await expect(page.locator('[data-starting-line]')).toHaveCount(0);
  await waitForFonts(page);

  await page.locator('.history-item a.history-top').first().click();
  await expect(page).toHaveURL('/training/workouts/w-s5');
  const starting = page.locator('[data-starting-lines]');
  await expect(starting.getByRole('heading', { level: 2 })).toHaveText('Your starting line');
  await expect(starting.locator('li')).toHaveText([/^Bench press\s*1 set · 62.5 kg × 6$/]);
  await waitForFonts(page);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('cx42b-coach-client-past-workout-390.png'),
    fullPage: true,
  });
});

// The trainee fix plan's CX20b5 (TRN-040, T16b's item 2): Training's closed hero says a workout left open with
// "Finish it", and a Pro plan running again with "Choose a program"; the week under it stays closed.
test.describe('workouts of one’s own beside a running program (TRN-045, CX20b6)', () => {
  /** No two lines of words cross on the page's foot, the routines and the logbook (CX06a's check). */
  async function expectNoOverlappingWords(page: Page): Promise<void> {
    const crossings = await page.evaluate(() => {
      const parts = document.querySelectorAll('.house-next, .own-problem, .history-item');
      const boxes = [...parts]
        .flatMap((part) => [
          part,
          ...part.querySelectorAll<HTMLElement>(
            'a, button, strong, p, span:not(.tb-visually-hidden)',
          ),
        ])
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

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 800, '200% dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} a Pro trainee reads the outlined start under the week, the library and each finished workout, by keyboard clear of the dock`, async ({
      page,
    }) => {
      if (look !== 'light') await page.emulateMedia({ colorScheme: 'dark' });
      await openHouseProgram(page, width, height, { tier: 'ProPlus' });
      if (look === '200% dark') {
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      }

      const hero = page.locator('section.hero');
      await expect(hero.getByRole('link', { name: 'Start workout' })).toHaveClass(
        /tb-button--accent/,
      );
      const foot = page.locator('.house-next');
      await expect(foot).toHaveAttribute('data-own-beside', '');
      await expect(foot.locator(':scope > *')).toHaveText([
        'Start a workout of your own',
        'Browse exercises',
      ]);
      const start = foot.getByRole('button', { name: 'Start a workout of your own' });
      await expect(start).toHaveClass(/tb-button--outlined/);
      const browse = foot.getByRole('link', { name: 'Browse exercises' });
      await expect(browse).toHaveClass(/tb-button--outlined/);
      await expect(browse).toHaveAttribute('href', '/training/pool');
      // The hero's Start workout is the page's one filled action.
      await expect(page.locator('main .tb-button--filled, main .tb-button--accent')).toHaveCount(1);
      await expect(page.locator('.history-item [data-start-from]')).toHaveCount(2);
      // Under the week.
      const week = (await page.locator('section[aria-labelledby="focus-heading"]').boundingBox())!;
      expect((await foot.boundingBox())!.y).toBeGreaterThanOrEqual(week.y + week.height - 1);

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      if (look === '200% dark') {
        // The two buttons stack, each a whole line.
        const [first, second] = [(await start.boundingBox())!, (await browse.boundingBox())!];
        expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
      }
      await foot.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await axe(page);
      await page.screenshot({
        path: test
          .info()
          .outputPath(`cx20b6-training-beside-${width}-${look.replace(/\W+/g, '-')}.png`),
      });

      // By keyboard: the start, then the library, then the logbook's first start, each clear of the dock.
      const dock = (await page.locator('app-client-tabs nav.client-tabs').boundingBox())!;
      await start.focus();
      let box = (await start.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.keyboard.press('Tab');
      await expect(browse).toBeFocused();
      box = (await browse.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      const fromFirst = page.locator('.history-item').first().locator('[data-start-from]');
      await fromFirst.focus();
      box = (await fromFirst.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.screenshot({
        path: test
          .info()
          .outputPath(
            `cx20b6-training-beside-${width}-${look.replace(/\W+/g, '-')}-start-from-focused.png`,
          ),
      });
    });
  }

  test('the outlined start starts a workout of one’s own by keyboard and opens the player on it', async ({
    page,
  }) => {
    const sent: unknown[] = [];
    const view = started(null);
    await openHouseProgram(page, 390, 844, {
      tier: 'ProPlus',
      extra: {
        'POST /api/training/me/workouts': (route: Route) => {
          sent.push(route.request().postDataJSON());
          return json(route, 200, view);
        },
        'GET /api/training/me/today': (route: Route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-09-30',
            workouts: [],
            ownWorkout: view,
          }),
      },
    });

    const start = page.getByRole('button', { name: 'Start a workout of your own' });
    await start.focus();
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL('/training/today?sessionId=own-new');
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    expect(sent).toEqual([{}]);
  });

  test('Start from this workout beside it starts from that workout', async ({ page }) => {
    const sent: unknown[] = [];
    const view = started('own-past');
    await openHouseProgram(page, 390, 844, {
      tier: 'ProPlus',
      extra: {
        'POST /api/training/me/workouts': (route: Route) => {
          sent.push(route.request().postDataJSON());
          return json(route, 200, view);
        },
        'GET /api/training/me/today': (route: Route) =>
          json(route, 200, {
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-09-30',
            workouts: [],
            ownWorkout: view,
          }),
      },
    });

    await page.locator('.history-item').first().locator('[data-start-from]').click();

    await expect(page).toHaveURL('/training/today?sessionId=own-new');
    expect(sent).toEqual([{ fromWorkoutId: 'own-past' }]);
  });
});

test.describe('the closed hero: a workout left open, and a plan running again (CX20b5)', () => {
  const CLOSED =
    'This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.';
  const shelf = {
    'GET /api/training/me/house-programs': (route: Route) => json(route, 200, housePrograms()),
    'GET /api/training/me/starter': (route: Route) => json(route, 200, starterView()),
  };

  /** No two lines of words in the hero cross (CX06a's check, read for the hero). */
  async function expectNoOverlappingWords(page: Page): Promise<void> {
    const crossings = await page.evaluate(() => {
      const hero = document.querySelector('section.hero');
      const boxes = [...(hero?.querySelectorAll<HTMLElement>('h2, p, a, li') ?? [])]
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

  /** The hero's own paragraphs and links in order, after the week's bars. */
  const heroLines = (page: Page) =>
    page.locator('section.hero > p:not(.hero-eyebrow), section.hero > a').allTextContents();

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [390, 844, 'dark'],
    [360, 800, '200% dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} with a workout left open and Pro running, Finish it leads and Choose a program is quiet, each reached by keyboard`, async ({
      page,
    }) => {
      if (look !== 'light') await page.emulateMedia({ colorScheme: 'dark' });
      await openHouseProgram(page, width, height, {
        planGrants: false,
        leftOpen: true,
        tier: 'ProPlus',
        extra: shelf,
      });
      if (look === '200% dark') {
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      }

      const hero = page.locator('section.hero');
      expect((await heroLines(page)).map((line) => line.replace(/\s+/g, ' ').trim())).toEqual([
        CLOSED,
        'One workout is still open.',
        'Finish it',
        'Your plan is running.',
        'Choose a program',
      ]);
      const finish = hero.getByRole('link', { name: 'Finish it: Upper A', exact: true });
      await expect(finish).toHaveAttribute(
        'href',
        `/training/today?sessionId=${LEFT_OPEN_SESSION}`,
      );
      await expect(finish).toHaveClass(/tb-button--accent/);
      const choose = hero.getByRole('link', { name: 'Choose a program', exact: true });
      await expect(choose).toHaveAttribute('href', '/training/house-programs');
      await expect(choose).not.toHaveClass(/tb-button/);
      expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // The week stays closed: no row opens the player, nor starts early.
      const week = page.locator('section[aria-labelledby="focus-heading"]');
      await expect(week.getByRole('link')).toHaveCount(0);
      await expect(page.locator('[data-start-early]')).toHaveCount(0);

      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      // The program's name whole, at 200% text on a phone too (CX47c1).
      await expectWordsWhole(hero.locator('h2'));
      await axe(page);
      // The hero's top too: its heading at large text (a line in section 3's Waiting for the owner).
      await page.screenshot({
        path: test
          .info()
          .outputPath(
            `cx20b5-training-left-open-pro-${width}-${look.replace(/\W+/g, '-')}-top.png`,
          ),
      });
      await page
        .locator('[data-plan-closed]')
        .evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({
        path: test
          .info()
          .outputPath(`cx20b5-training-left-open-pro-${width}-${look.replace(/\W+/g, '-')}.png`),
      });

      // By keyboard: Finish it, then Choose a program, each clear of the dock.
      const dock = (await page.locator('app-client-tabs nav.client-tabs').boundingBox())!;
      await finish.focus();
      let box = (await finish.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.keyboard.press('Tab');
      await expect(choose).toBeFocused();
      box = (await choose.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
      await page.screenshot({
        path: test
          .info()
          .outputPath(
            `cx20b5-training-left-open-pro-${width}-${look.replace(/\W+/g, '-')}-choose-focused.png`,
          ),
      });
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/training/house-programs');
      await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();

      // And back: Finish it opens the player at that session.
      await page.goBack();
      await expect(page.locator('section.hero a[data-finish-it]')).toBeVisible();
      await page.locator('section.hero a[data-finish-it]').focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`/training/today?sessionId=${LEFT_OPEN_SESSION}`);
    });
  }

  test('at 390px a workout left open on Free: Finish it alone, the accent action', async ({
    page,
  }) => {
    await openHouseProgram(page, 390, 844, { planGrants: false, leftOpen: true, tier: 'Free' });
    expect((await heroLines(page)).map((line) => line.replace(/\s+/g, ' ').trim())).toEqual([
      CLOSED,
      'One workout is still open.',
      'Finish it',
    ]);
    await expect(
      page.locator('section.hero [data-plan-running], [data-choose-program]'),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b5-training-left-open-free-390.png'),
      fullPage: true,
    });
  });

  for (const [width, height, look] of [
    [390, 844, 'light'],
    [360, 800, '200% dark'],
  ] as const) {
    test(`at ${width}px${look === 'light' ? '' : `, ${look},`} Pro running with no workout open: Choose a program is the accent action, to Programs by keyboard`, async ({
      page,
    }) => {
      if (look !== 'light') await page.emulateMedia({ colorScheme: 'dark' });
      await openHouseProgram(page, width, height, {
        planGrants: false,
        tier: 'ProPlus',
        extra: shelf,
      });
      if (look === '200% dark') {
        await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      }

      expect((await heroLines(page)).map((line) => line.replace(/\s+/g, ' ').trim())).toEqual([
        CLOSED,
        'Your plan is running.',
        'Choose a program',
      ]);
      const choose = page.locator('section.hero').getByRole('link', { name: 'Choose a program' });
      await expect(choose).toHaveClass(/tb-button--accent/);
      await expect(page.locator('[data-finish-it]')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectNoOverlappingWords(page);
      await axe(page);
      await page
        .locator('[data-plan-closed]')
        .evaluate((element) => element.scrollIntoView({ block: 'start' }));
      await page.screenshot({
        path: test
          .info()
          .outputPath(`cx20b5-training-pro-running-${width}-${look.replace(/\W+/g, '-')}.png`),
      });

      await choose.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/training/house-programs');
    });
  }
});

// The trainee fix plan's CX22c: a program of TB Gym's finished, every session done, on Training.
test.describe('a trainee’s program of TB Gym’s finished, every session done (CX22c)', () => {
  /** Strength Foundations ended on Sat 10 Oct with all its sessions done. */
  const completeProgram = () => {
    const view = programView({ localDate: '2026-10-12' });
    const program = view.program!;
    program.phase = 'Finished';
    program.currentWeekNumber = null;
    program.completedCount = 6;
    program.missedCount = 0;
    program.weeks = program.weeks.map((week) => ({
      ...week,
      sessions: week.sessions.map((session) => ({ ...session, state: 'Completed' as const })),
    }));
    return view;
  };
  const theEnd = () => ({
    isAllowed: true,
    accessReason: 'Granted',
    end: houseProgramEndView({
      id: 'block-1',
      name: 'Strength Foundations',
      today: '2026-10-12',
      again: { listingId: 'listing-foundations', name: 'Strength Foundations' },
      next: { listingId: 'listing-foundations-2', name: 'Strength Foundations 2' },
    }),
  });
  const ROWS = [
    'Back Squat: 70 kg × 5 on day 1, 72.5 kg × 5 on Sat 26 Sep · best 80 kg × 5',
    'Bench Press: 50 kg × 5 on day 1, 47.5 kg × 5 on Sat 26 Sep · best 55 kg × 5',
    'Barbell Row: 50 kg × 8 on Sat 5 Sep, 55 kg × 8 on Thu 24 Sep',
  ];
  const open = async (page: Page, width: number, height: number) => {
    const reads: string[] = [];
    await openHouseProgram(page, width, height, {
      extra: {
        'GET /api/training/me/program': (route: Route) => json(route, 200, completeProgram()),
        'GET /api/training/me/programs/block-1/end': (route: Route) => {
          reads.push(route.request().url());
          return json(route, 200, theEnd());
        },
      },
    });
    await expect(page.locator('[data-program-numbers]')).toBeVisible();
    return reads;
  };
  const rowsOf = async (page: Page) =>
    (await page.locator('[data-end-row]').allTextContents()).map((row) =>
      row
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    );

  for (const dark of [false, true]) {
    test(`at 390px${dark ? ' in the dark' : ''} it says "Program complete", every line, Share, "Run it again, heavier" and the next block`, async ({
      page,
    }) => {
      if (dark) await page.emulateMedia({ colorScheme: 'dark' });
      const reads = await open(page, 390, 844);

      expect(reads).toHaveLength(1);
      const hero = page.locator('.hero');
      await expect(hero.locator('.hero-eyebrow')).toHaveText('Program complete');
      await expect(
        hero.getByRole('heading', { name: 'Your first numbers against your last' }),
      ).toBeVisible();
      expect(await rowsOf(page)).toEqual(ROWS);
      const again = hero.getByRole('link', { name: 'Run Strength Foundations again, heavier' });
      await expect(again).toHaveText('Run it again, heavier');
      await expect(again).toHaveAttribute('href', '/training/house-programs/listing-foundations');
      const next = hero.getByRole('link', { name: 'Next: Strength Foundations 2' });
      await expect(next).toHaveAttribute('href', '/training/house-programs/listing-foundations-2');
      // Said, never marked (ADR 0043).
      await expect(hero.locator('[data-program-numbers]')).not.toContainText(/↑|↓|\+|−|%/);
      // Each way on is a full target.
      for (const way of [again, next]) {
        const box = (await way.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await hero.screenshot({
        path: test.info().outputPath(`cx22c-training-complete-390${dark ? '-dark' : ''}.png`),
      });
    });
  }

  test('at 360px with 200% text every line wraps whole, nothing sideways, and the keyboard reaches Share, Run it again and Next in order', async ({
    page,
  }) => {
    await open(page, 360, 780);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    expect(await rowsOf(page)).toEqual(ROWS);
    const hero = page.locator('.hero');
    await hero.screenshot({ path: test.info().outputPath('cx22c-training-complete-360-200.png') });

    const share = hero.getByRole('button', { name: /Share/ });
    await share.focus();
    await page.keyboard.press('Tab');
    await expect(
      hero.getByRole('link', { name: 'Run Strength Foundations again, heavier' }),
    ).toBeFocused();
    await hero.screenshot({ path: test.info().outputPath('cx22c-training-complete-keyboard.png') });
    await page.keyboard.press('Tab');
    await expect(hero.getByRole('link', { name: 'Next: Strength Foundations 2' })).toBeFocused();
  });

  test.describe(() => {
    test.use({
      allowedConsoleErrors: {
        patterns: [/status of 500 .*\/api\/training\/me\/programs\/block-1\/end/],
      },
    });

    test('if the end cannot be read the hero still says "Program complete" with Share, and offers no way on', async ({
      page,
    }) => {
      await openHouseProgram(page, 390, 844, {
        extra: {
          'GET /api/training/me/program': (route: Route) => json(route, 200, completeProgram()),
          'GET /api/training/me/programs/block-1/end': (route: Route) => json(route, 500, {}),
        },
      });

      const hero = page.locator('.hero');
      await expect(hero.locator('.hero-eyebrow')).toHaveText('Program complete');
      await expect(hero.getByRole('button', { name: /Share/ })).toBeVisible();
      await expect(
        page.locator('[data-program-numbers], [data-run-again], [data-next-program]'),
      ).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    });
  });
});

test('a coach’s client’s finished program never reads a program’s end and keeps "Program finished" (CX22c)', async ({
  page,
}) => {
  const ends: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/end')) ends.push(request.url());
  });
  const finished = programView();
  finished.program!.phase = 'Finished';
  finished.program!.currentWeekNumber = null;
  finished.program!.completedCount = finished.program!.sessionCount;
  await openTraining(page, 390, 844, finished);

  await expect(page.locator('.hero-eyebrow')).toHaveText('Program finished');
  await expect(
    page.locator('[data-program-numbers], [data-run-again], [data-next-program]'),
  ).toHaveCount(0);
  expect(ends).toEqual([]);
});
