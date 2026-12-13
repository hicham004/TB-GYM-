import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { personFacing } from '../axe-target-size';
import { ACCOUNTS, api, endFirstRun, expect, LIVE_URL, signIn, test, uniqueEmail } from './support';

/**
 * Helpers for the whole-journey specs (trainee fix plan T24b): a phone of 360 x 800, the checks every page
 * reached gets (axe, nothing sideways, no two words on top of each other, a still), 200% text, the house's
 * platform admin, and a brand-new trainee signed up through the real door. Nothing here mocks anything.
 */

/** The coachless plan's default 15: every screen at 360 x 800. */
export const PHONE = {
  viewport: { width: 360, height: 800 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
} as const;

/** A laptop, for the staff and the platform admin. */
export const LAPTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } as const;

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** Where the stills go (TB_GYM_LIVE_STILLS); none are taken when it is not set. */
const STILLS = process.env['TB_GYM_LIVE_STILLS'];

/**
 * A new context at the live origin, in the house's time zone, with motion reduced as the suite's default. `userAgent`
 * stands in for a phone's browser where the app reads it (an iPhone's install steps, Android's calendar link).
 */
export async function newContext(
  browser: Browser,
  size: typeof PHONE | typeof LAPTOP = PHONE,
  userAgent?: string,
): Promise<BrowserContext> {
  return browser.newContext({
    ...size,
    ...(userAgent ? { userAgent } : {}),
    baseURL: LIVE_URL,
    locale: 'en-US',
    timezoneId: 'Asia/Beirut',
    reducedMotion: 'reduce',
  });
}

/**
 * The checks every page a journey reaches gets, once its content has drawn: axe clean (as the mocked suite reads
 * it: a target the pinned dock covers at this scroll is judged again in the middle of the window), nothing scrolls
 * sideways, no card's words run past its edge, no two words overlap, and a still named `label`. `knownCut` names
 * the selector of words section 3 already lists as running past their edge on a screen this plan may not change (a
 * coach's): they are noted on the test, not failed, and every other card is still checked. `knownOverlap` does the same
 * for words section 3 lists as overlapping (a pair with a word inside it is noted), and every other pair is still checked.
 */
export async function checkPage(
  page: Page,
  label: string,
  options: {
    skipOverlap?: boolean;
    exclude?: string[];
    knownCut?: string;
    knownOverlap?: string;
  } = {},
): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await still(page, label);

  let builder = new AxeBuilder({ page }).withTags(AXE_TAGS);
  for (const selector of options.exclude ?? []) builder = builder.exclude(selector);
  const result = await builder.analyze();
  const violations = await personFacing(page, result.violations);
  expect(
    violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
    `axe on ${label}`,
  ).toEqual([]);

  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways, `nothing scrolls sideways on ${label}`).toBeLessThanOrEqual(0);
  const cut = await cutWords(page, options.knownCut);
  const known = cut.filter((line) => line.startsWith('known '));
  if (known.length > 0) {
    test.info().annotations.push({
      type: 'known-cut',
      description: `${label}: ${known.map((line) => line.slice(6)).join('; ')}`,
    });
  }
  expect(
    cut.filter((line) => !line.startsWith('known ')),
    `no card's words run past its edge on ${label}`,
  ).toEqual([]);

  if (!options.skipOverlap) {
    const found = await overlappingWords(page, options.knownOverlap);
    const knownPairs = found.filter((pair) => pair.startsWith('known '));
    if (knownPairs.length > 0) {
      test.info().annotations.push({
        type: 'known-overlap',
        description: `${label}: ${knownPairs.map((pair) => pair.slice(6)).join('; ')}`,
      });
    }
    const overlaps = found.filter((pair) => !pair.startsWith('known '));
    if (overlaps.length > 0) {
      await page.locator('[data-overlap]').first().scrollIntoViewIfNeeded();
      await still(page, `${label}-overlap`);
    }
    expect(overlaps, `no two words overlap on ${label}`).toEqual([]);
  }
}

/**
 * The cards whose words run past their edge, one line each; a card matching `knownCut` is marked "known ". The
 * words themselves are measured, not scrollWidth: a control's wider tap area or a drawn mark past a box is no cut word.
 */
