import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type {
  OwnExercisesView,
  MediaAccessView,
  MyExerciseHistoryResult,
  OwnWorkoutView,
  PoolExerciseView,
} from '../src/app/core/api/generated';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { benchWeeks, liftHistory } from '../src/testing/lift-history-fixtures';
import {
  keptOwnExercise,
  ownExercisesList,
  ownExerciseView,
  ownSetView,
  ownWorkoutView,
  POOL_BENCH_PRESS,
  POOL_DUMBBELL_ROW,
  POOL_GOBLET_SQUAT,
  POOL_PLANK,
  POOL_ROMANIAN_DEADLIFT,
  POOL_WALKING_LUNGE,
  poolExercise,
  poolResult,
} from '../src/testing/own-workout-fixtures';
import { personFacing } from './axe-target-size';
import {
  answerPlayers,
  batchesOf,
  clipGrant,
  demoHandlers,
  expectClipProperties,
  expectLoops,
  expectPlaying,
  expectStill,
  linkGrant,
  type MediaRequest,
  pictureGrant,
  recordClip,
  watchMedia,
  YOUTUBE_FRAME,
  YOUTUBE_WATCH,
} from './demo-clip-support';
import {
  expect,
  expectNoHorizontalOverflow,
  pastTheEdge,
  json,
  mockSession,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';
import { expectWordsWhole } from './words-whole';
import { chooseOption, kitSelect } from './kit-controls';

/**
 * TB Gym's exercise pool (notes plan N9b4, LIB-006) in a real browser: a trainee of the house
 * browses, searches and filters its exercises, each card topped with its demo playing like a GIF once
 * it nears the screen, opens one and starts a workout with it. The clip is a WebM each worker records
 * itself (nothing is committed), served from its grant's own address as the API serves it. No check
 * reads today's date: the far-zone project runs these in Kiritimati.
 */

type Handler = (route: Route) => Promise<void> | void;

/** TB Gym's own coaching space, whose trainees train with no coach (notes plan N9a2). */
const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
/** A coach's client, in a coach's own space: the pool is not theirs (LIB-006). */
const ATLAS_CLIENT = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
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

const BACK_SQUAT = poolExercise('Back squat', {
  muscles: [
    { muscle: 'Quadriceps', role: 'Primary' },
    { muscle: 'Glutes', role: 'Secondary' },
  ],
  demos: [{ mediaAssetId: 'clip-squat', kind: 'Video' }],
});
const PULL_UP = poolExercise('Pull-up', {
  equipment: 'Bodyweight',
  movementPattern: 'VerticalPull',
  muscles: [{ muscle: 'Back', role: 'Primary' }],
});
const SEATED_ROW = poolExercise('Seated cable row', {
  equipment: 'Cable',
  movementPattern: 'HorizontalPull',
  muscles: [
    { muscle: 'Back', role: 'Primary' },
    { muscle: 'Biceps', role: 'Secondary' },
  ],
});
/**
 * The pool in name order, as the server sorts it: two clips at the top, a picture, a YouTube link,
 * some with no demo, and Walking lunge last, whose three demos (picture, video, link) show as a clip.
 */
const POOL: readonly PoolExerciseView[] = [
  BACK_SQUAT,
  POOL_BENCH_PRESS,
  POOL_DUMBBELL_ROW,
  POOL_GOBLET_SQUAT,
  POOL_PLANK,
  PULL_UP,
  POOL_ROMANIAN_DEADLIFT,
  SEATED_ROW,
  POOL_WALKING_LUNGE,
];
const NAMES = POOL.map((exercise) => exercise.name);
/** The same with four more before Walking lunge, so its clip sits well below a phone's screen. */
const LONGER_POOL: readonly PoolExerciseView[] = [
  ...POOL.slice(0, -1),
  poolExercise('Side plank', {
    equipment: 'None',
    movementPattern: 'Other',
    muscles: [{ muscle: 'Abdominals', role: 'Primary' }],
  }),
  poolExercise('Split squat', { equipment: 'Dumbbell' }),
  poolExercise('Step-up', { equipment: 'Dumbbell' }),
  poolExercise('Sumo deadlift', {
    movementPattern: 'Hinge',
    muscles: [{ muscle: 'Glutes', role: 'Primary' }],
  }),
  POOL_WALKING_LUNGE,
];
/** Each card's line: its equipment, unless it needs none, and its main muscle, the thighs in plain words. */
const DETAILS = [
  'Barbell · Front of thighs',
  'Barbell · Chest',
  'Dumbbell · Back',
  'Kettlebell · Front of thighs',
  'Abdominals',
  'Bodyweight · Back',
  'Barbell · Back of thighs',
  'Cable · Back',
  'Front of thighs',
];
/** Every demo's grant: an upload's bytes come from its own address, a link opens on YouTube. */
const GRANTS: readonly MediaAccessView[] = [
  clipGrant('clip-squat'),
  clipGrant('m-goblet-video'),
  pictureGrant('m-row-photo'),
  linkGrant('m-rdl-link'),
  pictureGrant('m-lunge-photo'),
  clipGrant('m-lunge-video'),
  linkGrant('m-lunge-link'),
];

const OWN = 'own-1';
const OWN_ROUTE = `/api/training/me/workouts/${OWN}`;
/** The player's read of what comes next, for a trainee with no program (CLI-026). */
const NO_PROGRAM = {
  isAllowed: true,
  accessReason: 'Granted',
  localDate: '2026-11-13',
  timeZoneId: 'Asia/Beirut',
  hasAssignedProgram: false,
  hasVisibleSessions: false,
  searchThrough: '2027-02-11',
  nextSession: null,
  unfinishedWorkouts: [],
  nextSkip: null,
  todayCoverage: { activeBlock: null, nextBlockStartDate: null },
};

/** One clip per worker, recorded in its own browser before the first check. */
let clip: Buffer;
test.beforeAll(async ({ browser }) => {
  clip = await recordClip(browser);
});

interface Options {
  readonly pool?: readonly PoolExerciseView[];
  readonly membership?: typeof HOUSE;
  /** The reader trains alone in TB Gym's space (CLI-026); a client a coach invited does not. */
  readonly selfDirected?: boolean;
  /** Training is closed, for this reason: the pool's reads say so. */
  readonly closed?: string;
  /** The pool answers 404, as it does in any space but TB Gym's own (LIB-006). */
  readonly gone?: boolean;
  /** The workout of one's own Today holds, not finished. */
  readonly unfinished?: OwnWorkoutView;
  /** A start meets this workout, started on another phone: refused, and Today's from then on. */
  readonly runningElsewhere?: OwnWorkoutView;
  /** Where the page opens: the pool by default. */
  readonly path?: string;
  /** The trainee's own exercises (T11b); the house keeps them off (every route a 404) unless given. */
  readonly own?: OwnExercisesView;
  /** The demos' grants, `GRANTS` unless a check gives its own (R8.1b: a link its provider called upright). */
  readonly grants?: readonly MediaAccessView[];
  /** The trainee's sets of an exercise by its id (CX37b); none logged unless given. */
  readonly history?: Readonly<Record<string, MyExerciseHistoryResult>>;
}

interface Scene {
  /** Each read of the pool's list, its query, in order. */
  readonly reads: URLSearchParams[];
  /** Every request for media, in order. */
  readonly media: MediaRequest[];
  /** Every call to the API, `METHOD /path`, in order. */
  readonly calls: string[];
  /** Every write to a workout of one's own, its route and body, in order. */
  readonly writes: { route: string; body: unknown }[];
  /** Every change or removal of one of one's own, its route and body, in order (T11b). */
  readonly ownWrites: { route: string; body: unknown }[];
}

/** The parts of the body the server knows, by the main muscle (LIB-010). */
const PARTS: Readonly<Record<string, readonly string[]>> = {
  Legs: ['Quadriceps', 'Hamstrings', 'Glutes', 'Calves', 'Adductors', 'Abductors'],
  Arms: ['Biceps', 'Triceps', 'Forearms'],
};
/** A few of the server's body words (PlainSearchWords 1.0), in English and Arabic. */
const BODY_WORDS: Readonly<Record<string, string>> = { legs: 'Legs', ارجل: 'Legs', arms: 'Arms' };
const mainIn = (exercise: PoolExerciseView, part: string) =>
  exercise.muscles.some((one) => one.role === 'Primary' && PARTS[part].includes(one.muscle));

/**
 * A trainee of the house signed in, with the pool's two reads (searched and filtered as the server
 * does: every word in the name or an other name, or a body word naming the main muscle (LIB-010), a part
 * by the main muscle, a muscle in any role, the equipment exactly, then skip and take),
 * every demo's grant and bytes, and N9b2's routes for a workout of one's own, as the server answers
 * them: every change answers the whole workout on its next version, and Today carries it as it runs.
 */
async function session(page: Page, options: Options = {}): Promise<Scene> {
  const pool = options.pool ?? POOL;
  const reads: URLSearchParams[] = [];
  const calls: string[] = [];
  const writes: { route: string; body: unknown }[] = [];
  const ownWrites: { route: string; body: unknown }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) calls.push(`${request.method()} ${url.pathname}`);
  });
  const media = watchMedia(page);
  const training = options.closed ?? 'Granted';
  const notHere = (route: Route) => json(route, 404, { title: 'Not Found', status: 404 });
  let workout: OwnWorkoutView | null = options.unfinished ?? null;
  const current = (): OwnWorkoutView => {
    if (!workout) throw new Error('No workout of one’s own is running.');
    return workout;
  };
  const written = (route: Route) =>
    writes.push({
      route: `${route.request().method()} ${new URL(route.request().url()).pathname}`,
      body: route.request().postDataJSON(),
    });
  const changed = (exercises: OwnWorkoutView['exercises']) => {
    workout = { ...current(), version: Number(current().version) + 1, exercises };
    return workout;
  };
  const handlers: Record<string, Handler> = {
    'GET /api/client-access/me': (route) =>
      json(
        route,
        200,
        FEATURES.map((feature) => {
          const reason = feature === 'Training' ? training : 'NoEntitlement';
          return { feature, isAllowed: reason === 'Granted', reason };
        }),
      ),
    'GET /api/client-profile/me': (route) =>
      json(route, 200, finishedProfile({ selfDirected: options.selfDirected ?? true })),
    'GET /api/exercise-pool': (route) => {
      const asked = new URL(route.request().url()).searchParams;
      reads.push(asked);
      if (options.gone) return notHere(route);
      if (options.closed) {
        return json(route, 200, {
          isAllowed: false,
          accessReason: options.closed,
          total: 0,
          items: [],
        });
      }
      const words = (asked.get('query') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const part = asked.get('part');
      const muscle = asked.get('muscle');
      const equipment = asked.get('equipment');
      const found = pool
        .filter((exercise) =>
          words.every(
            (word) =>
              [exercise.name, ...exercise.otherNames].some((name) =>
                name.toLowerCase().includes(word),
              ) ||
              (BODY_WORDS[word] !== undefined && mainIn(exercise, BODY_WORDS[word])),
          ),
        )
        .filter((exercise) => !part || mainIn(exercise, part))
        .filter((exercise) => !muscle || exercise.muscles.some((one) => one.muscle === muscle))
        .filter((exercise) => !equipment || exercise.equipment === equipment);
      const skip = Number(asked.get('skip') ?? 0);
      return json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        total: found.length,
        items: found.slice(skip, skip + Number(asked.get('take') ?? 50)),
      });
    },
    ...demoHandlers(clip, options.grants ?? GRANTS),
    'GET /api/training/me/today': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-11-13',
        workouts: [],
        ownWorkout: workout?.status === 'InProgress' ? workout : null,
      }),
    'GET /api/training/me/upcoming': (route) => json(route, 200, NO_PROGRAM),
    'POST /api/training/me/workouts': (route) => {
      written(route);
      if (options.runningElsewhere) {
        workout = options.runningElsewhere;
        return json(route, 409, {
          code: 'own_workout_in_progress',
          message:
            'You have a workout you have not finished. Carry on with it, or finish it first.',
        });
      }
      workout = ownWorkoutView({ exercises: [], version: 1 });
      return json(route, 200, workout);
    },
    // The server adds no set with an exercise (N9b2): the page asks for its empty set next.
    [`POST ${OWN_ROUTE}/exercises`]: (route) => {
      written(route);
      const { exerciseId } = route.request().postDataJSON() as { exerciseId: string };
      const exercise = pool.find((item) => item.id === exerciseId)!;
      const exercises = current().exercises;
      return json(
        route,
        200,
        changed([
          ...exercises,
          ownExerciseView({
            performanceId: `perf-${exercise.id}`,
            exerciseId: exercise.id,
            exerciseName: exercise.name,
            position: exercises.length + 1,
            mediaAssetIds: exercise.demos.map((demo) => demo.mediaAssetId),
            sets: [],
          }),
        ]),
      );
    },
  };
  // One's own as T11a's routes answer them: read, renamed or retyped on the version read, removed (204).
  let own = options.own ?? null;
  if (own) {
    handlers['GET /api/exercise-library/me/own'] = (route) => json(route, 200, own);
    for (const exercise of own.exercises) {
      const path = `/api/exercise-library/me/own/${exercise.exerciseId}`;
      handlers[`PUT ${path}`] = (route) => {
        const body = route.request().postDataJSON() as {
          name: string;
          type?: string;
          logging?: string;
        };
        ownWrites.push({ route: `PUT ${path}`, body });
        const changedOne = {
          ...exercise,
          name: body.name,
          ...(body.type ? { type: body.type as typeof exercise.type } : {}),
          ...(body.logging ? { logging: body.logging as typeof exercise.logging } : {}),
          version: Number(exercise.version) + 1,
        };
        own = {
          ...own!,
          exercises: own!.exercises.map((item) =>
            item.exerciseId === exercise.exerciseId ? changedOne : item,
          ),
        };
        return json(route, 200, changedOne);
      };
      handlers[`DELETE ${path}`] = (route) => {
        ownWrites.push({ route: `DELETE ${path}`, body: route.request().postDataJSON() });
        own = {
          ...own!,
          exercises: own!.exercises.filter((item) => item.exerciseId !== exercise.exerciseId),
          used: Number(own!.used) - 1,
          canAdd: true,
        };
        return route.fulfill({ status: 204 });
      };
    }
  }
  for (const exercise of pool) {
    handlers[`GET /api/exercise-pool/${exercise.id}`] = (route) => {
      if (options.gone) return notHere(route);
      return json(
        route,
        200,
        options.closed
          ? poolResult(null, { isAllowed: false, accessReason: options.closed })
          : poolResult(exercise),
      );
    };
    // The exercise's page reads the trainee's sets of it once it is drawn (CX37b, L383).
    handlers[`GET /api/training/me/exercises/${exercise.id}/history`] = (route) =>
      json(
        route,
        200,
        options.history?.[exercise.id] ??
          liftHistory([], { exerciseId: exercise.id, exerciseName: exercise.name }),
      );
    const row = `perf-${exercise.id}`;
    handlers[`POST ${OWN_ROUTE}/exercises/${row}/sets`] = (route) => {
      written(route);
      return json(
        route,
        200,
        changed(
          current().exercises.map((item) =>
            item.performanceId === row
              ? {
                  ...item,
                  sets: [
                    ...item.sets,
                    ownSetView({
                      performanceId: `set-${exercise.id}-${item.sets.length + 1}`,
                      position: item.sets.length + 1,
                    }),
                  ],
                }
              : item,
          ),
        ),
      );
    };
  }
  await mockSession(page, {
    memberships: [options.membership ?? HOUSE],
    user: TRAINEE,
    extra: handlers,
  });
  return { reads, media, calls, writes, ownWrites };
}

