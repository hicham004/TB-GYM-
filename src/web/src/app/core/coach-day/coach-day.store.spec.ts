import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attentionItem,
  coachOwnTodayView,
  coachTodayView,
  emptyCoachTodayView,
  SARA,
} from '../../../testing/coach-today-fixtures';
import type { CoachTodayView } from '../api/generated';
import { ApiClient } from '../api/api-client';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import {
  coachDayOf,
  FAILED_POLL_MS,
  IDLE_AFTER_MS,
  IDLE_POLL_MS,
  POLL_MS,
} from './coach-day.models';
import {
  COACH_DAY_NAVIGATION_MS,
  COACH_DAY_REREAD_AFTER_MS,
  CoachDayStore,
} from './coach-day.store';

function setup(read: () => unknown = () => of(coachTodayView())) {
  const tenant = signal<string | null>('tenant-1');
  const getCoachToday = vi.fn(read);
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: { getCoachToday } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  const store = TestBed.inject(CoachDayStore);
  TestBed.tick();
  return { store, tenant, getCoachToday, context: TestBed.inject(TenantContext) };
}

const settle = async () => {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
};

/** Lea's own Today with a second check-in waiting from Sara, her client too, sent twice. */
function twoWaiting(): CoachTodayView {
  const view = coachOwnTodayView();
  return {
    ...view,
    attention: [
      ...view.attention,
      attentionItem('CheckInToReview', SARA, { count: 2, since: '2026-10-01T08:00:00Z' }),
    ],
  };
}

