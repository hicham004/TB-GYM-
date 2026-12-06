import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { finishedProfile } from '../src/testing/intake-fixtures';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

const membership = {
  tenantId: '00000000-0000-4000-8000-000000000003',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const user = {
  ...SIGNED_IN_USER,
  id: '00000000-0000-4000-8000-0000000000bb',
  displayName: 'Maya Fakhoury',
};
const decisions = ['Training', 'Nutrition', 'CheckIns', 'Messaging', 'ResourceLibrary'].map(
  (feature) => ({ feature, isAllowed: true, reason: 'Granted' }),
);
/** TB Gym's own space, as the server marks it (T3). */
const house = {
  ...membership,
  tenantId: '00000000-0000-4000-8000-0000000000f1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  isHouse: true,
};

const question = (
  id: string,
  order: number,
  questionType: string,
  prompt: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  questionKey: id.padEnd(32, '0'),
  order,
  questionType,
  prompt,
  helpText: null,
  isRequired: true,
  scaleMinimum: null,
  scaleMaximum: null,
  scaleStep: null,
  options: [],
  ...extra,
});

// The Atlas demo's weekly check-in (DemoWorkspaceCast.CheckInForm).
const questions = [
  question('a1', 1, 'NumericScale', 'How was your energy this week?', {
    helpText: '1 is exhausted, 10 is unstoppable.',
    scaleMinimum: 1,
    scaleMaximum: 10,
    scaleStep: 1,
  }),
  question('b2', 2, 'SingleChoice', 'How closely did you follow your plan?', {
    options: [
      { id: 'all', order: 1, label: 'All of it' },
      { id: 'most', order: 2, label: 'Most of it' },
      { id: 'half', order: 3, label: 'About half' },
      { id: 'little', order: 4, label: 'Not much this week' },
    ],
  }),
  question('c3', 3, 'LongText', 'What was your biggest win this week?', { isRequired: false }),
];

const assignment = (id: string, dueDate: string) => ({
  id,
  formId: 'form',
  formTitle: 'Weekly check-in',
  formVersionId: 'version',
  formVersionNumber: 1,
  clientProfileId: 'maya',
  dueDate,
  assignedAtUtc: '2026-09-21T06:00:00Z',
  assignedByUserId: 'lea',
});

async function openCheckIns(page: Page, width: number, height: number) {
  let responseVersion = 0;
  let status: 'Draft' | 'Submitted' = 'Draft';
  let answers: unknown[] = [];
  const detail = () => ({
    assignment: assignment('due', '2026-09-27'),
    version: {
      id: 'version',
      formId: 'form',
      formTitle: 'Weekly check-in',
      formDescription: 'Takes two minutes. Be honest: it is how I adjust your plan.',
      versionNumber: 1,
      status: 'Published',
      derivedFromVersionId: null,
      publishedAtUtc: '2026-08-01T08:00:00Z',
      publishedByUserId: 'lea',
      questions,
      version: 1,
    },
    response:
      responseVersion === 0
        ? null
        : {
            id: 'response',
            assignmentId: 'due',
            clientProfileId: 'maya',
            status,
            submittedAtUtc: status === 'Submitted' ? '2026-09-27T17:00:00Z' : null,
            submittedDate: status === 'Submitted' ? '2026-09-27' : null,
            isLate: false,
            reviewedAtUtc: null,
            reviewedByUserId: null,
            answers,
            version: responseVersion,
          },
  });
  const sent = (id: string, dueDate: string, reviewed: boolean, isLate = false) => ({
    assignment: assignment(id, dueDate),
    response: {
      responseId: `r-${id}`,
      status: reviewed ? 'Reviewed' : 'Submitted',
      submittedDate: dueDate,
      submittedAtUtc: `${dueDate}T18:00:00Z`,
      reviewedAtUtc: reviewed ? `${dueDate}T20:00:00Z` : null,
      isLate,
    },
  });

  await page.setViewportSize({ width, height });
  await mockSession(page, {
    memberships: [membership],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) => json(route, 200, decisions),
      'GET /api/checkins/me/assignments': (route: Route) =>
        json(route, 200, {
          clientProfileId: 'maya',
          total: 4,
          items: [
            { assignment: assignment('due', '2026-09-27'), response: null },
            sent('w3', '2026-09-20', false),
            sent('w2', '2026-09-13', true, true),
            sent('w1', '2026-09-06', true),
          ],
        }),
      'GET /api/checkins/me/assignments/due/response': (route: Route) => json(route, 200, detail()),
      'PUT /api/checkins/me/assignments/due/response': (route: Route) => {
        const body = route.request().postDataJSON();
        answers = body.answers.map((answer: Record<string, unknown>) => {
          const source = questions.find((item) => item.id === answer['questionId'])!;
          return {
            questionId: source.id,
            questionKey: source.questionKey,
            questionType: source.questionType,
            textValue: answer['textValue'],
            numericValue: answer['numericValue'],
            choices: (answer['selectedOptionIds'] as string[]).map((id) => ({
              questionOptionId: id,
              label: (source.options as { id: string; label: string }[]).find(
                (option) => option.id === id,
              )!.label,
              order: 1,
            })),
          };
        });
        responseVersion++;
        return json(route, 200, detail());
      },
      'POST /api/checkins/me/assignments/due/response/submit': (route: Route) => {
        status = 'Submitted';
        return json(route, 200, detail());
      },
      'GET /api/progress/me/photos': (route: Route) =>
        json(route, 200, {
          clientProfileId: 'maya',
          from: '2026-07-06',
          toExclusive: '2026-09-28',
          photos: [],
        }),
      'GET /api/client-profile/me/coach': (route: Route) =>
        json(route, 200, { name: 'Lea Haddad' }),
    },
  });
  await page.goto('/checkins/me');
  await expect(page.getByRole('heading', { name: 'Check-ins', level: 1 })).toBeVisible();
  await expect(page.getByText('3 questions')).toBeVisible();
  await waitForFonts(page);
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

