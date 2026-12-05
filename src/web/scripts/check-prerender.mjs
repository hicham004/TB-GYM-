// Fails when the production build no longer carries the homepage, what changed, sign-in or /train
// as finished HTML (UI plan R6.2a, R6.2f, audit UIQ-13, trainee fix plan CX06a), or when it carries
// what only the private pre-launch build may (R6.2h): a stand-in photograph, the placeholders
// folder, or a robots noindex tag. It also holds each document to what it asks for with itself
// (trainee fix plan CX06b, the coachless review's B29): the four rendered pages ask for the regular
// face and the shell does not; the homepage alone asks for its hero's pictures, exactly the files the
// hero draws; and the homepage carries its three links to /train.
//
// `ng build` renders `/` ahead of time into index.html, `/changelog` into changelog/index.html,
// `/auth/sign-in` into auth/sign-in/index.html and `/train` into train/index.html, and keeps the
// plain application shell as index.csr.html; nginx.conf serves the first four to a visitor at their
// own addresses and the shell for every other. This reads all five from the build output and checks
// what each must and must not hold, so a build that quietly stopped pre-rendering (a service touching the browser at
// start-up, a route change) fails here rather than on Google or a slow phone.
// `npm run build` runs it; `node scripts/check-prerender.mjs <dir>` reads another output folder,
// and `--private` checks a private pre-launch build the other way round (its stand-ins and its
// noindex tag must be there).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The homepage headline, as the <h1> in features/home/home-hero.html reads. */
export const HEADLINE = ['Coach both', 'sides of', 'the week.'];

/** The changelog's title, as the <h1> in features/changelog/changelog.html reads. */
export const CHANGELOG_TITLE = 'What changed';

/** Sign-in's title, as the <h1> in features/auth/sign-in.html reads ("Welcome <em>back.</em>"). */
export const SIGN_IN_TITLE = ['Welcome', 'back.'];

/**
 * `/train`'s title, as the <h1> in features/train/train.html reads since CX13d ("Your first week,
 * <em>in a minute.</em>").
 */
export const TRAIN_TITLE = ['Your first week,', 'in a minute.'];

/** `/train`'s own preview (features/train/train-head.ts), which replaces the coaches' in its document. */
export const TRAIN_PREVIEW = {
  title: 'Your first week of training, free · TB Gym',
  image: '/images/og-train.jpg',
};

/** A price or a currency, which `/train`'s document never holds (CX06a): prices wait for a public read. */
const PRICE_OR_CURRENCY = /[$€£]|\b(?:USD|LBP|EUR|prices?)\b/i;

/** The description and link-preview tags index.html declares; each must survive the render, once. */
export const PREVIEW_TAGS = [
  'description',
  'og:title',
  'og:description',
  'og:image',
  'og:image:alt',
  'twitter:card',
];

/**
 * The homepage's own faces (features/home/home-faces.ts): the homepage and what changed draw them and
 * ask for them with the document; sign-in, `/train` and the shell every other page starts from do not, where
 * Chrome warned they went unused (audit UIQ-7).
 */
export const HOME_FACES = [
  '/fonts/ibm-plex/IBMPlexSans-Medium.woff2',
  '/fonts/ibm-plex/IBMPlexMono-Medium.woff2',
];

/**
 * The face every page writes its words in (core/theme/regular-face.ts): the four rendered documents
 * ask for it with themselves; the shell does not, where it went unused (CX06b, B29).
 */
export const REGULAR_FACE = '/fonts/ibm-plex/IBMPlexSans-Regular.woff2';

/**
 * The pictures the homepage's hero draws from 1100 px (features/home/home-hero-preloads.ts), which
 * its document asks for and no other does (CX06b, B29). The private pre-launch build's stand-in
 * photograph takes the coach's window's place (R6.2h), so it asks for the phone alone.
 */
export const HERO_PICTURES = ['client-today', 'today-needs-you-dark'];
export const PRIVATE_HERO_PICTURES = ['client-today'];
export const HERO_MEDIA = '(min-width: 1100px)';

