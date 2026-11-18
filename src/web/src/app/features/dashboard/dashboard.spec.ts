import { HttpErrorResponse } from '@angular/common/http';
import { computed, signal } from '@angular/core';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { TenantMembership } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { settle, text } from '../../../testing/dom';
import { TrainApi } from '../train/train-api';
import { CLOSED_SIGN_UP, type TrainSignUp } from '../train/train.models';
import { Dashboard } from './dashboard';

// Monday 16 November 2026, 11:00 in Beirut.
const NOW = new Date('2026-11-16T09:00:00Z');

/** TB Gym's own space while a confirmed sign-up waits on a full week; the name is made up. */
const WAITING_FULL: TrainSignUp = {
  status: 'Full',
  workspaceName: 'Juniper Yard',
  timeZoneId: 'Asia/Beirut',
  minimumAge: 19,
  opensAgainOn: '2026-11-23',
  formStamp: null,
  caller: 'Waiting',
  waitingUntil: '2026-12-20',
};

const HOUSE = {
  tenantId: 'space-house',
  tenantName: 'Juniper Yard',
  tenantSlug: 'juniper-yard',
  role: 'Client',
  isHouse: true,
} as TenantMembership;

/**
 * Today as the dashboard draws it. `status` is what the sign-up read answers each time ('fails' for a read
 * that fails) and `after` the memberships a fresh read of them finds.
 */
async function render(
  memberships: TenantMembership[],
  selectedTenantId: string | null,
  roles: string[] = [],
  visit: {
    status?: TrainSignUp | 'fails' | (() => Observable<TrainSignUp>);
    after?: TenantMembership[];
  } = {},
) {
  const selected = signal(selectedTenantId);
  const all = signal(memberships);
  const selectedMembership = computed(() =>
    all().find((membership) => membership.tenantId === selected()),
  );
  const answer = visit.status ?? CLOSED_SIGN_UP;
  const status = vi.fn(
    typeof answer === 'function'
      ? answer
      : () =>
          answer === 'fails' ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(answer),
  );
  const user = signal<{ id: string; displayName: string; email: string; roles: string[] } | null>({
    id: 'user-1',
    displayName: 'Dana',
    email: 'dana@example.test',
    roles,
  });
  const tenants = {
    memberships: all,
    selectedTenantId: selected,
    selectedMembership,
    canCoach: computed(() => false),
    isOwner: computed(() => false),
    isClient: computed(() => false),
    load: vi.fn(() => {
      if (visit.after) all.set(visit.after);
      return Promise.resolve();
    }),
    select: vi.fn((tenantId: string | null) => selected.set(tenantId)),
  };
  await TestBed.configureTestingModule({
    imports: [Dashboard],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: { getClients: vi.fn(() => of([])), getInvitations: vi.fn(() => of([])) },
      },
      {
        provide: AuthStore,
        useValue: { user, ended: signal(false) },
      },
      { provide: TenantStore, useValue: tenants },
      { provide: TrainApi, useValue: { status, register: vi.fn() } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
    ],
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
  }).compileComponents();

  const fixture = TestBed.createComponent(Dashboard);
  await settle(fixture);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, status, tenants, user };
}

