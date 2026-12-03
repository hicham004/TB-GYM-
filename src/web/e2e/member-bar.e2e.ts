import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import {
  expect,
  expectNoHorizontalOverflow,
  json,
  mockSession,
  SIGNED_IN_USER,
  test,
  waitForFonts,
} from './support';

/**
 * The plain top bar of an account with no coaching space (R5.3e): its Sign out and its phone menu are
 * the kit's buttons, drawn on the brand tokens. It takes the mode of the page it serves (trainee fix
 * plan T1b, V2): the person's own on Today, light on /train. Every API call is a per-test mock.
 */

/**
 * TB Gym's sign-up as Today reads it for an account with no space (T1b), closed and with no sign-up of
 * this person's: Today keeps "You are not part of a coaching space right now".
 */
const NO_SIGN_UP = {
  status: 'Closed',
  workspaceName: null,
  timeZoneId: null,
  minimumAge: null,
  opensAgainOn: null,
  formStamp: null,
  callerSignUp: null,
  waitingUntil: null,
};

/** Open, as /train reads it for someone signed in who has not signed up. */
const OPEN_SIGN_UP = {
  ...NO_SIGN_UP,
  status: 'Open',
  workspaceName: 'TB Gym coaching space',
  timeZoneId: 'Asia/Beirut',
  minimumAge: 19,
  formStamp: 'e2e-form-stamp',
};

/** The sign-up read's mock, for `mockSession`'s `extra`. */
const signUpStatus = (status: object) => ({
  'GET /api/auth/register/trainee': (route: Route) => json(route, 200, status),
});

async function openBar(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await mockSession(page, {
    user: { ...SIGNED_IN_USER, displayName: 'Hicham Haddad' },
    memberships: [],
  });
  await page.goto('/account/appearance');
  await waitForFonts(page);
  await expect(page.locator('header.topbar')).toBeVisible();
}

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

test('on a wide screen Sign out sits in the bar as a kit button', async ({ page }) => {
  await openBar(page, 1440);
  const signOut = page.locator('header.topbar').getByRole('button', { name: 'Sign out' });
  await expect(signOut).toBeVisible();
  await expect(signOut).toHaveClass(/tb-button/);
  await expect(page.getByRole('button', { name: 'Toggle navigation' })).toBeHidden();
  await expectNoViolations(page);
  await page.screenshot({ path: 'test-results/r53e-member-bar-1440.png' });
});

test('on a phone the menu opens to Sign out and stays within the screen', async ({ page }) => {
  await openBar(page, 390);
  const menu = page.getByRole('button', { name: 'Toggle navigation' });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveClass(/tb-button/);
  await expect(menu).toHaveAttribute('aria-expanded', 'false');

  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoViolations(page);
  await page.screenshot({ path: 'test-results/r53e-member-bar-390.png' });
});

for (const width of [390, 1440]) {
  test(`the dashboard without a coaching space uses the kit and reflows at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockSession(page, {
      memberships: [],
      user: { ...SIGNED_IN_USER, roles: ['PlatformAdmin'] },
      extra: signUpStatus(NO_SIGN_UP),
    });
    await page.goto('/');
    await expect(page.locator('app-empty-state')).toContainText(
      'To join a coaching space again, ask its coach for a new invitation.',
    );
    // While TB Gym's sign-up is closed, a coach's invitation is the only way named (CX03b2).
    await expect(page.locator('app-empty-state')).not.toContainText('No coach?');
    await expect(page.getByRole('link', { name: 'Train with TB Gym', exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Open platform billing', exact: true }),
    ).toHaveClass(/tb-button/);
    await waitForFonts(page);
    await expectNoViolations(page);
    await expectNoHorizontalOverflow(page);
    await page.screenshot({ path: `test-results/r53f-no-space-${width}.png`, fullPage: true });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expectNoHorizontalOverflow(page);
  });
}

test('without a coaching space while TB Gym’s sign-up is open, Today offers Train with TB Gym (CX03b2)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSession(page, { memberships: [], extra: signUpStatus(OPEN_SIGN_UP) });
  await page.goto('/');
  const empty = page.locator('[data-no-workspace]');
  await expect(empty).toContainText(
    'To join a coaching space again, ask its coach for a new invitation. No coach? Train with TB Gym, free.',
  );
  const train = empty.getByRole('link', { name: 'Train with TB Gym', exact: true });
  await expect(train).toHaveAttribute('href', '/train');
  await expect(train).toHaveClass(/tb-button--outlined/);
  await waitForFonts(page);
  await expectNoHorizontalOverflow(page);
  await expectNoViolations(page);

  await train.click();
  await expect(page).toHaveURL('/train');
  await expect(page.getByRole('link', { name: 'Sign up with this account' })).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`in dark mode the bar on Today takes the person’s mode with the page at ${width}px (V2)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockSession(page, {
      memberships: [],
      user: { ...SIGNED_IN_USER, preferredThemeMode: 'dark' },
      extra: signUpStatus(NO_SIGN_UP),
    });
    await page.goto('/');
    await expect(page.locator('[data-no-workspace] h1')).toHaveText(
      'You are not part of a coaching space right now',
    );
    await waitForFonts(page);

    const bar = page.locator('header.topbar');
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
    // Neither the bar nor the page is held light on Today: both follow the person's dark.
    await expect(bar).not.toHaveAttribute('data-mode');
    await expect(page.locator('main')).not.toHaveAttribute('data-mode');
    await expect(bar).toHaveCSS('background-color', 'rgb(22, 30, 27)');
    const mark = bar.locator('.brand-mark');
    await expect(mark).toHaveCSS('background-color', 'rgb(232, 238, 233)');
    await expect(mark).toHaveCSS('color', 'rgb(15, 21, 19)');
    await expectNoHorizontalOverflow(page);
    await expectNoViolations(page);

    if (width < 1024) {
      // The phone menu opens dark too, its Sign out within the screen.
      await page.getByRole('button', { name: 'Toggle navigation' }).click();
      await expect(bar.getByRole('button', { name: 'Sign out' })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      await expectNoViolations(page);
    } else {
      await expect(bar.getByRole('button', { name: 'Sign out' })).toBeVisible();
    }
    await page.screenshot({ path: `test-results/t1b-member-bar-dark-${width}.png` });
  });
}

test('on /train the bar stays light under a dark mode, as the page does (V2)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSession(page, {
    memberships: [],
    user: { ...SIGNED_IN_USER, preferredThemeMode: 'dark' },
    extra: signUpStatus(OPEN_SIGN_UP),
  });
  await page.goto('/train');
  await expect(page.getByRole('link', { name: 'Sign up with this account' })).toBeVisible();
  await waitForFonts(page);

  const bar = page.locator('header.topbar');
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');
  await expect(bar).toHaveAttribute('data-mode', 'light');
  await expect(page.locator('main')).toHaveAttribute('data-mode', 'light');
  await expect(bar).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const mark = bar.locator('.brand-mark');
  await expect(mark).toHaveCSS('background-color', 'rgb(24, 45, 39)');
  await expect(mark).toHaveCSS('color', 'rgb(251, 250, 245)');
  await expectNoHorizontalOverflow(page);
  await expectNoViolations(page);
});
