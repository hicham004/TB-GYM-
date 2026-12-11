import { expect, test as base, type Page, type Route } from '@playwright/test';
import { emptyCoachTodayView } from '../src/testing/coach-today-fixtures';
import { firstRunView } from '../src/testing/first-run-fixtures';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { NO_OFFER, STATES } from './client-day-fixtures';

/**
 * Test-only network doubles. The application, its interceptors and its route guards run unchanged;
 * they simply receive these responses instead of a live API. Unknown API calls get a 404 so a
 * missing mock shows up as a visible error state rather than a hang.
 */
type Handler = (route: Route) => Promise<void> | void;

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function mockApi(page: Page, handlers: Record<string, Handler>): Promise<void> {
  await page.route(
    (url) => url.pathname.startsWith('/api/') || url.pathname.startsWith('/hubs/'),
    (route) => {
      const path = new URL(route.request().url()).pathname;
      const handler = handlers[`${route.request().method()} ${path}`];
      return handler ? handler(route) : json(route, 404, { title: 'Not mocked' });
    },
  );
}

/**
 * A stand-in for the messaging hub, so a signed-in page reaches a server that answers instead of a
 * 404 that the SignalR client reports as an error on every retry. It negotiates once and then
 * behaves as a connected hub with nothing to say: it completes the handshake, answers pings, and
 * accepts every invocation (joining or leaving a conversation) with `true`. No event is ever
 * pushed — realtime delivery is not what these checks are about. A page that opens a thread then
 * catches up over REST, so its test answers `GET …/realtime-events` with an empty page.
 */
async function mockMessagingHub(page: Page): Promise<void> {
  await page.routeWebSocket(/\/hubs\//, (ws) => {
    ws.onMessage((message) => {
      const text = typeof message === 'string' ? message : message.toString();
      for (const frame of text.split('\u001e').filter((part) => part.length > 0)) {
        const parsed = JSON.parse(frame) as {
          protocol?: string;
          type?: number;
          invocationId?: string;
        };
        if (parsed.protocol !== undefined) {
          ws.send('{}\u001e'); // handshake accepted
        } else if (parsed.type === 6) {
          ws.send('{"type":6}\u001e'); // ping, answered so the client does not time out
        } else if (parsed.type === 1 && parsed.invocationId !== undefined) {
          ws.send(
            `${JSON.stringify({ type: 3, invocationId: parsed.invocationId, result: true })}\u001e`,
          );
        }
      }
    });
  });
}

const hubHandlers: Record<string, Handler> = {
  'POST /hubs/chat/negotiate': (route) =>
    json(route, 200, {
      negotiateVersion: 1,
      connectionId: 'e2e-connection',
      connectionToken: 'e2e-token',
      availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text', 'Binary'] }],
    }),
};

/** The website's settings as a deployment with no WhatsApp number and no analytics answers them. */
export const NO_WEBSITE_SETTINGS = { whatsAppNumber: null, analytics: { script: null } };

/**
 * `GET /api/auth/register/trainee` while the house's sign-up is closed, as the server answers it: nothing more.
 * Sign-in asks it once it is live (T4b, D7) and draws its "Train with TB Gym" note only when it is not
 * Closed, and /train settles on it, so every page answers Closed unless its test says otherwise. The
 * homepage asks nothing (CX06b): its doors to /train are drawn whatever the answer.
 */
export const TRAIN_SIGN_UP_CLOSED = {
  status: 'Closed',
  workspaceName: null,
  timeZoneId: null,
  minimumAge: null,
  opensAgainOn: null,
  formStamp: null,
  callerSignUp: null,
};