export async function cutWords(page: Page, knownCut = ''): Promise<string[]> {
  return page.evaluate(
    (knownCut) =>
      [
        ...document.querySelectorAll(
          'main p, main h1, main h2, main h3, main li, [role="dialog"] p, [role="dialog"] h2, .auth__content',
        ),
      ]
        // A screen reader's own list (the week ring's days) is clipped to nothing on purpose.
        .filter((card) => !card.closest('.tb-visually-hidden, [aria-hidden="true"]'))
        .filter((card) =>
          card.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }),
        )
        .filter((card) => card.scrollWidth > card.clientWidth + 1)
        .filter((card) => {
          const edge = card.getBoundingClientRect();
          const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
          for (let text = walker.nextNode(); text; text = walker.nextNode()) {
            if (!text.textContent?.trim() || text.parentElement?.closest('.tb-visually-hidden'))
              continue;
            const words = document.createRange();
            words.selectNodeContents(text);
            for (const line of words.getClientRects()) {
              if (line.width > 0 && (line.right > edge.right + 1 || line.left < edge.left - 1))
                return true;
            }
          }
          return false;
        })
        .map(
          (card) =>
            `${knownCut && card.matches(knownCut) ? 'known ' : ''}${card.tagName.toLowerCase()}.${card.className} ${card.scrollWidth}/${card.clientWidth}: ${(card.textContent ?? '').trim().slice(0, 40)}`,
        ),
    knownCut,
  );
}

/**
 * Saves stills of the page, when TB_GYM_LIVE_STILLS names a folder (the chat's own look at words cut or overlapping,
 * weak contrast and a control under the dock): the window as it stands, then up to three more a window further
 * down, and the scroll put back. Never a full-page capture: Chromium takes it by resizing the window for a frame,
 * which the docks' height observers report as a ResizeObserver loop.
 */
export async function still(page: Page, label: string): Promise<void> {
  if (!STILLS) return;
  mkdirSync(STILLS, { recursive: true });
  const name = label.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
  await page.screenshot({ path: join(STILLS, `${name}.png`) });
  // An open menu (ui/menu.ts's overlay) closes once its button scrolls out of sight, so it is taken as it stands;
  // a toast's pane or a sheet's does not stop the frames further down.
  const menuOpen = await page.evaluate(
    () => document.querySelector('.tb-menu-pane:not(:empty)') !== null,
  );
  if (menuOpen) return;
  const start = await page.evaluate(() => window.scrollY);
  for (let frame = 2; frame <= 4; frame++) {
    const moved = await page.evaluate(() => {
      const before = window.scrollY;
      window.scrollBy({ top: window.innerHeight * 0.85, behavior: 'instant' });
      return window.scrollY > before;
    });
    if (!moved) break;
    await page.screenshot({ path: join(STILLS, `${name}-${frame}.png`) });
  }
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), start);
}

/**
 * Pairs of words whose glyph boxes overlap (each text line's own box, cut to what scrolling boxes show, a sixth of
 * its height off top and bottom: an italic serif's box stands above its own line with no word there), in the open
 * dialog when one is open, else in the page's main column (the dock and the bar stand apart from it). A pair with a
 * word inside `knownOverlap` is marked "known ". The first other pair's words are marked `data-overlap`, so a failing
 * check can show where.
 */
