import { computed, inject, Injectable } from '@angular/core';
import { AuthStore } from './auth.store';

/**
 * Hide my weight line (trainee fix plan CX42d; PRG-016, the lead's call L98): the account's own wish, as the theme and
 * the unit are, so it holds on every phone and after a sign-out. Read from the session, so a hidden line is hidden
 * from the first frame, and saved through `AuthStore`'s one queue for personal settings, as `AccountWeightUnit` saves
 * the unit. Only Progress uses it, so it stays out of the first download; the account itself lives in `AuthStore`.
 */
@Injectable({ providedIn: 'root' })
export class AccountWeightLine {
  private readonly auth = inject(AuthStore);

  /** Whether the person asked to hide their weight line; false while nobody is signed in. */
  readonly hidden = computed(() => this.auth.user()?.hidesWeightLine === true);

  /**
   * Saves the wish on the account. The session changes once the account answers, and only for the session that
   * asked; a failed save leaves it as it was and reaches the caller.
   */
  save(hidden: boolean): Promise<void> {
    return this.auth.updateWeightLine(hidden);
  }
}
