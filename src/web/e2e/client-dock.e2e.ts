import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { contrast } from '../src/app/core/theme/color';
import { finishedProfile, newTraineeProfile } from '../src/testing/intake-fixtures';
import {
  housePrograms,
  houseSessionView,
  starterSessionId,
  starterView,
} from '../src/testing/house-program-fixtures';
import { historyPage, programView } from '../src/testing/training-program-fixtures';
import { emptyDay, ownMealPlans } from '../src/testing/trainee-food-fixtures';
import { personFacing } from './axe-target-size';
import {
  starterDay,
  starterDue,
  starterSession,
  STATES,
  TODAY,
  trainingWeek,
} from './client-day-fixtures';
import { demoHandlers, pictureGrant } from './demo-clip-support';
import { houseWorkspace } from './health-check';
import {
  expect,
  expectNoHorizontalOverflow,
  HOUSE_FREE_PLANS,
  json,
  mockSession,
  pastTheEdge,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * The client's dock (UI plan R7.1b, §5 M0 "The dock", "The places", "Unread", "How it arrives"; the
 * drawing docs/design/r7-dock.html). It is the real client shell under mocks: no dev lab page.
 */

const CLIENT = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};

type Feature = 'Training' | 'Nutrition' | 'Messaging';

/** The plan's answer for one feature: granted, or left out (its place is then not in the dock). */
const decision = (feature: Feature, left: boolean) => ({
  feature,
  isAllowed: !left,
  reason: left ? 'NoEntitlement' : 'Granted',
  enrollmentId: null,
  accessibleFrom: null,
  accessibleUntilExclusive: null,
});

/** Every feature in the plan, as the server answers. */
const GRANTED = (['Training', 'Nutrition', 'Messaging'] as const).map((feature) =>
  decision(feature, false),
);

/** Day A of the starter's week 2, placed on Thursday 24 Sep (the trainee fix plan's CX14c). */
const WEEK_2_A = starterSession({
  sessionId: starterSessionId(2, 'Day A'),
  weekNumber: 2,
  day: '2026-09-24',
});
/** Upcoming for a follower of the starter: its next placed session, with its letter (CX14a). */
const STARTER_NEXT_UPCOMING = {
  ...STATES['nothing assigned'].upcoming,
  nextSession: { sessionId: WEEK_2_A.sessionId, date: '2026-09-24', name: 'Day A', letter: 'A' },
};

/** The day as the plate shows it (UI plan R7.2b): the reads `GET /api/training/me/today` and `/upcoming` answer. */
const DAYS = {
  /** A session due: START on Today, TODAY elsewhere. */
  due: STATES.scheduled,
  /** A workout begun, 4 of 10 sets logged: CONTINUE on Today, TODAY with the arc elsewhere. */
  begun: STATES['in progress'],
  /** Every session of today done: the tick. */
  done: STATES.completed,
  /** A rest day: the quiet plate. */
  rest: STATES['rest day'],
  /**
   * TB Gym's starter, Day A due on the first day (the trainee fix plan's CX14b): START on Today opening the session's
   * page, TODAY elsewhere.
   */
  starter: {
    day: starterDay({
      startsOn: TODAY,
      due: starterDue({ sessionId: starterSessionId(1, 'Day A') }),
    }),
    upcoming: STATES['nothing assigned'].upcoming,
    heading: 'Today · Day A',
  },
  /**
   * A trainee's rest day on the starter (the trainee fix plan's CX14c): Day A of week 2 placed on Thursday 24 Sep, four
   * days on, so the plate names THU. The day read's `week` says no workout earlier this house week: once one is, the
   * dinner face takes the letters' place (CX18).
   */
  'starter-next': {
    day: {
      ...starterDay({ weekDoneCount: 2, doneCount: 2, firstDoneOn: '2026-09-17', next: WEEK_2_A }),
      week: { trainedToday: 0, trainedBeforeToday: false, weekDoneOn: null },
    },
    upcoming: STARTER_NEXT_UPCOMING,
    heading: 'Rest day',
  },
  /**
   * The same rest day after week 1 was done yesterday (the trainee fix plan's CX18): a workout earlier this house week,
   * so a trainee whose dock holds Food reads the dinner face.
   */
  'starter-dinner': {
    day: {
      ...starterDay({ weekDoneCount: 2, doneCount: 2, firstDoneOn: '2026-09-17', next: WEEK_2_A }),
      week: { trainedToday: 0, trainedBeforeToday: true, weekDoneOn: '2026-09-19' },
    },
    upcoming: STARTER_NEXT_UPCOMING,
    heading: 'Rest day',
  },
  /** A logger's day with nothing planned after a workout of their own on Thursday (CX18, the lead's call L137). */
  'logger-rest': {
    day: {
      ...STATES['nothing assigned'].day,
      week: { trainedToday: 0, trainedBeforeToday: true, weekDoneOn: null },
    },
    upcoming: STATES['nothing assigned'].upcoming,
    heading: 'Nothing assigned yet',
  },
  /** The day a trainee's week is done (CX14c): Day B finished this morning, after Day A on Thursday 17. */
  'starter-week': {
    day: {
      ...starterDay({
        weekDoneCount: 2,
        doneCount: 2,
        firstDoneOn: '2026-09-17',
        doneToday: starterSession({
          sessionId: starterSessionId(1, 'Day B'),
          letter: 'B',
          name: 'Day B',
        }),
        weekDoneToday: true,
        next: WEEK_2_A,
      }),
      week: { trainedToday: 1, trainedBeforeToday: true, weekDoneOn: TODAY },
    },
    upcoming: STARTER_NEXT_UPCOMING,
    heading: 'Week 1 done.',
  },
  /** A trainee who logs workouts of their own and finished one today (B21, CX14c): the day read's week says it. */
  'logger-done': {
    day: {
      ...STATES['nothing assigned'].day,
      week: { trainedToday: 1, trainedBeforeToday: false, weekDoneOn: null },
    },
    upcoming: STATES['nothing assigned'].upcoming,
    heading: 'Nothing assigned yet',
  },
} as const;
type DayName = keyof typeof DAYS;

/** Today's own reads besides the day's two, answered plainly, so Today draws its card under mocks. */
const TODAY_READS = {
  'GET /api/training/me/week': (route: Route) => json(route, 200, trainingWeek),
  'GET /api/nutrition/me/day': (route: Route) => json(route, 200, null),
  'GET /api/checkins/me/assignments': (route: Route) =>
    json(route, 200, { clientProfileId: 'c', total: 0, items: [] }),
  'GET /api/client-renewal/me': (route: Route) =>
    json(route, 200, {
      planEnded: false,
      endedOn: null,
      coachName: null,
      lastRequest: null,
      canAsk: false,
    }),
  'GET /api/client-plan/me': (route: Route) =>
    json(route, 200, { today: '2026-09-20', plans: [], coachName: 'Hicham Haddad' }),
};

/** A client on a page of their own, with the plan's features left out as asked. */
async function openAsClient(
  page: Page,
  address: string,
  options: {
    without?: Feature[];
    unreadMessages?: number;
    membership?: Partial<{
      brandColor: string | null;
      accentColor: string | null;
      tenantId: string;
      tenantName: string;
      tenantSlug: string;
      isHouse: boolean;
    }>;
    holdAccess?: Promise<void>;
    /** The day the plate shows: a rest day unless said. */
    day?: DayName;
    /** Holds the day's two reads until it settles: the plate is bare until then. */
    holdDay?: Promise<void>;
    /** Holds Today's week, so Today's card is not drawn until it settles. */
    holdWeek?: Promise<void>;
    /** Every path asked of the API, in order. */
    calls?: string[];
    extra?: Record<string, (route: Route) => Promise<void>>;
  } = {},
): Promise<void> {
  const state = DAYS[options.day ?? 'rest'];
  if (options.calls) {
    const calls = options.calls;
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/api/')) calls.push(path);
    });
  }
  // As the server answers: a decision for every feature, so Messaging is known to be open.
  const access = (['Training', 'Nutrition', 'Messaging'] as const).map((feature) =>
    decision(feature, (options.without ?? []).includes(feature)),
  );
  await mockSession(page, {
    memberships: [{ ...CLIENT, ...(options.membership ?? {}) }],
    unreadMessages: options.unreadMessages ?? 0,
    extra: {
      'GET /api/client-access/me': async (route: Route) => {
        await options.holdAccess;
        await json(route, 200, access);
      },
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route: Route) =>
        json(route, 200, { name: 'Hicham Haddad' }),
      'GET /api/messaging/conversations': (route: Route) =>
        json(route, 200, { items: [], nextCursor: null }),
      ...TODAY_READS,
      'GET /api/training/me/week': async (route: Route) => {
        await options.holdWeek;
        await json(route, 200, trainingWeek);
      },
      'GET /api/training/me/today': async (route: Route) => {
        await options.holdDay;
        await json(route, 200, state.day);
      },
      'GET /api/training/me/upcoming': async (route: Route) => {
        await options.holdDay;
        await json(route, 200, state.upcoming);
      },
      ...(options.extra ?? {}),
    },
  });
  await page.goto(address);
}

/** TB Gym's own coaching space, whose trainees train with no coach (notes plan N9a2). */
const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

/** A trainee of the house on Free: Training alone, a profile of their own, Free on Membership. */
const ON_FREE = {
  'GET /api/client-access/me': (route: Route) =>
    json(
      route,
      200,
      (['Training', 'Nutrition', 'Messaging'] as const).map((feature) =>
        decision(feature, feature !== 'Training'),
      ),
    ),
  'GET /api/client-profile/me': (route: Route) =>
    json(route, 200, finishedProfile({ selfDirected: true, houseTier: 'Free' })),
  'GET /api/client-plan/me': (route: Route) => json(route, 200, HOUSE_FREE_PLANS),
};

/**
 * A trainee whose plan keeps Nutrition's and Messages' places (CX16b), as a Max that lapsed or is paused does: five
 * places, two and three, and a side of three never fits half the dock, so the plate is drawn flat in the row.
 */
const TRAINEE_WITH_EVERYTHING = {
  'GET /api/client-profile/me': ON_FREE['GET /api/client-profile/me'],
  'GET /api/client-plan/me': ON_FREE['GET /api/client-plan/me'],
};

/**
 * A trainee TB Gym coaches (Max): no Programs place, and Food where a coach's client has Nutrition (the trainee fix
 * plan's CX17b1): Training and Food before the plate, Progress and Messages after it.
 */
const ON_MAX = {
  'GET /api/client-profile/me': (route: Route) =>
    json(route, 200, finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
};

/** A trainee's Food under mocks (CX17b1): CX17a's calorie log, nothing logged today, and no meal plan of theirs (MP4f). */
const FOOD_READS = {
  'GET /api/nutrition/me/food-log': (route: Route) => json(route, 200, emptyDay()),
  'GET /api/nutrition/me/meal-plans': (route: Route) =>
    json(route, 200, ownMealPlans({ running: null })),
};

/**
 * TB Gym's programs as the shelf reads them (the trainee fix plan's CX16b): the dock's Programs place leads there.
 * Since CX11b1 the shelf reads the trainee's starter too: none followed.
 */
const SHELF = {
  'GET /api/training/me/house-programs': (route: Route) => json(route, 200, housePrograms()),
  'GET /api/training/me/starter': (route: Route) => json(route, 200, starterView()),
};

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
/** Every link in the dock: the places and the plate. */
const places = (page: Page) => page.locator('app-client-tabs nav.client-tabs a');
const plate = (page: Page) => page.locator('app-client-tabs app-today-plate a.plate');

/** What the dock's places look like now, from bounding boxes: what is cut, touches or overflows. */
function measure(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('app-client-tabs nav.client-tabs')!;
    const navBox = nav.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const links = [...nav.querySelectorAll<HTMLElement>('a')];
    const labels = links.map((link) => link.querySelector<HTMLElement>('.label')!);
    const boxes = labels.map((label) => label.getBoundingClientRect());
    const problems: string[] = [];
    labels.forEach((label, index) => {
      // Only the coach's first name may be cut, with an ellipsis (§5 M0, R7.1c).
      if (!label.classList.contains('name') && label.scrollWidth > label.clientWidth + 1) {
        problems.push(`cut: ${label.textContent}`);
      }
      const box = boxes[index];
      for (const other of boxes.slice(index + 1)) {
        const sameRow = Math.abs(other.top - box.top) < 2;
        if (sameRow && other.left < box.right + 2 && box.left < other.right + 2) {
          problems.push(`touching: ${label.textContent}`);
        }
      }
    });
    links.forEach((link) => {
      const box = link.getBoundingClientRect();
      if (box.width < 47.5) problems.push(`narrow: ${link.textContent?.trim()} ${box.width}`);
      if (box.left < navBox.left - 1 || box.right > navBox.right + 1) {
        problems.push(`past the dock: ${link.textContent?.trim()}`);
      }
    });
    if (navBox.left < -1 || navBox.right > width + 1) problems.push('the dock past the screen');
    return problems;
  });
}

const WIDTHS = [320, 360, 390, 1440] as const;
const TEXT = [100, 150, 200] as const;
const SETS: {
  name: string;
  without: Feature[];
  count: number;
  membership?: typeof HOUSE;
  extra?: Record<string, (route: Route) => Promise<void>>;
  /** The plate is drawn flat at every width: a side of three. */
  flat?: true;
}[] = [
  { name: 'five places', without: [], count: 5 },
  { name: 'four places', without: ['Nutrition'], count: 4 },
  { name: 'three places', without: ['Nutrition', 'Messaging'], count: 3 },
  { name: 'two places', without: ['Training', 'Nutrition', 'Messaging'], count: 2 },
  // A trainee on Free or Pro (CX16b, CX17b1): Training and Programs before the plate, then Food and Progress.
  {
    name: 'a trainee’s places',
    without: ['Nutrition', 'Messaging'],
    count: 5,
    membership: HOUSE,
    extra: ON_FREE,
  },
  // A trainee TB Gym coaches (CX17b1): Training and Food, then Progress and Messages.
  { name: 'a Max trainee’s places', without: [], count: 5, membership: HOUSE, extra: ON_MAX },
  {
    name: 'a trainee’s five places',
    without: [],
    count: 6,
    membership: HOUSE,
    extra: TRAINEE_WITH_EVERYTHING,
    flat: true,
  },
];

