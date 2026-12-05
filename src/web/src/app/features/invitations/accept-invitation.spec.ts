import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  CurrentUser,
  InvitationAcceptance,
  PublicInvitation,
} from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { InvitationHandoff } from '../../core/security/invitation-handoff';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  button,
  field as labeledField,
  fill,
  press,
  query,
  settle,
  tick,
} from '../../../testing/dom';
import { ConfirmationLinkApi } from '../auth/confirmation-link-sender';
import { LegalApi } from '../legal/legal-api';
import type { LegalToAccept } from '../legal/legal.models';
import { AcceptInvitation } from './accept-invitation';

const TOKEN = 'invitation-token-1';

function invitation(overrides: Partial<PublicInvitation> = {}): PublicInvitation {
  return {
    workspaceName: 'TB Gym',
    email: 'rana@example.test',
    firstName: 'Rana',
    lastName: 'Haddad',
    status: 'Pending',
    expiresAtUtc: '2026-09-01T09:00:00Z',
    requiresExistingAccountSignIn: false,
    requiresEmailConfirmation: false,
    timeZoneId: 'Asia/Beirut',
    ...overrides,
  };
}

const confirmationLinks = vi.fn(() =>
  of({ message: 'queued', developmentActionUrl: null, emailAvailable: true }),
);

/** A published version as the to-accept read gives it; the words are placeholders, not legal text. */
function legalDocument(id: string, kind: LegalToAccept['kind'], name: string): LegalToAccept {
  return {
    id,
    kind,
    name,
    version: '1',
    statement: `Placeholder sentence for the ${name}.`,
    culture: 'en',
    link: `/legal/${id}`,
  };
}

const TERMS = legalDocument('terms-1', 'TermsOfService', 'Terms of Service');
const HEALTH = legalDocument('health-1', 'HealthIntakeConsent', 'Health intake consent');

const ACCEPTED: InvitationAcceptance = {
  tenantId: 'tenant-1',
  clientProfileId: 'client-1',
  signedIn: true,
  kind: 'Client',
};

function user(email: string): CurrentUser {
  return {
    id: 'user-1',
    email,
    displayName: 'Rana Haddad',
    preferredCulture: 'en-LB',
    preferredThemeMode: 'system',
    preferredWeightUnit: 'Kilogram',
    weightUnitChosen: false,
    hidesWeightLine: false,
    emailConfirmed: true,
    roles: [],
  };
}

async function render(
  options: {
    invitation?: PublicInvitation;
    signedInAs?: CurrentUser | null;
    token?: string;
    /** A token the invitation handed over before its "Sign in to accept" (WEB-10). */
    heldToken?: string;
    api?: Partial<ApiClient>;
    legal?: Partial<LegalApi>;
  } = {},
) {
  const token = options.token ?? TOKEN;
  const currentUser = signal<CurrentUser | null>(options.signedInAs ?? null);
  const scrubber = { scrub: vi.fn(() => Promise.resolve()) };
  await TestBed.configureTestingModule({
    imports: [AcceptInvitation],
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(token ? { token } : {}) } },
      },
      {
        provide: ApiClient,
        useValue: {
          getPublicInvitation: vi.fn(() => of(options.invitation ?? invitation())),
          acceptInvitation: vi.fn(() => of(ACCEPTED)),
          ...options.api,
        },
      },
      {
        provide: AuthStore,
        useValue: {
          user: currentUser,
          initialize: vi.fn(() => Promise.resolve()),
          // Signing out really clears the session here, because the page's behaviour after it
          // depends on the session being gone rather than on the call having been made.
          logout: vi.fn(() => {
            currentUser.set(null);
            return Promise.resolve();
          }),
        },
      },
      // Nothing is published unless a test says so, as on a server with no document yet.
      { provide: LegalApi, useValue: { toAccept: vi.fn(() => of([])), ...options.legal } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: ConfirmationLinkApi, useValue: { request: confirmationLinks } },
      { provide: ActionTokenScrubber, useValue: scrubber },
      { provide: TenantStore, useValue: { load: vi.fn(() => Promise.resolve()) } },
    ],
  }).compileComponents();

  if (options.heldToken) TestBed.inject(InvitationHandoff).hold(options.heldToken);
  const fixture = TestBed.createComponent(AcceptInvitation);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api: TestBed.inject(ApiClient),
    legal: TestBed.inject(LegalApi),
    auth: TestBed.inject(AuthStore),
    tenants: TestBed.inject(TenantStore),
    router: TestBed.inject(Router),
    scrubber,
  };
}

