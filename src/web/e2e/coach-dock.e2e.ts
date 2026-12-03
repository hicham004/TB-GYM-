import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { contrast } from '../src/app/core/theme/color';
import {
  attentionItem,
  COACH_NOW,
  coachOwnTodayView,
  coachTodayView,
  KARL,
} from '../src/testing/coach-today-fixtures';
import {
  COACH_MEMBERSHIP,
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  OWNER_MEMBERSHIP,
  pastTheEdge,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * The coach's phone dock (UI plan R9.3a, §5 C0 "The phone", "More"): below 1024 px a floating night dock
 * at the foot of every coach page, shaped like the client's (client-dock.e2e.ts checks theirs), and More
 * growing it into the sheet of the other places. Every API call is a per-test mock.
 */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** Karim's day: seven clients in Needs you, Maya's check-in (Lea's to review) first. */
const KARIMS_DAY = {
  'GET /api/coach-today': (route: Route) => json(route, 200, coachTodayView()),
};

/** Lea's day: Maya's check-in waits for her review. */
const LEAS_DAY = {
  'GET /api/coach-today': (route: Route) => json(route, 200, coachOwnTodayView()),
};

/** TB Gym's own space, as the server marks it (`isHouse`), where trainees ask for plans (D14); Karim owns it here. */
const HOUSE_OWNER = {
  ...OWNER_MEMBERSHIP,
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

async function openDock(
  page: Page,
  options: {
    width?: number;
    height?: number;
    rtl?: boolean;
    coach?: boolean;
    unreadMessages?: number;
    unreadNotifications?: number;
    at?: string;
    /** Karim in a second coaching space too, as a coach there (R9.3b: the switch). */
    twoSpaces?: boolean;
    /** The platform admin (R9.3b: their pages in the account). */
    admin?: boolean;
    /** Karim as the Owner of TB Gym's own space (D14). */
    house?: boolean;
    extra?: NonNullable<Parameters<typeof mockSession>[1]>['extra'];
  } = {},
) {
  await page.clock.setFixedTime(new Date(COACH_NOW));
  await page.setViewportSize({ width: options.width ?? 390, height: options.height ?? 844 });
  await mockSession(page, {
    memberships: options.coach
      ? [COACH_MEMBERSHIP]
      : options.twoSpaces
        ? [OWNER_MEMBERSHIP, COACH_MEMBERSHIP]
        : options.house
          ? [HOUSE_OWNER]
          : undefined,
    user: options.admin ? { ...SIGNED_IN_USER, roles: ['PlatformAdmin'] } : undefined,
    unreadMessages: options.unreadMessages,
    unreadNotifications: options.unreadNotifications,
    extra: { ...(options.coach ? LEAS_DAY : KARIMS_DAY), ...options.extra },
  });
  await page.goto(options.at ?? '/');
  // The shell's file has arrived; on a phone it draws nothing, its dock standing in (R9.3b).
  await expect(page.locator('app-coach-shell')).toBeAttached();
  await expect(page.locator('app-home-header')).toHaveCount(0);
  await expect(dock(page)).toBeVisible();
  // The plate counts once the day is read.
  await expect(plate(page)).toHaveAttribute('aria-label', /^Today: /);
  if (options.rtl) await useRtl(page);
  await waitForFonts(page);
}

const host = (page: Page) => page.locator('app-coach-dock');
const dock = (page: Page) => page.locator('app-coach-dock nav.coach-dock');
const row = (page: Page) => page.locator('app-coach-dock .places');
const plate = (page: Page) => page.locator('app-coach-dock a.plate');
const more = (page: Page) => page.locator('app-coach-dock button.more');
const sheet = (page: Page) => page.locator('#coach-more');
const tiles = (page: Page) => page.locator('#coach-more a.tile');

/** The dock's boxes: its row, its host, the plate and the window, and what the host publishes. */
function geometry(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const found = document.querySelector(selector)!.getBoundingClientRect();
      return {
        x: found.x,
        y: found.y,
        width: found.width,
        height: found.height,
        bottom: found.bottom,
        right: found.right,
        centre: found.x + found.width / 2,
      };
    };
    return {
      places: box('app-coach-dock .places'),
      host: box('app-coach-dock'),
      plate: box('app-coach-dock a.plate'),
      published: parseFloat(
        document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size'),
      ),
      window: { width: document.documentElement.clientWidth, height: window.innerHeight },
      round:
        getComputedStyle(document.querySelector('app-coach-dock a.plate .round')!).display !==
        'none',
    };
  });
}

