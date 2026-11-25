import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { contrast } from '../../src/app/core/theme/color';
import { COACH_MEMBERSHIP, expect, json, mockSession, test } from '../support';

/**
 * The coach's sidebar and top bar are a file of their own, outside the first download (UI plan R9.1a):
 * App draws them in a deferred block whose stand-in is their empty frame, and the top bar's frame says
 * so, with Reload, when the file cannot be fetched. Only a build gives the shell a file of its own (the
 * dev server hands deferred parts over with the app), so this project is where the wait and the loss
 * are seen.
 */

/** The built file that holds the shell: the one chunk that defines its component. */
function shellFile(): string {
  const browser = join(__dirname, '..', '..', '.e2e-dist', 'browser');
  const files = readdirSync(browser).filter(
    (name) =>
      /^chunk-.*\.js$/.test(name) &&
      /selectors:\s*\[\["app-coach-shell"\]\]/.test(readFileSync(join(browser, name), 'utf8')),
  );
  expect(files, 'one built file holds the coach shell').toHaveLength(1);
  return files[0];
}

/**
 * A coach of a coaching space, on the exercise library: a page of the shell that reads little. At "/"
 * this server answers the homepage to a request without the sign-in cookie.
 */
async function openAsCoach(
  page: Page,
  width: number,
  options: { session?: Promise<void> } = {},
): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await mockSession(page, {
    memberships: [COACH_MEMBERSHIP],
    extra: {
      'GET /api/exercises': (route) => json(route, 200, { total: 0, items: [], patterns: [] }),
      'GET /api/media': (route) => json(route, 200, { total: 0, skip: 0, take: 100, items: [] }),
    },
  });
  const session = options.session;
  if (session) {
    // Registered last, so asked first: the session answers once the test lets it.
    await page.route('**/api/auth/me', async (route) => {
      await session;
      await route.fallback();
    });
  }
  await page.goto('/training/exercises');
}

const topbarHeight = (page: Page) =>
  page.evaluate(() =>
    parseFloat(document.documentElement.style.getPropertyValue('--tb-topbar-block-size')),
  );

