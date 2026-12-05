import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checkPrerender } from './check-prerender.mjs';

const HEAD = `<head><title>TB Gym</title>
<meta name="description" content="TB Gym brings training together.">
<meta property="og:title" content="TB Gym: coach both sides of the week">
<meta property="og:description" content="One place.">
<meta property="og:image" content="/images/og-home.jpg">
<meta property="og:image:alt" content="A coach.">
<meta name="twitter:card" content="summary_large_image"></head>`;

/** The homepage's own faces, which its document and the changelog's ask for (audit UIQ-7). */
const FACES =
  '<link rel="preload" href="/fonts/ibm-plex/IBMPlexSans-Medium.woff2" as="font" type="font/woff2" crossorigin="">' +
  '<link rel="preload" href="/fonts/ibm-plex/IBMPlexMono-Medium.woff2" as="font" type="font/woff2" crossorigin="">';

/** The regular face, which the four rendered documents ask for and the shell does not (CX06b, B29). */
const REGULAR =
  '<link rel="preload" href="/fonts/ibm-plex/IBMPlexSans-Regular.woff2" as="font" type="font/woff2" crossorigin="">';

/** The hero's two pictures, as it draws them and as the homepage's render asks for them (CX06b). */
const PHONE_SRCSET = [460, 600, 760, 1140]
  .map((width) => `/images/home/client-today-${width}.avif ${width}w`)
  .join(', ');
const PHONE_SIZES = '(min-width: 1100px) 350px, 300px';
const WINDOW_SRCSET =
  '/images/home/today-needs-you-dark-1x.avif 1x, /images/home/today-needs-you-dark.avif 2x';
const PHONE_PRELOAD = `<link rel="preload" as="image" type="image/avif" imagesrcset="${PHONE_SRCSET}" imagesizes="${PHONE_SIZES}" media="(min-width: 1100px)">`;
const WINDOW_PRELOAD = `<link rel="preload" as="image" type="image/avif" imagesrcset="${WINDOW_SRCSET}" media="(min-width: 1100px)">`;
const WINDOW = `<app-home-window class="hero__window"><picture><source type="image/avif" srcset="${WINDOW_SRCSET}"><img loading="lazy" alt=""></picture></app-home-window>`;
const PHONE = `<app-home-phone class="hero__phone"><picture><source type="image/avif" srcset="${PHONE_SRCSET}" sizes="${PHONE_SIZES}"><img loading="lazy" alt=""></picture></app-home-phone>`;

/** The homepage's three ways to TB Gym's own sign-up (CX06b, Q5): the Menu's, the hero's and the facts'. */
const MENU_DOOR = '<a class="menu__train" href="/train">Train on your own, free</a>';
const HERO_DOOR =
  '<p class="hero__door">Training on your own? <a class="hero__door-link" href="/train"><em>Start free</em><span aria-hidden="true">→</span></a></p>';
const FACTS_DOOR =
  '<li>Have a coach? They send you the invitation. No coach? <a href="/train">Train with TB Gym, free</a>. </li>';

const STATE =
  '<script id="ng-state" type="application/json">{"tb-gym.rendered-signed-out":true,"__nghData__":[]}</script>';

const TALK = '<section id="talk"><form><input name="name"><button>Send</button></form></section>';

const HOME = `<!doctype html><html>${HEAD.replace('</head>', PHONE_PRELOAD + WINDOW_PRELOAD + FACES + REGULAR + '</head>')}<body><app-root ng-version="22.2.1" ngh="3"><app-home>
<nav id="home-menu" hidden="">${MENU_DOOR}</nav><section aria-labelledby="home-title" class="hero"><div class="hero__copy">
<h1 id="home-title">Coach both <br>sides of <br>the week.</h1>${HERO_DOOR}</div><figure class="hero__media">${WINDOW}${PHONE}</figure></section>
<ul class="facts__list">${FACTS_DOOR}</ul>${TALK}</app-home></app-root>
<script src="main-ABC.js" type="module"></script>
${STATE}
</body></html>`;

const CHANGELOG = `<!doctype html><html>${HEAD.replace('</head>', FACES + REGULAR + '</head>')}<body><app-root ng-version="22.2.1" ngh="3"><app-changelog>
<h1>What changed</h1><h2><time datetime="2026-10-13">13 Oct 2026</time></h2><ul><li>The homepage, rebuilt.</li></ul>
</app-changelog></app-root>
<script src="main-ABC.js" type="module"></script>
${STATE}
</body></html>`;

