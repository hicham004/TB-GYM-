import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { finishedProfile } from '../src/testing/intake-fixtures';
import { endLine, houseProgramEndView, starterEndView } from '../src/testing/program-end-fixtures';
import { mostRepsRecord, personalRecord, programSummary } from '../src/testing/share-card-fixtures';
import { historyPage, programView } from '../src/testing/training-program-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';
import { expectWordsWhole } from './words-whole';

/**
 * Share cards (R6.1a, M9): the finish summary offers the program a workout finished and its records,
 * and Training offers a finished program. The picture is drawn by the browser on the page; these
 * checks look at what it made and where it went, never at a server, which is sent nothing.
 */
const membership = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
/** A trainee's membership of TB Gym's own space, as the server marks it (T3). */
const house = {
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};
const maya = { ...SIGNED_IN_USER, displayName: 'Maya Fakhoury' };
const decisions = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'].map(
  (feature) => ({ feature, isAllowed: true, reason: 'Granted' }),
);

const set = {
  prescriptionId: 'set-prescription-1',
  performanceId: 'set-1',
  position: 1,
  setType: 'Normal',
  prescribedRepetitionsMinimum: 6,
  prescribedRepetitionsMaximum: 6,
  prescribedLoad: 60,
  prescribedLoadUnit: 'Kilogram',
  prescribedTargetRpe: 8,
  prescribedTargetRir: null,
  restSeconds: 90,
  tempo: null,
  coachNotes: null,
  actualRepetitions: 6,
  actualLoad: 62.5,
  actualLoadUnit: 'Kilogram',
  actualRpe: null,
  actualRir: null,
  isCompleted: true,
  clientNote: null,
};
const workout = {
  sessionId: 'session-1',
  mesocycleId: 'block-1',
  workoutExecutionId: 'workout-1',
  name: 'Upper A',
  coachNotes: null,
  status: 'InProgress',
  startedAtUtc: '2026-10-05T08:00:00Z',
  executionVersion: 4,
  exercises: [
    {
      prescriptionId: 'exercise-prescription-1',
      performanceId: 'exercise-1',
      prescribedExerciseId: 'bench',
      prescribedExerciseName: 'Barbell bench press',
      actualExerciseId: 'bench',
      actualExerciseName: 'Barbell bench press',
      wasSubstituted: false,
      modificationPolicy: 'Locked',
      alternatives: [],
      coachNotes: null,
      mediaAssetIds: [],
      previousPerformance: null,
      sets: [set],
    },
  ],
  notes: [],
};

/** A phone's share sheet as the page sees it: it takes pictures and keeps what it was handed. */
function phoneShareSheet() {
  const shareable = (data?: ShareData) => Boolean(data?.files?.length);
  Object.assign(navigator, {
    canShare: shareable,
    share: async (data: ShareData) => {
      (window as unknown as { shared: unknown }).shared = (data.files ?? []).map((file) => ({
        name: file.name,
        type: file.type,
        size: file.size,
      }));
    },
  });
}

async function finishWorkout(
  page: Page,
  width: number,
  height: number,
  options: {
    records?: unknown[];
    trainee?: boolean;
    program?: boolean;
    /** The program's end the finish carries (CX22a's `programEnd`); none unless a test says so. */
    end?: unknown;
  } = {},
) {
  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [options.trainee ? house : membership],
    user: maya,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, decisions),
      // The card asks who it is from (T3): a coach's client unless a trainee.
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: options.trainee === true })),
      'GET /api/training/me/today': (route: Route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-10-05',
          workouts: [workout],
        }),
      'GET /api/training/me/upcoming': (route: Route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-10-05',
          timeZoneId: 'Asia/Beirut',
          hasAssignedProgram: true,
          hasVisibleSessions: true,
          searchThrough: '2027-01-03',
          nextSession: null,
          unfinishedWorkouts: [],
          nextSkip: null,
          todayCoverage: null,
        }),
      'POST /api/training/me/workouts/workout-1/complete': (route: Route) =>
        json(route, 200, {
          id: 'workout-1',
          status: 'Completed',
          version: 5,
          startedAtUtc: '2026-10-05T08:00:00Z',
          completedAtUtc: '2026-10-05T09:00:00Z',
          finishSummary: {
            durationSeconds: 3600,
            completedSetCount: 1,
            totalSetCount: 1,
            volume: [{ unit: 'Kilogram', loadTimesRepetitions: 375 }],
            personalRecords: options.records ?? [personalRecord()],
            startingLines: [],
            finishedProgram: options.program === false ? null : programSummary(),
            ...(options.end ? { programEnd: options.end } : {}),
          },
        }),
    },
  });
  await page.goto('/training/today');
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await page.getByRole('button', { name: 'Confirm finish' }).click();
  await expect(
    page.getByRole('heading', {
      name:
        (options.end as { kind?: string } | undefined)?.kind === 'Starter'
          ? /finished\./
          : /Workout done/,
    }),
  ).toBeVisible();
  await waitForFonts(page);
}

