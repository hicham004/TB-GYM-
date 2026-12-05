import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Motion, ROWS_KEY } from '../core/motion/motion';
import {
  WeekBar,
  weekDays,
  weekdayOf,
  type Weekday,
  type WeekBarPair,
  type WeekBarStanding,
} from './week-bar';

@Component({
  imports: [WeekBar],
  template: `<app-week-bar
    [days]="days()"
    [(chosen)]="chosen"
    [sessions]="sessions()"
    [planned]="planned()"
    [pickable]="pickable()"
    label="Your days"
  />`,
})
class Host {
  readonly days = signal<readonly Weekday[]>(weekDays('Monday'));
  readonly chosen = signal<readonly Weekday[]>([]);
  readonly sessions = signal<Partial<Record<Weekday, string>>>({});
  readonly planned = signal(0);
  readonly pickable = signal(false);
}

async function render(set: (host: Host) => void = () => undefined) {
  const fixture = TestBed.createComponent(Host);
  set(fixture.componentInstance);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, element };
}

const letters = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('.letter'), (letter) => letter.textContent?.trim());
const buttons = (element: HTMLElement) =>
  Array.from(element.querySelectorAll<HTMLButtonElement>('button.letter'));
const sessionLetters = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('.day'), (day) => [
    day.querySelector('.letter')?.getAttribute('data-day'),
    day.querySelector('.session')?.textContent?.trim(),
  ]);
const plates = (element: HTMLElement) => element.querySelectorAll('.plate');

function key(target: Element, name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => {
  delete (document.defaultView as { matchMedia?: unknown }).matchMedia;
  delete (Element.prototype as { animate?: unknown }).animate;
  document.documentElement.removeAttribute('dir');
});

describe('weekDays', () => {
  it('lists the seven days from the house week’s first, Monday first for anything else', () => {
    expect(weekDays('Saturday')).toEqual([
      'Saturday',
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
    ]);
    expect(weekDays('Monday')[0]).toBe('Monday');
    expect(weekDays(null)[0]).toBe('Monday');
    expect(weekDays('Moonday')[0]).toBe('Monday');
  });
});

