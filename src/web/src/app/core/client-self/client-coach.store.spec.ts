import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../api/api-client';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import { ClientCoachStore, COACH_REREAD_AFTER_MS } from './client-coach.store';

const LEA = { name: 'Lea Khoury', foundingCoach: true, lines: [{ text: 'Strength coach' }] };
const OMAR = { name: 'Omar Nassar', foundingCoach: false, lines: [] };

function setup(read: () => unknown) {
  const tenant = signal<string | null>('tenant-1');
  const getOwnCoach = vi.fn(read);
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: { getOwnCoach } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  const store = TestBed.inject(ClientCoachStore);
  TestBed.tick();
  return { store, tenant, getOwnCoach, context: TestBed.inject(TenantContext) };
}

const notFound = () =>
  throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }));

/** UI plan R7.1c: one coach read, shared by the client's pages and the dock. */
describe('ClientCoachStore', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('shares one read between two askers, and keeps the answer for later ones', async () => {
    const reply = new Subject<typeof LEA>();
    const { store, getOwnCoach } = setup(() => reply);

    const first = store.read();
    const second = store.read();
    expect(store.status()).toBe('loading');
    reply.next(LEA);
    reply.complete();
    await expect(first).resolves.toEqual(LEA);
    await expect(second).resolves.toEqual(LEA);
    expect(store.coach()).toEqual(LEA);
    expect(store.status()).toBe('named');

    // Asked after the answer: the kept one, no second request.
    await expect(store.read()).resolves.toEqual(LEA);
    expect(getOwnCoach).toHaveBeenCalledTimes(1);
  });

  it('keeps a 404 as no coach for now, and rejects as the read did, so a page reads it as waiting', async () => {
    const { store, getOwnCoach } = setup(notFound);

    const error = await store.read().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpErrorResponse);
    expect((error as HttpErrorResponse).status).toBe(404);
    expect(store.status()).toBe('none');
    expect(store.coach()).toBeNull();

    await expect(store.read()).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(getOwnCoach).toHaveBeenCalledTimes(1);
  });

  it('does not keep a failure: the next asker reads again', async () => {
    let calls = 0;
    const { store, getOwnCoach } = setup(() =>
      ++calls === 1 ? throwError(() => new Error('offline')) : of(LEA),
    );

    await expect(store.read()).rejects.toThrow('offline');
    expect(store.status()).toBe('failed');

    await expect(store.read()).resolves.toEqual(LEA);
    expect(getOwnCoach).toHaveBeenCalledTimes(2);
  });

  it('reads again when a page’s Try again asks, and takes the new coach', async () => {
    let coach = LEA;
    const { store, getOwnCoach } = setup(() => of(coach));
    await store.read();

    coach = OMAR;
    await expect(store.refresh()).resolves.toEqual(OMAR);
    expect(store.coach()).toEqual(OMAR);
    expect(getOwnCoach).toHaveBeenCalledTimes(2);
  });

  it('forgets the coach in the turn the space changes or the session ends, and drops a late reply', async () => {
    const reply = new Subject<typeof LEA>();
    const { store, tenant, context, getOwnCoach } = setup(() => reply);

    const late = store.read();
    tenant.set('tenant-2');
    TestBed.tick();
    reply.next(LEA);
    reply.complete();
    await late;
    // The reply belonged to the space just left: nothing of it is kept.
    expect(store.coach()).toBeNull();
    expect(store.status()).toBe('idle');

    getOwnCoach.mockImplementation(() => of(OMAR));
    await expect(store.read()).resolves.toEqual(OMAR);
    expect(store.coach()).toEqual(OMAR);

    context.invalidate();
    TestBed.tick();
    expect(store.coach()).toBeNull();
    expect(store.status()).toBe('idle');
  });

  it('reads again when the app comes back into view after a minute away, and not before', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T10:00:00Z'));
    let coach = LEA;
    const { store, getOwnCoach } = setup(() => of(coach));
    await store.read();

    const visible = () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      vi.setSystemTime(new Date(Date.now() + COACH_REREAD_AFTER_MS - 1000));
      visible();
      expect(getOwnCoach).toHaveBeenCalledTimes(1);

      coach = OMAR;
      vi.setSystemTime(new Date(Date.now() + 2000));
      visible();
      await Promise.resolve();
      await Promise.resolve();
      expect(getOwnCoach).toHaveBeenCalledTimes(2);
      expect(store.coach()).toEqual(OMAR);
    } finally {
      delete (document as { visibilityState?: string }).visibilityState;
    }
  });

  it('keeps nothing on the device', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const { store } = setup(() => of(LEA));
    await store.read();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
