import type { Page } from '@playwright/test';
import {
  acceptLegalDocuments,
  api,
  expect,
  requireLive,
  signIn,
  test,
  uniqueEmail,
} from './support';

/**
 * TB Gym's own sign-up from end to end (trainee fix plan T2b, on T2a's API): the form asks a name, an email
 * and a date of birth and nothing more; the emailed link opens a page that confirms nothing until the person
 * chooses a password there; confirming signs them in on Today in TB Gym's space. The house's sign-up opens
 * only once a platform admin fills its settings, so the admin comes from the environment, as in
 * platform-admin-payment.e2e.ts; without it the file is skipped. A fresh demo's house has room, and the
 * admin makes sure of it: the week's places are set one above the ones taken. Sign-up also stays closed
 * while the house's exercise library is empty (T4), and a fresh demo's house holds no exercise, so its
 * owner adds one first. Confirming lands on Today, which hands the new trainee to the first run (CX13c): the house
 * offers a program to start here, its owner listing one before the sign-up when none is (the first run is due only
 * then), and the trainee answers the questions, opens their week and is back on Today, which a fresh browser opens
 * again with no first run.
 */
requireLive();

const ADMIN_EMAIL = process.env['TB_GYM_LIVE_ADMIN_EMAIL'];
const ADMIN_PASSWORD = process.env['TB_GYM_LIVE_ADMIN_PASSWORD'];
/** Twelve characters or more, not on the list of common passwords, and nothing of the email's name. */
const PASSWORD = 'cedar and sea at dawn';

interface HouseView {
  readonly settings: readonly { setting: string; value: string | null; version: unknown }[];
  readonly signUp: { readonly signUpsThisWeek: number } | null;
}

/** The house's owner in the demo (demo-workspace.ps1), signed in with the demo's password. */
const HOUSE_OWNER_EMAIL = 'nadim@tbgym.example';

/** An exercise for the house's library, as a coach adds one, when the library holds none yet. */
const GOBLET_SQUAT = {
  name: 'Goblet squat',
  instructions: 'Hold the weight at your chest, sit down between your heels, stand up.',
  equipment: 'Dumbbell',
  movementPattern: 'Squat',
  classification: 'Strength',
  muscles: [{ muscle: 'Quadriceps', role: 'Primary' }],
  tags: [],
  alternatives: [],
  mediaAssetIds: [],
};

/**
 * The house's library holds an exercise in use: read first, since a name is unique in a space. Answers the house and
 * an exercise of its library, for a program to start here.
 */
async function exerciseInTheHouse(owner: Page): Promise<{ tenantId: string; exerciseId: string }> {
  const spaces = await api<{ tenantId: string; isHouse?: boolean }[]>(owner, 'GET', '/api/tenants');
  expect(spaces.status).toBe(200);
  const house = spaces.body.find((space) => space.isHouse === true);
  expect(house, `${HOUSE_OWNER_EMAIL} is a member of the house`).toBeDefined();
  const tenantId = house!.tenantId;
  const library = await api<{ items?: { id: string }[] }>(owner, 'GET', '/api/exercises', {
    tenantId,
  });
  expect(library.status).toBe(200);
  const first = library.body.items?.[0];
  if (first) return { tenantId, exerciseId: first.id };
  const made = await api<{ id: string }>(owner, 'POST', '/api/exercises', {
    body: GOBLET_SQUAT,
    tenantId,
  });
  expect([200, 201], `exercise ${JSON.stringify(made.body)}`).toContain(made.status);
  return { tenantId, exerciseId: made.body.id };
}

/**
 * A program the first run can start (CX13a's StarterMatch, CX19a's facts): three weeks of two days, its weights by
 * feel, listed Start here at a gym for people new to it. A fresh demo's house lists none, so its owner publishes one
 * before anyone signs up: the first run is due only while the house offers one (CX13a), and /train's words promise
 * that week (CX13d).
 */
