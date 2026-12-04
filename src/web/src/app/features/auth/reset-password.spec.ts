import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { CsrfService } from '../../core/security/csrf.service';
import { button, fill, press, query, settle } from '../../../testing/dom';
import { ResetPassword } from './reset-password';
import { ResetPasswordApi } from './reset-password-api';

/** The link the emailed reset arrives on, as query parameters. */
function link(params: Record<string, string>) {
  return { snapshot: { queryParamMap: convertToParamMap(params) } };
}

const ACCOUNT = '0d6f3c4e-2b1a-4c8e-9f7d-5a3b2c1d0e9f';
const VALID_LINK = { userId: ACCOUNT, code: 'reset-code-1' };

/** What the API answers for a link that was already used or replaced by a newer one. */
const SPENT = new HttpErrorResponse({
  status: 400,
  error: {
    code: 'invalid_or_expired_token',
    message: 'This reset link has expired or was already used. Ask for a new one.',
  },
});

/**
 * The page on a link. The link's check (CX08b) answers that the link is good unless `check` says otherwise; the
 * reset itself is `api.resetPassword`.
 */
async function render(
  params: Record<string, string>,
  api: Partial<ApiClient> = {},
  check: () => Observable<void> = () => of(undefined),
) {
  const scrubber = { scrub: vi.fn(() => Promise.resolve()) };
  const csrf = { refresh: vi.fn(() => Promise.resolve()) };
  const links = { check: vi.fn(check) };
  await TestBed.configureTestingModule({
    imports: [ResetPassword],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: link(params) },
      { provide: ApiClient, useValue: { resetPassword: vi.fn(() => of(undefined)), ...api } },
      { provide: ResetPasswordApi, useValue: links },
      { provide: CsrfService, useValue: csrf },
      { provide: ActionTokenScrubber, useValue: scrubber },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ResetPassword);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api: TestBed.inject(ApiClient),
    links,
    csrf,
    scrubber,
  };
}

