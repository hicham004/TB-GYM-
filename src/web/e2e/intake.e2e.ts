import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Route } from '@playwright/test';
import type { CoachClientDetails, ClientSelfProfile } from '../src/app/core/api/api.models';
import { personFacing } from './axe-target-size';
import {
  COACH_USER_ID,
  coachView,
  finishedProfile,
  halfwayProfile,
  newProfile,
  NOW,
  workspace,
} from '../src/testing/intake-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  OWNER_MEMBERSHIP,
  SIGNED_IN_USER,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * My profile and the client's intake (R5.3b) in a real browser: a new client's five steps, a
 * finished profile as cards with an Edit sheet on each, the leave warning, and the coach's view of the
 * same answers. Every API call is a per-test mock answered in place, so a save shows on the next read.
 */
const ATLAS_CLIENT = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const RANA = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000cc',
  email: 'rana@example.test',
  displayName: 'Rana Haddad',
  preferredWeightUnit: 'Kilogram',
};
const FEATURES = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'];
const FIELD_WARNING = 'Check the fields marked above.';

type Handler = (route: Route) => Promise<void> | void;
interface Writes {
  saved: Record<string, unknown>[];
  completed: Record<string, unknown>[];
  /** A trainee's answers sent (PUT /api/client-profile/me/answers, CX13b2). */
  answers: Record<string, unknown>[];
}

const HEALTH = ['allergies', 'medications', 'previousInjuries'] as const;

/** The server's refusal of a health answer while the Health step is closed (N9c5a): `{ code, message }`. */
const HEALTH_CLOSED = {
  code: 'health_step_closed',
  message: "Health answers open on Max, TB Gym's coaching. Your other answers can still be saved.",
};

/**
 * Whether the server would refuse an intake while the Health step is closed (CLI-028): a health answer
 * that is there and differs from the one held. One kept as it is passes.
 */
function refusesHealth(profile: ClientSelfProfile, body: Record<string, unknown>): boolean {
  if (profile.healthStepOpen !== false) return false;
  return HEALTH.some((field) => {
    const sent = typeof body[field] === 'string' ? (body[field] as string).trim() : null;
    return sent !== null && sent !== '' && sent !== profile[field];
  });
}

/** What the server would hold after an intake request: the answers it carries, one version on. */
function applyIntake<T extends ClientSelfProfile>(profile: T, body: Record<string, unknown>): T {
  const heightValue = body['heightValue'] as number | null;
  const heightUnit = body['heightUnit'] as 'Centimeter' | 'Inch' | null;
  return {
    ...profile,
    firstName: body['firstName'] as string,
    lastName: body['lastName'] as string,
    phoneNumber: body['phoneNumber'] as string | null,
    birthDate: body['birthDate'] as string | null,
    heightEnteredValue: heightValue,
    heightEnteredUnit: heightUnit,
    heightCentimeters:
      heightValue === null ? null : heightUnit === 'Inch' ? heightValue * 2.54 : heightValue,
    workType: body['workType'] as string | null,
    averageDailySteps: body['averageDailySteps'] as number | null,
    trainingBackground: body['trainingBackground'] as string | null,
    foodPreferences: body['foodPreferences'] as string | null,
    foodAversions: body['foodAversions'] as string | null,
    goals: body['goals'] as string | null,
    allergies: body['allergies'] as string | null,
    medications: body['medications'] as string | null,
    previousInjuries: body['previousInjuries'] as string | null,
    onboardingStatus: profile.onboardingStatus === 'Completed' ? 'Completed' : 'InProgress',
    version: profile.version + 1,
  };
}

/** What the server would hold after a trainee's answers (CLI-032): days chosen set the count and clear the mark. */
function applyAnswers<T extends ClientSelfProfile>(profile: T, body: Record<string, unknown>): T {
  const days = (body['days'] as string[] | null) ?? [];
  return {
    ...profile,
    answers: {
      experience: body['experience'],
      place: body['place'],
      days,
      daysPerWeek: days.length > 0 ? days.length : (body['daysPerWeek'] as number | null),
      daysPerWeekNotSure: days.length === 0 && body['daysPerWeekNotSure'] === true,
      goal: body['goal'],
    } as ClientSelfProfile['answers'],
    version: profile.version + 1,
  };
}

/** The first run's read for a trainee of the house who already ended it, with no starter followed. */
function firstRunRead(profile: ClientSelfProfile) {
  return {
    due: false,
    mayRun: true,
    ended: true,
    following: null,
    askPlace: false,
    today: NOW.slice(0, 10),
    weekStartsOn: 'Monday',
    startsOn: null,
    freeStarter: null,
    matches: [],
    rule: 'StarterMatch',
    ruleVersion: '1.0',
    version: profile.version,
    answers: profile.answers,
  };
}

