import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withRouterConfig, type Routes } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coachOwnTodayView } from '../../testing/coach-today-fixtures';
import { settle } from '../../testing/dom';
import { AuthStore } from '../core/auth/auth.store';
import { coachDayOf, type CoachDay } from '../core/coach-day/coach-day.models';
import { CoachDayStore, type CoachDayStatus } from '../core/coach-day/coach-day.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { NotificationStore } from '../core/notifications/notification.store';
import { TenantContext } from '../core/tenancy/tenant-context';
import { TenantStore } from '../core/tenancy/tenant.store';
import { WorkspaceBrandStore } from '../core/theme/workspace-brand.store';
import {
  CoachDock,
  PHONE_DOCK_QUERY,
  ROUTER_PAGE_ID,
  SHEET_ENTRY,
  SHEET_MOVE_MS,
} from './coach-dock';
import { spaceMark } from './initials';

const PAGES = [
  '',
  'month',
  'clients',
  'checkins/review',
  'messages',
  'training/programs',
  'training/exercises',
  'nutrition/plans',
  'products',
  'team',
  'workspace',
  'notifications',
  'notifications/settings',
  // The account's pages and TB Gym's own, which More's account list links (R9.3b).
  'account/security',
  'about',
  'changelog',
  'admin/billing',
  'admin/legal',
  'admin/coaches',
  'admin/house',
];

interface Membership {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: 'Owner' | 'Coach' | 'Client';
  isHouse?: boolean;
}

const ATLAS: Membership = {
  tenantId: 'tenant-atlas',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas',
  role: 'Owner',
};

const BEIRUT: Membership = {
  tenantId: 'tenant-beirut',
  tenantName: 'Beirut Barbell',
  tenantSlug: 'beirut',
  role: 'Coach',
};

const KARIM = {
  id: 'user-karim',
  email: 'karim@atlas.test',
  displayName: 'Karim Haddad',
  preferredCulture: 'en-LB',
  emailConfirmed: true,
  roles: [] as string[],
};

interface Viewport {
  /** The phone's width (below 1024 px) or a laptop's. */
  phone: boolean;
  /** The person asked for less motion. */
  still?: boolean;
}

let widthChanges: ((event: { matches: boolean }) => void)[] = [];

function windowOf(window: Viewport): void {
  widthChanges = [];
  Object.defineProperty(document.defaultView, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({
      matches:
        query === PHONE_DOCK_QUERY
          ? window.phone
          : query.includes('reduced-motion')
            ? (window.still ?? true)
            : false,
      addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
        if (query === PHONE_DOCK_QUERY) widthChanges.push(listener);
      },
      removeEventListener: vi.fn(),
    })),
  });
}

/** A day with `count` clients waiting and `checkIns` check-ins to review. */
function dayOf(count: number, checkIns = 0): CoachDay {
  return { ...coachDayOf(coachOwnTodayView()), needsCount: count, checkInsToReview: checkIns };
}

