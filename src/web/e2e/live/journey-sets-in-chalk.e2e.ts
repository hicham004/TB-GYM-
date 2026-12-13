import type { Locator, Page, Route } from '@playwright/test';
import { ACCOUNTS, api, DEMO_PASSWORD, expect, memberships, requireLive, test } from './support';
import {
  biggerText,
  checkPage,
  newContext,
  newTrainee,
  PHONE,
  putBackOwnWorkout,
  withNoSignal,
} from './journey-support';

/**
 * The trainee fix plan's CX48b1 (the walk, phase G's gym floor), journeys 1 and 2: sets logged with no signal, walked
 * live at 360 x 800 on CX48a's demo with the network itself cut (`withNoSignal`, the lead's call L429), where
 * `journey-gym-floor.e2e.ts`'s CX34 tests hold back one route at a time.
 *
 * 1. A new trainee of the house, signed in with "Keep me signed in" ticked, in a workout of their own (CX34b1 to
 *    CX34b3): two sets with the signal; with none, three sets logged and drawn waiting, a set added and logged, a set
 *    added and taken away with nothing sent, Finish refused with its words, × to Today's line, and the player opened
 *    again, which needs a signal for its read (section 3's "CX34b1 · × and back with no signal"); the signal back, each
 *    set sent by itself once, said once, with no buzz, and drawn by Try again; a set waiting across a reload, drawn from
 *    the phone's storage, then saved once; and a sign-out with a set waiting, asked, Stay, then sent, and a sign-out
 *    that asks nothing and leaves nothing of the person in either storage. The waiting state once dark, once at 200%
 *    text, and the ✓ and Finish by keyboard alone (the moment's motion is the mocked suite's: the run is reduced).
 * 2. Atlas's Maya, a coach's client (the lead's call L430): a set logged in Maya's program with no signal is kept in
 *    local storage under the queue's own mark after a kept sign-in and in session storage after an unticked one, and
 *    sent once each time the signal is back. Maya's sets are put back as they were, through the API, in a `finally`.
 *
 * The trainee of journey 1 is the spec's own (one sign-up); Maya's sets are the only demo facts touched. A set's
 * numbers and a key never reach a still's name or a log line.
 */
requireLive();

test.use(PHONE);

interface OwnSet {
  readonly performanceId: string;
  readonly isCompleted: boolean;
  readonly actualLoad: number | string | null;
  readonly actualRepetitions: number | string | null;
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

/** What the player says once a set is saved with the signal: plain, or a record's words (T12b). */
const SET_SAVED = /Set saved\.|New PR: |Heaviest weight yet: |Most reps yet: /;

const WAITING_SET = 'Waiting for a signal. It’s sent by itself.';
const waitingLine = (sets: number): string =>
  sets === 1
    ? '1 set is waiting for a signal. It’s sent by itself.'
    : `${sets} sets are waiting for a signal. They’re sent by themselves.`;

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

/** Each exercise's sets as TB Gym holds them: logged or not, and the weight. */
async function loggedSets(page: Page, tenantId: string): Promise<[string, [boolean, number][]][]> {
  return (await ownWorkout(page, tenantId)).exercises.map((exercise) => [
    exercise.exerciseName,
    exercise.sets.map((set) => [set.isCompleted, Number(set.actualLoad)] as [boolean, number]),
  ]);
}

/** Uncaught errors on the page: a real defect, whatever the console says about requests. */
function uncaught(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** The answers TB Gym gave to each set's save, by the set's id. */
function setSaves(page: Page): Map<string, number[]> {
  const answers = new Map<string, number[]>();
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (response.request().method() !== 'PUT' || !isSetSave(url)) return;
    const id = url.pathname.split('/').at(-1)!;
    answers.set(id, [...(answers.get(id) ?? []), response.status()]);
  });
  return answers;
}

/** The phone's buzz counted on this page and every later one of its context (the moment's `navigator.vibrate`). */
async function countBuzz(page: Page): Promise<() => Promise<number>> {
  const install = () => {
    const holder = window as unknown as { __buzz?: number };
    holder.__buzz ??= 0;
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: () => {
        holder.__buzz = (holder.__buzz ?? 0) + 1;
        return true;
      },
    });
  };
  await page.context().addInitScript(install);
  await page.evaluate(install);
  return () => page.evaluate(() => (window as unknown as { __buzz?: number }).__buzz ?? 0);
}

