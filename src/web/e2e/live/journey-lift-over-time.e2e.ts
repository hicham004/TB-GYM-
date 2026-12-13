import type { Locator, Page } from '@playwright/test';
import { ACCOUNTS, api, expect, memberships, requireLive, signIn, test } from './support';
import { biggerText, checkPage, houseExerciseId, houseTenantId, PHONE } from './journey-support';

/**
 * The trainee fix plan's CX48b1 (the walk, phase G's gym floor), journey 4: a lift over time (CX37b), walked live at
 * 360 x 800 on CX48a's demo, read only.
 *
 * - Layal, on Free (CX48a): Progress lists twelve lifts and "Show all 13 lifts", which draws the thirteenth; Back Squat's
 *   page holds its records with no estimate (D10), its line of four workouts by the heaviest weight and its workouts
 *   newest first, a row opening that workout's page and Back coming back to the lift; Back Squat's exercise page has
 *   "Your history", "Last time · {day}" and "See your history", whose page's back link reads "Exercise"; Plank's page,
 *   reached the same way (a hold sets no record, so Progress does not list it), draws the longest hold; the walk's page,
 *   opened by its address (an exercise of one's own has no exercise page), draws its minutes. Back Squat's page once at
 *   200% text, once dark, and its first workout opened by keyboard alone.
 * - Marwan, on Pro (CX46a): Back Squat's page draws the estimate, and the PR's "about … estimated max" is the line's top.
 * - Atlas's Maya, a coach's client: a lift's address answers "This lift isn't in your history here", and Progress holds no
 *   lift links and no "Show all".
 *
 * Nothing is changed: each person is only read.
 */
requireLive();

test.use(PHONE);

interface HistoryRead {
  readonly records: readonly {
    readonly kind: string;
    readonly estimatedMax: number | string | null;
  }[];
  readonly history: {
    readonly items: readonly {
      readonly workoutExecutionId: string;
      readonly estimatedOneRepMax: number | string | null;
      readonly loadUnit: string | null;
    }[];
  };
}

