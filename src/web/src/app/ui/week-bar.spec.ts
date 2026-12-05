import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Motion } from '../core/motion/motion';
import { WeekBar, weekDays, type Weekday } from './week-bar';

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
