import { expect, json, mockSession, mockSignedOut, test, waitForFonts } from '../support';

/**
 * The built app, served as `nginx.conf` serves it (`scripts/serve-built.mjs`, the `built` project):
 * the homepage, what changed, sign-in and `/train` pre-rendered at build time for a visitor (UI plan
 * R6.2a, R6.2f, audit UIQ-13, trainee fix plan CX06a), the plain shell for someone signed in and for
 * every other address, and a 404 for a missing file (audit AUTH-10). The dev server renders the four
 * pages on request too, but only a build writes the documents and only nginx picks one by address and
 * cookie, so this project is where those rules are checked.
 */
const HEADLINE = /Coach both/;

/** `GET /api/auth/register/trainee` while sign-up is open; Full and Closed below, as the server answers. */
const TRAIN_OPEN = {
  status: 'Open',
  workspaceName: 'TB Gym coaching space',
  timeZoneId: 'Asia/Beirut',
  minimumAge: 19,
  opensAgainOn: null,
  formStamp: 'e2e-form-stamp',
  callerSignUp: null,
};
const TRAIN_FULL = { ...TRAIN_OPEN, status: 'Full', opensAgainOn: '2026-11-14', formStamp: null };
const TRAIN_CLOSED = {
  status: 'Closed',
  workspaceName: null,
  timeZoneId: null,
  minimumAge: null,
  opensAgainOn: null,
  formStamp: null,
  callerSignUp: null,
};
const TRAIN_HEADLINE = 'Your first week, in a minute.';

const SIGNED_IN_COOKIES = [
  'tb-gym.auth=session',
  '__Host-tb-gym.auth=session',
  'tb-gym-antiforgery=x; __Host-tb-gym.auth=session',
];

/** The document's text without its tags: the shell's og:image:alt names the headline, its page does not. */
function pageText(html: string): string {
  return html.replace(/<[^>]*>/g, ' ');
}

/**
 * What a document asks for with itself (trainee fix plan CX06b, the coachless review's B29): each
 * `<link rel="preload">`, a picture by its first file and a font by its address.
 */
function preloads(html: string): string[] {
  return (html.match(/<link\s[^>]*>/g) ?? [])
    .filter((tag) => /\srel="preload"/.test(tag))
    .map(
      (tag) => (/\simagesrcset="([^"\s]+)/.exec(tag) ?? /\shref="([^"]+)"/.exec(tag))?.[1] ?? '',
    );
}

const REGULAR_FACE = '/fonts/ibm-plex/IBMPlexSans-Regular.woff2';
const HOME_FACES = [
  '/fonts/ibm-plex/IBMPlexSans-Medium.woff2',
  '/fonts/ibm-plex/IBMPlexMono-Medium.woff2',
];