/** The keys this browser keeps about people (`tb.me:<account id>:<name>`), in each storage. */
async function keptKeys(page: Page): Promise<{ local: string[]; session: string[] }> {
  return page.evaluate(() => ({
    local: Object.keys(localStorage).filter((key) => key.startsWith('tb.me:')),
    session: Object.keys(sessionStorage).filter((key) => key.startsWith('tb.me:')),
  }));
}

/** The key the queue keeps its sets under, for the signed-in account. */
async function waitingKey(page: Page): Promise<string> {
  const me = await api<{ id: string }>(page, 'GET', '/api/auth/me');
  expect(me.status, JSON.stringify(me.body)).toBe(200);
  return `tb.me:${me.body.id}:sets-waiting`;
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

/** kg on the player's plates choice, which also makes kg the account's (TRN-029 v3). */
async function chooseKilograms(page: Page): Promise<void> {
  const kg = page
    .getByRole('group', { name: 'Your gym’s plates: kg or lb' })
    .getByRole('radio', { name: 'kg' });
  await kg.click();
  await expect(kg).toBeChecked();
}

const setCards = (page: Page): Locator => page.locator('section.workout-exercise .set-card');
const weightOf = (card: Locator): Locator =>
  card.getByRole('spinbutton', { name: 'Actual weight', exact: true });
const repsOf = (card: Locator): Locator =>
  card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
const tickOf = (card: Locator): Locator => card.getByRole('button', { name: 'Log set' });
const restTimer = (page: Page): Locator => page.getByRole('timer', { name: 'Rest timer' });
const addSetButton = (page: Page): Locator => page.getByRole('button', { name: 'Add set' });

/** Ends a counting rest with Skip, when one counts, so the next tap has the room. */
async function skipRest(page: Page): Promise<void> {
  const skip = restTimer(page).getByRole('button', { name: 'Skip' });
  await skip.click({ timeout: 5_000 }).catch(() => undefined);
  await expect(restTimer(page)).toHaveCount(0);
}

/** The numbers typed into a set's boxes, then its ✓: pressed with Enter on the focused ✓ when `byKeyboard`. */
async function logSet(
  card: Locator,
  weight: string,
  reps: string,
  byKeyboard = false,
): Promise<void> {
  await weightOf(card).fill(weight);
  await repsOf(card).fill(reps);
  if (byKeyboard) {
    await tickOf(card).focus();
    await card.page().keyboard.press('Enter');
  } else {
    await tickOf(card).click();
  }
}

/** Add set with the signal: the row drawn once TB Gym answers. */
async function addSetWithSignal(page: Page): Promise<void> {
  const count = await setCards(page).count();
  const added = page.waitForResponse(
    (response) => response.request().method() === 'POST' && isSetAdd(new URL(response.url())),
  );
  await addSetButton(page).click();
  expect((await added).status()).toBeLessThan(300);
  await expect(setCards(page)).toHaveCount(count + 1);
  await expect(setCards(page).nth(count)).not.toHaveAttribute('data-set-id', /^waiting-/);
}

/** The phone's `online` event, as a phone gives when its signal comes back (Playwright's switch may not send it). */
const signalBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

test('journey 1 · a trainee of the house logs with no signal: sets drawn waiting, one added, one taken away, Finish refused, Today’s line; the signal back, each saved once with no buzz; one kept across a reload; a sign-out asked, Stay, then nothing left behind (CX34b1 to CX34b3, Q13 (a))', async ({
  browser,
}) => {
  test.setTimeout(360_000);
  const trainee = await newTrainee(browser, { firstName: 'Chalkboard' });
  const { page, context, tenantId } = trainee;
  const crashes = uncaught(page);
  const saves = setSaves(page);
  const buzz = await countBuzz(page);
  // A set removed is a DELETE on …/sets/{id}: none goes here, the only set taken away never having reached TB Gym.
  const removals: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE' && isSetSave(new URL(request.url())))
      removals.push(request.url());
  });
  let workoutId: string | null = null;
  try {
    const key = await waitingKey(page);
    const sessionId = await startOwnWorkout(page);
    workoutId = sessionId;

    await test.step('with the signal: two exercises, a set of each logged, "Set saved."', async () => {
      await addExercises(page, ['Back Squat', 'Bench Press']);
      await chooseKilograms(page);
      await logSet(setCards(page).first(), '40', '5');
      await expect(page.locator('.save-status')).toHaveText(SET_SAVED);
      await skipRest(page);
      await addSetWithSignal(page);
      await addSetWithSignal(page);
      await page.getByRole('button', { name: /^Next exercise/ }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Bench Press' })).toBeVisible();
      await logSet(setCards(page).first(), '30', '8');
      await expect(page.locator('.save-status')).toHaveText(SET_SAVED);
      await skipRest(page);
      await addSetWithSignal(page);
      expect(await loggedSets(page, tenantId)).toEqual([
        [
          'Back Squat',
          [
            [true, 40],
            [false, 0],
            [false, 0],
          ],
        ],
        [
          'Bench Press',
          [
            [true, 30],
            [false, 0],
          ],
        ],
      ]);
    });

    const buzzBefore = await buzz();
    // From here, each answer counted is a set logged with no signal.
    saves.clear();
    await test.step('no signal: three sets drawn waiting, one added and logged, one added and taken away, Finish refused, × and back, Today’s line', async () => {
      await withNoSignal(context, async () => {
        // Bench Press's second set, by keyboard: drawn logged, waiting, and the workout's line says so.
        const bench = setCards(page).nth(1);
        await logSet(bench, '32.5', '8', true);
        await expect(bench.locator('[data-set-waiting]')).toHaveText(WAITING_SET);
        await expect(bench.locator('.logged-set')).toHaveText('32.5 kg × 8');
        await skipRest(page);
        await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(1));
        // Heard once on the status line, which a screen reader reads; the line itself is no live region.
        await expect(page.locator('.save-status')).toHaveText(waitingLine(1));

        // Back to Back Squat: its second and third sets, by keyboard.
        await page.getByRole('button', { name: 'Previous exercise' }).click();
        await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
        for (const [index, weight] of [
          [1, '42.5'],
          [2, '45'],
        ] as const) {
          const card = setCards(page).nth(index);
          await logSet(card, weight, '5', true);
          await expect(card.locator('[data-set-waiting]')).toHaveText(WAITING_SET);
          await skipRest(page);
        }
        await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(3));
        await checkPage(page, 'j1-three-waiting');

        // Add set: a fourth row at once, a stand-in until TB Gym adds it, and it is logged.
        await addSetButton(page).click();
        await expect(setCards(page)).toHaveCount(4);
        const fourth = setCards(page).nth(3);
        await expect(fourth).toHaveAttribute('data-set-id', /^waiting-/);
        await logSet(fourth, '47.5', '3');
        await expect(fourth.locator('[data-set-waiting]')).toHaveText(WAITING_SET);
        await skipRest(page);
        await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(4));

        // One more added and taken away again: a stand-in never sent, gone at once.
        await addSetButton(page).click();
        await expect(setCards(page)).toHaveCount(5);
        // An empty set asks nothing as it goes (only a logged one asks, "Remove set {n}?").
        await page.getByRole('button', { name: 'Remove last set' }).click();
        await expect(setCards(page)).toHaveCount(4);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(4));

        // Finish, by keyboard: it finishes nothing and says why, focus on its words.
        const finish = page.getByRole('button', { name: 'Finish workout', exact: true });
        await finish.focus();
        await page.keyboard.press('Enter');
        // The queue is run first, within its eight seconds; with sets still waiting no question opens.
        const summary = page.locator('#training-error-summary');
        await expect(summary).toHaveText(
          '4 sets are still waiting for a signal. Finish once they’re saved.',
          { timeout: 15_000 },
        );
        await expect(summary).toBeFocused();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('region', { name: 'Workout summary' })).toHaveCount(0);
        await checkPage(page, 'j1-finish-refused');

        // × to Today: its line names them, above the day's card.
        await page.locator('.player-top a.round').click();
        await page.waitForURL((url) => url.pathname === '/');
        await expect(page.locator('[data-sets-waiting]')).toHaveText(waitingLine(4));
        await checkPage(page, 'j1-today-four-waiting');

        // The player opened again, still with no signal: it reads the workout from TB Gym each time it opens, so it
        // says it couldn't (section 3's "CX34b1 · × and back with no signal"), and that nothing logged is lost.
        await page.goBack();
        await page.waitForURL((url) => url.pathname === '/training/today');
        await expect(
          page.getByRole('heading', { name: 'Your workout couldn’t be loaded' }),
        ).toBeVisible();
        await expect(page.getByText('Nothing you logged is lost.')).toBeVisible();
        await checkPage(page, 'j1-player-again-no-signal');
      });
      expect([...saves.values()].flat(), 'nothing reached TB Gym with no signal').toEqual([]);
    });

    await test.step('the signal back: each set saved once, the added one under TB Gym’s id, said once, with no buzz', async () => {
      await signalBack(page);
      // Sent by themselves while the player still shows its failed read, each once, and said once, quietly.
      await expect
        .poll(() => [...saves.values()].flat().filter((status) => status === 200).length, {
          timeout: 45_000,
        })
        .toBe(4);
      expect([...saves.values()]).toEqual([[200], [200], [200], [200]]);
      await expect(page.locator('.save-status')).toHaveText('4 sets saved.');
      expect(await buzz(), 'no buzz for sets saved late').toBe(buzzBefore);
      // Try again reads the workout: every set drawn logged, the one added with no signal under TB Gym's id.
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
      await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
      expect(await loggedSets(page, tenantId)).toEqual([
        [
          'Back Squat',
          [
            [true, 40],
            [true, 42.5],
            [true, 45],
            [true, 47.5],
          ],
        ],
        [
          'Bench Press',
          [
            [true, 30],
            [true, 32.5],
          ],
        ],
      ]);
      const ids = (await ownWorkout(page, tenantId)).exercises[0].sets.map(
        (set) => set.performanceId,
      );
      await expect(setCards(page).nth(3)).toHaveAttribute('data-set-id', ids[3]);
      await expect(setCards(page).locator('[data-set-waiting]')).toHaveCount(0);
      expect(await buzz(), 'no buzz for sets saved late').toBe(buzzBefore);
      await expect.poll(() => keptKeys(page)).toEqual({ local: [], session: [] });
      await checkPage(page, 'j1-four-saved');
    });

    await test.step('dark, no signal: a set waiting across a reload, drawn from the phone, then saved once', async () => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await addSetWithSignal(page);
      const fifth = setCards(page).nth(4);
      const fifthId = (await fifth.getAttribute('data-set-id'))!;
      let release = (): void => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      await withNoSignal(context, async () => {
        await logSet(fifth, '50', '2');
        await expect(fifth.locator('[data-set-waiting]')).toHaveText(WAITING_SET);
        await skipRest(page);
        await checkPage(page, 'j1-waiting-dark');
        expect(await keptKeys(page)).toEqual({ local: [key], session: [] });
        // The player keeps its own dark look in both modes; Today is where dark shows: its line, then back.
        await page.locator('.player-top a.round').click();
        await page.waitForURL((url) => url.pathname === '/');
        await expect(page.locator('[data-sets-waiting]')).toHaveText(waitingLine(1));
        await checkPage(page, 'j1-today-waiting-dark');
        await page.goBack();
        await page.waitForURL((url) => url.pathname === '/training/today');
        // Its save held from the moment the signal is back, so the reload finds it still on the phone.
        await page.route(isSetSave, async (route: Route) => {
          if (route.request().method() !== 'PUT') return route.fallback();
          await released;
          await route.continue().catch(() => undefined);
        });
      });
      try {
        await page.reload();
        await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible({
          timeout: 30_000,
        });
        const drawn = setCards(page).nth(4);
        await expect(drawn).toHaveAttribute('data-set-id', fifthId);
        await expect(drawn.locator('[data-set-waiting]')).toHaveText(WAITING_SET);
        await expect(drawn.locator('.logged-set')).toHaveText('50 kg × 2');
        await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(1));
        expect(await keptKeys(page)).toEqual({ local: [key], session: [] });
        await checkPage(page, 'j1-reloaded-dark');
        release();
        await expect.poll(() => saves.get(fifthId) ?? []).toEqual([200]);
      } finally {
        release();
        await page.unroute(isSetSave);
      }
      await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
      await expect(setCards(page).nth(4).locator('[data-set-waiting]')).toHaveCount(0);
      await expect.poll(() => keptKeys(page)).toEqual({ local: [], session: [] });
      await page.emulateMedia({ colorScheme: 'light' });
    });

    await test.step('200% text, no signal: a sign-out from Me with a set waiting asks; Stay keeps it; the signal back, it is sent', async () => {
      // Today and Me opened once with the signal, so their files are on the page (no service worker keeps them).
      await page.locator('.player-top a.round').click();
      await page.waitForURL((url) => url.pathname === '/');
      await page.locator('a.today-me').click();
      await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
      await page.goBack();
      await page.goBack();
      await expect(page.getByRole('heading', { level: 2, name: 'Back Squat' })).toBeVisible();
      await biggerText(page);
      await addSetWithSignal(page);
      const sixth = setCards(page).nth(5);
      const sixthId = (await sixth.getAttribute('data-set-id'))!;
      await withNoSignal(context, async () => {
        await logSet(sixth, '50', '2', true);
        await expect(sixth.locator('[data-set-waiting]')).toBeAttached();
        await skipRest(page);
        await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(1));
        await checkPage(page, 'j1-waiting-200');
        await page.locator('.player-top a.round').click();
        await page.waitForURL((url) => url.pathname === '/');
        await expect(page.locator('[data-sets-waiting]')).toHaveText(waitingLine(1));
        await checkPage(page, 'j1-today-waiting-200');
        await page.locator('a.today-me').click();
        await expect(page.getByRole('heading', { level: 1, name: 'Me' })).toBeVisible();
        await page.getByRole('button', { name: 'Sign out' }).click();
        const question = page.getByRole('dialog', { name: 'Sign out with sets not saved?' });
        await expect(question).toContainText(
          '1 set you logged hasn’t reached TB Gym yet. If you sign out now, it’s lost.',
        );
        await checkPage(page, 'j1-sign-out-question-200');
        await question.getByRole('button', { name: 'Stay' }).click();
        await expect(question).toHaveCount(0);
        expect(new URL(page.url()).pathname).toBe('/me');
        expect(await keptKeys(page)).toEqual({ local: [key], session: [] });
      });
      await signalBack(page);
      await expect.poll(() => saves.get(sixthId) ?? [], { timeout: 45_000 }).toEqual([200]);
      await expect.poll(() => keptKeys(page)).toEqual({ local: [], session: [] });
    });

    await test.step('the workout finished and removed; a sign-out then asks nothing and leaves nothing behind', async () => {
      expect(await loggedSets(page, tenantId)).toEqual([
        [
          'Back Squat',
          [
            [true, 40],
            [true, 42.5],
            [true, 45],
            [true, 47.5],
            [true, 50],
            [true, 50],
          ],
        ],
        [
          'Bench Press',
          [
            [true, 30],
            [true, 32.5],
          ],
        ],
      ]);
      await page.goto(`/training/today?sessionId=${sessionId}`);
      await expect(setCards(page).first()).toBeVisible({ timeout: 30_000 });
      await page.getByRole('button', { name: 'Finish workout', exact: true }).click();
      await page
        .getByRole('dialog', { name: 'Finish workout?' })
        .getByRole('button', { name: 'Confirm finish' })
        .click();
      await expect(page.getByRole('region', { name: 'Workout summary' })).toBeVisible({
        timeout: 30_000,
      });
      await putBackOwnWorkout(page, tenantId, sessionId);
      workoutId = null;
      await page.goto('/me');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.waitForURL((url) => url.pathname === '/auth/sign-in');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await keptKeys(page)).toEqual({ local: [], session: [] });
    });

    expect(removals).toEqual([]);
    expect(crashes).toEqual([]);
  } finally {
    if (workoutId) await putBackOwnWorkout(page, tenantId, workoutId).catch(() => undefined);
    await trainee.context.close();
  }
});

