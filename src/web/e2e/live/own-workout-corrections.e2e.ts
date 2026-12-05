import type { Page } from '@playwright/test';
import { api, endFirstRun, expect, requireLive, signIn, test, uniqueEmail } from './support';

/**
 * A trainee corrects their own workouts (the trainee fix plan's T9c, on T9a's and T9b's routes, decision D5),
 * against the real API and PostgreSQL: a workout started by mistake is discarded from the player and is gone
 * from the record; 800 kg logged for 80 stands as a record until the set is corrected on the workout's page,
 * and then the record follows, since records are worked out on read. The house's sign-up opens only once a
 * platform admin fills its settings, so the admin comes from the environment, as in train-sign-up.e2e.ts;
 * without it the file is skipped. The trainee is signed up through the API, the confirmation link being the
 * development one, and the house's library gets an exercise from its owner when it holds none.
 */
requireLive();

const ADMIN_EMAIL = process.env['TB_GYM_LIVE_ADMIN_EMAIL'];
const ADMIN_PASSWORD = process.env['TB_GYM_LIVE_ADMIN_PASSWORD'];
const PASSWORD = 'cedar and sea at dawn';
const HOUSE_OWNER_EMAIL = 'nadim@tbgym.example';

interface OwnWorkout {
  readonly workoutExecutionId: string;
  readonly version: number | string;
  readonly exercises: readonly {
    readonly performanceId: string;
    readonly sets: readonly { readonly performanceId: string }[];
  }[];
}

async function setting(admin: Page, name: string, value: string): Promise<void> {
  const house = await api<{
    settings: { setting: string; value: string | null; version: unknown }[];
  }>(admin, 'GET', '/api/platform-admin/house');
  const current = house.body.settings.find((item) => item.setting === name);
  if (current?.value === value) return;
  const put = await api(admin, 'PUT', `/api/platform-admin/house/settings/${name}`, {
    body: { value, expectedVersion: current?.version ?? null },
  });
  expect(put.status, `${name} ${JSON.stringify(put.body)}`).toBe(200);
}

/** The house's library holds an exercise in use, as a coach adds one, when it holds none yet. */
async function exerciseInTheHouse(owner: Page): Promise<void> {
  const spaces = await api<{ tenantId: string; isHouse?: boolean }[]>(owner, 'GET', '/api/tenants');
  const tenantId = spaces.body.find((space) => space.isHouse === true)!.tenantId;
  const library = await api<{ items?: unknown[] }>(owner, 'GET', '/api/exercises', { tenantId });
  if ((library.body.items?.length ?? 0) > 0) return;
  const made = await api(owner, 'POST', '/api/exercises', {
    tenantId,
    body: {
      name: 'Back squat',
      instructions: null,
      equipment: 'Barbell',
      movementPattern: 'Squat',
      classification: 'Strength',
      muscles: [{ muscle: 'Quadriceps', role: 'Primary' }],
      tags: [],
      alternatives: [],
      mediaAssetIds: [],
    },
  });
  expect([200, 201], `exercise ${JSON.stringify(made.body)}`).toContain(made.status);
}

/** A workout of one's own with one exercise and one set logged as given, finished through the API. */
async function finishedOwn(
  page: Page,
  tenantId: string,
  exerciseId: string,
  load: number,
  reps: number,
): Promise<string> {
  const ok = <T>(result: { status: number; body: T }, what: string): T => {
    expect(result.status, `${what} ${JSON.stringify(result.body)}`).toBeLessThan(300);
    return result.body;
  };
  let workout = ok(
    await api<OwnWorkout>(page, 'POST', '/api/training/me/workouts', { tenantId, body: {} }),
    'start',
  );
  const id = workout.workoutExecutionId;
  workout = ok(
    await api<OwnWorkout>(page, 'POST', `/api/training/me/workouts/${id}/exercises`, {
      tenantId,
      body: { exerciseId, version: Number(workout.version) },
    }),
    'exercise',
  );
  if (workout.exercises[0].sets.length === 0) {
    workout = ok(
      await api<OwnWorkout>(
        page,
        'POST',
        `/api/training/me/workouts/${id}/exercises/${workout.exercises[0].performanceId}/sets`,
        { tenantId, body: { version: Number(workout.version) } },
      ),
      'set',
    );
  }
  const setId = workout.exercises[0].sets[0].performanceId;
  const logged = ok(
    await api<{ executionVersion: number | string }>(
      page,
      'PUT',
      `/api/training/me/workouts/${id}/sets/${setId}`,
      {
        tenantId,
        body: {
          repetitions: reps,
          load,
          loadUnit: 'Kilogram',
          rpe: null,
          rir: null,
          isCompleted: true,
          clientNote: null,
          version: Number(workout.version),
        },
      },
    ),
    'log',
  );
  ok(
    await api(page, 'POST', `/api/training/me/workouts/${id}/complete`, {
      tenantId,
      body: { version: Number(logged.executionVersion) },
    }),
    'finish',
  );
  return id;
}