const SHELL = `<!doctype html><html>${HEAD}<body><app-root></app-root>
<script src="main-ABC.js" type="module"></script></body></html>`;

const SIGN_IN_FORM =
  '<form class="auth-form" novalidate><input id="sign-in-email" type="email" formcontrolname="email">' +
  '<input id="sign-in-password" type="password" formcontrolname="password">' +
  '<button class="tb-button auth-submit" type="submit" disabled="">Sign in</button></form>';

const SIGN_IN = `<!doctype html><html>${HEAD.replace('</head>', REGULAR + '</head>')}<body><app-root ng-version="22.2.1" ngh="3"><app-sign-in>
<h1 class="auth-title">Welcome <em>back.</em></h1>${SIGN_IN_FORM}</app-sign-in></app-root>
<script src="main-ABC.js" type="module"></script>
${STATE}
</body></html>`;

/** `/train`'s head (CX06a): the shared tags, with its own title and picture in place of the coaches'. */
const TRAIN_HEAD = HEAD.replace(
  'TB Gym: coach both sides of the week',
  'Your first week of training, free · TB Gym',
)
  .replace('/images/og-home.jpg', '/images/og-train.jpg')
  .replace('<title>TB Gym</title>', '<title>Your first week of training, free · TB Gym</title>');

const TRAIN = `<!doctype html><html>${TRAIN_HEAD.replace('</head>', REGULAR + '</head>')}<body><app-root ng-version="22.2.1" ngh="3"><app-train>
<app-week-bar class="train-bar" aria-hidden="true"><svg class="drawing" viewBox="0 0 480 48"></svg></app-week-bar>
<h1 class="auth-title">Your first week, <em>in a minute.</em></h1><p class="auth-lead">Sign up, answer a few questions, and get a week of training.</p>
<a class="train-start" href="/train/sign-up">Start free</a><p class="auth-alt"><span>Only want a logbook?</span> <a class="auth-link" href="/train/sign-up">Start without a plan</a></p>
<p>TB Gym’s own plans are for people who live in Lebanon.</p></app-train></app-root>
<script src="main-ABC.js" type="module" fetchpriority="low"></script>
${STATE}
</body></html>`;

const BUILD = {
  'index.html': HOME,
  'changelog/index.html': CHANGELOG,
  'auth/sign-in/index.html': SIGN_IN,
  'train/index.html': TRAIN,
  'index.csr.html': SHELL,
};

/** Writes the given files as a build output and inspects it; a null file is left missing. */
function inspect(files, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'tb-gym-prerender-check-'));
  try {
    for (const [name, content] of Object.entries(files)) {
      if (content === null) continue;
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), content);
    }
    return checkPrerender(root, options);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/**
 * The private pre-launch build's homepage (R6.2h): a stand-in drawn in the coach's window's place,
 * so its hero draws and asks for the phone alone, and the noindex tag.
 */
const PRIVATE_HOME = HOME.replace(WINDOW_PRELOAD, '')
  .replace(WINDOW, '')
  .replace(
    '<h1 id="home-title">',
    '<app-home-placeholder data-placeholder="hero"><img src="/placeholders/hero.jpg" alt=""><span class="mark">Placeholder · hero.jpg</span></app-home-placeholder><h1 id="home-title">',
  )
  .replace('</head>', '<meta name="robots" content="noindex, nofollow"></head>');

const PRIVATE_CHANGELOG = CHANGELOG.replace(
  '</head>',
  '<meta name="robots" content="noindex, nofollow"></head>',
);

test('accepts a build whose homepage and changelog are finished HTML and whose shell is plain', () => {
  assert.deepEqual(inspect(BUILD), []);
});

test('rejects a homepage that lost its headline, a preview tag or the render mark', () => {
  const findings = inspect({
    ...BUILD,
    'index.html': HOME.replace('the week.', 'the month.')
      .replace(/<meta property="og:image" [^>]*>/, '')
      .replace(' ngh="3"', ''),
  });
  assert.equal(findings.length, 3, findings.join('\n'));
  assert.match(findings.join('\n'), /headline "the week\."/);
  assert.match(findings.join('\n'), /og:image tag/);
  assert.match(findings.join('\n'), /hydration mark/);
});