/** The homepage's three ways to TB Gym's own sign-up: the hero's line, the Menu, the facts (CX06b, Q5). */
export const TRAIN_DOORS = 3;

/** Files only a development build carries: the hero lab's stylesheet (audit WEB-15). */
export const DEVELOPMENT_ONLY_FILES = ['hero-lab.css'];

/**
 * The folder the private pre-launch build serves its stand-in photographs from (UI plan R6.2h):
 * `src/web/placeholders/`, copied to this name in the output by the `placeholders` configuration
 * alone. A production output must neither hold it nor name it.
 */
export const PLACEHOLDERS_FOLDER = 'placeholders';

/** How a stand-in names the folder in a page or a script: as a path. */
const PLACEHOLDERS_PATH = /placeholders\//;

/** A stand-in drawn by the page: features/home/home-placeholder.ts marks its host with this. */
const STAND_IN = /\sdata-placeholder="/;

/**
 * The output files whose text can name the folder; pictures and fonts cannot. A source map (a
 * development build's, for the `built` checks; production writes none) embeds every source
 * comment and is read by no browser, so it is left out.
 */
const TEXT_FILES = /\.(?:html|m?js|css|json|txt|webmanifest|svg|xml)$/i;

const DEFAULT_OUTPUT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'dist',
  'tb-gym-web',
  'browser',
);

/**
 * The problems with a build output, or none. `privatePreview` checks a private pre-launch build
 * (R6.2h): the same rules, except that its pages must carry the stand-ins and the noindex tag
 * that a production build must not. `developmentBuild` checks the development build the `built`
 * Playwright project serves, which may carry the development-only files.
 */
