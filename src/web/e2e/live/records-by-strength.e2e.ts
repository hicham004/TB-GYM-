import type { Browser, Page } from '@playwright/test';
import {
  acceptLegalDocuments,
  ACCOUNTS,
  api,
  endFirstRun,
  expect,
  memberships,
  requireLive,
  signIn,
  test,
  uniqueEmail,
} from './support';

/**
 * Records by strength, live (the trainee fix plan's T12b, the owner's decision D10; `StrengthRecords` v2, TRN-019),
 * against the real API and PostgreSQL, with the owner's own example: after 100 kg × 10, 110 kg × 15 is the stronger
 * set, a PR, and 120 kg × 5 after it is the heaviest weight alone. A trainee of the house on Free sees the marks and
 * no number; a coach's client sees the estimate, and so does their coach. The house's sign-up opens only once a
 * platform admin fills its settings, so the admin comes from the environment, as in own-workout-corrections.e2e.ts;
 * without it the trainee's test is skipped. Each spec copies the helpers it needs.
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
interface RecordsList {
  isAllowed: boolean;
  items: {
    exerciseName: string;
    kind: string;
    load: number | string | null;
    repetitions: number | string;
    estimatedMax: number | string | null;
  }[];
}
interface Day {
  workouts: {
    sessionId: string;
    status: string | null;
    exercises: { sets: { performanceId: string | null }[] }[];
  }[];
}

const ok = <T>(result: { status: number; body: T }, what: string): T => {
  expect(result.status, `${what} ${JSON.stringify(result.body)}`).toBeLessThan(300);
  return result.body;
};

/** What a sighted reader takes in from a line: the words for a screen reader alone left out. */
async function seen(line: ReturnType<Page['locator']>): Promise<string[]> {
  return line.evaluateAll((items) =>
    items.map((item) => {
      const copy = item.cloneNode(true) as Element;
      copy.querySelectorAll('.tb-visually-hidden').forEach((node) => node.remove());
      return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// A trainee of the house on Free
// ---------------------------------------------------------------------------------------------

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

/** A workout of one's own holding the exercise with `sets` empty sets, started through the API. */
async function ownWorkout(
  page: Page,
  tenantId: string,
  exerciseId: string,
  sets: number,
): Promise<OwnWorkout> {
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
  while (workout.exercises[0].sets.length < sets) {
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
  return workout;
}

/**
 * The lift's first workout, 100 kg × 10, logged through the API and finished in the player: its finish says the
 * starting line and counts no record (trainee fix plan CX04).
 */
async function startingLine(page: Page, tenantId: string, exerciseId: string): Promise<void> {
  const workout = await ownWorkout(page, tenantId, exerciseId, 1);
  const id = workout.workoutExecutionId;
  const logged = ok(
    await api<{ executionVersion: number | string }>(
      page,
      'PUT',
      `/api/training/me/workouts/${id}/sets/${workout.exercises[0].sets[0].performanceId}`,
      {
        tenantId,
        body: {
          repetitions: 10,
          load: 100,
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
  expect(Number(logged.executionVersion)).toBeGreaterThan(0);
  await page.goto(`/training/today?sessionId=${id}`);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary.getByRole('heading', { name: 'Your starting line' })).toBeVisible();
  await expect(summary.locator('.start-list li')).toHaveText([/1 set · 100 kg × 10$/]);
  await expect(summary.locator('.start-next')).toHaveText(
    'Next time, these are the numbers to beat.',
  );
  await expect(summary.locator('[data-stat="records"]')).toHaveCount(0);
  await expect(summary.locator('.pr-list')).toHaveCount(0);
}

/** A trainee of the house on Free, signed up through the API with the development confirmation link. */
async function signUpTrainee(browser: Browser, page: Page): Promise<string> {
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
        firstName: 'Rami',
        lastName: 'Live',
        email: uniqueEmail('records'),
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
  return tenantId;
}

test('a trainee on Free sees the owner example’s marks, a PR then the heaviest weight, and no number (T12b)', async ({
  browser,
  page,
}) => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    'Set TB_GYM_LIVE_ADMIN_EMAIL and TB_GYM_LIVE_ADMIN_PASSWORD to a platform admin.',
  );
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenantId = await signUpTrainee(browser, page);
  const pool = await api<{ items: { id: string; name: string }[] }>(
    page,
    'GET',
    '/api/exercise-pool?take=5',
    { tenantId },
  );
  const lift = pool.body.items[0];

  // 1. The lift's first workout is its starting line: 100 kg × 10 marks nothing, and its finish says so.
  await startingLine(page, tenantId, lift.id);

  // 2. In the player: 110 × 15 is a PR, then 120 × 5 the heaviest weight, each heard on the status line (CX45a) and
  // marked on its set.
  const workout = await ownWorkout(page, tenantId, lift.id, 2);
  await page.goto(`/training/today?sessionId=${workout.workoutExecutionId}`);
  const notice = page.locator('.save-status');
  for (const [load, reps, words, mark] of [
    [110, 15, 'New PR: 110 kg × 15', 'PR'],
    [120, 5, 'Heaviest weight yet: 120 kg × 5', 'Heaviest weight'],
  ] as const) {
    await page
      .getByRole('spinbutton', { name: 'Actual weight', exact: true })
      .first()
      .fill(String(load));
    await page
      .getByRole('spinbutton', { name: 'Actual repetitions', exact: true })
      .first()
      .fill(String(reps));
    await page.getByRole('button', { name: 'Log set' }).first().click();
    await expect(notice).toContainText(words);
    await expect(page.locator('.set-card .pr-badge').last()).toHaveText(mark);
    // A set of one's own rests too (CX12): its card at the screen's foot is skipped, so the next tap has the room.
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();
  }
  await expect(page.locator('.set-card .pr-badge')).toHaveText(['PR', 'Heaviest weight']);
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page
    .getByRole('dialog', { name: 'Finish workout?' })
    .getByRole('button', { name: 'Confirm finish' })
    .click();

  // 3. The finish summary: one line a kind, and the workout's one line; the share card names the PR, no number.
  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary.locator('.pr-list .pr-mark')).toHaveText(['PR', 'Heaviest weight']);
  await expect(summary.locator('.pr-list .pr-figures')).toHaveText(['110 kg × 15', '120 kg × 5']);
  // In TB Gym's own space the tiles are one line, with no records tile (CX14d): the records are the list above.
  await expect(summary.locator('[data-finish-line]')).toHaveText(/^\s*.+ · 2 sets · 1 move\s*$/);
  await expect(summary.locator('[data-stat]')).toHaveCount(0);
  // The lift's line started in the first workout: nothing starts here.
  await expect(summary.getByRole('heading', { name: 'Your starting line' })).toHaveCount(0);
  const teaser = summary.locator('app-share-teaser');
  await expect(teaser.locator('.kicker')).toHaveText('New PR');
  await expect(teaser.locator('.fact')).toHaveCount(0);

  // 4. The server sends a trainee on Free the marks and no estimate.
  const records = ok(
    await api<RecordsList>(page, 'GET', '/api/training/me/personal-records', { tenantId }),
    'records',
  );
  const mine = records.items.filter((item) => item.exerciseName === lift.name);
  expect(
    mine.map((item) => [item.kind, Number(item.load), Number(item.repetitions), item.estimatedMax]),
  ).toEqual([
    ['StrongestSet', 110, 15, null],
    ['HeaviestWeight', 120, 5, null],
  ]);

  // 5. Progress's Personal records: the same lines, and no number; the ⓘ says what a record is.
  await page.goto('/progress/dashboard');
  const list = page.locator('.record-list > li').filter({ hasText: lift.name });
  await expect(list).toHaveCount(1, { timeout: 30_000 });
  const lines = await seen(list.locator('.record-lines > li'));
  expect(lines).toHaveLength(2);
  expect(lines[0]).toMatch(/^PR · 110 kg × 15 · \w{3} \d{1,2} \w{3}$/);
  expect(lines[1]).toMatch(/^Heaviest weight · 120 kg × 5 · \w{3} \d{1,2} \w{3}$/);
  await expect(list.locator('.record-estimate')).toHaveCount(0);
  await page.getByRole('button', { name: 'What a personal record is' }).click();
  await expect(page.locator('#records-about')).toContainText('So 110 kg × 15 beats 120 kg × 5.');

  // 6. Training's history lists the workout's two lines; the first workout, the starting line, none.
  await page.goto('/training/program');
  const rows = page.locator('.history-item');
  await expect(rows.first().locator('.records .pr-badge')).toHaveText(['PR', 'Heaviest weight'], {
    timeout: 30_000,
  });
  await expect(rows.nth(1).locator('.records')).toHaveCount(0);
});

// ---------------------------------------------------------------------------------------------
// A coach's client
// ---------------------------------------------------------------------------------------------

/** A published program of one week holding two workouts, both on its first day, of `sets` sets each. */
async function publishProgram(coach: Page, tenantId: string, name: string): Promise<string> {
  const library = await api<{ items: { id: string; name: string }[] }>(
    coach,
    'GET',
    '/api/exercises?take=100',
    { tenantId },
  );
  const exercise = library.body.items.find((item) => item.name === 'Overhead Press');
  expect(exercise).toBeDefined();
  const set = (position: number) => ({
    position,
    setType: 'Normal',
    repetitionsMinimum: 5,
    repetitionsMaximum: 5,
    loadStrategy: 'Direct',
    directLoad: 40,
    loadUnit: 'Kilogram',
    percentageWorkingMax: null,
    targetRpe: 8,
    targetRir: null,
    exertionDisplayPreference: 'Rpe',
    restSeconds: 180,
    tempo: null,
    coachNotes: null,
    manualLoadOverride: null,
  });
  const draft = ok(
    await api<{ id: string; version: number }>(coach, 'POST', '/api/training/program-drafts', {
      tenantId,
      body: {
        templateId: null,
        sourceVersionId: null,
        content: {
          name,
          description: null,
          weeks: [
            {
              label: 'Week 1',
              isPublished: true,
              sessions: [1, 2].map((index) => ({
                name: `Workout ${index}`,
                dayOffset: 0,
                coachNotes: null,
                exercises: [
                  {
                    exerciseId: exercise!.id,
                    position: 1,
                    isMainLift: true,
                    modificationPolicy: 'Locked',
                    coachNotes: null,
                    approvedAlternativeExerciseIds: [],
                    sets: [set(1), set(2)],
                  },
                ],
              })),
            },
          ],
        },
      },
    }),
    'draft',
  );
  return ok(
    await api<{ id: string }>(coach, 'POST', `/api/training/program-drafts/${draft.id}/publish`, {
      tenantId,
      body: { version: draft.version, replaceNewer: false },
    }),
    'publish',
  ).id;
}

/** A client of Karim's on a free plan from today, created through the real invitation, on a phone. */
async function newClient(browser: Browser, coach: Page, tenantId: string, firstName: string) {
  const invited = await api<{ developmentActionUrl: string }>(coach, 'POST', '/api/invitations', {
    tenantId,
    body: {
      email: uniqueEmail('records.client'),
      firstName,
      lastName: `Spec${Date.now().toString(36)}`,
      phoneNumber: null,
      birthDate: '1991-02-03',
      idempotencyKey: crypto.randomUUID(),
    },
  });
  expect(invited.status).toBe(201);
  const phone = await browser.newContext({
    baseURL: new URL(invited.body.developmentActionUrl).origin,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    timezoneId: 'Asia/Beirut',
    locale: 'en-US',
  });
  const client = await phone.newPage();
  await client.goto(invited.body.developmentActionUrl);
  await client.getByLabel('Display name').fill(`${firstName} Spec`);
  await client.getByLabel('Password', { exact: true }).fill('Records-By-Strength-2026!');
  await acceptLegalDocuments(client);
  await client.getByRole('button', { name: 'Create account and join' }).click();
  await expect(client).toHaveURL(/\/profile/, { timeout: 30_000 });
  const id = (await api<{ id: string }>(client, 'GET', '/api/client-profile/me', { tenantId })).body
    .id;
  return { client, id, close: () => phone.close() };
}

/** Sells the client a free plan of four weeks from today and assigns the program on it. */
async function assignFromToday(
  coach: Page,
  tenantId: string,
  clientId: string,
  templateVersionId: string,
): Promise<void> {
  const workspace = await api<{ currentDate: string }>(coach, 'GET', '/api/workspace', {
    tenantId,
  });
  const startDate = workspace.body.currentDate;
  const product = ok(
    await api<{ offers: { id: string }[] }>(coach, 'POST', '/api/commercial/products', {
      tenantId,
      body: {
        name: `Records ${Date.now().toString(36)}`,
        initialOffer: {
          label: '4 weeks',
          durationCount: 4,
          durationUnit: 'Week',
          priceAmount: 0,
          priceCurrency: 'USD',
          features: [{ feature: 'Training', allowsConcurrentCoverage: false }],
        },
      },
    }),
    'product',
  );
  const sold = ok(
    await api<{ id: string }>(coach, 'POST', `/api/commercial/clients/${clientId}/enrollments`, {
      tenantId,
      body: { offerId: product.offers[0].id, startDate, idempotencyKey: crypto.randomUUID() },
    }),
    'enrollment',
  );
  ok(
    await api(coach, 'POST', `/api/training/clients/${clientId}/mesocycles`, {
      tenantId,
      body: {
        enrollmentId: sold.id,
        templateVersionId,
        startDate,
        kind: 'Primary',
        loadUnit: 'Kilogram',
        loadIncrement: 2.5,
        loadRoundingMode: 'Nearest',
        workingMaxes: [],
        idempotencyKey: crypto.randomUUID(),
        name: null,
      },
    }),
    'assign',
  );
}

/** The client does today's first open workout, logging its sets as given and leaving the rest. */
async function doAWorkout(
  client: Page,
  tenantId: string,
  sets: readonly (readonly [load: number, reps: number])[],
): Promise<void> {
  const before = await api<Day>(client, 'GET', '/api/training/me/today', { tenantId });
  const sessionId = before.body.workouts.find((workout) => workout.status === null)!.sessionId;
  const started = ok(
    await api<{ id: string; version: number }>(
      client,
      'POST',
      `/api/training/me/sessions/${sessionId}/start`,
      { tenantId },
    ),
    'start',
  );
  const day = await api<Day>(client, 'GET', '/api/training/me/today', { tenantId });
  const workout = day.body.workouts.find((item) => item.sessionId === sessionId)!;
  let version = Number(started.version);
  for (const [index, [load, reps]] of sets.entries()) {
    const saved = ok(
      await api<{ executionVersion: number | string }>(
        client,
        'PUT',
        `/api/training/me/workouts/${started.id}/sets/${workout.exercises[0].sets[index].performanceId}`,
        {
          tenantId,
          body: {
            repetitions: reps,
            load,
            loadUnit: 'Kilogram',
            rpe: 8,
            isCompleted: true,
            clientNote: null,
            version,
          },
        },
      ),
      'log',
    );
    version = Number(saved.executionVersion);
  }
  ok(
    await api(client, 'POST', `/api/training/me/workouts/${started.id}/complete`, {
      tenantId,
      body: { version },
    }),
    'finish',
  );
}

test('a coach’s client sees the owner example’s PR with its number, and so does their coach (T12b)', async ({
  browser,
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, ACCOUNTS.owner);
  const [{ tenantId }] = await memberships(page);
  const template = await publishProgram(page, tenantId, `Records ${Date.now().toString(36)}`);
  const { client, id, close } = await newClient(browser, page, tenantId, 'Lina');
  await assignFromToday(page, tenantId, id, template);
  // The lift's first workout is the starting line; the next holds the owner example.
  await doAWorkout(client, tenantId, [[100, 10]]);
  await doAWorkout(client, tenantId, [
    [110, 15],
    [120, 5],
  ]);

  // The server sends a coach's client the PR's estimate: 110 × (1 + 15 ÷ 30) = 165.
  const records = ok(
    await api<RecordsList>(client, 'GET', '/api/training/me/personal-records', { tenantId }),
    'records',
  );
  expect(
    records.items.map((item) => [
      item.kind,
      Number(item.load),
      Number(item.repetitions),
      item.estimatedMax === null ? null : Number(item.estimatedMax),
    ]),
  ).toEqual([
    ['StrongestSet', 110, 15, 165],
    ['HeaviestWeight', 120, 5, null],
  ]);

  // The client's Progress: the lines, and the number under the PR.
  await client.goto('/progress/dashboard');
  const mine = client.locator('.record-list > li').filter({ hasText: 'Overhead Press' });
  await expect(mine.locator('.record-mark')).toHaveText(['PR', 'Heaviest weight'], {
    timeout: 30_000,
  });
  await expect(mine.locator('.record-estimate')).toHaveText(['about 165 kg estimated max']);

  // Training's history: the second workout's two lines, the first none.
  await client.goto('/training/program');
  const rows = client.locator('.history-item');
  await expect(rows.first().locator('.records .pr-badge')).toHaveText(['PR', 'Heaviest weight'], {
    timeout: 30_000,
  });
  await expect(rows.nth(1).locator('.records')).toHaveCount(0);
  await close();

  // The coach reads the same marks and the same number on the client's page.
  await page.goto(`/clients/${id}`);
  const card = page.locator('.record').filter({ hasText: 'Overhead Press' });
  await expect(card.locator('.record-mark')).toHaveText(['PR', 'Heaviest weight'], {
    timeout: 30_000,
  });
  await expect(card.locator('.record-estimate')).toHaveText('about 165 kg estimated max');
  expect(await seen(card.locator('.record-lines > li'))).toEqual([
    expect.stringMatching(/^PR · 110 kg × 15 · \w{3} \d{1,2} \w{3} about 165 kg estimated max$/),
    expect.stringMatching(/^Heaviest weight · 120 kg × 5 · \w{3} \d{1,2} \w{3}$/),
  ]);
});