/** The tab is shown or hidden, as the browser says it. */
function tab(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** UI plan R9.2a: the coach's day in one place. */
describe('CoachDayStore', () => {
  afterEach(() => {
    delete (document as { visibilityState?: string }).visibilityState;
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('keeps what Today hands over and reads nothing on Today', () => {
    const { store, getCoachToday } = setup();
    store.visit(true);
    store.fromToday(coachDayOf(coachTodayView()));

    expect(store.status()).toBe('known');
    expect(store.day()).toEqual({
      localDate: '2026-10-01',
      needsCount: 7,
      next: {
        key: 'CheckInToReview:c-maya',
        kind: 'CheckInToReview',
        clientId: 'c-maya',
        name: 'Maya Fakhoury',
        firstName: 'Maya',
        tag: 'Check-in',
        count: 1,
        withheld: true,
      },
      // Maya is Lea's: the owner's Check-ins lists only his own clients (CHK-014).
      checkInsToReview: 0,
    });
    expect(getCoachToday).not.toHaveBeenCalled();

    // Kept when Today goes: a move within half a minute of Today's read reads nothing.
    store.visit(false);
    expect(store.day()?.needsCount).toBe(7);
    expect(getCoachToday).not.toHaveBeenCalled();
  });

  it('makes no request of its own until something asks', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const { store, getCoachToday } = setup();
    store.fromToday(coachDayOf(coachTodayView()));
    tab('visible');
    vi.advanceTimersByTime(IDLE_POLL_MS * 2);
    vi.setSystemTime(new Date(Date.now() + COACH_DAY_REREAD_AFTER_MS * 2));
    tab('visible');
    await settle();
    expect(getCoachToday).not.toHaveBeenCalled();
    expect(store.day()?.needsCount).toBe(7);
  });

  it('reads the day itself off Today, once for two askers, and maps it with Today’s own functions', async () => {
    const reply = new Subject<CoachTodayView>();
    const { store, getCoachToday } = setup(() => reply);
    store.visit(false);
    store.visit(false);
    expect(store.status()).toBe('loading');
    expect(store.day()).toBeNull();
    expect(getCoachToday).toHaveBeenCalledTimes(1);

    reply.next(twoWaiting());
    reply.complete();
    await settle();
    expect(store.status()).toBe('known');
    expect(store.day()).toEqual({
      localDate: '2026-10-01',
      needsCount: 2,
      next: {
        key: 'CheckInToReview:c-maya',
        kind: 'CheckInToReview',
        clientId: 'c-maya',
        name: 'Maya Fakhoury',
        firstName: 'Maya',
        tag: 'Check-in',
        count: 1,
        withheld: false,
      },
      checkInsToReview: 3,
    });
  });

  it('knows a day with nobody waiting: no count, no next row', async () => {
    const { store } = setup(() => of(emptyCoachTodayView()));
    store.visit(false);
    await settle();
    expect(store.day()).toEqual({
      localDate: '2026-10-01',
      needsCount: 0,
      next: null,
      checkInsToReview: 0,
    });
  });

  it('reads once after a move from Today before Today drew', async () => {
    const { store, getCoachToday } = setup();
    store.visit(true);
    expect(getCoachToday).not.toHaveBeenCalled();
    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);
    expect(store.day()?.needsCount).toBe(7);
  });

  it('is not known when Today could not read, and reads again off Today', async () => {
    const { store, getCoachToday } = setup();
    store.visit(true);
    store.fromToday(coachDayOf(coachTodayView()));
    store.todayCouldNotRead();
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('failed');

    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);
    expect(store.status()).toBe('known');
  });

  it('remembers a failed read until someone asks again, retrying on no beat of its own', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    let calls = 0;
    const { store, getCoachToday } = setup(() =>
      ++calls === 1 ? throwError(() => new Error('offline')) : of(coachTodayView()),
    );
    store.visit(false);
    await settle();
    expect(store.status()).toBe('failed');
    expect(store.day()).toBeNull();

    vi.advanceTimersByTime(IDLE_POLL_MS * 2);
    vi.setSystemTime(new Date(Date.now() + COACH_DAY_REREAD_AFTER_MS * 2));
    tab('visible');
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);

    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(2);
    expect(store.day()?.needsCount).toBe(7);
  });

  it('reads again when a navigation ends more than 30 seconds after its last read, and never on Today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'));
    const { store, getCoachToday } = setup();
    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date(Date.now() + COACH_DAY_NAVIGATION_MS));
    store.visit(false);
    expect(getCoachToday).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(Date.now() + 1));
    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(2);

    // On Today the page reads for itself, however old the store's read.
    vi.setSystemTime(new Date(Date.now() + COACH_DAY_NAVIGATION_MS * 4));
    store.visit(true);
    expect(getCoachToday).toHaveBeenCalledTimes(2);
    // Today's hand-over is the last read: the move off Today straight after it reads nothing.
    store.fromToday(coachDayOf(coachOwnTodayView()));
    store.visit(false);
    expect(getCoachToday).toHaveBeenCalledTimes(2);
    expect(store.day()?.needsCount).toBe(1);
  });

  it('reads again by Today’s beat while in view off Today: 4 seconds, a minute when idle, 15 seconds after a failure', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'));
    let calls = 0;
    const { store, getCoachToday } = setup(() =>
      ++calls === 3 ? throwError(() => new Error('offline')) : of(coachTodayView()),
    );
    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(POLL_MS - 1);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(2);

    // The third read fails: the day stays shown, and the next comes on the failed beat.
    vi.advanceTimersByTime(POLL_MS);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(3);
    expect(store.status()).toBe('known');
    expect(store.day()?.needsCount).toBe(7);
    vi.advanceTimersByTime(FAILED_POLL_MS - 1);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(1);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(4);

    // Fifteen minutes without input slow the beat to a minute; a key pressed brings it back.
    vi.setSystemTime(new Date(Date.now() + IDLE_AFTER_MS));
    vi.advanceTimersByTime(POLL_MS);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(5);
    vi.advanceTimersByTime(IDLE_POLL_MS - 1);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(5);
    vi.advanceTimersByTime(1);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(6);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    vi.advanceTimersByTime(IDLE_POLL_MS);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(7);
    vi.advanceTimersByTime(POLL_MS);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(8);

    // On Today the beat stops: the page reads for itself.
    store.visit(true);
    vi.advanceTimersByTime(IDLE_POLL_MS * 3);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(8);
  });

  it('reads nothing while the tab is hidden, and again when shown more than a minute after its last read', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'));
    const { store, getCoachToday } = setup();
    store.visit(false);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);

    tab('hidden');
    vi.advanceTimersByTime(COACH_DAY_REREAD_AFTER_MS);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);

    // Shown within the minute: the beat starts again, nothing read at once.
    tab('visible');
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(POLL_MS);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(2);

    tab('hidden');
    vi.setSystemTime(new Date(Date.now() + COACH_DAY_REREAD_AFTER_MS + 1));
    tab('visible');
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(3);

    // Back from the back-forward cache counts as shown again.
    vi.setSystemTime(new Date(Date.now() + COACH_DAY_REREAD_AFTER_MS + 1));
    const restored = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(restored, 'persisted', { value: true });
    window.dispatchEvent(restored);
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(4);

    // On Today, shown again after a minute reads nothing.
    store.visit(true);
    vi.setSystemTime(new Date(Date.now() + COACH_DAY_REREAD_AFTER_MS * 2));
    tab('visible');
    await settle();
    expect(getCoachToday).toHaveBeenCalledTimes(4);
  });

  it('drops its own read still out when Today hands over', async () => {
    const reply = new Subject<CoachTodayView>();
    const { store } = setup(() => reply);
    store.visit(false);
    store.fromToday(coachDayOf(coachOwnTodayView()));
    reply.next(coachTodayView());
    reply.complete();
    await settle();
    expect(store.day()?.needsCount).toBe(1);
  });

  it('forgets the day in the turn the space changes or the session ends, and drops a late reply', async () => {
    const reply = new Subject<CoachTodayView>();
    const { store, tenant, context } = setup(() => reply);
    store.visit(false);
    tenant.set('tenant-2');
    TestBed.tick();
    reply.next(coachTodayView());
    reply.complete();
    await settle();
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('idle');

    store.fromToday(coachDayOf(coachTodayView()));
    expect(store.day()).not.toBeNull();
    context.invalidate();
    expect(store.day()).toBeNull();
    expect(store.status()).toBe('idle');
  });

  it('forgets a day kept for another space even before the switch has reached it', () => {
    const { store, tenant, getCoachToday } = setup();
    store.fromToday(coachDayOf(coachTodayView()));
    tenant.set('tenant-2');
    // No tick yet: the next word from the new space still finds nothing of the old one.
    store.visit(true);
    expect(store.day()).toBeNull();
    expect(getCoachToday).not.toHaveBeenCalled();
  });

  it('keeps nothing on the device', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const { store } = setup();
    store.visit(false);
    await settle();
    store.fromToday(coachDayOf(coachOwnTodayView()));
    store.todayCouldNotRead();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