/** A visitor with no session: the shell renders its public navigation. */
export async function mockSignedOut(
  page: Page,
  extra: Record<string, Handler> = {},
): Promise<void> {
  await mockApi(page, {
    'GET /api/auth/csrf': (route) => json(route, 200, { token: 'e2e-csrf' }),
    // Nobody is signed in: the API says so with 200 and JSON null (audit AUTH-12).
    'GET /api/auth/me': (route) => json(route, 200, null),
    // The homepage and what changed ask for these once they are live (R6.2g), and the Talk-to-us
    // form asks for its stamp when it scrolls into view.
    'GET /api/website/settings': (route) => json(route, 200, NO_WEBSITE_SETTINGS),
    'GET /api/website/contact-form': (route) => json(route, 200, { stamp: 'e2e-stamp' }),
    // Registration and an invitation ask what to accept (audit INV-3): nothing is published here.
    'GET /api/legal/documents/to-accept': (route) => json(route, 200, []),
    'GET /api/auth/register/trainee': (route) => json(route, 200, TRAIN_SIGN_UP_CLOSED),
    ...extra,
  });
}

export const OWNER_MEMBERSHIP = {
  tenantId: '00000000-0000-4000-8000-000000000001',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Owner',
};

export const COACH_MEMBERSHIP = {
  tenantId: '00000000-0000-4000-8000-000000000002',
  tenantName: 'Beirut Barbell',
  tenantSlug: 'beirut-barbell',
  role: 'Coach',
};

export const SIGNED_IN_USER = {
  id: '00000000-0000-4000-8000-0000000000aa',
  email: 'coach@example.test',
  displayName: 'Hicham Haddad',
  preferredCulture: 'en-LB',
  preferredThemeMode: 'system',
  preferredWeightUnit: 'Kilogram',
  // Nobody chose a unit yet (T4a): the player then saves a person's first pick as the account's.
  weightUnitChosen: false,
  hidesWeightLine: false,
  emailConfirmed: true,
  roles: [],
};