export async function overlappingWords(page: Page, knownOverlap = ''): Promise<string[]> {
  return page.evaluate((knownOverlap) => {
    // A dialog a person sees: the coach's phone dock keeps its folded More sheet in the page, hidden but laid out
    // (offsetParent set), and taking it as the open dialog would compare no words at all.
    const dialog = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].find(
      (element) =>
        element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
        !element.closest('[inert]'),
    );
    const root: Node = dialog ?? document.querySelector('main') ?? document.body;
    const boxes: {
      text: string;
      box: { l: number; r: number; t: number; b: number };
      element: Element;
      layer: Element | null;
    }[] = [];
    // A card fixed or stuck over the page (the rest card, a sticky bar) covers what scrolls under it by design:
    // only words of one layer are compared.
    const layerOf = (element: Element): Element | null => {
      for (let up: Element | null = element; up; up = up.parentElement) {
        if (/^(fixed|sticky)$/.test(getComputedStyle(up).position)) return up;
      }
      return null;
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node.parentElement;
      const text = (node.textContent ?? '').trim();
      if (!element || !text) continue;
      if (element.closest('svg, app-trend-chart .plot, app-bar-chart, .tb-visually-hidden'))
        continue;
      // Words a `content-visibility: auto` box has not laid out yet (the homepage's rows far below) stand at
      // estimated places; hidden and see-through words are not seen.
      const seen = element.checkVisibility({
        contentVisibilityAuto: true,
        opacityProperty: true,
        visibilityProperty: true,
      });
      if (!seen) continue;
      const clips: DOMRect[] = [];
      for (let up: Element | null = element; up; up = up.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(up).overflowY))
          clips.push(up.getBoundingClientRect());
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const raw of range.getClientRects()) {
        const inset = raw.height / 6;
        let box = { l: raw.left, r: raw.right, t: raw.top + inset, b: raw.bottom - inset };
        for (const clip of clips) {
          box = {
            l: Math.max(box.l, clip.left),
            r: Math.min(box.r, clip.right),
            t: Math.max(box.t, clip.top),
            b: Math.min(box.b, clip.bottom),
          };
        }
        if (box.r - box.l <= 0 || box.b - box.t <= 0) continue;
        boxes.push({ text: text.slice(0, 30), box, element, layer: layerOf(element) });
      }
    }
    document
      .querySelectorAll('[data-overlap]')
      .forEach((marked) => marked.removeAttribute('data-overlap'));
    const hits: string[] = [];
    const known: string[] = [];
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        if (a.element === b.element || a.layer !== b.layer) continue;
        const x = Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l);
        const y = Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t);
        if (x > 2 && y > 2) {
          if (
            knownOverlap &&
            (a.element.closest(knownOverlap) !== null || b.element.closest(knownOverlap) !== null)
          ) {
            known.push(`known ${a.text} / ${b.text}`);
            continue;
          }
          if (hits.length === 0) {
            a.element.setAttribute('data-overlap', '');
            b.element.setAttribute('data-overlap', '');
          }
          hits.push(`${a.text} / ${b.text}`);
        }
      }
    }
    return [...hits.slice(0, 6), ...known.slice(0, 6)];
  }, knownOverlap);
}

/**
 * No signal while `act` runs, on every page of the context (the trainee fix plan's CX48b1, the lead's call L429): the
 * browser answers every request as a lost connection and the page is told it is offline; the signal comes back after,
 * whatever happened. A page loaded in full meanwhile would show the browser's own offline page (no service worker).
 */
export async function withNoSignal<T>(context: BrowserContext, act: () => Promise<T>): Promise<T> {
  await context.setOffline(true);
  try {
    return await act();
  } finally {
    await context.setOffline(false);
  }
}

/** 200% text on this page and on every later page of its context, as a phone's largest text setting gives. */
export async function biggerText(page: Page): Promise<void> {
  const bigger = () => {
    const apply = () => document.documentElement.style.setProperty('font-size', '200%');
    if (document.documentElement) apply();
    document.addEventListener('DOMContentLoaded', apply);
  };
  await page.context().addInitScript(bigger);
  await page.evaluate(bigger);
}

/** A fresh laptop context signed in as the house's platform admin (T24a), closed after `work`. */
export async function asPlatformAdmin<T>(
  browser: Browser,
  work: (admin: Page) => Promise<T>,
): Promise<T> {
  const context = await newContext(browser, LAPTOP);
  try {
    const admin = await context.newPage();
    await signIn(admin, ACCOUNTS.platformAdmin);
    return await work(admin);
  } finally {
    await context.close();
  }
}

interface HouseView {
  readonly settings: readonly { setting: string; value: string | null; version: unknown }[];
  readonly signUp: { readonly signUpsThisWeek: number } | null;
}

/** The house's settings and this week's sign-ups, as the House page reads them. */
export async function houseView(admin: Page): Promise<HouseView> {
  const house = await api<HouseView>(admin, 'GET', '/api/platform-admin/house');
  expect(house.status, JSON.stringify(house.body)).toBe(200);
  return house.body;
}

/** Sets one house setting (null empties it), sending the version the House page read. */
export async function houseSetting(
  admin: Page,
  setting: string,
  value: string | null,
): Promise<void> {
  const current = (await houseView(admin)).settings.find((item) => item.setting === setting);
  if ((current?.value ?? null) === value) return;
  const put = await api(admin, 'PUT', `/api/platform-admin/house/settings/${setting}`, {
    body: { value, expectedVersion: current?.version ?? null },
  });
  expect(put.status, `${setting} ${JSON.stringify(put.body)}`).toBe(200);
}

/**
 * Room for `extra` more sign-ups this house week: T24a leaves the week full on purpose, with one sign-up waiting
 * (Tala). The Worker's sweep lets a waiting sign-up in as soon as the week has room (D13, oldest first), so one place
 * more is made for her, and the place this spec makes is never taken under it. Answers the figure stored before, for
 * `fullAgain`.
 */