interface ProgramSet {
  readonly performanceId: string | null;
  readonly isCompleted: boolean;
  readonly actualLoad: number | string | null;
  readonly actualLoadUnit: string | null;
  readonly actualRepetitions: number | null;
  readonly actualRpe: number | string | null;
  readonly actualRir: number | string | null;
  readonly clientNote?: string | null;
}

interface ProgramWorkout {
  readonly sessionId: string;
  readonly status: string | null;
  readonly workoutExecutionId: string | null;
  readonly executionVersion: number | string | null;
  readonly exercises: readonly { readonly sets: readonly ProgramSet[] }[];
}

/** Signs in through the sign-in page with "Keep me signed in" ticked or not, as `keep` says. */
async function signInAs(page: Page, email: string, keep: boolean): Promise<void> {
  await page.goto('/auth/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('checkbox', { name: 'Keep me signed in', exact: true }).setChecked(keep);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/auth'), { timeout: 30_000 });
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
}

/** Today's program workout of a coach's client that is not finished, as TB Gym holds it. */
async function programWorkout(page: Page, tenantId: string): Promise<ProgramWorkout> {
  const today = await api<{ workouts: ProgramWorkout[] }>(page, 'GET', '/api/training/me/today', {
    tenantId,
  });
  expect(today.status, JSON.stringify(today.body)).toBe(200);
  const open = today.body.workouts.find((item) => item.status !== 'Completed');
  expect(
    open,
    'a program workout today that is not finished (the demo gives Maya one)',
  ).toBeDefined();
  return open!;
}

