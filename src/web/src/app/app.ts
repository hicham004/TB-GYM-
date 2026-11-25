import { DOCUMENT, Location } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  LOCALE_ID,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthStore } from './core/auth/auth.store';
import { SessionActions } from './core/auth/session-actions';
import { LOAD_PAGE } from './core/routing/navigation-failure';
import { TenantStore } from './core/tenancy/tenant.store';
import {
  isRedesigned,
  isWebsitePage,
  startsFullScreen,
  startsOnWebsitePage,
  wantsFullScreen,
  wantsHouseBrand,
} from './core/theme/redesigned-route';
import { WorkspaceBrandStore } from './core/theme/workspace-brand.store';
import { BillingBanner } from './features/billing/billing-banner';
// Each drawn only inside a deferred block, so the compiler makes these imports the blocks' own: the
// client's tabs, the coach's shell and the coach's phone dock stay out of the first download as long as
// nothing else here names ClientTabs, CoachShell or CoachDock (plan R7.1a, R9.1a, R9.3a).
import { ClientTabs } from './shell/client-tabs';
import { ClientTabsBlockSize } from './shell/client-tabs-block-size';
import { CoachShell } from './shell/coach-shell';
import { CoachDock } from './shell/coach-dock';
import { CoachDockFold } from './shell/coach-dock-fold';
import { CoachTopbarBlockSize } from './shell/coach-topbar-block-size';
import { FETCH_SHELL_FILE, LaunchShellHint } from './shell/launch-shell';
import { Button } from './ui/button';
import { RouteHeadingFocus } from './core/forms/route-heading-focus';

/**
 * Which chrome surrounds the routed page. Presentation only: every route keeps its own guards and
 * the API authorises every request, so choosing a shell never grants or withholds anything.
 *
 * - `coach`: an Owner or Coach membership is selected — the design-system coach shell.
 * - `client`: a Client membership is selected — no top bar, the bottom tabs (339:2142); workspace
 *   switching and sign-out are on the Me page, notifications and Me are in Today's header.
 * - `member`: signed in without a workspace — the pre-existing top bar.
 * - `public`: nobody is signed in.
 * - `pending`: the session, or the first membership list after signing in, is still loading.
 */
export type ShellKind = 'coach' | 'client' | 'member' | 'public' | 'pending';

