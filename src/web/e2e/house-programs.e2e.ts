import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type {
  FirstRunView,
  HousePlansView,
  HouseProgramsView,
  StarterView,
} from '../src/app/core/api/generated';
import { firstRunView } from '../src/testing/first-run-fixtures';
import {
  BASE_1_LISTING,
  BASE_2_LISTING,
  finishedStarter,
  followedStarter,
  followingHomeStarter,
  HOME_STARTER_LISTING,
  homeStarter,
  HOUSE_TODAY,
  houseProgram,
  housePlansView,
  housePrograms,
  houseSessionView,
  POWER_LISTING,
  powerbuilding,
  programMax,
  proPass,
  proPlusOffer,
  ranBeforeProgram,
  RUNNING_WORKOUT_ID,
  runningBlock,
  secondBlock,
  SQUAT_ID,
  STARTER_FOLLOW_ID,
  STARTER_LISTING,
  starterProgram,
  starterSessionId,
  starterView,
  startedView,
  typedMaxView,
} from '../src/testing/house-program-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { historyPage, programView } from '../src/testing/training-program-fixtures';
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
 * TB Gym's programs page (notes plan N9c4, TRN-034; trainee fix plans CX16b and CX19b) in a real browser: a
 * self-directed trainee of the house reads the programs, the starter first under "Start here." on the hero, with
 * what each promises, how long it runs, whom it is for, what it needs and a link to its page (CX20b7); on Free each card ends with Pro's price ("paying opens soon" while
 * asks are closed, or Get Pro to Membership); under a pass Start opens the start sheet (CX20b1), which names the days a
 * start today takes and the last day to start, takes their own max and starts the block, which opens Training. TB Gym's starter is free on any plan (CX11b1): its card says Free and Start today, which follows it and
 * opens its first session's page, then how many sessions are done and the next one to open. A trainee this phone has not
 * seen answer the health self-check before a program starts (CX15); the others keep its date. No check reads today's
 * date: every day on the page is the read's, and the far-zone project runs these in Kiritimati.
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
/** A coach's client, in a coach's own space: the programs are not theirs. */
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
/** What a month of Max holds: the four features (N9c5a). */
const MAX_FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging'];
const SIZES = [
  [390, 844],
  [1440, 900],
] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_A = starterSessionId(1, 'Day A');
/** Strength Base 1's Day A, a paid card's first sample session. */
const TRY_SESSION = '00000000-0000-4000-8000-000000005001';
const DAY_C = starterSessionId(1, 'Day C');

/** Under the pass, block 1 asks for a Back squat max until one is typed, then can start. */
function passRead(squat: number | null): HouseProgramsView {
  const max = programMax(squat === null ? {} : { value: squat, from: 'Typed', on: '2026-11-14' });
  return housePrograms({
    pass: proPass(),
    programs: [
      houseProgram({
        maxes: [max],
        canStart: squat !== null,
        refusal: squat === null ? 'house_program_needs_maxes' : null,
        lastStartDay: '2026-11-27',
      }),
      secondBlock({ maxes: [max], refusal: 'house_program_block_not_open' }),
      powerbuilding({
        maxes: [max, programMax({ exerciseId: 'bench', exerciseName: 'Bench press' })],
        refusal: 'house_program_does_not_fit',
      }),
    ],
  });
}

interface Options {
  readonly membership?: typeof HOUSE;
  readonly selfDirected?: boolean;
  /** Max coaches them (notes plan N9c5b): its four features, and their profile says so. */
  readonly coachedByTheHouse?: boolean;
  /** On Max with no coach for now: the coach's read answers 404 (N9d1b). */
  readonly waitingForCoach?: boolean;
  /** The programs read; a function reads the scene's state, so a write shows on the next read. */
  readonly programs?: (scene: Scene) => HouseProgramsView;
  /** Outside the house: the read answers 404. */
  readonly gone?: boolean;
  /** What the house sells, read on Free. */
  readonly plans?: HousePlansView;
  /** How Start answers; 200 with the started program unless told. */
  readonly start?: (scene: Scene) => { status: number; body: unknown };
  /** How a typed max answers; 200 unless told. */
  readonly max?: (body: { value: number }) => { status: number; body: unknown };
  /** How "Use" answers (CX20b2); the pair worked out as the server does unless told. */
  readonly fromSet?: (body: SetBody) => { status: number; body: unknown } | null;
  /** TB Gym's coach card (CX19c); none named (204) unless told. */
  readonly coach?: { firstName: string; lineOne: string | null; lineTwo: string | null };
  /** TB Gym's starter as the trainee follows it (CX11b1); none followed unless told. */
  readonly starter?: StarterView;
  /** What their profile says beside who coaches them: a birth date and a training background (CX15). */
  readonly profile?: Parameters<typeof finishedProfile>[0];
  /** This phone has not answered the health self-check (CX15); it keeps today's date unless told. */
  readonly asksHealthCheck?: boolean;
  /** The first run's read (CX13a, read beside the programs for CX13c2); support's not-due read unless told. */
  readonly firstRun?: Partial<FirstRunView>;
  /** How "Stop this program" answers (CX20b4); stopped, which the next read shows, unless told. */
  readonly stopProgram?: (scene: Scene) => { status: number; body: unknown };
}

interface Scene {
  /** Every call to the API, `METHOD /path`, in order. */
  readonly calls: string[];
  readonly starts: unknown[];
  readonly maxes: { exerciseId: string; value: number; unit: string }[];
  /** The Back squat max on record, as the server holds it. */
  squat: number | null;
  reads: number;
  /** The starter's follows and stops sent (CX11b1), and the read the server holds now. */
  readonly follows: unknown[];
  readonly stops: unknown[];
  starter: StarterView;
  /** Each "I want one" sent (CX13c2). */
  homeAsks: number;
  /** Each answers' write the start sheet's days question sent (CX20b1). */
  readonly answers: { days: string[]; version: number }[];
  /** Each set the calculator asked about, and each "Use" sent (CX20b2). */
  readonly previews: SetBody[];
  readonly fromSets: SetBody[];
  /** Each "Stop this program" sent (CX20b4), and whether the program stopped. */
  readonly programStops: unknown[];
  programStopped: boolean;
}

/** A set the calculator sends: its weight and reps in the program's unit, with the lift and a key on "Use". */
interface SetBody {
  readonly load: number;
  readonly repetitions: number;
  readonly unit: 'Kilogram' | 'Pound';
  readonly exerciseId?: string;
  readonly idempotencyKey?: string;
}

/** The server's numbers for a set (STR-017): Epley v1 and the training max at 90%, each to three decimals. */
function worked(set: SetBody): { estimate: number; trainingMax: number } {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const estimate = round(set.repetitions === 1 ? set.load : set.load * (1 + set.repetitions / 30));
  return { estimate, trainingMax: round((estimate * 90) / 100) };
}

/** The preview's answer, or the server's 400 for a set above what a trainee may hold (500 kg). */
function previewAnswer(set: SetBody): { status: number; body: unknown } {
  const { estimate, trainingMax } = worked(set);
  if (trainingMax > 500) {
    return {
      status: 400,
      body: {
        errors: {
          load: ['That set works out to a training max above 500 kg. Enter a lighter set.'],
        },
      },
    };
  }
  return {
    status: 200,
    body: {
      estimate,
      unit: set.unit,
      methodKey: 'Epley',
      methodVersion: '1.0',
      qualification: 'Population-level estimate only.',
      explanation: `Epley v1: ${set.load} kg × (1 + ${set.repetitions} / 30) = ${estimate} kg.`,
      trainingMax: {
        value: trainingMax,
        percent: 90,
        methodKey: 'TrainingMaxShare',
        methodVersion: '1.0',
        explanation: `TrainingMaxShare v1: 90% of ${estimate} kg = ${trainingMax} kg.`,
      },
    },
  };
}

async function session(page: Page, options: Options = {}): Promise<Scene> {
  const scene: Scene = {
    calls: [],
    starts: [],
    maxes: [],
    squat: null,
    reads: 0,
    follows: [],
    stops: [],
    starter: options.starter ?? starterView(),
    homeAsks: 0,
    answers: [],
    previews: [],
    fromSets: [],
    programStops: [],
    programStopped: false,
  };
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) scene.calls.push(`${request.method()} ${url.pathname}`);
  });
  const handlers: Record<string, Handler> = {
    'GET /api/client-access/me': (route) =>
      json(
        route,
        200,
        FEATURES.map((feature) => {
          const granted = options.coachedByTheHouse
            ? MAX_FEATURES.includes(feature)
            : feature === 'Training';
          return { feature, isAllowed: granted, reason: granted ? 'Granted' : 'NoEntitlement' };
        }),
      ),
    'GET /api/client-profile/me': (route) =>
      json(
        route,
        200,
        finishedProfile({
          ...options.profile,
          selfDirected: options.selfDirected ?? true,
          coachedByTheHouse: options.coachedByTheHouse ?? false,
        }),
      ),
    'GET /api/client-profile/me/coach': (route) =>
      options.waitingForCoach
        ? json(route, 404, { title: 'Not Found', status: 404 })
        : json(route, 200, { name: 'Nadim Khoury', foundingCoach: false, lines: [] }),
    'GET /api/training/me/house-programs': (route) => {
      scene.reads++;
      if (options.gone) return json(route, 404, { title: 'Not Found', status: 404 });
      return json(route, 200, options.programs ? options.programs(scene) : housePrograms());
    },
    'GET /api/house-plans/me': (route) => json(route, 200, options.plans ?? housePlansView()),
    // The house's day, which the health self-check counts its year on (CX15).
    ...houseWorkspace(HOUSE_TODAY),
    // TB Gym's starter (CX11b1): read beside the programs, followed from its card, stopped there.
    'GET /api/training/me/starter': (route) => json(route, 200, scene.starter),
    'POST /api/training/me/starter': (route) => {
      scene.follows.push(route.request().postDataJSON());
      scene.starter = followedStarter(0);
      return json(route, 200, scene.starter);
    },
    [`POST /api/training/me/starter/${STARTER_FOLLOW_ID}/stop`]: (route) => {
      scene.stops.push(route.request().postDataJSON());
      scene.starter = starterView();
      return json(route, 200, scene.starter);
    },
    [`GET /api/training/me/house-sessions/${DAY_A}`]: (route) =>
      json(route, 200, houseSessionView({ exercises: [houseSessionView().exercises[1]] })),
    // A paid card's Day A, which "Try Day A free" opens on Free (CX20b8, Q7 (a)).
    [`GET /api/training/me/house-sessions/${TRY_SESSION}`]: (route) =>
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
      ),
    [`GET /api/training/me/house-sessions/${DAY_C}`]: (route) =>
      json(
        route,
        200,
        houseSessionView({
          sessionId: DAY_C,
          name: 'Day C',
          exercises: [houseSessionView().exercises[1]],
        }),
      ),
    'GET /api/house/coach': (route) =>
      options.coach ? json(route, 200, options.coach) : route.fulfill({ status: 204 }),
    // The first run (CX13c2): its read beside the programs, and "I want one".
    ...(options.firstRun
      ? {
          'GET /api/client-profile/me/first-run': (route: Route) =>
            json(route, 200, firstRunView({ due: false, ended: true, ...options.firstRun })),
        }
      : {}),
    // The days question over the start sheet (CX20b1): the answers as they stand, the profile answered.
    'PUT /api/client-profile/me/answers': (route) => {
      const body = route.request().postDataJSON() as { days: string[]; version: number };
      scene.answers.push(body);
      const { version, ...answers } = body;
      return json(
        route,
        200,
        finishedProfile({
          ...options.profile,
          selfDirected: options.selfDirected ?? true,
          coachedByTheHouse: options.coachedByTheHouse ?? false,
          answers: answers as never,
          version: version + 1,
        }),
      );
    },
    'POST /api/client-profile/me/home-program': (route) => {
      scene.homeAsks++;
      return route.fulfill({ status: 204 });
    },
    // "Stop this program" (CX20b4): the program started from the list stops, unless told otherwise.
    [`POST /api/training/me/house-programs/started/${runningBlock().programId}/stop`]: (route) => {
      scene.programStops.push(route.request().postDataJSON());
      const answer = options.stopProgram?.(scene) ?? {
        status: 200,
        body: {
          programId: runningBlock().programId,
          name: 'Strength Base 1',
          stoppedOn: HOUSE_TODAY,
        },
      };
      if (answer.status === 200) scene.programStopped = true;
      return json(route, answer.status, answer.body);
    },
    [`POST /api/training/me/house-programs/${BASE_1_LISTING}/start`]: (route) => {
      scene.starts.push(route.request().postDataJSON());
      const answer = options.start?.(scene) ?? { status: 200, body: startedView() };
      return json(route, answer.status, answer.body);
    },
    'POST /api/strength/me/maxes': (route) => {
      const body = route.request().postDataJSON() as Scene['maxes'][number];
      scene.maxes.push(body);
      const answer = options.max?.(body) ?? {
        status: 200,
        body: typedMaxView({ value: body.value }),
      };
      if (answer.status === 200 && body.exerciseId === SQUAT_ID) scene.squat = body.value;
      return json(route, answer.status, answer.body);
    },
    // The calculator in the start sheet (CX20b2): the preview records nothing, "Use" records the pair.
    'POST /api/strength/me/maxes/from-set/preview': (route) => {
      const body = route.request().postDataJSON() as SetBody;
      scene.previews.push(body);
      const answer = previewAnswer(body);
      return json(route, answer.status, answer.body);
    },
    'POST /api/strength/me/maxes/from-set': (route) => {
      const body = route.request().postDataJSON() as SetBody;
      scene.fromSets.push(body);
      const told = options.fromSet?.(body);
      if (told) return json(route, told.status, told.body);
      const { estimate, trainingMax } = worked(body);
      if (body.exerciseId === SQUAT_ID) scene.squat = trainingMax;
      return json(route, 200, {
        estimate: typedMaxView({ kind: 'EstimatedOneRepMax', value: estimate }),
        trainingMax: typedMaxView({ value: trainingMax, source: 'Calculation' }),
      });
    },
    // Where Start and the way back lead: Training with the started program, and Membership on Free.
    'GET /api/training/me/program': (route) => json(route, 200, programView()),
    'GET /api/training/me/history': (route) => json(route, 200, historyPage()),
    'GET /api/training/me/upcoming': (route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-11-14',
        timeZoneId: 'Asia/Beirut',
        hasAssignedProgram: true,
        hasVisibleSessions: true,
        searchThrough: '2027-01-14',
        nextSession: null,
        unfinishedWorkouts: [],
        nextSkip: null,
        todayCoverage: null,
      }),
    'GET /api/client-plan/me': (route) =>
      json(route, 200, {
        today: '2026-11-14',
        plans: [],
        coachName: null,
        renewal: null,
        tier: 'Free',
        free: { name: 'Free', since: '2026-11-01', status: 'Active', features: ['Training'] },
      }),
  };
  if (!options.asksHealthCheck) await keepHealthCheck(page, TRAINEE.id, HOUSE_TODAY);
  await mockSession(page, {
    memberships: [options.membership ?? HOUSE],
    user: TRAINEE,
    extra: handlers,
  });
  return scene;
}

