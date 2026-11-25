import { Location } from '@angular/common';
import { signal } from '@angular/core';
import {
  type ComponentFixture,
  DeferBlockBehavior,
  DeferBlockState,
  TestBed,
} from '@angular/core/testing';
import { provideRouter, Router, type Routes } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { ClientAccessStore } from './core/access/client-access.store';
import { AuthStore } from './core/auth/auth.store';
import { ClientDayStore } from './core/client-day/client-day.store';
import { ClientCoachStore } from './core/client-self/client-coach.store';
import { ClientSelfStore } from './core/client-self/client-self.store';
import { UnsavedWork } from './core/forms/unsaved-work';
import { MessageUnreadStore } from './core/messaging/message-unread.store';
import { NotificationStore } from './core/notifications/notification.store';
import { LOAD_PAGE } from './core/routing/navigation-failure';
import { TenantStore } from './core/tenancy/tenant.store';
import { FULL_SCREEN, REDESIGNED, WEBSITE_PAGE } from './core/theme/redesigned-route';
import { CLIENT_TABS_BLOCK_SIZE } from './shell/client-tabs-block-size';
import { TOPBAR_BLOCK_SIZE } from './shell/coach-topbar-block-size';
import { FETCH_SHELL_FILE } from './shell/launch-shell';
import { fakeClientCoach, fakeClientDay, fakeClientSelf } from '../testing/client-dock-fakes';
import { settle } from '../testing/dom';
import { fakeClientAccess } from '../testing/today-fixtures';

const OWNER = {
  id: 'user-1',
  email: 'coach@example.test',
  displayName: 'Tarek Bou',
  preferredCulture: 'en-LB',
  emailConfirmed: true,
  roles: [],
};

const MEMBERSHIP = {
  tenantId: 'tenant-1',
  tenantName: 'TB Gym',
  tenantSlug: 'tb-gym',
  role: 'Owner' as const,
};

async function render(
  options: {
    signedIn?: boolean;
    owner?: boolean;
    coach?: boolean;
    unread?: number;
    unreadMessages?: number;
    client?: boolean;
    loading?: boolean;
    memberships?: (typeof MEMBERSHIP)[];
    selectedTenantId?: string;
    routes?: Routes;
    roles?: string[];
    /** The address the browser opened the app at, which the app reads as it starts (notes plan N2). */
    startAt?: string;
    /**
     * Manual holds every deferred block (the client's tabs, the coach's shell) until a test renders one
     * of its states.
     */
    deferBlocks?: DeferBlockBehavior;
    /** What asking for a shell's file as the app starts answers (plan R9.1a); fetched by nothing. */
    shellFile?: Promise<unknown>;
  } = {},
) {
  const clear = vi.fn();
  const loadPage = vi.fn();
  const fetchShellFile = vi.fn(() => options.shellFile ?? Promise.resolve());
  const clearMessages = vi.fn();
  const user = signal<(Omit<typeof OWNER, 'roles'> & { roles: string[] }) | null>(
    options.signedIn ? { ...OWNER, roles: options.roles ?? [] } : null,
  );
  const loading = signal(Boolean(options.loading));
  const select = vi.fn();
  const canCoach = Boolean(options.owner || options.coach);
  const membership = options.owner
    ? MEMBERSHIP
    : { ...MEMBERSHIP, role: options.coach ? ('Coach' as const) : ('Client' as const) };
  await TestBed.configureTestingModule({
    imports: [App],
    deferBlockBehavior: options.deferBlocks ?? DeferBlockBehavior.Playthrough,
    providers: [
      // A catch-all so signing out can navigate to /auth/sign-in without the router rejecting the
      // URL. The shell itself is what is under test; where it navigates to is a routing concern.
      provideRouter(options.routes ?? [{ path: '**', children: [] }]),
      { provide: LOAD_PAGE, useValue: loadPage },
      { provide: FETCH_SHELL_FILE, useValue: fetchShellFile },
      { provide: ClientAccessStore, useValue: fakeClientAccess() },
      // The dock's coach place and its plate read these (UI plan R7.1c, R7.2b); the shell is what is
      // under test here.
      { provide: ClientSelfStore, useValue: fakeClientSelf() },
      { provide: ClientCoachStore, useValue: fakeClientCoach() },
      { provide: ClientDayStore, useValue: fakeClientDay() },
      {
        provide: NotificationStore,
        useValue: {
          unread: signal(options.unread ?? 0),
          loading: signal(false),
          isAvailable: signal(Boolean(options.signedIn)),
          clear,
          refresh: vi.fn().mockResolvedValue(undefined),
          set: vi.fn(),
          decrement: vi.fn(),
        },
      },
      {
        provide: MessageUnreadStore,
        useValue: {
          unread: signal(options.unreadMessages ?? 0),
          loading: signal(false),
          answered: signal(true),
          isAvailable: signal(Boolean(options.signedIn)),
          clear: clearMessages,
          refresh: vi.fn().mockResolvedValue(undefined),
          set: vi.fn(),
        },
      },
      {
        provide: AuthStore,
        useValue: {
          user,
          loading,
          initialize: vi.fn().mockResolvedValue(undefined),
          logout: vi.fn().mockResolvedValue(undefined),
        },
      },
      {
        provide: TenantStore,
        useValue: {
          memberships: signal(options.signedIn ? (options.memberships ?? [MEMBERSHIP]) : []),
          selectedTenantId: signal(
            options.signedIn ? (options.selectedTenantId ?? 'tenant-1') : null,
          ),
          selectedMembership: signal(options.signedIn ? membership : undefined),
          canCoach: signal(canCoach),
          isOwner: signal(Boolean(options.owner)),
          isClient: signal(Boolean(options.client)),
          select,
        },
      },
    ],
  }).compileComponents();

  if (options.startAt) TestBed.inject(Location).replaceState(options.startAt);
  const fixture = TestBed.createComponent(App);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    clear,
    clearMessages,
    select,
    loadPage,
    fetchShellFile,
    auth: { user, loading },
  };
}