export function checkPrerender(
  browserDirectory = DEFAULT_OUTPUT,
  { privatePreview = false, developmentBuild = false } = {},
) {
  const findings = [];
  const read = (name) => {
    const path = join(browserDirectory, name);
    if (!existsSync(path)) {
      findings.push(`${name} is missing from ${browserDirectory}.`);
      return null;
    }
    return readFileSync(path, 'utf8');
  };
  const home = read('index.html');
  const changelog = read(join('changelog', 'index.html'));
  const signIn = read(join('auth', 'sign-in', 'index.html'));
  const train = read(join('train', 'index.html'));
  const shell = read('index.csr.html');

  if (home !== null) {
    const text = visibleText(home);
    for (const part of HEADLINE) {
      if (!text.includes(part)) findings.push(`index.html does not hold the headline "${part}".`);
    }
    if (!/<h1[\s>]/.test(home)) findings.push('index.html has no <h1>.');
    // Talk to us (R6.2g) arrives with the page; analytics never does (it waits for the settings).
    if (!/<section[^>]*\sid="talk"/.test(home) || !/<form[\s>]/.test(home)) {
      findings.push('index.html does not hold the Talk-to-us form.');
    }
    if (/<script[^>]*src="\/stats\//.test(home)) {
      findings.push('index.html loads the analytics script at build time.');
    }
    for (const tag of PREVIEW_TAGS) {
      if (!metaContent(home, tag)) findings.push(`index.html lacks the ${tag} tag or its content.`);
    }
    findings.push(...renderedPageProblems(home, 'index.html', privatePreview));
    findings.push(...facePreloadProblems(home, 'index.html', true));
    findings.push(
      ...heroPreloadProblems(
        home,
        'index.html',
        privatePreview ? PRIVATE_HERO_PICTURES : HERO_PICTURES,
      ),
    );
    // The door is in the HTML whatever sign-up's state, so a crawler follows it and nothing arrives late.
    const doors = home.match(/<a\s[^>]*\bhref="\/train"[^>]*>/g)?.length ?? 0;
    if (doors !== TRAIN_DOORS) {
      findings.push(
        `index.html holds ${doors} links to /train; the hero's line, the Menu's last item and the facts make ${TRAIN_DOORS}.`,
      );
    }
    if (privatePreview && !STAND_IN.test(home)) {
      findings.push(
        'index.html draws no stand-in photograph: this is not the private pre-launch build.',
      );
    }
  }

  if (changelog !== null) {
    const text = visibleText(changelog);
    if (!text.includes(CHANGELOG_TITLE) || !/<h1[\s>]/.test(changelog)) {
      findings.push(
        `changelog/index.html does not hold the title "${CHANGELOG_TITLE}" as its <h1>.`,
      );
    }
    if (!/<time\s[^>]*datetime="\d{4}-\d{2}-\d{2}"/.test(changelog)) {
      findings.push('changelog/index.html holds no dated release.');
    }
    findings.push(...renderedPageProblems(changelog, 'changelog/index.html', privatePreview));
    findings.push(...facePreloadProblems(changelog, 'changelog/index.html', true));
    findings.push(...homePicturePreloadProblems(changelog, 'changelog/index.html'));
  }

  if (signIn !== null) {
    const text = visibleText(signIn);
    if (!SIGN_IN_TITLE.every((part) => text.includes(part)) || !/<h1[\s>]/.test(signIn)) {
      findings.push(
        `auth/sign-in/index.html does not hold the title "${SIGN_IN_TITLE.join(' ')}" as its <h1>.`,
      );
    }
    if (
      !/<form[\s>]/.test(signIn) ||
      !/<input[^>]*\sid="sign-in-email"/.test(signIn) ||
      !/<input[^>]*\sid="sign-in-password"/.test(signIn)
    ) {
      findings.push('auth/sign-in/index.html does not hold the sign-in form and its two fields.');
    }
    // Until the app is live, Enter or a tap must not submit natively: it would reload the page and
    // lose what was typed. And no field may carry a name, which a native submit would put in the URL.
    if (!/<button(?=[^>]*\bauth-submit\b)(?=[^>]*\sdisabled[\s=>])[^>]*>/.test(signIn)) {
      findings.push(
        'auth/sign-in/index.html submits before the app is live: its button is not disabled.',
      );
    }
    if (/<input[^>]*\sname="/.test(signIn)) {
      findings.push(
        'auth/sign-in/index.html has a named field, which a native submit would put in the address.',
      );
    }
    // The private build says noindex in the documents its home header is on; the server's header
    // covers sign-in there (private-preview.mjs).
    findings.push(
      ...renderedPageProblems(signIn, 'auth/sign-in/index.html', privatePreview, {
        robotsTagRequired: false,
      }),
    );
    findings.push(...facePreloadProblems(signIn, 'auth/sign-in/index.html', false));
    findings.push(...homePicturePreloadProblems(signIn, 'auth/sign-in/index.html'));
  }

  if (train !== null) {
    const text = visibleText(train);
    if (!TRAIN_TITLE.every((part) => text.includes(part)) || !/<h1[\s>]/.test(train)) {
      findings.push(
        `train/index.html does not hold the title "${TRAIN_TITLE.join(' ')}" as its <h1>.`,
      );
    }
    // Its ways in are plain links, so they open the form before the app is live.
    if (!/<a\s[^>]*href="\/train\/sign-up"/.test(train)) {
      findings.push('train/index.html holds no link to the form.');
    }
    for (const tag of PREVIEW_TAGS) {
      if (!metaContent(train, tag)) {
        findings.push(`train/index.html lacks the ${tag} tag or its content.`);
      }
    }
    if (metaContent(train, 'og:title') !== TRAIN_PREVIEW.title) {
      findings.push("train/index.html keeps the coaches' og:title, not its own.");
    }
    if (metaContent(train, 'og:image') !== TRAIN_PREVIEW.image) {
      findings.push("train/index.html keeps the coaches' og:image, not its own.");
    }
    if (PRICE_OR_CURRENCY.test(wordsOf(train))) {
      findings.push('train/index.html names a price or a currency.');
    }
    // As sign-in: the private build's server header says noindex there (private-preview.mjs).
    findings.push(
      ...renderedPageProblems(train, 'train/index.html', privatePreview, {
        robotsTagRequired: false,
      }),
    );
    findings.push(...facePreloadProblems(train, 'train/index.html', false));
    findings.push(...homePicturePreloadProblems(train, 'train/index.html'));
  }

  // A page's own head replaces the one index.html gives every page; it never adds a second. Each
  // asks for the regular face with itself, once.
  for (const [name, html] of [
    ['index.html', home],
    ['changelog/index.html', changelog],
    ['auth/sign-in/index.html', signIn],
    ['train/index.html', train],
  ]) {
    if (html === null) continue;
    findings.push(...duplicateTagProblems(html, name));
    findings.push(...regularFacePreloadProblems(html, name, true));
  }

  if (shell !== null) {
    if (!/<app-root><\/app-root>/.test(shell)) {
      findings.push('index.csr.html is not the plain shell: <app-root> is not empty.');
    }
    const text = visibleText(shell);
    for (const part of [...HEADLINE, CHANGELOG_TITLE, ...SIGN_IN_TITLE, TRAIN_TITLE[0]]) {
      if (text.includes(part)) {
        findings.push(
          `index.csr.html holds page text ("${part}"): a deep link would show that page first.`,
        );
      }
    }
    findings.push(...facePreloadProblems(shell, 'index.csr.html', false));
    findings.push(...regularFacePreloadProblems(shell, 'index.csr.html', false));
    findings.push(...homePicturePreloadProblems(shell, 'index.csr.html'));
  }

  if (!privatePreview) findings.push(...placeholderLeaks(browserDirectory));
  if (!developmentBuild) {
    for (const file of DEVELOPMENT_ONLY_FILES) {
      if (existsSync(join(browserDirectory, file))) {
        findings.push(
          `the output holds ${file}, which only the development build may (audit WEB-15).`,
        );
      }
    }
  }

  return findings;
}

