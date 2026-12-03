import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthStore } from '../../core/auth/auth.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { checkInRoutes } from './checkins.routes';

@Component({ template: '' })
class Stub {}

const CLIENT = '0f8b6a52-58a8-4d6f-9c3e-6d1f0e2b7a11';
const ASSIGNMENT = '9a4c2e10-7b5d-4f8e-8a21-3c6b5d4e2f90';

/** Every page drawn as a stub, its guards kept: they are what decides where a typed address lands. */
const stubbed: Route[] = checkInRoutes.map((route) =>
  route.loadComponent
    ? { ...route, loadComponent: undefined, canDeactivate: [], component: Stub }
    : route,
);

async function landing(
  url: string,
  role: 'Owner' | 'Coach' | 'Client' | null = 'Coach',
  signedIn = true,
): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'checkins', children: stubbed },
        { path: 'clients', component: Stub },
        { path: 'clients/:clientId/checkins', component: Stub },
        { path: 'clients/:clientId/checkins/:assignmentId', component: Stub },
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

/** The old Client check-ins page (audit A14b): its bookmarks open the client's record. */
describe('the old Client check-ins address', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('opens the client’s Check-ins it named, or the check-in itself', async () => {
    expect(await landing(`/checkins/clients?clientId=${CLIENT}`)).toBe(
      `/clients/${CLIENT}/checkins`,
    );
    TestBed.resetTestingModule();
    expect(await landing(`/checkins/clients?clientId=${CLIENT}&assignmentId=${ASSIGNMENT}`)).toBe(
      `/clients/${CLIENT}/checkins/${ASSIGNMENT}`,
    );
  });

  it('opens Clients when it names no client, or something that is not one', async () => {
    expect(await landing('/checkins/clients')).toBe('/clients');
    TestBed.resetTestingModule();
    expect(await landing('/checkins/clients?clientId=..%2F..%2Fadmin')).toBe('/clients');
    TestBed.resetTestingModule();
    expect(await landing(`/checkins/clients?clientId=${CLIENT}&assignmentId=nope`)).toBe(
      `/clients/${CLIENT}/checkins`,
    );
  });
});

/** `/checkins` typed opens the reader's own page (trainee fix plan CX03b). */
describe('Check-ins, typed', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('opens a client’s own Check-ins', async () => {
    expect(await landing('/checkins', 'Client')).toBe('/checkins/me');
  });

  it('keeps Check-ins to review for the owner and a coach', async () => {
    expect(await landing('/checkins', 'Owner')).toBe('/checkins/review');
    TestBed.resetTestingModule();
    expect(await landing('/checkins', 'Coach')).toBe('/checkins/review');
  });

  it('sends someone with no role in the space to Today, as before', async () => {
    expect(await landing('/checkins', null)).toBe('/');
  });

  it('sends a visitor signed out to sign-in, to come back to /checkins and be chosen for then', async () => {
    expect(await landing('/checkins', null, false)).toBe('/auth/sign-in?returnUrl=%2Fcheckins');
  });
});
