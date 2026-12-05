import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  mockSignedOut,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';
import { personFacing } from './axe-target-size';
import { chooseOption } from './kit-controls';

/**
 * The legal documents (audit INV-3, CLI-010) in a real browser: the platform admin's page and its Publish
 * a version sheet, a version as anyone reads it, and the Legal documents block of registration, of the
 * confirm page a trainee's emailed link opens (T2b), and of an invitation. Every answer is a test-only mock, and every document text a
 * placeholder, not legal wording.
 */
const ADMIN = { ...SIGNED_IN_USER, displayName: 'Hicham Haddad', roles: ['PlatformAdmin'] };
const NOW = '2026-10-22T09:00:00Z';

function adminVersion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'terms-2',
    kind: 'TermsOfService',
    version: '2026-11',
    culture: 'en',
    context: 'Platform',
    acceptanceStatement: 'Placeholder sentence for this test, not legal wording.',
    contentUri: '/legal/terms-2',
    contentSha256: 'ab'.repeat(32),
    characterCount: 120,
    publishedAtUtc: '2026-10-01T09:00:00Z',
    retiredAtUtc: null,
    acceptanceCount: 3,
    ...overrides,
  };
}

function toAccept(id: string, kind: string, context = 'Platform') {
  return {
    id,
    kind,
    version: '2026-11',
    culture: 'en',
    context,
    acceptanceStatement: `Placeholder sentence for the ${kind}, not legal wording.`,
    contentUri: `/legal/${id}`,
    publishedAtUtc: '2026-10-01T09:00:00Z',
  };
}

/**
 * TB Gym's own sign-up (notes plan N9a2), open, and its form answered as a new account's; `sent` collects
 * the bodies.
 */
function traineeSignUp(sent: unknown[]): Record<string, (route: Route) => Promise<void>> {
  return {
    'GET /api/auth/register/trainee': (route) =>
      json(route, 200, {
        status: 'Open',
        workspaceName: 'TB Gym coaching space',
        timeZoneId: 'Asia/Beirut',
        minimumAge: 19,
        opensAgainOn: null,
        formStamp: 'e2e-form-stamp',
        callerSignUp: null,
      }),
    'POST /api/auth/register/trainee': (route) => {
      sent.push(route.request().postDataJSON());
      return json(route, 202, {
        email: 'trainee@example.test',
        developmentConfirmationUrl: null,
        emailAvailable: true,
        joined: false,
      });
    },
  };
}

/** The trainee form as a visitor fills it: no password and no box there since T2b. */
async function fillTraineeForm(page: Page): Promise<void> {
  await page.getByLabel('First name').fill('Legal');
  await page.getByLabel('Last name').fill('Trainee');
  await page.getByLabel('Email').fill('trainee@example.test');
  await page.getByLabel('Day', { exact: true }).fill('27');
  await page.getByLabel('Month', { exact: true }).fill('3');
  await page.getByLabel('Year', { exact: true }).fill('1995');
}

const TEXT = [
  'PLACEHOLDER. Written for a test of the reading page; not legal wording.',
  'Section 1. You may not:\n- share your account, except:\n    - with the coach you invited',
  'Section 2. The last paragraph.',
].join('\n\n');