export async function roomForSignUps(browser: Browser, extra = 1): Promise<number> {
  return asPlatformAdmin(browser, async (admin) => {
    const house = await houseView(admin);
    const stored = Number(
      house.settings.find((item) => item.setting === 'SignUpsPerWeek')?.value ?? 0,
    );
    await houseSetting(
      admin,
      'SignUpsPerWeek',
      String(Number(house.signUp?.signUpsThisWeek ?? 0) + extra + 1),
    );
    return stored;
  });
}

/**
 * The week as the demo had it once a spec's sign-ups are in: the figure stored before, or the places now taken when
 * that is more, so a week T24a left full reads full again (a spare place would let the waiting sign-up in, and the
 * next spec would find the House page open).
 */
export async function fullAgain(browser: Browser, stored: number): Promise<void> {
  await asPlatformAdmin(browser, async (admin) => {
    const taken = Number((await houseView(admin)).signUp?.signUpsThisWeek ?? 0);
    await houseSetting(admin, 'SignUpsPerWeek', String(Math.max(stored, taken)));
  });
}

/** The week's sign-ups as stored now, to be put back after. */
export async function signUpsPerWeekNow(browser: Browser): Promise<string | null> {
  return asPlatformAdmin(
    browser,
    async (admin) =>
      (await houseView(admin)).settings.find((item) => item.setting === 'SignUpsPerWeek')?.value ??
      null,
  );
}

/** The week's sign-ups set back to a figure `signUpsPerWeekNow` read. */
export async function putBack(browser: Browser, value: string | null): Promise<void> {
  await asPlatformAdmin(browser, (admin) => houseSetting(admin, 'SignUpsPerWeek', value));
}

/** The house's tenant id, for a signed-in member of it. */
export async function houseTenantId(page: Page): Promise<string> {
  const spaces = await api<{ tenantId: string; isHouse?: boolean }[]>(page, 'GET', '/api/tenants');
  expect(spaces.status).toBe(200);
  const house = spaces.body.find((space) => space.isHouse === true);
  expect(house, 'a member of the house').toBeDefined();
  return house!.tenantId;
}

/** Twelve characters or more, not a common password, nothing of the email's name. */
export const TRAINEE_PASSWORD = 'olive grove under rain';

export interface NewTrainee {
  readonly context: BrowserContext;
  readonly page: Page;
  readonly email: string;
  readonly password: string;
  readonly tenantId: string;
}

/**
 * A brand-new trainee through the real door's API, as the form and the emailed link send it: room made for one
 * more this week, the form's stamp read and its three seconds waited out, the 202's development link opened by the
 * confirm request with a password and "Keep me signed in" ticked, and the legal documents in force accepted. They
 * come back signed in on a phone, on Today: the first run ended with nothing (as "Just log my workouts" ends it)
 * unless `endFirstRun` is false, when Today hands them to /start. `userAgent` names the phone's browser.
 */
export async function newTrainee(
  browser: Browser,
  options: { firstName?: string; endFirstRun?: boolean; userAgent?: string } = {},
): Promise<NewTrainee> {
  const context = await newContext(browser, PHONE, options.userAgent);
  const page = await context.newPage();
  const email = uniqueEmail((options.firstName ?? 'journey').toLowerCase());
  const stored = await roomForSignUps(browser);
  // The week's figure goes back whatever happens, a refused sign-up included, so no place is left open.
  try {
    await signUpAndConfirm(page, email, options.firstName ?? 'Journey');
  } catch (error) {
    await context.close();
    throw error;
  } finally {
    await fullAgain(browser, stored);
  }

  const tenantId = await houseTenantId(page);
  if (options.endFirstRun !== false) await endFirstRun(page, tenantId);
  await page.goto('/');
  if (options.endFirstRun === false) {
    await page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
  } else {
    await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  }
  return { context, page, email, password: TRAINEE_PASSWORD, tenantId };
}

/** T24a's sample Whish number (DemoWorkspaceCast.HouseWhishNumber): asks open while it is filled. */
export const HOUSE_WHISH = '+961 70 000 000';

export interface NewProTrainee extends NewTrainee {
  /** Their client profile in the house, which the staff's routes name. */
  readonly clientProfileId: string;
  readonly firstName: string;
  readonly lastName: string;
}

