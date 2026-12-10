import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import {
  foundingTerms,
  gymRequests,
  platformSpaces,
  pricePlans,
} from '../src/testing/platform-admin-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * The platform admin's House page (notes plan N9a2, ADR 0041) in a real browser: which coaching space is
 * TB Gym's own, where its sign-up stands this week, and its two settings, one changed in the sheet, once
 * straight and once over a change made meanwhile; the panel shown while no space is marked, the page when
 * the house cannot be read, and Browser Back asking before it drops a typed change. Every call
 * is a per-test mock answered in place by a small record that keeps versions as the server does, so a save
 * shows on the next read and a stale version is refused; guards, interceptors and stores run unchanged. The
 * house keeps Beirut's clock, so a change made just after its midnight reads on the house's day.
 */
const ADMIN = { ...SIGNED_IN_USER, displayName: 'Ziad Matar', roles: ['PlatformAdmin'] };
/** Thursday 12 November, 11:00 in Beirut. */
const NOW = '2026-11-12T09:00:00Z';
const HOUSE_ID = '00000000-0000-4000-8000-0000000000f1';
const HOUSE_NAME = 'TB Gym coaching space';

type Setting =
  | 'SignUpsPerWeek'
  | 'MinimumSignUpAge'
  | 'FreeProgressDays'
  | 'MediaStorageGigabytes'
  | 'WhishNumber'
  | 'MaxPlaces'
  | 'RoutinesOnFree'
  | 'OwnExercisesPerTrainee'
  | 'ContactWhatsApp'
  | 'ContactWhatsAppHours'
  | 'CoachCardName'
  | 'CoachCardLineOne'
  | 'CoachCardLineTwo';

/** The server's refusal of words a coach's certificate line refuses too (ADR 0039, CX19c), as it words it. */
const COACH_WORDS_REFUSAL =
  "Say what the coach did and for how long. TB Gym doesn't call its coach verified, licensed, qualified or approved.";
const COACH_WORDS = /\b(?:verified|licensed|qualified|approved|physio)/i;

/** A Whish number in the one form the server keeps (CLI-023): each run of spaces one, none after the +. */
function whishForm(value: string | null): string | null {
  if (value === null) return null;
  const joined = value.trim().split(/\s+/).join(' ');
  return joined.startsWith('+') ? `+${joined.slice(1).trimStart()}` : joined;
}

interface SettingView {
  readonly setting: Setting;
  readonly value: string | null;
  readonly version: number;
  readonly changedAtUtc: string | null;
  readonly changedByUserId: string | null;
  readonly changedByName: string | null;
}

const HOUSE_WORKSPACE = {
  tenantId: HOUSE_ID,
  name: HOUSE_NAME,
  slug: 'tb-gym-coaching-space',
  timeZoneId: 'Asia/Beirut',
  weekStartsOn: 'Monday',
  currentDate: '2026-11-12',
};

/**
 * 23 a week, set by Ziad on Tuesday morning; age 19, set at 00:30 on Tuesday in Beirut, while UTC was
 * still on Monday, by nobody named (the account that changed it is gone).
 */
function filledSettings(): SettingView[] {
  return [
    {
      setting: 'SignUpsPerWeek',
      value: '23',
      version: 3,
      changedAtUtc: '2026-11-10T08:30:00Z',
      changedByUserId: ADMIN.id,
      changedByName: ADMIN.displayName,
    },
    {
      setting: 'MinimumSignUpAge',
      value: '19',
      version: 1,
      changedAtUtc: '2026-11-09T22:30:00Z',
      changedByUserId: null,
      changedByName: null,
    },
  ];
}

/** Each setting as a house newly marked has it: empty, never set. */
function emptySettings(): SettingView[] {
  return (['SignUpsPerWeek', 'MinimumSignUpAge'] as const).map((setting) => ({
    setting,
    value: null,
    version: 0,
    changedAtUtc: null,
    changedByUserId: null,
    changedByName: null,
  }));
}

/**
 * The house's week from Monday 9 to Sunday 15 November: 7 places taken, 3 waiting, 12 exercises in its
 * library, 2 documents for someone signing up to accept and 4 trainees who asked for a home program.
 */
function week(
  status: 'Open' | 'Full' | 'Closed' = 'Open',
  counts: { exercisesInUse?: number; documentsToAccept?: number; homeProgramAsks?: number } = {},
) {
  return {
    status,
    weekStartsOn: '2026-11-09',
    weekEndsOnExclusive: '2026-11-16',
    signUpsThisWeek: status === 'Closed' ? 0 : 7,
    waitingForConfirmation: status === 'Closed' ? 0 : 3,
    exercisesInUse: counts.exercisesInUse ?? 12,
    documentsToAccept: counts.documentsToAccept ?? 2,
    homeProgramAsks: counts.homeProgramAsks ?? 4,
  };
}

/** The house as the server keeps it for one test, answering `/api/platform-admin/house` and its PUTs. */
class HouseRecord {
  readonly puts: { setting: string; body: unknown }[] = [];
  house: typeof HOUSE_WORKSPACE | null;
  settings: SettingView[];
  signUp: ReturnType<typeof week> | null;
  /** While true, reading the house fails as a server fault would. */
  failing = false;

  constructor(
    options: {
      house?: typeof HOUSE_WORKSPACE | null;
      settings?: SettingView[];
      signUp?: ReturnType<typeof week> | null;
    } = {},
  ) {
    this.house = options.house === undefined ? HOUSE_WORKSPACE : options.house;
    this.settings = options.settings ?? filledSettings();
    this.signUp = options.signUp === undefined ? week() : options.signUp;
  }

  /** Another admin saves a setting while the sheet is open. */
  changeElsewhere(setting: Setting, value: string | null, name: string): void {
    this.settings = this.settings.map((row) =>
      row.setting === setting
        ? {
            ...row,
            value,
            version: row.version + 1,
            changedAtUtc: '2026-11-12T08:50:00Z',
            changedByUserId: '00000000-0000-4000-8000-0000000000d4',
            changedByName: name,
          }
        : row,
    );
  }

  async answer(route: Route): Promise<void> {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path === '/api/platform-admin/house') {
      if (this.failing) {
        return json(route, 500, {
          title: 'An error occurred while processing your request.',
          status: 500,
        });
      }
      return json(route, 200, {
        house: this.house,
        settings: this.house ? this.settings : [],
        signUp: this.house ? this.signUp : null,
      });
    }
    const change = /^\/api\/platform-admin\/house\/settings\/([^/]+)$/.exec(path);
    if (request.method() !== 'PUT' || !change) {
      return json(route, 404, { title: 'Not Found', status: 404 });
    }
    const body = request.postDataJSON() as { value: string | null; expectedVersion: number };
    this.puts.push({ setting: change[1], body });
    // The coach card's lines refuse a certificate line's words, as the server does (CX19c).
    if (/^CoachCardLine/.test(change[1]) && body.value !== null && COACH_WORDS.test(body.value)) {
      return json(route, 400, { status: 400, errors: { value: [COACH_WORDS_REFUSAL] } });
    }
    if (this.house === null) {
      return json(route, 409, {
        code: 'house_not_set',
        message: 'No coaching space is marked as the house yet, so it has no settings to change.',
      });
    }
    const row = this.settings.find((item) => item.setting === change[1]);
    if (!row) return json(route, 404, { title: 'Not Found', status: 404 });
    if (Number(body.expectedVersion) !== row.version) {
      return json(route, 409, {
        code: 'house_setting_changed',
        message: 'This setting changed since the page loaded. Refresh and try again.',
      });
    }
    const saved: SettingView = {
      ...row,
      // The server keeps the Whish number in its one form, and the WhatsApp number with every space dropped
      // (the trainee fix plan's CX02a), and answers with it.
      value:
        row.setting === 'WhishNumber'
          ? whishForm(body.value)
          : row.setting === 'ContactWhatsApp'
            ? (body.value?.replace(/\s+/g, '') ?? null)
            : body.value,
      version: row.version + 1,
      changedAtUtc: NOW,
      changedByUserId: ADMIN.id,
      changedByName: ADMIN.displayName,
    };
    this.settings = this.settings.map((item) => (item.setting === saved.setting ? saved : item));
    return json(route, 200, saved);
  }
}

