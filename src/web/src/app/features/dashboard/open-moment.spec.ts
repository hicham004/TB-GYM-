import { EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeMotion } from '../../../testing/motion-fake';
import type { Motion } from '../../core/motion/motion';
import {
  OPEN_MOMENT,
  PLATE_TO_PLAYER,
  preloadPlayer,
  REVEAL_CAP_MS,
  REVEAL_CLASS,
  revealFrom,
  revealInto,
  revealTarget,
  whenIdle,
} from './open-moment';

/** A `ViewTransition` for jsdom: the update runs on a microtask, the rest is settled by hand. */
function fakeViewTransition() {
  let settleUpdate!: () => void;
  let failUpdate!: (reason: unknown) => void;
  let settleReady!: () => void;
  let failReady!: (reason: unknown) => void;
  let settleFinished!: () => void;
  const updateCallbackDone = new Promise<void>((resolve, reject) => {
    settleUpdate = resolve;
    failUpdate = reject;
  });
  const ready = new Promise<void>((resolve, reject) => {
    settleReady = resolve;
    failReady = reject;
  });
  const finished = new Promise<void>((resolve) => {
    settleFinished = resolve;
  });
  const transition = {
    ready,
    finished,
    updateCallbackDone,
    types: new Set<string>(),
    skipTransition: vi.fn(() => failReady(new DOMException('skipped', 'AbortError'))),
  };
  const start = vi.fn((update: () => Promise<void> | void) => {
    Promise.resolve()
      .then(update)
      .then(() => {
        settleUpdate();
        settleReady();
      }, failUpdate);
    return transition as unknown as ViewTransition;
  });
  return { transition, start, finish: () => settleFinished() };
}

/** The day's own card, its workout's name the link to the player (UI plan R7.2c), and a text link. */
function cardWithLink() {
  const card = document.createElement('section');
  card.className = 'today-card';
  card.setAttribute('data-day-card', '');
  card.style.borderTopLeftRadius = '16px';
  const heading = document.createElement('h2');
  const link = document.createElement('a');
  link.className = 'today-open';
  link.setAttribute('href', '/training/today?sessionId=session-1');
  link.textContent = 'Upper A';
  heading.append(link);
  const other = document.createElement('a');
  other.className = 'text-link';
  other.setAttribute('href', '/training/today');
  other.textContent = '1 more session today';
  card.append(heading, other);
  document.body.appendChild(card);
  return { card, link, other };
}

/** The dock's plate: a link to the workout on Today (START, CONTINUE), or to Today itself. */
function plateLink(href = '/training/today?sessionId=session-1') {
  const host = document.createElement('app-today-plate');
  const link = document.createElement('a');
  link.className = 'plate';
  link.setAttribute('href', href);
  link.setAttribute('aria-label', 'Start workout: Upper A');
  const picture = document.createElement('span');
  picture.className = 'round';
  link.append(picture);
  host.append(link);
  document.body.appendChild(host);
  return { link, picture };
}

const rect = (box: Partial<DOMRect>) =>
  ({ top: 100, left: 20, right: 370, bottom: 400, width: 350, height: 300, ...box }) as DOMRect;

/** A click as Today's capture listener sees it: on its way down, nothing has handled it yet. */
function clicked(target: Element, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  Object.defineProperty(event, 'target', { value: target });
  return event;
}

function withViewTransitions(start: unknown): void {
  Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true });
}

