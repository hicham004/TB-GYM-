import { Location } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Routes } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coachOwnTodayView } from '../../testing/coach-today-fixtures';
import { settle } from '../../testing/dom';
import { coachDayOf, type CoachDay } from '../core/coach-day/coach-day.models';
import { CoachDayStore, type CoachDayStatus } from '../core/coach-day/coach-day.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { NotificationStore } from '../core/notifications/notification.store';
import { TenantContext } from '../core/tenancy/tenant-context';
import { TenantStore } from '../core/tenancy/tenant.store';
import { CoachDock, PHONE_DOCK_QUERY, SHEET_ENTRY, SHEET_MOVE_MS } from './coach-dock';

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
];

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
  await TestBed.configureTestingModule({
    imports: [CoachDock],
    providers: [
      provideRouter([...(options.routes ?? []), ...PAGES.map((path) => ({ path, children: [] }))]),
      provideLocationMocks(),
      {
        provide: TenantStore,
        useValue: {
          isOwner: signal(options.owner ?? true),
          selectedTenantId: signal('tenant-atlas'),
        },
      },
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

      // Refused: the page stays, folded, and the sheet's entry is dropped.
      expect(dock.router.url).toBe('/clients');
      expect(asked).toEqual([true, false]);
      expect(back).toHaveBeenCalledTimes(1);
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
});