/** The programs page, its heading drawn. */
async function openPrograms(
  page: Page,
  width: number,
  height: number,
  options: Options = {},
): Promise<Scene> {
  await page.setViewportSize({ width, height });
  const scene = await session(page, options);
  await page.goto('/training/house-programs');
  await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeVisible();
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

/** A program's card, found by its listing. */
const card = (page: Page, listingId: string) => page.locator(`[data-program="${listingId}"]`);
/** The start sheet (CX20b1), titled "Start {program}". */
const startSheet = (page: Page, name = 'Strength Base 1') =>
  page.getByRole('dialog', { name: `Start ${name}` });

/**
 * Each write came after an antiforgery read of its own, since the write before it, as a write after
 * sign-in must: a write uses up the token read before it. Read the calls recorded after the page loaded,
 * so the app's start-up token never counts for a write.
 */
function tokenBeforeEachWrite(calls: readonly string[]): boolean {
  let fresh = false;
  let writes = 0;
  for (const call of calls) {
    if (call === 'GET /api/auth/csrf') fresh = true;
    else if (/^(POST|PUT|PATCH|DELETE) /.test(call)) {
      if (!fresh) return false;
      fresh = false;
      writes++;
    }
  }
  return writes > 0;
}

/** Forgets the calls the page made while it loaded: the app's start-up token among them. */
function forgetLoadCalls(scene: Scene): void {
  scene.calls.splice(0);
}

/** Each item of the list in order: a card's listing, or a later block's line. */
async function listOrder(page: Page): Promise<(string | null)[]> {
  return page
    .locator('app-house-programs .programs > li')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-program') ?? item.getAttribute('data-later')),
    );
}

for (const [width, height] of SIZES) {
  test(`on Free at ${width}px the starter comes first, each card says its facts and Pro’s price, and Get Pro leads to Membership`, async ({
    page,
  }) => {
    const scene = await openPrograms(page, width, height);

    // Nothing stands above the cards on Free with no ask open: no refusal, no button.
    await expect(page.locator('[data-pass]')).toHaveCount(0);
    await expect(page.getByText('Starting a program needs', { exact: false })).toHaveCount(0);
    expect(await listOrder(page)).toEqual([
      STARTER_LISTING,
      BASE_1_LISTING,
      BASE_2_LISTING,
      POWER_LISTING,
    ]);
    // The starter stands under "Start here." (CX19b), its name a level under the heading.
    await expect(page.getByRole('heading', { level: 2, name: 'Start here.' })).toBeVisible();
    const starter = card(page, STARTER_LISTING);
    await expect(starter.getByRole('heading', { level: 3 })).toHaveText('Full Body Starter');
    await expect(starter.locator('[data-promise]')).toHaveText(
      'Your first 3 weeks in a gym, three days a week.',
    );
    await expect(starter.locator('[data-facts]')).toHaveText(
      '3 weeks · 3 days a week · about 45 minutes · for people new to the gym',
    );
    await expect(starter.locator('.suits')).toHaveCount(0);
    await expect(starter.locator('[data-needs]')).toHaveText('What you need: dumbbells');
    await expect(starter.locator('[data-from-best]')).toHaveCount(0);

    const first = card(page, BASE_1_LISTING);
    await expect(first.getByRole('heading', { level: 2 })).toHaveText('Strength Base 1');
    await expect(first.locator('[data-facts]')).toHaveText('2 weeks · 2 days a week');
    await expect(first.locator('.suits')).toHaveText(
      'Who it’s for: New to the barbell, two days a week.',
    );
    await expect(first.locator('[data-needs]')).toHaveText('What you need: a barbell');
    await expect(first.locator('[data-from-best]')).toHaveText(
      'Weights worked out from your best lifts.',
    );
    await expect(page.locator('.kicker, [data-maxes]')).toHaveCount(0);
    await expect(page.getByText('not typed yet', { exact: false })).toHaveCount(0);
    // Block 2 is one line under block 1, not a card.
    await expect(page.locator(`[data-later="${BASE_2_LISTING}"]`)).toHaveText(
      'Strength Base 2: comes after Strength Base 1.',
    );
    await expect(card(page, BASE_2_LISTING)).toHaveCount(0);
    await expect(card(page, POWER_LISTING).locator('[data-facts]')).toHaveText(
      '6 weeks · 2 days a week',
    );
    // The starter is free on any plan (CX11b1): Free in place of Pro's price, and its Start today.
    await expect(starter.locator('[data-free]')).toHaveText('Free');
    // "Start today" to the eye; the program's name is there for a screen reader.
    const follow = starter.getByRole('button', {
      name: 'Start Full Body Starter today',
      exact: true,
    });
    await expect(follow).toHaveText('Start Full Body Starter today');
    await expect(follow.locator('.tb-visually-hidden')).toHaveText('Full Body Starter');
    await expect(page.locator('[data-price-line]')).toHaveText([
      'With Pro · USD 47.50 for 4 weeks',
      'With Pro · USD 47.50 for 4 weeks',
    ]);

    // Week 1 and the house's words are on the program's page (CX20b7, L226): one link a card.
    await expect(first.locator('details, .description')).toHaveCount(0);
    const seeWeek = first.getByRole('link', { name: 'See week 1, Strength Base 1', exact: true });
    await expect(seeWeek).toHaveText('See week 1');
    await expect(seeWeek).toHaveAttribute('href', `/training/house-programs/${BASE_1_LISTING}`);
    const seeTheWeek = starter.getByRole('link', {
      name: 'See the week, Full Body Starter',
      exact: true,
    });
    await expect(seeTheWeek).toHaveText('See the week');
    await expect(seeTheWeek).toHaveAttribute('href', `/training/house-programs/${STARTER_LISTING}`);
    // On Free a paid card's first session is free to try once (CX20b8, Q7 (a)): a text link after "See week 1".
    const tryDay = first.getByRole('link', {
      name: 'Try Day A free, Strength Base 1',
      exact: true,
    });
    await expect(tryDay).toHaveText('Try Day A free');
    await expect(tryDay).toHaveAttribute('href', `/training/house-sessions/${TRY_SESSION}`);
    await expect(tryDay).toHaveClass(/text-link/);
    await expect(
      card(page, POWER_LISTING).getByRole('link', { name: 'Try Day A free, Powerbuilding 6' }),
    ).toBeVisible();
    await expect(starter.locator('[data-try-day]')).toHaveCount(0);
    // No Pro program starts on Free, nothing is typed, and the staff's count is never shown.
    await expect(page.locator('[data-start-program], [data-type-maxes]')).toHaveCount(0);
    await expect(page.getByText(/Started \d/)).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9c4-programs-free-${width}.png`),
      fullPage: true,
    });
    expect(scene.calls).toContain('GET /api/house-plans/me');
    // Only Max asks who the coach is.
    expect(scene.calls).not.toContain('GET /api/client-profile/me/coach');

    // A text link, named for its program, leads to Membership.
    const ask = first.getByRole('link', { name: 'Get Pro, to start Strength Base 1', exact: true });
    await expect(ask).toHaveText('Get Pro');
    await expect(ask).toHaveAttribute('href', '/plan');
    // The one filled button is the starter's.
    await expect(page.locator('app-house-programs .tb-button--accent')).toHaveCount(1);
    await ask.click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Membership' })).toBeVisible();
  });
}

/** The shelf with both places' starters first, as the server sends them (CX19a): a gym's, then home's. */
const BOTH_STARTERS = () =>
  housePrograms({
    programs: [starterProgram(), homeStarter(), houseProgram(), secondBlock(), powerbuilding()],
  });

/** Every word on the hero against the gradient's lighter end, and the accent's Start against it. */
async function heroContrast(page: Page): Promise<{ words: number; start: number | null }> {
  return page
    .locator('[data-starts-here]')
    .first()
    .evaluate((hero) => {
      const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const lin = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };
      const ratio = (a: number[], b: number[]) => {
        const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
        return (x + 0.05) / (y + 0.05);
      };
      // The gradient's lighter stop is the brand: read it from the page's own token.
      const probe = document.createElement('span');
      probe.style.color = 'var(--tb-brand)';
      hero.appendChild(probe);
      const ground = rgb(getComputedStyle(probe).color);
      probe.remove();
      let words = Infinity;
      const walker = document.createTreeWalker(hero, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || !node.textContent?.trim() || parent.closest('.tb-button--accent')) continue;
        words = Math.min(words, ratio(rgb(getComputedStyle(parent).color), ground));
      }
      const button = hero.querySelector('.tb-button--accent');
      const start = button ? ratio(rgb(getComputedStyle(button).backgroundColor), ground) : null;
      return { words, start };
    });
}

for (const [width, height] of SIZES) {
  test(`on Free at ${width}px “Start here.” stands both starters first on the hero, a home one at home (CX19b)`, async ({
    page,
  }) => {
    await openPrograms(page, width, height, { programs: BOTH_STARTERS });

    const section = page.locator('[data-start-here]');
    await expect(section.getByRole('heading', { level: 2 })).toHaveText('Start here.');
    await expect(section.locator('.serif')).toHaveText('here.');
    expect(await listOrder(page)).toEqual([
      STARTER_LISTING,
      HOME_STARTER_LISTING,
      BASE_1_LISTING,
      BASE_2_LISTING,
      POWER_LISTING,
    ]);
    await expect(section.locator('[data-program]')).toHaveCount(2);
    await expect(card(page, HOME_STARTER_LISTING).locator('[data-facts]')).toHaveText(
      '3 weeks · 3 days a week · for people new to the gym · at home',
    );
    // The hero's ground is the brand's gradient, and every word on it reads at 4.5:1.
    const hero = card(page, STARTER_LISTING);
    expect(await hero.evaluate((element) => getComputedStyle(element).backgroundImage)).toContain(
      'linear-gradient',
    );
    expect((await heroContrast(page)).words).toBeGreaterThanOrEqual(4.5);
    // Free on any plan (CX11b1): each starter's foot says Free and Start today in the hero's accent, and no price.
    await expect(section.locator('[data-free]')).toHaveText(['Free', 'Free']);
    await expect(section.locator('[data-price-line], a[href="/plan"]')).toHaveCount(0);
    await expect(
      hero.getByRole('button', { name: 'Start Full Body Starter today', exact: true }),
    ).toHaveClass(/tb-button--accent/);
    await expect(page.locator('app-house-programs .tb-button')).toHaveCount(2);
    expect((await heroContrast(page)).start).toBeGreaterThanOrEqual(3);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx19b-start-here-free-${width}.png`),
      fullPage: true,
    });
  });
}

