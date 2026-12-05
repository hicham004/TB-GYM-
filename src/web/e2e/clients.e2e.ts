import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import type { ClientOverviewView } from '../src/app/core/api/generated';
import {
  clientListView,
  houseListView,
  overviewRow,
  traineeListView,
  traineeWeekListView,
  waitingClient,
} from '../src/testing/client-list-fixtures';
import { attentionItem, COACH_NOW, OWNER_ID } from '../src/testing/coach-today-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  OWNER_MEMBERSHIP,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * Clients (R3.3a) in a real browser: Karim, owner of Atlas Performance, on Thu 1 Oct 2026 at 15:00
 * in Beirut, with the twelve clients of the shared fixture. Lea Khoury coaches Maya, so Karim reads
 * her row without its private side (N9d1a). The page clock is pinned so "18 hours ago" stays true.
 */
const owner = { ...SIGNED_IN_USER, id: OWNER_ID, displayName: 'Karim Haddad' };

const WORKSPACE = {
  id: OWNER_MEMBERSHIP.tenantId,
  name: 'Atlas Performance',
  slug: 'atlas-performance',
  timeZoneId: 'Asia/Beirut',
  defaultCulture: 'en-LB',
  defaultCurrencyCode: 'USD',
  weekStartsOn: 'Monday',
  currentDate: COACH_NOW.slice(0, 10),
  version: 1,
  brandColor: null,
  accentColor: null,
  logoAssetId: null,
};

/** TB Gym's own coaching space, run by its owner: its trainees ask for plans there (CX02b, D14). */
const HOUSE_OWNER = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Owner',
  isHouse: true,
};

const FORMER = [
  {
    id: 'c-omar',
    firstName: 'Omar',
    lastName: 'Nasr',
    email: 'omar@mail.example',
    releasedAtUtc: '2026-09-20T10:00:00Z',
    reason: 'Moved to Dubai for work.',
    departureKind: 'LeftByClient',
  },
];

async function openClients(
  page: Page,
  width: number,
  height: number,
  options: { url?: string; view?: ClientOverviewView; membership?: typeof OWNER_MEMBERSHIP } = {},
) {
  await page.clock.setFixedTime(new Date(COACH_NOW));
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [options.membership ?? OWNER_MEMBERSHIP],
    user: owner,
    extra: {
      'GET /api/clients/overview': (route: Route) =>
        json(route, 200, options.view ?? clientListView()),
      'GET /api/clients/former': (route: Route) => json(route, 200, FORMER),
      // The former list reads each day on the workspace's calendar (audit WEB-17).
      'GET /api/workspace': (route: Route) => json(route, 200, WORKSPACE),
    },
  });
  await page.goto(options.url ?? '/clients');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await waitForFonts(page);
}

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    result.violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

