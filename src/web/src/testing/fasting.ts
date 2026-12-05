import { computed, signal } from '@angular/core';
import { vi } from 'vitest';
import {
  Fasting,
  FASTING_END_KEPT,
  FASTING_KEPT,
  FASTING_OFFER_KEPT,
  inWeekOne,
} from '../app/features/fasting/fasting';

/** Where the phone keeps a person's `name` while no sign-in is kept on it (CLI-019): session storage, by account. */
const keptKey = (accountId: string, name: string) => `tb.me:${accountId}:${name}`;

/**
 * "I'm fasting" as this phone keeps it before a page is drawn (the trainee fix plan's CX38a), for specs that draw the
 * page with the real store: on since `since`, and the offer's or the end question's put-away when given.
 */
export function keepFasting(
  accountId: string,
  kept: { since?: string | null; offerPutAway?: number; endPutAway?: string },
): void {
  if (kept.since !== undefined) {
    sessionStorage.setItem(keptKey(accountId, FASTING_KEPT), kept.since ?? 'off');
  }
  if (kept.offerPutAway !== undefined) {
    sessionStorage.setItem(keptKey(accountId, FASTING_OFFER_KEPT), String(kept.offerPutAway));
  }
  if (kept.endPutAway !== undefined) {
    sessionStorage.setItem(keptKey(accountId, FASTING_END_KEPT), kept.endPutAway);
  }
}

/** What the phone keeps for the account under `name`, from either storage. */
export function keptFasting(accountId: string, name = FASTING_KEPT): string | null {
  const key = keptKey(accountId, name);
  return sessionStorage.getItem(key) ?? localStorage.getItem(key);
}

/**
 * The switch faked for a page's spec that only reads it (the player): on since `since`, off with null. The store's own
 * rules are `fasting.spec.ts`'s.
 */
export function fakeFasting(since: string | null = '2027-02-20') {
  const kept = signal<string | null>(since);
  const fake = {
    since: kept.asReadonly(),
    on: computed(() => kept() !== null),
    weekOne: vi.fn((today: string | null) => inWeekOne(kept(), today)),
    ask: vi.fn((): 'offer' | 'end' | null => null),
    turnOn: vi.fn((day?: string | null) => {
      kept.set(day ?? '2027-02-20');
      return Promise.resolve();
    }),
    turnOff: vi.fn(() => kept.set(null)),
    putOfferAway: vi.fn(),
    keepOn: vi.fn(),
  };
  return { fake, provider: { provide: Fasting, useValue: fake } };
}