test('stands the sidebar’s and top bar’s empty frame in while the file arrives, publishing the bar’s height', async ({
  page,
}) => {
  const file = shellFile();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/${file}`, async (route) => {
    await held;
    await route.continue();
  });

  await openAsCoach(page, 1440);
  const sidebar = page.locator('.frame-sidebar');
  const bar = page.locator('.frame-topbar');
  await expect(sidebar).toBeVisible();
  await expect(bar).toBeVisible();
  await expect(sidebar).toHaveAttribute('aria-hidden', 'true');
  await expect(bar).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('app-coach-shell')).toHaveCount(0);
  // In the shell's places: the dock's ground 12 px in from the window's inline start, top and foot
  // (UI plan R9.1b), the bar 12 px beside it.
  const sidebarBox = (await sidebar.boundingBox())!;
  const barBox = (await bar.boundingBox())!;
  expect(sidebarBox.x).toBe(12);
  expect(sidebarBox.y).toBe(12);
  expect(sidebarBox.height).toBe(900 - 24);
  expect(barBox.x).toBeCloseTo(sidebarBox.x + sidebarBox.width + 12, 0);
  expect(
    await sidebar.evaluate((frame) => {
      const style = getComputedStyle(frame);
      const night = getComputedStyle(document.documentElement).getPropertyValue('--tb-night');
      const probe = document.createElement('canvas').getContext('2d')!;
      probe.fillStyle = night.trim();
      const want = probe.fillStyle;
      probe.fillStyle = style.backgroundColor;
      return { radius: style.borderTopLeftRadius, night: probe.fillStyle === want };
    }),
  ).toEqual({ radius: '24px', night: true });
  expect(barBox.height).toBeGreaterThanOrEqual(64);
  // A sticky part of a page (the chat thread's header) reads the bar's height from the frame already.
  await expect.poll(() => topbarHeight(page)).toBeCloseTo(barBox.height, 0);

  release();
  await expect(page.locator('app-coach-shell .sidebar')).toBeVisible();
  await expect(page.locator('.frame-sidebar, .frame-topbar')).toHaveCount(0);
  // The dock arrives where its ground stood.
  const dockBox = (await page.locator('app-coach-shell .sidebar').boundingBox())!;
  expect(dockBox).toEqual(sidebarBox);
  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.locator('app-coach-shell .topbar')).toBeVisible();
  // The shell's bar arrives where its frame stood, as tall, and publishes its height.
  const shellBar = (await page.locator('app-coach-shell .topbar').boundingBox())!;
  expect(shellBar.x).toBeCloseTo(barBox.x, 0);
  expect(shellBar.width).toBeCloseTo(barBox.width, 0);
  expect(shellBar.height).toBeCloseTo(barBox.height, 0);
  await expect.poll(() => topbarHeight(page)).toBeCloseTo(shellBar.height, 0);
});

test('asks for the shell’s file as the app starts when this device last drew the coach shell', async ({
  page,
}) => {
  const file = shellFile();
  await page.addInitScript(() => localStorage.setItem('tb-gym.launch-shell', 'coach'));
  let answer!: () => void;
  const session = new Promise<void>((resolve) => (answer = resolve));
  const fetched = page.waitForRequest(`**/${file}`);

  await openAsCoach(page, 1440, { session });
  // Asked beside the session's request, before the session has answered: the launch frame stands.
  await fetched;
  await expect(page.locator('.frame-sidebar')).toBeVisible();
  await expect(page.locator('app-coach-shell')).toHaveCount(0);

  answer();
  await expect(page.locator('app-coach-shell .sidebar')).toBeVisible();
  await expect(page.locator('.frame-sidebar, .frame-topbar')).toHaveCount(0);
});

// UI plan R9.1c: the frame stands at the width the dock arrives at, folded where this device keeps it
// folded or, with nothing kept, below 1280 px, so the page does not move when the file lands.
for (const { kept, width, folded } of [
  { kept: 'folded', width: 1440, folded: true },
  { kept: null, width: 1279, folded: true },
  { kept: null, width: 1280, folded: false },
  { kept: 'open', width: 1100, folded: false },
] as const) {
  test(`with ${kept ?? 'nothing'} kept at ${width} px the frame stands at the dock’s ${folded ? 'folded' : 'open'} width, and the dock arrives on it`, async ({
    page,
  }) => {
    const file = shellFile();
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**/${file}`, async (route) => {
      await held;
      await route.continue();
    });
    if (kept !== null) {
      await page.addInitScript((value) => localStorage.setItem('tb-gym.coach-dock', value), kept);
    }

    await openAsCoach(page, width);
    const frame = page.locator('.frame-sidebar');
    await expect(frame).toBeVisible();
    const frameBox = (await frame.boundingBox())!;
    expect(frameBox.width).toBe(folded ? 72 : 232);
    const bar = (await page.locator('.frame-topbar').boundingBox())!;
    expect(bar.x).toBeCloseTo(frameBox.x + frameBox.width + 12, 0);

    release();
    await expect(page.locator('app-coach-shell .sidebar')).toBeVisible();
    await expect(page.locator('.frame-sidebar')).toHaveCount(0);
    expect((await page.locator('app-coach-shell .sidebar').boundingBox())!).toEqual(frameBox);
    const shellBar = (await page.locator('app-coach-shell .topbar').boundingBox())!;
    expect(shellBar.x).toBeCloseTo(bar.x, 0);
  });
}

