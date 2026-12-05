import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSignedOut,
  test,
  useRtl,
  waitForFonts,
} from './support';

/**
 * The signed-out screens: sign-in, coach registration, forgot and reset password, email confirmation
 * and asking for its link again, invitation acceptance and TB Gym's own sign-up at `/train`, which
 * share `app-auth-frame`. Every API
 * answer is a test-only mock; the screens' own guards and form logic run unchanged. Pixel baselines for
 * sign-in and registration live in `existing-routes.e2e.ts`; `/train` has its own checks in
 * `train.e2e.ts`.
 */

/** TB Gym's own sign-up while it is open (notes plan N9a2). */
const TRAIN_STATUS = {
  status: 'Open',
  workspaceName: 'TB Gym coaching space',
  timeZoneId: 'Asia/Beirut',
  minimumAge: 19,
  opensAgainOn: null,
  formStamp: 'e2e-form-stamp',
  callerSignUp: null,
};

const INVITATION = {
  kind: 'Client',
  workspaceName: 'Atlas Performance',
  firstName: 'Rana',
  lastName: 'Haddad',
  email: 'rana@example.test',
  expiresAtUtc: '2026-10-02T09:00:00Z',
  status: 'Pending',
  requiresExistingAccountSignIn: false,
  requiresEmailConfirmation: false,
};

/** Signed out, plus the one extra answer a screen needs. */
async function signedOutWith(page: Page, method: string, path: string, status: number, body = {}) {
  await mockSignedOut(page);
  await page.route(`**${path}`, (route) =>
    route.request().method() === method ? json(route, status, body) : route.fallback(),
  );
}

/** The reset page reads its link before it asks a password (CX08b): this one checks out, so the form follows. */
async function resetLinkChecksOut(page: Page): Promise<void> {
  await page.route('**/api/auth/reset-password/check', (route) => route.fulfill({ status: 204 }));
}

async function ready(page: Page): Promise<void> {
  await expect(page.locator('h1')).toBeVisible();
  await waitForFonts(page);
  await page.evaluate(() => document.fonts.load('italic 400 14px "TB Home Serif"'));
}

async function expectAccessible(page: Page): Promise<void> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(result.violations).toEqual([]);
}

