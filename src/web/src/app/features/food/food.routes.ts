import { inject, Injector } from '@angular/core';
import { type CanActivateFn, Router, Routes } from '@angular/router';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { confirmSheetLeave } from '../../core/forms/leave-guard';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { REDESIGNED } from '../../core/theme/redesigned-route';

/**
 * Food is a trainee's of TB Gym's own space, Free, Pro and Max (the trainee fix plan's CX17b1): the open membership is
 * the house's and the profile is self-directed. Any other client, a profile that could not be read included, goes to
 * Meals, and the staff to Meal plans; someone with no role goes to Today. A coach's client is never asked for a
 * profile. Presentation only: every food route of the API makes its own decision (NUT-016).
 */
export const traineeFoodGuard: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  const router = inject(Router);
  const injector = inject(Injector);
  await auth.initialize();
  if (tenants.canCoach()) return router.createUrlTree(['/nutrition', 'plans']);
  if (!tenants.isClient()) return router.createUrlTree(['/']);
  const trainee =
    tenants.selectedMembership()?.isHouse === true &&
    (
      await injector
        .get(ClientSelfStore)
        .read()
        .catch(() => null)
    )?.selfDirected === true;
  return trainee ? true : router.createUrlTree(['/nutrition', 'today']);
};

export const foodRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canActivate: [traineeFoodGuard],
    // Typed work in the add sheet is asked about before the router takes the page away.
    canDeactivate: [confirmSheetLeave],
    title: $localize`Food | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./food-page').then((module) => module.FoodPage),
  },
  {
    // TB Gym's meal plans for its trainee (MP4e, NUT-021): the closest to their target first. Under Food's path, so
    // Food stays the lit place; the same door decides, and the API its own.
    path: 'plans',
    canActivate: [traineeFoodGuard],
    title: $localize`Meal plans | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./food-plans').then((module) => module.FoodPlans),
  },
  {
    // One plan's page (MP4e): its facts, notes, allergens, what a day looks like, and Start.
    path: 'plans/:listingId',
    canActivate: [traineeFoodGuard],
    title: $localize`Meal plan | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./food-plan-page').then((module) => module.FoodPlanPage),
  },
];
