import type { Locator, Page, Route } from '@playwright/test';
import { expect, json } from './support';

/**
 * The health self-check in a mocked browser (the trainee fix plan's CX15, CLI-031): the house's day the gate reads,
 * the date this phone keeps once asked, and the three answers given in its sheet.
 */

/** TB Gym's own space as `GET /api/workspace` answers it: the day the self-check's year is counted on. */
export function houseWorkspace(
  currentDate: string,
): Record<string, (route: Route) => Promise<void> | void> {
  return {
    'GET /api/workspace': (route) =>
      json(route, 200, {
        id: '00000000-0000-4000-8000-0000000000f1',
        name: 'TB Gym coaching space',
        slug: 'tb-gym-coaching-space',
        timeZoneId: 'Asia/Beirut',
        defaultCulture: 'en-LB',
        defaultCurrencyCode: 'USD',
        weekStartsOn: 'Monday',
        currentDate,
        version: 1,
      }),
  };
}

/** The name the date is kept under on this phone (CLI-019's phone rule). */
export const healthCheckKey = (accountId: string) => `tb.me:${accountId}:health-check`;

/** This phone answered the self-check on `date`: nothing asks again within the year. */
export async function keepHealthCheck(page: Page, accountId: string, date: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      try {
        sessionStorage.setItem(key, value);
      } catch {
        // A frame with no storage keeps nothing.
      }
    },
    [healthCheckKey(accountId), date] as const,
  );
}

/** The self-check's sheet, "Before you start". */
export const healthSheet = (page: Page): Locator =>
  page.getByRole('dialog', { name: 'Before you start' });

/** Answers the three questions in order (No unless told) and presses Continue. */
export async function answerHealthCheck(
  page: Page,
  answers: readonly ('Yes' | 'No')[] = ['No', 'No', 'No'],
): Promise<void> {
  const sheet = healthSheet(page);
  await expect(sheet).toBeVisible();
  for (const [index, answer] of answers.entries()) {
    await sheet.locator('fieldset').nth(index).getByRole('radio', { name: answer }).check();
  }
  await sheet.getByRole('button', { name: 'Continue' }).click();
}

/** Every key this phone keeps, local and session storage both, with its value. */
export function keptOnThisPhone(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const kept: Record<string, string> = {};
    for (const storage of [localStorage, sessionStorage]) {
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index)!;
        kept[key] = storage.getItem(key) ?? '';
      }
    }
    return kept;
  });
}