/** Each screen in the state a person lands on, and in the error state its form or link can reach. */
const SCREENS: {
  name: string;
  open: (page: Page) => Promise<void>;
  fail: (page: Page) => Promise<void>;
}[] = [
  {
    name: 'sign-in',
    open: async (page) => {
      await signedOutWith(page, 'POST', '/api/auth/login', 401, { title: 'Unauthorized' });
      await page.goto('/auth/sign-in');
    },
    fail: async (page) => {
      await page.getByLabel('Email').fill('coach@example.test');
      await page.getByLabel('Password', { exact: true }).fill('not-the-password');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('alert')).toContainText('Email or password is incorrect.');
      // A new sign-up has no password until its link is opened (CX07b): the way there, under every 401.
      await expect(page.locator('[data-just-signed-up]')).toHaveText(
        'Just signed up? Open the link we emailed you to choose your password.',
      );
      await expect(
        page.getByRole('alert').getByRole('link', { name: 'Send it again' }),
      ).toHaveAttribute('href', '/auth/confirmation-link');
    },
  },
  {
    name: 'coach registration',
    open: async (page) => {
      await signedOutWith(page, 'POST', '/api/auth/register/coach', 400, {
        message: 'Registration could not be completed.',
      });
      await page.goto('/auth/register');
    },
    fail: async (page) => {
      await page.getByRole('button', { name: 'Create coach account' }).click();
      await expect(page.getByRole('alert')).toContainText(
        "Your coaching space can't be created yet",
      );
    },
  },
  {
    name: 'forgot password',
    open: async (page) => {
      await signedOutWith(page, 'POST', '/api/auth/forgot-password', 500);
      await page.goto('/auth/forgot-password');
    },
    fail: async (page) => {
      await page.getByLabel('Email').fill('coach@example.test');
      await page.getByRole('button', { name: 'Send reset link' }).click();
      await expect(page.getByRole('alert')).toContainText('could not be sent');
    },
  },
  {
    name: 'reset password',
    open: async (page) => {
      // What the API answers for a link already used or replaced (AUTH-6).
      await signedOutWith(page, 'POST', '/api/auth/reset-password', 400, {
        code: 'invalid_or_expired_token',
        message: 'This reset link has expired or was already used. Ask for a new one.',
      });
      await resetLinkChecksOut(page);
      await page.goto(`/auth/reset-password?userId=${ACCOUNT_ID}&code=reset-code`);
      // The link is read first (CX08b): the form, not "Checking your link…", is the page to check.
      await expect(page.getByRole('button', { name: 'Update password' })).toBeVisible();
    },
    fail: async (page) => {
      // One box (CX07b): the reveal shows what was typed, so nothing asks for it twice.
      await page.getByLabel('New password', { exact: true }).fill('correct-horse-battery');
      await page.getByRole('button', { name: 'Update password' }).click();
      // The way on, in place of a form that could never succeed (AUTH-7).
      await expect(page.getByRole('alert')).toContainText('expired or was already used');
      await expect(page.getByRole('link', { name: 'Request a new reset link' })).toHaveAttribute(
        'href',
        '/auth/forgot-password',
      );
    },
  },
  {
    // T2b: the link is read, then the password chosen; a coach's link asks the same since T2c.
    name: 'confirm email',
    open: async (page) => {
      await mockSignedOut(page, {
        'POST /api/auth/confirm-email/check': (route) =>
          json(route, 200, {
            passwordNeeded: true,
            documents: [],
            email: 'nour@example.test',
            traineeSignUp: true,
          }),
        'POST /api/auth/confirm-email': (route) =>
          json(route, 400, {
            code: 'invalid_or_expired_token',
            message: 'This confirmation link has expired or was already used.',
          }),
      });
      await page.goto(`/auth/confirm-email?userId=${ACCOUNT_ID}&code=confirm-code`);
      await expect(page.getByRole('button', { name: 'Confirm and sign in' })).toBeVisible();
      await expect(page.getByLabel('Keep me signed in on this phone')).toBeChecked();
    },
    fail: async (page) => {
      await page.getByLabel('Password', { exact: true }).fill('cedar and sea at dawn');
      await page.getByRole('button', { name: 'Confirm and sign in' }).click();
      // A used link is a notice, not an error (CX07b): most who meet it have finished, and sign in next.
      await expect(page.locator('.auth-message--notice')).toHaveText(
        'This link was already used, or it’s more than a day old.',
      );
      await expect(page.getByRole('button', { name: 'Send a new link' })).toBeVisible();
    },
  },
  {
    // Trainee fix plan T1b: a new confirmation link, asked for by email.
    name: 'confirmation link',
    open: async (page) => {
      await signedOutWith(page, 'POST', '/api/auth/confirmation-link', 500);
      await page.goto('/auth/confirmation-link');
    },
    fail: async (page) => {
      await page.getByLabel('Email').fill('nour@example.test');
      await page.getByRole('button', { name: 'Send the link again' }).click();
      await expect(page.locator('[data-answer="failed"]')).toHaveText(
        'The link couldn’t be sent. Try again.',
      );
    },
  },
  {
    name: 'invitation',
    open: async (page) => {
      await signedOutWith(page, 'GET', '/api/invitations/public/invite-token', 200, INVITATION);
      await page.route('**/api/invitations/accept', (route) =>
        json(route, 409, { message: 'This invitation could not be accepted.' }),
      );
      await page.goto('/invite?token=invite-token');
    },
    fail: async (page) => {
      await page.getByLabel('Password', { exact: true }).fill('correct-horse-battery');
      await page.getByRole('button', { name: 'Create account and join' }).click();
      await expect(page.getByRole('alert')).toContainText('could not be accepted');
    },
  },
  {
    name: 'train',
    open: async (page) => {
      await signedOutWith(page, 'GET', '/api/auth/register/trainee', 200, TRAIN_STATUS);
      await page.goto('/train');
    },
    // The page has no form: its error state is a read that fails, here on a reload. A visitor keeps the
    // page as it was drawn (trainee fix plan CX06a); the pill opens the form, which reads again.
    fail: async (page) => {
      await page.route('**/api/auth/register/trainee', (route) =>
        json(route, 500, { title: 'Internal Server Error' }),
      );
      const failed = page.waitForResponse('**/api/auth/register/trainee');
      await page.reload();
      await failed;
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Your first week, in a minute.',
      );
      await expect(page.getByRole('link', { name: 'Start free' })).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.locator('head meta[name="robots"]')).toHaveCount(0);
    },
  },
  {
    name: 'trainee sign-up',
    open: async (page) => {
      await signedOutWith(page, 'GET', '/api/auth/register/trainee', 200, TRAIN_STATUS);
      await page.goto('/train/sign-up');
    },
    fail: async (page) => {
      await page.getByRole('button', { name: 'Email me the link' }).click();
      await expect(page.getByRole('alert')).toContainText("Your account can't be created yet");
    },
  },
];

// The error states log their failed request, which is the point of them. An unconfirmed email is
// refused with 403 (T1b's sign-in).
test.use({
  allowedConsoleErrors: {
    patterns: [/status of (400|401|403|409|500)/],
  },
});

for (const width of [390, 1440]) {
  for (const screen of SCREENS) {
    test(`${screen.name} at ${width}px is accessible before and after an error`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await screen.open(page);
      await ready(page);
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);

      await screen.fail(page);
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
    });
  }
}

test('a phone never downloads the photo panel', async ({ page }) => {
  const photos: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/images/')) photos.push(request.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedOut(page);
  await page.goto('/auth/sign-in');
  await ready(page);
  await page.waitForLoadState('networkidle');

  expect(photos).toEqual([]);
});