test('the homepage is served as finished HTML, with its headline, its week and link-preview tags', async ({
  request,
}) => {
  const response = await request.get('/');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
  expect(response.headers()['cache-control']).toBe('no-cache');
  const html = await response.text();
  expect(html).toMatch(/<h1[^>]*>\s*Coach both[\s\S]*sides of[\s\S]*the week\./);
  // The whole page is in the HTML: nothing below the fold waits for the browser.
  expect(pageText(html)).toMatch(/You both see it\./);
  // No line promises a max suggested from logged sets: the app has none (notes plan N10c).
  expect(pageText(html)).not.toMatch(/suggest/i);
  expect(pageText(html)).toMatch(/Built for one coach\. Ready for a whole floor\./);
  expect(html.match(/<article[^>]*data-stage-id="/g)).toHaveLength(4);
  expect(html.match(/<article[^>]*data-row="/g)).toHaveLength(6);
  // Talk to us (R6.2g) is in the HTML; the analytics script never is, it waits for the settings.
  expect(html).toMatch(/<section[^>]*\sid="talk"/);
  expect(html).toMatch(/<form[\s>]/);
  expect(html).not.toMatch(/\/stats\//);
  expect(html).toMatch(
    /<meta[^>]*property="og:title"[^>]*content="TB Gym: coach both sides of the week"/,
  );
  expect(html).toMatch(/<meta[^>]*name="description"[^>]*content="[^"]+"/);
  // The CSP allows no inline script, so the page must not come with one.
  expect(html).not.toMatch(/<script(?![^>]*type="application\/json")[^>]*>[^<]/);
  // Nothing of the private pre-launch build (R6.2h): no stand-in, no placeholders folder, no noindex.
  expect(html).not.toMatch(/\sdata-placeholder="/);
  expect(html).not.toMatch(/placeholders\//);
  expect(html).not.toMatch(/<meta name="robots"/);
  expect(html).toMatch(/<app-home-window[^>]*class="hero__window"/);
  // The door to TB Gym's own sign-up is in the HTML, whatever sign-up's state (trainee fix plan
  // CX06b, Q5): the phone Menu's last item, the hero's line and the facts, and nothing else.
  expect(html.match(/<a[^>]*\shref="\/train"[^>]*>/g)).toHaveLength(3);
  expect(html).not.toMatch(/href="\/train\//);
  expect(html).toMatch(/<a[^>]*\shref="\/train"[^>]*>\s*Train on your own, free\s*<\/a>/);
  expect(pageText(html)).toMatch(/Training on your own\?\s+Start free/);
  expect(html).toMatch(
    /<a[^>]*\shref="\/train"[^>]*>\s*<em[^>]*>Start free<\/em><span[^>]*aria-hidden="true"/,
  );
  expect(pageText(html)).toMatch(
    /Have a coach\? They send you the invitation\. No coach\?\s+Train with TB Gym, free\s*\./,
  );
  expect(html).not.toMatch(/No coach\? Train with TB Gym\s*<\/a>/);
  expect(pageText(html)).not.toMatch(/Clients join by invitation/);
  // It asks for the hero's two pictures with itself, for a wide screen, as the hero draws them, and
  // for its faces; nothing else does (CX06b, B29).
  expect(preloads(html)).toEqual([
    '/images/home/client-today-460.avif',
    '/images/home/today-needs-you-dark-1x.avif',
    ...HOME_FACES,
    REGULAR_FACE,
  ]);
  expect(html).toMatch(
    /<link(?=[^>]*\simagesrcset="[^"]*client-today-600\.avif 600w)(?=[^>]*\simagesizes="\(min-width: 1100px\) 350px, 300px")(?=[^>]*\smedia="\(min-width: 1100px\)")[^>]*>/,
  );
});

test('the placeholders folder is not in the build: a stand-in’s address is a missing file', async ({
  request,
}) => {
  const response = await request.get('/placeholders/hero.jpg');

  expect(response.status()).toBe(404);
  expect(response.headers()['content-type']).toContain('text/html');
  expect(await response.text()).toContain('<app-root></app-root>');
});

test('a missing file answers 404 with the shell; an unknown screen is the app’s to answer', async ({
  request,
}) => {
  for (const path of ['/sitemap.xml', '/wp-login.php', '/.env.bak', '/chunk-NOT-THERE.js']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(response.headers()['content-type'], path).toContain('text/html');
    expect(await response.text(), path).toContain('<app-root></app-root>');
  }
  const screen = await request.get('/no-such-page');
  expect(screen.status()).toBe(200);
  expect(await screen.text()).toContain('<app-root></app-root>');
});

test('sign-in is served as finished HTML to a visitor: its form, and a button that waits for the app', async ({
  request,
}) => {
  const response = await request.get('/auth/sign-in?returnUrl=%2Fclients');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
  expect(response.headers()['cache-control']).toBe('no-cache');
  const html = await response.text();
  expect(html).toMatch(/<title>Sign in \| TB Gym<\/title>/);
  expect(html).toMatch(/<h1[^>]*>\s*Welcome <em[^>]*>back\.<\/em>/);
  // One door for coaches, clients and trainees (trainee fix plan T4), in words the build writes.
  expect(html).toMatch(/<p[^>]*class="auth-eyebrow"[^>]*>\s*TB Gym\s*<\/p>/);
  expect(pageText(html)).toMatch(/Sign in to TB Gym\./);
  expect(pageText(html)).not.toMatch(/Coach and client access|Sign in to your coaching space/);
  // The way to TB Gym's own sign-up waits for the app to ask whether it is open (D7).
  expect(html).not.toMatch(/href="\/train/);
  // The regular face alone, written by the render: no picture and none of the homepage's faces (B29).
  expect(preloads(html)).toEqual([REGULAR_FACE]);
  expect(html).toMatch(/<input[^>]*id="sign-in-email"[^>]*type="email"/);
  expect(html).toMatch(/<input[^>]*id="sign-in-password"[^>]*type="password"/);
  // Disabled until the app is live, so Enter or a tap cannot submit natively and reload the page; it says so, in
  // the kit's loading look (CX08b).
  expect(html).toMatch(/<button(?=[^>]*auth-submit)(?=[^>]*\sdisabled)[^>]*>/);
  expect(html).toMatch(
    /<button(?=[^>]*auth-submit)(?=[^>]*tb-button--loading)[^>]*>\s*(<!--[^>]*-->\s*)*<span[^>]*>\s*Getting ready…\s*<\/span>/,
  );
  expect(pageText(html)).not.toMatch(/Not your phone\?/);
  expect(html).not.toMatch(/<input[^>]*\sname="/);
  expect(html).not.toMatch(/<script(?![^>]*type="application\/json")[^>]*>[^<]/);
  expect(html).not.toMatch(/<link\s+rel="stylesheet"/);
  // Its scripts keep their priority: the form needs the app to send.
  expect(html).toMatch(/<script src="[^"]+" type="module">/);
  expect(html).not.toMatch(/fetchpriority="low"/);
});

test('/train is served as finished HTML to a visitor: its own title and preview tags once each, the open page, and scripts that wait', async ({
  request,
}) => {
  const response = await request.get('/train');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
  expect(response.headers()['cache-control']).toBe('no-cache');
  expect(response.headers()['x-robots-tag']).toBeUndefined();
  const html = await response.text();
  // Its own head, written by the build alone (trainee fix plan CX06a): one tag of each, none of the coaches'.
  const title = 'Your first week of training, free · TB Gym';
  expect(html.match(/<title>[^<]*<\/title>/g)).toEqual([`<title>${title}</title>`]);
  const description =
    'A few questions, and TB Gym’s coach puts a week of training on your days. Free.';
  for (const [attribute, name, content] of [
    ['name', 'description', description],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:image', '/images/og-train.jpg'],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'],
  ]) {
    const tags = html.match(new RegExp(`<meta[^>]*\\s${attribute}="${name}"[^>]*>`, 'g')) ?? [];
    expect(tags, name).toHaveLength(1);
    expect(tags[0], name).toContain(`content="${content}"`);
  }
  expect(html.match(/<meta[^>]*\sproperty="og:image:alt"[^>]*content="[^"]+"/g)).toHaveLength(1);
  expect(html).not.toMatch(/coach both sides/i);
  // The open page a visitor meets first, with no word of a read the build never made: phase B's first
  // screen (CX13d), the week bar drawn with its seven letters, and both ways to the form as plain links.
  expect(html).toMatch(/<h1[^>]*>\s*Your first week, <em[^>]*>in a minute\.<\/em>/);
  expect(html).toMatch(
    /<app-week-bar(?=[^>]*\sclass="train-bar")(?=[^>]*\saria-hidden="true")[^>]*>\s*<svg[^>]*\sclass="drawing"/,
  );
  expect(
    [...html.matchAll(/<span[^>]*\sdata-day="(\w+)"[^>]*>\s*(\w)\s*<\/span>/g)].map(
      (match) => `${match[1]} ${match[2]}`,
    ),
  ).toEqual([
    'Monday M',
    'Tuesday T',
    'Wednesday W',
    'Thursday T',
    'Friday F',
    'Saturday S',
    'Sunday S',
  ]);
  expect(html).toMatch(/<a[^>]*href="\/train\/sign-up"[^>]*>\s*Start free/);
  expect(html).toMatch(/<a[^>]*href="\/train\/sign-up"[^>]*>\s*Start without a plan/);
  expect(pageText(html)).toMatch(/Only want a logbook\?/);
  expect(html).toMatch(/<a[^>]*href="\/auth\/sign-in\?returnUrl=%2Ftrain"[^>]*>\s*Sign in/);
  expect(pageText(html)).toMatch(/No card\. No app store\. It opens in your browser\./);
  expect(pageText(html)).not.toMatch(/Beirut|places are taken|opens soon|Checking sign-up/);
  // Counted once live, for a visitor (CX23b): the build sends nothing and names no analytics script.
  expect(html).not.toMatch(/\/stats\//);
  expect(html).not.toMatch(/<meta name="robots"/);
  expect(html).not.toMatch(/<script(?![^>]*type="application\/json")[^>]*>[^<]/);
  expect(html).not.toMatch(/<link\s+rel="stylesheet"/);
  expect(preloads(html)).toEqual([REGULAR_FACE]);
  // A page to read first: its scripts wait behind the page's own words and pictures.
  expect(html).toMatch(/<script src="[^"]+" type="module" fetchpriority="low">/);
  expect(html).not.toMatch(/<script src="[^"]+" type="module">/);
});

test('what changed is served as finished HTML with its dated releases', async ({ request }) => {
  const response = await request.get('/changelog');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
  const html = await response.text();
  expect(html).toMatch(/<h1[^>]*>\s*What changed/);
  expect(html).toMatch(/<time[^>]*datetime="\d{4}-\d{2}-\d{2}"/);
  expect(preloads(html)).toEqual([...HOME_FACES, REGULAR_FACE]);
  expect(html).not.toMatch(/<script(?![^>]*type="application\/json")[^>]*>[^<]/);
  expect(html).not.toMatch(/<link\s+rel="stylesheet"/);
});

test('a deep link loads the plain shell, so it never shows the homepage first', async ({
  request,
}) => {
  for (const path of [
    '/auth/register',
    '/clients',
    '/clients/00000000-0000-4000-8000-000000000001/training',
    '/invite?token=abc',
    '/changelog/2026',
    '/index.csr.html',
    // A pre-rendered page by another spelling: only its own address chooses by the cookie.
    '/index.html',
    '/changelog/',
    '/changelog/index.html',
    '/auth/sign-in/',
    '/auth/sign-in/index.html',
    '/train/',
    '/train/index.html',
    // The form is never rendered ahead of time.
    '/train/sign-up',
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    expect(html, path).toContain('<app-root></app-root>');
    expect(html, path).not.toMatch(/<h1[\s>]/);
    expect(pageText(html), path).not.toMatch(HEADLINE);
    // The shell asks for no face and no picture with itself (trainee fix plan CX06b, B29).
    expect(preloads(html), path).toEqual([]);
  }
});

test('someone signed in gets the shell at all four pre-rendered addresses, however the cookie is spelled', async ({
  request,
}) => {
  for (const path of ['/', '/changelog', '/auth/sign-in', '/train']) {
    for (const cookie of SIGNED_IN_COOKIES) {
      const response = await request.get(path, { headers: { cookie } });
      expect(response.headers()['cache-control'], `${path} ${cookie}`).toBe('no-cache');
      const html = await response.text();
      // The shell's own title, not the pre-rendered page's (trainee fix plan T1b, V13).
      expect(html, `${path} ${cookie}`).toMatch(/<title>TB Gym<\/title>/);
      expect(html, `${path} ${cookie}`).toContain('<app-root></app-root>');
      expect(html, `${path} ${cookie}`).not.toMatch(/<h1[\s>]/);
      expect(pageText(html), `${path} ${cookie}`).not.toMatch(HEADLINE);
      expect(preloads(html), `${path} ${cookie}`).toEqual([]);
    }
  }
  // The other cookies a visitor may hold do not count as a session.
  const visitor = await (
    await request.get('/', { headers: { cookie: 'tb-gym-antiforgery=x; XSRF-TOKEN=y' } })
  ).text();
  expect(visitor).toMatch(/<h1[\s>]/);
  expect(pageText(visitor)).toMatch(HEADLINE);
});

// Notes plan N2: the homepage's address inside the app. It is never rendered ahead of time, so the
// cookie chooses nothing there, and a header asks search engines to show the homepage's own address.
test('/about answers the plain shell with or without the sign-in cookie, and asks search engines to leave it out', async ({
  request,
}) => {
  for (const path of ['/about', '/about/', '/about?utm_source=menu']) {
    for (const cookie of [null, ...SIGNED_IN_COOKIES]) {
      const label = `${path} ${cookie ?? 'no cookie'}`;
      const response = await request.get(path, cookie === null ? {} : { headers: { cookie } });
      expect(response.status(), label).toBe(200);
      expect(response.headers()['content-type'], label).toContain('text/html');
      expect(response.headers()['cache-control'], label).toBe('no-cache');
      expect(response.headers()['x-robots-tag'], label).toBe('noindex');
      // The header rides with the security headers, in place of none of them.
      expect(response.headers()['x-content-type-options'], label).toBe('nosniff');
      expect(response.headers()['x-frame-options'], label).toBe('DENY');
      expect(response.headers()['content-security-policy'], label).toContain("script-src 'self'");
      const html = await response.text();
      expect(html, label).toContain('<app-root></app-root>');
      expect(html, label).not.toMatch(/<h1[\s>]/);
      expect(pageText(html), label).not.toMatch(HEADLINE);
      // The shell is every address's document, so the tag is the page's to add once it is drawn.
      expect(html, label).not.toMatch(/<meta name="robots"/);
    }
  }
});

test('no other address carries the robots header: the homepage, what changed, an app screen, a neighbour of /about', async ({
  request,
}) => {
  for (const path of [
    '/',
    '/changelog',
    '/clients',
    '/auth/sign-in',
    '/auth/register',
    '/train',
    '/train/sign-up',
    '/index.csr.html',
    '/robots.txt',
    // Only /about itself, with or without its slash.
    '/about-us',
    '/aboutus',
    '/about/team',
    '/clients/about',
  ]) {
    for (const cookie of [null, SIGNED_IN_COOKIES[0]]) {
      const label = `${path} ${cookie ?? 'no cookie'}`;
      const response = await request.get(path, cookie === null ? {} : { headers: { cookie } });
      expect(response.status(), label).toBe(200);
      expect(response.headers()['x-robots-tag'], label).toBeUndefined();
    }
  }
});

test('/about opened by a visitor draws the homepage from the shell, with the robots tag and links that stay on the page', async ({
  page,
}) => {
  await mockSignedOut(page);
  const response = await page.goto('/about');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['x-robots-tag']).toBe('noindex');
  await waitForFonts(page);

  await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('#week')).toHaveAttribute('data-motion', /running|off/);
  await expect(page).toHaveURL(/\/about$/);
  const robots = page.locator('head meta[name="robots"]');
  await expect(robots).toHaveCount(1);
  await expect(robots).toHaveAttribute('content', 'noindex');
  // Every link within the page leads to /about, none to the homepage's own address.
  await expect(page.locator('a[href^="/#"]')).toHaveCount(0);
  await expect(page.locator('a.brand')).toHaveAttribute('href', '/about');
  await expect(page.locator('.skip-link')).toHaveAttribute('href', '/about#home-content');
  for (const section of ['week', 'inside', 'for-gyms']) {
    await expect(page.locator(`a[href="/about#${section}"]`)).toHaveCount(2);
  }
  await expect(page.locator('a[href="/about#talk"]')).toHaveCount(3);
  // A visitor is offered what the homepage offers.
  await expect(page.locator('.links .links__sign')).toHaveAttribute('href', '/auth/sign-in');
  await expect(page.locator('a[href="/auth/register"]')).toHaveCount(10);

  // A section link stays on the page, and leaving it takes the tag away.
  await page.locator('.links').getByRole('link', { name: 'For gyms' }).click();
  await expect(page).toHaveURL(/\/about#for-gyms$/);
  await expect(page.locator('#for-gyms')).toBeInViewport();
  await expect(robots).toHaveCount(1);
  await page.locator('.links .links__sign').click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1, name: /Welcome/ })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});

test('robots.txt and the page’s pictures are served as files, not as the shell', async ({
  request,
}) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toMatch(/^User-agent: \*/);
  for (const picture of [
    'client-today-760.avif',
    'today-needs-you-dark.webp',
    'programs-1x.avif',
    'review-narrow.webp',
  ]) {
    const response = await request.get(`/images/home/${picture}`);
    expect(response.status(), picture).toBe(200);
    expect(response.headers()['content-type'], picture).toMatch(/^image\//);
  }
});

test('the app takes the pre-rendered page over in place: same headline, no launch screen, no errors', async ({
  page,
}) => {
  await mockSignedOut(page);
  // The configs run with reduced motion since the motion plan's W1; this test needs the story moving.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // Before any script runs: mark the headline the HTML arrived with, and watch for a launch screen.
  await page.addInitScript(() => {
    const seen = { launchScreen: false };
    (window as unknown as { __prerender: typeof seen }).__prerender = seen;
    new MutationObserver(() => {
      if (!document.querySelector('[data-arrived-with-the-page]')) {
        document.querySelector('h1')?.setAttribute('data-arrived-with-the-page', '');
      }
      if (document.querySelector('.launch')) seen.launchScreen = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  await waitForFonts(page);

  // The page decides how its story is told once the app is live: the page is hydrated.
  await expect(page.locator('#week')).toHaveAttribute('data-motion', /running|off/);
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1[data-arrived-with-the-page]')).toHaveText(HEADLINE);
  expect(
    await page.evaluate(
      () => (window as unknown as { __prerender: { launchScreen: boolean } }).__prerender,
    ),
  ).toEqual({ launchScreen: false });
  await expect(page.locator('.launch')).toHaveCount(0);
  // And it is interactive: on this wide screen the story runs, from its own lazily loaded chunk.
  await expect(page.locator('#week')).toHaveAttribute('data-motion', 'running');
  await page.evaluate(() =>
    document.querySelector('[data-stage-id="checkin"]')?.scrollIntoView({ block: 'center' }),
  );
  await expect(page.locator('#week')).toHaveAttribute('data-stage', 'checkin');
});

// The build cannot know a visitor's motion setting, so the page arrives with the panel; a visitor
// who asked for less motion gets the still page from the same HTML, with nothing else disturbed.
test('a visitor who prefers reduced motion gets the still page from the same HTML, without errors', async ({
  page,
}) => {
  await mockSignedOut(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await waitForFonts(page);

  await expect(page.locator('#week')).toHaveAttribute('data-motion', 'off');
  await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toBeVisible();
  await expect(page.locator('.week__panel')).toBeHidden();
  await expect(page.locator('[data-stage-id="plan"] .stage__own')).toBeVisible();
  await expect(page.locator('.launch')).toHaveCount(0);
});

// D7: the build draws sign-in without the way to TB Gym's own sign-up; once the app is live and reads
// that sign-up is not closed, it arrives last, and the page the build wrote is still taken over cleanly.
// The homepage's doors are in its HTML since CX06b (Q5), so the homepage is not part of this.
test('the way to TB Gym’s own sign-up arrives in sign-in’s notes once the app is live', async ({
  page,
}) => {
  await mockSignedOut(page, {
    'GET /api/auth/register/trainee': (route) =>
      json(route, 200, {
        status: 'Open',
        workspaceName: 'TB Gym coaching space',
        timeZoneId: 'Asia/Beirut',
        minimumAge: 19,
        opensAgainOn: null,
        formStamp: 'e2e-form-stamp',
        callerSignUp: null,
      }),
  });
  await page.goto('/auth/sign-in');
  await expect(page.locator('button.auth-submit')).toBeEnabled();
  const notes = page.locator('.auth-notes > p');
  // The question and its link sit apart by the flex gap, not by a space in the markup.
  await expect(notes.last()).toHaveText(/^No coach\?\s*Train with TB Gym$/);
  await expect(notes.last().getByRole('link', { name: 'Train with TB Gym' })).toHaveAttribute(
    'href',
    '/train',
  );
  await expect(page.locator('.auth-eyebrow')).toHaveText('TB Gym');
  await expect(page.locator('.auth-lead')).toHaveText('Sign in to TB Gym.');
  await expect(page.locator('.launch')).toHaveCount(0);
});

// Trainee fix plan CX06b, the coachless review's B29: no document asks for a picture it does not draw.
// Chrome says so in the console about three seconds after the load event. The mocks turn the cache off, so
// this sees the pictures, wide (a phone never fetches them); check-prerender.mjs holds the shell to asking
// for no face, the warning a cached second load gave.
test('no page asks for what it never draws: no unused preload in the console', async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  const unused: string[] = [];
  page.on('console', (message) => {
    if (/preloaded using link preload but not used/.test(message.text()))
      unused.push(message.text());
  });
  const settle = async (path: string) => {
    await page.goto(path);
    await page.waitForLoadState('load');
    await page.waitForTimeout(4_500);
    expect(unused, path).toEqual([]);
  };

  await mockSignedOut(page);
  for (const path of ['/', '/train', '/auth/sign-in', '/changelog']) await settle(path);

  // The shell, as nginx gives it to someone signed in: the client's Today.
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await mockSession(page);
  await page
    .context()
    .addCookies([{ name: 'tb-gym.auth', value: 'session', url: 'http://127.0.0.1:4301' }]);
  await settle('/');
  await expect(page.locator('app-root')).not.toBeEmpty();
});

// Trainee fix plan CX06a: the build draws /train open, for nobody. Once live the page reads sign-up's
// status and settles on what it says, in the same document, with no launch screen in between.
test('/train is taken over in place, then settles on the read: open, full and closed', async ({
  page,
}) => {
  let status: object = TRAIN_OPEN;
  await mockSignedOut(page, {
    'GET /api/auth/register/trainee': (route) => json(route, 200, status),
  });
  // The heading the HTML arrived with is marked once: a heading drawn again in its place carries no mark.
  await page.addInitScript(() => {
    const seen = { launchScreen: false };
    (window as unknown as { __prerender: typeof seen }).__prerender = seen;
    let marked = false;
    new MutationObserver(() => {
      const heading = marked ? null : document.querySelector('h1');
      if (heading) {
        heading.setAttribute('data-arrived-with-the-page', '');
        marked = true;
      }
      if (document.querySelector('.launch')) seen.launchScreen = true;
    }).observe(document, { childList: true, subtree: true });
  });
  const launchScreen = () =>
    page.evaluate(
      () => (window as unknown as { __prerender: { launchScreen: boolean } }).__prerender,
    );

  await page.goto('/train');
  await waitForFonts(page);
  // Live once the read is in: the clock line is the browser's alone.
  await expect(page.locator('[data-clock]')).toHaveText('Training days follow Beirut time.');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1[data-arrived-with-the-page]')).toHaveText(TRAIN_HEADLINE);
  await expect(page.getByRole('link', { name: 'Start free' })).toBeVisible();
  expect(await launchScreen()).toEqual({ launchScreen: false });
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);

  status = TRAIN_FULL;
  await page.reload();
  await expect(page.locator('[data-full]')).toHaveText(
    'This week’s places are taken. We open more on Saturday.',
  );
  await expect(page.locator('h1[data-arrived-with-the-page]')).toHaveText(TRAIN_HEADLINE);
  await expect(page.getByRole('link', { name: 'Start free' })).toHaveCount(0);
  expect(await launchScreen()).toEqual({ launchScreen: false });

  status = TRAIN_CLOSED;
  await page.reload();
  await expect(page.locator('[data-closed]')).toHaveText('Sign-up opens soon.');
  await expect(page.locator('h1[data-arrived-with-the-page]')).toHaveText(TRAIN_HEADLINE);
  await expect(page.locator('main')).not.toContainText('TB Gym coaching space');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  expect(await launchScreen()).toEqual({ launchScreen: false });

  // The pill is a plain link: the form opens and reads the status itself.
  status = TRAIN_OPEN;
  await page.reload();
  await page.getByRole('link', { name: 'Start free' }).click();
  await expect(page).toHaveURL('/train/sign-up');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
});

// Trainee fix plan CX13d: phase B's first screen, as the build drew it, stays put when the app arrives.
test('/train’s first screen keeps its place when the app takes it over: the week bar, the words and both ways in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedOut(page, {
    'GET /api/auth/register/trainee': (route) => json(route, 200, TRAIN_OPEN),
  });
  // The app's entry waits until the page the build rendered has been measured.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/main.js', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/train', { waitUntil: 'commit' });

  const parts = [
    page.locator('app-week-bar.train-bar'),
    page.getByRole('heading', { level: 1, name: TRAIN_HEADLINE }),
    page.locator('.auth-lead'),
    page.getByRole('link', { name: 'Start free' }),
    page.getByRole('link', { name: 'Start without a plan' }),
    page.getByText('No card. No app store. It opens in your browser.'),
  ];
  await expect(parts[1]).toBeVisible();
  await waitForFonts(page);
  const boxes = async () => Promise.all(parts.map(async (part) => (await part.boundingBox())!));
  const before = await boxes();
  await expect(page.locator('[data-clock]')).toHaveCount(0);
  release();

  // Live once the read is in: the clock line is the browser's alone.
  await expect(page.locator('[data-clock]')).toHaveText('Training days follow Beirut time.');
  const after = await boxes();
  for (const [index, box] of after.entries()) {
    expect(box.x, `part ${index}`).toBeCloseTo(before[index].x, 0);
    expect(box.y, `part ${index}`).toBeCloseTo(before[index].y, 0);
    expect(box.width, `part ${index}`).toBeCloseTo(before[index].width, 0);
    expect(box.height, `part ${index}`).toBeCloseTo(before[index].height, 0);
  }
});

test('what changed hydrates in place and keeps the website around it for a visitor', async ({
  page,
}) => {
  await mockSignedOut(page);
  await page.goto('/changelog');
  await waitForFonts(page);

  await expect(page.getByRole('heading', { level: 1, name: 'What changed' })).toBeVisible();
  await expect(page.locator('app-home-header')).toBeVisible();
  await expect(page.locator('.launch')).toHaveCount(0);
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toBeVisible();
});

test.describe('sign-in, taken over in place', () => {
  // The refused sign-in is the answer these checks ask for, and the browser logs it.
  test.use({ allowedConsoleErrors: { patterns: [/status of 401 .*\/api\/auth\/login/] } });

  test('keeps what was typed before the app arrived and sends it once the app is live', async ({
    page,
  }) => {
    let sent: unknown = null;
    await mockSignedOut(page, {
      'POST /api/auth/login': (route) => {
        sent = route.request().postDataJSON();
        return json(route, 401, { code: 'invalid_credentials' });
      },
    });
    // The app's entry waits until the person has typed into the page the build rendered.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/main.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/auth/sign-in', { waitUntil: 'commit' });

    const submit = page.locator('button.auth-submit');
    await expect(page.getByRole('heading', { level: 1, name: /Welcome/ })).toBeVisible();
    await expect(submit).toBeDisabled();
    // Until the app is live the pinned button says why it waits (CX08b), then reads Sign in.
    await expect(submit).toHaveText('Getting ready…');
    await page.locator('#sign-in-email').fill('maya@example.test');
    await page.locator('#sign-in-password').fill('typed-before-the-app');
    await page.getByLabel('Keep me signed in').check();
    release();

    await expect(submit).toBeEnabled();
    await expect(submit).toHaveText('Sign in');
    await expect(page.locator('#sign-in-email')).toHaveValue('maya@example.test');
    await expect(page.locator('#sign-in-password')).toHaveValue('typed-before-the-app');
    await submit.click();
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
    expect(sent).toEqual({
      email: 'maya@example.test',
      password: 'typed-before-the-app',
      rememberMe: true,
    });
    await expect(page.locator('.launch')).toHaveCount(0);
  });

  test('says a session ended over the page the build rendered for nobody, without errors', async ({
    page,
  }) => {
    await mockSignedOut(page);
    await page.goto('/auth/sign-in?reason=session-ended&returnUrl=%2Fclients');

    await expect(
      page.getByText('You were signed out. Sign in again to carry on where you left off.'),
    ).toBeVisible();
    await expect(page.locator('button.auth-submit')).toBeEnabled();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('.launch')).toHaveCount(0);
  });
});

test.describe('the way back, on a phone that kept a trainee signed in (trainee fix plan CX08b)', () => {
  // A production visitor's pre-rendered page asks nothing. This development build asks for the session, and the
  // answer fails here: that learns nothing and so wipes nothing, as nothing is asked in production. It logs the
  // request.
  test.use({ allowedConsoleErrors: { patterns: [/status of 503 .*\/api\/auth\/me/] } });

  test('gets the finished homepage with no bar in it, then the bar once the app is live, and the hero’s heading never moves', async ({
    page,
    request,
  }) => {
    const html = await (await request.get('/')).text();
    expect(pageText(html)).not.toMatch(/Welcome back/);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem('tb.kept-signed-in', '1'));
    await mockSignedOut(page, { 'GET /api/auth/me': (route) => route.fulfill({ status: 503 }) });
    // The app's entry waits until the page the build rendered has been measured.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/main.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/', { waitUntil: 'commit' });

    const heading = page.getByRole('heading', { level: 1, name: HEADLINE });
    await expect(heading).toBeVisible();
    await waitForFonts(page);
    const before = (await heading.boundingBox())!;
    await expect(page.getByRole('region', { name: 'Welcome back' })).toHaveCount(0);
    release();

    const bar = page.getByRole('region', { name: 'Welcome back' });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link', { name: 'Open my week' })).toHaveAttribute(
      'href',
      '/auth/sign-in',
    );
    const after = (await heading.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
  });
});