function clientRow(page: Page, name: string) {
  return page.locator('li.client-row').filter({ has: page.getByRole('link', { name }) });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Clients at ${width}px shows how everyone is doing`, async ({ page }) => {
    await openClients(page, width, height);

    await expect(page).toHaveTitle('Clients | TB Gym');
    await expect(page.locator('.lede')).toHaveText(
      '12 clients · 6 need attention · 2 plans end soon',
    );
    await expect(page.locator('li.client-row')).toHaveCount(12);
    const hiba = clientRow(page, 'Hiba Nasser');
    await expect(hiba).toContainText('Age 37');
    await expect(hiba).toContainText('Bench 120 kg.');
    await expect(hiba).toContainText('Trained Upper B · 18 hours ago');
    const maya = clientRow(page, 'Maya Fakhoury');
    // Critique B4a: the reason as a link of its own, beside the plan's own status. The check-in is
    // Lea's to review, so it opens Maya's page, the business side the owner reads (N9d1a).
    await expect(
      maya.getByRole('link', { name: 'Maya Fakhoury: 1 check-in to review' }),
    ).toHaveAttribute('href', '/clients/c-maya');
    await expect(maya).toContainText('On track');
    await expect(maya).toContainText('Sent 18 hours ago');
    await expect(maya).toContainText('3 of 4');
    await expect(maya).toContainText('Coached by Lea Khoury');
    // Her age, goals and last activity are Lea's to see: the row says nothing of them.
    await expect(maya.locator('.goal')).toHaveCount(0);
    await expect(maya.locator('.activity')).toHaveCount(0);
    // Critique B4c: the plan's name as it was booked leads its column, or its card's Plan line.
    await expect(maya.locator('.plan-line').first()).toHaveText('Online coaching');
    await expect(clientRow(page, 'Rita Daher').locator('.plan-name')).toHaveText('Postnatal reset');
    await expect(clientRow(page, 'Rita Daher').locator('.plan-end')).toHaveText('Ends tomorrow');
    // The column names show only where there are columns.
    await expect(page.locator('.list-head')).toBeVisible({ visible: width >= 1440 });
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r33a-clients-${width}.png`, fullPage: true });
  });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Clients at ${width}px says what is left on a pack, warm as it runs out`, async ({
    page,
  }) => {
    const view = clientListView();
    const withPacks: ClientOverviewView = {
      ...view,
      clients: view.clients.map((row) =>
        row.client.firstName === 'Maya'
          ? { ...row, sessionsLeft: 2, attention: [...row.attention, 'SessionsRunningOut'] }
          : row.client.firstName === 'Sara'
            ? { ...row, sessionsLeft: 7 }
            : row,
      ),
    };
    await openClients(page, width, height, { view: withPacks });

    const chip = (name: string) => clientRow(page, name).locator('app-status-pill').last();
    await expect(chip('Maya Fakhoury')).toHaveText('2 sessions left');
    await expect(chip('Maya Fakhoury')).toHaveClass(/warm/);
    await expect(chip('Sara Mansour')).toHaveText('7 sessions left');
    await expect(chip('Sara Mansour')).not.toHaveClass(/warm/);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/b10c-clients-${width}.png`, fullPage: true });
  });
}

test('a tap anywhere on a row opens that client', async ({ page }) => {
  await openClients(page, 390, 844);

  // The name's link covers its row: what sits under the plan line is still that link.
  const plan = clientRow(page, 'Maya Fakhoury').locator('.plan');
  await plan.scrollIntoViewIfNeeded();
  const box = await plan.boundingBox();
  expect(box).not.toBeNull();
  const href = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.getAttribute('href') ?? null,
    { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 },
  );
  expect(href).toBe('/clients/c-maya');
});

test('chips and search narrow the list, and the chip stays in the address', async ({ page }) => {
  await openClients(page, 1440, 900);

  await page.getByText('Needs attention', { exact: true }).first().click();
  await expect(page).toHaveURL(/\/clients\?show=attention$/);
  await expect(page.locator('li.client-row')).toHaveCount(6);

  await page.getByRole('searchbox', { name: 'Search clients' }).fill('glutes');
  await expect(page.locator('li.client-row')).toHaveCount(1);
  await expect(page.getByRole('status')).toHaveText('Showing 1 of 12 clients');

  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('li.client-row')).toHaveCount(6);
  await expect(page.getByRole('searchbox', { name: 'Search clients' })).toHaveValue('');

  // The chips are one group: arrow keys move between them.
  await page.getByRole('radio', { name: /Needs attention/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: /Ending soon/ })).toBeChecked();
  await expect(page.locator('li.client-row')).toHaveCount(2);
});

/**
 * Notes plan N9d1b: Dana's coach left the team, so she waits for a coach. The owner reads it on her row and
 * lists the clients waiting alone from the Coach filter.
 */
function withWaiting(): ClientOverviewView {
  const view = clientListView();
  const dana = waitingClient('c-dana', 'Dana', 'Saab');
  return {
    ...view,
    clients: [
      ...view.clients,
      overviewRow(dana, {
        status: 'NeedsAttention',
        attention: ['RenewalRequested'],
        attentionItems: [
          attentionItem('RenewalRequested', dana, {
            since: '2026-09-30T07:00:00Z',
            subjectId: 'e-dana',
          }),
        ],
      }),
    ],
  };
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Clients at ${width}px says who waits for a coach and lists them alone`, async ({
    page,
  }) => {
    await openClients(page, width, height, { view: withWaiting() });

    const dana = clientRow(page, 'Dana Saab');
    await expect(dana.locator('.coach')).toHaveText('Waiting for a coach');
    await expect(dana.locator('.activity')).toHaveCount(0);
    await expect(dana.getByRole('link', { name: 'Dana Saab: Asked to renew' })).toHaveAttribute(
      'href',
      '/clients/c-dana/service?renew=e-dana',
    );

    await page.getByRole('button', { name: 'Coach', exact: true }).click();
    await expect(page.locator('.item-title')).toHaveText([
      'Every coach',
      'You',
      'Lea Khoury',
      'Waiting for a coach',
    ]);
    await page.getByRole('button', { name: 'Waiting for a coach' }).click();
    await expect(page).toHaveURL(/\/clients\?coach=waiting$/);
    await expect(page.locator('li.client-row')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Waiting for a coach' })).toBeVisible();
    await expect(page.locator('.lede')).toHaveText('1 client · 1 needs attention');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/n9d2-clients-waiting-${width}.png`,
      fullPage: true,
    });
  });
}