test('the desktop photo panel sits at the inline end and mirrors in right-to-left', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockSignedOut(page);
  await page.goto('/auth/sign-in');
  await ready(page);

  const form = page.locator('form');
  const panel = page.locator('.auth__panel');
  await expect(panel).toBeVisible();
  expect((await panel.boundingBox())!.x).toBeGreaterThan((await form.boundingBox())!.x);

  await useRtl(page);
  expect((await panel.boundingBox())!.x).toBeLessThan((await form.boundingBox())!.x);
  await expectNoHorizontalOverflow(page);
});

test('sign-in is keyboard operable with the design-system focus ring', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedOut(page);
  await page.goto('/auth/sign-in');
  await ready(page);

  const order = [
    page.getByRole('link', { name: 'TB Gym' }),
    page.getByLabel('Email'),
    page.getByLabel('Password', { exact: true }),
    page.getByRole('button', { name: 'Show password' }),
    page.getByLabel('Keep me signed in'),
    page.getByRole('link', { name: 'Forgot password?' }),
    page.getByRole('button', { name: 'Sign in' }),
    page.getByRole('link', { name: 'Create your coaching space' }),
    page.getByRole('link', { name: 'Send it again' }),
  ];
  await expect(page.locator('main h1')).toBeFocused();
  // Arrival starts at the page heading; the preceding brand is still reachable by Shift+Tab.
  await page.keyboard.press('Shift+Tab');
  for (const [index, target] of order.entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    await expect(target).toBeFocused();
    const ring = await target.evaluate((element) => {
      const style = getComputedStyle(element);
      return `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`;
    });
    expect(ring).toBe('solid 3px rgb(21, 61, 51)');
  }

  // The toggle reveals the password and says so; Enter on a field submits the form.
  await page.getByLabel('Password', { exact: true }).fill('secret-value');
  await page.getByRole('button', { name: 'Show password' }).press('Enter');
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text');
  await expect(page.getByRole('button', { name: 'Hide password' })).toBeVisible();
});

// Trainee fix plan T4: one door for coaches, clients and trainees, and, once the app has read that TB
// Gym's own sign-up is not closed, the way to it as the last note (D7). Closed, the default, adds none.
test('sign-in is TB Gym’s, and while its own sign-up is open its last note is No coach? Train with TB Gym', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSignedOut(page, {
    'GET /api/auth/register/trainee': (route) => json(route, 200, TRAIN_STATUS),
  });
  await page.goto('/auth/sign-in');
  await ready(page);

  await expect(page.locator('.auth-eyebrow')).toHaveText('TB Gym');
  await expect(page.locator('.auth-lead')).toHaveText('Sign in to TB Gym.');
  const notes = page.locator('.auth-notes > p');
  // A note's question and its link sit apart by the flex gap, not by a space in the markup.
  await expect(notes).toHaveText([
    /^Independent coach\?\s*Create your coaching space$/,
    'Clients join by invitation from their coach.',
    /^Waiting for a confirmation email\?\s*Send it again$/,
    /^No coach\?\s*Train with TB Gym$/,
  ]);
  const train = notes.last().getByRole('link', { name: 'Train with TB Gym' });
  await expect(train).toHaveAttribute('href', '/train');
  // Reached last by the keyboard, after Send it again.
  await page.getByRole('link', { name: 'Send it again' }).focus();
  await page.keyboard.press('Tab');
  await expect(train).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);

  await train.click();
  await expect(page).toHaveURL('/train');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your first week, in a minute.');
});

test('a refused sign-in names each field and moves focus to the summary', async ({ page }) => {
  await mockSignedOut(page);
  await page.goto('/auth/sign-in');
  await ready(page);

  await page.getByLabel('Email').press('Enter');

  const summary = page.getByRole('alert');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('Enter your email address.');
  await expect(summary).toContainText('Enter your password.');
  const email = page.getByLabel('Email');
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription('Enter your email address.');
});

test('every signed-out screen reflows at 200% text on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const screen of SCREENS) {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await screen.open(page);
    await ready(page);
    await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
    await expectNoHorizontalOverflow(page);
  }
});

/** The one answer to a confirmation link asked for again, whoever is named (T1a). */
const LINK_ASKED =
  'If that account is still waiting to be confirmed, a new link is on its way. It works for one day.';
/** The account a real confirmation link names. */
const ACCOUNT_ID = '00000000-0000-4000-8000-0000000000c9';

/** Signed out, recording each confirmation link asked for again, plus the answers a screen needs. */
async function signedOutAsking(
  page: Page,
  extra: Parameters<typeof mockSignedOut>[1] = {},
): Promise<unknown[]> {
  const asked: unknown[] = [];
  await mockSignedOut(page, {
    'POST /api/auth/confirmation-link': (route) => {
      asked.push(route.request().postDataJSON());
      return json(route, 202, {
        message: LINK_ASKED,
        developmentActionUrl: null,
        emailAvailable: true,
      });
    },
    ...extra,
  });
  return asked;
}

