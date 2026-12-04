import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HouseCoachCardView } from '../api/generated';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantStore } from '../tenancy/tenant.store';
import { toHouseCoach } from './house-coach';
import { HouseCoachStore } from './house-coach.store';

/** TB Gym's coach as the server answers the card; made up. */
const RAMI: HouseCoachCardView = {
  firstName: 'Rami',
  lineOne: 'Personal trainer since 2015',
  lineTwo: null,
};
const NADA: HouseCoachCardView = { firstName: 'Nada', lineOne: null, lineTwo: 'Strength first.' };

const answered = (body: HouseCoachCardView) => of(new HttpResponse({ status: 200, body }));
const noCard = () => of(new HttpResponse<HouseCoachCardView | null>({ status: 204, body: null }));
const refused = (status: number) => () =>
  throwError(() => new HttpErrorResponse({ status, statusText: String(status) }));

function setup(read: () => unknown) {
  const tenant = signal<string | null>('space-house');
  const get = vi.fn(read);
  TestBed.configureTestingModule({
    providers: [
      { provide: HttpClient, useValue: { get } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  const store = TestBed.inject(HouseCoachStore);
  TestBed.tick();
  return { store, tenant, get, context: TestBed.inject(TenantContext) };
}

/** The trainee fix plan's CX19c: TB Gym's coach card, read once per space and session. */
describe('HouseCoachStore', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads the card from its own route, shares one read between two askers and keeps the answer', async () => {
    const reply = new Subject<HttpResponse<HouseCoachCardView>>();
    const { store, get } = setup(() => reply);

    const first = store.read();
    const second = store.read();
    expect(store.status()).toBe('loading');
    expect(get).toHaveBeenCalledWith('/api/house/coach', { observe: 'response' });
    reply.next(new HttpResponse({ status: 200, body: RAMI }));
    reply.complete();
    const card = { firstName: 'Rami', lineOne: 'Personal trainer since 2015', lineTwo: null };
    await expect(first).resolves.toEqual(card);
    await expect(second).resolves.toEqual(card);
    expect(store.card()).toEqual(card);
    expect(store.status()).toBe('named');

    await expect(store.read()).resolves.toEqual(card);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('keeps a 204, a 404 and a 403 as no card, with no second read', async () => {
    for (const read of [noCard, refused(404), refused(403)]) {
      const { store, get } = setup(read);

      await expect(store.read()).resolves.toBeNull();
      expect(store.card()).toBeNull();
      expect(store.status()).toBe('none');
      await expect(store.read()).resolves.toBeNull();
      expect(get).toHaveBeenCalledTimes(1);
      TestBed.resetTestingModule();
    }
  });

  it('does not keep another failure: the next asker reads again', async () => {
    let calls = 0;
    const { store, get } = setup(() =>
      ++calls === 1 ? throwError(() => new HttpErrorResponse({ status: 500 })) : answered(NADA),
    );

    await expect(store.read()).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(store.status()).toBe('failed');
    expect(store.card()).toBeNull();

    await expect(store.read()).resolves.toEqual({
      firstName: 'Nada',
      lineOne: null,
      lineTwo: 'Strength first.',
    });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('forgets the card in the turn the space changes or the session ends, and drops a late reply', async () => {
    const reply = new Subject<HttpResponse<HouseCoachCardView>>();
    const { store, tenant, context, get } = setup(() => reply);

    const late = store.read();
    tenant.set('space-coach');
    TestBed.tick();
    reply.next(new HttpResponse({ status: 200, body: RAMI }));
    reply.complete();
    await late;
    expect(store.card()).toBeNull();
    expect(store.status()).toBe('idle');

    get.mockImplementation(() => answered(NADA));
    await expect(store.read()).resolves.toMatchObject({ firstName: 'Nada' });
    expect(store.card()).toMatchObject({ firstName: 'Nada' });

    context.invalidate();
    TestBed.tick();
    expect(store.card()).toBeNull();
    expect(store.status()).toBe('idle');
  });

  it('names nobody and reads nothing while no space is open', async () => {
    const { store, tenant, get } = setup(() => answered(RAMI));
    tenant.set(null);
    TestBed.tick();

    await expect(store.read()).resolves.toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('keeps nothing on the device', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const { store } = setup(() => answered(RAMI));
    await store.read();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('toHouseCoach', () => {
  it('keeps the name and the lines trimmed, an empty line as none', () => {
    expect(
      toHouseCoach({ firstName: ' Rami ', lineOne: '  ', lineTwo: ' Strength first. ' }),
    ).toEqual({ firstName: 'Rami', lineOne: null, lineTwo: 'Strength first.' });
  });

  it('names nobody with no card or an empty name', () => {
    expect(toHouseCoach(null)).toBeNull();
    expect(toHouseCoach(undefined)).toBeNull();
    expect(
      toHouseCoach({ firstName: '  ', lineOne: 'Personal trainer', lineTwo: null }),
    ).toBeNull();
  });
});