describe('WeekBar', () => {
  it('chalks each day’s first letter in the house’s week order, a week starting on Saturday too', async () => {
    const { element, host, fixture } = await render();
    expect(letters(element)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(
      Array.from(element.querySelectorAll('.letter'), (letter) => letter.getAttribute('data-day')),
    ).toEqual(weekDays('Monday'));

    host.days.set(weekDays('Saturday'));
    await fixture.whenStable();
    expect(letters(element)).toEqual(['S', 'S', 'M', 'T', 'W', 'T', 'F']);
    expect(element.querySelector('.letter')?.getAttribute('data-day')).toBe('Saturday');
  });

  it('circles a chosen day and chalks a session’s letter under its day', async () => {
    const { element } = await render((host) => {
      host.chosen.set(['Thursday', 'Saturday']);
      host.sessions.set({ Thursday: 'A', Saturday: 'B' });
      host.planned.set(2);
    });
    expect(
      Array.from(element.querySelectorAll('.letter.chosen'), (letter) =>
        letter.getAttribute('data-day'),
      ),
    ).toEqual(['Thursday', 'Saturday']);
    expect(sessionLetters(element)).toEqual([
      ['Monday', ''],
      ['Tuesday', ''],
      ['Wednesday', ''],
      ['Thursday', 'A'],
      ['Friday', ''],
      ['Saturday', 'B'],
      ['Sunday', ''],
    ]);
  });

  it('draws a pair of plates a session, one on each sleeve, at most seven, with the collars open', async () => {
    const { element, host, fixture } = await render();
    expect(plates(element)).toHaveLength(0);
    expect(element.querySelector('svg')?.getAttribute('data-collars')).toBe('open');
    expect(element.querySelectorAll('.collar')).toHaveLength(2);

    host.planned.set(2);
    await fixture.whenStable();
    const drawn = Array.from(plates(element), (plate) => ({
      index: plate.getAttribute('data-plate'),
      x: Number(plate.getAttribute('x')),
    }));
    expect(drawn.map((plate) => plate.index)).toEqual(['0', '0', '1', '1']);
    // One plate of each pair on the left sleeve (x < 90), its partner mirrored on the right (x > 390).
    expect(drawn.filter((plate) => plate.x < 90)).toHaveLength(2);
    expect(drawn.filter((plate) => plate.x > 390)).toHaveLength(2);
    expect(drawn[0].x + drawn[1].x + 8).toBe(480);

    host.planned.set(9);
    await fixture.whenStable();
    expect(plates(element)).toHaveLength(14);
  });

  it('hides the drawing from screen readers, and the bare letters with it', async () => {
    const { element } = await render((host) => host.chosen.set(['Monday']));
    const svg = element.querySelector('svg.drawing');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(svg?.getAttribute('focusable')).toBe('false');
    expect(element.querySelector('.days')?.getAttribute('aria-hidden')).toBe('true');
    expect(buttons(element)).toHaveLength(0);
  });

  it('names each pickable letter by its day, says whether it is chosen, and keeps one tab stop', async () => {
    const { element } = await render((host) => {
      host.pickable.set(true);
      host.chosen.set(['Thursday']);
    });
    const row = element.querySelector('[role="toolbar"]');
    expect(row?.getAttribute('aria-label')).toBe('Your days');
    expect(row?.getAttribute('aria-hidden')).toBeNull();
    expect(buttons(element).map((day) => day.getAttribute('aria-label'))).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    expect(buttons(element).map((day) => day.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
      'false',
      'false',
    ]);
    expect(buttons(element).map((day) => day.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);
    // The letter is drawn for the eye; the name is the day's.
    expect(buttons(element)[0].querySelector('span')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('picks and unpicks a day, writing the days back in the week’s order', async () => {
    const { element, host, fixture } = await render((host) => {
      host.pickable.set(true);
      host.days.set(weekDays('Saturday'));
      host.chosen.set(['Thursday']);
    });
    buttons(element)[0].click(); // Saturday
    await fixture.whenStable();
    expect(host.chosen()).toEqual(['Saturday', 'Thursday']);
    expect(buttons(element)[0].getAttribute('aria-pressed')).toBe('true');

    buttons(element)[5].click(); // Thursday
    await fixture.whenStable();
    expect(host.chosen()).toEqual(['Saturday']);
    // The tab stop follows the last letter used.
    expect(buttons(element).map((day) => day.tabIndex)).toEqual([-1, -1, -1, -1, -1, 0, -1]);
  });

  it('moves the one tab stop with the arrows, Home and End, and Space picks the day it is on', async () => {
    const { element, host, fixture } = await render((host) => host.pickable.set(true));
    buttons(element)[0].focus();

    expect(key(buttons(element)[0], 'ArrowRight').defaultPrevented).toBe(true);
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[1]);
    expect(buttons(element)[1].tabIndex).toBe(0);
    expect(buttons(element)[0].tabIndex).toBe(-1);

    key(buttons(element)[1], 'ArrowLeft');
    key(buttons(element)[0], 'ArrowLeft'); // stays on the first
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[0]);

    key(buttons(element)[0], 'End');
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[6]);
    key(buttons(element)[6], 'ArrowDown'); // stays on the last
    key(buttons(element)[6], 'ArrowUp');
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[5]);
    key(buttons(element)[5], 'Home');
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[0]);

    // A native button: Space clicks the focused one.
    expect(key(buttons(element)[0], 'Tab').defaultPrevented).toBe(false);
    buttons(element)[0].click();
    await fixture.whenStable();
    expect(host.chosen()).toEqual(['Monday']);
  });

  it('mirrors the arrows right to left', async () => {
    document.documentElement.setAttribute('dir', 'rtl');
    const { element, fixture } = await render((host) => host.pickable.set(true));
    buttons(element)[3].focus();
    key(buttons(element)[3], 'ArrowLeft');
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[4]);
    key(buttons(element)[4], 'ArrowRight');
    key(buttons(element)[3], 'ArrowRight');
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttons(element)[2]);
  });

  it('pops in only a pair that arrives after the first drawing', async () => {
    const pop = vi.fn<(plate: Element) => () => void>(() => () => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: Motion, useValue: { pop } }] });
    const { element, host, fixture } = await render((host) => host.planned.set(1));
    expect(pop).not.toHaveBeenCalled();

    host.planned.set(2);
    await fixture.whenStable();
    expect(pop).toHaveBeenCalledTimes(2);
    expect(pop.mock.calls.map(([plate]) => plate.getAttribute('data-plate'))).toEqual(['1', '1']);

    host.planned.set(1);
    await fixture.whenStable();
    expect(pop).toHaveBeenCalledTimes(2);
    expect(plates(element)).toHaveLength(2);
  });

  it('simply draws a new pair for a person who prefers reduced motion', async () => {
    const animate = vi.fn();
    Object.defineProperty(document.defaultView, 'matchMedia', {
      configurable: true,
      writable: true,
      value: () => ({ matches: false }),
    });
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
    const { element, host, fixture } = await render((host) => host.planned.set(1));
    host.planned.set(3);
    await fixture.whenStable();
    expect(plates(element)).toHaveLength(6);
    expect(animate).not.toHaveBeenCalled();
  });

  it('reads nothing from window on the server platform, so a build-time render draws it', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const matchMedia = vi.fn(() => ({ matches: true }));
    const animate = vi.fn();
    Object.defineProperty(document.defaultView, 'matchMedia', {
      configurable: true,
      writable: true,
      value: matchMedia,
    });
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
    const { element, host, fixture } = await render((host) => {
      host.chosen.set(['Thursday', 'Saturday']);
      host.sessions.set({ Thursday: 'A', Saturday: 'B' });
      host.planned.set(1);
    });
    host.planned.set(2);
    await fixture.whenStable();
    expect(plates(element)).toHaveLength(4);
    expect(letters(element)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(matchMedia).not.toHaveBeenCalled();
    expect(animate).not.toHaveBeenCalled();
  });
});

