import { acceptLegalDocuments, expect, requireLive, test, uniqueEmail } from './support';

/**
 * Coach registration end to end against the real API: the time zone is found by city and the
 * currency chosen as Settings › Name and region chooses them (AUTH-5); the form asks no password
 * and no document and answers in one screen (T2c), so signing in before the address is confirmed
 * is a wrong password whatever is typed (BEB-4); the development confirmation link asks for the
 * password and the documents, confirms, leaves the address bar and signs the coach in on an empty
 * Today that invites the first client; and the space keeps the zone and currency picked. A rerun
 * registers a new address every time.
 */
requireLive();

test('a coach registers in a zone and currency they pick, confirms, signs in and sees the empty Today', async ({
  page,
}) => {
  const email = uniqueEmail('coach');
  const password = 'Live-Coach-2026!';

  await page.goto('/auth/register');
  await page.getByLabel('Your name').fill('Live Coach');
  await page.getByLabel('Coaching space name').fill('Live Coaching');
  await page.getByLabel('Email').fill(email);
  // Nothing that lets a person in is asked before the mailbox is proven (T2c).
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  // The zone starts as this browser's and is found by city in a sheet (audit AUTH-5).
  await expect(page.locator('[data-zone] strong')).toHaveText('Beirut, Asia');
  await page.getByRole('button', { name: 'Change' }).click();
  const zones = page.getByRole('dialog', { name: 'Time zone' });
  await zones.getByLabel('Search by city').fill('dubai');
  await zones.getByRole('button', { name: /^Dubai/ }).click();
  await expect(zones).toBeHidden();
  await expect(page.locator('[data-zone] strong')).toHaveText('Dubai, Asia');
  // The currency in one tap, or by its code under Another.
  await page.getByRole('radio', { name: 'Another' }).check();
  await page.getByLabel('Currency code').fill('aed');
  await expect(page.locator('[data-currency-line]')).toContainText('(AED)');
  await expect(page.locator('select')).toHaveCount(0);

  const registered = page.waitForResponse((response) =>
    response.url().includes('/api/auth/register/coach'),
  );
  await expect(page.locator('fieldset[data-legal]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Create coach account' }).click();
  const response = await registered;
  expect(response.status()).toBe(202);
  const body = (await response.json()) as {
    email: string;
    developmentConfirmationUrl: string | null;
  };
  const sent = JSON.parse(response.request().postData() ?? '{}') as Record<string, unknown>;
  expect(sent).toMatchObject({
    timeZoneId: 'Asia/Dubai',
    defaultCurrencyCode: 'AED',
    defaultCulture: 'en-LB',
  });
  expect(Object.keys(sent)).not.toContain('password');
  expect(body.email).toBe(email);
  await expect(page.getByText('Check your email')).toBeVisible();
  await expect(page.getByText(`We sent a message to ${email}.`)).toBeVisible();
  // The form's own link went just now, so its resend rests two minutes with the time left on it (CX07b).
  const resend = page.getByRole('button', { name: 'Send the link again' });
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveText(/^Send the link again\s+in [12]:\d\d$/);

  // Signing in before confirming: the account has no password yet, so any password is just wrong, as
  // for an email nobody has, and the screen never says an account waits here (BEB-4, T2c).
  await page.goto('/auth/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-summary > span').first()).toHaveText(
    'Email or password is incorrect.',
  );
  // Under it, the way a new sign-up gets its password (CX07b), the same for every address.
  await expect(page.locator('[data-just-signed-up]')).toHaveText(
    'Just signed up? Open the link we emailed you to choose your password.',
  );

  test.skip(
    !body.developmentConfirmationUrl,
    'The API returned no development confirmation link (a production mail provider sends it).',
  );
  const confirmUrl = body.developmentConfirmationUrl as string;
  expect(confirmUrl).toContain('/auth/confirm-email?');

  // Opening the link confirms nothing (T2b): it asks for the password and the documents in force for a
  // new owner (T2c), then confirms, signs the coach in and leaves the address bar without the token.
  await page.goto(confirmUrl);
  // The page names the coach's address (CLI-029, CX07b) and asks for the password once.
  await expect(
    page.getByText(`Choose a password for ${email}. You’ll use it to sign in.`),
  ).toBeVisible();
  await expect(page.locator('input[autocomplete="username"]')).toHaveValue(email);
  await expect(page.locator('input[type="password"]')).toHaveCount(1);
  await acceptLegalDocuments(page);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Confirm and sign in' }).click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 30_000 });
  expect(page.url()).not.toContain('code=');
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
    'code',
  );

  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    /Good (morning|afternoon|evening)/,
  );
  await expect(page.getByRole('link', { name: 'Invite your first client' })).toHaveAttribute(
    'href',
    '/invitations',
  );

  // The coaching space keeps the zone and the currency picked at registration.
  await page.goto('/workspace');
  await expect(page.locator('[data-zone] strong')).toHaveText('Dubai, Asia');
  await expect(page.getByRole('radio', { name: 'Another' })).toBeChecked();
  await expect(page.getByLabel('Currency code')).toHaveValue('AED');
});
