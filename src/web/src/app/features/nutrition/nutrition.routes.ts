import { Routes } from '@angular/router';
import { clientGuard, coachGuard } from '../../core/auth/auth.guards';
import { ownPage } from '../../core/auth/own-page';
import { confirmBeforeLeaving } from '../../core/forms/leave-guard';
import { REDESIGNED } from '../../core/theme/redesigned-route';

/** `/nutrition` typed (trainee fix plan CX03b): a client opens Meals; the staff keep Meal plans. */
export const ownNutritionPage = ownPage('/nutrition', (tenants) =>
  tenants.isClient() ? 'today' : 'plans',
);

export const nutritionRoutes: Routes = [
  {
    path: 'plans',
    canActivate: [coachGuard],
    title: $localize`Meal plans | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./meal-plan-list').then((module) => module.MealPlanList),
  },
  {
    // `new` opens an empty plan (`?draft=` reopens one not published yet); one route for both, so
    // publishing a new plan keeps the page.
    path: 'plans/:planId',
    canActivate: [coachGuard],
    canDeactivate: [confirmBeforeLeaving],
    title: $localize`Meal plan builder | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./meal-plan-builder').then((module) => module.MealPlanBuilder),
  },
  {
    path: 'recipes',
    canActivate: [coachGuard],
    title: $localize`Recipes | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./recipe-list').then((module) => module.RecipeList),
  },
  {
    // `new` opens an empty recipe; the first save moves the address to the recipe's own.
    path: 'recipes/:recipeId',
    canActivate: [coachGuard],
    canDeactivate: [confirmBeforeLeaving],
    title: $localize`Recipe | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./recipe-editor').then((module) => module.RecipeEditor),
  },
  {
    path: 'foods',
    canActivate: [coachGuard],
    title: $localize`Foods | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./food-list').then((module) => module.FoodList),
  },
  // The older Recipes and foods page's address, kept for bookmarks (R4.4c).
  { path: 'library', redirectTo: 'foods', pathMatch: 'full' },
  {
    path: 'today',
    canActivate: [clientGuard],
    title: $localize`Today's nutrition | TB Gym`,
    // Checked in dark in R4.4d, so the day and its recipe sheet share the person's mode.
    data: REDESIGNED,
    loadComponent: () => import('./today-nutrition').then((module) => module.TodayNutrition),
  },
  { path: '', redirectTo: ownNutritionPage, pathMatch: 'full' },
];