/** A signed-in member, plus whatever feature responses the page under test needs. */
export async function mockSession(
  page: Page,
  options: {
    /** A membership may carry the coaching space's own colours, as the server sends them. */
    memberships?: (typeof OWNER_MEMBERSHIP & {
      brandColor?: string | null;
      accentColor?: string | null;
    })[];
    user?: typeof SIGNED_IN_USER;
    unreadNotifications?: number;
    unreadMessages?: number;
    extra?: Record<string, Handler>;
  } = {},
): Promise<void> {
  await mockMessagingHub(page);
  await mockApi(page, {
    'GET /api/auth/csrf': (route) => json(route, 200, { token: 'e2e-csrf' }),
    'GET /api/auth/me': (route) => json(route, 200, options.user ?? SIGNED_IN_USER),
    'GET /api/tenants': (route) => json(route, 200, options.memberships ?? [OWNER_MEMBERSHIP]),
    'GET /api/notifications/unread-count': (route) =>
      json(route, 200, { unread: options.unreadNotifications ?? 0 }),
    'GET /api/messaging/unread-count': (route) =>
      json(route, 200, { unread: options.unreadMessages ?? 0 }),
    // The coach shell's billing banner asks on every page (ADR 0028). A paid workspace shows no banner.
    'GET /api/billing/access': (route) =>
      json(route, 200, { isReadOnly: false, hasOverdueInvoice: false, readOnlyFrom: null }),
    // Screens that would promise an email ask whether this server sends any (audit LOST-1).
    'GET /api/system/status': (route) =>
      json(route, 200, {
        name: 'TB Gym API',
        architecture: 'Modular Monolith',
        framework: '.NET 10',
        utcTime: '2026-10-19T09:00:00Z',
        emailAvailable: true,
      }),
    // An invitation opened while signed in asks what to accept (audit INV-3): nothing is published here.
    'GET /api/legal/documents/to-accept': (route) => json(route, 200, []),
    // Sign-in and /train ask the first once they are live (T4b, CX06a); the homepage asks the second.
    'GET /api/auth/register/trainee': (route) => json(route, 200, TRAIN_SIGN_UP_CLOSED),
    'GET /api/website/settings': (route) => json(route, 200, NO_WEBSITE_SETTINGS),
    // A person's first kg or lb in a workout is saved as the account's unit while none was chosen (T4b):
    // the reply is the account with that unit, chosen.
    'PUT /api/auth/me/weight-unit': (route) =>
      json(route, 200, {
        ...(options.user ?? SIGNED_IN_USER),
        preferredWeightUnit: (route.request().postDataJSON() as { unit: string }).unit,
        weightUnitChosen: true,
      }),
    // A client's dock asks who the client's coach is on every page (UI plan R7.1c): a coach's client
    // and their coach, unless the spec answers otherwise. Off Today its plate reads the day (R7.2b): a
    // rest day, unless the spec answers otherwise.
    ...((options.memberships ?? []).some((membership) => membership.role === 'Client')
      ? {
          'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
          'GET /api/client-profile/me/coach': (route: Route) =>
            json(route, 200, DEFAULT_CLIENT_COACH),
          'GET /api/training/me/today': (route: Route) => json(route, 200, STATES['rest day'].day),
          'GET /api/training/me/upcoming': (route: Route) =>
            json(route, 200, STATES['rest day'].upcoming),
        }
      : {}),
    // A trainee of the house's Today reads their plans and the house's for its plan line (the trainee fix plan's
    // CX02b): Free alone, asks switched off and nothing asked, and no offer (CX21b1), unless the spec answers otherwise.
    ...((options.memberships ?? []).some(
      (membership) =>
        membership.role === 'Client' && (membership as { isHouse?: boolean }).isHouse === true,
    )
      ? {
          'GET /api/client-plan/me': (route: Route) => json(route, 200, HOUSE_FREE_PLANS),
          'GET /api/house-plans/me': (route: Route) => json(route, 200, HOUSE_PLANS_OFF),
          // TB Gym's one offer from the log, which Today's plan line reads beside them (CX21b1): none, unless the spec says.
          'GET /api/training/me/offers': (route: Route) => json(route, 200, NO_OFFER),
          // The shelf and Max on Membership read TB Gym's coach card (CX19c): none named, unless the spec says.
          'GET /api/house/coach': (route: Route) => route.fulfill({ status: 204 }),
          // The first run's read (CX13a), which the shelf reads beside its programs (CX13c): not due, ended with
          // nothing kept and no home program offered, unless the spec answers otherwise. The profile says not due.
          'GET /api/client-profile/me/first-run': (route: Route) =>
            json(route, 200, firstRunView({ due: false, ended: true })),
          // The body-data yes a trainee's entry sheets read as they open (CX43b): nothing published, so not due.
          'GET /api/progress/me/body-data-consent': (route: Route) =>
            json(route, 200, { due: false, document: null }),
        }
      : {}),
    // The coach's plate reads the day off Today (UI plan R9.2b): a coaching space with nobody waiting,
    // unless the spec answers otherwise.
    ...((options.memberships ?? [OWNER_MEMBERSHIP]).some(
      (membership) => membership.role !== 'Client',
    )
      ? { 'GET /api/coach-today': (route: Route) => json(route, 200, emptyCoachTodayView()) }
      : {}),
    ...hubHandlers,
    ...(options.extra ?? {}),
  });
}

/** A trainee of the house's plans when a spec does not say (CX02b): Free alone. */
export const HOUSE_FREE_PLANS = {
  today: '2026-09-21',
  plans: [],
  coachName: null,
  renewal: null,
  tier: 'Free',
  free: { name: 'Free', since: '2026-09-01', status: 'Active', features: ['Training'] },
};

/** What the house sells, when a spec does not say (CX02b): asks switched off, nothing on sale or asked. */
export const HOUSE_PLANS_OFF = {
  today: '2026-09-21',
  asksOpen: false,
  whishNumber: null,
  plans: [],
  asks: [],
  contact: null,
};