/** TB Gym's coach as the card names them (trainee fix plan CX19c); made up. */
const RAMI_CARD = { firstName: 'Rami', lineOne: 'Personal trainer since 2015', lineTwo: null };

for (const [width, height] of SIZES) {
  test(`on Free at ${width}px the lede names TB Gym’s coach and every card reads “by” them under its name (CX19c)`, async ({
    page,
  }) => {
    await openPrograms(page, width, height, { programs: BOTH_STARTERS, coach: RAMI_CARD });

    await expect(page.locator('.lede')).toHaveText(
      'Written by Rami, TB Gym’s coach. Follow one at a time; your own workouts stay open beside it.',
    );
    const cards = page.locator('[data-program]');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(4);
    await expect(page.locator('[data-program] .name + [data-by-coach]')).toHaveText(
      Array<string>(count).fill('by Rami'),
    );
    // The build ships no photo: Start here's cards read "by" alone, with no initials.
    await expect(page.locator('[data-program] img')).toHaveCount(0);
    // One person only: no line of the card on the shelf.
    await expect(page.locator('app-house-programs')).not.toContainText('Personal trainer');
    expect((await heroContrast(page)).words).toBeGreaterThanOrEqual(4.5);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx19c-shelf-coach-${width}.png`),
      fullPage: true,
    });
  });
}

test('on Free at 360px with 200% text in dark, “by” and the lede wrap inside the screen (CX19c)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 360, 780, { programs: BOTH_STARTERS, coach: RAMI_CARD });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  await expect(page.locator('[data-by-coach]').first()).toHaveText('by Rami');
  expect((await heroContrast(page)).words).toBeGreaterThanOrEqual(4.5);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx19c-shelf-coach-360-dark-200.png'),
    fullPage: true,
  });
});

test('on Free at 360px with 200% text in dark, the hero wraps and its words keep their contrast (CX19b)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 360, 780, { programs: BOTH_STARTERS });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  const hero = card(page, STARTER_LISTING);
  await expect(hero.locator('[data-promise]')).toBeVisible();
  // Keyboard: the hero's "See the week" takes focus, its ring in the brand's ink (CX20b7).
  const seeTheWeek = hero.locator('[data-see-week]');
  await seeTheWeek.focus();
  await expect(seeTheWeek).toBeFocused();
  expect(
    await seeTheWeek.evaluate((element) => getComputedStyle(element).outlineStyle !== 'none'),
  ).toBe(true);
  expect((await heroContrast(page)).words).toBeGreaterThanOrEqual(4.5);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx19b-start-here-free-360-dark-200.png'),
    fullPage: true,
  });
});

test('on Free at 390px by keyboard, a card’s “Try Day A free” opens Day A’s page, whose way back is the program’s page (CX20b8)', async ({
  page,
}) => {
  await openPrograms(page, 390, 844);
  const tryDay = card(page, BASE_1_LISTING).getByRole('link', {
    name: 'Try Day A free, Strength Base 1',
    exact: true,
  });
  // Reached by Tab from "See week 1", just before it.
  await card(page, BASE_1_LISTING)
    .getByRole('link', { name: 'See week 1, Strength Base 1' })
    .focus();
  await page.keyboard.press('Tab');
  await expect(tryDay).toBeFocused();
  expect(await tryDay.evaluate((element) => getComputedStyle(element).outlineStyle)).not.toBe(
    'none',
  );
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx20b8-programs-try-390.png') });
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/training/house-sessions/${TRY_SESSION}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
  const back = page.locator('[data-back]');
  await expect(back).toHaveText('Strength Base 1');
  await expect(back).toHaveAttribute('href', `/training/house-programs/${BASE_1_LISTING}`);
  await page.screenshot({ path: test.info().outputPath('cx20b8-programs-try-session-390.png') });
});

test('under Pro at 390px no card offers a try (CX20b8)', async ({ page }) => {
  await openPrograms(page, 390, 844, { programs: () => passRead(140) });
  await expect(page.locator('[data-start-program]').first()).toBeVisible();
  await expect(page.locator('[data-try-day]')).toHaveCount(0);
});

test('on Max at 390px no card offers a try (CX20b8)', async ({ page }) => {
  await openPrograms(page, 390, 844, { coachedByTheHouse: true });
  await expect(page.locator('[data-max-coach]')).toBeVisible();
  await expect(page.locator('[data-try-day]')).toHaveCount(0);
});

test('on Free at 390px while asks are closed, each Pro card says its price with paying opens soon, and nothing to press', async ({
  page,
}) => {
  await openPrograms(page, 390, 844, {
    plans: housePlansView({ asksOpen: false, whishNumber: null }),
  });

  await expect(page.locator('[data-price-line]')).toHaveText([
    'With Pro · USD 47.50 for 4 weeks · paying opens soon',
    'With Pro · USD 47.50 for 4 weeks · paying opens soon',
  ]);
  await expect(page.locator('[data-pass]')).toHaveCount(0);
  await expect(page.locator('app-house-programs a[href="/plan"]')).toHaveCount(0);
  // Nothing to press but the starter's Start today, which no ask holds up (CX11b1).
  await expect(page.locator('app-house-programs .programs .tb-button')).toHaveText([
    'Start Full Body Starter today',
  ]);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx16b-programs-free-closed-390.png'),
    fullPage: true,
  });
});

test('on Free at 390px the shelf follows dark mode, and its price line wraps whole at 200% text', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 390, 844, {
    plans: housePlansView({ asksOpen: false, whishNumber: null }),
  });

  const first = card(page, BASE_1_LISTING);
  const surface = await first.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(surface).not.toBe('rgb(255, 255, 255)');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx16b-programs-free-390-dark.png'),
    fullPage: true,
  });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  // One sentence that wraps whole: a single paragraph, never chips.
  const line = first.locator('[data-price-line]');
  await expect(line).toHaveText('With Pro · USD 47.50 for 4 weeks · paying opens soon');
  expect(await line.evaluate((element) => element.children.length)).toBe(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx16b-programs-free-390-dark-200.png'),
    fullPage: true,
  });
});

test('on Free with an ask waiting, the page sends the trainee to Membership', async ({ page }) => {
  await openPrograms(page, 390, 844, {
    plans: housePlansView({
      asks: [
        {
          id: '00000000-0000-4000-8000-0000000000a1',
          offerId: '00000000-0000-4000-8000-0000000000e1',
          tier: 'ProPlus',
          planName: 'Pro+ Programs',
          optionLabel: '4 weeks',
          priceAmount: '47.5',
          priceCurrency: 'USD',
          durationCount: 4,
          durationUnit: 'Week',
          askedOn: '2026-11-13',
          state: 'Asked',
          moneySent: null,
          outcome: null,
        },
      ],
    }),
  });

  const pass = page.locator('[data-pass]');
  // The tier's name, never the product's (Q3, CX02b).
  await expect(pass).toContainText('You asked for Pro. Membership shows where it stands.');
  await expect(pass.getByRole('link', { name: 'Membership' })).toHaveAttribute('href', '/plan');
  // The top line says it: each card names the price, and nothing more.
  await expect(card(page, BASE_1_LISTING).locator('[data-price-line]')).toHaveText(
    'With Pro · USD 47.50 for 4 weeks',
  );
  await expect(page.getByRole('link', { name: /^Get Pro/ })).toHaveCount(0);
  await expect(page.getByText('paying opens soon', { exact: false })).toHaveCount(0);
});

// Notes plan N9c5b: Max coaches the trainee, so their coach picks their program; the page offers no Pro+.
for (const [width, height] of SIZES) {
  test(`on Max at ${width}px the page says the coach picks the program, names the one running and offers no Get Pro`, async ({
    page,
  }) => {
    const scene = await openPrograms(page, width, height, {
      coachedByTheHouse: true,
      programs: () => housePrograms({ running: runningBlock() }),
    });

    const pass = page.locator('[data-pass]');
    await expect(pass.locator('.pass-title')).toHaveText(
      'You’re on Max, so your coach picks your program and puts it on Training.',
    );
    await expect(pass.locator('[data-running]')).toHaveText(
      'Strength Base 1 runs until Fri 27 Nov.',
    );
    const open = pass.getByRole('link', { name: 'Open Training' });
    await expect(open).toHaveAttribute('href', '/training/program');
    await expect(pass.getByRole('link', { name: 'Get Pro' })).toHaveCount(0);
    await expect(page.getByText('Free stays yours', { exact: false })).toHaveCount(0);
    await expect(
      page.locator('app-house-programs a[href="/plan"], app-house-programs a[href="/messages"]'),
    ).toHaveCount(0);
    await expect(page.locator('[data-start-program], [data-type-maxes]')).toHaveCount(0);
    await expect(page.locator('[data-program]')).toHaveCount(3);
    // On Max no "Start here.": the cards in the read's order, the starter a plain card (CX19b).
    await expect(page.locator('[data-start-here], .hero')).toHaveCount(0);
    await expect(
      card(page, STARTER_LISTING).getByRole('heading', { level: 2, name: 'Full Body Starter' }),
    ).toBeVisible();
    // On Max no price, no list of maxes: one sentence, and a run's later block as one line.
    await expect(page.locator('[data-price-line], [data-maxes]')).toHaveCount(0);
    await expect(card(page, BASE_1_LISTING).locator('[data-from-best]')).toHaveText(
      'Weights worked out from your best lifts.',
    );
    await expect(page.locator(`[data-later="${BASE_2_LISTING}"]`)).toHaveText(
      'Strength Base 2: comes after Strength Base 1.',
    );
    expect(scene.calls).toContain('GET /api/client-profile/me');
    expect(scene.calls).toContain('GET /api/client-profile/me/coach');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`n9c5b-programs-max-${width}.png`),
      fullPage: true,
    });

    await open.click();
    await expect(page).toHaveURL(/\/training\/program$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Training' })).toBeVisible();
  });
}

test('on Max at 390px the page follows dark mode and stays on the screen at 200% text', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 390, 844, { coachedByTheHouse: true });

  const pass = page.locator('[data-pass]');
  await expect(pass.locator('[data-max-coach]')).toBeVisible();
  await expect(pass.locator('[data-running]')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await expect(pass.getByRole('link', { name: 'Open Training' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9c5b-programs-max-390-dark-200.png'),
    fullPage: true,
  });
});

test.describe('on Max waiting for a coach (N9d1b)', () => {
  // No coach for now: the coach's read answers 404, which the browser logs.
  test.use({
    allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/client-profile\/me\/coach/] },
  });

  test('at 390px the page says TB Gym will give them a new coach, and offers no Get Pro', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      coachedByTheHouse: true,
      waitingForCoach: true,
    });

    const pass = page.locator('[data-pass]');
    await expect(pass.locator('.pass-title')).toHaveText(
      'You’re on Max. TB Gym will give you a new coach, who picks your program.',
    );
    await expect(pass.locator('[data-max-waiting]')).toBeVisible();
    await expect(pass.getByRole('link', { name: 'Open Training' })).toHaveAttribute(
      'href',
      '/training/program',
    );
    await expect(page.getByText('your coach picks', { exact: false })).toHaveCount(0);
    await expect(pass.getByRole('link', { name: 'Get Pro' })).toHaveCount(0);
    await expect(page.locator('[data-start-program], [data-type-maxes]')).toHaveCount(0);
    expect(scene.calls).toContain('GET /api/client-profile/me/coach');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('t3b-programs-max-waiting-390.png'),
      fullPage: true,
    });
  });
});

test('on Max with a running Pro pass, the Pro card stays and Start is offered', async ({
  page,
}) => {
  await openPrograms(page, 390, 844, {
    coachedByTheHouse: true,
    programs: () => passRead(140),
  });

  await expect(page.locator('[data-pass] .pass-title')).toHaveText('Pro until Fri 11 Dec');
  await expect(page.locator('[data-max-coach]')).toHaveCount(0);
  await expect(
    card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }),
  ).toBeVisible();
});

test.describe('under a Pro+ pass', () => {
  // The server refuses a max it would not take (400), which the browser logs.
  test.use({ allowedConsoleErrors: { patterns: [/status of 400 .*\/api\/strength\/me\/maxes/] } });

  for (const [width, height] of SIZES) {
    test(`at ${width}px the trainee types their max in the start sheet, then starts block 1 and lands on Training`, async ({
      page,
    }) => {
      const scene = await openPrograms(page, width, height, {
        programs: (current) => passRead(current.squat),
        max: (body) =>
          body.value === 499
            ? {
                status: 400,
                body: {
                  errors: {
                    value: ['Enter a max above 0 and at most 500 kg, with two decimals at most.'],
                  },
                },
              }
            : { status: 200, body: typedMaxView({ value: body.value }) },
      });

      await expect(page.locator('[data-pass] .pass-title')).toHaveText('Pro until Fri 11 Dec');
      const first = card(page, BASE_1_LISTING);
      // A max missing still offers Start, with its last day (E25): the start sheet is where the max is typed.
      const start = first.getByRole('button', { name: 'Start Strength Base 1' });
      await expect(start).toBeVisible();
      await expect(first.locator('[data-start-by]')).toHaveText(
        'Start by Fri 27 Nov. It has to end before your plan does.',
      );
      await expect(first.locator('[data-refusal]')).toHaveCount(0);
      expect(scene.calls).toContain('GET /api/auth/csrf');
      forgetLoadCalls(scene);
      // Block 1 stands in block 2's way: one line, not a card with a refusal.
      await expect(page.locator(`[data-later="${BASE_2_LISTING}"]`)).toHaveText(
        'Strength Base 2: comes after Strength Base 1.',
      );
      await expect(card(page, POWER_LISTING).locator('[data-refusal]')).toHaveText(
        'This block runs 6 weeks, longer than your plan, so it can’t start under it.',
      );
      await expect(card(page, POWER_LISTING).locator('[data-start-program]')).toHaveCount(0);
      // Under Pro as on Free and on Max: one line, no list of maxes, no button to type them, and no price.
      await expect(first.locator('[data-from-best]')).toHaveText(
        'Weights worked out from your best lifts.',
      );
      await expect(page.locator('[data-max], [data-type-maxes], [data-price-line]')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`n9c4-programs-pass-${width}.png`),
        fullPage: true,
      });

      await start.click();
      const sheet = startSheet(page);
      await expect(sheet.locator('[data-days-line]')).toHaveText(
        'Its days if you start today: Sat and Tue',
      );
      await expect(sheet.locator('[data-days-sentence]')).toHaveText(
        'Choose which days you train, at least 2, and it follows them.',
      );
      await expect(sheet.getByRole('button', { name: 'Change your days' })).toBeVisible();
      await expect(sheet.locator('[data-last-start-line]')).toHaveText(
        'Start today, or any day until Fri 27 Nov: all 2 weeks then fit inside your Pro.',
      );
      await expect(sheet.getByRole('heading', { name: 'Your best lifts' })).toBeVisible();
      await expect(sheet.locator('[data-training-max-words]')).toHaveText(
        'Your training max is the heaviest weight you could lift once with good form on a normal day, not your best ever. The program takes a percentage of it: with 100 kg, a set at 80% is 80 kg. Not sure? Type a little less. You can change it until you start. After that it holds for the whole block.',
      );
      const box = sheet.getByLabel('Back squat', { exact: true });
      await expect(box).toHaveValue('');
      await expect(box).toHaveAttribute('inputmode', 'decimal');
      await expect(sheet.locator('.unit')).toHaveText(['kg']);
      await expect(sheet).toContainText('Not typed yet.');
      await expect(sheet).not.toContainText('One program at a time');
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({ path: test.info().outputPath(`cx20b1-start-sheet-${width}.png`) });

      // An empty box stops Start today, then a wrong one, before anything is sent.
      const sentence =
        'Enter a max above 0 and at most 500 kg (1,100 lb), with two decimals at most.';
      await sheet.getByRole('button', { name: 'Start today' }).click();
      await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText(sentence);
      await expect(sheet.locator('app-form-summary')).toContainText('Check the max marked above.');
      await expect(box).toBeFocused();
      await box.fill('501');
      await sheet.getByRole('button', { name: 'Start today' }).click();
      await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText(sentence);
      expect(scene.maxes).toEqual([]);
      await expectNoAxeViolations(page);
      await page.screenshot({
        path: test.info().outputPath(`cx20b1-start-sheet-wrong-${width}.png`),
      });

      // The server refuses 499: its words under the box, and nothing starts.
      await box.fill('499');
      await sheet.getByRole('button', { name: 'Start today' }).click();
      await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText(
        'Enter a max above 0 and at most 500 kg, with two decimals at most.',
      );
      expect(scene.starts).toEqual([]);
      await expect(sheet).toBeVisible();

      await box.fill('140');
      await sheet.getByRole('button', { name: 'Start today' }).click();
      await expect(page).toHaveURL(/\/training\/program$/);
      await expect(page.getByRole('heading', { level: 1, name: 'Training' })).toBeVisible();
      await expect(
        page.getByText('Strength Base 1 started. Its sessions are on Today and Training.'),
      ).toBeVisible();
      expect(scene.maxes).toEqual([
        {
          exerciseId: SQUAT_ID,
          value: 499,
          unit: 'Kilogram',
          idempotencyKey: expect.stringMatching(UUID),
        },
        {
          exerciseId: SQUAT_ID,
          value: 140,
          unit: 'Kilogram',
          idempotencyKey: expect.stringMatching(UUID),
        },
      ]);
      // One key a lift and a number: 140 is a new payload, so a new key.
      const [refusedKey, savedKey] = scene.maxes.map(
        (max) => (max as unknown as { idempotencyKey: string }).idempotencyKey,
      );
      expect(savedKey).not.toBe(refusedKey);
      expect(scene.starts).toEqual([
        { templateVersionId: houseProgram().templateVersionId, idempotencyKey: expect.any(String) },
      ]);
      expect((scene.starts[0] as { idempotencyKey: string }).idempotencyKey).toMatch(UUID);
      // Two max writes and the Start: three writes, each after a token of its own.
      expect(scene.calls.filter((call) => call.startsWith('POST '))).toHaveLength(3);
      expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
    });
  }
});

for (const [width, height] of SIZES) {
  test(`under Pro at ${width}px the starter stands under “Start here.” with its Start today in the hero’s accent (CX19b, CX11b1)`, async ({
    page,
  }) => {
    const scene = await openPrograms(page, width, height, {
      programs: () =>
        housePrograms({
          pass: proPass(),
          programs: [
            starterProgram({ canStart: true, refusal: null, lastStartDay: '2026-11-21' }),
            homeStarter({ canStart: true, refusal: null, lastStartDay: '2026-11-21' }),
            houseProgram({
              maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-14' })],
              canStart: true,
              refusal: null,
              lastStartDay: '2026-11-27',
            }),
          ],
        }),
    });

    await expect(page.locator('[data-start-here] h2')).toHaveText('Start here.');
    const hero = card(page, STARTER_LISTING);
    // Under a pass too the starter is followed free, from its own Start today (CX11b1).
    const start = hero.getByRole('button', { name: 'Start Full Body Starter today', exact: true });
    await expect(start).toHaveClass(/tb-button--accent/);
    await expect(hero.locator('[data-free]')).toHaveText('Free');
    await expect(
      card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }),
    ).toHaveClass(/tb-button--filled/);
    const contrast = await heroContrast(page);
    expect(contrast.words).toBeGreaterThanOrEqual(4.5);
    expect(contrast.start).toBeGreaterThanOrEqual(3);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx19b-start-here-pro-${width}.png`),
      fullPage: true,
    });

    // By keyboard: Start today follows the starter at once, with no question (nothing is paid or replaced),
    // after an antiforgery read of its own, and opens its first session, whose way back is the shelf.
    forgetLoadCalls(scene);
    await start.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`/training/house-sessions/${DAY_A}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
    expect(scene.follows).toEqual([
      {
        listingId: STARTER_LISTING,
        templateVersionId: starterProgram().templateVersionId,
        startsOn: HOUSE_TODAY,
        idempotencyKey: expect.stringMatching(UUID),
      },
    ]);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
    expect(scene.starts).toEqual([]);
    await page.locator('[data-back]').click();
    await expect(card(page, STARTER_LISTING).locator('[data-starter-line]')).toHaveText(
      '0 of 9 sessions done',
    );
  });
}

test('under Pro at 390px in dark the hero keeps its contrast and its Start today’s ring shows (CX19b)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 390, 844, {
    programs: () =>
      housePrograms({
        pass: proPass(),
        programs: [starterProgram({ canStart: true, refusal: null, lastStartDay: '2026-11-21' })],
      }),
  });

  const start = card(page, STARTER_LISTING).getByRole('button', {
    name: 'Start Full Body Starter today',
    exact: true,
  });
  await page.keyboard.press('Tab');
  await start.focus();
  const ring = await start.evaluate((element) => getComputedStyle(element).outlineColor);
  const ink = await start.evaluate((element) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--tb-on-brand)';
    element.parentElement!.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  expect(ring).toBe(ink);
  const contrast = await heroContrast(page);
  expect(contrast.words).toBeGreaterThanOrEqual(4.5);
  expect(contrast.start).toBeGreaterThanOrEqual(3);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx19b-start-here-pro-390-dark.png'),
    fullPage: true,
  });
});

test('with block 1 running, the page says when block 2 opens and how long block 1 holds the days', async ({
  page,
}) => {
  const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-14' });
  await openPrograms(page, 1440, 900, {
    programs: () =>
      housePrograms({
        pass: proPass(),
        running: runningBlock(),
        programs: [
          secondBlock({
            maxes: [typed],
            refusal: 'house_program_block_not_open',
            opensOn: '2026-11-28',
            lastStartDay: '2026-12-05',
          }),
          powerbuilding({
            maxes: [typed],
            refusal: 'mesocycle_overlap',
            opensOn: '2026-11-28',
            lastStartDay: null,
          }),
        ],
      }),
  });

  const pass = page.locator('[data-pass]');
  await expect(pass).toContainText('Strength Base 1 runs until Fri 27 Nov.');
  await expect(pass.getByRole('link', { name: 'Open Training' })).toHaveAttribute(
    'href',
    '/training/program',
  );
  await expect(card(page, BASE_2_LISTING).locator('[data-refusal]')).toHaveText(
    'Block 2 of Strength Base opens on Sat 28 Nov, once block 1 has ended.',
  );
  await expect(card(page, POWER_LISTING).locator('[data-refusal]')).toHaveText(
    '“Strength Base 1” runs until Fri 27 Nov. One program at a time.',
  );
  await expect(page.locator('[data-start-program]')).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test('with block 1 running and on the shelf, block 2 is one line with the day it opens', async ({
  page,
}) => {
  const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-14' });
  await openPrograms(page, 390, 844, {
    programs: () =>
      housePrograms({
        pass: proPass(),
        running: runningBlock(),
        programs: [
          houseProgram({
            maxes: [typed],
            refusal: 'mesocycle_overlap',
            opensOn: '2026-11-28',
            lastStartDay: '2026-11-27',
          }),
          secondBlock({
            maxes: [typed],
            refusal: 'house_program_block_not_open',
            opensOn: '2026-11-28',
            lastStartDay: '2026-12-05',
          }),
        ],
      }),
  });

  await expect(page.locator(`[data-later="${BASE_2_LISTING}"]`)).toHaveText(
    'Strength Base 2: comes after Strength Base 1. It opens on Sat 28 Nov.',
  );
  await expect(card(page, BASE_2_LISTING)).toHaveCount(0);
  await expect(card(page, BASE_1_LISTING).locator('[data-refusal]')).toHaveText(
    '“Strength Base 1” runs until Fri 27 Nov. One program at a time.',
  );
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
});

// The trainee fix plan's CX11b1: the start-here cards are the starter's, followed free on any plan.
test('on Free at 390px Start today right after sign-up follows the starter and opens Day A', async ({
  page,
}) => {
  const scene = await openPrograms(page, 390, 844);
  forgetLoadCalls(scene);

  await card(page, STARTER_LISTING)
    .getByRole('button', { name: 'Start Full Body Starter today', exact: true })
    .click();

  await expect(page).toHaveURL(`/training/house-sessions/${DAY_A}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Day A' })).toBeVisible();
  await expect(page.locator('[data-kicker]')).toHaveText('Full Body Starter · Week 1');
  await expect(page.locator('[data-back]')).toHaveText('Programs');
  expect(scene.follows).toHaveLength(1);
  expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
});