/** What the dock's places look like now: labels cut or touching, places too narrow, anything past it. */
function measure(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('app-coach-dock .places')!;
    const navBox = nav.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const places = [...nav.querySelectorAll<HTMLElement>('.place, a.plate')];
    const labels = places
      .map((place) => place.querySelector<HTMLElement>('.label'))
      .filter((label) => label !== null && label.getClientRects().length > 0);
    const boxes = labels.map((label) => label.getBoundingClientRect());
    const problems: string[] = [];
    labels.forEach((label, index) => {
      if (label.scrollWidth > label.clientWidth + 1) problems.push(`cut: ${label.textContent}`);
      const box = boxes[index];
      for (const other of boxes.slice(index + 1)) {
        const sameRow = Math.abs(other.top - box.top) < 2;
        if (sameRow && other.left < box.right + 2 && box.left < other.right + 2) {
          problems.push(`touching: ${label.textContent}`);
        }
      }
    });
    places.forEach((place) => {
      const box = place.getBoundingClientRect();
      if (box.width < 47.5) problems.push(`narrow: ${place.textContent?.trim()} ${box.width}`);
      if (box.left < navBox.left - 1 || box.right > navBox.right + 1) {
        problems.push(`past the dock: ${place.textContent?.trim()}`);
      }
    });
    if (navBox.left < -1 || navBox.right > width + 1) problems.push('the dock past the screen');
    return problems;
  });
}

/** Scrolls the page once its height holds (Today draws its queue after its read), and waits for it. */
async function scrollPageTo(page: Page, top: number) {
  await expect
    .poll(async () => {
      const first = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.waitForTimeout(150);
      const second = await page.evaluate(() => document.documentElement.scrollHeight);
      return first === second && second > top + 844;
    })
    .toBe(true);
  await page.evaluate((y) => window.scrollTo(0, y), top);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);
}

const scrolled = (page: Page) => page.evaluate(() => window.scrollY);

/** A press at the middle of what `target` shows, as a finger presses: nothing is scrolled first. */
async function tap(page: Page, target: ReturnType<Page['locator']>) {
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/** Where focus is: in the dock, the page behind it, or the browser's own chrome. */
function focusIn(page: Page) {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (active === null || active === document.body) return 'browser';
    return active.closest('app-coach-dock') !== null
      ? 'dock'
      : `outside: ${active.tagName}.${active.className}`;
  });
}

