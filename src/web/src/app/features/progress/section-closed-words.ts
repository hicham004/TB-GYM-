import type { FeatureAccessReason } from '../../core/api/generated';

/**
 * Why a section of Progress cannot be shown, in Progress's words: "you are not entitled to see this" and "nothing was
 * recorded" are different facts and must not look the same. A lift's page (the trainee fix plan's CX37b) says Training
 * closed in the same words, so both read them here. The server's reason may be any string; one it does not know is said
 * plainly.
 */
export function sectionClosedWords(reason: FeatureAccessReason | string): string {
  switch (reason) {
    case 'Expired':
      return $localize`This subscription has ended.`;
    case 'NotStarted':
      return $localize`This subscription has not started yet.`;
    case 'PaymentRequired':
      return $localize`This subscription is awaiting payment.`;
    case 'Paused':
      return $localize`This subscription is paused.`;
    case 'Cancelled':
      return $localize`This subscription was cancelled.`;
    case 'NoEntitlement':
      return $localize`This is not part of the current plan.`;
    default:
      return $localize`This section is not available.`;
  }
}
