import { Routes } from '@angular/router';
import { confirmBeforeLeaving, confirmSheetLeave } from './core/forms/leave-guard';
import {
  authGuard,
  clientGuard,
  coachGuard,
  houseMatchGuard,
  memberGuard,
  ownerGuard,
  ownerMatchGuard,
  publicHomeGuard,
  sessionKnownGuard,
  signedOutGuard,
} from './core/auth/auth.guards';
import { HOUSE_BRAND, REDESIGNED, WEBSITE_PAGE } from './core/theme/redesigned-route';
import { devRoutes } from './dev/dev-routes';
import { platformAdminGuard } from './features/platform-admin/platform-admin.guard';

/** The homepage's title, at its own address and at `/about`. */
const HOME_TITLE = $localize`TB Gym: coach both sides of the week`;

export const routes: Routes = [
  {
    path: 'auth',
    canActivateChild: [signedOutGuard],
    loadChildren: () => import('./features/auth/auth.routes').then((module) => module.authRoutes),
  },
  {
    // For a client's and a coach's link alike, so the title names neither (audit COACH-6).
    path: 'invite',
    title: $localize`Invitation | TB Gym`,
    loadComponent: () =>
      import('./features/invitations/accept-invitation').then((module) => module.AcceptInvitation),
  },
  {
    path: '',
    pathMatch: 'full',
    canMatch: [publicHomeGuard],
    title: HOME_TITLE,
    loadComponent: () => import('./features/home/home').then((module) => module.Home),
  },
  {
    // The website from inside the app (notes plan N2): the homepage again at an address that also
    // opens for someone signed in, who gets Today at `/`. It waits for the session's answer, so the
    // page never draws a visitor's header first; no shell is drawn around it (`WEBSITE_PAGE`), it is
    // not rendered ahead of time, it asks search engines to show the homepage's own address instead,
    // and it counts no visit.
    path: 'about',
    canActivate: [sessionKnownGuard],
    title: HOME_TITLE,
    data: WEBSITE_PAGE,
    loadComponent: () => import('./features/home/home').then((module) => module.Home),
  },
  {
    // What changed, from src/content/changelog.md at build time (UI plan R6.2f); rendered ahead of
    // time like the homepage, and open to anyone, signed in or not.
    path: 'changelog',
    title: $localize`What changed | TB Gym`,
    loadComponent: () =>
      import('./features/changelog/changelog').then((module) => module.Changelog),
  },
  {
    // A published legal document (audit INV-3), linked from registration and an invitation, open to
    // anyone signed in or not; its own name becomes the title once it is read.
    path: 'legal/:documentId',
    title: $localize`Legal document | TB Gym`,
    loadComponent: () =>
      import('./features/legal/legal-document').then((module) => module.LegalDocument),
  },
  {
    // TB Gym's own sign-up for people with no coach (notes plan N9a2, ADR 0041): where it stands, and the
    // form. It opens for a visitor and for someone signed in, who signs up with their own account, so it
    // waits for the session's answer; drawn in TB Gym's colours. The page is rendered ahead of time for a
    // visitor (trainee fix plan CX06a, app.routes.server.ts); the form never is.
    path: 'train',
    canActivate: [sessionKnownGuard],
    data: HOUSE_BRAND,
    loadChildren: () =>
      import('./features/train/train.routes').then((module) => module.trainRoutes),
  },
  {
    path: '',
    pathMatch: 'full',
    canActivate: [authGuard],
    // A coach's Today (R3.2) and a client's Today, both in the person's mode (the client's since R5.4b).
    title: $localize`Today | TB Gym`,
    data: REDESIGNED,
    loadComponent: () =>
      import('./features/dashboard/dashboard').then((module) => module.Dashboard),
  },
  {
    // What the month brought in, beside the last (critique B10d), opened from Today's This month.
    path: 'month',
    canActivate: [authGuard, coachGuard],
    data: REDESIGNED,
    title: $localize`This month | TB Gym`,
    loadComponent: () => import('./features/month/month').then((module) => module.ThisMonth),
  },
  {
    // The house's first weeks (trainee fix plan CX23b, CLI-030), opened from This month: the house's Owner
    // alone. Typed in any other space it is the not-found page; a house Coach goes to Today.
    path: 'month/first-weeks',
    canMatch: [houseMatchGuard],
    canActivate: [authGuard, ownerGuard],
    data: REDESIGNED,
    title: $localize`First weeks | TB Gym`,
    loadComponent: () => import('./features/month/first-weeks').then((module) => module.FirstWeeks),
  },
  {
    path: 'clients',
    canActivate: [authGuard, coachGuard],
    loadChildren: () =>
      import('./features/clients/clients.routes').then((module) => module.clientRoutes),
  },
  {
    path: 'invitations',
    canActivate: [authGuard, coachGuard],
    // Its Invite a client sheet asks before Browser Back drops what was typed (audit COACH-1).
    canDeactivate: [confirmSheetLeave],
    // Rebuilt in R5.3a: follows the coach's mode, invites in a sheet.
    data: REDESIGNED,
    title: $localize`Invitations | TB Gym`,
    loadComponent: () =>
      import('./features/invitations/invitations').then((module) => module.Invitations),
  },
  {
    path: 'products',
    canDeactivate: [confirmSheetLeave],
    canActivate: [authGuard, coachGuard],
    title: $localize`Plans you sell | TB Gym`,
    // Plans you sell follows the coach's mode (C8, R5.1a).
    data: REDESIGNED,
    loadComponent: () => import('./features/commercial/products').then((module) => module.Products),
  },
  {
    path: 'training',
    canActivate: [authGuard],
    loadChildren: () =>
      import('./features/training/training.routes').then((module) => module.trainingRoutes),
  },
  {
    path: 'nutrition',
    canActivate: [authGuard],
    loadChildren: () =>
      import('./features/nutrition/nutrition.routes').then((module) => module.nutritionRoutes),
  },
  {
    // A trainee's food log (the trainee fix plan's CX17b1): its guard and page in their own lazy file.
    path: 'food',
    canActivate: [authGuard],
    loadChildren: () => import('./features/food/food.routes').then((module) => module.foodRoutes),
  },
  {
    // Get help (the trainee fix plan's CX17b1): any client's, linked from Food's foot and, in TB Gym's own space, Me.
    path: 'get-help',
    canActivate: [authGuard, clientGuard],
    data: REDESIGNED,
    title: $localize`Get help | TB Gym`,
    loadComponent: () => import('./features/food/get-help').then((module) => module.GetHelpPage),
  },
  {
    path: 'checkins',
    canActivate: [authGuard],
    loadChildren: () =>
      import('./features/checkins/checkins.routes').then((module) => module.checkInRoutes),
  },
  {
    // Both sides of a conversation are active members of the workspace, whatever their role, so this
    // asks only for a role there; someone who has none is told so on Today (audit COACH-14). Who may
    // open which conversation is an explicit participant row the API checks, and a route guard could
    // never stand in for it.
    path: 'messages',
    canActivate: [authGuard, memberGuard],
    // The chat follows dark mode for coaches and clients alike (C6, M7; checked in R3.5b).
    data: REDESIGNED,
    loadChildren: () =>
      import('./features/messaging/messages.routes').then((module) => module.messagingRoutes),
  },
  {
    // Every active member of a workspace has an inbox, whatever their role, so this asks only for a
    // role there rather than a particular one (audit COACH-14).
    path: 'notifications',
    canActivate: [authGuard, memberGuard],
    loadChildren: () =>
      import('./features/notifications/notifications.routes').then(
        (module) => module.notificationRoutes,
      ),
  },
  {
    // Rebuilt in R5.3b: the first run is a few short steps and later it is the answers as cards. A step
    // that is half typed asks before the router, a workspace switch or a sign-out drops it.
    path: 'profile',
    canActivate: [authGuard, clientGuard],
    canDeactivate: [confirmBeforeLeaving],
    data: REDESIGNED,
    title: $localize`My profile | TB Gym`,
    loadComponent: () =>
      import('./features/profile/client-profile').then((module) => module.ClientProfilePage),
  },
  {
    // The first run (trainee fix plan CX13c): Today hands a trainee of TB Gym's own space to it while it is due.
    // Its own guard, title and full-screen mark are in its lazy route file.
    path: 'start',
    canActivate: [authGuard, clientGuard],
    loadChildren: () =>
      import('./features/first-run/first-run.routes').then((module) => module.firstRunRoutes),
  },
  {
    // The client's own reading of their plan (critique B10a), from Me.
    path: 'plan',
    canActivate: [authGuard, clientGuard],
    data: REDESIGNED,
    title: $localize`My plan | TB Gym`,
    loadComponent: () =>
      import('./features/account/client-plan').then((module) => module.ClientPlanPage),
  },
  {
    path: 'me',
    canActivate: [authGuard, clientGuard],
    // Rebuilt on brand v2 in R2.5c, so it follows the person's light or dark choice, which is made here.
    data: REDESIGNED,
    title: $localize`Me | TB Gym`,
    loadComponent: () =>
      import('./features/account/client-account').then((module) => module.ClientAccount),
  },
  {
    // Progress follows the client's mode (R5.3c): its Log weight sheet opens over the page.
    path: 'progress/dashboard',
    canDeactivate: [confirmSheetLeave],
    canActivate: [authGuard, clientGuard],
    data: REDESIGNED,
    title: $localize`My progress dashboard | TB Gym`,
    loadComponent: () =>
      import('./features/progress/progress-dashboard').then(
        (module) => module.ProgressDashboardView,
      ),
  },
  {
    // A lift's own page (trainee fix plan CX37b, L379): under Progress, so its tab stays lit and Back returns there.
    path: 'progress/lifts/:exerciseId',
    canActivate: [authGuard, clientGuard],
    data: REDESIGNED,
    title: $localize`Lift | TB Gym`,
    loadComponent: () =>
      import('./features/progress/lift-history').then((module) => module.LiftHistoryPage),
  },
  {
    // Weight, measurements and photos (R5.3c); `?tab=` names the one that opens.
    path: 'progress',
    canDeactivate: [confirmSheetLeave],
    canActivate: [authGuard, clientGuard],
    data: REDESIGNED,
    title: $localize`Your entries | TB Gym`,
    loadComponent: () =>
      import('./features/progress/progress-entries').then((module) => module.ProgressEntries),
  },
  {
    // The coach's brand (R3.5a, plan §3.1), a Settings page beside the coaching space's details. Leaving
    // with changes asks first, as Name and region does (audit COACH-1).
    path: 'workspace/brand',
    canActivate: [authGuard, ownerGuard],
    canDeactivate: [confirmBeforeLeaving],
    data: REDESIGNED,
    title: $localize`Brand | TB Gym`,
    loadComponent: () =>
      import('./features/workspace/workspace-brand').then((module) => module.WorkspaceBrand),
  },
  {
    // How calories are counted and the AI allowance (R4.4c), a Settings page; the API is the owner's too.
    // Leaving with changes asks first (audit COACH-1).
    path: 'workspace/nutrition',
    canActivate: [authGuard, ownerGuard],
    canDeactivate: [confirmBeforeLeaving],
    data: REDESIGNED,
    title: $localize`Nutrition settings | TB Gym`,
    loadComponent: () =>
      import('./features/workspace/workspace-nutrition').then(
        (module) => module.WorkspaceNutrition,
      ),
  },
  {
    // The notices TB Gym gave up delivering (audit INV-4), a Settings page; the API is the owner's too.
    path: 'workspace/undelivered-notices',
    canActivate: [authGuard, ownerGuard],
    data: REDESIGNED,
    title: $localize`Undelivered notices | TB Gym`,
    loadComponent: () =>
      import('./features/workspace/undelivered-notices').then(
        (module) => module.UndeliveredNotices,
      ),
  },
  {
    // Settings › Name and region (R5.2a): rebuilt in the Settings layout, asks before changes are lost.
    path: 'workspace',
    canActivate: [authGuard, ownerGuard],
    canDeactivate: [confirmBeforeLeaving],
    data: REDESIGNED,
    title: $localize`Name and region | TB Gym`,
    loadComponent: () =>
      import('./features/workspace/workspace-settings').then((module) => module.WorkspaceSettings),
  },
  {
    path: 'team',
    // The owner's Team, from the sidebar; the rest of the staff match the read-only one below.
    canMatch: [ownerMatchGuard],
    canActivate: [authGuard, ownerGuard],
    // Its Invite a coach sheet asks before Browser Back drops what was typed (audit COACH-1).
    canDeactivate: [confirmSheetLeave],
    data: REDESIGNED,
    title: $localize`Team | TB Gym`,
    loadComponent: () => import('./features/team/team').then((module) => module.Team),
  },
  {
    // A coach's Team (critique B3a), from their Settings: who coaches here, read-only.
    path: 'team',
    canActivate: [authGuard, coachGuard],
    data: REDESIGNED,
    title: $localize`Team | TB Gym`,
    loadComponent: () => import('./features/team/team-roster').then((module) => module.TeamRoster),
  },
  {
    path: 'billing',
    canActivate: [authGuard, ownerGuard],
    data: { ...HOUSE_BRAND, ...REDESIGNED },
    title: $localize`Billing | TB Gym`,
    loadComponent: () => import('./features/billing/billing').then((module) => module.Billing),
  },
  {
    // The platform admin's screens (ADR 0028, rebuilt in R5.2b): a global role, needing no
    // workspace at all. The overview lists every coaching space; each opens on its own page.
    path: 'admin/billing',
    canActivate: [authGuard, platformAdminGuard],
    data: { ...HOUSE_BRAND, ...REDESIGNED },
    title: $localize`Platform billing | TB Gym`,
    loadComponent: () =>
      import('./features/platform-admin/platform-admin').then((module) => module.PlatformAdmin),
  },
  {
    // The legal documents people accept to join (audit INV-3), published by the platform admin from
    // reviewed text; its Publish a version sheet asks before Browser Back drops what was typed.
    path: 'admin/legal',
    canActivate: [authGuard, platformAdminGuard],
    canDeactivate: [confirmSheetLeave],
    data: { ...HOUSE_BRAND, ...REDESIGNED },
    title: $localize`Legal documents | TB Gym`,
    loadComponent: () =>
      import('./features/platform-admin/legal-documents').then((module) => module.LegalDocuments),
  },
  {
    // The certificate record (notes plan N4a, CLI-021): what TB Gym shows a coach's clients about
    // them, one line per proof. Like Platform billing it has no leave guard: Back closes its sheets.
    path: 'admin/coaches',
    canActivate: [authGuard, platformAdminGuard],
    data: { ...HOUSE_BRAND, ...REDESIGNED },
    title: $localize`Coaches | TB Gym`,
    loadComponent: () =>
      import('./features/platform-admin/platform-coaches').then((module) => module.PlatformCoaches),
  },
  {
    // TB Gym's own coaching space (notes plan N9a2, ADR 0041): which space is the house, where its sign-up
    // stands this week, and the settings the platform admin enters. Its Change sheet asks before Browser
    // Back drops what was typed, as Legal documents' does.
    path: 'admin/house',
    canActivate: [authGuard, platformAdminGuard],
    canDeactivate: [confirmSheetLeave],
    data: { ...HOUSE_BRAND, ...REDESIGNED },
    title: $localize`House | TB Gym`,
    loadComponent: () =>
      import('./features/platform-admin/platform-house').then((module) => module.PlatformHouse),
  },
  {
    path: 'admin/billing/:tenantId',
    canActivate: [authGuard, platformAdminGuard],
    data: { ...HOUSE_BRAND, ...REDESIGNED },
    title: $localize`Coaching space | Platform billing | TB Gym`,
    loadComponent: () =>
      import('./features/platform-admin/platform-space').then((module) => module.PlatformSpace),
  },
  {
    // Rebuilt in R5.2a for staff and clients; a half-typed password change asks before it is lost.
    path: 'account/security',
    canActivate: [authGuard],
    canDeactivate: [confirmBeforeLeaving],
    data: REDESIGNED,
    title: $localize`Password and security | TB Gym`,
    loadComponent: () =>
      import('./features/account/account-security').then((module) => module.AccountSecurity),
  },
  {
    path: 'account/appearance',
    canActivate: [authGuard],
    data: REDESIGNED,
    title: $localize`Appearance | TB Gym`,
    loadComponent: () =>
      import('./features/account/account-appearance').then((module) => module.AccountAppearance),
  },
  {
    // Notes plan N3b: the owner's Founding coach badge, listed under Settings while their space is
    // founding. The same guard as the other account pages; the page itself shows anyone else that
    // nothing is here, and the API answers its owner alone.
    path: 'account/founding',
    canActivate: [authGuard],
    data: REDESIGNED,
    title: $localize`Founding coach | TB Gym`,
    loadComponent: () =>
      import('./features/account/account-founding').then((module) => module.AccountFounding),
  },
  {
    // Notes plan N4b: an owner's or a coach's own certificate lines, with the switch that shows each
    // to their clients. Staff only, as its API is.
    path: 'account/certificates',
    canActivate: [authGuard, coachGuard],
    data: REDESIGNED,
    title: $localize`Certificates | TB Gym`,
    loadComponent: () =>
      import('./features/account/account-certificates').then(
        (module) => module.AccountCertificates,
      ),
  },
  // Empty in production; the development build swaps in the UI lab (see dev/dev-routes.ts).
  ...devRoutes,
  // The homepage's file by name (nginx answers it with the shell) is the homepage.
  { path: 'index.html', pathMatch: 'full', redirectTo: '' },
  {
    // Any other address says it is not here, inside the person's own shell or the signed-out frame
    // (audit AUTH-10), where it used to go home without a word.
    path: '**',
    canActivate: [sessionKnownGuard],
    data: REDESIGNED,
    title: $localize`Page not found | TB Gym`,
    loadComponent: () => import('./features/not-found/not-found').then((module) => module.NotFound),
  },
];