test('rejects a homepage with no session mark for the browser', () => {
  const findings = inspect({
    ...BUILD,
    'index.html': HOME.replace('"tb-gym.rendered-signed-out":true,', ''),
  });
  assert.equal(findings.length, 1, findings.join('\n'));
  assert.match(findings[0], /rendered signed out/);
});

test('rejects a homepage without the Talk-to-us form, or one that loads analytics at build time', () => {
  assert.deepEqual(inspect({ ...BUILD, 'index.html': HOME.replace(TALK, '') }), [
    'index.html does not hold the Talk-to-us form.',
  ]);
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace('</head>', '<script async src="/stats/pa-x.js"></script></head>'),
    }),
    ['index.html loads the analytics script at build time.'],
  );
});

test('rejects an inline script, which the content security policy would refuse', () => {
  const findings = inspect({
    ...BUILD,
    'index.html': HOME.replace(
      '<body>',
      '<body><script>window.__jsaction_bootstrap(document.body,"ng",["click"],[]);</script>',
    ),
  });
  assert.deepEqual(findings, [
    "index.html holds an inline script, which the CSP (script-src 'self') would refuse.",
  ]);
});

test('rejects a changelog that is missing, lost its title or its dated releases', () => {
  assert.match(
    inspect({ ...BUILD, 'changelog/index.html': null }).join('\n'),
    /changelog[\\/]index\.html is missing/,
  );
  const findings = inspect({
    ...BUILD,
    'changelog/index.html': CHANGELOG.replace(
      '<h1>What changed</h1>',
      '<p>What changed</p>',
    ).replace(/<time[^>]*>/, '<span>'),
  });
  assert.match(findings.join('\n'), /title "What changed" as its <h1>/);
  assert.match(findings.join('\n'), /no dated release/);
});

test('rejects a sign-in page that is missing, lost its title or its form, or its render mark', () => {
  assert.match(
    inspect({ ...BUILD, 'auth/sign-in/index.html': null }).join('\n'),
    /auth[\\/]sign-in[\\/]index\.html is missing/,
  );
  const findings = inspect({
    ...BUILD,
    'auth/sign-in/index.html': SIGN_IN.replace('Welcome', 'Hello')
      .replace(' id="sign-in-password"', '')
      .replace('"tb-gym.rendered-signed-out":true,', ''),
  });
  assert.equal(findings.length, 3, findings.join('\n'));
  assert.match(findings.join('\n'), /title "Welcome back\." as its <h1>/);
  assert.match(findings.join('\n'), /sign-in form and its two fields/);
  assert.match(findings.join('\n'), /rendered signed out/);
});

test('rejects a sign-in page that would submit natively before the app is live, or names a field', () => {
  assert.deepEqual(
    inspect({
      ...BUILD,
      'auth/sign-in/index.html': SIGN_IN.replace(' disabled=""', ''),
    }),
    ['auth/sign-in/index.html submits before the app is live: its button is not disabled.'],
  );
  assert.deepEqual(
    inspect({
      ...BUILD,
      'auth/sign-in/index.html': SIGN_IN.replace(
        'type="password"',
        'type="password" name="password"',
      ),
    }),
    ['auth/sign-in/index.html has a named field, which a native submit would put in the address.'],
  );
});

test('rejects a /train page that is missing, lost its title, its link to the form or its render mark', () => {
  assert.match(
    inspect({ ...BUILD, 'train/index.html': null }).join('\n'),
    /train[\\/]index\.html is missing/,
  );
  const findings = inspect({
    ...BUILD,
    'train/index.html': TRAIN.replace('<em>in a minute.</em>', '<em>Today.</em>')
      .replaceAll('href="/train/sign-up"', 'href="/auth/register"')
      .replace(' ngh="3"', ''),
  });
  assert.deepEqual(findings, [
    'train/index.html does not hold the title "Your first week, in a minute." as its <h1>.',
    'train/index.html holds no link to the form.',
    'train/index.html was not rendered by Angular: <app-root> carries no hydration mark.',
  ]);
});

