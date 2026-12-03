import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { EmailActionResponse } from '../../core/api/api.models';
import { CsrfService } from '../../core/security/csrf.service';
import { button, fill, press, query, settle } from '../../../testing/dom';
import { ForgotPassword } from './forgot-password';

const SENT: EmailActionResponse = {
  message: 'If that address has an account, a reset link is on its way.',
  developmentActionUrl: null,
  emailAvailable: true,
};

async function render(api: Partial<ApiClient> = {}) {
  await TestBed.configureTestingModule({
    imports: [ForgotPassword],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: { forgotPassword: vi.fn(() => of(SENT)), ...api } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ForgotPassword);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, api: TestBed.inject(ApiClient) };
}

describe('ForgotPassword', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /** The only recovery path for a locked-out user, and a one-field form has nothing to hide a
   * broken binding behind: an unwired input leaves the button live and the request unsent. */
  it('requests a reset for the address that was typed', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Email', 'coach@example.test');
    await settle(fixture);

    expect(button(host, 'Send reset link').disabled).toBe(false);
    press(host, 'Send reset link');
    await settle(fixture);

    expect(api.forgotPassword).toHaveBeenCalledWith('coach@example.test');
  });

  it('replaces the form with its own answer, the same for every address, naming the address typed (CX07b)', async () => {
    const { fixture, host } = await render();

    fill(host, 'Email', ' coach@example.test ');
    await settle(fixture);
    press(host, 'Send reset link');
    await settle(fixture);

    expect(host.textContent).toContain('Check your email');
    // The answer replaces the form and its focused button; the focus follows, so the words are read out.
    expect(document.activeElement?.textContent?.trim()).toBe('Check your email');
    const answer = query(host, '[data-recovery-answer]');
    expect(answer.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'If there’s a TB Gym account for coach@example.test, a link is on its way: to choose a new password, or to finish signing up if you haven’t yet. It works for one day.',
    );
    expect(answer.querySelector('bdi')?.textContent).toBe('coach@example.test');
    expect(host.textContent).toContain('Not there after a minute? Look in Spam or Promotions.');
    // The server's sentence stays in the API; the page words its own.
    expect(host.textContent).not.toContain('If that address has an account');
    // The wording must not confirm whether the address exists, and the form is not re-offered.
    expect(host.querySelector('button[type="submit"]')).toBeNull();
  });

  it('says plainly that no reset link can come when this server sends no email', async () => {
    const { fixture, host } = await render({
      forgotPassword: vi.fn(() =>
        of({
          message: 'Email is off on this server, so no reset instructions can be sent.',
          developmentActionUrl: null,
          emailAvailable: false,
        }),
      ),
    });

    fill(host, 'Email', 'coach@example.test');
    await settle(fixture);
    press(host, 'Send reset link');
    await settle(fixture);

    // Audit LOST-1: the same answer for every address, and no promise of an email.
    const notice = query(host, '[role="status"]');
    expect(notice.textContent).toContain('Email is off on this server');
    expect(notice.textContent).toContain(
      'This server sends no email, so it can’t send you a reset link. Your password hasn’t changed.',
    );
    expect(notice.textContent).not.toContain('Check your email');
  });

  it('does not send a request for an address that is not an address', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Email', 'not-an-email');
    await settle(fixture);
    press(host, 'Send reset link');
    await settle(fixture);

    expect(api.forgotPassword).not.toHaveBeenCalled();
  });

  it('keeps the form available when the request fails', async () => {
    const { fixture, host } = await render({
      forgotPassword: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
    });

    fill(host, 'Email', 'coach@example.test');
    await settle(fixture);
    press(host, 'Send reset link');
    await settle(fixture);

    expect(query(host, '[role="alert"]').textContent).toContain(
      'The reset request could not be sent.',
    );
    expect(host.querySelector('button[type="submit"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Check your email');
  });
});
