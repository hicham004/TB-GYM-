import type { Locator, Page } from '@playwright/test';
import { chooseOption, kitSelect } from '../kit-controls';
import { ACCOUNTS, api, expect, requireLive, signIn, test } from './support';
import {
  biggerText,
  checkPage,
  exercisePicker,
  houseExerciseId,
  houseTenantId,
  LAPTOP,
  newContext,
  newTrainee,
  PHONE,
  putBackOwnWorkout,
  startOwnWorkoutOnScreen,
  workoutSummary,
} from './journey-support';

/**
 * The trainee fix plan's CX48b1 (the walk, phase G's gym floor), journey 3: a hold and a walk (CX36b1, CX36b2), walked
 * live at 360 x 800 on CX48a's demo as a new trainee on Free.
 *
 * The sheet for an exercise of one's own says "How you log it" and saves "Incline Walk" in minutes; a workout of one's own
 * holds Plank, Back Squat, Dumbbell Curl and the walk. Plank asks "Added weight (kg)", "Bodyweight" while empty, and
 * "Seconds"; the walk one box, "Minutes"; Plates shows on Back Squat alone; ✓ with no time says "Type the seconds first."
 * or "Type the minutes first." and sends nothing. The walk and the weighted hold are logged at 200% text by keyboard
 * alone. The finished workout's page reads "45 s", "45 s · 10 kg", "8 reps" and "25 min", and the walk is corrected to
 * 30 minutes there. Plank's exercise page says "Logged in · Seconds", and the walk's sheet says how it is logged, locked.
 * Then TB Gym's Owner, at 1440 x 900: Plank's editor says "How a trainee logs it" and is closed with nothing saved; the
 * trainee's page says they train on their own and names the coach the house gave them, who alone reads their training
 * (N9d1a, the Owner included); that coach, the house's Joelle, reads the holds in their lift history, read only.
 *
 * The trainee, their exercise and their workout are the spec's own (one sign-up); the workout is removed in a `finally`.
 * No demo person is changed. A set's numbers never reach a still's name or a log line.
 */
requireLive();

test.use(PHONE);

const WALK = 'Incline Walk';

/** The house's coach, whom the house names for a new trainee (the demo's Joelle). */
const HOUSE_COACH = 'Joelle Rizk';

/**
 * A logged set's line at 200% text on a narrow phone spills under "Edit set" in every player (section 3's "CX36b1 · A
 * logged set's line has no room at 200% text", for the sweep CX48c): noted on the test, every other pair still checked.
 */
const LOGGED_LINE_AT_200 = { knownOverlap: '.logged-set' } as const;

/** A set logged or changed: `PUT /api/training/me/workouts/{id}/sets/{setId}` (the ✓'s request). */
const isSetSave = (url: URL): boolean =>
  /^\/api\/training\/me\/workouts\/[^/]+\/sets\/[^/]+$/.test(url.pathname);

/** A set added to an exercise: the picker's first set, or Add set (`POST …/exercises/{id}/sets`). */
const isSetAdd = (url: URL): boolean =>
  /^\/api\/training\/me\/workouts\/[^/]+\/exercises\/[^/]+\/sets$/.test(url.pathname);

/** A change to the library's exercises (the staff editor's save): `POST`/`PUT` on `/api/exercises…`. */
const isLibraryWrite = (method: string, url: URL): boolean =>
  method !== 'GET' && url.pathname.startsWith('/api/exercises');

/** Uncaught errors on the page: a real defect, whatever the console says about requests. */
function uncaught(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Every set's save this page sends, in order. */
function setPuts(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && isSetSave(new URL(request.url())))
      sent.push(new URL(request.url()).pathname);
  });
  return sent;
}

