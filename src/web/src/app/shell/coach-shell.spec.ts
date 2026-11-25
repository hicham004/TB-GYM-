import { ApplicationRef, signal } from '@angular/core';
import { type ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router, type Routes } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clientListView } from '../../testing/client-list-fixtures';
import { AuthStore } from '../core/auth/auth.store';
import { CoachDayStore } from '../core/coach-day/coach-day.store';
import { ClientListApi } from '../features/clients/client-list-api';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { NotificationStore } from '../core/notifications/notification.store';
import { TenantContext } from '../core/tenancy/tenant-context';
import { TenantStore } from '../core/tenancy/tenant.store';
import { WorkspaceBrandStore } from '../core/theme/workspace-brand.store';
import { button, query, settle } from '../../testing/dom';
import { installDialogSupport } from '../../testing/dialog';
import { CoachShell } from './coach-shell';
import { TOPBAR_BLOCK_SIZE } from './coach-topbar-block-size';
import { spaceMark } from './initials';

const USER = {
  id: 'user-1',
  email: 'hicham@example.test',
  displayName: 'Hicham Haddad',
  preferredCulture: 'en-LB',
  emailConfirmed: true,
  roles: [],
};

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

let uninstallDialog: () => void;

async function render(
  options: {
    memberships?: Membership[];
    unread?: number;
    logoUrl?: string | null;
    roles?: string[];
    /** Pages of a test's own, beside the shell's. */
    routes?: Routes;
    /** A navigation that ends before the shell is made, as it does before a deferred shell arrives. */
    navigatedTo?: string;
  } = {},
) {
  const memberships = options.memberships ?? [ATLAS];
  const brand = {
    name: signal(memberships[0].tenantName),
    // The mark the brand store works out from the open membership (V3): "TB" for the house.
    mark: signal(spaceMark(memberships[0])),
    logoUrl: signal(options.logoUrl ?? null),
    logoFailed: vi.fn(),
  };
  const selectedTenantId = signal(memberships[0].tenantId);
  // The coach's day, which the plate's places read and the shell asks for (R9.2b).
  const coachDay = { visit: vi.fn(), day: signal(null), status: signal('idle') };
  await TestBed.configureTestingModule({
    imports: [CoachShell],
    // The account menu is a deferred block, played through as a browser plays it.
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
    providers: [
      provideRouter([
        { path: '', children: [] },
        { path: 'account/security', children: [] },
        { path: 'notifications', children: [] },
        { path: 'clients', children: [] },
        { path: 'training/programs', children: [] },
        { path: 'nutrition/plans', children: [] },
        { path: 'checkins/review', children: [] },
        { path: 'checkins/forms', children: [] },
        { path: 'messages', children: [] },
        { path: 'products', children: [] },
        { path: 'workspace', children: [] },
        // TB Gym's own pages, which the account menu links (notes plan N2).
        { path: 'about', children: [] },
        { path: 'changelog', children: [] },
        ...(options.routes ?? []),
      ]),
      {
        provide: AuthStore,
        useValue: { user: signal({ ...USER, roles: options.roles ?? [] }), loading: signal(false) },
      },
      {
        provide: TenantStore,
        useValue: {
          memberships: signal(memberships),
          selectedTenantId,
          selectedMembership: signal(memberships[0]),
          isOwner: signal(memberships[0].role === 'Owner'),
          canCoach: signal(true),
          isClient: signal(false),
        },
      },
      {
        provide: NotificationStore,
        useValue: { unread: signal(options.unread ?? 0), isAvailable: signal(true) },
      },
      {
        provide: MessageUnreadStore,
        useValue: { unread: signal(0), isAvailable: signal(true) },
      },
      { provide: WorkspaceBrandStore, useValue: brand },
      { provide: CoachDayStore, useValue: coachDay },
      // The palette (W14) reads the client list once open.
      { provide: ClientListApi, useValue: { getOverview: () => of(clientListView()) } },
    ],
  }).compileComponents();

  if (options.navigatedTo !== undefined) {
    await TestBed.inject(Router).navigateByUrl(options.navigatedTo);
  }
  const fixture = TestBed.createComponent(CoachShell);
  const workspaceSelected = vi.fn();
  const signOut = vi.fn();
  fixture.componentInstance.workspaceSelected.subscribe(workspaceSelected);
  fixture.componentInstance.signOut.subscribe(signOut);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    workspaceSelected,
    signOut,
    context: TestBed.inject(TenantContext),
    coachDay,
    selectedTenantId,
  };
}