test('Clients opens on the clients waiting for a coach from its address', async ({ page }) => {
  await openClients(page, 1440, 900, { url: '/clients?coach=waiting', view: withWaiting() });

  await expect(page.locator('li.client-row')).toHaveCount(1);
  await expect(clientRow(page, 'Dana Saab')).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expectNoHorizontalOverflow(page);
});

test('Clients follows dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openClients(page, 1440, 900);

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await axe(page);
  await page.screenshot({ path: 'test-results/r33a-clients-dark-1440.png', fullPage: true });
});

test('Clients reads right to left', async ({ page }) => {
  await openClients(page, 1440, 900);
  await useRtl(page);

  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r33a-clients-rtl-1440.png', fullPage: true });
});

/** The help's glyph and the lines of its words, as drawn. */
async function helpLayout(page: Page) {
  return page.getByRole('button', { name: 'How these statuses work' }).evaluate((button) => {
    const glyph = button.querySelector('app-icon')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(button.querySelector('span')!);
    const lines = Array.from(range.getClientRects());
    return {
      glyph: { left: glyph.left, right: glyph.right },
      first: { left: lines[0].left, right: lines[0].right },
      lines: new Set(lines.map((line) => Math.round(line.top))).size,
    };
  });
}

test('How these statuses work reads as a link, its ⓘ first either way (notes plan N5)', async ({
  page,
}) => {
  await openClients(page, 1440, 900);
  const help = page.getByRole('button', { name: 'How these statuses work' });
  const ink = await help.evaluate((button) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--tb-accent-ink)';
    button.parentElement!.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });

  await expect(help).toHaveCSS('text-decoration-line', 'underline');
  await expect(help).toHaveCSS('color', ink);
  await expect(help).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(help.locator('app-icon')).toHaveAttribute('aria-hidden', 'true');
  const ltr = await helpLayout(page);
  expect(ltr.glyph.right).toBeLessThanOrEqual(ltr.first.left);

  await useRtl(page);
  const rtl = await helpLayout(page);
  expect(rtl.glyph.left).toBeGreaterThanOrEqual(rtl.first.right);
});

test('at 200% text on a phone the help’s words wrap beside its ⓘ (notes plan N5)', async ({
  page,
}) => {
  await openClients(page, 390, 844);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  // The words take two lines and the first starts by the glyph (the kit's 8 px gap), not centred
  // away from it.
  const ltr = await helpLayout(page);
  expect(ltr.lines).toBeGreaterThan(1);
  expect(ltr.first.left - ltr.glyph.right).toBeLessThanOrEqual(12);

  await useRtl(page);
  const rtl = await helpLayout(page);
  expect(rtl.lines).toBeGreaterThan(1);
  expect(rtl.glyph.left - rtl.first.right).toBeLessThanOrEqual(12);
  await expectNoHorizontalOverflow(page);
});

test('a plan’s name reads in its own writing direction, whichever way the page reads', async ({
  page,
}) => {
  const view = clientListView();
  view.clients = view.clients.map((client) =>
    client.client.firstName === 'Rita' && client.plan
      ? { ...client, plan: { ...client.plan, name: 'إعادة تأهيل بعد الولادة' } }
      : client,
  );
  await openClients(page, 1440, 900, { view });

  // The name's own direction, and which edge of its line it starts from: the cell's start edge.
  const reading = (name: string) =>
    clientRow(page, name)
      .locator('.plan-name > bdi')
      .evaluate((text) => {
        const line = text.parentElement!.getBoundingClientRect();
        const box = text.getBoundingClientRect();
        const edge =
          Math.abs(box.left - line.left) < 1
            ? 'left'
            : Math.abs(box.right - line.right) < 1
              ? 'right'
              : 'neither';
        return [getComputedStyle(text).direction, edge];
      });
  expect(await reading('Rita Daher')).toEqual(['rtl', 'left']);
  expect(await reading('Maya Fakhoury')).toEqual(['ltr', 'left']);
  await useRtl(page);
  expect(await reading('Rita Daher')).toEqual(['rtl', 'right']);
  expect(await reading('Maya Fakhoury')).toEqual(['ltr', 'right']);
  await expectNoHorizontalOverflow(page);
});