for (const [width, height] of SIZES) {
  test(`at ${width}px a followed starter’s card counts the sessions done, opens the next and stops (CX11b1)`, async ({
    page,
  }) => {
    const scene = await openPrograms(page, width, height, { starter: followedStarter(2) });

    const starter = card(page, STARTER_LISTING);
    await expect(starter.locator('[data-starter="following"]')).toBeVisible();
    await expect(starter.locator('[data-starter-line]')).toHaveText('2 of 9 sessions done');
    await expect(starter.locator('[data-free], [data-price-line]')).toHaveCount(0);
    const open = starter.getByRole('link', { name: 'Open Day C', exact: true });
    await expect(open).toHaveClass(/tb-button--accent/);
    await expect(open).toHaveAttribute('href', `/training/house-sessions/${DAY_C}`);
    const stop = starter.getByRole('button', { name: 'Stop Full Body Starter', exact: true });
    await expect(stop).toHaveText('Stop Full Body Starter');
    const contrast = await heroContrast(page);
    expect(contrast.words).toBeGreaterThanOrEqual(4.5);
    expect(contrast.start).toBeGreaterThanOrEqual(3);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath(`cx11b1-starter-following-${width}.png`),
      fullPage: true,
    });

    // Stop asks first, then stops the follow at the version read, after an antiforgery read of its own.
    forgetLoadCalls(scene);
    await stop.click();
    const question = page.getByRole('dialog', { name: 'Stop Full Body Starter?' });
    await expect(question).toContainText('Your workouts from it stay in your history.');
    await question.getByRole('button', { name: 'Keep going' }).click();
    await expect(question).toHaveCount(0);
    expect(scene.stops).toEqual([]);
    await stop.click();
    await page
      .getByRole('dialog', { name: 'Stop Full Body Starter?' })
      .getByRole('button', { name: 'Stop program' })
      .click();
    await expect(page.getByText('Full Body Starter stopped.')).toBeVisible();
    await expect(
      starter.getByRole('button', { name: 'Start Full Body Starter today', exact: true }),
    ).toBeVisible();
    expect(scene.stops).toEqual([{ version: 4 }]);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  });
}

