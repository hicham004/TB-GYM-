import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../core/access/client-access.store';
import { ClientDayStore, type KeptDay, type PlateRest } from '../core/client-day/client-day.store';
import { ClientCoachStore } from '../core/client-self/client-coach.store';
import { ClientSelfStore } from '../core/client-self/client-self.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import {
  fakeClientCoach,
  fakeClientDay,
  fakeClientSelf,
  keptDay,
} from '../../testing/client-dock-fakes';
import { settle } from '../../testing/dom';
import { fakeClientAccess } from '../../testing/today-fixtures';
import { CLIENT_TABS, clientTabState } from './client-navigation';
import { ClientTabs, dockSides } from './client-tabs';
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
  return { fixture, host, tabs, places, plate, access, messages, self, coach, day };
}

describe('ClientTabs', () => {
  afterEach(() => TestBed.resetTestingModule());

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
    expect(bodyweight.tabs()[3].getAttribute('aria-current')).toBe('true');
    expect(bodyweight.tabs()[0].getAttribute('aria-current')).toBeNull();
  });

  // UI plan R7.1b: the number leaves the screen and stays in the words a screen reader hears.
  it('marks unread messages with a dot, and counts them in words', async () => {
    const one = await render(fakeClientAccess(), 1);
    const messages = one.tabs()[4];
    const dot = messages.querySelector('.dot');
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
    expect(dot?.textContent?.trim()).toBe('');
    expect(messages.querySelector('.count')).toBeNull();
    expect(messages.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
      /Messages\s?, 1 unread message$/,
    );
    TestBed.resetTestingModule();

    const many = await render(fakeClientAccess(), 120);
    expect(many.tabs()[4].querySelector('.dot')).not.toBeNull();
    expect(many.tabs()[4].textContent).toContain('120 unread messages');
  });

  it('has no dot when nothing is unread', async () => {
    const { tabs } = await render();
    expect(tabs()[4].querySelector('.dot')).toBeNull();
    expect(tabs()[4].textContent).not.toContain('unread');
  });

  it('draws each place as a picture of its own, hidden from screen readers, over its label', async () => {
    const { places } = await render();
    expect(places()).toHaveLength(4);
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
    expect(places()[0].querySelector('.acc-fill')).not.toBeNull();
    expect(places()[0].innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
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
  const [today, training, , progress] = CLIENT_TABS;

  it('selects a tab as the page on its own link, ignoring the query', () => {
    expect(clientTabState('/', today)).toBe('page');
    expect(clientTabState('/training/program?week=2', training)).toBe('page');
  });

  it('selects a section for another page of it, and nothing elsewhere', () => {
    expect(clientTabState('/progress', progress)).toBe('section');
    expect(clientTabState('/training/today?sessionId=a', training)).toBe('section');
    // A past workout's page lights Training (trainee fix plan T9c).
    expect(clientTabState('/training/workouts/w-1', training)).toBe('section');
    expect(clientTabState('/me', today)).toBeNull();
    expect(clientTabState('/checkins/me', today)).toBeNull();
  });
});

/** UI plan R7.1c, §5 M0 "The coach's place". */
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
    expect(paused.self.read).not.toHaveBeenCalled();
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

  it('splits the places either side of it: two and two, one and two, one and one, or one after it', () => {
    const four = CLIENT_TABS.filter((tab) => tab.key !== 'today');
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