/** Every screen of the journey: axe, no sideways scroll, and a screenshot for the owner's review. */
async function check(page: Page, name: string, width: number) {
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: `test-results/r24c-checkin-${name}-${width}.png`, fullPage: true });
}

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`a check-in at ${width}px goes question by question to a sent confirmation`, async ({
    page,
  }) => {
    await openCheckIns(page, width, height);
    await check(page, 'home', width);
    await expect(page.getByText('Waiting for your coach')).toBeVisible();
    await expect(page.getByText('after the due date')).toBeVisible();

    await page.getByRole('link', { name: 'Start check-in' }).click();
    await expect(
      page.getByRole('heading', { name: 'How was your energy this week?' }),
    ).toBeFocused();
    await expect(page.getByText('Question 1 of 3')).toBeVisible();
    await page.getByRole('radio', { name: '8' }).check();
    await check(page, 'question', width);

    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('radio', { name: 'Most of it' }).check();
    await check(page, 'choice', width);
    await page.getByRole('button', { name: 'Next' }).click();

    await page
      .getByRole('textbox', { name: 'What was your biggest win this week?' })
      .fill('Deadlifts flew. The last set was an easy 8.');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: "Add this week's photos" })).toBeFocused();
    await check(page, 'photos', width);
    await page.getByRole('button', { name: 'Skip photos' }).click();

    await expect(page.getByRole('heading', { name: 'Check your answers' })).toBeFocused();
    await expect(page.getByText('8 out of 10')).toBeVisible();
    await check(page, 'review', width);
    await page.getByRole('button', { name: 'Send check-in' }).click();

    await expect(page.getByRole('heading', { name: 'Sent to Lea Haddad' })).toBeFocused();
    await check(page, 'sent', width);
  });
}

/**
 * The review's Back and Send stay pinned above the client's floating dock on a short phone (UI plan
 * R7.1b), and the page's tone, never the card's white, runs under them to the window's foot.
 */