test('at 390px the starter’s card carries on the session running, and says the starter finished with Run it again', async ({
  page,
}) => {
  await openPrograms(page, 390, 844, { starter: followedStarter(1, { running: true }) });
  const starter = card(page, STARTER_LISTING);
  const carryOn = starter.getByRole('link', { name: 'Carry on', exact: true });
  await expect(carryOn).toHaveAttribute('href', `/training/today?sessionId=${RUNNING_WORKOUT_ID}`);
  await expect(starter.locator('[data-open-session]')).toHaveCount(0);
  await expect(starter.locator('[data-starter-line]')).toHaveText('1 of 9 sessions done');
  await expectNoAxeViolations(page);

  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await openPrograms(page, 390, 844, { starter: finishedStarter() });
  const finished = card(page, STARTER_LISTING);
  await expect(finished.locator('[data-starter-line]')).toHaveText(
    'All 9 sessions done on Fri 13 Nov.',
  );
  await expect(
    finished.getByRole('button', { name: 'Run it again, a little heavier', exact: true }),
  ).toHaveClass(/tb-button--accent/);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx11b1-starter-finished-390.png'),
    fullPage: true,
  });
});

test('at 390px the other starter’s card names the one followed, with nothing to press', async ({
  page,
}) => {
  await openPrograms(page, 390, 844, { programs: BOTH_STARTERS, starter: followingHomeStarter() });

  const gym = card(page, STARTER_LISTING);
  await expect(gym.locator('[data-starter="elsewhere"]')).toHaveText('You follow Home Starter.');
  await expect(gym.locator('.tb-button')).toHaveCount(0);
  await expect(card(page, HOME_STARTER_LISTING).locator('[data-starter-line]')).toHaveText(
    '2 of 9 sessions done',
  );
  await expectNoAxeViolations(page);
});

test('at 360px with 200% text in dark, a followed starter’s card wraps and keeps its contrast (CX11b1)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 360, 780, { starter: followedStarter(2) });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  const starter = card(page, STARTER_LISTING);
  await expect(starter.getByRole('link', { name: 'Open Day C', exact: true })).toBeVisible();
  // Keyboard: Open, then Stop, each with its ring.
  await starter.getByRole('link', { name: 'Open Day C', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(
    starter.getByRole('button', { name: 'Stop Full Body Starter', exact: true }),
  ).toBeFocused();
  const contrast = await heroContrast(page);
  expect(contrast.words).toBeGreaterThanOrEqual(4.5);
  expect(contrast.start).toBeGreaterThanOrEqual(3);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx11b1-starter-following-360-dark-200.png'),
    fullPage: true,
  });
});

/** The first run as the shelf reads it (CX13c2): Tuesday and Thursday kept, so a follow starts on Tuesday 17 Nov. */
const DAYS_KEPT: Partial<FirstRunView> = {
  today: HOUSE_TODAY,
  startsOn: '2026-11-17',
  answers: {
    experience: 'UnderAYear',
    place: null,
    days: ['Tuesday', 'Thursday'],
    daysPerWeek: 2,
    daysPerWeekNotSure: false,
    goal: 'BuildMuscle',
  },
};

test('at 390px the starter’s card starts on the first day kept, and “I want one” says its thanks (CX13c2)', async ({
  page,
}) => {
  const scene = await openPrograms(page, 390, 844, { firstRun: DAYS_KEPT });
  forgetLoadCalls(scene);

  const starter = card(page, STARTER_LISTING);
  const follow = starter.getByRole('button', {
    name: 'Start Full Body Starter on Tuesday',
    exact: true,
  });
  // "Start on Tuesday" to the eye; the program's name is there for a screen reader.
  await expect(follow).toHaveText('Start Full Body Starter on Tuesday');
  const ask = page.locator('[data-start-here] [data-home-ask]');
  await expect(ask).toHaveText('No home program yet. I want one');
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx13c2-shelf-start-on-390.png'),
    fullPage: true,
  });

  // By keyboard: the ask, then the follow.
  await ask.getByRole('button', { name: 'I want one' }).focus();
  await page.keyboard.press('Enter');
  await expect(ask).toHaveText('No home program yet. Thanks. TB Gym has noted it.');
  await expect(page.locator('[data-home-ask-thanks]')).toBeFocused();
  expect(scene.homeAsks).toBe(1);

  await follow.focus();
  await page.keyboard.press('Enter');
  await expect(starter.locator('[data-starter]')).toHaveAttribute('data-starter', 'following');
  await expect(page).toHaveURL('/training/house-programs');
  await expect(page.getByText('Full Body Starter starts on Tuesday.')).toBeVisible();
  expect(scene.follows).toEqual([
    expect.objectContaining({ listingId: STARTER_LISTING, startsOn: '2026-11-17' }),
  ]);
  expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  await page.screenshot({
    path: test.info().outputPath('cx13c2-shelf-followed-390.png'),
    fullPage: true,
  });
});

test('at 360px with 200% text in dark, “Start on Tuesday” and “I want one” wrap and keep their contrast (CX13c2)', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 360, 780, { firstRun: DAYS_KEPT });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  await expect(
    card(page, STARTER_LISTING).getByRole('button', {
      name: 'Start Full Body Starter on Tuesday',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('[data-home-ask]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('cx13c2-shelf-360-dark-200.png'),
    fullPage: true,
  });
});

test('with a home program to start here, the shelf asks nothing, and no days kept keeps Start today (CX13c2)', async ({
  page,
}) => {
  await openPrograms(page, 390, 844, {
    programs: () => housePrograms({ programs: [starterProgram(), homeStarter(), houseProgram()] }),
    firstRun: { askPlace: true },
  });

  await expect(page.locator('[data-start-here] [data-starts-here]')).toHaveCount(2);
  await expect(page.locator('[data-home-ask]')).toHaveCount(0);
  await expect(
    card(page, STARTER_LISTING).getByRole('button', {
      name: 'Start Full Body Starter today',
      exact: true,
    }),
  ).toBeVisible();
});

test.describe('a Start the server refuses', () => {
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 409 .*\/api\/training\/me\/house-programs\/.*\/start/],
    },
  });

  test('as changed reads the list again and says so, with focus on the sentence', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: (current) =>
        current.starts.length === 0
          ? passRead(140)
          : housePrograms({
              pass: proPass(),
              programs: [
                houseProgram({
                  templateVersionId: '00000000-0000-4000-8000-00000000f1ff',
                  maxes: [programMax({ value: 140, from: 'Typed', on: '2026-11-14' })],
                  canStart: true,
                  refusal: null,
                  lastStartDay: '2026-11-27',
                }),
              ],
            }),
      start: () => ({
        status: 409,
        body: {
          code: 'house_program_changed',
          message: 'TB Gym changed this program since you read it. Read it again, then start it.',
        },
      }),
    });

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    await startSheet(page).getByRole('button', { name: 'Start today' }).click();

    const notice = page.locator('[data-notice]');
    await expect(notice).toHaveText(
      'TB Gym changed this program since you read it. Read it again, then start it.',
    );
    await expect(notice).toBeFocused();
    await expect(page.locator('[data-program]')).toHaveCount(1);
    await expect(page).toHaveURL(/\/training\/house-programs$/);
    expect(scene.reads).toBe(2);
    await expectNoAxeViolations(page);
  });

  test('as overlapping, after another tab started a program, reads the list again and each card says its own', async ({
    page,
  }) => {
    const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-14' });
    const scene = await openPrograms(page, 390, 844, {
      programs: (current) =>
        current.starts.length === 0
          ? passRead(140)
          : housePrograms({
              pass: proPass(),
              running: runningBlock({ name: 'Powerbuilding 6', endDateExclusive: '2026-12-26' }),
              programs: [
                houseProgram({
                  maxes: [typed],
                  refusal: 'mesocycle_overlap',
                  opensOn: '2026-12-26',
                  lastStartDay: '2026-11-27',
                }),
              ],
            }),
      start: () => ({
        status: 409,
        body: {
          code: 'mesocycle_overlap',
          message: '"Powerbuilding 6" runs until Fri 25 Dec. One program at a time.',
        },
      }),
    });
    const first = card(page, BASE_1_LISTING);
    await expect(first.getByRole('button', { name: 'Start Strength Base 1' })).toBeVisible();
    forgetLoadCalls(scene);

    await first.getByRole('button', { name: 'Start Strength Base 1' }).click();
    await startSheet(page).getByRole('button', { name: 'Start today' }).click();

    const notice = page.locator('[data-notice]');
    await expect(notice).toHaveText(
      'Your programs changed since you read them. Here they are again.',
    );
    await expect(notice).toBeFocused();
    await expect(first.locator('[data-refusal]')).toHaveText(
      '“Powerbuilding 6” runs until Fri 25 Dec. One program at a time.',
    );
    await expect(page.locator('[data-pass]')).toContainText(
      'Powerbuilding 6 runs until Fri 25 Dec.',
    );
    await expect(page.locator('[data-start-program], [data-start-problem]')).toHaveCount(0);
    await expect(page.getByText(/plan has ended/)).toHaveCount(0);
    expect(scene.reads).toBe(2);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
    await expectNoAxeViolations(page);
  });
});

test.describe('outside TB Gym’s own space', () => {
  // The programs read answers 404 there (TRN-034), which the browser logs.
  test.use({
    allowedConsoleErrors: { patterns: [/status of 404 .*\/api\/training\/me\/house-programs/] },
  });

  test('a coach’s client reads that the programs aren’t open there, with the way back to Training', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      membership: ATLAS_CLIENT,
      selfDirected: false,
      gone: true,
    });

    const gone = page.locator('[data-programs-gone]');
    await expect(gone.getByRole('heading', { name: 'Programs aren’t open here' })).toBeVisible();
    await expect(gone).toContainText(
      'TB Gym’s programs are for people who train with TB Gym on their own.',
    );
    await expect(gone.getByRole('link', { name: 'Back to Training' })).toHaveAttribute(
      'href',
      '/training/program',
    );
    await expect(page.locator('[data-program], [data-pass]')).toHaveCount(0);
    expect(scene.calls).not.toContain('GET /api/house-plans/me');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
  });
});