for (const set of SETS) {
  test(`${set.name}: no label cut or touching, no place under 48 px, nothing past the dock, at every width and text size, both directions`, async ({
    page,
  }) => {
    test.slow();
    await openAsClient(page, '/me', {
      without: set.without,
      membership: set.membership,
      extra: set.extra,
    });
    await expect(places(page)).toHaveCount(set.count);
    if (set.flat)
      await expect(page.locator('app-client-tabs')).toHaveClass(/(^|\s)plate-flat(\s|$)/);
    await waitForFonts(page);
    for (const direction of ['ltr', 'rtl'] as const) {
      if (direction === 'rtl') await useRtl(page);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        for (const size of TEXT) {
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = `${size}%`;
          }, size);
          expect.soft(await measure(page), `${direction} ${width} px ${size} %`).toEqual([]);
          expect
            .soft(await pastTheEdge(page, 'app-client-tabs a, app-client-tabs .label:not(.name)'))
            .toEqual([]);
        }
      }
      await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    }
  });
}

test('the dock floats at the window’s foot: 12 px from the sides, 14 px above it, at most 26rem wide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me');
  await expect(places(page)).toHaveCount(5);
  const host = await page.locator('app-client-tabs').boundingBox();
  const ground = await dock(page).boundingBox();
  expect(Math.round(ground!.x)).toBe(12);
  expect(Math.round(390 - ground!.x - ground!.width)).toBe(12);
  expect(Math.round(844 - ground!.y - ground!.height)).toBe(14);
  expect(Math.round(ground!.height)).toBe(66);
  // The host publishes its own height: the plate's rise, the dock and the gap under it (R7.2b).
  expect(Math.round(host!.height)).toBe(111);
  const published = await page.evaluate(() =>
    document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size'),
  );
  expect(parseFloat(published)).toBe(111);

  await page.setViewportSize({ width: 1440, height: 900 });
  const wide = await dock(page).boundingBox();
  expect(Math.round(wide!.width)).toBe(416);
  expect(Math.abs(wide!.x * 2 + wide!.width - 1440)).toBeLessThanOrEqual(1);
});

/**
 * The page's tone as the shell paints it, read through a probe: the colour the dock's ground must be
 * (trainee fix plan CX09).
 */
function pageTone(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--tb-bg)';
    document.body.append(probe);
    const tone = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return tone;
  });
}

/**
 * Every point of the dock's ground, a 6 px grid over the host's box outside the dock and the plate: what
 * finds the page rather than the ground, and how many points were tried.
 */
function groundPoints(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('app-client-tabs')!;
    const box = host.getBoundingClientRect();
    const dock = host.querySelector('nav.client-tabs')!.getBoundingClientRect();
    const plate = host.querySelector('a.plate')!.getBoundingClientRect();
    const within = (rect: DOMRect, x: number, y: number) =>
      x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 1 && y <= rect.bottom + 1;
    const misses: string[] = [];
    let points = 0;
    for (let y = Math.ceil(box.top) + 1; y < box.bottom - 1; y += 6) {
      for (let x = 1; x < innerWidth - 1; x += 6) {
        if (within(dock, x, y) || within(plate, x, y)) continue;
        points++;
        const found = document.elementFromPoint(x, y);
        if (!found || !host.contains(found)) {
          misses.push(`${x},${Math.round(y)}: ${found?.tagName ?? 'nothing'}`);
        }
      }
    }
    return { points, misses, ground: getComputedStyle(host).backgroundColor };
  });
}

for (const direction of ['ltr', 'rtl'] as const) {
  test(`${direction}: every point of the dock’s ground finds the ground, never the page under it, in the page’s tone`, async ({
    page,
  }) => {
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openAsClient(page, '/me');
      await expect(places(page)).toHaveCount(5);
      if (direction === 'rtl') await useRtl(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
      const found = await groundPoints(page);
      expect(found.points, `${width} px`).toBeGreaterThan(50);
      expect(found.misses, `${width} px`).toEqual([]);
      expect(found.ground).toBe(await pageTone(page));
      // The dock and the plate keep their own taps.
      const ground = await dock(page).boundingBox();
      const onDock = await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest('nav.client-tabs') !== null,
        { x: ground!.x + 30, y: ground!.y + ground!.height / 2 },
      );
      expect(onDock).toBe(true);
      const disc = await plate(page).boundingBox();
      const onPlate = await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.closest('a.plate') !== null,
        { x: disc!.x + disc!.width / 2, y: disc!.y + 6 },
      );
      expect(onPlate).toBe(true);
      // A tap on the ground reaches nothing: the address stays.
      await page.mouse.click(4, ground!.y + ground!.height / 2);
      await expect(page).toHaveURL('/me');
    }
  });
}

test('the current place is its label, its weight and its bar, and every label keeps its width', async ({
  page,
}) => {
  await openAsClient(page, '/messages');
  const messages = page.locator('app-client-tabs a[href="/messages"]');
  await expect(messages).toHaveAttribute('aria-current', 'page');
  // A place's name is its label alone: the width the label keeps is never read out.
  // The coach's place is named for where it leads and whom (R7.1c).
  await expect(
    page.getByRole('link', { name: 'Messages with Hicham Haddad', exact: true }),
  ).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Today', exact: true })).toHaveCount(1);
  const bar = await messages.evaluate((link) => {
    const after = getComputedStyle(link, '::after');
    return { width: after.width, height: after.height, background: after.backgroundColor };
  });
  expect(bar).toMatchObject({ width: '16px', height: '3px' });
  expect(bar.background).not.toBe('rgba(0, 0, 0, 0)');
  const widths = await places(page).evaluateAll((links) =>
    links.map((link) => link.getBoundingClientRect().width),
  );
  await page.goto('/me');
  await expect(places(page)).toHaveCount(5);
  const after = await places(page).evaluateAll((links) =>
    links.map((link) => link.getBoundingClientRect().width),
  );
  // Nothing shifts when the current place changes.
  after.forEach((width, index) => expect(Math.abs(width - widths[index])).toBeLessThanOrEqual(1));
});

test('holds the places until the plan answers, then draws them in one frame, the ground in the same place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('tb-gym.launch-shell', 'client'));
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await openAsClient(page, '/me', { holdAccess: held });
  // The page arrives and the session has answered: the places wait for the plan.
  const ground = page.locator('app-client-tabs nav.client-tabs');
  await expect(ground).toBeVisible();
  // The bare plate alone (R7.2b): no place yet.
  await expect(places(page)).toHaveCount(1);
  await expect(plate(page)).toHaveAttribute('data-look', 'bare');
  const before = await page.locator('app-client-tabs').boundingBox();

  answer();
  await expect(places(page)).toHaveCount(5);
  const after = await page.locator('app-client-tabs').boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after!.height - before!.height)).toBeLessThanOrEqual(1);
});

// ---------- A trainee's Programs place (the trainee fix plan's CX16b, UI plan §5 M0 "The places") ----------

test('a trainee’s dock is Training and Programs before the plate, then Food and Progress, in that order', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me', { membership: HOUSE, extra: { ...ON_FREE, ...SHELF } });
  await expect(places(page)).toHaveCount(5);
  // The page's order is the keyboard's: no place sets its own.
  expect(
    await places(page).evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
  ).toEqual(['/training/program', '/training/house-programs', '/', '/food', '/progress/dashboard']);
  expect(await dock(page).locator('[tabindex]').count()).toBe(0);
  const programs = dock(page).getByRole('link', { name: 'Programs', exact: true });
  await expect(programs).toHaveAttribute('href', '/training/house-programs');
  await expect(programs.locator('svg.drawing')).toHaveAttribute('aria-hidden', 'true');

  await programs.click();
  await expect(page).toHaveURL('/training/house-programs');
});

test('Programs is the lit place on TB Gym’s programs, and Training is not', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/training/house-programs', {
    membership: HOUSE,
    extra: { ...ON_FREE, ...SHELF },
  });
  const programs = dock(page).getByRole('link', { name: 'Programs', exact: true });
  await expect(programs).toHaveAttribute('aria-current', 'page');
  await expect(programs).toHaveClass(/\bselected\b/);
  const training = dock(page).getByRole('link', { name: 'Training', exact: true });
  await expect(training).not.toHaveAttribute('aria-current');
  await expect(training).not.toHaveClass(/\bselected\b/);
  await page.screenshot({ path: test.info().outputPath('programs-current-390.png') });
});

test('a trainee Max coaches who types the address of TB Gym’s programs has no Programs place, and none is lit', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/training/house-programs', {
    membership: HOUSE,
    extra: {
      ...SHELF,
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
    },
  });
  await expect(places(page)).toHaveCount(5);
  await expect(dock(page).getByRole('link', { name: 'Programs', exact: true })).toHaveCount(0);
  await expect(dock(page).getByRole('link', { name: 'Training', exact: true })).toBeVisible();
  await expect(dock(page).locator('a[aria-current]')).toHaveCount(0);
  await expect(dock(page).locator('a.selected')).toHaveCount(0);
});

test('holds a trainee’s places until the profile answers too, then draws them with Programs in one frame', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  let planAnswered!: () => void;
  const planDone = new Promise<void>((resolve) => (planAnswered = resolve));
  await openAsClient(page, '/me', {
    membership: HOUSE,
    extra: {
      ...ON_FREE,
      'GET /api/client-access/me': async (route: Route) => {
        await ON_FREE['GET /api/client-access/me'](route);
        planAnswered();
      },
      'GET /api/client-profile/me': async (route: Route) => {
        await held;
        await json(route, 200, finishedProfile({ selfDirected: true, houseTier: 'Free' }));
      },
    },
  });
  await expect(dock(page)).toBeVisible();
  await planDone;
  // The plan has answered and the profile has not: the bare plate alone, no place on a guess.
  await expect(places(page)).toHaveCount(1);
  // Every count of links the dock shows from here on, to prove the places arrive in one frame.
  await page.evaluate(() => {
    const nav = document.querySelector('app-client-tabs nav')!;
    const seen: number[] = [];
    (window as unknown as { seen: number[] }).seen = seen;
    new MutationObserver(() => seen.push(nav.querySelectorAll('a').length)).observe(nav, {
      childList: true,
      subtree: true,
    });
  });
  answer();
  await expect(places(page)).toHaveCount(5);
  await expect(dock(page).getByRole('link', { name: 'Programs', exact: true })).toBeVisible();
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(seen.filter((count) => count !== 1 && count !== 5)).toEqual([]);
});

test('axe and the target-size check pass on a trainee’s dock at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me', { membership: HOUSE, extra: ON_FREE });
  await expect(places(page)).toHaveCount(5);
  await waitForFonts(page);
  const result = await new AxeBuilder({ page })
    .include('app-client-tabs')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect((await personFacing(page, result.violations)).map((violation) => violation.id)).toEqual(
    [],
  );
  await expect(dock(page).getByRole('link', { name: 'Programs', exact: true })).toHaveCount(1);
  await expect(dock(page).getByRole('link', { name: 'Food', exact: true })).toHaveCount(1);
});

// ---------- A trainee's Food place (the trainee fix plan's CX17b1, UI plan §5 M0 "The places") ----------

test('Food is a trainee’s place where a coach’s client has Nutrition, lit on Food, Max’s too', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/food', {
    membership: HOUSE,
    extra: { ...ON_MAX, ...FOOD_READS },
  });
  await expect(page.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible();
  await expect(places(page)).toHaveCount(5);
  expect(
    await places(page).evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
  ).toEqual(['/training/program', '/food', '/', '/progress/dashboard', '/messages']);
  const food = dock(page).getByRole('link', { name: 'Food', exact: true });
  await expect(food).toHaveAttribute('aria-current', 'page');
  await expect(food).toHaveClass(/\bselected\b/);
  // Food takes Nutrition's drawing: the same bowl, under its own word.
  await expect(food.locator('svg.drawing')).toHaveAttribute('aria-hidden', 'true');
  await expect(dock(page).getByRole('link', { name: 'Nutrition', exact: true })).toHaveCount(0);
  await expect(dock(page).getByRole('link', { name: 'Programs', exact: true })).toHaveCount(0);
  // One baseline of a Max trainee's dock (CX17b1), as Programs keeps a Free trainee's.
  await settled(page, '/food', 'quiet');
  await waitForFonts(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('app-client-tabs')).toHaveScreenshot('food-place-max-390.png');
});

test('a coach’s client keeps Nutrition, and has no Food place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me');
  await expect(places(page)).toHaveCount(5);
  await expect(dock(page).getByRole('link', { name: 'Nutrition', exact: true })).toHaveAttribute(
    'href',
    '/nutrition/today',
  );
  await expect(dock(page).getByRole('link', { name: 'Food', exact: true })).toHaveCount(0);
});

test('a trainee’s dock on TB Gym’s programs at 390 px matches its baseline', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/training/house-programs', {
    membership: HOUSE,
    extra: { ...ON_FREE, ...SHELF },
  });
  await expect(dock(page).getByRole('link', { name: 'Programs', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await settled(page, '/training/house-programs', 'quiet');
  await waitForFonts(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('app-client-tabs')).toHaveScreenshot('programs-place-390.png');
});

test('the launch frame is the dock’s ground, in its place, with nothing in the accent colour', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('tb-gym.launch-shell', 'client'));
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await mockSession(page, {
    memberships: [CLIENT],
    extra: {
      'GET /api/auth/me': async (route: Route) => {
        await held;
        await json(route, 200, SIGNED_IN_USER);
      },
      'GET /api/client-access/me': (route: Route) => json(route, 200, []),
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route: Route) =>
        json(route, 200, { name: 'Hicham Haddad' }),
    },
  });
  await page.goto('/me');
  const frame = page.locator('main + .frame-tabs');
  await expect(frame).toBeVisible();
  const look = await frame.evaluate((element) => {
    const ground = getComputedStyle(element, '::before');
    const night = getComputedStyle(document.documentElement).getPropertyValue('--tb-night').trim();
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue('--tb-accent')
      .trim();
    // The bare plate (R7.2b): the night disc with a 1 px rim, nothing in the accent colour.
    const plate = getComputedStyle(element, '::after');
    return {
      ground: ground.backgroundColor,
      tone: getComputedStyle(element).backgroundColor,
      night,
      accent,
      html: element.outerHTML,
      plate: {
        content: plate.content,
        width: plate.width,
        background: plate.backgroundColor,
        rim: plate.boxShadow,
      },
    };
  });
  expect(look.ground).not.toBe('rgba(0, 0, 0, 0)');
  // The frame stands on the dock's own ground, the page's tone, and takes the taps there (CX09).
  expect(look.tone).toBe(await pageTone(page));
  expect(look.plate.content).not.toBe('none');
  expect(look.plate.width).toBe('88px');
  expect(look.plate.background).toBe(look.ground);
  expect(look.plate.rim).toContain('inset');
  // Nothing drawn in it: no place, no mark, so nothing in the accent colour.
  expect(look.html).not.toContain('<a');
  const frameBox = await frame.boundingBox();
  const onFrame = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('.frame-tabs') !== null,
    { x: 4, y: frameBox!.y + frameBox!.height - 20 },
  );
  expect(onFrame).toBe(true);

  release();
  await expect(places(page)).toHaveCount(5);
  const dockBox = await page.locator('app-client-tabs').boundingBox();
  expect(Math.abs(dockBox!.y - frameBox!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(dockBox!.height - frameBox!.height)).toBeLessThanOrEqual(1);
});

