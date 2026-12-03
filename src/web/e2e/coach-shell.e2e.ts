import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { contrast } from '../src/app/core/theme/color';
import {
  COACH_NOW,
  coachOwnTodayView,
  coachTodayHouseView,
  coachTodayView,
  emptyCoachTodayView,
} from '../src/testing/coach-today-fixtures';
import {
  COACH_MEMBERSHIP,
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  NO_WEBSITE_SETTINGS,
  OWNER_MEMBERSHIP,
  pastTheEdge,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * The coach shell in a real browser: the locked sidebar at desktop widths (below them the phone dock,
 * checked in coach-dock.e2e.ts), keyboard operation, and the automated accessibility scan. Every API
 * call is a per-test mock; the application's guards, interceptors and stores run unchanged.
 */
const ACCENT = 'rgb(15, 118, 110)';

const DASHBOARD = {
  'GET /api/coach-today': (route: Parameters<typeof json>[0]) =>
    json(route, 200, emptyCoachTodayView()),
};

/** Lea's day (UI plan R9.2b): Maya's check-in waits for her review, so one client and one check-in. */
const LEAS_DAY = {
  'GET /api/coach-today': (route: Route) => json(route, 200, coachOwnTodayView()),
};

/** Karim's day: seven clients in Needs you, Maya's check-in (Lea's to review) first. */
const KARIMS_DAY = {
  'GET /api/coach-today': (route: Route) => json(route, 200, coachTodayView()),
};

/** Karim's day in the house (D14): Lina says she has paid for a plan, first of all, and Karl's ask waits. */
const HOUSE_DAY = {
  'GET /api/coach-today': (route: Route) => json(route, 200, coachTodayHouseView()),
};

/** TB Gym's own space, as the server marks it (`isHouse`); Karim owns it here. */
const HOUSE_OWNER = {
  ...OWNER_MEMBERSHIP,
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

async function openShell(
  page: Page,
  options: {
    width?: number;
    height?: number;
    rtl?: boolean;
    memberships?: (typeof OWNER_MEMBERSHIP)[];
    user?: typeof SIGNED_IN_USER;
    unreadNotifications?: number;
    unreadMessages?: number;
    /** More answers than the dashboard's, for a test that leaves Today. */
    extra?: Record<string, (route: Route) => Promise<void> | void>;
  } = {},
) {
  // Coach Today greets by the hour, so the clock is pinned for stable screenshots.
  await page.clock.setFixedTime(new Date(COACH_NOW));
  await page.setViewportSize({ width: options.width ?? 1440, height: options.height ?? 900 });
  await mockSession(page, {
    memberships: options.memberships,
    user: options.user,
    unreadNotifications: options.unreadNotifications,
    unreadMessages: options.unreadMessages,
    extra: { ...DASHBOARD, ...(options.extra ?? {}) },
  });
  await page.goto('/');
  // The shell's file has arrived: a laptop draws its sidebar, a phone the dock instead (R9.3b).
  await expect(page.locator('app-coach-shell')).toBeAttached();
  await expect(
    page.locator(
      (options.width ?? 1440) >= 1024
        ? 'app-coach-shell .sidebar'
        : 'app-coach-dock nav.coach-dock',
    ),
  ).toBeVisible();
  // The shell shows over the homepage ng serve renders first. Until that leaves, its own Menu button stands
  // beside the shell's, and the navigation still to end would close a menu opened now.
  await expect(page.locator('app-home-header')).toHaveCount(0);
  if (options.rtl) await useRtl(page);
  await waitForFonts(page);
}

const sidebarLinks = (page: Page) => page.locator('.sidebar a.item');

test('the owner sidebar is the locked navigation, in order', async ({ page }) => {
  await openShell(page, { unreadMessages: 1 });

  // Today is the plate, above the groups (UI plan R9.2b).
  await expect(page.locator('.sidebar a.plate')).toHaveAccessibleName('Today: all clear');
  await expect(sidebarLinks(page)).toHaveText([
    /Clients/,
    /Training/,
    /Nutrition/,
    /Check-ins/,
    /Messages/,
    /Products/,
    /Team/,
    /Settings/,
  ]);
  // Uppercase is presentation: the text itself stays sentence case so translations can differ.
  await expect(page.locator('.sidebar .group-label')).toHaveText([
    'Coaching',
    'Operations',
    'Business',
  ]);
  expect(
    await page
      .locator('.sidebar .group-label')
      .first()
      .evaluate((e) => getComputedStyle(e).textTransform),
  ).toBe('uppercase');
  // Message unread, on its own destination, stated in words as well as shown.
  await expect(page.locator('.sidebar a[href="/messages"]')).toContainText('1 unread message');
  await expect(page.locator('.sidebar a[href="/messages"] .count')).toHaveText('1');
});

test('a coach gets the same shell, with Settings on their own account pages', async ({ page }) => {
  await openShell(page, { memberships: [COACH_MEMBERSHIP] });

  await expect(page.locator('.sidebar a[href="/workspace"]')).toHaveCount(0);
  // Team is the owner's row; a coach opens their read-only Team from Settings.
  await expect(page.locator('.sidebar a[data-destination="team"]')).toHaveCount(0);
  await expect(sidebarLinks(page)).toHaveCount(7);
  await expect(sidebarLinks(page).last()).toHaveAttribute('href', '/notifications/settings');
  await expect(page.locator('.sidebar .identity-role')).toHaveText('Coach');
});

test('the selected destination is marked as the section when another page of it is open', async ({
  page,
}) => {
  await mockSession(page, {
    extra: {
      'GET /api/exercises': (route) => json(route, 200, { total: 0, items: [], patterns: [] }),
      'GET /api/media': (route) => json(route, 200, { total: 0, skip: 0, take: 100, items: [] }),
    },
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/training/exercises');

  const training = page.locator('.sidebar a[href="/training/programs"]');
  await expect(training).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.sidebar a[aria-current="page"]')).toHaveCount(0);
});

test('at 1440px the shell has no sideways scroll and no axe violations', async ({ page }) => {
  await openShell(page, { unreadNotifications: 3, unreadMessages: 2 });

  await expectNoHorizontalOverflow(page);
  const scan = await new AxeBuilder({ page })
    .include('app-coach-shell')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(scan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`)).toEqual(
    [],
  );
  // The shell host is `display: contents`, so the page is what carries its boxes.
  await expect(page).toHaveScreenshot('coach-shell-1440-ltr.png');
});

test('at 1440px in RTL the sidebar mirrors to the inline end', async ({ page }) => {
  await openShell(page, { rtl: true, unreadNotifications: 3, unreadMessages: 2 });

  await expectNoHorizontalOverflow(page);
  const sidebar = await page.locator('.sidebar').boundingBox();
  expect(sidebar!.x).toBeGreaterThan(1440 / 2);
  // The shell host is `display: contents`, so the page is what carries its boxes.
  await expect(page).toHaveScreenshot('coach-shell-1440-rtl.png');
});

test('at 390px the phone dock stands in for the sidebar: no Menu button, no dialog (R9.3a)', async ({
  page,
}) => {
  await openShell(page, { width: 390, height: 844 });

  await expect(page.locator('.sidebar')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveCount(0);
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(page.locator('app-coach-dock nav.coach-dock')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('every sidebar row shows the 3px ring, unclipped inside the scrolling region', async ({
  page,
}) => {
  // A short window, so the navigation region is the part that scrolls.
  await openShell(page, { width: 1440, height: 560 });

  const links = sidebarLinks(page);
  const count = await links.count();
  for (let index = 0; index < count; index++) {
    const link = links.nth(index);
    await link.focus();
    const ring = await link.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        outline: `${style.outlineStyle} ${style.outlineWidth}`,
        offset: style.outlineOffset,
      };
    });
    expect(ring).toEqual({ outline: 'solid 3px', offset: '2px' });

    // The ring reaches 5px beyond the row and must still be inside the scroll region's box.
    const box = (await link.boundingBox())!;
    const region = (await page.locator('.sidebar .sidebar-nav').boundingBox())!;
    expect(box.y - 5).toBeGreaterThanOrEqual(region.y - 0.5);
    expect(box.y + box.height + 5).toBeLessThanOrEqual(region.y + region.height + 0.5);
  }
  expect(
    await page
      .locator('.sidebar a.item')
      .first()
      .evaluate((element) => {
        element.focus();
        return getComputedStyle(element).outlineColor;
      }),
  ).toBe('rgb(255, 255, 255)');
});

test('brand and identity stay put while the navigation scrolls', async ({ page }) => {
  await openShell(page, { width: 1440, height: 520 });

  const before = await page.locator('.sidebar .identity').boundingBox();
  await page.locator('.sidebar .sidebar-nav').evaluate((element) => element.scrollTo(0, 400));
  const after = await page.locator('.sidebar .identity').boundingBox();
  const brand = await page.locator('.sidebar .brand').boundingBox();

  expect(after!.y).toBeCloseTo(before!.y, 0);
  expect(brand!.y).toBeGreaterThanOrEqual(0);
  expect(
    await page.locator('.sidebar .sidebar-nav').evaluate((element) => element.scrollTop),
  ).toBeGreaterThan(0);
});

test('the workspace switcher and the account menu are keyboard operable', async ({ page }) => {
  await openShell(page, { memberships: [OWNER_MEMBERSHIP, COACH_MEMBERSHIP] });

  const switcher = page.locator('.workspace-button');
  await switcher.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#workspace-menu')).toBeVisible();
  await expect(switcher).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#workspace-menu')).toBeHidden();
  await expect(switcher).toBeFocused();

  const account = page.locator('.account-button');
  await account.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#account-menu')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Password and security' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#account-menu')).toBeHidden();
  await expect(account).toBeFocused();
});

// A phone switches from More's sheet (coach-dock.e2e.ts, R9.3b); the top bar's switch is a laptop's.
test('switching workspace closes the menu and lands on the new workspace overview', async ({
  page,
}) => {
  await openShell(page, {
    width: 1024,
    height: 768,
    memberships: [OWNER_MEMBERSHIP, COACH_MEMBERSHIP],
  });
  await page.locator('.workspace-button').click();
  await page.locator('#workspace-menu .menu-item').nth(1).click();

  await expect(page.locator('#workspace-menu')).toBeHidden();
  await expect(page).toHaveURL('/');
  await expect(page.locator('.workspace-name')).toHaveText('Beirut Barbell');
});

test('200% text keeps the shell usable at 1440px and at 390px', async ({ page }) => {
  await openShell(page, { unreadMessages: 12 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

  await expectNoHorizontalOverflow(page);
  // Labels are still readable rather than all ellipsis, the plate's first line too (R9.2b).
  for (const [selector, text] of [
    ['.sidebar a[href="/clients"] .label', 'Clients'],
    ['.sidebar a.plate .title', 'All clear'],
  ] as const) {
    const label = page.locator(selector);
    await expect(label).toHaveText(text);
    expect(
      await label.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(1);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  // The phone dock's More holds the places (R9.3a).
  await page.locator('app-coach-dock button.more').click();
  await expect(page.locator('#coach-more a.tile').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

// ---- TB Gym's own pages in the account menu (notes plan N2) ----

const HEADLINE = /Coach both/;
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

/** What the homepage reads at /about: the website's settings, and the form's stamp once it is in view. */
const WEBSITE = {
  'GET /api/website/settings': (route: Route) => json(route, 200, NO_WEBSITE_SETTINGS),
  'GET /api/website/contact-form': (route: Route) => json(route, 200, { stamp: 'e2e-stamp' }),
};

const SIZES = [
  [1440, 900],
  [390, 844],
] as const;

async function openAccountMenu(page: Page) {
  await page.locator('.account-button').click();
  const menu = page.locator('#account-menu');
  await expect(menu).toBeVisible();
  return menu;
}

/**
 * The account's rows: the top bar's account menu on a laptop, and on a phone, which has no top bar, More's
 * account list in the dock's sheet (UI plan R9.3b). Its opener too: the account button, or More.
 */
async function openAccount(page: Page) {
  if (page.viewportSize()!.width >= 1024) {
    return { menu: await openAccountMenu(page), opener: page.locator('.account-button') };
  }
  const more = page.locator('app-coach-dock button.more');
  await more.click();
  await page.locator('#coach-more [aria-controls="coach-more-account"]').click();
  const menu = page.locator('#coach-more-account');
  await expect(menu).toBeVisible();
  return { menu, opener: more };
}

/** The panel's left and right edges are inside the window. */
async function expectPanelInsideWindow(page: Page, width: number) {
  const box = (await page.locator('#account-menu').boundingBox())!;
  expect(box.x, 'the panel starts outside the window').toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, 'the panel runs past the window').toBeLessThanOrEqual(width);
}

for (const [who, membership] of [
  ['an owner', OWNER_MEMBERSHIP],
  ['a coach', COACH_MEMBERSHIP],
] as const) {
  for (const [width, height] of SIZES) {
    test(`${who}’s account at ${width}px (the top bar’s menu, on a phone More’s) has TB Gym’s pages after Dark mode and before Sign out, with no axe violations`, async ({
      page,
    }, testInfo) => {
      await openShell(page, { width, height, memberships: [membership], extra: WEBSITE });
      const { menu } = await openAccount(page);
      if (width < 1024) {
        // More's account list (R9.3b): the same rows in the same order, the website's two in it.
        await expect(menu.locator('.who-item')).toHaveText([
          'Password and security',
          /Dark mode/,
          'TB Gym website',
          'What changed',
          'Sign out',
        ]);
        await expect(menu.getByRole('link', { name: 'TB Gym website' })).toHaveAttribute(
          'href',
          '/about',
        );
        await expect(menu.getByRole('link', { name: 'What changed' })).toHaveAttribute(
          'href',
          '/changelog',
        );
        await expect(menu.getByRole('button', { name: 'Sign out' })).toBeInViewport({ ratio: 1 });
        await expectNoHorizontalOverflow(page);
        await page.screenshot({ path: testInfo.outputPath(`n2-account-menu-${width}.png`) });
        const phoneScan = await new AxeBuilder({ page })
          .include('app-coach-dock')
          .withTags(AXE_TAGS)
          .analyze();
        expect(
          phoneScan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
        ).toEqual([]);
        return;
      }

      // Every row and heading of the panel, in reading order.
      await expect(menu.locator('.menu-item, .menu-heading')).toHaveText([
        'Password and security',
        /Dark mode/,
        'TB Gym',
        'TB Gym website',
        'What changed',
        'Sign out',
      ]);
      await expect(menu.locator('#website-menu-heading')).toHaveText('TB Gym');
      // The heading names the group's own list, which holds the two links and nothing else.
      const group = menu.getByRole('list', { name: 'TB Gym', exact: true });
      await expect(group.locator('a, button')).toHaveText(['TB Gym website', 'What changed']);
      await expect(group.getByRole('link', { name: 'TB Gym website' })).toHaveAttribute(
        'href',
        '/about',
      );
      await expect(group.getByRole('link', { name: 'What changed' })).toHaveAttribute(
        'href',
        '/changelog',
      );
      await expect(menu.getByRole('button', { name: 'Sign out' })).toBeInViewport({ ratio: 1 });

      await expectNoHorizontalOverflow(page);
      await expectPanelInsideWindow(page, width);
      await page.screenshot({ path: testInfo.outputPath(`n2-account-menu-${width}.png`) });
      const scan = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(
        scan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
      ).toEqual([]);
    });

    test(`${who} at ${width}px opens the TB Gym website with no shell around it and comes back with Back to Today`, async ({
      page,
    }, testInfo) => {
      await openShell(page, { width, height, memberships: [membership], extra: WEBSITE });
      const { menu } = await openAccount(page);
      await menu.getByRole('link', { name: 'TB Gym website' }).click();

      await expect(page).toHaveURL('/about');
      await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toBeVisible();
      // The page fills the window as a visitor sees it: no sidebar, no top bar, no tabs.
      await expect(page.locator('app-coach-shell')).toHaveCount(0);
      await expect(page.locator('.sidebar')).toHaveCount(0);
      await expect(page.locator('.topbar')).toHaveCount(0);
      await expect(page.locator('app-client-tabs')).toHaveCount(0);
      await expect(page.locator('app-coach-dock')).toHaveCount(0);
      await expect(page.locator('#account-menu')).toHaveCount(0);
      // One tap during a pitch never opens the sign-up form.
      await expect(page.locator('a[href="/auth/register"]')).toHaveCount(0);
      await expect(page.getByText('Start your coaching space')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await page.screenshot({ path: testInfo.outputPath(`n2-about-${width}.png`) });

      // The way back stands where a visitor's Sign in does: in the header, or in its menu on a phone.
      const header = page.locator('app-home-header');
      let back = header
        .getByRole('navigation', { name: 'Homepage', exact: true })
        .getByRole('link', { name: 'Back to Today' });
      if (width === 390) {
        await expect(back).toBeHidden();
        await header.getByRole('button', { name: 'Menu' }).click();
        back = header.locator('#home-menu').getByRole('link', { name: 'Back to Today' });
      }
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute('href', '/');
      await back.click();

      await expect(page).toHaveURL('/');
      if (width === 1440) {
        await expect(page.locator('app-coach-shell')).toBeVisible();
        await expect(page.locator('header.topbar')).toBeVisible();
        await expect(page.locator('.sidebar a[href="/"]')).toHaveAttribute('aria-current', 'page');
      } else {
        // A phone: the dock, with Today's plate current and More folded (R9.3b).
        await expect(page.locator('app-coach-dock a.plate')).toHaveAttribute(
          'aria-current',
          'page',
        );
        await expect(page.locator('app-coach-dock button.more')).toHaveAttribute(
          'aria-expanded',
          'false',
        );
      }
      await expect(page.locator('app-home-header')).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: HEADLINE })).toHaveCount(0);
      await expect(page.locator('#account-menu')).toHaveCount(0);
    });

    test(`${who} at ${width}px opens What changed from the menu inside the coach shell, and a second press only closes the menu`, async ({
      page,
    }) => {
      await openShell(page, { width, height, memberships: [membership], extra: WEBSITE });
      let { menu, opener: account } = await openAccount(page);
      await menu.getByRole('link', { name: 'What changed' }).click();

      await expect(page).toHaveURL('/changelog');
      const heading = page.getByRole('heading', { level: 1, name: 'What changed' });
      await expect(heading).toBeVisible();
      await expect(page.locator('.changelog--embedded')).toBeVisible();
      // The app's own shell stays around the page, and the website's header stays out of it: the
      // sidebar and top bar on a laptop, the dock on a phone (R9.3b).
      await expect(
        page.locator(width === 1440 ? 'header.topbar' : 'app-coach-dock nav.coach-dock'),
      ).toBeVisible();
      await expect(page.locator('app-home-header')).toHaveCount(0);
      await expect(menu).toHaveCount(0);
      await expect(account).toHaveAttribute('aria-expanded', 'false');
      // A new page takes focus to its heading, as every navigation in the app does.
      await expect(heading).toBeFocused();

      // On the page already open the press navigates nowhere; the menu still closes.
      ({ menu, opener: account } = await openAccount(page));
      await menu.getByRole('link', { name: 'What changed' }).click();
      await expect(menu).toHaveCount(0);
      await expect(account).toHaveAttribute('aria-expanded', 'false');
      await expect(account).toBeFocused();
      await expect(page).toHaveURL('/changelog');
      await expectNoHorizontalOverflow(page);
    });
  }
}

/**
 * The menu grew by the TB Gym group, and its panel hangs from a bar that stays in place: on a window
 * shorter than its rows it scrolls rather than run past the window's foot. The longest menu there is
 * (the platform admin's) at 200% text, and both menus on a phone held on its side. Below 1024 px the
 * account is More's (UI plan R9.3b): the sheet scrolls inside the window above the dock, so its Sign out
 * is reached the same way, with the sheet scrolled to its end.
 */
const SHORT_WINDOWS = [
  { who: 'a platform admin', admin: true, width: 390, height: 844, text: 200 },
  { who: 'a platform admin', admin: true, width: 375, height: 667, text: 200 },
  { who: 'a platform admin', admin: true, width: 844, height: 390, text: 100 },
  { who: 'an owner', admin: false, width: 844, height: 390, text: 100 },
  { who: 'an owner', admin: false, width: 667, height: 375, text: 100 },
];

for (const { who, admin, width, height, text } of SHORT_WINDOWS) {
  test(`${who}’s account menu at ${width}x${height} and ${text}% text still reaches Sign out`, async ({
    page,
  }, testInfo) => {
    await openShell(page, {
      width,
      height,
      user: { ...SIGNED_IN_USER, roles: admin ? ['PlatformAdmin'] : [] },
      extra: WEBSITE,
    });
    if (text === 200) {
      await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    }
    const phone = width < 1024;
    const { menu } = await openAccount(page);
    await expect(menu.locator(phone ? '.who-item' : '.menu-item')).toHaveText([
      'Password and security',
      /Dark mode/,
      'TB Gym website',
      'What changed',
      ...(admin ? ['Platform billing', 'Legal documents', 'Coaches', 'House'] : []),
      'Sign out',
    ]);
    // TB Gym's own coaching space comes last among the admin's pages (notes plan N9a2).
    if (admin) {
      await expect(menu.getByRole('link', { name: 'House', exact: true })).toHaveAttribute(
        'href',
        '/admin/house',
      );
    }
    await expectNoHorizontalOverflow(page);

    // Where Sign out is: as the menu opens, with the page scrolled to its end, and with the panel
    // scrolled to its end. Reached means its whole box is in the window and nothing lies over it.
    const reach = await page.evaluate((onPhone) => {
      // On a phone the sheet's scrolling body is the panel, and the plate's top its floor.
      const panel = document.querySelector<HTMLElement>(
        onPhone ? '#coach-more .sheet-body' : '#account-menu',
      )!;
      const row = [
        ...panel.querySelectorAll<HTMLElement>(onPhone ? 'button.who-item' : 'button.menu-item'),
      ].at(-1)!;
      const floor = onPhone
        ? Math.min(
            document.querySelector('app-coach-dock a.plate')!.getBoundingClientRect().top,
            document.querySelector('app-coach-dock .places')!.getBoundingClientRect().top,
          )
        : innerHeight;
      const scroller = document.scrollingElement!;
      const where = () => {
        const box = row.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        const inside = box.top >= 0 && box.bottom <= floor;
        return {
          top: Math.round(box.top),
          bottom: Math.round(box.bottom),
          reached: inside && hit !== null && row.contains(hit),
        };
      };
      const edges = (element: Element) => {
        const box = element.getBoundingClientRect();
        return { top: Math.round(box.top), bottom: Math.round(box.bottom) };
      };
      const asOpened = where();
      const measured = {
        row: row.textContent!.trim(),
        window: innerHeight,
        floor: Math.round(floor),
        bar: onPhone ? null : edges(document.querySelector('header.topbar')!),
        panel: edges(panel),
        panelOverflow: getComputedStyle(panel).overflowY,
        panelScrolls: panel.scrollHeight - panel.clientHeight,
        pageScrolls: scroller.scrollHeight - scroller.clientHeight,
        asOpened,
      };
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });
      const pageAtItsEnd = { scrolled: Math.round(scroller.scrollTop), ...where() };
      scroller.scrollTo({ top: 0, behavior: 'instant' });
      panel.scrollTo({ top: panel.scrollHeight, behavior: 'instant' });
      const panelAtItsEnd = { scrolled: Math.round(panel.scrollTop), ...where() };
      panel.scrollTo({ top: 0, behavior: 'instant' });
      return { ...measured, pageAtItsEnd, panelAtItsEnd };
    }, phone);
    // Kept beside the still, so the numbers can be read after a run that passes.
    const name = `n2-menu-${admin ? 'admin' : 'owner'}-${width}x${height}-${text}`;
    const measurements = testInfo.outputPath(`${name}.json`);
    writeFileSync(measurements, JSON.stringify(reach, null, 2));
    await testInfo.attach('Where Sign out is', { path: measurements });
    await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

    expect(reach.row).toBe('Sign out');
    await expect(menu).toBeVisible();
    expect(
      reach.asOpened.reached || reach.pageAtItsEnd.reached || reach.panelAtItsEnd.reached,
      `Sign out cannot be reached: ${JSON.stringify(reach)}`,
    ).toBe(true);
    // The panel itself ends inside the window, so its last row is never under the window's foot.
    expect(reach.panel.bottom, JSON.stringify(reach)).toBeLessThanOrEqual(reach.window);
  });
}

for (const [width, height] of SIZES) {
  test(`in RTL at ${width}px the open account menu stays inside the window`, async ({
    page,
  }, testInfo) => {
    await openShell(page, { width, height, rtl: true, extra: WEBSITE });
    const { menu } = await openAccount(page);
    if (width < 1024) {
      // More's account (R9.3b): its rows inside the window, the person's initials at the right.
      await expect(menu.getByRole('link', { name: 'TB Gym website' })).toBeVisible();
      await expect(menu.getByRole('link', { name: 'What changed' })).toBeVisible();
      await expect(menu.getByRole('button', { name: 'Sign out' })).toBeInViewport({ ratio: 1 });
      await expectNoHorizontalOverflow(page);
      const sides = await page.evaluate(() => {
        const sheet = document.querySelector('#coach-more')!.getBoundingClientRect();
        const avatar = document.querySelector('#coach-more .who-avatar')!.getBoundingClientRect();
        return { sheetRight: sheet.right, avatarRight: avatar.right };
      });
      expect(sides.sheetRight - sides.avatarRight).toBeLessThanOrEqual(24);
      await page.screenshot({ path: testInfo.outputPath(`n2-account-menu-rtl-${width}.png`) });
      return;
    }

    await expect(menu.locator('#website-menu-heading')).toBeVisible();
    await expect(menu.getByRole('link', { name: 'TB Gym website' })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'What changed' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Sign out' })).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(page);
    await expectPanelInsideWindow(page, width);
    // The words of the group's heading and of its rows start on one line, on the right in RTL.
    const starts = await menu
      .locator('#website-menu-heading, .menu-group .menu-item')
      .evaluateAll((items) =>
        items.map((item) => {
          const words = document.createRange();
          words.selectNodeContents(item);
          return Math.round(words.getBoundingClientRect().right);
        }),
      );
    expect(starts).toHaveLength(3);
    expect(new Set(starts).size, `the words start at ${starts.join(', ')}`).toBe(1);
    expect(starts[0]).toBeGreaterThan((await menu.boundingBox())!.x + 128);
    await page.screenshot({ path: testInfo.outputPath(`n2-account-menu-rtl-${width}.png`) });
  });
}

// ---- The laptop dock (UI plan R9.1b, §5 C0 "The laptop dock", "The places, drawn", "The current mark") ----

/** The dock's box, its look and the page's column beside it, as the browser lays them out. */
async function dockGeometry(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('app-coach-shell .sidebar')!;
    const box = dock.getBoundingClientRect();
    const style = getComputedStyle(dock);
    const bar = document.querySelector('header.topbar')!.getBoundingClientRect();
    const main = document.querySelector('main')!.getBoundingClientRect();
    const root = getComputedStyle(document.documentElement);
    const toHex = (value: string) => {
      const canvas = document.createElement('canvas').getContext('2d')!;
      canvas.fillStyle = value;
      return canvas.fillStyle;
    };
    return {
      left: box.left,
      right: box.right,
      top: box.top,
      bottom: box.bottom,
      width: box.width,
      radius: style.borderTopLeftRadius,
      ground: toHex(style.backgroundColor),
      night: toHex(root.getPropertyValue('--tb-night').trim()),
      edgeWidth: style.borderTopWidth,
      edge: style.borderTopColor,
      shadow: style.boxShadow,
      barLeft: bar.left,
      barRight: bar.right,
      mainLeft: main.left,
      mainRight: main.right,
    };
  });
}

/** The current mark and the current row, centre to centre, and the mark's place on the dock's edge. */
async function markAndRow(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('app-coach-shell .sidebar')!;
    const mark = dock.querySelector<HTMLElement>('.mark');
    // The current row, or the plate on Today (UI plan R9.2b).
    const row = dock.querySelector<HTMLElement>('a[data-destination][aria-current]');
    if (mark === null || row === null) return null;
    const m = mark.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const d = dock.getBoundingClientRect();
    return {
      row: row.dataset['destination'],
      markCentre: m.top + m.height / 2,
      rowCentre: r.top + r.height / 2,
      width: m.width,
      height: m.height,
      // From the dock's inline-start edge, inside its 1 px hairline.
      fromStart:
        document.documentElement.dir === 'rtl' ? d.right - 1 - m.right : m.left - d.left - 1,
      transition: getComputedStyle(mark).transitionDuration,
      moving: mark.getAnimations().length,
    };
  });
}

/** How far the mark's centre is from the current row's; Infinity while there is no mark. */
async function markDistance(page: Page): Promise<number> {
  const at = await markAndRow(page);
  return at === null ? Infinity : Math.abs(at.markCentre - at.rowCentre);
}

for (const width of [1024, 1280, 1440]) {
  test(`at ${width} px the sidebar is the floating night dock, 12 px in, with the page’s column beside it`, async ({
    page,
  }) => {
    await openShell(page, { width, height: 800, unreadMessages: 2 });

    const dock = await dockGeometry(page);
    expect(dock.left).toBe(12);
    expect(dock.top).toBe(12);
    expect(dock.bottom).toBe(800 - 12);
    // Below 1280 px, with nothing kept on the device, it stands folded into its rail (R9.1c).
    expect(dock.width).toBe(width < 1280 ? 72 : 232);
    expect(dock.radius).toBe('24px');
    // Night in every coaching space, the space's own colour kept for its tile and its accent.
    expect(dock.ground).toBe(dock.night);
    // Light mode: a soft shadow, no hairline.
    expect(dock.shadow).not.toBe('none');
    expect(dock.edge).toBe('rgba(0, 0, 0, 0)');
    // The top bar and the page start 12 px after the dock and run to the window's end.
    expect(dock.barLeft).toBeCloseTo(dock.right + 12, 0);
    expect(dock.mainLeft).toBeCloseTo(dock.right + 12, 0);
    expect(dock.barRight).toBeCloseTo(width, 0);
    expect(dock.mainRight).toBeCloseTo(width, 0);
    await expectNoHorizontalOverflow(page);

    const scan = await new AxeBuilder({ page })
      .include('app-coach-shell')
      .withTags(AXE_TAGS)
      .analyze();
    expect(
      scan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
    ).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`dock-${width}.png`) });

    // The dock stays where it floats while a long page scrolls under the top bar.
    await page.locator('main').evaluate((main) => (main.style.minBlockSize = '3000px'));
    await page.evaluate(() => window.scrollTo(0, 1200));
    expect((await dockGeometry(page)).top).toBe(12);
  });
}

test('in dark mode the dock shows its edge by a hairline, not a shadow', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openShell(page, { width: 1280, height: 800 });

  const dock = await dockGeometry(page);
  expect(dock.ground).toBe(dock.night);
  expect(dock.shadow).toBe('none');
  expect(dock.edgeWidth).toBe('1px');
  expect(dock.edge).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: test.info().outputPath('dock-1280-dark.png') });
});

test('the dock draws every place at 24 px, with no icon of the old sidebar', async ({ page }) => {
  await openShell(page, { width: 1280, height: 800 });

  // Today is the plate, drawn on its own (R9.2b).
  const drawings = page.locator('.sidebar a.item svg.drawing');
  await expect(drawings).toHaveCount(8);
  expect(
    await drawings.evaluateAll((all) => all.map((svg) => svg.getAttribute('data-drawing'))),
  ).toEqual([
    'clients',
    'training',
    'nutrition',
    'check-ins',
    'messages',
    'products',
    'team',
    'settings',
  ]);
  await expect(page.locator('.sidebar app-icon')).toHaveCount(0);
  const sizes = await drawings.evaluateAll((all) =>
    all.map((svg) => {
      const box = svg.getBoundingClientRect();
      return `${box.width}x${box.height}`;
    }),
  );
  expect(new Set(sizes)).toEqual(new Set(['24x24']));
});

test.describe('the current mark', () => {
  // The pages behind the rows are not what this checks: their reads answer 404, as the mock does.
  test.use({ allowedConsoleErrors: { patterns: [/status of 404/] } });

  async function follow(page: Page, key: string) {
    const row = page.locator(`.sidebar a[data-destination="${key}"]`);
    await row.click();
    await expect(row).toHaveAttribute('aria-current', /page|true/);
  }

  test('stands beside the current row after each navigation, and jumps under reduced motion', async ({
    page,
  }) => {
    await openShell(page, { width: 1440, height: 900 });
    await expect(page.locator('.sidebar a[data-destination="overview"]')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);

    for (const key of ['clients', 'check-ins', 'messages', 'settings', 'overview']) {
      await follow(page, key);
      const at = await markAndRow(page);
      expect(at?.row).toBe(key);
      // Reduced motion: no transition, so it is beside the row as soon as the navigation ends.
      expect(at!.transition).toBe('0s');
      expect(at!.moving).toBe(0);
      expect(Math.abs(at!.markCentre - at!.rowCentre)).toBeLessThanOrEqual(1);
      expect({ width: at!.width, height: at!.height }).toEqual({ width: 3, height: 22 });
      expect(at!.fromStart).toBeCloseTo(0, 0);
    }
  });

  test('stands beside a section’s row on another of its pages, and goes where no row is current', async ({
    page,
  }) => {
    await openShell(page, { width: 1440, height: 900 });
    await page.goto('/training/exercises');
    await expect(page.locator('.sidebar a.item[data-destination="training"]')).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    expect((await markAndRow(page))?.row).toBe('training');

    await page.goto('/notifications');
    await expect(page.locator('.sidebar a[data-destination][aria-current]')).toHaveCount(0);
    await expect(page.locator('.sidebar .mark')).toHaveCount(0);
  });

  test('with motion, the same mark slides to the new row over 300 ms', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openShell(page, { width: 1440, height: 900 });
    const mark = page.locator('.sidebar .mark');
    await expect(mark).toHaveCount(1);
    expect(await mark.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe(
      '0.3s',
    );
    expect(
      await mark.evaluate((element) => getComputedStyle(element).transitionTimingFunction),
    ).toBe('cubic-bezier(0.2, 0.8, 0.2, 1)');

    // The mark is tagged, so its being the same element after the navigation can be seen.
    await mark.evaluate((element) => element.setAttribute('data-seen', ''));
    const slides = page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const element = document.querySelector('.sidebar .mark')!;
          element.addEventListener('transitionrun', (event) =>
            resolve((event as TransitionEvent).propertyName),
          );
        }),
    );
    await follow(page, 'messages');
    expect(await slides).toBe('transform');
    await expect(page.locator('.sidebar .mark[data-seen]')).toHaveCount(1);
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
  });

  test('keeps its place on the edge in right to left, and beside its row at 200% text', async ({
    page,
  }) => {
    await openShell(page, { width: 1440, height: 900, rtl: true });
    await follow(page, 'clients');
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    expect((await markAndRow(page))!.fromStart).toBeCloseTo(0, 0);
    const dock = await dockGeometry(page);
    expect(dock.right).toBe(1440 - 12);
    expect(dock.barRight).toBeCloseTo(dock.left - 12, 0);
    await page.screenshot({ path: test.info().outputPath('dock-1440-rtl.png') });

    await page.evaluate(() => {
      document.documentElement.dir = 'ltr';
      document.documentElement.style.fontSize = '32px';
    });
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    expect((await markAndRow(page))!.row).toBe('clients');
    await expectNoHorizontalOverflow(page);
    expect(await pastTheEdge(page, 'app-coach-shell .sidebar a.item')).toEqual([]);
    await page.screenshot({ path: test.info().outputPath('dock-1440-200.png') });
  });
});

test('forced colours keep the dock’s edge, the current row and the mark', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openShell(page, { width: 1280, height: 800 });
  await expect(page.locator('.sidebar .mark')).toHaveCount(1);

  const look = await page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('app-coach-shell .sidebar')!;
    const current = dock.querySelector<HTMLElement>('a[data-destination][aria-current]')!;
    return {
      edge: getComputedStyle(dock).borderTopWidth,
      edgeColour: getComputedStyle(dock).borderTopColor,
      mark: getComputedStyle(dock.querySelector('.mark')!).backgroundColor,
      current: getComputedStyle(current).backgroundColor,
    };
  });
  expect(look.edge).toBe('1px');
  expect(look.edgeColour).not.toBe('rgba(0, 0, 0, 0)');
  expect(look.mark).not.toBe('rgba(0, 0, 0, 0)');
  expect(look.current).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: test.info().outputPath('dock-forced-colours.png') });
});

test('the dock is not printed, and the page takes the paper’s width', async ({ page }) => {
  await openShell(page, { width: 1280, height: 800 });
  await page.emulateMedia({ media: 'print' });

  await expect(page.locator('app-coach-shell .sidebar')).toBeHidden();
  expect((await page.locator('main').boundingBox())!.x).toBe(0);
});

/**
 * The dock's pairs, measured, since axe judges no marks: the labels 4.5:1 on the night ground and the
 * current label on its faint accent ground, and the mark, the drawings' accent parts and the focus ring
 * 3:1, for the four looks and two own-colour brands (the worst pair there is, and black with white), in
 * light and dark, as client-dock.e2e.ts measures the client's.
 */
const DOCK_BRANDS = [
  { name: 'forest', brandColor: '#153d33', accentColor: '#d9ed94', kept: true },
  { name: 'navy', brandColor: '#15233f', accentColor: '#ffb48c', kept: true },
  { name: 'charcoal', brandColor: '#221b18', accentColor: '#ff8a4c', kept: true },
  { name: 'plum', brandColor: '#36203a', accentColor: '#f3b4d1', kept: true },
  // Moved toward legibility by brandTokens, so its drawn colours are not the ones asked for.
  { name: 'own #425f55 with #f90398', brandColor: '#425f55', accentColor: '#f90398', kept: false },
  { name: 'own #000000 with #ffffff', brandColor: '#000000', accentColor: '#ffffff', kept: true },
];

for (const brand of DOCK_BRANDS) {
  for (const mode of ['light', 'dark'] as const) {
    test(`${brand.name} ${mode}: the dock’s labels and marks keep their contrast on its night`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      await openShell(page, {
        width: 1280,
        height: 800,
        unreadMessages: 1,
        memberships: [
          { ...OWNER_MEMBERSHIP, brandColor: brand.brandColor, accentColor: brand.accentColor },
        ],
        // Lea's day: one client and one check-in waiting, so the plate counts (UI plan R9.2b).
        extra: LEAS_DAY,
      });
      await expect(page.locator('.sidebar .mark')).toHaveCount(1);
      await expect(page.locator('.sidebar a.plate')).toHaveAttribute('data-look', 'count');
      // The space's own colours are drawn on the page.
      await expect
        .poll(() =>
          page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue('--tb-accent').trim(),
          ),
        )
        .toEqual(brand.kept ? brand.accentColor : expect.not.stringMatching(/^#d9ed94$/));
      await page.locator('.sidebar a.item[data-destination="clients"]').focus();
      const colours = await page.evaluate(() => {
        const dock = document.querySelector<HTMLElement>('app-coach-shell .sidebar')!;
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
        const style = (selector: string) => getComputedStyle(dock.querySelector(selector)!);
        const ground = over(getComputedStyle(dock).backgroundColor);
        // On Today the current place is the plate.
        const current = dock.querySelector<HTMLElement>('a[data-destination][aria-current]')!;
        const plateGround = over(ground, style('a.plate').backgroundColor);
        return {
          plateGround,
          plateTitle: over(style('a.plate .title').color),
          plateNext: over(style('a.plate .next').color),
          disc: over(style('a.plate .p-disc').fill),
          figure: over(style('a.plate .p-figure').fill),
          checkInChip: over(style('a[data-destination="check-ins"] .count').backgroundColor),
          checkInChipText: over(style('a[data-destination="check-ins"] .count').color),
          ground,
          label: over(style('a.item:not([aria-current]) .label').color),
          heading: over(style('.group-label').color),
          brandName: over(style('.brand-name').color),
          identityRole: over(style('.identity-role').color),
          currentGround: over(ground, getComputedStyle(current).backgroundColor),
          currentLabel: over(getComputedStyle(current).color),
          mark: over(style('.mark').backgroundColor),
          accentPart: over(style('a.item:not([aria-current]) .acc-fill').fill),
          ring: over(getComputedStyle(document.activeElement!).outlineColor),
          chip: over(style('.count').backgroundColor),
          chipText: over(style('.count').color),
        };
      });
      expect.soft(contrast(colours.ground, colours.label), 'label').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.ground, colours.heading), 'heading').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.ground, colours.brandName), 'name').toBeGreaterThanOrEqual(4.5);
      expect
        .soft(contrast(colours.ground, colours.identityRole), 'role')
        .toBeGreaterThanOrEqual(4.5);
      expect
        .soft(contrast(colours.currentGround, colours.currentLabel), 'current label')
        .toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.chip, colours.chipText), 'chip').toBeGreaterThanOrEqual(4.5);
      for (const [what, mark] of [
        ['mark', colours.mark],
        ['accent part', colours.accentPart],
        ['focus ring', colours.ring],
      ] as const) {
        expect.soft(contrast(colours.ground, mark), what).toBeGreaterThanOrEqual(3);
      }
      expect
        .soft(contrast(colours.currentGround, colours.accentPart), 'accent on the current ground')
        .toBeGreaterThanOrEqual(3);
      // The plate (R9.2b): its words on its ground, the figure on the disc, the disc on the dock.
      for (const [what, ink] of [
        ['plate title', colours.plateTitle],
        ['plate next', colours.plateNext],
      ] as const) {
        expect.soft(contrast(colours.plateGround, ink), what).toBeGreaterThanOrEqual(4.5);
      }
      expect.soft(contrast(colours.disc, colours.figure), 'figure').toBeGreaterThanOrEqual(4.5);
      expect.soft(contrast(colours.plateGround, colours.disc), 'disc').toBeGreaterThanOrEqual(3);
      expect
        .soft(contrast(colours.checkInChip, colours.checkInChipText), 'check-ins chip')
        .toBeGreaterThanOrEqual(4.5);

      // Nobody waiting any more: Today reads again on its beat, and the plate shows the tick.
      await page.route('**/api/coach-today', (route) => json(route, 200, emptyCoachTodayView()));
      await expect(page.locator('.sidebar a.plate')).toHaveAttribute('data-look', 'clear', {
        timeout: 10_000,
      });
      const tick = await page.evaluate(() => {
        const plate = document.querySelector<HTMLElement>('app-coach-shell .sidebar a.plate')!;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        const over = (...layers: string[]) => {
          for (const layer of layers) {
            context.fillStyle = layer;
            context.fillRect(0, 0, 1, 1);
          }
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
        };
        return {
          night: over(getComputedStyle(plate.querySelector('.p-clear')!).fill),
          tick: over(getComputedStyle(plate.querySelector('.p-tick')!).stroke),
        };
      });
      expect.soft(contrast(tick.night, tick.tick), 'tick').toBeGreaterThanOrEqual(3);
    });
  }
}

// ---- The dock folds (UI plan R9.1c, §5 C0 "Folding") ----

const FOLD_KEY = 'tb-gym.coach-dock';

/** The fold button, by its name either way. */
const foldButton = (page: Page) => page.getByRole('button', { name: /^(Fold|Open) the sidebar$/ });

/** Opens the shell with the dock kept folded (or open) on this device before the app starts. */
async function openKept(
  page: Page,
  kept: 'folded' | 'open',
  options: Parameters<typeof openShell>[1] = {},
) {
  await page.addInitScript(
    ([key, value]) => {
      // Once per page load the test asks for; a reload inside the test keeps what the app wrote.
      if (sessionStorage.getItem('kept-set') === null) {
        localStorage.setItem(key, value);
        sessionStorage.setItem('kept-set', '1');
      }
    },
    [FOLD_KEY, kept] as const,
  );
  await openShell(page, options);
}

/** The rail's parts, measured from the dock's own box. */
async function railGeometry(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('app-coach-shell .sidebar')!;
    const box = dock.getBoundingClientRect();
    const centre = (element: Element) => {
      const b = element.getBoundingClientRect();
      return {
        x: b.left + b.width / 2 - box.left,
        y: b.top + b.height / 2,
        w: b.width,
        h: b.height,
      };
    };
    const opacity = (element: Element | null) =>
      element ? getComputedStyle(element).opacity : null;
    const rule = (heading: Element) => {
      const style = getComputedStyle(heading, '::after');
      return { opacity: style.opacity, width: style.width, height: style.height };
    };
    const messages = dock.querySelector('a.item[data-destination="messages"]');
    const messagesDrawing = messages?.querySelector('svg.drawing')?.getBoundingClientRect();
    const dot = messages?.querySelector('.dot')?.getBoundingClientRect();
    return {
      width: box.width,
      drawings: Array.from(dock.querySelectorAll('a.item svg.drawing')).map(centre),
      tile: centre(dock.querySelector('.brand-mark')!),
      plateDisc: centre(dock.querySelector('a.plate .disc')!),
      avatar: centre(dock.querySelector('.identity app-avatar')!),
      fold: centre(dock.querySelector('.fold')!),
      foldDisc: centre(dock.querySelector('.fold-disc')!),
      labels: Array.from(dock.querySelectorAll('a.item .label')).map(opacity),
      groupNames: Array.from(dock.querySelectorAll('.group-name')).map(opacity),
      rules: Array.from(dock.querySelectorAll('.group-label')).map(rule),
      brandCopy: opacity(dock.querySelector('.brand-copy')),
      identityCopy: opacity(dock.querySelector('.identity-copy')),
      count: opacity(messages?.querySelector('.count') ?? null),
      dot:
        dot && messagesDrawing
          ? {
              opacity: opacity(messages!.querySelector('.dot')),
              width: dot.width,
              height: dot.height,
              // From the drawing's top end corner: 3 px above it and 4 px past it (left to right).
              above: messagesDrawing.top - dot.top,
              past: dot.right - messagesDrawing.right,
            }
          : null,
      main: document.querySelector('main')!.getBoundingClientRect().left,
      bar: document.querySelector('header.topbar')!.getBoundingClientRect().left,
    };
  });
}

test.describe('the dock folds', () => {
  // The pages behind the rows are not what this checks: their reads answer 404, as the mock does.
  test.use({ allowedConsoleErrors: { patterns: [/status of 404/] } });

  test('with nothing kept it is folded at 1279 px and open at 1280 px, the page’s column beside it', async ({
    page,
  }) => {
    await openShell(page, { width: 1279, height: 800 });
    let rail = await railGeometry(page);
    expect(rail.width).toBe(72);
    expect(rail.main).toBe(96);
    expect(rail.bar).toBe(96);
    await expect(foldButton(page)).toHaveAccessibleName('Open the sidebar');
    await expect(foldButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expectNoHorizontalOverflow(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(async () => (await railGeometry(page)).width).toBe(232);
    rail = await railGeometry(page);
    expect(rail.main).toBe(256);
    expect(rail.bar).toBe(256);
    await expect(foldButton(page)).toHaveAccessibleName('Fold the sidebar');
    await expect(foldButton(page)).toHaveAttribute('aria-expanded', 'true');
    // Following the window keeps nothing on the device.
    expect(await page.evaluate((key) => localStorage.getItem(key), FOLD_KEY)).toBeNull();
  });

  test('folds and opens by its button at once under reduced motion, and a reload keeps the choice', async ({
    page,
  }) => {
    await openShell(page, { width: 1440, height: 900 });
    expect((await railGeometry(page)).width).toBe(232);

    await foldButton(page).click();
    // No transition under reduced motion: the rail and the page's column are where they end at once.
    let rail = await railGeometry(page);
    expect(rail.width).toBe(72);
    expect(rail.main).toBe(96);
    expect(
      await page
        .locator('app-coach-shell .sidebar')
        .evaluate((dock) => dock.getAnimations().length),
    ).toBe(0);
    await expect(foldButton(page)).toHaveAccessibleName('Open the sidebar');
    await expect(foldButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(foldButton(page)).toBeFocused();
    expect(await page.evaluate((key) => localStorage.getItem(key), FOLD_KEY)).toBe('folded');
    await expectNoHorizontalOverflow(page);

    await page.reload();
    await expect(page.locator('app-coach-shell')).toBeVisible();
    rail = await railGeometry(page);
    expect(rail.width).toBe(72);
    expect(rail.main).toBe(96);

    await foldButton(page).click();
    expect((await railGeometry(page)).width).toBe(232);
    expect((await railGeometry(page)).main).toBe(256);
    await page.reload();
    await expect(page.locator('app-coach-shell')).toBeVisible();
    expect((await railGeometry(page)).width).toBe(232);
    expect(await page.evaluate((key) => localStorage.getItem(key), FOLD_KEY)).toBe('open');
  });

  test('a kept choice outlasts the width: open below 1280 px, folded above it', async ({
    page,
  }) => {
    await openKept(page, 'open', { width: 1100, height: 800 });
    expect((await railGeometry(page)).width).toBe(232);

    await page.setViewportSize({ width: 1440, height: 800 });
    await foldButton(page).click();
    await page.setViewportSize({ width: 1300, height: 800 });
    expect((await railGeometry(page)).width).toBe(72);
  });

  test('with motion the width moves over 320 ms, the page’s column with it, and the chevron turns', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openShell(page, { width: 1440, height: 900 });
    const dock = page.locator('app-coach-shell .sidebar');
    expect(
      await dock.evaluate((element) => {
        const style = getComputedStyle(element);
        return [style.transitionProperty, style.transitionDuration, style.transitionTimingFunction];
      }),
    ).toEqual(['inline-size', '0.32s', 'cubic-bezier(0.2, 0.8, 0.2, 1)']);

    const moves = page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const element = document.querySelector('app-coach-shell .sidebar')!;
          // The dock's own move, not its words' fades, which bubble up to it.
          element.addEventListener('transitionrun', (event) => {
            if (event.target === element) resolve((event as TransitionEvent).propertyName);
          });
        }),
    );
    const turns = page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const element = document.querySelector('app-coach-shell .fold svg')!;
          element.addEventListener('transitionrun', (event) =>
            resolve((event as TransitionEvent).propertyName),
          );
        }),
    );
    await foldButton(page).click();
    // The browser names the logical property by its physical one in a horizontal writing mode.
    expect(await moves).toBe('width');
    expect(await turns).toBe('transform');
    // Mid-move the page's column stays beside the dock.
    const mid = await railGeometry(page);
    expect(mid.main).toBeCloseTo(12 + mid.width + 12, 0);
    await expect.poll(async () => (await railGeometry(page)).width).toBe(72);
    expect((await railGeometry(page)).main).toBe(96);
  });

  test('[ folds and opens the dock, but not typed in a field nor while the palette is open', async ({
    page,
  }) => {
    await openShell(page, { width: 1440, height: 900 });
    await page.locator('main h1').first().click();

    // Read once the frame has drawn the key's work (a busy dev server answered 232 once, R9.2a).
    await page.keyboard.press('[');
    await expect.poll(async () => (await railGeometry(page)).width).toBe(72);
    await page.keyboard.press('[');
    await expect.poll(async () => (await railGeometry(page)).width).toBe(232);

    // With a modifier the key is not the dock's.
    await page.keyboard.press('Control+[');
    await page.keyboard.press('Alt+[');
    expect((await railGeometry(page)).width).toBe(232);

    // Typed into a field it is a character.
    await page.locator('main').evaluate((main) => {
      const field = document.createElement('input');
      field.setAttribute('aria-label', 'A field');
      main.prepend(field);
    });
    await page.getByRole('textbox', { name: 'A field' }).fill('a');
    await page.getByRole('textbox', { name: 'A field' }).press('[');
    await expect(page.getByRole('textbox', { name: 'A field' })).toHaveValue('a[');
    expect((await railGeometry(page)).width).toBe(232);

    // The palette's own field, and the page behind the palette.
    await page.locator('main h1').first().click();
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Go to a page or a client' });
    await expect(palette).toBeVisible();
    await page.keyboard.press('[');
    expect((await railGeometry(page)).width).toBe(232);
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    await page.keyboard.press('[');
    await expect.poll(async () => (await railGeometry(page)).width).toBe(72);
  });

  test('the rail: drawings, tile and avatar centred on it, headings as rules, Messages’ count a dot, axe both ways', async ({
    page,
  }) => {
    await openKept(page, 'folded', { width: 1280, height: 800, unreadMessages: 3 });
    const rail = await railGeometry(page);

    expect(rail.width).toBe(72);
    for (const drawing of rail.drawings) {
      expect(drawing.x).toBeCloseTo(36, 0);
      expect({ w: drawing.w, h: drawing.h }).toEqual({ w: 24, h: 24 });
    }
    expect(rail.drawings).toHaveLength(8);
    expect(rail.tile.x).toBeCloseTo(36, 0);
    // The plate as its number, 44 px, on the rail's centre line (R9.2b).
    expect(rail.plateDisc.x).toBeCloseTo(36, 0);
    expect({ w: rail.plateDisc.w, h: rail.plateDisc.h }).toEqual({ w: 44, h: 44 });
    expect(rail.avatar.x).toBeCloseTo(36, 0);
    // The button stands on the dock's inline-end edge, centred top to bottom: a 44 px target, a 28 px disc.
    expect(rail.fold.x).toBeCloseTo(72, 0);
    expect({ w: rail.fold.w, h: rail.fold.h }).toEqual({ w: 44, h: 44 });
    expect({ w: rail.foldDisc.w, h: rail.foldDisc.h }).toEqual({ w: 28, h: 28 });
    expect(rail.fold.y).toBeCloseTo(12 + (800 - 24) / 2, 0);
    // The words are faded, never removed: a screen reader still reads them.
    expect(new Set(rail.labels)).toEqual(new Set(['0']));
    expect(new Set(rail.groupNames)).toEqual(new Set(['0']));
    expect(rail.brandCopy).toBe('0');
    expect(rail.identityCopy).toBe('0');
    expect(rail.count).toBe('0');
    for (const rule of rail.rules)
      expect(rule).toEqual({ opacity: '1', width: '20px', height: '1px' });
    expect(rail.dot).toEqual({ opacity: '1', width: 10, height: 10, above: 3, past: 4 });
    await expect(page.getByRole('link', { name: 'Messages 3 unread messages' })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    const folded = await new AxeBuilder({ page })
      .include('app-coach-shell')
      .withTags(AXE_TAGS)
      .analyze();
    expect(
      folded.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
    ).toEqual([]);
    await page.screenshot({ path: test.info().outputPath('rail-1280.png') });

    await foldButton(page).click();
    const open = await railGeometry(page);
    expect(new Set(open.labels)).toEqual(new Set(['1']));
    expect(open.count).toBe('1');
    expect(open.dot?.opacity).toBe('0');
    for (const rule of open.rules) expect(rule.opacity).toBe('0');
    const opened = await new AxeBuilder({ page })
      .include('app-coach-shell')
      .withTags(AXE_TAGS)
      .analyze();
    expect(
      opened.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
    ).toEqual([]);
  });

  test('a folded place shows its name, and its count, in a tag on hover and on keyboard focus', async ({
    page,
  }) => {
    await openKept(page, 'folded', { width: 1280, height: 800, unreadMessages: 3 });
    const tag = page.locator('app-coach-shell .tag');
    const messages = page.locator('.sidebar a.item[data-destination="messages"]');

    await messages.hover();
    await expect(tag).toBeVisible();
    await expect(tag).toHaveText(/^\s*Messages\s*3\s*$/);
    await expect(tag).toHaveAttribute('aria-hidden', 'true');
    const place = await page.evaluate(() => {
      const row = document.querySelector('.sidebar a.item[data-destination="messages"]')!;
      const tag = document.querySelector('app-coach-shell .tag')!;
      const r = row.getBoundingClientRect();
      const t = tag.getBoundingClientRect();
      const top = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2);
      return {
        gap: t.left - r.right,
        centres: Math.abs(t.top + t.height / 2 - (r.top + r.height / 2)),
        // Drawn over the page, not cut off by the dock's scrolling edge.
        onTop: tag.contains(top),
      };
    });
    expect(place.gap).toBeCloseTo(16, 0);
    expect(place.centres).toBeLessThanOrEqual(1);
    expect(place.onTop).toBe(true);
    await page.screenshot({ path: test.info().outputPath('tag-hover-1280.png') });

    // The pointer can move onto the tag without losing it (WCAG 1.4.13), and away from both it goes.
    const box = (await tag.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
    await expect(tag).toBeVisible();
    await page.mouse.move(700, 600);
    await expect(tag).toHaveCount(0);

    // The keyboard: Tab from the row before.
    await page.locator('.sidebar a.item[data-destination="check-ins"]').focus();
    await page.keyboard.press('Tab');
    await expect(messages).toBeFocused();
    await expect(tag).toHaveText(/Messages/);
    // Escape dismisses it where it stands.
    await page.keyboard.press('Escape');
    await expect(tag).toHaveCount(0);
    await expect(messages).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(tag).toHaveText(/^\s*Products\s*$/);

    // Open, no tag.
    await foldButton(page).click();
    await messages.hover();
    await expect(tag).toHaveCount(0);
  });

  test('the mark stands beside its row in the rail, on the dock’s edge', async ({ page }) => {
    await openKept(page, 'folded', { width: 1280, height: 800 });
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    for (const key of ['clients', 'messages']) {
      const row = page.locator(`.sidebar a.item[data-destination="${key}"]`);
      await row.click();
      await expect(row).toHaveAttribute('aria-current', /page|true/);
      await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
      const at = await markAndRow(page);
      expect(at!.row).toBe(key);
      expect(at!.fromStart).toBeCloseTo(0, 0);
    }
  });

  test('in right to left the rail stands at the inline end, its button on the inner edge, its tags to the left', async ({
    page,
  }) => {
    await openKept(page, 'folded', { width: 1440, height: 900, rtl: true, unreadMessages: 2 });
    const dock = await dockGeometry(page);
    expect(dock.width).toBe(72);
    expect(dock.right).toBe(1440 - 12);
    expect(dock.barRight).toBeCloseTo(dock.left - 12, 0);
    const fold = (await page.locator('app-coach-shell .fold').boundingBox())!;
    expect(fold.x + fold.width / 2).toBeCloseTo(dock.left, 0);
    // The chevron points the way the dock opens: inward, to the left, as the unturned drawing does.
    const turn = await page
      .locator('app-coach-shell .fold svg')
      .evaluate((svg) => new DOMMatrix(getComputedStyle(svg).transform));
    expect(turn.a).toBeCloseTo(1, 5);
    expect(turn.d).toBeCloseTo(-1, 5);

    const row = page.locator('.sidebar a.item[data-destination="clients"]');
    await row.hover();
    const tag = (await page.locator('app-coach-shell .tag').boundingBox())!;
    const r = (await row.boundingBox())!;
    expect(r.x - (tag.x + tag.width)).toBeCloseTo(16, 0);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: test.info().outputPath('rail-1440-rtl.png') });

    const scan = await new AxeBuilder({ page })
      .include('app-coach-shell')
      .withTags(AXE_TAGS)
      .analyze();
    expect(
      scan.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
    ).toEqual([]);
  });

  test('at 200% text the rail keeps its width and its rows beside their marks', async ({
    page,
  }) => {
    await openKept(page, 'folded', { width: 1440, height: 900 });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expect.poll(async () => (await railGeometry(page)).width).toBe(72);
    const rail = await railGeometry(page);
    for (const drawing of rail.drawings) expect(drawing.x).toBeCloseTo(36, 0);
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    await expectNoHorizontalOverflow(page);
  });

  test('the skip link shows beside the rail, over none of the dock’s or the top bar’s controls', async ({
    page,
  }) => {
    await openKept(page, 'folded', {
      width: 1280,
      height: 800,
      memberships: [OWNER_MEMBERSHIP, COACH_MEMBERSHIP],
    });
    const skip = page.locator('a.skip-link');
    await skip.focus();
    await expect(skip).toBeInViewport({ ratio: 1 });
    const at = (await skip.boundingBox())!;
    const bar = (await page.locator('header.topbar').boundingBox())!;
    // At the page's column, just below the top bar.
    expect(at.x).toBeCloseTo(96 + 8, 0);
    expect(at.y).toBeCloseTo(bar.y + bar.height + 8, 0);
    const covered = await page.evaluate(() => {
      const link = document.querySelector('a.skip-link')!.getBoundingClientRect();
      const meets = (b: DOMRect) =>
        b.width > 0 &&
        b.left < link.right &&
        b.right > link.left &&
        b.top < link.bottom &&
        b.bottom > link.top;
      return Array.from(
        document.querySelectorAll<HTMLElement>(
          'app-coach-shell a, app-coach-shell button, app-coach-shell .sidebar',
        ),
      )
        .filter((control) => meets(control.getBoundingClientRect()))
        .map((control) => control.className || control.tagName);
    });
    expect(covered).toEqual([]);
  });

  test('forced colours keep the rail’s dot and the button’s disc; print leaves both out', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openKept(page, 'folded', { width: 1280, height: 800, unreadMessages: 1 });
    const look = await page.evaluate(() => {
      const dot = document.querySelector('.sidebar a.item[data-destination="messages"] .dot')!;
      const disc = document.querySelector('app-coach-shell .fold-disc')!;
      return {
        dot: getComputedStyle(dot).backgroundColor,
        disc: getComputedStyle(disc).borderTopColor,
      };
    });
    expect(look.dot).not.toBe('rgba(0, 0, 0, 0)');
    expect(look.disc).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: test.info().outputPath('rail-forced-colours.png') });

    await page.emulateMedia({ forcedColors: 'none', media: 'print' });
    await expect(page.locator('app-coach-shell .fold')).toBeHidden();
    expect((await page.locator('main').boundingBox())!.x).toBe(0);
  });

  for (const mode of ['light', 'dark'] as const) {
    test(`${mode}: the fold button and the tag read on the night and on the page`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      await openKept(page, 'folded', { width: 1280, height: 800, unreadMessages: 1 });
      await page.locator('.sidebar a.item[data-destination="settings"]').focus();
      await page.keyboard.press('Tab');
      await expect(foldButton(page)).toBeFocused();
      const colours = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        const over = (...layers: string[]) => {
          for (const layer of layers) {
            context.fillStyle = layer;
            context.fillRect(0, 0, 1, 1);
          }
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
        };
        const disc = document.querySelector<HTMLElement>('app-coach-shell .fold-disc')!;
        const rings = getComputedStyle(disc).boxShadow.match(/rgba?\([^)]*\)/g) ?? [];
        const page = over(getComputedStyle(document.querySelector('app-root')!).backgroundColor);
        const night = over(getComputedStyle(disc).backgroundColor);
        return {
          night,
          page,
          chevron: over(getComputedStyle(disc).color),
          inner: over(rings[0] ?? 'transparent'),
          outer: over(page, rings[1] ?? 'transparent'),
        };
      });
      expect.soft(contrast(colours.night, colours.chevron), 'chevron').toBeGreaterThanOrEqual(4.5);
      // The ring: its inner white reads on the night, its outer colour on the page.
      expect
        .soft(contrast(colours.night, colours.inner), 'ring on the night')
        .toBeGreaterThanOrEqual(3);
      expect
        .soft(contrast(colours.page, colours.outer), 'ring on the page')
        .toBeGreaterThanOrEqual(3);
      await page.screenshot({ path: test.info().outputPath(`fold-focus-${mode}.png`) });
    });
  }

  test('baselines: folded and open at 1440 px', async ({ page }) => {
    await openKept(page, 'folded', { width: 1440, height: 900, unreadMessages: 2 });
    await expect(page).toHaveScreenshot('coach-dock-folded-1440-ltr.png');
    await foldButton(page).click();
    await page.mouse.move(700, 600);
    await expect(page).toHaveScreenshot('coach-dock-open-1440-ltr.png');
  });

  test('baseline: folded at 1440 px in right to left, a tag shown', async ({ page }) => {
    await openKept(page, 'folded', { width: 1440, height: 900, rtl: true, unreadMessages: 2 });
    await page.locator('.sidebar a.item[data-destination="messages"]').hover();
    await expect(page.locator('app-coach-shell .tag')).toBeVisible();
    await expect(page).toHaveScreenshot('coach-dock-folded-1440-rtl.png');
  });
});

// ---- The coach's plate and the live marks (UI plan R9.2b, §5 C0 "The coach's plate", "Live marks") ----

const plate = (page: Page) => page.locator('.sidebar a.plate');

/** The plate's box and its parts, measured from the dock's inline-start edge. */
async function plateGeometry(page: Page) {
  return page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('app-coach-shell .sidebar')!;
    const d = dock.getBoundingClientRect();
    const link = dock.querySelector<HTMLElement>('a.plate')!;
    const p = link.getBoundingClientRect();
    const disc = link.querySelector('.disc')!.getBoundingClientRect();
    const brand = dock.querySelector('.brand')!.getBoundingClientRect();
    const heading = dock.querySelector('.group-label')!.getBoundingClientRect();
    const rtl = getComputedStyle(dock).direction === 'rtl';
    const fromStart = (box: DOMRect) => (rtl ? d.right - box.right : box.left - d.left);
    const lines = Array.from(link.querySelectorAll<HTMLElement>('.title, .next'));
    return {
      dock: d.width,
      plate: { fromStart: fromStart(p), width: p.width, height: p.height },
      disc: {
        fromStart: fromStart(disc),
        centre: fromStart(disc) + disc.width / 2,
        w: disc.width,
        h: disc.height,
      },
      belowBrand: Math.round(p.top - brand.bottom),
      aboveHeading: Math.round(heading.top - p.bottom),
      radius: getComputedStyle(link).borderTopLeftRadius,
      words: getComputedStyle(link.querySelector('.words')!).opacity,
      // A line cut short by its ellipsis.
      cut: lines
        .filter((line) => line.scrollWidth > line.clientWidth)
        .map((line) => line.textContent),
    };
  });
}

/** The names of the animations that start on the plate, collected from now on. */
async function watchPlateMoves(page: Page) {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { plateMoves: string[] }).plateMoves = seen;
    document.addEventListener('animationstart', (event) => {
      if ((event.target as Element).closest('a.plate')) seen.push(event.animationName);
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { plateMoves: string[] }).plateMoves.slice());
}

test.describe('the coach’s plate', () => {
  // The pages behind the rows are not what this checks: their reads answer 404, as the mock does.
  test.use({ allowedConsoleErrors: { patterns: [/status of 404/, /status of 500/] } });

  for (const width of [1024, 1280, 1440]) {
    test(`at ${width} px it stands under the brand, open and folded, with the clients who need the coach`, async ({
      page,
    }) => {
      await openKept(page, 'open', { width, height: 800, extra: KARIMS_DAY });
      await expect(plate(page)).toHaveAccessibleName('Today: 7 clients need you');
      await expect(plate(page)).toHaveAccessibleDescription('Next: Maya’s check-in');
      await expect(plate(page)).toHaveAttribute('aria-current', 'page');
      await expect(plate(page).locator('text.p-figure')).toHaveText('7');
      await expect(plate(page).locator('.title')).toHaveText('7 clients need you');

      let at = await plateGeometry(page);
      expect(at.dock).toBe(232);
      // 8 px in from the dock's edge, as the rows are; the 60 px disc 6 px inside it.
      expect(at.plate.fromStart).toBeCloseTo(8, 0);
      expect(at.disc).toMatchObject({ w: 60, h: 60 });
      expect(at.disc.fromStart).toBeCloseTo(14, 0);
      expect(at.plate.height).toBe(72);
      expect(at.radius).toBe('18px');
      // Under the brand, and 22 px above the first heading, as the frame draws it.
      expect(at.belowBrand).toBe(30);
      expect(at.aboveHeading).toBe(22);
      expect(at.words).toBe('1');
      expect(at.cut).toEqual([]);
      // The current mark stands beside the plate on Today.
      await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
      expect((await markAndRow(page))!.row).toBe('overview');
      await expectNoHorizontalOverflow(page);
      const open = await new AxeBuilder({ page })
        .include('app-coach-shell')
        .withTags(AXE_TAGS)
        .analyze();
      expect(
        open.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
      ).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`plate-open-${width}.png`) });

      await foldButton(page).click();
      at = await plateGeometry(page);
      expect(at.dock).toBe(72);
      // The 44 px disc on the rail's centre line, its words faded and still read.
      expect(at.disc).toMatchObject({ w: 44, h: 44 });
      expect(at.disc.centre).toBeCloseTo(36, 0);
      expect(at.plate.height).toBe(56);
      expect(at.words).toBe('0');
      await expect(plate(page)).toHaveAccessibleName('Today: 7 clients need you');
      await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
      const folded = await new AxeBuilder({ page })
        .include('app-coach-shell')
        .withTags(AXE_TAGS)
        .analyze();
      expect(
        folded.violations.map((violation) => `${violation.id}: ${violation.nodes.length}`),
      ).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`plate-folded-${width}.png`) });
    });
  }

  test('its number is Today’s: the clients in Needs you, as the greeting counts them', async ({
    page,
  }) => {
    await openShell(page, { width: 1440, height: 900, extra: KARIMS_DAY });
    await expect(page.locator('li.need').first()).toBeVisible();

    const clients = await page
      .locator('li.need')
      .evaluateAll(
        (rows) => new Set(rows.map((row) => row.getAttribute('data-key')!.split(':')[1])).size,
      );
    expect(clients).toBe(7);
    await expect(plate(page).locator('text.p-figure')).toHaveText(String(clients));
    await expect(page.locator('.needs strong')).toHaveText(
      `${clients} clients have something for you`,
    );
    // Its next line is the list's first row.
    await expect(page.locator('li.need').first()).toHaveAttribute('data-kind', 'CheckInToReview');
    await expect(plate(page).locator('.next')).toHaveText('Next: Maya’s check-in');
  });

  test('in the house its next line is a trainee’s payment, which leads Needs you, the trainees counted (D14)', async ({
    page,
  }) => {
    await openShell(page, {
      width: 1440,
      height: 900,
      memberships: [HOUSE_OWNER],
      extra: HOUSE_DAY,
    });
    await expect(page.locator('li.need').first()).toHaveAttribute('data-kind', 'PlanAskMoneySent');

    await expect(plate(page)).toHaveAccessibleName('Today: 9 clients need you');
    await expect(plate(page)).toHaveAccessibleDescription('Next: Lina’s payment');
    await expect(plate(page).locator('.next')).toHaveText('Next: Lina’s payment');
    await expect(plate(page).locator('text.p-figure')).toHaveText('9');
  });

  test('all clear: the tick on the night and nobody waiting, named for it', async ({ page }) => {
    await openShell(page, { width: 1440, height: 900 });

    await expect(plate(page)).toHaveAttribute('data-look', 'clear');
    await expect(plate(page)).toHaveAccessibleName('Today: all clear');
    await expect(plate(page).locator('.title')).toHaveText('All clear');
    await expect(plate(page).locator('.next')).toHaveText('Nobody is waiting on you');
    await expect(plate(page).locator('path.p-tick')).toHaveCount(1);
    await expect(plate(page).locator('text')).toHaveCount(0);
  });

  test('off Today it reads the day itself once, and is bare, with no number, when that read fails', async ({
    page,
  }) => {
    let reads = 0;
    await openShell(page, {
      width: 1440,
      height: 900,
      extra: {
        'GET /api/coach-today': (route) => {
          reads++;
          return json(route, 200, coachTodayView());
        },
      },
    });
    await expect(plate(page)).toHaveAttribute('data-look', 'count');

    // A cold start off Today: nothing handed over, so the plate's store reads the day itself, once.
    reads = 0;
    await page.goto('/checkins/review');
    await expect(plate(page)).toHaveAccessibleName('Today: 7 clients need you');
    expect(reads).toBe(1);

    await page.route('**/api/coach-today', (route) => json(route, 500, { title: 'Down' }));
    await page.goto('/clients');
    await expect(plate(page)).toHaveAttribute('data-look', 'bare');
    await expect(plate(page)).toHaveAccessibleName('Today');
    await expect(plate(page).locator('text')).toHaveCount(0);
    await expect(plate(page).locator('.next')).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath('plate-bare-1440.png') });
  });

  test('Check-ins counts the check-ins waiting for review: a chip open, a dot folded, a tag with its count', async ({
    page,
  }) => {
    await openKept(page, 'open', { width: 1280, height: 800, extra: LEAS_DAY });
    const checkIns = page.locator('.sidebar a.item[data-destination="check-ins"]');
    await expect(checkIns).toHaveAccessibleName('Check-ins 1 check-in to review');
    await expect(checkIns.locator('.count')).toHaveText('1');
    await expect(checkIns.locator('.count')).toHaveCSS('opacity', '1');
    await expect(checkIns.locator('.dot')).toHaveCSS('opacity', '0');

    await foldButton(page).click();
    await expect(checkIns.locator('.dot')).toHaveCSS('opacity', '1');
    await expect(checkIns.locator('.count')).toHaveCSS('opacity', '0');
    const dot = await page.evaluate(() => {
      const row = document.querySelector('.sidebar a.item[data-destination="check-ins"]')!;
      const d = row.querySelector('.dot')!.getBoundingClientRect();
      const drawing = row.querySelector('svg.drawing')!.getBoundingClientRect();
      return { w: d.width, h: d.height, above: drawing.top - d.top, past: d.right - drawing.right };
    });
    expect(dot).toEqual({ w: 10, h: 10, above: 3, past: 4 });
    await checkIns.hover();
    await expect(page.locator('app-coach-shell .tag')).toHaveText(/^\s*Check-ins\s*1\s*$/);

    // The plate's own tag: Today, and its first line.
    await plate(page).hover();
    await expect(page.locator('app-coach-shell .tag')).toHaveText(
      /^\s*Today\s*1 client needs you\s*$/,
    );
    await page.screenshot({ path: test.info().outputPath('plate-tag-1280.png') });
  });

  test('the owner’s Check-ins leaves out a check-in that is a team member’s to review', async ({
    page,
  }) => {
    // Karim's day: Maya's check-in is Lea's to review, so Check-ins counts none for him; the plate counts her.
    await openShell(page, { width: 1440, height: 900, extra: KARIMS_DAY });
    await expect(plate(page).locator('text.p-figure')).toHaveText('7');
    await expect(page.locator('.sidebar a[data-destination="check-ins"] .count')).toHaveCount(0);
  });

  test('with motion the tick draws and turns once when the count reaches zero while watched', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openShell(page, { width: 1440, height: 900, extra: LEAS_DAY });
    await expect(plate(page)).toHaveAttribute('data-look', 'count');
    const moves = await watchPlateMoves(page);

    // Maya's check-in is reviewed: Today reads again on its beat and hands the plate zero.
    await page.route('**/api/coach-today', (route) => json(route, 200, emptyCoachTodayView()));
    await expect(plate(page)).toHaveAttribute('data-look', 'clear', { timeout: 10_000 });
    await expect
      .poll(moves)
      .toEqual([
        expect.stringMatching(/coach-plate-turn/),
        expect.stringMatching(/coach-plate-tick/),
      ]);
    // It turns once: when it has ended, a fold and Today's next read at zero replay nothing.
    await expect
      .poll(() =>
        plate(page)
          .locator('g.turn')
          .evaluate((group) => group.getAnimations().length),
      )
      .toBe(0);
    await foldButton(page).click();
    await page.waitForTimeout(4_500);
    expect(await moves()).toHaveLength(2);
  });

  test('under reduced motion zero arrives still', async ({ page }) => {
    await openShell(page, { width: 1440, height: 900, extra: LEAS_DAY });
    await expect(plate(page)).toHaveAttribute('data-look', 'count');
    const moves = await watchPlateMoves(page);

    await page.route('**/api/coach-today', (route) => json(route, 200, emptyCoachTodayView()));
    await expect(plate(page)).toHaveAttribute('data-look', 'clear', { timeout: 10_000 });
    expect(await moves()).toEqual([]);
    expect(
      await plate(page)
        .locator('g.turn')
        .evaluate((group) => getComputedStyle(group).animationName),
    ).toBe('none');
  });

  test('in right to left it stands at the inline end, the mark beside it on the dock’s edge', async ({
    page,
  }) => {
    await openKept(page, 'open', { width: 1440, height: 900, rtl: true, extra: KARIMS_DAY });
    const at = await plateGeometry(page);
    expect(at.plate.fromStart).toBeCloseTo(8, 0);
    expect(at.disc.fromStart).toBeCloseTo(14, 0);
    // Both lines stand on the plate's side, the next line's words too, though they read left to right.
    const ends = await plate(page).evaluate((link) =>
      Array.from(link.querySelectorAll('.title, .next')).map((line) => {
        const words = document.createRange();
        words.selectNodeContents(line);
        return Math.round(words.getBoundingClientRect().right);
      }),
    );
    expect(ends).toHaveLength(2);
    expect(
      Math.abs(ends[0] - ends[1]),
      `the lines end at ${ends.join(' and ')}`,
    ).toBeLessThanOrEqual(1);
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    expect((await markAndRow(page))!.fromStart).toBeCloseTo(0, 0);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: test.info().outputPath('plate-1440-rtl.png') });
  });

  test('at 200% text its words stay inside the dock, beside the disc', async ({ page }) => {
    await openKept(page, 'open', { width: 1440, height: 900, extra: KARIMS_DAY });
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expect.poll(async () => (await plateGeometry(page)).dock).toBeGreaterThan(232);
    expect(await pastTheEdge(page, 'app-coach-shell .sidebar a.plate')).toEqual([]);
    expect((await plateGeometry(page)).cut).toEqual([]);
    await expect.poll(() => markDistance(page)).toBeLessThanOrEqual(1);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: test.info().outputPath('plate-1440-200.png') });
  });

  test('forced colours keep the disc’s edge, its figure and the current ground', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openShell(page, { width: 1280, height: 800, extra: KARIMS_DAY });
    await expect(plate(page)).toHaveAttribute('data-look', 'count');
    const look = await plate(page).evaluate((link) => ({
      edge: getComputedStyle(link.querySelector('.p-disc')!).stroke,
      disc: getComputedStyle(link.querySelector('.p-disc')!).fill,
      figure: getComputedStyle(link.querySelector('.p-figure')!).fill,
      ground: getComputedStyle(link).backgroundColor,
    }));
    expect(look.edge).not.toBe('none');
    expect(look.figure).not.toBe(look.disc);
    expect(look.ground).not.toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: test.info().outputPath('plate-forced-colours.png') });
  });

  test('baselines: the plate open and folded at 1440 px, counting', async ({ page }) => {
    await openKept(page, 'open', { width: 1440, height: 900, extra: KARIMS_DAY });
    await expect(plate(page)).toHaveAttribute('data-look', 'count');
    await expect(page.locator('li.need').first()).toBeVisible();
    await expect(page).toHaveScreenshot('coach-plate-open-1440-ltr.png');
    await foldButton(page).click();
    await page.mouse.move(700, 600);
    await expect(page).toHaveScreenshot('coach-plate-folded-1440-ltr.png');
  });
});