/**
 * A brand-new trainee on Pro, through the API alone (the trainee fix plan's CX46b1, the lead's call L300: T24b1's
 * journey 4 walks these screens): `newTrainee` with the first run ended as "Just log my workouts" ends it, the house's
 * Whish number filled by the platform admin, the trainee's ask for Pro's 5 weeks and their word that the money was
 * sent, and the house's Owner booking it with the exact USD 10. The Whish number goes back to what it was (T24a leaves
 * it empty, so asks read closed) in a `finally`, whatever happened. They come back signed in on a phone, on Today,
 * with Pro from today and no program started.
 */
export async function newProTrainee(
  browser: Browser,
  options: { firstName?: string } = {},
): Promise<NewProTrainee> {
  const trainee = await newTrainee(browser, { firstName: options.firstName });
  try {
    const own = await api<{ id: string; firstName: string; lastName: string }>(
      trainee.page,
      'GET',
      '/api/client-profile/me',
      { tenantId: trainee.tenantId },
    );
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    await proThroughApi(browser, trainee, own.body);
    return {
      ...trainee,
      clientProfileId: own.body.id,
      firstName: own.body.firstName,
      lastName: own.body.lastName,
    };
  } catch (error) {
    await trainee.context.close();
    throw error;
  }
}

/**
 * Pro for a trainee already signed up, through the API alone (the lead's call L300): the house's Whish number filled by
 * the platform admin while it is empty, the ask for Pro's 5 weeks with the trainee's word that the money was sent, and
 * the house's Owner booking it with the exact USD 10. The Whish number goes back to what it was in a `finally`. CX46b1b's
 * journey 4 books Pro again with it once the Owner has cancelled the first.
 */
export async function proThroughApi(
  browser: Browser,
  trainee: NewTrainee,
  person: { id: string; firstName: string; lastName: string },
): Promise<void> {
  const whish = await asPlatformAdmin(browser, async (admin) => {
    const before =
      (await houseView(admin)).settings.find((item) => item.setting === 'WhishNumber')?.value ??
      null;
    if (before === null) await houseSetting(admin, 'WhishNumber', HOUSE_WHISH);
    return before;
  });
  try {
    await bookPro(browser, trainee, person);
  } finally {
    await asPlatformAdmin(browser, (admin) => houseSetting(admin, 'WhishNumber', whish));
  }
}

interface ShelfProgram {
  readonly listingId: string;
  readonly templateVersionId: string;
  readonly name: string;
  readonly loadUnit: 'Kilogram' | 'Pound';
  readonly maxes: readonly { exerciseId: string; exerciseName: string }[];
}

/**
 * A program of the house's started through the API, as the start sheet sends it (CX20b1, CX20a4): each max typed,
 * under a key of its own, in the program's unit, then Start under a key. A trainee who kept no days (newProTrainee)
 * gets the program's own days from the house's today. Answers the started program's id.
 */
export async function startProgramThroughApi(
  page: Page,
  tenantId: string,
  name: string,
  maxes: Readonly<Record<string, number>>,
): Promise<string> {
  const shelf = await api<{ programs: ShelfProgram[] }>(
    page,
    'GET',
    '/api/training/me/house-programs',
    { tenantId },
  );
  expect(shelf.status, JSON.stringify(shelf.body)).toBe(200);
  const program = shelf.body.programs.find((item) => item.name === name);
  expect(program, `${name} on the shelf`).toBeDefined();
  for (const max of program!.maxes) {
    const value = maxes[max.exerciseName];
    expect(value, `a max for ${max.exerciseName}`).toBeDefined();
    const kept = await api(page, 'POST', '/api/strength/me/maxes', {
      tenantId,
      body: {
        exerciseId: max.exerciseId,
        value,
        unit: program!.loadUnit,
        idempotencyKey: randomUUID(),
      },
    });
    expect([200, 201], JSON.stringify(kept.body)).toContain(kept.status);
  }
  const started = await api<{ programId: string }>(
    page,
    'POST',
    `/api/training/me/house-programs/${program!.listingId}/start`,
    {
      tenantId,
      body: { templateVersionId: program!.templateVersionId, idempotencyKey: randomUUID() },
    },
  );
  expect(started.status, JSON.stringify(started.body)).toBe(200);
  return started.body.programId;
}

