import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TenantMembership } from '../../core/api/api.models';
import type { ConfirmationLinkRequest } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { SetsLostAtEnd } from '../../core/auth/session-expiry';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { button, field, fill, press, query, settle, tick } from '../../../testing/dom';
import { TrainSignUpOpen } from '../train/train-open';
import { ConfirmationLinkApi } from './confirmation-link-sender';
import { SignIn } from './sign-in';

const confirmationLinks = vi.fn((body: ConfirmationLinkRequest) => {
  void body;
  return of({ message: 'queued', developmentActionUrl: null, emailAvailable: true });
});

/**
 * `trainOpen`: TB Gym's own sign-up is open or full, as the page reads it once the app is live (D7). `memberships`: the
 * account's spaces once signed in, as `AuthStore.login` leaves them in the tenant store.
 */
async function render(
  auth: Partial<AuthStore> = {},
  url?: string,
  trainOpen = false,
  memberships: readonly TenantMembership[] = [],
) {
  const trainSignUp = { read: vi.fn(() => Promise.resolve(trainOpen)) };
  const tenants = { memberships: signal(memberships), select: vi.fn() };
  await TestBed.configureTestingModule({
    imports: [SignIn],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      {
        provide: AuthStore,
        useValue: { login: vi.fn(() => Promise.resolve()), ...auth },
      },
      { provide: ConfirmationLinkApi, useValue: { request: confirmationLinks } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: TrainSignUpOpen, useValue: trainSignUp },
      { provide: TenantStore, useValue: tenants },
    ],
  }).compileComponents();

  // The page reads its query from the route it was opened on.
  if (url) await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(SignIn);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    auth: TestBed.inject(AuthStore),
    router: TestBed.inject(Router),
    trainSignUp,
    tenants,
  };
}

