import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { button } from '../../../testing/dom';
import { ApiClient } from '../../core/api/api-client';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { RestClock, type RestOwner } from './rest-clock';
import { REST_CARD_ROOM, RestTimer } from './rest-timer';

const LOWER_A: RestOwner = {
  sessionId: 'session-1',
  name: 'Lower A',
  exercise: 'exercise-performance-1',
  own: false,
};

/**
 * The player's rest card (UI plan R7.3): it draws the rest's clock (rest-clock.spec.ts covers the clock
 * itself), picks a running rest up when the player opens, and says "Rest is over" only for a rest that
 * ran out with it on screen.
 */
describe('RestTimer', () => {
  let fixture: ComponentFixture<RestTimer>;
  let host: HTMLElement;
  let clock: RestClock;

  beforeEach(() => {
    Object.defineProperty(navigator, 'vibrate', { value: vi.fn(() => true), configurable: true });
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: {} },
        { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-1') } },
      ],
    });
    clock = TestBed.inject(RestClock);
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
    delete (navigator as { vibrate?: unknown }).vibrate;
    TestBed.resetTestingModule();
  });

  /** The card, drawn as the player opens. */
  function draw(): void {
    fixture = TestBed.createComponent(RestTimer);
    host = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  /** The card, drawn; timers faked after the first render, or later tests wait forever. */
  function open(): void {
    draw();
    vi.useFakeTimers();
  }

  function pass(milliseconds: number): void {
    vi.advanceTimersByTime(milliseconds);
    fixture.detectChanges();
  }

  const timer = () => host.querySelector('[role="timer"]');
  const live = () => host.querySelector('[aria-live="polite"]')?.textContent?.trim() ?? '';

  it('counts down, then says the rest is over on screen and to a screen reader, once', () => {
    open();
    clock.start(60, LOWER_A);
    fixture.detectChanges();
    expect(timer()?.textContent).toContain('1:00');

    pass(30_000);
    expect(timer()?.textContent).toContain('0:30');
    expect(live()).toBe('');

    pass(30_000);
    expect(timer()).toBeNull();
    expect(host.textContent).toContain('Rest is over');
    expect(host.textContent).toContain('Next set when you’re ready.');
    expect(live()).toBe('Rest is over.');

    pass(6_000);
    expect(host.textContent).not.toContain('Rest is over');
    expect(live()).toBe('');
  });

  it('ends a skipped rest without a word', () => {
    open();
    clock.start(60, LOWER_A);
    fixture.detectChanges();

    button(host, 'Skip').click();
    pass(61_000);

    expect(timer()).toBeNull();
    expect(host.textContent).not.toContain('Rest is over');
    expect(live()).toBe('');
    expect(clock.remaining()).toBe(0);
  });

  it('adds fifteen seconds to the rest in progress', () => {
    open();
    clock.start(60, LOWER_A);
    fixture.detectChanges();
    button(host, '+15 s').click();

    pass(60_000);
    expect(timer()?.textContent).toContain('0:15');

    pass(15_000);
    expect(host.textContent).toContain('Rest is over');
  });

  it('takes Rest is over away at once on Dismiss', () => {
    open();
    clock.start(10, LOWER_A);
    pass(10_000);
    button(host, 'Dismiss').click();
    fixture.detectChanges();
    expect(host.textContent).not.toContain('Rest is over');
    expect(clock.over()).toBe(false);
  });

  /** WCAG 2.4.11: a control focused at the foot of the page scrolls clear of the card. */
  it('keeps room for the card at the foot of the page while it shows', () => {
    const root = document.documentElement;
    open();
    clock.start(10, LOWER_A);
    fixture.detectChanges();
    expect(root.style.scrollPaddingBlockEnd).toBe('8rem');

    pass(10_000);
    expect(root.style.scrollPaddingBlockEnd).toBe('8rem');

    pass(6_000);
    expect(root.style.scrollPaddingBlockEnd).toBe('');
  });

  /** Enlarged text wraps the card's buttons onto a line of their own: the room follows its height. */
  it('asks for more room at the foot when the card grows taller, and gives it back as it goes', () => {
    const root = document.documentElement;
    const watched: { card: Element; heard: () => void }[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly heard: () => void) {}
        observe(card: Element): void {
          watched.push({ card, heard: this.heard });
        }
        disconnect(): void {
          watched.splice(0);
        }
      },
    );
    try {
      open();
      clock.start(10, LOWER_A);
      fixture.detectChanges();
      const card = timer() as HTMLElement;
      expect(watched.map((entry) => entry.card)).toEqual([card]);
      Object.defineProperty(card, 'offsetHeight', { value: 180, configurable: true });
      card.style.bottom = '16px';
      watched[0].heard();
      fixture.detectChanges();
      expect(root.style.getPropertyValue(REST_CARD_ROOM)).toBe('196px');
      expect(root.style.scrollPaddingBlockEnd).toBe('max(8rem, 212px)');

      pass(16_000);
      expect(timer()).toBeNull();
      expect(root.style.getPropertyValue(REST_CARD_ROOM)).toBe('');
      expect(root.style.scrollPaddingBlockEnd).toBe('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('goes quietly when the player stops the rest, as at the end of the workout', () => {
    open();
    clock.start(30, LOWER_A);
    fixture.detectChanges();

    clock.stop();
    pass(31_000);

    expect(timer()).toBeNull();
    expect(host.textContent).not.toContain('Rest is over');
  });

  it('picks a running rest up when the player opens, where the clock says', () => {
    vi.useFakeTimers();
    clock.start(90, LOWER_A);
    vi.advanceTimersByTime(25_000);

    draw();
    expect(timer()?.textContent).toContain('1:05');
    expect(document.documentElement.style.scrollPaddingBlockEnd).toBe('8rem');
    pass(5_000);
    expect(timer()?.textContent).toContain('1:00');
    button(host, 'Skip').click();
    fixture.detectChanges();
    expect(clock.remaining()).toBe(0);
  });

  /** "Rest is over" is said once: by the dock when the rest ran out on another page. */
  it('shows a rest that ran out on another page inside the six seconds, and says nothing', () => {
    vi.useFakeTimers();
    clock.start(20, LOWER_A);
    vi.advanceTimersByTime(22_000);

    draw();
    expect(host.textContent).toContain('Rest is over');
    expect(live()).toBe('');
    pass(4_000);
    expect(host.textContent).not.toContain('Rest is over');
  });

  /** And a card drawn again after the player said it (out and back inside the six seconds) is still. */
  it('says nothing again when the player is opened again inside the six seconds', () => {
    open();
    clock.start(10, LOWER_A);
    pass(10_000);
    expect(live()).toBe('Rest is over.');
    fixture.destroy();

    draw();
    expect(host.textContent).toContain('Rest is over');
    expect(live()).toBe('');
  });
});