describe('revealTarget (W7, R7.2c)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it('takes a plain left click on a link to the player: the workout’s name, View workout or the plate', () => {
    withViewTransitions(vi.fn());
    const motion = fakeMotion({ allowed: true });
    const { card, link } = cardWithLink();
    const view = document.createElement('a');
    view.className = 'tb-button today-action';
    view.setAttribute('href', '/training/today?sessionId=session-0');
    card.append(view);
    const plate = plateLink();

    expect(revealTarget(clicked(link), document, motion as unknown as Motion)).toBe(link);
    expect(revealTarget(clicked(view), document, motion as unknown as Motion)).toBe(view);
    // A tap on the plate's picture finds the plate's link.
    expect(revealTarget(clicked(plate.picture), document, motion as unknown as Motion)).toBe(
      plate.link,
    );
    expect(motion.allowed).toHaveBeenCalledWith(OPEN_MOMENT);
  });

  it('takes the plate’s START for TB Gym’s starter, which opens the session’s page, and the card’s name to it (CX14b)', () => {
    withViewTransitions(vi.fn());
    const motion = fakeMotion({ allowed: true }) as unknown as Motion;
    const plate = plateLink('/training/house-sessions/starter-a');
    expect(plate.link.matches(PLATE_TO_PLAYER)).toBe(true);
    expect(revealTarget(clicked(plate.picture), document, motion)).toBe(plate.link);
    const { link } = cardWithLink();
    link.setAttribute('href', '/training/house-sessions/starter-a');
    expect(revealTarget(clicked(link), document, motion)).toBe(link);
    // Grown from the day's card while it shows.
    expect(revealFrom(plate.link, document)).not.toBeNull();
  });

  it('leaves every other click to RouterLink: a modifier, another button, another link, the plate to Today, a card without the day’s mark, no feature, no motion', () => {
    withViewTransitions(vi.fn());
    const motion = fakeMotion({ allowed: true }) as unknown as Motion;
    const { link, other } = cardWithLink();
    const plate = plateLink();

    for (const target of [link, plate.link]) {
      for (const init of [
        { ctrlKey: true },
        { shiftKey: true },
        { altKey: true },
        { metaKey: true },
      ]) {
        expect(revealTarget(clicked(target, init), document, motion)).toBeNull();
      }
      expect(revealTarget(clicked(target, { button: 1 }), document, motion)).toBeNull();
    }
    expect(revealTarget(clicked(other), document, motion)).toBeNull();
    // The plate leading to Today (TODAY, the tick, the quiet plate) is an ordinary link.
    expect(revealTarget(clicked(plateLink('/').link), document, motion)).toBeNull();
    // So is the dinner face opening Food on Today (the trainee fix plan's CX18).
    const dinner = plateLink('/food');
    dinner.link.setAttribute('data-look', 'dinner');
    expect(revealTarget(clicked(dinner.link), document, motion)).toBeNull();
    // So is the plate during a rest (UI plan R7.3): it opens the player by a plain link.
    const resting = plateLink(
      '/training/today?sessionId=session-1&exercise=exercise-performance-2',
    );
    resting.link.setAttribute('data-look', 'resting');
    expect(revealTarget(clicked(resting.link), document, motion)).toBeNull();
    expect(revealTarget(clicked(resting.picture), document, motion)).toBeNull();
    // The renewal card shares .today-card but is not the day's card.
    const renewal = document.createElement('section');
    renewal.className = 'today-card';
    const stray = document.createElement('a');
    stray.className = 'today-action';
    stray.setAttribute('href', '/training/today?sessionId=session-1');
    renewal.append(stray);
    document.body.append(renewal);
    expect(revealTarget(clicked(stray), document, motion)).toBeNull();
    const prevented = clicked(link);
    prevented.preventDefault();
    expect(revealTarget(prevented, document, motion)).toBeNull();

    for (const target of [link, plate.link]) {
      expect(
        revealTarget(
          clicked(target),
          document,
          fakeMotion({ allowed: false }) as unknown as Motion,
        ),
      ).toBeNull();
    }
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    expect(revealTarget(clicked(link), document, motion)).toBeNull();
    expect(revealTarget(clicked(plate.link), document, motion)).toBeNull();
  });
});

