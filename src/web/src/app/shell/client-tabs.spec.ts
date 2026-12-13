import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../core/access/client-access.store';
import { AuthStore } from '../core/auth/auth.store';
import { TenantStore } from '../core/tenancy/tenant.store';
import { ClientDayStore, type KeptDay, type PlateRest } from '../core/client-day/client-day.store';
import { ClientCoachStore } from '../core/client-self/client-coach.store';
import { ClientSelfStore } from '../core/client-self/client-self.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import {
  fakeClientCoach,
  fakeClientDay,
  fakeClientSelf,
  keptDay,
  MAX_TRAINEE_PROFILE,
  TRAINEE_PROFILE,
} from '../../testing/client-dock-fakes';
import { settle } from '../../testing/dom';
import { fakeClientAccess } from '../../testing/today-fixtures';
import { CLIENT_TABS, clientTabState } from './client-navigation';
import { ClientTabs, dockSides, RIM_WORDS_FIT, START_SETS_WAITING } from './client-tabs';
import { RIM_WORDS } from './today-plate';
import { CLIENT_TABS_BLOCK_SIZE } from './client-tabs-block-size';
import { DRAWN_TOGETHER_PATIENCE_MS } from '../ui/drawn-together';

/** A fake unread store whose count and first answer a test can move. */
function fakeUnread(count = 0, answered = true) {
  return { unread: signal(count), answered: signal(answered), isAvailable: signal(true) };
}

async function render(
  access = fakeClientAccess(),
  unread: number | ReturnType<typeof fakeUnread> = 0,
  url = '/',
  people: {
    self?: ReturnType<typeof fakeClientSelf>;
    coach?: ReturnType<typeof fakeClientCoach>;
    day?: ReturnType<typeof fakeClientDay>;
  } = {},
) {
  // The signed-in account and the chosen space, which the bar's check for sets waiting reads (CX34b2).
  const user = signal<{ id: string } | null>({ id: 'user-maya' });
  const selectedTenantId = signal<string | null>('tenant-1');
  const startSetsWaiting = vi.fn(() => Promise.resolve());
  const messages = typeof unread === 'number' ? fakeUnread(unread) : unread;
  const self = people.self ?? fakeClientSelf();
  const coach = people.coach ?? fakeClientCoach();
  const day = people.day ?? fakeClientDay();
  await TestBed.configureTestingModule({
    imports: [ClientTabs],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: ClientAccessStore, useValue: access },
      { provide: MessageUnreadStore, useValue: messages },
      { provide: ClientSelfStore, useValue: self },
      { provide: ClientCoachStore, useValue: coach },
      { provide: ClientDayStore, useValue: day },
      { provide: AuthStore, useValue: { user } },
      { provide: TenantStore, useValue: { selectedTenantId } },
      { provide: START_SETS_WAITING, useValue: startSetsWaiting },
    ],
  }).compileComponents();
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(ClientTabs);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  /** The four places, in the dock's order: the plate is not one of them. */
  const places = () => [...host.querySelectorAll<HTMLAnchorElement>('nav a.tab')];
  const plate = () => host.querySelector<HTMLAnchorElement>('nav app-today-plate a.plate');
  /** Today, the plate, then the places, as CLIENT_TABS lists them. */
  const tabs = () => [plate(), ...places()].filter((link) => link !== null);
  /** A place by its address, wherever the dock puts it. */
  const place = (href: string) => host.querySelector<HTMLAnchorElement>(`nav a[href="${href}"]`);
  return {
    fixture,
    host,
    tabs,
    places,
    place,
    plate,
    access,
    messages,
    self,
    coach,
    day,
    user,
    selectedTenantId,
    startSetsWaiting,
  };
}