interface DaySession {
  readonly sessionId: string;
  readonly name: string;
  readonly workoutExecutionId: string | null;
  readonly executionVersion: number | null;
  readonly exercises: readonly {
    readonly sets: readonly {
      readonly performanceId: string | null;
      readonly prescribedRepetitionsMinimum: number | null;
      readonly prescribedLoad: number | string | null;
      readonly prescribedLoadUnit: 'Kilogram' | 'Pound' | null;
    }[];
  }[];
}

/**
 * Today's session of a program finished through the API, as the player sends it: started, its first set logged at the
 * weight and reps it prescribes, and finished. Answers the session's name.
 */
export async function finishTodaysSessionThroughApi(page: Page, tenantId: string): Promise<string> {
  const read = async () => {
    const day = await api<{ workouts: DaySession[] }>(page, 'GET', '/api/training/me/today', {
      tenantId,
    });
    expect(day.status, JSON.stringify(day.body)).toBe(200);
    expect(day.body.workouts.length, 'a session due today').toBeGreaterThan(0);
    return day.body.workouts[0]!;
  };
  const due = await read();
  const started = await api<{ id: string; version: number }>(
    page,
    'POST',
    `/api/training/me/sessions/${due.sessionId}/start`,
    { tenantId, body: {} },
  );
  expect(started.status, JSON.stringify(started.body)).toBe(200);
  const running = await read();
  const set = running.exercises[0]!.sets[0]!;
  const logged = await api<{ executionVersion: number }>(
    page,
    'PUT',
    `/api/training/me/workouts/${started.body.id}/sets/${set.performanceId}`,
    {
      tenantId,
      body: {
        repetitions: set.prescribedRepetitionsMinimum ?? 5,
        load: set.prescribedLoad ?? 40,
        loadUnit: set.prescribedLoadUnit ?? 'Kilogram',
        rpe: null,
        rir: null,
        isCompleted: true,
        clientNote: null,
        version: running.executionVersion ?? started.body.version,
      },
    },
  );
  expect(logged.status, JSON.stringify(logged.body)).toBe(200);
  const finished = await api(
    page,
    'POST',
    `/api/training/me/workouts/${started.body.id}/complete`,
    {
      tenantId,
      body: { version: logged.body.executionVersion },
    },
  );
  expect(finished.status, JSON.stringify(finished.body)).toBe(200);
  return due.name;
}

/** The id of an exercise of TB Gym's library by its name, as the picker finds it (the exercise pool). */
export async function houseExerciseId(page: Page, tenantId: string, name: string): Promise<string> {
  const pool = await api<{ items: { id: string; name: string }[] }>(
    page,
    'GET',
    `/api/exercise-pool?query=${encodeURIComponent(name)}&take=20`,
    { tenantId },
  );
  expect(pool.status, JSON.stringify(pool.body)).toBe(200);
  const found = pool.body.items.find((item) => item.name === name);
  expect(found, `${name} in the exercise pool`).toBeDefined();
  return found!.id;
}

interface OwnWorkoutRead {
  readonly workoutExecutionId: string;
  readonly version: number | string;
  readonly exercises: readonly {
    readonly performanceId: string;
    readonly sets: readonly { readonly performanceId: string }[];
  }[];
}

/**
 * A workout of one's own finished through the API, as the player sends it (N9b2): started empty, each exercise added
 * from the pool and its first set added and logged in kg, and finished. The trainee fix plan's CX46b2a makes a stall
 * and the routines' limit with it. Answers the workout's id.
 */
export async function ownWorkoutThroughApi(
  page: Page,
  tenantId: string,
  sets: readonly {
    readonly exerciseId: string;
    readonly load: number;
    readonly repetitions: number;
  }[],
): Promise<string> {
  const ok = <T>(result: { status: number; body: T }, what: string): T => {
    expect(result.status, `${what}: ${JSON.stringify(result.body)}`).toBeLessThan(300);
    return result.body;
  };
  let workout = ok(
    await api<OwnWorkoutRead>(page, 'POST', '/api/training/me/workouts', { tenantId, body: {} }),
    'a workout of one’s own started',
  );
  const id = workout.workoutExecutionId;
  let version = Number(workout.version);
  for (const set of sets) {
    workout = ok(
      await api<OwnWorkoutRead>(page, 'POST', `/api/training/me/workouts/${id}/exercises`, {
        tenantId,
        body: { exerciseId: set.exerciseId, version },
      }),
      'an exercise added',
    );
    // An exercise comes with no set through the API: its first set is added as the picker adds it.
    const exercise = workout.exercises[workout.exercises.length - 1]!;
    workout = ok(
      await api<OwnWorkoutRead>(
        page,
        'POST',
        `/api/training/me/workouts/${id}/exercises/${exercise.performanceId}/sets`,
        { tenantId, body: { version: Number(workout.version) } },
      ),
      'a set added',
    );
    const first = workout.exercises[workout.exercises.length - 1]!.sets[0]!;
    const logged = ok(
      await api<{ executionVersion: number | string }>(
        page,
        'PUT',
        `/api/training/me/workouts/${id}/sets/${first.performanceId}`,
        {
          tenantId,
          body: {
            repetitions: set.repetitions,
            load: set.load,
            loadUnit: 'Kilogram',
            rpe: null,
            rir: null,
            isCompleted: true,
            clientNote: null,
            version: Number(workout.version),
          },
        },
      ),
      'a set logged',
    );
    version = Number(logged.executionVersion);
  }
  ok(
    await api(page, 'POST', `/api/training/me/workouts/${id}/complete`, {
      tenantId,
      body: { version },
    }),
    'the workout finished',
  );
  return id;
}

