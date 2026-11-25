import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { contrast } from '../../src/app/core/theme/color';
import { COACH_MEMBERSHIP, expect, json, mockSession, test } from '../support';

/**
 * The coach's phone dock is a file of its own, outside the first download (UI plan R9.3a): App draws it
 * after the page in a deferred block whose stand-in is the client dock's empty frame (the same ground and
 * plate), and that frame says so, with Reload, when the file cannot be fetched. Only a build gives the
 * dock a file of its own, so this project is where the wait and the loss are seen.
 */

/** The built file that holds the dock: the one chunk that defines its component. */
function dockFile(): string {
  const browser = join(__dirname, '..', '..', '.e2e-dist', 'browser');
  const files = readdirSync(browser).filter(
    (name) =>
      /^chunk-.*\.js$/.test(name) &&
      /selectors:\s*\[\[["`]app-coach-dock["`]\]\]/.test(readFileSync(join(browser, name), 'utf8')),
  );
  expect(files, 'one built file holds the coach’s phone dock').toHaveLength(1);
  return files[0];
}

/** A coach of a coaching space, on the exercise library, at a phone's width. */
async function openAsCoach(page: Page, options: { session?: Promise<void> } = {}): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSession(page, {
    memberships: [COACH_MEMBERSHIP],
    extra: {
      'GET /api/exercises': (route) => json(route, 200, { total: 0, items: [], patterns: [] }),
      'GET /api/media': (route) => json(route, 200, { total: 0, skip: 0, take: 100, items: [] }),
    },
  });
  const session = options.session;
  if (session) {
    await page.route('**/api/auth/me', async (route) => {
      await session;
      await route.fallback();
    });
  }
  await page.goto('/training/exercises');
}

const published = (page: Page) =>
  page.evaluate(() =>
    parseFloat(document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size')),
  );

test('stands the dock’s empty frame in after the page while the file arrives, and the dock arrives on it', async ({
  page,
}) => {
  const file = dockFile();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/${file}`, async (route) => {
    await held;
    await route.continue();
  });

  await openAsCoach(page);
  const frame = page.locator('main + .frame-tabs.frame-coach-dock');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('app-coach-dock')).toHaveCount(0);
  // The shell has arrived and draws nothing on a phone (R9.3b): no top bar, and no Menu button.
  await expect(page.locator('app-coach-shell')).toBeAttached();
  await expect(page.locator('app-coach-shell .topbar')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveCount(0);
  // The ground 12 px in and 14 px above the foot, and the plate's rise published already.
  const ground = await frame.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element, '::before');
    return {
      host: box.height,
      top: box.top,
      groundHeight: parseFloat(style.minBlockSize),
    };
  });
  expect(Math.round(ground.host)).toBe(111);
  await expect.poll(() => published(page)).toBeCloseTo(ground.host, 0);

  release();
  await expect(page.locator('app-coach-dock nav.coach-dock')).toBeVisible();
  await expect(page.locator('.frame-coach-dock')).toHaveCount(0);
  // The dock arrives where its frame stood: the same height, so nothing on the page moves.
  const dockBox = (await page.locator('app-coach-dock').boundingBox())!;
  expect(Math.round(dockBox.y)).toBe(Math.round(ground.top));
  expect(Math.round(dockBox.height)).toBe(111);
  const row = (await page.locator('app-coach-dock .places').boundingBox())!;
  expect(Math.round(row.x)).toBe(12);
  expect(Math.round(844 - row.y - row.height)).toBe(14);
  await expect.poll(() => published(page)).toBeCloseTo(111, 0);
});

test('asks for the dock’s file as the app starts when this device last drew the coach shell', async ({
  page,
}) => {
  const file = dockFile();
  await page.addInitScript(() => localStorage.setItem('tb-gym.launch-shell', 'coach'));
  let answer!: () => void;
  const session = new Promise<void>((resolve) => (answer = resolve));
  const fetched = page.waitForRequest(`**/${file}`);

  await openAsCoach(page, { session });
  await fetched;
  // Before the session has answered, the launch frame stands at the dock's place.
  await expect(page.locator('main + .frame-coach-dock')).toBeVisible();
  await expect(page.locator('app-coach-dock')).toHaveCount(0);

  answer();
  await expect(page.locator('app-coach-dock nav.coach-dock')).toBeVisible();
  await expect(page.locator('.frame-coach-dock')).toHaveCount(0);
});

test.describe('when the dock’s file cannot be fetched', () => {
  test.use({ allowedConsoleErrors: { patterns: [/Failed to load resource/] } });

  for (const mode of ['light', 'dark'] as const) {
    test(`in ${mode} mode it says the menu could not be loaded at the dock’s place, and Reload brings the dock`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: mode });
      const file = dockFile();
      await page.route(`**/${file}`, (route) => route.abort('failed'));

      await openAsCoach(page);
      const frame = page.locator('main + .frame-tabs.frame-tabs-failed.frame-coach-dock');
      await expect(frame).toBeVisible();
      await expect(frame).not.toHaveAttribute('aria-hidden');
      await expect(frame.getByRole('alert')).toHaveText('The menu couldn’t be loaded.');
      const reload = frame.getByRole('button', { name: 'Reload' });
      await expect(reload).toBeVisible();
      await expect(page.locator('app-coach-dock')).toHaveCount(0);
      // The shell has arrived, drawing no top bar on a phone (R9.3b), and the page under the frame is drawn.
      await expect(page.locator('app-coach-shell')).toBeAttached();
      await expect(page.locator('app-coach-shell .topbar')).toBeHidden();
      await expect(page.locator('main#main-content')).toBeVisible();
      const box = (await frame.boundingBox())!;
      await expect.poll(() => published(page)).toBeCloseTo(box.height, 0);

      const colours = await frame.evaluate((element) => {
        const toHex = (value: string) => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          canvas.fillStyle = value;
          return canvas.fillStyle;
        };
        const row = element.querySelector('.frame-tabs-row')!;
        return {
          ground: toHex(getComputedStyle(row).backgroundColor),
          line: toHex(getComputedStyle(row.querySelector('p')!).color),
          reload: toHex(getComputedStyle(row.querySelector('button')!).color),
        };
      });
      expect(contrast(colours.ground, colours.line)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours.ground, colours.reload)).toBeGreaterThanOrEqual(4.5);
      const scan = await new AxeBuilder({ page })
        .include('.frame-coach-dock')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(scan.violations.map((violation) => violation.id)).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`dock-file-lost-${mode}.png`) });

      await page.unroute(`**/${file}`);
      await reload.click();
      await expect(page.locator('app-coach-dock nav.coach-dock')).toBeVisible();
      await expect(page.locator('.frame-coach-dock')).toHaveCount(0);
    });
  }
});
