import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { contrast } from '../src/app/core/theme/color';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { personFacing } from './axe-target-size';
import {
  expect,
  json,
  mockSession,
  pastTheEdge,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * The client's dock (UI plan R7.1b, §5 M0 "The dock", "The places", "Unread", "How it arrives"; the
 * drawing docs/design/r7-dock.html). It is the real client shell under mocks: no dev lab page.
 */

const CLIENT = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};

type Feature = 'Training' | 'Nutrition' | 'Messaging';

/** The plan's answer for one feature: granted, or left out (its place is then not in the dock). */
const decision = (feature: Feature, left: boolean) => ({
  feature,
  isAllowed: !left,
  reason: left ? 'NoEntitlement' : 'Granted',
  enrollmentId: null,
  accessibleFrom: null,
  accessibleUntilExclusive: null,
});

/** Every feature in the plan, as the server answers. */
const GRANTED = (['Training', 'Nutrition', 'Messaging'] as const).map((feature) =>
  decision(feature, false),
);

/** A client on a page of their own, with the plan's features left out as asked. */
async function openAsClient(
  page: Page,
  address: string,
  options: {
    without?: Feature[];
    unreadMessages?: number;
    membership?: Partial<{ brandColor: string | null; accentColor: string | null }>;
    holdAccess?: Promise<void>;
  } = {},
): Promise<void> {
  // As the server answers: a decision for every feature, so Messaging is known to be open.
  const access = (['Training', 'Nutrition', 'Messaging'] as const).map((feature) =>
    decision(feature, (options.without ?? []).includes(feature)),
  );
  await mockSession(page, {
    memberships: [{ ...CLIENT, ...(options.membership ?? {}) }],
    unreadMessages: options.unreadMessages ?? 0,
    extra: {
      'GET /api/client-access/me': async (route: Route) => {
        await options.holdAccess;
        await json(route, 200, access);
      },
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route: Route) =>
        json(route, 200, { name: 'Hicham Haddad' }),
      'GET /api/messaging/conversations': (route: Route) =>
        json(route, 200, { items: [], nextCursor: null }),
    },
  });
  await page.goto(address);
}

const dock = (page: Page) => page.locator('app-client-tabs nav.client-tabs');
const places = (page: Page) => page.locator('app-client-tabs nav.client-tabs a');

/** What the dock's places look like now, from bounding boxes: what is cut, touches or overflows. */
function measure(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('app-client-tabs nav.client-tabs')!;
    const navBox = nav.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const links = [...nav.querySelectorAll<HTMLElement>('a')];
    const labels = links.map((link) => link.querySelector<HTMLElement>('.label')!);
    const boxes = labels.map((label) => label.getBoundingClientRect());
    const problems: string[] = [];
    labels.forEach((label, index) => {
      // Only the coach's first name may be cut, with an ellipsis (§5 M0, R7.1c).
      if (!label.classList.contains('name') && label.scrollWidth > label.clientWidth + 1) {
        problems.push(`cut: ${label.textContent}`);
      }
      const box = boxes[index];
      for (const other of boxes.slice(index + 1)) {
        const sameRow = Math.abs(other.top - box.top) < 2;
        if (sameRow && other.left < box.right + 2 && box.left < other.right + 2) {
          problems.push(`touching: ${label.textContent}`);
        }
      }
    });
    links.forEach((link) => {
      const box = link.getBoundingClientRect();
      if (box.width < 47.5) problems.push(`narrow: ${link.textContent?.trim()} ${box.width}`);
      if (box.left < navBox.left - 1 || box.right > navBox.right + 1) {
        problems.push(`past the dock: ${link.textContent?.trim()}`);
      }
    });
    if (navBox.left < -1 || navBox.right > width + 1) problems.push('the dock past the screen');
    return problems;
  });
}

const WIDTHS = [320, 360, 390, 1440] as const;
const TEXT = [100, 150, 200] as const;
const SETS: { name: string; without: Feature[]; count: number }[] = [
  { name: 'five places', without: [], count: 5 },
  { name: 'four places', without: ['Nutrition'], count: 4 },
  { name: 'three places', without: ['Nutrition', 'Messaging'], count: 3 },
  { name: 'two places', without: ['Training', 'Nutrition', 'Messaging'], count: 2 },
];