/** The player on today's program workout, begun with its own Start when the demo left it unbegun. */
async function openProgramPlayer(page: Page): Promise<void> {
  await page.goto('/training/today');
  await expect(page.locator('section.workout-exercise .set-card').first()).toBeVisible({
    timeout: 30_000,
  });
  const start = page.getByRole('button', { name: 'Start workout' });
  if (await start.isVisible()) {
    await start.click();
    await expect(page.locator('.save-status')).toHaveText('Workout started.');
  }
}

/** The first set of the player not yet logged, stepping on with "Next exercise". */
async function firstOpenSet(page: Page): Promise<Locator> {
  for (let step = 0; step < 8; step++) {
    const cards = setCards(page);
    await expect(cards.first()).toBeVisible({ timeout: 30_000 });
    const count = await cards.count();
    for (let index = 0; index < count; index++) {
      if ((await cards.nth(index).locator('.logged-set').count()) === 0) return cards.nth(index);
    }
    const onward = page.getByRole('button', { name: /^Next exercise/ });
    if ((await onward.count()) === 0) break;
    await onward.first().click();
  }
  throw new Error('No set left to log in today’s program workout.');
}

/** A program set's ✓ with no signal: the boxes as the coach filled them (reps and a load typed where empty). */
async function logProgramSetWithNoSignal(page: Page, card: Locator): Promise<void> {
  const reps = card.getByRole('spinbutton', { name: 'Actual repetitions', exact: true });
  if (!(await reps.inputValue())) await reps.fill('5');
  const load = card.getByRole('spinbutton', { name: 'Actual load', exact: true });
  if ((await load.count()) > 0 && !(await load.inputValue())) await load.fill('20');
  await tickOf(card).click();
  await expect(card.locator('[data-set-waiting]')).toHaveText(WAITING_SET);
  await skipRest(page);
  await expect(page.locator('[data-waiting-line]')).toHaveText(waitingLine(1));
}