/**
 * What a production output must not carry from the private pre-launch build (R6.2h): the
 * placeholders folder itself, a file that names it, or a page that draws a stand-in. Every text
 * file of the output is read, because a stand-in's address could sit in a script as well as a page.
 */
export function placeholderLeaks(browserDirectory) {
  const findings = [];
  if (existsSync(join(browserDirectory, PLACEHOLDERS_FOLDER))) {
    findings.push(
      `the output holds a ${PLACEHOLDERS_FOLDER}/ folder: the stand-in photographs were copied into it.`,
    );
  }
  for (const file of filesUnder(browserDirectory)) {
    const name = relative(browserDirectory, file).split(sep).join('/');
    if (name.startsWith(`${PLACEHOLDERS_FOLDER}/`) || !TEXT_FILES.test(name)) continue;
    const content = readFileSync(file, 'utf8');
    if (PLACEHOLDERS_PATH.test(content)) {
      findings.push(
        `${name} names the ${PLACEHOLDERS_FOLDER}/ folder: a stand-in photograph is referenced.`,
      );
    } else if (name.endsWith('.html') && STAND_IN.test(content)) {
      findings.push(`${name} draws a stand-in photograph, which only the private build may.`);
    }
  }
  return findings;
}

/** What every pre-rendered page must and must not carry, whatever its words. */
function renderedPageProblems(html, name, privatePreview, { robotsTagRequired = true } = {}) {
  const findings = [];
  if (!/<app-root[^>]*\sngh="/.test(html)) {
    findings.push(`${name} was not rendered by Angular: <app-root> carries no hydration mark.`);
  }
  if (
    !/<script id="ng-state" type="application\/json">[^<]*"tb-gym\.rendered-signed-out":true/.test(
      html,
    )
  ) {
    findings.push(`${name} has no "rendered signed out" mark for the session store.`);
  }
  if (/<script(?![^>]*type="application\/json")[^>]*>[^<]/.test(html)) {
    findings.push(
      `${name} holds an inline script, which the CSP (script-src 'self') would refuse.`,
    );
  }
  if (/<link\s+rel="stylesheet"/.test(html)) {
    findings.push(
      `${name} still links the global stylesheet: scripts/inline-home-styles.mjs did not run.`,
    );
  }
  // The private build asks not to be indexed in its own document (R6.2h); the public one never does.
  const robots = metaContent(html, 'robots');
  const noindex = robots !== null && /noindex/.test(robots);
  if (privatePreview && !noindex && robotsTagRequired) {
    findings.push(
      `${name} carries no robots noindex tag, which the private pre-launch build must.`,
    );
  } else if (!privatePreview && noindex) {
    findings.push(`${name} carries a robots noindex tag, which only the private build may.`);
  }
  return findings;
}