/** Today's bar (the trainee fix plan's CX14b), with a button projected at the end of its line as Today's options are. */
@Component({
  imports: [WeekBar],
  template: `<app-week-bar
    [days]="days()"
    [standing]="standing()"
    [today]="today()"
    [trained]="trained()"
    [memoryKey]="memoryKey()"
    [held]="held()"
    (drawn)="drawn = drawn + 1"
    ><button type="button" class="options">This week’s options</button></app-week-bar
  >`,
})
class TodayHost {
  readonly days = signal<readonly Weekday[]>(weekDays('Monday'));
  readonly standing = signal<WeekBarStanding | null>(null);
  /** Thursday 17 Sep 2026, in the house week of Monday 14 Sep. */
  readonly today = signal<string | null>('2026-09-17');
  readonly trained = signal<Partial<Record<Weekday, number>>>({});
  readonly memoryKey = signal<string | null>(null);
  readonly held = signal(false);
  drawn = 0;
}

async function renderToday(set: (host: TodayHost) => void = () => undefined) {
  const fixture = TestBed.createComponent(TodayHost);
  set(fixture.componentInstance);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, element };
}

const pair = (letter: string, day: string | null, done = false, moved = false): WeekBarPair => ({
  letter,
  day,
  done,
  moved,
});

/** Week 1 of the starter: Day A done on Monday, Day B placed today, Thursday. */
const starterWeek = (overrides: Partial<WeekBarStanding> = {}): WeekBarStanding => ({
  kind: 'starter',
  target: 2,
  done: 1,
  doneOn: null,
  paused: false,
  programName: 'Full Body Starter',
  week: 1,
  weeks: 3,
  pairs: [pair('A', '2026-09-14', true), pair('B', '2026-09-17')],
  ...overrides,
});

