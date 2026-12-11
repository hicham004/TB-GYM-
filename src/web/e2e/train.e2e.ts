import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { offersView } from '../src/testing/offer-fixtures';
import { personFacing } from './axe-target-size';
import { ANALYTICS_ON, ownOrigin, serveAnalytics } from './plausible';
import {
  expect,
  expectNoHorizontalOverflow,
  HOUSE_PLANS_OFF,
  json,
  mockSession,
  mockSignedOut,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * TB Gym's own sign-up (notes plan N9a2) in a real browser: `/train` open, full and closed, for a
 * visitor and for someone signed in, and the form at `/train/sign-up`, sent, refused in words, and
 * turned into what `/train` says when sign-up closes or fills meanwhile; and Open Today, which opens
 * TB Gym's space for someone who is also a coach's client. Every answer is a test-only
 * mock of N9a1's API; the pages, their guards and the stores run unchanged. The house keeps Beirut's
 * clock while the device is on UTC here and on Kiritimati's in the far-zone project, so both read the
 * line about the device's own clock.
 */
type Handler = (route: Route) => Promise<void> | void;

/** A Thursday in November, when Beirut is two hours ahead of UTC. */
const NOW = '2026-11-12T09:00:00Z';
const HOUSE_NAME = 'TB Gym coaching space';
const HOUSE = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: HOUSE_NAME,
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
/** Someone with an account and no coaching space, who signs up with it (decision 34). */
const NOUR = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000c9',
  email: 'nour@example.test',
  displayName: 'Nour Khalil',
};
/**
 * A coach's space Nour is also a client in (decision 34). Its name comes first, as the server orders the
 * list, so it is the space chosen when the app starts.
 */
const ATLAS = {
  tenantId: '00000000-0000-4000-8000-0000000000a7',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** `GET /api/auth/register/trainee` while sign-up is open, from age 19. */
function openStatus(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: 'Open',
    workspaceName: HOUSE_NAME,
    timeZoneId: 'Asia/Beirut',
    minimumAge: 19,
    opensAgainOn: null,
    formStamp: 'e2e-form-stamp',
    callerSignUp: null,
    ...overrides,
  };
}

/** Full for the week; the house's next week starts on a Saturday, so the weekday is the house's own. */
const FULL = openStatus({ status: 'Full', opensAgainOn: '2026-11-14', formStamp: null });
/** Closed, as the server answers it: nothing more, not even the house's name. */
const CLOSED = {
  status: 'Closed',
  workspaceName: null,
  timeZoneId: null,
  minimumAge: null,
  opensAgainOn: null,
  formStamp: null,
  callerSignUp: null,
};

/**
 * The website's settings with a WhatsApp number: Full and Closed offer the link (T4). No analytics script is
 * named here; the count's own tests serve one (CX23b).
 */
const WEBSITE_WITH_WHATSAPP = {
  whatsAppNumber: '+961 70 123 456',
  analytics: { script: null },
};
const WHATSAPP_LINK = 'https://wa.me/96170123456';

/** The page's heading and lead (trainee fix plan CX06a; phase B's since CX13d), alike in every state. */
const TRAIN_TITLE = 'Your first week, in a minute.';
const TRAIN_LEAD =
  'Sign up, answer a few questions, and TB Gym’s coach puts a week of training on the days you choose. Free, and it stays free.';
/** The page's title, its preview's too (CX13d). */
const TRAIN_PAGE_TITLE = 'Your first week of training, free · TB Gym';
/** The lime pill, and the logbook's way to the same form (CX13d). */
const PILL = 'Start free';
const LOGBOOK = 'Start without a plan';
/** The pill's line, for a visitor while a place is open. */
const NO_CARD = 'No card. No app store. It opens in your browser.';
const LEBANON = 'TB Gym’s own plans are for people who live in Lebanon.';

/** The date field's help while sign-up is open from 19 (T4): the age before anything is sent. */
const BIRTH_HELP = 'Sign-up is open to people aged 19 or older. For example, 27 3 1990.';

/** The last house day a waiting sign-up is kept (T1a): 90 days on, in the house's next year. */
const WAITING_UNTIL = '2027-02-10';
const KEPT = 'We keep your sign-up until 10 Feb 2027.';

/**
 * What the status read tells Nour while her confirmed sign-up waits for a place (trainee fix plan T1b).
 * Closed still names no house, but tells the person waiting how long their sign-up is kept.
 */
const WAITING = {
  Open: openStatus({ callerSignUp: 'Waiting', waitingUntil: WAITING_UNTIL }),
  Full: { ...FULL, callerSignUp: 'Waiting', waitingUntil: WAITING_UNTIL },
  Closed: { ...CLOSED, callerSignUp: 'Waiting', waitingUntil: WAITING_UNTIL },
} as const;

/** Today's heading and sentence for each. */
const WAITING_WORDS: Record<keyof typeof WAITING, readonly [string, string]> = {
  Open: ['A place is open', `Your email is confirmed and a place is open now. ${KEPT}`],
  Full: [
    'Your place is waiting',
    `Your email is confirmed, but this week’s places are taken. TB Gym lets you in as soon as a place opens, and emails you. Sign-up opens again on Saturday. ${KEPT}`,
  ],
  Closed: [
    'Sign-up is closed right now',
    `Your email is confirmed, but TB Gym isn’t taking new sign-ups at the moment. You’ll get an email when a place opens. ${KEPT}`,
  ],
};

/** The one answer to "Send the link again", whoever is named (T1a). */
const LINK_ASKED =
  'If that account is still waiting to be confirmed, a new link is on its way. It works for one day.';

/** A new account, waiting for its emailed link (202). */
const created = (email: string) => ({
  email,
  developmentConfirmationUrl: null,
  emailAvailable: true,
  joined: false,
});

const refuse =
  (status: number, body: object): Handler =>
  (route) =>
    json(route, status, body);