async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  // A control under the phone's dock is judged where a person reaches it (UI plan R9.3a, R9.3b).
  expect(
    (await personFacing(page, result.violations)).map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

for (const width of [1440, 390]) {
  test.describe(`legal documents at ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(new Date(NOW));
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    });

    test('the platform admin publishes a version after one more question', async ({ page }) => {
      let versions = [
        adminVersion(),
        adminVersion({
          id: 'terms-1',
          version: '2026-10',
          publishedAtUtc: '2026-09-01T09:00:00Z',
          retiredAtUtc: '2026-10-01T09:00:00Z',
          acceptanceCount: 1,
        }),
      ];
      const published: unknown[] = [];
      await mockSession(page, {
        user: ADMIN,
        extra: {
          'GET /api/platform-admin/legal-documents': (route) => json(route, 200, versions),
          'POST /api/platform-admin/legal-documents': (route) => {
            const body = route.request().postDataJSON() as { version: string };
            published.push(body);
            const made = adminVersion({ id: 'terms-3', version: body.version, acceptanceCount: 0 });
            versions = [made, ...versions.map((item) => ({ ...item, retiredAtUtc: NOW }))];
            return json(route, 200, made);
          },
        },
      });
      await page.goto('/admin/legal');
      await expect(page.getByRole('heading', { level: 1, name: 'Legal documents' })).toBeVisible();
      await expect(page.locator('[data-version="terms-2"] .quiet')).toHaveText(
        'Once per person · In force since Thu 1 Oct · Accepted 3 times',
      );
      // The consumer terms come last (notes plan N9a1): asked only where someone signs up to train with
      // TB Gym itself, and published by nobody until the lawyer's text exists.
      const consumer = page.locator('[data-legal-kind="ConsumerTerms"]');
      await expect(consumer.getByRole('heading', { level: 2 })).toHaveText('Consumer terms');
      await expect(consumer.locator('.panel-head .quiet')).toHaveText(
        'Asked of people who sign up to train with TB Gym, with no invitation.',
      );
      await expect(consumer.locator('[data-unpublished]')).toBeVisible();
      // The body-data consent last of all (CX43b): asked at a trainee's first weigh-in, measurement or photo.
      const bodyData = page.locator('[data-legal-kind="BodyDataConsent"]');
      await expect(bodyData.getByRole('heading', { level: 2 })).toHaveText('Body data consent');
      await expect(bodyData.locator('.panel-head .quiet')).toHaveText(
        'Asked of people who train with TB Gym, at their first weigh-in, measurement or photo. Until a version is published, those are kept with no question.',
      );
      await expect(bodyData.locator('[data-unpublished]')).toBeVisible();
      await expect(page.locator('[data-legal-kind]')).toHaveCount(5);
      await waitForFonts(page);
      await axe(page);
      await expectNoHorizontalOverflow(page);
      await page.screenshot({
        path: test.info().outputPath(`legal-admin-${width}.png`),
        fullPage: true,
      });

      await page
        .locator('[data-version="terms-2"]')
        .getByRole('button', { name: /^Publish a new version/ })
        .click();
      const sheet = page
        .getByRole('dialog')
        .filter({ hasText: 'Publish a legal document version' });
      await expect(sheet.locator('[data-replaces]')).toContainText('This replaces version 2026-11');
      await sheet.getByLabel('Version name').fill('2026-12');
      await sheet.getByLabel('The document’s text').fill(TEXT);
      await sheet
        .getByLabel('The sentence people tick')
        .fill('Placeholder sentence, not legal wording.');
      await sheet.getByLabel('A qualified reviewer approved this exact text and sentence.').check();
      await sheet.getByRole('button', { name: 'Publish this version' }).click();
      const question = sheet.locator('[data-confirm]');
      await expect(question).toBeFocused();
      await expect(question).toContainText('Publish the Terms of Service version 2026-12');
      expect(published).toEqual([]);
      await axe(page);
      await page.screenshot({ path: test.info().outputPath(`legal-sheet-confirm-${width}.png`) });

      await sheet.getByRole('button', { name: 'Publish now' }).click();
      await expect(
        page.getByText('Terms of Service version 2026-12 is published.', { exact: false }),
      ).toBeVisible();
      expect(published).toEqual([
        expect.objectContaining({ version: '2026-12', replacesVersionId: 'terms-2' }),
      ]);
      await expect(page.locator('[data-version="terms-3"]')).toBeVisible();
    });

    test('the platform admin publishes the body-data consent, once per person (CX43b)', async ({
      page,
    }) => {
      let versions = [adminVersion()];
      const published: unknown[] = [];
      await mockSession(page, {
        user: ADMIN,
        extra: {
          'GET /api/platform-admin/legal-documents': (route) => json(route, 200, versions),
          'POST /api/platform-admin/legal-documents': (route) => {
            const body = route.request().postDataJSON() as { version: string };
            published.push(body);
            const made = adminVersion({
              id: 'body-data-1',
              kind: 'BodyDataConsent',
              version: body.version,
              acceptanceCount: 0,
            });
            versions = [made, ...versions];
            return json(route, 200, made);
          },
        },
      });
      await page.goto('/admin/legal');
      await page.locator('[data-publish]').click();
      const sheet = page
        .getByRole('dialog')
        .filter({ hasText: 'Publish a legal document version' });
      await chooseOption(sheet, 'Document', 'Body data consent');
      await expect(sheet.getByLabel('Once per person')).toBeChecked();
      await expect(sheet.locator('[data-audience]')).toHaveText(
        'Asked of people who train with TB Gym, at their first weigh-in, measurement or photo. Until a version is published, those are kept with no question.',
      );
      await expect(sheet.locator('[data-replaces]')).toHaveText(
        'Nothing of this kind is in force yet. From now on, people who train with TB Gym are asked to accept this version at their next weigh-in, measurement or photo.',
      );
      await sheet.getByLabel('Version name').fill('2026-12');
      await sheet.getByLabel('The document’s text').fill(TEXT);
      await sheet
        .getByLabel('The sentence people tick')
        .fill('Placeholder sentence, not legal wording.');
      await sheet.getByLabel('A qualified reviewer approved this exact text and sentence.').check();
      await sheet.getByRole('button', { name: 'Publish this version' }).click();
      await expect(sheet.locator('[data-confirm]')).toContainText(
        'Publish the Body data consent version 2026-12',
      );
      await sheet.getByRole('button', { name: 'Publish now' }).click();

      await expect(
        page.getByText('Body data consent version 2026-12 is published.', { exact: false }),
      ).toBeVisible();
      expect(published).toEqual([
        expect.objectContaining({
          kind: 'BodyDataConsent',
          context: 'Platform',
          version: '2026-12',
          replacesVersionId: null,
        }),
      ]);
      const bodyData = page.locator('[data-legal-kind="BodyDataConsent"]');
      await expect(bodyData.locator('[data-version="body-data-1"]')).toBeVisible();
      await expect(bodyData.locator('[data-unpublished]')).toHaveCount(0);
    });

    test('anyone reads a version as it was published, indents kept', async ({ page }) => {
      await mockSignedOut(page, {
        'GET /api/legal/documents/terms-2': (route) =>
          json(route, 200, {
            id: 'terms-2',
            kind: 'TermsOfService',
            version: '2026-11',
            culture: 'en',
            context: 'Platform',
            content: TEXT,
            acceptanceStatement: 'Placeholder sentence, not legal wording.',
            contentSha256: 'ab'.repeat(32),
            publishedAtUtc: '2026-10-01T09:00:00Z',
            retiredAtUtc: null,
          }),
      });
      await page.goto('/legal/terms-2');
      await expect(page.getByRole('heading', { level: 1, name: 'Terms of Service' })).toBeVisible();
      await expect(page).toHaveTitle('Terms of Service | TB Gym');
      const paragraphs = page.locator('[data-legal-text] p');
      await expect(paragraphs).toHaveCount(3);
      // The indent of the exception's line is drawn as it was published.
      expect(await paragraphs.nth(1).evaluate((p) => getComputedStyle(p).whiteSpace)).toBe(
        'pre-wrap',
      );
      await waitForFonts(page);
      await axe(page);
      await expectNoHorizontalOverflow(page);
      await page.screenshot({
        path: test.info().outputPath(`legal-read-${width}.png`),
        fullPage: true,
      });

      // The skip link moves focus to the document and stays on the page (the route focuses the heading
      // on arrival, so the link is reached directly).
      await page.locator('.skip-link').focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/legal\/terms-2$/);
      await expect(page.locator('#legal-content')).toBeFocused();
    });

    // A new owner accepts the documents on the confirm page too, once the mailbox is proven (T2c, L1): the
    // coaches' form asks for no box, even with documents in force, and sends none.
    test('registration asks a new owner for no box, and the confirm page asks for the documents in force', async ({
      page,
    }) => {
      const audiences: (string | null)[] = [];
      const registered: unknown[] = [];
      const sent: unknown[] = [];
      await mockSignedOut(page, {
        'GET /api/legal/documents/to-accept': (route) => {
          audiences.push(new URL(route.request().url()).searchParams.get('audience'));
          return json(route, 200, [toAccept('terms-2', 'TermsOfService')]);
        },
        'POST /api/auth/register/coach': (route) => {
          registered.push(route.request().postDataJSON());
          return json(route, 202, {
            email: 'owner@example.test',
            developmentConfirmationUrl: null,
            emailAvailable: true,
          });
        },
        'POST /api/auth/confirm-email/check': (route) =>
          json(route, 200, {
            passwordNeeded: true,
            documents: [
              toAccept('terms-2', 'TermsOfService'),
              toAccept('privacy-2', 'PrivacyPolicy', 'Workspace'),
            ],
            email: 'owner@example.test',
          }),
        'POST /api/auth/confirm-email': (route) => {
          sent.push(route.request().postDataJSON());
          return route.fulfill({ status: 204 });
        },
      });
      await page.goto('/auth/register');
      await page.getByLabel('Your name').fill('Legal Owner');
      await page.getByLabel('Coaching space name').fill('Legal Gym');
      await page.getByLabel('Email').fill('owner@example.test');
      await expect(page.locator('fieldset[data-legal]')).toHaveCount(0);
      await page.getByRole('button', { name: 'Create coach account' }).click();
      await expect(page.getByText('Check your email')).toBeVisible();
      expect(audiences).toEqual([]);
      expect(registered).toHaveLength(1);
      expect(Object.keys(registered[0] as object)).not.toContain('legalDocumentIds');

      await page.goto(
        '/auth/confirm-email?userId=6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f&code=confirm-code',
      );
      const block = page.locator('fieldset[data-legal]');
      await expect(block.locator('[data-legal-document]')).toHaveCount(2);
      await page.getByLabel('Password', { exact: true }).fill('cedar and sea at dawn');
      await page.getByRole('button', { name: 'Confirm and sign in' }).click();
      const summary = page.locator('#confirm-email-summary');
      await expect(summary).toContainText('Tick the box for the Terms of Service.');
      await expect(summary).toContainText('Tick the box for the Privacy Policy.');
      expect(sent).toEqual([]);
      await waitForFonts(page);
      await axe(page);
      await expectNoHorizontalOverflow(page);
      await block.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`legal-owner-${width}.png`) });

      for (const box of await block.locator('input[type="checkbox"]').all()) await box.check();
      await page.getByRole('button', { name: 'Confirm and sign in' }).click();
      await expect(page.getByText('Email confirmed')).toBeVisible();
      expect(sent).toEqual([
        {
          userId: '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f',
          code: 'confirm-code',
          password: 'cedar and sea at dawn',
          legalDocumentIds: ['terms-2', 'privacy-2'],
          // A coach's registration offers no box and keeps the sign-in to the browser session (CX08b).
          keepSignedIn: false,
        },
      ]);
    });

    // A trainee accepts the documents on the confirm page, once the mailbox is proven (T2b, L1): the
    // documents come with the link's check, which names the ones in force for that person.
    test('the confirm page asks a trainee for the documents in force and sends the ticked ones', async ({
      page,
    }) => {
      const checks: unknown[] = [];
      const sent: unknown[] = [];
      await mockSignedOut(page, {
        'POST /api/auth/confirm-email/check': (route) => {
          checks.push(route.request().postDataJSON());
          return json(route, 200, {
            passwordNeeded: true,
            documents: [
              toAccept('terms-2', 'TermsOfService'),
              toAccept('privacy-2', 'PrivacyPolicy'),
              toAccept('consumer-1', 'ConsumerTerms'),
            ],
            email: 'nour@example.test',
            traineeSignUp: true,
          });
        },
        'POST /api/auth/confirm-email': (route) => {
          sent.push(route.request().postDataJSON());
          return route.fulfill({ status: 204 });
        },
      });
      await page.goto(
        '/auth/confirm-email?userId=6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f&code=confirm-code',
      );
      const block = page.locator('fieldset[data-legal]');
      await expect(block.locator('[data-legal-document]')).toHaveCount(3);
      expect(
        await block
          .locator('[data-legal-document]')
          .evaluateAll((items) => items.map((item) => item.getAttribute('data-legal-document'))),
      ).toEqual(['TermsOfService', 'PrivacyPolicy', 'ConsumerTerms']);
      expect(checks).toEqual([
        { userId: '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f', code: 'confirm-code' },
      ]);
      await expect(
        block.getByRole('link', { name: /^Read the Consumer terms \(version 2026-11\)/ }),
      ).toHaveAttribute('href', '/legal/consumer-1');
      await page.getByLabel('Password', { exact: true }).fill('cedar and sea at dawn');
      await page.getByRole('button', { name: 'Confirm and sign in' }).click();

      const summary = page.locator('#confirm-email-summary');
      await expect(summary).toContainText('Tick the box for the Terms of Service.');
      await expect(summary).toContainText('Tick the box for the Privacy Policy.');
      await expect(summary).toContainText('Tick the box for the Consumer terms.');
      await expect(summary).toBeFocused();
      await expect(
        page.getByLabel('Placeholder sentence for the ConsumerTerms, not legal wording.'),
      ).toHaveAttribute('aria-invalid', 'true');
      expect(sent).toEqual([]);
      await waitForFonts(page);
      await axe(page);
      await expectNoHorizontalOverflow(page);
      await block.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`legal-trainee-${width}.png`) });

      for (const box of await block.locator('input[type="checkbox"]').all()) await box.check();
      await page.getByRole('button', { name: 'Confirm and sign in' }).click();
      // Signed out here (the mock gives no session), so the page goes on to sign in.
      await expect(page.getByText('Email confirmed')).toBeVisible();
      expect(sent).toEqual([
        {
          userId: '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f',
          code: 'confirm-code',
          password: 'cedar and sea at dawn',
          legalDocumentIds: ['terms-2', 'privacy-2', 'consumer-1'],
          keepSignedIn: true,
        },
      ]);
    });

    test('the trainee sign-up asks a visitor for no box, even with documents in force, and sends none', async ({
      page,
    }) => {
      const audiences: (string | null)[] = [];
      const sent: unknown[] = [];
      await mockSignedOut(page, {
        ...traineeSignUp(sent),
        'GET /api/legal/documents/to-accept': (route) => {
          audiences.push(new URL(route.request().url()).searchParams.get('audience'));
          return json(route, 200, [toAccept('consumer-1', 'ConsumerTerms')]);
        },
      });
      await page.goto('/train/sign-up');
      await expect(page.getByLabel('First name')).toBeVisible();
      // The documents wait for the confirm page (T2b): none is read or asked here.
      await expect(page.locator('fieldset[data-legal]')).toHaveCount(0);
      expect(audiences).toEqual([]);
      await fillTraineeForm(page);
      await page.getByRole('button', { name: 'Email me the link' }).click();

      await expect(page.getByText('Check your email')).toBeVisible();
      expect(sent).toEqual([expect.objectContaining({ legalDocumentIds: null })]);
    });

    test.describe('an invitation', () => {
      test.use({
        allowedConsoleErrors: { patterns: [/status of 409 .*\/api\/invitations\/accept/] },
      });

      test('asks a client for the health consent too, and reads them again when they changed', async ({
        page,
      }) => {
        let reads = 0;
        const sent: unknown[] = [];
        await mockSignedOut(page, {
          'GET /api/invitations/public/invite-token': (route) =>
            json(route, 200, {
              workspaceName: 'Atlas Performance',
              firstName: 'Rana',
              lastName: 'Haddad',
              email: 'rana@example.test',
              expiresAtUtc: '2026-10-29T09:00:00Z',
              status: 'Pending',
              requiresExistingAccountSignIn: false,
              requiresEmailConfirmation: false,
              timeZoneId: 'Asia/Beirut',
              kind: 'Client',
            }),
          'GET /api/legal/documents/to-accept': (route) => {
            const terms = reads++ === 0 ? 'terms-2' : 'terms-3';
            return json(route, 200, [
              toAccept(terms, 'TermsOfService'),
              toAccept('privacy-2', 'PrivacyPolicy'),
              toAccept('health-2', 'HealthIntakeConsent', 'Workspace'),
            ]);
          },
          'POST /api/invitations/accept': (route) => {
            sent.push(route.request().postDataJSON());
            return json(route, 409, {
              code: 'legal_acceptance_required',
              message: 'Read and accept the documents shown before you continue.',
            });
          },
        });
        await page.goto('/invite?token=invite-token');
        const block = page.locator('fieldset[data-legal]');
        await expect(block.locator('[data-legal-document]')).toHaveCount(3);
        await page.getByLabel('Password', { exact: true }).fill('Legal-Pass-2026!x');
        for (const box of await block.locator('input[type="checkbox"]').all()) await box.check();
        await page.getByRole('button', { name: 'Create account and join' }).click();

        const summary = page.locator('#invitation-summary');
        await expect(summary).toHaveText(
          'The documents to accept changed while this page was open. Read them again below and tick each box.',
        );
        await expect(summary).toBeFocused();
        expect(sent).toEqual([
          expect.objectContaining({ legalDocumentIds: ['terms-2', 'privacy-2', 'health-2'] }),
        ]);
        // The replaced version comes unticked, the rest stay ticked, and the passwords stay typed.
        await expect(page.locator('#legal-terms-3')).not.toBeChecked();
        await expect(page.locator('#legal-health-2')).toBeChecked();
        await expect(page.getByLabel('Password', { exact: true })).toHaveValue('Legal-Pass-2026!x');
        await waitForFonts(page);
        await axe(page);
        await expectNoHorizontalOverflow(page);
        await block.scrollIntoViewIfNeeded();
        await page.screenshot({ path: test.info().outputPath(`legal-invite-${width}.png`) });
      });
    });
  });
}