test.describe('the phone dock', () => {
  // The pages behind the places are not what this checks: their reads answer 404, as the mock does.
  test.use({ allowedConsoleErrors: { patterns: [/status of 404/] } });

  for (const width of [320, 360, 390]) {
    for (const dir of ['ltr', 'rtl'] as const) {
      test(`at ${width} px ${dir} it floats 12 px in and 14 px above the foot, its places whole, the plate ${width >= 358 ? 'rising' : 'flat'}`, async ({
        page,
      }) => {
        await openDock(page, { width, rtl: dir === 'rtl', unreadMessages: 3 });

        await expect(page.locator('.sidebar')).toBeHidden();
        await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveCount(0);
        const box = await geometry(page);
        expect(Math.round(box.places.x)).toBe(12);
        expect(Math.round(width - box.places.right)).toBe(12);
        expect(Math.round(844 - box.places.bottom)).toBe(14);
        expect(Math.round(box.places.height)).toBe(66);
        // The host's height is what it publishes: the plate's rise, the dock and the gap under it.
        expect(Math.abs(box.published - box.host.height)).toBeLessThanOrEqual(0.5);
        expect(box.round).toBe(width >= 358);
        if (box.round) {
          expect(Math.round(box.published)).toBe(111);
          expect(Math.round(box.places.y - box.plate.y)).toBe(31);
          expect(
            Math.abs(box.plate.centre - (box.places.x + box.places.width / 2)),
          ).toBeLessThanOrEqual(1);
          expect(Math.round(box.plate.width)).toBe(88);
        } else {
          expect(Math.round(box.published)).toBe(80);
          expect(box.plate.y).toBeGreaterThanOrEqual(box.places.y - 1);
        }
        // Clients and Check-ins before the plate, Messages and More after it: the page's direction.
        const order = await page.evaluate(() =>
          [
            ...document.querySelectorAll<HTMLElement>(
              'app-coach-dock .places .place, app-coach-dock a.plate',
            ),
          ]
            .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
            .map(
              (place) =>
                place.dataset['destination'] ?? (place.matches('a.plate') ? 'plate' : 'more'),
            ),
        );
        const ltr = ['clients', 'check-ins', 'plate', 'messages', 'more'];
        expect(order).toEqual(dir === 'ltr' ? ltr : [...ltr].reverse());
        expect(await measure(page)).toEqual([]);
        expect(await pastTheEdge(page, 'app-coach-dock .place, app-coach-dock .label')).toEqual([]);
        await expectNoHorizontalOverflow(page);
        await page.screenshot({
          path: test.info().outputPath(`dock-${width}-${dir}.png`),
          clip: { x: 0, y: 844 - 200, width, height: 200 },
        });
      });
    }
  }

  test('with the phone on its side the plate is flat, nothing cut, and the dock still at the foot', async ({
    page,
  }) => {
    await openDock(page, { width: 844, height: 390 });

    const box = await geometry(page);
    expect(box.round).toBe(false);
    expect(Math.round(390 - box.places.bottom)).toBe(14);
    // A phone-wide dock in the middle of a wide window.
    expect(Math.round(box.places.width)).toBe(416);
    expect(Math.abs(box.places.x * 2 + box.places.width - 844)).toBeLessThanOrEqual(1);
    expect(await measure(page)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath('dock-844x390.png') });

    // More's sheet fits the short window, scrolling inside it, its top 12 px under the window's top.
    await more(page).click();
    await expect(tiles(page).first()).toBeFocused();
    const top = await sheet(page).evaluate((element) => element.getBoundingClientRect().top);
    expect(top).toBeGreaterThanOrEqual(11.5);
    await page.screenshot({ path: test.info().outputPath('dock-844x390-more.png') });
  });

  test('a tap in the see-through margin reaches the page; the dock takes its own', async ({
    page,
  }) => {
    await openDock(page);
    const box = await geometry(page);
    const under = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('app-coach-dock') !== null,
      { x: 5, y: box.places.y + box.places.height / 2 },
    );
    expect(under).toBe(false);
    const onDock = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('.places') !== null,
      { x: box.places.x + 30, y: box.places.y + box.places.height / 2 },
    );
    expect(onDock).toBe(true);
    // The plate's top, above the dock, is the plate's.
    const onPlate = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('a.plate') !== null,
      { x: box.plate.centre, y: box.plate.y + 6 },
    );
    expect(onPlate).toBe(true);
  });

  test('the page’s last row ends at or above the plate’s top, and the page starts at the window’s top with no bar', async ({
    page,
  }) => {
    await openDock(page);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const ends = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      const last = [...main.querySelectorAll<HTMLElement>('*')]
        .filter((element) => element.getClientRects().length > 0)
        .reduce((lowest, element) => Math.max(lowest, element.getBoundingClientRect().bottom), 0);
      const top = document.querySelector('app-coach-dock a.plate')!.getBoundingClientRect().top;
      return { last, top };
    });
    expect(ends.last).toBeLessThanOrEqual(ends.top + 1);
    // R9.3b: a phone draws no top bar, nor its frame; More holds the coaching space and the account.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('header.topbar')).toBeHidden();
    await expect(page.locator('.frame-topbar')).toHaveCount(0);
    const top = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      return {
        main: main.getBoundingClientRect().top,
        padding: getComputedStyle(main).paddingTop,
        heading: main.querySelector('h1')!.getBoundingClientRect().top,
        published: document.documentElement.style.getPropertyValue('--tb-topbar-block-size'),
      };
    });
    expect(top.main).toBe(0);
    expect(top.padding).toBe('24px');
    expect(top.heading).toBeGreaterThanOrEqual(24);
    // Nothing sticky waits for a bar's height: none is published, or zero.
    expect(['', '0px']).toContain(top.published);
    await page.screenshot({ path: test.info().outputPath('page-top-390.png') });
  });

  test('the skip link shows at the window’s top, where no bar stands, and leads to the page', async ({
    page,
  }) => {
    await openDock(page);
    const skip = page.locator('a.skip-link');
    await expect(skip).not.toBeInViewport();
    await skip.focus();
    await expect(skip).toBeInViewport({ ratio: 1 });
    const box = (await skip.boundingBox())!;
    expect(Math.round(box.y)).toBe(8);
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
  });

  test('the plate counts Today’s Needs you, Check-ins its check-ins and Messages its unread, each a dot', async ({
    page,
  }) => {
    await openDock(page, { coach: true, unreadMessages: 2 });

    await expect(plate(page)).toHaveAttribute('aria-label', 'Today: 1 client needs you');
    await expect(plate(page)).toHaveAttribute('aria-current', 'page');
    await expect(plate(page).locator('.round text.p-figure')).toHaveText('1');
    await expect(plate(page).locator('.round text.p-word')).toHaveText(['Need you', 'Today']);
    const checkIns = page.locator('app-coach-dock .places a[data-destination="check-ins"]');
    await expect(checkIns.locator('.dot')).toBeVisible();
    await expect(checkIns.locator('.tb-visually-hidden')).toHaveText(/1 check-in to review/);
    const messages = page.locator('app-coach-dock .places a[data-destination="messages"]');
    await expect(messages.locator('.dot')).toBeVisible();
    await expect(messages.locator('.tb-visually-hidden')).toHaveText(/2 unread messages/);
    await expect(
      page.locator('app-coach-dock .places a[data-destination="clients"] .dot'),
    ).toHaveCount(0);
  });

  test('in the house the plate counts a trainee’s ask for a plan, never all clear while it waits (D14)', async ({
    page,
  }) => {
    // Karl asked for a plan and has said nothing of money: that is never Needs attention on Clients, but the ask is
    // in Needs you, so the plate counts him (the coachless review's B10).
    const asked = coachTodayView({
      attention: [
        attentionItem('PlanAskWaiting', KARL, {
          since: '2026-09-28T07:00:00Z',
          date: '2026-09-28',
          subjectId: 'ask-karl',
        }),
      ],
    });
    await openDock(page, {
      house: true,
      extra: { 'GET /api/coach-today': (route: Route) => json(route, 200, asked) },
    });

    await expect(plate(page)).toHaveAttribute('aria-label', 'Today: 1 client needs you');
    await expect(plate(page).locator('.round text.p-figure')).toHaveText('1');
    await expect(page.locator('li.need')).toHaveText([/Karl Daou asked for a plan/]);
  });

  test('a place opens its page and carries the bar; More carries it for one of its tiles', async ({
    page,
  }) => {
    await openDock(page);
    const clients = page.locator('app-coach-dock .places a[data-destination="clients"]');
    await clients.click();
    await expect(page).toHaveURL('/clients');
    await expect(clients).toHaveAttribute('aria-current', 'page');
    await expect(plate(page)).not.toHaveAttribute('aria-current', /.*/);
    const bar = await clients.evaluate((link) => getComputedStyle(link, '::after').backgroundColor);
    expect(bar).not.toBe('rgba(0, 0, 0, 0)');

    await more(page).click();
    await page.locator('#coach-more a.tile[data-destination="products"]').click();
    await expect(page).toHaveURL('/products');
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(more(page)).toHaveClass(/selected/);
    await expect(page.locator('app-coach-dock .places [aria-current]')).toHaveCount(0);
  });

  test.describe('More', () => {
    test('grows the dock into the sheet: the tiles by role, focus in, the page inert, then folds back by More', async ({
      page,
    }) => {
      await openDock(page, { unreadNotifications: 4 });
      await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(sheet(page)).toBeHidden();
      await scrollPageTo(page, 200);

      // A tap where More stands: a locator's click would scroll the pinned dock's place into view first.
      await tap(page, more(page));

      await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page)).toHaveAttribute('role', 'dialog');
      await expect(sheet(page)).toHaveAccessibleName('More');
      await expect(tiles(page).locator('.tile-label')).toHaveText([
        'Training',
        'Nutrition',
        'Products',
        'Team',
        'Settings',
        'Notifications',
      ]);
      await expect(tiles(page).last().locator('.count')).toHaveText('4');
      await expect(tiles(page).first()).toBeFocused();
      // Focus moving in leaves the page behind where it was scrolled.
      expect(await scrolled(page)).toBe(200);
      // The page behind is inert: the shell, the page and the skip link.
      for (const behind of ['main', 'app-coach-shell', 'a.skip-link']) {
        await expect(page.locator(behind)).toHaveAttribute('inert', '');
      }
      // The sheet grows from the dock's top and stays inside the window.
      const boxes = await page.evaluate(() => {
        const sheetBox = document.querySelector('#coach-more')!.getBoundingClientRect();
        const rowBox = document.querySelector('app-coach-dock .places')!.getBoundingClientRect();
        return { sheet: sheetBox.toJSON(), places: rowBox.toJSON() };
      });
      expect(Math.abs(boxes.sheet.bottom - boxes.places.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes.sheet.left - boxes.places.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes.sheet.width - boxes.places.width)).toBeLessThanOrEqual(1);
      expect(boxes.sheet.top).toBeGreaterThan(12);
      // The tiles stand clear of the plate over the dock's top.
      const plateTop = (await geometry(page)).plate.y;
      const lastTile = await tiles(page).last().boundingBox();
      expect(lastTile!.y + lastTile!.height).toBeLessThanOrEqual(plateTop);
      await page.screenshot({ path: test.info().outputPath('more-390.png') });

      // Focus stays in the dock: tabbing never reaches the page behind.
      const visited: string[] = [];
      for (let step = 0; step < 16; step++) {
        await page.keyboard.press('Tab');
        visited.push(await focusIn(page));
      }
      expect(visited.filter((where) => where.startsWith('outside'))).toEqual([]);
      expect(visited).toContain('dock');
      expect(await scrolled(page)).toBe(200);

      await tap(page, more(page));
      await expect(sheet(page)).toBeHidden();
      await expect(more(page)).toBeFocused();
      await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('main')).not.toHaveAttribute('inert', '');
      await expect(page).toHaveURL('/');
      // Folded, the page behind is still where it was: the router's scroll to the top for the step back
      // the sheet took is undone in the same frame.
      await page.waitForTimeout(100);
      expect(await scrolled(page)).toBe(200);
    });

    test('folds by the page behind, the handle and Escape, focus back on More each time', async ({
      page,
    }) => {
      await openDock(page);
      await scrollPageTo(page, 300);
      const folds: [string, () => Promise<void>][] = [
        ['the page behind', () => page.mouse.click(195, 120)],
        ['the handle', () => page.locator('#coach-more button.handle').click()],
        ['Escape', () => page.keyboard.press('Escape')],
      ];
      for (const [way, fold] of folds) {
        await tap(page, more(page));
        await expect(sheet(page), way).toBeVisible();
        await fold();
        await expect(sheet(page), way).toBeHidden();
        await expect(more(page), way).toBeFocused();
        await expect(page.locator('main'), way).not.toHaveAttribute('inert', '');
        await expect(page, way).toHaveURL('/');
        await page.waitForTimeout(100);
        expect(await scrolled(page), way).toBe(300);
      }
      await expect(page.locator('#coach-more button.handle')).toHaveCount(0);
    });

    test('folds by the phone’s Back without leaving the page, and the next Back leaves it as before', async ({
      page,
    }) => {
      await openDock(page);
      await page.locator('app-coach-dock .places a[data-destination="clients"]').click();
      await expect(page).toHaveURL('/clients');

      await tap(page, more(page));
      await expect(sheet(page)).toBeVisible();
      await page.goBack();
      await expect(sheet(page)).toBeHidden();
      await expect(more(page)).toBeFocused();
      await expect(page).toHaveURL('/clients');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('main')).not.toHaveAttribute('inert', '');

      // Folded by More, it leaves no step of its own in history either.
      await more(page).click();
      await more(page).click();
      await expect(sheet(page)).toBeHidden();

      await page.goBack();
      await expect(page).toHaveURL('/');
    });

    test('a tile opens its page and Back returns to the page More was opened on, never to the sheet', async ({
      page,
    }) => {
      await openDock(page);
      await more(page).click();
      await page.locator('#coach-more a.tile[data-destination="training"]').click();
      await expect(page).toHaveURL('/training/programs');
      await expect(sheet(page)).toBeHidden();
      await expect(page.locator('main')).not.toHaveAttribute('inert', '');

      await page.goBack();
      await expect(page).toHaveURL('/');
      await expect(sheet(page)).toBeHidden();
    });

    test('with motion the sheet grows over 380 ms and the dots turn into the chevron; at once without', async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await openDock(page);
      await more(page).click();
      const growing = await sheet(page).evaluate((element) => ({
        duration: getComputedStyle(element).transitionDuration,
        moving: element.getAnimations().length,
      }));
      expect(growing.duration).toContain('0.38s');
      expect(growing.moving).toBeGreaterThan(0);
      await expect
        .poll(() => sheet(page).evaluate((element) => element.getAnimations().length))
        .toBe(0);
      const chevron = page.locator('app-coach-dock .chevron');
      await expect.poll(() => chevron.evaluate((svg) => getComputedStyle(svg).opacity)).toBe('1');
      await more(page).click();
      await expect(sheet(page)).toBeHidden();

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await more(page).click();
      const still = await sheet(page).evaluate((element) => ({
        moving: element.getAnimations().length,
        height: element.getBoundingClientRect().height,
      }));
      expect(still.moving).toBe(0);
      expect(still.height).toBeGreaterThan(150);
    });

    test('a coach’s sheet has no Team and their own Settings', async ({ page }) => {
      await openDock(page, { coach: true });
      await more(page).click();
      await expect(tiles(page).locator('.tile-label')).toHaveText([
        'Training',
        'Nutrition',
        'Products',
        'Settings',
        'Notifications',
      ]);
      await expect(page.locator('#coach-more a.tile[data-destination="settings"]')).toHaveAttribute(
        'href',
        '/notifications/settings',
      );
    });
  });

  test.describe('More: the coaching space and the account (R9.3b)', () => {
    const spacesRow = (page: Page) =>
      page.locator('#coach-more [aria-controls="coach-more-spaces"]');
    const accountRow = (page: Page) =>
      page.locator('#coach-more [aria-controls="coach-more-account"]');
    const accountItems = (page: Page) => page.locator('#coach-more-account .who-item');
    const spaceItems = (page: Page) => page.locator('#coach-more-spaces .who-item');

    /**
     * Each of `items`, brought into the sheet's view as a finger scrolls it: inside the sheet, above the
     * plate's top, and the thing a press at its middle lands on. The problems, if any.
     */
    async function underTheDock(page: Page, selector: string) {
      return page.evaluate((itemSelector) => {
        const problems: string[] = [];
        const body = document.querySelector<HTMLElement>('#coach-more .sheet-body')!;
        const plateTop = document
          .querySelector('app-coach-dock a.plate')!
          .getBoundingClientRect().top;
        const rowTop = document
          .querySelector('app-coach-dock .places')!
          .getBoundingClientRect().top;
        const floor = Math.min(plateTop, rowTop);
        for (const item of document.querySelectorAll<HTMLElement>(itemSelector)) {
          const name = item.textContent?.replace(/\s+/g, ' ').trim();
          const bodyBox = body.getBoundingClientRect();
          let box = item.getBoundingClientRect();
          // As a finger would: the sheet scrolled just enough to bring the row above the plate.
          if (box.bottom > floor) body.scrollTop += box.bottom - floor + 2;
          if (box.top < bodyBox.top) body.scrollTop -= bodyBox.top - box.top + 2;
          box = item.getBoundingClientRect();
          if (box.bottom > floor + 0.5) problems.push(`under the dock: ${name}`);
          if (box.top < bodyBox.top - 0.5) problems.push(`above the sheet: ${name}`);
          if (box.height < 43.5) problems.push(`short: ${name} ${box.height}`);
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (hit === null || !item.contains(hit)) problems.push(`covered: ${name}`);
        }
        return problems;
      }, selector);
    }

    for (const [width, larger] of [
      [320, false],
      [390, false],
      [390, true],
    ] as const) {
      test(`at ${width} px${larger ? ' with 200 % text' : ''} every former top-bar action is reached from More, none under the dock`, async ({
        page,
      }) => {
        await openDock(page, { width, twoSpaces: true, admin: true, unreadNotifications: 2 });
        if (larger) await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
        await expect(page.locator('header.topbar')).toBeHidden();
        await tap(page, more(page));
        await expect(tiles(page).first()).toBeFocused();

        // The bell: the Notifications tile with its count.
        await expect(tiles(page).last()).toHaveAccessibleName(/^Notifications\s*, 2 unread$/);
        // The coaching space: its row, then the person's spaces with their role there.
        await expect(spacesRow(page)).toHaveAccessibleName(
          /Atlas Performance\s*Switch coaching space/,
        );
        await spacesRow(page).click();
        await expect(spacesRow(page)).toHaveAttribute('aria-expanded', 'true');
        await expect(spaceItems(page)).toHaveText([
          /Atlas Performance\s*Owner\s*\(current\)/,
          /Beirut Barbell\s*Coach/,
        ]);
        expect(
          await underTheDock(page, '#coach-more .who-row, #coach-more-spaces .who-item'),
        ).toEqual([]);
        // The account: everything the top bar's account menu held, the platform admin's pages too.
        await accountRow(page).click();
        await expect(page.locator('#coach-more-spaces')).toHaveCount(0);
        await expect(accountRow(page)).toHaveAccessibleName(
          /Hicham Haddad\s*Account, dark mode, sign out/,
        );
        await expect(page.locator('#coach-more-account .who-email')).toHaveText(
          'coach@example.test',
        );
        await expect(accountItems(page)).toHaveText([
          'Password and security',
          /Dark mode/,
          'TB Gym website',
          'What changed',
          'Platform billing',
          'Legal documents',
          'Coaches',
          'House',
          'Sign out',
        ]);
        // Opened, the list is brought up into the sheet's view, its row kept in sight above it.
        expect(await underTheDock(page, '#coach-more-account .who-item')).toEqual([]);
        await expectNoHorizontalOverflow(page);
        expect(await pastTheEdge(page, '#coach-more .who-row, #coach-more .who-item')).toEqual([]);
        await page.screenshot({
          path: test.info().outputPath(`account-${width}${larger ? '-200' : ''}.png`),
        });
      });
    }

    test('opening the account brings its list into the sheet’s view without moving the page behind', async ({
      page,
    }) => {
      await openDock(page, { admin: true, height: 700 });
      await scrollPageTo(page, 200);
      await tap(page, more(page));
      await accountRow(page).click();
      await expect(accountItems(page).last()).toHaveText('Sign out');
      await expect
        .poll(() =>
          accountItems(page)
            .last()
            .evaluate((sign) => {
              const plate = document
                .querySelector('app-coach-dock a.plate')!
                .getBoundingClientRect();
              return sign.getBoundingClientRect().bottom <= plate.top + 0.5;
            }),
        )
        .toBe(true);
      await expect(accountRow(page)).toBeInViewport();
      expect(await scrolled(page)).toBe(200);
    });

    test('a person in one space is named their space, with no switch', async ({ page }) => {
      await openDock(page);
      await tap(page, more(page));
      await expect(spacesRow(page)).toHaveCount(0);
      await expect(page.locator('#coach-more p.who-row')).toHaveText(
        /Atlas Performance\s*Coaching space/,
      );
    });

    test('Dark mode switches the mode in place, and Password and security opens its page as a tile does', async ({
      page,
    }) => {
      let saved: unknown = null;
      await openDock(page, {
        extra: {
          'PUT /api/auth/me/theme': (route) => {
            saved = route.request().postDataJSON();
            return json(route, 200, { ...SIGNED_IN_USER, preferredThemeMode: 'dark' });
          },
        },
      });
      await tap(page, more(page));
      await accountRow(page).click();
      const dark = page.locator('#coach-more-account').getByRole('switch', { name: 'Dark mode' });
      await expect(dark).toHaveAttribute('aria-checked', 'false');
      await dark.click();
      await expect(dark).toHaveAttribute('aria-checked', 'true');
      await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
      await expect.poll(() => saved).not.toBeNull();
      // The sheet stays open on its night, the switch in hand.
      await expect(sheet(page)).toBeVisible();
      await expect(dark).toBeFocused();

      await page
        .locator('#coach-more-account')
        .getByRole('link', { name: 'Password and security' })
        .click();
      await expect(page).toHaveURL('/account/security');
      await expect(sheet(page)).toBeHidden();
      await expect(page.locator('main')).not.toHaveAttribute('inert', '');
      // Followed from the sheet, the link took its entry: Back goes where More was opened.
      await page.goBack();
      await expect(page).toHaveURL('/');
    });

    test('Sign out from More signs out to the sign-in page', async ({ page }) => {
      let signedOut = false;
      await openDock(page, {
        extra: {
          'POST /api/auth/logout': (route) => {
            signedOut = true;
            return route.fulfill({ status: 204 });
          },
        },
      });
      await tap(page, more(page));
      await accountRow(page).click();
      await page.locator('#coach-more-account').getByRole('button', { name: 'Sign out' }).click();
      await expect(page).toHaveURL(/\/auth\/sign-in/);
      expect(signedOut).toBe(true);
      await expect(host(page)).toHaveCount(0);
      await expect(page.locator('main')).not.toHaveAttribute('inert', '');
    });

    test('a person in two spaces switches from More: the sheet folds, Today opens, and More names the other space', async ({
      page,
    }) => {
      await openDock(page, { twoSpaces: true, at: '/clients' });
      await tap(page, more(page));
      await spacesRow(page).click();
      await spaceItems(page).filter({ hasText: 'Beirut Barbell' }).click();

      await expect(page).toHaveURL('/');
      await expect(sheet(page)).toBeHidden();
      await expect(page.locator('main')).not.toHaveAttribute('inert', '');
      await tap(page, more(page));
      await expect(spacesRow(page)).toHaveAccessibleName(/Beirut Barbell\s*Switch coaching space/);
      await spacesRow(page).click();
      await expect(spaceItems(page).filter({ hasText: 'Beirut Barbell' })).toHaveAttribute(
        'aria-current',
        'true',
      );
      // The space already open folds its list back to its row.
      await spaceItems(page).filter({ hasText: 'Beirut Barbell' }).click();
      await expect(page.locator('#coach-more-spaces')).toHaveCount(0);
      await expect(spacesRow(page)).toBeFocused();
    });

    test('More carries a dot while notifications are unread, the number in its name; open, the dot gives way', async ({
      page,
    }) => {
      await openDock(page, { unreadNotifications: 3 });
      const dot = more(page).locator('.glyph .dot');
      await expect(dot).toBeVisible();
      await expect(more(page)).toHaveAccessibleName(/^More\s*, 3 unread notifications$/);
      const box = (await dot.boundingBox())!;
      expect(Math.round(box.width)).toBe(14);
      await tap(page, more(page));
      await expect(dot).toHaveCSS('opacity', '0');
      await expect(tiles(page).last().locator('.count')).toHaveText('3');
    });

    test('More carries no dot while nothing is unread', async ({ page }) => {
      await openDock(page, { unreadNotifications: 0 });
      await expect(more(page).locator('.dot')).toHaveCount(0);
      await expect(more(page)).toHaveAccessibleName('More');
    });
  });

  test('at 200 % text the dock wraps without cutting a word and the sheet scrolls inside the window', async ({
    page,
  }) => {
    await openDock(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expectNoHorizontalOverflow(page);
    expect(await measure(page)).toEqual([]);
    const box = await geometry(page);
    expect(box.round).toBe(false);
    expect(Math.abs(box.published - box.host.height)).toBeLessThanOrEqual(1);

    await more(page).click();
    await expect(tiles(page).first()).toBeFocused();
    const fits = await sheet(page).evaluate((element) => {
      const bodyBox = element.getBoundingClientRect();
      const body = element.querySelector<HTMLElement>('.sheet-body')!;
      return { top: bodyBox.top, scrolls: body.scrollHeight > body.clientHeight + 1 };
    });
    expect(fits.top).toBeGreaterThanOrEqual(11.5);
    const labels = await tiles(page)
      .locator('.tile-label')
      .evaluateAll((all) => all.map((label) => label.scrollWidth - label.clientWidth));
    expect(Math.max(...labels)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: test.info().outputPath('more-390-200.png') });
  });

  test('in dark mode the dock and the sheet keep the night ground and its hairline', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await openDock(page);
    await more(page).click();
    const tones = await page.evaluate(() => {
      const night = getComputedStyle(document.querySelector('app-coach-dock nav')!)
        .getPropertyValue('--tb-night')
        .trim();
      const row = getComputedStyle(document.querySelector('app-coach-dock .places')!);
      const sheetStyle = getComputedStyle(document.querySelector('#coach-more')!);
      return {
        night,
        places: row.backgroundColor,
        sheet: sheetStyle.backgroundColor,
        edge: sheetStyle.borderInlineStartColor,
      };
    });
    expect(tones.places).toBe(tones.sheet);
    expect(tones.edge).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: test.info().outputPath('more-390-dark.png') });
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`${scheme}: the places’ labels on the night and the tiles’ words hold their contrast`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openDock(page, { unreadNotifications: 2 });
      await more(page).click();
      await expect(tiles(page).first()).toBeFocused();
      const colours = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        // A colour over others, as the eye sees it: painted, then read back.
        const over = (...layers: string[]) => {
          for (const layer of layers) {
            context.fillStyle = layer;
            context.fillRect(0, 0, 1, 1);
          }
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
        };
        const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
        const ground = over(style('app-coach-dock .places').backgroundColor);
        const tile = over(ground, style('#coach-more a.tile:not(.selected)').backgroundColor);
        return {
          ground,
          label: over(style('app-coach-dock .places a[data-destination="clients"] .label').color),
          tile,
          tileLabel: over(style('#coach-more a.tile .tile-label').color),
          count: over(style('#coach-more a.tile .count').backgroundColor),
          countText: over(style('#coach-more a.tile .count').color),
          ring: over(getComputedStyle(document.activeElement!).outlineColor),
          name: over(style('#coach-more .who-name').color),
          meta: over(style('#coach-more .who-meta').color),
          mark: over(style('#coach-more .space-mark').backgroundColor),
          markText: over(style('#coach-more .space-mark').color),
          avatar: over(style('#coach-more .who-avatar').backgroundColor),
          avatarText: over(style('#coach-more .who-avatar').color),
        };
      });
      expect.soft(contrast(colours.ground, colours.label), 'label').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.tile, colours.tileLabel), 'tile').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.count, colours.countText), 'count').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.tile, colours.ring), 'ring').toBeGreaterThanOrEqual(3);
      expect.soft(contrast(colours.ground, colours.name), 'name').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.ground, colours.meta), 'meta').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.mark, colours.markText), 'mark').toBeGreaterThanOrEqual(4.5);
      expect
        .soft(contrast(colours.avatar, colours.avatarText), 'avatar')
        .toBeGreaterThanOrEqual(4.5);
    });
  }

  test('forced colours keep the dock’s edge, the current bar and the sheet’s edge', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openDock(page, { at: '/' });
    await page.locator('app-coach-dock .places a[data-destination="clients"]').click();
    await expect(page).toHaveURL('/clients');
    const marks = await page.evaluate(() => {
      const row = getComputedStyle(document.querySelector('app-coach-dock .places')!);
      const current = getComputedStyle(
        document.querySelector('app-coach-dock .places a[aria-current]')!,
        '::after',
      );
      return { edge: row.borderTopStyle, bar: current.backgroundColor };
    });
    expect(marks.edge).toBe('solid');
    expect(marks.bar).not.toBe('rgba(0, 0, 0, 0)');
    await more(page).click();
    const sheetEdge = await sheet(page).evaluate(
      (element) => getComputedStyle(element).borderInlineStartStyle,
    );
    expect(sheetEdge).toBe('solid');
    await page.screenshot({ path: test.info().outputPath('more-390-forced.png') });
  });

  test('axe and the target-size check pass on the dock folded and open, at 390 px', async ({
    page,
  }) => {
    await openDock(page, {
      unreadMessages: 1,
      unreadNotifications: 2,
      twoSpaces: true,
      admin: true,
    });
    for (const state of ['folded', 'open', 'the spaces open', 'the account open'] as const) {
      if (state === 'open') await more(page).click();
      if (state === 'the spaces open') {
        await page.locator('#coach-more [aria-controls="coach-more-spaces"]').click();
      }
      if (state === 'the account open') {
        await page.locator('#coach-more [aria-controls="coach-more-account"]').click();
      }
      const scan = await new AxeBuilder({ page })
        .include('app-coach-dock')
        .withTags(AXE_TAGS)
        .analyze();
      expect(
        scan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
        state,
      ).toEqual([]);
    }
  });

  test('a laptop draws no phone dock, and growing past 1024 px folds an open sheet', async ({
    page,
  }) => {
    await openDock(page);
    await more(page).click();
    await expect(page.locator('main')).toHaveAttribute('inert', '');

    await page.setViewportSize({ width: 1280, height: 844 });
    await expect(host(page)).toBeHidden();
    await expect(page.locator('main')).not.toHaveAttribute('inert', '');
    await expect(page.locator('.sidebar')).toBeVisible();
    expect(
      await page.evaluate(() =>
        document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size'),
      ),
    ).toBe('0px');
    await expect(page).toHaveURL('/');
  });

  test.describe('baselines', () => {
    test('the dock at 390 px, and More open, both directions', async ({ page }) => {
      await openDock(page, { unreadMessages: 3, unreadNotifications: 2 });
      await expect(page).toHaveScreenshot('coach-dock-390-ltr.png');
      await tap(page, more(page));
      await expect(tiles(page).first()).toBeFocused();
      await page
        .locator('#coach-more')
        .evaluate(() => (document.activeElement as HTMLElement).blur());
      await expect(page).toHaveScreenshot('coach-dock-more-390-ltr.png');

      await page.keyboard.press('Escape');
      await useRtl(page);
      await tap(page, more(page));
      await page
        .locator('#coach-more')
        .evaluate(() => (document.activeElement as HTMLElement).blur());
      await expect(page).toHaveScreenshot('coach-dock-more-390-rtl.png');
    });

    test('More with the coaching space and the account open at 390 px, both directions (R9.3b)', async ({
      page,
    }) => {
      await openDock(page, { unreadNotifications: 2, twoSpaces: true });
      for (const dir of ['ltr', 'rtl'] as const) {
        if (dir === 'rtl') await useRtl(page);
        await tap(page, more(page));
        await page.locator('#coach-more [aria-controls="coach-more-account"]').click();
        await page
          .locator('#coach-more')
          .evaluate(() => (document.activeElement as HTMLElement).blur());
        // The pointer away from the rows, so no row is drawn hovered.
        await page.mouse.move(1, 1);
        await expect(page).toHaveScreenshot(`coach-dock-account-390-${dir}.png`);
        await page.keyboard.press('Escape');
        await expect(sheet(page)).toBeHidden();
      }
    });
  });
});
