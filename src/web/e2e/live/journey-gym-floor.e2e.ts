import type { Dialog, Locator, Page, Route } from '@playwright/test';
import { api, expect, requireLive, test } from './support';
import { biggerText, checkPage, newTrainee, PHONE } from './journey-support';

/**
 * Journey 3 of the trainee fix plan's T24b, the gym floor, walked live on T24a's demo at 360 x 800: a brand-new
 * trainee of the house (no program: the first run ended with nothing) starts a workout of their own from Today's
 * "Start a workout", adds TB Gym's exercises from the picker and logs them in the player.
 *
 * - A ✓ whose save TB Gym never answers (the set's PUT held by the test, the gym tester's way): "Saving…" on the set's
 *   own line from a second, Finish saying a set is still saving, then at the player's eight seconds that the set may
 *   not be saved, the tick usable again and the numbers kept, nothing sent again by itself; once the signal is back
 *   the tick reads the workout first and logs the set once. Then a set TB Gym logged whose answer never came back
 *   (the PUT sent on, its answer held): the same words, and the next tap finds it logged and sends nothing (CX05a,
 *   its item 6; TRN-017).
 * - Sets kept on the phone and sent from any page (CX34b2): two sets logged with no signal, Today's line naming them, Me
 *   reloaded with the signal back sends them with no player (TB Gym's read shows each once); a set waiting at a sign-out
 *   from Me asks first, "Stay" keeps it and it is sent once the signal is back, and signing out then asks nothing.
 * - Add set with no signal (CX34b3, the coachless review's B15): two rows drawn at once and logged on the phone, the last
 *   taken away with nothing sent; the signal back, one set added and logged once (TB Gym's read shows it); one added
 *   before a reload, its add held, drawn in its place waiting with its numbers, then TB Gym's set.
 * - At 200% text, the phone's Back closes the picker, the rest chip's list and "Finish workout?" and the player
 *   stays; with nothing open the next Back is Today, inside TB Gym (CX05b1, its computed resolution); numbers typed
 *   and not logged wait across ×, asking nothing, and the player opens on the exercise holding them (CX05b2).
 * - On its side at 800 x 360, the first set sits beside the exercise with its ✓ and boxes on the first screen, and
 *   Enter in a set's box logs it as ✓ does: Shift+Enter sends nothing, focus goes to Edit set, "Set saved." is heard
 *   and not drawn (CX45a).
 * - The rest clock in a workout of one's own: 1:30 until chosen, the exercise's chip choosing 2:00 and then no timer,
 *   kept on this phone per exercise across a reload, nothing sent; × to Today, the plate counts down as "Continue your
 *   workout, resting" and opens the player on the exercise it names (CX12, TRN-033).
 *
 * Each test signs up a trainee of its own (newTrainee makes the week's room and puts the figure back); nothing else
 * is changed. The server's clock never moves: the eight seconds and the rests are the phone's.
 */
requireLive();

test.use(PHONE);

interface OwnSet {
  readonly performanceId: string;
  readonly isCompleted: boolean;
  readonly actualLoad: number | string | null;
  readonly actualRepetitions: number | string | null;
  readonly actualLoadUnit: string | null;
}

interface OwnWorkoutRead {
  readonly workoutExecutionId: string;
  readonly status: string;
  readonly exercises: readonly {
    readonly performanceId: string;
    readonly exerciseName: string;
    readonly sets: readonly OwnSet[];
  }[];
}

/** A set logged or changed: `PUT /api/training/me/workouts/{id}/sets/{setId}` (the ✓'s request). */
const isSetSave = (url: URL): boolean =>
  /^\/api\/training\/me\/workouts\/[^/]+\/sets\/[^/]+$/.test(url.pathname);

/** A set added to an exercise: the picker's first set, or Add set (`POST …/exercises/{id}/sets`). */
const isSetAdd = (url: URL): boolean =>
  /^\/api\/training\/me\/workouts\/[^/]+\/exercises\/[^/]+\/sets$/.test(url.pathname);

/** The running workout of one's own as TB Gym holds it. */
async function ownWorkout(page: Page, tenantId: string): Promise<OwnWorkoutRead> {
  const today = await api<{ ownWorkout?: OwnWorkoutRead | null }>(
    page,
    'GET',
    '/api/training/me/today',
    { tenantId },
  );
  expect(today.status, JSON.stringify(today.body)).toBe(200);
  expect(today.body.ownWorkout, 'a workout of one’s own').toBeTruthy();
  return today.body.ownWorkout!;
}

