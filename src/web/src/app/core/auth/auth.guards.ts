import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthStore } from './auth.store';
import { signInAfter } from './session-expiry';
import { TenantStore } from '../tenancy/tenant.store';

/** A session that ended (WEB-1) goes to sign-in too, with the sentence that says why. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  await auth.initialize();
  return auth.user() && !auth.ended() ? true : signInAfter(router, state.url, auth.ended());
};

/**
 * For a page anyone may open that draws differently for a visitor and for someone signed in, such as
 * the not-found page: it waits for the session's answer, so the page never shows the other one first.
 */
export const sessionKnownGuard: CanActivateFn = async () => {
  await inject(AuthStore).initialize();
  return true;
};

export const publicHomeGuard: CanMatchFn = async () => {
  const auth = inject(AuthStore);
  await auth.initialize();
  return !auth.user();
};

/**
 * A session that ended is cleared here, once the person has left their page: the leave guards have
 * already run by now, so typed work was offered before the sheets close with the session.
 */
export const signedOutGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  await auth.initialize();
  if (auth.ended()) {
    auth.expire();
    return true;
  }
  return auth.user() ? router.createUrlTree(['/']) : true;
};

export const coachGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  const router = inject(Router);
  await auth.initialize();
  return tenants.canCoach() ? true : router.createUrlTree(['/']);
};

export const ownerGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  const router = inject(Router);
  await auth.initialize();
  return tenants.isOwner() ? true : router.createUrlTree(['/']);
};

/**
 * Matches a route for the open workspace's owner only, so a route at the same address can serve the
 * rest of the staff (critique B3a: the owner's Team, and the read-only one a coach opens).
 */
export const ownerMatchGuard: CanMatchFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  await auth.initialize();
  return tenants.isOwner();
};

/**
 * Matches a route of TB Gym's own space alone (the chosen membership's `isHouse`), such as the first weeks
 * (trainee fix plan CX23b): typed in any other space it falls through to the not-found page. A visitor
 * matches, so `authGuard` sends them to sign in and back.
 */
export const houseMatchGuard: CanMatchFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  await auth.initialize();
  return auth.user() === null || tenants.selectedMembership()?.isHouse === true;
};

/**
 * A page every member of the chosen workspace has, whatever their role: Messages and Notifications. Someone
 * with no role there, such as a client who left or whose coaching ended, goes to Today, which tells them so,
 * as every other page does (audit COACH-14); the API would refuse them on these pages anyway.
 */
export const memberGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  const router = inject(Router);
  await auth.initialize();
  return tenants.canCoach() || tenants.isClient() ? true : router.createUrlTree(['/']);
};

export const clientGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  const router = inject(Router);
  await auth.initialize();
  return tenants.isClient() ? true : router.createUrlTree(['/']);
};
