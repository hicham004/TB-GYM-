import AxeBuilder from '@axe-core/playwright';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { contrast } from '../../src/app/core/theme/color';
import { finishedProfile } from '../../src/testing/intake-fixtures';
import { expect, json, mockSession, test } from '../support';

/**
 * The client's tabs are a file of their own, outside the first download (UI plan R7.1a): App draws
 * them in a deferred block whose stand-in is their empty frame, and the frame says so, with Reload,
 * when the file cannot be fetched. Only a build gives the tabs a file of their own (the dev server
 * hands deferred parts over with the app), so this project is where the wait and the loss are seen.
 */

/**
 * The built file that holds the tabs: the one chunk that defines their component. Others name the
 * element (App draws it) or the label (the dev build's hero lab draws a bar of its own).
 */
function tabsFile(): string {
  const browser = join(__dirname, '..', '..', '.e2e-dist', 'browser');
  const files = readdirSync(browser).filter(
    (name) =>
      /^chunk-.*\.js$/.test(name) &&
      /selectors:\s*\[\["app-client-tabs"\]\]/.test(readFileSync(join(browser, name), 'utf8')),
  );
  expect(files, 'one built file holds the client tabs').toHaveLength(1);
  return files[0];
}

/** A client of a coaching space, on Me: the page reads its plan, its profile and its coach. */
async function openMeAsClient(page: Page): Promise<void> {
  await mockSession(page, {
    memberships: [
      {
        tenantId: '00000000-0000-4000-8000-000000000003',
        tenantName: 'Atlas Performance',
        tenantSlug: 'atlas-performance',
        role: 'Client',
      },
    ],
    extra: {
      'GET /api/client-access/me': (route) => json(route, 200, []),
      'GET /api/client-profile/me': (route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route) => json(route, 200, { name: 'Hicham Haddad' }),
    },
  });
  // At "/" this server answers the homepage to a request without the sign-in cookie; Me is the shell.
  await page.goto('/me');
}

test('stands the tabs’ empty frame in while their file arrives, publishing its height', async ({
  page,
}) => {
  const file = tabsFile();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/${file}`, async (route) => {
    await held;
    await route.continue();
  });

  await openMeAsClient(page);
  const frame = page.locator('main + .frame-tabs');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('app-client-tabs')).toHaveCount(0);
  // The chat's composer and the check-in's pinned actions read the height from the frame already.
  const published = await page.evaluate(() =>
    document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size'),
  );
  expect(parseFloat(published)).toBeGreaterThan(50);

  release();
  await expect(page.locator('main + app-client-tabs')).toBeVisible();
  await expect(page.locator('.frame-tabs')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Client navigation' })).toBeVisible();
});

test.describe('when the tabs’ file cannot be fetched', () => {
  // The browser's own line for the file it could not load.
  test.use({ allowedConsoleErrors: { patterns: [/Failed to load resource/] } });

  test('says the menu could not be loaded, and Reload brings the tabs', async ({ page }) => {
    const file = tabsFile();
    await page.route(`**/${file}`, (route) => route.abort('failed'));

    await openMeAsClient(page);
    const frame = page.locator('main + .frame-tabs.frame-tabs-failed');
    await expect(frame).toBeVisible();
    await expect(frame.getByRole('alert')).toHaveText('The menu couldn’t be loaded.');
    const reload = frame.getByRole('button', { name: 'Reload' });
    await expect(reload).toBeVisible();
    await expect(page.locator('app-client-tabs')).toHaveCount(0);
    // One row, in the dock's own box (UI plan R7.1b: the host and its 66 px ground).
    const box = await frame.boundingBox();
    expect(box?.height ?? 0).toBeLessThanOrEqual(81);
    // Its words and Reload read in the dock's light tone on its night ground; axe passes on it.
    const colours = await frame.evaluate((element) => {
      const toHex = (value: string) => {
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.fillStyle = value;
        return canvas.fillStyle;
      };
      const row = element.querySelector<HTMLElement>('.frame-tabs-row')!;
      return {
        ground: toHex(getComputedStyle(row).backgroundColor),
        line: toHex(getComputedStyle(row.querySelector('p')!).color),
        reload: toHex(getComputedStyle(row.querySelector('button')!).color),
      };
    });
    expect(contrast(colours.ground, colours.line)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colours.ground, colours.reload)).toBeGreaterThanOrEqual(4.5);
    // The frame stands on the dock's ground as the dock does (trainee fix plan CX09): the page's tone across
    // the window, and a tap beside the row finds the frame, never the page.
    const ground = await frame.evaluate((element) => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = 'var(--tb-bg)';
      document.body.append(probe);
      const tone = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const { y, height } = element.getBoundingClientRect();
      const found = document.elementFromPoint(4, y + height / 2);
      return {
        own: getComputedStyle(element).backgroundColor,
        tone,
        found: found?.closest('.frame-tabs') !== null,
      };
    });
    expect(ground.own).toBe(ground.tone);
    expect(ground.found).toBe(true);
    const scan = await new AxeBuilder({ page })
      .include('.frame-tabs-failed')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(scan.violations.map((violation) => violation.id)).toEqual([]);

    await page.unroute(`**/${file}`);
    await reload.click();
    await expect(page.locator('main + app-client-tabs')).toBeVisible();
    await expect(page.locator('.frame-tabs')).toHaveCount(0);
  });
});