test('rejects a /train page that keeps the coaches’ preview or holds a preview tag twice', () => {
  const coachesHead = TRAIN.replace(
    'content="Your first week of training, free · TB Gym"',
    'content="TB Gym: coach both sides of the week"',
  ).replace('/images/og-train.jpg', '/images/og-home.jpg');
  assert.deepEqual(inspect({ ...BUILD, 'train/index.html': coachesHead }), [
    "train/index.html keeps the coaches' og:title, not its own.",
    "train/index.html keeps the coaches' og:image, not its own.",
  ]);
  // Added beside the shared one rather than in its place: the first match is its own, the second the coaches'.
  assert.deepEqual(
    inspect({
      ...BUILD,
      'train/index.html': TRAIN.replace(
        '</head>',
        '<meta property="og:title" content="TB Gym: coach both sides of the week"><title>TB Gym</title></head>',
      ),
    }),
    ['train/index.html holds the og:title tag 2 times.', 'train/index.html holds 2 titles.'],
  );
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace('</head>', '<meta name="description" content="Again."></head>'),
    }),
    ['index.html holds the description tag 2 times.'],
  );
});

test('rejects a /train page that names a price or a currency, in its words or its tags', () => {
  for (const [from, to] of [
    ['get a week of training.', 'get a week of training. Pro is $15 a month.'],
    ['get a week of training.', 'get a week of training. Pro costs 15 USD.'],
    ['get a week of training.', 'get a week of training. See our prices.'],
    ['content="One place."', 'content="Pro for 1,300,000 LBP."'],
  ]) {
    assert.deepEqual(
      inspect({ ...BUILD, 'train/index.html': TRAIN.replace(from, to) }),
      ['train/index.html names a price or a currency.'],
      to,
    );
  }
});

test('rejects a /train page that asks for the homepage’s faces, and a shell that holds its words', () => {
  assert.equal(
    inspect({ ...BUILD, 'train/index.html': TRAIN.replace(REGULAR, FACES + REGULAR) }).filter(
      (line) => line.startsWith('train/index.html asks for'),
    ).length,
    2,
  );
  assert.match(
    inspect({ ...BUILD, 'index.csr.html': TRAIN }).join('\n'),
    /index\.csr\.html holds page text \("Your first week,"\)/,
  );
});

test('rejects a shell that holds sign-in’s words', () => {
  assert.match(
    inspect({ ...BUILD, 'index.csr.html': SIGN_IN }).join('\n'),
    /index\.csr\.html holds page text \("Welcome"\)/,
  );
});

test('rejects a shell that is the homepage or the changelog, and a missing shell', () => {
  assert.match(
    inspect({ ...BUILD, 'index.csr.html': HOME }).join('\n'),
    /index\.csr\.html holds page text/,
  );
  assert.match(
    inspect({ ...BUILD, 'index.csr.html': CHANGELOG }).join('\n'),
    /index\.csr\.html holds page text \("What changed"\)/,
  );
  assert.match(
    inspect({ ...BUILD, 'index.csr.html': null }).join('\n'),
    /index\.csr\.html is missing/,
  );
});

test('a shell that keeps the preview tags is still plain: attribute text is not page text', () => {
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.csr.html': SHELL.replace('<app-root></app-root>', '<app-root></app-root><!-- ok -->'),
    }),
    [],
  );
});

test('rejects a homepage or changelog that stopped asking for the homepage’s faces, and sign-in or the shell asking for them', () => {
  const findings = inspect({
    ...BUILD,
    'index.html': HOME.replace(FACES, ''),
    'changelog/index.html': CHANGELOG.replace(
      FACES,
      FACES.split('<link').slice(0, 2).join('<link'),
    ),
    'auth/sign-in/index.html': SIGN_IN.replace(REGULAR, FACES + REGULAR),
    'index.csr.html': SHELL.replace('</head>', FACES + '</head>'),
  });
  assert.equal(findings.length, 7, findings.join('\n'));
  assert.equal(findings.filter((line) => line.startsWith('index.html does not ask for')).length, 2);
  assert.match(
    findings.join('\n'),
    /changelog\/index\.html does not ask for \/fonts\/ibm-plex\/IBMPlexMono-Medium\.woff2/,
  );
  assert.equal(
    findings.filter((line) => line.startsWith('auth/sign-in/index.html asks for')).length,
    2,
  );
  assert.equal(findings.filter((line) => line.startsWith('index.csr.html asks for')).length, 2);
});

// ---- What each document asks for with itself (trainee fix plan CX06b, the coachless review's B29) ----

