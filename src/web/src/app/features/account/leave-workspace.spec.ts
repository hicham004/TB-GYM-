import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientAccessStore, type ClientAccessStatus } from '../../core/access/client-access.store';
import { ApiClient } from '../../core/api/api-client';
import type { FeatureAccessReason } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { fill, press, settle } from '../../../testing/dom';
import { fakeClientAccess } from '../../../testing/today-fixtures';
import { LeaveWorkspace } from './leave-workspace';
import { LeaveWorkspaceApi } from './leave-workspace-api';

async function render(
  role: 'Owner' | 'Coach' | 'Client',
  leaveApi: Partial<LeaveWorkspaceApi> = {},
  options: {
    /** TB Gym's own space, as the server marks it (T3). */
    isHouse?: boolean;
    /** Every feature's reason, as the client's own access read gives it once loaded. */
    reason?: FeatureAccessReason;
    access?: ClientAccessStatus;
    /** Another membership beside the open one, e.g. a coach of another space who trains with TB Gym. */
    elsewhere?: 'Owner' | 'Coach' | 'Client';
    /** The account's own roles, e.g. PlatformAdmin. */
    accountRoles?: string[];
  } = {},
) {
  const load = vi.fn(() => Promise.resolve());
  const api = {
    resignFromTeam: vi.fn(() => of(undefined)),
    leaveAsClient: vi.fn(() => of(undefined)),
    ...leaveApi,
  };
  const open = options.isHouse
    ? { tenantId: 'tenant-house', tenantName: 'TB Gym coaching space', role, isHouse: true }
    : { tenantId: 'tenant-1', tenantName: 'Cedar Gym', role };
  await TestBed.configureTestingModule({
    imports: [LeaveWorkspace],
    providers: [
      provideRouter([]),
      { provide: LeaveWorkspaceApi, useValue: api },
      {
        provide: ApiClient,
        useValue: { getSelfProfile: vi.fn(() => of({ id: 'client-1', version: 4 })) },
      },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: AuthStore,
        useValue: { user: signal({ id: 'user-1', roles: options.accountRoles ?? [] }) },
      },
      {
        provide: ClientAccessStore,
        useValue: fakeClientAccess(
          options.reason === undefined
            ? {}
            : {
                Training: options.reason,
                Nutrition: options.reason,
                CheckIns: options.reason,
                Messaging: options.reason,
                ResourceLibrary: options.reason,
              },
          options.access ?? 'loaded',
        ),
      },
      {
        provide: TenantStore,
        useValue: {
          selectedMembership: signal(open),
          memberships: signal(
            options.elsewhere
              ? [
                  open,
                  { tenantId: 'tenant-2', tenantName: 'Beirut Barbell', role: options.elsewhere },
                ]
              : [open],
          ),
          load,
        },
      },
    ],
  }).compileComponents();

  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LeaveWorkspace);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, api, load, navigate };
}