/** Uncaught errors on the page: a real defect, whatever the console says about requests. */
function uncaught(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Today's "Start a workout" (N9b3): the player opens on the new workout of one's own, by its id. */
async function startOwnWorkout(page: Page): Promise<string> {
  const card = page.locator('section.today-card');
  await expect(card.getByRole('heading', { name: 'Your workout' })).toBeVisible();
  await card.getByRole('button', { name: 'Start a workout' }).click();
  await page.waitForURL(
    (url) => url.pathname === '/training/today' && url.searchParams.has('sessionId'),
  );
  await expect(page.locator('.player-top .eyebrow')).toHaveText('YOUR OWN WORKOUT');
  await expect(page.getByRole('heading', { level: 2, name: 'No exercises yet' })).toBeVisible();
  return new URL(page.url()).searchParams.get('sessionId')!;
}

/** The picker: each of TB Gym's exercises added with its first set, then Done; the first added is shown. */
async function addExercises(page: Page, names: readonly string[]): Promise<void> {
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  const picker = page.getByRole('dialog', { name: 'Add an exercise' });
  for (const name of names) {
    const setAdded = page.waitForResponse(
      (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
    );
    await picker.getByRole('button', { name: `Add ${name}`, exact: true }).click();
    expect((await setAdded).status()).toBeLessThan(300);
    await expect(
      picker.getByRole('button', { name: `Add ${name} again`, exact: true }),
    ).toBeVisible();
  }
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: names[0] })).toBeVisible();
}

/**
 * kg on the player's plates choice: the account never chose a unit (newTrainee), so this also makes kg the account's
 * (TRN-029 v3) and keeps CX01's "kg or lb?" question, journey 1's, out of this journey.
 */
async function chooseKilograms(page: Page): Promise<void> {
  // The kit's segmented control: a fieldset named by its legend, native radios inside.
  const kg = page
    .getByRole('group', { name: 'Your gym’s plates: kg or lb' })
    .getByRole('radio', { name: 'kg' });
  await kg.click();
  await expect(kg).toBeChecked();
}

/** The shown exercise's set cards, and each card's boxes and ✓ (a set of one's own reads Weight, CX03b2). */
const setCards = (page: Page): Locator => page.locator('section.workout-exercise .set-card');
const weightOf = (card: Locator): Locator =>
  card.getByRole('spinbutton', { name: 'Actual weight', exact: true });
const repsOf = (card: Locator): Locator =>
  card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
const tickOf = (card: Locator): Locator => card.getByRole('button', { name: 'Log set' });
const restTimer = (page: Page): Locator => page.getByRole('timer', { name: 'Rest timer' });
const restChip = (page: Page): Locator =>
  page.locator('.exercise-actions app-menu.rest-length button.chip');

/** Ends a counting rest with Skip, so the next tap has the room (the card sits over the page's foot). */
async function skipRest(page: Page): Promise<void> {
  await restTimer(page).getByRole('button', { name: 'Skip' }).click();
  await expect(restTimer(page)).toHaveCount(0);
}

