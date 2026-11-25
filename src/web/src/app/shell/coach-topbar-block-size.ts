import { DOCUMENT } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** The custom property a sticky page element (the chat thread header) reads to sit below the bar. */
export const TOPBAR_BLOCK_SIZE = '--tb-topbar-block-size';

/**
 * Publishes its element's height on the document as the coach's top bar, and keeps it current: the bar
 * grows when text is enlarged or translated, so its height is measured, not assumed. Removed again when
 * the element goes, so a client's pages read zero. The bar carries it, and so do the empty frame that
 * stands in for the bar while the coach shell's file is on its way and the frame drawn when that file
 * could not be fetched, so a sticky element never slides under a coach's bar (UI plan R9.1a). Below 1024 px
 * the bar and its frames are not drawn (R9.3b): a bar hidden as the window narrows publishes zero, and one
 * never drawn publishes nothing, so a reader's fallback of zero holds. It starts with the app, so it stays
 * small and imports nothing of the shell's.
 */
@Directive({ selector: '[appCoachTopbarBlockSize]' })
export class CoachTopbarBlockSize {
  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const root = inject(DOCUMENT).documentElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() =>
        root.style.setProperty(TOPBAR_BLOCK_SIZE, `${host.getBoundingClientRect().height}px`),
      );
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
    destroyRef.onDestroy(() => root.style.removeProperty(TOPBAR_BLOCK_SIZE));
  }
}
