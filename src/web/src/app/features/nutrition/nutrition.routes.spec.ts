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
import { nutritionRoutes } from './nutrition.routes';

@Component({ template: '' })
class Stub {}

/** Every page drawn as a stub, its guards kept: they are what decides where a typed address lands. */
const stubbed: Route[] = nutritionRoutes.map((route) =>
  route.loadComponent
    ? { ...route, loadComponent: undefined, canDeactivate: [], component: Stub }
    : route,
);

/** Who reads, for a client of TB Gym's own space (CX17b1): the profile's answer, or a failed read (null). */
let profile: Partial<ClientSelfProfile> | null = null;
let house = false;
const read = vi.fn(async () => profile as ClientSelfProfile | null);

async function landing(
  role: 'Owner' | 'Coach' | 'Client' | null,
  url: string,
  signedIn = true,
): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'nutrition', children: stubbed },
        { path: 'food', component: Stub },
        { path: 'auth/sign-in', component: Stub },
        { path: '', component: Stub },
      ]),
      { provide: ClientSelfStore, useValue: { read } },
      {
        provide: AuthStore,
        useValue: {
          user: signal(signedIn ? { id: 'user-1' } : null),
          ended: signal(false),
          initialize: () => Promise.resolve(),
        },
      },
      {
        provide: TenantStore,
        useValue: {
          canCoach: signal(role === 'Owner' || role === 'Coach'),
          isOwner: signal(role === 'Owner'),
          isClient: signal(role === 'Client'),
          selectedMembership: signal({ isHouse: house }),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  return TestBed.inject(Router).url;
}

/** `/nutrition` typed opens the reader's own page (trainee fix plan CX03b). */
describe('Nutrition, typed', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    profile = null;
    house = false;
    read.mockClear();
  });

  it('opens Meals for a coach’s client, never asking for a profile', async () => {
    expect(await landing('Client', '/nutrition')).toBe('/nutrition/today');
    expect(read).not.toHaveBeenCalled();
  });

  // The trainee fix plan's CX17b1: a trainee of TB Gym's own space has Food in place of Nutrition.
  it('opens Food for a trainee of TB Gym’s own space, Max’s included', async () => {
    house = true;
    for (const who of [TRAINEE_PROFILE, MAX_TRAINEE_PROFILE]) {
      profile = who;
      expect(await landing('Client', '/nutrition')).toBe('/food');
      TestBed.resetTestingModule();
    }
  });

  it('opens Meals for a client of TB Gym’s own space it invited, and when the profile could not be read', async () => {
    house = true;
    profile = { selfDirected: false, coachedByTheHouse: false };
    expect(await landing('Client', '/nutrition')).toBe('/nutrition/today');
    TestBed.resetTestingModule();
    profile = null;
    expect(await landing('Client', '/nutrition')).toBe('/nutrition/today');
  });

  it('keeps Meals itself for a trainee who types it: Max’s card opens it', async () => {
    house = true;
    profile = MAX_TRAINEE_PROFILE;
    expect(await landing('Client', '/nutrition/today')).toBe('/nutrition/today');
  });

  it('keeps Meal plans for the owner and a coach', async () => {
    expect(await landing('Owner', '/nutrition')).toBe('/nutrition/plans');
    TestBed.resetTestingModule();
    expect(await landing('Coach', '/nutrition')).toBe('/nutrition/plans');
  });

  it('sends someone with no role in the space to Today, as before', async () => {
    expect(await landing(null, '/nutrition')).toBe('/');
  });

  it('sends a visitor signed out to sign-in, to come back to /nutrition and be chosen for then', async () => {
    expect(await landing(null, '/nutrition', false)).toBe('/auth/sign-in?returnUrl=%2Fnutrition');
  });
});