describe('ClientTabs', () => {
  afterEach(() => TestBed.resetTestingModule());

  /** Sets in chalk, everywhere (the trainee fix plan's CX34b2, L399): the bar starts the queue on any page. */
  describe('the sets waiting on this phone', () => {
    afterEach(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    it('loads and starts the queue when the phone keeps sets for the account signed in', async () => {
      sessionStorage.setItem('tb.me:user-maya:sets-waiting', '{"v":1,"writes":[]}');
      const { startSetsWaiting } = await render(fakeClientAccess(), 0, '/me');
      expect(startSetsWaiting).toHaveBeenCalledTimes(1);
    });

    it('loads nothing when nothing is kept, nor for another account’s', async () => {
      sessionStorage.setItem('tb.me:user-rana:sets-waiting', '{"v":1,"writes":[]}');
      const { startSetsWaiting, fixture, user } = await render(fakeClientAccess(), 0, '/me');
      expect(startSetsWaiting).not.toHaveBeenCalled();

      // Nobody signed in, nothing is read either.
      user.set(null);
      await settle(fixture);
      expect(startSetsWaiting).not.toHaveBeenCalled();
    });

    it('checks again in each space chosen', async () => {
      const { startSetsWaiting, fixture, selectedTenantId } = await render(
        fakeClientAccess(),
        0,
        '/progress/dashboard',
      );
      expect(startSetsWaiting).not.toHaveBeenCalled();

      localStorage.setItem('tb.me:user-maya:sets-waiting', '{"v":1,"writes":[]}');
      selectedTenantId.set('tenant-2');
      await settle(fixture);
      expect(startSetsWaiting).toHaveBeenCalledTimes(1);
    });
  });

  it('offers Training and Nutrition before Today’s plate, and Progress and Messages after it, in a labelled navigation', async () => {
    const { host } = await render();

    const nav = host.querySelector('nav')!;
    expect(nav.getAttribute('aria-label')).toBe('Client navigation');
    // Two short lists with the plate between them (UI plan R7.2b, §5 M0 "The plate").
    expect([...nav.children].map((child) => child.tagName.toLowerCase())).toEqual([
      'ul',
      'app-today-plate',
      'ul',
    ]);
    const links = [...nav.querySelectorAll<HTMLAnchorElement>('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/training/program',
      '/nutrition/today',
      '/',
      '/progress/dashboard',
      '/messages',
    ]);
    expect(links.map((link) => link.querySelector('.label')?.textContent?.trim())).toEqual([
      'Training',
      'Nutrition',
      'Today',
      'Progress',
      'Messages',
    ]);
  });

  it('hides only a feature that is not in the plan', async () => {
    const { tabs } = await render(
      fakeClientAccess({ Nutrition: 'NoEntitlement', Messaging: 'NoEntitlement' }),
    );
    expect(tabs().map((tab) => tab.getAttribute('href'))).toEqual([
      '/',
      '/training/program',
      '/progress/dashboard',
    ]);
  });

  it('keeps a paused or ended feature so its page can explain why', async () => {
    const { tabs } = await render(
      fakeClientAccess({ Training: 'Paused', Nutrition: 'Expired', Messaging: 'Cancelled' }),
    );
    expect(tabs()).toHaveLength(5);
  });

  it('shows every tab while the plan is unknown, and follows the answer when it arrives', async () => {
    const access = fakeClientAccess({}, 'failed');
    const { fixture, tabs } = await render(access);
    expect(tabs()).toHaveLength(5);

    access.set({ Training: 'NoEntitlement' });
    await settle(fixture);
    expect(tabs().map((tab) => tab.getAttribute('href'))).not.toContain('/training/program');
  });

  it('marks the open page, and its section from another page of it', async () => {
    // On Today the plate leads to Today and is the page; no place is marked.
    const today = await render();
    expect(today.plate()?.getAttribute('aria-current')).toBe('page');
    expect(
      today
        .places()
        .every(
          (tab) => tab.getAttribute('aria-current') === null && !tab.classList.contains('selected'),
        ),
    ).toBe(true);
    TestBed.resetTestingModule();

    const bodyweight = await render(fakeClientAccess(), 0, '/progress');
    expect(bodyweight.place('/progress/dashboard')?.getAttribute('aria-current')).toBe('true');
    expect(bodyweight.plate()?.getAttribute('aria-current')).toBeNull();
  });

  // UI plan R7.1b: the number leaves the screen and stays in the words a screen reader hears.
  it('marks unread messages with a dot, and counts them in words', async () => {
    const one = await render(fakeClientAccess(), 1);
    const messages = one.place('/messages')!;
    const dot = messages.querySelector('.dot');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
    expect(dot?.textContent?.trim()).toBe('');
    expect(messages.querySelector('.count')).toBeNull();
    expect(messages.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
      /Messages\s?, 1 unread message$/,
    );
    TestBed.resetTestingModule();

    const many = await render(fakeClientAccess(), 120);
    expect(many.place('/messages')?.querySelector('.dot')).not.toBeNull();
    expect(many.place('/messages')?.textContent).toContain('120 unread messages');
  });

  it('has no dot when nothing is unread', async () => {
    const { place } = await render();
    expect(place('/messages')?.querySelector('.dot')).toBeNull();
    expect(place('/messages')?.textContent).not.toContain('unread');
  });

  it('draws each place as a picture of its own, hidden from screen readers, over its label', async () => {
    const { places, place } = await render(fakeClientAccess(), 0, '/', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    // Every place a person can be given: a trainee with the whole plan has five (CX16b).
    expect(places()).toHaveLength(5);
    for (const tab of places()) {
      const drawing = tab.querySelector('svg.drawing');
      expect(drawing?.getAttribute('aria-hidden')).toBe('true');
      expect(drawing?.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(tab.querySelector('app-icon')).toBeNull();
      // The label keeps the width of its heavier, current self.
      const label = tab.querySelector('.label')!;
      expect(label.getAttribute('data-text')).toBe(label.textContent?.trim());
    }
    // The accent part of a drawing reads the accent through a class, never a colour of its own.
    expect(place('/training/program')?.querySelector('.acc-fill')).not.toBeNull();
    for (const tab of places()) expect(tab.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  /** UI plan §5 M0, "How it arrives": no place appears and then goes. */
  it('holds the places while the plan is read, then draws them together in one frame', async () => {
    const access = fakeClientAccess({}, 'loading');
    const { fixture, host, tabs, places, plate } = await render(access);
    // The dock's ground and the bare plate, with no place on it.
    expect(host.querySelector('nav.client-tabs')).not.toBeNull();
    expect(places()).toHaveLength(0);
    expect(host.querySelectorAll('nav ul')).toHaveLength(0);
    expect(plate()?.getAttribute('data-look')).toBe('bare');

    access.set({ Nutrition: 'NoEntitlement' });
    await settle(fixture);
    expect(tabs().map((tab) => tab.getAttribute('href'))).toEqual([
      '/',
      '/training/program',
      '/progress/dashboard',
      '/messages',
    ]);
  });

  it('draws all five after the wait when the plan is still out, then the answer once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const access = fakeClientAccess({}, 'loading');
      await TestBed.configureTestingModule({
        imports: [ClientTabs],
        providers: [
          provideRouter([{ path: '**', children: [] }]),
          { provide: ClientAccessStore, useValue: access },
          { provide: MessageUnreadStore, useValue: fakeUnread() },
          { provide: ClientSelfStore, useValue: fakeClientSelf() },
          { provide: ClientCoachStore, useValue: fakeClientCoach() },
          { provide: ClientDayStore, useValue: fakeClientDay() },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(ClientTabs);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      // The bare plate alone (R7.2b).
      expect(host.querySelectorAll('nav a')).toHaveLength(1);

      vi.advanceTimersByTime(DRAWN_TOGETHER_PATIENCE_MS);
      fixture.detectChanges();
      expect(host.querySelectorAll('nav a')).toHaveLength(5);

      access.set({ Messaging: 'NoEntitlement' });
      fixture.detectChanges();
      expect(host.querySelectorAll('nav a')).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps nothing on the device', async () => {
    localStorage.clear();
    sessionStorage.clear();
    await render(fakeClientAccess(), 3);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('publishes its height for pinned page elements, and takes it away when it goes', async () => {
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
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('0px');

      fixture.destroy();
      expect(root.getPropertyValue(CLIENT_TABS_BLOCK_SIZE)).toBe('');
    } finally {
      vi.unstubAllGlobals();
      root.removeProperty(CLIENT_TABS_BLOCK_SIZE);
    }
  });
});

describe('clientTabState', () => {
  const tab = (key: string) => CLIENT_TABS.find((place) => place.key === key)!;
  const today = tab('today');
  const training = tab('training');
  const progress = tab('progress');

  it('selects a tab as the page on its own link, ignoring the query', () => {
    expect(clientTabState('/', today)).toBe('page');
    expect(clientTabState('/training/program?week=2', training)).toBe('page');
  });

  it('selects a section for another page of it, and nothing elsewhere', () => {
    expect(clientTabState('/progress', progress)).toBe('section');
    // A lift's page lives under Progress (trainee fix plan CX37b, L379).
    expect(clientTabState('/progress/lifts/bench?from=exercise', progress)).toBe('section');
    expect(clientTabState('/training/today?sessionId=a', training)).toBe('section');
    // A past workout's page lights Training (trainee fix plan T9c).
    expect(clientTabState('/training/workouts/w-1', training)).toBe('section');
    expect(clientTabState('/me', today)).toBeNull();
    expect(clientTabState('/checkins/me', today)).toBeNull();
  });

  // The trainee fix plan's CX16b: the shelf is Programs' page, what is under it Programs' section, and
  // Training is lit on neither, whether or not the dock has a Programs place.
  it('selects Programs on TB Gym’s programs and under them, and never Training there', () => {
    const programs = tab('programs');
    expect(clientTabState('/training/house-programs', programs)).toBe('page');
    expect(clientTabState('/training/house-programs/?from=today', programs)).toBe('page');
    expect(clientTabState('/training/house-programs/strength-base', programs)).toBe('section');
    // A program's page (CX20b7) is under the shelf: Programs is lit there.
    expect(
      clientTabState('/training/house-programs/00000000-0000-4000-8000-00000000d101', programs),
    ).toBe('section');
    expect(clientTabState('/training/house-programs', training)).toBeNull();
    expect(clientTabState('/training/house-programs/strength-base', training)).toBeNull();
    // Elsewhere under /training, Training stays lit and Programs is not.
    expect(clientTabState('/training/program', programs)).toBeNull();
    expect(clientTabState('/training/today?sessionId=a', programs)).toBeNull();
    expect(clientTabState('/training/workouts/w-1', programs)).toBeNull();
    expect(clientTabState('/training/house-programs-old', programs)).toBeNull();
    expect(clientTabState('/training/house-programs-old', training)).toBe('section');
    expect(clientTabState('/training', training)).toBe('section');
    // A session of TB Gym's program before it starts is Training's page (CX11b1), whoever opened it.
    expect(clientTabState('/training/house-sessions/s-1', training)).toBe('section');
    expect(clientTabState('/training/house-sessions/s-1', programs)).toBeNull();
  });

  // The trainee fix plan's CX17b1: Food is its own page, and stands for Nutrition's pages too, since no dock holds
  // both; Get help lights nothing.
  it('selects Food on its page and on Nutrition’s pages, and nothing on Get help', () => {
    const food = tab('food');
    const nutrition = tab('nutrition');
    expect(clientTabState('/food', food)).toBe('page');
    expect(clientTabState('/food/', food)).toBe('page');
    expect(clientTabState('/food/anything', food)).toBe('section');
    expect(clientTabState('/nutrition/today', food)).toBe('section');
    expect(clientTabState('/nutrition', food)).toBe('section');
    expect(clientTabState('/nutrition/today', nutrition)).toBe('page');
    expect(clientTabState('/food', nutrition)).toBeNull();
    expect(clientTabState('/foods', food)).toBeNull();
    expect(clientTabState('/progress/dashboard', food)).toBeNull();
    for (const place of CLIENT_TABS) expect(clientTabState('/get-help', place)).toBeNull();
  });
});

/** The trainee fix plan's CX16b, UI plan §5 M0 "The places": a trainee's place for TB Gym's programs. */
describe('the Programs place', () => {
  afterEach(() => TestBed.resetTestingModule());

  /** What a trainee on Free or Pro has in their plan: Training alone. */
  const TRAINING_ALONE = { Nutrition: 'NoEntitlement', Messaging: 'NoEntitlement' } as const;

  async function renderHeld(
    access: ReturnType<typeof fakeClientAccess>,
    self: ReturnType<typeof fakeClientSelf>,
  ) {
    await TestBed.configureTestingModule({
      imports: [ClientTabs],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ClientAccessStore, useValue: access },
        { provide: MessageUnreadStore, useValue: fakeUnread() },
        { provide: ClientSelfStore, useValue: self },
        { provide: ClientCoachStore, useValue: fakeClientCoach() },
        { provide: ClientDayStore, useValue: fakeClientDay() },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ClientTabs);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const hrefs = () =>
      [...host.querySelectorAll<HTMLAnchorElement>('nav a')].map((link) =>
        link.getAttribute('href'),
      );
    return { fixture, host, hrefs };
  }

  it('gives a trainee Training and Programs before the plate, then Food and Progress after it, named and drawn', async () => {
    const { host } = await render(fakeClientAccess(TRAINING_ALONE), 0, '/', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    const nav = host.querySelector('nav')!;
    // Four places are two and two (§5 M0, "The plate"): Food stands where Nutrition would (CX17b1).
    expect([...nav.children].map((child) => child.tagName.toLowerCase())).toEqual([
      'ul',
      'app-today-plate',
      'ul',
    ]);
    expect(
      [...nav.querySelectorAll('ul')].map((list) =>
        [...list.querySelectorAll('a')].map((link) => link.getAttribute('href')),
      ),
    ).toEqual([
      ['/training/program', '/training/house-programs'],
      ['/food', '/progress/dashboard'],
    ]);
    const links = [...nav.querySelectorAll<HTMLAnchorElement>('a')];
    expect(links.map((link) => link.querySelector('.label')?.textContent?.trim())).toEqual([
      'Training',
      'Programs',
      'Today',
      'Food',
      'Progress',
    ]);
    const programs = nav.querySelector<HTMLAnchorElement>('a[href="/training/house-programs"]')!;
    // Named by its label alone, as the other places are.
    expect(programs.getAttribute('aria-label')).toBeNull();
    expect(programs.textContent?.trim()).toBe('Programs');
    // Its own drawing on the dock's 24 px grid, hidden, the clip in the accent through a class.
    const drawing = programs.querySelector('svg.drawing')!;
    expect(drawing.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(drawing.getAttribute('aria-hidden')).toBe('true');
    expect(drawing.getAttribute('focusable')).toBe('false');
    expect(drawing.querySelector('rect.acc-fill')).not.toBeNull();
    expect(drawing.querySelectorAll('[class]')).toHaveLength(1);
    expect(programs.innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(programs.innerHTML).not.toMatch(/fill="(?!none|currentColor)/);
  });

  it('draws the plate flat beside five places, which never fit round, and round beside three', async () => {
    // A trainee whose Max lapsed or is paused keeps Nutrition's and Messages' places, as does one whose plan
    // holds them: a side of three never fits half the dock.
    for (const reasons of [
      {},
      { Nutrition: 'Expired', Messaging: 'Expired' },
      { Nutrition: 'Paused', Messaging: 'Paused' },
    ] as const) {
      const five = await render(fakeClientAccess(reasons), 0, '/', {
        self: fakeClientSelf(TRAINEE_PROFILE),
      });
      // Food stands in Nutrition's place (CX17b1), whatever the plan says of Nutrition.
      expect(five.places().map((link) => link.getAttribute('href'))).toEqual([
        '/training/program',
        '/training/house-programs',
        '/food',
        '/progress/dashboard',
        '/messages',
      ]);
      expect(five.host.classList).toContain('plate-flat');
      expect(five.host.querySelector('app-today-plate')?.classList).toContain('flat-only');
      TestBed.resetTestingModule();
    }

    const four = await render(fakeClientAccess(TRAINING_ALONE), 0, '/', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    expect(four.places()).toHaveLength(4);
    expect(four.host.classList).not.toContain('plate-flat');
    expect(four.host.querySelector('app-today-plate')?.classList).not.toContain('flat-only');
    TestBed.resetTestingModule();

    const three = await render(fakeClientAccess(TRAINING_ALONE), 0, '/', {
      self: fakeClientSelf(),
    });
    expect(three.places()).toHaveLength(2);
    expect(three.host.classList).not.toContain('plate-flat');
  });

  it('is not a feature: a trainee keeps it whatever the plan says, Training paused or out of it', async () => {
    for (const reasons of [
      { ...TRAINING_ALONE, Training: 'Paused' },
      { ...TRAINING_ALONE, Training: 'NoEntitlement' },
      {},
    ] as const) {
      const { place } = await render(fakeClientAccess(reasons), 0, '/', {
        self: fakeClientSelf(TRAINEE_PROFILE),
      });
      expect(place('/training/house-programs')).not.toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('is never a coach’s client’s, a trainee Max coaches, or a profile not known', async () => {
    const people = [
      fakeClientSelf(),
      fakeClientSelf(MAX_TRAINEE_PROFILE),
      fakeClientSelf(null, 'failed'),
    ];
    for (const self of people) {
      const { place, places } = await render(fakeClientAccess(TRAINING_ALONE), 0, '/', { self });
      expect(place('/training/house-programs')).toBeNull();
      // Max's trainee has Food, every trainee of TB Gym's own space does (CX17b1); the others not.
      expect(places().map((tab) => tab.getAttribute('href'))).toEqual(
        self.profile()?.coachedByTheHouse === true
          ? ['/training/program', '/food', '/progress/dashboard']
          : ['/training/program', '/progress/dashboard'],
      );
      TestBed.resetTestingModule();
    }
  });

  it('lights Programs on the shelf and not Training; with no Programs place, nothing is lit there', async () => {
    const trainee = await render(fakeClientAccess(TRAINING_ALONE), 0, '/training/house-programs', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    expect(trainee.place('/training/house-programs')?.getAttribute('aria-current')).toBe('page');
    expect(trainee.place('/training/house-programs')?.classList.contains('selected')).toBe(true);
    expect(trainee.place('/training/program')?.getAttribute('aria-current')).toBeNull();
    expect(trainee.place('/training/program')?.classList.contains('selected')).toBe(false);
    TestBed.resetTestingModule();

    const elsewhere = await render(fakeClientAccess(TRAINING_ALONE), 0, '/training/workouts/w-1', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    expect(elsewhere.place('/training/program')?.getAttribute('aria-current')).toBe('true');
    expect(elsewhere.place('/training/house-programs')?.getAttribute('aria-current')).toBeNull();
    TestBed.resetTestingModule();

    // A Max trainee who typed the address: no place is lit, the plate included.
    const max = await render(fakeClientAccess(), 0, '/training/house-programs', {
      self: fakeClientSelf(MAX_TRAINEE_PROFILE),
    });
    expect(max.tabs().every((link) => link.getAttribute('aria-current') === null)).toBe(true);
    expect(max.host.querySelectorAll('nav a.selected')).toHaveLength(0);
  });

  it('holds the places until the plan and the profile have answered, then draws them in one frame', async () => {
    const access = fakeClientAccess({}, 'loading');
    const self = fakeClientSelf(null, 'loading');
    const { fixture, hrefs } = await renderHeld(access, self);
    expect(hrefs()).toEqual(['/']);

    // The plan alone is not enough.
    access.set(TRAINING_ALONE);
    fixture.detectChanges();
    expect(hrefs()).toEqual(['/']);

    self.answer(TRAINEE_PROFILE);
    fixture.detectChanges();
    expect(hrefs()).toEqual([
      '/training/program',
      '/training/house-programs',
      '/',
      '/food',
      '/progress/dashboard',
    ]);
  });

  it('draws at once, Programs with them, when a page is reading the profile again and one is kept', async () => {
    // A dock drawn as the workout player closes, while Training's arrival reads the profile again: the kept
    // answer is an answer, so nothing waits for the read, for a trainee or a coach's client.
    const trainee = await renderHeld(
      fakeClientAccess(TRAINING_ALONE),
      fakeClientSelf(TRAINEE_PROFILE, 'loading'),
    );
    expect(trainee.hrefs()).toEqual([
      '/training/program',
      '/training/house-programs',
      '/',
      '/food',
      '/progress/dashboard',
    ]);
    TestBed.resetTestingModule();

    const client = await renderHeld(fakeClientAccess(), fakeClientSelf(undefined, 'loading'));
    expect(client.hrefs()).toEqual([
      '/training/program',
      '/nutrition/today',
      '/',
      '/progress/dashboard',
      '/messages',
    ]);
  });

  it('waits for the plan too when the profile answers first', async () => {
    const access = fakeClientAccess({}, 'loading');
    const self = fakeClientSelf(null, 'loading');
    const { fixture, hrefs } = await renderHeld(access, self);
    self.answer(TRAINEE_PROFILE);
    fixture.detectChanges();
    // Nothing yet: the plan has not begun to answer what is in it.
    expect(hrefs()).toEqual(['/']);
    access.set(TRAINING_ALONE);
    fixture.detectChanges();
    expect(hrefs()).toContain('/training/house-programs');
  });

  it('draws the plan’s places after the wait with the profile out, and a late trainee answer adds Programs and Food once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const self = fakeClientSelf(null, 'loading');
      const { fixture, hrefs } = await renderHeld(fakeClientAccess(TRAINING_ALONE), self);
      expect(hrefs()).toEqual(['/']);

      vi.advanceTimersByTime(DRAWN_TOGETHER_PATIENCE_MS - 1);
      fixture.detectChanges();
      expect(hrefs()).toEqual(['/']);
      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(hrefs()).toEqual(['/training/program', '/', '/progress/dashboard']);

      self.answer(TRAINEE_PROFILE);
      fixture.detectChanges();
      expect(hrefs()).toEqual([
        '/training/program',
        '/training/house-programs',
        '/',
        '/food',
        '/progress/dashboard',
      ]);
      // Once: the same answer again changes nothing.
      self.reading();
      fixture.detectChanges();
      self.answer(TRAINEE_PROFILE);
      fixture.detectChanges();
      expect(hrefs()).toHaveLength(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps Programs while a page reads the profile again, and changes once for an answer that differs', async () => {
    const self = fakeClientSelf(TRAINEE_PROFILE);
    const { fixture, place } = await render(fakeClientAccess(TRAINING_ALONE), 0, '/', { self });
    expect(place('/training/house-programs')).not.toBeNull();

    // A page's refresh: the store reads unknown for its voice, the profile is kept.
    self.reading();
    await settle(fixture);
    expect(place('/training/house-programs')).not.toBeNull();
    self.answer(TRAINEE_PROFILE);
    await settle(fixture);
    expect(place('/training/house-programs')).not.toBeNull();

    // Max booked: their coach's program is in Training, and Programs goes.
    self.answer(MAX_TRAINEE_PROFILE);
    await settle(fixture);
    expect(place('/training/house-programs')).toBeNull();
    expect(place('/training/program')).not.toBeNull();

    // A read that fails says nothing of who reads: no Programs place on a guess.
    self.answer(TRAINEE_PROFILE);
    await settle(fixture);
    expect(place('/training/house-programs')).not.toBeNull();
    self.answer(null);
    await settle(fixture);
    expect(place('/training/house-programs')).toBeNull();
  });

  it('reads the profile once on its first draw, the kept answer or the read in flight, and again only in a new space', async () => {
    const access = fakeClientAccess(TRAINING_ALONE);
    const self = fakeClientSelf(TRAINEE_PROFILE);
    const { fixture } = await render(access, 0, '/', { self });
    expect(self.read).toHaveBeenCalledTimes(1);
    expect(self.refresh).not.toHaveBeenCalled();

    // The plan read again changes nothing.
    access.status.set('loading');
    await settle(fixture);
    access.set(TRAINING_ALONE);
    await settle(fixture);
    expect(self.read).toHaveBeenCalledTimes(1);

    // A change of space: the plan starts over, and the new space's profile is read.
    access.status.set('idle');
    await settle(fixture);
    access.set(TRAINING_ALONE);
    await settle(fixture);
    expect(self.read).toHaveBeenCalledTimes(2);
    expect(self.refresh).not.toHaveBeenCalled();
  });

  it('drawn before the first navigation has ended, reads the profile only once it has, so the page arriving asks first', async () => {
    const self = fakeClientSelf(TRAINEE_PROFILE);
    const { fixture, hrefs } = await renderHeld(fakeClientAccess(TRAINING_ALONE), self);
    expect(self.read).not.toHaveBeenCalled();

    await TestBed.inject(Router).navigateByUrl('/me');
    await settle(fixture);
    expect(self.read).toHaveBeenCalledTimes(1);
    expect(hrefs()).toContain('/training/house-programs');

    await TestBed.inject(Router).navigateByUrl('/progress/dashboard');
    await settle(fixture);
    expect(self.read).toHaveBeenCalledTimes(1);
    expect(self.refresh).not.toHaveBeenCalled();
  });

  it('keeps nothing on the device: not the place, not who reads', async () => {
    localStorage.clear();
    sessionStorage.clear();
    await render(fakeClientAccess(TRAINING_ALONE), 0, '/training/house-programs', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

/** UI plan R7.1c, §5 M0 "The coach's place". */
/** The trainee fix plan's CX17b1, UI plan §5 M0 "The places": Food for every trainee of TB Gym's own space. */
describe('the Food place', () => {
  afterEach(() => TestBed.resetTestingModule());

  /** What a trainee on Free or Pro has in their plan: Training alone. */
  const TRAINING_ALONE = { Nutrition: 'NoEntitlement', Messaging: 'NoEntitlement' } as const;
  const hrefsOf = (links: HTMLAnchorElement[]) => links.map((link) => link.getAttribute('href'));

  it('gives Max’s trainee Training and Food before the plate, then Progress and Messages, and no Nutrition', async () => {
    const { host, places } = await render(fakeClientAccess(), 0, '/', {
      self: fakeClientSelf(MAX_TRAINEE_PROFILE),
    });
    expect(
      [...host.querySelectorAll('nav ul')].map((list) =>
        hrefsOf([...list.querySelectorAll<HTMLAnchorElement>('a')]),
      ),
    ).toEqual([
      ['/training/program', '/food'],
      ['/progress/dashboard', '/messages'],
    ]);
    expect(hrefsOf(places())).not.toContain('/nutrition/today');
    expect(host.classList).not.toContain('plate-flat');
  });

  it('is named “Food” and drawn with Nutrition’s drawing, a fork beside a plate', async () => {
    const { place } = await render(fakeClientAccess(TRAINING_ALONE), 0, '/', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    const food = place('/food')!;
    expect(food.getAttribute('aria-label')).toBeNull();
    expect(food.textContent?.trim()).toBe('Food');
    const drawing = food.querySelector('svg.drawing')!;
    expect(drawing.getAttribute('aria-hidden')).toBe('true');
    expect(drawing.querySelectorAll('circle')).toHaveLength(4);
    expect(drawing.querySelector('circle.acc-line')).not.toBeNull();
  });

  it('is not a feature: the plan never hides it, and Nutrition never shows beside it', async () => {
    for (const reasons of [
      TRAINING_ALONE,
      { Nutrition: 'Paused' },
      { Nutrition: 'Expired', Messaging: 'Expired' },
      {},
    ] as const) {
      for (const profile of [TRAINEE_PROFILE, MAX_TRAINEE_PROFILE]) {
        const { place } = await render(fakeClientAccess(reasons), 0, '/', {
          self: fakeClientSelf(profile),
        });
        expect(place('/food')).not.toBeNull();
        expect(place('/nutrition/today')).toBeNull();
        TestBed.resetTestingModule();
      }
    }
  });

  it('is never a coach’s client’s, nor a profile not known: they keep Nutrition by the plan', async () => {
    for (const self of [fakeClientSelf(), fakeClientSelf(null, 'failed')]) {
      const { places } = await render(fakeClientAccess(), 0, '/', { self });
      expect(hrefsOf(places())).toEqual([
        '/training/program',
        '/nutrition/today',
        '/progress/dashboard',
        '/messages',
      ]);
      TestBed.resetTestingModule();
    }
  });

  it('lights Food on its page, and on Meals for a Max trainee; a coach’s client’s Nutrition keeps Meals', async () => {
    const page = await render(fakeClientAccess(TRAINING_ALONE), 0, '/food', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    expect(page.place('/food')?.getAttribute('aria-current')).toBe('page');
    TestBed.resetTestingModule();

    const meals = await render(fakeClientAccess(), 0, '/nutrition/today', {
      self: fakeClientSelf(MAX_TRAINEE_PROFILE),
    });
    expect(meals.place('/food')?.getAttribute('aria-current')).toBe('true');
    expect(meals.place('/food')?.classList.contains('selected')).toBe(true);
    TestBed.resetTestingModule();

    const client = await render(fakeClientAccess(), 0, '/nutrition/today', {
      self: fakeClientSelf(),
    });
    expect(client.place('/food')).toBeNull();
    expect(client.place('/nutrition/today')?.getAttribute('aria-current')).toBe('page');
    TestBed.resetTestingModule();

    const help = await render(fakeClientAccess(TRAINING_ALONE), 0, '/get-help', {
      self: fakeClientSelf(TRAINEE_PROFILE),
    });
    expect(help.tabs().every((link) => link.getAttribute('aria-current') === null)).toBe(true);
  });

  it('changes once when a late answer says the reader is a trainee: Nutrition goes, Food comes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const self = fakeClientSelf(null, 'loading');
      const access = fakeClientAccess({ Messaging: 'NoEntitlement' });
      await TestBed.configureTestingModule({
        imports: [ClientTabs],
        providers: [
          provideRouter([{ path: '**', children: [] }]),
          { provide: ClientAccessStore, useValue: access },
          { provide: MessageUnreadStore, useValue: fakeUnread() },
          { provide: ClientSelfStore, useValue: self },
          { provide: ClientCoachStore, useValue: fakeClientCoach() },
          { provide: ClientDayStore, useValue: fakeClientDay() },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(ClientTabs);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      const hrefs = () => hrefsOf([...host.querySelectorAll<HTMLAnchorElement>('nav a.tab')]);
      vi.advanceTimersByTime(DRAWN_TOGETHER_PATIENCE_MS);
      fixture.detectChanges();
      expect(hrefs()).toEqual(['/training/program', '/nutrition/today', '/progress/dashboard']);
      self.answer(MAX_TRAINEE_PROFILE);
      fixture.detectChanges();
      expect(hrefs()).toEqual(['/training/program', '/food', '/progress/dashboard']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the coach’s place', () => {
  afterEach(() => TestBed.resetTestingModule());

  const messagesPlace = (host: HTMLElement) =>
    host.querySelector<HTMLAnchorElement>('nav a[href="/messages"]')!;

  it('shows the coach’s initials over their first name, named for a screen reader in full', async () => {
    const { host } = await render(fakeClientAccess(), 2, '/', {
      coach: fakeClientCoach('Lea Khoury', 'named'),
    });
    const place = messagesPlace(host);
    expect(place.querySelector('.disc')?.textContent?.trim()).toBe('LK');
    expect(place.querySelector('.disc')?.getAttribute('aria-hidden')).toBe('true');
    expect(place.querySelector('.label.name')?.textContent?.trim()).toBe('Lea');
    expect(place.querySelector('.label.name')?.getAttribute('dir')).toBe('auto');
    expect(place.querySelector('svg.drawing')).toBeNull();
    expect(place.querySelector('.dot')).not.toBeNull();
    expect(place.getAttribute('aria-label')).toBe('Messages with Lea Khoury, 2 unread messages');
    expect(place.getAttribute('aria-label')).not.toMatch(/your coach/i);
    expect(place.getAttribute('href')).toBe('/messages');
  });

  it('keeps its shape while the coach is read, then becomes the coach in one change', async () => {
    const coach = fakeClientCoach(null, 'loading');
    const { fixture, host } = await render(fakeClientAccess(), 0, '/', { coach });
    const place = messagesPlace(host);
    expect(place.querySelector('.disc.wait')).not.toBeNull();
    expect(place.querySelector('.line')).not.toBeNull();
    // Already the link to Messages, named so; only its picture waits.
    expect(place.textContent?.trim()).toBe('Messages');
    expect(place.getAttribute('aria-label')).toBeNull();

    coach.answer('Lea Khoury');
    await settle(fixture);
    expect(messagesPlace(host).querySelector('.disc')?.textContent?.trim()).toBe('LK');
    expect(messagesPlace(host).querySelector('.line')).toBeNull();
  });

  it('is plain Messages when there is no coach to name: a 404, a refusal or a failure', async () => {
    for (const status of ['none', 'failed'] as const) {
      const { host } = await render(fakeClientAccess(), 0, '/', {
        coach: fakeClientCoach(null, status),
      });
      const place = messagesPlace(host);
      expect(place.querySelector('svg.drawing')).not.toBeNull();
      expect(place.querySelector('.disc')).toBeNull();
      expect(place.querySelector('.label')?.textContent?.trim()).toBe('Messages');
      TestBed.resetTestingModule();
    }
  });

  it('draws Messages after the wait, and takes a late answer once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const coach = fakeClientCoach(null, 'loading');
      await TestBed.configureTestingModule({
        imports: [ClientTabs],
        providers: [
          provideRouter([{ path: '**', children: [] }]),
          { provide: ClientAccessStore, useValue: fakeClientAccess() },
          { provide: MessageUnreadStore, useValue: fakeUnread() },
          { provide: ClientSelfStore, useValue: fakeClientSelf() },
          { provide: ClientCoachStore, useValue: coach },
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(ClientTabs);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      expect(messagesPlace(host).querySelector('.disc.wait')).not.toBeNull();

      vi.advanceTimersByTime(DRAWN_TOGETHER_PATIENCE_MS);
      fixture.detectChanges();
      expect(messagesPlace(host).querySelector('svg.drawing')).not.toBeNull();

      coach.answer('Lea Khoury');
      fixture.detectChanges();
      expect(messagesPlace(host).querySelector('.disc')?.textContent?.trim()).toBe('LK');
    } finally {
      vi.useRealTimers();
    }
  });

  it('never asks for a trainee who trains on their own, nor while Messaging is closed', async () => {
    const trainee = await render(fakeClientAccess(), 0, '/', {
      self: fakeClientSelf({ selfDirected: true, coachedByTheHouse: false }),
      coach: fakeClientCoach(null, 'idle'),
    });
    expect(trainee.coach.read).not.toHaveBeenCalled();
    expect(messagesPlace(trainee.host).querySelector('svg.drawing')).not.toBeNull();
    TestBed.resetTestingModule();

    const paused = await render(fakeClientAccess({ Messaging: 'Paused' }), 0, '/', {
      coach: fakeClientCoach('Lea Khoury', 'named'),
    });
    // The profile is read once, for the Programs place (CX16b); the coach never is.
    expect(paused.self.read).toHaveBeenCalledTimes(1);
    expect(paused.self.refresh).not.toHaveBeenCalled();
    expect(paused.coach.read).not.toHaveBeenCalled();
    // A paused plan keeps plain Messages, even with a coach to name.
    expect(messagesPlace(paused.host).querySelector('.disc')).toBeNull();
    TestBed.resetTestingModule();

    const max = await render(fakeClientAccess(), 0, '/', {
      self: fakeClientSelf({ selfDirected: true, coachedByTheHouse: true }),
      coach: fakeClientCoach('Joelle Haddad', 'named'),
    });
    expect(max.coach.read).toHaveBeenCalled();
    expect(messagesPlace(max.host).querySelector('.disc')?.textContent?.trim()).toBe('JH');
  });

  it('cuts a long first name, keeps an Arabic one in its own direction, and takes a one-word name whole', async () => {
    const long = await render(fakeClientAccess(), 0, '/', {
      coach: fakeClientCoach('Oluwafunmilayo Adeyemi', 'named'),
    });
    const name = messagesPlace(long.host).querySelector('.label.name')!;
    expect(name.textContent?.trim()).toBe('Oluwafunmilayo');
    expect(messagesPlace(long.host).getAttribute('aria-label')).toBe(
      'Messages with Oluwafunmilayo Adeyemi',
    );
    TestBed.resetTestingModule();

    const arabic = await render(fakeClientAccess(), 0, '/', {
      coach: fakeClientCoach('عبدالرحمن سليمان', 'named'),
    });
    expect(messagesPlace(arabic.host).querySelector('.label.name')?.textContent?.trim()).toBe(
      'عبدالرحمن',
    );
    TestBed.resetTestingModule();

    const one = await render(fakeClientAccess(), 0, '/', {
      coach: fakeClientCoach('Karim', 'named'),
    });
    expect(messagesPlace(one.host).querySelector('.disc')?.textContent?.trim()).toBe('K');
    expect(messagesPlace(one.host).querySelector('.label.name')?.textContent?.trim()).toBe('Karim');
  });
});

describe('the unread dot pops (motion plan W8, UI plan §5 M0)', () => {
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('is still when drawn with the dock', async () => {
    const { host } = await render(fakeClientAccess(), 1);
    expect(host.querySelector('.dot')?.classList.contains('tb-pill-tick')).toBe(false);
  });

  it('is still when it arrives with the count’s first answer', async () => {
    const messages = fakeUnread(0, false);
    const { fixture, host } = await render(fakeClientAccess(), messages);
    expect(host.querySelector('.dot')).toBeNull();

    messages.unread.set(2);
    messages.answered.set(true);
    await settle(fixture);
    expect(host.querySelector('.dot')?.classList.contains('tb-pill-tick')).toBe(false);
  });

  it('pops on a later change from none to some, and not on a change between two counts', async () => {
    const messages = fakeUnread(0, true);
    const { fixture, host } = await render(fakeClientAccess(), messages);

    messages.unread.set(2);
    await settle(fixture);
    expect(host.querySelector('.dot')?.classList.contains('tb-pill-tick')).toBe(true);

    messages.unread.set(3);
    await settle(fixture);
    expect(host.querySelector('.dot')?.classList.contains('tb-pill-tick')).toBe(false);
  });

  it('does not pop while the row is switched off', async () => {
    localStorage.setItem('tb-motion-off', 'W3, W8');
    const messages = fakeUnread(0, true);
    const { fixture, host } = await render(fakeClientAccess(), messages);

    messages.unread.set(1);
    await settle(fixture);
    expect(host.querySelector('.dot')).not.toBeNull();
    expect(host.querySelector('.dot')?.classList.contains('tb-pill-tick')).toBe(false);
  });
});

/** UI plan R7.2b: Today as the plate in the dock's middle (§5 M0, "The plate", "Its looks"). */
describe('the plate in the dock', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.documentElement.removeAttribute('dir');
  });

  const sideKeys = (sides: ReturnType<typeof dockSides>) =>
    sides.map((side) => side.map((tab) => tab.key));

  /** The dock drawn before any navigation has ended, as on a cold start. */
  async function renderUnrouted(day: ReturnType<typeof fakeClientDay>) {
    await TestBed.configureTestingModule({
      imports: [ClientTabs],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ClientAccessStore, useValue: fakeClientAccess() },
        { provide: MessageUnreadStore, useValue: fakeUnread() },
        { provide: ClientSelfStore, useValue: fakeClientSelf() },
        { provide: ClientCoachStore, useValue: fakeClientCoach() },
        { provide: ClientDayStore, useValue: day },
      ],
    }).compileComponents();
  }

  it('fits the build’s eleven rim words, the seven day words and SAHTEIN among them, so the plate is round (CX14c, CX18)', () => {
    expect(Object.keys(RIM_WORDS)).toEqual([
      'start',
      'today',
      'continue',
      'mon',
      'tue',
      'wed',
      'thu',
      'fri',
      'sat',
      'sun',
      'sahtein',
    ]);
    expect(RIM_WORDS_FIT).toBe(true);
  });

  it('names the next session’s weekday on a trainee’s day with nothing due, on Today and off it (CX14c)', async () => {
    const next = keptDay({
      kind: 'starter-rest',
      sessionId: 'starter-b',
      name: 'Day B',
      nextOn: '2026-09-24',
    });
    const today = await render(fakeClientAccess(), 0, '/', { day: fakeClientDay(next) });
    expect(today.plate()?.getAttribute('data-look')).toBe('next');
    expect(today.plate()?.getAttribute('aria-label')).toBe('Thursday: your next session');
    expect(today.plate()?.getAttribute('aria-current')).toBe('page');
    expect(today.host.querySelector('app-today-plate textPath')?.textContent).toBe('Thu');
    TestBed.resetTestingModule();

    const training = await render(fakeClientAccess(), 0, '/training/program', {
      day: fakeClientDay(next),
    });
    expect(training.plate()?.getAttribute('data-look')).toBe('next');
    expect(training.plate()?.getAttribute('href')).toBe('/');
    expect(training.plate()?.getAttribute('aria-current')).toBeNull();
  });

  it('splits the places either side of it: two and two, one and two, one and one, or one after it', () => {
    const four = CLIENT_TABS.filter(
      (tab) => tab.key !== 'today' && tab.key !== 'programs' && tab.key !== 'food',
    );
    expect(sideKeys(dockSides(four))).toEqual([
      ['training', 'nutrition'],
      ['progress', 'messages'],
    ]);
    expect(sideKeys(dockSides(four.slice(1)))).toEqual([['nutrition'], ['progress', 'messages']]);
    expect(sideKeys(dockSides(four.slice(2)))).toEqual([['progress'], ['messages']]);
    expect(sideKeys(dockSides(four.slice(3)))).toEqual([[], ['messages']]);
  });

  const SPLITS: { left: Record<string, string>; lists: string[][] }[] = [
    {
      left: {},
      lists: [
        ['/training/program', '/nutrition/today'],
        ['/progress/dashboard', '/messages'],
      ],
    },
    {
      left: { Nutrition: 'NoEntitlement' },
      lists: [['/training/program'], ['/progress/dashboard', '/messages']],
    },
    {
      left: { Nutrition: 'NoEntitlement', Messaging: 'NoEntitlement' },
      lists: [['/training/program'], ['/progress/dashboard']],
    },
    {
      left: { Training: 'NoEntitlement', Nutrition: 'NoEntitlement', Messaging: 'NoEntitlement' },
      lists: [['/progress/dashboard']],
    },
  ];
  for (const { left, lists } of SPLITS) {
    it(`draws ${lists.flat().length} places as a list before the plate and a list after it, and no empty list`, async () => {
      const { host } = await render(fakeClientAccess(left as never));
      const nav = host.querySelector('nav')!;
      const children = [...nav.children].map((child) => child.tagName.toLowerCase());
      expect(children).toEqual(
        lists.length === 1 ? ['app-today-plate', 'ul'] : ['ul', 'app-today-plate', 'ul'],
      );
      expect(
        [...nav.querySelectorAll('ul')].map((list) =>
          [...list.querySelectorAll('a')].map((link) => link.getAttribute('href')),
        ),
      ).toEqual(lists);
    });
  }

  it('keeps the same order right to left: the layout puts the first list on the right', async () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { host } = await render();
    expect([...host.querySelectorAll('nav a')].map((link) => link.getAttribute('href'))).toEqual([
      '/training/program',
      '/nutrition/today',
      '/',
      '/progress/dashboard',
      '/messages',
    ]);
  });

  it('takes its look from the day’s store: START opening the workout on Today, TODAY leading to Today elsewhere', async () => {
    const onToday = await render(fakeClientAccess(), 0, '/', { day: fakeClientDay(keptDay()) });
    const start = onToday.plate()!;
    expect(start.getAttribute('data-look')).toBe('start');
    expect(start.getAttribute('aria-label')).toBe('Start workout: Upper A');
    expect(start.getAttribute('href')).toBe('/training/today?sessionId=session-b');
    // It opens the workout: no place is marked.
    expect(onToday.host.querySelector('[aria-current]')).toBeNull();
    TestBed.resetTestingModule();

    const elsewhere = await render(fakeClientAccess(), 0, '/progress/dashboard', {
      day: fakeClientDay(keptDay()),
    });
    const today = elsewhere.plate()!;
    expect(today.getAttribute('data-look')).toBe('today');
    expect(today.getAttribute('aria-label')).toBe('Today: Upper A is due');
    expect(today.getAttribute('href')).toBe('/');
    expect(today.getAttribute('aria-current')).toBeNull();
  });

  it('is bare until the day is known, then draws the look the store keeps', async () => {
    const day = fakeClientDay();
    const { fixture, plate } = await render(fakeClientAccess(), 0, '/messages', { day });
    expect(plate()?.getAttribute('data-look')).toBe('bare');
    expect(plate()?.getAttribute('aria-label')).toBe('Today');

    day.know(keptDay({ kind: 'completed' }));
    await settle(fixture);
    expect(plate()?.getAttribute('data-look')).toBe('done');
    expect(plate()?.getAttribute('aria-label')).toBe('Today: workout done');

    day.know(null);
    await settle(fixture);
    expect(plate()?.getAttribute('data-look')).toBe('bare');
  });

  it('tells the store whether Today is the page, each time a navigation ends', async () => {
    const day = fakeClientDay();
    const { fixture } = await render(fakeClientAccess(), 0, '/progress/dashboard', { day });
    expect(day.visit).toHaveBeenLastCalledWith(false, false);

    await TestBed.inject(Router).navigateByUrl('/');
    await settle(fixture);
    expect(day.visit).toHaveBeenLastCalledWith(true, false);

    await TestBed.inject(Router).navigateByUrl('/nutrition/today');
    await settle(fixture);
    expect(day.visit).toHaveBeenLastCalledWith(false, false);
    expect(day.visit).toHaveBeenCalledTimes(3);
  });

  it('tells it nothing before the first navigation has ended, where the address still reads “/”', async () => {
    const day = fakeClientDay();
    await renderUnrouted(day);
    const fixture = TestBed.createComponent(ClientTabs);
    await settle(fixture);
    expect(day.visit).not.toHaveBeenCalled();
    // Nor does the plate mark Today as the page while the address is not known.
    const link = (fixture.nativeElement as HTMLElement).querySelector('a.plate');
    expect(link?.getAttribute('aria-current')).toBeNull();

    await TestBed.inject(Router).navigateByUrl('/training/program');
    await settle(fixture);
    expect(day.visit).toHaveBeenCalledExactlyOnceWith(false, false);
    expect(link?.getAttribute('aria-current')).toBeNull();
  });

  it('drawn while a navigation is under way, as after a sign-in, tells it nothing until that navigation ends', async () => {
    const day = fakeClientDay();
    let pass!: (value: boolean) => void;
    const held = new Promise<boolean>((resolve) => (pass = resolve));
    await TestBed.configureTestingModule({
      imports: [ClientTabs],
      providers: [
        provideRouter([
          { path: '', pathMatch: 'full', canActivate: [() => held], children: [] },
          { path: '**', children: [] },
        ]),
        { provide: ClientAccessStore, useValue: fakeClientAccess() },
        { provide: MessageUnreadStore, useValue: fakeUnread() },
        { provide: ClientSelfStore, useValue: fakeClientSelf() },
        { provide: ClientCoachStore, useValue: fakeClientCoach() },
        { provide: ClientDayStore, useValue: day },
      ],
    }).compileComponents();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/auth/sign-in');
    const toToday = router.navigateByUrl('/');
    await Promise.resolve();
    expect(router.currentNavigation()).not.toBeNull();
    const fixture = TestBed.createComponent(ClientTabs);
    fixture.detectChanges();
    // Not the sign-in page's address: nothing yet.
    expect(day.visit).not.toHaveBeenCalled();

    pass(true);
    await toToday;
    await settle(fixture);
    expect(day.visit).toHaveBeenCalledExactlyOnceWith(true, false);
  });

  it('tells it the dock is back after the workout player, once', async () => {
    const day = fakeClientDay();
    await renderUnrouted(day);
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/training/today?sessionId=session-b');
    await router.navigateByUrl('/training/program');
    const fixture = TestBed.createComponent(ClientTabs);
    await settle(fixture);
    expect(day.visit).toHaveBeenCalledExactlyOnceWith(false, true);

    await router.navigateByUrl('/progress/dashboard');
    await settle(fixture);
    expect(day.visit).toHaveBeenLastCalledWith(false, false);
  });

  it('is round with the build’s words: the dock is not switched to the flat plate', async () => {
    const { fixture, host } = await render();
    expect((fixture.nativeElement as HTMLElement).classList).not.toContain('plate-flat');
    expect(host.querySelector('app-today-plate')?.classList).not.toContain('flat-only');
  });

  it('keeps nothing on the device: not the plate’s look, the workout’s name or its counts', async () => {
    localStorage.clear();
    sessionStorage.clear();
    await render(fakeClientAccess(), 0, '/progress/dashboard', {
      day: fakeClientDay(keptDay({ kind: 'in-progress', setsLogged: 3 })),
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

/** UI plan R7.2c, §5 M0 "Motion": how the plate's look arrives after the workout player closes. */
describe('the plate after the player', () => {
  afterEach(() => TestBed.resetTestingModule());

  const DATE = '2026-09-20';
  const done = () => keptDay({ kind: 'completed' });

  /** The dock drawn as the player closes onto `url`, as the router leaves it. */
  async function renderAfterPlayer(day: ReturnType<typeof fakeClientDay>, url = '/') {
    await TestBed.configureTestingModule({
      imports: [ClientTabs],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ClientAccessStore, useValue: fakeClientAccess() },
        { provide: MessageUnreadStore, useValue: fakeUnread() },
        { provide: ClientSelfStore, useValue: fakeClientSelf() },
        { provide: ClientCoachStore, useValue: fakeClientCoach() },
        { provide: ClientDayStore, useValue: day },
      ],
    }).compileComponents();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/training/today?sessionId=session-b');
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(ClientTabs);
    await settle(fixture);
    return pieces(fixture);
  }

  function pieces(fixture: ComponentFixture<ClientTabs>) {
    const host = fixture.nativeElement as HTMLElement;
    const plate = () => host.querySelector<HTMLAnchorElement>('app-today-plate a.plate')!;
    const group = () => host.querySelector<SVGGElement>('app-today-plate g.turn')!;
    /** The move the picture plays as it arrives: its m- class, or still. */
    const move = () =>
      [...group().classList].find((name) => name.startsWith('m-'))?.slice(2) ?? 'still';
    const know = async (next: KeptDay | null) => {
      dayStore(fixture).know(next);
      await settle(fixture);
    };
    return { fixture, host, plate, group, move, know };
  }

  const dayStore = (fixture: ComponentFixture<ClientTabs>) =>
    fixture.debugElement.injector.get(ClientDayStore) as unknown as ReturnType<
      typeof fakeClientDay
    >;

  it('is bare until the day’s next answer, even with a day kept, then draws it', async () => {
    const day = fakeClientDay(keptDay({ kind: 'in-progress', setsLogged: 3 }));
    const { plate, know } = await renderAfterPlayer(day);
    expect(plate().getAttribute('data-look')).toBe('bare');

    await know(keptDay({ kind: 'in-progress', setsLogged: 4 }));
    expect(plate().getAttribute('data-look')).toBe('continue');
  });

  it('turns the tick once on Today, in the frame the card hands the day over, when the player said this workout finished', async () => {
    const day = fakeClientDay();
    day.finished(DATE);
    const { group, move, know, plate } = await renderAfterPlayer(day, '/');
    expect(move()).toBe('still');

    await know(done());
    expect(plate().getAttribute('data-look')).toBe('done');
    expect(move()).toBe('finish');
    expect(group().querySelector('.p-tick')).not.toBeNull();
    expect(day.takeFinished).toHaveBeenCalledExactlyOnceWith(DATE);

    // The same look again (a quiet read) draws nothing afresh: the turn played once.
    const drawn = group();
    await know(keptDay({ kind: 'rest-day', sessionId: null, name: null, markedDone: true }));
    expect(group()).toBe(drawn);
    expect(day.takeFinished).toHaveBeenCalledTimes(1);
  });

  it('turns it off Today when the store’s read lands, and for a workout of one’s own the card started', async () => {
    const day = fakeClientDay();
    day.finished(DATE);
    const elsewhere = await renderAfterPlayer(day, '/training/program');
    await elsewhere.know(done());
    expect(elsewhere.move()).toBe('finish');
    TestBed.resetTestingModule();

    // A trainee's start card, marked done by the workout of one's own the player just finished.
    const trainee = fakeClientDay();
    trainee.finished(DATE);
    const own = await renderAfterPlayer(trainee, '/');
    await own.know(
      keptDay({ kind: 'nothing-assigned', sessionId: null, name: null, markedDone: true }),
    );
    expect(own.plate().getAttribute('data-look')).toBe('done');
    expect(own.move()).toBe('finish');
  });

  it('never turns after the first of two sessions: START takes the word, and the last one’s tick fades in', async () => {
    const day = fakeClientDay();
    day.finished(DATE);
    const { plate, move, know } = await renderAfterPlayer(day, '/');

    await know(keptDay({ sessionId: 'session-c', name: 'Lower B' }));
    expect(plate().getAttribute('data-look')).toBe('start');
    expect(move()).toBe('still');
    expect(day.takeFinished).toHaveBeenCalledExactlyOnceWith(DATE);

    await know(done());
    expect(move()).toBe('fade');
  });

  it('draws a day found finished still: with no word from the player, and on a dock not drawn after it', async () => {
    const after = await renderAfterPlayer(fakeClientDay(), '/');
    await after.know(done());
    expect(after.move()).toBe('still');
    TestBed.resetTestingModule();

    // A reload, or the first draw: the dock never moves a look that arrives, whatever the store holds.
    const day = fakeClientDay();
    day.finished(DATE);
    const { fixture } = await render(fakeClientAccess(), 0, '/', { day });
    const fresh = pieces(fixture);
    await fresh.know(done());
    expect(fresh.move()).toBe('still');
    expect(day.takeFinished).not.toHaveBeenCalled();
  });

  it('closes the week’s ring once after the player when that workout finished the week, still otherwise (CX14c)', async () => {
    const week = () => keptDay({ kind: 'starter-done', sets: 0, weekDoneToday: true });
    const day = fakeClientDay();
    day.finished(DATE);
    const after = await renderAfterPlayer(day, '/');
    await after.know(week());
    expect(after.plate().getAttribute('data-look')).toBe('week');
    expect(after.move()).toBe('close');
    expect(after.group().classList).not.toContain('m-finish');
    expect(day.takeFinished).toHaveBeenCalledExactlyOnceWith(DATE);
    TestBed.resetTestingModule();

    // Off Today too, when the store's read lands.
    const training = fakeClientDay();
    training.finished(DATE);
    const elsewhere = await renderAfterPlayer(training, '/training/program');
    await elsewhere.know(week());
    expect(elsewhere.move()).toBe('close');
    TestBed.resetTestingModule();

    // No word from the player (Today opened later), or a reload: the ring is simply there.
    const quiet = await renderAfterPlayer(fakeClientDay(), '/');
    await quiet.know(week());
    expect(quiet.move()).toBe('still');
    TestBed.resetTestingModule();

    const reloaded = fakeClientDay();
    reloaded.finished(DATE);
    const { fixture } = await render(fakeClientAccess(), 0, '/', { day: reloaded });
    const fresh = pieces(fixture);
    await fresh.know(week());
    expect(fresh.plate().getAttribute('data-look')).toBe('week');
    expect(fresh.move()).toBe('still');
  });

  it('grows CONTINUE’s arc from the count the plate last drew of the same workout, in that frame only', async () => {
    const day = fakeClientDay();
    day.drew({ localDate: DATE, sessionId: 'session-b', logged: 3 });
    const { group, move, know } = await renderAfterPlayer(day, '/');

    await know(keptDay({ kind: 'in-progress', setsLogged: 5 }));
    expect(move()).toBe('sweep');
    const arc = group().querySelector<SVGCircleElement>('.p-arc')!;
    // From 3 of 14 to 5 of 14: the dash starts two sets' length short.
    expect(arc.style.getPropertyValue('--tb-plate-sweep-from')).toBe(
      `${Math.round(((254.47 * 2) / 14) * 100) / 100}px`,
    );
    // The count it now draws is kept for the next time.
    expect(day.lastDrawn()).toEqual({ localDate: DATE, sessionId: 'session-b', logged: 5 });

    // A later set logged while the dock is on screen fades the new picture in, no sweep.
    await know(keptDay({ kind: 'in-progress', setsLogged: 6 }));
    expect(move()).toBe('fade');
  });

  it('draws the arc still for another workout, another date, or a count no higher than the last', async () => {
    for (const drawn of [
      { localDate: DATE, sessionId: 'session-a', logged: 1 },
      { localDate: '2026-09-19', sessionId: 'session-b', logged: 1 },
      { localDate: DATE, sessionId: 'session-b', logged: 5 },
    ]) {
      const day = fakeClientDay();
      day.drew(drawn);
      const { move, know } = await renderAfterPlayer(day, '/');
      await know(keptDay({ kind: 'in-progress', setsLogged: 5 }));
      expect(move()).toBe('still');
      TestBed.resetTestingModule();
    }
  });

  it('keeps the count it draws in the store: START’s none, CONTINUE’s and TODAY’s arc, nothing for the quiet plate', async () => {
    const day = fakeClientDay(keptDay());
    const { fixture } = await render(fakeClientAccess(), 0, '/', { day });
    const { know } = pieces(fixture);
    expect(day.drew).toHaveBeenLastCalledWith({
      localDate: DATE,
      sessionId: 'session-b',
      logged: 0,
    });

    await know(keptDay({ kind: 'in-progress', setsLogged: 4 }));
    expect(day.drew).toHaveBeenLastCalledWith({
      localDate: DATE,
      sessionId: 'session-b',
      logged: 4,
    });

    const calls = day.drew.mock.calls.length;
    await know(keptDay({ kind: 'rest-day', sessionId: null, name: null }));
    expect(day.drew).toHaveBeenCalledTimes(calls);
  });
});

/** UI plan R7.3, §5 M0 "The rest on the plate": the dock's own tick from the store's end time, and its line. */
describe('the plate during a rest', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  /** A rest of `total` seconds ending `endsIn` seconds from now, as the rest's clock tells the store. */
  const restOf = (total: number, endsIn = total): PlateRest => ({
    endsAt: Date.now() + endsIn * 1000,
    total,
    sessionId: 'session-b',
    name: 'Upper A',
    exercise: 'exercise-performance-2',
    own: false,
  });
  const begun = () => fakeClientDay(keptDay({ kind: 'in-progress', setsLogged: 2 }));

  /** The dock on `url` with a workout begun; timers are faked once it is drawn. */
  async function dockOn(url: string) {
    const day = begun();
    const dock = await render(fakeClientAccess(), 0, url, { day });
    vi.useFakeTimers();
    const pass = (milliseconds: number) => {
      vi.advanceTimersByTime(milliseconds);
      dock.fixture.detectChanges();
    };
    const time = () => dock.host.querySelector('.p-time')?.textContent?.trim() ?? null;
    const said = () => dock.host.querySelector('[data-rest-said]')?.textContent?.trim() ?? null;
    return { ...dock, day, pass, time, said };
  }

  for (const url of ['/training/program', '/nutrition/today', '/progress/dashboard', '/messages']) {
    it(`counts the time left on ${url} and opens the player where it was left, its name never changing`, async () => {
      const { fixture, plate, day, pass, time } = await dockOn(url);
      day.rest.set(restOf(90, 65));
      fixture.detectChanges();

      expect(plate()?.getAttribute('data-look')).toBe('resting');
      expect(time()).toBe('1:05');
      expect(plate()?.getAttribute('href')).toBe(
        '/training/today?sessionId=session-b&exercise=exercise-performance-2',
      );
      expect(plate()?.getAttribute('aria-current')).toBeNull();
      const names = new Set([plate()?.getAttribute('aria-label')]);
      for (let second = 0; second < 30; second++) {
        pass(1_000);
        names.add(plate()?.getAttribute('aria-label'));
      }
      // The dock ticks just past each second's edge.
      pass(100);
      expect(time()).toBe('0:35');
      expect([...names]).toEqual(['Continue workout: Upper A, resting']);

      pass(35_000);
      // At zero the begun workout's look is back: away from Today it leads to Today.
      expect(plate()?.getAttribute('data-look')).toBe('today');
      expect(plate()?.getAttribute('aria-label')).toBe('Today: Upper A, in progress');
      expect(plate()?.getAttribute('href')).toBe('/');
      expect(time()).toBeNull();
    });
  }

  it('counts on Today too, then shows CONTINUE again', async () => {
    const { fixture, plate, day, pass, time } = await dockOn('/');
    day.rest.set(restOf(30, 3));
    fixture.detectChanges();
    expect(time()).toBe('0:03');
    pass(3_100);
    expect(plate()?.getAttribute('data-look')).toBe('continue');
    expect(plate()?.getAttribute('href')).toBe('/training/today?sessionId=session-b');
  });

  it('says "Rest is over" once, from a line in the page before the end, and takes it away after six seconds', async () => {
    const { fixture, day, pass, said } = await dockOn('/training/program');
    expect(said()).toBe('');
    day.rest.set(restOf(20, 2));
    fixture.detectChanges();
    expect(said()).toBe('');

    pass(2_100);
    expect(said()).toBe('Rest is over.');
    // The clock keeps the rest in the store through its six seconds, then lets it go.
    pass(3_000);
    day.rest.set(null);
    fixture.detectChanges();
    expect(said()).toBe('Rest is over.');
    pass(3_000);
    expect(said()).toBe('');
  });

  it('says nothing for a rest stopped before its end: a space switch, a sign-out or an ended session', async () => {
    const { fixture, plate, day, pass, said } = await dockOn('/progress/dashboard');
    day.rest.set(restOf(20, 5));
    fixture.detectChanges();
    pass(2_000);

    day.rest.set(null);
    fixture.detectChanges();
    expect(plate()?.getAttribute('data-look')).toBe('today');
    pass(10_000);
    expect(said()).toBe('');
  });

  /** "Rest is over" is said once: the card said it in the player, and the client left inside the six seconds. */
  it('says nothing for a rest that ran out before this dock was drawn, and shows the begun look', async () => {
    const { fixture, plate, day, pass, said } = await dockOn('/training/program');
    day.rest.set(restOf(20, -2));
    fixture.detectChanges();
    expect(plate()?.getAttribute('data-look')).toBe('today');
    pass(4_000);
    expect(said()).toBe('');
  });

  // The trainee fix plan's CX12: a workout of one's own rests too.
  it('counts down a workout of one’s own, named as its CONTINUE is, and opens the player on its exercise', async () => {
    const day = fakeClientDay(
      keptDay({ kind: 'own-in-progress', sessionId: 'own-1', name: 'Workout', setsLogged: 1 }),
    );
    const { fixture, plate } = await render(fakeClientAccess(), 0, '/training/program', { day });
    vi.useFakeTimers();
    day.rest.set({ ...restOf(90, 90), sessionId: 'own-1', name: 'Workout', own: true });
    fixture.detectChanges();

    expect(plate()?.getAttribute('data-look')).toBe('resting');
    expect(plate()?.querySelector('.p-time')?.textContent?.trim()).toBe('1:30');
    expect(plate()?.getAttribute('aria-label')).toBe('Continue your workout, resting');
    expect(plate()?.getAttribute('href')).toBe(
      '/training/today?sessionId=own-1&exercise=exercise-performance-2',
    );
    vi.advanceTimersByTime(30_100);
    fixture.detectChanges();
    expect(plate()?.querySelector('.p-time')?.textContent?.trim()).toBe('1:00');
  });

  it('is right at once when the app is shown again, though the page’s timers slept', async () => {
    const { fixture, day, time } = await dockOn('/messages');
    day.rest.set(restOf(90, 60));
    fixture.detectChanges();
    expect(time()).toBe('1:00');

    vi.setSystemTime(Date.now() + 40_000);
    vi.spyOn(Document.prototype, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(time()).toBe('0:20');
  });
});

/**
 * The trainee fix plan's CX18 (the owner's Q4 (a)): the dinner face for a reader whose dock holds Food, and its turn once
 * an app load and day (the lead's call L139).
 */
describe('the dinner face', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem('tb-motion-off');
    document.documentElement.removeAttribute('data-tb-motion');
    vi.unstubAllGlobals();
  });

  /** What a trainee on Free or Pro has in their plan: Training alone. */
  const TRAINING_ALONE = { Nutrition: 'NoEntitlement', Messaging: 'NoEntitlement' } as const;
  /** A trainee's rest day after a workout on an earlier day of this house week. */
  const rest = (overrides: Partial<KeptDay> = {}) =>
    keptDay({
      kind: 'starter-rest',
      sessionId: null,
      name: null,
      trainedBefore: true,
      ...overrides,
    });

  /** A trainee's dock (Training, Programs · plate · Food, Progress) on `url`, its plate's pieces. */
  async function trainee(
    day: ReturnType<typeof fakeClientDay>,
    url = '/',
    self = fakeClientSelf(TRAINEE_PROFILE),
  ) {
    const dock = await render(fakeClientAccess(TRAINING_ALONE), 0, url, { self, day });
    const group = () => dock.host.querySelector<SVGGElement>('app-today-plate g.turn')!;
    const move = () =>
      [...group().classList].find((name) => name.startsWith('m-'))?.slice(2) ?? 'still';
    const leaving = () => dock.host.querySelector('app-today-plate .round.leaving');
    const know = async (next: KeptDay | null) => {
      day.know(next);
      await settle(dock.fixture);
    };
    return { ...dock, group, move, leaving, know };
  }

  it('passes Food’s place to the plate: SAHTEIN on Today opens Food, TODAY elsewhere leads to Today', async () => {
    const today = await trainee(fakeClientDay(rest()));
    expect(today.place('/food')).not.toBeNull();
    expect(today.plate()?.getAttribute('data-look')).toBe('dinner');
    expect(today.plate()?.getAttribute('aria-label')).toBe('Sahtein: open Food');
    expect(today.plate()?.getAttribute('href')).toBe('/food');
    expect(today.plate()?.getAttribute('aria-current')).toBeNull();
    expect(today.host.querySelector('app-today-plate textPath')?.textContent).toBe('Sahtein');

    await TestBed.inject(Router).navigateByUrl('/training/program');
    await settle(today.fixture);
    expect(today.plate()?.getAttribute('aria-label')).toBe('Today: rest day');
    expect(today.plate()?.getAttribute('href')).toBe('/');
    expect(today.plate()?.getAttribute('aria-current')).toBeNull();
    expect(today.host.querySelector('app-today-plate textPath')?.textContent).toBe('Today');
    // A move between pages swaps the two words by the fade, never a turn.
    expect(today.move()).toBe('fade');
    expect(today.leaving()).toBeNull();
    TestBed.resetTestingModule();

    // Max's trainee has Food too.
    const max = await trainee(fakeClientDay(rest()), '/', fakeClientSelf(MAX_TRAINEE_PROFILE));
    expect(max.plate()?.getAttribute('data-look')).toBe('dinner');
  });

  it('never shows to a coach’s client, whose dock holds Nutrition, nor where the profile could not be read', async () => {
    const client = await trainee(fakeClientDay(rest()), '/', fakeClientSelf());
    expect(client.place('/food')).toBeNull();
    expect(client.plate()?.getAttribute('data-look')).toBe('quiet');
    TestBed.resetTestingModule();

    const failed = await trainee(fakeClientDay(rest()), '/', fakeClientSelf(null, 'failed'));
    expect(failed.plate()?.getAttribute('data-look')).toBe('quiet');
  });

  it('holds a face’s day bare until the places are drawn, then turns over the bare plate once', async () => {
    // The profile still out: the places wait for it (CX16b).
    const self = fakeClientSelf(null, 'loading');
    const day = fakeClientDay(rest());
    const dock = await trainee(day, '/', self);
    expect(dock.plate()?.getAttribute('data-look')).toBe('bare');
    expect(day.firstFace).not.toHaveBeenCalled();

    self.answer(TRAINEE_PROFILE);
    await settle(dock.fixture);
    expect(dock.plate()?.getAttribute('data-look')).toBe('dinner');
    expect(dock.move()).toBe('over');
    expect(dock.leaving()?.querySelector('circle.p-bare')).not.toBeNull();
    expect(day.firstFace).toHaveBeenCalledExactlyOnceWith('2026-09-20');
    // Nothing of it is kept on the device.
    expect(localStorage.length).toBe(0);
  });

  it('turns over once an app load and day: a dock drawn again later that day shows the face still', async () => {
    const day = fakeClientDay();
    const first = await trainee(day);
    await first.know(rest());
    expect(first.move()).toBe('over');
    // The quiet read answers the same day again: nothing turns.
    await first.know(rest());
    expect(first.move()).toBe('over');
    first.group().dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(first.fixture);
    expect(first.move()).toBe('still');
    await first.know(rest());
    expect(first.move()).toBe('still');
    TestBed.resetTestingModule();

    // The dock drawn again in the same app load (after the player, say): the store remembers the day.
    const again = await trainee(day);
    expect(again.plate()?.getAttribute('data-look')).toBe('dinner');
    expect(again.move()).toBe('still');
    await again.know(null);
    await again.know(rest());
    expect(again.move()).toBe('still');
    expect(again.leaving()).toBeNull();
  });

  it('turns over a look shown before when the day changes with the app open, and back when a look replaces the face', async () => {
    const day = fakeClientDay();
    const dock = await trainee(day);
    // Yesterday's tick, then this morning's rest day after it.
    await dock.know(rest({ localDate: '2026-09-19', kind: 'starter-done' }));
    expect(dock.plate()?.getAttribute('data-look')).toBe('done');
    await dock.know(rest({ localDate: '2026-09-20' }));
    expect(dock.move()).toBe('over');
    expect(dock.leaving()?.querySelector('circle.p-done')).not.toBeNull();
    // The next morning, a session due: START, the face on the front as it turns back.
    await dock.know(keptDay({ localDate: '2026-09-21', trainedBefore: true }));
    expect(dock.plate()?.getAttribute('data-look')).toBe('start');
    expect(dock.move()).toBe('back');
    expect(dock.leaving()?.querySelector('circle.p-face')).not.toBeNull();
  });

  it('turns a new day’s face over again when the face stays from one day to the next', async () => {
    const day = fakeClientDay();
    const dock = await trainee(day);
    await dock.know(rest());
    expect(dock.move()).toBe('over');
    await dock.know(rest({ localDate: '2026-09-21' }));
    expect(dock.move()).toBe('over');
    expect(day.firstFace).toHaveBeenLastCalledWith('2026-09-21');
  });

  it('keeps the face while a write in the space has the day read again, and turns back to the look that replaces it', async () => {
    const day = fakeClientDay();
    const dock = await trainee(day, '/training/program');
    await dock.know(rest());
    dock.group().dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(dock.fixture);
    // A program started on Programs: the store forgets the day and reads it again.
    day.reading();
    await settle(dock.fixture);
    expect(dock.plate()?.getAttribute('data-look')).toBe('dinner');
    expect(dock.plate()?.getAttribute('aria-label')).toBe('Today: rest day');
    expect(dock.move()).toBe('still');
    // Its session due today: TODAY, the face on the front as it turns back.
    await dock.know(keptDay({ trainedBefore: true }));
    expect(dock.plate()?.getAttribute('data-look')).toBe('today');
    expect(dock.move()).toBe('back');
    expect(dock.leaving()?.querySelector('circle.p-face')).not.toBeNull();
  });

  it('lets the face go to the bare plate when the read after a write fails, or the space changes', async () => {
    const day = fakeClientDay();
    const dock = await trainee(day);
    await dock.know(rest());
    day.reading();
    await settle(dock.fixture);
    expect(dock.plate()?.getAttribute('data-look')).toBe('dinner');
    await dock.know(null);
    expect(dock.plate()?.getAttribute('data-look')).toBe('bare');
    expect(dock.move()).toBe('fade');
    TestBed.resetTestingModule();

    const other = fakeClientDay();
    const moved = await trainee(other);
    await moved.know(rest());
    other.cleared();
    await settle(moved.fixture);
    expect(moved.plate()?.getAttribute('data-look')).toBe('bare');
  });

  it('fades the face to the bare plate when the day cannot be read, never turning to it', async () => {
    const day = fakeClientDay();
    const dock = await trainee(day);
    await dock.know(rest());
    dock.group().dispatchEvent(new Event('animationend', { bubbles: true }));
    await settle(dock.fixture);
    // The day cannot be read: the bare plate fades in, as any change does.
    await dock.know(null);
    expect(dock.plate()?.getAttribute('data-look')).toBe('bare');
    expect(dock.move()).toBe('fade');
    expect(dock.leaving()).toBeNull();
  });

  it('draws the turn’s front with reduced motion, where the stylesheet makes it a cross-fade', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('reduce'),
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const dock = await trainee(fakeClientDay());
    await dock.know(rest());
    expect(dock.move()).toBe('over');
    expect(dock.leaving()).not.toBeNull();
  });

  it('draws no front where nothing moves: tb-motion-off naming R7.2, or the app’s motion off', async () => {
    localStorage.setItem('tb-motion-off', 'R7.2');
    const off = await trainee(fakeClientDay());
    await off.know(rest());
    expect(off.plate()?.classList).not.toContain('moves');
    expect(off.plate()?.getAttribute('data-look')).toBe('dinner');
    expect(off.leaving()).toBeNull();
    TestBed.resetTestingModule();
    localStorage.removeItem('tb-motion-off');

    document.documentElement.setAttribute('data-tb-motion', 'off');
    const still = await trainee(fakeClientDay());
    await still.know(rest());
    expect(still.leaving()).toBeNull();
  });
});