/** The pool's page, its heading drawn. */
async function openPool(
  page: Page,
  width: number,
  height: number,
  options: Options = {},
): Promise<Scene> {
  await page.setViewportSize({ width, height });
  const scene = await session(page, options);
  await page.goto(options.path ?? '/training/pool');
  await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible();
  await waitForFonts(page);
  return scene;
}

/** An exercise's own page, its name drawn as the page's heading. */
async function openExercise(
  page: Page,
  width: number,
  height: number,
  exercise: PoolExerciseView,
  options: Options = {},
): Promise<Scene> {
  await page.setViewportSize({ width, height });
  const scene = await session(page, options);
  await page.goto(`/training/pool/${exercise.id}`);
  await expect(page.getByRole('heading', { level: 1, name: exercise.name })).toBeVisible();
  await waitForFonts(page);
  return scene;
}

async function expectNoAxeViolations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  // A target the client's tab bar covers at the first scroll is judged where a person reaches it.
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

/** Each batch grant came after an antiforgery read of its own, as a write after sign-in must. */
function tokenBeforeEachBatch(calls: readonly string[]): boolean {
  let tokens = 0;
  let batches = 0;
  for (const call of calls) {
    if (call === 'GET /api/auth/csrf') tokens++;
    else if (call === 'POST /api/media/access' && ++batches > tokens) return false;
  }
  return true;
}

/** The media requests that name `assetId`: a batch holding it, its own grant or its bytes. */
function askedFor(media: readonly MediaRequest[], assetId: string): MediaRequest[] {
  return media.filter(
    (request) => request.assetIds?.includes(assetId) || request.path.includes(`/${assetId}/`),
  );
}

/** How light an element's own background is, 0 for black to 1 for white, read through a canvas. */
function lightness(locator: Locator): Promise<{ luminance: number; alpha: number }> {
  return locator.evaluate((element) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = getComputedStyle(element).backgroundColor;
    paint.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = paint.getImageData(0, 0, 1, 1).data;
    const linear = (value: number) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };
    return {
      luminance: 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue),
      alpha,
    };
  });
}

/** The card of the exercise named `name`. */
const card = (page: Page, name: string) =>
  page
    .locator('li.exercise')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });

const LIST_PARTS =
  '.page-head, .page-head h1, .lede, .toolbar, .find, .search, .chips, .chips button, app-demo-clips-toggle button, .summary, li.exercise, li.exercise .name, li.exercise .detail';
const EXERCISE_PARTS =
  'a.back, h1, .demo-area, .demo-area app-demo-clip, .all-demos button, .offer, .offer button, .offer .note, .facts, .fact, .fact dt, .fact dd, .how, .instructions';