test('on a short phone the review’s actions end above the dock, with the page’s tone under them', async ({
  page,
}) => {
  await openCheckIns(page, 390, 600);
  await page.getByRole('link', { name: 'Start check-in' }).click();
  await page.getByRole('radio', { name: '8' }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('radio', { name: 'Most of it' }).check();
  await page.getByRole('button', { name: 'Next' }).click();
  await page
    .getByRole('textbox', { name: 'What was your biggest win this week?' })
    .fill('Deadlifts flew. The last set was an easy 8.');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Skip photos' }).click();
  await expect(page.getByRole('heading', { name: 'Check your answers' })).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));

  const actions = page.locator('.step-actions.pinned');
  const box = await actions.boundingBox();
  const dock = await page.locator('app-client-tabs nav.client-tabs').boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(dock!.y + 0.5);
  // And at or above the plate's top, which stands above the dock while it is round (UI plan R7.2b).
  const plate = await page.locator('app-client-tabs a.plate').boundingBox();
  expect(plate!.y).toBeLessThan(dock!.y - 20);
  expect(box!.y + box!.height).toBeLessThanOrEqual(plate!.y + 0.5);
  const under = await actions.evaluate((element) => {
    const after = getComputedStyle(element, '::after');
    return {
      height: after.height,
      background: after.backgroundColor,
      // The page's own tone, as the stylesheet resolves it here.
      page: (() => {
        const probe = document.createElement('div');
        probe.style.background = 'var(--tb-bg)';
        element.append(probe);
        const tone = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return tone;
      })(),
    };
  });
  expect(parseFloat(under.height)).toBeGreaterThanOrEqual(dock!.height);
  expect(under.background).toBe(under.page);
});

test('a question works from the keyboard and reflows at 200% text', async ({ page }) => {
  await openCheckIns(page, 390, 844);
  await page.getByRole('link', { name: 'Start check-in' }).click();
  await expect(page.getByRole('heading', { name: 'How was your energy this week?' })).toBeFocused();

  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: '1', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: '3', exact: true })).toBeChecked();

  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Question 2 of 3')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('an unanswered required question says why instead of moving on', async ({ page }) => {
  await openCheckIns(page, 390, 844);
  await page.getByRole('link', { name: 'Start check-in' }).click();
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(page.getByText('This question has to be answered.')).toBeVisible();
  await expect(page.getByRole('radiogroup')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText('Question 1 of 3')).toBeVisible();
});

/**
 * A trainee of TB Gym's own space on Free (the trainee fix plan's CX03b): training alone, so no check-ins. The dock
 * leaves Check-ins out, so the address is typed. Any read the page makes beyond these answers 404 and fails the test.
 */
async function openAsFreeTrainee(page: Page, path: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSession(page, {
    memberships: [house],
    user,
    extra: {
      'GET /api/client-access/me': (route: Route) =>
        json(
          route,
          200,
          decisions.map((decision) =>
            decision.feature === 'Training'
              ? decision
              : { ...decision, isAllowed: false, reason: 'NoEntitlement' },
          ),
        ),
      'GET /api/client-profile/me': (route: Route) =>
        json(route, 200, finishedProfile({ selfDirected: true })),
    },
  });
  await page.goto(path);
  await waitForFonts(page);
}

const MAX_LINE =
  'With Max, TB Gym coaches you: a meal plan, check-ins and messages beside your training. On Free and Pro you train on your own.';

test('a Free trainee of the house opening Check-ins reads what Max holds, with no coach’s line', async ({
  page,
}) => {
  await openAsFreeTrainee(page, '/checkins/me');

  await expect(page.getByRole('heading', { name: 'Check-ins', level: 1 })).toBeVisible();
  const card = page.locator('app-max-feature-card');
  await expect(
    card.getByRole('heading', { name: 'Check-ins come with Max', level: 2 }),
  ).toBeVisible();
  await expect(card).toContainText(MAX_LINE);
  await expect(card.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/');
  // Open Food is Meals' card's alone (CX17b1).
  await expect(card.getByRole('link')).toHaveCount(1);
  await expect(page.getByText("Your coach's questions, one at a time.")).toHaveCount(0);
  await expect(page.getByText('Check-ins are closed')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await axe(page);
  await page.screenshot({ path: 'test-results/cx03b-checkins-trainee-390.png', fullPage: true });
});

test('a Free trainee of the house opening a check-in reads that check-ins come with Max', async ({
  page,
}) => {
  await openAsFreeTrainee(page, '/checkins/me/due');

  await expect(
    page.getByRole('heading', { name: 'Check-ins come with Max', level: 1 }),
  ).toBeFocused();
  const card = page.locator('app-checkin-flow .state-card');
  await expect(card).toContainText(MAX_LINE);
  await expect(card.getByRole('link', { name: 'Back to Today' })).toHaveAttribute('href', '/');
  await expect(page.getByText('Check-ins are closed')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await axe(page);
});