async function render(
  options: {
    owner?: boolean;
    messaging?: boolean;
    notifications?: boolean;
    unreadMessages?: number;
    unreadNotifications?: number;
    status?: CoachDayStatus;
    day?: CoachDay | null;
    url?: string;
    window?: Viewport;
    routes?: Routes;
    /** The person's coaching spaces, the first open (R9.3b); Atlas alone by default. */
    memberships?: Membership[];
    /** The person's global roles: `PlatformAdmin` for the platform admin. */
    roles?: string[];
    logoUrl?: string | null;
  } = {},
) {
  windowOf(options.window ?? { phone: true });
  const days = {
    status: signal<CoachDayStatus>(options.status ?? 'known'),
    day: signal<CoachDay | null>(options.day === undefined ? dayOf(4, 2) : options.day),
  };
  const messages = {
    unread: signal(options.unreadMessages ?? 0),
    answered: signal(true),
    isAvailable: signal(options.messaging ?? true),
  };
  const notifications = {
    unread: signal(options.unreadNotifications ?? 0),
    isAvailable: signal(options.notifications ?? true),
  };
  const memberships = options.memberships ?? [
    { ...ATLAS, role: options.owner === false ? 'Coach' : 'Owner' },
  ];
  const brand = {
    mark: signal(spaceMark(memberships[0])),
    logoUrl: signal(options.logoUrl ?? null),
    logoFailed: vi.fn(),
  };
  await TestBed.configureTestingModule({
    imports: [CoachDock],
    providers: [
      // The app's router (app.config.ts): a refused navigation moves the browser back where it was (CX05b).
      provideRouter(
        [...(options.routes ?? []), ...PAGES.map((path) => ({ path, children: [] }))],
        withRouterConfig({ canceledNavigationResolution: 'computed' }),
      ),
      provideLocationMocks(),
      {
        provide: TenantStore,
        useValue: {
          isOwner: signal(options.owner ?? true),
          memberships: signal(memberships),
          selectedTenantId: signal(memberships[0].tenantId),
          selectedMembership: signal(memberships[0]),
        },
      },
      {
        provide: AuthStore,
        useValue: {
          user: signal({ ...KARIM, roles: options.roles ?? [] }),
          loading: signal(false),
        },
      },
      { provide: WorkspaceBrandStore, useValue: brand },
      { provide: MessageUnreadStore, useValue: messages },
      { provide: NotificationStore, useValue: notifications },
      { provide: CoachDayStore, useValue: days },
    ],
  }).compileComponents();
  const router = TestBed.inject(Router);
  await router.navigateByUrl(options.url ?? '/clients');
  const fixture = TestBed.createComponent(CoachDock);
  const opened: boolean[] = [];
  fixture.componentInstance.moreOpen.subscribe((open) => opened.push(open));
  const workspaceSelected = vi.fn();
  const signOut = vi.fn();
  fixture.componentInstance.workspaceSelected.subscribe(workspaceSelected);
  fixture.componentInstance.signOut.subscribe(signOut);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    router,
    location: TestBed.inject(Location),
    context: TestBed.inject(TenantContext),
    days,
    messages,
    notifications,
    opened,
    workspaceSelected,
    signOut,
    brand,
    more: () => host.querySelector<HTMLButtonElement>('button.more')!,
    sheet: () => host.querySelector<HTMLElement>('#coach-more')!,
    /** The dock's row: its places and the plate, as links and More, by what they say. */
    places: () =>
      Array.from(host.querySelectorAll<HTMLElement>('.places a, .places button')).map(
        (place) =>
          place.getAttribute('aria-label') ?? place.querySelector('.label')?.textContent?.trim(),
      ),
    tiles: () =>
      Array.from(host.querySelectorAll<HTMLAnchorElement>('a.tile')).map((tile) => ({
        name: tile.querySelector('.tile-label')?.textContent?.trim(),
        href: tile.getAttribute('href'),
      })),
  };
}

async function open(dock: Awaited<ReturnType<typeof render>>): Promise<void> {
  dock.more().click();
  await settle(dock.fixture);
}