describe('revealFrom (R7.2c, §5 M0 "Opening the workout")', () => {
  const plateBox = () =>
    rect({ top: 650, bottom: 738, left: 151, right: 239, width: 88, height: 88 });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('grows from the day’s card when it is in view, from the card’s link or the plate', () => {
    const { card, link } = cardWithLink();
    card.getBoundingClientRect = () => rect({});
    const plate = plateLink();
    plate.link.getBoundingClientRect = plateBox;

    // jsdom's window is 1024 x 768.
    const fromCard = { top: 100, right: 654, bottom: 368, left: 20, radius: '16px' };
    expect(revealFrom(link, document)).toEqual(fromCard);
    expect(revealFrom(plate.link, document)).toEqual(fromCard);
  });

  it('grows from the visible part of a card half in view', () => {
    const { card } = cardWithLink();
    card.getBoundingClientRect = () => rect({ top: 600, bottom: 900, left: -10, right: 1100 });
    const plate = plateLink();

    expect(revealFrom(plate.link, document)).toEqual({
      top: 600,
      right: 0,
      bottom: 0,
      left: 0,
      radius: '16px',
    });
  });

  it('grows from the plate’s box, its radius half its width in px, when no part of the card is in the window', () => {
    const { card } = cardWithLink();
    // Scrolled past: the clamped sums would make an empty strip of it.
    card.getBoundingClientRect = () => rect({ top: -500, bottom: -200 });
    const plate = plateLink();
    plate.link.getBoundingClientRect = plateBox;

    const fromPlate = { top: 650, right: 785, bottom: 30, left: 151, radius: '44px' };
    expect(revealFrom(plate.link, document)).toEqual(fromPlate);
    // Below the fold, or no card at all, the same.
    card.getBoundingClientRect = () => rect({ top: 800, bottom: 1100 });
    expect(revealFrom(plate.link, document)).toEqual(fromPlate);
    card.remove();
    expect(revealFrom(plate.link, document)).toEqual(fromPlate);
  });

  it('has nowhere to grow from for a link that is neither the card’s nor the plate', () => {
    const stray = document.createElement('a');
    stray.setAttribute('href', '/training/today?sessionId=session-1');
    document.body.append(stray);

    expect(revealFrom(stray, document)).toBeNull();
  });
});