const logger = (overrides: Partial<WeekBarStanding> = {}): WeekBarStanding => ({
  kind: 'logger',
  target: 3,
  done: 2,
  doneOn: null,
  paused: false,
  programName: null,
  week: null,
  weeks: null,
  pairs: [],
  ...overrides,
});

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const lineOf = (element: HTMLElement) => textOf(element.querySelector('[data-week-line]'));
const spoken = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('[data-week-days] li'), (item) => textOf(item));
/** One state a pair: the left sleeve's plate of each, from the shoulders outward. */
const pairStates = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('.plate'))
    .filter((_, index) => index % 2 === 0)
    .map((plate) => plate.getAttribute('data-state'));
const collars = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('.collar'), (collar) => ({
    x: Number(collar.getAttribute('x')),
    shut: collar.classList.contains('collar--shut'),
  }));

/** Motion allowed (no reduced motion asked), with every move counted. */
function motionAllowed(allowed = true) {
  const animate = vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() }));
  Object.defineProperty(document.defaultView, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => ({ matches: allowed }),
  });
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value: animate,
  });
  return animate;
}

describe('WeekBar on Today (trainee fix plan CX14b)', () => {
  afterEach(() => localStorage.removeItem(ROWS_KEY));

  it('reads a house day’s weekday at noon UTC, whatever the device’s zone', () => {
    expect(weekdayOf('2026-09-14')).toBe('Monday');
    expect(weekdayOf('2026-09-20')).toBe('Sunday');
    expect(weekdayOf('2027-03-28')).toBe('Sunday');
  });

  it('draws a pair a planned session: done filled, today’s in the accent ink, the rest in the control line', async () => {
    const { element, host, fixture } = await renderToday((host) =>
      host.standing.set(
        starterWeek({
          target: 3,
          pairs: [
            pair('A', '2026-09-14', true),
            pair('B', '2026-09-17'),
            pair('C', '2026-09-19', false, true),
          ],
        }),
      ),
    );
    expect(pairStates(element)).toEqual(['done', 'today', 'planned']);
    const plates = Array.from(element.querySelectorAll('.plate'));
    expect(plates.filter((plate) => plate.classList.contains('plate--done'))).toHaveLength(2);
    expect(plates.filter((plate) => plate.classList.contains('plate--today'))).toHaveLength(2);
    expect(plates.filter((plate) => plate.classList.contains('plate--planned'))).toHaveLength(2);
    // A moved pair is marked so; it stands on its new day.
    expect(
      plates
        .filter((plate) => plate.hasAttribute('data-moved'))
        .map((plate) => plate.getAttribute('data-plate')),
    ).toEqual(['2', '2']);

    // Once done, today's pair is filled too.
    host.standing.set(
      starterWeek({ pairs: [pair('A', '2026-09-14', true), pair('B', '2026-09-17', true)] }),
    );
    await fixture.whenStable();
    expect(pairStates(element)).toEqual(['done', 'done']);
  });

  it('underlines today’s letter and chalks each session’s letter under its day, after moves', async () => {
    const { element } = await renderToday((host) =>
      host.standing.set(
        starterWeek({
          pairs: [pair('A', '2026-09-14', true), pair('B', '2026-09-19', false, true)],
        }),
      ),
    );
    expect(
      Array.from(element.querySelectorAll('.letter.today'), (letter) =>
        letter.getAttribute('data-day'),
      ),
    ).toEqual(['Thursday']);
    expect(sessionLetters(element)).toEqual([
      ['Monday', 'A'],
      ['Tuesday', ''],
      ['Wednesday', ''],
      ['Thursday', ''],
      ['Friday', ''],
      ['Saturday', 'B'],
      ['Sunday', ''],
    ]);
    // A pair done in an earlier week, or not placed this week, has no day: it is drawn, chalked under none.
    expect(pairStates(element)).toEqual(['done', 'planned']);
  });

  it('draws a logger’s done days filled, then the rest of their days a week, and with no target the done ones alone', async () => {
    const { element, host, fixture } = await renderToday((host) => host.standing.set(logger()));
    expect(pairStates(element)).toEqual(['done', 'done', 'planned']);

    host.standing.set(logger({ target: null, done: 2 }));
    await fixture.whenStable();
    expect(pairStates(element)).toEqual(['done', 'done']);

    host.standing.set(logger({ target: 3, done: 4 }));
    await fixture.whenStable();
    expect(pairStates(element)).toEqual(['done', 'done', 'done', 'done']);
  });

  it('draws the bare bar for a paused week and for nothing planned, and seven pairs at most', async () => {
    const { element, host, fixture } = await renderToday((host) =>
      host.standing.set(starterWeek({ paused: true })),
    );
    expect(element.querySelectorAll('.plate')).toHaveLength(0);

    host.standing.set(logger({ target: null, done: 0 }));
    await fixture.whenStable();
    expect(element.querySelectorAll('.plate')).toHaveLength(0);

    host.standing.set(
      starterWeek({
        target: 9,
        pairs: Array.from({ length: 9 }, (_, index) => pair(String.fromCharCode(65 + index), null)),
      }),
    );
    await fixture.whenStable();
    expect(element.querySelectorAll('.plate')).toHaveLength(14);
  });

  it('shuts the collars against the plates from the day the week was done, and keeps them open otherwise', async () => {
    const { element, host, fixture } = await renderToday((host) =>
      host.standing.set(starterWeek()),
    );
    expect(element.querySelector('svg')?.getAttribute('data-collars')).toBe('open');
    expect(collars(element)).toEqual([
      { x: 92.5, shut: false },
      { x: 374.5, shut: false },
    ]);

    host.standing.set(
      starterWeek({
        done: 2,
        doneOn: '2026-09-17',
        pairs: [pair('A', '2026-09-14', true), pair('B', '2026-09-17', true)],
      }),
    );
    await fixture.whenStable();
    expect(element.querySelector('svg')?.getAttribute('data-collars')).toBe('shut');
    expect(collars(element)).toEqual([
      { x: 88.5, shut: true },
      { x: 378.5, shut: true },
    ]);

    // A logger who reached their days a week.
    host.standing.set(logger({ done: 3, doneOn: '2026-09-16' }));
    await fixture.whenStable();
    expect(element.querySelector('svg')?.getAttribute('data-collars')).toBe('shut');

    // A paused week is the bare bar, its collars open.
    host.standing.set(starterWeek({ paused: true, doneOn: null }));
    await fixture.whenStable();
    expect(element.querySelector('svg')?.getAttribute('data-collars')).toBe('open');
  });

  it('says one line under the bar for the starter, a program and a logger, in each state', async () => {
    const { element, host, fixture } = await renderToday((host) =>
      host.standing.set(starterWeek()),
    );
    const say = async (
      standing: WeekBarStanding,
      trained: Partial<Record<Weekday, number>> = {},
    ) => {
      host.standing.set(standing);
      host.trained.set(trained);
      await fixture.whenStable();
      return lineOf(element);
    };

    expect(lineOf(element)).toBe('Week 1 of Full Body Starter · 1 of 2 done');
    expect(await say(starterWeek({ done: 2, doneOn: '2026-09-17' }))).toBe(
      'Week 1 of Full Body Starter · 2 of 2 done',
    );
    // The starter's last week counts what is left, and says the week whole once it is done.
    expect(await say(starterWeek({ week: 3, weeks: 3, done: 1 }))).toBe(
      'Week 3 of 3 · 1 session to go',
    );
    expect(await say(starterWeek({ week: 3, weeks: 3, done: 0 }))).toBe(
      'Week 3 of 3 · 2 sessions to go',
    );
    expect(await say(starterWeek({ week: 3, weeks: 3, done: 2, doneOn: '2026-09-17' }))).toBe(
      'Week 3 of Full Body Starter · 2 of 2 done',
    );
    expect(await say(starterWeek({ week: 2, paused: true }))).toBe(
      'Week 2 of Full Body Starter · paused this week',
    );
    // A program, its last week included, counts its sessions.
    expect(
      await say(
        starterWeek({
          kind: 'program',
          programName: 'Upper-Body Strength v3',
          week: 8,
          weeks: 8,
          target: 3,
          done: 1,
        }),
      ),
    ).toBe('Week 8 of Upper-Body Strength v3 · 1 of 3 done');
    expect(await say(logger())).toBe('2 of 3 this week');
    expect(await say(logger({ target: null, done: 0 }))).toBe('Nothing logged this week yet');
    expect(await say(logger({ target: null, done: 1 }), { Monday: 1 })).toBe('1 workout this week');
    // Workouts, two on one day counted twice; never fewer than the days.
    expect(await say(logger({ target: null, done: 1 }), { Monday: 2 })).toBe(
      '2 workouts this week',
    );
    expect(await say(logger({ target: null, done: 2 }))).toBe('2 workouts this week');
  });

  it('says the line, then each day with its session, to a screen reader, the drawing and letters hidden', async () => {
    const { element, host, fixture } = await renderToday((host) =>
      host.standing.set(starterWeek()),
    );
    expect(element.querySelector('svg.drawing')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.days')?.getAttribute('aria-hidden')).toBe('true');
    const list = element.querySelector('[data-week-days]')!;
    expect(list.classList).toContain('tb-visually-hidden');
    // Line, days, then what the page projects, in that order.
    const foot = element.querySelector('.foot')!;
    expect(Array.from(foot.children, (child) => child.tagName.toLowerCase())).toEqual([
      'p',
      'ul',
      'button',
    ]);
    expect(spoken(element)).toEqual([
      'Monday: Day A, done',
      'Tuesday: no session',
      'Wednesday: no session',
      'Thursday: Day B, planned',
      'Friday: no session',
      'Saturday: no session',
      'Sunday: no session',
    ]);

    host.standing.set(logger({ target: 3, done: 2 }));
    host.trained.set({ Monday: 1, Wednesday: 2 });
    await fixture.whenStable();
    expect(spoken(element)).toEqual([
      'Monday: 1 workout done',
      'Tuesday: no workout',
      'Wednesday: 2 workouts done',
      'Thursday: no workout',
      'Friday: no workout',
      'Saturday: no workout',
      'Sunday: no workout',
    ]);
  });

  it('keeps the first run’s bar as it was: no line, no list, no underline, and what is projected not drawn', async () => {
    const { element } = await renderToday((host) => host.today.set(null));
    expect(element.querySelector('[data-week-line]')).toBeNull();
    expect(element.querySelector('[data-week-days]')).toBeNull();
    expect(element.querySelector('.letter.today')).toBeNull();
    expect(element.querySelector('button.options')).toBeNull();
  });

  it('says once that it is drawn, so Today can draw the week and the card together', async () => {
    const { host, fixture } = await renderToday((host) => host.standing.set(starterWeek()));
    expect(host.drawn).toBe(1);
    host.standing.set(starterWeek({ done: 2 }));
    await fixture.whenStable();
    expect(host.drawn).toBe(1);
  });

  describe('its moves (item 7)', () => {
    const KEY = 'tenant-1|maya|2026-09-17';
    const done = starterWeek({
      done: 2,
      doneOn: '2026-09-17',
      pairs: [pair('A', '2026-09-14', true), pair('B', '2026-09-17', true)],
    });
    const draw = async (standing: WeekBarStanding, key: string | null = KEY, held = false) => {
      const rendered = await renderToday((host) => {
        host.standing.set(standing);
        host.memoryKey.set(key);
        host.held.set(held);
      });
      await rendered.fixture.whenStable();
      return rendered;
    };
    const calls = (animate: ReturnType<typeof motionAllowed>) =>
      animate.mock.contexts.map((element) => {
        const target = element as unknown as Element;
        return target.classList.contains('collar')
          ? `collar ${target.getAttribute('data-side')}`
          : `plate ${target.getAttribute('data-plate')}`;
      });

    it('draws still the first time, then fills a pair turned done and shuts the collars after it, once', async () => {
      const animate = motionAllowed();
      const first = await draw(starterWeek());
      expect(animate).not.toHaveBeenCalled();
      first.fixture.destroy();

      await draw(done);
      expect(calls(animate)).toEqual(['plate 1', 'plate 1', 'collar left', 'collar right']);
      const [fill, fillOptions] = animate.mock.calls[0] as unknown as [
        Keyframe[],
        KeyframeAnimationOptions,
      ];
      expect(fill).toEqual([{ fillOpacity: 0 }, { fillOpacity: 1 }]);
      expect(fillOptions.duration).toBe(320);
      const [slide, slideOptions] = animate.mock.calls[2] as unknown as [
        Keyframe[],
        KeyframeAnimationOptions,
      ];
      expect(slide).toEqual([{ transform: 'translateX(4px)' }, { transform: 'none' }]);
      expect(slideOptions).toMatchObject({ duration: 320, delay: 320, fill: 'backwards' });
      expect((animate.mock.calls[3] as unknown as [Keyframe[]])[0]).toEqual([
        { transform: 'translateX(-4px)' },
        { transform: 'none' },
      ]);

      // Drawn again unchanged: still.
      animate.mockClear();
      await draw(done);
      expect(animate).not.toHaveBeenCalled();
    });

    it('moves nothing on another day’s key, while held, for reduced motion or with the switch', async () => {
      const animate = motionAllowed();
      (await draw(starterWeek())).fixture.destroy();
      // Another day starts afresh.
      (await draw(done, 'tenant-1|maya|2026-09-18')).fixture.destroy();
      expect(animate).not.toHaveBeenCalled();

      // Held out of sight, it waits, and plays once shown.
      const held = await draw(done, KEY, true);
      expect(animate).not.toHaveBeenCalled();
      held.host.held.set(false);
      await held.fixture.whenStable();
      expect(calls(animate)).toEqual(['plate 1', 'plate 1', 'collar left', 'collar right']);
      held.fixture.destroy();

      // The switch.
      animate.mockClear();
      localStorage.setItem(ROWS_KEY, 'CX14');
      (await draw(starterWeek(), 'tenant-1|maya|2026-09-19')).fixture.destroy();
      await draw(done, 'tenant-1|maya|2026-09-19');
      expect(animate).not.toHaveBeenCalled();
      localStorage.removeItem(ROWS_KEY);

      // Reduced motion: the final look, at once.
      const reduced = motionAllowed(false);
      (await draw(starterWeek(), 'tenant-1|maya|2026-09-20')).fixture.destroy();
      const still = await draw(done, 'tenant-1|maya|2026-09-20');
      expect(reduced).not.toHaveBeenCalled();
      expect(still.element.querySelector('svg')?.getAttribute('data-collars')).toBe('shut');
    });

    it('never moves without a key, and never pops a pair in on Today', async () => {
      const animate = motionAllowed();
      const { host, fixture } = await draw(starterWeek(), null);
      host.standing.set(done);
      await fixture.whenStable();
      host.standing.set(
        starterWeek({ target: 3, pairs: [...done.pairs, pair('C', '2026-09-19')] }),
      );
      await fixture.whenStable();
      expect(animate).not.toHaveBeenCalled();
    });
  });
});