test('a ✓ whose save is held says Saving…, then at eight seconds waits on the phone, drawn logged, with Finish waiting for it; the signal back, it is sent by itself and logged once, an answer lost on its way back too (CX05a, CX34b1)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const trainee = await newTrainee(browser, { firstName: 'Floor' });
  const { page, tenantId } = trainee;
  const crashes = uncaught(page);
  try {
    await checkPage(page, 'j3-today-start');
    await startOwnWorkout(page);
    await checkPage(page, 'j3-own-empty');
    await addExercises(page, ['Back Squat']);
    await chooseKilograms(page);
    const card = setCards(page).first();
    await weightOf(card).fill('40');
    await repsOf(card).fill('5');

    // The gym floor's signal gone (the coachless review's B4): the set's save is held and never answered.
    const held: Route[] = [];
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(isSetSave, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      held.push(route);
      await released;
      // The page dropped it at its limit already; this only lets the handler end.
      await route.abort().catch(() => undefined);
    });
    try {
      const tick = tickOf(card);
      const tappedAt = Date.now();
      await tick.click();
      await expect.poll(() => held.length).toBe(1);
      // "Saving…" on the set's own line from a second, never at once.
      await expect(card.locator('.set-saving')).toHaveText('Saving…');
      expect(Date.now() - tappedAt).toBeGreaterThanOrEqual(900);

      // At eight seconds from the tap: drawn logged, waiting, with the workout's line; nothing asks for a tap.
      await expect(card.locator('[data-set-waiting]')).toHaveText(
        'Waiting for a signal. It’s sent by itself.',
      );
      expect(Date.now() - tappedAt).toBeGreaterThanOrEqual(7_500);
      await expect(page.locator('[data-waiting-line]')).toHaveText(
        '1 set is waiting for a signal. It’s sent by itself.',
      );
      await expect(card.locator('.logged-set')).toHaveText('40 kg × 5');
      await expect(page.getByText('Tap the tick')).toHaveCount(0);
      // Finish sends it first and, with no signal, says it waits for it.
      await page.getByRole('button', { name: 'Finish workout' }).click();
      await expect(page.locator('#training-error-summary')).toHaveText(
        'A set is still waiting for a signal. Finish once it’s saved.',
      );
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect((await ownWorkout(page, tenantId)).exercises[0].sets[0].isCompleted).toBe(false);
      await checkPage(page, 'j3-cx34b1-waiting');
    } finally {
      release();
      await page.unroute(isSetSave);
    }

    // The signal back: the queue reads the workout and sends the set once, by itself, under its key.
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        isSetSave(new URL(response.url())) &&
        response.status() === 200,
    );
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await saved;
    await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
    await expect(card.locator('[data-set-waiting]')).toHaveCount(0);
    await expect(card.locator('.logged-set')).toHaveText('40 kg × 5');
    await expect(page.locator('.save-status')).toContainText('Set saved.');
    const set = (await ownWorkout(page, tenantId)).exercises[0].sets[0];
    expect(set.isCompleted).toBe(true);
    expect(Number(set.actualLoad)).toBe(40);
    expect(Number(set.actualRepetitions)).toBe(5);
    expect(set.actualLoadUnit).toBe('Kilogram');
    // A set waiting on the phone was logged by the person, so its rest started (CX12).
    await expect(restTimer(page)).toBeVisible();
    await skipRest(page);

    // The answer lost on its way back: TB Gym logs set 2, the phone never hears it. It waits; the signal back, the
    // queue sends it again under the same key, which TB Gym answers as the first time, so it is logged once (TRN-058).
    const added = page.waitForResponse(
      (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
    );
    await page.getByRole('button', { name: 'Add set' }).click();
    expect((await added).status()).toBeLessThan(300);
    const second = setCards(page).nth(1);
    await expect(weightOf(second)).toHaveValue('40');
    await expect(repsOf(second)).toHaveValue('5');
    const reached: number[] = [];
    const keys: string[] = [];
    let answer = (): void => undefined;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route(isSetSave, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      keys.push((route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey);
      // Sent on to TB Gym with the page's cookies and headers; only its answer is held.
      const response = await route.fetch();
      reached.push(response.status());
      await answered;
      await route.fulfill({ response }).catch(() => undefined);
    });
    try {
      await tickOf(second).click();
      await expect(second.locator('[data-set-waiting]')).toBeVisible({ timeout: 12_000 });
      expect(reached).toEqual([200]);
      expect(
        (await ownWorkout(page, tenantId)).exercises[0].sets.map((one) => one.isCompleted),
        'TB Gym logged it though the phone never heard',
      ).toEqual([true, true]);
    } finally {
      answer();
      await page.unroute(isSetSave);
    }
    const replay = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && isSetSave(new URL(response.url())),
    );
    const sentAgain = page.waitForRequest(
      (request) => request.method() === 'PUT' && isSetSave(new URL(request.url())),
    );
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    expect((await replay).status()).toBe(200);
    expect((await sentAgain).postDataJSON()).toMatchObject({ idempotencyKey: keys[0] });
    await expect(second.locator('[data-set-waiting]')).toHaveCount(0);
    await expect(second.locator('.logged-set')).toHaveText('40 kg × 5');
    await expect(page.getByText('another phone or tab')).toHaveCount(0);
    const logged = (await ownWorkout(page, tenantId)).exercises[0].sets;
    expect(logged.map((one) => one.isCompleted)).toEqual([true, true]);
    await skipRest(page);
    expect(crashes).toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('sets kept on the phone are sent from Me after a reload, with no player; a sign-out with one waiting asks first, Stay keeps it, and it is sent once the signal is back (CX34b2)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const trainee = await newTrainee(browser, { firstName: 'Chalk' });
  const { page, tenantId } = trainee;
  const crashes = uncaught(page);
  // No signal for a set's save alone: the picker, Add set and the reads still go, so the pages can be walked.
  const noSignal = (route: Route) =>
    route.request().method() === 'PUT' ? route.abort('internetdisconnected') : route.fallback();
  const setSaved = () =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        isSetSave(new URL(response.url())) &&
        response.status() === 200,
    );
  try {
    const sessionId = await startOwnWorkout(page);
    await addExercises(page, ['Back Squat']);
    await chooseKilograms(page);
    await weightOf(setCards(page).first()).fill('40');
    await repsOf(setCards(page).first()).fill('5');

    // Two sets logged with no signal: each waits on the phone, drawn logged.
    await page.route(isSetSave, noSignal);
    await tickOf(setCards(page).first()).click();
    await expect(setCards(page).first().locator('[data-set-waiting]')).toBeVisible();
    await skipRest(page);
    await page.getByRole('button', { name: 'Add set' }).click();
    const second = setCards(page).nth(1);
    await weightOf(second).fill('42.5');
    await repsOf(second).fill('5');
    await tickOf(second).click();
    await expect(second.locator('[data-set-waiting]')).toBeVisible();
    await skipRest(page);
    await expect(page.locator('[data-waiting-line]')).toHaveText(
      '2 sets are waiting for a signal. They’re sent by themselves.',
    );

    // Today names them above its card, in the player's words.
    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await expect(page.locator('[data-sets-waiting]')).toHaveText(
      '2 sets are waiting for a signal. They’re sent by themselves.',
    );
    await checkPage(page, 'j3-cx34b2-today-two-waiting');

    // Me, reloaded there with the signal back: the client's bar starts the queue, which sends both with no player.
    await page.locator('a.today-me').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
    await page.unroute(isSetSave);
    const both = Promise.all([setSaved(), setSaved()]);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
    await both;
    expect(new URL(page.url()).pathname).toBe('/me');
    await expect(page.locator('app-today-training')).toHaveCount(0);
    await expect
      .poll(async () =>
        (await ownWorkout(page, tenantId)).exercises[0].sets.map((set) => [
          set.isCompleted,
          Number(set.actualLoad),
        ]),
      )
      .toEqual([
        [true, 40],
        [true, 42.5],
      ]);
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.keys(localStorage).filter((key) => key.endsWith(':sets-waiting')),
        ),
      )
      .toEqual([]);

    // One more set with no signal, then a sign-out from Me: asked first; Stay keeps it, and the person signed in.
    await page.goto(`/training/today?sessionId=${sessionId}`);
    await expect(setCards(page)).toHaveCount(2);
    await page.getByRole('button', { name: 'Add set' }).click();
    const third = setCards(page).nth(2);
    await weightOf(third).fill('45');
    await repsOf(third).fill('3');
    await page.route(isSetSave, noSignal);
    await tickOf(third).click();
    await expect(third.locator('[data-set-waiting]')).toBeVisible();
    await skipRest(page);
    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await expect(page.locator('[data-sets-waiting]')).toHaveText(
      '1 set is waiting for a signal. It’s sent by itself.',
    );
    await page.locator('a.today-me').click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    const question = page.getByRole('dialog', { name: 'Sign out with sets not saved?' });
    await expect(question).toContainText(
      '1 set you logged hasn’t reached TB Gym yet. If you sign out now, it’s lost.',
    );
    await checkPage(page, 'j3-cx34b2-sign-out-question');
    await question.getByRole('button', { name: 'Stay' }).click();
    await expect(question).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe('/me');

    // The signal back, it is sent by itself; signing out then asks nothing.
    await page.unroute(isSetSave);
    const thirdSaved = setSaved();
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await thirdSaved;
    await expect
      .poll(async () =>
        (await ownWorkout(page, tenantId)).exercises[0].sets.map((set) => set.isCompleted),
      )
      .toEqual([true, true, true]);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL((url) => url.pathname === '/auth/sign-in');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(crashes).toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('with no signal Add set draws a row at once and its set is logged on the phone; the last taken away goes with nothing sent; the signal back, one set is added and logged once, and one added before a reload is drawn, then TB Gym’s (CX34b3, B15)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const trainee = await newTrainee(browser, { firstName: 'Basement' });
  const { page, context, tenantId } = trainee;
  const crashes = uncaught(page);
  // A set removed is a DELETE on …/sets/{id}: none goes in this test, the set taken away never having reached TB Gym.
  const removals: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE' && isSetSave(new URL(request.url())))
      removals.push(request.url());
  });
  const setSaved = () =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        isSetSave(new URL(response.url())) &&
        response.status() === 200,
    );
  try {
    await startOwnWorkout(page);
    await addExercises(page, ['Back Squat']);
    await chooseKilograms(page);
    const first = setCards(page).first();
    await weightOf(first).fill('40');
    await repsOf(first).fill('5');
    const firstSaved = setSaved();
    await tickOf(first).click();
    await firstSaved;
    await skipRest(page);

    // The basement: no signal at all. Add set twice, by keyboard: two rows at once, each logged on the phone.
    await context.setOffline(true);
    const addSet = page.getByRole('button', { name: 'Add set' });
    await addSet.focus();
    await page.keyboard.press('Enter');
    await expect(setCards(page)).toHaveCount(2);
    await addSet.focus();
    await page.keyboard.press('Enter');
    await expect(setCards(page)).toHaveCount(3);
    await expect(page.locator('#training-error-summary')).toHaveText('');
    for (const [index, weight, reps] of [
      [1, '42.5', '5'],
      [2, '45', '3'],
    ] as const) {
      const card = setCards(page).nth(index);
      await weightOf(card).fill(weight);
      await repsOf(card).fill(reps);
      await tickOf(card).focus();
      await page.keyboard.press('Enter');
      await expect(card.locator('[data-set-waiting]')).toHaveText(
        'Waiting for a signal. It’s sent by itself.',
      );
      await skipRest(page);
    }
    await expect(page.locator('[data-waiting-line]')).toHaveText(
      '2 sets are waiting for a signal. They’re sent by themselves.',
    );
    await checkPage(page, 'j3-cx34b3-two-added-offline');

    // The last taken away, asked since it is logged: gone at once, and nothing goes for it.
    await page.getByRole('button', { name: 'Remove last set' }).click();
    const ask = page.getByRole('dialog', { name: 'Remove set 3?' });
    await ask.getByRole('button', { name: 'Remove set' }).click();
    await expect(setCards(page)).toHaveCount(2);
    await expect(page.locator('[data-waiting-line]')).toHaveText(
      '1 set is waiting for a signal. It’s sent by itself.',
    );

    // The signal back: one set added and logged once, under TB Gym's id.
    const saved = setSaved();
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await saved;
    await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
    const second = setCards(page).nth(1);
    await expect(second.locator('[data-set-waiting]')).toHaveCount(0);
    await expect(second.locator('.logged-set')).toHaveText('42.5 kg × 5');
    await expect
      .poll(async () =>
        (await ownWorkout(page, tenantId)).exercises[0].sets.map((set) => [
          set.isCompleted,
          Number(set.actualLoad),
        ]),
      )
      .toEqual([
        [true, 40],
        [true, 42.5],
      ]);
    const ids = (await ownWorkout(page, tenantId)).exercises[0].sets.map(
      (set) => set.performanceId,
    );
    await expect(second).toHaveAttribute('data-set-id', ids[1]);
    await checkPage(page, 'j3-cx34b3-sent');

    // One more added and logged offline, then a reload with the signal back while its add is held: the set added
    // before the reload is drawn in its place, waiting with its numbers, then TB Gym's set once the add goes.
    await context.setOffline(true);
    await addSet.click();
    const third = setCards(page).nth(2);
    await weightOf(third).fill('45');
    await repsOf(third).fill('3');
    await tickOf(third).click();
    await expect(third.locator('[data-set-waiting]')).toBeVisible();
    await skipRest(page);
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(isSetAdd, async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await released;
      await route.continue().catch(() => undefined);
    });
    try {
      await context.setOffline(false);
      // Waiting in this browser session alone (an unticked sign-in), the set makes the browser ask before a reload.
      const leave = (dialog: Dialog) => void dialog.accept();
      page.on('dialog', leave);
      await page.reload();
      page.off('dialog', leave);
      await expect(setCards(page)).toHaveCount(3);
      await expect(setCards(page).nth(2)).toHaveAttribute('data-set-id', /^waiting-/);
      await expect(setCards(page).nth(2).locator('[data-set-waiting]')).toBeVisible();
      await expect(setCards(page).nth(2).locator('.logged-set')).toHaveText('45 kg × 3');
      await checkPage(page, 'j3-cx34b3-reload-drawn');
      const thirdSaved = setSaved();
      release();
      await thirdSaved;
    } finally {
      release();
      await page.unroute(isSetAdd);
    }
    await expect(setCards(page).nth(2).locator('[data-set-waiting]')).toHaveCount(0);
    await expect(setCards(page).nth(2)).not.toHaveAttribute('data-set-id', /^waiting-/);
    await expect
      .poll(async () =>
        (await ownWorkout(page, tenantId)).exercises[0].sets.map((set) => [
          set.isCompleted,
          Number(set.actualLoad),
        ]),
      )
      .toEqual([
        [true, 40],
        [true, 42.5],
        [true, 45],
      ]);
    expect(removals).toEqual([]);
    expect(crashes).toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('at 200% text Back closes the picker, the rest chip’s list and Finish workout? and stays; the next Back is Today; typed numbers wait across × (CX05b1, CX05b2)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const trainee = await newTrainee(browser, { firstName: 'Back' });
  const { page, tenantId } = trainee;
  const crashes = uncaught(page);
  try {
    await biggerText(page);
    await checkPage(page, 'j3-today-start-200');
    const workoutId = await startOwnWorkout(page);
    const onPlayer = (url: URL) =>
      url.pathname === '/training/today' && url.searchParams.get('sessionId') === workoutId;

    // The picker open: Back closes it, the player stays at its address and focus goes back to Add an exercise.
    await page.getByRole('button', { name: 'Add an exercise' }).click();
    const picker = page.getByRole('dialog', { name: 'Add an exercise' });
    await expect(picker.getByRole('button', { name: 'Add Back Squat', exact: true })).toBeVisible();
    await checkPage(page, 'j3-picker-200');
    await page.goBack();
    await expect(picker).toHaveCount(0);
    await expect.poll(() => onPlayer(new URL(page.url()))).toBe(true);
    await expect(page.getByRole('button', { name: 'Add an exercise' })).toBeFocused();

    await addExercises(page, ['Back Squat', 'Bench Press']);
    await checkPage(page, 'j3-two-exercises-200');

    // The rest chip's list open (CX12's small detail): Back closes it, focus back on the chip.
    const chip = restChip(page);
    await expect(chip).toHaveText('Rest 1:30');
    await chip.click();
    const list = page.locator(`#${await chip.getAttribute('aria-controls')}`);
    await expect(list).toBeVisible();
    await page.goBack();
    await expect(list).toHaveCount(0);
    await expect(chip).toHaveAttribute('aria-expanded', 'false');
    await expect(chip).toBeFocused();
    await expect.poll(() => onPlayer(new URL(page.url()))).toBe(true);

    // "Finish workout?" closed by Back is its safe answer: the workout keeps running.
    await page.getByRole('button', { name: 'Finish workout' }).click();
    const finish = page.getByRole('dialog', { name: 'Finish workout?' });
    await expect(finish).toBeVisible();
    await checkPage(page, 'j3-finish-question-200');
    await page.goBack();
    await expect(finish).toHaveCount(0);
    await expect.poll(() => onPlayer(new URL(page.url()))).toBe(true);
    await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
    expect((await ownWorkout(page, tenantId)).status).toBe('InProgress');

    // Nothing open: Back leaves the player for Today, the entry before it kept (B5), inside TB Gym.
    await page.goBack();
    await page.waitForURL((url) => url.pathname === '/');
    const card = page.locator('section.today-card');
    await expect(card.getByRole('link', { name: 'Your workout', exact: true })).toBeVisible();

    // Numbers typed and not logged on the second exercise, then ×: nothing is asked.
    await card.getByRole('link', { name: 'Your workout', exact: true }).click();
    await page.waitForURL(onPlayer);
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Bench Press' })).toBeVisible();
    await weightOf(setCards(page).first()).fill('30');
    await repsOf(setCards(page).first()).fill('8');
    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await page.waitForURL((url) => url.pathname === '/');
    await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toHaveCount(0);
    await expect(card).toContainText('0 of 2 sets logged');
    await checkPage(page, 'j3-today-own-in-progress-200');

    // The workout again: it opens on the exercise holding the kept numbers, in their boxes, unticked.
    await card.getByRole('link', { name: 'Your workout', exact: true }).click();
    await page.waitForURL(onPlayer);
    await expect(page.getByRole('heading', { level: 2, name: 'Bench Press' })).toBeVisible();
    await expect(page.getByText('EXERCISE 2 OF 2')).toBeVisible();
    await expect(weightOf(setCards(page).first())).toHaveValue('30');
    await expect(repsOf(setCards(page).first())).toHaveValue('8');
    await expect(setCards(page).first().locator('.logged-set')).toHaveCount(0);
    await checkPage(page, 'j3-kept-numbers-200');
    // Leaving logged nothing.
    const read = await ownWorkout(page, tenantId);
    expect(read.exercises.flatMap((exercise) => exercise.sets).some((set) => set.isCompleted)).toBe(
      false,
    );

    // A set logged at 200% text: the rest card's buttons take a line of their own inside the card, and the player's
    // last row (Finish workout on the last exercise) scrolls clear above it.
    // The first weighted set asks "kg or lb?" (CX01): this trainee never chose.
    await tickOf(setCards(page).first()).click();
    const units = page.getByRole('dialog', { name: 'kg or lb?' });
    await units.getByRole('button', { name: '20 kg' }).click();
    await expect(units).toHaveCount(0);
    await expect(page.locator('.logged-set')).toHaveCount(1);
    await expect(restTimer(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The card is measured once drawn, and the room at the foot follows (rest-timer.ts).
    await expect
      .poll(() =>
        page.evaluate(() => ({
          room: document.documentElement.style.getPropertyValue('--tb-rest-card-room'),
          padding: getComputedStyle(document.querySelector('.player')!).paddingBottom,
        })),
      )
      .toEqual({ room: expect.stringMatching(/^\d+(\.\d+)?px$/), padding: expect.any(String) });
    const resting = await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      const card = document.querySelector('[role="timer"]')!.getBoundingClientRect();
      const buttons = [...document.querySelectorAll('[role="timer"] button')].map((button) =>
        button.getBoundingClientRect(),
      );
      const foot = document.querySelector('.player-actions')!.getBoundingClientRect();
      return {
        card: { top: card.top, bottom: card.bottom, left: card.left, right: card.right },
        buttonsInside: buttons.every(
          (box) =>
            box.left >= card.left - 0.5 &&
            box.right <= card.right + 0.5 &&
            box.top >= card.top - 0.5 &&
            box.bottom <= card.bottom + 0.5,
        ),
        footBottom: foot.bottom,
        room: document.documentElement.style.getPropertyValue('--tb-rest-card-room'),
        scrollPadding: document.documentElement.style.scrollPaddingBlockEnd,
        playerPadding: getComputedStyle(document.querySelector('.player')!).paddingBottom,
        scrolled: window.scrollY,
        scrollHeight: document.documentElement.scrollHeight,
      };
    });
    expect(resting.buttonsInside, JSON.stringify(resting)).toBe(true);
    expect(resting.footBottom, JSON.stringify(resting)).toBeLessThanOrEqual(resting.card.top);
    await checkPage(page, 'j3-resting-200');
    await skipRest(page);
    expect(crashes).toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

/** The window's boxes of the first set's ✓ and two boxes, and of the exercise's heading, at the page's top. */
async function firstScreen(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.scrollTo(0, 0));
  return page.evaluate(() => {
    const box = (selector: string) => {
      const { top, bottom, left, right } = document
        .querySelector(selector)!
        .getBoundingClientRect();
      return { top, bottom, left, right };
    };
    return {
      scrolled: window.scrollY,
      height: window.innerHeight,
      width: document.documentElement.clientWidth,
      heading: box('.exercise-heading'),
      card: box('.set-card'),
      controls: [
        box('.set-card .log-set'),
        box('.set-card input[name="set-load"]'),
        box('.set-card input[name="set-reps"]'),
      ],
    };
  });
}

test('on its side at 800 × 360 the first set sits beside the exercise on the first screen, and Enter logs a set as ✓ does (CX45a)', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const trainee = await newTrainee(browser, { firstName: 'Side' });
  const { page, tenantId } = trainee;
  const crashes = uncaught(page);
  try {
    await startOwnWorkout(page);
    await addExercises(page, ['Back Squat']);
    await chooseKilograms(page);

    // The phone on its side: two columns starting on one line, the first set's ✓ and boxes on the first screen.
    await page.setViewportSize({ width: 800, height: 360 });
    await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
    const seen = await firstScreen(page);
    expect(seen.scrolled).toBe(0);
    for (const control of seen.controls) {
      expect(control.top, JSON.stringify(seen)).toBeGreaterThanOrEqual(0);
      expect(control.bottom, JSON.stringify(seen)).toBeLessThanOrEqual(seen.height);
      expect(control.right, JSON.stringify(seen)).toBeLessThanOrEqual(seen.width);
    }
    expect(seen.card.left, JSON.stringify(seen)).toBeGreaterThanOrEqual(seen.heading.right);
    expect(Math.abs(seen.card.top - seen.heading.top), JSON.stringify(seen)).toBeLessThan(24);
    await checkPage(page, 'j3-cx45a-side');

    // By keyboard: Shift+Enter sends nothing; Enter logs the set through ✓'s own path.
    const card = setCards(page).first();
    await weightOf(card).fill('40');
    const reps = repsOf(card);
    await reps.fill('5');
    const puts: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PUT' && isSetSave(new URL(request.url()))) puts.push(request.url());
    });
    await reps.press('Shift+Enter');
    await page.waitForTimeout(1_000);
    expect(puts).toEqual([]);
    await expect(reps).toBeFocused();
    const saved = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && isSetSave(new URL(response.url())),
    );
    await reps.press('Enter');
    expect((await saved).status()).toBe(200);
    await expect(card.locator('.logged-set')).toHaveText('40 kg × 5');
    // Focus where ✓ sends it, and the sentence heard and not drawn over the page.
    await expect(card.getByRole('button', { name: 'Edit set' })).toBeFocused();
    await expect(page.locator('.save-status')).toContainText('Set saved.');
    await expect(page.locator('.save-status .save-status-text')).toHaveCount(0);
    expect(puts).toHaveLength(1);
    await expect(restTimer(page)).toBeVisible();
    await skipRest(page);

    // A second set by keyboard: Add set starts it from set 1's numbers, and Enter in its weight box logs it.
    const added = page.waitForResponse(
      (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
    );
    await page.getByRole('button', { name: 'Add set' }).press('Enter');
    expect((await added).status()).toBeLessThan(300);
    const second = setCards(page).nth(1);
    await expect(second.locator('.set-copied')).toHaveText('Same as set 1');
    await expect(weightOf(second)).toHaveValue('40');
    await expect(repsOf(second)).toHaveValue('5');
    const savedAgain = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && isSetSave(new URL(response.url())),
    );
    await weightOf(second).press('Enter');
    expect((await savedAgain).status()).toBe(200);
    await expect(second.locator('.logged-set')).toHaveText('40 kg × 5');
    await expect(second.getByRole('button', { name: 'Edit set' })).toBeFocused();
    await skipRest(page);
    await checkPage(page, 'j3-cx45a-side-two-logged');

    const sets = (await ownWorkout(page, tenantId)).exercises[0].sets;
    expect(
      sets.map((set) => [set.isCompleted, Number(set.actualLoad), Number(set.actualRepetitions)]),
    ).toEqual([
      [true, 40, 5],
      [true, 40, 5],
    ]);
    expect(crashes).toEqual([]);
  } finally {
    await trainee.context.close();
  }
});

