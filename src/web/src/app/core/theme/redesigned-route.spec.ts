import {
  DefaultUrlSerializer,
  type ActivatedRouteSnapshot,
  type Data,
  type Router,
  type Routes,
} from '@angular/router';
import { describe, expect, it } from 'vitest';
import { routes as appRoutes } from '../../app.routes';
import { firstRunRoutes } from '../../features/first-run/first-run.routes';
import { trainingRoutes } from '../../features/training/training.routes';
import {
  FULL_SCREEN,
  FULL_SCREEN_PATHS,
  HOUSE_BRAND,
  isRedesigned,
  isWebsitePage,
  REDESIGNED,
  startsFullScreen,
  startsOnWebsitePage,
  wantsFullScreen,
  wantsHouseBrand,
  WEBSITE_PAGE,
} from './redesigned-route';

function chain(...data: Data[]): ActivatedRouteSnapshot {
  let child: ActivatedRouteSnapshot | null = null;
  for (const item of [...data].reverse()) {
    child = { data: item, firstChild: child } as unknown as ActivatedRouteSnapshot;
  }
  return child!;
}

describe('isRedesigned', () => {
  it('finds the marker on the active route or any route above it', () => {
    expect(isRedesigned(chain({}, REDESIGNED))).toBe(true);
    expect(isRedesigned(chain(REDESIGNED, {}))).toBe(true);
    expect(isRedesigned(chain({}, {}))).toBe(false);
    // The full-screen player carries both marks (R5.4b).
    expect(isRedesigned(chain({}, { ...FULL_SCREEN, ...REDESIGNED }))).toBe(true);
  });
});

describe('wantsHouseBrand', () => {
  it('keeps TB Gym’s own brand on a marked route or below one', () => {
    expect(wantsHouseBrand(chain({}, HOUSE_BRAND))).toBe(true);
    expect(wantsHouseBrand(chain(HOUSE_BRAND, {}))).toBe(true);
    expect(wantsHouseBrand(chain({}, REDESIGNED))).toBe(false);
  });
});

describe('wantsFullScreen', () => {
  it('fills the screen on a marked route or below one, and nowhere else', () => {
    expect(wantsFullScreen(chain({}, FULL_SCREEN))).toBe(true);
    expect(wantsFullScreen(chain(FULL_SCREEN, {}))).toBe(true);
    expect(wantsFullScreen(chain({}, REDESIGNED))).toBe(false);
  });
});

// Plan R7.1a: a reload of the workout player draws no client bar, nor its frame, while it starts.
describe('startsFullScreen', () => {
  it('knows the player from the address the app is opened at, whatever its query', () => {
    expect(startsFullScreen('/training/today')).toBe(true);
    expect(startsFullScreen('/training/today?sessionId=session-1')).toBe(true);
    expect(startsFullScreen('training/today/')).toBe(true);
    expect(startsFullScreen('/training/today#set-2')).toBe(true);
  });

  // Trainee fix plan CX13c: the first run is full screen too, at any of its steps.
  it('knows the first run from its address, whatever its step', () => {
    expect(startsFullScreen('/start')).toBe(true);
    expect(startsFullScreen('/start?step=days')).toBe(true);
    expect(startsFullScreen('start/')).toBe(true);
  });

  it('knows no other page as the player', () => {
    expect(startsFullScreen('')).toBe(false);
    expect(startsFullScreen('/')).toBe(false);
    expect(startsFullScreen('/training')).toBe(false);
    expect(startsFullScreen('/training/workouts/workout-1')).toBe(false);
    expect(startsFullScreen('/today')).toBe(false);
    expect(startsFullScreen('/training/today-plan')).toBe(false);
    expect(startsFullScreen('/starter')).toBe(false);
    expect(startsFullScreen('/start/more')).toBe(false);
  });

  /**
   * The list stands in for route data the router does not hold when the app starts (the training
   * routes load lazily), so it must name exactly the routes that carry the mark.
   */
  it('lists exactly the routes that carry FULL_SCREEN', () => {
    const marked: string[] = [];
    const walk = (routes: Routes, prefix: string) => {
      for (const route of routes) {
        const path = [prefix, route.path ?? ''].filter(Boolean).join('/');
        if (route.data?.['fullScreen'] === true) marked.push(path);
        if (route.children) walk(route.children, path);
      }
    };
    walk(
      appRoutes.filter((route) => route.path !== 'training' && route.path !== 'start'),
      '',
    );
    walk(trainingRoutes, 'training');
    walk(firstRunRoutes, 'start');
    expect(marked.sort()).toEqual([...FULL_SCREEN_PATHS].sort());
  });
});