async function openHouse(
  page: Page,
  width: number,
  options: { dark?: boolean; record?: HouseRecord; path?: string } = {},
): Promise<HouseRecord> {
  const record = options.record ?? new HouseRecord();
  await page.clock.setFixedTime(new Date(NOW));
  await page.emulateMedia({ colorScheme: options.dark ? 'dark' : 'light' });
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await mockSession(page, {
    user: ADMIN,
    extra: {
      // Platform billing, which the page is reached from and leads back to.
      'GET /api/platform-admin/workspaces': (route) => json(route, 200, platformSpaces()),
      'GET /api/platform-admin/price-plans': (route) => json(route, 200, pricePlans()),
      'GET /api/platform-admin/contact-requests': (route) => json(route, 200, gymRequests()),
      'GET /api/platform-admin/founding-terms': (route) => json(route, 200, [foundingTerms()]),
    },
  });
  // Registered after the session's mocks, so it is asked first.
  await page.route(
    (url) => url.pathname.startsWith('/api/platform-admin/house'),
    (route) => record.answer(route),
  );
  await page.goto(options.path ?? '/admin/house');
  await waitForFonts(page);
  return record;
}

async function axe(page: Page): Promise<void> {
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

/** In the person's dark mode, not kept light: the page is rebuilt on brand v2. */
async function expectDark(page: Page): Promise<void> {
  const mode = await page.evaluate(() => {
    const main = document.querySelector('main')!;
    return {
      forced: main.getAttribute('data-mode'),
      background: getComputedStyle(main).getPropertyValue('--tb-bg').trim(),
    };
  });
  expect(mode).toEqual({ forced: null, background: '#0f1513' });
}

const heading = (page: Page) => page.getByRole('heading', { name: 'House', level: 1 });
const settingRow = (page: Page, setting: Setting) => page.locator(`li[data-setting="${setting}"]`);
const sheetOf = (page: Page) =>
  page.getByRole('dialog', { name: 'Change new sign-ups a week', exact: true });
const box = (sheet: Locator) => sheet.getByLabel('New sign-ups a week');

for (const width of [390, 1440]) {
  for (const dark of [false, true]) {
    const named = `${width}px${dark ? ' in dark mode' : ''}`;
    const mode = dark ? '-dark' : '';

    test(`the House page at ${named} shows the house, this week’s sign-up and its settings, and a change saved in the sheet is sent at the version read`, async ({
      page,
    }) => {
      const record = await openHouse(page, width, { dark });
      await expect(page).toHaveTitle('House | TB Gym');
      await expect(heading(page)).toBeFocused();

      const house = page.locator('[data-house]');
      await expect(house.getByRole('link', { name: HOUSE_NAME })).toHaveAttribute(
        'href',
        `/admin/billing/${HOUSE_ID}`,
      );
      await expect(house.locator('dt')).toHaveText(['Coaching space', 'Clock', 'Week starts on']);
      await expect(house.locator('dd')).toHaveText([HOUSE_NAME, 'Beirut, Asia', 'Monday']);

      const signUp = page.locator('[data-sign-up]');
      await expect(signUp.locator('.panel-head .quiet')).toHaveText('Mon 9 Nov – Sun 15 Nov');
      await expect(signUp.locator('app-status-pill')).toHaveText('Open');
      await expect(signUp.locator('[data-sign-up-line]')).toHaveText(
        'People can sign up on the Train with TB Gym page now.',
      );
      await expect(signUp.locator('app-stat-tile .label')).toHaveText([
        'Places taken',
        'Waiting',
        'Exercises in use',
        'Asked for a home program',
      ]);
      await expect(signUp.locator('app-stat-tile .value')).toHaveText(['7', '3', '12', '4']);
      await expect(signUp.locator('app-stat-tile .context')).toHaveText([
        'of 23 this week',
        'Email not confirmed yet, or confirmed into a full week',
        'In the house’s exercise library',
        'Trainees who tapped I want one',
      ]);
      await expect(signUp.locator('[data-documents]')).toHaveText(
        'People who sign up are asked to accept 2 documents.',
      );

      const perWeek = settingRow(page, 'SignUpsPerWeek');
      const age = settingRow(page, 'MinimumSignUpAge');
      await expect(perWeek.locator('strong')).toHaveText('New sign-ups a week');
      await expect(perWeek.locator('[data-value]')).toHaveText('23');
      await expect(perWeek.locator('[data-changed]')).toHaveText(
        'Changed by Ziad Matar on Tue 10 Nov',
      );
      await expect(age.locator('strong')).toHaveText('Youngest age that may sign up');
      await expect(age.locator('[data-value]')).toHaveText('19');
      // On the house's clock: 22:30 UTC on Monday is Tuesday in Beirut.
      await expect(age.locator('[data-changed]')).toHaveText('Changed on Tue 10 Nov');
      await expect(page.locator('[data-no-house]')).toHaveCount(0);
      if (dark) await expectDark(page);
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`n9a2-house-${width}${mode}.png`),
        fullPage: true,
      });

      await perWeek.getByRole('button', { name: 'Change new sign-ups a week' }).click();
      const sheet = sheetOf(page);
      await expect(sheet.locator('[data-in-force]')).toHaveText(
        'In force now: 23 · Changed by Ziad Matar on Tue 10 Nov',
      );
      await expect(box(sheet)).toHaveValue('23');
      await box(sheet).fill('31');
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`n9a2-house-sheet-${width}${mode}.png`),
      });
      await sheet.getByRole('button', { name: 'Save' }).click();

      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByText('New sign-ups a week is now 31.')).toBeVisible();
      expect(record.puts).toEqual([
        { setting: 'SignUpsPerWeek', body: { value: '31', expectedVersion: 3 } },
      ]);
      // The page reads the house again: the value, who changed it and the places it allows.
      await expect(perWeek.locator('[data-value]')).toHaveText('31');
      await expect(perWeek.locator('[data-changed]')).toHaveText(
        'Changed by Ziad Matar on Thu 12 Nov',
      );
      await expect(signUp.locator('app-stat-tile .context').first()).toHaveText('of 31 this week');
      await expect(age.locator('[data-value]')).toHaveText('19');
    });
  }
}

