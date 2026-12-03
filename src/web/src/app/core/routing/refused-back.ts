import { ViewportScroller } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationSkipped,
  NavigationStart,
  Router,
  Scroll,
} from '@angular/router';

/**
 * A Back that a page refused ("Stay", or the player closing what was open on top of it) leaves the reader where
 * they were (CX05b). The router's computed resolution (app.config.ts) then moves the browser forward again to
 * the page that refused, which the router hears as a navigation to the address it already shows; with scroll
 * restoration on it answers that by scrolling to the top. The place, read once the refusal is known (any
 * question closed, so the page scrolls again), is put back after that scroll, before the next paint. Called
 * once, from the app's initializer.
 */
export function keepPlaceOnRefusedBack(): void {
  const router = inject(Router);
  const scroller = inject(ViewportScroller);
  let back = false;
  let kept: [number, number] | null = null;
  const subscription = router.events.subscribe((event) => {
    if (event instanceof NavigationStart) {
      back = event.navigationTrigger === 'popstate';
      kept = null;
    } else if (event instanceof NavigationCancel) {
      kept =
        back && event.code === NavigationCancellationCode.GuardRejected
          ? scroller.getScrollPosition()
          : null;
    } else if (event instanceof Scroll) {
      const place = kept;
      kept = null;
      // After the router's own scroll to the top, which hears the same event.
      if (place && event.routerEvent instanceof NavigationSkipped) {
        queueMicrotask(() => scroller.scrollToPosition(place, { behavior: 'instant' }));
      }
    }
  });
  inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
}