/** What the player says once a set is saved: plain, or a record's words. */
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;

/** The player's picker, "Add an exercise". */
export const exercisePicker = (page: Page) => page.getByRole('dialog', { name: 'Add an exercise' });

/** The finish's summary, once a workout is finished in the player. */
export const workoutSummary = (page: Page) => page.getByRole('region', { name: 'Workout summary' });

/** Today's "Start a workout" (N9b3): the player opens on the new workout of one's own. Answers its id. */
export async function startOwnWorkoutOnScreen(page: Page): Promise<string> {
  await page.goto('/');
  const card = page.locator('section.today-card');
  await expect(card.getByRole('heading', { name: 'Your workout' })).toBeVisible({
    timeout: 30_000,
  });
  await card.getByRole('button', { name: 'Start a workout', exact: true }).click();
  await page.waitForURL(
    (url) => url.pathname === '/training/today' && url.searchParams.has('sessionId'),
  );
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
  return new URL(page.url()).searchParams.get('sessionId')!;
}

/**
 * One of TB Gym's exercises added from the picker with its first set, kg chosen when the account never chose a unit,
 * the set logged at the weight and reps given, and the rest skipped.
 */
export async function addExerciseAndLog(
  page: Page,
  name: string,
  weight: string,
  reps: string,
): Promise<void> {
  const picker = exercisePicker(page);
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await picker.getByRole('button', { name: `Add ${name}`, exact: true }).click();
  await expect(picker.getByRole('button', { name: `Add ${name} again`, exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker).toHaveCount(0);
  const set = page.locator('section.workout-exercise .set-card').first();
  await expect(set).toBeVisible();
  const plates = page.getByRole('group', { name: 'Your gym’s plates: kg or lb' });
  if ((await plates.count()) > 0) await plates.getByRole('radio', { name: 'kg' }).click();
  await set.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill(weight);
  await set.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill(reps);
  await set.getByRole('button', { name: 'Log set' }).click();
  await expect(page.locator('.save-status')).toHaveText(SET_SAVED);
  await page
    .getByRole('timer')
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
}

/** Finished from the player as it stands: the question confirmed and the summary drawn. */
export async function finishOnScreen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  await expect(workoutSummary(page)).toBeVisible({ timeout: 30_000 });
}

/**
 * A workout of one's own put back, so a demo person is as built (CX46b2a): a finished one taken out of the record (T9b,
 * ADR 0042's remove), one still open discarded (T9a). A workout already gone is left so.
 */
export async function putBackOwnWorkout(
  page: Page,
  tenantId: string,
  workoutExecutionId: string,
): Promise<void> {
  const path = `/api/training/me/workouts/${workoutExecutionId}`;
  const read = await api<{
    own?: { version: number; completedAtUtc: string | null } | null;
  }>(page, 'GET', path, { tenantId });
  if (read.status === 404 || !read.body.own) return;
  const finished = read.body.own.completedAtUtc !== null;
  const changed = await api(page, 'POST', `${path}/${finished ? 'remove' : 'discard'}`, {
    tenantId,
    body: { version: read.body.own.version },
  });
  expect(
    [200, 204],
    `the workout ${finished ? 'removed' : 'discarded'}: ${JSON.stringify(changed.body)}`,
  ).toContain(changed.status);
}

interface HouseOffer {
  readonly offerId: string;
  readonly tier: string;
  readonly priceAmount: number;
  readonly priceCurrency: string;
  readonly durationCount: number;
  readonly durationUnit: string;
}

/** The ask, the money said sent and the Owner's booking, each answered as the screens' own requests are. */
async function bookPro(
  browser: Browser,
  trainee: NewTrainee,
  person: { id: string; firstName: string; lastName: string },
): Promise<void> {
  const { page, tenantId } = trainee;
  const plans = await api<{ asksOpen: boolean; plans: HouseOffer[] }>(
    page,
    'GET',
    '/api/house-plans/me',
    { tenantId },
  );
  expect(plans.status, JSON.stringify(plans.body)).toBe(200);
  expect(plans.body.asksOpen, 'asks open once the Whish number is filled').toBe(true);
  // Pro's 5 weeks at USD 10 (T24a's Plans you sell): another option a spec puts on sale is never the one asked for.
  const offer = plans.body.plans.find(
    (plan) => plan.tier === 'ProPlus' && plan.durationCount === 5 && plan.durationUnit === 'Week',
  );
  expect(offer, JSON.stringify(plans.body.plans)).toBeDefined();
  expect([offer!.priceAmount, offer!.priceCurrency]).toEqual([10, 'USD']);
  const asked = await api<{ id: string }>(page, 'POST', '/api/house-plans/me/asks', {
    tenantId,
    body: { offerId: offer!.offerId },
  });
  expect([200, 201], JSON.stringify(asked.body)).toContain(asked.status);
  const sent = await api(page, 'POST', `/api/house-plans/me/asks/${asked.body.id}/money-sent`, {
    tenantId,
    body: { whishName: `${person.firstName} ${person.lastName}`, whishNumber: '+961 71 345678' },
  });
  expect(sent.status, JSON.stringify(sent.body)).toBe(200);

  const context = await newContext(browser, LAPTOP);
  try {
    const owner = await context.newPage();
    await signIn(owner, ACCOUNTS.houseOwner);
    const booked = await api(
      owner,
      'POST',
      `/api/commercial/clients/${person.id}/house-plan-asks/${asked.body.id}/book`,
      {
        tenantId: await houseTenantId(owner),
        body: {
          amount: offer!.priceAmount,
          currencyCode: offer!.priceCurrency,
          reference: null,
          idempotencyKey: randomUUID(),
        },
      },
    );
    expect(booked.status, JSON.stringify(booked.body)).toBe(200);
  } finally {
    await context.close();
  }
}

/** The door's API as the form and the emailed link send it, on a page of the app. */
async function signUpAndConfirm(page: Page, email: string, firstName: string): Promise<void> {
  await page.goto('/train');
  const status = await api<{ status: string; formStamp?: string | null }>(
    page,
    'GET',
    '/api/auth/register/trainee',
  );
  expect(status.body.status, JSON.stringify(status.body)).toBe('Open');
  await page.waitForTimeout(3_300);
  const registered = await api<{ developmentConfirmationUrl: string | null }>(
    page,
    'POST',
    '/api/auth/register/trainee',
    {
      body: {
        firstName,
        lastName: 'Live',
        email,
        birthDate: '1996-05-14',
        formStamp: status.body.formStamp,
        website: null,
        legalDocumentIds: [],
      },
    },
  );
  expect(
    registered.status,
    registered.status === 429
      ? 'The house sign-up allowance (20 an hour per address, kept in the API process) is spent: restart the API.'
      : JSON.stringify(registered.body),
  ).toBe(202);
  const link = registered.body.developmentConfirmationUrl;
  expect(link, 'the development confirmation link').toBeTruthy();
  const query = new URL(link as string).searchParams;
  const userId = query.get('userId') as string;
  const code = query.get('code') as string;
  const check = await api<{ documents: { id: string }[] }>(
    page,
    'POST',
    '/api/auth/confirm-email/check',
    { body: { userId, code } },
  );
  expect(check.status, JSON.stringify(check.body)).toBe(200);
  const confirmed = await api(page, 'POST', '/api/auth/confirm-email', {
    body: {
      userId,
      code,
      password: TRAINEE_PASSWORD,
      legalDocumentIds: check.body.documents.map((document) => document.id),
      keepSignedIn: true,
    },
  });
  expect([200, 204], JSON.stringify(confirmed.body)).toContain(confirmed.status);
  // As the password page does: the phone remembers it chose to stay signed in (CX08b1).
  await page.evaluate(() => localStorage.setItem('tb.kept-signed-in', '1'));
}