/** Uncaught errors on the page: a real defect, whatever the console says about requests. */
function uncaught(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const liftLinks = (page: Page): Locator => page.locator('[data-lifts] a[data-lift]');
const workoutRows = (page: Page): Locator => page.locator('[data-workout]');

/** Each row of the lift's workouts: its sets in the player's words. */
async function rowSets(page: Page): Promise<string[][]> {
  const rows = await workoutRows(page).all();
  return Promise.all(
    rows.map(async (row) => (await row.locator('.set').allInnerTexts()).map((set) => set.trim())),
  );
}

/** A lift's page drawn: its heading, then its rows. */
async function liftPage(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({ timeout: 30_000 });
  await expect(workoutRows(page).first()).toBeVisible();
}

/** Progress with the lifts drawn (the house's own Progress opens on them, CX42c). */
async function openProgress(page: Page): Promise<void> {
  await page.goto('/progress/dashboard');
  await expect(page.locator('[data-lifts]')).toBeVisible({ timeout: 30_000 });
  await expect(liftLinks(page).first()).toBeVisible({ timeout: 30_000 });
}

test('journey 4 · Layal on Free reads a lift over time: Progress’s twelve lifts and “Show all 13 lifts”, Back Squat’s records, line and workouts with no estimate, its exercise page’s history, Plank’s longest hold and the walk’s minutes; at 200% text, dark and by keyboard (CX37b, D10)', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const crashes = uncaught(page);
  await signIn(page, ACCOUNTS.houseGymFloor);
  const tenantId = await houseTenantId(page);
  const squatId = await houseExerciseId(page, tenantId, 'Back Squat');
  const plankId = await houseExerciseId(page, tenantId, 'Plank');

  await test.step('Progress: twelve lifts, then “Show all 13 lifts” by keyboard draws the thirteenth; no hold, no walk, no estimate', async () => {
    await openProgress(page);
    await expect(liftLinks(page)).toHaveCount(12);
    const twelve = (await liftLinks(page).allInnerTexts()).map((name) => name.trim());
    const all = page.locator('[data-all-lifts]');
    await expect(all).toHaveText('Show all 13 lifts');
    await checkPage(page, 'j4-layal-progress-twelve');
    await all.focus();
    await page.keyboard.press('Enter');
    await expect(liftLinks(page)).toHaveCount(13);
    await expect(all).toHaveCount(0);
    const thirteen = (await liftLinks(page).allInnerTexts()).map((name) => name.trim());
    expect(thirteen.filter((name) => !twelve.includes(name))).toHaveLength(1);
    expect(thirteen).toEqual(expect.arrayContaining(['Back Squat', 'Seated Cable Row']));
    // A hold and a walk set no record (STR-025), and Free shows no estimate (D10).
    expect(thirteen).not.toContain('Plank');
    expect(thirteen).not.toContain('Incline Walk');
    await expect(page.locator('[data-lifts] .record-estimate')).toHaveCount(0);
    await checkPage(page, 'j4-layal-progress-thirteen');
  });

  await test.step('Back Squat’s page: its record with no estimate, a line of four workouts by the heaviest weight, the workouts newest first; a row opens its workout and Back comes back', async () => {
    await liftLinks(page)
      .filter({ hasText: /^Back Squat$/ })
      .click();
    await page.waitForURL((url) => url.pathname === `/progress/lifts/${squatId}`);
    await liftPage(page, 'Back Squat');
    await expect(page.locator('[data-back]')).toHaveText('Progress');
    const records = page.locator('[data-lift-records]');
    await expect(records.getByRole('heading', { name: 'Your records' })).toBeVisible();
    await expect(records.locator('strong').first()).toHaveText('47.5 kg × 8');
    await expect(page.locator('.record-estimate')).toHaveCount(0);
    await expect(page.getByText(/estimated max/i)).toHaveCount(0);
    const line = page.locator('[data-lift-line]');
    await expect(line.getByRole('heading', { level: 2 })).toHaveText('Heaviest weight');
    await expect(line.locator('app-sparkline')).toContainText(
      'Heaviest weight in your last 4 workouts, from 40 kg to 47.5 kg.',
    );
    await expect(line.locator('[data-span]')).toHaveText(/^Your last 4 workouts · .+ to .+$/);
    expect(await rowSets(page)).toEqual([
      ['47.5 kg × 8', '47.5 kg × 8', '47.5 kg × 8'],
      ['45 kg × 8', '45 kg × 8', '45 kg × 8'],
      ['42.5 kg × 8', '42.5 kg × 8', '42.5 kg × 8'],
      ['40 kg × 8', '40 kg × 8', '40 kg × 8'],
    ]);
    await checkPage(page, 'j4-layal-back-squat');

    const newest = workoutRows(page).first();
    const workoutId = (await newest.getAttribute('data-workout'))!;
    await newest.click();
    await page.waitForURL((url) => url.pathname === `/training/workouts/${workoutId}`);
    await expect(page.locator('.set .figures').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.set .figures')).toContainText(['47.5 kg × 8']);
    await checkPage(page, 'j4-layal-workout-from-lift');
    await page.goBack();
    await page.waitForURL((url) => url.pathname === `/progress/lifts/${squatId}`);
    await liftPage(page, 'Back Squat');
  });

  await test.step('Back Squat’s exercise page: “Your history”, “Last time · {day}”, its sets and “See your history”, whose page goes back to “Exercise”', async () => {
    await page.locator('[data-about]').click();
    await page.waitForURL((url) => url.pathname === `/training/pool/${squatId}`);
    const history = page.locator('[data-your-history]');
    await expect(history.getByRole('heading', { name: 'Your history' })).toBeVisible({
      timeout: 30_000,
    });
    await expect(history.locator('.last-time')).toHaveText(/^\s*Last time · \S.*$/);
    await expect(history.locator('.last-set')).toHaveText([
      '47.5 kg × 8',
      '47.5 kg × 8',
      '47.5 kg × 8',
    ]);
    await checkPage(page, 'j4-layal-squat-exercise-page');
    await history.locator('[data-see-history]').click();
    await page.waitForURL(
      (url) =>
        url.pathname === `/progress/lifts/${squatId}` &&
        url.searchParams.get('from') === 'exercise',
    );
    await liftPage(page, 'Back Squat');
    const back = page.locator('[data-back]');
    await expect(back).toHaveText('Exercise');
    await back.click();
    await page.waitForURL((url) => url.pathname === `/training/pool/${squatId}`);
    await expect(page.locator('[data-your-history]')).toBeVisible({ timeout: 30_000 });
  });

  await test.step('Plank’s page from its exercise page: no record, the longest hold drawn, its holds newest first', async () => {
    await page.goto(`/training/pool/${plankId}`);
    const history = page.locator('[data-your-history]');
    await expect(history.locator('.last-set')).toHaveText(
      ['1 min · 5 kg', '45 s · 5 kg', '45 s · 5 kg'],
      { timeout: 30_000 },
    );
    await history.locator('[data-see-history]').click();
    await page.waitForURL((url) => url.pathname === `/progress/lifts/${plankId}`);
    await liftPage(page, 'Plank');
    await expect(page.locator('[data-lift-records]')).toHaveCount(0);
    const line = page.locator('[data-lift-line]');
    await expect(line.getByRole('heading', { level: 2 })).toHaveText('Longest hold');
    await expect(line.locator('app-sparkline')).toContainText(
      'Longest hold in your last 4 workouts, from 30 s to 1 min.',
    );
    expect(await rowSets(page)).toEqual([
      ['1 min · 5 kg', '45 s · 5 kg', '45 s · 5 kg'],
      ['45 s', '45 s', '45 s'],
      ['40 s', '40 s', '40 s'],
      ['30 s', '30 s', '30 s'],
    ]);
    await checkPage(page, 'j4-layal-plank');
  });

  await test.step('the walk’s page by its address: no exercise page, its minutes drawn', async () => {
    const own = await api<{ exercises: { exerciseId: string; name: string }[] }>(
      page,
      'GET',
      '/api/exercise-library/me/own',
      { tenantId },
    );
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    const walk = own.body.exercises.find((item) => item.name === 'Incline Walk');
    expect(walk, 'Layal’s walk').toBeDefined();
    await page.goto(`/progress/lifts/${walk!.exerciseId}`);
    await liftPage(page, 'Incline Walk');
    await expect(page.locator('[data-about]')).toHaveCount(0);
    const line = page.locator('[data-lift-line]');
    await expect(line.getByRole('heading', { level: 2 })).toHaveText('Minutes');
    await expect(line.locator('app-sparkline')).toContainText(
      'Minutes in your last 4 workouts, from 15 min to 25 min.',
    );
    expect(await rowSets(page)).toEqual([['25 min'], ['20 min'], ['20 min'], ['15 min']]);
    await checkPage(page, 'j4-layal-walk');
  });

  await test.step('Back Squat’s page dark, then at 200% text, its newest workout opened by keyboard alone', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`/progress/lifts/${squatId}`);
    await liftPage(page, 'Back Squat');
    await checkPage(page, 'j4-layal-back-squat-dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await biggerText(page);
    await page.goto(`/progress/lifts/${squatId}`);
    await liftPage(page, 'Back Squat');
    await checkPage(page, 'j4-layal-back-squat-200');
    // From the back link, Tab walks the page's links in order to the newest workout's row; Enter opens it.
    const newest = workoutRows(page).first();
    const workoutId = (await newest.getAttribute('data-workout'))!;
    await page.locator('[data-back]').focus();
    let reached = false;
    for (let press = 0; press < 12 && !reached; press++) {
      await page.keyboard.press('Tab');
      reached = await newest.evaluate((row) => row === document.activeElement);
    }
    expect(reached, 'Tab reaches the newest workout’s row').toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.pathname === `/training/workouts/${workoutId}`);
    await expect(page.locator('.set .figures').first()).toBeVisible({ timeout: 30_000 });
    await checkPage(page, 'j4-layal-workout-200');
  });
  expect(crashes).toEqual([]);
});

