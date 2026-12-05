import type { Page } from '@playwright/test';
import { api, endFirstRun, expect, requireLive, signIn, test, uniqueEmail } from './support';

/**
 * A trainee's routines on screen (the trainee fix plan's T10b, on T10a's routes, decision D9), against the real API
 * and PostgreSQL: a workout of one's own is finished under the name typed at its finish and saved as the routine
 * "Push day" from the finish screen; Today offers it under Start a workout, and a workout started from it takes its
 * name; done with a set fewer, its finish screen offers "Update Push day to match", and one tap gives the routine
 * the sets done. Routines are switched on by the house's setting, which a platform admin fills, so the admin comes
 * from the environment, as in own-workout-corrections.e2e.ts; without it the file is skipped.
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

interface Routines {
  readonly routines: readonly {
    readonly routineId: string;
    readonly name: string;
    readonly version: number | string;
    readonly exercises: readonly {
      readonly exerciseName: string;
      readonly sets: number | string;
    }[];
  }[];
  readonly limit: number | string;
  readonly isFreeLimit: boolean;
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

/** A workout of one's own running with one exercise and three sets, each logged at 60 kg × 5, through the API. */
async function threeSetsLogged(page: Page, tenantId: string, exerciseId: string): Promise<string> {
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
  while (workout.exercises[0].sets.length < 3) {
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
  let version = Number(workout.version);
  for (const set of workout.exercises[0].sets) {
    const logged = ok(
      await api<{ executionVersion: number | string }>(
        page,
        'PUT',
        `/api/training/me/workouts/${id}/sets/${set.performanceId}`,
        {
          tenantId,
          body: {
            repetitions: 5,
            load: 60,
            loadUnit: 'Kilogram',
            rpe: null,
            rir: null,
            isCompleted: true,
            clientNote: null,
            version,
          },
        },
      ),
      'log',
    );
    version = Number(logged.executionVersion);
  }
  return id;
}

test('a trainee saves a finished workout as Push day, starts it from Today, and updates it to match (T10b)', async ({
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
  // The owner's number for Free (D9): routines are switched on.
  await setting(admin, 'RoutinesOnFree', '3');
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
  const form = await api<{ developmentConfirmationUrl: string | null }>(
    page,
    'POST',
    '/api/auth/register/trainee',
    {
      body: {
        firstName: 'Nour',
        lastName: 'Live',
        email: uniqueEmail('routines'),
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
  const routines = () => api<Routines>(page, 'GET', '/api/training/me/routines', { tenantId });
  expect((await routines()).body).toMatchObject({ routines: [], limit: 3, isFreeLimit: true });

  // 1. A workout finished in the player under the name typed at its finish, saved as a routine from its finish screen.
  const first = await threeSetsLogged(page, tenantId, lift.id);
  await page.goto(`/training/today?sessionId=${first}`);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  const question = page.getByRole('dialog', { name: 'Finish workout?' });
  await expect(question).toContainText('3 of 3 sets logged.');
  await question.getByRole('textbox', { name: 'Name this workout (optional)' }).fill('Push day');
  await question.getByRole('button', { name: 'Confirm finish' }).click();
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary).toContainText('Push day');
  await summary.getByRole('button', { name: 'Save as a routine' }).click();
  const sheet = page.getByRole('dialog', { name: 'Save as a routine' });
  await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue('Push day');
  await sheet.getByRole('button', { name: 'Save routine' }).click();
  await expect(summary).toContainText('Saved as a routine. Start it from Today or Training.');
  const saved = (await routines()).body.routines;
  expect(
    saved.map((routine) => [routine.name, routine.exercises.map((e) => Number(e.sets))]),
  ).toEqual([['Push day', [3]]]);
  const pushDay = saved[0];

  // 2. Today offers it under Start a workout; the workout it starts takes its name and remembers it.
  await page.goto('/');
  const start = page.locator('section.today-card').getByRole('button', { name: 'Start Push day' });
  await expect(start).toBeVisible({ timeout: 30_000 });
  await start.click();
  await page.waitForURL((url) => url.pathname === '/training/today');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Push day');
  const today = await api<{
    ownWorkout: {
      workoutExecutionId: string;
      name: string;
      sourceRoutineId?: string | null;
    } | null;
  }>(page, 'GET', '/api/training/me/today', { tenantId });
  expect(today.body.ownWorkout?.name).toBe('Push day');
  expect(today.body.ownWorkout?.sourceRoutineId).toBe(pushDay.routineId);

  // 3. Done with a set fewer: two of its three sets logged in the player, then finished as it stands.
  // Each open set has its boxes; the first open one is the set being entered.
  for (const set of [1, 2]) {
    await page.getByRole('spinbutton', { name: 'Actual weight', exact: true }).first().fill('62.5');
    await page
      .getByRole('spinbutton', { name: 'Actual repetitions', exact: true })
      .first()
      .fill('5');
    await page.getByRole('button', { name: 'Log set' }).first().click();
    await expect(page.locator('.logged-set')).toHaveCount(set);
    // A routine's workout rests as any workout of one's own (CX12): the card is skipped, so the next tap has the room.
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await page.getByRole('button', { name: 'Finish workout' }).click();
  const second = page.getByRole('dialog', { name: 'Finish workout?' });
  await expect(second).toContainText('2 of 3 sets logged.');
  await expect(second.getByRole('textbox', { name: 'Name this workout (optional)' })).toHaveValue(
    'Push day',
  );
  await second.getByRole('button', { name: 'Confirm finish' }).click();

  // 4. Its finish screen offers the routine the sets done, in one tap and no question.
  const update = summary.getByRole('button', { name: 'Update Push day to match' });
  await expect(update).toBeVisible();
  await expect(summary.getByRole('button', { name: 'Save as a routine' })).toHaveCount(0);
  await update.click();
  await expect(summary).toContainText('Push day now matches this workout.');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const updated = (await routines()).body.routines;
  expect(
    updated.map((routine) => [routine.name, routine.exercises.map((e) => Number(e.sets))]),
  ).toEqual([['Push day', [2]]]);
  expect(Number(updated[0].version)).toBeGreaterThan(Number(pushDay.version));
});