test.describe('a confirmation link asked for again (trainee fix plan T1b)', () => {
  test('a sign-in refused for an unconfirmed email offers Send the link again, for the email typed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const asked = await signedOutAsking(page, {
      // What the API answers the right password on an account whose email is not confirmed yet.
      'POST /api/auth/login': (route) =>
        json(route, 403, {
          code: 'email_not_confirmed',
          message: 'Confirm your email before signing in.',
        }),
    });
    await page.goto('/auth/sign-in');
    await ready(page);
    const resend = page.getByRole('button', { name: 'Send the link again' });
    await expect(resend).toHaveCount(0);

    await page.getByLabel('Email').fill('nour@example.test');
    await page.getByLabel('Password', { exact: true }).fill('Correct-Horse-2026!');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Confirm your email before signing in.');
    await expect(resend).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    await resend.click();
    const line = page.locator('app-confirmation-link-resend [role="status"]');
    await expect(line).toHaveText(LINK_ASKED);
    await expect(line).toBeFocused();
    await expect(resend).toBeDisabled();
    expect(asked).toEqual([{ email: 'nour@example.test', userId: null }]);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('sign-in-resend-390.png') });
  });

  test('a confirmation link that failed offers Send a new link for its own account, and one naming no account the page that asks by email', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The link is read first (T2b), and the read finds it spent.
    const asked = await signedOutAsking(page, {
      'POST /api/auth/confirm-email/check': (route) =>
        json(route, 400, {
          code: 'invalid_or_expired_token',
          message: 'This confirmation link has expired or was already used.',
        }),
    });
    await page.goto(`/auth/confirm-email?userId=${ACCOUNT_ID}&code=confirm-code`);
    await ready(page);
    // A used or old link is a notice in the page's own words, whatever the server's sentence (CX07b).
    await expect(page.locator('.auth-message--notice')).toHaveText(
      'This link was already used, or it’s more than a day old.',
    );
    await expect(page.locator('.auth-message--error')).toHaveCount(0);
    // Signing in comes first, filled: most who open an old link have already chosen their password.
    const choices = page.locator('[data-resend] .auth-choice');
    await expect(choices.nth(0).locator(':scope > p')).toHaveText('Already chose your password?');
    await expect(choices.nth(0).getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/auth/sign-in',
    );
    await expect(choices.nth(1).locator(':scope > p')).toHaveText('Never finished signing up?');
    // The code is a secret and still leaves the address; the account id was read before.
    await expect.poll(() => new URL(page.url()).searchParams.get('code')).toBeNull();
    const resend = page.getByRole('button', { name: 'Send a new link' });
    await expect(resend).toBeVisible();
    await expect(page.getByRole('link', { name: 'Send a new link' })).toHaveCount(0);
    await expectAccessible(page);

    await resend.click();
    const line = page.locator('app-confirmation-link-resend [role="status"]');
    await expect(line).toHaveText(LINK_ASKED);
    await expect(line).toBeFocused();
    await expect(resend).toBeDisabled();
    expect(asked).toEqual([{ email: null, userId: ACCOUNT_ID }]);
    await expect(page.getByRole('link', { name: 'Return to sign in' })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('confirm-email-resend-390.png') });

    // An id that is no account's cannot be read by the server (400 request_invalid), so the page asks it
    // nothing and offers the page that asks by email instead.
    const checks: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/auth/confirm-email/check')) checks.push(request.url());
    });
    await page.goto('/auth/confirm-email?userId=user-1&code=confirm-code');
    await ready(page);
    await expect(page.locator('.auth-message--notice')).toHaveText(
      'This link was already used, or it’s more than a day old.',
    );
    expect(checks).toEqual([]);
    await expect(page.getByRole('link', { name: 'Send a new link' })).toHaveAttribute(
      'href',
      '/auth/confirmation-link',
    );
    await expect(page.getByRole('button', { name: 'Send a new link' })).toHaveCount(0);
    expect(asked).toHaveLength(1);
  });

  test('sign-in’s Send it again opens a page that asks for a new link by the email typed and keeps the answer under the form', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const asked = await signedOutAsking(page);
    await page.goto('/auth/sign-in');
    await ready(page);
    // Sign-in's last note; its words and its link sit apart by the notes' gap, as the others do.
    const note = page.locator('.auth-alt').last();
    await expect(note.locator('span')).toHaveText('Waiting for a confirmation email?');
    const again = note.getByRole('link', { name: 'Send it again' });
    await expect(again).toHaveAttribute('href', '/auth/confirmation-link');
    await again.click();

    await expect(page).toHaveURL('/auth/confirmation-link');
    await expect(page).toHaveTitle('Send the confirmation link again | TB Gym');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Send the link again.');
    await page.getByLabel('Email').fill('nour@example.test');
    const send = page.getByRole('button', { name: 'Send the link again' });
    await send.click();

    const line = page.locator('[data-answer]');
    await expect(line).toHaveText(LINK_ASKED);
    await expect(line).toHaveAttribute('data-answer', 'sent');
    await expect(line).toBeFocused();
    await expect(send).toBeDisabled();
    expect(asked).toEqual([{ email: 'nour@example.test', userId: null }]);
    // The form stays, so a mistyped address can be corrected once the button has rested.
    await expect(page.getByLabel('Email')).toHaveValue('nour@example.test');
    await expect(page.getByRole('link', { name: 'Return to sign in' })).toHaveAttribute(
      'href',
      '/auth/sign-in',
    );
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('confirmation-link-sent-390.png') });
  });
});