@Component({
  selector: 'app-root',
  imports: [
    BillingBanner,
    Button,
    ClientTabs,
    ClientTabsBlockSize,
    CoachDock,
    CoachShell,
    CoachTopbarBlockSize,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: {
    '[class.coach-layout]': "frame() === 'coach'",
    '[class.client-layout]': "frame() === 'client'",
    // The coach's kept fold (R9.1c): the sidebar's frame and the skip link take the dock's width by it.
    '[attr.data-dock-fold]': "frame() === 'coach' ? dockFold.kept() : null",
  },
})
export class App implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly locale = inject(LOCALE_ID);
  private readonly session = inject(SessionActions);
  private readonly router = inject(Router);
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  protected readonly auth = inject(AuthStore);
  protected readonly tenants = inject(TenantStore);
  private readonly brand = inject(WorkspaceBrandStore);
  private readonly launchHint = inject(LaunchShellHint);
  /** The dock's kept fold, so the sidebar's frame stands at the width the dock arrives at (R9.1c). */
  protected readonly dockFold = inject(CoachDockFold);
  private readonly location = inject(Location);
  private readonly loadPage = inject(LOAD_PAGE);
  protected readonly menuOpen = signal(false);
  /** The coach's phone dock has More's sheet open (plan R9.3a), as it last said. */
  protected readonly coachMore = signal(false);
  /** The page behind More's open sheet is inert: the skip link, the shell and the page. */
  protected readonly pageInert = computed(() => this.chrome() === 'coach' && this.coachMore());

  protected readonly shell = computed<ShellKind>(() => {
    if (this.auth.user() === null) {
      return this.auth.loading() ? 'pending' : 'public';
    }
    // A reload of an already-known session keeps its shell; only a session whose memberships have
    // not arrived yet waits, so an owner never sees the member bar flash before the coach shell.
    if (this.auth.loading() && this.tenants.memberships().length === 0) {
      return 'pending';
    }
    if (this.tenants.canCoach()) return 'coach';
    return this.tenants.isClient() ? 'client' : 'member';
  });

  /**
   * True once the session has answered at least once. Waiting for that first answer is the app
   * starting up (`launching`); a wait later, while signing in, is not a launch. An effect keeps
   * the latch, because a computed one only sees the states a template happens to read.
   */
  private readonly launched = signal(false);
  protected readonly launching = computed(() => this.shell() === 'pending' && !this.launched());

  /**
   * The website's own page (`/about`, notes plan N2) fills the window as a visitor sees it: no shell
   * is drawn around it, whoever is signed in. An app that starts there knows from its address at
   * once, so its first picture draws no shell's frame while the session answers. After that the page
   * the router has settled on says so, when a navigation ends, is refused or fails: the shell stays
   * around a page that asks before it is left, and comes back if the website's page cannot open.
   */
  private readonly websitePage = toSignal(
    this.router.events.pipe(
      filter(
        (event) =>
          event instanceof NavigationEnd ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError,
      ),
      map(() => isWebsitePage(this.router.routerState.snapshot.root)),
    ),
    { initialValue: startsOnWebsitePage(this.router, this.location.path()) },
  );

  /** What is drawn around the page: the shell of whoever is signed in; none on the website's page. */
  protected readonly chrome = computed<ShellKind>(() =>
    this.websitePage() ? 'public' : this.shell(),
  );

  /** The shell this device last drew for a signed-in person, whose frame the launch screen draws. */
  protected readonly launchShell = computed(() =>
    this.websitePage() ? null : this.launchHint.remembered,
  );
  private serifRequested = false;
  /**
   * The layout drawn now: the shell's, or while the app starts, the frame of the one this device
   * remembers, so the shell and the page arrive where their frame was (audit UIQ-5).
   */
  protected readonly frame = computed<ShellKind>(() => {
    const remembered = this.launchShell();
    return this.launching() && remembered !== null ? remembered : this.chrome();
  });

  private readonly redesigned = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => isRedesigned(this.router.routerState.snapshot.root)),
    ),
    { initialValue: false },
  );

  /** Billing and the platform admin are TB Gym's own screens, in TB Gym's colours (plan §3.1). */
  private readonly houseBrand = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => wantsHouseBrand(this.router.routerState.snapshot.root)),
    ),
    { initialValue: false },
  );

  /**
   * The workout player fills the screen: the client's tabs and the page margin step aside. An app
   * that starts there knows from its address at once, so a reload of the player draws neither the
   * tabs nor their frame (plan R7.1a). After that the page the router has settled on says so, when
   * a navigation ends, is refused or fails: the tabs come back if the player cannot be opened.
   */
  protected readonly fullScreen = toSignal(
    this.router.events.pipe(
      filter(
        (event) =>
          event instanceof NavigationEnd ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError,
      ),
      map(() => wantsFullScreen(this.router.routerState.snapshot.root)),
    ),
    { initialValue: startsFullScreen(this.location.path()) },
  );

  /**
   * The page keeps the light tokens whatever the person's mode until its screen is rebuilt on
   * brand v2 (REDESIGNED); the shells around it follow the mode. While the app starts the page area
   * takes none, so a launch frame is drawn in the person's mode throughout.
   */
  protected readonly contentMode = computed(() => (this.redesigned() ? null : 'light'));

  constructor() {
    inject(RouteHeadingFocus);
    effect(() => {
      if (this.shell() !== 'pending') this.launched.set(true);
    });
    // The next start draws this shell's frame; signed out, or with no workspace, it draws none.
    effect(() => {
      const shell = this.shell();
      if (shell === 'coach' || shell === 'client') this.launchHint.remember(shell);
      else if (shell !== 'pending') this.launchHint.remember(null);
    });
    // The serif the signed-in pages greet with (the name in Today's greeting, plan §3), asked for as
    // soon as a coach's or a client's shell is known, so it is there when the first page draws and
    // that page's words do not reflow when it lands (audit UIQ-5).
    effect(() => {
      const frame = this.frame();
      if ((frame === 'coach' || frame === 'client') && !this.serifRequested) {
        this.serifRequested = true;
        const fonts = (this.document as Partial<Document>).fonts;
        void fonts?.load('1em "TB Home Serif"').catch(() => undefined);
      }
    });
    effect(() => this.brand.useHouseBrand(this.houseBrand()));
    // A dock that goes with its shell (a sign-out, a client's space) says nothing more: a later coach
    // shell starts with the sheet folded and the page alive.
    effect(() => {
      if (this.chrome() !== 'coach') this.coachMore.set(false);
    });
    // A device that last drew a shell asks for that shell's file as the app starts, beside the
    // session's requests, so the shell is there when the session answers (plan R7.1a, R9.1a). A
    // failure here is the deferred block's to show.
    const remembered = this.launchHint.remembered;
    if (remembered !== null) {
      void inject(FETCH_SHELL_FILE)(remembered).catch(() => undefined);
    }
  }

  /**
   * A shell's file (the client's tabs, the coach's sidebar and top bar) could not be fetched, and
   * Angular never asks for it again: loading the address in full is the one way. Offline that would
   * swap the app for the browser's offline page, so it waits.
   */
  protected reload(): void {
    if (this.document.defaultView?.navigator.onLine === false) return;
    this.loadPage(this.location.prepareExternalUrl(this.router.url));
  }

  ngOnInit(): void {
    this.document.documentElement.lang = this.locale;
    this.document.documentElement.dir = this.locale.toLowerCase().startsWith('ar') ? 'rtl' : 'ltr';
    void this.auth.initialize();
  }

  /**
   * The coach shell's workspace control. The coach shell closes its menus and navigation dialog on
   * the tenant change this causes.
   */
  protected switchWorkspace(tenantId: string | null): void {
    this.menuOpen.set(false);
    void this.session.switchWorkspace(tenantId);
  }

  protected async logout(): Promise<void> {
    this.menuOpen.set(false);
    await this.session.signOut();
  }

  /**
   * A fragment link would resolve against `<base href="/">` and navigate home, so the skip link
   * moves focus itself.
   */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    this.main().nativeElement.focus();
  }
}