describe('AcceptInvitation', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * The only door a client enters through. Accepting creates the account and the membership in one
   * request, so a form field that never reaches the model would send a null password to the server
   * or refuse to submit at all, and the invited client would have no way in.
   */
  it('creates the account and joins the workspace from what was typed', async () => {
    const { fixture, host, api, tenants, router } = await render();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    // The invited name is offered as a starting point rather than an empty field.
    expect(field(host).value).toBe('Rana Haddad');

    fill(host, 'Display name', 'Rana H.');
    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);

    expect(button(host, 'Create account and join').disabled).toBe(false);
    press(host, 'Create account and join');
    await settle(fixture);

    expect(api.acceptInvitation).toHaveBeenCalledWith(
      TOKEN,
      'Rana H.',
      'correct-horse-battery',
      [],
    );
    // The workspace the invitation belongs to becomes the active one, not whatever was last used.
    expect(tenants.load).toHaveBeenCalledWith('tenant-1');
    expect(navigate).toHaveBeenCalledWith('/profile');
  });

  /** Any sign-in but a trainee's kept one removes the mark (CX08b): a new account's is for the browser session. */
  it('removes the mark another sign-in left once the new account is signed in', async () => {
    localStorage.setItem('tb.kept-signed-in', '1');
    localStorage.setItem('tb.me:user-omar:first-run.not-now', 'closed');
    const { fixture, host, auth, router } = await render();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    vi.mocked(auth.initialize).mockImplementation(async () =>
      (auth.user as ReturnType<typeof signal<CurrentUser | null>>).set(user('rana@example.test')),
    );

    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);

    expect(localStorage.getItem('tb.kept-signed-in')).toBeNull();
    expect(localStorage.getItem('tb.me:user-omar:first-run.not-now')).toBeNull();
    localStorage.clear();
  });

  it('keeps the mark when someone already signed in accepts: no new sign-in', async () => {
    localStorage.setItem('tb.kept-signed-in', '1');
    const { fixture, host, router } = await render({ signedInAs: user('rana@example.test') });
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    press(host, 'Accept invitation');
    await settle(fixture);

    expect(localStorage.getItem('tb.kept-signed-in')).toBe('1');
    localStorage.clear();
  });

  /** A coach invitation adds the person to the team (ADR 0026); they land on the coach dashboard. */
  it('joins a coach to the team and opens the coach dashboard rather than a client profile', async () => {
    const { fixture, host, api, tenants, router } = await render({
      invitation: invitation({ kind: 'Coach' }),
      api: {
        acceptInvitation: vi.fn(() =>
          of<InvitationAcceptance>({ ...ACCEPTED, clientProfileId: null, kind: 'Coach' }),
        ),
      },
    });
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    expect(host.querySelector('h1')?.textContent).toContain('Join the coaching team');
    expect(host.textContent).toContain('Create your coach account');

    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);

    expect(api.acceptInvitation).toHaveBeenCalledWith(
      TOKEN,
      'Rana Haddad',
      'correct-horse-battery',
      [],
    );
    expect(tenants.load).toHaveBeenCalledWith('tenant-1');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  /** The new account's password is saved against the invited email, which is not a typed field. */
  it('tells a password manager which account the new password belongs to', async () => {
    const { host } = await render();

    const username = query<HTMLInputElement>(host, 'input[autocomplete="username"]');
    expect(username.value).toBe('rana@example.test');
    expect(username.hidden).toBe(true);
    // One box with its eye (CX07b, the coachless plan's default 13).
    expect(passwords(host).map((input) => input.getAttribute('autocomplete'))).toEqual([
      'new-password',
    ]);
    expect(host.textContent).not.toContain('Confirm password');
  });

  it('explains an invalid password instead of making the submit button appear broken', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Password', 'TooShort1!');
    press(host, 'Create account and join');
    await settle(fixture);

    expect(query(host, '#invitation-password-error').textContent).toContain(
      'at least 12 characters',
    );
    expect(labeledField(host, 'Password').getAttribute('aria-invalid')).toBe('true');
    expect(api.acceptInvitation).not.toHaveBeenCalled();
  });

  /**
   * An already-signed-in client accepts with no credentials at all. Sending the untouched form's
   * empty strings instead of nulls would ask the server to reset their password to "".
   */
  it('accepts with no credentials when the invited user is already signed in', async () => {
    const { fixture, host, api, router } = await render({
      signedInAs: user('rana@example.test'),
    });
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    expect(host.textContent).toContain('Accept this invitation using rana@example.test');
    expect(host.querySelector('input[type="password"]')).toBeNull();

    press(host, 'Accept invitation');
    await settle(fixture);

    expect(api.acceptInvitation).toHaveBeenCalledWith(TOKEN, null, null, []);
  });

  /**
   * A signed-in person already has the app's own shell around the page, so the signed-out frame
   * drops its wordmark and photo instead of stacking a second header inside the first.
   */
  it('uses the slim frame inside the app shell when someone is signed in', async () => {
    const signedIn = await render({ signedInAs: user('rana@example.test') });
    expect(signedIn.host.querySelector('.auth--embedded')).not.toBeNull();
    expect(signedIn.host.querySelector('.auth__header')).toBeNull();
    expect(signedIn.host.querySelector('.auth__panel')).toBeNull();
    TestBed.resetTestingModule();

    const visitor = await render();
    expect(visitor.host.querySelector('.auth--embedded')).toBeNull();
    expect(visitor.host.querySelector('.auth__header a[href="/"]')?.textContent).toContain(
      'TB Gym',
    );
  });

  /**
   * The wrong signed-in account is the ordinary case for a coach opening the link they just issued
   * in their own browser, and it must not become a dead end. Signing out has to leave the invitee
   * on the invitation with the account form in front of them: an invited client has no account to
   * sign in with, so a page that sent them to sign-in offered them nothing they could use and left
   * the token behind in a query parameter of the page they had left.
   */
  it('stays on the invitation and offers account creation after signing the wrong account out', async () => {
    const { fixture, host, api, auth } = await render({
      signedInAs: user('someone-else@example.test'),
    });

    expect(host.textContent).toContain('this invitation belongs to rana@example.test');
    // Nothing is accepted under the wrong account.
    expect(api.acceptInvitation).not.toHaveBeenCalled();

    press(host, 'Sign out and continue');
    await settle(fixture);

    expect(auth.logout).toHaveBeenCalled();
    // Asked again, because who the invitation requires depends on who is signed in.
    expect(api.getPublicInvitation).toHaveBeenCalledTimes(2);
    expect(button(host, 'Create account and join')).toBeTruthy();
    // The link is still held, and was never scrubbed on the way through.
    expect(host.textContent).not.toContain('no longer available');
  });

  /**
   * Audit WEB-10: the link used to carry the token in the sign-in page's returnUrl, a second address
   * and history entry holding the credential. It comes back to /invite alone, and the token waits in
   * memory for the invitation to take it back.
   */
  it('offers sign-in when the email already has an account, without the token in its address', async () => {
    const { fixture, host, router } = await render({
      invitation: invitation({ requiresExistingAccountSignIn: true }),
    });
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    expect(host.textContent).toContain('An account already exists for this email');
    expect(host.querySelector('input[type="password"]')).toBeNull();
    const signIn = query<HTMLAnchorElement>(host, 'a.tb-button');
    expect(signIn.getAttribute('href')).toBe('/auth/sign-in?returnUrl=%2Finvite');

    signIn.click();
    await settle(fixture);
    expect(String(navigate.mock.calls[0]?.[0])).toBe('/auth/sign-in?returnUrl=%2Finvite');
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(TOKEN);
    expect(TestBed.inject(InvitationHandoff).take()).toBe(TOKEN);
  });

  /**
   * T2c (E18): somebody may have typed the invited email on a form first. Its account waits for its
   * confirmation and cannot sign in, so the page asks to confirm it, with the resend beside the sentence,
   * and offers no form and no sign-in.
   */
  it('asks to confirm an unconfirmed account first, with the resend beside the sentence', async () => {
    confirmationLinks.mockClear();
    const { fixture, host, api } = await render({
      invitation: invitation({ requiresEmailConfirmation: true }),
    });

    const notice = query(host, '[data-confirm-first]');
    expect(textOf(notice.querySelector('.auth-message'))).toBe(
      'rana@example.test has an account that isn’t confirmed yet. Open the confirmation link we sent to it and choose your password there, then come back to this invitation.',
    );
    expect(host.querySelector('input[type="password"]')).toBeNull();
    expect(host.querySelector('a[href^="/auth/sign-in"]')).toBeNull();
    expect(host.textContent).not.toContain('An account already exists for this email');

    press(notice, 'Send the link again');
    await settle(fixture);
    expect(confirmationLinks).toHaveBeenCalledWith({ email: 'rana@example.test', userId: null });
    expect(api.acceptInvitation).not.toHaveBeenCalled();
  });

  it('once the account is confirmed and signed in, offers to accept as that account', async () => {
    const reads = [
      invitation({ requiresEmailConfirmation: true }),
      invitation({ requiresEmailConfirmation: false }),
    ];
    let read = 0;
    const { fixture, host, auth } = await render({
      api: { getPublicInvitation: vi.fn(() => of(reads[Math.min(read++, 1)])) },
    });

    // Confirmed in another tab, which signed the person in: "I've confirmed it" reads both again.
    const session = auth.user as unknown as { set(value: CurrentUser | null): void };
    vi.mocked(auth.initialize).mockImplementation(async () =>
      session.set(user('rana@example.test')),
    );
    press(query(host, '[data-confirm-first]'), 'I’ve confirmed it');
    await settle(fixture);
    await settle(fixture);

    expect(auth.initialize).toHaveBeenLastCalledWith(true);
    expect(host.querySelector('[data-confirm-first]')).toBeNull();
    expect(button(host, 'Accept invitation')).toBeTruthy();
    // The branch changed: focus starts again from the page's heading.
    expect(document.activeElement).toBe(host.querySelector('h1'));
  });

  /** T2c's review: a press before the link is confirmed keeps the page, says so and takes focus. */
  it('says the account is still unconfirmed, keeping the page and the resend’s rest', async () => {
    confirmationLinks.mockClear();
    const { fixture, host, api } = await render({
      invitation: invitation({ requiresEmailConfirmation: true }),
    });
    const notice = query(host, '[data-confirm-first]');
    press(notice, 'Send the link again');
    await settle(fixture);
    const resend = notice.querySelector('app-confirmation-link-resend');

    press(notice, 'I’ve confirmed it');
    await settle(fixture);
    await settle(fixture);

    expect(api.getPublicInvitation).toHaveBeenCalledTimes(2);
    // Never blanked: the same block, the same resend with its answer and its rest.
    expect(query(host, '[data-confirm-first]')).toBe(notice);
    expect(notice.querySelector('app-confirmation-link-resend')).toBe(resend);
    // Still resting, its clock on the button (CX07b).
    expect(resend?.querySelector('button')?.disabled).toBe(true);
    // Real timers: a second may pass before the read, so the clock is matched, not pinned.
    expect(textOf(resend?.querySelector('button'))).toMatch(/^Send the link again in [12]:\d\d$/);
    const line = query(host, '[data-recheck]');
    expect(line.getAttribute('role')).toBe('status');
    expect(textOf(line)).toBe(
      'It isn’t confirmed yet. Open the link in the email, or send it again.',
    );
    expect(document.activeElement).toBe(line);
  });

  it('reads the invitation again when accepting finds the email’s account unconfirmed', async () => {
    const refused = new HttpErrorResponse({
      status: 409,
      error: { code: 'existing_account_confirmation_required', message: 'Server wording' },
    });
    const reads = [invitation(), invitation({ requiresEmailConfirmation: true })];
    let read = 0;
    const { fixture, host, api } = await render({
      api: {
        getPublicInvitation: vi.fn(() => of(reads[Math.min(read++, 1)])),
        acceptInvitation: vi.fn(() => throwError(() => refused)),
      },
    });

    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);
    await settle(fixture);

    expect(api.acceptInvitation).toHaveBeenCalledTimes(1);
    expect(api.getPublicInvitation).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-confirm-first]')).not.toBeNull();
    expect(host.querySelector('input[type="password"]')).toBeNull();
    // The form is gone: focus moves to the sentence that says what to do (T2c's review).
    expect(document.activeElement).toBe(query(host, '[data-confirm-first] .auth-message'));
  });

  it('reads the handed-over invitation when sign-in brings the person back to /invite', async () => {
    const { host, api } = await render({
      token: '',
      heldToken: TOKEN,
      signedInAs: user('rana@example.test'),
    });

    expect(api.getPublicInvitation).toHaveBeenCalledWith(TOKEN);
    expect(button(host, 'Accept invitation')).toBeTruthy();
    // Taken once: a later visit to /invite without a link finds nothing held.
    expect(TestBed.inject(InvitationHandoff).take()).toBeNull();
  });

  it('reads the link in the address over a handed-over one, and lets the held one go', async () => {
    const { api } = await render({ heldToken: 'an-older-invitation' });

    expect(api.getPublicInvitation).toHaveBeenCalledWith(TOKEN);
    expect(TestBed.inject(InvitationHandoff).take()).toBeNull();
  });

  it('keeps a password the server refuses in its box, its words under it until it changes (CX07b)', async () => {
    const refused = new HttpErrorResponse({
      status: 400,
      error: {
        errors: {
          identity: ['This password is too common and easy to guess. Try a few words together.'],
        },
      },
    });
    const { fixture, host, api } = await render({
      api: { acceptInvitation: vi.fn(() => throwError(() => refused)) },
    });

    fill(host, 'Display name', 'Rana H.');
    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);

    const words = 'This password is too common and easy to guess. Try a few words together.';
    expect(api.acceptInvitation).toHaveBeenCalledOnce();
    expect(passwords(host).map((input) => input.value)).toEqual(['correct-horse-battery']);
    expect(field(host).value).toBe('Rana H.');
    expect(textOf(query(host, '#invitation-password-error'))).toBe(words);
    expect(textOf(query(host, '#invitation-summary'))).toBe(words);
    expect(document.activeElement?.id).toBe('invitation-summary');

    fill(host, 'Password', 'cedar and sea at dawn');
    await settle(fixture);
    expect(host.querySelector('#invitation-password-error')).toBeNull();
    expect(textOf(query(host, '#invitation-summary'))).toBe('');
  });

  it('does not submit a password shorter than the policy allows', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Display name', 'Rana H.');
    fill(host, 'Password', 'short');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);

    expect(api.acceptInvitation).not.toHaveBeenCalled();
  });

  it('says an accepted invitation is spent instead of offering to accept it again', async () => {
    const { host, scrubber } = await render({ invitation: invitation({ status: 'Accepted' }) });

    expect(host.textContent).toContain('This invitation has already been accepted.');
    expect(host.querySelector('form')).toBeNull();
    expect(scrubber.scrub).toHaveBeenCalledOnce();
  });

  it('says a revoked invitation is closed rather than offering a form', async () => {
    const { host } = await render({ invitation: invitation({ status: 'Revoked' }) });

    expect(host.textContent).toContain('This invitation is no longer active.');
    expect(host.querySelector('form')).toBeNull();
  });

  it('explains a link with no token instead of rendering an empty invitation', async () => {
    const { host, api } = await render({ token: '' });

    expect(host.textContent).toContain('This invitation link is incomplete.');
    expect(api.getPublicInvitation).not.toHaveBeenCalled();
  });

  it('reports an unknown or expired token as an unavailable link', async () => {
    const { host, scrubber } = await render({
      api: {
        getPublicInvitation: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))),
      },
    });

    expect(host.textContent).toContain('This invitation link is invalid or no longer available.');
    expect(host.querySelector('form')).toBeNull();
    expect(scrubber.scrub).toHaveBeenCalledOnce();
    // A dead link cannot say whether it was for a client or a coach, so it names neither (COACH-6).
    expect(host.querySelector('.auth-eyebrow')?.textContent?.trim()).toBe('Invitation');
  });

  it('says when the link stops working on the workspace’s clock, without seconds (COACH-6)', async () => {
    const { host } = await render({
      // 21:16 UTC is 00:16 the next day in Beirut, the workspace's own day.
      invitation: invitation({ expiresAtUtc: '2026-09-01T21:16:58Z', timeZoneId: 'Asia/Beirut' }),
    });

    const expires = Array.from(host.querySelectorAll('.invitation-details div')).find(
      (row) => row.querySelector('dt')?.textContent?.trim() === 'Expires',
    );
    expect(expires?.querySelector('dd')?.textContent?.trim()).toMatch(
      /^(Wed 2 Sep|2 Sep 2026), 12:16\s?AM$/,
    );
  });

  /**
   * A rate limit, a restarting API or a dropped connection says nothing about the invitation.
   * Scrubbing on one of those destroyed the holder's only copy of a link that still worked — the
   * address bar is where it lives — so a link is spent only when the server says it is gone.
   */
  it('keeps a token the server never rejected and offers a retry', async () => {
    const getPublicInvitation = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 429 })))
      .mockReturnValueOnce(of(invitation()));
    const { fixture, host, scrubber } = await render({ api: { getPublicInvitation } });

    expect(host.textContent).toContain('Check your connection and try again.');
    expect(scrubber.scrub).not.toHaveBeenCalled();

    press(host, 'Try again');
    await settle(fixture);

    expect(button(host, 'Create account and join')).toBeTruthy();
  });

  it('removes a token the server rejects as expired after an acceptance attempt', async () => {
    const expired = new HttpErrorResponse({
      status: 410,
      error: { code: 'invitation_invalid_or_expired' },
    });
    const { fixture, host, scrubber } = await render({
      signedInAs: user('rana@example.test'),
      api: { acceptInvitation: vi.fn(() => throwError(() => expired)) },
    });

    press(host, 'Accept invitation');
    await settle(fixture);

    expect(scrubber.scrub).toHaveBeenCalledOnce();
  });

  it('preserves the display name but clears credentials after a failed account creation', async () => {
    const refused = new HttpErrorResponse({ status: 503 });
    const { fixture, host } = await render({
      api: { acceptInvitation: vi.fn(() => throwError(() => refused)) },
    });

    fill(host, 'Display name', 'Rana H.');
    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);

    expect(field(host).value).toBe('Rana H.');
    // Not a refusal of the password: the box is emptied, as before.
    expect(passwords(host).map((input) => input.value)).toEqual(['']);
  });

  it('names the mismatched-account refusal the server sent rather than a generic failure', async () => {
    const refused = new HttpErrorResponse({
      status: 409,
      error: { code: 'wrong_signed_in_account' },
    });
    const { fixture, host } = await render({
      signedInAs: user('rana@example.test'),
      api: { acceptInvitation: vi.fn(() => throwError(() => refused)) },
    });

    press(host, 'Accept invitation');
    await settle(fixture);

    expect(query(host, '[role="alert"]').textContent).toContain(
      'Sign out and use the account matching the invited email.',
    );
  });

  /**
   * Audit INV-3: a client creating their account ticks each document in force for a client, the health
   * intake consent among them, before joining; the server is sent what was ticked.
   */
  it('asks a new client to tick each document in force and sends the ones ticked', async () => {
    const { fixture, host, api, legal, router } = await render({
      legal: { toAccept: vi.fn(() => of([TERMS, HEALTH])) },
    });
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    expect(legal.toAccept).toHaveBeenCalledWith('Client');
    expect(host.querySelector('form fieldset[data-legal]')).not.toBeNull();
    expect(query<HTMLAnchorElement>(host, '#legal-read-health-1').getAttribute('href')).toBe(
      '/legal/health-1',
    );

    fill(host, 'Password', 'correct-horse-battery');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);

    expect(api.acceptInvitation).not.toHaveBeenCalled();
    const summary = query(host, '#invitation-summary');
    expect(summary.textContent).toContain('Tick the box for the Terms of Service.');
    expect(summary.textContent).toContain('Tick the box for the Health intake consent.');
    expect(document.activeElement).toBe(summary);

    tick(host, 'Placeholder sentence for the Terms of Service.');
    tick(host, 'Placeholder sentence for the Health intake consent.');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);
    expect(api.acceptInvitation).toHaveBeenCalledWith(
      TOKEN,
      'Rana Haddad',
      'correct-horse-battery',
      ['terms-1', 'health-1'],
    );
  });

  /** A coach joining a team is asked what applies to a coach: the server leaves the health consent out. */
  it('asks for the documents of a coach on a coach invitation', async () => {
    const { legal } = await render({
      invitation: invitation({ kind: 'Coach' }),
      legal: { toAccept: vi.fn(() => of([TERMS])) },
    });

    expect(legal.toAccept).toHaveBeenCalledWith('Coach');
  });

  /** Signed in, the person ticks beside Accept invitation; nothing goes out until every box is ticked. */
  it('asks a signed-in person to tick what they have not accepted before joining', async () => {
    const { fixture, host, api, router } = await render({
      signedInAs: user('rana@example.test'),
      legal: { toAccept: vi.fn(() => of([HEALTH])) },
    });
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    press(host, 'Accept invitation');
    await settle(fixture);

    expect(api.acceptInvitation).not.toHaveBeenCalled();
    const summary = query(host, '#invitation-accept-summary');
    expect(summary.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      "You can't join yet: Tick the box for the Health intake consent.",
    );
    expect(document.activeElement).toBe(summary);
    expect(button(host, 'Accept invitation').getAttribute('aria-describedby')).toBe(
      'invitation-accept-summary',
    );
    expect(textOf(query(host, '#legal-reason-health-1'))).toBe('Tick this box to continue.');

    tick(host, 'Placeholder sentence for the Health intake consent.');
    await settle(fixture);
    press(host, 'Accept invitation');
    await settle(fixture);
    expect(api.acceptInvitation).toHaveBeenCalledWith(TOKEN, null, null, ['health-1']);
  });

  /**
   * A version published or replaced while the page was open: the server refuses, and the page shows the
   * documents in force now, with the sentence that says why and focus on it.
   */
  it('reads the documents again when the server says they changed', async () => {
    const replaced = legalDocument('terms-2', 'TermsOfService', 'Terms of Service');
    const reads = [[TERMS], [replaced]];
    const toAccept = vi.fn(() => of(reads[Math.min(toAccept.mock.calls.length - 1, 1)]));
    const changed = new HttpErrorResponse({
      status: 409,
      error: { code: 'legal_acceptance_required', message: 'Server wording' },
    });
    const { fixture, host, api } = await render({
      signedInAs: user('rana@example.test'),
      api: { acceptInvitation: vi.fn(() => throwError(() => changed)) },
      legal: { toAccept },
    });

    tick(host, 'Placeholder sentence for the Terms of Service.');
    await settle(fixture);
    press(host, 'Accept invitation');
    await settle(fixture);
    await settle(fixture);

    expect(api.acceptInvitation).toHaveBeenCalledWith(TOKEN, null, null, ['terms-1']);
    expect(toAccept).toHaveBeenCalledTimes(2);
    const summary = query(host, '#invitation-accept-summary');
    expect(textOf(summary)).toBe(
      'The documents to accept changed while this page was open. Read them again below and tick each box.',
    );
    expect(document.activeElement).toBe(summary);
    expect(labeledField(host, 'Placeholder sentence for the Terms of Service.').id).toBe(
      'legal-terms-2',
    );
    expect(labeledField(host, 'Placeholder sentence for the Terms of Service.').checked).toBe(
      false,
    );
  });

  /** An invitation that is no longer waiting asks for nothing. */
  it('reads no documents for an invitation that is not waiting', async () => {
    const { legal, host } = await render({ invitation: invitation({ status: 'Accepted' }) });

    expect(legal.toAccept).not.toHaveBeenCalled();
    expect(host.querySelector('[data-legal]')).toBeNull();
  });

  /** Only the boxes are asked again after a refusal for the documents, so the password typed stays. */
  it('keeps the password when only the documents changed', async () => {
    const changed = new HttpErrorResponse({
      status: 409,
      error: { code: 'legal_acceptance_required', message: 'Server wording' },
    });
    const { fixture, host } = await render({
      api: { acceptInvitation: vi.fn(() => throwError(() => changed)) },
      legal: { toAccept: vi.fn(() => of([TERMS])) },
    });

    fill(host, 'Password', 'correct-horse-battery');
    tick(host, 'Placeholder sentence for the Terms of Service.');
    await settle(fixture);
    press(host, 'Create account and join');
    await settle(fixture);
    await settle(fixture);

    expect(query(host, '#invitation-summary').textContent).toContain(
      'The documents to accept changed while this page was open.',
    );
    expect(passwords(host).map((input) => input.value)).toEqual(['correct-horse-battery']);
  });
});

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The display-name control, addressed without assuming which binding fills it. */
function field(host: HTMLElement): HTMLInputElement {
  return query<HTMLInputElement>(host, 'input[type="text"]');
}

function passwords(host: HTMLElement): HTMLInputElement[] {
  return Array.from(host.querySelectorAll<HTMLInputElement>('input[type="password"]'));
}