for (const [width, height] of SIZES) {
  test(`at ${width}px TB Gym’s exercise library lists its exercises in the server’s order, each with its line, and passes the scan`, async ({
    page,
  }) => {
    const scene = await openPool(page, width, height);

    const cards = page.locator('li.exercise');
    await expect(cards.locator('h2')).toHaveText(NAMES);
    await expect(cards.locator('.detail')).toHaveText(DETAILS);
    await expect(page.locator('.kicker')).toHaveText('TB Gym’s exercises');
    await expect(page.locator('.summary')).toHaveText('9 exercises');
    await expect(cards.first().getByRole('link', { name: 'Back squat' })).toHaveAttribute(
      'href',
      '/training/pool/pool-back-squat',
    );
    // One read: the first page, with nothing to filter by.
    expect(scene.reads.map(String)).toEqual(['skip=0&take=50']);
    // The pool is part of Training, which stays the tab in use.
    await expect(
      page.locator('app-client-tabs').getByRole('link', { name: 'Training' }),
    ).toHaveAttribute('aria-current', 'true');
    // Clips play by themselves only where nothing asked for less: here, every one is a still.
    await expect(page.getByRole('button', { name: 'Play demos' })).toBeVisible();
    await expect(cards.first().locator('app-demo-clip')).toHaveAttribute(
      'data-clip-state',
      'ready',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9b4-pool-${width}.png`),
      fullPage: true,
    });
  });
}

test('the search and each filter go into the address and the read and narrow the list, and Clear filters shows every exercise', async ({
  page,
}) => {
  const scene = await openPool(page, 1440, 900);
  const names = page.locator('li.exercise h2');
  const search = page.getByRole('searchbox', { name: 'Search exercises' });
  const address = () => Object.fromEntries(new URL(page.url()).searchParams);
  const lastRead = () => Object.fromEntries(scene.reads.at(-1) ?? []);
  await expect(names).toHaveText(NAMES);
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);

  await search.fill('squat');
  await expect(names).toHaveText(['Back squat', 'Goblet squat']);
  expect(address()).toEqual({ q: 'squat' });
  expect(lastRead()).toEqual({ skip: '0', take: '50', query: 'squat' });
  await expect(page.locator('.summary')).toHaveText('2 exercises match');

  await page.getByRole('button', { name: 'Equipment', exact: true }).click();
  await page.locator('ul.panel').getByRole('button', { name: 'Kettlebell', exact: true }).click();
  await expect(names).toHaveText(['Goblet squat']);
  expect(address()).toEqual({ q: 'squat', equipment: 'Kettlebell' });
  expect(lastRead()).toEqual({ skip: '0', take: '50', query: 'squat', equipment: 'Kettlebell' });
  await expect(page.getByRole('button', { name: 'Equipment: Kettlebell' })).toHaveClass(/selected/);
  await expect(page.locator('.summary')).toHaveText('1 exercise matches');

  // An exercise opened from a search keeps it, and its way back finds the same list.
  const link = page.getByRole('link', { name: 'Goblet squat' });
  await expect(link).toHaveAttribute(
    'href',
    '/training/pool/pool-goblet-squat?q=squat&equipment=Kettlebell',
  );
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Goblet squat' })).toBeVisible();
  await page.getByRole('link', { name: 'Exercises', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible();
  await expect(names).toHaveText(['Goblet squat']);
  expect(address()).toEqual({ q: 'squat', equipment: 'Kettlebell' });
  await expect(search).toHaveValue('squat');

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(names).toHaveText(NAMES);
  expect(address()).toEqual({});
  expect(lastRead()).toEqual({ skip: '0', take: '50' });
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);

  // A muscle the exercise works, as its main muscle or another.
  await page.getByRole('button', { name: 'Muscle', exact: true }).click();
  await page.locator('ul.panel').getByRole('button', { name: 'Back', exact: true }).click();
  await expect(names).toHaveText(['Dumbbell row', 'Pull-up', 'Seated cable row']);
  expect(address()).toEqual({ muscle: 'Back' });
  expect(lastRead()).toEqual({ skip: '0', take: '50', muscle: 'Back' });
  await expect(page.getByRole('button', { name: 'Muscle: Back' })).toHaveClass(/selected/);
  await expect(page.locator('.summary')).toHaveText('3 exercises match');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

test('at 320px with 200% text a thigh chosen as the muscle wraps in its chip, and nothing scrolls sideways (CX03b2)', async ({
  page,
}) => {
  // The address keeps the muscle's name; the chip and the cards read the thigh in plain words.
  const scene = await openPool(page, 320, 640, { path: '/training/pool?muscle=Quadriceps' });
  const chip = page.getByRole('button', { name: 'Muscle: Front of thighs' });
  await expect(chip).toHaveClass(/selected/);
  await expect(page.locator('li.exercise h2')).toHaveText([
    'Back squat',
    'Goblet squat',
    'Walking lunge',
  ]);
  await expect(page.locator('li.exercise .detail')).toHaveText([
    'Barbell · Front of thighs',
    'Kettlebell · Front of thighs',
    'Front of thighs',
  ]);
  expect(scene.reads.map((read) => Object.fromEntries(read))).toEqual([
    { skip: '0', take: '50', muscle: 'Quadriceps' },
  ]);

  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  expect.soft(await pastTheEdge(page, LIST_PARTS), 'the list at 200% text').toEqual([]);
  const box = await chip.boundingBox();
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(width);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: test.info().outputPath('cx03b2-pool-320-thighs-200.png'),
    fullPage: true,
  });
});

test('a filter the pool does not know is left out of the read, and the rest still applies', async ({
  page,
}) => {
  const scene = await openPool(page, 390, 844, {
    path: '/training/pool?muscle=Wings&equipment=Kettlebell',
  });

  await expect(page.locator('li.exercise h2')).toHaveText(['Goblet squat']);
  expect(scene.reads.map((read) => Object.fromEntries(read))).toEqual([
    { skip: '0', take: '50', equipment: 'Kettlebell' },
  ]);
  await expect(page.getByRole('button', { name: 'Muscle', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Equipment: Kettlebell' })).toBeVisible();
});

test('Show more reads the page after the first 50 and takes the focus to the first exercise it adds', async ({
  page,
}) => {
  const many = Array.from({ length: 55 }, (_, index) =>
    poolExercise(`Drill ${String(index + 1).padStart(2, '0')}`),
  );
  const scene = await openPool(page, 390, 844, { pool: many });
  const cards = page.locator('li.exercise');
  await expect(cards).toHaveCount(50);
  await expect(page.locator('.summary')).toHaveText('50 of 55 shown');
  // Nothing in the list plays by itself, so there is nothing to pause.
  await expect(page.locator('app-demo-clip, app-demo-clips-toggle')).toHaveCount(0);

  await page.getByRole('button', { name: 'Show more exercises' }).click();

  await expect(cards).toHaveCount(55);
  await expect(cards.locator('h2').last()).toHaveText('Drill 55');
  await expect(page.locator('.summary')).toHaveText('55 exercises');
  await expect(page.getByRole('link', { name: 'Drill 51', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Show more exercises' })).toHaveCount(0);
  expect(scene.reads.map(String)).toEqual(['skip=0&take=50', 'skip=50&take=50']);
});

test('with motion allowed, a clip far down the list asks for nothing until it nears the screen, then plays muted, looping and inline', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const scene = await openPool(page, 390, 844, { pool: LONGER_POOL });
  const cards = page.locator('li.exercise');
  await expect(cards).toHaveCount(LONGER_POOL.length);
  await expect(cards.locator('h2').last()).toHaveText('Walking lunge');
  const first = cards.first().locator('app-demo-clip');
  const last = cards.last().locator('app-demo-clip');
  await expect(first).toHaveAttribute('data-clip-state', 'ready');
  await expectPlaying(first.locator('video'));
  await expect(page.getByRole('button', { name: 'Pause demos' })).toBeVisible();

  // The last card is further down than a clip looks ahead (200 px): nothing is asked for it yet.
  const box = await last.boundingBox();
  expect(box?.y ?? 0, 'the last clip sits far below the screen').toBeGreaterThan(844 + 200);
  await expect(last).toHaveAttribute('data-clip-state', 'waiting');
  expect(askedFor(scene.media, 'm-lunge-video')).toEqual([]);
  // What was near went in one batch, the top clip among it.
  expect(batchesOf(scene.media)[0]).toContain('clip-squat');

  await last.scrollIntoViewIfNeeded();

  await expect(last).toHaveAttribute('data-clip-state', 'ready');
  const video = last.locator('video');
  // Only the chosen demo of three, the video, never the picture or the link beside it.
  await expect(video).toHaveAttribute('src', '/api/media/m-lunge-video/content');
  await expectClipProperties(video);
  await expectPlaying(video);
  await expectLoops(video);
  // Its grant came first, in a batch, then its bytes, once.
  const asked = askedFor(scene.media, 'm-lunge-video');
  expect(asked.map((request) => `${request.method} ${request.path}`)).toEqual([
    'POST /api/media/access',
    'GET /api/media/m-lunge-video/content',
  ]);
  const flat = batchesOf(scene.media).flat();
  for (const other of ['m-lunge-photo', 'm-lunge-link', 'm-rdl-link']) {
    expect(flat, `${other} is never asked from the list`).not.toContain(other);
  }
  // Each id is asked once, each batch in the house's name and after an antiforgery read.
  expect(new Set(flat).size).toBe(flat.length);
  expect(
    scene.media.filter((request) => request.path === '/api/media/access').map((r) => r.tenant),
  ).toEqual(batchesOf(scene.media).map(() => HOUSE.tenantId));
  expect(tokenBeforeEachBatch(scene.calls)).toBe(true);
});

test('for a person who asked for reduced motion each clip is a still, until Play demos plays them all', async ({
  page,
}) => {
  await openPool(page, 390, 844);
  const videos = ['Back squat', 'Goblet squat'].map((name) =>
    card(page, name).locator('app-demo-clip video'),
  );
  for (const video of videos) {
    await expectClipProperties(video);
    await expectStill(video);
  }
  const toggle = page.locator('[data-clips-toggle]');
  await expect(toggle).toHaveText('Play demos');

  await toggle.click();

  await expect(toggle).toHaveText('Pause demos');
  for (const video of videos) await expectPlaying(video);

  await toggle.click();

  await expect(toggle).toHaveText('Play demos');
  for (const video of videos) await expect(video).toHaveJSProperty('paused', true);
});

test('a picture stays a picture, a link is a play tile that asks for nothing, and an exercise with no demo shows none', async ({
  page,
}) => {
  const players = await answerPlayers(page);
  const scene = await openPool(page, 1440, 900);
  const cards = page.locator('li.exercise');
  await cards.last().locator('app-demo-clip').scrollIntoViewIfNeeded();
  await expect(cards.last().locator('app-demo-clip')).toHaveAttribute('data-clip-state', 'ready');

  const picture = card(page, 'Dumbbell row').locator('app-demo-clip');
  await expect(picture).toHaveAttribute('data-clip-state', 'ready');
  const image = picture.locator('img');
  await expect(image).toHaveAttribute('src', '/api/media/m-row-photo/content');
  // A thumbnail the card's link names: no words of its own.
  await expect(image).toHaveAttribute('alt', '');
  await expect
    .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
    .toBe(4);
  await expect(picture.locator('video')).toHaveCount(0);

  const tile = card(page, 'Romanian deadlift').locator('app-demo-clip');
  await expect(tile).toHaveAttribute('data-clip-state', 'tile');
  await expect(tile.locator('.tile')).toBeVisible();
  await expect(tile.locator('video, img, iframe, a, button')).toHaveCount(0);

  // No demo: no clip, only the exercise's letters, which assistive technology skips.
  for (const [name, letters] of [
    ['Bench press', 'BP'],
    ['Plank', 'PL'],
    ['Pull-up', 'PU'],
    ['Seated cable row', 'SC'],
  ]) {
    await expect(card(page, name).locator('app-demo-clip'), name).toHaveCount(0);
    await expect(card(page, name).locator('.letters'), name).toHaveText(letters);
    await expect(card(page, name).locator('.letters'), name).toHaveAttribute('aria-hidden', 'true');
    // A small square beside the name, not a demo's large tile (T6).
    const square = await card(page, name).locator('.letters').boundingBox();
    expect(Math.round(square?.width ?? 0), name).toBe(44);
    expect(Math.round(square?.height ?? 0), name).toBe(44);
    const heading = await card(page, name).locator('.name').boundingBox();
    expect(heading?.x ?? 0, name).toBeGreaterThan((square?.x ?? 0) + (square?.width ?? 0));
  }
  // The list asks for the uploads it shows, each once, and never for a link.
  expect([...batchesOf(scene.media).flat()].sort()).toEqual([
    'clip-squat',
    'm-goblet-video',
    'm-lunge-video',
    'm-row-photo',
  ]);
  expect(askedFor(scene.media, 'm-rdl-link')).toEqual([]);

  // On its own page, after a grant of its own, the link waits in our own tile: nothing of YouTube's
  // is on the page or asked for before the press (UI plan R8.1).
  await card(page, 'Romanian deadlift').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Romanian deadlift' })).toBeVisible();
  const demo = page.locator('.demo-area app-demo-clip');
  const press = demo.locator('button[data-player-press]');
  await expect(press).toHaveAccessibleName('Play Romanian deadlift, plays from YouTube');
  await expect(press).toContainText('Plays from YouTube');
  const watch = demo.locator('a[data-watch-external]');
  await expect(watch).toHaveAttribute('href', YOUTUBE_WATCH);
  await expect(watch).toHaveAttribute('target', '_blank');
  await expect(watch).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(watch).toHaveAccessibleName('Watch on YouTube (opens in a new tab)');
  await expect(demo.locator('video, img, iframe')).toHaveCount(0);
  expect(askedFor(scene.media, 'm-rdl-link').map((r) => `${r.method} ${r.path}`)).toEqual([
    'POST /api/media/m-rdl-link/access',
  ]);
  await expectNoAxeViolations(page);
  expect(players).toEqual([]);

  // The press: YouTube's player takes the tile's place, wide and at least 200 by 200 px, and its
  // request carries this page's origin alone as the referrer, never its address.
  await press.click();
  const frame = demo.locator('iframe[data-player-frame]');
  await expect(frame).toHaveAttribute('src', YOUTUBE_FRAME);
  await expect(frame).toHaveAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  await expect(frame).toHaveAccessibleName('Romanian deadlift on YouTube');
  await expect(frame.contentFrame().getByText('A stand-in player')).toBeVisible();
  expect(players).toEqual([{ url: YOUTUBE_FRAME, referer: `${new URL(page.url()).origin}/` }]);
  const size = await frame.boundingBox();
  expect(size?.width ?? 0).toBeGreaterThanOrEqual(200);
  expect(size?.height ?? 0).toBeGreaterThanOrEqual(200);
  expect(Math.abs((size?.width ?? 0) / (size?.height ?? 1) - 16 / 9)).toBeLessThan(0.02);
  await expect(demo.locator('a[data-watch-external]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('r81-pool-player-1440.png') });

  // Leaving the page takes the player with it, so the sound stops.
  await page.getByRole('link', { name: 'Exercises', exact: true }).click();
  await expect(page.locator('iframe')).toHaveCount(0);

  // An exercise with no demo has no demo area at all.
  await card(page, 'Bench press').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bench press' })).toBeVisible();
  await expect(page.locator('[data-fact="equipment"] dd')).toHaveText('Barbell');
  await expect(page.locator('.demo-area, app-demo-clip, app-exercise-demo')).toHaveCount(0);
});

for (const [width, height] of [
  [390, 844],
  [1440, 900],
  [844, 390],
] as const) {
  test(`at ${width} by ${height} px a Short is drawn upright, 9:16 in the middle and no taller than its room, and plays in the same place (R8.1b)`, async ({
    page,
  }) => {
    const players = await answerPlayers(page);
    // The Romanian deadlift's link is a Short: its grant says its provider called it upright.
    const grants = GRANTS.map((grant) =>
      grant.assetId === 'm-rdl-link'
        ? linkGrant('m-rdl-link', YOUTUBE_WATCH, { externalShape: 'Upright' })
        : grant,
    );
    await openExercise(page, width, height, POOL_ROMANIAN_DEADLIFT, { grants });

    const demo = page.locator('.demo-area app-demo-clip');
    const box = demo.locator('[data-player-box]');
    await expect(box).toHaveAttribute('data-shape', 'upright');
    await expect(demo.locator('button[data-player-press]')).toContainText('Plays from YouTube');
    const tile = await box.boundingBox();
    const place = await demo.boundingBox();
    if (!tile || !place) throw new Error('The player is not drawn.');
    // At least YouTube's 200 by 200 px, never taller than its room (60% of the screen's height, or
    // 200 px where that is less), and 9:16 wherever that leaves it 200 px wide or more.
    expect(tile.width).toBeGreaterThanOrEqual(199.5);
    expect(tile.height).toBeGreaterThanOrEqual(199.5);
    expect(tile.height).toBeLessThanOrEqual(Math.max(200, height * 0.6) + 0.5);
    if (height * 0.6 * (9 / 16) >= 200) {
      expect(Math.abs(tile.width / tile.height - 9 / 16)).toBeLessThan(0.01);
    } else {
      expect(Math.round(tile.width)).toBe(200);
    }
    // In the middle of its place, with Watch on YouTube under it.
    expect(Math.abs(tile.x + tile.width / 2 - (place.x + place.width / 2))).toBeLessThan(1);
    const watch = demo.locator('a[data-watch-external]');
    await expect(watch).toBeVisible();
    expect((await watch.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(tile.y + tile.height);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    expect(players).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`r81b-pool-upright-${width}x${height}.png`),
    });

    // The press: YouTube's player takes the tile's place, the same size, so nothing moves.
    await demo.locator('button[data-player-press]').click();
    const frame = demo.locator('iframe[data-player-frame]');
    await expect(frame).toHaveAttribute('src', YOUTUBE_FRAME);
    await expect(frame.contentFrame().getByText('A stand-in player')).toBeVisible();
    const played = await frame.boundingBox();
    expect(Math.abs((played?.width ?? 0) - tile.width)).toBeLessThan(1);
    expect(Math.abs((played?.height ?? 0) - tile.height)).toBeLessThan(1);
    expect(Math.abs((played?.x ?? 0) - tile.x)).toBeLessThan(1);
    await expect.poll(() => players.length).toBe(1);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputPath(`r81b-pool-upright-playing-${width}x${height}.png`),
    });
  });
}

test('with motion allowed, an exercise’s page plays its clip with a pause of its own, lists what it works and how it is done, and shows every demo', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const players = await answerPlayers(page);
  const scene = await openExercise(page, 390, 844, POOL_WALKING_LUNGE);

  const clip = page.locator('.demo-area app-demo-clip');
  await expect(clip).toHaveAttribute('data-clip-state', 'ready');
  const video = clip.locator('video');
  await expect(video).toHaveAttribute('src', '/api/media/m-lunge-video/content');
  await expect(video).toHaveAttribute('aria-label', 'How to do Walking lunge');
  await expectClipProperties(video);
  await expectPlaying(video);
  await expectLoops(video);
  // Of three demos, only the video was asked for, in one batch.
  expect(batchesOf(scene.media)).toEqual([['m-lunge-video']]);

  const toggle = clip.locator('[data-clip-toggle]');
  await expect(toggle).toHaveAccessibleName('Pause the demo');
  await toggle.click();
  await expect(video).toHaveJSProperty('paused', true);
  await expect(toggle).toHaveAccessibleName('Play the demo');
  await toggle.click();
  await expectPlaying(video);
  await expect(toggle).toHaveAccessibleName('Pause the demo');

  // What it needs and works, in the trainee's words, and the house's own type.
  const fact = (key: string) => page.locator(`[data-fact="${key}"]`);
  await expect(page.locator('[data-fact]')).toHaveCount(5);
  await expect(fact('equipment').locator('dt')).toHaveText('Equipment');
  await expect(fact('equipment').locator('dd')).toHaveText('No equipment');
  await expect(fact('movement').locator('dd')).toHaveText('Locomotion');
  await expect(fact('type').locator('dd')).toHaveText('Rehab');
  await expect(fact('main').locator('dt')).toHaveText('Main muscle');
  await expect(fact('main').locator('dd')).toHaveText('Front of thighs');
  await expect(fact('also').locator('dt')).toHaveText('Also works');
  await expect(fact('also').locator('dd')).toHaveText('Glutes, Back of thighs');
  await expect(page.getByRole('heading', { level: 2, name: 'How to do it' })).toBeVisible();
  // The house's own words, kept as typed, line break and all.
  expect(await page.locator('.instructions').evaluate((element) => element.textContent)).toBe(
    'Step forward and lower the back knee.\nPush through the front heel to stand.',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9b4-exercise-390.png'),
    fullPage: true,
  });

  // Every demo, one at a time in a sheet: the picture, the video with its controls, the link.
  await page.getByRole('button', { name: 'See all 3 demos' }).click();
  const sheet = page.getByRole('dialog', { name: 'Walking lunge' });
  await expect(sheet.getByRole('img', { name: 'How to do Walking lunge' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Demo 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // A client's thumb in the sheet too (plan §2 rule 6), as on the page under it: each control's height
  // as laid out, since the sheet's entrance (a scale, with motion allowed) draws its box a hair smaller.
  const height = (target: Locator) =>
    target.evaluate((element) => (element as HTMLElement).offsetHeight);
  for (const name of ['Demo 1', 'Demo 2', 'Demo 3']) {
    expect(await height(sheet.getByRole('button', { name })), name).toBeGreaterThanOrEqual(44);
  }
  await sheet.getByRole('button', { name: 'Demo 2' }).click();
  const sheetVideo = sheet.locator('video');
  await expect(sheetVideo).toHaveAttribute('src', '/api/media/m-lunge-video/content');
  await expectClipProperties(sheetVideo, { controls: true });
  await expect(sheetVideo).toHaveJSProperty('autoplay', true);
  await expectPlaying(sheetVideo);
  await sheet.getByRole('button', { name: 'Demo 3' }).click();
  const watch = sheet.locator('a[data-watch-external]');
  await expect(watch).toHaveAttribute('href', YOUTUBE_WATCH);
  expect(await height(watch), 'Watch on YouTube').toBeGreaterThanOrEqual(44);
  await expect(sheet.locator('video, img, iframe')).toHaveCount(0);
  await expectNoAxeViolations(page);
  // The link plays in the sheet after a press (R8.1); Demo 1 takes the player away again.
  expect(players).toEqual([]);
  await sheet.locator('button[data-player-press]').click();
  await expect(sheet.locator('iframe[data-player-frame]')).toHaveAttribute('src', YOUTUBE_FRAME);
  await expect.poll(() => players.length).toBe(1);
  await page.screenshot({ path: test.info().outputPath('r81-pool-sheet-390.png') });
  await sheet.getByRole('button', { name: 'Demo 1' }).click();
  await expect(sheet.locator('iframe')).toHaveCount(0);
});

test('for a person who asked for reduced motion an exercise’s clip is a still, and Play the demo plays it', async ({
  page,
}) => {
  await openExercise(page, 390, 844, POOL_GOBLET_SQUAT);
  const clip = page.locator('.demo-area app-demo-clip');
  await expect(clip).toHaveAttribute('data-clip-state', 'ready');
  const video = clip.locator('video');
  await expectClipProperties(video);
  await expectStill(video);
  const toggle = clip.locator('[data-clip-toggle]');
  await expect(toggle).toHaveAccessibleName('Play the demo');
  // One demo: no sheet of them all.
  await expect(page.locator('app-exercise-demo')).toHaveCount(0);

  await toggle.click();

  await expectPlaying(video);
  await expect(toggle).toHaveAccessibleName('Pause the demo');

  await toggle.click();

  await expect(video).toHaveJSProperty('paused', true);
  await expect(toggle).toHaveAccessibleName('Play the demo');
});

test('Start a workout reads a fresh token, starts one, adds the exercise with its empty set and opens the player on it', async ({
  page,
}) => {
  const scene = await openExercise(page, 390, 844, POOL_GOBLET_SQUAT);
  await expect(page.locator('.demo-area app-demo-clip')).toHaveAttribute(
    'data-clip-state',
    'ready',
  );
  const start = page.locator('[data-pool-start]');
  // Which exercise, for a screen reader; a sighted person reads it above.
  await expect(start).toHaveAccessibleName(/^Start a workout\s+with\s+Goblet squat$/);
  await expect(page.locator('#pool-add-note')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  const from = scene.calls.length;

  await start.click();

  await expect(page).toHaveURL(`/training/today?sessionId=${OWN}`);
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
  await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
  // Its demo is in the player too, under its name.
  const playerClip = page.locator('app-demo-clip.exercise-clip');
  await expect(playerClip).toHaveAttribute('data-clip-state', 'ready');
  await expect(playerClip.locator('video')).toHaveAttribute(
    'src',
    /^\/api\/media\/m-goblet-video\/content/,
  );
  expect(scene.writes).toEqual([
    { route: 'POST /api/training/me/workouts', body: {} },
    {
      route: `POST ${OWN_ROUTE}/exercises`,
      body: { exerciseId: POOL_GOBLET_SQUAT.id, version: 1 },
    },
    {
      route: `POST ${OWN_ROUTE}/exercises/perf-${POOL_GOBLET_SQUAT.id}/sets`,
      body: { version: 2 },
    },
  ]);
  // One fresh token for the chain, before its first write.
  expect(
    scene.calls
      .slice(from)
      .filter((call) => call === 'GET /api/auth/csrf' || call.includes('/api/training/me/workouts'))
      .slice(0, 4),
  ).toEqual([
    'GET /api/auth/csrf',
    'POST /api/training/me/workouts',
    `POST ${OWN_ROUTE}/exercises`,
    `POST ${OWN_ROUTE}/exercises/perf-${POOL_GOBLET_SQUAT.id}/sets`,
  ]);
});

test('with a workout not finished, the page adds the exercise to it instead, with its empty set', async ({
  page,
}) => {
  const scene = await openExercise(page, 390, 844, POOL_DUMBBELL_ROW, {
    unfinished: ownWorkoutView(),
  });
  await expect(page.locator('.demo-area app-demo-clip')).toHaveAttribute(
    'data-clip-state',
    'ready',
  );
  const add = page.locator('[data-pool-start]');
  await expect(add).toHaveText('Add to your workout');
  await expect(add).toHaveAccessibleDescription('It goes into the workout you haven’t finished.');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);

  await add.click();

  // The player opens on the row just added, not on the workout's first exercise, which still has a set to
  // log (trainee fix plan T5a); the row then leaves the address, so a reload opens where work is left.
  await expect(page).toHaveURL(`/training/today?sessionId=${OWN}`);
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
  await expect(page.locator('.exercise-heading .eyebrow')).toHaveText('EXERCISE 2 OF 2');
  await expect(page.getByRole('heading', { level: 2, name: POOL_DUMBBELL_ROW.name })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: POOL_GOBLET_SQUAT.name })).toHaveCount(
    0,
  );
  // No new workout: the exercise and its set go into the one running, on its version.
  expect(scene.writes).toEqual([
    {
      route: `POST ${OWN_ROUTE}/exercises`,
      body: { exerciseId: POOL_DUMBBELL_ROW.id, version: 5 },
    },
    {
      route: `POST ${OWN_ROUTE}/exercises/perf-${POOL_DUMBBELL_ROW.id}/sets`,
      body: { version: 6 },
    },
  ]);
});

test('a client of the house who has a coach reads an exercise but is offered no workout of their own', async ({
  page,
}) => {
  const scene = await openExercise(page, 390, 844, POOL_GOBLET_SQUAT, { selfDirected: false });
  await expect(page.locator('[data-fact="equipment"] dd')).toHaveText('Kettlebell');
  await expect.poll(() => scene.calls.includes('GET /api/client-profile/me')).toBe(true);
  await expect(page.locator('.demo-area app-demo-clip')).toHaveAttribute(
    'data-clip-state',
    'ready',
  );
  await expect(page.locator('[data-pool-start], .offer')).toHaveCount(0);
});

test.describe('a start the server refuses', () => {
  test.use({
    allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/training\/me\/workouts/] },
  });

  test('one already running elsewhere is said with Carry on, and the page offers to add to it', async ({
    page,
  }) => {
    const scene = await openExercise(page, 390, 844, POOL_GOBLET_SQUAT, {
      runningElsewhere: ownWorkoutView(),
    });
    await expect(page.locator('.demo-area app-demo-clip')).toHaveAttribute(
      'data-clip-state',
      'ready',
    );

    await page.locator('[data-pool-start]').click();

    await expect(page.locator('.problem-box').getByRole('alert')).toHaveText(
      'You have a workout you haven’t finished. Carry on with it, or finish it first.',
    );
    const carryOn = page.locator('[data-carry-on]');
    await expect(carryOn).toHaveAccessibleName('Carry on');
    await expect(carryOn).toHaveAttribute('href', `/training/today?sessionId=${OWN}`);
    await expect(page.locator('[data-pool-start]')).toHaveText('Add to your workout');
    await expect(page).toHaveURL(`/training/pool/${POOL_GOBLET_SQUAT.id}`);
    expect(scene.writes.map((write) => write.route)).toEqual(['POST /api/training/me/workouts']);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);

    await carryOn.click();

    await expect(page).toHaveURL(`/training/today?sessionId=${OWN}`);
    await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
    await expect(page.getByRole('heading', { level: 2, name: 'Goblet squat' })).toBeVisible();
  });
});

test('with Training closed the exercise library says so in TB Gym’s words, and so does an exercise’s page', async ({
  page,
}) => {
  const scene = await openPool(page, 390, 844, { closed: 'RelationshipBlocked' });
  const closed = page.locator('[data-pool-closed]');
  await expect(
    closed.getByRole('heading', { name: 'The exercise library is closed for now' }),
  ).toBeVisible();
  await expect(closed).toContainText('TB Gym has paused your access.');
  await expect(closed).not.toContainText(/coach/i);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.locator('li.exercise, app-demo-clip')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);

  await page.goto(`/training/pool/${BACK_SQUAT.id}`);
  const closedHere = page.locator('[data-pool-closed]');
  await expect(
    closedHere.getByRole('heading', { level: 1, name: 'The exercise library is closed for now' }),
  ).toBeVisible();
  await expect(closedHere).toContainText('TB Gym has paused your access.');
  await expect(page.locator('[data-pool-start], app-demo-clip')).toHaveCount(0);
  expect(scene.media).toEqual([]);
  await expectNoAxeViolations(page);
});

test('an empty exercise library says TB Gym adds its exercises, with nothing to search', async ({
  page,
}) => {
  await openPool(page, 390, 844, { pool: [] });
  const empty = page.locator('[data-pool-empty]');
  await expect(empty.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
  await expect(empty.locator('p')).toHaveText('TB Gym adds them, so check back soon.');
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.locator('app-menu, li.exercise')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

test('a search from the address that finds nothing says so, and Show all exercises brings them back', async ({
  page,
}) => {
  const scene = await openPool(page, 390, 844, { path: '/training/pool?q=zzz' });
  const none = page.locator('[data-pool-no-match]');
  await expect(none.getByRole('heading', { name: 'No exercise matches' })).toBeVisible();
  await expect(none).toContainText('Try a body part, like legs, or a move, like squat.');
  // The status line says it too, where the count was, so a screen reader hears what a search found.
  const status = page.locator('.summary[role="status"]');
  await expect(status).toHaveText('No exercise matches');
  const search = page.getByRole('searchbox', { name: 'Search exercises' });
  await expect(search).toHaveValue('zzz');
  expect(scene.reads.map((read) => Object.fromEntries(read))).toEqual([
    { skip: '0', take: '50', query: 'zzz' },
  ]);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);

  await none.getByRole('button', { name: 'Show all exercises' }).click();

  await expect(page.locator('li.exercise h2')).toHaveText(NAMES);
  await expect(page).toHaveURL(/\/training\/pool$/);
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await expect(status).toHaveText('9 exercises');
});

// The trainee fix plan's CX35b1: "Legs" and "Arms" lead the Muscle chip (L342), both boxes say "Search" and set
// Arabic right to left (L343), nothing matching says what to try (L344), and an exercise's page says the names
// TB Gym also knows it by (L345).
test.describe('search in plain words (CX35b1)', () => {
  const LEGS = ['Back squat', 'Goblet squat', 'Romanian deadlift', 'Walking lunge'];
  const GOBLET_NAMED: PoolExerciseView = {
    ...POOL_GOBLET_SQUAT,
    otherNames: ['سكوات', 'Cup squat'],
  };
  const NAMED_POOL = POOL.map((exercise) =>
    exercise.id === GOBLET_NAMED.id ? GOBLET_NAMED : exercise,
  );

  test('at 390px Legs and Arms lead the Muscle chip, and Legs with an equipment goes into the address and the read', async ({
    page,
  }) => {
    const scene = await openPool(page, 390, 844);
    const names = page.locator('li.exercise h2');
    const address = () => Object.fromEntries(new URL(page.url()).searchParams);
    const lastRead = () => Object.fromEntries(scene.reads.at(-1) ?? []);
    const search = page.getByRole('searchbox', { name: 'Search exercises' });
    await expect(search).toHaveAttribute('placeholder', 'Search');
    await expect(search).toHaveAttribute('dir', 'auto');

    await page.getByRole('button', { name: 'Muscle', exact: true }).click();
    const panel = page.locator('ul.panel');
    await expect(panel.locator('.item-title').first()).toHaveText('Any');
    expect((await panel.locator('.item-title').allTextContents()).slice(0, 4)).toEqual([
      'Any',
      'Legs',
      'Arms',
      'Chest',
    ]);
    await panel.getByRole('button', { name: 'Legs', exact: true }).click();
    await expect(names).toHaveText(LEGS);
    expect(address()).toEqual({ part: 'Legs' });
    expect(lastRead()).toEqual({ skip: '0', take: '50', part: 'Legs' });
    await expect(page.getByRole('button', { name: 'Muscle: Legs' })).toHaveClass(/selected/);
    await expect(page.locator('.summary')).toHaveText('4 exercises match');

    await page.getByRole('button', { name: 'Equipment', exact: true }).click();
    await page.locator('ul.panel').getByRole('button', { name: 'Kettlebell', exact: true }).click();
    await expect(names).toHaveText(['Goblet squat']);
    expect(address()).toEqual({ part: 'Legs', equipment: 'Kettlebell' });
    expect(lastRead()).toEqual({ skip: '0', take: '50', part: 'Legs', equipment: 'Kettlebell' });
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx35b1-pool-390-legs-kettlebell.png') });

    // A muscle chosen next takes the part's place; Clear filters takes everything off.
    await page.getByRole('button', { name: 'Muscle: Legs' }).click();
    await page
      .locator('ul.panel')
      .getByRole('button', { name: 'Back of thighs', exact: true })
      .click();
    await expect(page.getByRole('button', { name: 'Muscle: Back of thighs' })).toBeVisible();
    expect(address()).toEqual({ muscle: 'Hamstrings', equipment: 'Kettlebell' });
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(names).toHaveText(NAMES);
    expect(address()).toEqual({});
  });

  test('by keyboard the Muscle chip opens, its arrows reach Legs, and Enter chooses it', async ({
    page,
  }) => {
    await openPool(page, 390, 844);
    const search = page.getByRole('searchbox', { name: 'Search exercises' });
    await search.focus();
    await page.keyboard.press('Tab');
    const chip = page.getByRole('button', { name: 'Muscle', exact: true });
    await expect(chip).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('ul.panel')).toBeVisible();
    const focused = () =>
      page.evaluate(() =>
        document.activeElement?.querySelector('.item-title')?.textContent?.trim(),
      );
    await page.keyboard.press('ArrowDown');
    if ((await focused()) !== 'Legs') await page.keyboard.press('ArrowDown');
    expect(await focused()).toBe('Legs');
    await page.screenshot({ path: test.info().outputPath('cx35b1-pool-390-keyboard-legs.png') });
    await page.keyboard.press('Enter');

    await expect(page.locator('li.exercise h2')).toHaveText(LEGS);
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ part: 'Legs' });
    await expect(page.getByRole('button', { name: 'Muscle: Legs' })).toBeFocused();
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`at 360px with 200% text, ${scheme}, Muscle: Legs wraps whole, Arabic typed runs right to left, and nothing found says what to try`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const scene = await openPool(page, 360, 800, { path: '/training/pool?part=Legs' });
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      const chip = page.getByRole('button', { name: 'Muscle: Legs' });
      await expect(chip).toBeVisible();
      await expectWordsWhole(page.locator('.chips button'));
      expect.soft(await pastTheEdge(page, LIST_PARTS), 'the list at 200% text').toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx35b1-pool-360-200-legs-${scheme}.png`),
      });

      // Arabic typed: sent as typed, drawn from the right; the server's body word finds the legs' exercises.
      await page.getByRole('button', { name: 'Clear filters' }).click();
      const search = page.getByRole('searchbox', { name: 'Search exercises' });
      await search.fill('ارجل');
      await expect(page.locator('li.exercise h2')).toHaveText(LEGS);
      expect(Object.fromEntries(scene.reads.at(-1) ?? [])).toEqual({
        skip: '0',
        take: '50',
        query: 'ارجل',
      });
      expect(await search.evaluate((input) => getComputedStyle(input).direction)).toBe('rtl');

      await search.fill('treadmill');
      const none = page.locator('[data-pool-no-match]');
      await expect(none.getByRole('heading', { name: 'No exercise matches' })).toBeVisible();
      await expect(none).toContainText('Try a body part, like legs, or a move, like squat.');
      await expectWordsWhole(none.locator('p'));
      expect.soft(await pastTheEdge(page, LIST_PARTS), 'nothing found at 200% text').toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx35b1-pool-360-200-no-match-${scheme}.png`),
        fullPage: true,
      });
    });
  }

  test('an exercise’s page says “Also called” under its name, each name in its own direction, and none without them', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openExercise(page, 360, 800, GOBLET_NAMED, { pool: NAMED_POOL });
    const line = page.locator('[data-also-called]');
    await expect(line).toHaveText('Also called سكوات · Cup squat');
    expect(
      await line
        .locator('bdi')
        .evaluateAll((names) => names.map((name) => getComputedStyle(name).direction)),
    ).toEqual(['rtl', 'ltr']);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expectWordsWhole(line);
    expect.soft(await pastTheEdge(page, `${EXERCISE_PARTS}, [data-also-called]`)).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx35b1-exercise-360-200-dark-also.png'),
    });

    await page.getByRole('link', { name: 'Exercises', exact: true }).click();
    await page.getByRole('link', { name: 'Bench press' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Bench press' })).toBeVisible();
    await expect(page.locator('[data-also-called]')).toHaveCount(0);
  });
});

// CX36b2 (L372): an exercise's page says "Logged in" for a hold or cardio, after Type, and nothing for reps.
test('an exercise’s page says “Logged in · Seconds” on a hold, after Type, and nothing on a lift', async ({
  page,
}) => {
  const PLANK = { ...POOL_PLANK, logging: 'Seconds' as const };
  const HOLD_POOL = POOL.map((exercise) => (exercise.id === PLANK.id ? PLANK : exercise));
  await openExercise(page, 390, 844, PLANK, { pool: HOLD_POOL });

  const facts = page.locator('.facts .fact');
  await expect(facts.locator('dt')).toHaveText([
    'Equipment',
    'Movement',
    'Type',
    'Logged in',
    'Main muscle',
  ]);
  await expect(page.locator('[data-fact="logged"] dd')).toHaveText('Seconds');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx36b2-plank-logged-in-390.png') });

  await page.getByRole('link', { name: 'Exercises', exact: true }).click();
  await page.getByRole('link', { name: 'Bench press' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Bench press' })).toBeVisible();
  await expect(page.locator('[data-fact="logged"]')).toHaveCount(0);
});

// The trainee fix plan's CX37b (L383, L384): an exercise logged says when, with its sets, and opens its lift's page,
// whose back link comes to the exercise again; one never logged says nothing.
test('an exercise once logged says Your history with its last workout, and See your history opens the lift, Exercise back (CX37b)', async ({
  page,
}) => {
  const bench = POOL_BENCH_PRESS.id;
  const weeks = benchWeeks().map((set) => ({
    ...set,
    prescribedExerciseId: bench,
    actualExerciseId: bench,
  }));
  const history = {
    [bench]: liftHistory(weeks, { exerciseId: bench, exerciseName: 'Bench press' }),
  };
  const scene = await openExercise(page, 390, 844, POOL_BENCH_PRESS, { history });

  const section = page.locator('[data-your-history]');
  await expect(section.getByRole('heading', { level: 2 })).toHaveText('Your history');
  await expect(section.locator('.last-time')).toHaveText('Last time · Thu 10 Dec');
  await expect(section.locator('[data-last-sets] .last-set')).toHaveText([
    '60 kg × 5',
    '62.5 kg × 5',
    '65 kg × 4',
  ]);
  expect(scene.calls.filter((call) => call.startsWith('GET /api/training/me/exercises/'))).toEqual([
    `GET /api/training/me/exercises/${bench}/history`,
  ]);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx37b-your-history-390.png'),
    fullPage: true,
  });

  await section.getByRole('link', { name: 'See your history' }).click();
  await expect(page).toHaveURL(`/progress/lifts/${bench}?from=exercise`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bench press' })).toBeVisible();
  await expect(page.locator('[data-workout]')).toHaveCount(5);
  await expect(page.locator('[data-lift-line] h2')).toHaveText('Heaviest weight');
  const back = page.locator('[data-back]');
  await expect(back).toHaveText('Exercise');
  await back.click();
  await expect(page).toHaveURL(`/training/pool/${bench}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bench press' })).toBeVisible();

  // An exercise never logged has no history to show.
  await page.getByRole('link', { name: 'Exercises', exact: true }).click();
  await page.getByRole('link', { name: 'Goblet squat' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Goblet squat' })).toBeVisible();
  await expect
    .poll(() =>
      scene.calls.includes(`GET /api/training/me/exercises/${POOL_GOBLET_SQUAT.id}/history`),
    )
    .toBe(true);
  await expect(page.locator('[data-your-history]')).toHaveCount(0);
});

test.describe('outside TB Gym’s own space', () => {
  // The pool's reads answer 404 there (LIB-006), which the browser logs.
  test.use({ allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/exercise-pool/] } });

  test('a coach’s client reads that the exercise library isn’t open there, on the list and on an exercise’s page', async ({
    page,
  }) => {
    const scene = await openPool(page, 390, 844, {
      membership: ATLAS_CLIENT,
      selfDirected: false,
      gone: true,
    });
    const gone = page.locator('[data-pool-gone]');
    await expect(
      gone.getByRole('heading', { name: 'The exercise library isn’t open here' }),
    ).toBeVisible();
    await expect(gone).toContainText(
      'TB Gym’s exercise library is for people who train with TB Gym.',
    );
    await expect(page.getByRole('searchbox')).toHaveCount(0);
    await expect(page.locator('li.exercise')).toHaveCount(0);
    await expect(page.getByText('The exercises couldn’t be loaded.')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);

    await page.goto(`/training/pool/${BACK_SQUAT.id}`);
    const missing = page.locator('[data-pool-gone]');
    await expect(
      missing.getByRole('heading', { level: 1, name: 'This exercise isn’t in the library' }),
    ).toBeVisible();
    await expect(missing).toContainText(
      'It may have been taken out of TB Gym’s exercise library, or the library isn’t open to you.',
    );
    await expect(missing.getByRole('link', { name: 'All exercises' })).toHaveAttribute(
      'href',
      '/training/pool',
    );
    await expect(page.locator('[data-pool-start], app-demo-clip')).toHaveCount(0);
    expect(scene.media).toEqual([]);
    await expectNoAxeViolations(page);
  });
});