/** Today for a trainee of the house: Training alone, nothing in it yet, and no coach (CLI-026). */
const TRAINEE_TODAY: Record<string, Handler> = {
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
    json(
      route,
      200,
      finishedProfile({
        firstName: 'Nour',
        lastName: 'Khalil',
        email: NOUR.email,
        selfDirected: true,
      }),
    ),
  'GET /api/training/me/today': (route) =>
    json(route, 200, {
      isAllowed: true,
      accessReason: 'Granted',
      localDate: '2026-11-12',
      workouts: [],
    }),
  'GET /api/training/me/upcoming': (route) =>
    json(route, 200, {
      isAllowed: true,
      accessReason: 'Granted',
      localDate: '2026-11-12',
      timeZoneId: 'Asia/Beirut',
      hasAssignedProgram: false,
      hasVisibleSessions: true,
      searchThrough: '2027-02-10',
      nextSession: null,
      unfinishedWorkouts: [],
      nextSkip: null,
      todayCoverage: { activeBlock: null, nextBlockStartDate: null },
    }),
  'GET /api/training/me/week': (route) =>
    json(route, 200, {
      isAllowed: true,
      accessReason: 'Granted',
      localDate: '2026-11-12',
      weekStart: '2026-11-09',
      days: ['09', '10', '11', '12', '13', '14', '15'].map((date) => ({
        date: `2026-11-${date}`,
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
    json(route, 200, { today: '2026-11-12', plans: [], coachName: null }),
  // Today's plan line reads what the house sells once the day is drawn (CX02b): asks switched off.
  'GET /api/house-plans/me': (route) => json(route, 200, HOUSE_PLANS_OFF),
  // And TB Gym's offers from the log (CX21b1): none.
  'GET /api/training/me/offers': (route) =>
    json(route, 200, offersView(null, { today: '2026-11-12' })),
  'GET /api/messaging/conversations': (route) =>
    json(route, 200, {
      items: [],
      hasMore: false,
      nextBeforeActivityAtUtc: null,
      nextBeforeConversationId: null,
    }),
};

/**
 * What the form sent, the security token's reads and the sign-ups in the order the page made them, and
 * each confirmation link asked for again.
 */
interface SignUps {
  readonly sent: Record<string, unknown>[];
  readonly order: string[];
  readonly resent: Record<string, unknown>[];
}

/**
 * A visitor on the sign-up's pages. `status` is read on every visit, so a test can change it between
 * them; each sign-up takes the next of `answers`, and a new account is created once they run out.
 * `extra` answers anything else the test needs.
 */
async function asVisitor(
  page: Page,
  status: () => object = () => openStatus(),
  answers: Handler[] = [],
  extra: Record<string, Handler> = {},
): Promise<SignUps> {
  const record: SignUps = { sent: [], order: [], resent: [] };
  await page.clock.setFixedTime(new Date(NOW));
  await mockSignedOut(page, {
    'GET /api/auth/csrf': (route) => {
      record.order.push('token');
      return json(route, 200, { token: 'e2e-csrf' });
    },
    'GET /api/auth/register/trainee': (route) => json(route, 200, status()),
    'POST /api/auth/register/trainee': (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      record.order.push('sign-up');
      record.sent.push(body);
      const answer = answers.shift();
      return answer ? answer(route) : json(route, 202, created(String(body['email'])));
    },
    'POST /api/auth/confirmation-link': (route) => {
      record.resent.push(route.request().postDataJSON() as Record<string, unknown>);
      return json(route, 202, {
        message: LINK_ASKED,
        developmentActionUrl: null,
        emailAvailable: true,
      });
    },
    ...extra,
  });
  return record;
}

/** The paths of the website's settings and its analytics script, each time the page asks for one. */
function websiteAsked(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/website/settings' || path.startsWith('/stats/')) asked.push(path);
  });
  return asked;
}

/** Nour, signed in; the memberships and the status are read on every visit. */
async function asSignedIn(
  page: Page,
  memberships: () => (typeof HOUSE)[],
  status: () => object,
  extra: Record<string, Handler> = {},
): Promise<void> {
  await page.clock.setFixedTime(new Date(NOW));
  await mockSession(page, {
    user: NOUR,
    extra: {
      'GET /api/tenants': (route) => json(route, 200, memberships()),
      'GET /api/auth/register/trainee': (route) => json(route, 200, status()),
      ...TRAINEE_TODAY,
      ...extra,
    },
  });
}

async function open(page: Page, path: string, width = 390): Promise<void> {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.goto(path);
  await ready(page);
}

async function ready(page: Page): Promise<void> {
  await expect(page.locator('h1')).toBeVisible();
  await waitForFonts(page);
  await page.evaluate(() => document.fonts.load('italic 400 14px "TB Home Serif"'));
}

/** Axe as a person meets the page; a target the client's tab bar covers is judged where it is reached. */
async function expectAccessible(page: Page): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

/** Where a link leads, and the page sign-in sends the person back to. */
async function target(link: Locator): Promise<{ path: string; returnUrl: string | null }> {
  const url = new URL((await link.getAttribute('href')) ?? '', 'http://localhost');
  return { path: url.pathname, returnUrl: url.searchParams.get('returnUrl') };
}

/**
 * Beirut's midnight on this project's device clock in November: 22:00 in UTC, noon in Kiritimati. The
 * space before AM or PM may be a narrow one, so it is matched as any space. `lead`, a pattern, is the
 * sentence before it where the two share a line.
 */
function abroadLine(lead = ''): RegExp {
  const time = test.info().project.use.timezoneId === 'Pacific/Kiritimati' ? '12:00' : '10:00';
  const before = lead ? `${lead}\\s+` : '';
  return new RegExp(
    `^${before}On your device’s clock, a new training day starts at ${time}\\sPM\\.$`,
  );
}

/** The form as Nour fills it; signed in, the email is not asked. No password is, ever (T2b). */
async function fillForm(
  page: Page,
  options: { birth?: [string, string, string]; signedIn?: boolean } = {},
): Promise<void> {
  const [day, month, year] = options.birth ?? ['27', '3', '1995'];
  await page.getByLabel('First name').fill('Nour');
  await page.getByLabel('Last name').fill('Khalil');
  if (!options.signedIn) {
    await page.getByLabel('Email').fill(NOUR.email);
  }
  await page.getByLabel('Day', { exact: true }).fill(day);
  await page.getByLabel('Month', { exact: true }).fill(month);
  await page.getByLabel('Year', { exact: true }).fill(year);
}

/**
 * The frame a visitor meets: from 64rem the photo and its line, and never the summary written for
 * coaches, which names meals, check-ins and messages a trainee on Free does not get.
 */
async function expectTraineeFrame(page: Page, width: number): Promise<void> {
  await expect(page.locator('.auth__summary')).toHaveCount(0);
  if (width < 1024) return;
  const panel = page.locator('.auth__panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.auth__tagline')).toHaveText('The work behind every win.');
  expect(
    await panel
      .locator('.auth__scene')
      .evaluate((scene) => getComputedStyle(scene).backgroundImage),
  ).toContain('coaching-hero');
}

/** The space each read was asked in, by its `X-Tenant-Id`: the sign-up's status, and Today's own. */
interface SpacesAsked {
  readonly status: (string | null)[];
  readonly today: (string | null)[];
}

function spacesAsked(page: Page): SpacesAsked {
  const asked: SpacesAsked = { status: [], today: [] };
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    const space = request.headers()['x-tenant-id'] ?? null;
    if (request.method() === 'GET' && path === '/api/auth/register/trainee') {
      asked.status.push(space);
    }
    if (/^\/api\/(training|client-profile|client-access)\/me(\/|$)/.test(path)) {
      asked.today.push(space);
    }
  });
  return asked;
}

/** Today opened in TB Gym's space: each of its reads was asked there, and Me carries its word. */
async function expectTodayInTheHouse(page: Page, asked: SpacesAsked): Promise<void> {
  await expect(page).toHaveURL('/');
  // A trainee with Training open lands on the start of a workout of their own (notes plan N9b3).
  await expect(page.locator('#today-training-heading')).toHaveText('Your workout');
  await expect(page.locator('section.today-card [data-start-own]')).toBeVisible();
  await expect(page.locator('.row-skeleton')).toHaveCount(0);
  // TB Gym's own space: no chip, and the word Me under the initials (CX03b2).
  await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
  await expect(page.locator('.today-coach')).toHaveCount(0);
  expect(asked.today.length).toBeGreaterThan(0);
  expect([...new Set(asked.today)]).toEqual([HOUSE.tenantId]);
}

/** Text twice its size, applied again after each visit. */
async function bigText(page: Page): Promise<void> {
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
}

const robots = (page: Page) => page.locator('head meta[name="robots"]');