test('a workout of one’s own rests after each set: 1:30, the chip’s 2:00 and no timer, kept on this phone; the plate counts down and opens the player on its exercise (CX12)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const trainee = await newTrainee(browser, { firstName: 'Rest' });
  const { page, tenantId } = trainee;
  const crashes = uncaught(page);
  // A reload below: with nothing typed the browser asks nothing, and if it ever did, leaving is the answer.
  page.on('dialog', (dialog) => void dialog.accept());
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET' && path.startsWith('/api/'))
      writes.push(`${request.method()} ${path}`);
  });
  try {
    const workoutId = await startOwnWorkout(page);
    await addExercises(page, ['Back Squat', 'Bench Press']);
    await chooseKilograms(page);
    await expect(page.getByText('EXERCISE 1 OF 2')).toBeVisible();
    // Two more sets, each waited for: a change holds the page busy through the read after it.
    for (const count of [2, 3]) {
      const added = page.waitForResponse(
        (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
      );
      await page.getByRole('button', { name: 'Add set' }).click();
      expect((await added).status()).toBeLessThan(300);
      await expect(setCards(page)).toHaveCount(count);
    }

    // The chip first among the exercise's tools, a thumb's size, 1:30 until a length is chosen.
    const chip = restChip(page);
    await expect(chip).toHaveText('Rest 1:30');
    await expect(page.locator('.exercise-actions > :first-child')).toHaveClass(/rest-length/);
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Set 1 logged: the rest counts from 1:30.
    await weightOf(setCards(page).first()).fill('40');
    await repsOf(setCards(page).first()).fill('5');
    await tickOf(setCards(page).first()).click();
    await expect(page.locator('.logged-set')).toHaveCount(1);
    await expect(restTimer(page)).toContainText(/1:(30|2\d)/);
    await checkPage(page, 'j3-cx12-resting');
    await skipRest(page);

    // The chip's eight lengths, 1:30 marked; 2:00 chosen, and nothing about it is sent.
    await chip.click();
    const list = page.locator(`#${await chip.getAttribute('aria-controls')}`);
    await expect(list.locator('.item-title')).toHaveText([
      'No timer',
      '0:30',
      '1:00',
      '1:30',
      '2:00',
      '3:00',
      '4:00',
      '5:00',
    ]);
    await expect(list.locator('[aria-current="true"] .item-title')).toHaveText('1:30');
    // The list is a popover over the page, inline after its chip, so its words sit over the page's.
    await checkPage(page, 'j3-cx12-chip-open', { skipOverlap: true });
    const sentBefore = writes.length;
    await list.getByRole('button', { name: '2:00', exact: true }).click();
    await expect(chip).toHaveText('Rest 2:00');
    await expect(chip).toBeFocused();
    expect(writes.slice(sentBefore)).toEqual([]);

    // Set 2, which starts from set 1's numbers, rests 2:00.
    await page.getByRole('button', { name: 'Log set' }).first().click();
    await expect(page.locator('.logged-set')).toHaveCount(2);
    await expect(restTimer(page)).toContainText(/2:00|1:5\d/);
    await skipRest(page);

    // "No timer": set 3 rests nowhere.
    await chip.click();
    const sentBeforeNone = writes.length;
    await list.getByRole('button', { name: 'No timer', exact: true }).click();
    await expect(chip).toHaveText('No rest timer');
    expect(writes.slice(sentBeforeNone)).toEqual([]);
    await page.getByRole('button', { name: 'Log set' }).first().click();
    await expect(page.locator('.logged-set')).toHaveCount(3);
    await page.waitForTimeout(1_000);
    await expect(restTimer(page)).toHaveCount(0);

    // Kept on this phone, per exercise: after a reload the player opens on Bench Press (T5a), never chosen, at 1:30;
    // Back Squat still reads no timer.
    await page.reload();
    await expect(page.getByRole('heading', { level: 2, name: 'Bench Press' })).toBeVisible();
    await expect(restChip(page)).toHaveText('Rest 1:30');
    await page.getByRole('button', { name: 'Previous exercise' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
    await expect(restChip(page)).toHaveText('No rest timer');

    // Bench Press's set rests 1:30; the rest follows the exercise shown, Back Squat again, as × leaves.
    await page.getByRole('button', { name: /Next exercise/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Bench Press' })).toBeVisible();
    await weightOf(setCards(page).first()).fill('30');
    await repsOf(setCards(page).first()).fill('5');
    await tickOf(setCards(page).first()).click();
    await expect(setCards(page).first().locator('.logged-set')).toHaveText('30 kg × 5');
    await expect(restTimer(page)).toContainText(/1:(30|2\d)/);
    await page.getByRole('button', { name: 'Previous exercise' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
    const squat = (await ownWorkout(page, tenantId)).exercises.find(
      (exercise) => exercise.exerciseName === 'Back Squat',
    )!;
    await page.locator('.player-top').getByRole('link', { name: 'Back to Today' }).click();
    await page.waitForURL((url) => url.pathname === '/');

    // The plate counts it down, named for a workout nobody named yet, and links to the exercise shown.
    const plate = page.locator('app-client-tabs app-today-plate a.plate');
    await expect(plate).toHaveAttribute('data-look', 'resting');
    await expect(plate).toHaveAttribute('aria-label', 'Continue your workout, resting');
    await expect(plate).toHaveAttribute(
      'href',
      `/training/today?sessionId=${workoutId}&exercise=${squat.performanceId}`,
    );
    // Under 1:30 by now; a slow run may have reached the last minute.
    const time = page.locator('app-client-tabs .p-time');
    await expect(time).toHaveText(/^\s*(1:[0-2]\d|0:[0-5]\d)\s*$/);
    const first = (await time.textContent())?.trim();
    await expect.poll(async () => (await time.textContent())?.trim()).not.toBe(first);
    await checkPage(page, 'j3-cx12-plate-resting');

    // A tap opens the player on that exercise, the rest still counting.
    await plate.click();
    await page.waitForURL(
      (url) =>
        url.pathname === '/training/today' && url.searchParams.get('sessionId') === workoutId,
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
    await expect(restTimer(page)).toBeVisible();
    await skipRest(page);

    // Nothing about a rest ever went to the server (TRN-033: nothing prescribed is stored on a set).
    expect(writes.filter((write) => /rest/i.test(write))).toEqual([]);
    expect(crashes).toEqual([]);
  } finally {
    await trainee.context.close();
  }
});