const setCards = (page: Page): Locator => page.locator('section.workout-exercise .set-card');
const tickOf = (card: Locator): Locator => card.getByRole('button', { name: 'Log set' });
const restTimer = (page: Page): Locator => page.getByRole('timer', { name: 'Rest timer' });
const platesButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Plates', exact: true });
const shownExercise = (page: Page): Locator => page.locator('section.workout-exercise h2');

/** Ends a counting rest with Skip, when one counts, so the next tap has the room. */
async function skipRest(page: Page): Promise<void> {
  await restTimer(page)
    .getByRole('button', { name: 'Skip' })
    .click({ timeout: 5_000 })
    .catch(() => undefined);
  await expect(restTimer(page)).toHaveCount(0);
}

/** The player moved to the exercise named, by "Previous exercise" or "Next exercise", in the workout's order. */
async function showExercise(
  page: Page,
  order: readonly string[],
  name: string,
  byKeyboard = false,
): Promise<void> {
  for (let step = 0; step < order.length; step++) {
    const now = ((await shownExercise(page).textContent()) ?? '').trim();
    if (now === name) return;
    const button =
      order.indexOf(now) < order.indexOf(name)
        ? page.getByRole('button', { name: /^Next exercise/ })
        : page.getByRole('button', { name: 'Previous exercise' });
    if (byKeyboard) {
      await button.focus();
      await page.keyboard.press('Enter');
    } else {
      await button.click();
    }
    await expect(shownExercise(page)).not.toHaveText(now);
  }
  await expect(shownExercise(page)).toHaveText(name);
}

/** A number typed into a box with the keyboard alone: focused, emptied, typed. */
async function typeInto(page: Page, box: Locator, value: string): Promise<void> {
  await box.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.type(value);
}

/** The page's own text size again, after `biggerText`, on the page as it stands (a full load gives 200% again). */
const normalText = (page: Page) =>
  page.evaluate(() => document.documentElement.style.removeProperty('font-size'));