test('rejects a shell that asks for the regular face, and a rendered page that does not, or twice', () => {
  assert.deepEqual(
    inspect({ ...BUILD, 'index.csr.html': SHELL.replace('</head>', REGULAR + '</head>') }),
    [
      "index.csr.html asks for /fonts/ibm-plex/IBMPlexSans-Regular.woff2: the shell's words wait for the scripts, and on a second load in the same tab Chrome warns it went unused (B29).",
    ],
  );
  const findings = inspect({
    ...BUILD,
    'index.html': HOME.replace(REGULAR, ''),
    'changelog/index.html': CHANGELOG.replace(REGULAR, REGULAR + REGULAR),
    'auth/sign-in/index.html': SIGN_IN.replace(REGULAR, ''),
    'train/index.html': TRAIN.replace(REGULAR, ''),
  });
  assert.deepEqual(findings, [
    'index.html asks for /fonts/ibm-plex/IBMPlexSans-Regular.woff2 0 times with the page; once is right, or its first words reflow later.',
    'changelog/index.html asks for /fonts/ibm-plex/IBMPlexSans-Regular.woff2 2 times with the page; once is right, or its first words reflow later.',
    'auth/sign-in/index.html asks for /fonts/ibm-plex/IBMPlexSans-Regular.woff2 0 times with the page; once is right, or its first words reflow later.',
    'train/index.html asks for /fonts/ibm-plex/IBMPlexSans-Regular.woff2 0 times with the page; once is right, or its first words reflow later.',
  ]);
});

test('rejects a shell, sign-in, What changed or /train that asks for the hero’s pictures', () => {
  const withPictures = (html) =>
    html.replace('</head>', PHONE_PRELOAD + WINDOW_PRELOAD + '</head>');
  const findings = inspect({
    ...BUILD,
    'changelog/index.html': withPictures(CHANGELOG),
    'auth/sign-in/index.html': withPictures(SIGN_IN),
    'train/index.html': withPictures(TRAIN),
    'index.csr.html': withPictures(SHELL),
  });
  assert.deepEqual(
    findings,
    [
      'changelog/index.html',
      'auth/sign-in/index.html',
      'train/index.html',
      'index.csr.html',
    ].flatMap((name) => [
      `${name} asks for /images/home/client-today-460.avif, a picture only the homepage's hero draws (CX06b).`,
      `${name} asks for /images/home/today-needs-you-dark-1x.avif, a picture only the homepage's hero draws (CX06b).`,
    ]),
  );
});

test('rejects a homepage that asks for its hero’s pictures other than as the hero draws them', () => {
  assert.deepEqual(inspect({ ...BUILD, 'index.html': HOME.replace(WINDOW_PRELOAD, '') }), [
    "index.html asks for the hero's today-needs-you-dark 0 times; once, from 1100 px, is right.",
  ]);
  assert.deepEqual(
    inspect({ ...BUILD, 'index.html': HOME.replace(PHONE_PRELOAD, PHONE_PRELOAD + PHONE_PRELOAD) }),
    ["index.html asks for the hero's client-today 2 times; once, from 1100 px, is right."],
  );
  // index.html's old request named three widths at 350px while the hero drew four: a wide screen at
  // 150% fetched the phone twice.
  const threeWidths =
    '<link rel="preload" as="image" type="image/avif" imagesrcset="/images/home/client-today-460.avif 460w, /images/home/client-today-760.avif 760w, /images/home/client-today-1140.avif 1140w" imagesizes="350px" media="(min-width: 1100px)">';
  assert.deepEqual(inspect({ ...BUILD, 'index.html': HOME.replace(PHONE_PRELOAD, threeWidths) }), [
    'index.html asks for other files of client-today than its hero draws: a wide screen would fetch it twice.',
  ]);
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace(
        WINDOW_PRELOAD,
        WINDOW_PRELOAD.replace(' media="(min-width: 1100px)"', ''),
      ),
    }),
    [
      'index.html asks for today-needs-you-dark without media="(min-width: 1100px)" and type="image/avif": a phone or a browser without AVIF would fetch a picture it never shows.',
    ],
  );
  assert.deepEqual(inspect({ ...BUILD, 'index.html': HOME.replace(WINDOW, '') }), [
    "index.html's hero no longer draws today-needs-you-dark.",
  ]);
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace(
        '</head>',
        '<link rel="preload" as="image" href="/images/home/stage-week-760.avif"></head>',
      ),
    }),
    ['index.html asks for /images/home/stage-week-760.avif, which its hero does not draw.'],
  );
});