/** The coach a mocked client session's dock names when a spec does not say (UI plan R7.1c). */
export const DEFAULT_CLIENT_COACH = { name: 'Nadia Saleh', foundingCoach: false, lines: [] };

/** A signed-in workspace owner. */
export async function mockOwnerSession(
  page: Page,
  extra: Record<string, Handler> = {},
): Promise<void> {
  await mockSession(page, { extra });
}

export { expect, json };

/**
 * Every check runs with the browser console watched. An unexpected console error or an uncaught
 * page error fails the test that produced it, because both are defects a screenshot cannot show.
 *
 * `allowedConsoleErrors` is the explicit, per-test escape hatch, and the default list is empty: a
 * signed-out visitor's session check is answered "nobody" with a 200 by the real API (audit AUTH-12),
 * so an ordinary page logs nothing at all but the routines read while routines are switched off, and the read
 * of a trainee's own exercises while those are.
 */
/**
 * A trainee's routines read while the house keeps routines switched off, as it is built (the trainee fix plan's
 * T10a and T10b): every routine route answers 404, so a trainee's Today, Training, a past workout and the player
 * log the browser's own "Failed to load resource" line for it. A test that mocks the read never logs it.
 */
const ROUTINES_SWITCHED_OFF = /status of 404 .*\/api\/training\/me\/routines$/;
/**
 * A trainee's exercises of their own read while the house keeps them switched off, as it is built (the trainee fix
 * plan's T11a and T11b): every route answers 404, so the picker and the library page log it once each. Only the
 * list's read: a 404 from a change or a removal still fails the test.
 */
const OWN_EXERCISES_SWITCHED_OFF = /status of 404 .*\/api\/exercise-library\/me\/own$/;

export const test = base.extend<{
  // An object rather than a bare array: Playwright reads a two-element array as a fixture tuple.
  allowedConsoleErrors: { patterns: RegExp[] };
  consoleGuard: void;
}>({
  allowedConsoleErrors: [{ patterns: [] }, { option: true }],
  consoleGuard: [
    async ({ page, allowedConsoleErrors }, use) => {
      const problems: string[] = [];
      const allowed = (message: string) =>
        ROUTINES_SWITCHED_OFF.test(message) ||
        OWN_EXERCISES_SWITCHED_OFF.test(message) ||
        allowedConsoleErrors.patterns.some((pattern) => pattern.test(message));

      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = `${message.text()} ${message.location().url}`;
        if (!allowed(text)) problems.push(`console: ${text}`);
      });
      page.on('pageerror', (error) => {
        if (!allowed(error.message)) problems.push(`page error: ${error.message}`);
      });

      await use();

      expect(problems, 'the page reported errors').toEqual([]);
    },
    { auto: true },
  ],
});

/**
 * Screenshots must not race the web fonts. The bundled IBM Plex faces load on first use, so each
 * face is requested explicitly and the font set is awaited before anything is measured.
 */
export async function waitForFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all([
      document.fonts.load('400 14px "Notebook Plex"'),
      document.fonts.load('600 14px "Notebook Plex"'),
      document.fonts.load('400 14px "Notebook Plex Arabic"', 'م'),
      document.fonts.load('600 14px "Notebook Plex Arabic"', 'م'),
    ]);
    await document.fonts.ready;
  });
}

/**
 * Switches the document to right-to-left the way a locale build would. The application sets `dir`
 * once, at start-up, from its locale; these checks change it afterwards so the same build can be
 * measured in both directions.
 */
export async function useRtl(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });
}

/** Horizontal scrolling of the whole page is a reflow failure (WCAG 1.4.10). */
/**
 * What `selector` finds that runs past the screen's sides or past its own box. At 200% text a
 * control wraps or grows; it never pushes anything off the screen (WCAG 1.4.10).
 */
export function pastTheEdge(page: Page, selector: string): Promise<string[]> {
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

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth };
  });
  expect(overflow.scrollWidth, 'page scrolls sideways').toBeLessThanOrEqual(overflow.clientWidth);
}