for (const set of SETS) {
  test(`${set.name}: no label cut or touching, no place under 48 px, nothing past the dock, at every width and text size, both directions`, async ({
    page,
  }) => {
    test.slow();
    await openAsClient(page, '/me', { without: set.without });
    await expect(places(page)).toHaveCount(set.count);
    await waitForFonts(page);
    for (const direction of ['ltr', 'rtl'] as const) {
      if (direction === 'rtl') await useRtl(page);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        for (const size of TEXT) {
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = `${size}%`;
          }, size);
          expect.soft(await measure(page), `${direction} ${width} px ${size} %`).toEqual([]);
          expect
            .soft(await pastTheEdge(page, 'app-client-tabs a, app-client-tabs .label:not(.name)'))
            .toEqual([]);
        }
      }
      await page.evaluate(() => (document.documentElement.style.fontSize = ''));
    }
  });
}

test('the dock floats at the window’s foot: 12 px from the sides, 14 px above it, at most 26rem wide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me');
  await expect(places(page)).toHaveCount(5);
  const host = await page.locator('app-client-tabs').boundingBox();
  const ground = await dock(page).boundingBox();
  expect(Math.round(ground!.x)).toBe(12);
  expect(Math.round(390 - ground!.x - ground!.width)).toBe(12);
  expect(Math.round(844 - ground!.y - ground!.height)).toBe(14);
  expect(Math.round(ground!.height)).toBe(66);
  // The host publishes its own height: the dock and the gap under it.
  expect(Math.round(host!.height)).toBe(80);
  const published = await page.evaluate(() =>
    document.documentElement.style.getPropertyValue('--tb-client-tabs-block-size'),
  );
  expect(parseFloat(published)).toBe(80);

  await page.setViewportSize({ width: 1440, height: 900 });
  const wide = await dock(page).boundingBox();
  expect(Math.round(wide!.width)).toBe(416);
  expect(Math.abs(wide!.x * 2 + wide!.width - 1440)).toBeLessThanOrEqual(1);
});

test('a tap in the dock’s see-through margin reaches the page under it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAsClient(page, '/me');
  await expect(places(page)).toHaveCount(5);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  const ground = await dock(page).boundingBox();
  const under = await page.evaluate(
    ({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return { inDock: element?.closest('app-client-tabs') !== null, tag: element?.tagName };
    },
    { x: 5, y: ground!.y + ground!.height / 2 },
  );
  expect(under.inDock).toBe(false);
  const onDock = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('nav.client-tabs') !== null,
    { x: ground!.x + 30, y: ground!.y + ground!.height / 2 },
  );
  expect(onDock).toBe(true);
});

test('the current place is its label, its weight and its bar, and every label keeps its width', async ({
  page,
}) => {
  await openAsClient(page, '/messages');
  const messages = page.locator('app-client-tabs a[href="/messages"]');
  await expect(messages).toHaveAttribute('aria-current', 'page');
  // A place's name is its label alone: the width the label keeps is never read out.
  // The coach's place is named for where it leads and whom (R7.1c).
  await expect(
    page.getByRole('link', { name: 'Messages with Hicham Haddad', exact: true }),
  ).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Today', exact: true })).toHaveCount(1);
  const bar = await messages.evaluate((link) => {
    const after = getComputedStyle(link, '::after');
    return { width: after.width, height: after.height, background: after.backgroundColor };
  });
  expect(bar).toMatchObject({ width: '16px', height: '3px' });
  expect(bar.background).not.toBe('rgba(0, 0, 0, 0)');
  const widths = await places(page).evaluateAll((links) =>
    links.map((link) => link.getBoundingClientRect().width),
  );
  await page.goto('/me');
  await expect(places(page)).toHaveCount(5);
  const after = await places(page).evaluateAll((links) =>
    links.map((link) => link.getBoundingClientRect().width),
  );
  // Nothing shifts when the current place changes.
  after.forEach((width, index) => expect(Math.abs(width - widths[index])).toBeLessThanOrEqual(1));
});

test('holds the places until the plan answers, then draws them in one frame, the ground in the same place', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('tb-gym.launch-shell', 'client'));
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await openAsClient(page, '/me', { holdAccess: held });
  // The page arrives and the session has answered: the places wait for the plan.
  const ground = page.locator('app-client-tabs nav.client-tabs');
  await expect(ground).toBeVisible();
  await expect(places(page)).toHaveCount(0);
  const before = await page.locator('app-client-tabs').boundingBox();

  answer();
  await expect(places(page)).toHaveCount(5);
  const after = await page.locator('app-client-tabs').boundingBox();
  expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(after!.height - before!.height)).toBeLessThanOrEqual(1);
});

