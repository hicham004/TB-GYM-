import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore } from '../core/access/client-access.store';
import { ClientCoachStore } from '../core/client-self/client-coach.store';
import { ClientSelfStore } from '../core/client-self/client-self.store';
import { MessageUnreadStore } from '../core/messaging/message-unread.store';
import { fakeClientCoach, fakeClientSelf } from '../../testing/client-dock-fakes';
import { settle } from '../../testing/dom';
import { fakeClientAccess } from '../../testing/today-fixtures';
import { CLIENT_TABS, clientTabState } from './client-navigation';
import { ClientTabs } from './client-tabs';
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
  } = {},
) {
  const messages = typeof unread === 'number' ? fakeUnread(unread) : unread;
  const self = people.self ?? fakeClientSelf();
  const coach = people.coach ?? fakeClientCoach();
  await TestBed.configureTestingModule({
    imports: [ClientTabs],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: ClientAccessStore, useValue: access },
      { provide: MessageUnreadStore, useValue: messages },
      { provide: ClientSelfStore, useValue: self },
      { provide: ClientCoachStore, useValue: coach },
    ],
  }).compileComponents();
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(ClientTabs);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  const tabs = () => [...host.querySelectorAll<HTMLAnchorElement>('nav a')];
  return { fixture, host, tabs, access, messages, self, coach };
}

describe('ClientTabs', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('offers Today, Training, Nutrition, Progress and Messages in a labelled navigation', async () => {
    const { host, tabs } = await render();

    expect(host.querySelector('nav')?.getAttribute('aria-label')).toBe('Client navigation');
    expect(tabs().map((tab) => tab.querySelector('.label')?.textContent?.trim())).toEqual([
      'Today',
      'Training',
      'Nutrition',
      'Progress',
      'Messages',
    ]);
    expect(tabs().map((tab) => tab.getAttribute('href'))).toEqual([
      '/',
      '/training/program',
      '/nutrition/today',
      '/progress/dashboard',
      '/messages',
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
    const today = await render();
    expect(today.tabs()[0].getAttribute('aria-current')).toBe('page');
    expect(today.tabs()[0].classList).toContain('selected');
    expect(
      today
        .tabs()
        .slice(1)
        .every((tab) => tab.getAttribute('aria-current') === null),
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
    const { tabs } = await render();
    for (const tab of tabs()) {
      const drawing = tab.querySelector('svg.drawing');
      expect(drawing?.getAttribute('aria-hidden')).toBe('true');
      expect(drawing?.getAttribute('viewBox')).toBe('0 0 24 24');
      expect(tab.querySelector('app-icon')).toBeNull();
      // The label keeps the width of its heavier, current self.
      const label = tab.querySelector('.label')!;
      expect(label.getAttribute('data-text')).toBe(label.textContent?.trim());
    }
    // The accent part of a drawing reads the accent through a class, never a colour of its own.
    expect(tabs()[1].querySelector('.acc-fill')).not.toBeNull();
    expect(tabs()[1].innerHTML).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });

  /** UI plan §5 M0, "How it arrives": no place appears and then goes. */
  it('holds the places while the plan is read, then draws them together in one frame', async () => {
    const access = fakeClientAccess({}, 'loading');
    const { fixture, host, tabs } = await render(access);
    // The dock's ground, with no place on it.
    expect(host.querySelector('nav.client-tabs')).not.toBeNull();
    expect(tabs()).toHaveLength(0);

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
        ],
      }).compileComponents();
      const fixture = TestBed.createComponent(ClientTabs);
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelectorAll('nav a')).toHaveLength(0);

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
