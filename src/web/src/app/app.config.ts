import { DOCUMENT } from '@angular/common';
import { provideHttpClient, withInterceptors, withXsrfConfiguration } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideClientHydration,
  withI18nSupport,
  withNoHttpTransferCache,
  withNoIncrementalHydration,
} from '@angular/platform-browser';
import {
  provideRouter,
  RouteReuseStrategy,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withRouterConfig,
} from '@angular/router';

import { routes } from './app.routes';
import { SessionExpiry } from './core/auth/session-expiry';
import { sessionInterceptor } from './core/auth/session.interceptor';
import { readMotionSwitch } from './core/motion/motion-switch';
import { InstallPrompt } from './core/pwa/install-prompt';
import { NavigationFailure, reportNavigationFailure } from './core/routing/navigation-failure';
import { RecordReuseStrategy } from './core/routing/record-reuse';
import { keepPlaceOnRefusedBack } from './core/routing/refused-back';
import { tenantInterceptor } from './core/tenancy/tenant.interceptor';
import { devProviders } from './dev/dev-providers';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // The homepage arrives as finished HTML from the build (R6.2a, `app.routes.server.ts`). Hydration
    // takes that page over instead of clearing it and drawing it again, so a visitor sees no flicker.
    // Every other address loads the plain shell, where there is nothing to hydrate. Incremental
    // hydration (on by default, and event replay with it) is turned off on purpose: it writes inline
    // scripts into the page, which the CSP (`nginx.conf`, script-src 'self') has no nonce for. The
    // build-time render calls no API, so there is no HTTP cache to carry over either; i18n support
    // lets the translated blocks hydrate.
    provideClientHydration(
      withI18nSupport(),
      withNoIncrementalHydration(),
      withNoHttpTransferCache(),
    ),
    // Chrome announces an installable page once, soon after load, and only to a listener that is
    // already there; the screens that offer the install load later. The navigation failure toast is
    // fetched ahead once someone signs in, so it can still be shown when the connection is gone. The
    // session watch must see the tab hide to know, on its return, that it was away long (WEB-1).
    // The motion switch (`?motion=off`, core/motion) is read from the first address, before any page
    // could move; the function alone, so the moves stay out of the first download (W1). A Back a page
    // refuses keeps the reader's place (CX05b).
    provideAppInitializer(() => {
      inject(InstallPrompt);
      inject(NavigationFailure);
      inject(SessionExpiry);
      readMotionSwitch(inject(DOCUMENT));
      keepPlaceOnRefusedBack();
    }),
    // A new page starts at its top and Back returns to where the reader was (A11Y-02). Anchor
    // scrolling keeps in-page links such as the homepage's #tour working: the browser reports them
    // to the router as navigations, which would otherwise scroll back to the top. A page that cannot
    // be opened (offline, or a release renamed its files) says so in a toast (R5.4b). When a page refuses
    // a Back ("Stay"), the computed resolution moves the browser forward again to it, so the entries before
    // it stay and the next Back goes where it should, inside TB Gym (CX05b; the default wrote the page's
    // address over the entry Back had moved to, and the Back after it left TB Gym).
    provideRouter(
      routes,
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      withNavigationErrorHandler(reportNavigationFailure),
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    // A client's record is built again for another client (F10's links between a person's records).
    { provide: RouteReuseStrategy, useClass: RecordReuseStrategy },
    provideHttpClient(
      withXsrfConfiguration({ cookieName: 'XSRF-TOKEN', headerName: 'X-XSRF-TOKEN' }),
      withInterceptors([tenantInterceptor, sessionInterceptor]),
    ),
    ...devProviders,
  ],
};