test.describe('a change made meanwhile', () => {
  // The refusal logs its failed request, which is the point of it.
  test.use({ allowedConsoleErrors: { patterns: [/status of 409/] } });

  for (const width of [390, 1440]) {
    test(`is answered at ${width}px: the line above shows the setting as it is now, what was typed stays, and Save replaces it`, async ({
      page,
    }) => {
      const record = await openHouse(page, width);
      const perWeek = settingRow(page, 'SignUpsPerWeek');
      await perWeek.getByRole('button', { name: 'Change new sign-ups a week' }).click();
      const sheet = sheetOf(page);
      await box(sheet).fill('31');
      record.changeElsewhere('SignUpsPerWeek', '29', 'Lina Saad');
      await sheet.getByRole('button', { name: 'Save' }).click();

      await expect(sheet.getByRole('alert')).toHaveText(
        'This setting was changed while this sheet was open. The line above shows it as it is now; save again to replace it.',
      );
      await expect(sheet.locator('[data-in-force]')).toHaveText(
        'In force now: 29 · Changed by Lina Saad on Thu 12 Nov',
      );
      await expect(box(sheet)).toHaveValue('31');
      await expect(page.getByRole('dialog')).toHaveCount(1);
      // Behind the sheet the page was read again too.
      await expect(perWeek.locator('[data-value]')).toHaveText('29');
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({ path: test.info().outputPath(`n9a2-house-changed-${width}.png`) });

      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByText('New sign-ups a week is now 31.')).toBeVisible();
      expect(record.puts.map((put) => put.body)).toEqual([
        { value: '31', expectedVersion: 3 },
        { value: '31', expectedVersion: 4 },
      ]);
      await expect(perWeek.locator('[data-value]')).toHaveText('31');
      await expect(perWeek.locator('[data-changed]')).toHaveText(
        'Changed by Ziad Matar on Thu 12 Nov',
      );
    });
  }
});

for (const width of [390, 1440]) {
  test(`with no coaching space marked as the house at ${width}px, the page names the command that marks one and offers no setting`, async ({
    page,
  }) => {
    await openHouse(page, width, { record: new HouseRecord({ house: null, settings: [] }) });
    await expect(heading(page)).toBeFocused();

    const panel = page.locator('[data-no-house]');
    await expect(panel.getByRole('heading', { level: 2 })).toHaveText(
      'No coaching space is marked as the house',
    );
    await expect(panel).toContainText(
      'Sign-up stays closed until one is. Mark one on the server with this command; its settings then appear here, each empty.',
    );
    await expect(panel.locator('code.command')).toHaveText('platform-admin house set <slug or id>');
    await expect(page.locator('[data-house], [data-sign-up], [data-settings]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Change/ })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: test.info().outputPath(`n9a2-no-house-${width}.png`) });
  });
}

test.describe('when the house cannot be read', () => {
  // The failed read logs its request, which is the point of it.
  test.use({
    allowedConsoleErrors: { patterns: [/status of 500 .*\/api\/platform-admin\/house/] },
  });

  for (const width of [390, 1440]) {
    test(`the page says so at ${width}px with Try again, which reads the house again`, async ({
      page,
    }) => {
      const record = new HouseRecord();
      record.failing = true;
      await openHouse(page, width, { record });
      await expect(heading(page)).toBeFocused();

      const failed = page.locator('.load-failed');
      await expect(failed.getByRole('alert')).toHaveText('The house couldn’t be loaded.');
      await expect(failed.getByRole('button', { name: 'Try again' })).toBeVisible();
      await expect(
        page.locator('[data-house], [data-sign-up], [data-settings], [data-no-house]'),
      ).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({ path: test.info().outputPath(`n9a2-house-failed-${width}.png`) });

      record.failing = false;
      await failed.getByRole('button', { name: 'Try again' }).click();
      await expect(settingRow(page, 'SignUpsPerWeek').locator('[data-value]')).toHaveText('23');
      await expect(page.locator('.load-failed')).toHaveCount(0);
    });
  }
});

test('a house newly marked reads each setting Empty and Never set with sign-up closed, and filling one sends it at version 0', async ({
  page,
}) => {
  const record = await openHouse(page, 1440, {
    record: new HouseRecord({ settings: emptySettings(), signUp: week('Closed') }),
  });
  const signUp = page.locator('[data-sign-up]');
  await expect(signUp.locator('app-status-pill')).toHaveText('Closed');
  await expect(signUp.locator('[data-sign-up-line]')).toHaveText(
    'Sign-up opens once new sign-ups a week is above 0 and the youngest age is filled.',
  );
  await expect(signUp.locator('app-stat-tile .context').first()).toHaveText('this week');
  for (const setting of ['SignUpsPerWeek', 'MinimumSignUpAge'] as const) {
    await expect(settingRow(page, setting).locator('[data-value]')).toHaveText('Empty');
    await expect(settingRow(page, setting).locator('[data-changed]')).toHaveText('Never set');
  }
  await axe(page);

  const age = settingRow(page, 'MinimumSignUpAge');
  await age.getByRole('button', { name: 'Change the youngest age that may sign up' }).click();
  const sheet = page.getByRole('dialog', {
    name: 'Change the youngest age that may sign up',
    exact: true,
  });
  await expect(sheet.locator('[data-in-force]')).toHaveText('In force now: Empty · Never set');
  await expect(sheet.getByLabel('Youngest age that may sign up')).toHaveValue('');
  await sheet.getByLabel('Youngest age that may sign up').fill('19');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Youngest age that may sign up is now 19.')).toBeVisible();
  expect(record.puts).toEqual([
    { setting: 'MinimumSignUpAge', body: { value: '19', expectedVersion: 0 } },
  ]);
  await expect(age.locator('[data-value]')).toHaveText('19');
  await expect(age.locator('[data-changed]')).toHaveText('Changed by Ziad Matar on Thu 12 Nov');
});

test('with both settings filled and an empty exercise library, the page says the library keeps sign-up closed (T4)', async ({
  page,
}) => {
  await openHouse(page, 390, {
    record: new HouseRecord({
      signUp: week('Closed', { exercisesInUse: 0, documentsToAccept: 0, homeProgramAsks: 0 }),
    }),
  });
  const signUp = page.locator('[data-sign-up]');
  await expect(signUp.locator('app-status-pill')).toHaveText('Closed');
  await expect(signUp.locator('[data-sign-up-line]')).toHaveText(
    'The exercise library is empty, so sign-up stays closed.',
  );
  await expect(signUp.locator('app-stat-tile .value')).toHaveText(['0', '0', '0', '0']);
  await expect(signUp.locator('[data-documents]')).toHaveText(
    'No document is published for people who sign up, so they are asked for none.',
  );
  await expect(settingRow(page, 'SignUpsPerWeek').locator('[data-value]')).toHaveText('23');
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({
    path: test.info().outputPath('t4b-house-library-empty-390.png'),
    fullPage: true,
  });
});

test('emptying a setting sends no value, and the toast says sign-up is closed', async ({
  page,
}) => {
  const record = await openHouse(page, 390);
  const perWeek = settingRow(page, 'SignUpsPerWeek');
  await perWeek.getByRole('button', { name: 'Change new sign-ups a week' }).click();
  const sheet = sheetOf(page);
  await box(sheet).fill('');
  await sheet.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByText('New sign-ups a week is now empty, so sign-up is closed.'),
  ).toBeVisible();
  expect(record.puts).toEqual([
    { setting: 'SignUpsPerWeek', body: { value: null, expectedVersion: 3 } },
  ]);
  await expect(perWeek.locator('[data-value]')).toHaveText('Empty');
});

/**
 * Every setting the house has since notes plan N9c5a: sign-up's two, Free's window, the house's storage, its
 * Whish number for plans, never set yet, so asks for a paid plan are closed, Max's places and Free's routines
 * (T10a), never set either, so Max is closed and routines are switched off, exercises of one's own (T11a), and
 * the WhatsApp number and its hours (the trainee fix plan's CX02a), last as the server lists them, never set.
 */
function allSettings(): SettingView[] {
  return [
    ...filledSettings(),
    {
      setting: 'FreeProgressDays',
      value: '90',
      version: 2,
      changedAtUtc: '2026-11-10T08:30:00Z',
      changedByUserId: ADMIN.id,
      changedByName: ADMIN.displayName,
    },
    {
      setting: 'MediaStorageGigabytes',
      value: '50',
      version: 1,
      changedAtUtc: '2026-11-10T08:30:00Z',
      changedByUserId: ADMIN.id,
      changedByName: ADMIN.displayName,
    },
    {
      setting: 'WhishNumber',
      value: null,
      version: 0,
      changedAtUtc: null,
      changedByUserId: null,
      changedByName: null,
    },
    {
      setting: 'MaxPlaces',
      value: null,
      version: 0,
      changedAtUtc: null,
      changedByUserId: null,
      changedByName: null,
    },
    // The trainee fix plan's T10a: Free's routines, never set, so routines are switched off.
    {
      setting: 'RoutinesOnFree',
      value: null,
      version: 0,
      changedAtUtc: null,
      changedByUserId: null,
      changedByName: null,
    },
    // The trainee fix plan's T11a: exercises of one's own, never set, so they are switched off.
    {
      setting: 'OwnExercisesPerTrainee',
      value: null,
      version: 0,
      changedAtUtc: null,
      changedByUserId: null,
      changedByName: null,
    },
    // The trainee fix plan's CX02a: the WhatsApp number and its hours, last, never set, so it shows nowhere (CX30).
    {
      setting: 'ContactWhatsApp',
      value: null,
      version: 0,
      changedAtUtc: null,
      changedByUserId: null,
      changedByName: null,
    },
    {
      setting: 'ContactWhatsAppHours',
      value: null,
      version: 0,
      changedAtUtc: null,
      changedByUserId: null,
      changedByName: null,
    },
  ];
}

const WHISH_HELP =
  'The number trainees send a plan’s money to by Whish: 6 to 20 digits, with a + in front if you like and spaces between groups. Empty keeps asks for a paid plan closed.';
const WHISH_REASON =
  'Enter 6 to 20 digits, with a + in front if you like and spaces between groups, or leave it empty.';
const whishSheet = (page: Page) =>
  page.getByRole('dialog', { name: 'Change the Whish number for plans', exact: true });

for (const width of [390, 1440]) {
  test(`the house’s Whish number for plans at ${width}px is typed in a text box, saved in the server’s form and shown as kept, and emptying it closes asks (N9c2)`, async ({
    page,
  }) => {
    const record = await openHouse(page, width, {
      record: new HouseRecord({ settings: allSettings() }),
    });
    const whish = settingRow(page, 'WhishNumber');
    const value = whish.locator('[data-value]');
    await expect(whish.locator('strong')).toHaveText('Whish number for plans');
    await expect(value).toHaveText('Empty');
    await expect(whish.locator('[data-changed]')).toHaveText('Never set');

    await whish.getByRole('button', { name: 'Change the Whish number for plans' }).click();
    const sheet = whishSheet(page);
    const number = sheet.getByLabel('Whish number for plans');
    await expect(sheet.locator('[data-in-force]')).toHaveText('In force now: Empty · Never set');
    await expect(sheet).toContainText(WHISH_HELP);
    await expect(number).toHaveAttribute('type', 'text');
    await expect(number).toHaveAttribute('inputmode', 'tel');
    await expect(number).toHaveAttribute('autocomplete', 'off');
    await expect(number).toHaveAttribute('dir', 'ltr');
    await expect(number).toHaveAttribute('maxlength', '40');
    await expect(number).not.toHaveAttribute('min');

    // Dashes are not the server's form: the sheet says so under the box and sends nothing.
    await number.fill('70-123-456');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet.getByText(WHISH_REASON)).toBeVisible();
    await expect(number).toHaveAttribute('aria-invalid', 'true');
    await expect(number).toBeFocused();
    expect(record.puts).toEqual([]);

    await number.fill('  +961   70 123 456 ');
    await expect(sheet.getByText(WHISH_REASON)).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: test.info().outputPath(`n9c2-whish-sheet-${width}.png`) });
    await sheet.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Whish number for plans is now +961 70 123 456.')).toBeVisible();
    await expect(value).toHaveText('+961 70 123 456');
    await expect(value).toHaveAttribute('dir', 'ltr');
    await expect(value).toHaveAttribute('translate', 'no');
    await expect(whish.locator('[data-changed]')).toHaveText('Changed by Ziad Matar on Thu 12 Nov');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`n9c2-whish-${width}.png`),
      fullPage: true,
    });

    await whish.getByRole('button', { name: 'Change the Whish number for plans' }).click();
    await expect(whishSheet(page).getByLabel('Whish number for plans')).toHaveValue(
      '+961 70 123 456',
    );
    await whishSheet(page).getByLabel('Whish number for plans').fill('');
    await whishSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText('Whish number for plans is now empty, so asks for a paid plan are closed.'),
    ).toBeVisible();
    await expect(value).toHaveText('Empty');
    await expect(value).not.toHaveAttribute('dir');
    expect(record.puts).toEqual([
      { setting: 'WhishNumber', body: { value: '+961   70 123 456', expectedVersion: 0 } },
      { setting: 'WhishNumber', body: { value: null, expectedVersion: 1 } },
    ]);
  });
}