/** A document that holds a preview tag, or its title, more than once. */
function duplicateTagProblems(html, name) {
  const findings = [];
  for (const tag of PREVIEW_TAGS) {
    const pattern = new RegExp(`<meta\\s[^>]*(?:name|property)="${escapeRegExp(tag)}"`, 'g');
    const count = html.match(pattern)?.length ?? 0;
    if (count > 1) findings.push(`${name} holds the ${tag} tag ${count} times.`);
  }
  const titles = html.match(/<title[\s>]/g)?.length ?? 0;
  if (titles > 1) findings.push(`${name} holds ${titles} titles.`);
  return findings;
}

/** The fonts a document asks for with itself: its `<link rel="preload" as="font">` addresses. */
function fontPreloads(html) {
  return [...html.matchAll(/<link\s[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => /\srel="preload"/.test(tag) && /\sas="font"/.test(tag))
    .map((tag) => /\shref="([^"]+)"/.exec(tag)?.[1] ?? '');
}

/** Whether a document asks for the homepage's own faces exactly when it draws them. */
function facePreloadProblems(html, name, drawsThem) {
  const fonts = fontPreloads(html);
  return HOME_FACES.filter((face) => fonts.includes(face) !== drawsThem).map((face) =>
    drawsThem
      ? `${name} does not ask for ${face} with the page: its headline would reflow when it arrives.`
      : `${name} asks for ${face}, which only the homepage and what changed draw (audit UIQ-7).`,
  );
}

/** Whether a document asks for the regular face exactly when the build rendered it, and once. */
function regularFacePreloadProblems(html, name, rendered) {
  const asked = fontPreloads(html).filter((href) => href === REGULAR_FACE).length;
  if (rendered && asked !== 1) {
    return [
      `${name} asks for ${REGULAR_FACE} ${asked} times with the page; once is right, or its first words reflow later.`,
    ];
  }
  if (!rendered && asked > 0) {
    return [
      `${name} asks for ${REGULAR_FACE}: the shell's words wait for the scripts, and on a second load in the same tab Chrome warns it went unused (B29).`,
    ];
  }
  return [];
}

/** The value of one attribute of a tag, or null. */
function attributeOf(tag, name) {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

/** The homepage's pictures of the app, by their folder. */
const HOME_PICTURE = /\/images\/home\//;

/** The pictures a document asks for with itself: its `<link rel="preload" as="image">` tags. */
function imagePreloads(html) {
  return [...html.matchAll(/<link\s[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => /\srel="preload"/.test(tag) && /\sas="image"/.test(tag))
    .map((tag) => ({
      srcset: attributeOf(tag, 'imagesrcset') ?? attributeOf(tag, 'href') ?? '',
      sizes: attributeOf(tag, 'imagesizes'),
      media: attributeOf(tag, 'media'),
      type: attributeOf(tag, 'type'),
    }));
}

/** The AVIF sources the homepage's hero draws: the `<source>`s inside its `<section class="hero">`. */
function heroSources(html) {
  const hero =
    /<section\s[^>]*\bclass="hero(?:\s[^"]*)?"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0] ?? '';
  return [...hero.matchAll(/<source\s[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => attributeOf(tag, 'type') === 'image/avif')
    .map((tag) => ({ srcset: attributeOf(tag, 'srcset') ?? '', sizes: attributeOf(tag, 'sizes') }));
}

/** The first file a picture request names, to say which picture it is. */
function firstFile(request) {
  return request.srcset.trim().split(/[\s,]+/)[0];
}

/** Whether a request or a source shows one of the homepage's pictures, by its name. */
function shows(picture) {
  return (entry) => entry.srcset.includes(`/images/home/${picture}-`);
}

/**
 * Whether the homepage asks for exactly the pictures its hero draws: each once, the very files and
 * sizes its `<source>` names (or a wide screen fetches the picture twice), from 1100 px and as AVIF
 * (or a phone, or a browser without AVIF, fetches one it never shows), and nothing else.
 */
function heroPreloadProblems(html, name, pictures) {
  const findings = [];
  const requests = imagePreloads(html).filter((request) => HOME_PICTURE.test(request.srcset));
  const sources = heroSources(html);
  for (const picture of pictures) {
    const drawn = sources.find(shows(picture));
    const asked = requests.filter(shows(picture));
    if (!drawn) findings.push(`${name}'s hero no longer draws ${picture}.`);
    if (asked.length !== 1) {
      findings.push(
        `${name} asks for the hero's ${picture} ${asked.length} times; once, from 1100 px, is right.`,
      );
      continue;
    }
    const [request] = asked;
    if (drawn && (request.srcset !== drawn.srcset || request.sizes !== drawn.sizes)) {
      findings.push(
        `${name} asks for other files of ${picture} than its hero draws: a wide screen would fetch it twice.`,
      );
    }
    if (request.media !== HERO_MEDIA || request.type !== 'image/avif') {
      findings.push(
        `${name} asks for ${picture} without media="${HERO_MEDIA}" and type="image/avif": a phone or a browser without AVIF would fetch a picture it never shows.`,
      );
    }
  }
  for (const request of requests) {
    if (!pictures.some((picture) => shows(picture)(request))) {
      findings.push(`${name} asks for ${firstFile(request)}, which its hero does not draw.`);
    }
  }
  return findings;
}

/** Any of the homepage's pictures asked for by another document, which never draws them (B29). */
function homePicturePreloadProblems(html, name) {
  return imagePreloads(html)
    .filter((request) => HOME_PICTURE.test(request.srcset))
    .map(
      (request) =>
        `${name} asks for ${firstFile(request)}, a picture only the homepage's hero draws (CX06b).`,
    );
}

/** Every file under a folder, deepest last. */
function filesUnder(directory) {
  const files = [];
  const visit = (path) => {
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats) return;
    if (stats.isDirectory()) {
      for (const entry of readdirSync(path)) visit(join(path, entry));
    } else {
      files.push(path);
    }
  };
  visit(directory);
  return files;
}

/** The document's text without its tags, so an attribute value (og:title) does not count as page text. */
function visibleText(html) {
  return html.replace(/<[^>]*>/g, ' ');
}

/** What a document says, in its text and in its tags' content, leaving out its styles and scripts. */
function wordsOf(html) {
  return html
    .replace(/<(style|script)[\s>][\s\S]*?<\/\1>/g, ' ')
    .replace(/<[^>]*\scontent="([^"]*)"[^>]*>/g, ' $1 ')
    .replace(/<[^>]*>/g, ' ');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The non-empty content of the <meta> whose name or property is `name`, or null. */
function metaContent(html, name) {
  const tag = new RegExp(`<meta\\s[^>]*(?:name|property)="${escapeRegExp(name)}"[^>]*>`).exec(html);
  if (!tag) return null;
  const content = /\scontent="([^"]*)"/.exec(tag[0]);
  return content && content[1].trim() ? content[1] : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const privatePreview = args.includes('--private');
  const named = args.find((arg) => !arg.startsWith('--'));
  const directory = named ? resolve(named) : DEFAULT_OUTPUT;
  const findings = checkPrerender(directory, { privatePreview });
  if (findings.length > 0) {
    console.error(
      `${findings.length} pre-render problem(s) in ${directory}:\n${findings.map((line) => `  ${line}`).join('\n')}`,
    );
    process.exitCode = 1;
  } else if (privatePreview) {
    console.log(
      `The private pre-launch build holds its stand-ins and its noindex tag, besides everything the public page holds (${directory}).`,
    );
  } else {
    console.log(
      `The built homepage holds its headline, preview tags, hero pictures and three ways to /train, the changelog its releases, sign-in its form, /train its own preview and its way in, the four the regular face, the shell none of them, and nothing names the placeholders folder (${directory}).`,
    );
  }
}