describe('ResetPassword', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * The second half of the only recovery path. The credentials come from the link rather than from
   * the form, so this asserts both: the typed password and the link's own identifiers.
   */
  it('sets the new password against the identifiers carried by the link', async () => {
    const { fixture, host, api, scrubber } = await render(VALID_LINK);

    fill(host, 'New password', 'correct-horse-battery');
    await settle(fixture);

    expect(button(host, 'Update password').disabled).toBe(false);
    press(host, 'Update password');
    await settle(fixture);

    expect(api.resetPassword).toHaveBeenCalledWith(
      ACCOUNT,
      'reset-code-1',
      'correct-horse-battery',
    );
    expect(host.textContent).toContain('Password updated');
    // Presented for good, the code leaves the address.
    expect(scrubber.scrub).toHaveBeenCalledOnce();
  });

  it('asks the new password once, with its eye (CX07b, the coachless plan’s default 13)', async () => {
    const { host } = await render(VALID_LINK);

    expect(passwords(host)).toHaveLength(1);
    expect(host.querySelector('app-password-reveal button')).not.toBeNull();
    expect(host.textContent).not.toContain('Confirm new password');
  });

  it('does not submit a password shorter than the policy allows', async () => {
    const { fixture, host, api } = await render(VALID_LINK);

    fill(host, 'New password', 'short');
    await settle(fixture);
    press(host, 'Update password');
    await settle(fixture);

    expect(api.resetPassword).not.toHaveBeenCalled();
    expect(query(host, '#reset-summary').textContent).toContain(
      'Use at least 12 characters. A few words together work well.',
    );
  });

  // The rule T2a2 built, said before typing (T2b): no kinds of character, and a few words work well.
  it('says the password rule under the field before anything is typed', async () => {
    const { host } = await render(VALID_LINK);

    const password = query<HTMLInputElement>(host, '#reset-password');
    const help = query(host, `#${password.getAttribute('aria-describedby')}`);
    expect(help.textContent?.trim()).toBe(
      'At least 12 characters. A few words together work well.',
    );
    expect(host.textContent).not.toContain('upper, lower');
  });

  it('offers no form at all when the link is missing its code', async () => {
    const { host, scrubber, links } = await render({ userId: ACCOUNT });

    expect(host.textContent).toContain('This reset link is incomplete.');
    expect(host.querySelector('input[type="password"]')).toBeNull();
    expect(host.querySelector('button[type="submit"]')).toBeNull();
    expect(scrubber.scrub).toHaveBeenCalledOnce();
    expect(links.check).not.toHaveBeenCalled();
  });

  it('reads the link before asking a password, saying so, and spends nothing (CX08b)', async () => {
    const { host, api, links, csrf, scrubber } = await render(VALID_LINK, {}, () => new Subject());

    expect(query(host, '[role="status"]').textContent?.trim()).toBe('Checking your link…');
    expect(passwords(host)).toEqual([]);
    expect(host.querySelector('button[type="submit"]')).toBeNull();
    expect(csrf.refresh).toHaveBeenCalledOnce();
    expect(links.check).toHaveBeenCalledExactlyOnceWith({ userId: ACCOUNT, code: 'reset-code-1' });
    expect(api.resetPassword).not.toHaveBeenCalled();
    expect(scrubber.scrub).not.toHaveBeenCalled();
  });

  it('shows the form once the link checks out, its code kept in the address until the reset', async () => {
    const { host, scrubber } = await render(VALID_LINK);

    expect(passwords(host)).toHaveLength(1);
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(scrubber.scrub).not.toHaveBeenCalled();
  });

  it('answers a spent link at once, with no form, before any password is typed (CX08b)', async () => {
    const { host, api, scrubber } = await render(VALID_LINK, {}, () => throwError(() => SPENT));

    const notice = query(host, '[data-spent-link]');
    expect(notice.getAttribute('role')).toBe('alert');
    expect(notice.textContent?.trim()).toBe(
      'This reset link has expired or was already used. Ask for a new one.',
    );
    expect(document.activeElement).toBe(notice);
    expect(query(host, 'a[href="/auth/forgot-password"]').textContent?.trim()).toBe(
      'Request a new reset link',
    );
    expect(query(host, 'a[href="/auth/sign-in"]').textContent?.trim()).toBe('Return to sign in');
    expect(passwords(host)).toEqual([]);
    expect(host.querySelector('button[type="submit"]')).toBeNull();
    expect(api.resetPassword).not.toHaveBeenCalled();
    // A refused link leaves the address, as one the reset presented does.
    expect(scrubber.scrub).toHaveBeenCalledOnce();
  });

  it('asks nothing for a link whose account id the server could never read, and answers it as spent', async () => {
    const { host, links, scrubber } = await render({ userId: 'user-1', code: 'reset-code-1' });

    expect(links.check).not.toHaveBeenCalled();
    expect(query(host, '[data-spent-link]').textContent?.trim()).toBe(
      'This reset link has expired or was already used. Ask for a new one.',
    );
    expect(passwords(host)).toEqual([]);
    expect(scrubber.scrub).toHaveBeenCalledOnce();
  });

  it('offers Try again when the check could not reach the server, then the form, with the focus on the heading', async () => {
    let answers = 0;
    const { fixture, host, links, scrubber } = await render(VALID_LINK, {}, () =>
      answers++ === 0 ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(undefined),
    );

    expect(query(host, '[data-check-failed] [role="alert"]').textContent).toContain(
      'Check your connection and try again.',
    );
    expect(passwords(host)).toEqual([]);
    expect(host.querySelector('[data-spent-link]')).toBeNull();
    expect(scrubber.scrub).not.toHaveBeenCalled();

    press(host, 'Try again');
    await settle(fixture);

    expect(links.check).toHaveBeenCalledTimes(2);
    expect(passwords(host)).toHaveLength(1);
    expect(document.activeElement).toBe(query(host, 'h1'));
    expect(scrubber.scrub).not.toHaveBeenCalled();
  });

  it('says the network’s limit when the check is refused for too many attempts, with Try again', async () => {
    const tooMany = new HttpErrorResponse({
      status: 429,
      error: { code: 'too_many_attempts', message: 'Too many attempts.' },
    });
    const { host } = await render(VALID_LINK, {}, () => throwError(() => tooMany));

    expect(query(host, '[data-check-failed] [role="alert"]').textContent).toContain(
      'Too many attempts from this network.',
    );
    expect(button(host, 'Try again')).toBeTruthy();
    expect(passwords(host)).toEqual([]);
  });

  /**
   * Audit AUTH-7: a spent link left the form on screen with its fields emptied, so the only thing
   * to do was type a password that could never be accepted. It now offers a new link instead.
   */
  it('replaces the form with a new link to ask for when the link is spent or expired', async () => {
    const { fixture, host } = await render(VALID_LINK, {
      resetPassword: vi.fn(() => throwError(() => SPENT)),
    });

    fill(host, 'New password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Update password');
    await settle(fixture);

    const notice = query(host, '[data-spent-link]');
    expect(notice.getAttribute('role')).toBe('alert');
    expect(notice.textContent?.trim()).toBe(
      'This reset link has expired or was already used. Ask for a new one.',
    );
    expect(document.activeElement).toBe(notice);
    const request = query<HTMLAnchorElement>(host, 'a[href="/auth/forgot-password"]');
    expect(request.textContent?.trim()).toBe('Request a new reset link');
    expect(host.textContent).not.toContain('Password updated');
    expect(passwords(host)).toEqual([]);
    expect(host.querySelector('button[type="submit"]')).toBeNull();
  });

  it('keeps a password the server refuses in its box, its words under it until it changes, and the same link works', async () => {
    const refused = new HttpErrorResponse({
      status: 400,
      error: { errors: { identity: ['Add a symbol, such as ! or #.'] } },
    });
    const { fixture, host, api } = await render(VALID_LINK, {
      resetPassword: vi.fn(() => throwError(() => refused)),
    });

    fill(host, 'New password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Update password');
    await settle(fixture);

    expect(query(host, '[role="alert"]').textContent).toContain('Add a symbol, such as ! or #.');
    expect(host.querySelector('[data-spent-link]')).toBeNull();
    // Kept in the box (CX07b), with the rule's words under it rather than the page's own help.
    expect(passwords(host).map((input) => input.value)).toEqual(['correct-horse-battery']);
    const password = query<HTMLInputElement>(host, '#reset-password');
    expect(query(host, `#${password.getAttribute('aria-describedby')}`).textContent).toContain(
      'Add a symbol, such as ! or #.',
    );

    // The link was not spent: a better password goes out on the same identifiers, and the words go with the change.
    fill(host, 'New password', 'correct-horse-battery!');
    await settle(fixture);
    expect(query(host, '#reset-summary').textContent?.trim()).toBe('');
    expect(query(host, `#${password.getAttribute('aria-describedby')}`).textContent?.trim()).toBe(
      'At least 12 characters. A few words together work well.',
    );
    press(host, 'Update password');
    await settle(fixture);
    expect(api.resetPassword).toHaveBeenLastCalledWith(
      ACCOUNT,
      'reset-code-1',
      'correct-horse-battery!',
    );
  });

  it('says it is updating the password while the server works, with the ellipsis character', async () => {
    const { fixture, host } = await render(VALID_LINK, {
      resetPassword: vi.fn(() => new Subject<void>()),
    });

    fill(host, 'New password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Update password');
    await settle(fixture);

    expect(query(host, 'button[type="submit"]').textContent?.trim()).toBe('Updating…');
  });

  /**
   * A refused submit earlier in the visit must not make its reasons outrank the server's answer in the one
   * summary region.
   */
  it('keeps the server’s answer in view after an earlier refused submit', async () => {
    const { fixture, host } = await render(VALID_LINK, {
      resetPassword: vi.fn(() =>
        throwError(
          () => new HttpErrorResponse({ status: 400, error: { message: 'Server wording.' } }),
        ),
      ),
    });

    press(host, 'Update password');
    await settle(fixture);
    expect(query(host, '[role="alert"]').textContent).toContain("can't be updated yet");

    fill(host, 'New password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Update password');
    await settle(fixture);

    const summary = query(host, '[role="alert"]').textContent;
    expect(summary).toContain('Server wording.');
    expect(summary).not.toContain("can't be updated yet");
  });
});

function passwords(host: HTMLElement): HTMLInputElement[] {
  return Array.from(host.querySelectorAll<HTMLInputElement>('input[type="password"]'));
}