test('a Whish number of 20 digits with no spaces wraps on a phone at 200% text, on the page and in its sheet (N9c2)', async ({
  page,
}) => {
  const settings = allSettings().map((row) =>
    row.setting === 'WhishNumber'
      ? {
          ...row,
          value: '96170123456789012345',
          version: 1,
          changedAtUtc: '2026-11-10T08:30:00Z',
          changedByUserId: ADMIN.id,
          changedByName: ADMIN.displayName,
        }
      : row,
  );
  await openHouse(page, 390, { record: new HouseRecord({ settings }) });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const whish = settingRow(page, 'WhishNumber');
  await expect(whish.locator('[data-value]')).toHaveText('96170123456789012345');
  await whish.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('n9c2-whish-200.png'), fullPage: true });

  await whish.getByRole('button', { name: 'Change the Whish number for plans' }).click();
  await expect(whishSheet(page).locator('[data-in-force]')).toHaveText(
    'In force now: 96170123456789012345 · Changed by Ziad Matar on Tue 10 Nov',
  );
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('n9c2-whish-sheet-200.png') });
});

for (const width of [390, 1440]) {
  test(`Free’s window and the house’s storage read with their units at ${width}px, and emptying the window lifts the limit (N9b5)`, async ({
    page,
  }) => {
    const record = await openHouse(page, width, {
      record: new HouseRecord({ settings: allSettings() }),
    });
    const window = settingRow(page, 'FreeProgressDays');
    const storage = settingRow(page, 'MediaStorageGigabytes');
    await expect(window.locator('strong')).toHaveText('How far back Free’s Progress reaches');
    await expect(window.locator('[data-value]')).toHaveText('90 days');
    await expect(storage.locator('strong')).toHaveText('The house’s media storage');
    await expect(storage.locator('[data-value]')).toHaveText('50 GB');
    await axe(page);
    await expectNoHorizontalOverflow(page);

    await window
      .getByRole('button', { name: 'Change how far back Free’s Progress reaches' })
      .click();
    const windowSheet = () =>
      page.getByRole('dialog', {
        name: 'Change how far back Free’s Progress reaches',
        exact: true,
      });
    const sheet = windowSheet();
    await sheet.getByLabel('How far back Free’s Progress reaches').fill('30');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText('How far back Free’s Progress reaches is now 30 days.'),
    ).toBeVisible();
    await expect(window.locator('[data-value]')).toHaveText('30 days');

    await window
      .getByRole('button', { name: 'Change how far back Free’s Progress reaches' })
      .click();
    await windowSheet().getByLabel('How far back Free’s Progress reaches').fill('');
    await windowSheet().getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText(
        'How far back Free’s Progress reaches is now empty, so Free’s Progress has no limit.',
      ),
    ).toBeVisible();
    await expect(window.locator('[data-value]')).toHaveText('Empty');
    expect(record.puts).toEqual([
      { setting: 'FreeProgressDays', body: { value: '30', expectedVersion: 2 } },
      { setting: 'FreeProgressDays', body: { value: null, expectedVersion: 3 } },
    ]);
  });
}