test.describe('when the shell’s file cannot be fetched', () => {
  // The browser's own line for the file it could not load.
  test.use({ allowedConsoleErrors: { patterns: [/Failed to load resource/] } });

  for (const { width, mode } of [
    { width: 1440, mode: 'light' },
    { width: 1440, mode: 'dark' },
    { width: 1024, mode: 'light' },
  ] as const) {
    test(`at ${width} px in ${mode} mode it says the menu could not be loaded, and Reload brings the shell`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      const file = shellFile();
      await page.route(`**/${file}`, (route) => route.abort('failed'));

      await openAsCoach(page, width);
      const bar = page.locator('.frame-topbar.frame-topbar-failed');
      await expect(bar).toBeVisible();
      await expect(bar).not.toHaveAttribute('aria-hidden');
      await expect(bar.getByRole('alert')).toHaveText('The menu couldn’t be loaded.');
      const reload = bar.getByRole('button', { name: 'Reload' });
      await expect(reload).toBeVisible();
      await expect(page.locator('app-coach-shell')).toHaveCount(0);
      // The sidebar's frame stays where the sidebar is drawn, empty and hidden.
      await expect(page.locator('.frame-sidebar')).toBeVisible({ visible: width >= 1024 });
      // One row, the bar's own height: the line and Reload side by side.
      const box = (await bar.boundingBox())!;
      expect(box.height).toBeLessThan(70);
      const lineBox = (await bar.getByRole('alert').boundingBox())!;
      const reloadBox = (await reload.boundingBox())!;
      expect(reloadBox.x).toBeGreaterThan(lineBox.x + lineBox.width);
      await expect.poll(() => topbarHeight(page)).toBeCloseTo(box.height, 0);
      // The page under it is drawn and reachable.
      await expect(page.locator('main#main-content')).toBeVisible();

      // Its words and Reload read on the bar's ground; axe passes on it.
      const colours = await bar.evaluate((element) => {
        const toHex = (value: string) => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          canvas.fillStyle = value;
          return canvas.fillStyle;
        };
        return {
          ground: toHex(getComputedStyle(element).backgroundColor),
          line: toHex(getComputedStyle(element.querySelector('p')!).color),
          reload: toHex(getComputedStyle(element.querySelector('button')!).color),
        };
      });
      expect(contrast(colours.ground, colours.line)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours.ground, colours.reload)).toBeGreaterThanOrEqual(4.5);
      const scan = await new AxeBuilder({ page })
        .include('.frame-topbar-failed')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(scan.violations.map((violation) => violation.id)).toEqual([]);

      await page.unroute(`**/${file}`);
      await reload.click();
      await expect(page.locator('app-coach-shell .topbar')).toBeVisible();
      await expect(page.locator('.frame-sidebar, .frame-topbar')).toHaveCount(0);
    });
  }

  // A phone draws neither the sidebar nor the top bar (UI plan R9.3b): its menu is the dock's file, which
  // says so in its own place when it is lost (coach-dock-file.e2e.ts). A lost shell file draws nothing.
  for (const mode of ['light', 'dark'] as const) {
    test(`at 390 px in ${mode} mode a lost shell file draws no bar's frame, and the dock still holds the menu and the account`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      const file = shellFile();
      await page.route(`**/${file}`, (route) => route.abort('failed'));

      await openAsCoach(page, 390);
      await expect(page.locator('.frame-topbar-failed')).toBeAttached();
      await expect(page.locator('.frame-topbar-failed')).toBeHidden();
      await expect(page.locator('.frame-sidebar')).toBeHidden();
      await expect(page.locator('app-coach-shell')).toHaveCount(0);
      // No bar's height is published for a bar that is not drawn: none, or zero.
      expect(['', '0px']).toContain(
        await page.evaluate(() =>
          document.documentElement.style.getPropertyValue('--tb-topbar-block-size'),
        ),
      );
      await expect(page.locator('main#main-content')).toBeVisible();
      // The dock, a file of its own, arrives and holds the account.
      await expect(page.locator('app-coach-dock nav.coach-dock')).toBeVisible();
      await page.locator('app-coach-dock button.more').click();
      await page.locator('#coach-more [aria-controls="coach-more-account"]').click();
      await expect(
        page.locator('#coach-more-account').getByRole('button', { name: 'Sign out' }),
      ).toBeVisible();
    });
  }
});