async function openTraining(
  page: Page,
  width: number,
  summary: unknown,
  dark = false,
  trainee = false,
  /** Every session done (CX22c): a trainee's hero then says "Program complete". */
  complete = false,
) {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const finished = programView();
  finished.program!.phase = 'Finished';
  finished.program!.currentWeekNumber = null;
  if (complete) {
    finished.program!.completedCount = finished.program!.sessionCount;
    finished.program!.missedCount = 0;
    finished.program!.weeks = finished.program!.weeks.map((week) => ({
      ...week,
      sessions: week.sessions.map((session) => ({ ...session, state: 'Completed' as const })),
    }));
  }
  await mockSession(page, {
    memberships: [trainee ? house : membership],
    user: { ...maya, preferredThemeMode: dark ? 'dark' : 'light' },
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, decisions),
      'GET /api/training/me/program': (route: Route) => json(route, 200, finished),
      'GET /api/training/me/history': (route: Route) => json(route, 200, historyPage()),
      // Training asks who reads it, beside a program too (notes plan N9c4): a coach's client unless a trainee.
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: trainee })),
      'GET /api/training/me/programs/block-1/summary': (route: Route) => json(route, 200, summary),
      // A trainee's finished program reads its end (CX22c); none of its numbers are part of the card.
      'GET /api/training/me/programs/block-1/end': (route: Route) =>
        json(route, 200, {
          isAllowed: true,
          accessReason: 'Granted',
          end: houseProgramEndView({ id: 'block-1', name: 'Strength Foundations' }),
        }),
    },
  });
  await page.goto('/training/program');
  await expect(page.locator('.hero-eyebrow')).toHaveText(
    trainee && complete ? 'Program complete' : 'Program finished',
  );
  await waitForFonts(page);
}

/** The picture the sheet shows, as the browser decoded it. */
async function pictureSize(page: Page) {
  const picture = page.locator('.tb-modal-pane--sheet .preview img');
  await expect(picture).toBeVisible();
  return picture.evaluate((image: HTMLImageElement) =>
    image.decode().then(() => ({ width: image.naturalWidth, height: image.naturalHeight })),
  );
}

