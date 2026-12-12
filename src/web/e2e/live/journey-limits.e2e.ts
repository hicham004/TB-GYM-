import type { Browser, Locator, Page } from '@playwright/test';
import { ACCOUNTS, api, expect, requireLive, signIn, test, watchConsoleErrors } from './support';
import {
  addExerciseAndLog,
  checkPage,
  exercisePicker,
  finishOnScreen,
  houseExerciseId,
  houseTenantId,
  newContext,
  newTrainee,
  ownWorkoutThroughApi,
  PHONE,
  putBackOwnWorkout,
  startOwnWorkoutOnScreen,
  workoutSummary,
  type NewTrainee,
} from './journey-support';

/**
 * Phase C's journey 6 (the trainee fix plan's CX46b2a), walked live on CX46a's demo at 360 × 800: Free's two limits
 * said honestly, what Pro keeps and costs, and "Manage your exercises" (CX21b2, CX21b3; the coachless plan's default 12:
 * Pro keeps 50 routines, seven exercises of one's own on every plan, D4).
 *
 * 1. Wael as built (three routines of three, seven exercises of seven), read and put back: Today's Next up ends with
 *    the routine's best set; in a workout of his own the picker says the exercises' limit with "Manage your exercises",
 *    whose sheet lists the seven, one Remove answered "Keep it", and Done gives focus back; the finish says what Free
 *    keeps and what Pro costs where "Save as a routine" stood. The workout is removed from the record after (T9b).
 * 2. A new trainee on Free with two routines and seven exercises of their own, one of them in a routine, all made through
 *    the API: a finish says "Routines saved: 2 of 3" under "Save as a routine" and the third is saved; in the next
 *    workout the picker's sheet removes the exercise a routine names, focus lands on "Add your own exercise", one is
 *    added and the limit is back; that workout's finish and its page from the logbook say the routines' limit with
 *    Pro's price; the finish at 200% text, and the sheet by keyboard alone and at 200% text.
 *
 * Under Pro a finish shows "Save as a routine" with no count and no price: journey 5's Pro trainee walks it
 * (journey-offers.e2e.ts). It spends one sign-up. Wael is as built after it; the new trainee keeps what it made.
 */
requireLive();

test.use(PHONE);

/** The server's sentence at Free's routines limit (TRN-036, CX21a), the house's figure being 3 (T24a). */
const ROUTINE_LIMIT = 'Free keeps 3 routines. Remove one to save another. Pro keeps 50.';
/** The shelf's price line for Pro's 5 weeks while the house's Whish number is empty (default 5). */
const PRICE_LINE = 'With Pro · USD 10 for 5 weeks · paying opens soon';
const OWN_LIMIT = 'You can keep 7 exercises of your own. Remove one to add another.';
const KEEPS = 'Workouts you did with it stay in your history.';
const ROUTINES_WITHOUT = 'Routines that have it start without it.';
/** The new trainee's seven exercises of their own: names TB Gym's library does not use. */
const OWN_NAMES = [
  'Sled Push',
  'Landmine Press',
  'Pec Deck',
  'Reverse Hyper',
  'Tib Raise',
  'Belt Squat',
  'Neck Curl',
] as const;
/** The one a routine names. */
const IN_A_ROUTINE = OWN_NAMES[0];

const realErrors = (lines: string[]) =>
  lines.filter((line) => !/Failed to load resource/.test(line));
const summary = workoutSummary;
const picker = exercisePicker;
const ownSheet = (page: Page) => page.getByRole('dialog', { name: 'Your exercises' });
const manageOwn = (page: Page) => picker(page).locator('[data-manage-own]');

