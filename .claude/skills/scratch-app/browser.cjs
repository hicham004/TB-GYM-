/**
 * Looks at a running copy of TB Gym as a demo person: signs in through the real sign-in page, opens screens,
 * saves stills and lists what went wrong. See SKILL.md beside this file.
 *
 * From the command line, one line per screen:
 *   node browser.cjs --copy u1 --as maya --go /,/progress --phone --out artifacts/u1/stills [--axe] [--text] [--full] [--dark]
 *
 * From a script of your own, for anything that needs clicks:
 *   const { open } = require('<this file>');
 *   const maya = await open({ copy: 'u1', as: 'maya', phone: true, out: 'artifacts/u1/stills' });
 *   await maya.go('/progress'); await maya.page.getByRole('button', { name: 'All time' }).click();
 *   await maya.shot('all-time'); console.log(await maya.text()); console.log(maya.problems); await maya.close();
 *
 * `as` is a name from ACCOUNTS in src/web/e2e/live/support.ts (maya, coachLea, owner, houseMax...) or an email;
 * leave it out for a visitor. `base` (--base) is an address in place of a copy's name.
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..', '..', '..');
const modules = path.join(root, 'src', 'web', 'node_modules');
const { chromium } = require(path.join(modules, '@playwright', 'test'));

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

/** The demo people and their password, read from the live specs' own list so there is one copy of it. */
function people() {
  const source = fs.readFileSync(path.join(root, 'src', 'web', 'e2e', 'live', 'support.ts'), 'utf8');
  const password = /DEMO_PASSWORD = '([^']+)'/.exec(source)?.[1];
  const block = /export const ACCOUNTS = \{([\s\S]*?)\n\} as const/.exec(source)?.[1];
  if (!password || !block) throw new Error('ACCOUNTS or DEMO_PASSWORD moved in src/web/e2e/live/support.ts; update browser.cjs.');
  const accounts = Object.fromEntries([...block.matchAll(/^\s*(\w+): '([^']+)'/gm)].map((match) => [match[1], match[2]]));
  return { password, accounts };
}

function emailOf(who) {
  const { accounts } = people();
  const email = who.includes('@') ? who : accounts[who];
  if (!email) throw new Error(`No demo person is called ${who}. Known: ${Object.keys(accounts).join(', ')}.`);
  return email;
}

function addressOf({ base, copy }) {
  if (base) return base.replace(/\/$/, '');
  if (!copy) throw new Error('Name the copy (copy / --copy) or give its address (base / --base).');
  const file = path.join(root, 'artifacts', 'scratch-app', copy, 'state.json');
  if (!fs.existsSync(file)) throw new Error(`No copy is called ${copy}: start it with scratch-app.ps1 -Start -Name ${copy}.`);
  const { phase, webPort } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!webPort) throw new Error(`${copy} has no web app${phase === 'ready' ? '; it was started with -NoWeb' : ' yet'}.`);
  return `http://localhost:${webPort}`;
}