for (const width of [390, 1440]) {
  test(`/train at ${width}px draws TB Gym’s free training at once, says whose clock training days follow once read, and its pill opens the form`, async ({
    page,
  }) => {
    // A WhatsApp number is set, and still no link: it is for a week with no place to take.
    const record = await asVisitor(page, () => openStatus(), [], {
      'GET /api/website/settings': (route) => json(route, 200, WEBSITE_WITH_WHATSAPP),
    });
    const asked = websiteAsked(page);
    await open(page, '/train', width);

    await expect(page).toHaveTitle(TRAIN_PAGE_TITLE);
    await expect(page.locator('.auth-eyebrow')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TRAIN_TITLE);
    await expect(page.locator('.auth-lead')).toHaveText(TRAIN_LEAD);
    await expect(page.locator('[data-offer]')).toHaveCount(0);
    // The week's bar above the heading (CX13d), bare: its drawing at most 120px high, its seven letters
    // Monday first under it, read by no screen reader and reached by no Tab.
    const bar = page.locator('app-week-bar.train-bar');
    await expect(bar).toHaveAttribute('aria-hidden', 'true');
    await expect(bar.locator('.letter')).toHaveText(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    await expect(bar.locator('.plate, button')).toHaveCount(0);
    const drawing = await bar.locator('svg.drawing').boundingBox();
    expect(drawing?.height).toBeGreaterThan(0);
    expect(drawing?.height).toBeLessThanOrEqual(120);
    const barBox = await bar.boundingBox();
    expect((barBox?.y ?? 0) + (barBox?.height ?? 0)).toBeLessThanOrEqual(
      (await page.getByRole('heading', { level: 1 }).boundingBox())?.y ?? 0,
    );
    // The seven letters keep one line at a phone's width and more.
    const letterTops = await bar
      .locator('.letter')
      .evaluateAll((letters) => letters.map((letter) => letter.getBoundingClientRect().top));
    expect(new Set(letterTops).size).toBe(1);
    // The one lime pill: 56px high, a plain link to the form.
    const pill = page.getByRole('link', { name: PILL });
    await expect(pill).toHaveAttribute('href', '/train/sign-up');
    expect((await pill.boundingBox())?.height).toBeGreaterThanOrEqual(56);
    // Only want a logbook? The same form: nothing a visitor picks travels before the email (CLI-024).
    await expect(page.locator('.train-way > [data-logbook]')).toHaveText(
      `Only want a logbook? ${LOGBOOK}`,
    );
    await expect(page.getByRole('link', { name: LOGBOOK })).toHaveAttribute(
      'href',
      '/train/sign-up',
    );
    await expect(page.getByText(NO_CARD)).toBeVisible();
    // Who sees what, Lebanon and the coaches' way below, then the clock once the status is read.
    await expect(page.locator('.train-below h2')).toHaveText('Who sees what');
    await expect(page.locator('.train-below h2 + [data-who-sees]')).toHaveText(
      'TB Gym’s coach can see what you log: workouts, weigh-ins, measurements and photos.',
    );
    await expect(page.locator('[data-who-sees] + [data-lebanon]')).toHaveText(LEBANON);
    await expect(page.locator('[data-lebanon] + [data-coaches] a')).toHaveAttribute('href', '/');
    await expect(page.locator('.train-below > .auth-notes:last-child > p')).toHaveText([
      'Training days follow Beirut time.',
      abroadLine(),
    ]);
    await expect(page.getByText('Creating an account is free.')).toHaveCount(0);
    await expect(page.locator('[data-whatsapp]')).toHaveCount(0);
    // Read once, for the visitor's count (CX23b), and still no link.
    expect(asked).toEqual(['/api/website/settings']);
    // Sign in twice, the header's and "Already training with us?", both coming back here.
    const signIns = page.getByRole('link', { name: 'Sign in', exact: true });
    await expect(signIns).toHaveCount(2);
    expect(
      await target(page.locator('.auth__header').getByRole('link', { name: 'Sign in' })),
    ).toEqual({
      path: '/auth/sign-in',
      returnUrl: '/train',
    });
    expect(
      await target(page.locator('.auth-stack > .auth-alt').getByRole('link', { name: 'Sign in' })),
    ).toEqual({
      path: '/auth/sign-in',
      returnUrl: '/train',
    });
    await expectTraineeFrame(page, width);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath(`train-open-${width}.png`) });

    await pill.click();
    await expect(page).toHaveURL('/train/sign-up');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
    // One title for a visitor and for someone signed in, who creates no account.
    await expect(page).toHaveTitle('Sign up | Train with TB Gym');
    await expect(page.locator('.auth-eyebrow')).toHaveText(HOUSE_NAME);
    await expectTraineeFrame(page, width);
    for (const label of ['First name', 'Last name', 'Email']) {
      await expect(page.getByLabel(label)).toBeVisible();
    }
    // The password is chosen on the confirm page, once the mailbox is proven (T2b, L1).
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    // The house's age before anything is sent (T4), in the words a refusal would use.
    await expect(page.getByRole('group', { name: 'Date of birth' })).toContainText(BIRTH_HELP);
    // Nothing is published for a trainee here, so no box is asked.
    await expect(page.locator('fieldset[data-legal]')).toHaveCount(0);
    expect(await target(page.locator('.auth-alt').getByRole('link', { name: 'Sign in' }))).toEqual({
      path: '/auth/sign-in',
      returnUrl: '/train/sign-up',
    });
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    expect(record.sent).toEqual([]);
  });

  test(`/train at ${width}px says when a full week gets more places, on the house’s weekday, in the pill’s place; closed, that sign-up opens soon, naming no house`, async ({
    page,
  }) => {
    let status: object = FULL;
    await asVisitor(page, () => status, [], {
      'GET /api/website/settings': (route) => json(route, 200, WEBSITE_WITH_WHATSAPP),
    });
    const asked = websiteAsked(page);
    await open(page, '/train', width);

    await expect(page.locator('[data-full]')).toHaveText(
      'This week’s places are taken. We open more on Saturday.',
    );
    await expect(page.locator('[data-clock]')).toHaveText('Training days follow Beirut time.');
    // The words above stay; the pill and its line go.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(TRAIN_TITLE);
    await expect(page.locator('.auth-lead')).toHaveText(TRAIN_LEAD);
    await expect(page.getByRole('link', { name: PILL })).toHaveCount(0);
    await expect(page.getByText(NO_CARD)).toHaveCount(0);
    await expect(page.locator('[data-who-sees]')).toBeVisible();
    // Write to us on WhatsApp after the sentence (T4); the link and the count share one read.
    const fullWhatsApp = page.locator('[data-full] + [data-whatsapp] a');
    await expect(fullWhatsApp).toHaveText('Write to us on WhatsApp');
    await expect(fullWhatsApp).toHaveAttribute('href', WHATSAPP_LINK);
    await expect(fullWhatsApp).toHaveAttribute('target', '_blank');
    await expect(fullWhatsApp).toHaveAttribute('rel', 'noopener');
    expect(asked).toEqual(['/api/website/settings']);
    await expect(page.locator('script[data-analytics]')).toHaveCount(0);
    await expect(page.locator('.auth-submit')).toHaveCount(0);
    expect(
      await target(
        page.locator('[data-status="Full"] .auth-alt').getByRole('link', { name: 'Sign in' }),
      ),
    ).toEqual({ path: '/auth/sign-in', returnUrl: '/train' });
    await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toHaveCount(2);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath(`train-full-${width}.png`) });

    status = CLOSED;
    await page.reload();
    await ready(page);
    const closed = page.locator('[data-status="Closed"]');
    await expect(closed.locator('[data-closed]')).toHaveText('Sign-up opens soon.');
    await expect(closed.locator('[data-closed] + .auth-muted')).toHaveText(
      'If a coach invited you, open the link in their email instead.',
    );
    await expect(page.locator('main')).not.toContainText(HOUSE_NAME);
    // The words above and below stay; no clock, since a closed read names no house.
    await expect(page.locator('.auth-lead')).toHaveText(TRAIN_LEAD);
    await expect(page.locator('[data-who-sees]')).toBeVisible();
    await expect(page.locator('[data-lebanon]')).toHaveText(LEBANON);
    await expect(page.locator('[data-clock]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: PILL })).toHaveCount(0);
    await expect(page.locator('.auth-submit')).toHaveCount(0);
    // Closed, Sign in goes where sign-in sends anyone, as before.
    expect(await target(closed.getByRole('link', { name: 'Sign in' }))).toEqual({
      path: '/auth/sign-in',
      returnUrl: null,
    });
    expect(
      await target(page.locator('.auth__header').getByRole('link', { name: 'Sign in' })),
    ).toEqual({ path: '/auth/sign-in', returnUrl: null });
    const closedWhatsApp = closed.locator('.auth-muted + [data-whatsapp] a');
    await expect(closedWhatsApp).toHaveText('Write to us on WhatsApp');
    await expect(closedWhatsApp).toHaveAttribute('href', WHATSAPP_LINK);
    await expect(closedWhatsApp).toHaveAttribute('target', '_blank');
    await expect(closedWhatsApp).toHaveAttribute('rel', 'noopener');
    // Read again after the reload; with no script named, nothing of analytics.
    expect(asked).toEqual(['/api/website/settings', '/api/website/settings']);
    await expect(page.locator('script[data-analytics]')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath(`train-closed-${width}.png`) });
  });

  test(`signed in at ${width}px, /train offers Sign up with this account, while full offers no sign-in, then says when the person is waiting or already joined`, async ({
    page,
  }) => {
    let memberships: (typeof HOUSE)[] = [];
    let status: object = openStatus();
    await asSignedIn(
      page,
      () => memberships,
      () => status,
    );
    await open(page, '/train', width);

    // The app's own bar is on screen, so the frame drops its wordmark and its photo.
    await expect(page.locator('.auth__header')).toHaveCount(0);
    await expect(page.locator('.auth__panel')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Sign up with this account' })).toHaveAttribute(
      'href',
      '/train/sign-up',
    );
    await expect(page.getByRole('link', { name: PILL })).toHaveCount(0);
    await expect(page.locator('.auth-alt')).toHaveCount(0);
    await expect(page.getByText(NO_CARD)).toHaveCount(0);
    await expect(page.getByText('Creating an account is free.')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    // Full while this account has not signed up: nothing to sign in to, and no form.
    status = FULL;
    await page.reload();
    await ready(page);
    await expect(page.locator('[data-full]')).toHaveText(
      'This week’s places are taken. We open more on Saturday.',
    );
    await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
    await expect(page.locator('.auth-submit')).toHaveCount(0);
    await expect(page.getByText('Creating an account is free.')).toHaveCount(0);

    status = openStatus({ callerSignUp: 'Waiting' });
    await page.reload();
    await ready(page);
    await expect(page.locator('[data-waiting]')).toHaveText(
      'Your email is confirmed, and a place is open now.',
    );
    await expect(page.getByRole('link', { name: 'Finish signing up' })).toHaveAttribute(
      'href',
      '/train/sign-up',
    );
    await expect(page.getByRole('link', { name: 'Sign up with this account' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    status = { ...FULL, callerSignUp: 'Waiting' };
    await page.reload();
    await ready(page);
    await expect(page.locator('[data-full]')).toHaveText(
      'This week’s places are taken. We open more on Saturday.',
    );
    await expect(page.locator('[data-waiting]')).toHaveText(
      'Your email is confirmed and your sign-up is waiting for a place. TB Gym lets you in as soon as a place opens, and emails you.',
    );
    await expect(page.locator('.auth-submit')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    memberships = [HOUSE];
    status = openStatus({ callerSignUp: 'Joined' });
    await page.reload();
    await ready(page);
    await expect(page.locator('.auth-message--success')).toHaveText(
      'You’re already training with TB Gym.',
    );
    await expect(page.getByRole('link', { name: 'Open Today' })).toHaveAttribute('href', '/');
    await expect(page.getByRole('link', { name: /Sign up|Finish signing up/ })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath(`train-joined-${width}.png`) });
  });

  test(`a visitor’s form at ${width}px sends what was typed with the form’s stamp, then says to check their email`, async ({
    page,
  }) => {
    const record = await asVisitor(page);
    await open(page, '/train/sign-up', width);
    // The house's age, a setting, is said under the date of birth before anything is sent (T4).
    await expect(
      page.locator('app-date-input .tb-field__support:not(.tb-field__support--error)'),
    ).toHaveText(BIRTH_HELP);
    await fillForm(page);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    record.order.length = 0;

    await page.getByRole('button', { name: 'Email me the link' }).click();

    // The answer is the page's heading now, and takes the focus (CX07b).
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Check your email.');
    await expect(heading).toBeFocused();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(0);
    // One screen whatever the server did (T2b): it answers every address alike, and a link went to each.
    const answer = page.locator('[data-registered]');
    await expect(answer.locator('[role="status"] > p')).toHaveText([
      'We sent a link to nour@example.test. It works once, for one day.',
      'Not there after a minute? Look in Spam or Promotions.',
    ]);
    // A newcomer has no password yet, so nothing leads to a sign-in that cannot work.
    await expect(answer.getByRole('link')).toHaveCount(0);
    // A reload keeps the answer, and the address never enters the page's own.
    await expect(page).toHaveURL(/\/train\/sign-up\?sent=1$/);
    await expect(page.locator('form')).toHaveCount(0);
    expect(record.sent).toEqual([
      {
        firstName: 'Nour',
        lastName: 'Khalil',
        email: 'nour@example.test',
        birthDate: '1995-03-27',
        website: '',
        legalDocumentIds: null,
        formStamp: 'e2e-form-stamp',
      },
    ]);
    // A fresh security token first: a mock accepts any, so the order is what is pinned.
    expect(record.order).toEqual(['token', 'sign-up']);

    // The link never came, or ran out (T1b): the form's own link went just now, so Send it again rests two
    // minutes with the time left on itself, then one tap asks for another, for the address just used.
    const resend = answer.getByRole('button', { name: 'Send it again' });
    await expect(resend).toBeDisabled();
    await expect(resend).toHaveText(/^Send it again\s+in [12]:\d\d$/);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath(`train-sent-${width}.png`) });
    // The page's time is held at NOW (asVisitor): two minutes on, the rest is over (CX07b).
    await page.clock.setFixedTime(new Date(Date.parse(NOW) + 120_000));
    await expect(resend).toHaveText('Send it again');
    await resend.click();
    const line = answer.locator('app-confirmation-link-resend [role="status"]');
    await expect(line).toHaveText(LINK_ASKED);
    await expect(line).toBeFocused();
    await expect(resend).toBeDisabled();
    expect(record.resent).toEqual([{ email: 'nour@example.test', userId: null }]);

    // A wrong address goes back to the form with everything typed kept.
    await answer.getByRole('button', { name: 'Fix it' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
    await expect(page.getByLabel('Email')).toHaveValue('nour@example.test');
    await expect(page.getByLabel('Email')).toBeFocused();
    await expect(page).toHaveURL(/\/train\/sign-up$/);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
  });
}

test.describe('a refused sign-up', () => {
  // A refusal logs its failed request, which is the point of it.
  test.use({ allowedConsoleErrors: { patterns: [/status of (400|403|409|429)/] } });

  test('an age under the house’s is said under Date of birth, and the form sent again gets the one answer', async ({
    page,
  }) => {
    const record = await asVisitor(page, () => openStatus(), [
      refuse(409, {
        code: 'trainee_sign_up_age_not_met',
        message: 'Sign-up is open to people aged 19 or older.',
        minimumAge: 19,
      }),
    ]);
    await open(page, '/train/sign-up');
    await fillForm(page, { birth: ['14', '5', '2010'] });
    await page.getByRole('button', { name: 'Email me the link' }).click();

    const summary = page.locator('#train-summary');
    await expect(summary).toHaveText('Sign-up is open to people aged 19 or older.');
    await expect(summary).toBeFocused();
    const birth = page.locator('app-date-input');
    await expect(birth.locator('.tb-field__support--error')).toHaveText(
      'Sign-up is open to people aged 19 or older.',
    );
    await expect(page.getByLabel('Year', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    expect(record.sent).toEqual([expect.objectContaining({ birthDate: '2010-05-14' })]);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('train-refused-age-390.png') });

    // The server's sentence goes as soon as the date changes.
    await page.getByLabel('Year', { exact: true }).fill('1995');
    await expect(birth.locator('.tb-field__support--error')).toHaveCount(0);
    await page.getByRole('button', { name: 'Email me the link' }).click();

    // An address that has an account is answered as any other (T2b): the page cannot tell, and says so.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.locator('[data-registered] [role="status"] > p').first()).toHaveText(
      'We sent a link to nour@example.test. It works once, for one day.',
    );
    expect(record.sent).toHaveLength(2);
    expect(record.sent[1]).toMatchObject({ birthDate: '1995-05-14', email: 'nour@example.test' });
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('train-refused-account-390.png') });
  });

  for (const turn of [
    {
      what: 'closes',
      refusal: { code: 'trainee_sign_up_closed', message: 'Sign-up is not open right now.' },
      state: '[data-closed]',
      words: 'Sign-up opens soon.',
      eyebrow: 'TB Gym',
    },
    {
      what: 'fills',
      refusal: {
        code: 'trainee_sign_up_full',
        message: 'Sign-up is full for this week. It opens again on Sunday.',
        opensAgainOn: '2026-11-15',
      },
      state: '[data-full]',
      words: 'This week’s places are taken. We open more on Sunday.',
      eyebrow: HOUSE_NAME,
    },
  ]) {
    test(`sign-up that ${turn.what} while the form is open turns the page into what /train says`, async ({
      page,
    }) => {
      const record = await asVisitor(page, () => openStatus(), [refuse(409, turn.refusal)]);
      await open(page, '/train/sign-up');
      await fillForm(page);
      await page.getByRole('button', { name: 'Email me the link' }).click();

      const state = page.locator(turn.state);
      await expect(state.locator('.auth-message')).toHaveText(turn.words);
      await expect(state.locator('.auth-message')).toBeFocused();
      await expect(page.locator('form')).toHaveCount(0);
      await expect(page.locator('.auth-eyebrow')).toHaveText(turn.eyebrow);
      if (turn.what === 'closes') await expect(page.locator('main')).not.toContainText(HOUSE_NAME);
      await expect(state.getByRole('link', { name: 'Back to Train with TB Gym' })).toHaveAttribute(
        'href',
        '/train',
      );
      expect(record.sent).toHaveLength(1);
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
    });
  }

  test('signed in with another account than the server sees, the form says so and offers Sign out and continue', async ({
    page,
  }) => {
    await asSignedIn(
      page,
      () => [],
      () => openStatus(),
      {
        'POST /api/auth/register/trainee': refuse(403, {
          code: 'wrong_signed_in_account',
          message: 'You are signed in with a different email. Use that email, or sign out first.',
        }),
      },
    );
    await open(page, '/train/sign-up');
    await fillForm(page, { signedIn: true });
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();

    const summary = page.locator('#train-summary');
    await expect(summary).toHaveText(
      'You are signed in with a different email. Use that email, or sign out first.',
    );
    await expect(summary).toBeFocused();
    await expect(page.getByRole('button', { name: 'Sign out and continue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign up', exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('train-refused-wrong-account-390.png') });
  });

  test('a trainee already in the house is told so on sending, and Open Today opens TB Gym’s space though this page read the spaces before joining', async ({
    page,
  }) => {
    let memberships = [ATLAS];
    const asked = spacesAsked(page);
    await asSignedIn(
      page,
      () => memberships,
      () => openStatus(),
      {
        'POST /api/auth/register/trainee': refuse(409, {
          code: 'trainee_already_joined',
          message: 'You are already part of this coaching space.',
        }),
      },
    );
    await open(page, '/train/sign-up');
    await fillForm(page, { signedIn: true });
    // Joined in another tab meanwhile: the list this page read holds Atlas alone.
    memberships = [ATLAS, HOUSE];
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();

    const summary = page.locator('#train-summary');
    await expect(summary).toContainText('You’re already training with TB Gym.');
    // The page's own words, not the server's older "coaching space" sentence.
    await expect(summary).not.toContainText('coaching space');
    await expect(summary).toBeFocused();
    const today = summary.getByRole('link', { name: 'Open Today' });
    await expect(today).toHaveAttribute('href', '/');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('train-refused-joined-390.png') });

    expect([...new Set(asked.status)]).toEqual([ATLAS.tenantId]);
    asked.today.length = 0;
    await today.click();
    await expectTodayInTheHouse(page, asked);
  });
});