test('the launch frame is the dock’s ground, in its place, with nothing in the accent colour', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('tb-gym.launch-shell', 'client'));
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await mockSession(page, {
    memberships: [CLIENT],
    extra: {
      'GET /api/auth/me': async (route: Route) => {
        await held;
        await json(route, 200, SIGNED_IN_USER);
      },
      'GET /api/client-access/me': (route: Route) => json(route, 200, []),
      'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
      'GET /api/client-profile/me/coach': (route: Route) =>
        json(route, 200, { name: 'Hicham Haddad' }),
    },
  });
  await page.goto('/me');
  const frame = page.locator('main + .frame-tabs');
  await expect(frame).toBeVisible();
  const look = await frame.evaluate((element) => {
    const ground = getComputedStyle(element, '::before');
    const night = getComputedStyle(document.documentElement).getPropertyValue('--tb-night').trim();
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue('--tb-accent')
      .trim();
    return { ground: ground.backgroundColor, night, accent, html: element.outerHTML };
  });
  expect(look.ground).not.toBe('rgba(0, 0, 0, 0)');
  // Nothing drawn in it: no place, no mark, so nothing in the accent colour.
  expect(look.html).not.toContain('<a');
  const frameBox = await frame.boundingBox();

  release();
  await expect(places(page)).toHaveCount(5);
  const dockBox = await page.locator('app-client-tabs').boundingBox();
  expect(Math.abs(dockBox!.y - frameBox!.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(dockBox!.height - frameBox!.height)).toBeLessThanOrEqual(1);
});

test('forced colours keep the dock’s edge and the current place’s bar', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openAsClient(page, '/messages', { unreadMessages: 1 });
  await expect(places(page)).toHaveCount(5);
  const look = await page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>('app-client-tabs nav.client-tabs')!;
    const current = nav.querySelector<HTMLElement>('a[aria-current]')!;
    const dot = nav.querySelector<HTMLElement>('.dot')!;
    return {
      edge: getComputedStyle(nav).borderTopWidth,
      bar: getComputedStyle(current, '::after').backgroundColor,
      dot: getComputedStyle(dot).backgroundColor,
    };
  });
  expect(look.edge).toBe('1px');
  expect(look.bar).not.toBe('rgba(0, 0, 0, 0)');
  expect(look.dot).not.toBe('rgba(0, 0, 0, 0)');
  await page.screenshot({ path: test.info().outputPath('dock-forced-colours.png') });
});

test('the dock is not printed', async ({ page }) => {
  await openAsClient(page, '/me');
  await expect(places(page)).toHaveCount(5);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('app-client-tabs')).toBeHidden();
});

test('axe and the target-size check pass on the dock at 390 and 1440 px, with one unread message', async ({
  page,
}) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openAsClient(page, '/messages', { unreadMessages: 1 });
    await expect(page.locator('app-client-tabs .dot')).toBeVisible();
    await waitForFonts(page);
    const result = await new AxeBuilder({ page })
      .include('app-client-tabs')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect((await personFacing(page, result.violations)).map((violation) => violation.id)).toEqual(
      [],
    );
    await expect(
      // The words the old bar's pill had, unchanged: the label, then the count (a space before the comma).
      page.getByRole('link', {
        name: 'Messages with Hicham Haddad, 1 unread message',
        exact: true,
      }),
    ).toHaveCount(1);
    await page.screenshot({ path: test.info().outputPath(`dock-${width}.png`) });
  }
});

/**
 * The dock's pairs (§5 M0, "The dock"), measured, since axe judges no marks: the labels 4.5:1 and
 * the current place's bar, the dot, the drawings' accent parts and the focus ring 3:1 on the ground,
 * for the four looks and two own-colour brands (the worst pair there is, and black with white), in
 * light and dark.
 */
const BRANDS: { name: string; query?: string; brandColor?: string; accentColor?: string }[] = [
  { name: 'forest', query: 'forest' },
  { name: 'navy', query: 'navy' },
  { name: 'charcoal', query: 'charcoal' },
  { name: 'plum', query: 'plum' },
  { name: 'own #425f55 with #f90398', brandColor: '#425f55', accentColor: '#f90398' },
  { name: 'own #000000 with #ffffff', brandColor: '#000000', accentColor: '#ffffff' },
];