test('forced colours keep the dock’s edge and the current place’s bar', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openAsClient(page, '/messages', { unreadMessages: 1 });
  await expect(places(page)).toHaveCount(5);
  // The page is known once the first navigation has ended.
  await expect(page.locator('app-client-tabs a[href="/messages"]')).toHaveAttribute(
    'aria-current',
    'page',
  );
  const look = await page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('app-client-tabs nav.client-tabs')!;
    const current = nav.querySelector<HTMLElement>('a[aria-current]')!;
    const dot = nav.querySelector<HTMLElement>('.dot')!;
    return {
      edge: getComputedStyle(nav).borderTopWidth,
      bar: getComputedStyle(current, '::after').backgroundColor,
      dot: getComputedStyle(dot).backgroundColor,
    };
  });
  expect(look.edge).toBe('1px');
  expect(look.bar).not.toBe('rgba(0, 0, 0, 0)');
  expect(look.dot).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: test.info().outputPath('dock-forced-colours.png') });
});

test('the dock is not printed', async ({ page }) => {
  await openAsClient(page, '/me');
  await expect(places(page)).toHaveCount(5);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('app-client-tabs')).toBeHidden();
});

test('axe and the target-size check pass on the dock at 390 and 1440 px, with one unread message', async ({
  page,
}) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openAsClient(page, '/messages', { unreadMessages: 1 });
    await expect(page.locator('app-client-tabs .dot')).toBeVisible();
    await waitForFonts(page);
    const result = await new AxeBuilder({ page })
      .include('app-client-tabs')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect((await personFacing(page, result.violations)).map((violation) => violation.id)).toEqual(
      [],
    );
    await expect(
      // The words the old bar's pill had, unchanged: the label, then the count (a space before the comma).
      page.getByRole('link', {
        name: 'Messages with Hicham Haddad, 1 unread message',
        exact: true,
      }),
    ).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath(`dock-${width}.png`) });
  }
});

/**
 * The dock's pairs (§5 M0, "The dock"), measured, since axe judges no marks: the labels 4.5:1 and
 * the current place's bar, the dot, the drawings' accent parts and the focus ring 3:1 on the ground,
 * for the four looks and two own-colour brands (the worst pair there is, and black with white), in
 * light and dark.
 */
const BRANDS: { name: string; query?: string; brandColor?: string; accentColor?: string }[] = [
  { name: 'forest', query: 'forest' },
  { name: 'navy', query: 'navy' },
  { name: 'charcoal', query: 'charcoal' },
  { name: 'plum', query: 'plum' },
  { name: 'own #425f55 with #f90398', brandColor: '#425f55', accentColor: '#f90398' },
  { name: 'own #000000 with #ffffff', brandColor: '#000000', accentColor: '#ffffff' },
];

for (const brand of BRANDS) {
  for (const mode of ['light', 'dark'] as const) {
    test(`${brand.name} ${mode}: the dock’s labels and marks keep their contrast on its ground`, async ({
      page,
    }) => {
      const query = new URLSearchParams({ mode });
      if (brand.query) query.set('brand', brand.query);
      await openAsClient(page, `/messages?${query}`, {
        unreadMessages: 1,
        membership: brand.brandColor
          ? { brandColor: brand.brandColor, accentColor: brand.accentColor }
          : undefined,
      });
      await expect(page.locator('app-client-tabs .dot')).toBeVisible();
      // The page is known once the first navigation has ended, and the coach once read (R7.1c).
      await expect(page.locator('app-client-tabs a[href="/messages"]')).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(page.locator('app-client-tabs .disc:not(.wait)')).toBeVisible();
      await page.locator('app-client-tabs a[href="/"]').focus();
      const colours = await page.evaluate(() => {
        const nav = document.querySelector<HTMLElement>('app-client-tabs nav.client-tabs')!;
        const toHex = (value: string) => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          canvas.fillStyle = value;
          return canvas.fillStyle;
        };
        const current = nav.querySelector<HTMLElement>('a[aria-current]')!;
        const other = nav.querySelector<HTMLElement>('a:not([aria-current]) .label')!;
        const focused = nav.querySelector<HTMLElement>('a[href="/"]')!;
        return {
          ground: toHex(getComputedStyle(nav).backgroundColor),
          label: toHex(getComputedStyle(other).color),
          current: toHex(getComputedStyle(current).color),
          bar: toHex(getComputedStyle(current, '::after').backgroundColor),
          dot: toHex(getComputedStyle(nav.querySelector('.dot')!).backgroundColor),
          mark: toHex(getComputedStyle(nav.querySelector('.acc-fill')!).fill),
          ring: toHex(getComputedStyle(focused).outlineColor),
          disc: toHex(getComputedStyle(nav.querySelector('.disc')!).backgroundColor),
          initials: toHex(getComputedStyle(nav.querySelector('.disc')!).color),
        };
      });
      expect(contrast(colours.ground, colours.label)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours.ground, colours.current)).toBeGreaterThanOrEqual(4.5);
      // The coach's initials on their disc (R7.1c).
      expect(contrast(colours.disc, colours.initials)).toBeGreaterThanOrEqual(4.5);
      for (const mark of [colours.bar, colours.dot, colours.mark, colours.ring]) {
        expect(contrast(colours.ground, mark)).toBeGreaterThanOrEqual(3);
      }
    });
  }
}

/** UI plan R7.1c: the coach's place, with a long, an Arabic and a one-word name, on narrow phones. */
for (const name of ['Oluwafunmilayo Adeyemi', 'عبدالرحمن سليمان', 'Karim']) {
  test(`the coach’s place with “${name}”: initials and first name, never widening the place, at 320, 360 and 390 px`, async ({
    page,
  }) => {
    await mockSession(page, {
      memberships: [CLIENT],
      extra: {
        'GET /api/client-access/me': (route: Route) => json(route, 200, GRANTED),
        'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
        'GET /api/client-profile/me/coach': (route: Route) =>
          json(route, 200, { name, foundingCoach: false, lines: [] }),
      },
    });
    await page.goto('/me');
    const place = page.locator('app-client-tabs a[href="/messages"]');
    await expect(place.locator('.disc')).toBeVisible();
    await expect(place).toHaveAttribute('aria-label', `Messages with ${name}`);
    await expect(place.locator('.label.name')).toHaveText(name.split(' ')[0]);
    await expect(place.locator('.label.name')).toHaveAttribute('dir', 'auto');
    await waitForFonts(page);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect.soft(await measure(page), `${width} px`).toEqual([]);
      const cut = await place.locator('.label.name').evaluate((label) => ({
        overflow: getComputedStyle(label).textOverflow,
        cut: label.scrollWidth > label.clientWidth + 1,
      }));
      // A name the place cannot hold is cut with an ellipsis, never widening the place.
      if (cut.cut) expect(cut.overflow).toBe('ellipsis');
    }
    await page.screenshot({ path: test.info().outputPath('coach-place-390.png') });
  });
}

test('a trainee who trains on their own never asks for a coach: the place is plain Messages', async ({
  page,
}) => {
  let coachReads = 0;
  await mockSession(page, {
    memberships: [CLIENT],
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, GRANTED),
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: true, coachedByTheHouse: false })),
      'GET /api/client-profile/me/coach': (route: Route) => {
        coachReads++;
        return json(route, 200, { name: 'Joelle Haddad', foundingCoach: false, lines: [] });
      },
    },
  });
  await page.goto('/me');
  const place = page.locator('app-client-tabs a[href="/messages"]');
  await expect(place.locator('svg.drawing')).toBeVisible();
  await expect(place.locator('.disc')).toHaveCount(0);
  expect(coachReads).toBe(0);
});

// ---------- The plate (UI plan R7.2b, §5 M0 "The plate", "The plate drawn flat", "Its looks") ----------

const SESSION = '00000000-0000-4000-8000-00000000b001';
const WORKOUT = 'Upper Body — Strength B';

/** The plate's look, name and address now. */
function plateNow(page: Page) {
  return page.evaluate(() => {
    const link = document.querySelector<HTMLAnchorElement>('app-client-tabs a.plate')!;
    const round = getComputedStyle(link.querySelector('.round')!).display !== 'none';
    return {
      look: link.dataset['look'],
      name: link.getAttribute('aria-label'),
      href: link.getAttribute('href'),
      current: link.getAttribute('aria-current'),
      round,
      word: link.querySelector('.round text')?.textContent ?? null,
      arc: link.querySelector('.p-arc') !== null,
    };
  });
}

/** The plate's, the dock's and the host's boxes, and the height the host publishes. */
function geometry(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('app-client-tabs')!;
    const box = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height, bottom: y + height, centre: x + width / 2 };
    };
    return {
      host: box(host),
      dock: box(host.querySelector('nav.client-tabs')!),
      plate: box(host.querySelector('a.plate')!),
      published: parseFloat(
        document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size'),
      ),
    };
  });
}

/** The plate's label where it is drawn flat (§5 M0, "The plate drawn flat"). */
const FLAT_LABELS: Record<string, string> = {
  start: 'Start',
  today: 'Today',
  continue: 'Continue',
  done: 'Done',
  quiet: 'Today',
  bare: 'Today',
};

/** Waits for Today's card, or for the plate's look elsewhere. */
async function settled(page: Page, address: string, look: string) {
  if (address.split('?')[0] === '/') {
    await expect(page.locator('#today-training-heading')).toBeVisible();
  }
  await expect(plate(page)).toHaveAttribute('data-look', look);
}

const LOOKS: {
  name: string;
  day: DayName;
  at: string;
  look: string;
  label?: string;
  href?: string;
  current?: boolean;
  word?: string | null;
  arc?: boolean;
}[] = [
  {
    name: 'start',
    day: 'due',
    at: '/',
    look: 'start',
    label: `Start workout: ${WORKOUT}`,
    href: `/training/today?sessionId=${SESSION}`,
    current: false,
    word: 'Start',
  },
  {
    name: 'today-due',
    day: 'due',
    at: '/me',
    look: 'today',
    label: `Today: ${WORKOUT} is due`,
    href: '/',
    word: 'Today',
  },
  {
    name: 'continue',
    day: 'begun',
    at: '/',
    look: 'continue',
    label: `Continue workout: ${WORKOUT}, 4 of 10 sets logged`,
    href: `/training/today?sessionId=${SESSION}`,
    current: false,
    word: 'Continue',
    arc: true,
  },
  {
    name: 'today-begun',
    day: 'begun',
    at: '/me',
    look: 'today',
    label: `Today: ${WORKOUT}, in progress`,
    href: '/',
    word: 'Today',
    arc: true,
  },
  {
    name: 'done-today',
    day: 'done',
    at: '/',
    look: 'done',
    label: 'Today: workout done',
    current: true,
    word: null,
  },
  { name: 'done-elsewhere', day: 'done', at: '/me', look: 'done', href: '/', word: null },
  {
    name: 'quiet-today',
    day: 'rest',
    at: '/',
    look: 'quiet',
    label: 'Today',
    current: true,
    word: null,
  },
  { name: 'quiet-elsewhere', day: 'rest', at: '/me', look: 'quiet', label: 'Today', word: 'Today' },
];

for (const mode of ['light', 'dark'] as const) {
  for (const look of LOOKS) {
    test(`${mode}: the plate's ${look.name} look at 390 px, with its name and its address`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const address = `${look.at}?mode=${mode}`;
      await openAsClient(page, address, { day: look.day });
      await settled(page, address, look.look);
      const now = await plateNow(page);
      expect.soft(now.round).toBe(true);
      if (look.label) expect.soft(now.name).toBe(look.label);
      if (look.href) expect.soft(now.href).toBe(look.href);
      if (look.current !== undefined) expect.soft(now.current).toBe(look.current ? 'page' : null);
      if (look.word !== undefined) expect.soft(now.word).toBe(look.word);
      expect.soft(now.arc).toBe(look.arc === true);
      await waitForFonts(page);
      await page.screenshot({
        path: test.info().outputPath(`plate-${look.name}-${mode}-390.png`),
        clip: { x: 0, y: 844 - 220, width: 390, height: 220 },
      });
      // The same look drawn flat on a 320 px phone: a place in the row, its word as a label.
      await page.setViewportSize({ width: 320, height: 844 });
      await expect.poll(async () => (await plateNow(page)).round).toBe(false);
      const flat = await plate(page).evaluate((link) => ({
        label: link.querySelector('.flat .label')?.textContent?.trim(),
        filled: getComputedStyle(link.querySelector('.flat')!, '::before').content !== 'none',
      }));
      expect.soft(flat.label).toBe(FLAT_LABELS[look.look]);
      expect.soft(flat.filled).toBe(['start', 'today', 'continue'].includes(look.look));
      await page.screenshot({
        path: test.info().outputPath(`plate-${look.name}-${mode}-320-flat.png`),
        clip: { x: 0, y: 844 - 160, width: 320, height: 160 },
      });
    });
  }

  test(`${mode}: the bare plate while the day is not known`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await openAsClient(page, `/me?mode=${mode}`, { holdDay: held });
    await expect(places(page)).toHaveCount(5);
    expect(await plateNow(page)).toMatchObject({
      look: 'bare',
      name: 'Today',
      href: '/',
      word: null,
      round: true,
    });
    await waitForFonts(page);
    await page.screenshot({
      path: test.info().outputPath(`plate-bare-${mode}-390.png`),
      clip: { x: 0, y: 844 - 220, width: 390, height: 220 },
    });
    release();
    await settled(page, '/me', 'quiet');
  });
}