/** The dialog, which the CDK draws outside the page. */
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
/** The dialog's footer buttons, in their order on screen. */
const footerButtons = () => [
  ...(dialog()?.querySelectorAll<HTMLButtonElement>('.tb-modal__footer button') ?? []),
];
const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe('LeaveWorkspace', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('offers nothing to the owner, since a workspace always has one', async () => {
    const { host } = await render('Owner');

    expect(host.querySelector('section')).toBeNull();
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });

  it('lets a coach resign, then reloads the workspaces and goes home', async () => {
    const { fixture, host, api, load, navigate } = await render('Coach');

    expect(host.textContent).toContain('Leave Cedar Gym');
    // A leaving coach's clients wait for a coach (N9d1b); the owner never gets them by default.
    expect(squash(host.textContent)).toContain(
      'Stop coaching at Cedar Gym. Your clients wait until the owner gives them a new coach.',
    );
    press(host, 'Leave Cedar Gym');
    await settle(fixture);
    expect(dialog()?.querySelector('h2')?.textContent?.trim()).toBe('Leave Cedar Gym?');
    expect(squash(dialog()?.textContent)).toContain(
      'You lose access right away. Your clients wait for a coach, and so will anyone who accepts a client invitation you sent. The owner is told, so they can give each one a coach. The owner can invite you back later.',
    );
    expect(dialog()?.textContent).not.toContain('move to the owner');
    expect(dialog()?.querySelector('textarea')).toBeNull();
    press(dialog()!, 'Leave permanently');
    await settle(fixture);

    expect(api.resignFromTeam).toHaveBeenCalledTimes(1);
    expect(api.leaveAsClient).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('lets a client leave with an optional reason and their current profile version', async () => {
    const { fixture, host, api } = await render('Client');

    press(host, 'Leave Cedar Gym');
    await settle(fixture);
    expect(dialog()?.textContent).toContain('including your history there');
    fill(dialog()!, 'Reason (optional)', '  Moving abroad  ');
    await settle(fixture);
    press(dialog()!, 'Leave permanently');
    await settle(fixture);

    expect(api.leaveAsClient).toHaveBeenCalledWith('Moving abroad', 4);
    expect(api.resignFromTeam).not.toHaveBeenCalled();
  });

  it('tells a coach’s client what leaving their coach’s space means, as before', async () => {
    const { fixture, host } = await render('Client');

    expect(host.querySelector('#leave-heading')?.textContent?.trim()).toBe('Leave Cedar Gym');
    expect(squash(host.querySelector('.quiet')?.textContent)).toBe(
      'Stop being a client of Cedar Gym. Your TB Gym account and your other coaches aren’t affected.',
    );
    press(host, 'Leave Cedar Gym');
    await settle(fixture);
    expect(dialog()?.querySelector('h2')?.textContent?.trim()).toBe('Leave Cedar Gym?');
    expect(squash(dialog()?.querySelector('.message')?.textContent)).toBe(
      'You lose access right away, including your history there. Your open plans and programs are closed, with no refund. Cedar Gym keeps your record and can invite you back later as a new client. You can’t undo this.',
    );
    expect(squash(dialog()?.querySelector('.tb-field__support')?.textContent)).toBe(
      'The owner will see this. Up to 500 characters.',
    );
    // Leaving stays the filled button, Stay the quiet one, with no danger colour.
    const [stay, leave] = footerButtons();
    expect(stay.textContent?.trim()).toBe('Stay');
    expect(stay.classList).toContain('tb-button--text');
    expect(leave.textContent?.trim()).toBe('Leave permanently');
    expect(leave.classList).toContain('tb-button--filled');
    expect(leave.classList).not.toContain('leave-danger');
  });

  describe('leaving TB Gym’s own space (T3, CX03b2)', () => {
    // TB Gym's own name, whatever the space's stored one ('TB Gym coaching space' here).
    const HOUSE_LEAVE = 'Leave TB Gym';
    const opening = async (
      fixture: Awaited<ReturnType<typeof render>>['fixture'],
      host: HTMLElement,
    ) => {
      press(host, HOUSE_LEAVE);
      await settle(fixture);
      return squash(dialog()?.querySelector('.message')?.textContent);
    };

    it('says TB Gym’s words, and that they may sign up again as a new person', async () => {
      const { fixture, host, api } = await render('Client', {}, { isHouse: true });

      expect(squash(host.querySelector('.quiet')?.textContent)).toBe(
        'Stop training with TB Gym. Your account and any coach you have aren’t affected. To erase your details too, close your account on Me.',
      );
      expect(await opening(fixture, host)).toBe(
        'You lose access right away to the workouts and records you logged here. Any paid plan ends with no refund, and so does any program you follow. TB Gym keeps your record. You can sign up again later, as a new person. You can’t undo this.',
      );
      // The reason and the call are a client's, as anywhere.
      expect(dialog()!.querySelector('textarea')).not.toBeNull();
      press(dialog()!, 'Leave permanently');
      await settle(fixture);
      expect(api.leaveAsClient).toHaveBeenCalledWith(null, 4);
    });

    it('points to closing on Me only for someone Me lets close their account', async () => {
      const stop =
        'Stop training with TB Gym. Your account and any coach you have aren’t affected.';
      // A coach of another space who trains with TB Gym: Me offers no closing, so none is pointed to.
      const coaching = await render('Client', {}, { isHouse: true, elsewhere: 'Coach' });
      expect(squash(coaching.host.querySelector('.quiet')?.textContent)).toBe(stop);
      expect(squash(coaching.host.querySelector('h2')?.textContent)).toBe('Leave TB Gym');
      TestBed.resetTestingModule();

      const admin = await render('Client', {}, { isHouse: true, accountRoles: ['PlatformAdmin'] });
      expect(squash(admin.host.querySelector('.quiet')?.textContent)).toBe(stop);
      TestBed.resetTestingModule();

      // A client of another space too still closes on Me.
      const client = await render('Client', {}, { isHouse: true, elsewhere: 'Client' });
      expect(squash(client.host.querySelector('.quiet')?.textContent)).toBe(
        `${stop} To erase your details too, close your account on Me.`,
      );
    });

    it('promises only the house’s invitation while it blocks their access (CLI-009)', async () => {
      const { fixture, host } = await render(
        'Client',
        {},
        {
          isHouse: true,
          reason: 'RelationshipBlocked',
        },
      );

      expect(await opening(fixture, host)).toBe(
        'You lose access right away to the workouts and records you logged here. Any paid plan ends with no refund, and so does any program you follow. TB Gym keeps your record and can invite you back later. You can’t undo this.',
      );
      expect(dialog()?.textContent).not.toContain('sign up again');
    });

    it('names TB Gym in the heading, the button, the dialog’s title and the reason’s help', async () => {
      const { fixture, host } = await render('Client', {}, { isHouse: true });

      expect(host.querySelector('#leave-heading')?.textContent?.trim()).toBe('Leave TB Gym');
      expect(host.querySelector('[data-leave]')?.textContent?.trim()).toBe('Leave TB Gym');
      expect(host.textContent).not.toContain('TB Gym coaching space');
      await opening(fixture, host);
      expect(dialog()?.querySelector('h2')?.textContent?.trim()).toBe('Leave TB Gym?');
      expect(squash(dialog()?.querySelector('.tb-field__support')?.textContent)).toBe(
        'TB Gym will see this. Up to 500 characters.',
      );
      expect(dialog()?.textContent).not.toContain('The owner will see this');
    });

    it('fills Stay and outlines Leave permanently in the danger colour, as closing an account does', async () => {
      const { fixture, host } = await render('Client', {}, { isHouse: true });

      await opening(fixture, host);
      const buttons = footerButtons();
      expect(buttons.map((button) => button.textContent?.trim())).toEqual([
        'Stay',
        'Leave permanently',
      ]);
      expect(buttons[0].classList).toContain('tb-button--filled');
      expect(buttons[0].type).toBe('button');
      expect(buttons[1].classList).toContain('tb-button--outlined');
      expect(buttons[1].classList).toContain('leave-danger');
      expect(buttons[1].classList).not.toContain('tb-button--filled');
      expect(buttons[1].type).toBe('submit');
    });

    it('promises only the house’s invitation, true for anyone, while their access is unread', async () => {
      for (const access of ['loading', 'failed'] as const) {
        const { fixture, host } = await render('Client', {}, { isHouse: true, access });

        expect(await opening(fixture, host)).toContain(
          'TB Gym keeps your record and can invite you back later.',
        );
        expect(dialog()?.textContent).not.toContain('sign up again');
        document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
        TestBed.resetTestingModule();
      }
    });

    it('keeps the coach’s words for a member of the house’s team', async () => {
      const { fixture, host } = await render('Coach', {}, { isHouse: true });

      expect(host.querySelector('#leave-heading')?.textContent?.trim()).toBe(
        'Leave TB Gym coaching space',
      );
      expect(squash(host.querySelector('.quiet')?.textContent)).toBe(
        'Stop coaching at TB Gym coaching space. Your clients wait until the owner gives them a new coach.',
      );
      press(host, 'Leave TB Gym coaching space');
      await settle(fixture);
      expect(dialog()?.querySelector('h2')?.textContent?.trim()).toBe(
        'Leave TB Gym coaching space?',
      );
      const [stay, leave] = footerButtons();
      expect(stay.classList).toContain('tb-button--text');
      expect(leave.classList).toContain('tb-button--filled');
      expect(leave.classList).not.toContain('leave-danger');
    });
  });

  it('sends no reason when the client gives none', async () => {
    const { fixture, host, api } = await render('Client');

    press(host, 'Leave Cedar Gym');
    await settle(fixture);
    press(dialog()!, 'Leave permanently');
    await settle(fixture);

    expect(api.leaveAsClient).toHaveBeenCalledWith(null, 4);
  });

  it('keeps the dialog open and explains a refusal', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { code: 'concurrency_conflict', message: 'Changed.' },
    });
    const { fixture, host, load } = await render('Client', {
      leaveAsClient: vi.fn(() => throwError(() => refusal)),
    });

    press(host, 'Leave Cedar Gym');
    await settle(fixture);
    press(dialog()!, 'Leave permanently');
    await settle(fixture);

    expect(dialog()).not.toBeNull();
    expect(dialog()!.querySelector('[role="alert"]')?.textContent?.trim()).toBe('Changed.');
    expect(load).not.toHaveBeenCalled();
  });

  it('lets the person stay without sending anything', async () => {
    const { fixture, host, api } = await render('Coach');

    press(host, 'Leave Cedar Gym');
    await settle(fixture);
    press(dialog()!, 'Stay');
    await settle(fixture);

    expect(dialog()).toBeNull();
    expect(api.resignFromTeam).not.toHaveBeenCalled();
  });
});
