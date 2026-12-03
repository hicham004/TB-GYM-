import { ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationSkipped,
  NavigationSkippedCode,
  NavigationStart,
  Router,
  Scroll,
  type Event as RouterEvent,
} from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepPlaceOnRefusedBack } from './refused-back';

/**
 * The router's events as the app hears them, and a window scrolled 640 px down. The router's own scroller is
 * not started under TestBed, so the test plays its part: its Scroll comes after a skipped navigation.
 */
function start() {
  const events = new Subject<RouterEvent>();
  let place: [number, number] = [0, 640];
  const scroller = {
    getScrollPosition: vi.fn(() => place),
    scrollToPosition: vi.fn((to: [number, number]) => (place = to)),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: { events } },
      { provide: ViewportScroller, useValue: scroller },
    ],
  });
  TestBed.runInInjectionContext(() => keepPlaceOnRefusedBack());
  /** The router moving the browser forward again, heard as the address it already shows. */
  const skipped = () =>
    new Scroll(
      new NavigationSkipped(3, '/editor', '', NavigationSkippedCode.IgnoredSameUrlNavigation),
      null,
      null,
    );
  /** The router's own answer to that, before the next turn: to the top of the page. */
  const scrollToTop = () => {
    scroller.scrollToPosition([0, 0]);
  };
  const turn = () => new Promise<void>((resolve) => queueMicrotask(resolve));
  return { events, scroller, skipped, scrollToTop, turn };
}

describe('keepPlaceOnRefusedBack (CX05b)', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('puts the reader back where they were after a Back a page refused', async () => {
    const { events, scroller, skipped, scrollToTop, turn } = start();

    events.next(new NavigationStart(2, '/other', 'popstate'));
    events.next(
      new NavigationCancel(2, '/other', 'Stay', NavigationCancellationCode.GuardRejected),
    );
    events.next(skipped());
    scrollToTop();
    await turn();

    expect(scroller.scrollToPosition).toHaveBeenLastCalledWith([0, 640], { behavior: 'instant' });
  });

  it('puts the place back once only, so a press of the open page later still goes to its top', async () => {
    const { events, scroller, skipped, turn } = start();

    events.next(new NavigationStart(2, '/other', 'popstate'));
    events.next(
      new NavigationCancel(2, '/other', 'Stay', NavigationCancellationCode.GuardRejected),
    );
    events.next(skipped());
    await turn();
    scroller.scrollToPosition.mockClear();

    events.next(skipped());
    await turn();
    expect(scroller.scrollToPosition).not.toHaveBeenCalled();
  });

  it('leaves the router alone for a link a page refused, a redirect and a Back that went through', async () => {
    const { events, scroller, skipped, turn } = start();

    events.next(new NavigationStart(2, '/other', 'imperative'));
    events.next(
      new NavigationCancel(2, '/other', 'Stay', NavigationCancellationCode.GuardRejected),
    );
    events.next(skipped());

    events.next(new NavigationStart(3, '/other', 'popstate'));
    events.next(new NavigationCancel(3, '/other', '', NavigationCancellationCode.Redirect));
    events.next(skipped());

    events.next(new NavigationStart(4, '/other', 'popstate'));
    const end = new NavigationEnd(4, '/other', '/other');
    events.next(end);
    events.next(new Scroll(end, null, null));
    await turn();

    expect(scroller.scrollToPosition).not.toHaveBeenCalled();
  });
});