test('at 390px the page and its sheet follow dark mode and stay on the screen at 200% text', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openPrograms(page, 390, 844, { programs: () => passRead(null) });
  const first = card(page, BASE_1_LISTING);
  const surface = await first.evaluate((element) => getComputedStyle(element).backgroundColor);
  const [red, green, blue] = (surface.match(/\d+(\.\d+)?/g) ?? []).map(Number);
  expect(
    (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255,
    'a card is drawn dark',
  ).toBeLessThan(0.2);
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9c4-programs-390-dark.png'),
    fullPage: true,
  });

  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({
    path: test.info().outputPath('n9c4-programs-390-dark-200.png'),
    fullPage: true,
  });

  await first.getByRole('button', { name: 'Start Strength Base 1' }).click();
  const sheet = startSheet(page);
  await expect(sheet.getByLabel('Back squat', { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoAxeViolations(page);
  await page.screenshot({ path: test.info().outputPath('cx20b1-start-sheet-390-dark-200.png') });
});

test.describe('the health self-check before a program starts (CX15)', () => {
  /** Fifty on the house's day, and new to hard training (T4b's first-run answer). */
  const newAt50 = {
    birthDate: `${Number(HOUSE_TODAY.slice(0, 4)) - 50}${HOUSE_TODAY.slice(4)}`,
    trainingBackground: 'New to it',
  };
  const OVER_45 =
    'You’re over 45 and new to hard training. A check with a doctor or a qualified exercise professional is wise before this program.';

  /** Under Pro with the max typed: the start sheet, then Start today, which opens the self-check. */
  async function startBlockOne(page: Page): Promise<void> {
    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    await startSheet(page).getByRole('button', { name: 'Start today' }).click();
    await expect(healthSheet(page)).toBeVisible();
  }

  test('at 390px a trainee of 50 new to hard training reads the over-45 line, answers three No, and block 1 starts', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: () => passRead(140),
      profile: newAt50,
      asksHealthCheck: true,
    });
    forgetLoadCalls(scene);

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    const question = startSheet(page);
    // The over-45 line stands in the start sheet, above its buttons (CX20b1).
    await expect(question.locator('[data-over-45]')).toHaveText(OVER_45);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx15-question-over-45-390.png') });
    await question.getByRole('button', { name: 'Start today' }).click();

    const sheet = healthSheet(page);
    await expect(sheet).toContainText('Three questions. Only the date stays on this phone.');
    await expect(sheet.locator('legend')).toHaveText([
      'Has a doctor told you to exercise only with medical supervision, or to be careful because of your heart, blood pressure, diabetes or kidneys?',
      'Do you get chest pain, dizziness, fainting or unusual breathlessness when you’re active?',
      'Are you pregnant, or recovering from an illness, injury or operation?',
    ]);
    await expect(sheet).not.toContainText('PAR-Q');
    expect(scene.starts).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx15-sheet-390.png') });

    // Continue with nothing answered says so under the first question, and puts focus there.
    await sheet.getByRole('button', { name: 'Continue' }).click();
    await expect(sheet.locator('.missing')).toHaveText('Answer all three questions first.');
    await expect(
      sheet.locator('fieldset').first().getByRole('radio', { name: 'Yes' }),
    ).toBeFocused();
    expect(scene.starts).toEqual([]);

    await answerHealthCheck(page);
    await expect(page).toHaveURL(/\/training\/program$/);
    expect(scene.starts).toHaveLength(1);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
    // Only the date stays on this phone: no answer, under the account's own name.
    const kept = await keptOnThisPhone(page);
    expect(Object.entries(kept).filter(([key]) => key.includes('health'))).toEqual([
      [healthCheckKey(TRAINEE.id), HOUSE_TODAY],
    ]);
    expect(JSON.stringify(kept)).not.toMatch(/chest|doctor|pregnan|supervision|"(yes|no)"/i);
  });

  test('at 390px by keyboard, Yes to chest pain stops the start: only “My doctor has cleared me” goes on, and Escape starts nothing', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: () => passRead(140),
      asksHealthCheck: true,
    });
    await startBlockOne(page);
    const sheet = healthSheet(page);
    const groups = sheet.locator('fieldset');

    await groups.nth(0).getByRole('radio', { name: 'Yes' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(groups.nth(0).getByRole('radio', { name: 'No' })).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(groups.nth(1).getByRole('radio', { name: 'Yes' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(groups.nth(1).getByRole('radio', { name: 'Yes' })).toBeChecked();
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowRight');
    await expect(groups.nth(2).getByRole('radio', { name: 'No' })).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(sheet.getByRole('button', { name: 'Continue' })).toBeFocused();
    await page.keyboard.press('Enter');

    const state = sheet.locator('.state');
    await expect(state).toHaveText(
      'Please don’t start yet. Chest pain, dizziness or fainting when you’re active needs a doctor’s check before any exercise, even an easy one. When your doctor says you can train, tap My doctor has cleared me. Your week will be here.',
    );
    await expect(state).toBeFocused();
    await expect(sheet.getByRole('button', { name: 'My doctor has cleared me' })).toBeVisible();
    await expect(
      sheet.getByRole('button', { name: /^(Continue|My doctor said yes)$/ }),
    ).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx15-sheet-stop-390.png') });

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(scene.starts).toEqual([]);
    expect(
      Object.keys(await keptOnThisPhone(page)).filter((key) => key.includes('health')),
    ).toEqual([]);
    await expect(
      card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }),
    ).toBeEnabled();
  });

  test('at 360px with 200% text in dark, the sheet and its doctor’s line wrap inside the screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPrograms(page, 360, 780, { programs: () => passRead(140), asksHealthCheck: true });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await startBlockOne(page);
    const sheet = healthSheet(page);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx15-sheet-360-dark-200.png') });

    for (const [index, answer] of (['Yes', 'No', 'No'] as const).entries()) {
      await sheet.locator('fieldset').nth(index).getByRole('radio', { name: answer }).check();
    }
    await sheet.getByRole('button', { name: 'Continue' }).click();
    await expect(sheet.locator('.state')).toHaveText(
      'Check with your doctor before you start. If they say yes, start at an easy pace and build up slowly.',
    );
    await expect(sheet.getByRole('button', { name: 'My doctor said yes' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx15-sheet-check-360-dark-200.png') });
  });

  test('a trainee Max coaches is asked nothing before a start', async ({ page }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: () => passRead(140),
      coachedByTheHouse: true,
      asksHealthCheck: true,
    });
    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    await expect(startSheet(page).locator('[data-over-45]')).toHaveCount(0);
    await startSheet(page).getByRole('button', { name: 'Start today' }).click();
    await expect(page).toHaveURL(/\/training\/program$/);
    expect(scene.starts).toHaveLength(1);
    await expect(healthSheet(page)).toHaveCount(0);
  });
});

test.describe('the start sheet (CX20b1)', () => {
  // A Start the server refuses (409) is logged by the browser.
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 409 .*\/api\/training\/me\/house-programs\/.*\/start/],
    },
  });

  /** Under Pro with the max typed; once the trainee chose their days, week 1 falls on them (CX20a6). */
  const daysRead = (current: Scene): HouseProgramsView => {
    const read = passRead(140);
    if (current.answers.length === 0) return read;
    return {
      ...read,
      programs: read.programs.map((program, index) =>
        index === 0
          ? {
              ...program,
              firstWeekDays: ['2026-11-19', '2026-11-21', '2026-11-26'],
              followsOwnDays: true,
            }
          : program,
      ),
    };
  };
  /** A count of days and no weekdays: only weekdays place a program, so the sheet offers to choose them. */
  const countOnly = {
    answers: {
      experience: 'UnderAYear',
      place: null,
      days: [],
      daysPerWeek: 2,
      daysPerWeekNotSure: false,
      goal: 'BuildMuscle',
    },
    version: 3,
  } satisfies Options['profile'];

  /** Tabs forward until `target` has focus, as a keyboard reaches it; fails past `most` presses. */
  async function tabTo(page: Page, target: ReturnType<Page['locator']>, most = 20): Promise<void> {
    for (let press = 0; press < most; press++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(target).toBeFocused();
  }

  test('at 390px by keyboard, the days question opens over the sheet, saves Thu and Sat, and the line follows with the typed number kept', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, { programs: daysRead, profile: countOnly });
    forgetLoadCalls(scene);

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    const sheet = startSheet(page);
    const box = sheet.getByLabel('Back squat', { exact: true });
    await box.fill('145');
    const change = sheet.getByRole('button', { name: 'Change your days' });
    await tabTo(page, change);
    await page.keyboard.press('Enter');

    const question = page.getByRole('dialog', { name: 'Which days suit you?' });
    await expect(question).toBeVisible();
    await expect(sheet).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b1-days-question-390.png') });

    // The bar is one tab stop (Monday first, the house's week with no first run read); the arrows move along it.
    await tabTo(page, question.locator('button.letter[data-day="Monday"]'));
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
    await expect(question.locator('button.letter[data-day="Thursday"]')).toBeFocused();
    await page.keyboard.press('Space');
    for (let step = 0; step < 2; step++) await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect(question.locator('button.letter[aria-pressed="true"]')).toHaveCount(2);
    await tabTo(page, question.getByRole('button', { name: 'Save' }));
    await page.keyboard.press('Enter');

    await expect(question).toHaveCount(0);
    await expect(change).toBeFocused();
    await expect(page.getByText('Your answer was saved.')).toBeVisible();
    await expect(sheet.locator('[data-days-line]')).toHaveText('Your days: Thu and Sat');
    await expect(sheet.locator('[data-days-sentence]')).toHaveCount(0);
    await expect(box).toHaveValue('145');
    expect(scene.answers).toEqual([
      expect.objectContaining({ days: ['Thursday', 'Saturday'], version: 3 }),
    ]);
    expect(scene.reads).toBe(2);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b1-days-followed-390.png') });

    await tabTo(page, sheet.getByRole('button', { name: 'Start today' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/training\/program$/);
    expect(scene.maxes).toEqual([
      {
        exerciseId: SQUAT_ID,
        value: 145,
        unit: 'Kilogram',
        idempotencyKey: expect.stringMatching(UUID),
      },
    ]);
    expect(scene.starts).toHaveLength(1);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  });

  test('at 390px by keyboard from the card: Change, the box, its calculator, Not now and Start today; Escape asks once a number is typed; Enter starts', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: (current) => passRead(current.squat),
    });

    const start = card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' });
    await tabTo(page, start, 60);
    await page.keyboard.press('Enter');
    const sheet = startSheet(page);
    await expect(sheet).toBeVisible();

    const met: string[] = [];
    for (let press = 0; press < 6; press++) {
      await page.keyboard.press('Tab');
      met.push(
        await page.evaluate(() => {
          const focused = document.activeElement as HTMLInputElement | null;
          if (!focused) return '';
          const label = focused.labels?.[0]?.textContent ?? focused.textContent ?? '';
          return (focused.getAttribute('aria-label') ?? label).replace(/\s+/g, ' ').trim();
        }),
      );
    }
    // The kit's order: the header's Close, then the sheet's own, its footer's Not now before Start today.
    expect(met).toEqual([
      'Close',
      'Change your days',
      'Back squat',
      'Work it out from a recent set, Back squat',
      'Not now',
      'Start today',
    ]);

    const box = sheet.getByLabel('Back squat', { exact: true });
    await box.focus();
    await page.keyboard.type('140');
    await page.keyboard.press('Escape');
    const leave = page.getByRole('dialog', { name: 'Discard what you typed?' });
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toHaveCount(0);
    await expect(box).toHaveValue('140');
    await page.screenshot({ path: test.info().outputPath('cx20b1-start-sheet-keyboard-390.png') });

    await box.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/training\/program$/);
    expect(scene.maxes).toHaveLength(1);
    expect(scene.starts).toHaveLength(1);
  });

  test('at 360px with 200% text in dark, the sheet and the days question over it wrap inside the screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPrograms(page, 360, 780, { programs: () => passRead(null), profile: countOnly });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    const sheet = startSheet(page);
    await expect(sheet.getByLabel('Back squat', { exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b1-start-sheet-360-dark-200.png') });
    await sheet.getByRole('button', { name: 'Start today' }).scrollIntoViewIfNeeded();
    await page.screenshot({
      path: test.info().outputPath('cx20b1-start-sheet-360-dark-200-foot.png'),
    });

    await sheet.getByRole('button', { name: 'Change your days' }).click();
    const question = page.getByRole('dialog', { name: 'Which days suit you?' });
    await expect(question.locator('button.letter')).toHaveCount(7);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b1-days-question-360-dark-200.png'),
    });
  });

  test('at 390px a refused Start says the server’s words under the card once the sheet closed', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: () => passRead(140),
      start: () => ({
        status: 409,
        body: { code: 'house_program_unit', message: 'The server’s words.' },
      }),
    });

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    await startSheet(page).getByRole('button', { name: 'Start today' }).click();
    await expect(card(page, BASE_1_LISTING).locator('[data-start-problem]')).toHaveText(
      'This program mixes kg and lb, so it can’t be started until TB Gym puts it in one unit.',
    );
    await expect(startSheet(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/training\/house-programs$/);
    expect(scene.starts).toHaveLength(1);
    await expectNoAxeViolations(page);
  });
});

