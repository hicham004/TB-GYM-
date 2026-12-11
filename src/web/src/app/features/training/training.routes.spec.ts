import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientSelfProfile, TenantMembership } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { confirmSheetLeave } from '../../core/forms/leave-guard';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { trainingRoutes } from './training.routes';

@Component({ template: '' })
class Stub {}

type Role = 'Owner' | 'Coach' | 'Client' | null;

/** Every page drawn as a stub, its guards kept: they are what decides where a typed address lands. */
const stubbed: Route[] = trainingRoutes.map((route) =>
  route.loadComponent
    ? { ...route, loadComponent: undefined, canDeactivate: [], component: Stub }
    : route,
);

function setUp(
  role: Role,
  options: {
    house?: boolean;
    profile?: ClientSelfProfile | null;
    initialize?: () => Promise<void>;
    /** No one signed in, or a session that ended. */
    session?: 'none' | 'ended';
  } = {},
) {
  const membership =
    role === null
      ? undefined
      : ({
          tenantId: 'tenant-1',
          tenantName: 'Space',
          role,
          isHouse: options.house ?? false,
        } as TenantMembership);
  const read = vi.fn(() => Promise.resolve(options.profile ?? null));
  const initialize = vi.fn(options.initialize ?? (() => Promise.resolve()));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'training', children: stubbed },
        { path: 'auth/sign-in', component: Stub },
        { path: '', component: Stub },
      ]),
      {
        provide: AuthStore,
        useValue: {
          user: signal(options.session === 'none' ? null : { id: 'user-1' }),
          ended: signal(options.session === 'ended'),
          initialize,
        },
      },
      {
        provide: TenantStore,
        useValue: {
          selectedMembership: signal(membership),
          canCoach: signal(role === 'Owner' || role === 'Coach'),
          isOwner: signal(role === 'Owner'),
          isClient: signal(role === 'Client'),
        },
      },
      { provide: ClientSelfStore, useValue: { read } },
    ],
  });
  return { read, initialize };
}

async function landing(url: string): Promise<string> {
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  return TestBed.inject(Router).url;
}

/** Typed addresses open the reader's own page (trainee fix plan CX03b): no client lands on Today without a word. */
describe('Training, typed', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('opens a client’s own Training at /training, a coach’s client and a trainee of TB Gym alike', async () => {
    const { read } = setUp('Client');
    expect(await landing('/training')).toBe('/training/program');
    TestBed.resetTestingModule();
    setUp('Client', { house: true, profile: finishedProfile({ selfDirected: true }) });
    expect(await landing('/training')).toBe('/training/program');
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps Programs at /training and /training/programs for the owner and a coach', async () => {
    for (const role of ['Owner', 'Coach'] as const) {
      for (const url of ['/training', '/training/programs']) {
        const { read } = setUp(role, { house: true });
        expect(await landing(url), `${role} ${url}`).toBe('/training/programs');
        expect(read).not.toHaveBeenCalled();
        TestBed.resetTestingModule();
      }
    }
  });

  it('opens TB Gym’s programs at /training/programs for a self-directed trainee of the house, on Max too', async () => {
    setUp('Client', { house: true, profile: finishedProfile({ selfDirected: true }) });
    expect(await landing('/training/programs')).toBe('/training/house-programs');
    TestBed.resetTestingModule();
    setUp('Client', {
      house: true,
      profile: finishedProfile({ selfDirected: true, coachedByTheHouse: true }),
    });
    expect(await landing('/training/programs')).toBe('/training/house-programs');
  });

  it('opens Training at /training/programs for a coach’s client without asking for a profile', async () => {
    const { read } = setUp('Client', { house: false });
    expect(await landing('/training/programs')).toBe('/training/program');
    expect(read).not.toHaveBeenCalled();
  });

  it('opens Training at /training/programs for a client the house invited, and when the profile cannot be read', async () => {
    setUp('Client', { house: true, profile: finishedProfile({ selfDirected: false }) });
    expect(await landing('/training/programs')).toBe('/training/program');
    TestBed.resetTestingModule();
    const { read } = setUp('Client', { house: true, profile: null });
    expect(await landing('/training/programs')).toBe('/training/program');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('sends someone with no role in the space to Today, as before', async () => {
    setUp(null);
    expect(await landing('/training')).toBe('/');
    TestBed.resetTestingModule();
    setUp(null);
    expect(await landing('/training/programs')).toBe('/');
  });

  it('sends a visitor signed out to sign-in from /training, to come back there and be chosen for then', async () => {
    const { read } = setUp(null, { session: 'none' });
    expect(await landing('/training')).toBe('/auth/sign-in?returnUrl=%2Ftraining');
    expect(read).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    setUp('Client', { house: true, session: 'ended' });
    expect(await landing('/training')).toBe(
      '/auth/sign-in?returnUrl=%2Ftraining&reason=session-ended',
    );
  });

  it('waits for the session’s answer before it chooses', async () => {
    let answer!: () => void;
    const pending = new Promise<void>((resolve) => (answer = resolve));
    const { initialize } = setUp('Client', { initialize: () => pending });
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/training');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(initialize).toHaveBeenCalled();
    expect(TestBed.inject(Router).url).not.toBe('/training/program');
    answer();
    await navigation;
    expect(TestBed.inject(Router).url).toBe('/training/program');
  });

  it('opens a program’s page under the shelf for a client, and Today for anyone else (CX20b7)', async () => {
    const page = trainingRoutes.find((route) => route.path === 'house-programs/:listingId');
    expect(page?.title).toBe('Program | TB Gym');
    // Its start sheet asks before an unfinished sheet is left behind (CX20b8).
    expect(page?.canDeactivate).toEqual([confirmSheetLeave]);
    setUp('Client', { house: true, profile: finishedProfile({ selfDirected: true }) });
    expect(await landing('/training/house-programs/listing-1')).toBe(
      '/training/house-programs/listing-1',
    );
    TestBed.resetTestingModule();
    setUp('Coach', { house: true });
    expect(await landing('/training/house-programs/listing-1')).toBe('/');
  });
});