test('journey 4 · Marwan on Pro reads Back Squat’s page: the estimate drawn, and the PR’s “about … estimated max” is the line’s top (CX37b, L375)', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const crashes = uncaught(page);
  await signIn(page, ACCOUNTS.houseProgramDone);
  const tenantId = await houseTenantId(page);
  const squatId = await houseExerciseId(page, tenantId, 'Back Squat');
  await openProgress(page);
  await expect(liftLinks(page).filter({ hasText: /^Back Squat$/ })).toHaveCount(1);
  await liftLinks(page)
    .filter({ hasText: /^Back Squat$/ })
    .click();
  await page.waitForURL((url) => url.pathname === `/progress/lifts/${squatId}`);
  await liftPage(page, 'Back Squat');

  // The line's top as the page reads it: each workout's highest estimate, the highest of them, in whole kg.
  const read = await api<HistoryRead>(
    page,
    'GET',
    `/api/training/me/exercises/${squatId}/history?skip=0&take=100`,
    { tenantId },
  );
  expect(read.status, JSON.stringify(read.body)).toBe(200);
  const byWorkout = new Map<string, number>();
  for (const item of read.body.history.items) {
    if (item.estimatedOneRepMax === null || item.loadUnit !== 'Kilogram') continue;
    const value = Number(item.estimatedOneRepMax);
    byWorkout.set(
      item.workoutExecutionId,
      Math.max(byWorkout.get(item.workoutExecutionId) ?? 0, value),
    );
  }
  expect(byWorkout.size, 'Back Squat in two workouts or more').toBeGreaterThanOrEqual(2);
  const top = Math.max(...byWorkout.values());
  const pr = read.body.records.find((record) => record.kind === 'StrongestSet');
  expect(pr?.estimatedMax, 'the PR’s estimate').not.toBeNull();
  expect(Number(pr!.estimatedMax)).toBeCloseTo(top, 1);

  const line = page.locator('[data-lift-line]');
  await expect(line.getByRole('heading', { level: 2 })).toHaveText('Estimated max');
  await expect(line.locator('app-sparkline')).toContainText(
    new RegExp(
      `^Estimated max in your last ${byWorkout.size} workouts, from \\d+ kg to \\d+ kg\\.$`,
    ),
  );
  const estimate = page.locator(
    '[data-lift-records] [data-record-kind="StrongestSet"] .record-estimate',
  );
  await expect(estimate).toHaveText(`about ${Math.round(top)} kg estimated max`);
  await checkPage(page, 'j4-marwan-back-squat');
  expect(crashes).toEqual([]);
});