const MAX_LABEL = 'Trainees on Max at a time';
const MAX_CHANGE = 'Change the number of trainees on Max at a time';
const MAX_HELP =
  'A whole number from 0 to 1,000. Empty or 0 keeps Max closed. A booked Max plan keeps its place until it ends.';
const MAX_REASON = 'Enter a whole number from 0 to 1,000, or leave it empty.';
const maxSheet = (page: Page) => page.getByRole('dialog', { name: MAX_CHANGE, exact: true });

for (const [width, dark] of [
  [390, false],
  [1440, false],
  [390, true],
] as const) {
  test(`trainees on Max at a time at ${width}px${dark ? ' in dark mode' : ''} is set in its sheet, and 0 or empty closes Max (N9c5b)`, async ({
    page,
  }) => {
    const record = await openHouse(page, width, {
      dark,
      record: new HouseRecord({ settings: allSettings() }),
    });
    const max = settingRow(page, 'MaxPlaces');
    const value = max.locator('[data-value]');
    // Just before Free's routines (T10a), exercises of one's own (T11a) and the WhatsApp number and its hours
    // (CX02a), as the server lists it, and never named for this week's sign-up places.
    await expect(page.locator('[data-settings] li[data-setting]').nth(-5)).toHaveAttribute(
      'data-setting',
      'MaxPlaces',
    );
    await expect(page.locator('[data-settings] li[data-setting]').nth(-4)).toHaveAttribute(
      'data-setting',
      'RoutinesOnFree',
    );
    await expect(page.locator('[data-settings] li[data-setting]').nth(-3)).toHaveAttribute(
      'data-setting',
      'OwnExercisesPerTrainee',
    );
    await expect(page.locator('[data-settings] li[data-setting]').nth(-2)).toHaveAttribute(
      'data-setting',
      'ContactWhatsApp',
    );
    await expect(page.locator('[data-settings] li[data-setting]').last()).toHaveAttribute(
      'data-setting',
      'ContactWhatsAppHours',
    );
    await expect(max.locator('strong')).toHaveText(MAX_LABEL);
    await expect(value).toHaveText('Empty');
    await expect(max.locator('[data-changed]')).toHaveText('Never set');
    if (dark) await expectDark(page);
    await expectNoHorizontalOverflow(page);
    await axe(page);

    await max.getByRole('button', { name: MAX_CHANGE }).click();
    const sheet = maxSheet(page);
    const number = sheet.getByLabel(MAX_LABEL);
    await expect(sheet.locator('[data-in-force]')).toHaveText('In force now: Empty · Never set');
    await expect(sheet).toContainText(MAX_HELP);
    await expect(number).toHaveAttribute('type', 'number');
    await expect(number).toHaveAttribute('min', '0');
    await expect(number).toHaveAttribute('max', '1000');

    // Over 1,000: the sheet says why under the box and sends nothing.
    await number.fill('1001');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet.getByText(MAX_REASON)).toBeVisible();
    await expect(number).toHaveAttribute('aria-invalid', 'true');
    await expect(number).toBeFocused();
    expect(record.puts).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`n9c5b-house-max-sheet-${width}${dark ? '-dark' : ''}.png`),
    });

    await number.fill('6');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Trainees on Max at a time is now 6.')).toBeVisible();
    await expect(value).toHaveText('6');
    await expect(max.locator('[data-changed]')).toHaveText('Changed by Ziad Matar on Thu 12 Nov');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`n9c5b-house-max-${width}${dark ? '-dark' : ''}.png`),
      fullPage: true,
    });

    await max.getByRole('button', { name: MAX_CHANGE }).click();
    await maxSheet(page).getByLabel(MAX_LABEL).fill('0');
    await maxSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText('Trainees on Max at a time is now 0, so Max is closed.'),
    ).toBeVisible();
    await expect(value).toHaveText('0');

    await max.getByRole('button', { name: MAX_CHANGE }).click();
    await maxSheet(page).getByLabel(MAX_LABEL).fill('');
    await maxSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText('Trainees on Max at a time is now empty, so Max is closed.'),
    ).toBeVisible();
    await expect(value).toHaveText('Empty');
    await expect(page.getByText('sign-up is closed')).toHaveCount(0);
    expect(record.puts).toEqual([
      { setting: 'MaxPlaces', body: { value: '6', expectedVersion: 0 } },
      { setting: 'MaxPlaces', body: { value: '0', expectedVersion: 1 } },
      { setting: 'MaxPlaces', body: { value: null, expectedVersion: 2 } },
    ]);
  });
}

// The trainee fix plan's T10a and T10b (D9): Free's routines, last as the server lists them, built switched off.
const ROUTINES_LABEL = 'Routines on Free';
const ROUTINES_CHANGE = 'Change the number of routines on Free';
const ROUTINES_HELP =
  'Routines a trainee on Free may keep, a whole number from 1 to 50. Empty keeps routines switched off for every trainee. A paid plan keeps up to 50.';
const routinesSheet = (page: Page) =>
  page.getByRole('dialog', { name: ROUTINES_CHANGE, exact: true });

for (const [width, dark] of [
  [390, false],
  [1440, false],
  [390, true],
] as const) {
  test(`routines on Free at ${width}px${dark ? ' in dark mode' : ''} is set in its sheet, and empty switches routines off (T10b)`, async ({
    page,
  }) => {
    const record = await openHouse(page, width, {
      dark,
      record: new HouseRecord({ settings: allSettings() }),
    });
    const routines = settingRow(page, 'RoutinesOnFree');
    const value = routines.locator('[data-value]');
    await expect(routines.locator('strong')).toHaveText(ROUTINES_LABEL);
    await expect(value).toHaveText('Empty');
    await expect(routines.locator('[data-changed]')).toHaveText('Never set');
    if (dark) await expectDark(page);
    await expectNoHorizontalOverflow(page);
    await axe(page);

    await routines.getByRole('button', { name: ROUTINES_CHANGE }).click();
    const sheet = routinesSheet(page);
    const number = sheet.getByLabel(ROUTINES_LABEL);
    await expect(sheet).toContainText(ROUTINES_HELP);
    await expect(number).toHaveAttribute('min', '1');
    await expect(number).toHaveAttribute('max', '50');
    // 0 is no number of routines: the sheet says why and sends nothing.
    await number.fill('0');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(
      sheet.getByText('Enter a whole number of routines from 1 to 50, or leave it empty.'),
    ).toBeVisible();
    expect(record.puts).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`t10b-house-routines-sheet-${width}${dark ? '-dark' : ''}.png`),
    });

    await number.fill('3');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Routines on Free is now 3.')).toBeVisible();
    await expect(value).toHaveText('3');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`t10b-house-routines-${width}${dark ? '-dark' : ''}.png`),
      fullPage: true,
    });

    await routines.getByRole('button', { name: ROUTINES_CHANGE }).click();
    await routinesSheet(page).getByLabel(ROUTINES_LABEL).fill('');
    await routinesSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText('Routines on Free is now empty, so routines are switched off.'),
    ).toBeVisible();
    await expect(value).toHaveText('Empty');
    expect(record.puts).toEqual([
      { setting: 'RoutinesOnFree', body: { value: '3', expectedVersion: 0 } },
      { setting: 'RoutinesOnFree', body: { value: null, expectedVersion: 1 } },
    ]);
  });
}