for (const look of [
  { name: 'start', day: 'due' as const, at: '/', look: 'start' },
  { name: 'continue', day: 'begun' as const, at: '/', look: 'continue' },
  { name: 'tick', day: 'done' as const, at: '/', look: 'done' },
  { name: 'quiet', day: 'rest' as const, at: '/me', look: 'quiet' },
]) {
  test(`the plate's ${look.name} look at 390 px matches its baseline`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, look.at, { day: look.day });
    await settled(page, look.at, look.look);
    await waitForFonts(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('app-client-tabs')).toHaveScreenshot(`plate-${look.name}-390.png`);
  });
}

const SIZES: {
  name: string;
  width: number;
  height: number;
  text: number;
  round: boolean;
}[] = [
  { name: '390 px', width: 390, height: 844, text: 100, round: true },
  { name: '360 px', width: 360, height: 844, text: 100, round: true },
  { name: '1440 px', width: 1440, height: 900, text: 100, round: true },
  { name: '320 px', width: 320, height: 844, text: 100, round: false },
  { name: '390 px at 150 % text', width: 390, height: 844, text: 150, round: false },
  { name: '390 px at 200 % text', width: 390, height: 844, text: 200, round: false },
  { name: '844 × 390', width: 844, height: 390, text: 100, round: false },
  { name: '1440 px at 200 % text', width: 1440, height: 900, text: 200, round: true },
];

test('round where the dock has room, flat elsewhere, and the published height reaches the plate’s top only while it is round', async ({
  page,
}) => {
  test.slow();
  await openAsClient(page, '/', { day: 'due' });
  await settled(page, '/', 'start');
  await waitForFonts(page);
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.evaluate((text) => {
      document.documentElement.style.fontSize = text === 100 ? '' : `${text}%`;
    }, size.text);
    // The host's observer writes the height after the next frame.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 50))),
    );
    const now = await plateNow(page);
    const box = await geometry(page);
    expect.soft(now.round, size.name).toBe(size.round);
    // The host's height is what it publishes.
    expect.soft(Math.abs(box.published - box.host.height), size.name).toBeLessThanOrEqual(0.5);
    if (size.round) {
      // The plate's top is the host's top: the rise is in the published height.
      expect.soft(Math.abs(box.plate.y - box.host.y), size.name).toBeLessThanOrEqual(1);
      expect.soft(box.plate.y, size.name).toBeLessThan(box.dock.y - 20);
      const rem = size.text === 200 ? 32 : 16;
      expect.soft(Math.round(box.plate.width), size.name).toBe(5.5 * rem);
      if (size.width === 390) expect.soft(Math.round(box.published), size.name).toBe(111);
    } else {
      // Flat: no rise. The host is the dock and the gap under it.
      expect.soft(Math.abs(box.host.y - box.dock.y), size.name).toBeLessThanOrEqual(1);
      expect.soft(Math.round(box.published - box.dock.height), size.name).toBe(14);
      // The plate is a place in the dock's row, nothing outside it.
      expect.soft(box.plate.y, size.name).toBeGreaterThanOrEqual(box.dock.y - 1);
      expect.soft(box.plate.bottom, size.name).toBeLessThanOrEqual(box.dock.bottom + 1);
      if (size.width === 320 || size.height === 390) {
        expect.soft(Math.round(box.published), size.name).toBe(80);
      }
    }
    expect.soft(await measure(page), size.name).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`plate-${size.name.replace(/[^a-z0-9]+/gi, '-')}.png`),
    });
  }
});

// Round only: five places draw the plate flat (the next test).
for (const set of SETS.filter((set) => !set.flat)) {
  test(`${set.name}: the plate stands at the dock’s centre with nothing under it, both directions`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/me', {
      without: set.without,
      day: 'due',
      membership: set.membership,
      extra: set.extra,
    });
    await expect(places(page)).toHaveCount(set.count);
    await settled(page, '/me', 'today');
    for (const direction of ['ltr', 'rtl'] as const) {
      if (direction === 'rtl') await useRtl(page);
      await waitForFonts(page);
      const box = await geometry(page);
      expect.soft(Math.abs(box.plate.centre - box.dock.centre), set.name).toBeLessThanOrEqual(1);
      // It stands about 31 px above the dock's top.
      expect.soft(Math.round(box.dock.y - box.plate.y), set.name).toBe(31);
      const hits = await page.evaluate(
        ({ x, top, bottom }) => {
          const inPlate = (y: number) =>
            document.elementFromPoint(x, y)?.closest('a.plate') !== null;
          return [inPlate(top + 6), inPlate((top + bottom) / 2), inPlate(bottom - 6)];
        },
        { x: box.plate.centre, top: box.plate.y, bottom: box.plate.bottom },
      );
      expect.soft(hits, set.name).toEqual([true, true, true]);
      // "Before" is the left, or the right on a right-to-left page.
      const sides = await page.evaluate(() => {
        const nav = document.querySelector('app-client-tabs nav')!;
        const plateBox = nav.querySelector('a.plate')!.getBoundingClientRect();
        return [...nav.querySelectorAll(':scope > ul')].map((list) => {
          const listBox = list.getBoundingClientRect();
          return listBox.right <= plateBox.left + 1
            ? 'left'
            : listBox.left >= plateBox.right - 1
              ? 'right'
              : 'under';
        });
      });
      const before = direction === 'ltr' ? 'left' : 'right';
      const after = direction === 'ltr' ? 'right' : 'left';
      expect.soft(sides, set.name).toEqual(set.count === 2 ? [after] : [before, after]);
      expect.soft(await measure(page), set.name).toEqual([]);
      await page.screenshot({
        path: test.info().outputPath(`plate-${direction}-${set.count}-places.png`),
        clip: { x: 0, y: 844 - 200, width: 390, height: 200 },
      });
    }
  });
}

test('a trainee’s five places: the plate is drawn flat, a place in the row in the dock’s order, both directions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me', {
    day: 'due',
    membership: HOUSE,
    extra: TRAINEE_WITH_EVERYTHING,
  });
  await expect(places(page)).toHaveCount(6);
  await settled(page, '/me', 'today');
  for (const direction of ['ltr', 'rtl'] as const) {
    if (direction === 'rtl') await useRtl(page);
    await waitForFonts(page);
    await expect(plate(page).locator('.round')).toBeHidden();
    await expect(plate(page).locator('.flat')).toBeVisible();
    // Row by row in the page's direction: the places before, the plate, the places after.
    const order = await places(page).evaluateAll(
      (links, rtl) =>
        links
          .map((link) => {
            const box = link.getBoundingClientRect();
            return {
              href: link.getAttribute('href'),
              middle: box.top + box.height / 2,
              start: rtl ? -box.right : box.left,
            };
          })
          .sort((one, other) =>
            Math.abs(one.middle - other.middle) < 8
              ? one.start - other.start
              : one.middle - other.middle,
          )
          .map((item) => item.href),
      direction === 'rtl',
    );
    expect
      .soft(order, direction)
      .toEqual([
        '/training/program',
        '/training/house-programs',
        '/',
        '/food',
        '/progress/dashboard',
        '/messages',
      ]);
    expect.soft(await measure(page), direction).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`plate-flat-${direction}-five-places.png`),
      clip: { x: 0, y: 844 - 200, width: 390, height: 200 },
    });
  }
});

/** Every letter of the rim's word has a place on its path, inside the plate. */
function rimLetters(page: Page) {
  return page.evaluate(() => {
    const text = document.querySelector<SVGTextElement>('app-client-tabs a.plate .round text')!;
    const count = text.getNumberOfChars();
    const placed: boolean[] = [];
    for (let index = 0; index < count; index++) {
      const extent = text.getExtentOfChar(index);
      placed.push(
        extent.width > 0 &&
          extent.height > 0 &&
          extent.x >= 0 &&
          extent.y >= 0 &&
          extent.x + extent.width <= 88 &&
          extent.y + extent.height <= 88,
      );
    }
    return {
      word: text.textContent,
      count,
      placed,
      capitals: getComputedStyle(text).textTransform,
    };
  });
}

