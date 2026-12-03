import type { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Field messages shared by the signed-out forms. Each names what to do rather than what went wrong,
 * and restates the rule, because a field's error replaces its help text (docs/FRONTEND-DESIGN-SYSTEM.md).
 * They describe only what the browser can check; the server's own answers are shown as it words them.
 */
export function requiredReason(control: AbstractControl, message: string): string[] {
  return control.hasError('required') ? [message] : [];
}

export function emailReasons(control: AbstractControl): string[] {
  if (control.hasError('required')) return [$localize`Enter your email address.`];
  if (control.hasError('email')) {
    return [$localize`Enter an email address in the format name@example.com.`];
  }
  return [];
}

/**
 * Whether an address's domain holds a dot with at least two characters after the last one, as the
 * server's rule for a new address asks (`EmailAddressRule` v1, trainee fix plan CX07a): "rami@gmail"
 * can never receive the link a sign-up sends.
 */
export function hasRealDomain(address: string): boolean {
  const domain = address.slice(address.lastIndexOf('@') + 1);
  const lastDot = domain.lastIndexOf('.');
  return lastDot > 0 && domain.length - lastDot - 1 >= 2;
}

/**
 * A validator for an address a new account is made with (CX07a): `newEmail` while it has no real
 * domain. An empty box is left to `Validators.required`.
 */
export function newEmailAddress(control: AbstractControl): ValidationErrors | null {
  const address = String(control.value ?? '').trim();
  return address === '' || hasRealDomain(address) ? null : { newEmail: true };
}

/**
 * The messages for an address a new account is made with: the trainee's form and the coach's
 * registration (CX07a, the owner's D19), whose email boxes carry `newEmailAddress`. Sign-in, recovery
 * and the confirmation-link page keep `emailReasons`: an address that exists is taken as it is.
 */
export function newEmailReasons(control: AbstractControl): string[] {
  const reasons = emailReasons(control);
  if (reasons.length > 0) return reasons;
  return control.hasError('newEmail')
    ? [$localize`Enter an email address in the format name@example.com.`]
    : [];
}

/**
 * Matches the help under a new password. The server alone refuses a common password and one holding the
 * email's name (T2a2), in its own words.
 */
export function newPasswordReasons(control: AbstractControl): string[] {
  if (control.hasError('required') || control.hasError('minlength')) {
    return [$localize`Use at least 12 characters. A few words together work well.`];
  }
  return [];
}