test('rejects a homepage without its three links to /train, and counts no other address', () => {
  assert.deepEqual(inspect({ ...BUILD, 'index.html': HOME.replace(MENU_DOOR, '') }), [
    "index.html holds 2 links to /train; the hero's line, the Menu's last item and the facts make 3.",
  ]);
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace(HERO_DOOR, '')
        .replace(FACTS_DOOR, '')
        .replace(MENU_DOOR, '<a href="/train/sign-up">Train on your own, free</a>'),
    }),
    [
      "index.html holds 0 links to /train; the hero's line, the Menu's last item and the facts make 3.",
    ],
  );
});

test('rejects a production output holding the hero lab’s stylesheet, which a development build may hold', () => {
  const withLab = { ...BUILD, 'hero-lab.css': 'app-hero-lab { color: red; }' };
  assert.deepEqual(inspect(withLab), [
    'the output holds hero-lab.css, which only the development build may (audit WEB-15).',
  ]);
  assert.deepEqual(inspect(withLab, { developmentBuild: true }), []);
});

test('rejects a page that still links the global stylesheet', () => {
  const findings = inspect({
    ...BUILD,
    'changelog/index.html': CHANGELOG.replace(
      '</head>',
      '<link rel="stylesheet" href="styles-ABC.css"></head>',
    ),
  });

  assert.match(findings.join('\n'), /changelog\/index\.html still links the global stylesheet/);
});

// ---- The private pre-launch build's stand-ins must never reach a production build (R6.2h) ----

test('rejects a planted placeholders folder in the output', () => {
  const findings = inspect({ ...BUILD, 'placeholders/hero.jpg': 'planted' });

  assert.deepEqual(findings, [
    'the output holds a placeholders/ folder: the stand-in photographs were copied into it.',
  ]);
});

test('rejects a page or a script that names the placeholders folder, and a page that draws a stand-in', () => {
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace(
        '<h1 id="home-title">',
        '<img src="/placeholders/hero.jpg"><h1 id="home-title">',
      ),
    }),
    ['index.html names the placeholders/ folder: a stand-in photograph is referenced.'],
  );
  assert.deepEqual(
    inspect({ ...BUILD, 'chunk-ABC.js': 'const picture = "/placeholders/team.jpg";' }),
    ['chunk-ABC.js names the placeholders/ folder: a stand-in photograph is referenced.'],
  );
  // A fresh clone's private build draws grey stand-ins and names no file; the mark still gives it away.
  assert.deepEqual(
    inspect({
      ...BUILD,
      'index.html': HOME.replace(
        '<h1 id="home-title">',
        '<app-home-placeholder data-placeholder="hero"><div class="missing"></div></app-home-placeholder><h1 id="home-title">',
      ),
    }),
    ['index.html draws a stand-in photograph, which only the private build may.'],
  );
});

test('rejects a page that asks not to be indexed, which only the private build may', () => {
  const findings = inspect({ ...BUILD, 'changelog/index.html': PRIVATE_CHANGELOG });

  assert.deepEqual(findings, [
    'changelog/index.html carries a robots noindex tag, which only the private build may.',
  ]);
});

test('a picture, a font or a source map cannot serve the folder, so only text files are read', () => {
  const findings = inspect({
    ...BUILD,
    'media/photo.jpg': '/placeholders/hero.jpg in a binary',
    'fonts/x.woff2': 'placeholders/',
    'chunk-ABC.js.map':
      '{"sourcesContent":["// the owner puts stand-ins in src/web/placeholders/"]}',
  });

  assert.deepEqual(findings, []);
});

test('in private mode the stand-ins and the noindex tag are required, and the folder is allowed', () => {
  assert.deepEqual(
    inspect(
      {
        ...BUILD,
        'index.html': PRIVATE_HOME,
        'changelog/index.html': PRIVATE_CHANGELOG,
        'placeholders/hero.jpg': 'the owner’s stand-in',
      },
      { privatePreview: true },
    ),
    [],
  );
  const findings = inspect(BUILD, { privatePreview: true });
  assert.deepEqual(findings, [
    'index.html carries no robots noindex tag, which the private pre-launch build must.',
    'index.html asks for /images/home/today-needs-you-dark-1x.avif, which its hero does not draw.',
    'index.html draws no stand-in photograph: this is not the private pre-launch build.',
    'changelog/index.html carries no robots noindex tag, which the private pre-launch build must.',
  ]);
});
