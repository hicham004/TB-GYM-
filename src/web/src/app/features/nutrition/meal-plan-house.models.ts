import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api/api-error';
import type { HouseMealPlanListingView } from '../../core/api/generated';
import { numeric } from '../training/training-builder.models';

/**
 * A meal plan as the house offers it to its trainees, or offered once and withdrawn (NUT-020, MP4a). `offShelf`:
 * offered, but its newest published version lacks one of the four daily targets, so trainees don't see it.
 */
export interface HouseMealPlanOffer {
  readonly planId: string;
  readonly name: string;
  readonly suits: string;
  readonly shelfOrder: number | null;
  readonly isOffered: boolean;
  readonly offShelf: boolean;
  readonly version: number;
}

/** The server's limits on an offer (NUT-020); the count shows once this few characters are left. */
export const OFFER_LIMITS = { suits: 200, maxShelfOrder: 99, suitsNearEnd: 40 } as const;

export function toHouseMealPlanOffer(view: HouseMealPlanListingView): HouseMealPlanOffer {
  return {
    planId: view.mealPlanTemplateId,
    name: view.planName,
    suits: view.suits,
    shelfOrder: view.shelfOrder === null ? null : numeric(view.shelfOrder),
    isOffered: view.isOffered,
    offShelf: view.isOffered && view.offShelfCode !== null,
    version: numeric(view.version),
  };
}

/** What the sheet checks before sending, in the server's words. */
export function offerTermsErrors(suits: string, order: number | null): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  const line = suits.trim();
  if (line === '') {
    errors['suits'] = [$localize`Say in one line whom this meal plan suits.`];
  } else if (line.length > OFFER_LIMITS.suits) {
    errors['suits'] = [
      $localize`Keep whom it suits to ${OFFER_LIMITS.suits}:limit: characters or fewer.`,
    ];
  }
  if (
    order !== null &&
    (!Number.isInteger(order) || order < 1 || order > OFFER_LIMITS.maxShelfOrder)
  ) {
    errors['shelfOrder'] = [
      $localize`The order is a whole number from 1 to ${OFFER_LIMITS.maxShelfOrder}:max:.`,
    ];
  }
  return errors;
}

/** Why a Save was refused: under its field, or in the summary; the offers are read again when out of date. */
export interface OfferRefusal {
  readonly field: 'suits' | 'shelfOrder' | null;
  readonly message: string;
  readonly stale: boolean;
}

const CHANGED_MEANWHILE = () =>
  $localize`Someone changed this offer meanwhile. Check it, then save again.`;
const GONE = () =>
  $localize`This meal plan isn’t offered here any more. The offers have been read again.`;

function refusalBody(error: unknown): { code?: string } | null {
  return error instanceof HttpErrorResponse
    ? ((error.error as { code?: string } | null) ?? null)
    : null;
}

export function offerRefusal(error: unknown, offering: boolean): OfferRefusal {
  if (error instanceof HttpErrorResponse && error.status === 400) {
    const errors = (error.error as { errors?: Record<string, string[]> } | null)?.errors;
    for (const field of ['suits', 'shelfOrder'] as const) {
      const pascal = field.charAt(0).toUpperCase() + field.slice(1);
      const message = errors?.[field]?.[0] ?? errors?.[pascal]?.[0];
      if (message) return { field, message, stale: false };
    }
  }
  if (error instanceof HttpErrorResponse && error.status === 409) {
    if (refusalBody(error)?.code === 'concurrency_conflict') {
      return { field: null, message: CHANGED_MEANWHILE(), stale: true };
    }
  }
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return { field: null, message: GONE(), stale: true };
  }
  // Not published, or a daily target missing: the server's own sentence, in the summary.
  return {
    field: null,
    message: apiErrorMessage(
      error,
      offering
        ? $localize`The meal plan couldn’t be offered. Try again.`
        : $localize`Your changes couldn’t be saved. Try again.`,
    ),
    stale: false,
  };
}

/** Why Stop offering was refused; the offers are read again when out of date. */
export function stopRefusal(error: unknown): { message: string; stale: boolean } {
  if (error instanceof HttpErrorResponse && error.status === 409) {
    if (refusalBody(error)?.code === 'concurrency_conflict') {
      return { message: CHANGED_MEANWHILE(), stale: true };
    }
  }
  if (error instanceof HttpErrorResponse && error.status === 404) {
    return { message: GONE(), stale: true };
  }
  return {
    message: apiErrorMessage(error, $localize`The offer couldn’t be stopped. Try again.`),
    stale: false,
  };
}