async function open(options) {
  const base = addressOf(options);
  if (options.as) emailOf(options.as);
  const out = path.resolve(root, options.out ?? 'artifacts/scratch-app-stills');
  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...(options.phone ? PHONE : DESKTOP),
    baseURL: base,
    locale: 'en-US',
    timezoneId: 'Asia/Beirut',
    colorScheme: options.dark ? 'dark' : 'light',
    // Stills are taken at rest; pass motion: true to see the animations.
    reducedMotion: options.motion ? 'no-preference' : 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);

  /** Console errors, page errors, failed requests and answers of 400 and up, in order. Read it, then empty it. */
  const problems = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text().slice(0, 300)}`));
  page.on('pageerror', (error) => problems.push(`page error: ${error.message.slice(0, 300)}`));
  page.on('requestfailed', (request) => {
    // A navigation cancels what the last screen was still asking for; that is not a fault.
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(`failed: ${request.method()} ${request.url()} ${request.failure()?.errorText}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.request().method()} ${response.url().replace(base, '')}`);
  });

  const settle = async () => {
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
  };
  const person = {
    page,
    context,
    base,
    problems,
    settle,
    async go(target) {
      await page.goto(target);
      await settle();
    },
    /** What the screen says, without the picture: cheaper to read than a still. An open sheet or menu comes last. */
    async text(limit = 2500) {
      const words = await page.evaluate(() => {
        const main = document.querySelector('main');
        const onTop = main && document.querySelector('.cdk-overlay-container')?.innerText.trim();
        return (main ?? document.body).innerText + (onTop ? `\n[open on top]\n${onTop}` : '');
      });
      return words.replace(/\s*\n\s*/g, '\n').slice(0, limit);
    },
    async shot(name, { full = false } = {}) {
      fs.mkdirSync(out, { recursive: true });
      const file = path.join(out, `${name.replace(/[^\w.-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '')}.png`);
      await page.screenshot({ path: file, fullPage: full });
      return file;
    },
    /** Pixels the page can be scrolled sideways; anything above 0 is a layout fault. */
    overflow: () => page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)),
    async axe() {
      const { default: AxeBuilder } = require(path.join(modules, '@axe-core', 'playwright'));
      const { violations } = await new AxeBuilder({ page }).analyze();
      return violations.map((violation) => `${violation.impact} ${violation.id}: ${violation.nodes.length} (${violation.nodes[0]?.target.join(' ').slice(0, 120)})`);
    },
    /** An API call as this person, the way the app makes it: antiforgery token, workspace header. */
    async api(method, address, { body, tenantId } = {}) {
      return page.evaluate(
        async (call) => {
          const headers = { Accept: 'application/json' };
          if (call.tenantId) headers['X-Tenant-Id'] = call.tenantId;
          if (call.method !== 'GET') {
            const csrf = await (await fetch('/api/auth/csrf', { credentials: 'same-origin' })).json();
            headers['X-XSRF-TOKEN'] = csrf.token;
            headers['Content-Type'] = 'application/json';
          }
          const answer = await fetch(call.address, {
            method: call.method, headers, credentials: 'same-origin',
            body: call.body === undefined ? undefined : JSON.stringify(call.body),
          });
          const text = await answer.text();
          try { return { status: answer.status, body: text ? JSON.parse(text) : null }; } catch { return { status: answer.status, body: text }; }
        },
        { method, address, body, tenantId },
      );
    },
    async signIn(who) {
      await page.goto('/auth/sign-in');
      await page.getByLabel('Email').fill(emailOf(who));
      await page.getByLabel('Password', { exact: true }).fill(people().password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.waitForURL((url) => !url.pathname.startsWith('/auth'), { timeout: 45_000 });
      await page.locator('h1').first().waitFor({ timeout: 45_000 });
      await settle();
    },
    close: () => browser.close(),
  };
  try {
    if (options.as) await person.signIn(options.as);
  } catch (error) {
    const still = await person.shot('sign-in-failed').catch(() => '(no still)');
    await browser.close();
    throw new Error(`Signing in as ${options.as} failed: ${error.message}\nProblems: ${problems.join(' | ') || 'none'}\nStill: ${still}`);
  }
  // Before sign-in the app asks who is there and is told nobody: a 401 that belongs to no screen.
  problems.length = 0;
  return person;
}

async function main(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) throw new Error(`Unexpected "${argv[i]}".`);
    const next = argv[i + 1];
    flags[argv[i].slice(2)] = next === undefined || next.startsWith('--') ? true : argv[++i];
  }
  const person = await open(flags);
  const size = `${flags.phone ? 'phone' : 'desktop'}${flags.dark ? '-dark' : ''}`;
  try {
    // Git Bash turns an argument that starts with / into a folder of its own installation; turn it back.
    const targets = String(flags.go ?? '/').replace(/[A-Za-z]:[\\/](?:[^,]*[\\/])?Git[\\/]/g, '/').split(',');
    for (const target of targets.map((one) => (one.startsWith('/') ? one : `/${one}`))) {
      await person.go(target);
      const title = (await person.page.locator('h1').allInnerTexts()).join(' / ').replace(/\s+/g, ' ');
      const still = await person.shot(`${flags.as ?? 'visitor'}-${target === '/' ? 'home' : target}-${size}`, { full: Boolean(flags.full) });
      const landed = new URL(person.page.url()).pathname;
      const sideways = await person.overflow();
      console.log(`${target}${landed === target.split('?')[0] ? '' : ` -> ${landed}`}  "${title}"  ${still.startsWith(root + path.sep) ? path.relative(root, still) : still}${sideways ? `  SIDEWAYS SCROLL ${sideways}px` : ''}`);
      if (flags.text) console.log((await person.text()).replace(/^/gm, '    '));
      if (flags.axe) for (const line of await person.axe()) console.log(`    axe: ${line}`);
      for (const problem of person.problems.splice(0)) console.log(`    ${problem}`);
    }
  } finally {
    await person.close();
  }
}

module.exports = { open, people };
if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