test('at 390px the pool and an exercise follow dark mode, read right to left, and stay on the screen at 200% text', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPool(page, 390, 844);
  await useRtl(page);
  const cards = page.locator('li.exercise');
  await expect(cards).toHaveCount(NAMES.length);
  await expect(cards.first().locator('app-demo-clip')).toHaveAttribute('data-clip-state', 'ready');
  const surface = await lightness(cards.first());
  expect(surface.alpha, 'a card draws its own background').toBe(255);
  expect(surface.luminance, 'a card is drawn dark').toBeLessThan(0.1);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9b4-pool-390-dark-rtl.png'),
    fullPage: true,
  });

  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  expect.soft(await pastTheEdge(page, LIST_PARTS), 'the list at 200% text').toEqual([]);
  // A card with no demo is a row at 200% text too, far shorter than one a clip tops (T6), its square
  // still 2.75rem, and the square on the reading side's start: the right, in Arabic.
  const lettered = await card(page, 'Bench press').boundingBox();
  const clipped = await card(page, 'Back squat').boundingBox();
  expect(lettered?.height ?? 0).toBeLessThan((clipped?.height ?? 0) / 2);
  const square = await card(page, 'Bench press').locator('.letters').boundingBox();
  expect(Math.round(square?.width ?? 0)).toBe(88);
  // The card's 1 px border and the square's 24 px margin, then the square; the name after it, leftwards.
  expect((square?.x ?? 0) + (square?.width ?? 0)).toBeGreaterThanOrEqual(
    (lettered?.x ?? 0) + (lettered?.width ?? 0) - 1 - 24 - 1,
  );
  const named = await card(page, 'Bench press').locator('.name').boundingBox();
  expect((named?.x ?? 0) + (named?.width ?? 0)).toBeLessThanOrEqual((square?.x ?? 0) + 1);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9b4-pool-390-dark-rtl-200.png'),
    fullPage: true,
  });

  await card(page, 'Walking lunge').getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Walking lunge' })).toBeVisible();
  await expect(page.locator('[data-pool-start]')).toBeVisible();
  await expect(page.locator('.demo-area app-demo-clip')).toHaveAttribute(
    'data-clip-state',
    'ready',
  );
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect.soft(await pastTheEdge(page, EXERCISE_PARTS), 'an exercise at 200% text').toEqual([]);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9b4-exercise-390-dark-rtl-200.png'),
    fullPage: true,
  });
});