test('search engines are told to leave /train out while sign-up is closed, never while it is open, and to leave the form out always', async ({
  page,
}) => {
  let status: object = CLOSED;
  await asVisitor(page, () => status);
  await open(page, '/train');
  await expect(page.locator('[data-closed]')).toBeVisible();
  await expect(robots(page)).toHaveCount(1);
  await expect(robots(page)).toHaveAttribute('content', 'noindex');

  // The tag leaves with the page that added it.
  await page.locator('[data-closed] ~ .auth-alt').getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/auth/sign-in');
  await expect(robots(page)).toHaveCount(0);

  status = openStatus();
  await open(page, '/train');
  await expect(page.getByRole('link', { name: PILL })).toBeVisible();
  // The pill is drawn before the read: the Open answer first, then no tag.
  await expect(page.locator('[data-status="Open"]')).toBeVisible();
  await expect(robots(page)).toHaveCount(0);
  await page.getByRole('link', { name: PILL }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
  await expect(robots(page)).toHaveCount(1);
  await expect(robots(page)).toHaveAttribute('content', 'noindex');
});

test('signed in, signing up with the account joins at once and opens Today in TB Gym’s space, with no coach to ask for', async ({
  page,
}) => {
  let joined = false;
  const sent: unknown[] = [];
  const coachReads: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/client-profile/me/coach') {
      coachReads.push(request.url());
    }
  });
  await asSignedIn(
    page,
    () => (joined ? [HOUSE] : []),
    () => openStatus(),
    {
      'POST /api/auth/register/trainee': (route) => {
        sent.push(route.request().postDataJSON());
        joined = true;
        return json(route, 200, {
          email: NOUR.email,
          developmentConfirmationUrl: null,
          emailAvailable: true,
          joined: true,
        });
      },
    },
  );
  await open(page, '/train');
  await page.getByRole('link', { name: 'Sign up with this account' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign up to train.');
  await expect(page.locator('.train-account')).toHaveText('Sign up using nour@example.test.');
  await expect(page.getByLabel('Email')).toHaveCount(0);
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
  await expect(page.locator('.auth-alt')).toHaveCount(0);
  await fillForm(page, { signedIn: true });
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();

  await expect(page).toHaveURL('/');
  await expect(page).toHaveTitle('Today | TB Gym');
  // A trainee with Training open lands on the start of a workout of their own (notes plan N9b3).
  await expect(page.locator('#today-training-heading')).toHaveText('Your workout');
  await expect(page.locator('section.today-card [data-start-own]')).toBeVisible();
  // TB Gym's own space: no chip, and the word Me under the initials (CX03b2).
  await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
  await expect(page.locator('.today-coach')).toHaveCount(0);
  expect(sent).toEqual([
    {
      firstName: 'Nour',
      lastName: 'Khalil',
      email: 'nour@example.test',
      birthDate: '1995-03-27',
      website: '',
      legalDocumentIds: [],
      formStamp: 'e2e-form-stamp',
    },
  ]);
  expect(coachReads).toEqual([]);
});