test('journey 4 · Atlas’s Maya, a coach’s client: a lift’s address answers that it isn’t in their history here, and Progress has no lift links (CX37b)', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const crashes = uncaught(page);
  await signIn(page, ACCOUNTS.maya);
  const tenantId = (await memberships(page)).find((space) => space.role === 'Client')!.tenantId;
  // A lift of Maya's own program: still not a page of hers, since the lift's page is TB Gym's own space's alone.
  const today = await api<{
    workouts: { exercises: { actualExerciseId: string }[] }[];
  }>(page, 'GET', '/api/training/me/today', { tenantId });
  expect(today.status, JSON.stringify(today.body)).toBe(200);
  const liftId = today.body.workouts[0]?.exercises[0]?.actualExerciseId;
  expect(liftId, 'a lift in Maya’s program today').toBeTruthy();

  await page.goto(`/progress/lifts/${liftId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'This lift isn’t in your history here' }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Open Progress' })).toBeVisible();
  await checkPage(page, 'j4-maya-lift-not-here');

  const records = page.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith('/personal-records'),
  );
  await page.getByRole('link', { name: 'Open Progress' }).click();
  await page.waitForURL((url) => url.pathname === '/progress/dashboard');
  expect((await records).status()).toBe(200);
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('a[data-lift], a.lift-link')).toHaveCount(0);
  await expect(page.locator('[data-all-lifts]')).toHaveCount(0);
  await checkPage(page, 'j4-maya-progress');
  expect(crashes).toEqual([]);
});