test.describe('the calculator in the start sheet (CX20b2)', () => {
  // The server refuses a set above what a trainee may hold (400) and a "Use" with no Pro plan (409), which the browser logs.
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of (400|409) .*\/api\/strength\/me\/maxes\/from-set/],
    },
  });

  /** Tabs forward until `target` has focus, as a keyboard reaches it; fails past `most` presses. */
  async function tabTo(page: Page, target: ReturnType<Page['locator']>, most = 20): Promise<void> {
    for (let press = 0; press < most; press++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(target).toBeFocused();
  }

  test('at 390px by keyboard, Back squat is worked out from 100 kg × 5, “Use 105 kg” fills the box once, and Start today sends it no more', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, {
      programs: (current) => passRead(current.squat),
    });
    forgetLoadCalls(scene);

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    const sheet = startSheet(page);
    const workOut = sheet.getByRole('button', {
      name: 'Work it out from a recent set, Back squat',
    });
    await expect(workOut).toHaveAttribute('aria-expanded', 'false');
    await tabTo(page, workOut);
    await page.keyboard.press('Enter');

    const panel = sheet.getByRole('group', { name: 'Work it out from a recent set, Back squat' });
    await expect(workOut).toHaveAttribute('aria-expanded', 'true');
    await expect(panel.getByLabel('Weight')).toBeFocused();
    await expect(panel).toContainText('A set of 1 to 10 reps.');
    await page.keyboard.type('100');
    await page.keyboard.press('Tab');
    await expect(panel.getByLabel('Reps')).toBeFocused();
    await page.keyboard.type('5');
    const result = panel.locator('[data-from-set-result]');
    await expect(result).toHaveText('Estimated max 116.67 kg. Training max at 90%: 105 kg.');
    await expect(result).toHaveAttribute('aria-live', 'polite');
    expect(scene.previews.at(-1)).toEqual({ load: 100, repetitions: 5, unit: 'Kilogram' });
    expect(scene.fromSets).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b2-calculator-390.png') });

    await page.keyboard.press('Tab');
    await expect(panel.getByRole('button', { name: 'Use 105 kg' })).toBeFocused();
    await page.keyboard.press('Enter');

    const box = sheet.getByLabel('Back squat', { exact: true });
    await expect(box).toHaveValue('105');
    await expect(panel).toHaveCount(0);
    await expect(workOut).toBeFocused();
    await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText(
      'Worked out today from 100 kg × 5.',
    );
    expect(scene.fromSets).toEqual([
      {
        exerciseId: SQUAT_ID,
        load: 100,
        repetitions: 5,
        unit: 'Kilogram',
        idempotencyKey: expect.stringMatching(UUID),
      },
    ]);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b2-used-390.png') });

    await tabTo(page, sheet.getByRole('button', { name: 'Start today' }));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/training\/program$/);
    // Already saved: "Start today" sends no max, and the start goes on as built.
    expect(scene.maxes).toEqual([]);
    expect(scene.starts).toHaveLength(1);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  });

  test('at 360px with 200% text in dark, the calculator’s fields stack and its sentence wraps inside the screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPrograms(page, 360, 780, { programs: () => passRead(null) });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    const sheet = startSheet(page);
    await sheet.getByRole('button', { name: 'Work it out from a recent set, Back squat' }).click();
    const panel = sheet.getByRole('group', { name: 'Work it out from a recent set, Back squat' });
    await panel.getByLabel('Weight').fill('102.5');
    await panel.getByLabel('Reps').fill('5');
    await expect(panel.locator('[data-from-set-result]')).toHaveText(
      'Estimated max 119.58 kg. Training max at 90%: 107.625 kg.',
    );
    const use = panel.getByRole('button', { name: 'Use 107.625 kg' });
    await expect(use).toBeVisible();

    const weight = await panel.getByLabel('Weight').boundingBox();
    const reps = await panel.getByLabel('Reps').boundingBox();
    expect(reps!.y).toBeGreaterThan(weight!.y + weight!.height - 1);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('cx20b2-calculator-360-dark-200.png') });

    await use.click();
    await expect(sheet.getByLabel('Back squat', { exact: true })).toHaveValue('107.625');
    await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText(
      'Worked out today from 102.5 kg × 5.',
    );
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: test.info().outputPath('cx20b2-used-360-dark-200.png') });
  });

  test('at 390px in dark, eleven reps and a set above the limit are refused in place, a refused Use is said in the summary, and Escape closes the panel before the sheet', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const scene = await openPrograms(page, 390, 844, {
      programs: () => passRead(null),
      fromSet: () => ({
        status: 409,
        body: {
          code: 'house_program_needs_pass',
          message: 'Typing your max is for a program, which needs Pro.',
        },
      }),
    });

    await card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }).click();
    const sheet = startSheet(page);
    const workOut = sheet.getByRole('button', {
      name: 'Work it out from a recent set, Back squat',
    });
    await workOut.click();
    const panel = sheet.getByRole('group', { name: 'Work it out from a recent set, Back squat' });

    await panel.getByLabel('Weight').fill('100');
    await panel.getByLabel('Reps').fill('11');
    await expect(panel).toContainText('Enter 1 to 10 reps.');
    await expect(panel.getByLabel('Reps')).toHaveAttribute('aria-invalid', 'true');
    await page.waitForTimeout(400);
    expect(scene.previews).toEqual([]);

    // 480 kg × 6 works out to a training max of 518.4 kg: the server's sentence under Weight, and no Use.
    await panel.getByLabel('Weight').fill('480');
    await panel.getByLabel('Reps').fill('6');
    await expect(panel).toContainText(
      'That set works out to a training max above 500 kg. Enter a lighter set.',
    );
    await expect(panel.getByLabel('Weight')).toHaveAttribute('aria-invalid', 'true');
    await expect(panel.getByRole('button', { name: /^Use / })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b2-ceiling-390-dark.png') });

    await panel.getByLabel('Weight').fill('100');
    await panel.getByLabel('Reps').fill('5');
    await panel.getByRole('button', { name: 'Use 105 kg' }).click();
    const summary = sheet.locator('app-form-summary');
    await expect(summary).toHaveText('Typing your max is for a program, which needs Pro.');
    await expect(summary).toBeFocused();
    await expect(sheet.getByLabel('Back squat', { exact: true })).toHaveValue('');
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx20b2-refused-use-390-dark.png') });

    // Escape: the panel first, focus back on its button, the sheet still open; then the sheet.
    await panel.getByLabel('Reps').focus();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(workOut).toBeFocused();
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
});

// ---------- the trainee fix plan's CX20b4: the day to start by, Stop, and a workout left open ----------

/**
 * No two lines of words cross (CX06a's check, read for the shelf and an open dialog): each paragraph, heading, link and
 * button against every other one of the same layer (the page, or a dialog over it) that is not inside it. A line in a
 * dialog's body that scrolls counts only where the body shows it, since the footer stands over the rest.
 */
async function expectNoOverlappingWords(page: Page): Promise<void> {
  const crossings = await page.evaluate(() => {
    const layers = [
      document.querySelector('app-house-programs'),
      ...document.querySelectorAll('[role="dialog"]'),
    ].filter((layer): layer is Element => layer !== null);
    const found: string[] = [];
    for (const layer of layers) {
      const boxes = [...layer.querySelectorAll<HTMLElement>('h1, h2, h3, p, a, button')]
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => {
          const box = element.getBoundingClientRect();
          const body = element.closest('.tb-modal__body')?.getBoundingClientRect();
          return {
            element,
            box: body
              ? {
                  left: Math.max(box.left, body.left),
                  right: Math.min(box.right, body.right),
                  top: Math.max(box.top, body.top),
                  bottom: Math.min(box.bottom, body.bottom),
                }
              : box,
          };
        });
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
    }
    return found;
  });
  expect(crossings).toEqual([]);
}