for (const path of ['/train', '/train/sign-up']) {
  test(`on ${path}, Open Today takes someone already training with TB Gym who is also a coach’s client to Today in TB Gym’s space`, async ({
    page,
  }) => {
    const asked = spacesAsked(page);
    await asSignedIn(
      page,
      () => [ATLAS, HOUSE],
      () => openStatus({ callerSignUp: 'Joined' }),
    );
    await open(page, path);

    await expect(page.locator('.auth-message--success')).toHaveText(
      'You’re already training with TB Gym.',
    );
    // The page was read in the coach's space, the one chosen first.
    expect([...new Set(asked.status)]).toEqual([ATLAS.tenantId]);
    if (path === '/train/sign-up') {
      await expect(page.locator('[data-joined]')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign up to train.');
      await expect(page.locator('form')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
      await page.screenshot({ path: test.info().outputPath('train-form-joined-390.png') });
    }

    asked.today.length = 0;
    await page.getByRole('link', { name: 'Open Today' }).click();
    await expectTodayInTheHouse(page, asked);
  });
}

/** The account a trainee's emailed link names, and its code. */
const LINK = { userId: '00000000-0000-4000-8000-0000000000c9', code: 'confirm-code' };
/** A document in force for a trainee, with a placeholder sentence, not legal wording. */
const CONSUMER_TERMS = {
  id: 'consumer-1',
  kind: 'ConsumerTerms',
  version: '2026-11',
  culture: 'en',
  context: 'Platform',
  acceptanceStatement: 'Placeholder sentence for the Consumer terms, not legal wording.',
  contentUri: '/legal/consumer-1',
  publishedAtUtc: '2026-11-01T09:00:00Z',
};
const CHOSEN = 'cedar and sea at dawn';

for (const width of [390, 1440]) {
  test(`the emailed link at ${width}px confirms nothing until a password is chosen, then Enter signs Nour in on Today`, async ({
    page,
  }) => {
    let confirmed = false;
    const checks: unknown[] = [];
    const sent: unknown[] = [];
    const asked = spacesAsked(page);
    await page.clock.setFixedTime(new Date(NOW));
    await mockSession(page, {
      user: NOUR,
      extra: {
        // Signed out until the confirmation signs Nour in (L26), then a member of the house.
        'GET /api/auth/me': (route) => json(route, 200, confirmed ? NOUR : null),
        'GET /api/tenants': (route) => json(route, 200, confirmed ? [HOUSE] : []),
        'GET /api/auth/register/trainee': (route) => json(route, 200, openStatus()),
        'POST /api/auth/confirm-email/check': (route) => {
          checks.push(route.request().postDataJSON());
          return json(route, 200, {
            passwordNeeded: true,
            documents: [CONSUMER_TERMS],
            email: NOUR.email,
            traineeSignUp: true,
          });
        },
        'POST /api/auth/confirm-email': (route) => {
          sent.push(route.request().postDataJSON());
          confirmed = true;
          return route.fulfill({ status: 204 });
        },
        ...TRAINEE_TODAY,
      },
    });
    await open(page, `/auth/confirm-email?userId=${LINK.userId}&code=${LINK.code}`, width);

    // Opening the link only reads it (E21): nothing is confirmed and no place is taken.
    // The page names whose password is chosen (CX07b), and a password manager saves the pair.
    await expect(page.locator('.auth-lead')).toHaveText(
      `Choose a password for ${NOUR.email}. You’ll use it to sign in.`,
    );
    await expect(page.locator('input[autocomplete="username"]')).toHaveValue(NOUR.email);
    await expect(page.locator('input[type="password"]')).toHaveCount(1);
    expect(checks).toEqual([LINK]);
    expect(sent).toEqual([]);
    const password = page.getByLabel('Password', { exact: true });
    await expect(password).toHaveAccessibleDescription(
      'At least 12 characters. A few words together work well.',
    );
    await expect(page.locator('fieldset[data-legal]')).toContainText(
      'Placeholder sentence for the Consumer terms, not legal wording.',
    );
    await expect(page.getByRole('button', { name: 'Confirm and sign in' })).toBeVisible();
    // Q8 (CX08b): kept signed in on this phone unless unticked.
    const keep = page.getByLabel('Keep me signed in on this phone');
    await expect(keep).toBeChecked();
    await expect(keep).toHaveAccessibleDescription('Not your phone? Untick this.');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({
      path: test.info().outputPath(`confirm-password-${width}.png`),
      fullPage: true,
    });

    await password.fill(CHOSEN);
    await page
      .getByLabel('Placeholder sentence for the Consumer terms, not legal wording.')
      .check();
    // Enter in the password field sends the form (T2b).
    await password.press('Enter');

    await expectTodayInTheHouse(page, asked);
    expect(sent).toEqual([
      { ...LINK, password: CHOSEN, legalDocumentIds: ['consumer-1'], keepSignedIn: true },
    ]);
    expect(new URL(page.url()).searchParams.get('code')).toBeNull();
    // This phone now holds the nameless mark (CX08b).
    expect(await page.evaluate(() => localStorage.getItem('tb.kept-signed-in'))).toBe('1');
  });
}

/** CX08b: signing in from `/train` opens Today in the house, one tap sooner than its own Open Today. */
for (const path of ['/train', '/train/sign-up']) {
  test(`Sign in from ${path} opens Today in TB Gym’s space for someone who trains with TB Gym and is also a coach’s client`, async ({
    page,
  }) => {
    let signedIn = false;
    const sent: unknown[] = [];
    const asked = spacesAsked(page);
    await page.clock.setFixedTime(new Date(NOW));
    await mockSession(page, {
      user: NOUR,
      extra: {
        'GET /api/auth/me': (route) => json(route, 200, signedIn ? NOUR : null),
        'GET /api/tenants': (route) => json(route, 200, signedIn ? [ATLAS, HOUSE] : []),
        'GET /api/auth/register/trainee': (route) => json(route, 200, openStatus()),
        'POST /api/auth/login': (route) => {
          sent.push(route.request().postDataJSON());
          signedIn = true;
          return json(route, 200, NOUR);
        },
        ...TRAINEE_TODAY,
      },
    });
    await open(page, path);

    // /train's header carries Sign in; its form carries "Already have an account? Sign in".
    await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
    await expect(page).toHaveURL(`/auth/sign-in?returnUrl=${encodeURIComponent(path)}`);
    await ready(page);
    await page.getByLabel('Email').fill(NOUR.email);
    await page.getByLabel('Password', { exact: true }).fill(CHOSEN);
    await page.getByLabel('Keep me signed in').check();
    asked.today.length = 0;
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expectTodayInTheHouse(page, asked);
    expect(sent).toEqual([{ email: NOUR.email, password: CHOSEN, rememberMe: true }]);
    // Kept, by someone who trains with TB Gym: the mark (CX08b).
    expect(await page.evaluate(() => localStorage.getItem('tb.kept-signed-in'))).toBe('1');
  });
}

test.describe('the emailed link, refused', () => {
  test.use({ allowedConsoleErrors: { patterns: [/status of 400/] } });

  test('a password the rule refuses stays in the box with its words under it until it changes', async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await mockSignedOut(page, {
      'POST /api/auth/confirm-email/check': (route) =>
        json(route, 200, { passwordNeeded: true, documents: [], email: 'nour@example.test' }),
      'POST /api/auth/confirm-email': (route) =>
        json(route, 400, {
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: {
            password: ['This password is too common and easy to guess. Try a few words together.'],
          },
        }),
    });
    await open(page, `/auth/confirm-email?userId=${LINK.userId}&code=${LINK.code}`);
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('passwordpassword');
    await page.getByRole('button', { name: 'Confirm and sign in' }).click();

    const words = 'This password is too common and easy to guess. Try a few words together.';
    await expect(page.locator('#confirm-email-summary')).toHaveText(words);
    await expect(page.locator('#confirm-email-summary')).toBeFocused();
    await expect(password).toHaveAccessibleDescription(words);
    // Kept (CX07b): the reveal shows what was refused, and one change makes a better one.
    await expect(password).toHaveValue('passwordpassword');
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('confirm-password-refused-390.png') });

    await password.press('End');
    await password.pressSequentially(' at dawn');
    await expect(password).not.toHaveAccessibleDescription(words);
  });
});

