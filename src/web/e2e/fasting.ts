import type { Page } from '@playwright/test';

/** The names "I'm fasting" keeps on this phone (CLI-019's phone rule): the switch's first day, and its two put-aways. */
type FastingName = 'fasting' | 'fasting.offer' | 'fasting.end';

/** Where the phone keeps `name` for an account while no sign-in is kept on it: session storage. */
export const fastingKey = (accountId: string, name: FastingName = 'fasting') =>
  `tb.me:${accountId}:${name}`;

/**
 * "I'm fasting" as this phone keeps it before the app starts (the trainee fix plan's CX38a): `fasting` is the day it
 * was turned on, or `off`. Set only where nothing is kept yet, so what the page changes outlives a reload.
 */
export async function keepFasting(
  page: Page,
  accountId: string,
  kept: Partial<Record<FastingName, string>>,
): Promise<void> {
  await page.addInitScript(
    (entries) => {
      for (const [key, value] of entries) {
        try {
          if (sessionStorage.getItem(key) === null) sessionStorage.setItem(key, value);
        } catch {
          // A frame with no storage keeps nothing.
        }
      }
    },
    Object.entries(kept).map(
      ([name, value]) => [fastingKey(accountId, name as FastingName), value] as const,
    ),
  );
}