describe('CoachShell', () => {
  beforeEach(() => {
    uninstallDialog = installDialogSupport();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    uninstallDialog();
  });

  it('names the signed-in person and their role from the membership, never a sample', async () => {
    const { host } = await render();

    expect(host.querySelector('.identity-name')?.textContent?.trim()).toBe('Hicham Haddad');
    expect(host.querySelector('.identity-role')?.textContent?.trim()).toBe('Owner');
    expect(host.querySelector('app-avatar')?.textContent?.trim()).toBe('HH');
  });

  it('heads the sidebar with the coaching space, its initials until it has a logo', async () => {
    const { host } = await render();

    const brand = host.querySelector('aside .brand');
    expect(brand?.querySelector('.brand-name')?.textContent?.trim()).toBe('Atlas Performance');
    expect(brand?.querySelector('.brand-descriptor')?.textContent?.trim()).toBe('on TB Gym');
    expect(brand?.querySelector('.brand-mark')?.textContent?.trim()).toBe('AP');
    expect(brand?.querySelector('.brand-mark')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('marks TB Gym’s own space TB for its staff, as the server marks the house (V3)', async () => {
    const { host } = await render({
      memberships: [{ ...ATLAS, tenantName: 'TB Gym coaching space', isHouse: true }],
    });

    expect(host.querySelector('aside .brand .brand-mark')?.textContent?.trim()).toBe('TB');
  });

  it('shows the space’s logo, and asks for it again when the image breaks', async () => {
    const { host } = await render({ logoUrl: '/api/media/logo-1/content' });

    const logo = host.querySelector<HTMLImageElement>('aside .brand-mark.has-logo img');
    expect(logo?.getAttribute('src')).toBe('/api/media/logo-1/content');
    expect(logo?.getAttribute('alt')).toBe('');
    logo?.dispatchEvent(new Event('error'));
    expect(TestBed.inject(WorkspaceBrandStore).logoFailed).toHaveBeenCalledTimes(1);
  });

  it('shows the Coach role of a coach membership', async () => {
    const { host } = await render({ memberships: [BEIRUT] });

    expect(host.querySelector('.identity-role')?.textContent?.trim()).toBe('Coach');
  });

  /** The Figma quick search is not wired to anything, so it is not rendered. */
  it('renders no search box and no keyboard-shortcut hint', async () => {
    const { host } = await render();

    expect(host.querySelector('input[type="search"]')).toBeNull();
    expect(host.textContent).not.toContain('Search clients');
    expect(host.textContent).not.toContain('⌘K');
  });

  it('reaches the inbox, account security and sign-out from the top bar', async () => {
    const { fixture, host, signOut } = await render({ unread: 2 });

    const inbox = host.querySelector('a[href="/notifications"]');
    expect(inbox).not.toBeNull();
    expect(inbox?.textContent).toContain('2 unread');

    const account = host.querySelector<HTMLButtonElement>('.account-button')!;
    expect(account.getAttribute('aria-label')).toContain('Hicham Haddad');
    account.click();
    await settle(fixture);

    expect(host.querySelector('a[href="/account/security"]')).not.toBeNull();
    // Light or dark is switched in the menu, not on a page of its own.
    expect(host.querySelector('a[href="/account/appearance"]')).toBeNull();
    expect(button(host, 'Dark mode').getAttribute('role')).toBe('switch');
    button(host, 'Sign out').click();
    await settle(fixture);

    expect(signOut).toHaveBeenCalledTimes(1);
    // Nothing is left open behind the sign-out request.
    expect(host.querySelector('#account-menu')).toBeNull();
  });

  it('lists the platform admin’s pages in the account menu, Coaches then House last, only for the admin', async () => {
    const admin = await render({ roles: ['PlatformAdmin'] });
    admin.host.querySelector<HTMLButtonElement>('.account-button')!.click();
    await settle(admin.fixture);

    const links = Array.from(admin.host.querySelectorAll<HTMLAnchorElement>('#account-menu a'))
      .map((link) => [link.textContent?.trim(), link.getAttribute('href')])
      .filter(([, href]) => href?.startsWith('/admin/'));
    expect(links).toEqual([
      ['Platform billing', '/admin/billing'],
      ['Legal documents', '/admin/legal'],
      ['Coaches', '/admin/coaches'],
      ['House', '/admin/house'],
    ]);
    TestBed.resetTestingModule();

    const owner = await render();
    owner.host.querySelector<HTMLButtonElement>('.account-button')!.click();
    await settle(owner.fixture);
    expect(owner.host.querySelector('#account-menu')).not.toBeNull();
    expect(owner.host.querySelector('#account-menu a[href^="/admin/"]')).toBeNull();
  });

  it('opens the account menu as a disclosure and closes it on Escape, back to its button', async () => {
    const { fixture, host } = await render();
    const account = host.querySelector<HTMLButtonElement>('.account-button')!;

    account.click();
    await settle(fixture);
    expect(account.getAttribute('aria-expanded')).toBe('true');

    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(fixture);

    expect(host.querySelector('#account-menu')).toBeNull();
    expect(account.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(account);
  });

  it('opens a working account menu at the first press, before the page has been idle', async () => {
    // A page still busy: idle never comes, so the press itself fetches the menu's deferred part.
    vi.stubGlobal('requestIdleCallback', () => 0);
    vi.stubGlobal('cancelIdleCallback', () => undefined);
    try {
      const { fixture, host } = await render();
      const account = host.querySelector<HTMLButtonElement>('.account-button')!;

      account.click();
      await settle(fixture);

      expect(account.getAttribute('aria-expanded')).toBe('true');
      expect(button(host, 'Dark mode').getAttribute('role')).toBe('switch');
      expect(host.querySelector('#account-menu a[href="/account/security"]')).not.toBeNull();

      host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(fixture);
      expect(host.querySelector('#account-menu')).toBeNull();
      expect(document.activeElement).toBe(account);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('closes an open menu when a click lands outside it', async () => {
    const { fixture, host } = await render();
    host.querySelector<HTMLButtonElement>('.account-button')!.click();
    await settle(fixture);

    document.body.click();
    await settle(fixture);

    expect(host.querySelector('#account-menu')).toBeNull();
  });

  /**
   * TB Gym's own pages from inside the app: the homepage at /about, which leads back with Back to
   * Today, and What changed. The coach shell is an owner's and a coach's alone, so a client's pages
   * gain nothing.
   */
  describe('N2: TB Gym’s own pages in the account menu', () => {
    const words = (element: Element | null | undefined) =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

    async function openAccountMenu(fixture: ComponentFixture<unknown>, host: HTMLElement) {
      const account = query<HTMLButtonElement>(host, '.account-button');
      account.click();
      await settle(fixture);
      return { account, menu: query<HTMLElement>(host, '#account-menu') };
    }

    /** The menu's rows from top to bottom, each by the words on it; the group by its heading. */
    function rows(menu: HTMLElement): string[] {
      return Array.from(menu.querySelectorAll(':scope > ul.menu-list > li')).map((row) =>
        words(row.querySelector(':scope > a, :scope > button, :scope > .menu-heading')),
      );
    }

    function link(menu: HTMLElement, label: string): HTMLAnchorElement {
      const found = Array.from(menu.querySelectorAll<HTMLAnchorElement>('a')).filter(
        (candidate) => words(candidate) === label,
      );
      if (found.length !== 1) throw new Error(`${found.length} links read "${label}".`);
      return found[0];
    }

    /** The addresses the router has arrived at since now. */
    function arrivals(): string[] {
      const ended: string[] = [];
      TestBed.inject(Router).events.subscribe((event) => {
        if (event instanceof NavigationEnd) ended.push(event.urlAfterRedirects);
      });
      return ended;
    }

    /** A navigation its page holds never lets settle() return: a few turns and a redraw instead. */
    async function turns(fixture: ComponentFixture<unknown>): Promise<void> {
      for (let round = 0; round < 5; round++) {
        await new Promise((resolve) => setTimeout(resolve));
        fixture.detectChanges();
      }
    }

    for (const { who, membership } of [
      { who: 'an owner', membership: ATLAS },
      { who: 'a coach', membership: BEIRUT },
    ]) {
      it(`gives ${who} a TB Gym group after Dark mode, with the website and What changed, before Sign out`, async () => {
        const { fixture, host } = await render({ memberships: [membership] });
        expect(words(host.querySelector('.identity-role'))).toBe(membership.role);
        const { menu } = await openAccountMenu(fixture, host);

        expect(rows(menu)).toEqual(['Password and security', 'Dark mode', 'TB Gym', 'Sign out']);

        // A heading and the list it names, as the workspace panel's "Coaching spaces" is.
        const group = query<HTMLElement>(menu, ':scope > ul.menu-list > li.menu-group');
        const heading = query<HTMLElement>(group, ':scope > .menu-heading');
        expect(heading.id).toBe('website-menu-heading');
        expect(words(heading)).toBe('TB Gym');
        expect(host.querySelectorAll('#website-menu-heading')).toHaveLength(1);
        const list = query<HTMLElement>(group, ':scope > ul.menu-list');
        expect(list.getAttribute('aria-labelledby')).toBe(heading.id);

        // Exactly two rows, each one link.
        expect(Array.from(list.children).map((row) => row.tagName)).toEqual(['LI', 'LI']);
        expect(
          Array.from(list.querySelectorAll('a, button')).map((control) => [
            control.tagName,
            words(control),
            control.getAttribute('href'),
          ]),
        ).toEqual([
          ['A', 'TB Gym website', '/about'],
          ['A', 'What changed', '/changelog'],
        ]);

        // What a keyboard walks through, in order.
        expect(Array.from(menu.querySelectorAll('a, button')).map(words)).toEqual([
          'Password and security',
          'Dark mode',
          'TB Gym website',
          'What changed',
          'Sign out',
        ]);
      });
    }

    it('keeps the group between Dark mode and the platform admin’s rows, Sign out still last', async () => {
      const { fixture, host } = await render({ roles: ['PlatformAdmin'] });
      const { menu } = await openAccountMenu(fixture, host);

      expect(rows(menu)).toEqual([
        'Password and security',
        'Dark mode',
        'TB Gym',
        'Platform billing',
        'Legal documents',
        'Coaches',
        'House',
        'Sign out',
      ]);
      // The admin's rows are the menu's own, not the group's.
      expect(
        Array.from(menu.querySelectorAll('[aria-labelledby="website-menu-heading"] a')).map(
          (anchor) => [words(anchor), anchor.getAttribute('href')],
        ),
      ).toEqual([
        ['TB Gym website', '/about'],
        ['What changed', '/changelog'],
      ]);
    });

    for (const { label, address } of [
      { label: 'TB Gym website', address: '/about' },
      { label: 'What changed', address: '/changelog' },
    ]) {
      it(`closes the menu and puts focus on the account button the moment “${label}” is pressed, then opens ${address}`, async () => {
        const { fixture, host } = await render();
        const { account, menu } = await openAccountMenu(fixture, host);
        const ended = arrivals();
        expect(document.activeElement).not.toBe(account);

        link(menu, label).click();

        // At once, by the press itself: no page has been reached yet.
        expect(ended).toEqual([]);
        expect(document.activeElement).toBe(account);
        fixture.detectChanges();
        expect(host.querySelector('#account-menu')).toBeNull();
        expect(account.getAttribute('aria-expanded')).toBe('false');

        await settle(fixture);
        expect(ended).toEqual([address]);
        expect(TestBed.inject(Router).url).toBe(address);
        expect(host.querySelector('#account-menu')).toBeNull();
        expect(document.activeElement).toBe(account);
      });
    }

    it('closes the menu on a press of the page already open, which goes nowhere', async () => {
      const { fixture, host } = await render();
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/changelog');
      await settle(fixture);
      const { account, menu } = await openAccountMenu(fixture, host);
      const ended = arrivals();

      link(menu, 'What changed').click();
      await settle(fixture);

      // No navigation ended to close it, as one closes every menu.
      expect(ended).toEqual([]);
      expect(router.url).toBe('/changelog');
      expect(host.querySelector('#account-menu')).toBeNull();
      expect(account.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(account);
    });

    it('leaves the menu closed and focus on its button when the page being left asks first', async () => {
      let answer!: (leave: boolean) => void;
      const asked = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
      const { fixture, host } = await render({
        routes: [{ path: 'editor', canDeactivate: [asked], children: [] }],
      });
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/editor');
      await settle(fixture);

      const first = await openAccountMenu(fixture, host);
      link(first.menu, 'TB Gym website').click();
      await turns(fixture);

      // The page is asking: the menu is not left open over its question.
      expect(asked).toHaveBeenCalledTimes(1);
      expect(router.url).toBe('/editor');
      expect(host.querySelector('#account-menu')).toBeNull();
      expect(document.activeElement).toBe(first.account);

      // Stay: the person is where they were, with focus on the button whose link is gone.
      answer(false);
      await settle(fixture);
      expect(router.url).toBe('/editor');
      expect(host.querySelector('#account-menu')).toBeNull();
      expect(first.account.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(first.account);

      // Pressed again, then Leave.
      const second = await openAccountMenu(fixture, host);
      link(second.menu, 'TB Gym website').click();
      await turns(fixture);
      expect(asked).toHaveBeenCalledTimes(2);
      answer(true);
      await settle(fixture);
      expect(router.url).toBe('/about');
      expect(host.querySelector('#account-menu')).toBeNull();
    });

    it('closes on Escape from one of the group’s links, back to the account button, going nowhere', async () => {
      const { fixture, host } = await render();
      const { account, menu } = await openAccountMenu(fixture, host);
      const ended = arrivals();
      const changed = link(menu, 'What changed');
      changed.focus();
      expect(document.activeElement).toBe(changed);

      changed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle(fixture);

      expect(host.querySelector('#account-menu')).toBeNull();
      expect(account.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(account);
      expect(ended).toEqual([]);
    });
  });

  it('shows the workspace as plain text when there is only one', async () => {
    const { host } = await render();

    expect(host.querySelector('.workspace-context')?.textContent).toContain('Atlas Performance');
    expect(host.querySelector('.workspace-button')).toBeNull();
  });

  it('offers every workspace and asks the app to switch to the chosen one', async () => {
    const { fixture, host, workspaceSelected } = await render({ memberships: [ATLAS, BEIRUT] });
    const switcher = host.querySelector<HTMLButtonElement>('.workspace-button')!;

    switcher.click();
    await settle(fixture);
    const options = Array.from(host.querySelectorAll('#workspace-menu .menu-item'));
    expect(options.map((option) => option.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Atlas PerformanceOwner(current)',
      'Beirut BarbellCoach',
    ]);
    // The current workspace is marked, and not by colour alone.
    expect(options[0].getAttribute('aria-current')).toBe('true');
    expect(options[0].querySelector('app-icon')).not.toBeNull();

    (options[1] as HTMLButtonElement).click();
    await settle(fixture);

    expect(workspaceSelected).toHaveBeenCalledWith('tenant-beirut');
    expect(host.querySelector('#workspace-menu')).toBeNull();
    expect(document.activeElement).toBe(switcher);
  });

  it('asks for nothing when the workspace already selected is chosen again', async () => {
    const { fixture, host, workspaceSelected } = await render({ memberships: [ATLAS, BEIRUT] });
    host.querySelector<HTMLButtonElement>('.workspace-button')!.click();
    await settle(fixture);

    host.querySelector<HTMLButtonElement>('#workspace-menu .menu-item')!.click();
    await settle(fixture);

    expect(workspaceSelected).not.toHaveBeenCalled();
  });

  /**
   * A menu belongs to one workspace. When the tenant context is invalidated — a switch, a sign-out,
   * a membership that has gone — anything open for the previous one is closed immediately rather
   * than left on screen to be acted on.
   */
  it('closes menus and the navigation dialog when the tenant context changes', async () => {
    const { fixture, host, context } = await render({ memberships: [ATLAS, BEIRUT] });
    host.querySelector<HTMLButtonElement>('.workspace-button')!.click();
    await settle(fixture);
    expect(host.querySelector('#workspace-menu')).not.toBeNull();

    context.invalidate();
    await settle(fixture);

    expect(host.querySelector('#workspace-menu')).toBeNull();
  });

  it('opens the navigation dialog from the Menu button and closes it on Escape', async () => {
    const { fixture, host } = await render();
    const menu = host.querySelector<HTMLButtonElement>('.menu-button')!;
    const dialog = host.querySelector<HTMLDialogElement>('dialog')!;

    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(dialog.open).toBe(false);

    menu.click();
    await settle(fixture);
    expect(dialog.open).toBe(true);
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    // The same navigation, rendered only while the dialog is open.
    expect(dialog.querySelectorAll('app-coach-nav')).toHaveLength(1);

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await settle(fixture);

    expect(dialog.open).toBe(false);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menu);
  });

  it('closes the navigation dialog when a destination inside it is followed', async () => {
    const { fixture, host } = await render();
    host.querySelector<HTMLButtonElement>('.menu-button')!.click();
    await settle(fixture);

    const dialog = host.querySelector<HTMLDialogElement>('dialog')!;
    dialog.querySelector<HTMLAnchorElement>('a[href="/clients"]')!.click();
    await settle(fixture);

    expect(dialog.open).toBe(false);
  });

  it('publishes its height for sticky page elements, and takes it away when it goes', async () => {
    // jsdom has no layout, so the observer reports once on observe and the height reads as 0px.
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
    const root = document.documentElement.style;
    try {
      const { fixture } = await render();
      expect(root.getPropertyValue(TOPBAR_BLOCK_SIZE)).toBe('0px');

      fixture.destroy();
      expect(root.getPropertyValue(TOPBAR_BLOCK_SIZE)).toBe('');
    } finally {
      vi.unstubAllGlobals();
      root.removeProperty(TOPBAR_BLOCK_SIZE);
    }
  });

  it('holds no second navigation while the dialog is closed', async () => {
    const { host } = await render();

    expect(host.querySelectorAll('app-coach-nav')).toHaveLength(1);
    expect(host.querySelectorAll('nav[aria-label="Primary navigation"]')).toHaveLength(1);
  });

  describe('R9.1c: the dock folds', () => {
    const KEY = 'tb-gym.coach-dock';
    let changes: Map<string, ((event: { matches: boolean }) => void)[]>;

    /** The two widths the shell asks about: the dock's (1024px) and the open dock's (1280px). */
    function windowOf(width: { dock: boolean; open: boolean }): void {
      changes = new Map();
      Object.defineProperty(document.defaultView, 'matchMedia', {
        configurable: true,
        writable: true,
        value: vi.fn((query: string) => ({
          matches: query.includes('1280')
            ? width.open
            : query.includes('1024')
              ? width.dock
              : false,
          addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) =>
            changes.set(query, [...(changes.get(query) ?? []), listener]),
          removeEventListener: vi.fn(),
        })),
      });
    }

    function resize(query: '1024' | '1280', matches: boolean): void {
      for (const [key, listeners] of changes) {
        if (key.includes(query)) for (const listener of listeners) listener({ matches });
      }
    }

    const dock = (host: HTMLElement) => host.querySelector<HTMLElement>('aside.sidebar')!;
    const fold = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('aside .fold')!;
    const isFolded = (host: HTMLElement) => dock(host).classList.contains('folded');

    function press(target: EventTarget, init: KeyboardEventInit = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {
        key: '[',
        bubbles: true,
        cancelable: true,
        ...init,
      });
      target.dispatchEvent(event);
      return event;
    }

    beforeEach(() => localStorage.removeItem(KEY));

    afterEach(() => {
      vi.restoreAllMocks();
      delete (document.defaultView as { matchMedia?: unknown }).matchMedia;
      localStorage.removeItem(KEY);
      document.querySelector('.cdk-overlay-container')?.remove();
      document
        .querySelectorAll('[data-test-field], dialog[data-test]')
        .forEach((element) => element.remove());
    });

    it('stands open from 1280px and folded below it when this device keeps nothing, following the window', async () => {
      windowOf({ dock: true, open: true });
      const { fixture, host } = await render();

      expect(isFolded(host)).toBe(false);
      expect(host.querySelector('nav.coach-nav')?.classList).not.toContain('folded');
      expect(fold(host).getAttribute('aria-label')).toBe('Fold the sidebar');
      expect(fold(host).getAttribute('aria-expanded')).toBe('true');

      resize('1280', false);
      await settle(fixture);

      expect(isFolded(host)).toBe(true);
      expect(host.querySelector('nav.coach-nav')?.classList).toContain('folded');
      expect(fold(host).getAttribute('aria-label')).toBe('Open the sidebar');
      expect(fold(host).getAttribute('aria-expanded')).toBe('false');

      resize('1280', true);
      await settle(fixture);
      expect(isFolded(host)).toBe(false);
      // Following the window keeps nothing on the device.
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    it('is a plain button on the dock that names the way it goes, its key given', async () => {
      windowOf({ dock: true, open: false });
      const { host } = await render();

      expect(fold(host).tagName).toBe('BUTTON');
      expect(fold(host).getAttribute('type')).toBe('button');
      expect(fold(host).getAttribute('aria-keyshortcuts')).toBe('[');
      expect(fold(host).querySelector('svg')?.closest('[aria-hidden="true"]')).not.toBeNull();
      // After the places and the identity in the reading order.
      expect(dock(host).lastElementChild).toBe(fold(host));
    });

    it('folds and opens by its button, and keeps the choice on this device over the width', async () => {
      windowOf({ dock: true, open: true });
      const first = await render();

      fold(first.host).click();
      await settle(first.fixture);
      expect(isFolded(first.host)).toBe(true);
      expect(localStorage.getItem(KEY)).toBe('folded');

      // The window crossing 1280px no longer moves a dock the coach set.
      resize('1280', true);
      await settle(first.fixture);
      expect(isFolded(first.host)).toBe(true);
      TestBed.resetTestingModule();

      // The next start keeps it, wide as the window is.
      windowOf({ dock: true, open: true });
      const second = await render();
      expect(isFolded(second.host)).toBe(true);

      fold(second.host).click();
      await settle(second.fixture);
      expect(localStorage.getItem(KEY)).toBe('open');
      TestBed.resetTestingModule();

      // Kept open stands open below 1280px too.
      windowOf({ dock: true, open: false });
      const third = await render();
      expect(isFolded(third.host)).toBe(false);
    });

    it('still folds and opens where storage throws, starting by the width', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      windowOf({ dock: true, open: false });
      const { fixture, host } = await render();
      expect(isFolded(host)).toBe(true);

      fold(host).click();
      await settle(fixture);
      expect(isFolded(host)).toBe(false);
      expect(fold(host).getAttribute('aria-expanded')).toBe('true');
    });

    it('folds and opens on [ where the dock shows, and keeps the choice', async () => {
      windowOf({ dock: true, open: true });
      const { fixture, host } = await render();

      const first = press(document.body);
      await settle(fixture);
      expect(first.defaultPrevented).toBe(true);
      expect(isFolded(host)).toBe(true);
      expect(localStorage.getItem(KEY)).toBe('folded');

      // From a link on the dock too: focus there is not in a field.
      press(host.querySelector('a.item')!);
      await settle(fixture);
      expect(isFolded(host)).toBe(false);
      expect(localStorage.getItem(KEY)).toBe('open');
    });

    it('leaves [ to a field: typed text, a list box, a writable region, a combo box', async () => {
      windowOf({ dock: true, open: true });
      const { fixture, host } = await render();
      const fields = [
        '<input data-test-field type="text">',
        '<input data-test-field type="search">',
        '<input data-test-field type="number">',
        '<textarea data-test-field></textarea>',
        '<select data-test-field><option>One</option></select>',
        '<div data-test-field contenteditable="true"><span>text</span></div>',
        '<div data-test-field role="combobox" tabindex="0"></div>',
      ];
      for (const markup of fields) {
        document.body.insertAdjacentHTML('beforeend', markup);
        const field = document.body.lastElementChild as HTMLElement;
        const target = field.querySelector('span') ?? field;

        const event = press(target);
        await settle(fixture);
        expect(event.defaultPrevented, markup).toBe(false);
        expect(isFolded(host), markup).toBe(false);
      }

      // A checkbox takes no text: the key is the fold's there.
      document.body.insertAdjacentHTML('beforeend', '<input data-test-field type="checkbox">');
      press(document.body.lastElementChild!);
      await settle(fixture);
      expect(isFolded(host)).toBe(true);
    });

    it('ignores [ with a modifier key, a held key, and a key another part already took', async () => {
      windowOf({ dock: true, open: true });
      const { fixture, host } = await render();

      for (const init of [
        { ctrlKey: true },
        { metaKey: true },
        { altKey: true },
        { shiftKey: true },
        { ctrlKey: true, altKey: true },
        { repeat: true },
      ]) {
        const event = press(document.body, init);
        await settle(fixture);
        expect(event.defaultPrevented, JSON.stringify(init)).toBe(false);
        expect(isFolded(host), JSON.stringify(init)).toBe(false);
      }

      const taken = new KeyboardEvent('keydown', { key: '[', bubbles: true, cancelable: true });
      taken.preventDefault();
      document.body.dispatchEvent(taken);
      await settle(fixture);
      expect(isFolded(host)).toBe(false);
    });

    it('ignores [ while a dialog is open', async () => {
      windowOf({ dock: true, open: true });
      const { fixture, host } = await render();

      document.body.insertAdjacentHTML('beforeend', '<dialog data-test open>A dialog</dialog>');
      press(document.body);
      await settle(fixture);
      expect(isFolded(host)).toBe(false);
      document.querySelector('dialog[data-test]')?.remove();

      document.body.insertAdjacentHTML(
        'beforeend',
        '<div data-test-field role="dialog" aria-modal="true">A sheet</div>',
      );
      press(document.body);
      await settle(fixture);
      expect(isFolded(host)).toBe(false);
      document.querySelector('[data-test-field]')?.remove();

      press(document.body);
      await settle(fixture);
      expect(isFolded(host)).toBe(true);
    });

    it('ignores [ while the palette is open, and takes it again once it closes', async () => {
      windowOf({ dock: true, open: true });
      const { fixture, host } = await render();
      const loaded = async () => {
        for (let round = 0; round < 10; round++) {
          await new Promise((resolve) => setTimeout(resolve, 5));
          TestBed.inject(ApplicationRef).tick();
        }
      };
      const palette = () =>
        document.querySelector('[role="dialog"][aria-label="Go to a page or a client"]');
      const ctrlK = () =>
        document.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          }),
        );

      ctrlK();
      await loaded();
      expect(palette()).not.toBeNull();

      // Pressed on the page behind it rather than in its field: still the palette's time.
      press(document.body);
      await settle(fixture);
      expect(isFolded(host)).toBe(false);

      ctrlK();
      await loaded();
      expect(palette()).toBeNull();

      press(document.body);
      await settle(fixture);
      expect(isFolded(host)).toBe(true);
    });

    it('ignores [ below the dock’s width, where the Menu dialog stands in for it', async () => {
      windowOf({ dock: false, open: false });
      const { fixture, host } = await render();
      const folded = isFolded(host);

      const event = press(document.body);
      await settle(fixture);

      expect(event.defaultPrevented).toBe(false);
      expect(isFolded(host)).toBe(folded);
      expect(localStorage.getItem(KEY)).toBeNull();
    });

    it('never folds the navigation the Menu dialog holds', async () => {
      windowOf({ dock: false, open: false });
      const { fixture, host } = await render();

      host.querySelector<HTMLButtonElement>('.menu-button')!.click();
      await settle(fixture);

      expect(host.querySelectorAll('nav.coach-nav')).toHaveLength(2);
      expect(host.querySelector('dialog nav.coach-nav')?.classList).not.toContain('folded');
      expect(host.querySelector('aside nav.coach-nav')?.classList).toContain('folded');
    });
  });

  /** UI plan R9.2b, §5 C0: the plate asks the coach's day when a navigation ends, as the client's dock does. */
  describe('R9.2b: the plate asks for the coach’s day', () => {
    const go = async (fixture: ComponentFixture<unknown>, url: string) => {
      await TestBed.inject(Router).navigateByUrl(url);
      await settle(fixture);
    };

    it('asks nothing until the first navigation has ended', async () => {
      const { coachDay } = await render();

      expect(coachDay.visit).not.toHaveBeenCalled();
    });

    it('says whether Today is the page each time a navigation ends', async () => {
      const { fixture, coachDay } = await render({ routes: [{ path: 'month', children: [] }] });

      await go(fixture, '/');
      expect(coachDay.visit).toHaveBeenLastCalledWith(true);

      await go(fixture, '/clients');
      expect(coachDay.visit).toHaveBeenLastCalledWith(false);

      await go(fixture, '/messages');
      await go(fixture, '/clients');
      expect(coachDay.visit).toHaveBeenCalledTimes(4);
      expect(coachDay.visit).toHaveBeenLastCalledWith(false);

      // This month is Today's section, not Today: the store reads the day itself there.
      await go(fixture, '/month');
      expect(coachDay.visit).toHaveBeenLastCalledWith(false);
    });

    it('asks again when the coaching space or the session changes, on the page it is on', async () => {
      const { fixture, coachDay, selectedTenantId, context } = await render({
        memberships: [ATLAS, BEIRUT],
      });
      await go(fixture, '/clients');
      coachDay.visit.mockClear();

      selectedTenantId.set(BEIRUT.tenantId);
      await settle(fixture);
      expect(coachDay.visit).toHaveBeenCalledTimes(1);
      expect(coachDay.visit).toHaveBeenLastCalledWith(false);

      context.invalidate();
      await settle(fixture);
      expect(coachDay.visit).toHaveBeenCalledTimes(2);
    });

    it('asks at once when drawn after the navigation has ended, as a deferred shell is', async () => {
      const today = await render({ navigatedTo: '/' });
      expect(today.coachDay.visit).toHaveBeenCalledTimes(1);
      expect(today.coachDay.visit).toHaveBeenLastCalledWith(true);
      TestBed.resetTestingModule();

      const clients = await render({ navigatedTo: '/clients' });
      expect(clients.coachDay.visit).toHaveBeenCalledTimes(1);
      expect(clients.coachDay.visit).toHaveBeenLastCalledWith(false);
    });
  });

  describe('W14: the palette on Ctrl+K', () => {
    /** The shell reads whether the sidebar shows; jsdom has no matchMedia of its own. */
    function sidebar(shown: boolean): void {
      Object.defineProperty(document.defaultView, 'matchMedia', {
        configurable: true,
        writable: true,
        value: vi.fn(() => ({
          matches: shown,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });
    }

    const palette = () =>
      document.querySelector<HTMLElement>('[role="dialog"][aria-label="Go to a page or a client"]');

    function shortcut(init: KeyboardEventInit = {}): KeyboardEvent {
      const event = new KeyboardEvent('keydown', {
        key: 'k',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      document.dispatchEvent(event);
      return event;
    }

    /** The palette's code is fetched on the press; a few turns let it land and draw. */
    async function loaded(): Promise<void> {
      for (let round = 0; round < 10; round++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        TestBed.inject(ApplicationRef).tick();
      }
    }

    afterEach(() => {
      delete (document.defaultView as { matchMedia?: unknown }).matchMedia;
      document.querySelector('.cdk-overlay-container')?.remove();
    });

    it('opens where the sidebar shows, takes the key, focuses its field, and a second press closes it', async () => {
      sidebar(true);
      await render();

      const press = shortcut();
      await loaded();

      expect(press.defaultPrevented).toBe(true);
      expect(palette()).not.toBeNull();
      expect(document.activeElement?.getAttribute('role')).toBe('combobox');

      shortcut();
      await loaded();
      expect(palette()).toBeNull();
    });

    it('opens on Cmd+K too, and not on Ctrl+Shift+K or a plain K', async () => {
      sidebar(true);
      await render();

      expect(shortcut({ ctrlKey: false, shiftKey: true }).defaultPrevented).toBe(false);
      expect(shortcut({ ctrlKey: false }).defaultPrevented).toBe(false);
      await loaded();
      expect(palette()).toBeNull();

      expect(shortcut({ ctrlKey: false, metaKey: true }).defaultPrevented).toBe(true);
      await loaded();
      expect(palette()).not.toBeNull();
    });

    it('does not exist below the sidebar’s width', async () => {
      sidebar(false);
      await render();

      expect(shortcut().defaultPrevented).toBe(false);
      await loaded();
      expect(palette()).toBeNull();
    });

    it('closes when the tenant context changes', async () => {
      sidebar(true);
      const { context } = await render({ memberships: [ATLAS, BEIRUT] });
      shortcut();
      await loaded();
      expect(palette()).not.toBeNull();

      context.invalidate();
      await loaded();

      expect(palette()).toBeNull();
    });
  });
});