for (const [day, at, word, look] of [
  ['due', '/', 'Start', 'start'],
  ['due', '/me', 'Today', 'today'],
  ['begun', '/', 'Continue', 'continue'],
] as const) {
  test(`every letter of ${word.toUpperCase()} has a place on the rim, both directions, also at 1440 px with 200 % text`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, at, { day });
    await settled(page, at, look);
    await waitForFonts(page);
    for (const direction of ['ltr', 'rtl'] as const) {
      await page.evaluate((dir) => (document.documentElement.dir = dir), direction);
      for (const [width, height, text] of [
        [390, 844, 100],
        [1440, 900, 200],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`;
        }, text);
        const letters = await rimLetters(page);
        const where = `${direction} ${width} px ${text} %`;
        expect.soft(letters.word, where).toBe(word);
        expect.soft(letters.capitals, where).toBe('uppercase');
        expect.soft(letters.count, where).toBe(word.length);
        expect.soft(letters.placed, where).toEqual(word.split('').map(() => true));
        const box = await plate(page).boundingBox();
        expect.soft(Math.round(box!.width), where).toBe(text === 200 ? 176 : 88);
      }
    }
  });
}

// ---------- The dock's ground over the pages a tester found covered (trainee fix plan CX09) ----------

/** A month of Max and four weeks of Pro, on sale with asks open, as `GET /api/house-plans/me` lists them. */
const MAX_OFFER = '00000000-0000-4000-8000-0000000000e3';
const ON_SALE = {
  today: '2026-09-21',
  asksOpen: true,
  whishNumber: '+961 70 123456',
  plans: [
    {
      offerId: MAX_OFFER,
      productId: '00000000-0000-4000-8000-0000000000e4',
      tier: 'Max',
      name: 'Max',
      description:
        'TB Gym coaches you: your program, your food, a check-in each week and messages.',
      optionLabel: '4 weeks',
      priceAmount: 60,
      priceCurrency: 'USD',
      durationCount: 4,
      durationUnit: 'Week',
      features: ['Training', 'Nutrition', 'CheckIns', 'Messaging'],
      placeOpen: true,
    },
    {
      offerId: '00000000-0000-4000-8000-0000000000e1',
      productId: '00000000-0000-4000-8000-0000000000e0',
      tier: 'ProPlus',
      name: 'Pro',
      description:
        'A program TB Gym writes for you, changed every block, and a check-in each week.',
      optionLabel: '4 weeks',
      priceAmount: 47.5,
      priceCurrency: 'USD',
      durationCount: 4,
      durationUnit: 'Week',
      features: ['Training', 'CheckIns'],
    },
  ],
  asks: [],
  contact: null,
};

/**
 * The pages the coachless review found a control under the dock on, each as a trainee on Free: Today with
 * the first-run card ("Save", "Not now"; a trainee whom Max coaches since CX13c1, the card being theirs
 * alone), Membership with Max's price row, and Training with a program (the
 * testers' "TB Gym’s programs" went to the dock's Programs place in CX16b, so its last finished workout,
 * now the page's last control). `look` is the plate's on a session day; `ready` waits for the page;
 * `controls` are the testers' controls.
 */
const COVERED: {
  name: string;
  address: string;
  look: string;
  extra: Record<string, (route: Route) => Promise<void>>;
  ready: (page: Page) => Promise<void>;
  controls: (page: Page) => Locator[];
}[] = [
  {
    name: 'Today with the first-run card',
    address: '/',
    look: 'start',
    extra: {
      ...ON_FREE,
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, newTraineeProfile({ coachedByTheHouse: true, healthStepOpen: true })),
    },
    ready: (page) =>
      expect(page.getByRole('heading', { name: 'Three quick questions', level: 2 })).toBeVisible(),
    controls: (page) => [
      page.locator('app-today-first-run').getByRole('button', { name: 'Save', exact: true }),
      page.locator('app-today-first-run').getByRole('button', { name: 'Not now', exact: true }),
    ],
  },
  {
    name: 'Membership with Max’s price',
    address: '/plan',
    look: 'today',
    extra: {
      ...ON_FREE,
      'GET /api/house-plans/me': (route: Route) => json(route, 200, ON_SALE),
    },
    ready: (page) =>
      expect(page.getByRole('heading', { name: 'Membership', level: 1 })).toBeVisible(),
    controls: (page) => [page.locator(`li.option[data-offer="${MAX_OFFER}"]`)],
  },
  {
    name: 'Training with a program',
    address: '/training/program',
    look: 'today',
    extra: {
      ...ON_FREE,
      'GET /api/training/me/program': (route: Route) => json(route, 200, programView()),
      'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
    },
    ready: (page) => expect(page.locator('a[data-open-workout]').last()).toBeVisible(),
    controls: (page) => [page.locator('a[data-open-workout]').last()],
  },
];

/** A page of `COVERED`, opened as a trainee of the house on a session day, drawn whole with its dock. */
async function openCovered(page: Page, scene: (typeof COVERED)[number]) {
  await openAsClient(page, scene.address, { day: 'due', membership: HOUSE, extra: scene.extra });
  await scene.ready(page);
  await settled(page, scene.address, scene.look);
  await waitForFonts(page);
}

for (const [address, look] of [
  ['/', 'start'],
  ['/me', 'today'],
] as const) {
  test(`on ${address} the page’s last row ends at or above the plate’s top`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, address, { day: 'due' });
    await settled(page, address, look);
    expect(await lastRowAndPlate(page)).toMatchObject({ above: true });
  });
}

for (const scene of COVERED.slice(1)) {
  test(`on ${scene.name} the page’s last row ends at or above the plate’s top`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openCovered(page, scene);
    expect(await lastRowAndPlate(page)).toMatchObject({ above: true });
  });
}

/** At the page's end: the lowest edge of anything drawn in <main>, and whether it stands above the plate. */
async function lastRowAndPlate(page: Page) {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  return page.evaluate(() => {
    const main = document.querySelector('main')!;
    const last = [...main.querySelectorAll<HTMLElement>('*')]
      .filter((element) => element.getClientRects().length > 0)
      .reduce((lowest, element) => Math.max(lowest, element.getBoundingClientRect().bottom), 0);
    const top = document.querySelector('app-client-tabs a.plate')!.getBoundingClientRect().top;
    return { last, top, above: last <= top + 1 };
  });
}

/**
 * Every link, button and form control of the page whose box meets the dock's host and shows there: a
 * point of the meeting (a 3 × 3 grid) that finds the page rather than the dock's ground.
 */
function shownBesideTheDock(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector<HTMLElement>('app-client-tabs')!;
    const ground = host.getBoundingClientRect();
    const shown: string[] = [];
    const controls = document.querySelectorAll<HTMLElement>(
      'main :is(a[href], button, input, select, textarea, summary, [role="button"], [tabindex="0"])',
    );
    for (const control of controls) {
      for (const rect of control.getClientRects()) {
        const top = Math.max(rect.top, ground.top, 0);
        const bottom = Math.min(rect.bottom, ground.bottom, innerHeight);
        const left = Math.max(rect.left, ground.left, 0);
        const right = Math.min(rect.right, ground.right, innerWidth);
        if (bottom - top < 1 || right - left < 1) continue;
        const misses = [0.1, 0.5, 0.9].flatMap((down) =>
          [0.1, 0.5, 0.9].filter((across) => {
            const found = document.elementFromPoint(
              left + (right - left) * across,
              top + (bottom - top) * down,
            );
            return !found || !host.contains(found);
          }),
        );
        if (misses.length > 0) {
          const name = (control.getAttribute('aria-label') ?? control.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 40);
          shown.push(`${control.tagName.toLowerCase()} "${name}" at ${Math.round(top)} px`);
        }
      }
    }
    return shown;
  });
}

const GROUND_SIZES = [
  { name: '390 × 844', width: 390, height: 844, text: 100 },
  { name: '360 × 800 at 200 % text', width: 360, height: 800, text: 200 },
  { name: '1440 × 900', width: 1440, height: 900, text: 100 },
  { name: '1920 × 1080', width: 1920, height: 1080, text: 100 },
] as const;

for (const scene of COVERED) {
  for (const size of GROUND_SIZES) {
    for (const mode of ['light', 'dark'] as const) {
      test(`${scene.name} at ${size.name}, ${mode}: no control shows beside or under the dock, and each is scrolled wholly above its ground`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: mode });
        await page.setViewportSize({ width: size.width, height: size.height });
        await openCovered(page, scene);
        if (size.text !== 100) {
          await page.evaluate((text) => {
            document.documentElement.style.fontSize = `${text}%`;
          }, size.text);
        }
        await expect(places(page).nth(1)).toBeVisible();
        expect(await groundPoints(page).then((found) => found.ground)).toBe(await pageTone(page));

        // At first paint, a third and two thirds of the way down, and at the page's end.
        for (const share of [0, 1 / 3, 2 / 3, 1]) {
          await page.evaluate((share) => {
            const room = document.documentElement.scrollHeight - innerHeight;
            window.scrollTo(0, Math.round(room * share));
          }, share);
          expect
            .soft(await shownBesideTheDock(page), `scrolled ${Math.round(share * 100)} %`)
            .toEqual([]);
        }

        // The testers' controls: reached by scrolling, and then wholly above the ground.
        for (const control of scene.controls(page)) {
          await control.evaluate((element) => element.scrollIntoView({ block: 'nearest' }));
          const box = await control.boundingBox();
          const ground = await page.locator('app-client-tabs').boundingBox();
          expect(box, String(control)).not.toBeNull();
          // Within a pixel each way: 200 % text lays boxes out in fractions of one.
          expect(box!.y).toBeGreaterThanOrEqual(-1);
          expect(box!.y + box!.height).toBeLessThanOrEqual(ground!.y + 1);
        }
        if (size.width === 390 && mode === 'light') {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({
            path: test.info().outputPath(`ground-${scene.address.replace(/\W+/g, '-')}-390.png`),
          });
        }
      });
    }
  }
}

test('the keyboard reaches the places before the plate, the plate, then the places after it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me', { day: 'due' });
  await settled(page, '/me', 'today');
  await page.locator('app-client-tabs a[href="/training/program"]').focus();
  const stops = [await page.evaluate(() => document.activeElement?.getAttribute('href'))];
  for (let index = 0; index < 4; index++) {
    await page.keyboard.press('Tab');
    stops.push(await page.evaluate(() => document.activeElement?.getAttribute('href')));
  }
  expect(stops).toEqual([
    '/training/program',
    '/nutrition/today',
    '/',
    '/progress/dashboard',
    '/messages',
  ]);
});

test.describe('the plate on Training', () => {
  const TRAINING = {
    'GET /api/training/me/program': (route: Route) => json(route, 200, programView()),
    'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
  };

  test('with a workout begun, a tap on the plate on Training lands on Today, where it reads CONTINUE', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/training/program', { day: 'begun', extra: TRAINING });
    await settled(page, '/training/program', 'today');
    expect(await plateNow(page)).toMatchObject({ href: '/', arc: true, word: 'Today' });
    await plate(page).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('#today-training-heading')).toHaveText(WORKOUT);
    await expect(plate(page)).toHaveAttribute('data-look', 'continue');
  });

  test('the quiet plate on Training reads TODAY, at 4.5:1 on its disc', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/training/program', { day: 'rest', extra: TRAINING });
    await settled(page, '/training/program', 'quiet');
    await waitForFonts(page);
    const colours = await page.evaluate(() => {
      const toHex = (value: string) => {
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.fillStyle = value;
        return canvas.fillStyle;
      };
      const link = document.querySelector('app-client-tabs a.plate')!;
      return {
        word: toHex(getComputedStyle(link.querySelector('text.p-word')!).fill),
        disc: toHex(getComputedStyle(link.querySelector('.p-quiet')!).fill),
        text: link.querySelector('text.p-word')!.textContent,
      };
    });
    expect(colours.text).toBe('Today');
    expect(contrast(colours.word, colours.disc)).toBeGreaterThanOrEqual(4.5);
  });

  test('a cold start on Training as a coach’s client asks for the day and the upcoming week once each, for the dock', async ({
    page,
  }) => {
    const calls: string[] = [];
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/training/program', { day: 'due', extra: TRAINING, calls });
    await settled(page, '/training/program', 'today');
    await page.waitForLoadState('networkidle');
    expect(calls.filter((path) => path === '/api/training/me/today')).toHaveLength(1);
    expect(calls.filter((path) => path === '/api/training/me/upcoming')).toHaveLength(1);
  });
});

test.describe('the plate on TB Gym’s starter (the trainee fix plan’s CX14b)', () => {
  const DAY_A = starterSessionId(1, 'Day A');
  const PAGE = `/training/house-sessions/${DAY_A}`;
  /** Day A's page before it starts (CX11b1), its goblet squat's demo a picture. */
  const SESSION_PAGE = {
    [`GET /api/training/me/house-sessions/${DAY_A}`]: (route: Route) =>
      json(route, 200, houseSessionView()),
    ...houseWorkspace(TODAY),
    ...demoHandlers(Buffer.alloc(0), [pictureGrant('00000000-0000-4000-8000-00000000ad01')]),
  };

  test('START on a starter’s day opens the session’s page and starts nothing; TODAY off Today leads back', async ({
    page,
  }) => {
    const writes: string[] = [];
    page.on('request', (request) => {
      if (request.method() !== 'GET') writes.push(new URL(request.url()).pathname);
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', {
      membership: HOUSE,
      day: 'starter',
      extra: { ...ON_FREE, ...SHELF, ...SESSION_PAGE },
    });
    await settled(page, '/', 'start');
    expect(await plateNow(page)).toMatchObject({
      href: PAGE,
      name: 'Start workout: Day A',
      word: 'Start',
      current: null,
    });
    // The card's name opens the same page.
    await expect(page.locator('#today-training-heading a.today-open')).toHaveAttribute(
      'href',
      PAGE,
    );

    await plate(page).click();
    await expect(page).toHaveURL(PAGE);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(writes.filter((path) => path.startsWith('/api/training/'))).toEqual([]);
    // On the session's page, as on every page but Today, the plate reads TODAY and leads back.
    await expect(plate(page)).toHaveAttribute('data-look', 'today');
    expect(await plateNow(page)).toMatchObject({ href: '/', name: 'Today: Day A is due' });

    await dock(page).getByRole('link', { name: 'Programs', exact: true }).click();
    await expect(page).toHaveURL('/training/house-programs');
    await expect(plate(page)).toHaveAttribute('data-look', 'today');
    await plate(page).click();
    await expect(page).toHaveURL('/');
    await settled(page, '/', 'start');
  });
});

// ---------- The plate's day letters and the week's ring (the trainee fix plan's CX14c) ----------

test.describe('the plate’s day letters and the week’s ring (the trainee fix plan’s CX14c)', () => {
  /** A trainee of TB Gym's own space on Free, whose dock is Training · plate · Programs, Progress. */
  const TRAINEE = { membership: HOUSE, extra: { ...ON_FREE, ...SHELF } };
  const PROGRAMS = '/training/house-programs';
  const TRAINING = {
    'GET /api/training/me/program': (route: Route) => json(route, 200, programView()),
    'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
  };

  const SCENES = [
    { name: 'next', day: 'starter-next', at: '/', look: 'next', current: 'page', word: 'Thu' },
    {
      name: 'next-elsewhere',
      day: 'starter-next',
      at: PROGRAMS,
      look: 'next',
      current: null,
      word: 'Thu',
    },
    { name: 'week', day: 'starter-week', at: '/', look: 'week', current: 'page', word: null },
    {
      name: 'week-elsewhere',
      day: 'starter-week',
      at: PROGRAMS,
      look: 'week',
      current: null,
      word: null,
    },
  ] as const;
  const NAMES = { next: 'Thursday: your next session', week: 'Today: week done' } as const;
  const FLAT = { next: 'Thu', week: 'Done' } as const;

  for (const mode of ['light', 'dark'] as const) {
    for (const scene of SCENES) {
      test(`${mode}: the ${scene.name} look at 390 px, then flat at 320 px, at 200 % text and at 844 × 390, both directions`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const address = `${scene.at}?mode=${mode}`;
        await openAsClient(page, address, { ...TRAINEE, day: scene.day });
        await settled(page, address, scene.look);
        expect(await plateNow(page)).toMatchObject({
          name: NAMES[scene.look],
          href: '/',
          current: scene.current,
          round: true,
          word: scene.word,
          arc: false,
        });
        await waitForFonts(page);
        expect.soft(await measure(page)).toEqual([]);
        await page.screenshot({
          path: test.info().outputPath(`plate-${scene.name}-${mode}-390.png`),
          clip: { x: 0, y: 844 - 220, width: 390, height: 220 },
        });
        for (const [width, height, text] of [
          [320, 844, 100],
          [390, 844, 200],
          [844, 390, 100],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`;
          }, text);
          for (const direction of ['ltr', 'rtl'] as const) {
            await page.evaluate((dir) => (document.documentElement.dir = dir), direction);
            const where = `${width} × ${height} at ${text} %, ${direction}`;
            await expect.poll(async () => (await plateNow(page)).round, where).toBe(false);
            const flat = await plate(page).evaluate((link) => ({
              label: link.querySelector('.flat .label')?.textContent?.trim(),
              filled: getComputedStyle(link.querySelector('.flat')!, '::before').content !== 'none',
            }));
            expect.soft(flat, where).toEqual({ label: FLAT[scene.look], filled: false });
            expect.soft(await measure(page), where).toEqual([]);
            await expectNoHorizontalOverflow(page);
          }
          await page.screenshot({
            path: test
              .info()
              .outputPath(`plate-${scene.name}-${mode}-${width}x${height}-${text}.png`),
          });
          await page.evaluate(() => (document.documentElement.dir = 'ltr'));
        }
      });
    }
  }

  for (const look of ['next', 'week'] as const) {
    test(`the plate's ${look} look at 390 px matches its baseline`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openAsClient(page, '/', {
        ...TRAINEE,
        day: look === 'next' ? 'starter-next' : 'starter-week',
      });
      await settled(page, '/', look);
      await waitForFonts(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(page.locator('app-client-tabs')).toHaveScreenshot(`plate-${look}-390.png`);
    });
  }

  test('every letter of the seven day words has a place on the rim, both directions, also at 1440 px with 200 % text', async ({
    page,
  }) => {
    test.slow();
    // Each day two days after the day read's date, off Today, so the store reads the pair afresh on each load.
    let next = '2026-09-21';
    const before = (date: string) =>
      new Date(Date.parse(`${date}T12:00:00Z`) - 2 * 86_400_000).toISOString().slice(0, 10);
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, PROGRAMS, {
      ...TRAINEE,
      day: 'starter-next',
      extra: {
        ...TRAINEE.extra,
        'GET /api/training/me/today': (route: Route) =>
          json(route, 200, { ...DAYS['starter-next'].day, localDate: before(next) }),
        'GET /api/training/me/upcoming': (route: Route) =>
          json(route, 200, {
            ...STARTER_NEXT_UPCOMING,
            localDate: before(next),
            nextSession: { ...STARTER_NEXT_UPCOMING.nextSession, date: next },
          }),
      },
    });
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    for (const [index, word] of days.entries()) {
      next = `2026-09-${21 + index}`;
      if (index > 0) await page.reload();
      await settled(page, PROGRAMS, 'next');
      await waitForFonts(page);
      for (const direction of ['ltr', 'rtl'] as const) {
        await page.evaluate((dir) => (document.documentElement.dir = dir), direction);
        for (const [width, height, text] of [
          [390, 844, 100],
          [1440, 900, 200],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`;
          }, text);
          const letters = await rimLetters(page);
          const where = `${word} ${direction} ${width} px ${text} %`;
          expect.soft(letters.word, where).toBe(word);
          expect.soft(letters.capitals, where).toBe('uppercase');
          expect.soft(letters.placed, where).toEqual([true, true, true]);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => (document.documentElement.style.fontSize = ''));
      }
      await page.evaluate(() => (document.documentElement.dir = 'ltr'));
    }
  });

  for (const brand of BRANDS) {
    for (const mode of ['light', 'dark'] as const) {
      test(`${brand.name} ${mode}: the day's word 4.5:1 on the night disc, the full ring 3:1 against the disc and the dock`, async ({
        page,
      }) => {
        let look: 'starter-next' | 'starter-week' = 'starter-next';
        const query = new URLSearchParams({ mode });
        if (brand.query) query.set('brand', brand.query);
        await page.setViewportSize({ width: 390, height: 844 });
        await openAsClient(page, `${PROGRAMS}?${query}`, {
          membership: brand.brandColor
            ? { ...HOUSE, brandColor: brand.brandColor, accentColor: brand.accentColor }
            : HOUSE,
          extra: {
            ...TRAINEE.extra,
            'GET /api/training/me/today': (route: Route) => json(route, 200, DAYS[look].day),
            'GET /api/training/me/upcoming': (route: Route) =>
              json(route, 200, DAYS[look].upcoming),
          },
        });
        await settled(page, PROGRAMS, 'next');
        const colours = () =>
          page.evaluate(() => {
            const canvas = document.createElement('canvas').getContext('2d')!;
            const toHex = (value: string) => {
              canvas.fillStyle = '#000000';
              canvas.fillStyle = value;
              return canvas.fillStyle;
            };
            const link = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
            const style = (selector: string) => {
              const element = link.querySelector(selector);
              return element === null ? null : getComputedStyle(element);
            };
            return {
              word: style('text.p-word') ? toHex(style('text.p-word')!.fill) : null,
              next: style('.p-next') ? toHex(style('.p-next')!.fill) : null,
              rim: style('.p-next') ? toHex(style('.p-next')!.stroke) : null,
              night: style('.p-night') ? toHex(style('.p-night')!.fill) : null,
              ring: style('.p-week') ? toHex(style('.p-week')!.stroke) : null,
              dock: toHex(
                getComputedStyle(document.querySelector('app-client-tabs nav.client-tabs')!)
                  .backgroundColor,
              ),
            };
          });
        const next = await colours();
        expect.soft(contrast(next.next!, next.word!), 'day word').toBeGreaterThanOrEqual(4.5);
        expect.soft(contrast(next.next!, next.rim!), 'solid rim').toBeGreaterThanOrEqual(3);

        look = 'starter-week';
        await page.reload();
        await settled(page, PROGRAMS, 'week');
        const week = await colours();
        expect
          .soft(contrast(week.night!, week.ring!), 'ring on the disc')
          .toBeGreaterThanOrEqual(3);
        expect.soft(contrast(week.dock, week.ring!), 'ring on the dock').toBeGreaterThanOrEqual(3);
      });
    }
  }

  test('a reload on Training after a workout of one’s own shows the tick (B21); a coach’s client’s rest day stays quiet', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/training/program', {
      ...TRAINEE,
      day: 'logger-done',
      extra: { ...TRAINEE.extra, ...TRAINING },
    });
    await settled(page, '/training/program', 'done');
    await page.reload();
    await settled(page, '/training/program', 'done');
    expect(await plateNow(page)).toMatchObject({ name: 'Today: workout done', href: '/' });

    // A coach's client's day read carries no `week`: their rest day, a session two days on, keeps the quiet plate.
    await openAsClient(page, '/training/program', { day: 'rest', extra: TRAINING });
    await settled(page, '/training/program', 'quiet');
    expect(await plateNow(page)).toMatchObject({ name: 'Today', word: 'Today' });
  });

  test('axe and the target-size check pass on both looks at 390 px', async ({ page }) => {
    for (const day of ['starter-next', 'starter-week'] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await openAsClient(page, PROGRAMS, { ...TRAINEE, day });
      await settled(page, PROGRAMS, day === 'starter-next' ? 'next' : 'week');
      await waitForFonts(page);
      const result = await new AxeBuilder({ page })
        .include('app-client-tabs')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        (await personFacing(page, result.violations)).map((violation) => violation.id),
        day,
      ).toEqual([]);
    }
  });
});

