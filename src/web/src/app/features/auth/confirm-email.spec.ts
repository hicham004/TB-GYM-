import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { ConfirmationLinkRequest } from '../../core/api/generated';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { CsrfService } from '../../core/security/csrf.service';
import { press, query, settle } from '../../../testing/dom';
import { ConfirmEmail } from './confirm-email';
import { ConfirmationLinkApi } from './confirmation-link-sender';

const ACCOUNT = '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f';
const confirmationLinks = vi.fn((body: ConfirmationLinkRequest) => {
  void body;
  return of({ message: 'queued', developmentActionUrl: null, emailAvailable: true });
});

function link(params: Record<string, string>) {
  return { snapshot: { queryParamMap: convertToParamMap(params) } };
}

async function render(params: Record<string, string>, api: Partial<ApiClient> = {}) {
  const scrubber = { scrub: vi.fn(() => Promise.resolve()) };
  await TestBed.configureTestingModule({
    imports: [ConfirmEmail],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: link(params) },
      { provide: ApiClient, useValue: { confirmEmail: vi.fn(() => of(undefined)), ...api } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: ActionTokenScrubber, useValue: scrubber },
      { provide: ConfirmationLinkApi, useValue: { request: confirmationLinks } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ConfirmEmail);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api: TestBed.inject(ApiClient),
    scrubber,
  };
}

describe('ConfirmEmail', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * This screen has no controls: arriving on it is the action, so the assertion is that landing on
   * the link confirms the account and offers the way onward. A confirmation that renders "working"
   * forever is the same dead end as a button that never enables.
   */
  it('confirms the account from the link and offers the way on to sign in', async () => {
    const { host, api } = await render({ userId: 'user-1', code: 'confirm-code-1' });

    expect(api.confirmEmail).toHaveBeenCalledWith('user-1', 'confirm-code-1');
    expect(host.textContent).toContain('Email confirmed');
    expect(query<HTMLAnchorElement>(host, 'a.tb-button').getAttribute('href')).toBe(
      '/auth/sign-in',
    );
    expect(host.textContent).not.toContain('Confirming your email…');
  });

  it('says it is confirming while the server works, with the ellipsis character', async () => {
    const { host } = await render(
      { userId: 'user-1', code: 'confirm-code-1' },
      { confirmEmail: vi.fn(() => new Subject<void>()) },
    );

    // Audit WEB-16: the app writes "…", never three dots.
    expect(query(host, '.auth-muted').textContent?.trim()).toBe('Confirming your email…');
  });

  it('says the link is incomplete instead of calling the server with nothing', async () => {
    const { host, api, scrubber } = await render({ userId: 'user-1' });

    expect(api.confirmEmail).not.toHaveBeenCalled();
    expect(host.textContent).toContain('This confirmation link is incomplete.');
    expect(scrubber.scrub).toHaveBeenCalledOnce();
  });

  it('reports a spent or expired link rather than claiming the email is confirmed', async () => {
    const { host } = await render(
      { userId: 'user-1', code: 'stale' },
      { confirmEmail: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400 }))) },
    );

    expect(host.textContent).toContain('This confirmation link is invalid or expired.');
    expect(host.textContent).not.toContain('Email confirmed');
  });

  it('sends a new link for the account the failed link named, read before the scrub (T1b)', async () => {
    confirmationLinks.mockClear();
    const { fixture, host, scrubber } = await render(
      { userId: ACCOUNT, code: 'stale' },
      { confirmEmail: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400 }))) },
    );
    expect(scrubber.scrub).toHaveBeenCalledOnce();

    press(host, 'Send a new link');
    await settle(fixture);

    expect(confirmationLinks).toHaveBeenCalledWith({ email: null, userId: ACCOUNT });
    expect(host.querySelector('[data-resend] [role="status"]')?.textContent).toContain(
      'a new link is on its way',
    );
    // Outside the page's polite region, so the answer is announced once.
    expect(host.querySelector('[aria-live] [data-resend]')).toBeNull();
  });

  it('sends a link that names no account to the page that asks for the email', async () => {
    const links: Record<string, string>[] = [
      { userId: 'user-1', code: 'stale' },
      { code: 'stale' },
    ];
    for (const params of links) {
      const { host } = await render(params, {
        confirmEmail: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400 }))),
      });

      expect(host.querySelector('app-confirmation-link-resend')).toBeNull();
      const link = [...host.querySelectorAll('a')].find(
        (anchor) => anchor.textContent?.trim() === 'Send a new link',
      );
      expect(link?.getAttribute('href')).toBe('/auth/confirmation-link');
      TestBed.resetTestingModule();
    }
  });

  it('offers no new link once the email is confirmed', async () => {
    const { host } = await render({ userId: ACCOUNT, code: 'fresh' });

    expect(host.textContent).toContain('Email confirmed');
    expect(host.querySelector('[data-resend]')).toBeNull();
  });
});
