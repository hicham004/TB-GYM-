import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { ClientSelfStore, voiceOf } from '../../core/client-self/client-self.store';
import { FULL_SCREEN, REDESIGNED } from '../../core/theme/redesigned-route';

/**
 * Lets in a trainee of TB Gym's own space whom Max does not coach (the voice, from the profile kept or read now) and
 * sends anyone else to Today: a coach's client never meets the first run, a Max trainee keeps T4b's card, and an
 * unread profile guesses nothing. The server answers the first run's reads 404 to anyone else all the same.
 */
export const firstRunGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const profile = await inject(ClientSelfStore).read();
  return voiceOf(profile) === 'trainee' ? true : router.createUrlTree(['/']);
};

/**
 * The first run (the trainee fix plan's CX13c): after the password, one question with two ways, the questions one a
 * screen, and the reveal of their week. It fills the screen as the player does (no dock, no page margin) and follows
 * the person's mode; each screen's step is in the address (`?step=`). The title lives here, with the page, so the
 * first download carries none of it.
 */
export const firstRunRoutes: Routes = [
  {
    path: '',
    canActivate: [firstRunGuard],
    data: { ...FULL_SCREEN, ...REDESIGNED },
    title: $localize`Your first week | TB Gym`,
    loadComponent: () => import('./first-run').then((module) => module.FirstRunPage),
  },
];