// ---------- The dinner face (the trainee fix plan's CX18) ----------

test.describe('the dinner face (the trainee fix plan’s CX18)', () => {
  /** A trainee of TB Gym's own space on Free, whose dock is Training, Programs · plate · Food, Progress. */
  const TRAINEE = { membership: HOUSE, extra: { ...ON_FREE, ...SHELF } };
  const PROGRAMS = '/training/house-programs';
  const TRAINING = {
    'GET /api/training/me/program': (route: Route) => json(route, 200, programView()),
    'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
  };
  /** The turn's front has gone: the face alone is drawn. */
  const turned = (page: Page) =>
    expect(page.locator('app-client-tabs app-today-plate .leaving')).toHaveCount(0);
  /** The plate's running animations: their names, without the component's scoping. */
  const plateMoves = (page: Page) =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((animation) => {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          return target instanceof Element && target.closest('app-today-plate') !== null;
        })
        .map((animation) =>
          animation instanceof CSSAnimation
            ? animation.animationName.replace(/^.*?(tb-plate-\w+)$/, '$1')
            : 'transition',
        ),
    );
  /** Holds every move of the plate at its start, so it is seen to run. */
  const holdMoves = (page: Page) =>
    page.evaluate(() => {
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

  const SCENES = [
    {
      name: 'dinner',
      day: 'starter-dinner',
      at: '/',
      extra: TRAINEE.extra,
      title: 'Sahtein: open Food',
      href: '/food',
      word: 'Sahtein',
      flat: 'Sahtein',
    },
    {
      name: 'dinner-elsewhere',
      day: 'starter-dinner',
      at: PROGRAMS,
      extra: TRAINEE.extra,
      title: 'Today: rest day',
      href: '/',
      word: 'Today',
      flat: 'Today',
    },
    {
      // Max's dock: Training, Food · plate · Progress, Messages.
      name: 'dinner-max',
      day: 'starter-dinner',
      at: '/',
      extra: { ...ON_MAX },
      title: 'Sahtein: open Food',
      href: '/food',
      word: 'Sahtein',
      flat: 'Sahtein',
    },
    {
      // A logger's day after a workout of their own earlier this week (L137).
      name: 'dinner-logger',
      day: 'logger-rest',
      at: '/training/program',
      extra: { ...TRAINEE.extra, ...TRAINING },
      title: 'Today: rest day',
      href: '/',
      word: 'Today',
      flat: 'Today',
    },
  ] as const;

  for (const mode of ['light', 'dark'] as const) {
    for (const scene of SCENES) {
      test(`${mode}: the ${scene.name} face at 390 px, then flat at 320 px, at 200 % text and at 844 × 390, both directions`, async ({
        page,
      }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const address = `${scene.at}?mode=${mode}`;
        await openAsClient(page, address, {
          membership: HOUSE,
          day: scene.day,
          extra: scene.extra,
        });
        await settled(page, address, 'dinner');
        await turned(page);
        expect(await plateNow(page)).toMatchObject({
          name: scene.title,
          href: scene.href,
          current: null,
          round: true,
          word: scene.word,
          arc: false,
        });
        await expect(dock(page).getByRole('link', { name: 'Food', exact: true })).toBeVisible();
        await waitForFonts(page);
        expect.soft(await measure(page)).toEqual([]);
        await page.screenshot({
          path: test.info().outputPath(`plate-${scene.name}-${mode}-390.png`),
          clip: { x: 0, y: 844 - 220, width: 390, height: 220 },
        });
        for (const [width, height, text] of [
          [320, 844, 100],
          [390, 844, 200],
          [844, 390, 100],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`;
          }, text);
          for (const direction of ['ltr', 'rtl'] as const) {
            await page.evaluate((dir) => (document.documentElement.dir = dir), direction);
            const where = `${width} × ${height} at ${text} %, ${direction}`;
            await expect.poll(async () => (await plateNow(page)).round, where).toBe(false);
            const flat = await plate(page).evaluate((link) => ({
              label: link.querySelector('.flat .label')?.textContent?.trim(),
              filled: getComputedStyle(link.querySelector('.flat')!, '::before').content !== 'none',
              current: link.getAttribute('aria-current'),
              marks: link.querySelectorAll('.flat .drawing circle, .flat .drawing path').length,
            }));
            expect
              .soft(flat, where)
              .toEqual({ label: scene.flat, filled: false, current: null, marks: 4 });
            expect.soft(await measure(page), where).toEqual([]);
            await expectNoHorizontalOverflow(page);
          }
          await page.screenshot({
            path: test
              .info()
              .outputPath(`plate-${scene.name}-${mode}-${width}x${height}-${text}.png`),
          });
          await page.evaluate(() => (document.documentElement.dir = 'ltr'));
        }
      });
    }
  }

  test('the dinner face at 390 px matches its baseline', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { ...TRAINEE, day: 'starter-dinner' });
    await settled(page, '/', 'dinner');
    await turned(page);
    await waitForFonts(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('app-client-tabs')).toHaveScreenshot('plate-dinner-390.png');
  });

  test('every letter of SAHTEIN, and of TODAY off Today, has a place on the face’s rim, both directions, also at 1440 px with 200 % text', async ({
    page,
  }) => {
    for (const [at, word] of [
      ['/', 'Sahtein'],
      [PROGRAMS, 'Today'],
    ] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await openAsClient(page, at, { ...TRAINEE, day: 'starter-dinner' });
      await settled(page, at, 'dinner');
      await turned(page);
      await waitForFonts(page);
      for (const direction of ['ltr', 'rtl'] as const) {
        await page.evaluate((dir) => (document.documentElement.dir = dir), direction);
        for (const [width, height, text] of [
          [390, 844, 100],
          [1440, 900, 200],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size === 100 ? '' : `${size}%`;
          }, text);
          const letters = await rimLetters(page);
          const where = `${word} ${direction} ${width} px ${text} %`;
          expect.soft(letters.word, where).toBe(word);
          expect.soft(letters.capitals, where).toBe('uppercase');
          expect.soft(letters.count, where).toBe(word.length);
          expect.soft(letters.placed, where).toEqual(Array(word.length).fill(true));
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.evaluate(() => (document.documentElement.style.fontSize = ''));
      }
      await page.evaluate(() => (document.documentElement.dir = 'ltr'));
    }
  });

  for (const brand of BRANDS) {
    for (const mode of ['light', 'dark'] as const) {
      test(`${brand.name} ${mode}: SAHTEIN 4.5:1 on the face, its edge 3:1 against the dock and the page, the food’s outlines 3:1`, async ({
        page,
      }) => {
        const query = new URLSearchParams({ mode });
        if (brand.query) query.set('brand', brand.query);
        await page.setViewportSize({ width: 390, height: 844 });
        await openAsClient(page, `/?${query}`, {
          membership: brand.brandColor
            ? { ...HOUSE, brandColor: brand.brandColor, accentColor: brand.accentColor }
            : HOUSE,
          day: 'starter-dinner',
          extra: TRAINEE.extra,
        });
        await settled(page, '/', 'dinner');
        await turned(page);
        const colours = await page.evaluate(() => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          const toHex = (value: string) => {
            canvas.fillStyle = '#000000';
            canvas.fillStyle = value;
            return canvas.fillStyle;
          };
          const link = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
          const style = (selector: string) => getComputedStyle(link.querySelector(selector)!);
          return {
            word: toHex(style('text.p-word').fill),
            face: toHex(style('.p-face').fill),
            rim: toHex(style('.p-face').stroke),
            outlines: [...link.querySelectorAll('.round .p-food')].map((food) =>
              toHex(getComputedStyle(food).stroke),
            ),
            dock: toHex(
              getComputedStyle(document.querySelector('app-client-tabs nav.client-tabs')!)
                .backgroundColor,
            ),
            page: toHex(
              getComputedStyle(document.querySelector('main')!)
                .getPropertyValue('--tb-bg')
                .trim() || getComputedStyle(document.body).backgroundColor,
            ),
          };
        });
        expect.soft(contrast(colours.face, colours.word), 'SAHTEIN').toBeGreaterThanOrEqual(4.5);
        // The face's edge: its rim where the rim stands apart from the ground, its cream where the rim does not.
        expect
          .soft(
            Math.max(contrast(colours.rim, colours.dock), contrast(colours.face, colours.dock)),
            'edge on the dock',
          )
          .toBeGreaterThanOrEqual(3);
        expect
          .soft(
            Math.max(contrast(colours.rim, colours.page), contrast(colours.face, colours.page)),
            'edge on the page',
          )
          .toBeGreaterThanOrEqual(3);
        expect(colours.outlines).toHaveLength(3);
        for (const outline of colours.outlines) {
          expect.soft(contrast(colours.face, outline), 'food outline').toBeGreaterThanOrEqual(3);
        }
        // The focus ring's two tones: one of them 3:1 against the page and the dock.
        await plate(page).focus();
        const ring = await plate(page).evaluate((link) => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          const toHex = (value: string) => {
            canvas.fillStyle = '#000000';
            canvas.fillStyle = value;
            return canvas.fillStyle;
          };
          const style = getComputedStyle(link);
          return {
            outline: toHex(style.outlineColor),
            shadow: toHex(style.boxShadow.replace(/\s*-?\d+(\.\d+)?px/g, '').trim()),
          };
        });
        for (const [ground, value] of [
          ['page', colours.page],
          ['dock', colours.dock],
        ] as const) {
          expect
            .soft(
              Math.max(contrast(ring.outline, value), contrast(ring.shadow, value)),
              `focus ring on the ${ground}`,
            )
            .toBeGreaterThanOrEqual(3);
        }
      });
    }
  }

  test('a tap on the face on Today opens Food and logs nothing; on Training it leads to Today', async ({
    page,
  }) => {
    const calls: string[] = [];
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', {
      ...TRAINEE,
      day: 'starter-dinner',
      calls,
      extra: { ...TRAINEE.extra, ...FOOD_READS, ...TRAINING },
    });
    await settled(page, '/', 'dinner');
    await turned(page);
    await plate(page).click();
    await expect(page).toHaveURL('/food');
    await expect(page.getByRole('heading', { level: 1, name: 'Food' })).toBeVisible();
    // The face opens Food: nothing is written.
    expect(calls.filter((path) => path.includes('food-log/'))).toEqual([]);
    expect(await plateNow(page)).toMatchObject({
      look: 'dinner',
      name: 'Today: rest day',
      href: '/',
    });

    await dock(page).getByRole('link', { name: 'Training', exact: true }).click();
    await expect(page).toHaveURL('/training/program');
    await plate(page).click();
    await expect(page).toHaveURL('/');
    await settled(page, '/', 'dinner');
    expect(await plateNow(page)).toMatchObject({ name: 'Sahtein: open Food', href: '/food' });
  });

  test('a coach’s client’s dock holds Nutrition and never the face; before the week’s first workout the letters stay', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { day: 'starter-dinner' });
    await settled(page, '/', 'next');
    await expect(dock(page).getByRole('link', { name: 'Nutrition', exact: true })).toBeVisible();
    await expect(dock(page).getByRole('link', { name: 'Food', exact: true })).toHaveCount(0);

    await openAsClient(page, '/', { ...TRAINEE, day: 'starter-next' });
    await settled(page, '/', 'next');
    expect(await plateNow(page)).toMatchObject({ word: 'Thu', href: '/' });
  });

  test('with motion, the face turns over the bare plate once on a cold start, centred, the bare plate on its front until the edge', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await openAsClient(page, PROGRAMS, { ...TRAINEE, day: 'starter-dinner', holdDay: held });
    await expect(plate(page)).toHaveAttribute('data-look', 'bare');
    const before = await geometry(page);
    await holdMoves(page);
    release();
    await expect(plate(page)).toHaveAttribute('data-look', 'dinner');
    await expect
      .poll(async () => (await plateMoves(page)).sort())
      .toEqual(['tb-plate-conceal', 'tb-plate-over', 'tb-plate-reveal', 'tb-plate-under']);

    const at = (time: number) =>
      page.evaluate((ms) => {
        const plateLink = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
        for (const animation of document.getAnimations()) {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          if (target instanceof Element && plateLink.contains(target)) animation.currentTime = ms;
        }
        const shown = plateLink.querySelector('.round:not(.leaving) g.turn')!;
        const front = plateLink.querySelector('.round.leaving g.turn')!;
        const scale = (element: Element) => new DOMMatrix(getComputedStyle(element).transform).a;
        const box = shown.getBoundingClientRect();
        return {
          shown: { scale: scale(shown), opacity: Number(getComputedStyle(shown).opacity) },
          front: {
            scale: scale(front),
            opacity: Number(getComputedStyle(front).opacity),
            bare: front.querySelector('.p-bare') !== null,
          },
          centre: box.x + box.width / 2,
        };
      }, time);
    // Before the edge (50 ms): the bare plate on the front, squeezing; the face not yet drawn.
    const early = await at(50);
    expect(early.front).toMatchObject({ opacity: 1, bare: true });
    expect(early.front.scale).toBeGreaterThan(0);
    expect(early.front.scale).toBeLessThan(1);
    expect(early.shown.opacity).toBe(0);
    // Past the edge (300 ms): the face landing on the back, about the plate's centre; the front gone.
    const mid = await at(300);
    expect(mid.front.opacity).toBe(0);
    expect(mid.shown.opacity).toBe(1);
    expect(mid.shown.scale).toBeGreaterThan(0);
    expect(mid.shown.scale).toBeLessThan(1);
    expect(Math.abs(mid.centre - before.dock.centre)).toBeLessThanOrEqual(1);
    const turning = await geometry(page);
    expect(turning.plate).toEqual(before.plate);

    await page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.finish();
    });
    await turned(page);
    await expect.poll(() => plateMoves(page)).toEqual([]);

    // A move between pages swaps TODAY for SAHTEIN by the fade, never a turn.
    await plate(page).click();
    await expect(page).toHaveURL('/');
    await settled(page, '/', 'dinner');
    await expect.poll(() => plateMoves(page)).toEqual(['tb-plate-fade']);
    await expect(page.locator('app-client-tabs app-today-plate .leaving')).toHaveCount(0);
  });

  test('with reduced motion, the face arrives by a 200 ms cross-fade; a move between pages moves nothing', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await openAsClient(page, PROGRAMS, { ...TRAINEE, day: 'starter-dinner', holdDay: held });
    await expect(plate(page)).toHaveAttribute('data-look', 'bare');
    await holdMoves(page);
    release();
    await expect(plate(page)).toHaveAttribute('data-look', 'dinner');
    await expect
      .poll(async () => (await plateMoves(page)).sort())
      .toEqual(['tb-plate-blendin', 'tb-plate-blendout']);
    const durations = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((animation) => {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          return target instanceof Element && target.closest('app-today-plate') !== null;
        })
        .map((animation) => (animation.effect as KeyframeEffect).getTiming().duration),
    );
    expect(durations).toEqual([200, 200]);
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) animation.finish();
    });
    await turned(page);

    await plate(page).click();
    await expect(page).toHaveURL('/');
    await settled(page, '/', 'dinner');
    expect(await plateMoves(page)).toEqual([]);
  });

  test('with tb-motion-off naming R7.2 the face is simply there, with no front and no move', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => localStorage.setItem('tb-motion-off', 'R7.2'));
    await page.setViewportSize({ width: 390, height: 844 });
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await openAsClient(page, PROGRAMS, { ...TRAINEE, day: 'starter-dinner', holdDay: held });
    await expect(plate(page)).toHaveAttribute('data-look', 'bare');
    release();
    await expect(plate(page)).toHaveAttribute('data-look', 'dinner');
    await expect(plate(page)).not.toHaveClass(/moves/);
    expect(await plateMoves(page)).toEqual([]);
    await expect(page.locator('app-client-tabs app-today-plate .leaving')).toHaveCount(0);
  });

  test('under forced colours the face is Canvas and CanvasText, the food GrayText', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { ...TRAINEE, day: 'starter-dinner' });
    await settled(page, '/', 'dinner');
    await turned(page);
    const drawn = await page.evaluate(() => {
      const system = (keyword: string) => {
        const probe = document.createElement('span');
        probe.style.color = keyword;
        document.body.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      };
      const link = document.querySelector('app-client-tabs a.plate')!;
      const style = (selector: string) => getComputedStyle(link.querySelector(selector)!);
      return {
        face: style('.p-face').fill === system('Canvas'),
        rim: style('.p-face').stroke === system('CanvasText'),
        word: style('text.p-word').fill === system('CanvasText'),
        food: [...link.querySelectorAll('.round .p-food')].every(
          (food) => getComputedStyle(food).fill === system('GrayText'),
        ),
      };
    });
    expect(drawn).toEqual({ face: true, rim: true, word: true, food: true });
  });

  test('axe and the target-size check pass on the face at 390 px, on Today and off it', async ({
    page,
  }) => {
    for (const at of ['/', PROGRAMS]) {
      await page.setViewportSize({ width: 390, height: 844 });
      await openAsClient(page, at, { ...TRAINEE, day: 'starter-dinner' });
      await settled(page, at, 'dinner');
      await turned(page);
      await waitForFonts(page);
      const result = await new AxeBuilder({ page })
        .include('app-client-tabs')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        (await personFacing(page, result.violations)).map((violation) => violation.id),
        at,
      ).toEqual([]);
    }
  });
});

test('a cold start on Today asks for the day and the upcoming week once each: the plate reads nothing of its own', async ({
  page,
}) => {
  const calls: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/', { day: 'due', calls });
  await settled(page, '/', 'start');
  await page.waitForLoadState('networkidle');
  expect(calls.filter((path) => path === '/api/training/me/today')).toHaveLength(1);
  expect(calls.filter((path) => path === '/api/training/me/upcoming')).toHaveLength(1);
});

test('a move between places with a day kept reads nothing more', async ({ page }) => {
  const calls: string[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me', { day: 'due', calls });
  await settled(page, '/me', 'today');
  await page.locator('app-client-tabs a[href="/messages"]').click();
  await expect(page).toHaveURL('/messages');
  await expect(plate(page)).toHaveAttribute('data-look', 'today');
  await page.waitForLoadState('networkidle');
  expect(calls.filter((path) => path === '/api/training/me/today')).toHaveLength(1);
  expect(calls.filter((path) => path === '/api/training/me/upcoming')).toHaveLength(1);
});

test.describe('from Progress to Today', () => {
  // Progress's own reads are not the point here: they answer 404 under these mocks.
  test.use({
    allowedConsoleErrors: {
      patterns: [
        /status of 404 .*\/api\/(progress|training\/me\/(personal-records|records|strength))/,
      ],
    },
  });

  test('with a session due the plate is never bare: TODAY, then START', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/progress/dashboard', { day: 'due' });
    await settled(page, '/progress/dashboard', 'today');
    await page.evaluate(() => {
      const link = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
      const seen: string[] = [link.dataset['look'] ?? ''];
      (window as unknown as { plateLooks: string[] }).plateLooks = seen;
      new MutationObserver(() => seen.push(link.dataset['look'] ?? '')).observe(link, {
        attributeFilter: ['data-look'],
      });
    });
    await plate(page).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('#today-training-heading')).toHaveText(WORKOUT);
    await expect(plate(page)).toHaveAttribute('data-look', 'start');
    const seen = await page.evaluate(
      () => (window as unknown as { plateLooks: string[] }).plateLooks,
    );
    expect(seen).not.toContain('bare');
    expect(seen[0]).toBe('today');
    expect(seen.at(-1)).toBe('start');
  });
});

test('leaving Today before its card is drawn gives the plate its look on the next page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await openAsClient(page, '/', { day: 'due', holdWeek: held });
  await expect(places(page)).toHaveCount(5);
  // The card waits for the week: nothing is kept, so the plate is bare.
  await expect(page.locator('#today-training-heading')).toHaveCount(0);
  await expect(plate(page)).toHaveAttribute('data-look', 'bare');
  await page.locator('app-client-tabs a[href="/messages"]').click();
  await expect(page).toHaveURL('/messages');
  await expect(plate(page)).toHaveAttribute('data-look', 'today');
  release();
});

test('axe and the target-size check pass on the plate’s START at 390 and 1440 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/', { day: 'due' });
  await settled(page, '/', 'start');
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await waitForFonts(page);
    const result = await new AxeBuilder({ page })
      .include('app-client-tabs')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect((await personFacing(page, result.violations)).map((violation) => violation.id)).toEqual(
      [],
    );
    await expect(
      page.getByRole('link', { name: `Start workout: ${WORKOUT}`, exact: true }),
    ).toHaveCount(1);
  }
});

test('forced colours redraw the plate in system colours, round and flat', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/', { day: 'begun' });
  await settled(page, '/', 'continue');
  const round = await page.evaluate(() => {
    const link = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
    return {
      filter: getComputedStyle(link).filter,
      disc: getComputedStyle(link.querySelector('.p-disc')!).fill,
      arc: getComputedStyle(link.querySelector('.p-arc')!).stroke,
    };
  });
  expect(round.filter).toBe('none');
  expect(round.disc).not.toBe(round.arc);
  await page.screenshot({ path: test.info().outputPath('plate-forced-colours-390.png') });
  await page.setViewportSize({ width: 320, height: 844 });
  await expect.poll(async () => (await plateNow(page)).round).toBe(false);
  const fill = await plate(page).evaluate(
    (link) => getComputedStyle(link.querySelector('.flat')!, '::before').borderTopWidth,
  );
  expect(fill).toBe('2px');
  await page.screenshot({ path: test.info().outputPath('plate-forced-colours-320.png') });
});

/**
 * The plate's pairs (§5 M0, "The plate"), measured for the brands of R7.1b in light and dark: the word
 * 4.5:1 on its disc; the hub, the arc on its track, the tick, the dashes and the bare plate's rim 3:1;
 * the focus ring's two tones, one of them 3:1 against the page and one against the ground; the flat
 * place's label 4.5:1 and its focus ring 3:1 on the fill.
 */
for (const brand of BRANDS) {
  for (const mode of ['light', 'dark'] as const) {
    test(`${brand.name} ${mode}: the plate’s word, marks and rings keep their contrast`, async ({
      page,
    }) => {
      const query = new URLSearchParams({ mode });
      if (brand.query) query.set('brand', brand.query);
      await page.setViewportSize({ width: 390, height: 844 });
      await openAsClient(page, `/me?${query}`, {
        day: 'begun',
        membership: brand.brandColor
          ? { brandColor: brand.brandColor, accentColor: brand.accentColor }
          : undefined,
      });
      await settled(page, '/me', 'today');
      await plate(page).focus();
      const round = await page.evaluate(() => {
        const canvas = document.createElement('canvas').getContext('2d')!;
        const toHex = (value: string) => {
          canvas.fillStyle = '#000000';
          canvas.fillStyle = value;
          return canvas.fillStyle;
        };
        const link = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
        const style = (selector: string) => getComputedStyle(link.querySelector(selector)!);
        const tokens = getComputedStyle(link);
        const token = (name: string) => toHex(tokens.getPropertyValue(name).trim());
        const page = getComputedStyle(document.querySelector('main')!)
          .getPropertyValue('--tb-bg')
          .trim();
        const shadow = getComputedStyle(link).boxShadow;
        return {
          disc: toHex(style('.p-disc').fill),
          word: toHex(style('text.p-word').fill),
          hub: toHex(style('.p-hub').fill),
          arc: toHex(style('.p-arc').stroke),
          track: toHex(style('.p-track').stroke),
          trackOpacity: Number(style('.p-track').strokeOpacity),
          accent: token('--tb-accent'),
          night: token('--tb-night'),
          muted: token('--tb-on-brand-muted'),
          ring: toHex(getComputedStyle(link).outlineColor),
          shadow: toHex(shadow.replace(/\s*-?\d+(\.\d+)?px/g, '').trim()),
          page: toHex(page || getComputedStyle(document.body).backgroundColor),
        };
      });
      const blend = (top: string, under: string, opacity: number) => {
        const channel = (hex: string, index: number) =>
          parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
        return `#${[0, 1, 2]
          .map((index) =>
            Math.round(channel(top, index) * opacity + channel(under, index) * (1 - opacity))
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')}`;
      };
      expect.soft(contrast(round.disc, round.word), 'word').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(round.disc, round.hub), 'hub').toBeGreaterThanOrEqual(3);
      const track = blend(round.track, round.disc, round.trackOpacity);
      expect.soft(contrast(track, round.arc), 'arc on its track').toBeGreaterThanOrEqual(3);
      expect.soft(contrast(round.night, round.accent), 'tick').toBeGreaterThanOrEqual(3);
      expect
        .soft(contrast(round.night, round.muted), 'dashes and bare rim')
        .toBeGreaterThanOrEqual(3);
      expect.soft(contrast(round.night, round.muted), 'quiet word').toBeGreaterThanOrEqual(4.5);
      // The focus ring's two tones: one of them 3:1 against the page, one against the ground.
      expect
        .soft(
          Math.max(contrast(round.page, round.ring), contrast(round.page, round.shadow)),
          'ring on the page',
        )
        .toBeGreaterThanOrEqual(3);
      expect
        .soft(
          Math.max(contrast(round.night, round.ring), contrast(round.night, round.shadow)),
          'ring on the ground',
        )
        .toBeGreaterThanOrEqual(3);

      // Flat at 320 px: the label and the ring on the accent fill.
      await page.setViewportSize({ width: 320, height: 844 });
      await expect.poll(async () => (await plateNow(page)).round).toBe(false);
      await plate(page).focus();
      const flat = await page.evaluate(() => {
        const canvas = document.createElement('canvas').getContext('2d')!;
        const toHex = (value: string) => {
          canvas.fillStyle = '#000000';
          canvas.fillStyle = value;
          return canvas.fillStyle;
        };
        const link = document.querySelector<HTMLElement>('app-client-tabs a.plate')!;
        const face = link.querySelector<HTMLElement>('.flat')!;
        return {
          fill: toHex(getComputedStyle(face, '::before').backgroundColor),
          label: toHex(getComputedStyle(face.querySelector('.label')!).color),
          ring: toHex(getComputedStyle(link).outlineColor),
        };
      });
      expect.soft(contrast(flat.fill, flat.label), 'flat label').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(flat.fill, flat.ring), 'flat ring').toBeGreaterThanOrEqual(3);
    });
  }
}

/**
 * The plate's moves (UI plan R7.2c, §5 M0 "Opening the workout", "Motion"). Mocked checks run with
 * reduced motion; these opt in, and count the view transitions the page starts.
 */
test.describe('the plate opens the workout and moves', () => {
  /** Counts the page's view transitions, so the reveal is seen to run, not only its end. */
  async function countTransitions(page: Page): Promise<void> {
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
  }
  const messages = (page: Page) => page.locator('app-client-tabs a[href="/messages"]');
  const transitions = (page: Page) =>
    page.evaluate(() => (window as unknown as { tbTransitions: number }).tbTransitions);
  /** The plate's running animations: their names, without the component's scoping. */
  const plateMoves = (page: Page) =>
    page.evaluate(() =>
      document
        .getAnimations()
        .filter((animation) => {
          const target = (animation.effect as KeyframeEffect | null)?.target;
          return target instanceof Element && target.closest('app-today-plate') !== null;
        })
        .map((animation) =>
          animation instanceof CSSAnimation
            ? animation.animationName.replace(/^.*?(tb-plate-\w+)$/, '$1')
            : 'transition',
        ),
    );

  test('with motion, a tap on START opens the workout through one view transition, then <html> loses tb-player-reveal', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await countTransitions(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { day: 'due' });
    await settled(page, '/', 'start');

    await plate(page).click();

    await expect(page).toHaveURL(`/training/today?sessionId=${SESSION}`);
    await expect(page.getByRole('heading', { level: 1, name: WORKOUT })).toBeVisible();
    expect(await transitions(page)).toBe(1);
    await expect(page.locator('html')).not.toHaveClass(/tb-player-reveal/);
    // The player keeps the whole screen: no dock over it.
    await expect(page.locator('app-client-tabs')).toHaveCount(0);
  });

  test('with reduced motion, a tap on START is the plain link: no transition, and every look is there at once', async ({
    page,
  }) => {
    await countTransitions(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { day: 'due' });
    await settled(page, '/', 'start');

    // A move between places changes the look with nothing moving.
    await messages(page).click();
    await expect(page).toHaveURL('/messages');
    await expect(plate(page)).toHaveAttribute('data-look', 'today');
    expect(await plateMoves(page)).toEqual([]);
    await page.goBack();
    await settled(page, '/', 'start');
    expect(await plateMoves(page)).toEqual([]);

    await plate(page).click();
    await expect(page).toHaveURL(`/training/today?sessionId=${SESSION}`);
    await expect(page.getByRole('heading', { level: 1, name: WORKOUT })).toBeVisible();
    expect(await transitions(page)).toBe(0);
  });

  test('with motion, a look that changes while the dock is on screen fades in, START to TODAY', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { day: 'due' });
    await settled(page, '/', 'start');
    // The look that arrived with the card was drawn still.
    expect(await plateMoves(page)).not.toContain('tb-plate-fade');

    await page.evaluate(() => {
      // Hold the fade at its start, so it is seen to run.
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
    await messages(page).click();
    await expect(page).toHaveURL('/messages');
    await expect(plate(page)).toHaveAttribute('data-look', 'today');
    await expect.poll(() => plateMoves(page)).toContain('tb-plate-fade');
    // At its start the new picture is not there yet; it fades in from nothing.
    const opacity = await page.evaluate(() => {
      const group = document.querySelector('app-client-tabs g.turn')!;
      for (const animation of group.getAnimations()) animation.currentTime = 0;
      return getComputedStyle(group).opacity;
    });
    expect(Number(opacity)).toBeLessThan(0.05);
  });

  test('with motion, the plate dips on a press and stays at the dock’s centre, its link unmoved', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { day: 'due' });
    await settled(page, '/', 'start');
    const before = await geometry(page);
    const box = (await plate(page).boundingBox())!;

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const round = page.locator('app-client-tabs a.plate .round');
    await expect
      .poll(() => round.evaluate((element) => getComputedStyle(element).transform))
      .toMatch(/^matrix\(0\.97, 0, 0, 0\.97/);
    const pressed = await geometry(page);
    const face = (await round.boundingBox())!;
    expect(pressed.plate).toEqual(before.plate);
    expect(Math.abs(face.x + face.width / 2 - before.dock.centre)).toBeLessThanOrEqual(1);
    expect(Math.abs(face.width - box.width * 0.97)).toBeLessThanOrEqual(1);

    // Let go away from the plate: nothing opens, and the plate comes back to its size.
    await page.mouse.move(10, 10);
    await page.mouse.up();
    await expect(page).toHaveURL('/');
    await expect
      .poll(() => round.evaluate((element) => getComputedStyle(element).transform))
      .toBe('none');
  });

  test('with tb-motion-off naming R7.2 the plate has no moves, and W7 still opens the workout', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await countTransitions(page);
    await page.addInitScript(() => localStorage.setItem('tb-motion-off', 'R7.2'));
    await page.setViewportSize({ width: 390, height: 844 });
    await openAsClient(page, '/', { day: 'due' });
    await settled(page, '/', 'start');
    await expect(plate(page)).not.toHaveClass(/moves/);

    await messages(page).click();
    await expect(page).toHaveURL('/messages');
    await expect(plate(page)).toHaveAttribute('data-look', 'today');
    expect(await plateMoves(page)).toEqual([]);
    await page.goBack();
    await settled(page, '/', 'start');
    await plate(page).click();
    await expect(page).toHaveURL(`/training/today?sessionId=${SESSION}`);
    expect(await transitions(page)).toBe(1);
  });
});