for (const width of [390, 1440]) {
  test(`Clients reflows at 200% text at ${width}px`, async ({ page }) => {
    await openClients(page, width, 900);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    // Exact: since B4a her reason tag is a link too, "Maya Fakhoury: 1 check-in to review".
    await expect(page.getByRole('link', { name: 'Maya Fakhoury', exact: true })).toBeVisible();
  });
}

test('a coach with no clients is invited to add the first one', async ({ page }) => {
  await openClients(page, 390, 844, { view: clientListView({ clients: [] }) });

  await expect(page.getByText('No clients yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Invite your first client' })).toHaveAttribute(
    'href',
    '/invitations',
  );
  await expect(page.locator('.chips')).toHaveCount(0);
  await axe(page);
});

test('the owner sees former clients in the same layout', async ({ page }) => {
  await openClients(page, 1440, 900, { url: '/clients/former' });

  await expect(page).toHaveTitle('Former clients | TB Gym');
  await expect(page.getByRole('link', { name: 'Former clients' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const omar = clientRow(page, 'Omar Nasr');
  await expect(omar).toContainText('Left by client · Sun 20 Sep 2026');
  await expect(omar).toContainText('Moved to Dubai for work.');
  await axe(page);
  await page.screenshot({ path: 'test-results/r33a-former-clients-1440.png', fullPage: true });
});

// ---------- TB Gym's own space: the trainees' asks for a plan (CX02b, D14) ----------

/** The chip's label as drawn: its name, then its count. */
function asksChip(page: Page) {
  return page.locator('.chips .chip').filter({ hasText: 'Asks for a plan' });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Clients in TB Gym’s own space at ${width}px counts the asks for a plan and lists them alone`, async ({
    page,
  }) => {
    await openClients(page, width, height, { membership: HOUSE_OWNER, view: houseListView() });

    await expect(asksChip(page)).toHaveText('Asks for a plan 2');
    // Each tag opens Service & access at the ask: the booking sheet, or the ask itself.
    await expect(
      clientRow(page, 'Lina Saleh').getByRole('link', { name: 'Lina Saleh: Says they’ve paid' }),
    ).toHaveAttribute('href', '/clients/c-lina/service?ask=ask-lina');
    await expect(
      clientRow(page, 'Fadi Nader').getByRole('link', { name: 'Fadi Nader: Asked for a plan' }),
    ).toHaveAttribute('href', '/clients/c-fadi/service?ask=ask-fadi');

    await page.getByText('Asks for a plan', { exact: true }).click();
    await expect(page).toHaveURL(/\/clients\?show=asks$/);
    await expect(page.getByRole('radio', { name: /Asks for a plan/ })).toBeChecked();
    await expect(page.locator('li.client-row .name')).toHaveText(['Lina Saleh', 'Fadi Nader']);
    await expect(page.getByRole('status')).toHaveText('Showing 2 of 14 clients');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/cx02b-clients-asks-${width}.png`, fullPage: true });
  });
}

test('Clients opens on the asks for a plan from its address', async ({ page }) => {
  await openClients(page, 1440, 900, {
    membership: HOUSE_OWNER,
    url: '/clients?show=asks',
    view: houseListView(),
  });

  await expect(page.locator('li.client-row')).toHaveCount(2);
  await expect(page.getByRole('radio', { name: /Asks for a plan/ })).toBeChecked();
});

test('Clients in TB Gym’s own space has no Asks for a plan chip while none is open', async ({
  page,
}) => {
  await openClients(page, 1440, 900, { membership: HOUSE_OWNER });

  await expect(page.locator('.chips .chip')).toHaveText([
    'All 12',
    'Needs attention 6',
    'Ending soon 2',
    'Paused 1',
    'New 2',
  ]);
  // So the arrows still move from Needs attention to Ending soon.
  await page.getByRole('radio', { name: /Needs attention/ }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: /Ending soon/ })).toBeChecked();
});

