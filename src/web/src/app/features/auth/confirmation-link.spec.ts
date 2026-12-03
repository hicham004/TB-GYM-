import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfirmationLinkRequest } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { fill, press, settle } from '../../../testing/dom';
import { ConfirmationLink } from './confirmation-link';
import { ConfirmationLinkApi } from './confirmation-link-sender';

async function render() {
  const request = vi.fn((body: ConfirmationLinkRequest) => {
    void body;
    return of({ message: 'queued', developmentActionUrl: null, emailAvailable: true });
  });
  await TestBed.configureTestingModule({
    imports: [ConfirmationLink],
    providers: [
      provideRouter([]),
      { provide: ConfirmationLinkApi, useValue: { request } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ConfirmationLink);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, request };
}

describe('ConfirmationLink', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('sends the email typed and keeps the form, with the one answer under it in focus', async () => {
    const { fixture, host, request } = await render();

    fill(host, 'Email', ' nour@example.test ');
    press(host, 'Send the link again');
    await settle(fixture);

    expect(request).toHaveBeenCalledWith({ email: 'nour@example.test', userId: null });
    const line = host.querySelector<HTMLElement>('[role="status"]');
    expect(line?.textContent?.trim()).toBe(
      'If that account is still waiting to be confirmed, a new link is on its way. It works for one day.',
    );
    expect(document.activeElement).toBe(line);
    expect(host.querySelector('input[type="email"]')).not.toBeNull();
    // The button rests two minutes, the server's spacing, with the time left on itself (CX07b), hidden from a
    // screen reader, which hears the name and that it is unavailable.
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(submit.disabled).toBe(true);
    // Real timers: a second may pass before the read, so the clock is matched, not pinned.
    expect(submit.textContent?.replace(/\s+/g, ' ').trim()).toMatch(
      /^Send the link again in [12]:\d\d$/,
    );
    expect(submit.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toMatch(
      /^in [12]:\d\d$/,
    );
  });

  it('sends nothing for an address that is not one, and says why', async () => {
    const { fixture, host, request } = await render();

    fill(host, 'Email', 'not-an-address');
    press(host, 'Send the link again');
    await settle(fixture);

    expect(request).not.toHaveBeenCalled();
    expect(host.querySelector('#confirmation-link-summary')?.textContent).toContain(
      'Enter an email address in the format name@example.com.',
    );
  });

  it('leads back to sign-in', async () => {
    const { host } = await render();

    const back = [...host.querySelectorAll('a')].find(
      (link) => link.textContent?.trim() === 'Return to sign in',
    );
    expect(back?.getAttribute('href')).toBe('/auth/sign-in');
  });
});
