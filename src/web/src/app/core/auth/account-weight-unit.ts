import { computed, inject, Injectable } from '@angular/core';
import type { BodyweightUnit } from '../api/api.models';
import { AuthStore } from './auth.store';

/**
 * The account's kg or lb, as far as the person chose it (T4b; CLI-017, TRN-029 v3). Body weight and lifting
 * weights start in it once chosen; while it was never chosen the workout player asks (TRN-016), and the first
 * unit a person picks there becomes the account's. Only lazy screens use it, so it stays out of the first
 * download; the account itself lives in `AuthStore`.
 */
@Injectable({ providedIn: 'root' })
export class AccountWeightUnit {
  private readonly auth = inject(AuthStore);
  /** The account whose first pick is on its way, so a quick second tap sends nothing more. */
  private adopting: string | null = null;

  /** The unit the person chose, or null while nobody is signed in or the account never chose one. */
  readonly chosen = computed<BodyweightUnit | null>(() => {
    const user = this.auth.user();
    return user?.weightUnitChosen ? user.preferredWeightUnit : null;
  });

  /**
   * A unit picked inside a workout, or the unit of the starting weight a person finished their own set-up with
   * (CX45b1). While the account never chose one, the first is saved as the account's, once: nothing is sent once a
   * unit was chosen or while the first save is on its way. A failed save leaves the account as it was and is not
   * shown, since the workout keeps the pick and the starting weight its unit either way; a later pick tries again.
   */
  adopt(unit: BodyweightUnit): void {
    const user = this.auth.user();
    if (!user || user.weightUnitChosen || this.adopting === user.id) return;
    const account = user.id;
    this.adopting = account;
    void this.auth
      .updateWeightUnit(unit)
      .catch(() => undefined)
      .finally(() => {
        if (this.adopting === account) this.adopting = null;
      });
  }

  /**
   * The unit a person answered when asked (Today's first run). It is sent while the account never chose one,
   * even when it is the unit the account already holds, since sending is what marks it chosen; a unit already
   * chosen and unchanged sends nothing. The save's failure reaches the caller.
   */
  save(unit: BodyweightUnit): Promise<void> {
    const user = this.auth.user();
    if (!user) return Promise.resolve();
    if (user.weightUnitChosen && user.preferredWeightUnit === unit) return Promise.resolve();
    return this.auth.updateWeightUnit(unit);
  }
}