test('routines on Free and its sheet reflow at 200% text on a phone (T10b)', async ({ page }) => {
  await openHouse(page, 390, { record: new HouseRecord({ settings: allSettings() }) });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const routines = settingRow(page, 'RoutinesOnFree');
  await routines.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: test.info().outputPath('t10b-house-routines-200.png'),
    fullPage: true,
  });
  await routines.getByRole('button', { name: ROUTINES_CHANGE }).click();
  await expect(routinesSheet(page)).toContainText(ROUTINES_HELP);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('t10b-house-routines-sheet-200.png') });
});

// The trainee fix plan's T11a and T11b (D4): exercises of one's own, last as the server lists them, built switched off.
const OWN_LABEL = 'Exercises of one’s own';
const OWN_CHANGE = 'Change the number of exercises of one’s own';
const OWN_HELP =
  'How many exercises of their own a trainee keeps, a whole number from 1 to 50, the same on every plan. Empty keeps them switched off for every trainee.';
const ownSheet = (page: Page) => page.getByRole('dialog', { name: OWN_CHANGE, exact: true });

for (const [width, dark] of [
  [390, false],
  [1440, false],
  [390, true],
] as const) {
  test(`exercises of one’s own at ${width}px${dark ? ' in dark mode' : ''} is set in its sheet, and empty switches them off (T11b)`, async ({
    page,
  }) => {
    const record = await openHouse(page, width, {
      dark,
      record: new HouseRecord({ settings: allSettings() }),
    });
    const own = settingRow(page, 'OwnExercisesPerTrainee');
    const value = own.locator('[data-value]');
    await expect(own.locator('strong')).toHaveText(OWN_LABEL);
    await expect(value).toHaveText('Empty');
    await expect(own.locator('[data-changed]')).toHaveText('Never set');
    if (dark) await expectDark(page);
    await expectNoHorizontalOverflow(page);
    await axe(page);

    await own.getByRole('button', { name: OWN_CHANGE }).click();
    const sheet = ownSheet(page);
    const number = sheet.getByLabel(OWN_LABEL);
    await expect(sheet).toContainText(OWN_HELP);
    await expect(number).toHaveAttribute('min', '1');
    await expect(number).toHaveAttribute('max', '50');
    await number.fill('51');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(
      sheet.getByText('Enter a whole number of exercises from 1 to 50, or leave it empty.'),
    ).toBeVisible();
    expect(record.puts).toEqual([]);
    await page.screenshot({
      path: test.info().outputPath(`t11b-house-own-sheet-${width}${dark ? '-dark' : ''}.png`),
    });

    await number.fill('7');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Exercises of one’s own is now 7.')).toBeVisible();
    await expect(value).toHaveText('7');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`t11b-house-own-${width}${dark ? '-dark' : ''}.png`),
      fullPage: true,
    });

    await own.getByRole('button', { name: OWN_CHANGE }).click();
    await ownSheet(page).getByLabel(OWN_LABEL).fill('');
    await ownSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(
      page.getByText('Exercises of one’s own is now empty, so no trainee can add or pick one.'),
    ).toBeVisible();
    await expect(value).toHaveText('Empty');
    expect(record.puts).toEqual([
      { setting: 'OwnExercisesPerTrainee', body: { value: '7', expectedVersion: 0 } },
      { setting: 'OwnExercisesPerTrainee', body: { value: null, expectedVersion: 1 } },
    ]);
  });
}

test('exercises of one’s own and its sheet reflow at 200% text on a phone (T11b)', async ({
  page,
}) => {
  await openHouse(page, 390, { record: new HouseRecord({ settings: allSettings() }) });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const own = settingRow(page, 'OwnExercisesPerTrainee');
  await own.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: test.info().outputPath('t11b-house-own-200.png'),
    fullPage: true,
  });
  await own.getByRole('button', { name: OWN_CHANGE }).click();
  await expect(ownSheet(page)).toContainText(OWN_HELP);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('t11b-house-own-sheet-200.png') });
});

// The trainee fix plan's CX02b (D11): how a trainee waiting on money or holding a paid plan reaches TB Gym.
const WHATSAPP_LABEL = 'TB Gym’s WhatsApp number';
const WHATSAPP_CHANGE = 'Change TB Gym’s WhatsApp number';
const WHATSAPP_HELP =
  'The number people see on /train while sign-up is open or full, and every trainee sees on Membership, the plan sheets, Me and Get help, for questions about joining and paying. Use TB Gym’s WhatsApp Business number, never a personal phone, in international form, such as +96170123456. Empty shows it nowhere.';
const WHATSAPP_REASON =
  'Enter the WhatsApp number in international form, such as +96170123456, or leave it empty, which shows it nowhere.';
const HOURS_LABEL = 'WhatsApp hours';
const HOURS_CHANGE = 'Change the WhatsApp hours';
const HOURS_HELP =
  'When TB Gym answers there, as people read it beside the number, such as “Mon to Sat, 9:00 to 18:00”. One line, 80 characters at most. Empty shows the number alone.';
const whatsAppSheet = (page: Page) =>
  page.getByRole('dialog', { name: WHATSAPP_CHANGE, exact: true });
const hoursSheet = (page: Page) => page.getByRole('dialog', { name: HOURS_CHANGE, exact: true });