for (const brand of BRANDS) {
  for (const mode of ['light', 'dark'] as const) {
    test(`${brand.name} ${mode}: the dock’s labels and marks keep their contrast on its ground`, async ({
      page,
    }) => {
      const query = new URLSearchParams({ mode });
      if (brand.query) query.set('brand', brand.query);
      await openAsClient(page, `/messages?${query}`, {
        unreadMessages: 1,
        membership: brand.brandColor
          ? { brandColor: brand.brandColor, accentColor: brand.accentColor }
          : undefined,
      });
      await expect(page.locator('app-client-tabs .dot')).toBeVisible();
      await page.locator('app-client-tabs a[href="/"]').focus();
      const colours = await page.evaluate(() => {
        const nav = document.querySelector<HTMLElement>('app-client-tabs nav.client-tabs')!;
        const toHex = (value: string) => {
          const canvas = document.createElement('canvas').getContext('2d')!;
          canvas.fillStyle = value;
          return canvas.fillStyle;
        };
        const current = nav.querySelector<HTMLElement>('a[aria-current]')!;
        const other = nav.querySelector<HTMLElement>('a:not([aria-current]) .label')!;
        const focused = nav.querySelector<HTMLElement>('a[href="/"]')!;
        return {
          ground: toHex(getComputedStyle(nav).backgroundColor),
          label: toHex(getComputedStyle(other).color),
          current: toHex(getComputedStyle(current).color),
          bar: toHex(getComputedStyle(current, '::after').backgroundColor),
          dot: toHex(getComputedStyle(nav.querySelector('.dot')!).backgroundColor),
          mark: toHex(getComputedStyle(nav.querySelector('.acc-fill')!).fill),
          ring: toHex(getComputedStyle(focused).outlineColor),
          disc: toHex(getComputedStyle(nav.querySelector('.disc')!).backgroundColor),
          initials: toHex(getComputedStyle(nav.querySelector('.disc')!).color),
        };
      });
      expect(contrast(colours.ground, colours.label)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours.ground, colours.current)).toBeGreaterThanOrEqual(4.5);
      // The coach's initials on their disc (R7.1c).
      expect(contrast(colours.disc, colours.initials)).toBeGreaterThanOrEqual(4.5);
      for (const mark of [colours.bar, colours.dot, colours.mark, colours.ring]) {
        expect(contrast(colours.ground, mark)).toBeGreaterThanOrEqual(3);
      }
    });
  }
}

/** UI plan R7.1c: the coach's place, with a long, an Arabic and a one-word name, on narrow phones. */
for (const name of ['Oluwafunmilayo Adeyemi', 'عبدالرحمن سليمان', 'Karim']) {
  test(`the coach’s place with “${name}”: initials and first name, never widening the place, at 320, 360 and 390 px`, async ({
    page,
  }) => {
    await mockSession(page, {
      memberships: [CLIENT],
      extra: {
        'GET /api/client-access/me': (route: Route) => json(route, 200, GRANTED),
        'GET /api/client-profile/me': (route: Route) => json(route, 200, finishedProfile()),
        'GET /api/client-profile/me/coach': (route: Route) =>
          json(route, 200, { name, foundingCoach: false, lines: [] }),
      },
    });
    await page.goto('/me');
    const place = page.locator('app-client-tabs a[href="/messages"]');
    await expect(place.locator('.disc')).toBeVisible();
    await expect(place).toHaveAttribute('aria-label', `Messages with ${name}`);
    await expect(place.locator('.label.name')).toHaveText(name.split(' ')[0]);
    await expect(place.locator('.label.name')).toHaveAttribute('dir', 'auto');
    await waitForFonts(page);
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect.soft(await measure(page), `${width} px`).toEqual([]);
      const cut = await place.locator('.label.name').evaluate((label) => ({
        overflow: getComputedStyle(label).textOverflow,
        cut: label.scrollWidth > label.clientWidth + 1,
      }));
      // A name the place cannot hold is cut with an ellipsis, never widening the place.
      if (cut.cut) expect(cut.overflow).toBe('ellipsis');
    }
    await page.screenshot({ path: test.info().outputPath('coach-place-390.png') });
  });
}

test('a trainee who trains on their own never asks for a coach: the place is plain Messages', async ({
  page,
}) => {
  let coachReads = 0;
  await mockSession(page, {
    memberships: [CLIENT],
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, GRANTED),
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: true, coachedByTheHouse: false })),
      'GET /api/client-profile/me/coach': (route: Route) => {
        coachReads++;
        return json(route, 200, { name: 'Joelle Haddad', foundingCoach: false, lines: [] });
      },
    },
  });
  await page.goto('/me');
  const place = page.locator('app-client-tabs a[href="/messages"]');
  await expect(place.locator('svg.drawing')).toBeVisible();
  await expect(place.locator('.disc')).toHaveCount(0);
  expect(coachReads).toBe(0);
});
