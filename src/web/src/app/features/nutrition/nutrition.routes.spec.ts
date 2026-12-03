import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthStore } from '../../core/auth/auth.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { nutritionRoutes } from './nutrition.routes';

@Component({ template: '' })
class Stub {}

/** Every page drawn as a stub, its guards kept: they are what decides where a typed address lands. */
const stubbed: Route[] = nutritionRoutes.map((route) =>
  route.loadComponent
    ? { ...route, loadComponent: undefined, canDeactivate: [], component: Stub }
    : route,
);

async function landing(
  role: 'Owner' | 'Coach' | 'Client' | null,
  url: string,
  signedIn = true,
): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'nutrition', children: stubbed },
        { path: 'auth/sign-in', component: Stub },
        { path: '', component: Stub },
      ]),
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
  afterEach(() => TestBed.resetTestingModule());

  it('opens Meals for a client', async () => {
    expect(await landing('Client', '/nutrition')).toBe('/nutrition/today');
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
