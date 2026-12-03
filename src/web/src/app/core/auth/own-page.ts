import { inject } from '@angular/core';
import { type RedirectFunction, Router } from '@angular/router';
import { TenantStore } from '../tenancy/tenant.store';
import { AuthStore } from './auth.store';
import { signInAfter } from './session-expiry';

/**
 * A section's bare address typed (trainee fix plan CX03b): `pick` chooses the reader's own page by their role. A
 * redirect runs before the parent's sign-in guard, so a visitor signed out goes to sign-in from here and comes back
 * to `typed`, to be chosen for once they are known (a client never lands on the staff's page after signing in).
 */
export function ownPage(typed: string, pick: (tenants: TenantStore) => string): RedirectFunction {
  return async () => {
    const auth = inject(AuthStore);
    const tenants = inject(TenantStore);
    const router = inject(Router);
    await auth.initialize();
    return auth.user() && !auth.ended() ? pick(tenants) : signInAfter(router, typed, auth.ended());
  };
}