/** The reasons the help's first list names, as drawn. */
function helpTerms(page: Page) {
  return page.locator('[role="dialog"] .defs').first().locator('dt');
}

test('How these statuses work names the asks in TB Gym’s own space', async ({ page }) => {
  await openClients(page, 390, 844, { membership: HOUSE_OWNER, view: houseListView() });
  await page.getByRole('button', { name: 'How these statuses work' }).click();

  const terms = helpTerms(page);
  await expect(terms).toHaveCount(11);
  await expect(terms.first()).toHaveText('Says they’ve paid');
  await expect(terms.nth(4)).toHaveText('Joined, no plan yet');
  await expect(terms.nth(5)).toHaveText('Asked for a plan');
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

test('How these statuses work leaves the asks out of a coach’s space', async ({ page }) => {
  await openClients(page, 1440, 900);
  await page.getByRole('button', { name: 'How these statuses work' }).click();

  const terms = helpTerms(page);
  await expect(terms).toHaveCount(9);
  await expect(terms.first()).toHaveText('Check-ins to review');
  await expect(page.getByRole('dialog')).not.toContainText('Says they’ve paid');
  await expect(page.getByRole('dialog')).not.toContainText('Asked for a plan');
});

for (const width of [390, 1440]) {
  test(`Clients in TB Gym’s own space reflows at 200% text at ${width}px`, async ({ page }) => {
    await openClients(page, width, 900, { membership: HOUSE_OWNER, view: houseListView() });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    await expect(asksChip(page)).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Lina Saleh: Says they’ve paid', exact: true }),
    ).toBeVisible();
  });
}

test('Clients in TB Gym’s own space follows dark mode with the asks shown', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openClients(page, 390, 844, {
    membership: HOUSE_OWNER,
    url: '/clients?show=asks',
    view: houseListView(),
  });

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await expect(page.locator('li.client-row')).toHaveCount(2);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/cx02b-clients-asks-dark-390.png', fullPage: true });
});

/**
 * Trainees shown as trainees (T15, D15): the house's list with Omar on Free, Dana on Pro, Joe on Max coached by Lea,
 * Rana blocked and Sami on Max waiting for a coach, beside the twelve clients the house invited.
 */
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Clients in TB Gym’s own space at ${width}px shows trainees by tier and narrows to one`, async ({
    page,
  }) => {
    await openClients(page, width, height, { membership: HOUSE_OWNER, view: traineeListView() });

    await expect(page.locator('.lede')).toHaveText(
      '12 clients · 5 trainees · 6 need attention · 2 plans end soon',
    );
    const omar = clientRow(page, 'Omar Fares');
    await expect(omar.locator('.coach')).toHaveText('Trains on their own');
    await expect(omar.locator('app-status-pill')).toHaveText(['Free']);
    await expect(omar.locator('.plan-end')).toHaveText('No end date');
    await expect(omar.locator('[data-not-set-up]')).toHaveCount(0);
    await expect(clientRow(page, 'Joe Karam').locator('.coach')).toHaveText(
      'Coached by Lea Khoury',
    );
    await expect(clientRow(page, 'Rana Haddad').locator('app-status-pill')).toHaveText([
      'Trainee',
      'Access blocked',
    ]);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/t15b-clients-trainees-${width}.png`,
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Tier', exact: true }).click();
    await expect(page.locator('.item-title')).toHaveText([
      'Everyone',
      'Invited clients',
      'Free',
      'Pro',
      'Max',
    ]);
    await page.getByRole('button', { name: 'Pro', exact: true }).click();
    await expect(page).toHaveURL(/\/clients\?tier=proplus$/);
    await expect(page.locator('li.client-row .name')).toHaveText(['Dana Saliba']);
    await expect(page.getByRole('button', { name: 'Tier: Pro' })).toBeVisible();
    await expect(page.locator('.lede')).toHaveText('1 trainee · nobody needs attention');
    await expectNoHorizontalOverflow(page);
    await axe(page);
  });
}