test('at 200% text on a 360px phone /train and its form reflow, open, full, closed, refused by the form and sent', async ({
  page,
}) => {
  let status: object = openStatus();
  await asVisitor(page, () => status);
  await open(page, '/train', 360);
  await bigText(page);
  await expect(page.getByRole('link', { name: PILL })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoOverlappingWords(page);
  await page.screenshot({ path: test.info().outputPath('train-open-200-360.png'), fullPage: true });

  for (const next of [FULL, CLOSED]) {
    status = next;
    await page.reload();
    await ready(page);
    await bigText(page);
    await expect(page.locator(next === FULL ? '[data-full]' : '[data-closed]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectNoOverlappingWords(page);
  }

  status = openStatus();
  await open(page, '/train/sign-up', 360);
  await bigText(page);
  await page.getByRole('button', { name: 'Email me the link' }).click();
  await expect(page.locator('#train-summary')).toContainText("Your account can't be created yet:");
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: test.info().outputPath('train-form-200-390.png'),
    fullPage: true,
  });

  await fillForm(page);
  await page.getByRole('button', { name: 'Email me the link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

/** Nour's name as she types it on an Arabic keyboard (trainee fix plan CX07a). */
const ARABIC_NAME = { first: 'نور', last: 'خليل' } as const;
/** What comes after the visitor's button (CX07a). */
const NEXT = 'Next: open the link and choose a password. Nothing to pay.';

/** The date of birth's three boxes. */
function dateBoxes(page: Page): { day: Locator; month: Locator; year: Locator } {
  return {
    day: page.getByLabel('Day', { exact: true }),
    month: page.getByLabel('Month', { exact: true }),
    year: page.getByLabel('Year', { exact: true }),
  };
}

/**
 * The visitor's form typed by keyboard alone (CX07a): from First name, the names and the email with
 * Tab between them, then Tab into Day and the date typed straight through with no Tab, as an Arabic
 * keyboard writes its digits. Each Tab is checked to land where a person expects.
 */
async function typeArabicByKeyboard(page: Page, date: string): Promise<void> {
  await page.getByLabel('First name').focus();
  await page.keyboard.type(ARABIC_NAME.first);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Last name')).toBeFocused();
  await page.keyboard.type(ARABIC_NAME.last);
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.keyboard.type(NOUR.email);
  await page.keyboard.press('Tab');
  await expect(dateBoxes(page).day).toBeFocused();
  await page.keyboard.type(date);
}

/** Both name boxes hold the Arabic name as typed and read it right to left, from its first letter. */
async function expectArabicNames(page: Page): Promise<void> {
  for (const [label, name] of [
    ['First name', ARABIC_NAME.first],
    ['Last name', ARABIC_NAME.last],
  ] as const) {
    const box = page.getByLabel(label);
    await expect(box).toHaveValue(name);
    await expect(box).toHaveAttribute('dir', 'auto');
    expect(await box.evaluate((element) => element.matches(':dir(rtl)')), label).toBe(true);
  }
}

/** The three boxes show the date as kept, the focus ended in Year, and nothing is said against it. */
async function expectDateTyped(page: Page, shown: [string, string, string]): Promise<void> {
  const boxes = dateBoxes(page);
  await expect(boxes.day).toHaveValue(shown[0]);
  await expect(boxes.month).toHaveValue(shown[1]);
  await expect(boxes.year).toHaveValue(shown[2]);
  await expect(boxes.year).toBeFocused();
  await expect(page.locator('app-date-input .tb-field__support--error')).toHaveCount(0);
}

/**
 * The words a visitor reads around the form (CX07a): Lebanon under the date, and what comes next under
 * the button, which now says what it does.
 */
async function expectVisitorLines(page: Page): Promise<void> {
  await expect(page.locator('form app-date-input + [data-lebanon]')).toHaveText(LEBANON);
  const send = page.getByRole('button', { name: 'Email me the link', exact: true });
  await expect(send).toBeVisible();
  await expect(page.locator('form button[type="submit"] + [data-next]')).toHaveText(NEXT);
  await expect(page.locator('form [data-next] + .auth-alt')).toContainText(
    'Already have an account?',
  );
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toHaveCount(0);
}

test('a visitor at 390px types an Arabic name and an Arabic-Indic date straight through by keyboard, and Email me the link sends them as typed', async ({
  page,
}) => {
  const record = await asVisitor(page);
  await open(page, '/train/sign-up');
  await expectVisitorLines(page);

  await typeArabicByKeyboard(page, '١٤٠٣١٩٩٦');
  await expectArabicNames(page);
  // Each box moved on once full: 14, then 03, then the year.
  await expectDateTyped(page, ['14', '03', '1996']);
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.screenshot({
    path: test.info().outputPath('train-arabic-390.png'),
    fullPage: true,
  });

  // The trap box carries a name no browser or password manager fills, and stays empty; Tab from Year
  // passes it by for the button, and Enter sends.
  const trap = page.locator('#train-hollow');
  await expect(trap).toHaveAttribute('name', 'hollow');
  await expect(trap).toHaveAttribute('autocomplete', 'off');
  await expect(trap).toHaveValue('');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Email me the link', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('heading', { level: 1, name: 'Check your email.' })).toBeFocused();
  expect(record.sent).toEqual([
    {
      firstName: ARABIC_NAME.first,
      lastName: ARABIC_NAME.last,
      email: NOUR.email,
      birthDate: '1996-03-14',
      website: '',
      legalDocumentIds: null,
      formStamp: 'e2e-form-stamp',
    },
  ]);
});

test('at 200% text on a 360px phone, an Arabic name and an Arabic-Indic date typed with spaces land as typed, and nothing scrolls sideways', async ({
  page,
}) => {
  const record = await asVisitor(page);
  await open(page, '/train/sign-up', 360);
  await bigText(page);
  await expectVisitorLines(page);
  await expectNoHorizontalOverflow(page);

  await typeArabicByKeyboard(page, '١٤ ٣ ١٩٩٦');
  await expectArabicNames(page);
  // A space after a day of two digits does nothing in the empty Month; the month's 3 moves on at once.
  await expectDateTyped(page, ['14', '3', '1996']);
  await expectNoHorizontalOverflow(page);
  await expectNoOverlappingWords(page);
  await page.screenshot({
    path: test.info().outputPath('train-arabic-200-360.png'),
    fullPage: true,
  });

  await page.getByRole('button', { name: 'Email me the link', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  expect(record.sent).toEqual([
    expect.objectContaining({
      firstName: ARABIC_NAME.first,
      lastName: ARABIC_NAME.last,
      birthDate: '1996-03-14',
      website: '',
    }),
  ]);
  await expectNoHorizontalOverflow(page);
});

/**
 * No two of the page's lines of words cross (trainee fix plan CX06a): each paragraph, heading and link
 * of the column against every other one that is not inside it.
 */
async function expectNoOverlappingWords(page: Page): Promise<void> {
  const crossings = await page.evaluate(() => {
    const boxes = [
      ...document.querySelectorAll<HTMLElement>(
        '.auth__header a, .auth__content :is(h1, h2, p, a)',
      ),
    ]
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

/** WCAG's contrast ratio of two computed `rgb(...)` colours. */
function contrast(first: string, second: string): number {
  const luminance = (colour: string): number => {
    const [r, g, b] = (colour.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((part) => {
      const channel = Number(part) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** The pill's edge and the page behind it: lime on cream is too pale alone, so the edge carries 3:1. */
async function pillAgainstPage(
  pill: Locator,
): Promise<{ edge: string; page: string; width: number }> {
  return pill.evaluate((element) => {
    let behind = element.parentElement;
    while (behind && getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') {
      behind = behind.parentElement;
    }
    const style = getComputedStyle(element);
    return {
      edge: style.borderTopColor,
      page: behind ? getComputedStyle(behind).backgroundColor : 'rgb(255, 255, 255)',
      width: parseFloat(style.borderTopWidth),
    };
  });
}

test('/train on a 320px phone keeps its first screen inside the phone, its pill 56px with an edge of 3:1, and the keyboard meets the page in reading order', async ({
  page,
}) => {
  await asVisitor(page);
  await open(page, '/train', 320);
  const pill = page.getByRole('link', { name: PILL });
  await expect(pill).toBeVisible();
  expect((await pill.boundingBox())?.height).toBeGreaterThanOrEqual(56);
  const against = await pillAgainstPage(pill);
  expect(against.width).toBeGreaterThanOrEqual(1);
  expect(contrast(against.edge, against.page)).toBeGreaterThanOrEqual(3);
  await expectNoHorizontalOverflow(page);
  await expectNoOverlappingWords(page);
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('train-open-320.png'), fullPage: true });

  // Arrival starts at the page's heading, as on sign-in; back to TB Gym, then the keyboard meets TB Gym,
  // the header's Sign in, the pill, the logbook's way and the other Sign in (a signed-out page has no
  // skip link); the week bar is a picture and takes no Tab (CX13d).
  await expect(page.locator('main h1')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  for (const [index, link] of [
    page.locator('.auth__brand'),
    page.locator('.auth__header').getByRole('link', { name: 'Sign in' }),
    pill,
    page.getByRole('link', { name: LOGBOOK }),
    page.locator('.auth-stack > .auth-alt').getByRole('link', { name: 'Sign in' }),
  ].entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/auth/sign-in?returnUrl=%2Ftrain');
});

test('/train on a dark phone keeps its light page, its ink bar and a light browser bar', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await asVisitor(page);
  await open(page, '/train', 390);
  await expect(page.locator('main')).toHaveAttribute('data-mode', 'light');
  await expect(page.locator('meta[name="theme-color"][media*="dark"]')).toHaveAttribute(
    'content',
    '#f5f3ea',
  );
  // The week bar's shaft is drawn in the heading's ink and its letters in the muted ink, dark on the
  // cream page (CX13d).
  const bar = page.locator('app-week-bar.train-bar');
  expect(await bar.locator('.shaft').evaluate((element) => getComputedStyle(element).fill)).toBe(
    'rgb(24, 45, 39)',
  );
  expect(
    await bar
      .locator('.letter')
      .first()
      .evaluate((element) => getComputedStyle(element).color),
  ).toBe('rgb(79, 96, 87)');
  const against = await pillAgainstPage(page.getByRole('link', { name: PILL }));
  expect(against.page).toBe('rgb(245, 243, 234)');
  expect(contrast(against.edge, against.page)).toBeGreaterThanOrEqual(3);
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.screenshot({
    path: test.info().outputPath('train-open-dark-390.png'),
    fullPage: true,
  });
});

/** TB Gym's coach as the status read names them while open or full (trainee fix plan CX19c); made up. */
const RAMI_CARD = {
  firstName: 'Rami',
  lineOne: 'Personal trainer since 2015',
  lineTwo: 'I write every block around the lifts you already know.',
};

test('/train names TB Gym’s coach first under the first screen once read, open or full and never closed, at 390px, at 200% text on 360px and on a dark phone', async ({
  page,
}) => {
  let status: object = openStatus({ coach: RAMI_CARD });
  await asVisitor(page, () => status);
  await open(page, '/train', 390);

  const card = page.locator('.train-below > [data-coach-card]:first-child');
  await expect(card).toBeVisible();
  await expect(card.locator('[data-coach-name]')).toHaveText('Rami, TB Gym’s coach');
  await expect(card.locator('[data-coach-line]')).toHaveText([
    RAMI_CARD.lineOne,
    RAMI_CARD.lineTwo,
  ]);
  // The build ships no photo; no initials stand in for one.
  await expect(card.locator('img')).toHaveCount(0);
  await expect(page.locator('.train-below > [data-coach-card] + h2')).toHaveText('Who sees what');
  // Below the first screen (CX13d's words): under Already training with us?, not among the ways in.
  const firstScreen = await page.locator('.auth-stack').boundingBox();
  const cardBox = await card.boundingBox();
  expect(cardBox!.y).toBeGreaterThan(firstScreen!.y + firstScreen!.height);
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('train-coach-390.png'), fullPage: true });

  status = { ...FULL, coach: RAMI_CARD };
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-full]')).toBeVisible();
  await expect(card).toBeVisible();

  // Closed, the server names no coach, and the page shows none.
  status = CLOSED;
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-closed]')).toBeVisible();
  await expect(page.locator('[data-coach-card]')).toHaveCount(0);

  status = openStatus({ coach: RAMI_CARD });
  await open(page, '/train', 360);
  await bigText(page);
  await expect(card).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoOverlappingWords(page);
  await page.screenshot({
    path: test.info().outputPath('train-coach-200-360.png'),
    fullPage: true,
  });

  // A dark phone: the card keeps the light page's ink.
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, '/train', 390);
  await expect(card).toBeVisible();
  const colour = (selector: string) =>
    card
      .locator(selector)
      .first()
      .evaluate((element) => getComputedStyle(element).color);
  expect(await colour('[data-coach-name]')).toBe('rgb(24, 45, 39)');
  expect(await colour('[data-coach-line]')).toBe('rgb(79, 96, 87)');
  await expectAccessible(page);
  await page.screenshot({
    path: test.info().outputPath('train-coach-dark-390.png'),
    fullPage: true,
  });
});

/** TB Gym's own WhatsApp, as the status read names it while sign-up is open or full (CX30, CLI-024). */
const HOUSE_CONTACT = { whatsAppNumber: '+96170123456', hours: 'Mon to Sat, 9:00 to 18:00' };
/** The chat a line opens: its ready message, then the health line after a blank line (CX30). */
const houseChat = (message: string) =>
  `https://wa.me/96170123456?text=${encodeURIComponent(
    `${message}\n\nPlease don’t send health details on WhatsApp.`,
  )}`;
const JOIN_LINE =
  'Questions first? WhatsApp us at +96170123456 (opens in a new tab) · Mon to Sat, 9:00 to 18:00.';

test('/train says TB Gym’s WhatsApp just before the clock while open, in the website link’s place while full, and the website’s link while closed, at 390px, at 200% text on 360px and on a dark phone (CX30)', async ({
  page,
}) => {
  let status: object = openStatus({ contact: HOUSE_CONTACT });
  await asVisitor(page, () => status, [], {
    'GET /api/website/settings': (route) => json(route, 200, WEBSITE_WITH_WHATSAPP),
  });
  await open(page, '/train', 390);

  const line = page.locator('app-house-whatsapp');
  await expect(line).toHaveCount(1);
  // Among the lines the read brings, just before the clock: nothing above it moves when it arrives.
  await expect(page.locator('.train-below > app-house-whatsapp + .auth-notes')).toHaveCount(1);
  await expect(line.locator('p')).toHaveText([
    JOIN_LINE,
    'Please don’t send health details on WhatsApp.',
  ]);
  const number = line.getByRole('link', { name: '+96170123456 (opens in a new tab)' });
  await expect(number).toHaveAttribute(
    'href',
    houseChat('Hi TB Gym, I have a question about joining.'),
  );
  await expect(number).toHaveAttribute('target', '_blank');
  await expect(number).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByText('Write to us on WhatsApp')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await line.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: test.info().outputPath('cx30-train-open-390.png'),
    fullPage: true,
  });

  // Full: where the website's link stood, under the state's sentence; the website's link is not drawn.
  status = { ...FULL, contact: HOUSE_CONTACT };
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-full]')).toBeVisible();
  await expect(line).toHaveCount(1);
  await expect(page.locator('[data-status="Full"] > [data-full] + app-house-whatsapp')).toHaveCount(
    1,
  );
  await expect(line.locator('p').first()).toHaveText(JOIN_LINE);
  await expect(page.getByText('Write to us on WhatsApp')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.screenshot({
    path: test.info().outputPath('cx30-train-full-390.png'),
    fullPage: true,
  });

  // Full with the house's number empty, and closed always, keep the website's own link (L143).
  status = FULL;
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-full]')).toBeVisible();
  await expect(page.locator('[data-whatsapp] a')).toHaveAttribute('href', WHATSAPP_LINK);
  await expect(line).toHaveCount(0);
  status = CLOSED;
  await page.reload();
  await ready(page);
  await expect(page.locator('[data-closed]')).toBeVisible();
  await expect(page.locator('[data-whatsapp] a')).toHaveAttribute('href', WHATSAPP_LINK);
  await expect(line).toHaveCount(0);
  await expect(page.getByText('+96170123456')).toHaveCount(0);

  status = openStatus({ contact: HOUSE_CONTACT });
  await open(page, '/train', 360);
  await bigText(page);
  await expect(line).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoOverlappingWords(page);
  // The number never breaks: one line box.
  const numberBox = await line
    .locator('[dir="ltr"]')
    .evaluate((span) => span.getClientRects().length);
  expect(numberBox).toBe(1);
  await line.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('cx30-train-open-200-360.png') });

  // A dark phone: the line keeps the light page's ink.
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, '/train', 390);
  await expect(line).toBeVisible();
  expect(await number.evaluate((link) => getComputedStyle(link).color)).toBe('rgb(21, 61, 51)');
  await expectAccessible(page);
  await line.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath('cx30-train-open-dark-390.png') });
});

test('Check your email names TB Gym’s WhatsApp last, after Send it again, and again after a reload (CX30)', async ({
  page,
}) => {
  await asVisitor(page, () => openStatus({ contact: { ...HOUSE_CONTACT, hours: null } }));
  await open(page, '/train/sign-up', 390);
  await expect(page.locator('app-house-whatsapp')).toHaveCount(0);
  await fillForm(page);
  await page.getByRole('button', { name: 'Email me the link' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email.');

  const answer = page.locator('[data-registered]');
  const line = answer.locator('app-confirmation-link-resend + app-house-whatsapp');
  await expect(line.locator('p')).toHaveText([
    'Still nothing after 5 minutes? WhatsApp us at +96170123456 (opens in a new tab).',
    'Please don’t send health details on WhatsApp.',
  ]);
  await expect(answer.locator(':scope > :last-child')).toHaveJSProperty(
    'tagName',
    'APP-HOUSE-WHATSAPP',
  );
  await expect(answer.getByRole('link')).toHaveAttribute(
    'href',
    houseChat('Hi TB Gym, I signed up, but the email with my link hasn’t come.'),
  );
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('cx30-check-email-390.png') });

  await page.reload();
  await ready(page);
  const earlier = page.locator('[data-sent-earlier]');
  await expect(earlier.locator('[data-resend-page] + app-house-whatsapp')).toHaveCount(1);
  await expect(earlier.locator('app-house-whatsapp p').first()).toHaveText(
    'Still nothing after 5 minutes? WhatsApp us at +96170123456 (opens in a new tab).',
  );

  await page.setViewportSize({ width: 360, height: 780 });
  await bigText(page);
  await expectNoHorizontalOverflow(page);
  await expectNoOverlappingWords(page);
  await expectAccessible(page);
  await page.screenshot({
    path: test.info().outputPath('cx30-check-email-200-360.png'),
    fullPage: true,
  });
});

/** Today's waiting screen in the given state: its words, and the tap or the clock line it carries. */
async function expectWaiting(page: Page, status: keyof typeof WAITING): Promise<Locator> {
  const waiting = page.locator('[data-trainee-waiting]');
  await expect(waiting).toHaveAttribute('data-status', status);
  const [heading, sentence] = WAITING_WORDS[status];
  await expect(waiting.getByRole('heading', { level: 1 })).toHaveText(heading);
  await expect(waiting.locator(':scope > p')).toHaveText(sentence);
  await expect(waiting.getByRole('button', { name: 'Finish signing up' })).toHaveCount(
    status === 'Open' ? 1 : 0,
  );
  // A full week opens again on the house's day: where the device keeps another clock, it says when.
  if (status === 'Full') {
    await expect(waiting.locator('[data-clock]')).toHaveText(
      abroadLine('Training days follow Beirut time\.'),
    );
  } else {
    await expect(waiting.locator('[data-clock]')).toHaveCount(0);
  }
  // Not the screen for someone whose coaching ended.
  await expect(page.locator('[data-no-workspace]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('ask your coach');
  return waiting;
}

test.describe('Today while a confirmed sign-up waits for a place (trainee fix plan T1b)', () => {
  for (const width of [320, 390]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`at ${width}px, ${scheme}, Today says where the sign-up stands, full, open and closed, and how long it is kept`, async ({
        page,
      }) => {
        let status: object = WAITING.Full;
        await page.emulateMedia({ colorScheme: scheme });
        await asSignedIn(
          page,
          () => [],
          () => status,
        );
        await open(page, '/', width);
        await expect(page).toHaveTitle('Today | TB Gym');

        for (const next of ['Full', 'Open', 'Closed'] as const) {
          if (next !== 'Full') {
            status = WAITING[next];
            await page.reload();
            await ready(page);
          }
          const waiting = await expectWaiting(page, next);
          // Today and its bar follow the device's scheme for a person on "system".
          await expect(page.locator('header.topbar')).toHaveCSS(
            'background-color',
            scheme === 'dark' ? 'rgb(22, 30, 27)' : 'rgb(255, 255, 255)',
          );
          await expect(waiting).toHaveCSS(
            'color',
            scheme === 'dark' ? 'rgb(232, 238, 233)' : 'rgb(24, 45, 39)',
          );
          await expectNoHorizontalOverflow(page);
          await expectAccessible(page);
          await page.screenshot({
            path: test.info().outputPath(`today-waiting-${next}-${width}-${scheme}.png`),
            fullPage: true,
          });
        }
      });
    }
  }

  test('at 200% text on a 320px phone the waiting screen reflows, open, full and closed', async ({
    page,
  }) => {
    let status: object = WAITING.Open;
    await asSignedIn(
      page,
      () => [],
      () => status,
    );
    await open(page, '/', 320);

    for (const next of ['Open', 'Full', 'Closed'] as const) {
      if (next !== 'Open') {
        status = WAITING[next];
        await page.reload();
        await ready(page);
      }
      await bigText(page);
      await expectWaiting(page, next);
      if (next === 'Open') {
        const box = await page.getByRole('button', { name: 'Finish signing up' }).boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      }
      await expectNoHorizontalOverflow(page);
      await page.screenshot({
        path: test.info().outputPath(`today-waiting-${next}-200-320.png`),
        fullPage: true,
      });
    }
  });

  test('one tap on Finish signing up sends the waiting sign-up with no fields and opens Today in TB Gym’s space', async ({
    page,
  }) => {
    let joined = false;
    const sent: unknown[] = [];
    const order: string[] = [];
    const asked = spacesAsked(page);
    await asSignedIn(
      page,
      () => (joined ? [HOUSE] : []),
      () => (joined ? openStatus({ callerSignUp: 'Joined' }) : WAITING.Open),
      {
        'GET /api/auth/csrf': (route) => {
          order.push('token');
          return json(route, 200, { token: 'e2e-csrf' });
        },
        'POST /api/auth/register/trainee': (route) => {
          order.push('sign-up');
          sent.push(route.request().postDataJSON());
          joined = true;
          return json(route, 200, {
            email: NOUR.email,
            developmentConfirmationUrl: null,
            emailAvailable: true,
            joined: true,
          });
        },
      },
    );
    await open(page, '/');
    const waiting = await expectWaiting(page, 'Open');
    // No space is chosen yet, so the read names none.
    expect([...new Set(asked.status)]).toEqual([null]);
    order.length = 0;
    asked.today.length = 0;

    await waiting.getByRole('button', { name: 'Finish signing up' }).click();
    // The server refuses a sign-up sent within three seconds of the read, so the tap waits that out.
    await expect(waiting.locator('.waiting-finish')).toHaveText('Finishing…');
    await expect(waiting).toHaveCount(0, { timeout: 10_000 });
    await expectTodayInTheHouse(page, asked);

    // The server takes the name and the date of birth the sign-up already holds.
    expect(sent).toEqual([
      {
        email: NOUR.email,
        formStamp: 'e2e-form-stamp',
        firstName: null,
        lastName: null,
        birthDate: null,
      },
    ]);
    // A fresh security token first: a mock accepts any, so the order is what is pinned.
    expect(order.slice(0, 2)).toEqual(['token', 'sign-up']);
  });

  test.describe('a tap TB Gym answered first', () => {
    // The refusal logs its failed request, which is the point of it.
    test.use({ allowedConsoleErrors: { patterns: [/status of 409/] } });

    test('“already joined”, because the place was given meanwhile, opens Today in TB Gym’s space too', async ({
      page,
    }) => {
      let memberships: (typeof HOUSE)[] = [];
      const sent: unknown[] = [];
      const asked = spacesAsked(page);
      await asSignedIn(
        page,
        () => memberships,
        () => WAITING.Open,
        {
          'POST /api/auth/register/trainee': (route) => {
            sent.push(route.request().postDataJSON());
            memberships = [HOUSE];
            return json(route, 409, {
              code: 'trainee_already_joined',
              message: 'You are already part of this coaching space.',
            });
          },
        },
      );
      await open(page, '/');
      const waiting = await expectWaiting(page, 'Open');
      asked.today.length = 0;

      await waiting.getByRole('button', { name: 'Finish signing up' }).click();
      await expect(waiting).toHaveCount(0, { timeout: 10_000 });
      await expectTodayInTheHouse(page, asked);
      expect(sent).toHaveLength(1);
    });
  });
});

// Trainee fix plan CX23b (the coachless plan's R20): /train and its form count a visitor, by path and
// campaign tags alone, through this origin's /stats/; nothing for someone signed in.
test('/train counts a visitor once by its path and campaign tags alone, and its form counts itself as it opens', async ({
  page,
}) => {
  const analytics = await serveAnalytics(page);
  const origin = ownOrigin();
  await asVisitor(page, () => openStatus(), [], {
    'GET /api/website/settings': (route) => json(route, 200, ANALYTICS_ON),
  });
  await open(page, '/train?utm_source=whatsapp&utm_campaign=launch&email=nour%40example.test#how');

  const train = `${origin}/train?utm_source=whatsapp&utm_campaign=launch`;
  const form = `${origin}/train/sign-up`;
  await expect.poll(() => analytics.events).toEqual([{ n: 'pageview', u: train }]);
  await expect(page.locator('script[data-analytics]')).toHaveAttribute('src', '/stats/pa-e2e.js');
  expect(analytics.settingsReads).toEqual(['/train']);
  // Nothing more while the page stays open.
  await page.waitForTimeout(500);
  expect(analytics.events).toHaveLength(1);

  // The pill opens the form, which counts itself; /train's time goes out as it closes.
  await page.getByRole('link', { name: PILL }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
  await expect
    .poll(() => analytics.events.filter((event) => event.n === 'pageview'))
    .toEqual([
      { n: 'pageview', u: train },
      { n: 'pageview', u: form },
    ]);
  await page.waitForTimeout(500);
  for (const event of analytics.events) expect([train, form]).toContain(event.u);
  expect(JSON.stringify(analytics.events)).not.toMatch(/nour|email|#how/);
  // One read of the settings for the whole visit, on the page it began at.
  expect(analytics.settingsReads).toEqual(['/train']);
});

test('/train/sign-up opened by a shared link counts its path and campaign tag alone', async ({
  page,
}) => {
  const analytics = await serveAnalytics(page);
  const origin = ownOrigin();
  await asVisitor(page, () => openStatus(), [], {
    'GET /api/website/settings': (route) => json(route, 200, ANALYTICS_ON),
  });
  await open(page, '/train/sign-up?ref=flyer&returnUrl=%2Fclients');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');

  await expect
    .poll(() => analytics.events)
    .toEqual([{ n: 'pageview', u: `${origin}/train/sign-up?ref=flyer` }]);
  expect(analytics.settingsReads).toEqual(['/train/sign-up']);
});

for (const path of ['/train', '/train/sign-up']) {
  test(`signed in, ${path} counts nothing and loads no analytics, whatever the settings name`, async ({
    page,
  }) => {
    const analytics = await serveAnalytics(page);
    // Nour, signed in with no space yet (decision 34), before signing up with the account.
    await asSignedIn(
      page,
      () => [],
      () => openStatus(),
      { 'GET /api/website/settings': (route) => json(route, 200, ANALYTICS_ON) },
    );
    await open(page, `${path}?utm_source=whatsapp`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(500);

    expect(analytics.events).toEqual([]);
    await expect(page.locator('script[data-analytics]')).toHaveCount(0);
    expect(await page.evaluate(() => typeof (window as { plausible?: unknown }).plausible)).toBe(
      'undefined',
    );
    expect(analytics.requests).toEqual([]);
  });
}