const HOUSE: TenantMembership = {
  tenantId: 'house',
  tenantName: 'TB Gym',
  tenantSlug: 'tb-gym',
  role: 'Client',
  isHouse: true,
};
const ATLAS: TenantMembership = {
  tenantId: 'atlas',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas',
  role: 'Client',
};
const MARK = 'tb.kept-signed-in';
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The notes under the button, in order, each as a person reads it. */
// A note's question and its link sit apart by the flex gap, not by a space in the markup.
const notes = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('.auth-notes > p')).map((note) =>
    Array.from(note.childNodes)
      .map((part) => (part.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter((part) => part !== '')
      .join(' '),
  );

describe('SignIn', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  /**
   * Drives the rendered fields rather than the form model. Sign-in returns early on an invalid
   * form, so a control the template never binds leaves the button clickable and the click silently
   * doing nothing: the screen would look alive and refuse to sign anyone in.
   */
  it('signs in with what was typed into the form', async () => {
    const { fixture, host, auth, router } = await render();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    tick(host, 'Keep me signed in');
    await settle(fixture);

    expect(button(host, 'Sign in').disabled).toBe(false);
    expect(query(host, '[role="alert"]').textContent?.trim()).toBe('');

    press(host, 'Sign in');
    await settle(fixture);

    expect(auth.login).toHaveBeenCalledWith('coach@example.test', 'correct-horse-battery', true);
    expect(navigate).toHaveBeenCalledWith('/');
  });

  /** Password managers and phone autofill find the account and its saved password by these. */
  it('marks the fields for password managers and autofill', async () => {
    const { host } = await render();

    expect(field(host, 'Email').getAttribute('autocomplete')).toBe('username');
    expect(field(host, 'Email').type).toBe('email');
    expect(field(host, 'Password').getAttribute('autocomplete')).toBe('current-password');
  });

  /**
   * A refused submit used to do nothing visible at all. Each missing field now says what it needs,
   * tied to the field so a screen reader reads it with the field, and focus moves to the one summary
   * so the refusal is announced where the person is.
   */
  it('explains a refused sign-in beside each field and in the summary', async () => {
    const { fixture, host, auth } = await render();

    press(host, 'Sign in');
    await settle(fixture);

    expect(auth.login).not.toHaveBeenCalled();
    const email = field(host, 'Email');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(query(host, `#${email.getAttribute('aria-describedby')}`).textContent).toContain(
      'Enter your email address.',
    );
    expect(field(host, 'Password').getAttribute('aria-invalid')).toBe('true');
    const summary = query<HTMLElement>(host, '[role="alert"]');
    expect(summary.textContent).toContain('Enter your password.');
    expect(document.activeElement).toBe(summary);
  });

  it('leaves "keep me signed in" off unless it was ticked', async () => {
    const { fixture, host, auth, router } = await render();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);

    expect(auth.login).toHaveBeenCalledWith('coach@example.test', 'correct-horse-battery', false);
  });

  it('does not attempt a sign-in when the form is incomplete', async () => {
    const { fixture, host, auth } = await render();

    fill(host, 'Email', 'coach@example.test');
    press(host, 'Sign in');
    await settle(fixture);

    expect(auth.login).not.toHaveBeenCalled();
  });

  it('names an unconfirmed email as the reason rather than as wrong credentials', async () => {
    const unconfirmed = new HttpErrorResponse({
      status: 401,
      error: { code: 'email_not_confirmed' },
    });
    const { fixture, host } = await render({
      login: vi.fn(() => Promise.reject(unconfirmed)),
    });

    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);

    expect(host.textContent).toContain('Confirm your email before signing in.');
    expect(host.textContent).not.toContain('Email or password is incorrect.');
  });

  it('offers to send the confirmation link again, for the email refused, and only then (T1b)', async () => {
    confirmationLinks.mockClear();
    const unconfirmed = new HttpErrorResponse({
      status: 401,
      error: { code: 'email_not_confirmed' },
    });
    const { fixture, host } = await render({
      login: vi.fn(() => Promise.reject(unconfirmed)),
    });
    expect(host.querySelector('app-confirmation-link-resend')).toBeNull();

    fill(host, 'Email', 'trainee@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);
    // A change to the field afterwards does not change which account the link is for.
    fill(host, 'Email', 'other@example.test');
    press(host, 'Send the link again');
    await settle(fixture);

    expect(confirmationLinks).toHaveBeenCalledWith({
      email: 'trainee@example.test',
      userId: null,
    });
    expect(
      host.querySelector('app-confirmation-link-resend [role="status"]')?.textContent,
    ).toContain('a new link is on its way');
    // Not a wrong password: the line for a new sign-up is not said (CX07b).
    expect(host.querySelector('[data-just-signed-up]')).toBeNull();
  });

  it('keeps the answer and the rest when the same unconfirmed email is refused again', async () => {
    confirmationLinks.mockClear();
    const unconfirmed = new HttpErrorResponse({
      status: 403,
      error: { code: 'email_not_confirmed' },
    });
    const { fixture, host } = await render({
      login: vi.fn(() => Promise.reject(unconfirmed)),
    });
    fill(host, 'Email', 'trainee@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);
    press(host, 'Send the link again');
    await settle(fixture);
    const resend = host.querySelector('app-confirmation-link-resend');

    press(host, 'Sign in');
    await settle(fixture);

    expect(host.querySelector('app-confirmation-link-resend')).toBe(resend);
    // Still resting, with its clock (CX07b).
    expect(resend?.querySelector('button')?.disabled).toBe(true);
    expect(resend?.querySelector('button [aria-hidden="true"]')?.textContent?.trim()).toMatch(
      /^in [12]:\d\d$/,
    );
    expect(resend?.querySelector('[role="status"]')?.textContent).toContain(
      'a new link is on its way',
    );
    expect(confirmationLinks).toHaveBeenCalledTimes(1);
  });

  it('keeps the button away from a wrong password', async () => {
    const { fixture, host } = await render({
      login: vi.fn(() => Promise.reject(new HttpErrorResponse({ status: 401 }))),
    });

    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'wrong-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);

    expect(host.querySelector('app-confirmation-link-resend')).toBeNull();
  });

  // Trainee fix plan T4: one door for coaches, clients and trainees alike.
  it('says it is TB Gym’s sign-in, naming no coaching space', async () => {
    const { host } = await render();

    expect(query(host, '.auth-eyebrow').textContent?.trim()).toBe('TB Gym');
    expect(query(host, 'h1').textContent?.trim()).toBe('Welcome back.');
    expect(query(host, '.auth-lead').textContent?.trim()).toBe('Sign in to TB Gym.');
    expect(host.textContent).not.toContain('Coach and client access');
    expect(host.textContent).not.toContain('Sign in to your coaching space.');
  });

  // D7: people with no coach find TB Gym's own sign-up here, once there is one to find.
  it('ends its notes with No coach? Train with TB Gym while TB Gym’s own sign-up is not closed', async () => {
    const { host, trainSignUp } = await render({}, undefined, true);

    expect(trainSignUp.read).toHaveBeenCalledTimes(1);
    expect(notes(host)).toEqual([
      'Independent coach? Create your coaching space',
      'Clients join by invitation from their coach.',
      'Waiting for a confirmation email? Send it again',
      'No coach? Train with TB Gym',
    ]);
    const last = query(host, '.auth-notes').lastElementChild;
    expect(last?.classList).toContain('auth-alt');
    expect(last?.querySelector('span')?.textContent?.trim()).toBe('No coach?');
    const link = last?.querySelector('a.auth-link');
    expect(link?.textContent?.trim()).toBe('Train with TB Gym');
    expect(link?.getAttribute('href')).toBe('/train');
  });

  it('offers no way to TB Gym’s own sign-up while it is closed', async () => {
    const { host, trainSignUp } = await render();

    expect(trainSignUp.read).toHaveBeenCalledTimes(1);
    expect(notes(host)).toHaveLength(3);
    expect(host.querySelector('a[href^="/train"]')).toBeNull();
    expect(host.textContent).not.toContain('No coach?');
  });

  it('notes where to ask for a confirmation email again', async () => {
    const { host } = await render();

    const link = [...host.querySelectorAll('a')].find(
      (anchor) => anchor.textContent?.trim() === 'Send it again',
    );
    expect(link?.getAttribute('href')).toBe('/auth/confirmation-link');
    expect(link?.closest('p')?.querySelector('span')?.textContent?.trim()).toBe(
      'Waiting for a confirmation email?',
    );
  });

  it('reports a rejected sign-in and stays on the form', async () => {
    const { fixture, host, router } = await render({
      login: vi.fn(() => Promise.reject(new HttpErrorResponse({ status: 401 }))),
    });
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'wrong');
    press(host, 'Sign in');
    await settle(fixture);

    expect(query(host, '[role="alert"]').textContent).toContain('Email or password is incorrect.');
    expect(navigate).not.toHaveBeenCalled();
    // The button is released, so a second attempt is possible.
    expect(button(host, 'Sign in').disabled).toBe(false);
  });

  /** A new sign-up has no password until its link is opened (T2a1), so a 401 says how to finish (CX07b). */
  it('says under a wrong email or password how someone who just signed up chooses theirs', async () => {
    const host = await refusedWith(
      new HttpErrorResponse({
        status: 401,
        error: { code: 'invalid_credentials', message: 'Email or password is incorrect.' },
      }),
    );

    const lines = Array.from(query(host, '#sign-in-summary').children).map((line) =>
      (line.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(lines).toEqual([
      'Email or password is incorrect.',
      'Just signed up? Open the link we emailed you to choose your password.',
      'Send it again',
    ]);
    const link = query<HTMLAnchorElement>(host, '#sign-in-summary a');
    expect(link.getAttribute('href')).toBe('/auth/confirmation-link');
    // A page link, not the resend: the page asks for the address, as the note below does.
    expect(host.querySelector('app-confirmation-link-resend')).toBeNull();
  });

  it('takes the line away once a sign-in is tried again', async () => {
    const login = vi.fn(() => Promise.reject(new HttpErrorResponse({ status: 401 })));
    const { fixture, host } = await render({ login });
    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'wrong');
    press(host, 'Sign in');
    await settle(fixture);
    expect(host.querySelector('[data-just-signed-up]')).not.toBeNull();

    login.mockImplementation(() =>
      Promise.reject(new HttpErrorResponse({ status: 429, error: { code: 'account_locked' } })),
    );
    press(host, 'Sign in');
    await settle(fixture);

    expect(host.querySelector('[data-just-signed-up]')).toBeNull();
  });
  /** Sent here because the session ended under the open app (WEB-1): one sentence says so. */
  it('says why the person is here after their session ended, and goes back where they were', async () => {
    const { fixture, host, router } = await render(
      {},
      '/auth/sign-in?returnUrl=%2Fclients%2F42&reason=session-ended',
    );
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    expect(host.textContent).toContain(
      'You were signed out. Sign in again to carry on where you left off.',
    );

    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);

    expect(navigate).toHaveBeenCalledWith('/clients/42');
  });

  /** Sets in chalk (the trainee fix plan's CX34b2, L401): the ended session's lost sets, counted before its wipe. */
  it('says how many sets logged and not yet sent the ended session lost, once', async () => {
    const lost = new SetsLostAtEnd();
    lost.lost = 3;
    TestBed.overrideProvider(SetsLostAtEnd, { useValue: lost });
    const { host } = await render({}, '/auth/sign-in?reason=session-ended');

    expect(
      host.querySelector('.auth-message--notice')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe(
      'You were signed out. Sign in again to carry on where you left off. 3 sets you logged weren’t saved.',
    );
    expect(lost.lost).toBe(0);
  });

  it('says “1 set” for one, and nothing of sets when none were lost or the session did not end', async () => {
    const lost = new SetsLostAtEnd();
    lost.lost = 1;
    TestBed.overrideProvider(SetsLostAtEnd, { useValue: lost });
    const one = await render({}, '/auth/sign-in?reason=session-ended');
    expect(one.host.querySelector('[data-lost-sets]')?.textContent?.trim()).toBe(
      '1 set you logged wasn’t saved.',
    );
    TestBed.resetTestingModule();

    const none = await render({}, '/auth/sign-in?reason=session-ended');
    expect(none.host.querySelector('[data-lost-sets]')).toBeNull();
    TestBed.resetTestingModule();

    // Not sent here by an ended session: a count left over is not taken.
    const kept = new SetsLostAtEnd();
    kept.lost = 2;
    TestBed.overrideProvider(SetsLostAtEnd, { useValue: kept });
    const plain = await render({}, '/auth/sign-in');
    expect(plain.host.querySelector('[data-lost-sets]')).toBeNull();
    expect(kept.lost).toBe(2);
  });

  /** CX08b: signing in from `/train` opens Today in the house, one tap sooner than `/train`'s own Open Today. */
  describe('from /train', () => {
    async function signInFrom(returnUrl: string, memberships: readonly TenantMembership[]) {
      const page = await render(
        {},
        `/auth/sign-in?returnUrl=${encodeURIComponent(returnUrl)}`,
        false,
        memberships,
      );
      const navigate = vi.spyOn(page.router, 'navigateByUrl').mockResolvedValue(true);
      fill(page.host, 'Email', 'nour@example.test');
      fill(page.host, 'Password', 'correct-horse-battery');
      press(page.host, 'Sign in');
      await settle(page.fixture);
      return { ...page, navigate };
    }

    it('opens Today with the house chosen first, for someone who trains with TB Gym', async () => {
      for (const returnUrl of ['/train', '/train/sign-up']) {
        const { navigate, tenants } = await signInFrom(returnUrl, [ATLAS, HOUSE]);

        expect(tenants.select).toHaveBeenCalledExactlyOnceWith('house');
        expect(navigate).toHaveBeenCalledExactlyOnceWith('/');
        TestBed.resetTestingModule();
      }
    });

    it('goes back to the address for an account outside the house: a coach’s client signs up there', async () => {
      const { navigate, tenants } = await signInFrom('/train/sign-up', [ATLAS]);

      expect(tenants.select).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledExactlyOnceWith('/train/sign-up');
    });

    it('goes back to the address for the house’s own staff', async () => {
      const { navigate, tenants } = await signInFrom('/train', [{ ...HOUSE, role: 'Coach' }]);

      expect(tenants.select).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledExactlyOnceWith('/train');
    });

    it('keeps any other address, and one that only starts with the same letters', async () => {
      for (const returnUrl of ['/progress', '/training-plans']) {
        const { navigate, tenants } = await signInFrom(returnUrl, [HOUSE]);

        expect(tenants.select).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledExactlyOnceWith(returnUrl);
        TestBed.resetTestingModule();
      }
    });
  });

  /** Q8 (CX08b): a phone that keeps a trainee signed in starts sign-in's box ticked. */
  describe('on a phone that keeps a trainee signed in', () => {
    it('starts the box ticked, with "Not your phone? Untick this." tied to it', async () => {
      localStorage.setItem(MARK, '1');
      const { fixture, host, auth, router } = await render();
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      const box = field(host, 'Keep me signed in');
      expect(box.checked).toBe(true);
      expect(textOf(query(host, '#sign-in-remember-help'))).toBe('Not your phone? Untick this.');
      expect(box.getAttribute('aria-describedby')).toBe('sign-in-remember-help');

      fill(host, 'Email', 'nour@example.test');
      fill(host, 'Password', 'correct-horse-battery');
      press(host, 'Sign in');
      await settle(fixture);
      expect(auth.login).toHaveBeenCalledWith('nour@example.test', 'correct-horse-battery', true);
    });

    it('sends false once the box is unticked', async () => {
      localStorage.setItem(MARK, '1');
      const { fixture, host, auth, router } = await render();
      vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

      tick(host, 'Keep me signed in', false);
      fill(host, 'Email', 'nour@example.test');
      fill(host, 'Password', 'correct-horse-battery');
      press(host, 'Sign in');
      await settle(fixture);

      expect(auth.login).toHaveBeenCalledWith('nour@example.test', 'correct-horse-battery', false);
    });

    it('starts unticked with no hint anywhere else, as before', async () => {
      const { host } = await render();

      const box = field(host, 'Keep me signed in');
      expect(box.checked).toBe(false);
      expect(host.querySelector('#sign-in-remember-help')).toBeNull();
      expect(box.hasAttribute('aria-describedby')).toBe(false);
    });
  });

  it('says the account is closed after its person closed it, and nothing about an ended session', async () => {
    const { host } = await render({}, '/auth/sign-in?reason=account-closed');

    expect(host.querySelector('[data-account-closed]')?.textContent?.trim()).toBe(
      'Your TB Gym account is closed and your details are erased.',
    );
    expect(host.textContent).not.toContain('You were signed out.');
  });

  it('says nothing about an ended session to someone who simply came to sign in', async () => {
    const { host } = await render();

    expect(host.textContent).not.toContain('You were signed out.');
  });

  async function refusedWith(error: HttpErrorResponse): Promise<HTMLElement> {
    const { fixture, host } = await render({ login: vi.fn(() => Promise.reject(error)) });
    fill(host, 'Email', 'coach@example.test');
    fill(host, 'Password', 'correct-horse-battery');
    press(host, 'Sign in');
    await settle(fixture);
    return host;
  }

  /** CX08b: from the third wrong password on the page, the refusal says the fifth locks the account. */
  describe('the lock, said before it comes', () => {
    const WRONG = new HttpErrorResponse({
      status: 401,
      error: { code: 'invalid_credentials', message: 'Email or password is incorrect.' },
    });
    const lines = (host: HTMLElement) =>
      Array.from(query(host, '#sign-in-summary').children).map((line) =>
        (line.textContent ?? '').replace(/\s+/g, ' ').trim(),
      );

    it('says nothing of it for two refusals, then from the third, before the just-signed-up line', async () => {
      const login = vi.fn(() => Promise.reject(WRONG));
      const { fixture, host } = await render({ login });
      fill(host, 'Email', 'nour@example.test');
      fill(host, 'Password', 'wrong-password');

      for (const refusal of [1, 2]) {
        press(host, 'Sign in');
        await settle(fixture);
        expect(host.querySelector('[data-lock-ahead]'), `refusal ${refusal}`).toBeNull();
      }

      press(host, 'Sign in');
      await settle(fixture);
      expect(lines(host)).toEqual([
        'Email or password is incorrect.',
        'Five wrong passwords in a row lock the account for 15 minutes. Not sure? Reset your password.',
        'Just signed up? Open the link we emailed you to choose your password.',
        'Send it again',
      ]);
      expect(query<HTMLAnchorElement>(host, '[data-lock-ahead] a').getAttribute('href')).toBe(
        '/auth/forgot-password',
      );

      // Another address reads alike: the page counts its own refusals and asks the server nothing.
      fill(host, 'Email', 'someone-else@example.test');
      press(host, 'Sign in');
      await settle(fixture);
      expect(host.querySelector('[data-lock-ahead]')).not.toBeNull();
    });

    it('says it under no lock and no failed connection, even after three wrong passwords', async () => {
      const answers: unknown[] = [
        WRONG,
        WRONG,
        WRONG,
        new HttpErrorResponse({
          status: 429,
          error: { code: 'account_locked' },
          headers: new HttpHeaders({ 'Retry-After': '840' }),
        }),
        new HttpErrorResponse({ status: 0 }),
      ];
      const login = vi.fn(() => Promise.reject(answers.shift()));
      const { fixture, host } = await render({ login });
      fill(host, 'Email', 'nour@example.test');
      fill(host, 'Password', 'wrong-password');

      const said: boolean[] = [];
      for (let attempt = 0; attempt < 5; attempt++) {
        press(host, 'Sign in');
        await settle(fixture);
        said.push(host.querySelector('[data-lock-ahead]') !== null);
      }

      expect(said).toEqual([false, false, true, false, false]);
    });

    it('counts only refused passwords: a failed connection between two is not a third', async () => {
      const answers: unknown[] = [WRONG, new HttpErrorResponse({ status: 0 }), WRONG];
      const login = vi.fn(() => Promise.reject(answers.shift()));
      const { fixture, host } = await render({ login });
      fill(host, 'Email', 'nour@example.test');
      fill(host, 'Password', 'wrong-password');

      for (let attempt = 0; attempt < 3; attempt++) {
        press(host, 'Sign in');
        await settle(fixture);
      }

      expect(login).toHaveBeenCalledTimes(3);
      expect(host.querySelector('[data-lock-ahead]')).toBeNull();
    });
  });

  /** A locked account was told its password was wrong, even when it was right (AUTH-2). */
  it('says a locked account is locked, and when to try again', async () => {
    const host = await refusedWith(
      new HttpErrorResponse({
        status: 429,
        error: { code: 'account_locked' },
        headers: new HttpHeaders({ 'Retry-After': '840' }),
      }),
    );

    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'This account is locked after too many wrong passwords. Try again in 14 minutes.',
    );
    expect(host.querySelector('[data-just-signed-up]')).toBeNull();
  });

  /** A gym's phones share one address behind its Wi-Fi; a busy one is not a wrong password (AUTH-15). */
  it('says too many attempts came from this network, and when to try again', async () => {
    const host = await refusedWith(
      new HttpErrorResponse({
        status: 429,
        error: { code: 'too_many_attempts' },
        headers: new HttpHeaders({ 'Retry-After': '37' }),
      }),
    );

    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'Too many attempts from this network. Try again in a minute.',
    );
    expect(host.querySelector('[data-just-signed-up]')).toBeNull();
  });

  it('does not blame the password for a failure that never reached the password check', async () => {
    const host = await refusedWith(new HttpErrorResponse({ status: 0 }));

    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'You couldn’t be signed in. Check your connection and try again.',
    );
    expect(host.querySelector('[data-just-signed-up]')).toBeNull();
  });
});