test('Clients’ Tier chip works from the keyboard and keeps its choice in the address', async ({
  page,
}) => {
  await openClients(page, 390, 844, { membership: HOUSE_OWNER, view: traineeListView() });

  await page.getByRole('button', { name: 'Tier', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/clients\?tier=free$/);
  await expect(page.locator('li.client-row .name')).toHaveText(['Omar Fares']);
  await expect(page.getByRole('button', { name: 'Tier: Free' })).toBeFocused();
});

for (const width of [360, 1440]) {
  test(`Clients with trainees reflows at 200% text at ${width}px, the chips wrapping`, async ({
    page,
  }) => {
    await openClients(page, width, 900, { membership: HOUSE_OWNER, view: traineeListView() });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expectNoHorizontalOverflow(page);
    await expect(page.getByRole('button', { name: 'Tier', exact: true })).toBeVisible();
    await expect(clientRow(page, 'Omar Fares').locator('.coach')).toHaveText('Trains on their own');
    await page.screenshot({ path: `test-results/t15b-clients-200-${width}.png`, fullPage: true });
  });
}

test('Clients with trainees follows dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openClients(page, 390, 844, { membership: HOUSE_OWNER, view: traineeListView() });

  await expect(page.locator('main')).not.toHaveAttribute('data-mode', 'light');
  await expect(clientRow(page, 'Dana Saliba').locator('app-status-pill').first()).toHaveText('Pro');
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/t15b-clients-dark-390.png', fullPage: true });
});

/**
 * A trainee's week (CX14e, CLI-013): where None scheduled would stand, Omar's coach reads the starter he follows and
 * how far through it he is, and Dana's and Sami's rows count their workouts of the last seven days.
 */
for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`Clients in TB Gym’s own space at ${width}px says each trainee’s week`, async ({ page }) => {
    await openClients(page, width, height, {
      membership: HOUSE_OWNER,
      view: traineeWeekListView(),
    });

    const omar = clientRow(page, 'Omar Fares');
    await expect(omar.locator('.week-value')).toHaveText('Full Body Starter · 2 of 6 done');
    await expect(omar.locator('.week-value bdi')).toHaveText('Full Body Starter');
    await expect(omar.locator('.week .tb-visually-hidden')).toHaveText(
      'Full Body Starter: 2 of 6 sessions done',
    );
    await expect(clientRow(page, 'Dana Saliba').locator('.week-value')).toHaveText('3 workouts');
    await expect(clientRow(page, 'Dana Saliba').locator('.week .tb-visually-hidden')).toHaveText(
      '3 workouts done in the last 7 days',
    );
    await expect(clientRow(page, 'Sami Aoun').locator('.week-value')).toHaveText('No workouts');
    await expect(clientRow(page, 'Rana Haddad').locator('.week')).toHaveText(
      'Training not in plan',
    );
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/cx14e-clients-week-${width}.png`, fullPage: true });

    if (width === 1440) {
      // The hover card counts the whole starter, so it drops "Last 7 days" for it, and keeps it for a count.
      await omar.locator('.name').hover();
      await expect(page.locator('[data-hover-card] .hover-title')).toHaveText(
        'Full Body Starter · 2 of 6 done',
      );
      await page.mouse.move(0, 0);
      await expect(page.locator('[data-hover-card]')).toHaveCount(0);
      await clientRow(page, 'Dana Saliba').locator('.name').hover();
      await expect(page.locator('[data-hover-card] .hover-title')).toHaveText(
        'Last 7 days · 3 workouts',
      );
    }
  });
}

test('a trainee’s long starter name wraps at 200% text on a 360px phone, in its own direction', async ({
  page,
}) => {
  await openClients(page, 360, 800, {
    membership: HOUSE_OWNER,
    view: traineeWeekListView('برنامج البداية للمبتدئين في النادي'),
  });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

  const value = clientRow(page, 'Omar Fares').locator('.week-value');
  await expect(value).toHaveText('برنامج البداية للمبتدئين في النادي · 2 of 6 done');
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: 'test-results/cx14e-clients-week-200-360.png', fullPage: true });
});

test('Clients’ trainee weeks follow dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openClients(page, 390, 844, { membership: HOUSE_OWNER, view: traineeWeekListView() });

  await expect(clientRow(page, 'Dana Saliba').locator('.week-value')).toHaveText('3 workouts');
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/cx14e-clients-week-dark-390.png', fullPage: true });
});

test('Clients outside TB Gym’s own space has no Tier chip', async ({ page }) => {
  await openClients(page, 1440, 900, { url: '/clients?tier=free' });

  await expect(page.getByRole('button', { name: 'Tier', exact: true })).toHaveCount(0);
  await expect(page.locator('li.client-row')).toHaveCount(12);
});
