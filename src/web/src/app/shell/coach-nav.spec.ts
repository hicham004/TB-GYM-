import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { coachOwnTodayView, coachTodayView } from '../../testing/coach-today-fixtures';
import { coachDayOf, type CoachDay } from '../core/coach-day/coach-day.models';
import { CoachDayStore, type CoachDayStatus } from '../core/coach-day/coach-day.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { TenantStore } from '../core/tenancy/tenant.store';
import { settingsGroups } from '../features/settings/settings-groups';
import { settle } from '../../testing/dom';
import { CoachNav } from './coach-nav';
import { COACH_NAVIGATION, destinationState, urlPath } from './coach-navigation';

const ROUTES = [
  '',
  'clients',
  'invitations',
  'training/programs',
  'training/exercises',
  'nutrition/plans',
  'nutrition/foods',
  'checkins/review',
  'checkins/forms',
  'messages',
  'products',
  'workspace',
  'notifications',
  'notifications/settings',
  'account/appearance',
  'team',
  'billing',
  'month',
].map((path) => ({ path, children: [] }));

/** Lea's day: Maya's check-in waits for her review, so one client needs her and one check-in waits. */
const LEAS_DAY = coachDayOf(coachOwnTodayView());

async function render(
  options: {
    owner?: boolean;
    unread?: number;
    messaging?: boolean;
    /** The coach's day as its store holds it; not known unless given. */
    day?: CoachDay | null;
    status?: CoachDayStatus;
  } = {},
) {
  const days = {
    day: signal<CoachDay | null>(options.day ?? null),
    status: signal<CoachDayStatus>(options.status ?? (options.day ? 'known' : 'idle')),
  };
  await TestBed.configureTestingModule({
    imports: [CoachNav],
    providers: [
      provideRouter(ROUTES),
      {
        provide: TenantStore,
        useValue: { isOwner: signal(Boolean(options.owner)) },
      },
      {
        provide: MessageUnreadStore,
        useValue: {
          unread: signal(options.unread ?? 0),
          isAvailable: signal(options.messaging ?? true),
        },
      },
      { provide: CoachDayStore, useValue: days },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(CoachNav);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host,
    days,
    plate: () => host.querySelector<HTMLAnchorElement>('a.plate')!,
    async go(url: string) {
      await TestBed.inject(Router).navigateByUrl(url);
      await settle(fixture);
    },
    links: () => Array.from(host.querySelectorAll<HTMLAnchorElement>('a.item')),
    labels: () =>
      Array.from(host.querySelectorAll('a.item .label')).map((label) => label.textContent?.trim()),
  };
}

describe('coach navigation', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('is the locked list, in order, in three headed groups', async () => {
    const { host, labels } = await render({ owner: true });

    // Team is the owner's own row since critique B3a: people are not settings. Today is the plate.
    expect(labels()).toEqual([
      'Clients',
      'Training',
      'Nutrition',
      'Check-ins',
      'Messages',
      'Products',
      'Team',
      'Settings',
    ]);
    expect(
      Array.from(host.querySelectorAll('.group-label')).map((label) => label.textContent?.trim()),
    ).toEqual(['Coaching', 'Operations', 'Business']);
    // Group labels are headings, never controls.
    for (const label of Array.from(host.querySelectorAll('.group-label'))) {
      expect(label.tagName).toBe('H2');
      expect(label.querySelector('a, button')).toBeNull();
    }
  });

  it('points every destination at a real route', async () => {
    const { links } = await render({ owner: true });

    expect(links().map((link) => link.getAttribute('href'))).toEqual([
      '/clients',
      '/training/programs',
      '/nutrition/plans',
      '/checkins/review',
      '/messages',
      '/products',
      '/team',
      '/workspace',
    ]);
  });

  /** Every coach has Settings; theirs opens on their own account pages, never the owner's (C13). */
  it('gives a coach Settings on their own account pages, and the owner on the coaching space', async () => {
    const coach = await render({ owner: false });
    expect(coach.labels()).toEqual([
      'Clients',
      'Training',
      'Nutrition',
      'Check-ins',
      'Messages',
      'Products',
      'Settings',
    ]);
    expect(coach.links().at(-1)?.getAttribute('href')).toBe('/notifications/settings');
    expect(coach.host.querySelector('a[href="/workspace"]')).toBeNull();
    TestBed.resetTestingModule();

    const owner = await render({ owner: true });
    expect(owner.links().at(-1)?.getAttribute('href')).toBe('/workspace');
  });

  it('keeps a coach’s Settings current on each of their account pages', async () => {
    const { host, go } = await render({ owner: false });
    const settings = () => host.querySelector('a[data-destination="settings"]');

    await go('/notifications/settings');
    expect(settings()?.getAttribute('aria-current')).toBe('page');

    await go('/account/appearance');
    expect(settings()?.getAttribute('aria-current')).toBe('true');
    expect(settings()?.classList.contains('selected')).toBe(true);

    // A coach reads the team from their Settings (critique B3a), so Settings stays current there.
    await go('/team');
    expect(settings()?.getAttribute('aria-current')).toBe('true');
    expect(host.querySelector('a[data-destination="team"]')).toBeNull();
  });

  it('gives the owner Team as a row of its own, current on the Team page alone', async () => {
    const { host, go } = await render({ owner: true });
    const team = () => host.querySelector('a[data-destination="team"]');
    const settings = () => host.querySelector('a[data-destination="settings"]');

    await go('/team');
    expect(team()?.getAttribute('aria-current')).toBe('page');
    expect(settings()?.getAttribute('aria-current')).toBeNull();

    await go('/billing');
    expect(team()?.getAttribute('aria-current')).toBeNull();
    expect(settings()?.getAttribute('aria-current')).toBe('true');
  });

  it('drops Messages when messaging is not available to this member', async () => {
    const { labels } = await render({ messaging: false });

    expect(labels()).not.toContain('Messages');
  });

  it('draws the unread count with the tick (motion plan W8), unless the row is switched off', async () => {
    const { host } = await render({ unread: 4 });
    const count = host.querySelector('.count');
    expect(count?.textContent?.trim()).toBe('4');
    expect(count?.classList.contains('tb-pill-tick')).toBe(true);

    TestBed.resetTestingModule();
    localStorage.setItem('tb-motion-off', 'W8');
    try {
      const still = await render({ unread: 4 });
      expect(still.host.querySelector('.count')?.classList.contains('tb-pill-tick')).toBe(false);
    } finally {
      localStorage.removeItem('tb-motion-off');
    }
  });

  /**
   * The distinction the sidebar has to get right: Training links to Programs, so on the Exercises
   * page it stands for the section that is open, not for the page. Saying `aria-current="page"`
   * there would tell a screen-reader user they are already on the link's page.
   */
  it('marks the exact page as the current page', async () => {
    const { host, go } = await render({ owner: true });
    await go('/training/programs');

    expect(host.querySelector('a[href="/training/programs"]')?.getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('marks a section it only contains as current, not as the current page', async () => {
    const { host, go } = await render({ owner: true });
    await go('/training/exercises');

    const training = host.querySelector('a[href="/training/programs"]');
    expect(training?.getAttribute('aria-current')).toBe('true');
    expect(training?.classList.contains('selected')).toBe(true);
  });

  it('marks nothing outside the navigation, such as the inbox', async () => {
    const { host, go } = await render({ owner: true });
    await go('/notifications');

    expect(host.querySelector('a[aria-current]')).toBeNull();
  });

  it('keeps Today for the root page alone', async () => {
    const { host, go } = await render({ owner: true });
    await go('/clients');

    expect(host.querySelector('a[href="/"]')?.getAttribute('aria-current')).toBeNull();
    expect(host.querySelector('a[href="/clients"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('keeps Clients selected on the invitations page it leads to', async () => {
    const { host, go } = await render({ owner: true });
    await go('/invitations');

    expect(host.querySelector('a[href="/clients"]')?.getAttribute('aria-current')).toBe('true');
  });

  it('states the unread message count in words beside the pill', async () => {
    const { host } = await render({ unread: 3 });

    const messages = host.querySelector('a[href="/messages"]');
    expect(messages?.querySelector('.count')?.textContent?.trim()).toBe('3');
    expect(messages?.textContent).toContain('3 unread messages');
    expect(messages?.querySelector('.count')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows one unread message in the singular', async () => {
    const { host } = await render({ unread: 1 });

    expect(host.querySelector('a[href="/messages"]')?.textContent).toContain('1 unread message');
  });

  it('shows no pill at all when nothing is unread', async () => {
    const { host } = await render({ unread: 0 });

    expect(host.querySelector('a[href="/messages"] .count')).toBeNull();
    expect(host.querySelector('a[href="/messages"]')?.textContent).not.toContain('unread');
  });

  it('caps a very large count at 99+ in the pill but not in words', async () => {
    const { host } = await render({ unread: 130 });

    expect(host.querySelector('a[href="/messages"] .count')?.textContent?.trim()).toBe('99+');
    expect(host.querySelector('a[href="/messages"]')?.textContent).toContain('130 unread messages');
  });
});

/**
 * The places drawn and the current mark (UI plan R9.1b, §5 C0 "The places, drawn", "The current
 * mark"). jsdom lays nothing out, so the rows' boxes are given: the list's top at 100 px and each row
 * 38 px tall, 40 px apart.
 */
describe('coach navigation on the dock', () => {
  const LIST_TOP = 100;
  const ROW_STEP = 40;
  const ROW_HEIGHT = 38;
  let rowHeight = ROW_HEIGHT;

  beforeEach(() => {
    rowHeight = ROW_HEIGHT;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      // The plate first, then the rows: each a link that names its destination.
      const rows = Array.from(
        this.closest('nav')?.querySelectorAll<HTMLElement>('a[data-destination]') ?? [],
      );
      const index = rows.indexOf(this);
      const top = this.matches('nav.coach-nav')
        ? LIST_TOP
        : index >= 0
          ? LIST_TOP + index * ROW_STEP
          : 0;
      const height = index >= 0 ? rowHeight : 0;
      return DOMRect.fromRect({ x: 0, y: top, width: 200, height });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const mark = (host: HTMLElement) => host.querySelector<HTMLElement>('.mark');
  /** Where the mark stands beside the row of `key`, or the plate's (`overview`): centred on it. */
  const beside = (host: HTMLElement, key: string) => {
    const rows = Array.from(host.querySelectorAll('a[data-destination]'));
    const index = rows.findIndex((row) => row.getAttribute('data-destination') === key);
    expect(index).toBeGreaterThanOrEqual(0);
    return `translateY(${index * ROW_STEP + (ROW_HEIGHT - 22) / 2}px)`;
  };

  it('draws every place in its own drawing, with an accent part, and no icon', async () => {
    const { host, links } = await render({ owner: true });

    expect(host.querySelector('app-icon')).toBeNull();
    const drawings = links().map((link) => link.querySelector('svg.drawing'));
    expect(drawings.map((drawing) => drawing?.getAttribute('data-drawing'))).toEqual(
      links().map((link) => link.getAttribute('data-destination')),
    );
    for (const drawing of drawings) {
      expect(drawing?.getAttribute('aria-hidden')).toBe('true');
      expect(drawing?.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(drawing?.querySelector('.acc-fill, .acc-line')).not.toBeNull();
    }
    // Eight places, eight pictures: none borrows another's.
    expect(new Set(drawings.map((drawing) => drawing?.innerHTML)).size).toBe(8);
  });

  it('draws Today as the plate above the groups, never as a row (R9.2b)', async () => {
    const { host, plate } = await render({ owner: true });

    expect(host.querySelector('a.item[data-destination="overview"]')).toBeNull();
    expect(host.querySelector('svg.drawing[data-drawing="overview"]')).toBeNull();
    // Inside the navigation landmark, before the first heading.
    expect(plate().closest('nav.coach-nav')).not.toBeNull();
    expect(
      plate().compareDocumentPosition(host.querySelector('.group-label')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(plate().getAttribute('href')).toBe('/');
  });

  it('draws a coach’s seven places, Settings among them and no Team', async () => {
    const { host } = await render({ owner: false });

    const keys = Array.from(host.querySelectorAll('svg.drawing')).map((drawing) =>
      drawing.getAttribute('data-drawing'),
    );
    expect(keys).toEqual([
      'clients',
      'training',
      'nutrition',
      'check-ins',
      'messages',
      'products',
      'settings',
    ]);
  });

  it('stands the mark beside the current page’s row', async () => {
    const { host, go } = await render({ owner: true });
    await go('/clients');

    expect(mark(host)?.getAttribute('aria-hidden')).toBe('true');
    expect(mark(host)?.style.transform).toBe(beside(host, 'clients'));
  });

  it('stands the mark beside a section’s row on another page of it', async () => {
    const { host, go } = await render({ owner: true });
    await go('/training/exercises');

    expect(mark(host)?.style.transform).toBe(beside(host, 'training'));
  });

  it('moves the same mark when a navigation ends, so it slides rather than reappears', async () => {
    const { host, go } = await render({ owner: true });
    await go('/clients');
    const first = mark(host);

    await go('/messages');

    expect(mark(host)).toBe(first);
    expect(first?.style.transform).toBe(beside(host, 'messages'));
  });

  it('draws no mark where no row is current, and draws it in place on coming back', async () => {
    const { host, go } = await render({ owner: true });
    await go('/clients');
    const before = mark(host);

    await go('/notifications');
    expect(mark(host)).toBeNull();

    await go('/products');
    expect(mark(host)).not.toBe(before);
    expect(mark(host)?.style.transform).toBe(beside(host, 'products'));
  });

  it('stands the mark beside the owner’s Team on the Team page, and beside Settings on Billing', async () => {
    const { host, go } = await render({ owner: true });

    await go('/team');
    expect(mark(host)?.style.transform).toBe(beside(host, 'team'));

    await go('/billing');
    expect(mark(host)?.style.transform).toBe(beside(host, 'settings'));
  });

  it('stands the mark beside a coach’s Settings on the Team page they read from it', async () => {
    const { host, go } = await render({ owner: false });

    await go('/team');
    expect(mark(host)?.style.transform).toBe(beside(host, 'settings'));
  });

  it('beside the plate on Today, and on This month in Today’s section', async () => {
    const { host, go, plate } = await render({ owner: true });
    await go('/');

    expect(plate().getAttribute('aria-current')).toBe('page');
    expect(mark(host)?.style.transform).toBe(beside(host, 'overview'));
    const first = mark(host);

    await go('/month');
    expect(plate().getAttribute('aria-current')).toBe('true');
    expect(mark(host)).toBe(first);
    expect(mark(host)?.style.transform).toBe(beside(host, 'overview'));

    // The same mark slides from the plate to a row.
    await go('/clients');
    expect(mark(host)).toBe(first);
    expect(mark(host)?.style.transform).toBe(beside(host, 'clients'));
    expect(plate().hasAttribute('aria-current')).toBe(false);
  });

  it('draws no mark while the rows are not laid out, as on a phone where the dock is hidden', async () => {
    rowHeight = 0;
    const { host, go } = await render({ owner: true });
    await go('/clients');

    expect(mark(host)).toBeNull();
  });
});

describe('coach navigation folded into the rail (R9.1c)', () => {
  const ROW = { x: 20, top: 100, step: 40, width: 56, height: 38 };
  let shift = 0;

  beforeEach(() => {
    shift = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      // The plate first, then the rows: each a link that names its destination.
      const rows = Array.from(
        this.closest('nav')?.querySelectorAll<HTMLElement>('a[data-destination]') ?? [],
      );
      const index = rows.indexOf(this);
      if (index < 0) return DOMRect.fromRect({ x: 0, y: ROW.top + shift, width: 0, height: 0 });
      return DOMRect.fromRect({
        x: ROW.x,
        y: ROW.top + shift + index * ROW.step,
        width: ROW.width,
        height: ROW.height,
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  async function folded(options: { owner?: boolean; unread?: number } = {}) {
    const view = await render(options);
    view.fixture.componentRef.setInput('folded', true);
    await settle(view.fixture);
    return view;
  }

  const row = (host: HTMLElement, key: string) =>
    host.querySelector<HTMLElement>(`a.item[data-destination="${key}"]`)!;
  const tag = (host: HTMLElement) => host.querySelector<HTMLElement>('.tag');
  /** Where a row's tag stands: centred on the row, 16 px past its end. */
  const placeOf = (key: string, index: number) => ({
    key,
    top: `${ROW.top + shift + index * ROW.step + ROW.height / 2}px`,
    start: `${ROW.x + ROW.width + 16}px`,
  });

  function pointer(target: Element, type: 'mouseenter' | 'mouseleave', to: Element | null = null) {
    target.dispatchEvent(new MouseEvent(type, { relatedTarget: to }));
  }

  /** The keyboard, or a press of the pointer, focusing a row (`:focus-visible` as the browser says). */
  function focusBy(element: HTMLElement, keyboard: boolean) {
    const matches = Element.prototype.matches;
    const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ':focus-visible' ? keyboard : matches.call(this, selector);
    });
    element.focus();
    spy.mockRestore();
  }

  it('marks the list folded and keeps every name and heading in it for a screen reader', async () => {
    const { host, labels } = await folded({ owner: true });

    expect(host.querySelector('nav.coach-nav')?.classList).toContain('folded');
    expect(labels()).toEqual([
      'Clients',
      'Training',
      'Nutrition',
      'Check-ins',
      'Messages',
      'Products',
      'Team',
      'Settings',
    ]);
    // The headings stay headings; a rule is drawn for them, their words kept in a span to fade.
    expect(
      Array.from(host.querySelectorAll('h2.group-label > .group-name')).map((name) =>
        name.textContent?.trim(),
      ),
    ).toEqual(['Coaching', 'Operations', 'Business']);
  });

  it('draws the unread count as a dot too, both hidden from a screen reader, the number in words', async () => {
    const { host, fixture } = await render({ owner: true, unread: 3 });
    const messages = () => row(host, 'messages');

    // Drawn open and folded alike, so folding replays no tick; the stylesheet shows one of them.
    expect(messages().querySelector('.count')?.textContent?.trim()).toBe('3');
    expect(messages().querySelector('.dot')?.getAttribute('aria-hidden')).toBe('true');

    fixture.componentRef.setInput('folded', true);
    await settle(fixture);

    expect(messages().querySelector('.dot')?.getAttribute('aria-hidden')).toBe('true');
    expect(messages().querySelector('.count')?.getAttribute('aria-hidden')).toBe('true');
    expect(messages().querySelector('.tb-visually-hidden')?.textContent?.trim()).toBe(
      '3 unread messages',
    );
    expect(host.querySelectorAll('.dot')).toHaveLength(1);
  });

  it('draws no dot where nothing is unread', async () => {
    const { host } = await folded({ owner: true, unread: 0 });

    expect(host.querySelector('.dot')).toBeNull();
  });

  it('shows a place’s name in a tag beside its row while the pointer is on it', async () => {
    const { host, fixture } = await folded({ owner: true });

    pointer(row(host, 'clients'), 'mouseenter');
    await settle(fixture);
    const shown = tag(host)!;
    expect(shown.textContent?.trim()).toBe('Clients');
    expect(shown.getAttribute('aria-hidden')).toBe('true');
    const at = placeOf('clients', 1);
    expect(shown.style.top).toBe(at.top);
    expect(shown.style.insetInlineStart).toBe(at.start);

    pointer(row(host, 'clients'), 'mouseleave', document.body);
    await settle(fixture);
    expect(tag(host)).toBeNull();
  });

  it('keeps the tag while the pointer moves onto it, and lets it go from there', async () => {
    const { host, fixture } = await folded({ owner: true });

    pointer(row(host, 'training'), 'mouseenter');
    await settle(fixture);
    pointer(row(host, 'training'), 'mouseleave', tag(host));
    await settle(fixture);
    expect(tag(host)?.textContent?.trim()).toBe('Training');

    pointer(tag(host)!, 'mouseleave', row(host, 'training'));
    await settle(fixture);
    expect(tag(host)).not.toBeNull();

    pointer(tag(host)!, 'mouseleave', document.body);
    await settle(fixture);
    expect(tag(host)).toBeNull();
  });

  it('keeps the tag while the pointer crosses the fold button to it, and not when it leaves elsewhere', async () => {
    const { host, fixture } = await folded({ owner: true });
    const button = document.createElement('button');
    button.className = 'fold';
    document.body.append(button);
    try {
      pointer(row(host, 'messages'), 'mouseenter');
      pointer(row(host, 'messages'), 'mouseleave', button);
      await settle(fixture);
      expect(tag(host)?.textContent?.trim()).toBe('Messages');

      pointer(button, 'mouseleave', tag(host));
      await settle(fixture);
      expect(tag(host)).not.toBeNull();

      // Back to the row, over the button again, and off it to the page: the tag goes.
      pointer(tag(host)!, 'mouseleave', button);
      pointer(button, 'mouseleave', document.body);
      await settle(fixture);
      expect(tag(host)).toBeNull();
    } finally {
      button.remove();
    }
  });

  it('moves the tag to the next row the pointer reaches', async () => {
    const { host, fixture } = await folded({ owner: true });

    pointer(row(host, 'clients'), 'mouseenter');
    pointer(row(host, 'clients'), 'mouseleave', row(host, 'training'));
    pointer(row(host, 'training'), 'mouseenter');
    await settle(fixture);

    expect(host.querySelectorAll('.tag')).toHaveLength(1);
    expect(tag(host)?.textContent?.trim()).toBe('Training');
    expect(tag(host)?.style.top).toBe(placeOf('training', 2).top);
  });

  it('carries the unread count in Messages’ tag, as the open row’s chip', async () => {
    const { host, fixture } = await folded({ owner: true, unread: 3 });

    pointer(row(host, 'messages'), 'mouseenter');
    await settle(fixture);

    expect(tag(host)?.querySelector('.tag-count')?.textContent?.trim()).toBe('3');
    expect(tag(host)?.firstChild?.textContent?.trim()).toBe('Messages');
  });

  it('shows the tag for the keyboard’s focus, and not for a press of the pointer', async () => {
    const { host, fixture } = await folded({ owner: true });

    focusBy(row(host, 'products'), false);
    await settle(fixture);
    expect(tag(host)).toBeNull();

    focusBy(row(host, 'team'), true);
    await settle(fixture);
    expect(tag(host)?.textContent?.trim()).toBe('Team');
    expect(tag(host)?.style.top).toBe(placeOf('team', 7).top);

    row(host, 'team').blur();
    await settle(fixture);
    expect(tag(host)).toBeNull();
  });

  it('keeps the keyboard’s tag when the pointer passes over another row and leaves', async () => {
    const { host, fixture } = await folded({ owner: true });

    focusBy(row(host, 'settings'), true);
    pointer(row(host, 'clients'), 'mouseenter');
    await settle(fixture);
    expect(tag(host)?.textContent?.trim()).toBe('Clients');

    const matches = Element.prototype.matches;
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ':focus-visible'
        ? this === row(host, 'settings')
        : matches.call(this, selector);
    });
    pointer(row(host, 'clients'), 'mouseleave', document.body);
    await settle(fixture);

    expect(tag(host)?.textContent?.trim()).toBe('Settings');
  });

  it('dismisses a tag on Escape where it stands, focus and pointer unmoved', async () => {
    const { host, fixture } = await folded({ owner: true });
    focusBy(row(host, 'nutrition'), true);
    await settle(fixture);
    expect(tag(host)).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle(fixture);

    expect(tag(host)).toBeNull();
    expect(document.activeElement).toBe(row(host, 'nutrition'));
  });

  it('stands the tag on the row’s left in right to left', async () => {
    const { host, fixture } = await folded({ owner: true });
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1440,
    });
    row(host, 'clients').style.direction = 'rtl';

    pointer(row(host, 'clients'), 'mouseenter');
    await settle(fixture);

    // From the window's right edge: past the row's left by the same 16 px.
    expect(tag(host)?.style.insetInlineStart).toBe(`${1440 - ROW.x + 16}px`);
    delete (document.documentElement as { clientWidth?: number }).clientWidth;
  });

  it('follows its row when the rail scrolls, and goes when the window changes size', async () => {
    const { host, fixture } = await folded({ owner: true });
    pointer(row(host, 'check-ins'), 'mouseenter');
    await settle(fixture);
    expect(tag(host)?.style.top).toBe(placeOf('check-ins', 4).top);

    shift = -30;
    host.dispatchEvent(new Event('scroll'));
    await settle(fixture);
    expect(tag(host)?.style.top).toBe(placeOf('check-ins', 4).top);

    window.dispatchEvent(new Event('resize'));
    await settle(fixture);
    expect(tag(host)).toBeNull();
  });

  it('shows no tag while the dock is open', async () => {
    const { host, fixture } = await render({ owner: true });

    pointer(row(host, 'clients'), 'mouseenter');
    focusBy(row(host, 'training'), true);
    await settle(fixture);

    expect(tag(host)).toBeNull();
  });

  it('forgets its tag when the dock opens, and shows none on folding again until asked', async () => {
    const { host, fixture } = await folded({ owner: true });
    pointer(row(host, 'clients'), 'mouseenter');
    await settle(fixture);
    expect(tag(host)).not.toBeNull();

    fixture.componentRef.setInput('folded', false);
    await settle(fixture);
    expect(tag(host)).toBeNull();

    fixture.componentRef.setInput('folded', true);
    await settle(fixture);
    expect(tag(host)).toBeNull();
  });
});

/**
 * The coach's plate and the live marks (UI plan R9.2b, §5 C0 "The coach's plate", "Live marks"): the
 * places draw them from the coach's day as its store holds it.
 */
describe('coach navigation with the coach’s day', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const checkIns = (host: HTMLElement) =>
    host.querySelector<HTMLAnchorElement>('a.item[data-destination="check-ins"]')!;

  it('draws the plate bare, and Check-ins with no count, while the day is not known', async () => {
    const { host, plate } = await render({ owner: true });

    expect(plate().getAttribute('aria-label')).toBe('Today');
    expect(plate().dataset['look']).toBe('bare');
    expect(checkIns(host).querySelector('.count')).toBeNull();
    expect(checkIns(host).querySelector('.dot')).toBeNull();
    expect(checkIns(host).textContent).not.toContain('to review');
  });

  it('draws the day’s number and the queue’s first row on the plate, and follows the store', async () => {
    const { fixture, plate, days } = await render({
      owner: true,
      day: coachDayOf(coachTodayView()),
    });

    expect(plate().getAttribute('aria-label')).toBe('Today: 7 clients need you');
    expect(plate().querySelector('text.p-figure')?.textContent).toBe('7');
    expect(plate().querySelector('.next')?.textContent?.trim()).toBe('Next: Maya’s check-in');

    days.day.set({ ...LEAS_DAY, needsCount: 0, next: null, checkInsToReview: 0 });
    await settle(fixture);
    expect(plate().getAttribute('aria-label')).toBe('Today: all clear');

    // A failed read keeps nothing: bare, never the last number.
    days.status.set('failed');
    days.day.set(null);
    await settle(fixture);
    expect(plate().getAttribute('aria-label')).toBe('Today');
  });

  it('counts the check-ins waiting for review on Check-ins: chip and dot, the number in words', async () => {
    const { host } = await render({ day: { ...LEAS_DAY, checkInsToReview: 3 } });

    const row = checkIns(host);
    expect(row.querySelector('.count')?.textContent?.trim()).toBe('3');
    expect(row.querySelector('.count')?.getAttribute('aria-hidden')).toBe('true');
    expect(row.querySelector('.dot')?.getAttribute('aria-hidden')).toBe('true');
    expect(row.querySelector('.tb-visually-hidden')?.textContent?.trim()).toBe(
      '3 check-ins to review',
    );
  });

  it('says one check-in in the singular, caps the chip at 99+, and draws none at zero', async () => {
    const one = await render({ day: LEAS_DAY });
    expect(checkIns(one.host).querySelector('.tb-visually-hidden')?.textContent?.trim()).toBe(
      '1 check-in to review',
    );
    TestBed.resetTestingModule();

    const many = await render({ day: { ...LEAS_DAY, checkInsToReview: 120 } });
    expect(checkIns(many.host).querySelector('.count')?.textContent?.trim()).toBe('99+');
    expect(checkIns(many.host).textContent).toContain('120 check-ins to review');
    TestBed.resetTestingModule();

    const none = await render({ day: { ...LEAS_DAY, checkInsToReview: 0 } });
    expect(checkIns(none.host).querySelector('.count')).toBeNull();
    expect(checkIns(none.host).querySelector('.dot')).toBeNull();
  });

  it('ticks the Check-ins chip when its number changes (W8), as Messages’ does', async () => {
    const { fixture, host, days } = await render({ day: LEAS_DAY });
    const before = checkIns(host).querySelector('.count');
    expect(before?.classList.contains('tb-pill-tick')).toBe(true);

    days.day.set({ ...LEAS_DAY, checkInsToReview: 2 });
    await settle(fixture);

    expect(checkIns(host).querySelector('.count')).not.toBe(before);
    expect(checkIns(host).querySelector('.count')?.textContent?.trim()).toBe('2');
  });

  describe('folded', () => {
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
      ) {
        const rows = Array.from(
          this.closest('nav')?.querySelectorAll<HTMLElement>('a[data-destination]') ?? [],
        );
        const index = rows.indexOf(this);
        if (index < 0) return DOMRect.fromRect({ x: 0, y: 0, width: 0, height: 0 });
        return DOMRect.fromRect({ x: 20, y: 100 + index * 60, width: 56, height: 56 });
      });
    });

    async function folded(options: Parameters<typeof render>[0]) {
      const view = await render(options);
      view.fixture.componentRef.setInput('folded', true);
      await settle(view.fixture);
      return view;
    }

    const tag = (host: HTMLElement) => host.querySelector<HTMLElement>('.tag');

    it('folds the plate with the dock, and shows Today with its first line in a tag', async () => {
      const { fixture, host, plate } = await folded({ owner: true, day: LEAS_DAY });
      expect(plate().classList.contains('folded')).toBe(true);

      plate().parentElement!.dispatchEvent(new MouseEvent('mouseenter'));
      await settle(fixture);

      expect(tag(host)?.firstChild?.textContent?.trim()).toBe('Today');
      expect(tag(host)?.querySelector('.tag-note')?.textContent?.trim()).toBe('1 client needs you');
      // Centred on the plate, 16 px past it.
      expect(tag(host)?.style.top).toBe('128px');
      expect(tag(host)?.style.insetInlineStart).toBe('92px');

      plate().parentElement!.dispatchEvent(
        new MouseEvent('mouseleave', { relatedTarget: document.body }),
      );
      await settle(fixture);
      expect(tag(host)).toBeNull();
    });

    it('shows the plate’s tag for the keyboard’s focus, and Today alone while the day is not known', async () => {
      const { fixture, host, plate } = await folded({ owner: true });
      const matches = Element.prototype.matches;
      vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
        this: Element,
        selector: string,
      ) {
        return selector === ':focus-visible' ? true : matches.call(this, selector);
      });

      plate().focus();
      await settle(fixture);
      expect(tag(host)?.textContent?.trim()).toBe('Today');
      expect(tag(host)?.querySelector('.tag-note')).toBeNull();

      plate().blur();
      await settle(fixture);
      expect(tag(host)).toBeNull();
    });

    it('carries the check-ins waiting in Check-ins’ tag, as the open row’s chip', async () => {
      const { fixture, host } = await folded({ day: { ...LEAS_DAY, checkInsToReview: 2 } });

      checkIns(host).dispatchEvent(new MouseEvent('mouseenter'));
      await settle(fixture);

      expect(tag(host)?.firstChild?.textContent?.trim()).toBe('Check-ins');
      expect(tag(host)?.querySelector('.tag-count')?.textContent?.trim()).toBe('2');
    });
  });
});

describe('destination state', () => {
  const training = COACH_NAVIGATION[0].destinations[2];
  const overview = COACH_NAVIGATION[0].destinations[0];

  it('ignores the query string and a trailing slash', () => {
    expect(urlPath('/training/exercises?query=squat#row')).toBe('/training/exercises');
    expect(urlPath('/clients/')).toBe('/clients');
    expect(urlPath('/')).toBe('/');
  });

  it('separates the page from the section it belongs to', () => {
    expect(destinationState(training, '/training/programs')).toBe('page');
    expect(destinationState(training, '/training/exercises')).toBe('section');
    expect(destinationState(training, '/trainingsomething')).toBeNull();
  });

  it('never lets the root page stand for everything below it', () => {
    expect(destinationState(overview, '/')).toBe('page');
    expect(destinationState(overview, '/clients')).toBeNull();
    expect(destinationState(overview, '/month')).toBe('section');
  });
});

describe('coach navigation definition', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('opens Settings at the top of each role’s Settings menu', () => {
    const settings = COACH_NAVIGATION.flatMap((group) => group.destinations).find(
      (destination) => destination.key === 'settings',
    )!;

    expect(settings.link).toBe(settingsGroups('Owner')[0].items[0].link);
    expect(settings.coachLink).toBe(settingsGroups('Coach')[0].items[0].link);
    // The coach's page is inside the section, so it keeps Settings selected for the owner too.
    expect(destinationState(settings, settings.coachLink!)).toBe('section');
  });
});