for (const width of [390, 1440]) {
  test(`the WhatsApp number and its hours at ${width}px are set in their sheets, the number in international form, and emptied with what then shows (CX02b, CX30)`, async ({
    page,
  }) => {
    const record = await openHouse(page, width, {
      record: new HouseRecord({ settings: allSettings() }),
    });
    const whatsApp = settingRow(page, 'ContactWhatsApp');
    const hours = settingRow(page, 'ContactWhatsAppHours');
    const number = whatsApp.locator('[data-value]');
    const when = hours.locator('[data-value]');
    await expect(whatsApp.locator('strong')).toHaveText(WHATSAPP_LABEL);
    await expect(hours.locator('strong')).toHaveText(HOURS_LABEL);
    await expect(number).toHaveText('Empty');
    await expect(when).toHaveText('Empty');
    await expect(whatsApp.locator('[data-changed]')).toHaveText('Never set');
    await expect(hours.locator('[data-changed]')).toHaveText('Never set');
    await expectNoHorizontalOverflow(page);
    await axe(page);

    // The number: a phone's number pad, read left to right, with room for the spaces the server drops.
    await whatsApp.getByRole('button', { name: WHATSAPP_CHANGE }).click();
    const sheet = whatsAppSheet(page);
    const numberBox = sheet.getByLabel(WHATSAPP_LABEL);
    await expect(sheet.locator('[data-in-force]')).toHaveText('In force now: Empty · Never set');
    await expect(sheet).toContainText(WHATSAPP_HELP);
    await expect(numberBox).toHaveAttribute('type', 'text');
    await expect(numberBox).toHaveAttribute('inputmode', 'tel');
    await expect(numberBox).toHaveAttribute('dir', 'ltr');
    await expect(numberBox).toHaveAttribute('maxlength', '24');

    // With no +, it is not in international form: the sheet says so under the box and sends nothing.
    await numberBox.fill('96170123456');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet.getByText(WHATSAPP_REASON)).toBeVisible();
    await expect(numberBox).toHaveAttribute('aria-invalid', 'true');
    await expect(numberBox).toBeFocused();
    expect(record.puts).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await axe(page);

    await numberBox.fill('+961 70 123 456');
    await expect(sheet.getByText(WHATSAPP_REASON)).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('TB Gym’s WhatsApp number is now +96170123456.')).toBeVisible();
    await expect(number).toHaveText('+96170123456');
    await expect(number).toHaveAttribute('dir', 'ltr');
    await expect(number).toHaveAttribute('translate', 'no');
    await expect(whatsApp.locator('[data-changed]')).toHaveText(
      'Changed by Ziad Matar on Thu 12 Nov',
    );

    // The hours: a keyboard of letters, one line read the way it is typed.
    await hours.getByRole('button', { name: HOURS_CHANGE }).click();
    const hoursBox = hoursSheet(page).getByLabel(HOURS_LABEL);
    await expect(hoursSheet(page)).toContainText(HOURS_HELP);
    await expect(hoursBox).toHaveAttribute('type', 'text');
    await expect(hoursBox).toHaveAttribute('inputmode', 'text');
    await expect(hoursBox).toHaveAttribute('dir', 'auto');
    await expect(hoursBox).toHaveAttribute('maxlength', '80');
    await hoursBox.fill('Mon to Sat, 9:00 to 18:00');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await hoursSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('WhatsApp hours is now Mon to Sat, 9:00 to 18:00.')).toBeVisible();
    await expect(when).toHaveText('Mon to Sat, 9:00 to 18:00');
    await expect(when).toHaveAttribute('dir', 'auto');
    await expect(when).not.toHaveAttribute('translate');
    await expectNoHorizontalOverflow(page);
    await axe(page);

    // Emptied, each says what then shows (CX30).
    await hours.getByRole('button', { name: HOURS_CHANGE }).click();
    await hoursSheet(page).getByLabel(HOURS_LABEL).fill('');
    await hoursSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText('WhatsApp hours is now empty, so the number shows alone.'),
    ).toBeVisible();
    await expect(when).toHaveText('Empty');
    await expect(when).not.toHaveAttribute('dir');

    await whatsApp.getByRole('button', { name: WHATSAPP_CHANGE }).click();
    await expect(whatsAppSheet(page).getByLabel(WHATSAPP_LABEL)).toHaveValue('+96170123456');
    await whatsAppSheet(page).getByLabel(WHATSAPP_LABEL).fill('');
    await whatsAppSheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(
      page.getByText('TB Gym’s WhatsApp number is now empty, so it shows nowhere.'),
    ).toBeVisible();
    await expect(number).toHaveText('Empty');
    await expect(number).not.toHaveAttribute('dir');
    expect(record.puts).toEqual([
      { setting: 'ContactWhatsApp', body: { value: '+961 70 123 456', expectedVersion: 0 } },
      {
        setting: 'ContactWhatsAppHours',
        body: { value: 'Mon to Sat, 9:00 to 18:00', expectedVersion: 0 },
      },
      { setting: 'ContactWhatsAppHours', body: { value: null, expectedVersion: 1 } },
      { setting: 'ContactWhatsApp', body: { value: null, expectedVersion: 1 } },
    ]);
  });
}

// The trainee fix plan's CX19c (Q2 (a)): TB Gym's coach on the card, last as the server lists them, never set.
const coachCardSettings = (): SettingView[] => [
  ...allSettings(),
  ...(['CoachCardName', 'CoachCardLineOne', 'CoachCardLineTwo'] as const).map((setting) => ({
    setting,
    value: null,
    version: 0,
    changedAtUtc: null,
    changedByUserId: null,
    changedByName: null,
  })),
];
const COACH_NAME_LABEL = 'Coach on the card: first name';
const COACH_NAME_CHANGE = 'Change the coach’s first name on the card';
const COACH_NAME_HELP =
  'The first name trainees read on TB Gym’s coach card and as “by {name}” under each program. Fill it only once the coach has agreed to a public photo and name. Empty shows no card.';
const COACH_NAME_REASON =
  'Enter the coach’s first name on one line, 40 characters at most, or leave it empty, which shows no card.';
const COACH_LINE_LABEL = 'Coach on the card: first line';
const COACH_LINE_CHANGE = 'Change the card’s first line';
const COACH_LINE_TWO_LABEL = 'Coach on the card: second line';
const COACH_LINE_TWO_CHANGE = 'Change the card’s second line';
const coachSheet = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