/** The kit's sheet, once its entrance has settled (it fades in). */
async function openZoneSheet(page: Page) {
  await page.getByRole('button', { name: 'Change' }).click();
  const sheet = page.getByRole('dialog', { name: 'Time zone' });
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(600);
  return sheet;
}

/**
 * Trainee fix plan CX07b: each email step says its own answer, and a password chosen from a link or an
 * invitation has one box, which keeps a refused password with its words under it until it changes.
 */
test.describe('the email steps and one password box (CX07b)', () => {
  test.use({ allowedConsoleErrors: { patterns: [/status of (400|401|429)/] } });

  test('a locked sign-in or a failed connection says nothing about a new sign-up', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let answer = { status: 429, body: { code: 'account_locked', message: 'Locked for now.' } };
    await mockSignedOut(page, {
      'POST /api/auth/login': (route) => json(route, answer.status, answer.body),
    });
    await page.goto('/auth/sign-in');
    await ready(page);
    await page.getByLabel('Email').fill('nour@example.test');
    await page.getByLabel('Password', { exact: true }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).not.toBeEmpty();
    await expect(page.locator('[data-just-signed-up]')).toHaveCount(0);

    answer = { status: 401, body: { code: 'invalid_credentials', message: 'Unauthorized' } };
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('[data-just-signed-up]')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('sign-in-just-signed-up-390.png') });
  });

  test('password recovery names the address and both ways its link may go', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const asked: unknown[] = [];
    await mockSignedOut(page, {
      'POST /api/auth/forgot-password': (route) => {
        asked.push(route.request().postDataJSON());
        return json(route, 202, {
          message: 'If an account exists, password reset instructions will be sent.',
          developmentActionUrl: null,
          emailAvailable: true,
        });
      },
    });
    await page.goto('/auth/forgot-password');
    await ready(page);
    await page.getByLabel('Email').fill('nour@example.test');
    await page.getByRole('button', { name: 'Send reset link' }).click();

    // The page's own words, whatever the server's sentence: the same for every address.
    const said = page.locator('[data-recovery-answer]');
    await expect(said).toHaveText(
      'If there’s a TB Gym account for nour@example.test, a link is on its way: to choose a new password, or to finish signing up if you haven’t yet. It works for one day.',
    );
    await expect(said.locator('bdi')).toHaveText('nour@example.test');
    await expect(
      page.getByText('Not there after a minute? Look in Spam or Promotions.'),
    ).toBeVisible();
    await expect(page.getByText('If an account exists')).toHaveCount(0);
    expect(asked).toEqual([expect.objectContaining({ email: 'nour@example.test' })]);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('forgot-answer-390.png') });
  });

  test('the reset page reads its link before asking a password, and answers a spent one at once (CX08b)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockSignedOut(page);
    const resets: string[] = [];
    const checks: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path === '/api/auth/reset-password') resets.push(path);
      if (path === '/api/auth/reset-password/check') checks.push(path);
    });
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/auth/reset-password/check', async (route) => {
      await answered;
      await json(route, 400, {
        code: 'invalid_or_expired_token',
        message: 'This reset link has expired or was already used. Ask for a new one.',
      });
    });

    await page.goto(`/auth/reset-password?userId=${ACCOUNT_ID}&code=reset-code`);
    await ready(page);
    await expect(page.locator('.auth-muted[role="status"]')).toHaveText('Checking your link…');
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    answer();

    const notice = page.locator('[data-spent-link]');
    await expect(notice).toHaveText(
      'This reset link has expired or was already used. Ask for a new one.',
    );
    await expect(notice).toBeFocused();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Update password' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Request a new reset link' })).toHaveAttribute(
      'href',
      '/auth/forgot-password',
    );
    await expect(page.getByRole('link', { name: 'Return to sign in' })).toHaveAttribute(
      'href',
      '/auth/sign-in',
    );
    await expect.poll(() => new URL(page.url()).searchParams.get('code')).toBeNull();
    expect(checks).toHaveLength(1);
    expect(resets).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('reset-spent-early-390.png') });

    // An id that is no account's cannot be read by the server: the page asks nothing and answers it as spent.
    await page.goto('/auth/reset-password?userId=user-1&code=reset-code');
    await ready(page);
    await expect(notice).toHaveText(
      'This reset link has expired or was already used. Ask for a new one.',
    );
    expect(checks).toHaveLength(1);
    expect(resets).toEqual([]);
  });

  test('the reset page keeps a refused password in its one box until it changes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const words = 'Passwords must be at least 12 characters.';
    await signedOutWith(page, 'POST', '/api/auth/reset-password', 400, {
      title: 'One or more validation errors occurred.',
      status: 400,
      errors: { identity: [words] },
    });
    await resetLinkChecksOut(page);
    await page.goto(`/auth/reset-password?userId=${ACCOUNT_ID}&code=reset-code`);
    await ready(page);
    await expect(page.locator('input[type="password"]')).toHaveCount(1);
    await expect(page.getByLabel('Confirm new password')).toHaveCount(0);
    const password = page.getByLabel('New password', { exact: true });
    await password.fill('short but twelve');
    await page.getByRole('button', { name: 'Update password' }).click();

    await expect(page.locator('#reset-summary')).toContainText(words);
    await expect(password).toHaveValue('short but twelve');
    await expect(password).toHaveAccessibleDescription(words);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('reset-refused-390.png') });

    await password.pressSequentially(' more');
    await expect(password).not.toHaveAccessibleDescription(words);
  });

  test('an invitation’s new account keeps a refused password in its one box until it changes', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const words = 'Passwords must be at least 12 characters.';
    const sent: unknown[] = [];
    await mockSignedOut(page, {
      'GET /api/invitations/public/invite-token': (route) => json(route, 200, INVITATION),
      'POST /api/invitations/accept': (route) => {
        sent.push(route.request().postDataJSON());
        return json(route, 400, {
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: { identity: [words] },
        });
      },
    });
    await page.goto('/invite?token=invite-token');
    await ready(page);
    await expect(page.locator('input[type="password"]')).toHaveCount(1);
    await expect(page.getByLabel('Confirm password')).toHaveCount(0);
    const password = page.getByLabel('Password', { exact: true });
    await password.fill('short but twelve');
    await page.getByRole('button', { name: 'Create account and join' }).click();

    await expect(page.locator('#invitation-summary')).toContainText(words);
    await expect(page.locator('#invitation-summary')).toBeFocused();
    await expect(password).toHaveValue('short but twelve');
    await expect(password).toHaveAccessibleDescription(words);
    expect(sent).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath('invite-refused-390.png') });

    await password.pressSequentially(' more');
    await expect(password).not.toHaveAccessibleDescription(words);
  });
});