async function openMyProfile(
  page: Page,
  width: number,
  options: {
    profile?: ClientSelfProfile;
    dark?: boolean;
    height?: number;
    refuseSaves?: boolean;
    /** Max ends just before the first save lands, so the Health step closes under the person (N9c5a). */
    maxEndsOnSave?: boolean;
    extra?: Record<string, Handler>;
  } = {},
) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.emulateMedia({ colorScheme: options.dark ? 'dark' : 'light' });
  await page.setViewportSize({ width, height: options.height ?? 900 });
  let profile = options.profile ?? newProfile();
  let maxEnds = options.maxEndsOnSave === true;
  const writes: Writes = { saved: [], completed: [], answers: [] };
  await mockSession(page, {
    memberships: [ATLAS_CLIENT],
    user: RANA,
    extra: {
      'GET /api/client-access/me': (route) =>
        json(
          route,
          200,
          FEATURES.map((feature) => ({ feature, isAllowed: true, reason: 'Granted' })),
        ),
      'GET /api/client-profile/me/coach': (route) => json(route, 200, { name: 'Lea Haddad' }),
      'GET /api/client-profile/me': (route) => json(route, 200, profile),
      'GET /api/workspace': (route) => json(route, 200, workspace()),
      'PUT /api/client-profile/me/intake': (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        writes.saved.push(body);
        if (options.refuseSaves) {
          return json(route, 409, {
            title: 'Your profile was changed elsewhere. Reload it and try again.',
          });
        }
        if (maxEnds) {
          maxEnds = false;
          profile = { ...profile, coachedByTheHouse: false, healthStepOpen: false };
        }
        if (refusesHealth(profile, body)) return json(route, 409, HEALTH_CLOSED);
        profile = applyIntake(profile, body);
        return json(route, 200, profile);
      },
      'POST /api/client-profile/me/complete-onboarding': (route) => {
        const body = route.request().postDataJSON() as { intake: Record<string, unknown> };
        writes.completed.push(body);
        if (refusesHealth(profile, body.intake)) return json(route, 409, HEALTH_CLOSED);
        profile = { ...applyIntake(profile, body.intake), onboardingStatus: 'Completed' };
        return json(route, 200, profile);
      },
      // A trainee off Max's first run and answers (CX13a); the page reads the first run for them alone.
      'GET /api/client-profile/me/first-run': (route) => json(route, 200, firstRunRead(profile)),
      // Your answers' "Answer the questions" line names TB Gym's coach once a card is filled (CX13c2): none here.
      'GET /api/house/coach': (route) => route.fulfill({ status: 204 }),
      'PUT /api/client-profile/me/answers': (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        writes.answers.push(body);
        profile = applyAnswers(profile, body);
        return json(route, 200, profile);
      },
      ...(options.extra ?? {}),
    },
  });
  await page.goto('/profile');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await waitForFonts(page);
  return writes;
}

/** The page's own line under its heading, and the step's (T3). */
const pageLede = (page: Page) => page.locator('app-client-profile-page header .lede');
const stepLede = (page: Page) => page.locator('app-intake-steps .lede');

/**
 * Axe on the whole page. A target the client's dock covers at the first scroll is judged where a
 * person reaches it, scrolled into view (`personFacing`, audit CLIENT-7), as the other client pages are.
 */
async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

async function typeBirthDate(page: Page, day: string, month: string, year: string) {
  await page.getByLabel('Day', { exact: true }).fill(day);
  await page.getByLabel('Month').fill(month);
  await page.getByLabel('Year').fill(year);
}

const stepHeading = (page: Page, name: string) =>
  expect(page.locator('#intake-step-heading')).toHaveText(name);

/** The units sent as the account's own (PUT /api/auth/me/weight-unit), in order, from now on. */
function accountUnitsSent(page: Page): string[] {
  const units: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().endsWith('/api/auth/me/weight-unit')) {
      units.push((request.postDataJSON() as { unit: string }).unit);
    }
  });
  return units;
}

const PHONE_WORDS =
  'Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.';