test('journey 3 · a trainee on Free makes a walk in minutes and logs a hold and a walk: the boxes, the nudges and Plates by the way it is logged, the walk and a weighted hold by keyboard at 200% text, the past workout corrected to 30 min, Plank’s “Logged in”, TB Gym’s Owner reading the editor, and the trainee’s coach the holds (CX36b1, CX36b2)', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const trainee = await newTrainee(browser, { firstName: 'Tempo' });
  const { page, tenantId } = trainee;
  const crashes = uncaught(page);
  const puts = setPuts(page);
  const order = ['Plank', 'Back Squat', 'Dumbbell Curl', WALK] as const;
  let workoutId: string | null = null;
  try {
    workoutId = await startOwnWorkoutOnScreen(page);
    const sessionId = workoutId;

    await test.step('the picker: Plank, Back Squat and Dumbbell Curl, then a walk of one’s own made in its sheet, “How you log it” with “Minutes (cardio)”', async () => {
      await page.getByRole('button', { name: 'Add an exercise' }).click();
      const picker = exercisePicker(page);
      for (const name of order.slice(0, 3)) {
        const added = page.waitForResponse(
          (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
        );
        await picker.getByRole('button', { name: `Add ${name}`, exact: true }).click();
        expect((await added).status()).toBeLessThan(300);
        await expect(
          picker.getByRole('button', { name: `Add ${name} again`, exact: true }),
        ).toBeVisible();
      }
      // Nothing in TB Gym's exercises is called so: the picker offers one's own.
      await picker.getByRole('searchbox', { name: 'Search exercises' }).fill(WALK);
      await picker.getByRole('button', { name: 'Add your own exercise' }).click();
      const sheet = page.getByRole('dialog', { name: 'Add your own exercise' });
      await expect(sheet).toBeVisible();
      await sheet.getByRole('textbox', { name: 'Name' }).fill(WALK);
      await chooseOption(sheet, 'Type', 'Conditioning');
      // A new exercise starts on reps and weight; the three ways in their order, from the one source.
      const way = kitSelect(sheet, 'How you log it');
      await expect(way.locator('.value')).toHaveText('Reps and weight');
      await way.locator('button.trigger').click();
      await expect(way.locator('[role="option"] .option-label')).toHaveText([
        'Reps and weight',
        'Seconds (a hold)',
        'Minutes (cardio)',
      ]);
      await way.locator('[role="option"]:has(.option-label:text-is("Minutes (cardio)"))').click();
      await expect(way.locator('.value')).toHaveText('Minutes (cardio)');
      await checkPage(page, 'j3-own-sheet-minutes');
      const walkAdded = page.waitForResponse(
        (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
      );
      await sheet.getByRole('button', { name: 'Add exercise' }).click();
      expect((await walkAdded).status()).toBeLessThan(300);
      await expect(sheet).toHaveCount(0);
      if (await picker.isVisible()) {
        await picker.getByRole('button', { name: 'Done' }).click();
        await expect(picker).toHaveCount(0);
      }
      // The account's unit, chosen once on the player's plates (TRN-029 v3): the boxes then name kg.
      const kg = page
        .getByRole('group', { name: 'Your gym’s plates: kg or lb' })
        .getByRole('radio', { name: 'kg' });
      await kg.click();
      await expect(kg).toBeChecked();
      const own = await api<{
        exercises: { name: string; logging: string }[];
      }>(page, 'GET', '/api/exercise-library/me/own', { tenantId });
      expect(own.status, JSON.stringify(own.body)).toBe(200);
      expect(own.body.exercises.map((item) => [item.name, item.logging])).toEqual([
        [WALK, 'Minutes'],
      ]);
    });

    await test.step('Plank: “Added weight (kg)” with “Bodyweight” and “Seconds”, no Plates; ✓ empty asks for the seconds and sends nothing; 45 s logged', async () => {
      await showExercise(page, order, 'Plank');
      const hold = setCards(page).first();
      await expect(page.locator('.set-head').first()).toHaveText(
        /Set\s*Last time\s*Weight\s*Seconds/,
      );
      await expect(hold.locator('.set-step label > span')).toHaveText([
        'Added weight (kg)',
        'Seconds',
      ]);
      const added = hold.getByRole('spinbutton', { name: 'Added weight', exact: true });
      await expect(added).toHaveAttribute('placeholder', 'Bodyweight');
      await expect(hold.getByRole('spinbutton', { name: 'Actual repetitions' })).toHaveCount(0);
      await expect(platesButton(page)).toHaveCount(0);
      const sent = puts.length;
      await tickOf(hold).click();
      await expect(hold.locator('.player-error')).toHaveText('Type the seconds first.');
      await expect(hold.getByRole('spinbutton', { name: 'Seconds', exact: true })).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      expect(puts.length, 'nothing sent for a hold with no seconds').toBe(sent);
      await checkPage(page, 'j3-hold-asks-seconds');
      await hold.getByRole('spinbutton', { name: 'Seconds', exact: true }).fill('45');
      await tickOf(hold).click();
      await expect(hold.locator('.logged-set')).toHaveText('45 s');
      // A hold sets no record (STR-025): plain words, no mark.
      await expect(page.locator('.save-status')).toHaveText('Set saved.');
      await expect(hold.locator('.pr-badge')).toHaveCount(0);
      await skipRest(page);
      const more = page.waitForResponse(
        (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
      );
      await page.getByRole('button', { name: 'Add set' }).click();
      expect((await more).status()).toBeLessThan(300);
      await expect(setCards(page)).toHaveCount(2);
      await checkPage(page, 'j3-hold-logged');
    });

    await test.step('Back Squat with Plates, “Weight (kg)” and “Reps”; Dumbbell Curl with none, 8 reps alone', async () => {
      await showExercise(page, order, 'Back Squat');
      const squat = setCards(page).first();
      await expect(squat.locator('.set-step label > span')).toHaveText(['Weight (kg)', 'Reps']);
      await expect(platesButton(page)).toBeVisible();
      await squat.getByRole('spinbutton', { name: 'Actual weight', exact: true }).fill('40');
      await platesButton(page).click();
      const plates = page.getByRole('dialog', { name: 'Plates' });
      await expect(plates).toBeVisible();
      await checkPage(page, 'j3-squat-plates');
      await plates.getByRole('button', { name: 'Close' }).click();
      await expect(plates).toHaveCount(0);
      await squat.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('8');
      await tickOf(squat).click();
      await expect(squat.locator('.logged-set')).toHaveText('40 kg × 8');
      await skipRest(page);

      await showExercise(page, order, 'Dumbbell Curl');
      const curl = setCards(page).first();
      await expect(platesButton(page)).toHaveCount(0);
      await expect(curl.locator('.set-step label > span')).toHaveText(['Weight (kg)', 'Reps']);
      await curl.getByRole('spinbutton', { name: 'Actual repetitions', exact: true }).fill('8');
      await tickOf(curl).click();
      await expect(curl.locator('.logged-set')).toHaveText('8 reps');
      await skipRest(page);
      await checkPage(page, 'j3-curl-reps-alone');
    });

    await test.step('the walk: one box, “Minutes”, no weight and no Plates; ✓ empty asks for the minutes and sends nothing', async () => {
      await showExercise(page, order, WALK);
      const walk = setCards(page).first();
      await expect(page.locator('.set-head').first()).toHaveText(/Set\s*Last time\s*Minutes/);
      await expect(walk.locator('.set-step label > span')).toHaveText(['Minutes']);
      await expect(walk.getByRole('spinbutton', { name: 'Added weight' })).toHaveCount(0);
      await expect(walk.getByRole('spinbutton', { name: 'Actual weight' })).toHaveCount(0);
      await expect(platesButton(page)).toHaveCount(0);
      const sent = puts.length;
      await tickOf(walk).click();
      await expect(walk.locator('.player-error')).toHaveText('Type the minutes first.');
      expect(puts.length, 'nothing sent for a walk with no minutes').toBe(sent);
      await checkPage(page, 'j3-walk-asks-minutes');
    });

    await test.step('200% text, by keyboard alone: the walk’s 25 minutes, then the hold’s second set, 45 s with 10 kg', async () => {
      await biggerText(page);
      const walk = setCards(page).first();
      const minutes = walk.getByRole('spinbutton', { name: 'Minutes', exact: true });
      await typeInto(page, minutes, '25');
      await page.keyboard.press('Enter');
      await expect(walk.locator('.logged-set')).toHaveText('25 min');
      await expect(walk.locator('.pr-badge')).toHaveCount(0);
      await skipRest(page);
      await checkPage(page, 'j3-walk-logged-200', LOGGED_LINE_AT_200);

      await showExercise(page, order, 'Plank', true);
      const second = setCards(page).nth(1);
      await typeInto(
        page,
        second.getByRole('spinbutton', { name: 'Added weight', exact: true }),
        '10',
      );
      await typeInto(page, second.getByRole('spinbutton', { name: 'Seconds', exact: true }), '45');
      await checkPage(page, 'j3-hold-typed-200', LOGGED_LINE_AT_200);
      await page.keyboard.press('Enter');
      await expect(second.locator('.logged-set')).toHaveText('45 s · 10 kg');
      await skipRest(page);
      await checkPage(page, 'j3-hold-logged-200', LOGGED_LINE_AT_200);
      await normalText(page);
    });

    await test.step('the finish, then the past workout’s page: “45 s”, “45 s · 10 kg”, “40 kg × 8”, “8 reps”, “25 min”; the walk corrected to 30 min', async () => {
      await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Finish workout?' })
        .getByRole('button', { name: 'Confirm finish' })
        .click();
      await expect(workoutSummary(page)).toBeVisible({ timeout: 30_000 });
      await checkPage(page, 'j3-finished');

      await page.goto(`/training/workouts/${sessionId}`);
      await normalText(page);
      const figures = page.locator('.set .figures');
      await expect(figures).toHaveText(['45 s', '45 s · 10 kg', '40 kg × 8', '8 reps', '25 min'], {
        timeout: 30_000,
      });
      await checkPage(page, 'j3-past-workout');
      await page.getByRole('button', { name: `More for set 1 of ${WALK}` }).click();
      await page.getByRole('button', { name: 'Correct this set' }).click();
      const sheet = page.getByRole('dialog', { name: 'Correct this set' });
      await expect(sheet.locator('[data-was]')).toHaveText('Was 25 min.');
      // Cardio's sheet asks the minutes alone.
      await expect(sheet.getByRole('spinbutton')).toHaveCount(1);
      await sheet.getByRole('spinbutton', { name: 'Minutes' }).fill('30');
      await checkPage(page, 'j3-correct-walk');
      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(page.locator('app-toast-host')).toContainText('Set corrected.');
      await expect(figures).toHaveText(['45 s', '45 s · 10 kg', '40 kg × 8', '8 reps', '30 min']);
      await expect(page.locator('.set [data-corrected]')).toHaveText(['Corrected']);
      await checkPage(page, 'j3-past-workout-corrected');
    });

    await test.step('Plank’s exercise page says “Logged in · Seconds”; the walk’s sheet says how it is logged, locked', async () => {
      const plankId = await houseExerciseId(page, tenantId, 'Plank');
      await page.goto(`/training/pool/${plankId}`);
      await normalText(page);
      const logged = page.locator('[data-fact="logged"]');
      await expect(logged.locator('dt')).toHaveText('Logged in', { timeout: 30_000 });
      await expect(logged.locator('dd')).toHaveText('Seconds');
      await checkPage(page, 'j3-plank-page');

      await page.goto('/training/pool');
      await normalText(page);
      await page.getByRole('button', { name: `More for ${WALK}`, exact: true }).click();
      await page
        .locator('.tb-menu-pane .item')
        .filter({ hasText: /^Edit$/ })
        .click();
      const sheet = page.getByRole('dialog', { name: 'Edit exercise' });
      await expect(sheet.locator('[data-logging-locked]')).toHaveText('Minutes (cardio)');
      await expect(sheet.locator('[data-type-locked]')).toContainText(
        'Sets are logged on it, so its type and how it’s logged stay as they are.',
      );
      await expect(kitSelect(sheet, 'How you log it')).toHaveCount(0);
      await checkPage(page, 'j3-walk-sheet-locked');
      await sheet.getByRole('button', { name: 'Cancel' }).click();
      await expect(sheet).toHaveCount(0);
    });

    const own = await api<{ id: string; firstName: string }>(
      page,
      'GET',
      '/api/client-profile/me',
      { tenantId },
    );
    expect(own.status, JSON.stringify(own.body)).toBe(200);

    await test.step('TB Gym’s Owner at 1440 x 900: Plank’s editor says “How a trainee logs it” and saves nothing; the trainee’s page keeps their training to the coach named for them', async () => {
      const context = await newContext(browser, LAPTOP);
      try {
        const owner = await context.newPage();
        const writes: string[] = [];
        owner.on('request', (request) => {
          if (isLibraryWrite(request.method(), new URL(request.url())))
            writes.push(`${request.method()} ${new URL(request.url()).pathname}`);
        });
        await signIn(owner, ACCOUNTS.houseOwner);
        await owner.goto('/training/exercises');
        await expect(owner.getByRole('heading', { name: 'Exercises', exact: true })).toBeVisible({
          timeout: 30_000,
        });
        await owner.locator('input[name="exercise-search"]').fill('Plank');
        const more = owner.getByRole('button', { name: 'More for Plank', exact: true }).first();
        await expect(more).toBeVisible({ timeout: 15_000 });
        await more.click();
        await owner.locator('.tb-menu-pane .item').filter({ hasText: /^Edit/ }).click();
        const editor = owner.getByRole('dialog');
        await expect(kitSelect(editor, 'How a trainee logs it').locator('.value')).toHaveText(
          'Seconds (a hold)',
        );
        await expect(kitSelect(editor, 'How a trainee logs it')).toContainText(
          'Seconds for a hold such as a plank; minutes for cardio such as a walk.',
        );
        await checkPage(owner, 'j3-owner-plank-editor-1440');
        await editor.getByRole('button', { name: 'Not now' }).click();
        await expect(editor).toHaveCount(0);
        expect(writes, 'the editor closed with nothing saved').toEqual([]);

        // Only the client's own coach reads their training, the Owner included (N9d1a): the house names its coach for
        // a new trainee, so the Owner's page says who reads it, and keeps the plan and payments.
        const details = await api<{ assignedCoachName: string | null }>(
          owner,
          'GET',
          `/api/clients/${own.body.id}`,
          { tenantId: await houseTenantId(owner) },
        );
        expect(details.status, JSON.stringify(details.body)).toBe(200);
        expect(details.body.assignedCoachName, 'the coach named for the trainee').toBe(HOUSE_COACH);
        await owner.goto(`/clients/${own.body.id}`);
        const closed = owner.locator('section.why');
        await expect(closed.getByRole('heading', { level: 2 })).toHaveText(
          `${own.body.firstName} trains on their own`,
          { timeout: 30_000 },
        );
        await expect(closed).toContainText(
          `${HOUSE_COACH} sees what ${own.body.firstName} logs and books their plans.`,
          { timeout: 30_000 },
        );
        // The record's own sections: the business side alone.
        await expect(owner.locator('app-section-nav').getByRole('link')).toHaveText([
          'Overview',
          'Service & access',
        ]);
        // The overview's panels fill after the record: the still waits for them.
        await expect(owner.locator('app-skeleton')).toHaveCount(0, { timeout: 30_000 });
        await checkPage(owner, 'j3-owner-trainee-on-their-own-1440');
      } finally {
        await context.close();
      }
    });

    await test.step('the trainee’s coach at 1440 x 900, read only: their lift history writes “45 s” and “45 s · 10 kg”, with no estimate and no line', async () => {
      const context = await newContext(browser, LAPTOP);
      try {
        const coach = await context.newPage();
        await signIn(coach, ACCOUNTS.houseCoach);
        await coach.goto(`/clients/${own.body.id}/training`);
        await expect(coach.getByRole('heading', { name: 'Strength history' })).toBeVisible({
          timeout: 30_000,
        });
        await coach.getByRole('button', { name: 'Another exercise' }).click();
        const history = coach.getByRole('dialog');
        await history.getByLabel('Another exercise').fill('Plank');
        await history.locator('[data-matches] label').filter({ hasText: 'Plank' }).first().click();
        const rows = history.locator('[data-performance] .set');
        await expect(rows.first()).toBeVisible({ timeout: 20_000 });
        expect((await rows.allInnerTexts()).map((row) => row.trim()).sort()).toEqual([
          '45 s',
          '45 s · 10 kg',
        ]);
        // A hold has no estimate and draws no line.
        await expect(history.locator('[data-estimate]')).toHaveCount(0);
        await expect(history.locator('app-sparkline')).toHaveCount(0);
        await checkPage(coach, 'j3-coach-holds-1440');
      } finally {
        await context.close();
      }
    });

    expect(crashes).toEqual([]);
    await putBackOwnWorkout(page, tenantId, sessionId);
    workoutId = null;
  } finally {
    if (workoutId) await putBackOwnWorkout(page, tenantId, workoutId).catch(() => undefined);
    await trainee.context.close();
  }
});