test.describe('Stop and the day to start by (CX20b4)', () => {
  const typed = programMax({ value: 140, from: 'Typed', on: '2026-11-14' });
  /** Strength Base 1 started from the list and running under the pass, until it is stopped; then nothing runs. */
  const runningRead = (scene: Scene): HouseProgramsView =>
    housePrograms({
      pass: proPass(),
      running: scene.programStopped
        ? null
        : runningBlock({ listingId: BASE_1_LISTING, version: 5 }),
      programs: [
        houseProgram({
          maxes: [typed],
          ...(scene.programStopped
            ? { canStart: true, refusal: null, opensOn: null }
            : { refusal: 'mesocycle_overlap', opensOn: '2026-11-28' }),
          lastStartDay: '2026-11-27',
        }),
        secondBlock({
          maxes: [typed],
          refusal: 'house_program_block_not_open',
          opensOn: scene.programStopped ? null : '2026-11-28',
          lastStartDay: '2026-12-05',
        }),
        powerbuilding({
          maxes: [
            typed,
            programMax({ exerciseId: 'bench', exerciseName: 'Bench press', value: 100 }),
          ],
          ...(scene.programStopped
            ? { canStart: true, refusal: null, opensOn: null }
            : { refusal: 'mesocycle_overlap', opensOn: '2026-11-28' }),
          lastStartDay: '2026-11-20',
        }),
      ],
    });

  async function stopByKeyboard(page: Page, scene: Scene, shot: string) {
    const pass = page.locator('[data-pass]');
    await expect(pass.locator('[data-running]')).toHaveText(
      'Strength Base 1 runs until Fri 27 Nov.',
    );
    // The other cards keep their words and say the day to start by; the program running's card says none.
    await expect(card(page, POWER_LISTING).locator('[data-start-by]')).toHaveText(
      'Start by Fri 20 Nov. It has to end before your plan does.',
    );
    await expect(card(page, BASE_1_LISTING).locator('[data-start-by]')).toHaveCount(0);
    await pass.getByRole('link', { name: 'Open Training' }).focus();
    await page.keyboard.press('Tab');
    const stop = pass.getByRole('button', { name: 'Stop this program, Strength Base 1' });
    await expect(stop).toBeFocused();
    forgetLoadCalls(scene);
    await page.keyboard.press('Enter');

    const asked = page.getByRole('dialog', { name: 'Stop Strength Base 1?' });
    await expect(asked).toBeVisible();
    // Its title's words whole, at 200% text on a phone too (CX47c1).
    await expectWordsWhole(asked.getByRole('heading', { name: 'Stop Strength Base 1?' }));
    await expect(asked.locator('app-confirm .message')).toHaveText([
      'Its sessions close today and can’t be reopened. Everything you logged stays in your history. You can start another program straight away, or this one again from week 1.',
      'Your plan still ends on Fri 11 Dec. Block 2 of Strength Base opens only after block 1 has run to its last day.',
    ]);
    // The safe answer holds focus first.
    await expect(asked.getByRole('button', { name: 'Keep going' })).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await expectNoOverlappingWords(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath(`${shot}-dialog.png`) });

    await page.keyboard.press('Tab');
    await expect(asked.getByRole('button', { name: 'Stop program' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Strength Base 1 stopped.')).toBeVisible();
    await expect(asked).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Programs' })).toBeFocused();
    await expect(pass.locator('[data-running], [data-stop-program]')).toHaveCount(0);
    await expect(
      card(page, BASE_1_LISTING).getByRole('button', { name: 'Start Strength Base 1' }),
    ).toBeVisible();
    expect(scene.programStops).toEqual([{ version: 5 }]);
    expect(tokenBeforeEachWrite(scene.calls)).toBe(true);
  }

  test('at 390px by keyboard, Stop asks with “Keep going” first, then stops: the toast, the list read again, the heading focused', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, { programs: runningRead });
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b4-running-390.png'),
      fullPage: true,
    });
    await stopByKeyboard(page, scene, 'cx20b4-stop-390');
  });

  test('at 360px with 200% text in dark, the plan card’s two ways wrap, and the dialog and its buttons stay on the screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const scene = await openPrograms(page, 360, 780, { programs: runningRead });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    const pass = page.locator('[data-pass]');
    // "Open Training" and "Stop this program" stand on two rows at this size.
    const [open, stop] = await Promise.all([
      pass.getByRole('link', { name: 'Open Training' }).boundingBox(),
      pass.getByRole('button', { name: 'Stop this program, Strength Base 1' }).boundingBox(),
    ]);
    expect(stop!.y).toBeGreaterThan(open!.y + open!.height - 1);
    await expectNoHorizontalOverflow(page);
    await expectNoOverlappingWords(page);
    await expectNoAxeViolations(page);
    await pass
      .getByRole('button', { name: 'Stop this program, Strength Base 1' })
      .evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: test.info().outputPath('cx20b4-running-360-200-dark.png') });
    await stopByKeyboard(page, scene, 'cx20b4-stop-360-200-dark');
  });

  test.describe('a Stop refused', () => {
    // The server's 409, which the browser logs.
    test.use({ allowedConsoleErrors: { patterns: [/status of 409 .*\/stop$/] } });

    test('at 390px a refused Stop for a workout in progress says the server’s sentence with the way to that workout', async ({
      page,
    }) => {
      await openPrograms(page, 390, 844, {
        programs: (scene) => {
          const view = runningRead(scene);
          return scene.programStops.length > 0
            ? { ...view, running: { ...view.running!, openWorkoutSessionId: RUNNING_WORKOUT_ID } }
            : view;
        },
        stopProgram: () => ({
          status: 409,
          body: { code: 'program_workout_open', message: 'Finish the workout you started first.' },
        }),
      });
      const pass = page.locator('[data-pass]');
      await pass.getByRole('button', { name: 'Stop this program, Strength Base 1' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Stop program' }).click();
      await expect(pass.locator('[data-stop-problem]')).toHaveText(
        'Finish the workout you started first.',
      );
      await expect(pass.getByRole('link', { name: 'Finish that workout' })).toHaveAttribute(
        'href',
        `/training/today?sessionId=${RUNNING_WORKOUT_ID}`,
      );
      await expectNoHorizontalOverflow(page);
      await expectNoAxeViolations(page);
      await page.screenshot({ path: test.info().outputPath('cx20b4-stop-refused-390.png') });
    });
  });

  test('at 390px on Free, a workout left open under a cancelled plan is said on the plan card with the way to the player', async ({
    page,
  }) => {
    await openPrograms(page, 390, 844, {
      programs: () =>
        housePrograms({
          running: runningBlock({
            listingId: BASE_1_LISTING,
            version: 5,
            planEnded: true,
            planCancelled: true,
            openWorkoutSessionId: RUNNING_WORKOUT_ID,
          }),
        }),
    });
    const pass = page.locator('[data-pass]');
    await expect(pass.locator('[data-left-open]')).toHaveText(
      'Finish the workout you started in “Strength Base 1” first. Then you can start another program.',
    );
    const finish = pass.getByRole('link', { name: 'Finish that workout' });
    await expect(finish).toHaveAttribute('href', `/training/today?sessionId=${RUNNING_WORKOUT_ID}`);
    await expect(
      pass.locator('.pass-title, [data-stop-program], [data-open-training]'),
    ).toHaveCount(0);
    // Free's cards keep Pro's price.
    await expect(card(page, BASE_1_LISTING).locator('[data-price-line]')).toBeVisible();
    await finish.focus();
    await expect(finish).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b4-left-open-free-390.png'),
      fullPage: true,
    });
  });

  test('at 360px with 200% text in dark, a workout left open under a new plan, and each card it holds back, wrap on the screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPrograms(page, 360, 780, {
      programs: () =>
        housePrograms({
          pass: proPass(),
          running: runningBlock({
            listingId: BASE_1_LISTING,
            version: 5,
            planEnded: true,
            planCancelled: true,
            openWorkoutSessionId: RUNNING_WORKOUT_ID,
          }),
          programs: [
            powerbuilding({
              maxes: [typed],
              refusal: 'mesocycle_overlap',
              opensOn: null,
              lastStartDay: '2026-11-20',
            }),
          ],
        }),
    });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    const sentence =
      'Finish the workout you started in “Strength Base 1” first. Then you can start another program.';
    await expect(page.locator('[data-pass] [data-left-open]')).toHaveText(sentence);
    await expect(card(page, POWER_LISTING).locator('[data-refusal]')).toHaveText(sentence);
    await expect(page.getByRole('link', { name: 'Finish that workout' })).toHaveCount(1);
    await expectNoHorizontalOverflow(page);
    await expectNoOverlappingWords(page);
    await expectNoAxeViolations(page);
    await page
      .locator('[data-pass] [data-left-open]')
      .evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: test.info().outputPath('cx20b4-left-open-360-200-dark.png') });
  });

  test('at 390px a finished program that keeps its days is said on the plan card with no Stop, and on the card it holds back', async ({
    page,
  }) => {
    await openPrograms(page, 390, 844, {
      programs: () =>
        housePrograms({
          pass: proPass(),
          finished: {
            programId: runningBlock().programId,
            name: 'Strength Base 1',
            endDateExclusive: '2026-11-28',
          },
          programs: [
            powerbuilding({
              maxes: [typed],
              refusal: 'mesocycle_overlap',
              opensOn: '2026-11-28',
              lastStartDay: '2026-12-05',
            }),
          ],
        }),
    });
    const pass = page.locator('[data-pass]');
    await expect(pass.locator('[data-finished]')).toHaveText(
      'You finished Strength Base 1. It keeps its days until Fri 27 Nov.',
    );
    await expect(pass.getByRole('link', { name: 'Open Training' })).toBeVisible();
    await expect(pass.locator('[data-stop-program]')).toHaveCount(0);
    await expect(card(page, POWER_LISTING).locator('[data-refusal]')).toHaveText(
      'You finished “Strength Base 1”, and it keeps its days until Fri 27 Nov. One program at a time: this one can start from Sat 28 Nov.',
    );
    await expect(card(page, POWER_LISTING).locator('[data-start-by]')).toHaveText(
      'Start by Sat 5 Dec. It has to end before your plan does.',
    );
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b4-finished-390.png'),
      fullPage: true,
    });
  });

  test('on Free at 390px and at 360px with 200% text in dark, each card says the days Pro on sale leaves to start it', async ({
    page,
  }) => {
    const FIVE_WEEKS = '00000000-0000-4000-8000-0000000000e5';
    const options: Options = {
      programs: () =>
        housePrograms({
          startDaysOfferId: FIVE_WEEKS,
          programs: [
            starterProgram(),
            houseProgram({ startDays: 22 }),
            secondBlock({ startDays: 29 }),
            powerbuilding({ startDays: 0 }),
          ],
        }),
      plans: housePlansView({
        asksOpen: false,
        whishNumber: null,
        plans: [proPlusOffer({ offerId: FIVE_WEEKS, durationCount: 5, priceAmount: 10 })],
      }),
    };
    await openPrograms(page, 390, 844, options);
    const first = card(page, BASE_1_LISTING);
    await expect(first.locator('[data-price-foot] p')).toHaveText([
      'With Pro · USD 10 for 5 weeks · paying opens soon',
      'With Pro for 5 weeks you have 22 days to start it.',
    ]);
    await expect(card(page, POWER_LISTING).locator('[data-start-days]')).toHaveText(
      'With Pro for 5 weeks it can’t start: the block is longer than the plan.',
    );
    await expect(card(page, STARTER_LISTING).locator('[data-start-days]')).toHaveCount(0);
    await expect(page.locator(`[data-later="${BASE_2_LISTING}"] [data-start-days]`)).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({
      path: test.info().outputPath('cx20b4-free-days-390.png'),
      fullPage: true,
    });

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 360, height: 780 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expectNoHorizontalOverflow(page);
    await expectNoOverlappingWords(page);
    await expectNoAxeViolations(page);
    await first
      .locator('[data-start-days]')
      .evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: test.info().outputPath('cx20b4-free-days-360-200-dark.png') });
  });
});

// The trainee fix plan's CX22c: a program run to its end before says so on its card, and its sheet compares the maxes.
test.describe('a program run before (CX22c)', () => {
  const SAME =
    'These are the maxes you ran it with last time, so every weight will be the same. To run it heavier, raise a max here first.';
  /** Under Pro, Strength Base 1 ran to its end on Fri 23 Oct with the Back squat at 100 kg, still the max on record. */
  const ranRead = (): HouseProgramsView =>
    housePrograms({
      pass: proPass(),
      programs: [
        ranBeforeProgram(),
        secondBlock({
          maxes: [programMax({ value: 100, from: 'Typed', on: '2026-11-12' })],
          refusal: 'house_program_block_not_open',
        }),
      ],
    });
  const runSheet = (page: Page) => page.getByRole('dialog', { name: 'Run Strength Base 1 again' });
  async function tabTo(page: Page, target: ReturnType<Page['locator']>, most = 60): Promise<void> {
    for (let press = 0; press < most; press++) {
      if (await target.evaluate((element) => element === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(target).toBeFocused();
  }

  test('at 390px the card says “Run it again, heavier”, the sheet says the weights will be the same, and a max raised through the calculator says heavier', async ({
    page,
  }) => {
    const scene = await openPrograms(page, 390, 844, { programs: ranRead });

    const run = card(page, BASE_1_LISTING).getByRole('button', {
      name: 'Run Strength Base 1 again, heavier',
    });
    await expect(run).toHaveText('Run it again, heavier');
    // The block not yet run keeps its own words.
    await expect(card(page, BASE_2_LISTING).getByText('Run it again, heavier')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await card(page, BASE_1_LISTING).screenshot({
      path: test.info().outputPath('cx22c-shelf-card-390.png'),
    });

    await run.click();
    const sheet = runSheet(page);
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-last-run-words]')).toHaveText(SAME);
    const box = sheet.getByLabel('Back squat', { exact: true });
    await expect(box).toHaveValue('100');
    // The same max says no "Last time" of its own.
    await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).not.toContainText('Last time');
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx22c-sheet-same-390.png') });

    await sheet.getByRole('button', { name: 'Work it out from a recent set, Back squat' }).click();
    const panel = sheet.getByRole('group', { name: 'Work it out from a recent set, Back squat' });
    await panel.getByLabel('Weight').fill('100');
    await panel.getByLabel('Reps').fill('5');
    await panel.getByRole('button', { name: 'Use 105 kg' }).click();
    await expect(box).toHaveValue('105');
    await expect(sheet.locator('[data-last-run-words]')).toHaveText(
      'Heavier than last time on Back squat.',
    );
    await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText(
      'Worked out today from 100 kg × 5. Last time 100 kg.',
    );
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx22c-sheet-heavier-390.png') });

    await sheet.getByRole('button', { name: 'Start today' }).click();
    await expect(page).toHaveURL(/\/training\/program$/);
    // A second run is the ordinary Start (L278): the max went once, through "Use".
    expect(scene.starts).toHaveLength(1);
    expect(scene.maxes).toEqual([]);
  });

  test('at 360px with 200% text in dark, the card and the sheet’s sentence wrap inside the screen', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openPrograms(page, 360, 780, { programs: ranRead });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

    const run = card(page, BASE_1_LISTING).getByRole('button', {
      name: 'Run Strength Base 1 again, heavier',
    });
    await expectNoHorizontalOverflow(page);
    await card(page, BASE_1_LISTING).screenshot({
      path: test.info().outputPath('cx22c-shelf-card-360-200-dark.png'),
    });
    await run.click();
    const sheet = runSheet(page);
    await expect(sheet.locator('[data-last-run-words]')).toHaveText(SAME);
    await expectNoHorizontalOverflow(page);
    await expectNoAxeViolations(page);
    await page.screenshot({ path: test.info().outputPath('cx22c-sheet-360-200-dark.png') });
  });

  test('at 390px by keyboard the card opens the sheet, and a lower max says lighter with last time’s number', async ({
    page,
  }) => {
    await openPrograms(page, 390, 844, { programs: ranRead });

    const run = card(page, BASE_1_LISTING).getByRole('button', {
      name: 'Run Strength Base 1 again, heavier',
    });
    await tabTo(page, run);
    await page.keyboard.press('Enter');
    const sheet = runSheet(page);
    await expect(sheet).toBeVisible();
    const box = sheet.getByLabel('Back squat', { exact: true });
    await tabTo(page, box, 10);
    await page.keyboard.press('Control+A');
    await page.keyboard.type('95');
    await expect(sheet.locator('[data-last-run-words]')).toHaveText(
      'Lighter than last time on Back squat.',
    );
    await expect(sheet.locator(`[data-max="${SQUAT_ID}"]`)).toContainText('Last time 100 kg.');
    await page.screenshot({ path: test.info().outputPath('cx22c-sheet-keyboard-390.png') });
  });
});