describe('App', () => {
  // The shell a test draws is remembered for the next start (shell/launch-shell.ts): each test starts with none.
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('creates the application shell', async () => {
    const { fixture, host } = await render({ signedIn: true, memberships: [] });

    expect(fixture.componentInstance).toBeTruthy();
    expect(host.querySelector('.brand')?.textContent).toContain('TB Gym');
  });

  /**
   * Three shells, and only ever one of them. A client must never be handed the coach sidebar, and a
   * signed-out visitor must never be handed either: the shell follows the membership the tenant
   * store validated, while the server and the route guards remain the thing that decides access.
   */
  it('gives an owner the coach shell and nobody else the client or public one', async () => {
    const { host } = await render({ signedIn: true, owner: true });

    expect(host.querySelector('app-coach-shell')).not.toBeNull();
    expect(host.querySelector('app-client-tabs')).toBeNull();
    // The pre-existing member top bar belongs to the other shell.
    expect(host.querySelector('.authenticated-nav')).toBeNull();
  });

  /**
   * A client gets the bottom tabs and no top bar at all: Notifications and Me are in Today's header,
   * and workspace switching and sign-out are on the Me page (339:2140).
   */
  it('gives a client the bottom tabs after the page, with no top bar', async () => {
    const { host } = await render({ signedIn: true, client: true, unread: 2, unreadMessages: 3 });

    expect(host.querySelector('app-coach-shell')).toBeNull();
    expect(host.querySelector('header.topbar')).toBeNull();
    expect(host.querySelector('.workspace-picker')).toBeNull();
    const tabs = host.querySelector('app-client-tabs');
    expect(tabs).not.toBeNull();
    // After <main>, so the tabs come last in reading and focus order.
    expect(host.querySelector('main')?.compareDocumentPosition(tabs!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(host.querySelector('main')?.classList).toContain('client-main');
    expect(host.classList).toContain('client-layout');
  });

  /** The workout player fills the screen (R5.4a): no tab bar over Finish workout, no page margin. */
  it('takes the tabs and the page margin away on a full-screen route, and brings them back', async () => {
    const { fixture, host } = await render({
      signedIn: true,
      client: true,
      routes: [
        { path: 'training/today', data: FULL_SCREEN, children: [] },
        { path: '**', children: [] },
      ],
    });
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/training/today');
    await settle(fixture);
    expect(host.querySelector('app-client-tabs')).toBeNull();
    expect(host.querySelector('main')?.classList).toContain('full-screen');

    await router.navigateByUrl('/');
    await settle(fixture);
    expect(host.querySelector('app-client-tabs')).not.toBeNull();
    expect(host.querySelector('main')?.classList).not.toContain('full-screen');
  });

  /**
   * The website's own page (`/about`, notes plan N2) fills the window as a visitor sees it, whoever
   * is signed in: its own header leads back, so the app draws none of its three shells around it.
   */
  describe('the website’s own page, opened inside the app (notes plan N2)', () => {
    const ROUTES: Routes = [
      { path: 'about', data: WEBSITE_PAGE, children: [] },
      { path: '**', children: [] },
    ];

    /** What the app draws around the page, as a person meets it. */
    function around(host: HTMLElement) {
      const main = host.querySelector<HTMLElement>('main')!;
      return {
        coachShell: host.querySelector('app-coach-shell') !== null,
        clientTabs: host.querySelector('app-client-tabs') !== null,
        // The coach shell's bar or the member's.
        topBar: host.querySelector('header.topbar') !== null,
        // The app's own skip link, a child of the app itself; the website's page brings its own.
        skipLink: host.querySelector(':scope > a.skip-link') !== null,
        layout: Array.from(host.classList).filter((name) => name.endsWith('-layout')),
        main: Array.from(main.classList).sort(),
        tabindex: main.getAttribute('tabindex'),
        mode: main.getAttribute('data-mode'),
      };
    }

    /** No shell at all: what a visitor has around the homepage. */
    const NOTHING = {
      coachShell: false,
      clientTabs: false,
      topBar: false,
      skipLink: false,
      layout: [],
      main: [],
      tabindex: null,
      mode: 'light',
    };

    const COACH_SHELL = {
      ...NOTHING,
      coachShell: true,
      topBar: true,
      skipLink: true,
      layout: ['coach-layout'],
      main: ['coach-main'],
      tabindex: '-1',
    };

    const PEOPLE = [
      { who: 'an owner', options: { owner: true }, shell: COACH_SHELL, remembered: 'coach' },
      { who: 'a coach', options: { coach: true }, shell: COACH_SHELL, remembered: 'coach' },
      {
        who: 'a client',
        options: { client: true },
        shell: {
          ...NOTHING,
          clientTabs: true,
          skipLink: true,
          layout: ['client-layout'],
          main: ['app-main', 'client-main'],
          tabindex: '-1',
        },
        remembered: 'client',
      },
      {
        who: 'someone signed in with no coaching space',
        options: { memberships: [] },
        shell: { ...NOTHING, topBar: true, main: ['app-main'] },
        remembered: null,
      },
    ];

    /** A navigation a guard holds never lets settle() return: a few turns and a redraw instead. */
    async function turns(fixture: ComponentFixture<unknown>): Promise<void> {
      for (let round = 0; round < 5; round++) {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
      }
    }

    /**
     * The coach's billing banner is drawn inside <main> once the page is idle and its code has
     * arrived, so it is waited for where it belongs; anywhere else a few turns give it the chance.
     */
    async function billingBanner(
      fixture: ComponentFixture<unknown>,
      host: HTMLElement,
      drawn: boolean,
    ): Promise<void> {
      if (drawn) {
        await vi.waitFor(
          () => {
            fixture.detectChanges();
            expect(host.querySelector('main app-billing-banner')).not.toBeNull();
          },
          { timeout: 3000 },
        );
      } else {
        await turns(fixture);
        expect(host.querySelector('app-billing-banner')).toBeNull();
      }
    }

    for (const { who, options, shell, remembered } of PEOPLE) {
      it(`draws no shell around it for ${who}, and brings theirs back on the next page`, async () => {
        const { fixture, host } = await render({ signedIn: true, ...options, routes: ROUTES });
        const router = TestBed.inject(Router);

        await router.navigateByUrl('/clients');
        await settle(fixture);
        await billingBanner(fixture, host, shell.coachShell);
        expect(around(host)).toEqual(shell);
        expect(localStorage.getItem('tb-gym.launch-shell')).toBe(remembered);

        await router.navigateByUrl('/about');
        await settle(fixture);
        await billingBanner(fixture, host, false);
        expect(around(host)).toEqual(NOTHING);
        expect(host.querySelector('.authenticated-nav')).toBeNull();
        // The page itself is all the one <main> holds.
        const main = host.querySelector('main#main-content')!;
        expect(Array.from(main.children).map((child) => child.localName)).toEqual([
          'router-outlet',
        ]);
        // Nothing of a starting app either: the session has answered.
        expect(
          host.querySelector('.launch, .frame-sidebar, .frame-topbar, .frame-tabs'),
        ).toBeNull();
        // The device still knows which frame to draw at its next start: the visit forgets nothing.
        expect(localStorage.getItem('tb-gym.launch-shell')).toBe(remembered);

        await router.navigateByUrl('/clients');
        await settle(fixture);
        await billingBanner(fixture, host, shell.coachShell);
        expect(around(host)).toEqual(shell);
        expect(localStorage.getItem('tb-gym.launch-shell')).toBe(remembered);
      });
    }

    it('gives a visitor there what a visitor has anywhere: nothing around the page', async () => {
      const { fixture, host } = await render({ routes: ROUTES });
      const router = TestBed.inject(Router);

      await router.navigateByUrl('/changelog');
      await settle(fixture);
      expect(around(host)).toEqual(NOTHING);
      const elsewhere = host.innerHTML;

      await router.navigateByUrl('/about');
      await settle(fixture);
      expect(around(host)).toEqual(NOTHING);
      expect(host.innerHTML).toBe(elsewhere);
      expect(localStorage.getItem('tb-gym.launch-shell')).toBeNull();
    });

    /**
     * An app that starts on the page (a reload there, or the address typed) knows it from its
     * address at once, before the router has recognised anything and before the session has
     * answered: its very first picture must not draw the frame of a shell that will not come. The
     * real route waits for the session as these do (`sessionKnownGuard`).
     */
    async function start(address: string, remembered: 'coach' | 'client') {
      localStorage.setItem('tb-gym.launch-shell', remembered);
      let sessionAnswers!: (allowed: boolean) => void;
      const session = new Promise<boolean>((resolve) => (sessionAnswers = resolve));
      const app = await render({
        loading: true,
        owner: remembered === 'coach',
        client: remembered === 'client',
        startAt: address,
        routes: [
          { path: 'about', data: WEBSITE_PAGE, canActivate: [() => session], children: [] },
          { path: '**', canActivate: [() => session], children: [] },
        ],
      });
      const router = TestBed.inject(Router);
      // What the app drew in its first moment, before the router had started on the address.
      const firstPicture = {
        frame: app.host.querySelector('.frame-sidebar, .frame-topbar, .frame-tabs') !== null,
        launch: app.host.querySelector('.launch') !== null,
      };
      // The app's first navigation. Not awaited: it ends only when the session answers.
      const arrived = router.navigateByUrl(address);
      await turns(app.fixture);
      return {
        ...app,
        router,
        firstPicture,
        answer: async () => {
          app.auth.user.set(OWNER);
          app.auth.loading.set(false);
          sessionAnswers(true);
          await arrived;
          await settle(app.fixture);
        },
      };
    }

    it.each(['coach', 'client'] as const)(
      'draws the plain launch screen, not the %s frame this device remembers, when the app starts there',
      async (remembered) => {
        const { fixture, host, router, answer, firstPicture } = await start('/about', remembered);

        // Not for one frame: the first picture is already the plain launch screen.
        expect(firstPicture).toEqual({ frame: false, launch: true });
        // Still starting: the session has not answered and the first navigation has not ended.
        expect(router.navigated).toBe(false);
        expect(host.querySelector('.frame-sidebar')).toBeNull();
        expect(host.querySelector('.frame-topbar')).toBeNull();
        expect(host.querySelector('.frame-tabs')).toBeNull();
        expect(host.classList).not.toContain('coach-layout');
        expect(host.classList).not.toContain('client-layout');
        expect(Array.from(host.querySelector('main')!.classList)).toEqual([]);
        // One thing says the app is loading, and it is the launch screen.
        const statuses = host.querySelectorAll('[role="status"]');
        expect(statuses).toHaveLength(1);
        expect(statuses[0].classList).toContain('launch');
        expect(statuses[0].textContent).toContain('Loading TB Gym');

        await answer();

        expect(router.url).toBe('/about');
        expect(host.querySelector('.launch')).toBeNull();
        expect(around(host)).toEqual(NOTHING);
        // The frame is kept for the next start, which may be on any page.
        expect(localStorage.getItem('tb-gym.launch-shell')).toBe(remembered);

        await router.navigateByUrl('/');
        await settle(fixture);
        expect(
          host.querySelector(remembered === 'coach' ? 'app-coach-shell' : 'app-client-tabs'),
        ).not.toBeNull();
      },
    );

    it('still draws the remembered frame while the session answers when the app starts on any other page', async () => {
      const { host, router, answer, firstPicture } = await start('/clients', 'coach');

      expect(firstPicture).toEqual({ frame: true, launch: false });
      expect(router.navigated).toBe(false);
      expect(host.querySelector('.frame-sidebar')?.getAttribute('aria-hidden')).toBe('true');
      expect(host.querySelector('.frame-topbar')?.getAttribute('aria-hidden')).toBe('true');
      expect(host.querySelector('.launch')).toBeNull();
      expect(host.classList).toContain('coach-layout');
      expect(host.querySelector('main')?.classList).toContain('coach-main');

      await answer();

      expect(router.url).toBe('/clients');
      expect(host.querySelector('.frame-sidebar')).toBeNull();
      expect(around(host)).toEqual(COACH_SHELL);
    });

    /**
     * A page that holds typed work asks before it is left. Until the person answers Leave and the
     * navigation ends they are still on that page, so its shell stays around it.
     */
    it('keeps the coach shell around a page that asks before it is left, until the person leaves', async () => {
      let answer!: (leave: boolean) => void;
      const asked = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
      const { fixture, host } = await render({
        signedIn: true,
        coach: true,
        routes: [
          { path: 'about', data: WEBSITE_PAGE, children: [] },
          { path: 'workspace', canDeactivate: [asked], children: [] },
          { path: '**', children: [] },
        ],
      });
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/workspace');
      await settle(fixture);
      expect(around(host)).toEqual(COACH_SHELL);

      // "TB Gym website" pressed with work typed: the page asks, and nothing has moved yet.
      const stayed = router.navigateByUrl('/about');
      await turns(fixture);
      expect(asked).toHaveBeenCalledTimes(1);
      expect(router.url).toBe('/workspace');
      expect(around(host)).toEqual(COACH_SHELL);

      // Stay.
      answer(false);
      expect(await stayed).toBe(false);
      await settle(fixture);
      expect(router.url).toBe('/workspace');
      expect(around(host)).toEqual(COACH_SHELL);

      // Pressed again, then Leave: the shell goes only once the navigation has ended.
      const left = router.navigateByUrl('/about');
      await turns(fixture);
      expect(asked).toHaveBeenCalledTimes(2);
      expect(around(host)).toEqual(COACH_SHELL);

      answer(true);
      expect(await left).toBe(true);
      await settle(fixture);
      expect(router.url).toBe('/about');
      expect(around(host)).toEqual(NOTHING);
    });

    /**
     * The page's code is fetched when it is first opened. If that fails on an app started there, no
     * page was reached: the person's shell is drawn after all, with its ways to every other page.
     */
    it('draws the shell after all when the app starts there and the page cannot be opened', async () => {
      const { fixture, host } = await render({
        signedIn: true,
        owner: true,
        startAt: '/about',
        routes: [
          {
            path: 'about',
            data: WEBSITE_PAGE,
            loadComponent: () => Promise.reject(new Error('The page could not be fetched.')),
          },
          { path: '**', children: [] },
        ],
      });
      const router = TestBed.inject(Router);
      expect(around(host)).toEqual(NOTHING);

      await expect(router.navigateByUrl('/about')).rejects.toThrow('could not be fetched');
      await settle(fixture);

      await billingBanner(fixture, host, true);
      expect(around(host)).toEqual(COACH_SHELL);
    });
  });

  it('lets a client skip to the page, without a fragment navigation', async () => {
    const { host } = await render({ signedIn: true, client: true });
    const skip = host.querySelector<HTMLAnchorElement>('a.skip-link')!;
    const main = host.querySelector<HTMLElement>('main')!;

    expect(host.firstElementChild).toBe(skip);
    expect(main.getAttribute('tabindex')).toBe('-1');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    skip.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(main);
  });

  it('lets an owner or a coach skip the sidebar and the top bar to the page (audit WEB-13)', async () => {
    for (const role of [{ owner: true }, { coach: true }]) {
      const { host } = await render({ signedIn: true, ...role });
      const skip = host.querySelector<HTMLAnchorElement>('a.skip-link')!;
      const main = host.querySelector<HTMLElement>('main')!;

      // Before the sidebar, so it is the first thing a keyboard reaches.
      expect(host.firstElementChild).toBe(skip);
      expect(skip.textContent?.trim()).toBe('Skip to content');
      expect(skip.compareDocumentPosition(host.querySelector('app-coach-shell')!)).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      expect(main.getAttribute('tabindex')).toBe('-1');
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      skip.dispatchEvent(click);

      expect(click.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(main);
      TestBed.resetTestingModule();
    }
  });

  /**
   * Signed-out pages (the homepage, sign-in and the rest of /auth, invitations) draw their own
   * header, so a visitor gets no app chrome at all: no coach sidebar, no member bar, no client tabs.
   */
  it('keeps the signed-out shell separate from both', async () => {
    const { host } = await render();

    expect(host.querySelector('app-coach-shell')).toBeNull();
    expect(host.querySelector('app-client-tabs')).toBeNull();
    expect(host.querySelector('header.topbar')).toBeNull();
    expect(host.querySelector('main router-outlet')).not.toBeNull();
  });

  /**
   * An account with a session but no workspace keeps the member top bar: it has no membership, so
   * there is no coach navigation to show and nothing to switch between.
   */
  it('keeps the member top bar for a signed-in account without a workspace', async () => {
    const { host } = await render({ signedIn: true, memberships: [] });

    expect(host.querySelector('app-coach-shell')).toBeNull();
    expect(host.querySelector('app-client-tabs')).toBeNull();
    expect(host.querySelector('.authenticated-nav')).not.toBeNull();
    expect(host.querySelector('.workspace-picker')).toBeNull();
  });

  /**
   * The bar takes the mode of the page under it (V2): the person's own on Today and the redesigned
   * pages, so no white band sits over a dark page, and light on /train and /legal, which stay light.
   */
  it('draws the member top bar in the mode of the page under it', async () => {
    const { fixture, host } = await render({
      signedIn: true,
      memberships: [],
      routes: [
        { path: '', pathMatch: 'full', data: REDESIGNED, children: [] },
        { path: 'train', children: [] },
        { path: 'legal/:documentId', children: [] },
        { path: '**', children: [] },
      ],
    });
    const router = TestBed.inject(Router);
    const mode = async (url: string) => {
      await router.navigateByUrl(url);
      await settle(fixture);
      const bar = host.querySelector('header.topbar');
      expect(bar, url).not.toBeNull();
      return bar!.getAttribute('data-mode');
    };

    expect(await mode('/')).toBeNull();
    expect(await mode('/train')).toBe('light');
    expect(await mode('/legal/terms')).toBe('light');
    expect(await mode('/')).toBeNull();
  });

  /**
   * A platform admin with no workspace reaches the admin's pages from that bar (notes plan N4a), the
   * House last, after Coaches (N9a2).
   */
  it('links the platform admin’s pages from the member top bar, Coaches then House last', async () => {
    const admin = await render({ signedIn: true, memberships: [], roles: ['PlatformAdmin'] });

    const links = Array.from(
      admin.host.querySelectorAll<HTMLAnchorElement>('.session-controls a.account-link'),
    )
      .map((link) => [link.textContent?.trim(), link.getAttribute('href')])
      .filter(([, href]) => href?.startsWith('/admin/'));
    expect(links).toEqual([
      ['Platform billing', '/admin/billing'],
      ['Legal documents', '/admin/legal'],
      ['Coaches', '/admin/coaches'],
      ['House', '/admin/house'],
    ]);
    TestBed.resetTestingModule();

    const member = await render({ signedIn: true, memberships: [] });
    expect(member.host.querySelector('.authenticated-nav')).not.toBeNull();
    expect(member.host.querySelector('a[href^="/admin/"]')).toBeNull();
  });

  /** A known session that is being re-read keeps its shell rather than flashing another one. */
  it('waits for the first membership list instead of flashing the member bar', async () => {
    const { host } = await render({ signedIn: true, owner: true, loading: true, memberships: [] });

    expect(host.querySelector('app-coach-shell')).toBeNull();
    expect(host.querySelector('.authenticated-nav')).toBeNull();
    expect(host.querySelector('.launch')).not.toBeNull();
  });

  /**
   * The installed app starts on a launch screen, not on a bar saying "Checking session". Only the
   * first wait is a launch. Signing in waits again, and that draws nothing over the sign-in form
   * and leaves its margins alone (audit WEB-9): the button already says it is signing in.
   */
  it('draws the launch screen for the first wait only, and nothing over the form while signing in', async () => {
    const { fixture, host, auth } = await render({ loading: true });

    expect(host.querySelector('.launch')?.getAttribute('role')).toBe('status');
    expect(host.querySelector('.launch')?.textContent).toContain('Loading TB Gym');
    expect(host.querySelector('.topbar')).toBeNull();

    auth.loading.set(false);
    await settle(fixture);
    expect(host.querySelector('.launch')).toBeNull();

    auth.loading.set(true);
    await settle(fixture);
    expect(host.querySelector('.launch')).toBeNull();
    expect(host.querySelector('.topbar')).toBeNull();
    expect(host.textContent).not.toContain('Checking session');

    // Signed in, memberships still on their way: the form keeps its place until the app moves on.
    auth.user.set(OWNER);
    await settle(fixture);
    expect(host.querySelector('.topbar')).toBeNull();
    expect(host.querySelector('main')?.classList.contains('app-main')).toBe(false);
  });

  describe('the frame of the shell this device last drew (audit UIQ-5)', () => {
    it('draws a returning coach’s sidebar and top bar, empty, while the session answers', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'coach');
      const { fixture, host, auth } = await render({ loading: true, owner: true });

      expect(host.classList).toContain('coach-layout');
      expect(host.querySelector('.frame-sidebar')?.getAttribute('aria-hidden')).toBe('true');
      expect(host.querySelector('.frame-topbar')?.getAttribute('aria-hidden')).toBe('true');
      // The phone dock's frame after the page, as the client's tabs' frame is (R9.3a).
      expect(host.querySelector('main + .frame-coach-dock')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      expect(host.querySelector('[role="status"]')?.textContent).toContain('Loading TB Gym');
      expect(host.querySelector('.launch')).toBeNull();
      expect(host.querySelector('main')?.classList).toContain('coach-main');
      // The page area takes the person's mode with the frame, never a light page between dark bars.
      expect(host.querySelector('main')?.hasAttribute('data-mode')).toBe(false);

      auth.user.set(OWNER);
      auth.loading.set(false);
      await settle(fixture);

      // The shell takes the frame's places: the page keeps its own.
      expect(host.querySelector('.frame-sidebar')).toBeNull();
      expect(host.querySelector('.frame-topbar')).toBeNull();
      expect(host.querySelector('.frame-coach-dock')).toBeNull();
      expect(host.querySelector('app-coach-shell')).not.toBeNull();
      expect(host.querySelector('main + app-coach-dock')).not.toBeNull();
      expect(host.querySelector('main')?.classList).toContain('coach-main');
    });

    it('tells the coach’s frame how this device keeps the dock, so it stands at the width the dock arrives at (R9.1c)', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'coach');
      localStorage.setItem('tb-gym.coach-dock', 'folded');
      const folded = await render({ loading: true, owner: true });
      expect(folded.host.getAttribute('data-dock-fold')).toBe('folded');
      expect(folded.host.querySelector('.frame-sidebar')).not.toBeNull();
      TestBed.resetTestingModule();

      localStorage.setItem('tb-gym.coach-dock', 'open');
      const open = await render({ loading: true, owner: true });
      expect(open.host.getAttribute('data-dock-fold')).toBe('open');
      TestBed.resetTestingModule();

      // Nothing kept: the stylesheet folds the frame below 1280 px, as the shell folds the dock.
      localStorage.removeItem('tb-gym.coach-dock');
      const none = await render({ loading: true, owner: true });
      expect(none.host.hasAttribute('data-dock-fold')).toBe(false);
      TestBed.resetTestingModule();

      // Only the coach's layout has a dock.
      localStorage.setItem('tb-gym.launch-shell', 'client');
      localStorage.setItem('tb-gym.coach-dock', 'folded');
      const client = await render({ loading: true, client: true });
      expect(client.host.hasAttribute('data-dock-fold')).toBe(false);
    });

    it('draws a returning client’s tabs, empty, after the page', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'client');
      const { fixture, host, auth } = await render({ loading: true, client: true });

      expect(host.classList).toContain('client-layout');
      expect(host.querySelector('main + .frame-tabs')?.getAttribute('aria-hidden')).toBe('true');
      expect(host.querySelector('.frame-sidebar')).toBeNull();
      expect(host.querySelector('main')?.classList).toContain('client-main');

      auth.user.set(OWNER);
      auth.loading.set(false);
      await settle(fixture);

      expect(host.querySelector('.frame-tabs')).toBeNull();
      expect(host.querySelector('main + app-client-tabs')).not.toBeNull();
    });

    it('remembers the shell drawn for the next start, and forgets it once nobody is signed in', async () => {
      const { fixture, auth } = await render({ signedIn: true, owner: true });
      expect(localStorage.getItem('tb-gym.launch-shell')).toBe('coach');

      auth.user.set(null);
      await settle(fixture);

      expect(localStorage.getItem('tb-gym.launch-shell')).toBeNull();
    });

    it('asks for the serif the signed-in pages greet with as soon as the shell is known, once', async () => {
      const load = vi.fn().mockResolvedValue([]);
      Object.defineProperty(document, 'fonts', { configurable: true, value: { load } });
      try {
        localStorage.setItem('tb-gym.launch-shell', 'client');
        const { fixture, auth } = await render({ loading: true, client: true });
        expect(load).toHaveBeenCalledTimes(1);
        expect(load).toHaveBeenCalledWith('1em "TB Home Serif"');

        auth.user.set(OWNER);
        auth.loading.set(false);
        await settle(fixture);
        expect(load).toHaveBeenCalledTimes(1);

        TestBed.resetTestingModule();
        localStorage.clear();
        await render();
        // A visitor's pages never asked for it.
        expect(load).toHaveBeenCalledTimes(1);
      } finally {
        delete (document as { fonts?: unknown }).fonts;
      }
    });

    it('draws the plain launch screen when this device remembers no shell, or something else', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'admin');
      const { host } = await render({ loading: true, owner: true });

      expect(host.querySelector('.launch')).not.toBeNull();
      expect(host.querySelector('.frame-sidebar')).toBeNull();
      expect(host.classList).not.toContain('coach-layout');
    });
  });

  /**
   * The client's tabs are a file of their own, outside the first download (plan R7.1a): their empty
   * frame stands in while the file arrives, and says so, with Reload, if it could not be fetched.
   */
  describe('the client’s tabs, a file of their own (plan R7.1a)', () => {
    const root = document.documentElement.style;

    // jsdom has no layout: the observer reports once on observe, and every height reads as 0px.
    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly report: () => void) {}
          observe(): void {
            this.report();
          }
          disconnect(): void {
            // Nothing to release.
          }
        },
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      root.removeProperty(CLIENT_TABS_BLOCK_SIZE);
    });

    it('stands their empty frame in after the page while the file arrives, then hands over', async () => {
      const { fixture, host } = await render({
        signedIn: true,
        client: true,
        deferBlocks: DeferBlockBehavior.Manual,
      });

      expect(host.querySelector('app-client-tabs')).toBeNull();
      const frame = host.querySelector('main + .frame-tabs');
      expect(frame?.getAttribute('aria-hidden')).toBe('true');
      expect(frame?.classList).not.toContain('frame-tabs-failed');
      // A pinned element (the chat's composer) reads the bar's height from the frame already.
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('0px');

      const [tabs] = await fixture.getDeferBlocks();
      await tabs.render(DeferBlockState.Complete);
      await settle(fixture);

      expect(host.querySelector('.frame-tabs')).toBeNull();
      expect(host.querySelector('main + app-client-tabs')).not.toBeNull();
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('0px');
    });

    it('says the menu could not be loaded, and offers Reload, when the file cannot be fetched', async () => {
      const { fixture, host, loadPage } = await render({
        signedIn: true,
        client: true,
        deferBlocks: DeferBlockBehavior.Manual,
      });
      await TestBed.inject(Router).navigateByUrl('/progress?range=12w');
      await settle(fixture);

      const [tabs] = await fixture.getDeferBlocks();
      await tabs.render(DeferBlockState.Error);
      await settle(fixture);

      const frame = host.querySelector<HTMLElement>('main + .frame-tabs.frame-tabs-failed')!;
      expect(frame).not.toBeNull();
      // Not hidden: it is what tells the person why there are no tabs.
      expect(frame.hasAttribute('aria-hidden')).toBe(false);
      expect(host.querySelector('app-client-tabs')).toBeNull();
      // One row, in the tabs' own box: the line and Reload.
      const rows = frame.querySelectorAll('.frame-tabs-row');
      expect(rows).toHaveLength(1);
      const line = rows[0].querySelector('[role="alert"]');
      expect(line?.textContent?.trim()).toBe('The menu couldn’t be loaded.');
      const reload = rows[0].querySelector<HTMLButtonElement>('button')!;
      expect(reload.textContent?.trim()).toBe('Reload');
      expect(reload.type).toBe('button');
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('0px');

      // Offline, loading the page in full would swap the app for the browser's offline page.
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      try {
        reload.click();
        expect(loadPage).not.toHaveBeenCalled();
      } finally {
        delete (window.navigator as { onLine?: boolean }).onLine;
      }

      reload.click();
      expect(loadPage).toHaveBeenCalledTimes(1);
      expect(loadPage).toHaveBeenCalledWith(expect.stringMatching(/\/progress\?range=12w$/));
    });

    /** As the app has it: the player's mark sits in the lazy training routes. */
    const PLAYER_ROUTES: Routes = [
      {
        path: 'training',
        loadChildren: () => Promise.resolve([{ path: 'today', data: FULL_SCREEN, children: [] }]),
      },
      { path: '**', children: [] },
    ];

    it('draws neither the tabs nor their frame when the app starts on the workout player', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'client');
      const { fixture, host, auth } = await render({
        loading: true,
        client: true,
        startAt: '/training/today?sessionId=session-1',
        routes: PLAYER_ROUTES,
      });

      // While the session answers: the client's layout, and no frame of the tabs over the player.
      expect(host.classList).toContain('client-layout');
      expect(host.querySelector('.frame-tabs')).toBeNull();

      auth.user.set(OWNER);
      auth.loading.set(false);
      await settle(fixture);
      // The session has answered, the first navigation has not ended: still no tabs.
      expect(host.querySelector('app-client-tabs, .frame-tabs')).toBeNull();
      expect(host.querySelector('main')?.classList).toContain('full-screen');

      const router = TestBed.inject(Router);
      await router.navigateByUrl('/training/today?sessionId=session-1');
      await settle(fixture);
      expect(host.querySelector('app-client-tabs, .frame-tabs')).toBeNull();
      expect(host.querySelector('main')?.classList).toContain('full-screen');

      await router.navigateByUrl('/');
      await settle(fixture);
      expect(host.querySelector('main + app-client-tabs')).not.toBeNull();
      expect(host.querySelector('main')?.classList).not.toContain('full-screen');
    });

    it('brings the tabs back when the app starts on the player and the player cannot be opened', async () => {
      const { fixture, host } = await render({
        signedIn: true,
        client: true,
        startAt: '/training/today',
        routes: [
          {
            path: 'training',
            loadChildren: () => Promise.reject(new Error('The player could not be fetched.')),
          },
          { path: '**', children: [] },
        ],
      });
      expect(host.querySelector('app-client-tabs')).toBeNull();

      await expect(TestBed.inject(Router).navigateByUrl('/training/today')).rejects.toThrow(
        'could not be fetched',
      );
      await settle(fixture);

      expect(host.querySelector('main + app-client-tabs')).not.toBeNull();
      expect(host.querySelector('main')?.classList).not.toContain('full-screen');
    });
  });

  /**
   * The coach's sidebar and top bar are a file of their own, outside the first download (plan R9.1a):
   * their empty frame stands in while the file arrives, and says so, with Reload, if it could not be
   * fetched.
   */
  describe('the coach’s shell, a file of its own (plan R9.1a)', () => {
    const root = document.documentElement.style;

    // jsdom has no layout: the observer reports once on observe, and every height reads as 0px.
    beforeEach(() => {
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(private readonly report: () => void) {}
          observe(): void {
            this.report();
          }
          disconnect(): void {
            // Nothing to release.
          }
        },
      );
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      root.removeProperty(TOPBAR_BLOCK_SIZE);
      root.removeProperty(CLIENT_TABS_BLOCK_SIZE);
    });

    it('stands the sidebar’s and top bar’s empty frame in while the file arrives, then hands over', async () => {
      const { fixture, host } = await render({
        signedIn: true,
        owner: true,
        deferBlocks: DeferBlockBehavior.Manual,
      });

      expect(host.querySelector('app-coach-shell')).toBeNull();
      expect(host.classList).toContain('coach-layout');
      expect(host.querySelector('main')?.classList).toContain('coach-main');
      const sidebar = host.querySelector('.frame-sidebar');
      const bar = host.querySelector('.frame-topbar');
      expect(sidebar?.getAttribute('aria-hidden')).toBe('true');
      expect(bar?.getAttribute('aria-hidden')).toBe('true');
      expect(bar?.classList).not.toContain('frame-topbar-failed');
      // The skip link still comes first, and a sticky part of a page (the chat thread's header) reads
      // the bar's height from the frame already.
      expect(host.firstElementChild?.classList).toContain('skip-link');
      expect(root.getPropertyValue(TOPBAR_BLOCK_SIZE)).toBe('0px');

      const [shell] = await fixture.getDeferBlocks();
      await shell.render(DeferBlockState.Complete);
      await settle(fixture);

      expect(host.querySelector('.frame-sidebar, .frame-topbar')).toBeNull();
      expect(host.querySelector('app-coach-shell .sidebar')).not.toBeNull();
      expect(host.querySelector('app-coach-shell .topbar')).not.toBeNull();
      // The shell's own bar publishes it now, and takes it away when the shell goes.
      expect(root.getPropertyValue(TOPBAR_BLOCK_SIZE)).toBe('0px');
      fixture.destroy();
      expect(root.getPropertyValue(TOPBAR_BLOCK_SIZE)).toBe('');
    });

    it('says the menu could not be loaded, and offers Reload, when the file cannot be fetched', async () => {
      const { fixture, host, loadPage } = await render({
        signedIn: true,
        coach: true,
        deferBlocks: DeferBlockBehavior.Manual,
      });
      await TestBed.inject(Router).navigateByUrl('/clients?status=active');
      await settle(fixture);

      const [shell] = await fixture.getDeferBlocks();
      await shell.render(DeferBlockState.Error);
      await settle(fixture);

      expect(host.querySelector('app-coach-shell')).toBeNull();
      // The sidebar's frame stays empty and hidden; the bar's, drawn at every width, says why.
      expect(host.querySelector('.frame-sidebar')?.getAttribute('aria-hidden')).toBe('true');
      const bar = host.querySelector<HTMLElement>('.frame-topbar.frame-topbar-failed')!;
      expect(bar).not.toBeNull();
      expect(bar.hasAttribute('aria-hidden')).toBe(false);
      const line = bar.querySelector('[role="alert"]');
      expect(line?.textContent?.trim()).toBe('The menu couldn’t be loaded.');
      const reload = bar.querySelector<HTMLButtonElement>('button')!;
      expect(reload.textContent?.trim()).toBe('Reload');
      expect(reload.type).toBe('button');
      expect(root.getPropertyValue(TOPBAR_BLOCK_SIZE)).toBe('0px');
      // The page is still reachable past it.
      expect(host.querySelector('.skip-link')).not.toBeNull();
      expect(host.querySelector('main')?.classList).toContain('coach-main');

      // Offline, loading the page in full would swap the app for the browser's offline page.
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
      try {
        reload.click();
        expect(loadPage).not.toHaveBeenCalled();
      } finally {
        delete (window.navigator as { onLine?: boolean }).onLine;
      }

      reload.click();
      expect(loadPage).toHaveBeenCalledTimes(1);
      expect(loadPage).toHaveBeenCalledWith(expect.stringMatching(/\/clients\?status=active$/));
    });

    it('stands the phone dock’s empty frame in after the page while its file arrives, then hands over (R9.3a)', async () => {
      const { fixture, host } = await render({
        signedIn: true,
        owner: true,
        deferBlocks: DeferBlockBehavior.Manual,
      });

      // The client's frame, the same ground and plate, as the coach grid's last row below 1024 px.
      const frame = host.querySelector('main + .frame-tabs.frame-coach-dock');
      expect(frame?.getAttribute('aria-hidden')).toBe('true');
      expect(frame?.classList).not.toContain('frame-tabs-failed');
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('0px');

      const dock = (await fixture.getDeferBlocks()).at(-1)!;
      await dock.render(DeferBlockState.Complete);
      await settle(fixture);

      expect(host.querySelector('.frame-coach-dock')).toBeNull();
      // After the page, so it comes last in reading and focus order, as the client's tabs do.
      expect(host.querySelector('main + app-coach-dock nav.coach-dock')).not.toBeNull();
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('0px');
      fixture.destroy();
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('');
    });

    it('says the menu could not be loaded at the dock’s place, and offers Reload, when its file cannot be fetched', async () => {
      const { fixture, host, loadPage } = await render({
        signedIn: true,
        coach: true,
        deferBlocks: DeferBlockBehavior.Manual,
      });

      const dock = (await fixture.getDeferBlocks()).at(-1)!;
      await dock.render(DeferBlockState.Error);
      await settle(fixture);

      expect(host.querySelector('app-coach-dock')).toBeNull();
      const frame = host.querySelector<HTMLElement>(
        'main + .frame-tabs.frame-tabs-failed.frame-coach-dock',
      )!;
      expect(frame.hasAttribute('aria-hidden')).toBe(false);
      expect(frame.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
        'The menu couldn’t be loaded.',
      );
      const reload = frame.querySelector<HTMLButtonElement>('button')!;
      expect(reload.textContent?.trim()).toBe('Reload');
      reload.click();
      expect(loadPage).toHaveBeenCalledTimes(1);
    });

    it('makes the page behind the dock’s open More inert, and alive again when it folds or the shell goes (R9.3a)', async () => {
      const { fixture, host, auth } = await render({ signedIn: true, owner: true });
      const inert = () =>
        ['.skip-link', 'app-coach-shell', 'main'].filter((selector) =>
          host.querySelector(selector)?.hasAttribute('inert'),
        );
      const more = () => host.querySelector<HTMLButtonElement>('app-coach-dock button.more')!;
      expect(inert()).toEqual([]);

      more().click();
      await settle(fixture);
      expect(more().getAttribute('aria-expanded')).toBe('true');
      expect(inert()).toEqual(['.skip-link', 'app-coach-shell', 'main']);
      // The dock itself stays alive: More folds it again.
      expect(host.querySelector('app-coach-dock')?.closest('[inert]')).toBeNull();

      more().click();
      await settle(fixture);
      expect(inert()).toEqual([]);

      // Open when the session ends: the next coach shell starts with the page alive.
      more().click();
      await settle(fixture);
      auth.user.set(null);
      await settle(fixture);
      expect(host.querySelector('app-coach-dock')).toBeNull();
      expect(host.querySelector('main')?.hasAttribute('inert')).toBe(false);
      auth.user.set({ ...OWNER, roles: [] });
      await settle(fixture);
      expect(host.querySelector('app-coach-dock')).not.toBeNull();
      expect(inert()).toEqual([]);
    });

    it('switches the coaching space and signs out from the dock’s More as the top bar does, an open editor asked first (R9.3b)', async () => {
      const BEIRUT = {
        ...MEMBERSHIP,
        tenantId: 'tenant-2',
        tenantName: 'Beirut Barbell',
        tenantSlug: 'beirut',
      };
      const { fixture, host, select, clear, clearMessages } = await render({
        signedIn: true,
        owner: true,
        memberships: [MEMBERSHIP, BEIRUT],
      });
      const editor = { canLeave: vi.fn(() => Promise.resolve(false)) };
      const unregister = TestBed.inject(UnsavedWork).register(editor);
      const logout = vi.mocked(TestBed.inject(AuthStore).logout);
      const dock = () => host.querySelector<HTMLElement>('app-coach-dock')!;
      const press = async (element: HTMLElement) => {
        element.click();
        await settle(fixture);
        // The editor answers in a later turn.
        await new Promise((resolve) => setTimeout(resolve));
        await settle(fixture);
      };
      const named = (selector: string, words: string) =>
        Array.from(dock().querySelectorAll<HTMLElement>(selector)).find((element) =>
          element.textContent?.includes(words),
        )!;

      await press(dock().querySelector<HTMLElement>('button.more')!);
      await press(dock().querySelector<HTMLElement>('[aria-controls="coach-more-spaces"]')!);
      await press(named('#coach-more-spaces .who-item', 'Beirut Barbell'));
      expect(editor.canLeave).toHaveBeenCalledTimes(1);
      expect(select).not.toHaveBeenCalled();

      await press(dock().querySelector<HTMLElement>('[aria-controls="coach-more-account"]')!);
      await press(named('#coach-more-account .who-item', 'Sign out'));
      expect(editor.canLeave).toHaveBeenCalledTimes(2);
      expect(logout).not.toHaveBeenCalled();
      expect(clear).not.toHaveBeenCalled();
      // "Stay" leaves the person in the sheet, where they were.
      expect(dock().querySelector('button.more')?.getAttribute('aria-expanded')).toBe('true');

      editor.canLeave.mockImplementation(() => Promise.resolve(true));
      await press(named('#coach-more-account .who-item', 'Sign out'));
      expect(logout).toHaveBeenCalledTimes(1);
      expect(clear).toHaveBeenCalled();
      expect(clearMessages).toHaveBeenCalled();
      unregister();
    });

    it('asks for the coach shell’s file as the app starts when this device last drew it', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'coach');
      const { fetchShellFile } = await render({ loading: true, owner: true });

      expect(fetchShellFile).toHaveBeenCalledTimes(1);
      expect(fetchShellFile).toHaveBeenCalledWith('coach');
    });

    it('asks for the client’s tabs’ file instead when this device last drew those', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'client');
      const { fetchShellFile } = await render({ loading: true, client: true });

      expect(fetchShellFile).toHaveBeenCalledTimes(1);
      expect(fetchShellFile).toHaveBeenCalledWith('client');
    });

    it('asks for no shell’s file when this device remembers none, the block fetching its own', async () => {
      const { fetchShellFile, host } = await render({ signedIn: true, owner: true });

      expect(fetchShellFile).not.toHaveBeenCalled();
      expect(host.querySelector('app-coach-shell')).not.toBeNull();
    });

    it('leaves a failed early request to the deferred block, which shows it', async () => {
      localStorage.setItem('tb-gym.launch-shell', 'coach');
      // Swallowed: a rejection left unhandled would fail this run.
      const { fetchShellFile, host } = await render({
        signedIn: true,
        owner: true,
        shellFile: Promise.reject(new Error('The shell could not be fetched.')),
      });
      await new Promise((resolve) => setTimeout(resolve));

      expect(fetchShellFile).toHaveBeenCalledWith('coach');
      expect(host.querySelector('app-coach-shell')).not.toBeNull();
    });
  });

  it('hands over from the launch screen to the shell when the session answers', async () => {
    const { fixture, host, auth } = await render({ loading: true, client: true });
    expect(host.querySelector('.launch')).not.toBeNull();

    auth.user.set(OWNER);
    auth.loading.set(false);
    await settle(fixture);

    expect(host.querySelector('.launch')).toBeNull();
    expect(host.querySelector('app-client-tabs')).not.toBeNull();
  });

  it('clears both badges as part of signing out from the member bar', async () => {
    const { host, clear, clearMessages } = await render({ signedIn: true, memberships: [] });

    const signOut = Array.from(host.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === 'Sign out',
    );
    signOut?.click();
    // Signing out first asks any open editor (none here) whether its work is saved.
    await new Promise((resolve) => setTimeout(resolve));

    expect(clear).toHaveBeenCalled();
    expect(clearMessages).toHaveBeenCalled();
  });
});
