import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientSelfProfile } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { MAX_TRAINEE_PROFILE, TRAINEE_PROFILE } from '../../../testing/client-dock-fakes';
import { foodRoutes } from './food.routes';

@Component({ template: '' })
class Stub {}

/** Food drawn as a stub, its guard kept: it decides who opens it. */
const stubbed: Route[] = foodRoutes.map((route) => ({
  ...route,
  loadComponent: undefined,
  canDeactivate: [],
  component: Stub,
}));

let profile: Partial<ClientSelfProfile> | null = null;
const read = vi.fn(async () => profile as ClientSelfProfile | null);

async function landing(role: 'Owner' | 'Coach' | 'Client' | null, house: boolean): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'food', children: stubbed },
        { path: 'nutrition/today', component: Stub },
        { path: 'nutrition/plans', component: Stub },
        { path: '', component: Stub },
      ]),
      { provide: ClientSelfStore, useValue: { read } },
      {
        provide: AuthStore,
        useValue: {
          user: signal({ id: 'user-1' }),
          ended: signal(false),
          initialize: () => Promise.resolve(),
        },
      },
      {
        provide: TenantStore,
        useValue: {
          canCoach: signal(role === 'Owner' || role === 'Coach'),
          isClient: signal(role === 'Client'),
          selectedMembership: signal({ isHouse: house }),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/food');
  return TestBed.inject(Router).url;
}

/** The trainee fix plan's CX17b1: Food is a trainee's of TB Gym's own space alone. */
describe('Food’s door', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    profile = null;
    read.mockClear();
  });

  it('opens for a trainee of TB Gym’s own space, on Free, Pro or Max', async () => {
    for (const who of [TRAINEE_PROFILE, MAX_TRAINEE_PROFILE]) {
      profile = who;
      expect(await landing('Client', true)).toBe('/food');
      TestBed.resetTestingModule();
    }
  });

  it('sends a coach’s client to Meals, never asking for a profile', async () => {
    profile = TRAINEE_PROFILE;
    expect(await landing('Client', false)).toBe('/nutrition/today');
    expect(read).not.toHaveBeenCalled();
  });

  it('sends a client the house invited, and one whose profile could not be read, to Meals', async () => {
    profile = { selfDirected: false, coachedByTheHouse: false };
    expect(await landing('Client', true)).toBe('/nutrition/today');
    TestBed.resetTestingModule();
    profile = null;
    expect(await landing('Client', true)).toBe('/nutrition/today');
    TestBed.resetTestingModule();
    read.mockRejectedValueOnce(new Error('offline'));
    expect(await landing('Client', true)).toBe('/nutrition/today');
  });

  it('sends the staff to Meal plans, and someone with no role to Today', async () => {
    expect(await landing('Owner', true)).toBe('/nutrition/plans');
    TestBed.resetTestingModule();
    expect(await landing('Coach', false)).toBe('/nutrition/plans');
    TestBed.resetTestingModule();
    expect(await landing(null, true)).toBe('/');
    expect(read).not.toHaveBeenCalled();
  });
});
