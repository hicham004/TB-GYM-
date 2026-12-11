import { inject, Injector } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { clientGuard, coachGuard } from '../../core/auth/auth.guards';
import { AuthStore } from '../../core/auth/auth.store';
import { ownPage } from '../../core/auth/own-page';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { confirmBeforeLeaving, confirmSheetLeave } from '../../core/forms/leave-guard';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { FULL_SCREEN, REDESIGNED } from '../../core/theme/redesigned-route';

/** `/training` typed (trainee fix plan CX03b): a client opens their own Training; the staff keep Programs. */
export const ownTrainingPage = ownPage('/training', (tenants) =>
  tenants.isClient() ? 'program' : 'programs',
);

/**
 * Programs is the staff's (CX03b). A client who types it opens TB Gym's programs as a self-directed trainee of
 * TB Gym's own space, and Training otherwise, a profile that could not be read included; someone with no role
 * goes to Today, as before. A coach's client is never asked for a profile.
 */
export const programsOrOwnTraining: CanActivateFn = async () => {
  const auth = inject(AuthStore);
  const tenants = inject(TenantStore);
  const router = inject(Router);
  const injector = inject(Injector);
  await auth.initialize();
  if (tenants.canCoach()) return true;
  if (!tenants.isClient()) return router.createUrlTree(['/']);
  const trainee =
    tenants.selectedMembership()?.isHouse === true &&
    (await injector.get(ClientSelfStore).read())?.selfDirected === true;
  return router.createUrlTree(['/training', trainee ? 'house-programs' : 'program']);
};

export const trainingRoutes: Routes = [
  {
    path: 'programs',
    canActivate: [programsOrOwnTraining],
    // The house's list of programs for trainees edits in sheets (notes plan N9c4).
    canDeactivate: [confirmSheetLeave],
    title: $localize`Programs | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./program-list').then((module) => module.ProgramList),
  },
  {
    // `new` opens an empty program (`?draft=` reopens one not published yet); one route for both,
    // so publishing a new program keeps the page.
    path: 'programs/:templateId',
    canActivate: [coachGuard],
    canDeactivate: [confirmBeforeLeaving],
    title: $localize`Program builder | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./program-builder').then((module) => module.ProgramBuilder),
  },
  {
    path: 'exercises',
    canActivate: [coachGuard],
    canDeactivate: [confirmBeforeLeaving],
    title: $localize`Exercises | TB Gym`,
    // The library follows the coach's mode (C10, R5.1b).
    data: REDESIGNED,
    loadComponent: () => import('./exercise-library').then((module) => module.ExerciseLibrary),
  },
  {
    path: 'program',
    canActivate: [clientGuard],
    // A routine's name typed in Rename and not saved is asked about before it is left (T10b).
    canDeactivate: [confirmSheetLeave],
    title: $localize`Training | TB Gym`,
    // The client's Training follows their mode (M3, checked in dark in R5.4b).
    data: REDESIGNED,
    loadComponent: () => import('./training-program').then((module) => module.TrainingProgram),
  },
  {
    path: 'today',
    canActivate: [clientGuard],
    // Sets changed but not logged, or a note not sent, are asked about before they are left (WEA-1).
    canDeactivate: [confirmBeforeLeaving],
    title: $localize`Today's training | TB Gym`,
    // The player fills the screen: no tab bar over Finish, as in the prototype (R5.4a). It draws
    // itself dark in either mode (R5.3e); the exercise video sheet over it follows the person's.
    data: { ...FULL_SCREEN, ...REDESIGNED },
    loadComponent: () => import('./today-training').then((module) => module.TodayTraining),
  },
  {
    // Any workout of the client's, as it was done (trainee fix plan T9c, on T9a's read): opened from Training's
    // history, under the tab bar with Training the tab in use. A finished workout of one's own is removed and
    // its logged sets corrected here, so a correction typed and not saved is asked about before it is left.
    path: 'workouts/:workoutId',
    canActivate: [clientGuard],
    canDeactivate: [confirmSheetLeave],
    title: $localize`Workout | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./past-workout').then((module) => module.PastWorkoutPage),
  },
  {
    // TB Gym's exercise pool for a client of the house (notes plan N9b4, LIB-006): browsed, searched and
    // filtered, each exercise with its demo playing; the server answers 404 in any other space. It
    // follows the person's mode, under the tab bar (Training stays the tab in use). The trainee's own
    // exercises are edited there in a sheet (T11b), which asks before typed work is left.
    path: 'pool',
    canActivate: [clientGuard],
    canDeactivate: [confirmSheetLeave],
    title: $localize`Exercises | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./exercise-pool').then((module) => module.ExercisePool),
  },
  {
    // One exercise of the pool: its demo, what it works and how it is done, and a workout started with it.
    path: 'pool/:exerciseId',
    canActivate: [clientGuard],
    title: $localize`Exercise | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./pool-exercise').then((module) => module.PoolExercise),
  },
  {
    // TB Gym's programs for a self-directed trainee of the house (notes plan N9c4, TRN-034): whom each suits, a
    // sample week, the maxes it reads, and Start under a Pro+ pass. The server answers 404 for anyone else.
    path: 'house-programs',
    canActivate: [clientGuard],
    canDeactivate: [confirmSheetLeave],
    title: $localize`Programs | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./house-programs').then((module) => module.HousePrograms),
  },
  {
    // One program of TB Gym's, read before starting or paying (trainee fix plan CX20b7, TRN-046): week 1 in full, the
    // later weeks in one sentence, the house's words and six questions; since CX20b8 its price and its foot, whose
    // "Start this program" opens the start sheet, which asks before typed numbers are left. The server answers 404 for
    // anyone but a self-directed trainee of the house. Under the shelf's path, so Programs stays the lit place.
    path: 'house-programs/:listingId',
    canActivate: [clientGuard],
    canDeactivate: [confirmSheetLeave],
    title: $localize`Program | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./house-program-page').then((module) => module.HouseProgramPage),
  },
  {
    // A session of TB Gym's program before it starts (trainee fix plan CX11b1, TRN-038): its moves with their sets,
    // reps and rest, and Start. The server answers 404 for anyone but its self-directed trainee. Training stays the
    // lit place: only the shelf's own path lights Programs.
    path: 'house-sessions/:sessionId',
    canActivate: [clientGuard],
    title: $localize`Session | TB Gym`,
    data: REDESIGNED,
    loadComponent: () => import('./house-session').then((module) => module.HouseSessionPage),
  },
  { path: '', redirectTo: ownTrainingPage, pathMatch: 'full' },
];