test.describe('TB Gym’s coach card, a refused line included', () => {
  // The server's refusal of a certificate's words is a 400 the browser logs on its own (CX19c).
  test.use({
    allowedConsoleErrors: {
      patterns: [/status of 400 .*\/api\/platform-admin\/house\/settings\/CoachCardLine/],
    },
  });

  for (const width of [390, 1440]) {
    test(`the coach card’s first name and two lines at ${width}px are set in their sheets, a certificate’s words refused under the box, and emptied with what trainees then see (CX19c)`, async ({
      page,
    }) => {
      const record = await openHouse(page, width, {
        record: new HouseRecord({ settings: coachCardSettings() }),
      });
      const rows = page.locator('[data-settings] li[data-setting]');
      await expect(rows.nth(-3)).toHaveAttribute('data-setting', 'CoachCardName');
      await expect(rows.nth(-2)).toHaveAttribute('data-setting', 'CoachCardLineOne');
      await expect(rows.last()).toHaveAttribute('data-setting', 'CoachCardLineTwo');
      const name = settingRow(page, 'CoachCardName');
      const lineOne = settingRow(page, 'CoachCardLineOne');
      const lineTwo = settingRow(page, 'CoachCardLineTwo');
      await expect(name.locator('strong')).toHaveText(COACH_NAME_LABEL);
      await expect(lineOne.locator('strong')).toHaveText(COACH_LINE_LABEL);
      await expect(lineTwo.locator('strong')).toHaveText(COACH_LINE_TWO_LABEL);
      for (const row of [name, lineOne, lineTwo]) {
        await expect(row.locator('[data-value]')).toHaveText('Empty');
        await expect(row.locator('[data-changed]')).toHaveText('Never set');
      }
      await expectNoHorizontalOverflow(page);
      await axe(page);

      // The first name: 41 characters are refused under the box before anything is sent.
      await name.getByRole('button', { name: COACH_NAME_CHANGE }).click();
      const nameSheet = coachSheet(page, COACH_NAME_CHANGE);
      const nameBox = nameSheet.getByLabel(COACH_NAME_LABEL);
      await expect(nameSheet.locator('[data-in-force]')).toHaveText(
        'In force now: Empty · Never set',
      );
      await expect(nameSheet).toContainText(COACH_NAME_HELP);
      await expect(nameBox).toHaveAttribute('maxlength', '40');
      await expect(nameBox).toHaveAttribute('dir', 'auto');
      await nameBox.evaluate((input: HTMLInputElement) => input.removeAttribute('maxlength'));
      await nameBox.fill('R'.repeat(41));
      await nameSheet.getByRole('button', { name: 'Save' }).click();
      await expect(nameSheet.getByText(COACH_NAME_REASON)).toBeVisible();
      await expect(nameBox).toHaveAttribute('aria-invalid', 'true');
      expect(record.puts).toEqual([]);
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`cx19c-house-coach-name-sheet-${width}.png`),
      });

      await nameBox.fill('  Rami ');
      await nameSheet.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByText('Coach on the card: first name is now Rami.')).toBeVisible();
      await expect(name.locator('[data-value]')).toHaveText('Rami');

      // The first line: a certificate's words come back refused, in the server's words, under the box.
      await lineOne.getByRole('button', { name: COACH_LINE_CHANGE }).click();
      const lineSheet = coachSheet(page, COACH_LINE_CHANGE);
      const lineBox = lineSheet.getByLabel(COACH_LINE_LABEL);
      await expect(lineBox).toHaveAttribute('maxlength', '120');
      await lineBox.fill('Licensed personal trainer');
      await lineSheet.getByRole('button', { name: 'Save' }).click();
      await expect(lineSheet.getByText(COACH_WORDS_REFUSAL)).toBeVisible();
      await expect(lineBox).toHaveValue('Licensed personal trainer');
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`cx19c-house-coach-line-refused-${width}.png`),
      });
      await lineBox.fill('Personal trainer since 2015');
      await lineSheet.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(lineOne.locator('[data-value]')).toHaveText('Personal trainer since 2015');

      await lineTwo.getByRole('button', { name: COACH_LINE_TWO_CHANGE }).click();
      await coachSheet(page, COACH_LINE_TWO_CHANGE)
        .getByLabel(COACH_LINE_TWO_LABEL)
        .fill('I write every block around the lifts you already know.');
      await coachSheet(page, COACH_LINE_TWO_CHANGE).getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(lineTwo.locator('[data-value]')).toHaveText(
        'I write every block around the lifts you already know.',
      );
      await expectNoHorizontalOverflow(page);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`cx19c-house-coach-${width}.png`),
        fullPage: true,
      });

      // Emptied, each says what trainees then see.
      await lineOne.getByRole('button', { name: COACH_LINE_CHANGE }).click();
      await coachSheet(page, COACH_LINE_CHANGE).getByLabel(COACH_LINE_LABEL).fill('');
      await coachSheet(page, COACH_LINE_CHANGE).getByRole('button', { name: 'Save' }).click();
      await expect(
        page.getByText(
          'Coach on the card: first line is now empty, so the coach card leaves it out.',
        ),
      ).toBeVisible();
      await name.getByRole('button', { name: COACH_NAME_CHANGE }).click();
      await coachSheet(page, COACH_NAME_CHANGE).getByLabel(COACH_NAME_LABEL).fill('');
      await coachSheet(page, COACH_NAME_CHANGE).getByRole('button', { name: 'Save' }).click();
      await expect(
        page.getByText(
          'Coach on the card: first name is now empty, so trainees see no coach card.',
        ),
      ).toBeVisible();
      await expect(name.locator('[data-value]')).toHaveText('Empty');
      expect(record.puts).toEqual([
        { setting: 'CoachCardName', body: { value: 'Rami', expectedVersion: 0 } },
        {
          setting: 'CoachCardLineOne',
          body: { value: 'Licensed personal trainer', expectedVersion: 0 },
        },
        {
          setting: 'CoachCardLineOne',
          body: { value: 'Personal trainer since 2015', expectedVersion: 0 },
        },
        {
          setting: 'CoachCardLineTwo',
          body: {
            value: 'I write every block around the lifts you already know.',
            expectedVersion: 0,
          },
        },
        { setting: 'CoachCardLineOne', body: { value: null, expectedVersion: 1 } },
        { setting: 'CoachCardName', body: { value: null, expectedVersion: 1 } },
      ]);
    });
  }
});

test('Platform billing’s House link opens the page, and its own link leads back', async ({
  page,
}) => {
  await openHouse(page, 1440, { path: '/admin/billing' });
  await expect(page.getByRole('heading', { name: 'Platform billing', level: 1 })).toBeVisible();
  const links = page.locator('.top-actions a');
  await expect(links).toHaveText(['Legal documents', 'Coaches', 'House']);
  await page.locator('.top-actions').getByRole('link', { name: 'House', exact: true }).click();

  await expect(page).toHaveURL('/admin/house');
  await expect(heading(page)).toBeFocused();
  await expect(settingRow(page, 'SignUpsPerWeek').locator('[data-value]')).toHaveText('23');
  await page.locator('a[data-back]').click();
  await expect(page).toHaveURL('/admin/billing');
  await expect(page.getByRole('heading', { name: 'Platform billing', level: 1 })).toBeVisible();
});

test('Browser Back with a number typed in the sheet asks Discard this change? first, and Keep editing keeps it', async ({
  page,
}) => {
  const record = await openHouse(page, 1440, { path: '/admin/billing' });
  // Reached by a link: Back from a page opened by its address leaves the app, past the router's guard.
  await page.locator('.top-actions').getByRole('link', { name: 'House', exact: true }).click();
  await expect(heading(page)).toBeFocused();
  await settingRow(page, 'SignUpsPerWeek')
    .getByRole('button', { name: 'Change new sign-ups a week' })
    .click();
  const sheet = sheetOf(page);
  await box(sheet).fill('31');

  await page.goBack();
  const question = page.getByRole('dialog', { name: 'Discard this change?' });
  await expect(question).toContainText('Close without saving? What you typed will be lost.');
  await expect(question.getByRole('button', { name: 'Discard', exact: true })).toBeVisible();
  await question.getByRole('button', { name: 'Keep editing' }).click();

  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL('/admin/house');
  await expect(sheet).toBeVisible();
  await expect(box(sheet)).toHaveValue('31');
  expect(record.puts).toEqual([]);
});

test('the page and its sheet reflow at 200% text on a phone', async ({ page }) => {
  await openHouse(page, 390);
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  await expect(settingRow(page, 'MinimumSignUpAge').locator('[data-value]')).toHaveText('19');
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('n9a2-house-200.png'), fullPage: true });

  await settingRow(page, 'SignUpsPerWeek')
    .getByRole('button', { name: 'Change new sign-ups a week' })
    .click();
  await expect(sheetOf(page).locator('[data-in-force]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('n9a2-house-sheet-200.png') });
});

test('trainees on Max at a time and its sheet reflow at 200% text on a phone (N9c5b)', async ({
  page,
}) => {
  await openHouse(page, 390, { record: new HouseRecord({ settings: allSettings() }) });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const max = settingRow(page, 'MaxPlaces');
  await expect(max.locator('strong')).toHaveText(MAX_LABEL);
  await max.scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({
    path: test.info().outputPath('n9c5b-house-max-200.png'),
    fullPage: true,
  });

  await max.getByRole('button', { name: MAX_CHANGE }).click();
  await expect(maxSheet(page)).toContainText(MAX_HELP);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: test.info().outputPath('n9c5b-house-max-sheet-200.png') });
});