/** The set the player shows, as TB Gym held it before this journey logged it. */
async function heldSet(page: Page, tenantId: string, setId: string) {
  const workout = await programWorkout(page, tenantId);
  const set = workout.exercises
    .flatMap((exercise) => exercise.sets)
    .find((item) => item.performanceId === setId);
  expect(set, 'the set the player shows').toBeDefined();
  expect(set!.isCompleted, 'a set not yet logged').toBe(false);
  return { workoutExecutionId: workout.workoutExecutionId!, set: set! };
}

test('journey 2 · Atlas’s Maya, a coach’s client, logs a program set with no signal: kept in local storage after a kept sign-in, in session storage after an unticked one, and sent once each time (CX34b1, L392, L430)', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await newContext(browser);
  const page = await context.newPage();
  const crashes = uncaught(page);
  const saves = setSaves(page);
  // Each set this journey logs, as TB Gym held it before, put back in the finally (L440: a workout the player begins
  // stays begun, since no route takes a coach's workout back to unbegun).
  const touched: { workoutExecutionId: string; set: ProgramSet }[] = [];
  let tenantId = '';
  try {
    await test.step('a kept sign-in: the set waits in local storage under the queue’s own mark, then is saved once', async () => {
      await signInAs(page, ACCOUNTS.maya, true);
      expect(
        await page.evaluate(() => ({
          trainee: localStorage.getItem('tb.kept-signed-in'),
          sets: localStorage.getItem('tb.kept-sets'),
        })),
      ).toEqual({ trainee: null, sets: '1' });
      tenantId = (await memberships(page)).find((space) => space.role === 'Client')!.tenantId;
      const key = await waitingKey(page);
      await openProgramPlayer(page);
      const card = await firstOpenSet(page);
      const setId = (await card.getAttribute('data-set-id'))!;
      touched.push(await heldSet(page, tenantId, setId));
      await withNoSignal(context, async () => {
        await logProgramSetWithNoSignal(page, card);
        expect(await keptKeys(page)).toEqual({ local: [key], session: [] });
        await checkPage(page, 'j2-maya-kept-waiting');
      });
      await signalBack(page);
      await expect.poll(() => saves.get(setId) ?? [], { timeout: 45_000 }).toEqual([200]);
      await expect(page.locator('[data-waiting-line]')).toHaveCount(0);
      await expect(card.locator('[data-set-waiting]')).toHaveCount(0);
      await expect.poll(() => keptKeys(page)).toEqual({ local: [], session: [] });
      await checkPage(page, 'j2-maya-kept-saved');
    });

    await test.step('signed out, then in again unticked: a set waiting stays in session storage alone, then is saved once', async () => {
      await page.goto('/me');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await page.waitForURL((url) => url.pathname === '/auth/sign-in');
      await signInAs(page, ACCOUNTS.maya, false);
      expect(await page.evaluate(() => localStorage.getItem('tb.kept-sets'))).toBeNull();
      const key = await waitingKey(page);
      await openProgramPlayer(page);
      const card = await firstOpenSet(page);
      const setId = (await card.getAttribute('data-set-id'))!;
      touched.push(await heldSet(page, tenantId, setId));
      await withNoSignal(context, async () => {
        await logProgramSetWithNoSignal(page, card);
        expect(await keptKeys(page)).toEqual({ local: [], session: [key] });
        await checkPage(page, 'j2-maya-unticked-waiting');
      });
      await signalBack(page);
      await expect.poll(() => saves.get(setId) ?? [], { timeout: 45_000 }).toEqual([200]);
      await expect.poll(() => keptKeys(page)).toEqual({ local: [], session: [] });
    });
    expect(crashes).toEqual([]);
  } finally {
    // Maya's sets as they were: each one this journey logged, unlogged again with the numbers TB Gym held.
    if (touched.length > 0) {
      const signedIn = (await api(page, 'GET', '/api/auth/me').catch(() => null))?.status === 200;
      if (!signedIn) await signInAs(page, ACCOUNTS.maya, false);
      for (const { workoutExecutionId, set } of touched.reverse()) {
        const now = await programWorkout(page, tenantId);
        const put = await api(
          page,
          'PUT',
          `/api/training/me/workouts/${workoutExecutionId}/sets/${set.performanceId}`,
          {
            tenantId,
            body: {
              repetitions: set.actualRepetitions,
              load: set.actualLoad === null ? null : Number(set.actualLoad),
              loadUnit: set.actualLoadUnit,
              rpe: set.actualRpe === null ? null : Number(set.actualRpe),
              rir: set.actualRir === null ? null : Number(set.actualRir),
              isCompleted: set.isCompleted,
              clientNote: set.clientNote ?? null,
              version: Number(now.executionVersion),
            },
          },
        );
        expect(put.status, `Maya’s set put back: ${JSON.stringify(put.body)}`).toBe(200);
      }
      const after = await programWorkout(page, tenantId);
      const ids = touched.map((item) => item.set.performanceId);
      const stillLogged = after.exercises
        .flatMap((exercise) => exercise.sets)
        .filter((set) => set.isCompleted && ids.includes(set.performanceId));
      expect(stillLogged, 'Maya’s sets unlogged again').toEqual([]);
    }
    await context.close();
  }
});