/**
 * Sign-in is rendered at build time (audit UIQ-13), so on a slow connection its fields can be typed
 * into, or filled by a password manager, before the app takes the page over.
 */
describe('SignIn as the pre-rendered page', () => {
  afterEach(() => {
    document.querySelectorAll('[data-prerendered]').forEach((element) => element.remove());
    TestBed.resetTestingModule();
  });

  /** The page's fields as the build drew them, ahead of the app's own in the document. */
  function prerenderedFields(email: string, password: string, remember: boolean): void {
    const page = document.createElement('div');
    page.setAttribute('data-prerendered', '');
    page.innerHTML =
      '<input id="sign-in-email" type="email"><input id="sign-in-password" type="password">' +
      '<input id="sign-in-remember" type="checkbox">';
    document.body.prepend(page);
    (page.querySelector('#sign-in-email') as HTMLInputElement).value = email;
    (page.querySelector('#sign-in-password') as HTMLInputElement).value = password;
    (page.querySelector('#sign-in-remember') as HTMLInputElement).checked = remember;
  }

  it('starts from what was typed before the app arrived, so the first sign-in sends it', async () => {
    prerenderedFields('maya@example.test', 'typed-early', true);
    const { fixture, host, auth, router } = await render();
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    press(host, 'Sign in');
    await settle(fixture);

    expect(auth.login).toHaveBeenCalledWith('maya@example.test', 'typed-early', true);
  });

  it('starts empty on any later visit, when the fields are the ones it has just drawn', async () => {
    const { fixture, host, auth } = await render();

    press(host, 'Sign in');
    await settle(fixture);

    expect(auth.login).not.toHaveBeenCalled();
    expect(query(host, '[role="alert"]').textContent).toContain('Enter your email address.');
  });

  // The build draws the button disabled until the app is live; scripts/check-prerender.mjs and the
  // `built` Playwright project check the rendered page, where the build's render runs.
  it('submits once the app is live', async () => {
    const { host } = await render();

    expect(button(host, 'Sign in').disabled).toBe(false);
    expect(button(host, 'Sign in').type).toBe('submit');
    expect(button(host, 'Sign in').classList.contains('tb-button--loading')).toBe(false);
  });

  /** CX08b: until the app is live the button says so, in the kit's loading look, and stays disabled. */
  it('reads "Getting ready…" while the app is not live yet', async () => {
    const { fixture, host } = await render();
    (fixture.componentInstance as unknown as { live: { set(value: boolean): void } }).live.set(
      false,
    );
    fixture.detectChanges();

    const waiting = button(host, 'Getting ready…');
    expect(waiting.disabled).toBe(true);
    expect(waiting.classList.contains('tb-button--loading')).toBe(true);
    expect(waiting.getAttribute('aria-disabled')).toBe('true');
    expect(host.querySelector('#sign-in-remember-help')).toBeNull();
  });
});