// ---------- The plate during a rest (UI plan R7.3, §5 M0 "The rest on the plate") ----------

test.describe('the plate during a rest', () => {
  // Nutrition's and Progress's own reads, the workspace's included, are not the point here: they
  // answer 404 under these mocks.
  test.use({
    allowedConsoleErrors: {
      patterns: [
        /status of 404 .*\/api\/(workspace$|nutrition|progress|training\/me\/(personal-records|records|strength))/,
      ],
    },
  });

  /** The pinned clock: a rest logged at this instant ends 45 s later. */
  const T0 = new Date('2026-09-20T09:00:00Z').getTime();
  const REST = 45;
  const restSet = (exercise: string) => ({
    prescriptionId: `prescription-${exercise}-1`,
    performanceId: `set-${exercise}-1`,
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 5,
    prescribedRepetitionsMaximum: 5,
    prescribedLoad: 60,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'Direct',
    loadStep: null,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: REST,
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
  const restExercise = (name: string, exercise: string) => ({
    prescriptionId: `exercise-prescription-${exercise}`,
    performanceId: `exercise-performance-${exercise}`,
    prescribedExerciseId: exercise,
    prescribedExerciseName: name,
    actualExerciseId: exercise,
    actualExerciseName: name,
    wasSubstituted: false,
    modificationPolicy: 'Locked',
    alternatives: [],
    coachNotes: null,
    mediaAssetIds: [],
    previousPerformance: null,
    sets: [restSet(exercise)],
  });
  /** Today's session, begun: Bench press, then Row, a rest of 45 s after each set. */
  const begun = {
    sessionId: SESSION,
    mesocycleId: '00000000-0000-4000-8000-00000000a001',
    workoutExecutionId: 'workout-rest',
    name: WORKOUT,
    coachNotes: null,
    status: 'InProgress',
    startedAtUtc: '2026-09-20T08:50:00Z',
    executionVersion: 1,
    exercises: [restExercise('Bench press', 'bench'), restExercise('Row', 'row')],
    notes: [],
  };
  const READS = {
    'GET /api/training/me/today': (route: Route) =>
      json(route, 200, {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: TODAY,
        workouts: [begun],
      }),
    'PUT /api/training/me/workouts/workout-rest/sets/set-bench-1': (route: Route) =>
      json(route, 200, {
        workoutExecutionId: 'workout-rest',
        executionVersion: 2,
        setPerformanceId: 'set-bench-1',
        actualRepetitions: 5,
        actualLoad: 60,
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
    'GET /api/training/me/program': (route: Route) => json(route, 200, programView()),
    'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
  };
  const NAME = `Continue workout: ${WORKOUT}, resting`;
  const BACK = `/training/today?sessionId=${SESSION}&exercise=exercise-performance-row`;
  const time = (page: Page) => page.locator('app-client-tabs .p-time');
  const clockOf = (seconds: number) => `0:${String(seconds).padStart(2, '0')}`;

  /** Logs Bench press's set in the player, moves on to Row, and leaves the player for Today by its ×. */
  async function restThenLeave(page: Page) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(T0);
    await openAsClient(page, `/training/today?sessionId=${SESSION}`, { extra: READS });
    await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
    await page.getByRole('button', { name: 'Log set' }).click();
    await expect(page.getByRole('timer')).toContainText(clockOf(REST));
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByRole('heading', { name: 'Row' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to Today' }).click();
    await expect(page).toHaveURL('/');
    await expect(plate(page)).toHaveAttribute('data-look', 'resting');
  }

  test('counts the time left on Training, Nutrition, Progress and Messages, flat too, and leads back to the player where it was left', async ({
    page,
  }) => {
    await restThenLeave(page);
    await expect(time(page)).toHaveText(clockOf(REST));
    await expect(plate(page)).toHaveAttribute('aria-label', NAME);
    for (const [address, at] of [
      ['/training/program', 10],
      ['/nutrition/today', 20],
      ['/progress/dashboard', 30],
      ['/messages', 35],
    ] as const) {
      await page.locator(`app-client-tabs a[href="${address}"]`).click();
      await expect(page).toHaveURL(address);
      await page.clock.setFixedTime(T0 + at * 1000);
      await expect(time(page)).toHaveText(clockOf(REST - at));
      // Its name never holds the seconds, and it opens the player, away from Today too.
      expect(await plateNow(page)).toMatchObject({
        look: 'resting',
        name: NAME,
        href: BACK,
        current: null,
        round: true,
        word: clockOf(REST - at),
      });
      await waitForFonts(page);
      await page.screenshot({
        path: test.info().outputPath(`plate-resting${address.replaceAll('/', '-')}-390.png`),
        clip: { x: 0, y: 844 - 220, width: 390, height: 220 },
      });
    }

    // Drawn flat on a 320 px phone: the time is the label, on the accent's fill.
    await page.setViewportSize({ width: 320, height: 844 });
    await expect.poll(async () => (await plateNow(page)).round).toBe(false);
    const flat = await plate(page).evaluate((link) => ({
      label: link.querySelector('.flat .label')?.textContent?.trim(),
      filled: getComputedStyle(link.querySelector('.flat')!, '::before').content !== 'none',
    }));
    expect(flat).toEqual({ label: clockOf(REST - 35), filled: true });
    await page.screenshot({
      path: test.info().outputPath('plate-resting-320-flat.png'),
      clip: { x: 0, y: 844 - 160, width: 320, height: 160 },
    });

    // The way back: the player opens on Row, where it was left, its card picking the rest up.
    await page.setViewportSize({ width: 390, height: 844 });
    await plate(page).click();
    await expect(page).toHaveURL(new RegExp(`/training/today\\?sessionId=${SESSION}`));
    await expect(page.getByRole('heading', { name: 'Row' })).toBeVisible();
    await expect(page.getByRole('timer')).toContainText(clockOf(REST - 35));
  });

  test('left untouched on another page, it ends with the begun workout’s look and says “Rest is over” once, from the dock', async ({
    page,
  }) => {
    await restThenLeave(page);
    await page.locator('app-client-tabs a[href="/training/program"]').click();
    await expect(page).toHaveURL('/training/program');
    const said = page.locator('app-client-tabs [data-rest-said]');
    // The line is in the page before the rest ends.
    await expect(said).toHaveText('');
    await expect(said).toHaveAttribute('aria-live', 'polite');

    await page.clock.setFixedTime(T0 + (REST + 1) * 1000);
    await expect(plate(page)).toHaveAttribute('data-look', 'today');
    await expect(plate(page)).toHaveAttribute('aria-label', `Today: ${WORKOUT}, in progress`);
    await expect(plate(page)).toHaveAttribute('href', '/');
    await expect(time(page)).toHaveCount(0);
    await expect(said).toHaveText('Rest is over.');
    // Off the player nothing else is shown: no card, no words on the page.
    await expect(page.getByText('Rest is over', { exact: true })).toHaveCount(0);
  });
});