// Notes plan N2: the homepage opened inside the app, at /about.
describe('isWebsitePage', () => {
  it('knows the website’s own page and a route below it, and no other page', () => {
    expect(isWebsitePage(chain({}, WEBSITE_PAGE))).toBe(true);
    // A child of it, were it ever given one.
    expect(isWebsitePage(chain({}, WEBSITE_PAGE, {}))).toBe(true);
    expect(isWebsitePage(chain(WEBSITE_PAGE, {}))).toBe(true);

    expect(isWebsitePage(chain({}, {}))).toBe(false);
    // No other mark means it: Billing, a rebuilt screen and the workout player keep their shell.
    expect(isWebsitePage(chain({}, HOUSE_BRAND))).toBe(false);
    expect(isWebsitePage(chain({}, REDESIGNED))).toBe(false);
    expect(isWebsitePage(chain({}, { ...FULL_SCREEN, ...REDESIGNED }))).toBe(false);
    // The mark itself, never something that only reads as true.
    expect(isWebsitePage(chain({}, { websitePage: 'true' }))).toBe(false);
  });

  it('asks for TB Gym’s own colours with the same mark, whatever the coaching space’s brand', () => {
    expect(WEBSITE_PAGE).toEqual({ websitePage: true, houseBrand: true });
    expect(wantsHouseBrand(chain({}, WEBSITE_PAGE))).toBe(true);
    expect(wantsHouseBrand(chain({}, WEBSITE_PAGE, {}))).toBe(true);
    // It is neither the workout player nor a screen that follows the person's dark mode: the page
    // paints itself, as it does for a visitor.
    expect(wantsFullScreen(chain({}, WEBSITE_PAGE))).toBe(false);
    expect(isRedesigned(chain({}, WEBSITE_PAGE))).toBe(false);
  });
});

// The app's first picture is drawn before the router has recognised its address (notes plan N2).
describe('startsOnWebsitePage', () => {
  const ROUTES: Routes = [
    { path: '', pathMatch: 'full', children: [] },
    { path: 'about', data: WEBSITE_PAGE, children: [] },
    { path: 'billing', data: HOUSE_BRAND, children: [] },
    { path: 'clients', children: [] },
    { path: '**', children: [] },
  ];

  function router(config: Routes): Router {
    const urls = new DefaultUrlSerializer();
    return { config, parseUrl: (url: string) => urls.parse(url) } as unknown as Router;
  }

  it('knows the website’s own page from the address the app is opened at', () => {
    expect(startsOnWebsitePage(router(ROUTES), '/about')).toBe(true);
    // The tags a link may carry, and a section of the page.
    expect(startsOnWebsitePage(router(ROUTES), '/about?utm_source=menu')).toBe(true);
    expect(startsOnWebsitePage(router(ROUTES), '/about#week')).toBe(true);
  });

  it('says no for every other address, so those starts keep the frame the device remembers', () => {
    for (const address of ['', '/', '/clients', '/billing', '/about/us', '/aboutus', '/x/about']) {
      expect(startsOnWebsitePage(router(ROUTES), address), address).toBe(false);
    }
  });

  it('reads the mark from the routes, never from the word in the address', () => {
    const unmarked: Routes = [{ path: 'about', children: [] }];
    expect(startsOnWebsitePage(router(unmarked), '/about')).toBe(false);
    expect(startsOnWebsitePage(router([]), '/about')).toBe(false);
  });
});
