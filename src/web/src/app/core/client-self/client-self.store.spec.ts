import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { ApiClient } from '../api/api-client';
import type { ClientSelfProfile } from '../api/api.models';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import { ClientSelfStore, voiceOf } from './client-self.store';

const profile = (extra: Partial<ClientSelfProfile> = {}): ClientSelfProfile => ({
  ...finishedProfile(),
  ...extra,
});

function setup(read: () => unknown) {
  const tenant = signal<string | null>('tenant-1');
  const getSelfProfile = vi.fn(read);
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: { getSelfProfile } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  const store = TestBed.inject(ClientSelfStore);
  TestBed.tick();
  return { store, tenant, getSelfProfile, context: TestBed.inject(TenantContext) };
}

describe('voiceOf', () => {
  it('reads a coach’s client, a trainee, a Max trainee and nothing', () => {
    expect(voiceOf({ selfDirected: false, coachedByTheHouse: false })).toBe('client');
    expect(voiceOf({ selfDirected: undefined, coachedByTheHouse: false })).toBe('client');
    expect(voiceOf({ selfDirected: true, coachedByTheHouse: false })).toBe('trainee');
    expect(voiceOf({ selfDirected: true, coachedByTheHouse: true })).toBe('max');
    expect(voiceOf(null)).toBe('unknown');
  });

  it('never reads Max into a coach’s client: coachedByTheHouse alone is not a trainee', () => {
    expect(voiceOf({ selfDirected: false, coachedByTheHouse: true })).toBe('client');
  });
});

describe('ClientSelfStore', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads the profile once for a space, however many screens ask', async () => {
    const answer = new Subject<ClientSelfProfile>();
    const { store, getSelfProfile } = setup(() => answer);

    expect(store.voice()).toBe('unknown');
    expect(store.status()).toBe('idle');
    const first = store.read();
    const second = store.read();
    expect(store.status()).toBe('loading');
    answer.next(profile({ selfDirected: true, coachedByTheHouse: false }));
    answer.complete();

    expect(await first).toEqual(await second);
    expect(await store.read()).toEqual(expect.objectContaining({ selfDirected: true }));
    expect(getSelfProfile).toHaveBeenCalledTimes(1);
    expect(store.status()).toBe('loaded');
    expect(store.voice()).toBe('trainee');
  });

  it('remembers a failure as unknown, never a guess, and asks again when a screen does', async () => {
    let fail = true;
    const { store, getSelfProfile } = setup(() =>
      fail ? throwError(() => new Error('offline')) : of(profile({ selfDirected: false })),
    );

    expect(await store.read()).toBeNull();
    expect(store.status()).toBe('failed');
    expect(store.voice()).toBe('unknown');

    fail = false;
    expect(await store.refresh()).toEqual(expect.objectContaining({ selfDirected: false }));
    expect(store.voice()).toBe('client');
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
  });

  it('reads a failure again on the next read, as a screen opened later asks', async () => {
    let fail = true;
    const { store, getSelfProfile } = setup(() =>
      fail ? throwError(() => new Error('offline')) : of(profile({ selfDirected: true })),
    );
    await store.read();
    fail = false;

    expect(await store.read()).toEqual(expect.objectContaining({ selfDirected: true }));
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
  });

  it('fails cleanly when the read throws before it is sent, and the next read asks again', async () => {
    let calls = 0;
    const { store, getSelfProfile } = setup(() => {
      if (calls++ === 0) throw new TypeError('not a function');
      return of(profile({ selfDirected: true }));
    });

    expect(await store.read()).toBeNull();
    expect(store.status()).toBe('failed');
    // Nothing is left pending: the next read asks again.
    expect(await store.read()).toEqual(expect.objectContaining({ selfDirected: true }));
    expect(store.status()).toBe('loaded');
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
  });

  it('asks again on refresh, so an answer that changed meanwhile is seen, while one read in flight is shared', async () => {
    let max = false;
    const answer = new Subject<ClientSelfProfile>();
    let pending = false;
    const { store, getSelfProfile } = setup(() => {
      if (pending) return answer;
      return of(profile({ selfDirected: true, coachedByTheHouse: max }));
    });
    await store.refresh();
    expect(store.voice()).toBe('trainee');

    // Max began while the app stayed open: the next screen to arrive sees it.
    max = true;
    await store.refresh();
    expect(store.voice()).toBe('max');

    pending = true;
    const first = store.refresh();
    const second = store.refresh();
    answer.next(profile({ selfDirected: true, coachedByTheHouse: false }));
    answer.complete();
    expect(await first).toEqual(await second);
    expect(getSelfProfile).toHaveBeenCalledTimes(3);
    expect(store.voice()).toBe('trainee');
  });

  it('sends a new read on refresh(again) while one is still out, and drops the late answer (CX05a)', async () => {
    const hung = new Subject<ClientSelfProfile>();
    const answers = [hung, of(profile({ selfDirected: true, coachedByTheHouse: false }))];
    const { store, getSelfProfile } = setup(() => answers.shift());
    void store.refresh();
    expect(store.status()).toBe('loading');

    // A screen gave up on that read: Try again asks again rather than waiting on it.
    expect(await store.refresh(true)).toEqual(expect.objectContaining({ selfDirected: true }));
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
    expect(store.voice()).toBe('trainee');

    hung.next(profile());
    hung.complete();
    await Promise.resolve();
    expect(store.voice()).toBe('trainee');
  });

  it('forgets the answer when another space opens, so each space has its own voice', async () => {
    const { store, tenant, getSelfProfile } = setup(() =>
      of(
        tenant() === 'tenant-1'
          ? profile({ selfDirected: true, coachedByTheHouse: true })
          : profile({ selfDirected: false }),
      ),
    );
    await store.read();
    expect(store.voice()).toBe('max');

    tenant.set('tenant-2');
    TestBed.tick();
    expect(store.voice()).toBe('unknown');
    await store.read();
    expect(store.voice()).toBe('client');
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
  });

  it('drops an answer that arrives after the space changed', async () => {
    const answer = new Subject<ClientSelfProfile>();
    const { store, tenant } = setup(() => answer);
    const pending = store.read();

    tenant.set('tenant-2');
    TestBed.tick();
    answer.next(profile({ selfDirected: true }));
    answer.complete();

    expect(await pending).toBeNull();
    expect(store.status()).toBe('idle');
    expect(store.voice()).toBe('unknown');
  });

  it('forgets the answer when the session changes in the same space', async () => {
    const { store, context, getSelfProfile } = setup(() => of(profile({ selfDirected: true })));
    await store.read();

    context.invalidate();
    TestBed.tick();
    expect(store.voice()).toBe('unknown');
    await store.read();
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
  });

  it('takes a write’s answer as the profile, over a read still on its way', async () => {
    const answer = new Subject<ClientSelfProfile>();
    const { store } = setup(() => answer);
    const pending = store.read();

    store.accept(profile({ selfDirected: true, coachedByTheHouse: true }));
    answer.next(profile({ selfDirected: true, coachedByTheHouse: false }));
    answer.complete();
    await pending;

    expect(store.voice()).toBe('max');
  });

  it('reads nothing without a space', async () => {
    const { store, tenant, getSelfProfile } = setup(() => of(profile()));
    tenant.set(null);
    TestBed.tick();

    expect(await store.read()).toBeNull();
    expect(getSelfProfile).not.toHaveBeenCalled();
  });
});
