import { Injectable } from '@angular/core';

/** The navigation state Today hands the first run with, so the page knows it was handed over (CX13c item 2). */
export const HANDED_OVER = 'firstRunHandedOver';

/**
 * The navigation state Your answers' "Answer the questions" opens the first run with (CX13c item 9): it starts on its
 * first question, with no first screen behind it.
 */
export const ANSWER_AGAIN = 'firstRunAgain';

/**
 * Whether Today still hands a trainee to the first run in this visit (the trainee fix plan's CX13c, item 2): once a
 * hand-off found the first run no longer due, or the person chose "Go to Today", Today stays Today until the app is
 * opened again. Kept in memory only, for the account it was said for, so a sign-out or another account starts afresh.
 */
@Injectable({ providedIn: 'root' })
export class FirstRunVisit {
  private stayedFor: string | null = null;

  /** Today hands this account over no more in this visit. */
  stayOnToday(userId: string | null | undefined): void {
    this.stayedFor = userId ?? null;
  }

  /** Whether Today may hand this account to the first run. */
  mayHandOver(userId: string | null | undefined): boolean {
    return !userId || this.stayedFor !== userId;
  }
}