for (const width of [390, 1440]) {
  /**
   * Audit AUTH-5: registration asked for "Asia/Beirut" in a text box and refused "Beirut". It picks the
   * zone by city in Settings' sheet, light like the page whatever the device's scheme.
   */
  test(`registration finds its time zone by city in a light sheet at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await mockSignedOut(page);
    await page.goto('/auth/register');
    await ready(page);
    // It starts in this device's zone: UTC in the main project, Kiritimati in the far-zone one.
    await expect(page.locator('[data-zone] strong')).toHaveText(
      test.info().project.use.timezoneId === 'Pacific/Kiritimati' ? 'Kiritimati, Pacific' : 'UTC',
    );
    await expect(page.locator('select')).toHaveCount(0);

    const sheet = await openZoneSheet(page);
    await expect(page.locator('.cdk-overlay-pane:has([role="dialog"])')).toHaveAttribute(
      'data-mode',
      'light',
    );
    await expectAccessible(page);
    await page.screenshot({ path: test.info().outputPath(`register-zones-${width}.png`) });
    await sheet.getByLabel('Search by city').fill('beirut');
    await sheet.getByRole('button', { name: /^Beirut/ }).click();
    await expect(sheet).toBeHidden();
    await expect(page.locator('[data-zone] strong')).toHaveText('Beirut, Asia');

    await page.getByRole('radio', { name: 'Another' }).check();
    await page.getByLabel('Currency code').fill('eur');
    await expect(page.locator('[data-currency-line]')).toHaveText(
      'New plans are priced in Euro (EUR). You can change it later in Settings.',
    );
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({
      path: test.info().outputPath(`register-region-${width}.png`),
      fullPage: true,
    });
  });

  /**
   * T2c (D19): the coaches' form asks no password and no document, and the server answers every address
   * alike (an email with an account included), so the page has one answer, with Send the link again.
   */
  test(`registration answers every address alike and sends the link again at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    // The page's clock is ours, so the resend's two-minute rest passes at once (CX07b).
    await page.clock.install();
    const registered: unknown[] = [];
    const asked = await signedOutAsking(page, {
      'POST /api/auth/register/coach': (route) => {
        registered.push(route.request().postDataJSON());
        return json(route, 202, {
          email: 'karim@atlas.example',
          developmentConfirmationUrl: null,
          emailAvailable: true,
        });
      },
    });
    await page.goto('/auth/register');
    await ready(page);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await expect(page.getByText('You choose your password there.')).toBeVisible();
    await page.getByLabel('Your name').fill('Karim Haddad');
    await page.getByLabel('Coaching space name').fill('Atlas Performance');
    await page.getByLabel('Email').fill('karim@atlas.example');
    await page.getByRole('button', { name: 'Create coach account' }).click();

    const answer = page.locator('[data-registered]');
    await expect(answer.getByRole('heading', { name: 'Check your email' })).toBeFocused();
    await expect(answer.locator('> [role="status"]')).toContainText(
      'We sent a message to karim@atlas.example.',
    );
    await expect(answer.locator('> [role="status"]')).toContainText(
      'No email after a few minutes? You may already have an account: sign in, or send the link again.',
    );
    expect(registered).toHaveLength(1);
    expect(Object.keys(registered[0] as object)).not.toContain('password');
    expect(Object.keys(registered[0] as object)).not.toContain('legalDocumentIds');

    // The form's own link went just now, so the resend rests two minutes, with the time left on itself.
    const resend = answer.getByRole('button', { name: 'Send the link again' });
    await expect(resend).toBeDisabled();
    await expect(resend).toHaveText(/^Send the link again\s+in [12]:\d\d$/);
    await page.clock.fastForward(120_000);
    await expect(resend).toBeEnabled();
    await expect(resend).toHaveText('Send the link again');
    await resend.click();
    await expect(answer.locator('[data-answer="sent"]')).toHaveText(LINK_ASKED);
    expect(asked).toEqual([{ email: 'karim@atlas.example', userId: null }]);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({
      path: test.info().outputPath(`register-answer-${width}.png`),
      fullPage: true,
    });
  });

  /**
   * T2c (E18): somebody may have typed the invited email on a form first; its account waits for its
   * confirmation, so the invitation asks to confirm it, with Send the link again beside the sentence.
   */
  test(`an invitation whose email waits for its confirmation asks to confirm it first at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const asked = await signedOutAsking(page, {
      'GET /api/invitations/public/invite-token': (route) =>
        json(route, 200, { ...INVITATION, requiresEmailConfirmation: true }),
    });
    await page.goto('/invite?token=invite-token');
    await ready(page);
    const notice = page.locator('[data-confirm-first]');
    await expect(notice).toContainText(
      'rana@example.test has an account that isn’t confirmed yet. Open the confirmation link we sent to it and choose your password there, then come back to this invitation.',
    );
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
    await notice.getByRole('button', { name: 'Send the link again' }).click();
    await expect(notice.locator('[data-answer="sent"]')).toHaveText(LINK_ASKED);
    expect(asked).toEqual([{ email: 'rana@example.test', userId: null }]);
    await expect(notice.getByRole('button', { name: 'I’ve confirmed it' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.screenshot({
      path: test.info().outputPath(`invite-confirm-first-${width}.png`),
      fullPage: true,
    });
  });
}

/**
 * Trainee fix plan CX07a (the owner's D19): a new coach's address takes the server's rule for a new
 * address, a domain with a dot and at least two characters after the last one, so "coach@example",
 * which no link can reach, is refused on screen in the format’s words and nothing is sent; the same
 * address with ".com" goes.
 */
test('the coaches’ registration refuses an address with no dot after the @ on screen and sends nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const registered: Record<string, unknown>[] = [];
  await signedOutAsking(page, {
    'POST /api/auth/register/coach': (route) => {
      registered.push(route.request().postDataJSON() as Record<string, unknown>);
      return json(route, 202, {
        email: 'coach@example.com',
        developmentConfirmationUrl: null,
        emailAvailable: true,
      });
    },
  });
  await page.goto('/auth/register');
  await ready(page);
  await page.getByLabel('Your name').fill('Karim Haddad');
  await page.getByLabel('Coaching space name').fill('Atlas Performance');
  const email = page.getByLabel('Email');
  await email.fill('coach@example');
  await page.getByRole('button', { name: 'Create coach account' }).click();

  const words = 'Enter an email address in the format name@example.com.';
  const summary = page.getByRole('alert');
  await expect(summary).toBeFocused();
  await expect(summary.locator('span')).toHaveText([
    "Your coaching space can't be created yet:",
    words,
  ]);
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(email).toHaveAccessibleDescription(words);
  await expect(page.locator('[data-registered]')).toHaveCount(0);
  expect(registered).toEqual([]);
  await expectNoHorizontalOverflow(page);
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('register-dotless-email-390.png') });

  // The address finished, the words go as it changes, and the form is sent.
  await email.fill('coach@example.com');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Create coach account' }).click();
  await expect(
    page.locator('[data-registered]').getByRole('heading', { name: 'Check your email' }),
  ).toBeFocused();
  expect(registered).toEqual([expect.objectContaining({ email: 'coach@example.com' })]);
});

/**
 * Audit UIQ-9: the signed-out screens stay light like the homepage whatever the device's scheme (the
 * lead's call), so the browser's bar takes their cream too instead of going dark above a light page.
 */
test('under a dark scheme the signed-out screens keep their light page and a light browser bar', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await mockSignedOut(page, {
    'GET /api/auth/register/trainee': (route) => json(route, 200, TRAIN_STATUS),
  });
  const darkSchemeBar = page.locator('meta[name="theme-color"][media*="dark"]');
  for (const path of [
    '/auth/sign-in',
    '/auth/register',
    '/train',
    '/train/sign-up',
    '/auth/confirmation-link',
    '/auth/forgot-password',
  ]) {
    await page.goto(path);
    await ready(page);
    await expect(page.locator('main')).toHaveAttribute('data-mode', 'light');
    await expect(darkSchemeBar).toHaveAttribute('content', '#f5f3ea');
  }
  // Moving between them keeps it light.
  await page.getByRole('link', { name: 'Return to sign in' }).click();
  await expect(page.locator('h1')).toContainText('Welcome');
  await expect(darkSchemeBar).toHaveAttribute('content', '#f5f3ea');
});

/**
 * Trainee fix plan CX08b (Q8): a trainee's password page offers to stay signed in on this phone, ticked; a coach's
 * offers nothing. Sign-in says the lock is coming from the third wrong password.
 */
test.describe('staying signed in, and the lock said before it comes (CX08b)', () => {
  test.use({ allowedConsoleErrors: { patterns: [/status of (400|401|429)/] } });

  /** The password page for a link whose check answers `traineeSignUp`; what each confirmation sends. */
  async function passwordPage(page: Page, traineeSignUp: boolean): Promise<unknown[]> {
    const sent: unknown[] = [];
    await mockSignedOut(page, {
      'POST /api/auth/confirm-email/check': (route) =>
        json(route, 200, {
          passwordNeeded: true,
          documents: [],
          email: 'nour@example.test',
          traineeSignUp,
        }),
      'POST /api/auth/confirm-email': (route) => {
        sent.push(route.request().postDataJSON());
        return route.fulfill({ status: 204 });
      },
    });
    await page.goto(`/auth/confirm-email?userId=${ACCOUNT_ID}&code=confirm-code`);
    await ready(page);
    return sent;
  }

  for (const [width, big] of [
    [390, false],
    [360, true],
  ] as const) {
    test(`a trainee's password page keeps them signed in unless unticked, by keyboard, at ${width}px${big ? ' with 200% text' : ''}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const sent = await passwordPage(page, true);
      if (big) await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));

      const keep = page.getByLabel('Keep me signed in on this phone');
      await expect(keep).toBeChecked();
      await expect(keep).toHaveAccessibleDescription('Not your phone? Untick this.');
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
      await page.screenshot({
        path: test.info().outputPath(`confirm-keep-${width}${big ? '-200' : ''}.png`),
        fullPage: true,
      });

      // The box comes after the password and its eye, and Space unticks it.
      const password = page.getByLabel('Password', { exact: true });
      await password.fill('cedar and sea at dawn');
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Show password' })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(keep).toBeFocused();
      await page.keyboard.press('Space');
      await expect(keep).not.toBeChecked();
      await page.keyboard.press('Enter');

      await expect(page.getByText('Email confirmed')).toBeVisible();
      expect(sent).toEqual([
        {
          userId: ACCOUNT_ID,
          code: 'confirm-code',
          password: 'cedar and sea at dawn',
          legalDocumentIds: null,
          keepSignedIn: false,
        },
      ]);
    });
  }

  test("a coach's password page offers no box and keeps the sign-in to the browser session", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const sent = await passwordPage(page, false);

    await expect(page.getByLabel('Keep me signed in on this phone')).toHaveCount(0);
    await expect(page.getByText('Not your phone?')).toHaveCount(0);
    await page.getByLabel('Password', { exact: true }).fill('cedar and sea at dawn');
    await page.getByRole('button', { name: 'Confirm and sign in' }).click();

    await expect(page.getByText('Email confirmed')).toBeVisible();
    expect(sent).toEqual([expect.objectContaining({ keepSignedIn: false })]);
  });

  for (const [width, big] of [
    [390, false],
    [360, true],
  ] as const) {
    test(`sign-in says from the third wrong password that the fifth locks the account, at ${width}px${big ? ' with 200% text' : ''}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockSignedOut(page, {
        'POST /api/auth/login': (route) =>
          json(route, 401, { code: 'invalid_credentials', message: 'Unauthorized' }),
      });
      await page.goto('/auth/sign-in');
      await ready(page);
      if (big) await page.evaluate(() => (document.documentElement.style.fontSize = '32px'));
      await page.getByLabel('Email').fill('nour@example.test');
      await page.getByLabel('Password', { exact: true }).fill('not-the-password');
      const signIn = page.getByRole('button', { name: 'Sign in' });
      const warning = page.locator('[data-lock-ahead]');

      for (const refusal of [1, 2]) {
        await signIn.click();
        await expect(page.locator('[data-just-signed-up]')).toBeVisible();
        await expect(warning, `refusal ${refusal}`).toHaveCount(0);
        await expect(signIn).toBeEnabled();
      }
      await signIn.click();

      const lines = page.locator('#sign-in-summary > span');
      await expect(lines.nth(0)).toHaveText('Email or password is incorrect.');
      await expect(lines.nth(1)).toHaveText(
        'Five wrong passwords in a row lock the account for 15 minutes. Not sure? Reset your password.',
      );
      await expect(lines.nth(2)).toHaveText(
        'Just signed up? Open the link we emailed you to choose your password.',
      );
      await expect(warning.getByRole('link', { name: 'Reset your password' })).toHaveAttribute(
        'href',
        '/auth/forgot-password',
      );
      await expectNoHorizontalOverflow(page);
      await expectAccessible(page);
      await page.screenshot({
        path: test.info().outputPath(`sign-in-lock-ahead-${width}${big ? '-200' : ''}.png`),
        fullPage: true,
      });
    });
  }
});