// The trainee fix plan's T11b (D4): while the house keeps exercises of one's own on, the library page lists the
// trainee's own above TB Gym's as T6's compact tile, none of them a link, each with a menu to edit or remove it.
test.describe('Exercises of one’s own on the library page (T11b)', () => {
  const OWN = ownExercisesList([
    keptOwnExercise('Couch stretch', { type: 'Mobility', version: 2 }),
    keptOwnExercise('Landmine press', { version: 4, isLogged: true }),
  ]);
  const OWN_PARTS =
    '[data-own-exercises], .own-head, .own-head h2, .own-used, li.own-exercise, li.own-exercise .name, li.own-exercise .detail, li.own-exercise app-menu, .group-heading';
  const tile = (page: Page, name: string) =>
    page
      .locator('li.own-exercise')
      .filter({ has: page.getByRole('heading', { level: 3, name, exact: true }) });

  for (const [width, height] of SIZES) {
    test(`at ${width}px they are listed above TB Gym’s as compact tiles with a menu, none a link, and pass the scan`, async ({
      page,
    }) => {
      await openPool(page, width, height, { own: OWN });

      const section = page.locator('[data-own-exercises]');
      await expect(section.getByRole('heading', { level: 2 })).toHaveText('Your exercises');
      await expect(section.locator('[data-own-used]')).toHaveText('2 of 7 used');
      await expect(section.locator('li.own-exercise h3')).toHaveText([
        'Couch stretch',
        'Landmine press',
      ]);
      await expect(section.locator('li.own-exercise .detail')).toHaveText([
        'Mobility and flexibility',
        'Strength',
      ]);
      await expect(section.locator('li.own-exercise .letters')).toHaveText(['CS', 'LP']);
      await expect(section.locator('a')).toHaveCount(0);
      await expect(page.locator('.group-heading')).toHaveText('TB Gym’s exercises');
      // TB Gym's cards are as they were, their names one level under their own heading.
      await expect(page.locator('li.exercise h2')).toHaveText(NAMES);
      // Chrome gives an h2 with aria-level its level 3 (probed in its accessibility tree); Playwright's own
      // role engine reads the tag, so the attribute is what is checked here.
      expect(
        await page
          .locator('li.exercise h2')
          .evaluateAll((names) => names.map((name) => name.getAttribute('aria-level'))),
      ).toEqual(NAMES.map(() => '3'));
      const menu = tile(page, 'Couch stretch').getByRole('button', {
        name: 'More for Couch stretch',
      });
      const box = await menu.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      // Above TB Gym's list, as in the picker.
      const ownTop = (await section.boundingBox())!.y;
      const poolTop = (await page.locator('li.exercise').first().boundingBox())!.y;
      expect(ownTop).toBeLessThan(poolTop);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`t11b-pool-own-${width}.png`),
        fullPage: true,
      });
    });
  }

  test('at 390px one is renamed in a sheet and another removed, its place freed and focus on the list’s heading', async ({
    page,
  }) => {
    const scene = await openPool(page, 390, 844, { own: OWN });

    await tile(page, 'Couch stretch')
      .getByRole('button', { name: 'More for Couch stretch' })
      .click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Edit exercise' });
    await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('Couch stretch');
    // Type, then how it's logged (CX36b2, L369), each offered while no set is logged on it.
    await expect(sheet.locator('app-select')).toHaveCount(2);
    await expect(kitSelect(sheet, 'How you log it').locator('.value')).toHaveText(
      'Reps and weight',
    );
    await expect(sheet.getByText('Only you can pick it')).toHaveCount(0);
    await sheet.getByRole('textbox', { name: 'Name' }).fill('Ankle rocks');
    await chooseOption(sheet, 'How you log it', 'Seconds (a hold)');
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('t11b-pool-own-edit-390.png') });
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('app-toast-host')).toContainText('Exercise saved.');
    await expect(page.locator('li.own-exercise h3')).toHaveText(['Ankle rocks', 'Landmine press']);

    // One with a set logged says its type and how it's logged instead of offering them, one line under both.
    await tile(page, 'Landmine press')
      .getByRole('button', { name: 'More for Landmine press' })
      .click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const logged = page.getByRole('dialog', { name: 'Edit exercise' });
    await expect(logged.locator('[data-type-locked] p')).toHaveText([
      'Type',
      'Strength',
      'How you log it',
      'Reps and weight',
      'Sets are logged on it, so its type and how it’s logged stay as they are.',
    ]);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx36b2-pool-own-locked-390.png') });
    await expect(logged.locator('app-select')).toHaveCount(0);
    await logged.getByRole('button', { name: 'Cancel' }).click();
    await expect(logged).toHaveCount(0);

    await tile(page, 'Landmine press')
      .getByRole('button', { name: 'More for Landmine press' })
      .click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    const question = page.getByRole('dialog', { name: 'Remove Landmine press?' });
    await expect(question).toContainText('Workouts you did with it stay in your history.');
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('t11b-pool-own-remove-390.png') });
    await question.getByRole('button', { name: 'Remove exercise' }).click();
    await expect(question).toHaveCount(0);
    await expect(page.locator('li.own-exercise h3')).toHaveText(['Ankle rocks']);
    await expect(page.locator('[data-own-used]')).toHaveText('1 of 7 used');
    await expect(page.getByRole('heading', { level: 2, name: 'Your exercises' })).toBeFocused();
    expect(scene.ownWrites).toEqual([
      {
        route: 'PUT /api/exercise-library/me/own/own-couch-stretch',
        body: { name: 'Ankle rocks', version: 2, logging: 'Seconds' },
      },
      { route: 'DELETE /api/exercise-library/me/own/own-landmine-press', body: { version: 4 } },
    ]);
  });

  test('at 390px they follow dark mode, take a name in any script, and stay on the screen at 200% text', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const LONG = 'Single-arm landmine press from half kneeling with a pause at the top each rep';
    await openPool(page, 390, 844, {
      own: ownExercisesList([
        keptOwnExercise(LONG, { exerciseId: 'own-long' }),
        keptOwnExercise('ضغط الكتف بالدمبل', { exerciseId: 'own-arabic', type: 'Power' }),
      ]),
    });

    const tiles = page.locator('li.own-exercise');
    await expect(tiles).toHaveCount(2);
    expect(
      await tiles
        .locator('h3')
        .evaluateAll((names) => names.map((name) => name.getAttribute('dir'))),
    ).toEqual(['auto', 'auto']);
    const surface = await lightness(tiles.first());
    expect(surface.alpha, 'a tile draws its own background').toBe(255);
    expect(surface.luminance, 'a tile is drawn dark').toBeLessThan(0.1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('t11b-pool-own-390-dark.png'),
      fullPage: true,
    });

    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    expect.soft(await pastTheEdge(page, OWN_PARTS), 'one’s own at 200% text').toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('t11b-pool-own-390-dark-200.png'),
      fullPage: true,
    });
  });

  // CX47c2 (L329): at 200% text on a phone an own tile's name and type take the tile's whole width, and the letters'
  // square and the menu go on the line under them, the square at the start and the menu at the end.
  const LARGE_TEXT_OWN = ownExercisesList([
    keptOwnExercise('Battle ropes', { type: 'Conditioning' }),
    keptOwnExercise('Conditioning circuit', { type: 'Conditioning' }),
    keptOwnExercise('Couch stretch', { type: 'Mobility' }),
  ]);
  for (const mode of ['light', 'dark'] as const) {
    test(`at 360px with 200% text, ${mode}, each tile’s name and type are whole across it, the square and the menu under them`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      await openPool(page, 360, 800, { own: LARGE_TEXT_OWN });
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

      const tiles = page.locator('li.own-exercise');
      await expect(tiles).toHaveCount(3);
      await expectWordsWhole(tiles.locator('.name, .detail'));
      for (const one of await tiles.all()) {
        const edge = (await one.boundingBox())!;
        const body = (await one.locator('.body').boundingBox())!;
        const square = (await one.locator('.letters').boundingBox())!;
        const menu = (await one.getByRole('button', { name: /^More for / }).boundingBox())!;
        expect(body.width, 'the name takes the tile’s width').toBeGreaterThan(edge.width * 0.9);
        expect(square.y, 'the square under the name').toBeGreaterThanOrEqual(
          body.y + body.height - 1,
        );
        expect(menu.y, 'the menu under the name').toBeGreaterThanOrEqual(body.y + body.height - 1);
        expect(square.x - edge.x, 'the square at the start').toBeLessThan(2.5 * 16 + 2);
        expect(edge.x + edge.width - (menu.x + menu.width), 'the menu at the end').toBeLessThan(16);
        expect(
          Math.abs(square.y + square.height / 2 - (menu.y + menu.height / 2)),
          'the square and the menu on one line',
        ).toBeLessThan(4);
        expect(menu.width).toBeGreaterThanOrEqual(44);
        expect(menu.height).toBeGreaterThanOrEqual(44);
      }
      expect.soft(await pastTheEdge(page, OWN_PARTS), 'one’s own at 200% text').toEqual([]);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx47c2-pool-own-360-200-${mode}.png`),
        fullPage: true,
      });

      // By keyboard: Tab reaches each tile's menu in the list's order, the square and the name taking no stop.
      const first = tile(page, 'Battle ropes').getByRole('button', {
        name: 'More for Battle ropes',
      });
      const second = tile(page, 'Conditioning circuit').getByRole('button', {
        name: 'More for Conditioning circuit',
      });
      await first.focus();
      await expect(first).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(second).toBeFocused();
    });
  }

  test('at 390px with 100% text the square, the name and the menu stay on one line (CX47c2)', async ({
    page,
  }) => {
    await openPool(page, 390, 844, { own: LARGE_TEXT_OWN });
    for (const one of await page.locator('li.own-exercise').all()) {
      const body = (await one.locator('.body').boundingBox())!;
      const square = (await one.locator('.letters').boundingBox())!;
      const menu = (await one.getByRole('button', { name: /^More for / }).boundingBox())!;
      expect(square.x + square.width, 'the square before the name').toBeLessThanOrEqual(body.x + 1);
      expect(body.x + body.width, 'the name before the menu').toBeLessThanOrEqual(menu.x + 1);
      const middle = body.y + body.height / 2;
      expect(Math.abs(square.y + square.height / 2 - middle)).toBeLessThan(body.height / 2);
      expect(Math.abs(menu.y + menu.height / 2 - middle)).toBeLessThan(body.height / 2);
    }
  });

  test('lists none of one’s own under a muscle filter, and only those the search holds', async ({
    page,
  }) => {
    await openPool(page, 1440, 900, { own: OWN, path: '/training/pool?q=press' });

    await expect(page.locator('li.own-exercise h3')).toHaveText(['Landmine press']);

    await page.goto('/training/pool?muscle=Glutes');
    await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible();
    await expect(page.locator('li.exercise').first()).toBeVisible();
    await expect(page.locator('[data-own-exercises]')).toHaveCount(0);
  });
});