describe('Dashboard', () => {
  // The tab's visibility through the getter every page reads, restored after each test (one jsdom document
  // serves every spec file).
  let visibility: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    visibility = vi.spyOn(Document.prototype, 'visibilityState', 'get').mockReturnValue('visible');
  });

  afterEach(() => {
    visibility.mockRestore();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  /** The tab goes out of view or comes back. */
  async function tab(fixture: Parameters<typeof settle>[0], state: 'hidden' | 'visible') {
    visibility.mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(fixture);
  }

  it('explains plainly when the account has no workspace left', async () => {
    const { fixture, host } = await render([], null);

    expect(host.querySelector('[data-no-workspace]')).not.toBeNull();
    expect(text(fixture)).toContain('You are not part of a coaching space right now');
    expect(text(fixture)).toContain('ask your coach to send you a new invitation');
    expect(text(fixture)).not.toContain('No role here yet');
    expect(host.querySelector('[data-trainee-waiting]')).toBeNull();
  });

  it('still asks to pick a workspace when the account has some but none is selected', async () => {
    const membership = {
      tenantId: 'tenant-1',
      tenantName: 'Studio',
      role: 'Client',
    } as TenantMembership;
    const { fixture, host, status } = await render([membership], null);

    expect(host.querySelector('[data-no-workspace]')).toBeNull();
    expect(text(fixture)).toContain('Choose another coaching space to continue.');
    expect(status).not.toHaveBeenCalled();
  });

  it('offers a platform admin without a space the way to platform billing, as a kit button', async () => {
    const { host } = await render([], null, ['PlatformAdmin']);

    const link = host.querySelector<HTMLAnchorElement>('app-empty-state a.tb-button');
    expect(host.querySelector('app-empty-state h1')).not.toBeNull();
    expect(link?.textContent?.trim()).toBe('Open platform billing');
    expect(link?.getAttribute('href')).toBe('/admin/billing');
    expect(host.querySelector('.empty-state')).toBeNull();
  });

  it('offers no billing link to anyone else', async () => {
    const { host } = await render([], null);

    expect(host.querySelector('app-empty-state a')).toBeNull();
  });

  describe('with no space, TB Gym’s sign-up (T1b)', () => {
    it('shows a confirmed sign-up that waits for a place instead of telling the person to ask a coach', async () => {
      const { fixture, host, status } = await render([], null, [], { status: WAITING_FULL });

      expect(status).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-trainee-waiting]')?.getAttribute('data-status')).toBe(
        'Full',
      );
      expect(host.querySelector('h1')?.textContent?.trim()).toBe('Your place is waiting');
      expect(text(fixture)).toContain('Sign-up opens again on Monday.');
      expect(text(fixture)).toContain('We keep your sign-up until Sun 20 Dec.');
      expect(host.querySelector('[data-no-workspace]')).toBeNull();
      expect(text(fixture)).not.toContain('ask your coach');
    });

    it('keeps the old screen when the read fails, or names no waiting sign-up', async () => {
      for (const status of ['fails', { ...WAITING_FULL, caller: null }] as const) {
        const { host } = await render([], null, [], { status });

        expect(host.querySelector('[data-no-workspace]')).not.toBeNull();
        expect(host.querySelector('[data-trainee-waiting]')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('opens Today in TB Gym’s space when the read finds the place was given meanwhile', async () => {
      const { tenants } = await render([], null, [], {
        status: { ...WAITING_FULL, caller: 'Joined', waitingUntil: null },
        after: [HOUSE],
      });

      expect(tenants.load).toHaveBeenCalledTimes(1);
      expect(tenants.select).toHaveBeenCalledWith('space-house');
    });

    it('reads again when the person comes back to the tab, the memberships first', async () => {
      const { fixture, status, tenants } = await render([], null, [], { status: WAITING_FULL });

      await tab(fixture, 'hidden');
      expect(tenants.load).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledTimes(1);

      await tab(fixture, 'visible');
      expect(tenants.load).toHaveBeenCalledTimes(1);
      expect(status).toHaveBeenCalledTimes(2);
      expect(tenants.load.mock.invocationCallOrder[0]).toBeLessThan(
        status.mock.invocationCallOrder[1],
      );
    });

    it('stops there once the memberships hold a space: Today takes over', async () => {
      const { fixture, status, tenants } = await render([], null, [], {
        status: WAITING_FULL,
        after: [HOUSE],
      });

      await tab(fixture, 'visible');

      expect(tenants.load).toHaveBeenCalledTimes(1);
      expect(status).toHaveBeenCalledTimes(1);
    });

    it('reads nothing for an account that is signing out', async () => {
      const { fixture, host, status, user } = await render([], null, [], { status: WAITING_FULL });
      status.mockClear();

      user.set(null);
      await settle(fixture);
      await tab(fixture, 'visible');

      expect(host.querySelector('app-no-space')).toBeNull();
      expect(status).not.toHaveBeenCalled();
    });

    it('changes nothing when a read that says the place was given comes back after signing out', async () => {
      const reply = new Subject<TrainSignUp>();
      const { fixture, tenants, user } = await render([], null, [], { status: () => reply });

      user.set(null);
      reply.next({ ...WAITING_FULL, caller: 'Joined', waitingUntil: null });
      reply.complete();
      await settle(fixture);

      expect(tenants.load).not.toHaveBeenCalled();
      expect(tenants.select).not.toHaveBeenCalled();
    });
  });
});