test('a new client answers five short steps, each saved at its end, and is told they are set', async ({
  page,
}) => {
  const writes = await openMyProfile(page, 390);

  await expect(page.getByRole('heading', { level: 1, name: 'Set up your profile' })).toBeVisible();
  await expect(page.locator('.kicker')).toHaveText('Step 1 of 5');
  await stepHeading(page, 'About you');
  await expect(page.getByLabel('First name')).toHaveValue('Rana');
  // A coach's client reads their coach's words, as before T3.
  await expect(pageLede(page)).toHaveText(
    'A few short questions so your coach can plan for you. Your answers are saved at the end of each step.',
  );
  await expect(stepLede(page)).toHaveText('So your coach knows who they are working with.');
  await expect(page.getByText('So your coach can reach you.')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-step-about-390.png', fullPage: true });

  await page.getByLabel('Phone number (optional)').fill('+96170123456');
  await typeBirthDate(page, '2', '4', '1996');
  await page.getByLabel('Height', { exact: true }).fill('168');
  await page.getByRole('button', { name: 'Continue' }).click();
  await stepHeading(page, 'Your goal');
  await expect(page.locator('.kicker')).toHaveText('Step 2 of 5');
  await expect(page.locator('#intake-step-heading')).toBeFocused();
  await expect(stepLede(page)).toHaveText(
    'What do you want out of coaching? Your coach builds your plan around it.',
  );
  await page.getByLabel('Goals').fill('Run a 10k in under an hour by June.');
  await axe(page);
  await page.getByRole('button', { name: 'Continue' }).click();

  await stepHeading(page, 'Your day and food');
  await page.getByLabel('Work (optional)').fill('Desk job');
  await page.getByLabel('Average daily steps (optional)').fill('6500');
  await page.getByRole('button', { name: 'Continue' }).click();

  await stepHeading(page, 'Your health');
  // Only the client's coach reads them, the owner included (N9d1a).
  await expect(page.locator('.privacy')).toHaveText(
    'Only you and your coach can see these answers.',
  );
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-step-health-390.png', fullPage: true });
  await page.getByRole('button', { name: 'Continue' }).click();

  await stepHeading(page, 'Where you start');
  await expect(page.locator('.kicker')).toHaveText('Step 5 of 5');
  await expect(page.getByRole('button', { name: 'Finish setting up' })).toBeVisible();
  await page.getByLabel('Weight', { exact: true }).fill('62.5');
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-step-start-390.png', fullPage: true });
  const units = accountUnitsSent(page);
  await page.getByRole('button', { name: 'Finish setting up' }).click();

  await expect(page.getByRole('heading', { name: 'You’re all set, Rana' })).toBeVisible();
  // The account never chose a unit, so the starting weight's becomes its own (CX45b1).
  await expect.poll(() => units).toEqual(['Kilogram']);
  await expect(page.getByRole('link', { name: 'Go to Today' })).toBeVisible();
  await expect(page.locator('.done-text')).toHaveText(
    'Your coach has your answers and can plan around them. You can change them any time from Me.',
  );
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-done-390.png', fullPage: true });

  expect(writes.saved.map((body) => body['version'])).toEqual([4, 5, 6, 7]);
  expect(writes.saved[0]).toMatchObject({ birthDate: '1996-04-02', heightValue: 168, goals: null });
  expect(writes.saved[1]).toMatchObject({ goals: 'Run a 10k in under an hour by June.' });
  expect(writes.completed).toEqual([
    expect.objectContaining({
      initialBodyweightValue: 62.5,
      initialBodyweightUnit: 'Kilogram',
      measurementDate: '2026-10-10',
      intake: expect.objectContaining({
        version: 8,
        workType: 'Desk job',
        averageDailySteps: 6500,
      }),
    }),
  ]);

  await page.getByRole('button', { name: 'See my answers' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My profile' })).toBeVisible();
  await expect(page.locator('.panel-head h2')).toHaveText([
    'About you',
    'Your goal',
    'Your day and food',
    'Your health',
  ]);
});

test('a step with something missing says what, in words, and puts focus on the first thing', async ({
  page,
}) => {
  const writes = await openMyProfile(page, 390);

  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByText('Enter a date of birth: day, month and year.')).toBeVisible();
  await expect(page.getByText('Enter a height.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText(FIELD_WARNING);
  await expect(page.getByLabel('Day', { exact: true })).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-step-errors-390.png', fullPage: true });
  expect(writes.saved).toEqual([]);

  await typeBirthDate(page, '30', '2', '1996');
  await page.getByLabel('Height', { exact: true }).fill('168');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(
    page.getByText('That day does not exist. Check the day and the month.'),
  ).toBeVisible();
});

test('a client who stopped half way starts at the first step not done, with the others marked done', async ({
  page,
}) => {
  await openMyProfile(page, 390, { profile: halfwayProfile() });

  await expect(page.locator('.kicker')).toHaveText('Step 3 of 5');
  await stepHeading(page, 'Your day and food');
  await expect(page.locator('.progress .item.done')).toHaveCount(2);
  await expect(page.locator('.progress .item.current .name')).toHaveText('Day and food');
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-step-resume-390.png', fullPage: true });

  await page.getByRole('button', { name: 'Back' }).click();
  await stepHeading(page, 'Your goal');
  await expect(page.getByLabel('Goals')).toHaveValue('Run a 10k in under an hour by June.');
});

test.describe('when the server refuses a step', () => {
  // The browser logs the failed request itself; what matters is that the step says why.
  test.use({ allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/client-profile/] } });

  test('the reason stays on the step, in view above the buttons, with everything typed kept', async ({
    page,
  }) => {
    await openMyProfile(page, 390, { height: 600, refuseSaves: true });

    await typeBirthDate(page, '2', '4', '1996');
    await page.getByLabel('Height', { exact: true }).fill('168');
    await page.getByRole('button', { name: 'Continue' }).click();

    const refusal = page.locator('app-form-summary');
    await expect(refusal).toHaveText(
      'Your profile was changed elsewhere. Reload it and try again.',
    );
    // The phone's tab bar is pinned over the foot of the page: the reason and the button that sent
    // it are both brought up above it, not left behind it.
    await expect(async () => {
      const reason = (await refusal.boundingBox())!;
      const next = (await page.getByRole('button', { name: 'Continue' }).boundingBox())!;
      const tabs = (await page.locator('app-client-tabs').boundingBox())!;
      expect(reason.y).toBeGreaterThanOrEqual(0);
      expect(reason.y + reason.height).toBeLessThanOrEqual(tabs.y);
      expect(next.y + next.height).toBeLessThanOrEqual(tabs.y);
    }).toPass();
    await stepHeading(page, 'About you');
    await expect(page.getByLabel('Height', { exact: true })).toHaveValue('168');
    await axe(page);
    await page.screenshot({ path: 'test-results/r53b-step-refused-390.png' });
  });
});

test('a unit switch empties its box and a phone that is no number stops at Continue (CX45b1)', async ({
  page,
}) => {
  const writes = await openMyProfile(page, 390);

  await page.getByLabel('Phone number (optional)').fill('call me maybe');
  await typeBirthDate(page, '2', '4', '1996');
  const height = page.getByLabel('Height', { exact: true });
  await height.fill('176');
  const inches = page.getByRole('radio', { name: 'Inches' });
  await inches.focus();
  await inches.check();
  await expect(height).toHaveValue('');
  await expect(inches).toBeFocused();
  await expect(page.getByText('Height has to be between')).toHaveCount(0);

  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(PHONE_WORDS)).toBeVisible();
  await expect(page.getByText('Enter a height.')).toBeVisible();
  await expect(page.getByLabel('Phone number (optional)')).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/cx45b1-phone-and-unit-390.png', fullPage: true });
  expect(writes.saved).toEqual([]);

  // A number in the unit now shown, and a phone: saved as typed.
  await page.getByLabel('Phone number (optional)').fill('+961 70 123 456');
  await height.fill('69');
  await page.getByRole('button', { name: 'Continue' }).click();
  await stepHeading(page, 'Your goal');
  expect(writes.saved).toEqual([
    expect.objectContaining({
      phoneNumber: '+961 70 123 456',
      heightValue: 69,
      heightUnit: 'Inch',
    }),
  ]);
});

test('the starting weight’s unit becomes the account’s at the person’s own finish (CX45b1)', async ({
  page,
}) => {
  const writes = await openMyProfile(page, 390, {
    profile: halfwayProfile({ workType: 'Teacher', allergies: 'None' }),
  });
  const units = accountUnitsSent(page);

  await stepHeading(page, 'Where you start');
  const weight = page.getByLabel('Weight', { exact: true });
  await page.getByRole('radio', { name: 'Pounds' }).check();
  await weight.fill('172');
  // Kilograms, then Pounds again: each switch empties the box, nothing converted.
  await page.getByRole('radio', { name: 'Kilograms' }).check();
  await expect(weight).toHaveValue('');
  await page.getByRole('radio', { name: 'Pounds' }).check();
  await expect(weight).toHaveValue('');
  await weight.fill('172');
  await page.getByRole('button', { name: 'Finish setting up' }).click();

  await expect(page.getByRole('heading', { name: 'You’re all set, Rana' })).toBeVisible();
  expect(writes.completed).toEqual([
    expect.objectContaining({ initialBodyweightValue: 172, initialBodyweightUnit: 'Pound' }),
  ]);
  await expect.poll(() => units).toEqual(['Pound']);
});

test('a half typed step asks before the person leaves, and stays when they say stay', async ({
  page,
}) => {
  await openMyProfile(page, 390);

  await page.getByLabel('Phone number (optional)').fill('+9617');
  await page.getByRole('link', { name: 'Me', exact: true }).first().click();
  const ask = page.getByRole('dialog');
  await expect(ask).toContainText('The answers on this step aren’t saved.');
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-leave-390.png' });
  await ask.getByRole('button', { name: 'Stay' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Phone number (optional)')).toHaveValue('+9617');
  await expect(page).toHaveURL(/\/profile$/);

  await page.getByRole('link', { name: 'Me', exact: true }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(/\/me$/);
});

for (const width of [390, 1440]) {
  test(`a finished profile is cards of answers at ${width}px, light and dark, and passes axe`, async ({
    page,
  }) => {
    await openMyProfile(page, width, { profile: finishedProfile() });

    await expect(page.getByRole('heading', { level: 1, name: 'My profile' })).toBeVisible();
    await expect(page.locator('.panel-head h2')).toHaveText([
      'About you',
      'Your goal',
      'Your day and food',
      'Your health',
    ]);
    await expect(page.getByText('2 Apr 1996')).toBeVisible();
    await expect(page.locator('.answer', { hasText: 'Medications' })).toContainText('Not added');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r53b-profile-${width}.png`, fullPage: true });

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'My profile' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/r53b-profile-dark-${width}.png`, fullPage: true });
  });
}

test('a client changes one group in a sheet, and the card shows what was saved', async ({
  page,
}) => {
  const writes = await openMyProfile(page, 390, { profile: finishedProfile() });

  await page.getByRole('button', { name: 'Edit Your day and food' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Your day and food' })).toBeVisible();
  await sheet.getByLabel('Work (optional)').fill('Nurse, night shifts');
  await sheet.getByLabel('Average daily steps (optional)').fill('9000');
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-edit-sheet-390.png' });
  await sheet.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Your details were saved.')).toBeVisible();
  await expect(page.locator('.answer', { hasText: 'Work' }).first()).toContainText(
    'Nurse, night shifts',
  );
  await expect(page.locator('.answer', { hasText: 'Average daily steps' })).toContainText('9,000');
  expect(writes.saved).toEqual([
    expect.objectContaining({
      workType: 'Nurse, night shifts',
      averageDailySteps: 9000,
      goals: 'Run a 10k in under an hour by June.',
      version: 9,
    }),
  ]);
});

test('a sheet with typing in it asks before Not now closes it', async ({ page }) => {
  await openMyProfile(page, 390, { profile: finishedProfile() });

  await page.getByRole('button', { name: 'Edit Your health' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Allergies (optional)').fill('Shellfish');
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Discard what you typed?' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(sheet.getByLabel('Allergies (optional)')).toHaveValue('Shellfish');
});

test('right to left: the steps keep their order and nothing overflows', async ({ page }) => {
  await openMyProfile(page, 390, { profile: halfwayProfile() });
  await useRtl(page);

  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: 'test-results/r53b-step-rtl-390.png', fullPage: true });
});

// ---------- a trainee of TB Gym's own space: the Health step follows Max (N9c5a) ----------

/** A Free trainee: TB Gym's own space, off Max, so the Health step is closed. */
const OFF_MAX = { selfDirected: true, coachedByTheHouse: false, healthStepOpen: false } as const;
/** A Max trainee: TB Gym coaches them, so the Health step is open. */
const ON_MAX = { selfDirected: true, coachedByTheHouse: true, healthStepOpen: true } as const;
const CLOSED_NOTE = 'Health answers open on Max, TB Gym’s coaching, so these can’t be changed now.';
const CLOSED_REFUSAL =
  'Health answers open on Max, TB Gym’s coaching. Your other answers can still be saved.';

/** The progress list's last bar ends where the list does: no column is left empty. */
async function expectProgressFilled(page: Page) {
  const list = (await page.locator('.progress').boundingBox())!;
  const last = (await page.locator('.progress .item').last().boundingBox())!;
  expect(Math.abs(last.x + last.width - (list.x + list.width))).toBeLessThan(1);
}

/** The answers a Free trainee gave at their first run: a count of days kept, no days chosen yet. */
const KEPT_ANSWERS = {
  experience: 'UnderAYear',
  place: null,
  days: [],
  daysPerWeek: 3,
  daysPerWeekNotSure: false,
  goal: 'LoseFat',
} as const;

/** Each trainee case runs on a phone, on a small phone at 200% text, and dark (CX13b2). */
const TRAINEE_VIEWS = [
  { name: '390px', width: 390, dark: false, large: false },
  { name: '360px at 200% text', width: 360, dark: false, large: true },
  { name: '390px, dark', width: 390, dark: true, large: false },
] as const;

const yourAnswer = (page: Page, key: string) => page.locator(`[data-answer="${key}"]`);

/** Two boxes share no point: a row's words and its Change stay apart at any text size. */
async function expectApart(a: Locator, b: Locator) {
  const one = (await a.boundingBox())!;
  const two = (await b.boundingBox())!;
  const apart =
    one.x + one.width <= two.x + 0.5 ||
    two.x + two.width <= one.x + 0.5 ||
    one.y + one.height <= two.y + 0.5 ||
    two.y + two.height <= one.y + 0.5;
  expect(apart).toBe(true);
}

for (const view of TRAINEE_VIEWS) {
  test(`a Free trainee reads Your answers, never the steps, and changes their days on the bar by keyboard at ${view.name}`, async ({
    page,
  }) => {
    const writes = await openMyProfile(page, view.width, {
      profile: newProfile({ ...OFF_MAX, birthDate: '1996-04-02', answers: { ...KEPT_ANSWERS } }),
      dark: view.dark,
    });
    if (view.large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your answers');
    await expect(page).toHaveTitle('Your answers | TB Gym');
    await expect(pageLede(page)).toHaveText(
      'What you told TB Gym, and what each answer is used for.',
    );
    // No set-up for a trainee off Max: no steps, no "Set up your profile", no coach.
    await expect(page.locator('app-intake-steps')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Set up your profile');
    await expect(page.locator('main')).not.toContainText('your coach');
    // No place asked or kept: four rows, each with what it is used for and a Change.
    await expect(page.locator('[data-answer]')).toHaveCount(4);
    await expect(yourAnswer(page, 'experience').locator('.value')).toHaveText('Under a year');
    await expect(yourAnswer(page, 'days').locator('.value')).toHaveText('3 days a week');
    await expect(yourAnswer(page, 'days').locator('.use')).toHaveText(
      'Used for your week and reminders',
    );
    await expect(yourAnswer(page, 'goal').locator('.value')).toHaveText('To lose fat');
    await expect(yourAnswer(page, 'unit').locator('.value')).toHaveText('Not chosen yet');
    // The first run may run again (CX13c2): its line, and the outlined way to its first question.
    await expect(page.locator('[data-again-line]')).toHaveText(
      'Three questions, then TB Gym’s program for you. Free.',
    );
    await expect(page.getByRole('link', { name: 'Answer the questions' })).toHaveAttribute(
      'href',
      '/start?step=experience',
    );
    // About you under the answers, with no height while none is kept.
    await expect(page.locator('.panel-head h2')).toHaveText(['About you']);
    await expect(page.locator('.groups')).not.toContainText('Height');
    await expectNoHorizontalOverflow(page);
    for (const key of ['experience', 'days', 'goal', 'unit']) {
      await expectApart(
        yourAnswer(page, key).locator('.text'),
        yourAnswer(page, key).locator('[data-change]'),
      );
    }
    await axe(page);
    const shot = `${view.width}${view.large ? '-200' : ''}${view.dark ? '-dark' : ''}`;
    await page.screenshot({ path: `test-results/cx13b2-your-answers-${shot}.png`, fullPage: true });

    const change = page.getByRole('button', { name: 'Change your days' });
    await change.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'Which days suit you?' });
    await expect(sheet).toBeVisible();
    // A count kept: the bar opens with no day picked, and two or more replace the count.
    const monday = sheet.getByRole('button', { name: 'Monday', exact: true });
    await expect(monday).toHaveAttribute('aria-pressed', 'false');
    await monday.focus();
    await page.keyboard.press('Space');
    await expect(sheet.locator('.line')).toHaveText('Pick a second day: two days at least.');
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowRight');
    await expect(sheet.getByRole('button', { name: 'Thursday', exact: true })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(sheet.locator('.line')).toHaveText('Monday and Thursday.');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/cx13b2-days-sheet-${shot}.png` });

    await sheet.getByRole('button', { name: 'Save', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('app-toast-host, .tb-toast-host')).toContainText(
      'Your answer was saved.',
    );
    // The answers as they stand, the days in place of the count, on the version read.
    expect(writes.answers).toEqual([
      {
        experience: 'UnderAYear',
        place: null,
        days: ['Monday', 'Thursday'],
        daysPerWeek: null,
        daysPerWeekNotSure: null,
        goal: 'LoseFat',
        version: 4,
      },
    ]);
    await expect(yourAnswer(page, 'days').locator('.value')).toHaveText('Mon, Thu');
  });

  test(`a Free trainee fixes their name on About you, with no height asked, at ${view.name}`, async ({
    page,
  }) => {
    const writes = await openMyProfile(page, view.width, {
      profile: newProfile({ ...OFF_MAX, birthDate: '1996-04-02', medications: 'Ventolin' }),
      dark: view.dark,
    });
    if (view.large) await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });

    // Nothing answered yet: each row says so, and still has its Change.
    await expect(yourAnswer(page, 'goal').locator('.value')).toHaveText('Not answered yet');
    // A health answer given on Max earlier is still read, closed, with no Edit.
    await expect(page.locator('.panel-head h2')).toHaveText(['About you', 'Your health']);
    await expect(page.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
    await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(1);

    const edit = page.getByRole('button', { name: 'Edit About you' });
    await edit.focus();
    await page.keyboard.press('Enter');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('So TB Gym can reach you about your plan.')).toBeVisible();
    await expect(sheet.getByLabel('Height', { exact: true })).toHaveCount(0);
    const first = sheet.getByLabel('First name');
    await first.focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Rania');
    await expectNoHorizontalOverflow(page);
    await axe(page);
    const shot = `${view.width}${view.large ? '-200' : ''}${view.dark ? '-dark' : ''}`;
    await page.screenshot({ path: `test-results/cx13b2-about-sheet-${shot}.png` });
    await page.keyboard.press('Enter');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes.saved).toEqual([
      expect.objectContaining({
        firstName: 'Rania',
        birthDate: '1996-04-02',
        heightValue: null,
        goals: null,
        medications: 'Ventolin',
      }),
    ]);
    await expect(page.locator('.answer', { hasText: 'Name' })).toContainText('Rania');
    // Still their answers: saving About you starts no set-up.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your answers');
    await expect(page.locator('app-intake-steps')).toHaveCount(0);
  });
}

test('a set-up Free trainee reads Your answers over the cards they gave, the held health answers with no Edit', async ({
  page,
}) => {
  await openMyProfile(page, 1440, { profile: finishedProfile(OFF_MAX) });

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your answers');
  await expect(page.locator('[data-your-answers]')).toBeVisible();
  // Each card that holds an answer shows; height stays, as a set-up profile keeps it (CLI-004).
  await expect(page.locator('.panel-head h2')).toHaveText([
    'About you',
    'Your goal',
    'Your day and food',
    'Your health',
  ]);
  await expect(page.locator('.groups')).toContainText('Height');
  const health = page.locator('section.panel', { has: page.locator('#intake-health') });
  await expect(health.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
  await expect(health.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(3);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({
    path: 'test-results/cx13b2-your-answers-set-up-1440.png',
    fullPage: true,
  });

  await useRtl(page);
  await expectNoHorizontalOverflow(page);
});

test('a Max trainee has all five steps, Health among them, and gives health answers there', async ({
  page,
}) => {
  const writes = await openMyProfile(page, 390, {
    profile: halfwayProfile({ ...ON_MAX, workType: 'Teacher' }),
  });

  await expect(page.locator('.progress .name')).toHaveText([
    'About you, done',
    'Goal, done',
    'Day and food, done',
    'Health',
    'Weight',
  ]);
  await expectProgressFilled(page);
  await stepHeading(page, 'Your health');
  await expect(page.locator('.kicker')).toHaveText('Step 4 of 5');
  // Max keeps a coach's words (T3).
  await expect(pageLede(page)).toHaveText(
    'A few short questions so your coach can plan for you. Your answers are saved at the end of each step.',
  );
  await expect(page.locator('.privacy')).toHaveText(
    'Only you and your coach can see these answers.',
  );
  await page.getByLabel('Allergies (optional)').fill('Shellfish');
  await axe(page);
  await page.getByRole('button', { name: 'Continue' }).click();

  await stepHeading(page, 'Where you start');
  await expect(page.locator('.kicker')).toHaveText('Step 5 of 5');
  expect(writes.saved).toEqual([expect.objectContaining({ allergies: 'Shellfish' })]);
});

for (const width of [390, 1440]) {
  test(`a Free trainee’s finished profile at ${width}px reads the held health answers with no Edit, light and dark, at 200% text`, async ({
    page,
  }) => {
    await openMyProfile(page, width, { profile: finishedProfile(OFF_MAX) });

    await expect(page.locator('.panel-head h2')).toHaveText([
      'About you',
      'Your goal',
      'Your day and food',
      'Your health',
    ]);
    const health = page.locator('section.panel', { has: page.locator('#intake-health') });
    await expect(health.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
    await expect(health).toContainText('Peanuts');
    await expect(health.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(3);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: `test-results/n9c5b-free-profile-${width}.png`, fullPage: true });

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(page.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
    await axe(page);
    await page.screenshot({
      path: `test-results/n9c5b-free-profile-dark-${width}.png`,
      fullPage: true,
    });

    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: `test-results/n9c5b-free-profile-200-${width}.png`,
      fullPage: true,
    });
  });
}

test('a Free trainee with no health answers held has no Health card at all', async ({ page }) => {
  await openMyProfile(page, 390, {
    profile: finishedProfile({
      ...OFF_MAX,
      allergies: null,
      medications: null,
      previousInjuries: null,
    }),
  });

  await expect(page.locator('.panel-head h2')).toHaveText([
    'About you',
    'Your goal',
    'Your day and food',
  ]);
  await expect(page.locator('[data-health-closed]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(3);
  await axe(page);
});

test.describe('when Max ends under the Health step', () => {
  // The browser logs the refused request itself; what matters is what the page says and does.
  test.use({ allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/client-profile/] } });

  test('the page turns to Your answers and says why, the steps are gone, and leaving asks nothing', async ({
    page,
  }) => {
    const writes = await openMyProfile(page, 390, {
      profile: halfwayProfile({ ...ON_MAX, workType: 'Teacher' }),
      maxEndsOnSave: true,
    });

    await stepHeading(page, 'Your health');
    await page.getByLabel('Allergies (optional)').fill('Shellfish');
    await page.getByRole('button', { name: 'Continue' }).click();

    // Off Max now: no set-up, but their answers, with the reason in a toast (CX13b2).
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your answers');
    await expect(page.locator('app-toast-host, .tb-toast-host')).toContainText(CLOSED_REFUSAL);
    await expect(page.locator('app-intake-steps')).toHaveCount(0);
    await expect(page.locator('[data-your-answers]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: 'test-results/cx13b2-health-closed-step-390.png' });

    // Nothing typed on the closed step can be saved, so the leave warning stays off.
    await page.getByRole('link', { name: 'Me', exact: true }).first().click();
    await expect(page).toHaveURL(/\/me$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes.saved).toEqual([expect.objectContaining({ allergies: 'Shellfish' })]);
  });

  test('the health sheet keeps the words, sends nothing more, and its Edit is gone', async ({
    page,
  }) => {
    const writes = await openMyProfile(page, 390, {
      profile: finishedProfile(ON_MAX),
      maxEndsOnSave: true,
    });

    await page.getByRole('button', { name: 'Edit Your health' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Allergies (optional)').fill('Shellfish');
    await sheet.getByRole('button', { name: 'Save changes' }).click();

    await expect(sheet.locator('app-form-summary')).toHaveText(CLOSED_REFUSAL);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({ path: 'test-results/n9c5b-health-closed-sheet-390.png' });
    // The read already says so: pressing again sends nothing, waited for rather than assumed.
    const another = page
      .waitForRequest(
        (request) =>
          request.method() === 'PUT' && request.url().endsWith('/api/client-profile/me/intake'),
        { timeout: 1000 },
      )
      .then(
        () => true,
        () => false,
      );
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    expect(await another).toBe(false);
    await expect(sheet.locator('app-form-summary')).toHaveText(CLOSED_REFUSAL);
    expect(writes.saved).toHaveLength(1);

    // Nothing in it can be saved, so Not now closes it without asking.
    await sheet.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
    await expect(page.getByRole('button', { name: 'Edit Your health' })).toHaveCount(0);
    await expect(page.locator('.answer', { hasText: 'Allergies' })).toContainText('Peanuts');
    // Off Max now, the page above the cards is their answers (CX13b2).
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your answers');
  });
});

// ---------- the coach's view ----------

const CLIENT_ID = 'client-1';
// Karim owns the space and coaches Rana: only a client's own coach reads their intake (N9d1a).
const OWNER = { ...SIGNED_IN_USER, id: COACH_USER_ID, displayName: 'Karim Haddad' };

async function openClientIntake(
  page: Page,
  options: {
    details?: CoachClientDetails;
    dark?: boolean;
    width?: number;
    /** The client's Max ends just before the first save lands (N9c5a). */
    maxEndsOnSave?: boolean;
  } = {},
) {
  await page.clock.setFixedTime(new Date(NOW));
  await page.emulateMedia({ colorScheme: options.dark ? 'dark' : 'light' });
  await page.setViewportSize({ width: options.width ?? 1440, height: 900 });
  let details = options.details ?? coachView();
  let maxEnds = options.maxEndsOnSave === true;
  const writes: Writes = { saved: [], completed: [], answers: [] };
  await mockSession(page, {
    memberships: [OWNER_MEMBERSHIP],
    user: OWNER,
    extra: {
      [`GET /api/clients/${CLIENT_ID}`]: (route) => json(route, 200, details),
      // The client's header reads what waits for the coach; nothing does here.
      [`GET /api/clients/${CLIENT_ID}/overview`]: (route) => json(route, 200, { attention: [] }),
      [`GET /api/commercial/clients/${CLIENT_ID}`]: (route) =>
        json(route, 200, {
          clientProfileId: CLIENT_ID,
          isRelationshipBlocked: false,
          featureAccess: [],
          enrollments: [],
        }),
      'GET /api/workspace': (route) => json(route, 200, workspace()),
      [`PUT /api/clients/${CLIENT_ID}/intake`]: (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        writes.saved.push(body);
        if (maxEnds) {
          maxEnds = false;
          details = { ...details, healthStepOpen: false };
        }
        if (refusesHealth(details, body)) return json(route, 409, HEALTH_CLOSED);
        details = applyIntake(details, body);
        return json(route, 200, details);
      },
      [`POST /api/clients/${CLIENT_ID}/complete-onboarding`]: (route) => {
        const body = route.request().postDataJSON() as { intake: Record<string, unknown> };
        writes.completed.push(body);
        details = { ...applyIntake(details, body.intake), onboardingStatus: 'Completed' };
        return json(route, 200, details);
      },
    },
  });
  await page.goto(`/clients/${CLIENT_ID}/intake`);
  await expect(page.getByRole('heading', { level: 2, name: 'Client details' })).toBeVisible();
  await waitForFonts(page);
  return writes;
}

test('the coach reads a client’s answers as cards, light and dark, and passes axe', async ({
  page,
}) => {
  await openClientIntake(page);

  await expect(page.getByText('The answers Rana gave when setting up.')).toBeVisible();
  await expect(page.locator('.panel-head h2')).toHaveText([
    'About Rana',
    'Rana’s goal',
    'Rana’s day and food',
    'Rana’s health',
  ]);
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(4);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-coach-intake-1440.png', fullPage: true });

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Client details' })).toBeVisible();
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-coach-intake-dark-1440.png', fullPage: true });
});

test('the coach corrects a group in a sheet, and the page keeps what the server returned', async ({
  page,
}) => {
  const writes = await openClientIntake(page);

  await page.getByRole('button', { name: 'Edit About Rana' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'About Rana' })).toBeVisible();
  await sheet.getByLabel('Phone number (optional)').fill('+96171999888');
  await page.screenshot({ path: 'test-results/r53b-coach-sheet-1440.png' });
  await sheet.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText('Rana’s details were saved.')).toBeVisible();
  await expect(page.locator('.answer', { hasText: 'Phone number' })).toContainText('+96171999888');
  expect(writes.saved).toEqual([
    expect.objectContaining({ phoneNumber: '+96171999888', version: 9, birthDate: '1996-04-02' }),
  ]);
});

test('the coach sees what a client still needs, and finishes setting up with the starting weight', async ({
  page,
}) => {
  const writes = await openClientIntake(page, { details: coachView(halfwayProfile()) });

  await expect(page.locator('.banner-text')).toHaveText(
    'Rana has not finished setting up. Their starting weight is the last thing needed.',
  );
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-coach-setup-1440.png', fullPage: true });

  await page.getByRole('button', { name: 'Finish setting up' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: 'Starting weight' })).toBeVisible();
  // A unit switch empties the coach's box too (CX45b1).
  await sheet.getByLabel('Weight', { exact: true }).fill('64.2');
  await sheet.getByRole('radio', { name: 'Pounds' }).check();
  await expect(sheet.getByLabel('Weight', { exact: true })).toHaveValue('');
  await sheet.getByRole('radio', { name: 'Kilograms' }).check();
  await sheet.getByLabel('Weight', { exact: true }).fill('64.2');
  const units = accountUnitsSent(page);
  await sheet.getByRole('button', { name: 'Finish setting up' }).click();

  await expect(page.getByText('Rana has finished setting up.')).toBeVisible();
  // A client's starting weight never becomes the coach's own unit.
  expect(units).toEqual([]);
  await expect(page.locator('.setup')).toHaveCount(0);
  expect(writes.completed).toEqual([
    expect.objectContaining({
      initialBodyweightValue: 64.2,
      initialBodyweightUnit: 'Kilogram',
      measurementDate: '2026-10-10',
    }),
  ]);
});

test('the coach sees a client who has not answered anything, and cannot finish yet', async ({
  page,
}) => {
  await openClientIntake(page, { details: coachView(newProfile()), width: 390 });

  await expect(page.locator('.banner-text')).toContainText(
    'Still needed: date of birth, height, a goal, and starting weight.',
  );
  await expect(page.getByRole('button', { name: 'Finish setting up' })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/r53b-coach-new-390.png', fullPage: true });
});

test('a former client’s answers are read and not edited', async ({ page }) => {
  await openClientIntake(page, {
    details: {
      ...coachView(),
      release: {
        releasedAtUtc: '2026-09-20T10:00:00Z',
        reason: 'Moved',
        releasedByName: 'Karim Haddad',
        departureKind: 'ReleasedByOwner',
      },
    },
  });

  await expect(
    page.getByText('Rana is a former client, so these answers can be read but not changed.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(0);
  await axe(page);
});

test('the owner on another coach’s client is told why the intake is closed, with nothing to edit (N9d1a)', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(NOW));
  await page.setViewportSize({ width: 1440, height: 900 });
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/') && request.method() !== 'GET') writes.push(path);
  });
  // The server withholds every answer from the owner while Lea coaches Rana.
  const withheld = {
    ...coachView(newProfile()),
    assignedCoachUserId: '00000000-0000-4000-8000-0000000000a2',
    assignedCoachName: 'Lea Khoury',
    mayCoach: false,
  };
  await mockSession(page, {
    memberships: [OWNER_MEMBERSHIP],
    user: OWNER,
    extra: {
      [`GET /api/clients/${CLIENT_ID}`]: (route) => json(route, 200, withheld),
      [`GET /api/clients/${CLIENT_ID}/overview`]: (route) => json(route, 200, { attention: [] }),
      [`GET /api/commercial/clients/${CLIENT_ID}`]: (route) =>
        json(route, 200, {
          clientProfileId: CLIENT_ID,
          isRelationshipBlocked: false,
          featureAccess: [],
          enrollments: [],
        }),
      'GET /api/workspace': (route) => json(route, 200, workspace()),
    },
  });
  await page.goto(`/clients/${CLIENT_ID}/intake`);

  const why = page.locator('.section-content section.why');
  await expect(why.getByRole('heading', { level: 2 })).toHaveText('Lea Khoury coaches Rana');
  await expect(why).toContainText(
    'Their training, nutrition, check-ins and progress open only to their coach.',
  );
  await expect(page.getByRole('heading', { level: 2, name: 'Client details' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(0);
  expect(writes).toEqual([]);
  await axe(page);
});

// ---------- the coach's view of a trainee of TB Gym's own space (N9c5a) ----------

test('the coach reads a Free trainee’s held health answers with no Edit on them, light and dark', async ({
  page,
}) => {
  await openClientIntake(page, {
    details: { ...coachView(finishedProfile()), healthStepOpen: false },
  });

  await expect(page.locator('.panel-head h2')).toHaveText([
    'About Rana',
    'Rana’s goal',
    'Rana’s day and food',
    'Rana’s health',
  ]);
  await expect(page.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Edit Rana’s health' })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/n9c5b-coach-free-intake-1440.png', fullPage: true });

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload();
  await expect(page.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
  await axe(page);
});

test('the coach of a Free trainee with no health answers held sees no Health card', async ({
  page,
}) => {
  await openClientIntake(page, {
    details: {
      ...coachView(finishedProfile({ allergies: null, medications: null, previousInjuries: null })),
      healthStepOpen: false,
    },
    width: 390,
  });

  await expect(page.locator('.panel-head h2')).toHaveText([
    'About Rana',
    'Rana’s goal',
    'Rana’s day and food',
  ]);
  await expectNoHorizontalOverflow(page);
  await axe(page);
});

// ---------- the coach's view of a trainee's answers (CX13b) ----------

for (const width of [390, 1440]) {
  test(`the coach reads a Free trainee’s answers on one card, with no Edit and no set-up status, at ${width}px`, async ({
    page,
  }) => {
    await openClientIntake(page, {
      width,
      details: {
        ...coachView(finishedProfile()),
        healthStepOpen: false,
        trainee: true,
        houseTier: 'Free',
        answers: {
          experience: 'UnderAYear',
          place: 'Gym',
          days: ['Thursday', 'Saturday'],
          daysPerWeek: 2,
          daysPerWeekNotSure: false,
          goal: 'LoseFat',
        },
      },
    });

    await expect(page.getByText('The details and answers Rana gave TB Gym.')).toBeVisible();
    await expect(page.locator('app-client-intake app-status-label')).toHaveCount(0);
    const card = page.locator('[data-their-answers]');
    await expect(card.getByRole('heading', { level: 2, name: 'Their answers' })).toBeVisible();
    await expect(card.locator('dt')).toHaveText(['Trained', 'Trains', 'Days', 'Wants']);
    await expect(card.locator('dd')).toHaveText([
      'Under a year',
      'At a gym',
      'Thu, Sat',
      'To lose fat',
    ]);
    await expect(card.locator('[data-only-they]')).toHaveText('Only Rana changes these.');
    await expect(card.getByRole('button')).toHaveCount(0);
    await expect(page.locator('.panel-head h2')).toHaveText([
      'About Rana',
      'Rana’s goal',
      'Rana’s day and food',
      'Rana’s health',
    ]);
    await expectNoHorizontalOverflow(page);
    await axe(page);
    await page.screenshot({
      path: `test-results/cx13b-coach-answers-${width}.png`,
      fullPage: true,
    });

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    await expect(card.locator('dd').first()).toHaveText('Under a year');
    await axe(page);
  });
}

test.describe('when a client’s Max ends under the coach’s health sheet', () => {
  test.use({ allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/clients\//] } });

  test('the sheet says why in the client’s name, sends nothing more, and the Edit is gone', async ({
    page,
  }) => {
    const writes = await openClientIntake(page, { maxEndsOnSave: true });

    await page.getByRole('button', { name: 'Edit Rana’s health' }).click();
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel('Allergies (optional)').fill('Shellfish');
    await sheet.getByRole('button', { name: 'Save changes' }).click();

    await expect(sheet.locator('app-form-summary')).toHaveText(
      'Health answers open on Max, TB Gym’s coaching. Rana’s other answers can still be saved.',
    );
    await axe(page);
    // The read already says so: pressing again sends nothing, waited for rather than assumed.
    const another = page
      .waitForRequest(
        (request) =>
          request.method() === 'PUT' && request.url().endsWith(`/api/clients/${CLIENT_ID}/intake`),
        { timeout: 1000 },
      )
      .then(
        () => true,
        () => false,
      );
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    expect(await another).toBe(false);
    expect(writes.saved).toHaveLength(1);
    await sheet.getByRole('button', { name: 'Not now' }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-health-closed]')).toHaveText(CLOSED_NOTE);
    await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(3);
  });
});
