import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormerClientsApi } from './former-clients-api';
import type { CoachClientDetails } from '../../core/api/api.models';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { installDialogSupport } from '../../../testing/dialog';
import { fill, formSummary, press, settle, text } from '../../../testing/dom';
import { provideEmailDelivery } from '../../../testing/email-delivery';
import { ClientRelease } from './client-release';

let uninstallDialog: () => void = () => undefined;

const client = {
  id: 'client-1',
  firstName: 'Sam',
  lastName: 'Saad',
  version: 7,
  release: null,
} as CoachClientDetails;

const released = {
  ...client,
  version: 8,
  release: {
    releasedAtUtc: '2026-09-23T11:00:00Z',
    reason: 'Moved away',
    releasedByName: 'Olivia Owner',
  },
} as CoachClientDetails;

@Component({
  imports: [ClientRelease],
  template: `<app-client-release [client]="client()" (released)="done.push($event)" />`,
})
class Host {
  readonly client = signal(client);
  readonly done: CoachClientDetails[] = [];
}

async function render(releaseClient = vi.fn(() => of(released)), emailOff = false) {
  await TestBed.configureTestingModule({
    imports: [Host],
    providers: [
      { provide: FormerClientsApi, useValue: { releaseClient } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-1') } },
      provideEmailDelivery(emailOff),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(Host);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, releaseClient };
}

describe('ClientRelease', () => {
  beforeEach(() => {
    uninstallDialog = installDialogSupport();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    uninstallDialog();
  });

  it('says what a release does before anything is sent', async () => {
    const { fixture, host, releaseClient } = await render();

    press(host, 'End coaching');
    await settle(fixture);

    expect(host.querySelector('dialog')?.open).toBe(true);
    expect(text(fixture)).toContain('End coaching with Sam Saad?');
    expect(text(fixture)).toContain('They lose access right away');
    expect(text(fixture)).toContain('with no refund');
    expect(text(fixture)).toContain("You can't undo this");
    expect(releaseClient).not.toHaveBeenCalled();
  });

  it('promises the goodbye email only where this server sends email', async () => {
    const on = await render();
    press(on.host, 'End coaching');
    await settle(on.fixture);
    expect(text(on.fixture)).toContain('we email them that their coaching has ended');
    expect(text(on.fixture)).toContain('It is not included in the email.');
    TestBed.resetTestingModule();

    // Audit LOST-1: with email off, nobody is told they will be emailed.
    const off = await render(undefined, true);
    press(off.host, 'End coaching');
    await settle(off.fixture);
    expect(text(off.fixture)).toContain(
      'Email is off on this server, so nobody emails them that their coaching has ended.',
    );
    expect(text(off.fixture)).not.toContain('we email them');
    expect(text(off.fixture)).toContain('Only your team sees this. Up to 500 characters.');
    expect(text(off.fixture)).not.toContain('included in the email');
  });

  it('removes a trainee from TB Gym, in their words, with email on or off (T15)', async () => {
    const asTrainee = async (emailOff: boolean) => {
      const rendered = await render(undefined, emailOff);
      rendered.fixture.componentInstance.client.set({ ...client, trainee: true });
      await settle(rendered.fixture);
      press(rendered.host, 'Remove from TB Gym');
      await settle(rendered.fixture);
      return rendered;
    };

    const on = await asTrainee(false);
    expect(on.host.querySelector('dialog')?.open).toBe(true);
    expect(text(on.fixture)).toContain('Remove Sam Saad from TB Gym?');
    expect(text(on.fixture)).toContain('we email them that their access has ended');
    expect(text(on.fixture)).toContain(
      "They can't sign up again by themselves, but you can invite them back later.",
    );
    expect(text(on.fixture)).not.toContain('End coaching');
    press(on.host, 'Remove permanently');
    await settle(on.fixture);
    expect(text(on.fixture)).toContain('Write why they are removed. Only your team sees it.');
    expect(on.releaseClient).not.toHaveBeenCalled();
    fill(on.host, 'Reason', 'Asked to leave');
    await settle(on.fixture);
    press(on.host, 'Remove permanently');
    await settle(on.fixture);
    expect(on.releaseClient).toHaveBeenCalledWith('client-1', 'Asked to leave', 7);

    TestBed.resetTestingModule();
    const off = await asTrainee(true);
    expect(text(off.fixture)).toContain(
      'Email is off on this server, so nobody emails them that their access has ended.',
    );
    expect(text(off.fixture)).not.toContain('we email them');
  });

  it('requires a reason, says so under the box and puts the cursor there (COACH-15)', async () => {
    const { fixture, host, releaseClient } = await render();

    press(host, 'End coaching');
    await settle(fixture);
    const box = host.querySelector<HTMLTextAreaElement>('textarea')!;
    // Nothing is said before the first press.
    expect(box.getAttribute('aria-invalid')).toBeNull();
    fill(host, 'Reason', '   ');
    press(host, 'End coaching permanently');
    await settle(fixture);

    expect(releaseClient).not.toHaveBeenCalled();
    expect(host.querySelector('dialog')?.open).toBe(true);
    expect(text(fixture)).toContain('Write why coaching ends. Only your team sees it.');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(box);

    // Typing a reason takes the message away, and the release goes.
    fill(host, 'Reason', 'Moved away');
    await settle(fixture);
    expect(text(fixture)).not.toContain('Write why coaching ends.');
    press(host, 'End coaching permanently');
    await settle(fixture);
    expect(releaseClient).toHaveBeenCalledWith('client-1', 'Moved away', 7);
  });

  it('refuses a reason over 500 characters in words, before sending it', async () => {
    const { fixture, host, releaseClient } = await render();

    press(host, 'End coaching');
    await settle(fixture);
    fill(host, 'Reason', 'x'.repeat(501));
    press(host, 'End coaching permanently');
    await settle(fixture);

    expect(releaseClient).not.toHaveBeenCalled();
    expect(text(fixture)).toContain('Keep it to 500 characters.');
  });

  it('releases with the trimmed reason and the version it was shown, then hands back the record', async () => {
    const { fixture, host, releaseClient } = await render();

    press(host, 'End coaching');
    await settle(fixture);
    fill(host, 'Reason', '  Moved away  ');
    press(host, 'End coaching permanently');
    await settle(fixture);

    expect(releaseClient).toHaveBeenCalledWith('client-1', 'Moved away', 7);
    expect(fixture.componentInstance.done.map((item) => item.release?.reason)).toEqual([
      'Moved away',
    ]);
    expect(host.querySelector('dialog')?.open).toBe(false);
  });

  it('keeps the dialog open and explains a refusal', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'concurrency_conflict',
        message: 'The client profile was changed by another request.',
      },
    });
    const { fixture, host } = await render(vi.fn(() => throwError(() => refusal)));

    press(host, 'End coaching');
    await settle(fixture);
    fill(host, 'Reason', 'Moved away');
    expect(formSummary(host).textContent?.trim()).toBe('');
    press(host, 'End coaching permanently');
    await settle(fixture);

    expect(host.querySelector('dialog')?.open).toBe(true);
    expect(formSummary(host).textContent?.trim()).not.toBe('');
    // The refusal is read where the coach is: the summary takes focus.
    expect(document.activeElement).toBe(formSummary(host));
    expect(fixture.componentInstance.done).toEqual([]);
  });
});