async function starterInTheHouse(owner: Page, tenantId: string, exerciseId: string): Promise<void> {
  const offered = await api<{ startsHere: boolean; isOffered: boolean }[]>(
    owner,
    'GET',
    '/api/training/house-programs',
    { tenantId },
  );
  expect(offered.status).toBe(200);
  if (offered.body.some((listing) => listing.startsHere && listing.isOffered)) return;
  const sets = [0, 1, 2].map((position) => ({
    position,
    setType: 'Normal',
    repetitionsMinimum: 8,
    repetitionsMaximum: 10,
    loadStrategy: 'None',
    directLoad: null,
    loadUnit: null,
    percentageWorkingMax: null,
    targetRpe: null,
    targetRir: null,
    exertionDisplayPreference: 'Rpe',
    restSeconds: 90,
    tempo: null,
    coachNotes: null,
    manualLoadOverride: null,
  }));
  const move = {
    exerciseId,
    position: 0,
    isMainLift: false,
    modificationPolicy: 'Locked',
    coachNotes: null,
    approvedAlternativeExerciseIds: [],
    sets,
  };
  const content = {
    name: 'Live Starter',
    description: 'Two full-body days a week, no maxes needed.',
    weeks: [1, 2, 3].map((week) => ({
      label: `Week ${week}`,
      isPublished: true,
      sessions: [
        { name: 'Day A', dayOffset: 0, coachNotes: null, exercises: [move] },
        { name: 'Day B', dayOffset: 3, coachNotes: null, exercises: [move] },
      ],
    })),
  };
  const draft = await api<{ id: string; version: unknown }>(
    owner,
    'POST',
    '/api/training/program-drafts',
    {
      tenantId,
      body: { templateId: null, sourceVersionId: null, templateVersionNumber: null, content },
    },
  );
  expect(draft.status, `draft ${JSON.stringify(draft.body)}`).toBe(200);
  const published = await api<{ templateId: string }>(
    owner,
    'POST',
    `/api/training/program-drafts/${draft.body.id}/publish`,
    { tenantId, body: { version: draft.body.version, replaceNewer: false } },
  );
  expect(published.status, `publish ${JSON.stringify(published.body)}`).toBe(200);
  const listed = await api(
    owner,
    'PUT',
    `/api/training/templates/${published.body.templateId}/house-listing`,
    {
      tenantId,
      body: {
        suits: 'New to the gym, two days a week.',
        promise: 'Three weeks, two days a week.',
        minutesPerSession: 45,
        level: 'NewToTheGym',
        place: 'Gym',
        startsHere: true,
        shelfOrder: null,
      },
    },
  );
  expect(listed.status, `listing ${JSON.stringify(listed.body)}`).toBe(200);
}

async function setting(admin: Page, name: string, value: string): Promise<void> {
  const house = await api<HouseView>(admin, 'GET', '/api/platform-admin/house');
  const current = house.body.settings.find((item) => item.setting === name);
  if (current?.value === value) return;
  const put = await api(admin, 'PUT', `/api/platform-admin/house/settings/${name}`, {
    body: { value, expectedVersion: current?.version ?? null },
  });
  expect(put.status, `${name} ${JSON.stringify(put.body)}`).toBe(200);
}