async function axe(page: Page) {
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

test('a phone shares the finished program’s picture through its own share sheet', async ({
  page,
}) => {
  await page.addInitScript(phoneShareSheet);
  await finishWorkout(page, 390, 844);

  const teaser = page.locator('app-share-teaser');
  await expect(teaser.locator('.kicker')).toHaveText('Program complete');
  await expect(teaser.locator('.headline')).toHaveText('8 weeks');
  await page.waitForTimeout(1400);
  await axe(page);
  await page.screenshot({ path: 'test-results/r61a-summary-390.png', fullPage: true });

  const share = page.getByRole('button', { name: 'Share your progress' });
  await share.click();
  const sheet = page.getByRole('dialog', { name: 'Share your progress' });
  await expect(sheet).toBeVisible();
  // The player is always dark, and so is the sheet over it.
  await expect(page.locator('.tb-modal-pane--sheet')).toHaveAttribute('data-mode', 'dark');
  expect(await pictureSize(page)).toEqual({ width: 1080, height: 1920 });
  await expect(sheet.locator('.preview img')).toHaveAttribute(
    'alt',
    'Program complete. Strength Foundations, 8 weeks. 30 workouts, 7 records. Maya · coached by Atlas Performance',
  );
  await axe(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/r61a-sheet-390.png' });

  await sheet.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(sheet.getByRole('status')).toHaveText('Shared.');
  const shared = await page.evaluate(() => (window as unknown as { shared: unknown }).shared);
  expect(shared).toEqual([
    { name: 'strength-foundations-complete.png', type: 'image/png', size: expect.any(Number) },
  ]);
  expect((shared as { size: number }[])[0].size).toBeGreaterThan(20_000);

  await sheet.getByRole('radio', { name: 'Barbell bench press' }).check();
  // A coach's client is sent the PR's estimate, and the card says it (T12b).
  await expect(sheet.locator('.preview img')).toHaveAttribute(
    'alt',
    /^New PR\. Barbell bench press, 62.5 kg × 6\. About 75 kg estimated max\. Maya/,
  );
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(share).toBeFocused();
});

test('a trainee on Free shares a PR without its number, and the heaviest weight as its own card (T12b)', async ({
  page,
}) => {
  // The owner example after 100 kg × 10: 110 × 15 is the PR, then 120 × 5 the heaviest weight; push-ups most reps.
  await finishWorkout(page, 390, 844, {
    trainee: true,
    program: false,
    records: [
      personalRecord({
        setPerformanceId: 'set-pr',
        load: 110,
        repetitions: 15,
        estimatedMax: null,
      }),
      personalRecord({
        setPerformanceId: 'set-heavy',
        kind: 'HeaviestWeight',
        load: 120,
        repetitions: 5,
        estimatedMax: null,
      }),
      mostRepsRecord(),
    ],
  });

  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary.locator('.pr-mark')).toHaveText(['PR', 'Heaviest weight', 'Most reps']);
  await expect(summary.locator('.pr-figures')).toHaveText(['110 kg × 15', '120 kg × 5', '15']);
  // In TB Gym's own space the tiles are one line, with no records tile (CX14d): the list above names them.
  await expect(summary.locator('[data-finish-line]')).toHaveText(/^\s*1 h · 1 set · 1 move\s*$/);
  await expect(summary.locator('[data-stat]')).toHaveCount(0);
  const teaser = page.locator('app-share-teaser');
  await expect(teaser.locator('.kicker')).toHaveText('New PR');
  await expect(teaser.locator('.headline')).toHaveText('110 kg × 15');
  // On Free the mark shows and the number does not: the server sent none.
  await expect(teaser.locator('.fact')).toHaveCount(0);
  await page.waitForTimeout(1400);
  await axe(page);

  await page.getByRole('button', { name: 'Share a record' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share a record' });
  // Most reps, lifted with no weight, makes no card.
  await expect(sheet.getByRole('radio')).toHaveCount(2);
  await expect(sheet.locator('.preview img')).toHaveAttribute(
    'alt',
    'New PR. Barbell bench press, 110 kg × 15. Maya · trains with TB Gym',
  );
  await sheet.getByRole('radio', { name: 'Barbell bench press, 120 kg × 5' }).check();
  await expect(sheet.locator('.preview img')).toHaveAttribute(
    'alt',
    'Heaviest weight. Barbell bench press, 120 kg × 5. Maya · trains with TB Gym',
  );
  await axe(page);
  await page.screenshot({ path: 'test-results/t12b-share-free-390.png' });
});

// CX47c2 (L331): a record's kicker wraps whole at 200% text on a phone too, the mark at the card's end.
for (const [kind, kicker] of [
  ['StrongestSet', 'New PR'],
  ['HeaviestWeight', 'Heaviest weight'],
] as const) {
  test(`at 360px with 200% text a record’s card says “${kicker}” with its words whole (CX47c2)`, async ({
    page,
  }) => {
    await finishWorkout(page, 360, 780, {
      trainee: true,
      program: false,
      records: [personalRecord({ kind, load: 120, repetitions: 5, estimatedMax: null })],
    });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const teaser = page.locator('app-share-teaser');
    await expect(teaser.locator('.kicker')).toHaveText(kicker);
    await expectWordsWhole(teaser.locator('.kicker'));
    const row = (await teaser.locator('.top').boundingBox())!;
    const mark = (await teaser.locator('.mark').boundingBox())!;
    expect(row.x + row.width - (mark.x + mark.width), 'the mark at the end').toBeLessThan(1);
    await expectNoHorizontalOverflow(page);
    await page.waitForTimeout(1400);
    await axe(page);
    await page.screenshot({
      path: test.info().outputPath(`cx47c2-record-card-${kind}-360-200.png`),
      fullPage: true,
    });
  });
}

test('the starter’s last finish offers no program card, and a record’s card still opens (CX22b, M9)', async ({
  page,
}) => {
  await finishWorkout(page, 390, 844, {
    trainee: true,
    program: false,
    records: [personalRecord({ estimatedMax: null })],
    end: starterEndView({
      today: '2026-10-05',
      firstWorkoutOn: '2026-09-17',
      lastWorkoutOn: '2026-10-05',
      lines: [
        endLine({
          first: { on: '2026-09-17', repetitions: 10, load: 8 },
          last: { on: '2026-10-05', repetitions: 10, load: 14 },
        }),
      ],
    }),
  });

  const summary = page.getByRole('region', { name: 'Workout summary' });
  await expect(summary.getByRole('heading', { level: 2 })).toHaveText(
    'Full Body Starter finished.',
  );
  await expect(summary.locator('app-program-end [data-end-line]')).toHaveText(
    'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 today',
  );
  // The starter has no card of its own (M9): the teaser offers the record alone.
  const teaser = page.locator('app-share-teaser');
  await expect(teaser.locator('.kicker')).toHaveText('New PR');
  await expect(teaser).not.toContainText('Program complete');
  await expect(page.getByRole('button', { name: /Share your (progress|program)/ })).toHaveCount(0);
  await page.waitForTimeout(1400);
  await axe(page);

  await page.getByRole('button', { name: 'Share your record' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share your record' });
  await expect(sheet.locator('.preview img')).toHaveAttribute(
    'alt',
    'New PR. Barbell bench press, 62.5 kg × 6. Maya · trains with TB Gym',
  );
  await expect(sheet.getByRole('radio')).toHaveCount(0);
  await axe(page);
  await page.screenshot({ path: test.info().outputPath('cx22b-share-starter-end-390.png') });
});

test('a wide screen saves the record’s picture under its own name', async ({ page }) => {
  await finishWorkout(page, 1440, 900);
  await page.getByRole('button', { name: 'Share your progress' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share your progress' });
  await sheet.getByRole('radio', { name: 'Barbell bench press' }).check();
  expect(await pictureSize(page)).toEqual({ width: 1080, height: 1920 });
  // A desktop browser that cannot hand a picture to a share sheet offers Save image alone.
  await expect(sheet.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    sheet.getByRole('button', { name: 'Save image' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('barbell-bench-press-personal-record.png');
  await expect(sheet.getByRole('status')).toHaveText('Your picture is downloading.');
  await axe(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/r61a-sheet-1440.png' });
});

for (const dark of [false, true]) {
  test(`Training offers a finished program’s card ${dark ? 'in dark mode' : 'in light mode'}, reflowing at 200% text`, async ({
    page,
  }) => {
    await openTraining(
      page,
      390,
      { isAllowed: true, accessReason: 'Granted', program: programSummary() },
      dark,
    );
    await page.getByRole('button', { name: 'Share your program' }).click();
    const sheet = page.getByRole('dialog', { name: 'Share your program' });
    expect(await pictureSize(page)).toEqual({ width: 1080, height: 1920 });
    // Training follows the person's own mode, and its sheet does too.
    expect(await page.locator('.tb-modal-pane--sheet').getAttribute('data-mode')).toBeNull();
    await expect(sheet.getByRole('radio')).toHaveCount(0);
    await axe(page);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: `test-results/r61a-training-sheet-${dark ? 'dark' : 'light'}.png`,
    });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expectNoHorizontalOverflow(page);
    await expect(sheet.getByRole('button', { name: 'Save image' })).toBeVisible();
  });
}

test('a trainee’s finished program’s card says they train with TB Gym, and that TB Gym never posts (T3)', async ({
  page,
}) => {
  await openTraining(
    page,
    390,
    { isAllowed: true, accessReason: 'Granted', program: programSummary() },
    false,
    true,
  );
  await page.getByRole('button', { name: 'Share your program' }).click();
  const sheet = page.getByRole('dialog', { name: 'Share your program' });
  expect(await pictureSize(page)).toEqual({ width: 1080, height: 1920 });
  await expect(sheet.locator('.preview img')).toHaveAttribute(
    'alt',
    'Program complete. Strength Foundations, 8 weeks. 30 workouts, 7 records. Maya · trains with TB Gym',
  );
  await expect(sheet.locator('.note')).toHaveText(
    'Only you can share this. TB Gym never posts for you. ' +
      'The picture is made on this device; TB Gym doesn’t upload or keep it.',
  );
  await axe(page);
});

test('a finished program’s card reads right to left on a page that does', async ({ page }) => {
  await openTraining(page, 390, {
    isAllowed: true,
    accessReason: 'Granted',
    program: programSummary(),
  });
  await useRtl(page);
  await page.getByRole('button', { name: 'Share your program' }).click();
  expect(await pictureSize(page)).toEqual({ width: 1080, height: 1920 });
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/r61a-training-sheet-rtl.png' });
});

test('a finished program’s card that cannot be read says why, and opens nothing', async ({
  page,
}) => {
  await openTraining(page, 1440, { isAllowed: false, accessReason: 'Expired', program: null });
  await page.getByRole('button', { name: 'Share your program' }).click();
  await expect(page.locator('.hero-problem')).toHaveText(
    'Your coaching plan has ended. Contact your coach.',
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await axe(page);
});

// The trainee fix plan's CX22c: a house program's completing finish and Training say its end, and its card still opens.
test.describe('a house program completed (CX22c)', () => {
  const theEnd = () =>
    houseProgramEndView({
      id: 'block-1',
      name: 'Strength Foundations',
      today: '2026-10-05',
      firstWorkoutOn: '2026-08-10',
      lastWorkoutOn: '2026-10-05',
      lines: [
        endLine({
          exerciseId: 'bench',
          exerciseName: 'Barbell bench press',
          first: { on: '2026-08-10', repetitions: 6, load: 55 },
          last: { on: '2026-10-05', repetitions: 6, load: 62.5 },
        }),
      ],
      again: { listingId: 'listing-foundations', name: 'Strength Foundations' },
      next: { listingId: 'listing-foundations-2', name: 'Strength Foundations 2' },
    });
  const endParts = (page: Page) =>
    page.locator('.finish-summary').evaluate((summary) =>
      Array.from(
        summary.querySelectorAll<HTMLElement>('.eyebrow, h2, app-program-end p, app-program-end a'),
      )
        .filter(
          (part) => part.getBoundingClientRect().right > document.documentElement.clientWidth + 1,
        )
        .map((part) => part.textContent?.trim()),
    );

  for (const [width, height, look] of [
    [390, 844, 'standard'],
    [360, 780, '200%'],
  ] as const) {
    test(`at ${width}px, ${look} text, the completing finish says PROGRAM COMPLETE, the lift's line and both ways on, and the program's card still opens`, async ({
      page,
    }) => {
      await finishWorkout(page, width, height, { trainee: true, end: theEnd() });
      if (look === '200%')
        await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

      const summary = page.getByRole('region', { name: 'Workout summary' });
      await expect(summary.locator('[data-finish-program]')).toHaveText('PROGRAM COMPLETE');
      await expect(summary.getByRole('heading', { level: 2 })).toHaveText(/Workout done/);
      const end = summary.locator('app-program-end [data-program-end="program"]');
      await expect(end.locator('[data-end-line]')).toHaveText(
        'Barbell bench press: 55 kg × 6 on day 1, 62.5 kg × 6 today',
      );
      const again = end.getByRole('link', { name: 'Run Strength Foundations again, heavier' });
      await expect(again).toHaveText('Run it again, heavier');
      await expect(again).toHaveAttribute('href', '/training/house-programs/listing-foundations');
      await expect(end.getByRole('link', { name: 'Next: Strength Foundations 2' })).toHaveAttribute(
        'href',
        '/training/house-programs/listing-foundations-2',
      );
      // No coach's sentence: that is the starter's.
      await expect(summary.locator('[data-end-coach]')).toHaveCount(0);
      await expect(page.locator('app-share-teaser .kicker')).toHaveText('Program complete');
      // CX47c2 (L331): at 200% text the kicker takes its line alone and breaks between words only, the mark under it
      // at the card's end; at 100% text the two share one line, as before.
      const top = page.locator('app-share-teaser .top');
      const row = (await top.boundingBox())!;
      const kicker = (await top.locator('.kicker').boundingBox())!;
      const mark = (await top.locator('.mark').boundingBox())!;
      if (look === '200%') {
        await expectWordsWhole(top.locator('.kicker'));
        expect(mark.y, 'the mark under the kicker').toBeGreaterThanOrEqual(
          kicker.y + kicker.height - 1,
        );
        expect(row.x + row.width - (mark.x + mark.width), 'the mark at the end').toBeLessThan(1);
      } else {
        expect(
          Math.abs(mark.y + mark.height / 2 - (kicker.y + kicker.height / 2)),
          'the kicker and the mark on one line',
        ).toBeLessThan(mark.height / 2);
        expect(kicker.x + kicker.width).toBeLessThanOrEqual(mark.x);
      }
      expect(await endParts(page)).toEqual([]);
      await expectNoHorizontalOverflow(page);
      await page.waitForTimeout(1400);
      await axe(page);
      await page.screenshot({
        path: test.info().outputPath(`cx22c-finish-${width}-${look}.png`),
        fullPage: true,
      });

      // The program's card opens as built (M9).
      await page.getByRole('button', { name: 'Share your progress' }).click();
      const sheet = page.getByRole('dialog', { name: 'Share your progress' });
      await expect(sheet.locator('.preview img')).toHaveAttribute(
        'alt',
        'Program complete. Strength Foundations, 8 weeks. 30 workouts, 7 records. Maya · trains with TB Gym',
      );
    });
  }

  test('by keyboard the finish reaches Run it again, then Next, each with a visible ring', async ({
    page,
  }) => {
    await finishWorkout(page, 390, 844, { trainee: true, end: theEnd() });
    const end = page.locator('app-program-end');
    const again = end.getByRole('link', { name: 'Run Strength Foundations again, heavier' });
    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press('Tab');
      if (await again.evaluate((link) => link === document.activeElement)) break;
    }
    await expect(again).toBeFocused();
    expect(await again.evaluate((link) => getComputedStyle(link).outlineStyle)).not.toBe('none');
    await page.screenshot({ path: test.info().outputPath('cx22c-finish-keyboard-390.png') });
    await page.keyboard.press('Tab');
    await expect(end.getByRole('link', { name: 'Next: Strength Foundations 2' })).toBeFocused();
  });

  test('Training says "Program complete" and its card still opens', async ({ page }) => {
    await openTraining(
      page,
      390,
      { isAllowed: true, accessReason: 'Granted', program: programSummary() },
      false,
      true,
      true,
    );
    await expect(page.locator('[data-program-numbers] [data-end-row]')).toHaveCount(3);
    await page.getByRole('button', { name: 'Share your program' }).click();
    const sheet = page.getByRole('dialog', { name: 'Share your program' });
    expect(await pictureSize(page)).toEqual({ width: 1080, height: 1920 });
    await expect(sheet.locator('.preview img')).toHaveAttribute(
      'alt',
      'Program complete. Strength Foundations, 8 weeks. 30 workouts, 7 records. Maya · trains with TB Gym',
    );
    await axe(page);
  });
});