test('a trainee discards a workout started by mistake, then corrects 800 kg to 80 and the record follows (T9c)', async ({
  browser,
  page,
}) => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    'Set TB_GYM_LIVE_ADMIN_EMAIL and TB_GYM_LIVE_ADMIN_PASSWORD to a platform admin.',
  );
  const context = { baseURL: process.env['TB_GYM_LIVE_URL'], timezoneId: 'Asia/Beirut' };
  const adminContext = await browser.newContext(context);
  const admin = await adminContext.newPage();
  await signIn(admin, ADMIN_EMAIL as string, ADMIN_PASSWORD);
  await setting(admin, 'MinimumSignUpAge', '18');
  const house = await api<{ signUp: { signUpsThisWeek: number } | null }>(
    admin,
    'GET',
    '/api/platform-admin/house',
  );
  await setting(admin, 'SignUpsPerWeek', String((house.body.signUp?.signUpsThisWeek ?? 0) + 1));
  await adminContext.close();
  const ownerContext = await browser.newContext(context);
  const owner = await ownerContext.newPage();
  await signIn(owner, HOUSE_OWNER_EMAIL);
  await exerciseInTheHouse(owner);
  await ownerContext.close();

  // Signed up through the API, with the development confirmation link.
  await page.goto('/auth/sign-in');
  const status = await api<{ status: string; formStamp: string }>(
    page,
    'GET',
    '/api/auth/register/trainee',
  );
  expect(status.body.status).toBe('Open');
  await page.waitForTimeout(4_000);
  const email = uniqueEmail('own-workouts');
  const form = await api<{ developmentConfirmationUrl: string | null }>(
    page,
    'POST',
    '/api/auth/register/trainee',
    {
      body: {
        firstName: 'Rami',
        lastName: 'Live',
        email,
        birthDate: '1995-03-04',
        formStamp: status.body.formStamp,
      },
    },
  );
  expect(form.status).toBe(202);
  test.skip(!form.body.developmentConfirmationUrl, 'No development confirmation link.');
  const link = new URL(form.body.developmentConfirmationUrl as string);
  const ids = { userId: link.searchParams.get('userId'), code: link.searchParams.get('code') };
  const documents = await api<{ documents: { id: string }[] }>(
    page,
    'POST',
    '/api/auth/confirm-email/check',
    { body: ids },
  );
  const confirmed = await api(page, 'POST', '/api/auth/confirm-email', {
    body: {
      ...ids,
      password: PASSWORD,
      legalDocumentIds: documents.body.documents.map((d) => d.id),
    },
  });
  expect([200, 204], JSON.stringify(confirmed.body)).toContain(confirmed.status);
  // Confirming signs the trainee in (T2b).
  await page.goto('/');
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
  const spaces = await api<{ tenantId: string; isHouse?: boolean }[]>(page, 'GET', '/api/tenants');
  const tenantId = spaces.body.find((space) => space.isHouse === true)!.tenantId;
  expect(
    (await api(page, 'PUT', '/api/auth/me/weight-unit', { body: { unit: 'Kilogram' } })).status,
  ).toBeLessThan(300);
  // A new trainee's first run is due: ended with nothing, so Today stays Today (CX13c).
  await endFirstRun(page, tenantId);
  const pool = await api<{ items: { id: string; name: string }[] }>(
    page,
    'GET',
    '/api/exercise-pool?take=5',
    { tenantId },
  );
  const lift = pool.body.items[0];

  // 1. Started by mistake: the empty player offers Discard where Finish was, and nothing is kept.
  const mistake = await api<OwnWorkout>(page, 'POST', '/api/training/me/workouts', {
    tenantId,
    body: {},
  });
  expect(mistake.status).toBe(200);
  await page.goto(`/training/today?sessionId=${mistake.body.workoutExecutionId}`);
  await page.locator('.player-actions').getByRole('button', { name: 'Discard workout' }).click();
  const question = page.getByRole('dialog', { name: 'Discard this workout?' });
  await expect(question).toContainText('Nothing in it is kept.');
  await question.getByRole('button', { name: 'Discard workout' }).click();
  await page.waitForURL((url) => url.pathname === '/');
  await expect(page.locator('app-toast-host')).toContainText('Workout discarded.');
  expect(
    (
      await api(page, 'GET', `/api/training/me/workouts/${mistake.body.workoutExecutionId}`, {
        tenantId,
      })
    ).status,
  ).toBe(404);

  // 2. 60 kg × 5 once, then 800 kg × 5 typed for 80: the 800 stands as the record.
  await finishedOwn(page, tenantId, lift.id, 60, 5);
  const typo = await finishedOwn(page, tenantId, lift.id, 800, 5);
  await page.goto('/training/program');
  const newest = page.locator('.history-item').first();
  await expect(newest.locator('.records')).toContainText('800 kg × 5');

  // 3. Its page, from the row's name and day: the set corrected to 80 kg, its old numbers kept on the server.
  await newest.locator('a.history-top').click();
  await expect(page).toHaveURL(`/training/workouts/${typo}`);
  await page.getByRole('button', { name: `More for set 1 of ${lift.name}` }).click();
  await page.getByRole('button', { name: 'Correct this set' }).click();
  const sheet = page.getByRole('dialog', { name: 'Correct this set' });
  await expect(sheet).toContainText('Was 800 kg × 5.');
  await sheet.getByRole('spinbutton', { name: 'Weight' }).fill('80');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('app-toast-host')).toContainText('Set corrected.');
  await expect(page.locator('.set').first()).toContainText('80 kg × 5');
  await expect(page.locator('.set [data-corrected]')).toHaveText('Corrected');

  // 4. The record followed: Training's history now says 80, and nothing says 800.
  await page.locator('a.back').click();
  await expect(page).toHaveURL('/training/program');
  const after = page.locator('.history-item').first();
  await expect(after.locator('.records')).toContainText('80 kg × 5');
  await expect(after.locator('.records')).not.toContainText('800');
});
