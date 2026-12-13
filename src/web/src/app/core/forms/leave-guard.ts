import { inject } from '@angular/core';
import { Router, type CanDeactivateFn } from '@angular/router';
import { UnsavedWork } from './unsaved-work';

/**
 * What takes the person away from the session's pages: a sign-out drops what this phone keeps of them, a space switch
 * keeps it (the sets waiting to be sent, CX34b1).
 */
export type LeaveReason = 'sign-out' | 'switch';

/** A page that may hold work the server does not have yet. */
export interface HoldsUnsavedWork {
  /** Saves what it can, asks the person when that fails, and says whether the page may go; `why` when not a route. */
  canLeave(why?: LeaveReason): boolean | Promise<boolean>;
  /**
   * The browser's Back, before anything is asked: closes the sheet, question, menu or overlay on top of the
   * page, as its close button does, and says whether there was one. The page then stays (CX05b).
   */
  closeTopOnBack?(): boolean;
}

/**
 * Asks an editor before the router takes the person away from it, so unsaved work is never dropped
 * silently (plan §9). Typed structurally, so a routes file does not pull a lazy editor in.
 */
export const confirmSheetLeave: CanDeactivateFn<unknown> = () =>
  inject(UnsavedWork).confirmSheets();

export const confirmBeforeLeaving: CanDeactivateFn<HoldsUnsavedWork> = async (page) => {
  const work = inject(UnsavedWork);
  // A Back with something open over the page closes that one alone: the refused navigation keeps the page,
  // and the router's computed resolution (app.config.ts) keeps the history behind it whole.
  if (inject(Router).currentNavigation()?.trigger === 'popstate' && page.closeTopOnBack?.()) {
    return false;
  }
  return (await work.confirmSheets()) && (await page.canLeave());
};
