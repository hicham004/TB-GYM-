import { DOCUMENT } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/**
 * The custom property a page reads to keep a pinned element (the chat composer) above the dock at the
 * window's foot: the client's bar, or since UI plan R9.3a the coach's phone dock, which share it.
 */
export const CLIENT_TABS_BLOCK_SIZE = '--tb-client-tabs-block-size';

/**
 * Publishes its element's height on the document as the client's bar, and keeps it current: enlarged
 * or translated labels wrap the tabs onto a second row. Removed again when the element goes. The coach's
 * phone dock publishes the same (0 on a laptop, where it is not drawn). The bar carries it, and so do
 * the empty frame that stands in for the bar while the bar's file is on its way and the frame drawn
 * when that file could not be fetched, so a pinned element never reads zero under a client's bar (plan
 * R7.1a). It starts with the app, so it stays small and imports nothing of the bar's.
 */
@Directive({ selector: '[appClientTabsBlockSize]' })
export class ClientTabsBlockSize {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const root = inject(DOCUMENT).documentElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() =>
        root.style.setProperty(CLIENT_TABS_BLOCK_SIZE, `${host.getBoundingClientRect().height}px`),
      );
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => root.style.removeProperty(CLIENT_TABS_BLOCK_SIZE));
  }
}