test('a visitor signs up with six fields, fixes a wrong address, chooses a password in one box on the confirm page and lands on Today', async ({
  browser,
  page,
}) => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    'Set TB_GYM_LIVE_ADMIN_EMAIL and TB_GYM_LIVE_ADMIN_PASSWORD to a platform admin.',
  );
  const adminContext = await browser.newContext({
    baseURL: process.env['TB_GYM_LIVE_URL'],
    timezoneId: 'Asia/Beirut',
  });
  const admin = await adminContext.newPage();
  await signIn(admin, ADMIN_EMAIL as string, ADMIN_PASSWORD);
  await setting(admin, 'MinimumSignUpAge', '18');
  const house = await api<HouseView>(admin, 'GET', '/api/platform-admin/house');
  await setting(admin, 'SignUpsPerWeek', String((house.body.signUp?.signUpsThisWeek ?? 0) + 1));
  await adminContext.close();

  const ownerContext = await browser.newContext({
    baseURL: process.env['TB_GYM_LIVE_URL'],
    timezoneId: 'Asia/Beirut',
  });
  const owner = await ownerContext.newPage();
  await signIn(owner, HOUSE_OWNER_EMAIL);
  const { tenantId, exerciseId } = await exerciseInTheHouse(owner);
  await starterInTheHouse(owner, tenantId, exerciseId);
  await ownerContext.close();

  const status = await page.request.get('/api/auth/register/trainee');
  expect(status.status()).toBe(200);
  expect(((await status.json()) as { status: string }).status).toBe('Open');

  const email = uniqueEmail('trainee');
  // A first try with a mistyped address, put right with Fix it (CX07b).
  const typo = uniqueEmail('trainee-typo');
  // From the page a visitor meets first (trainee fix plan CX06a, phase B's words since CX13d): Start free
  // opens the form, and the first run follows the password.
  await page.goto('/train');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first week, in a minute.');
  await expect(page.locator('[data-clock]')).toBeVisible();
  await page.getByRole('link', { name: 'Start free' }).click();
  await expect(page).toHaveURL('/train/sign-up');
  await page.getByLabel('First name').fill('Rana');
  await page.getByLabel('Last name').fill('Live');
  await page.getByLabel('Email').fill(typo);
  await page.getByLabel('Day', { exact: true }).fill('14');
  await page.getByLabel('Month', { exact: true }).fill('2');
  await page.getByLabel('Year', { exact: true }).fill('1998');
  // No password and no box on the form: both wait for the proven mailbox.
  await expect(page.getByLabel('Password')).toHaveCount(0);
  await expect(page.locator('fieldset[data-legal]')).toHaveCount(0);

  // The form waits out its three seconds by itself, so the answer that counts is the 202.
  const accepted = () =>
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/auth/register/trainee') &&
        response.request().method() === 'POST' &&
        response.status() === 202,
      { timeout: 30_000 },
    );
  await Promise.all([accepted(), page.getByRole('button', { name: 'Email me the link' }).click()]);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Check your email.');
  await expect(
    page.getByText(`We sent a link to ${typo}. It works once, for one day.`),
  ).toBeVisible();
  // The answer outlives a reload, and the address never enters the page's own.
  await expect(page).toHaveURL(/\/train\/sign-up\?sent=1$/);
  // The form's own link went just now, so Send it again rests two minutes with the time left on it.
  const resend = page.getByRole('button', { name: 'Send it again' });
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveText(/^Send it again\s+in [12]:\d\d$/);

  // Wrong address: Fix it brings the form back with everything typed kept.
  await page.getByRole('button', { name: 'Fix it' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Create your account.');
  await expect(page.getByLabel('First name')).toHaveValue('Rana');
  await expect(page.getByLabel('Year', { exact: true })).toHaveValue('1998');
  await expect(page.getByLabel('Email')).toHaveValue(typo);
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.getByLabel('Email').fill(email);
  const [registered] = await Promise.all([
    accepted(),
    page.getByRole('button', { name: 'Email me the link' }).click(),
  ]);
  await expect(
    page.getByText(`We sent a link to ${email}. It works once, for one day.`),
  ).toBeVisible();
  const body = (await registered.json()) as { developmentConfirmationUrl: string | null };
  test.skip(
    !body.developmentConfirmationUrl,
    'The API returned no development confirmation link (a production mail provider sends it).',
  );

  // Opening the link spends nothing and confirms nothing: it asks for the password.
  await page.goto(body.developmentConfirmationUrl as string);
  // It names the address (CX07b), and asks for the password once.
  await expect(
    page.getByText(`Choose a password for ${email}. You’ll use it to sign in.`),
  ).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(1);
  // Q8 (CX08b): kept signed in on this phone unless unticked.
  await expect(page.getByLabel('Keep me signed in on this phone')).toBeChecked();
  await acceptLegalDocuments(page);
  const password = page.getByLabel('Password', { exact: true });
  await password.fill(PASSWORD);
  // Enter in the password field sends the form.
  await password.press('Enter');

  // Today hands the new trainee to the first run, in place of its own entry (CX13c).
  await page.waitForURL((url) => url.pathname === '/start', { timeout: 30_000 });
  expect(page.url()).not.toContain('code=');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText('How do you want to start?', { timeout: 30_000 });
  await expect(page.locator('app-client-tabs')).toHaveCount(0);
  // The house offers the program to start here its owner listed before the sign-up.
  const run = await api<{ freeStarter: unknown }>(page, 'GET', '/api/client-profile/me/first-run', {
    tenantId,
  });
  expect(run.status).toBe(200);
  expect(run.body.freeStarter).not.toBeNull();

  await page.locator('[data-way="follow"]').click();
  await expect(heading).toHaveText('How long have you trained?');
  await page.getByRole('button', { name: 'Never, or not for years', exact: true }).click();
  // Where they train is asked only while the house offers a program at home.
  await expect(heading).toHaveText(/Where will you train\?|Which days suit you\?/);
  if ((await heading.textContent())?.includes('Where')) {
    await page.getByRole('button', { name: 'A gym', exact: true }).click();
  }
  await expect(heading).toHaveText('Which days suit you?');
  await page.locator('button.letter[data-day="Monday"]').click();
  await page.locator('button.letter[data-day="Thursday"]').click();
  await page.locator('[data-next]').click();
  await expect(heading).toHaveText('What do you want most?');
  await page.getByRole('button', { name: 'Get stronger', exact: true }).click();
  await expect(heading).toHaveText('Your week.');
  await expect(page.locator('[data-week-card]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-day-open]')).toBeVisible();
  await page.getByRole('button', { name: 'Open my week' }).click();

  // Back on Today: in TB Gym's own space no chip, the word Me under the initials (CX03b2), and no first run.
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
  await expect(page.locator('.today-coach')).toHaveCount(0);
  await expect(page.locator('app-today-first-run')).toHaveCount(0);
  const ended = await api<{ due: boolean; following: unknown }>(
    page,
    'GET',
    '/api/client-profile/me/first-run',
    { tenantId },
  );
  expect(ended.body.due).toBe(false);
  expect(ended.body.following).not.toBeNull();

  // Kept on this phone (CX08b): the sign-in cookie lasts about 30 days, and the phone holds the nameless mark.
  const signInCookie = (await page.context().cookies()).find((cookie) =>
    /^(__Host-)?tb-gym\.auth$/.test(cookie.name),
  );
  expect(signInCookie, 'the sign-in cookie').toBeDefined();
  const daysLeft = (signInCookie!.expires * 1000 - Date.now()) / 86_400_000;
  expect(daysLeft).toBeGreaterThan(29.9);
  expect(daysLeft).toBeLessThan(30.1);
  expect(await page.evaluate(() => localStorage.getItem('tb.kept-signed-in'))).toBe('1');

  // Closing the browser drops its session cookies and keeps the 30-day one: `/` opens Today, not the homepage.
  const kept = (await page.context().cookies()).filter((cookie) => cookie.expires !== -1);
  await page.context().clearCookies();
  await page.context().addCookies(kept);
  await page.goto('/');
  await expect(page.locator('#today-training-heading')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('a.today-me .today-me-word')).toHaveText('Me');
  // The first run has ended: this browser opens Today and stays there.
  await expect(page).toHaveURL(/\/$/);
});