/** The name the focused control is heard by. */
function focusedName(page: Page): Promise<string> {
  return page.evaluate(() => {
    const focused = document.activeElement as HTMLElement | null;
    if (!focused) return '';
    return (focused.getAttribute('aria-label') ?? focused.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  });
}

/** Tab until `target` holds focus, at most `limit` presses. */
async function tabTo(page: Page, target: Locator, limit = 40): Promise<void> {
  for (let press = 0; press < limit; press++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** The picker opened and scrolled to its foot, where "Add your own exercise" or the limit stands. */
async function pickerFoot(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await expect(picker(page)).toBeVisible();
  await picker(page).locator('[data-own-limit], [data-add-own]').first().scrollIntoViewIfNeeded();
}

/** Free's routines limit and Pro's price where "Save as a routine" stood (CX21b2). */
async function expectRoutineLimit(scope: Locator): Promise<void> {
  await expect(scope.locator('[data-routine-limit]')).toHaveText(ROUTINE_LIMIT);
  // The price's box holds its height while the plans are read; its words are what count (CX21b2's trap).
  await expect(scope.locator('[data-price-line]')).toHaveText(PRICE_LINE, { timeout: 15_000 });
  await expect(scope.locator('[data-get-pro]')).toHaveCount(0);
  await expect(scope.locator('[data-save-routine], [data-routine-count]')).toHaveCount(0);
}

test.describe('Wael at both of Free’s limits, read and put back', () => {
  async function asWael<T>(browser: Browser, work: (page: Page) => Promise<T>): Promise<T> {
    const context = await newContext(browser);
    try {
      const page = await context.newPage();
      const errors = watchConsoleErrors(page);
      await signIn(page, ACCOUNTS.houseLogsAlone);
      const result = await work(page);
      expect(realErrors(errors), 'the console stayed quiet for Wael').toEqual([]);
      return result;
    } finally {
      await context.close();
    }
  }

  test('Today’s Next up ends with the routine’s best set, “· best {lift} {set}” (CX21b2, the coachless plan’s 3.4)', async ({
    browser,
  }) => {
    await asWael(browser, async (page) => {
      await page.goto('/');
      const next = page.locator('[data-next-up]');
      await expect(next).toHaveText(/^\s*Next up · \S/, { timeout: 30_000 });
      const name = ((await next.locator('bdi').first().textContent()) ?? '').trim();
      const routines = await api<{
        routines: {
          name: string;
          best: { exerciseName: string; repetitions: number; load: number; unit: string } | null;
        }[];
        limit: number;
        isFreeLimit: boolean;
      }>(page, 'GET', '/api/training/me/routines', { tenantId: await houseTenantId(page) });
      expect(routines.status).toBe(200);
      expect([
        routines.body.routines.length,
        routines.body.limit,
        routines.body.isFreeLimit,
      ]).toEqual([3, 3, true]);
      const best = routines.body.routines.find((routine) => routine.name === name)?.best;
      expect(best, `${name}’s best set`).toBeTruthy();
      expect(best!.unit).toBe('Kilogram');
      await expect(next.locator('[data-next-up-best]')).toHaveText(
        new RegExp(
          `^\\s*· best ${best!.exerciseName} ${Number(best!.load)}\\skg\\s×\\s${best!.repetitions}\\s*$`,
        ),
      );
      await expect(next).toHaveText(
        new RegExp(
          `· best ${best!.exerciseName} ${Number(best!.load)}\\skg\\s×\\s${best!.repetitions}\\s*$`,
        ),
      );
      await checkPage(page, 'j6-01-wael-next-up');
    });
  });

  test('in a workout of his own: the picker’s limit with “Manage your exercises”, its sheet of seven, one Remove answered “Keep it”, Done giving focus back; the finish says what Free keeps and Pro costs; the workout removed after (CX21b2, CX21b3, T9b)', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    await asWael(browser, async (page) => {
      const tenantId = await houseTenantId(page);
      let workoutId: string | null = null;
      try {
        workoutId = await startOwnWorkoutOnScreen(page);
        await addExerciseAndLog(page, 'Bench Press', '60', '8');

        // The picker's foot at the limit: the sentence and "Manage your exercises" where "Add your own exercise" stood.
        await pickerFoot(page);
        await expect(picker(page).locator('[data-own-limit]')).toHaveText(OWN_LIMIT);
        await expect(picker(page).locator('[data-add-own]')).toHaveCount(0);
        await expect(manageOwn(page)).toHaveText(/^\s*Manage your exercises\s*$/);
        await checkPage(page, 'j6-02-wael-picker-limit');

        await manageOwn(page).click();
        const sheet = ownSheet(page);
        await expect(sheet).toBeVisible();
        await expect(sheet.locator('[data-own-used]')).toHaveText('7 of 7 used');
        await expect(sheet.locator('[data-own-row]')).toHaveCount(7);
        await expect(sheet.locator('[data-own-row] [data-own-remove]')).toHaveCount(7);
        await expect(sheet.locator('[data-own-row] .name').first()).toBeVisible();
        await checkPage(page, 'j6-03-wael-your-exercises');

        // Cable Fly is in his Push routine: the question says what stays and what a routine does without it.
        await sheet.getByRole('button', { name: 'Remove Cable Fly', exact: true }).click();
        const question = sheet.locator('[data-own-question]');
        await expect(question.getByRole('heading', { level: 3 })).toHaveText('Remove Cable Fly?');
        await expect(question.locator('p').first()).toHaveText(KEEPS);
        await expect(question.locator('[data-own-routines]')).toHaveText(ROUTINES_WITHOUT);
        await checkPage(page, 'j6-04-wael-remove-question');
        await question.getByRole('button', { name: 'Keep it' }).click();
        await expect(question).toHaveCount(0);
        await expect(
          sheet.getByRole('button', { name: 'Remove Cable Fly', exact: true }),
        ).toBeVisible();
        await expect(sheet.locator('[data-own-used]')).toHaveText('7 of 7 used');

        await sheet.getByRole('button', { name: 'Done', exact: true }).click();
        await expect(sheet).toHaveCount(0);
        await expect(manageOwn(page)).toBeFocused();
        await picker(page).getByRole('button', { name: 'Done' }).click();
        await expect(picker(page)).toHaveCount(0);

        // The finish: the limit, with what Pro costs, in "Save as a routine"'s place.
        await finishOnScreen(page);
        await expectRoutineLimit(summary(page));
        await summary(page).locator('[data-routine-limit]').scrollIntoViewIfNeeded();
        await checkPage(page, 'j6-05-wael-finish-limit');
      } finally {
        if (workoutId) await putBackOwnWorkout(page, tenantId, workoutId);
      }

      // As built: nothing of today's workout is left in his record.
      const history = await api<{ items: { workoutExecutionId: string }[] }>(
        page,
        'GET',
        '/api/training/me/history',
        { tenantId },
      );
      expect(history.status).toBe(200);
      expect(history.body.items.map((item) => item.workoutExecutionId)).not.toContain(workoutId);
    });
  });
});

test.describe
  .serial('a new trainee on Free with two routines and seven exercises of their own (L304)', () => {
  let trainee: NewTrainee | undefined;
  let errors: string[] = [];

  function current(): NewTrainee {
    if (!trainee) throw new Error('No trainee: the sign-up failed in beforeAll.');
    return trainee;
  }

  function expectQuiet(): void {
    expect(realErrors(errors.splice(0))).toEqual([]);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    trainee = await newTrainee(browser, { firstName: 'Rana' });
    errors = watchConsoleErrors(trainee.page);
    const { page, tenantId } = trainee;

    const own: string[] = [];
    for (const name of OWN_NAMES) {
      const added = await api<{ exerciseId: string }>(
        page,
        'POST',
        '/api/exercise-library/me/own',
        {
          tenantId,
          body: { name, type: 'Strength' },
        },
      );
      expect([200, 201], `${name}: ${JSON.stringify(added.body)}`).toContain(added.status);
      own.push(added.body.exerciseId);
    }
    // Two routines saved from two workouts, the first holding an exercise of their own (T10a).
    const bench = await houseExerciseId(page, tenantId, 'Bench Press');
    const squat = await houseExerciseId(page, tenantId, 'Back Squat');
    const upper = await ownWorkoutThroughApi(page, tenantId, [
      { exerciseId: bench, load: 50, repetitions: 8 },
      { exerciseId: own[0]!, load: 40, repetitions: 10 },
    ]);
    const lower = await ownWorkoutThroughApi(page, tenantId, [
      { exerciseId: squat, load: 60, repetitions: 5 },
    ]);
    for (const [name, fromWorkoutId] of [
      ['Upper', upper],
      ['Lower', lower],
    ] as const) {
      const saved = await api(page, 'POST', '/api/training/me/routines', {
        tenantId,
        body: { name, fromWorkoutId },
      });
      expect([200, 201], `${name}: ${JSON.stringify(saved.body)}`).toContain(saved.status);
    }
  });

  test.afterAll(async () => {
    await trainee?.context.close();
  });

  test('a finish says “Routines saved: 2 of 3” under “Save as a routine”, and the third routine is saved (CX21b2, L271)', async () => {
    test.setTimeout(180_000);
    const { page, tenantId } = current();
    await startOwnWorkoutOnScreen(page);
    await addExerciseAndLog(page, 'Deadlift', '80', '5');
    await finishOnScreen(page);

    const save = summary(page).locator('[data-save-routine]');
    const count = summary(page).locator('[data-routine-count]');
    await expect(save).toHaveText(/^\s*Save as a routine\s*$/);
    await expect(count).toHaveText('Routines saved: 2 of 3');
    const below = await save.evaluate((button) => {
      const line = document.querySelector('[data-routine-count]');
      return line ? button.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
    });
    expect(below, 'the count under the button').toBeTruthy();
    await expect(summary(page).locator('[data-routine-limit], [data-price-line]')).toHaveCount(0);
    await save.scrollIntoViewIfNeeded();
    await checkPage(page, 'j6-06-finish-count');

    await save.click();
    const sheet = page.getByRole('dialog', { name: 'Save as a routine' });
    await sheet.getByRole('textbox', { name: 'Name' }).fill('Pull');
    await sheet.getByRole('button', { name: 'Save routine' }).click();
    await expect(summary(page)).toContainText(
      'Saved as a routine. Start it from Today or Training.',
    );
    const routines = await api<{ routines: { name: string }[] }>(
      page,
      'GET',
      '/api/training/me/routines',
      { tenantId },
    );
    expect(routines.body.routines.map((routine) => routine.name).sort()).toEqual([
      'Lower',
      'Pull',
      'Upper',
    ]);
    expectQuiet();
  });

  test('the picker at the limit: “Manage your exercises” removes the one a routine names, focus lands on “Add your own exercise”, one is added and the limit is back; the finish and its page from the logbook say the routines’ limit with Pro’s price; the finish at 200% text (CX21b3, L11, CX21b2)', async () => {
    test.setTimeout(240_000);
    const { page, tenantId } = current();
    const workoutId = await startOwnWorkoutOnScreen(page);
    await addExerciseAndLog(page, 'Bench Press', '52.5', '8');

    await pickerFoot(page);
    await expect(picker(page).locator('[data-own-limit]')).toHaveText(OWN_LIMIT);
    await manageOwn(page).click();
    const sheet = ownSheet(page);
    await expect(sheet.locator('[data-own-used]')).toHaveText('7 of 7 used');

    await sheet.getByRole('button', { name: `Remove ${IN_A_ROUTINE}`, exact: true }).click();
    const question = sheet.locator('[data-own-question]');
    await expect(question.getByRole('heading', { level: 3 })).toHaveText(`Remove ${IN_A_ROUTINE}?`);
    await expect(question.locator('p').first()).toHaveText(KEEPS);
    await expect(question.locator('[data-own-routines]')).toHaveText(ROUTINES_WITHOUT);
    const [removed] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.request().method() === 'DELETE' &&
          /\/api\/exercise-library\/me\/own\/[0-9a-f-]+$/.test(new URL(response.url()).pathname),
      ),
      question.getByRole('button', { name: 'Remove exercise' }).click(),
    ]);
    expect(removed.status()).toBeLessThan(300);
    await expect(sheet.locator('[data-own-said]')).toContainText('Exercise removed.');
    await expect(sheet.locator('[data-own-used]')).toHaveText('6 of 7 used');
    await expect(sheet.locator('[data-own-row]')).toHaveCount(6);
    await checkPage(page, 'j6-07-exercise-removed');

    // Its place is free again (L11): Done hands focus to "Add your own exercise".
    await sheet.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    const addOwn = picker(page).locator('[data-add-own]');
    await expect(addOwn).toBeFocused();
    await expect(picker(page).locator('[data-own-limit]')).toHaveCount(0);
    await addOwn.click();
    const add = page.getByRole('dialog', { name: 'Add your own exercise' });
    await add.getByRole('textbox', { name: 'Name' }).fill('Hip Airplane');
    await add.getByRole('button', { name: 'Add exercise' }).click();
    await expect(add).toHaveCount(0);
    await picker(page).locator('[data-own-limit], [data-add-own]').first().scrollIntoViewIfNeeded();
    await expect(picker(page).locator('[data-own-limit]')).toHaveText(OWN_LIMIT);
    await expect(manageOwn(page)).toBeVisible();
    const own = await api<{ exercises: { name: string }[] }>(
      page,
      'GET',
      '/api/exercise-library/me/own',
      { tenantId },
    );
    expect(own.body.exercises.map((exercise) => exercise.name)).not.toContain(IN_A_ROUTINE);
    expect(own.body.exercises.map((exercise) => exercise.name)).toContain('Hip Airplane');
    await picker(page).getByRole('button', { name: 'Done' }).click();
    await expect(picker(page)).toHaveCount(0);

    // Three routines of three: the finish says the limit with the price, and so does the workout's page.
    await finishOnScreen(page);
    await expectRoutineLimit(summary(page));
    await summary(page).locator('[data-routine-limit]').scrollIntoViewIfNeeded();
    await checkPage(page, 'j6-08-finish-limit');
    await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
    try {
      await summary(page).locator('[data-routine-limit]').scrollIntoViewIfNeeded();
      await checkPage(page, 'j6-09-finish-limit-200');
    } finally {
      await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
    }

    await page.goto('/training/program');
    const entry = page.locator(`#workout-${workoutId} a[data-open-workout]`);
    await entry.scrollIntoViewIfNeeded({ timeout: 30_000 });
    await entry.click();
    await page.waitForURL((url) => url.pathname === `/training/workouts/${workoutId}`);
    await expectRoutineLimit(page.locator('main'));
    await page.locator('[data-routine-limit]').scrollIntoViewIfNeeded();
    await checkPage(page, 'j6-10-past-workout-limit');
    expectQuiet();
  });

  test('“Your exercises” by keyboard alone, from “Manage your exercises” to “Done” and back, and at 200% text (CX21b3)', async () => {
    test.setTimeout(180_000);
    const { page, tenantId } = current();
    const workoutId = await startOwnWorkoutOnScreen(page);
    try {
      await page.getByRole('button', { name: 'Add an exercise' }).click();
      await expect(picker(page)).toBeVisible();
      await tabTo(page, manageOwn(page), 80);
      await page.keyboard.press('Enter');
      const sheet = ownSheet(page);
      await expect(sheet).toBeVisible();
      await expect(sheet.locator('[data-own-used]')).toHaveText('7 of 7 used');
      // Every row's Remove is reached by Tab, then Done.
      const done = sheet.getByRole('button', { name: 'Done', exact: true });
      const heard: string[] = [];
      for (let press = 0; press < 30; press++) {
        if (await done.evaluate((element) => element === document.activeElement)) break;
        await page.keyboard.press('Tab');
        heard.push(await focusedName(page));
      }
      await expect(done).toBeFocused();
      expect(heard.filter((name) => name.startsWith('Remove ')).length).toBe(7);
      await checkPage(page, 'j6-11-your-exercises-keyboard');
      await page.keyboard.press('Enter');
      await expect(sheet).toHaveCount(0);
      await expect(manageOwn(page)).toBeFocused();

      await page.evaluate(() => document.documentElement.style.setProperty('font-size', '200%'));
      try {
        await manageOwn(page).scrollIntoViewIfNeeded();
        await checkPage(page, 'j6-12-picker-limit-200');
        await manageOwn(page).click();
        await expect(sheet).toBeVisible();
        await checkPage(page, 'j6-13-your-exercises-200');
        await sheet.getByRole('button', { name: `Remove ${OWN_NAMES[1]}`, exact: true }).click();
        await checkPage(page, 'j6-14-remove-question-200');
        await sheet.locator('[data-own-question]').getByRole('button', { name: 'Keep it' }).click();
        await done.click();
        await expect(sheet).toHaveCount(0);
      } finally {
        await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
      }
      await picker(page).getByRole('button', { name: 'Done' }).click();
      await expect(picker(page)).toHaveCount(0);
    } finally {
      // Nothing logged in it: discarded, so it holds no place in the logbook.
      await putBackOwnWorkout(page, tenantId, workoutId);
    }
    expectQuiet();
  });
});
