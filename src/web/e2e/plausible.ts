import type { Page } from '@playwright/test';
import { test } from './support';

// Plausible on this origin for the mocked runs (notes plan N1): the homepage's, What changed's and the sign-up
// page's counts in home.e2e.ts, and /train's and its form's in train.e2e.ts (trainee fix plan CX23b).

/**
 * A stand-in for Plausible's site script, doing what its code does in the ways the counting rule
 * depends on (notes plan N1): it reads the stub's options (`o`), then replays its queue (`q`); unless
 * told `autoCapturePageviews: false` it counts the page at once and on every address change the app
 * makes; every event goes through `transformRequest`, and a page view it drops ends the time on page;
 * that time (`engagement`) skips `transformRequest` and goes out for the last page counted when the
 * tab is hidden or loses focus and before the next page view. It always sends that time, where the
 * real script waits for three seconds or a scroll. It notes every call and every event it sends.
 */
export const PLAUSIBLE_STAND_IN = `(() => {
  const stub = window.plausible || {};
  const options = stub.o;
  if (!options) return;
  const queued = (stub.q || []).map((args) => Array.from(args));
  window.__plausibleSeen = {
    endpoint: options.endpoint,
    autoCapturePageviews: options.autoCapturePageviews,
    outboundLinks: options.outboundLinks,
    fileDownloads: options.fileDownloads,
    formSubmissions: options.formSubmissions,
    logging: options.logging,
    transformRequest: typeof options.transformRequest,
    queued,
  };
  const calls = (window.__plausibleCalls = []);
  const sent = (window.__plausibleSent = []);
  let counted = null;
  let ignored = false;
  const send = (payload) => {
    sent.push({ n: payload.n, u: new URL(payload.u).pathname, on: location.pathname });
    fetch(options.endpoint, { method: 'POST', body: JSON.stringify(payload), keepalive: true });
  };
  const engagement = () => {
    if (counted !== null && !ignored) send({ n: 'engagement', u: counted });
  };
  const track = (name, extra) => {
    calls.push([name, extra || null]);
    if (name === 'pageview') engagement();
    let payload = { n: name, u: (extra && (extra.u || extra.url)) || location.href, r: document.referrer || null };
    if (typeof options.transformRequest === 'function') payload = options.transformRequest(payload);
    if (!payload) {
      if (name === 'pageview') ignored = true;
      return;
    }
    if (name === 'pageview') {
      counted = payload.u;
      ignored = false;
    }
    send(payload);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') engagement();
  });
  window.addEventListener('blur', engagement);
  if (options.autoCapturePageviews !== false) {
    const pushState = history.pushState;
    history.pushState = function () {
      pushState.apply(this, arguments);
      track('pageview');
    };
    window.addEventListener('popstate', () => track('pageview'));
    track('pageview');
  }
  for (const args of queued) track(...args);
  window.plausible = track;
})();`;

/** The website's settings naming the stand-in's script, with no WhatsApp number. */
export const ANALYTICS_ON = { whatsAppNumber: null, analytics: { script: 'pa-e2e.js' } };

export interface PlausibleSeen {
  readonly __plausibleSeen?: Record<string, unknown>;
  readonly __plausibleCalls?: unknown[][];
  readonly __plausibleSent?: { n: string; u: string; on: string }[];
}

/** The origin this run's pages are served from: the dev server's, on whichever port the config names. */
export const ownOrigin = () =>
  new URL(test.info().project.use.baseURL ?? 'http://127.0.0.1:4300').origin;

/**
 * Plausible's script and events on this origin, as nginx serves them: the stand-in above at
 * /stats/pa-e2e.js and an endpoint that takes every event. Notes every /stats/ request, every
 * request to another origin, every read of the website's settings, and every event as it reached
 * the endpoint, with the address it carried whole (`events`).
 */
export async function serveAnalytics(page: Page) {
  const origin = ownOrigin();
  const requests: string[] = [];
  const settingsReads: string[] = [];
  const events: { n: string; u: string }[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin) requests.push(url.href);
    if (url.pathname.startsWith('/stats/')) requests.push(url.pathname);
    if (url.pathname === '/api/website/settings') settingsReads.push(new URL(page.url()).pathname);
  });
  await page.route('**/stats/pa-e2e.js', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: PLAUSIBLE_STAND_IN }),
  );
  await page.route('**/stats/event', (route) => {
    const event = route.request().postDataJSON() as { n: string; u: string };
    events.push({ n: event.n, u: event.u });
    return route.fulfill({ status: 202, contentType: 'text/plain', body: 'ok' });
  });
  const seen = <K extends keyof PlausibleSeen>(key: K) =>
    page.evaluate((name) => (window as unknown as PlausibleSeen)[name], key);
  return { requests, settingsReads, events, seen };
}