describe('revealInto (W7)', () => {
  const html = () => document.documentElement;
  const property = (name: string) => html().style.getPropertyValue(name);

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    html().classList.remove(REVEAL_CLASS);
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    TestBed.resetTestingModule();
  });

  it('marks <html> with the card’s rectangle, navigates inside the transition and tidies when it ends', async () => {
    const { start, finish } = fakeViewTransition();
    withViewTransitions(start);
    const { card } = cardWithLink();
    card.getBoundingClientRect = () => rect({});
    const navigate = vi.fn(() => Promise.resolve(true));

    revealInto(
      revealFrom(card, document)!,
      navigate,
      document,
      TestBed.inject(EnvironmentInjector),
    );

    expect(start).toHaveBeenCalledTimes(1);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(true);
    expect(property('--tb-open-top')).toBe('100px');
    expect(property('--tb-open-left')).toBe('20px');
    // jsdom's window is 1024 x 768.
    expect(property('--tb-open-right')).toBe('654px');
    expect(property('--tb-open-bottom')).toBe('368px');
    expect(property('--tb-open-radius')).toBe('16px');
    // The navigation runs inside the update, not before it.
    expect(navigate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    expect(navigate).toHaveBeenCalledTimes(1);
    // The new page's draw is awaited for 100 ms at most, then the transition is ready.
    await vi.advanceTimersByTimeAsync(100);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(true);

    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
    expect(property('--tb-open-top')).toBe('');
  });

  it('grows from the visible part of a card under the fold', () => {
    const { start } = fakeViewTransition();
    withViewTransitions(start);
    const { card } = cardWithLink();
    card.getBoundingClientRect = () => rect({ top: 600, bottom: 900, left: -10, right: 1100 });

    revealInto(
      revealFrom(card, document)!,
      () => Promise.resolve(true),
      document,
      TestBed.inject(EnvironmentInjector),
    );

    expect(property('--tb-open-top')).toBe('600px');
    expect(property('--tb-open-bottom')).toBe('0px');
    expect(property('--tb-open-left')).toBe('0px');
    expect(property('--tb-open-right')).toBe('0px');
  });

  it('gives up the reveal for a plain cut when the new page takes longer than the cap', async () => {
    const { transition, start, finish } = fakeViewTransition();
    withViewTransitions(start);
    const { card } = cardWithLink();
    card.getBoundingClientRect = () => rect({});
    let arrive!: (went: boolean) => void;
    const navigate = vi.fn(() => new Promise<boolean>((resolve) => (arrive = resolve)));

    revealInto(
      revealFrom(card, document)!,
      navigate,
      document,
      TestBed.inject(EnvironmentInjector),
    );
    await vi.advanceTimersByTimeAsync(REVEAL_CAP_MS - 1);
    expect(transition.skipTransition).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(transition.skipTransition).toHaveBeenCalledTimes(1);

    // The late navigation still lands, and the page is tidied when the transition ends.
    arrive(true);
    await vi.advanceTimersByTimeAsync(0);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
  });

  it('skips the transition when the navigation did not go, and a quick one is never capped', async () => {
    const { transition, start, finish } = fakeViewTransition();
    withViewTransitions(start);
    const { card } = cardWithLink();
    card.getBoundingClientRect = () => rect({});

    revealInto(
      revealFrom(card, document)!,
      () => Promise.resolve(false),
      document,
      TestBed.inject(EnvironmentInjector),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(transition.skipTransition).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);

    const quick = fakeViewTransition();
    withViewTransitions(quick.start);
    revealInto(
      revealFrom(card, document)!,
      () => Promise.resolve(true),
      document,
      TestBed.inject(EnvironmentInjector),
    );
    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(REVEAL_CAP_MS);
    expect(quick.transition.skipTransition).not.toHaveBeenCalled();
  });

  it('lets the newest reveal own <html> when a second press follows the first', async () => {
    const first = fakeViewTransition();
    withViewTransitions(first.start);
    const { card } = cardWithLink();
    card.getBoundingClientRect = () => rect({});
    const injector = TestBed.inject(EnvironmentInjector);

    revealInto(revealFrom(card, document)!, () => Promise.resolve(true), document, injector);
    const second = fakeViewTransition();
    withViewTransitions(second.start);
    revealInto(revealFrom(card, document)!, () => Promise.resolve(true), document, injector);
    first.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(true);

    second.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(html().classList.contains(REVEAL_CLASS)).toBe(false);
  });
});

describe('whenIdle and preloadPlayer (W7)', () => {
  afterEach(() => vi.useRealTimers());

  it('asks the browser for an idle moment where it can say, and cancels through it', () => {
    const cancelIdleCallback = vi.fn();
    const requestIdleCallback = vi.fn(() => 7);
    const view = { requestIdleCallback, cancelIdleCallback } as unknown as Window;
    const work = vi.fn();

    const cancel = whenIdle(view, work);

    expect(requestIdleCallback).toHaveBeenCalledWith(expect.any(Function), { timeout: 2000 });
    (requestIdleCallback.mock.calls[0] as unknown as [() => void])[0]();
    expect(work).toHaveBeenCalledTimes(1);
    cancel();
    expect(cancelIdleCallback).toHaveBeenCalledWith(7);
  });

  it('waits 200 ms where the browser cannot say, and a cancel clears it', () => {
    vi.useFakeTimers();
    const work = vi.fn();
    const cancelled = vi.fn();

    whenIdle(window, work);
    const cancel = whenIdle(window, cancelled);
    cancel();
    vi.advanceTimersByTime(199);
    expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(work).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('loads the training routes and the player once, and hands back the same promise', async () => {
    const first = preloadPlayer();

    expect(preloadPlayer()).toBe(first);
    const [routes, player] = (await first) as [
      typeof import('../training/training.routes'),
      typeof import('../training/today-training'),
    ];
    expect(routes.trainingRoutes.some((route) => route.path === 'today')).toBe(true);
    expect(typeof player.TodayTraining).toBe('function');
  });
});