describe('CoachDock', () => {
  beforeEach(() => vi.useRealTimers());

  afterEach(() => {
    TestBed.resetTestingModule();
    delete (document.defaultView as { matchMedia?: unknown }).matchMedia;
    vi.useRealTimers();
  });

  describe('the places', () => {
    it('gives the owner Clients and Check-ins, the plate, Messages and More, More’s tiles drawn only once it opens', async () => {
      const dock = await render();

      expect(dock.host.querySelector('nav')?.getAttribute('aria-label')).toBe('Coach navigation');
      expect(dock.places()).toEqual([
        'Clients',
        'Check-ins',
        'Today: 4 clients need you',
        'Messages',
        'More',
      ]);
      expect(
        Array.from(dock.host.querySelectorAll('.places a')).map((link) =>
          link.getAttribute('href'),
        ),
      ).toEqual(['/clients', '/checkins/review', '/', '/messages']);
      // Each place drawn, never an icon of the old menu.
      expect(
        Array.from(dock.host.querySelectorAll('.places svg[data-drawing]')).map((drawing) =>
          drawing.getAttribute('data-drawing'),
        ),
      ).toEqual(['clients', 'check-ins', 'messages']);
      expect(dock.host.querySelector('app-icon')).toBeNull();
      expect(dock.tiles()).toEqual([]);

      await open(dock);

      expect(dock.tiles()).toEqual([
        { name: 'Training', href: '/training/programs' },
        { name: 'Nutrition', href: '/nutrition/plans' },
        { name: 'Products', href: '/products' },
        { name: 'Team', href: '/team' },
        { name: 'Settings', href: '/workspace' },
        { name: 'Notifications', href: '/notifications' },
      ]);
    });

    it('gives a coach no Team and their own Settings, and leaves out what is not theirs', async () => {
      const coach = await render({ owner: false });
      await open(coach);
      expect(coach.tiles().map((tile) => tile.name)).toEqual([
        'Training',
        'Nutrition',
        'Products',
        'Settings',
        'Notifications',
      ]);
      expect(coach.tiles().find((tile) => tile.name === 'Settings')?.href).toBe(
        '/notifications/settings',
      );
      TestBed.resetTestingModule();

      const without = await render({ messaging: false, notifications: false });
      expect(without.places()).toEqual([
        'Clients',
        'Check-ins',
        'Today: 4 clients need you',
        'More',
      ]);
      await open(without);
      expect(without.tiles().map((tile) => tile.name)).not.toContain('Notifications');
    });

    it('marks the current place, Today’s plate on its section, and More while one of its tiles is the page', async () => {
      const clients = await render({ url: '/clients' });
      const link = (href: string) =>
        clients.host.querySelector<HTMLElement>(`.places a[href="${href}"]`)!;
      expect(link('/clients').getAttribute('aria-current')).toBe('page');
      expect(link('/clients').classList).toContain('selected');
      expect(link('/checkins/review').hasAttribute('aria-current')).toBe(false);
      expect(clients.more().classList).not.toContain('selected');

      await clients.router.navigateByUrl('/checkins/review');
      await settle(clients.fixture);
      expect(link('/clients').hasAttribute('aria-current')).toBe(false);
      expect(link('/checkins/review').getAttribute('aria-current')).toBe('page');

      await clients.router.navigateByUrl('/month');
      await settle(clients.fixture);
      expect(link('/').getAttribute('aria-current')).toBe('true');

      await clients.router.navigateByUrl('/training/exercises');
      await settle(clients.fixture);
      expect(clients.host.querySelector('.places [aria-current]')).toBeNull();
      // More holds the page: it carries the current place's bar, and its tile is the current one.
      expect(clients.more().classList).toContain('selected');
      await open(clients);
      const training = clients.host.querySelector<HTMLElement>(
        'a.tile[href="/training/programs"]',
      )!;
      expect(training.getAttribute('aria-current')).toBe('true');
      expect(training.classList).toContain('selected');
    });

    it('puts a dot on Check-ins and Messages while something waits, the number in words', async () => {
      const dock = await render({ day: dayOf(4, 2), unreadMessages: 3, unreadNotifications: 12 });
      const place = (href: string) =>
        dock.host.querySelector<HTMLElement>(`.places a[href="${href}"]`)!;

      expect(place('/checkins/review').querySelector('.dot')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      const words = (element: Element) =>
        element.querySelector('.tb-visually-hidden')?.textContent?.replace(/\s+/g, ' ').trim();
      expect(words(place('/checkins/review'))).toBe(', 2 check-ins to review');
      expect(words(place('/messages'))).toBe(', 3 unread messages');
      expect(place('/clients').querySelector('.dot')).toBeNull();

      await open(dock);
      const bell = dock.host.querySelector<HTMLElement>('a.tile[href="/notifications"]')!;
      expect(bell.querySelector('.count')?.textContent?.trim()).toBe('12');
      expect(bell.querySelector('.count')?.getAttribute('aria-hidden')).toBe('true');
      expect(words(bell)).toBe(', 12 unread');
    });

    it('shows no dot for check-ins while the day is not known, and a bare plate', async () => {
      const dock = await render({ status: 'loading', day: null });

      expect(dock.host.querySelector('.places a[href="/checkins/review"] .dot')).toBeNull();
      expect(dock.places()[2]).toBe('Today');
    });

    it('pops a dot only when its count goes from none to some after it is drawn', async () => {
      const dock = await render({ day: dayOf(4, 0), unreadMessages: 0 });
      dock.days.day.set(dayOf(4, 1));
      dock.messages.unread.set(2);
      await settle(dock.fixture);

      expect(
        dock.host.querySelector('.places a[href="/checkins/review"] .dot')?.classList,
      ).toContain('tb-pill-tick');
      expect(dock.host.querySelector('.places a[href="/messages"] .dot')?.classList).toContain(
        'tb-pill-tick',
      );
      TestBed.resetTestingModule();

      const drawn = await render({ day: dayOf(4, 1), unreadMessages: 2 });
      expect(drawn.host.querySelector('.dot.tb-pill-tick')).toBeNull();
    });

    it('draws nothing at a laptop’s width, and folds an open sheet when the window grows past it', async () => {
      const laptop = await render({ window: { phone: false } });
      expect(laptop.host.children).toHaveLength(0);
      TestBed.resetTestingModule();

      const phone = await render();
      await open(phone);
      for (const listener of widthChanges) listener({ matches: false });
      await settle(phone.fixture);

      expect(phone.opened).toEqual([true, false]);
      expect(phone.host.querySelector('nav')).toBeNull();
      // Its history entry is dropped: the page keeps its address and its place in history.
      expect(phone.location.getState()).not.toEqual(
        expect.objectContaining({ [SHEET_ENTRY]: true }),
      );
      expect(phone.location.path()).toBe('/clients');
    });
  });

  describe('More’s sheet', () => {
    it('opens on More: expanded, the page told, its tiles drawn, focus on the first, one history entry of the same address', async () => {
      const dock = await render();
      const more = dock.more();
      expect(more.getAttribute('aria-expanded')).toBe('false');
      expect(more.getAttribute('aria-controls')).toBe('coach-more');
      expect(dock.sheet().hasAttribute('inert')).toBe(true);

      await open(dock);

      expect(more.getAttribute('aria-expanded')).toBe('true');
      expect(dock.host.classList).toContain('open');
      expect(dock.opened).toEqual([true]);
      const sheet = dock.sheet();
      expect(sheet.getAttribute('role')).toBe('dialog');
      expect(sheet.getAttribute('aria-label')).toBe('More');
      expect(sheet.hasAttribute('inert')).toBe(false);
      expect(document.activeElement).toBe(sheet.querySelector('a.tile'));
      expect(dock.location.path()).toBe('/clients');
      expect(dock.location.getState()).toEqual(expect.objectContaining({ [SHEET_ENTRY]: true }));
      // While it is open no place in the row is lit but More.
      expect(dock.host.querySelector('.places a.selected')).toBeNull();
      expect(more.classList).toContain('selected');
    });

    for (const [way, fold] of [
      ['More', (dock: Awaited<ReturnType<typeof render>>) => dock.more().click()],
      [
        'the handle',
        (dock: Awaited<ReturnType<typeof render>>) =>
          dock.host.querySelector<HTMLButtonElement>('button.handle')!.click(),
      ],
      [
        'the page behind',
        (dock: Awaited<ReturnType<typeof render>>) =>
          dock.host.querySelector<HTMLElement>('.scrim')!.click(),
      ],
      [
        'Escape',
        () =>
          document.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
          ),
      ],
    ] as const) {
      it(`folds by ${way}: focus back on More, the page told, the entry it added gone, the page where it was`, async () => {
        const dock = await render();
        await open(dock);
        const back = vi.spyOn(dock.location, 'back');

        fold(dock);
        await settle(dock.fixture);

        expect(dock.more().getAttribute('aria-expanded')).toBe('false');
        expect(dock.opened).toEqual([true, false]);
        expect(document.activeElement).toBe(dock.more());
        expect(back).toHaveBeenCalledTimes(1);
        expect(dock.location.getState()).not.toEqual(
          expect.objectContaining({ [SHEET_ENTRY]: true }),
        );
        expect(dock.location.path()).toBe('/clients');
        expect(dock.router.url).toBe('/clients');
        expect(dock.sheet().hasAttribute('inert')).toBe(true);
      });
    }

    it('folds by the phone’s Back without leaving the page or stepping back again', async () => {
      const dock = await render();
      await open(dock);
      const back = vi.spyOn(dock.location, 'back');
      const navigate = vi.spyOn(dock.router, 'navigateByUrl');

      // The phone's Back: the browser leaves the sheet's entry for the one before it.
      dock.location.back();
      await settle(dock.fixture);

      expect(dock.more().getAttribute('aria-expanded')).toBe('false');
      expect(dock.opened).toEqual([true, false]);
      expect(document.activeElement).toBe(dock.more());
      expect(dock.location.path()).toBe('/clients');
      expect(dock.router.url).toBe('/clients');
      expect(navigate).not.toHaveBeenCalled();
      // The phone's own step back alone: the dock takes nothing more from history.
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('keeps its tiles drawn while it folds back, and lets them go once it has', async () => {
      const dock = await render({ window: { phone: true, still: false } });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      dock.more().click();
      dock.fixture.detectChanges();
      dock.more().click();
      dock.fixture.detectChanges();
      expect(dock.host.querySelectorAll('a.tile').length).toBeGreaterThan(0);
      expect(dock.host.classList).toContain('sheet-drawn');

      vi.advanceTimersByTime(SHEET_MOVE_MS);
      dock.fixture.detectChanges();
      expect(dock.host.querySelectorAll('a.tile')).toHaveLength(0);
      expect(dock.host.classList).not.toContain('sheet-drawn');
    });

    it('lets its tiles go at once where nothing moves', async () => {
      const dock = await render({ window: { phone: true, still: true } });
      await open(dock);
      dock.more().click();
      dock.fixture.detectChanges();

      expect(dock.host.querySelectorAll('a.tile')).toHaveLength(0);
      expect(dock.host.classList).not.toContain('sheet-drawn');
    });

    it('a tile followed folds it and replaces its entry, so Back from that page returns where it was opened', async () => {
      const dock = await render();
      await open(dock);
      const back = vi.spyOn(dock.location, 'back');

      dock.host.querySelector<HTMLAnchorElement>('a.tile[href="/products"]')!.click();
      await settle(dock.fixture);

      expect(dock.router.url).toBe('/products');
      expect(dock.opened).toEqual([true, false]);
      expect(back).not.toHaveBeenCalled();
      // The entry is the page's now, not the sheet's; and focus is left to the page that opened.
      expect(dock.location.getState()).not.toEqual(
        expect.objectContaining({ [SHEET_ENTRY]: true }),
      );
      expect(document.activeElement).not.toBe(dock.more());
      back.mockRestore();
      dock.location.back();
      await settle(dock.fixture);
      expect(dock.location.path()).toBe('/clients');
    });

    it('a place of the row followed while it is open does the same', async () => {
      const dock = await render();
      await open(dock);

      dock.host.querySelector<HTMLAnchorElement>('.places a[href="/messages"]')!.click();
      await settle(dock.fixture);

      expect(dock.router.url).toBe('/messages');
      expect(dock.opened).toEqual([true, false]);
      dock.location.back();
      await settle(dock.fixture);
      expect(dock.location.path()).toBe('/clients');
    });

    it('the page already open, pressed in the sheet, folds it and drops the entry it added', async () => {
      const dock = await render({ url: '/products' });
      await open(dock);
      const back = vi.spyOn(dock.location, 'back');

      dock.host.querySelector<HTMLAnchorElement>('a.tile[href="/products"]')!.click();
      await settle(dock.fixture);

      expect(dock.opened).toEqual([true, false]);
      expect(back).toHaveBeenCalledTimes(1);
      expect(dock.location.path()).toBe('/products');
      // The press went nowhere: focus back on More, where the person left the dock (R9.3b).
      expect(document.activeElement).toBe(dock.more());
    });

    it('folds as a navigation starts, so a page that asks before it is left asks with the page alive', async () => {
      let asked: boolean[] = [];
      const dock = await render({
        routes: [
          {
            path: 'products',
            children: [],
            canActivate: [() => false],
          },
        ],
      });
      dock.fixture.componentInstance.moreOpen.subscribe((open) => (asked = [...asked, open]));
      await open(dock);
      const back = vi.spyOn(dock.location, 'back');

      dock.host.querySelector<HTMLAnchorElement>('a.tile[href="/products"]')!.click();
      await settle(dock.fixture);

      // Refused: the page stays, folded, and the sheet's entry is gone. The router stepped back off it
      // itself (CX05b): a step of the dock's own as well would have left the page.
      expect(dock.router.url).toBe('/clients');
      expect(asked).toEqual([true, false]);
      expect(back).not.toHaveBeenCalled();
      expect(dock.location.path()).toBe('/clients');
      expect(dock.location.getState()).not.toEqual(
        expect.objectContaining({ [SHEET_ENTRY]: true }),
      );
      // The person stays: focus back on More, not on the folded sheet's tile (R9.3b).
      expect(document.activeElement).toBe(dock.more());
    });

    it('numbers its entry one past the page’s, as the router numbers a new entry (CX05b)', async () => {
      const dock = await render();
      const page = (dock.location.getState() as Record<string, unknown>)[ROUTER_PAGE_ID];
      expect(typeof page).toBe('number');

      await open(dock);

      expect(dock.location.getState()).toEqual(
        expect.objectContaining({ [SHEET_ENTRY]: true, [ROUTER_PAGE_ID]: (page as number) + 1 }),
      );
    });

    it('a tile followed, then a Back its page refuses: the page keeps its address and the history before it (CX05b)', async () => {
      const dock = await render({
        routes: [{ path: 'products', children: [], canDeactivate: [() => false] }],
      });
      dock.router.setUpLocationChangeListener();
      await open(dock);
      dock.host.querySelector<HTMLAnchorElement>('a.tile[href="/products"]')!.click();
      await settle(dock.fixture);
      expect(dock.location.path()).toBe('/products');

      dock.location.back();
      for (let turn = 0; turn < 6; turn++) await new Promise((resolve) => setTimeout(resolve));
      await settle(dock.fixture);

      expect(dock.router.url).toBe('/products');
      expect(dock.location.path()).toBe('/products');
    });

    it('leaves focus alone when a page refuses a navigation the sheet did not start', async () => {
      const dock = await render({
        routes: [{ path: 'products', children: [], canActivate: [() => false] }],
      });
      const elsewhere = document.createElement('button');
      document.body.append(elsewhere);
      elsewhere.focus();

      await dock.router.navigateByUrl('/products');
      await settle(dock.fixture);

      expect(document.activeElement).toBe(elsewhere);
      elsewhere.remove();
    });

    it('folds when the coaching space or the session changes, leaving the entry to the navigation that follows', async () => {
      const dock = await render();
      await open(dock);
      const back = vi.spyOn(dock.location, 'back');

      dock.context.invalidate();
      await settle(dock.fixture);

      expect(dock.opened).toEqual([true, false]);
      expect(back).not.toHaveBeenCalled();
    });

    it('opens again after folding, with one entry each time', async () => {
      const dock = await render();
      await open(dock);
      dock.more().click();
      await settle(dock.fixture);
      await open(dock);

      expect(dock.opened).toEqual([true, false, true]);
      expect(dock.location.getState()).toEqual(expect.objectContaining({ [SHEET_ENTRY]: true }));
      dock.location.back();
      await settle(dock.fixture);
      expect(dock.opened).toEqual([true, false, true, false]);
      expect(dock.location.path()).toBe('/clients');
    });
  });
  describe('the coaching space and the account (R9.3b)', () => {
    /** An element's words, its text pieces apart as a browser names a row of stacked lines. */
    const words = (element: Element | null) => {
      if (element === null) return undefined;
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const pieces: string[] = [];
      while (walker.nextNode()) pieces.push(walker.currentNode.textContent ?? '');
      return pieces.join(' ').replace(/\s+/g, ' ').trim();
    };
    /** The sheet's rows under the tiles, by what they say. */
    const rows = (dock: Awaited<ReturnType<typeof render>>) =>
      Array.from(dock.host.querySelectorAll<HTMLElement>('.who > .who-row')).map((row) => ({
        tag: row.tagName.toLowerCase(),
        text: words(row),
        expanded: row.getAttribute('aria-expanded'),
      }));
    /** The account list's rows: their words, and where a link leads. */
    const accountItems = (dock: Awaited<ReturnType<typeof render>>) =>
      Array.from(dock.host.querySelectorAll<HTMLElement>('#coach-more-account .who-item')).map(
        (item) => [words(item), item.getAttribute('href')],
      );
    const toggle = (dock: Awaited<ReturnType<typeof render>>, list: 'spaces' | 'account') =>
      dock.host.querySelector<HTMLButtonElement>(`button[aria-controls="coach-more-${list}"]`)!;
    const itemNamed = (dock: Awaited<ReturnType<typeof render>>, name: string) =>
      Array.from(dock.host.querySelectorAll<HTMLElement>('.who-item')).find(
        (item) => words(item) === name,
      )!;

    it('names a person’s one coaching space without a switch, and folds the account under its row', async () => {
      const dock = await render();
      expect(dock.host.querySelector('.who')).toBeNull();

      await open(dock);

      expect(rows(dock)).toEqual([
        { tag: 'p', text: 'AP Atlas Performance Coaching space', expanded: null },
        { tag: 'button', text: 'KH Karim Haddad Account, dark mode, sign out', expanded: 'false' },
      ]);
      expect(dock.host.querySelector('.space-mark')?.getAttribute('aria-hidden')).toBe('true');
      expect(dock.host.querySelector('.who-avatar')?.getAttribute('aria-hidden')).toBe('true');
      expect(dock.host.querySelector('#coach-more-account')).toBeNull();
      expect(dock.host.querySelector('[aria-controls="coach-more-spaces"]')).toBeNull();
    });

    it('opens the account under its row: the email, then everything the top bar’s account menu held, Sign out last', async () => {
      const dock = await render();
      await open(dock);

      toggle(dock, 'account').click();
      await settle(dock.fixture);

      expect(toggle(dock, 'account').getAttribute('aria-expanded')).toBe('true');
      expect(words(dock.host.querySelector('#coach-more-account .who-email'))).toBe(
        'karim@atlas.test',
      );
      expect(accountItems(dock)).toEqual([
        ['Password and security', '/account/security'],
        ['Dark mode', null],
        ['TB Gym website', '/about'],
        ['What changed', '/changelog'],
        ['Sign out', null],
      ]);
      // Light or dark in place, as the top bar's switch: a switch, not a page.
      const dark = itemNamed(dock, 'Dark mode');
      expect(dark.tagName).toBe('BUTTON');
      expect(dark.getAttribute('role')).toBe('switch');
      expect(dark.getAttribute('aria-checked')).toBe('false');
      expect(dock.host.querySelector('a[href="/admin/billing"]')).toBeNull();

      toggle(dock, 'account').click();
      await settle(dock.fixture);
      expect(toggle(dock, 'account').getAttribute('aria-expanded')).toBe('false');
      expect(dock.host.querySelector('#coach-more-account')).toBeNull();
    });

    it('gives the platform admin their four pages before Sign out, and nobody else', async () => {
      const admin = await render({ roles: ['PlatformAdmin'] });
      await open(admin);
      toggle(admin, 'account').click();
      await settle(admin.fixture);

      expect(accountItems(admin)).toEqual([
        ['Password and security', '/account/security'],
        ['Dark mode', null],
        ['TB Gym website', '/about'],
        ['What changed', '/changelog'],
        ['Platform billing', '/admin/billing'],
        ['Legal documents', '/admin/legal'],
        ['Coaches', '/admin/coaches'],
        ['House', '/admin/house'],
        ['Sign out', null],
      ]);
    });

    it('offers a person in two spaces the switch: each space with their role there, the open one marked, one list at a time', async () => {
      const dock = await render({ memberships: [ATLAS, BEIRUT] });
      await open(dock);

      expect(rows(dock)[0]).toEqual({
        tag: 'button',
        text: 'AP Atlas Performance Switch coaching space',
        expanded: 'false',
      });
      toggle(dock, 'spaces').click();
      await settle(dock.fixture);

      expect(toggle(dock, 'spaces').getAttribute('aria-expanded')).toBe('true');
      const list = dock.host.querySelector<HTMLElement>('#coach-more-spaces')!;
      expect(list.tagName).toBe('UL');
      expect(list.getAttribute('aria-label')).toBe('Coaching spaces');
      expect(
        Array.from(list.querySelectorAll('.who-item')).map((item) => [
          words(item),
          item.getAttribute('aria-current'),
        ]),
      ).toEqual([
        ['Atlas Performance Owner (current)', 'true'],
        ['Beirut Barbell Coach', null],
      ]);

      // Opening the account folds the spaces.
      toggle(dock, 'account').click();
      await settle(dock.fixture);
      expect(dock.host.querySelector('#coach-more-spaces')).toBeNull();
      expect(dock.host.querySelector('#coach-more-account')).not.toBeNull();
      expect(toggle(dock, 'spaces').getAttribute('aria-expanded')).toBe('false');
    });

    it('hands another space to App with the sheet still open, and folds the list to its row for the one already open', async () => {
      const dock = await render({ memberships: [ATLAS, BEIRUT] });
      await open(dock);
      toggle(dock, 'spaces').click();
      await settle(dock.fixture);

      itemNamed(dock, 'Atlas Performance Owner (current)').click();
      await settle(dock.fixture);
      expect(dock.workspaceSelected).not.toHaveBeenCalled();
      expect(dock.host.querySelector('#coach-more-spaces')).toBeNull();
      expect(document.activeElement).toBe(toggle(dock, 'spaces'));

      toggle(dock, 'spaces').click();
      await settle(dock.fixture);
      itemNamed(dock, 'Beirut Barbell Coach').click();
      await settle(dock.fixture);
      expect(dock.workspaceSelected).toHaveBeenCalledExactlyOnceWith('tenant-beirut');
      // App asks an open editor first; the space's change then folds the sheet.
      expect(dock.more().getAttribute('aria-expanded')).toBe('true');
      dock.context.invalidate();
      await settle(dock.fixture);
      expect(dock.opened).toEqual([true, false]);
    });

    it('hands Sign out to App, the sheet staying open behind any question it asks', async () => {
      const dock = await render();
      await open(dock);
      toggle(dock, 'account').click();
      await settle(dock.fixture);

      itemNamed(dock, 'Sign out').click();
      await settle(dock.fixture);

      expect(dock.signOut).toHaveBeenCalledTimes(1);
      expect(dock.opened).toEqual([true]);
      expect(dock.more().getAttribute('aria-expanded')).toBe('true');
    });

    it('folds its lists with the sheet, so it opens again with both rows folded', async () => {
      const dock = await render({ memberships: [ATLAS, BEIRUT] });
      await open(dock);
      toggle(dock, 'account').click();
      await settle(dock.fixture);

      dock.more().click();
      await settle(dock.fixture);
      await open(dock);

      expect(rows(dock).map((row) => row.expanded)).toEqual(['false', 'false']);
      expect(dock.host.querySelector('#coach-more-account')).toBeNull();
    });

    it('follows an account link as a tile is followed: the sheet folds and Back returns where it was opened', async () => {
      const dock = await render();
      await open(dock);
      toggle(dock, 'account').click();
      await settle(dock.fixture);

      itemNamed(dock, 'Password and security').click();
      await settle(dock.fixture);

      expect(dock.router.url).toBe('/account/security');
      expect(dock.opened).toEqual([true, false]);
      expect(dock.location.getState()).not.toEqual(
        expect.objectContaining({ [SHEET_ENTRY]: true }),
      );
      dock.location.back();
      await settle(dock.fixture);
      expect(dock.location.path()).toBe('/clients');
    });

    it('draws the space’s logo on its white tile where it has one', async () => {
      const dock = await render({ logoUrl: 'https://cdn.test/atlas.png' });
      await open(dock);

      const mark = dock.host.querySelector<HTMLElement>('.who .space-mark')!;
      expect(mark.classList).toContain('has-logo');
      expect(mark.querySelector('img')?.getAttribute('src')).toBe('https://cdn.test/atlas.png');
      expect(mark.querySelector('img')?.getAttribute('alt')).toBe('');
      mark.querySelector('img')!.dispatchEvent(new Event('error'));
      expect(dock.brand.logoFailed).toHaveBeenCalledTimes(1);
    });

    it('puts a dot on More while notifications are unread, the number in More’s name, and none at zero', async () => {
      const dock = await render({ unreadNotifications: 3 });
      const hidden = () =>
        words(dock.more().querySelector('.tb-visually-hidden'))?.replace(/\s+/g, ' ');

      expect(dock.more().querySelector('.glyph .dot')?.getAttribute('aria-hidden')).toBe('true');
      expect(hidden()).toBe(', 3 unread notifications');
      // The place keeps its label: the number is in its name, not on the row.
      expect(dock.places()[4]).toBe('More');

      dock.notifications.unread.set(1);
      await settle(dock.fixture);
      expect(hidden()).toBe(', 1 unread notification');

      dock.notifications.unread.set(0);
      await settle(dock.fixture);
      expect(dock.more().querySelector('.dot')).toBeNull();
      expect(dock.more().querySelector('.tb-visually-hidden')).toBeNull();
    });

    it('puts no dot on More where notifications are not open to the reader', async () => {
      const dock = await render({ unreadNotifications: 3, notifications: false });

      expect(dock.more().querySelector('.dot')).toBeNull();
      expect(dock.more().querySelector('.tb-visually-hidden')).toBeNull();
    });
  });
});
