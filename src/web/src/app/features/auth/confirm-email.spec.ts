import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ConfirmationLinkRequest,
  ConfirmEmailCheckRequest,
  ConfirmEmailCheckResponse,
  ConfirmEmailRequest,
  LegalDocumentToAccept,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { ActionTokenScrubber } from '../../core/security/action-token.service';
import { CsrfService } from '../../core/security/csrf.service';
import { button, fill, press, query, settle, tick } from '../../../testing/dom';
import { ConfirmEmail } from './confirm-email';
import { ConfirmEmailApi } from './confirm-email-api';
import { ConfirmationLinkApi } from './confirmation-link-sender';

const ACCOUNT = '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f';
const LINK = { userId: ACCOUNT, code: 'confirm-code-1' };
const PASSWORD = 'cedar and sea at dawn';
const RULE = 'At least 12 characters. A few words together work well.';
const TERMS: LegalDocumentToAccept = {
  id: 'terms-1',
  kind: 'ConsumerTerms',
  version: '1',
  culture: 'en',
  context: 'Platform',
  acceptanceStatement: 'Placeholder sentence for the Consumer terms.',
  contentUri: '/api/legal/documents/terms-1',
  publishedAtUtc: '2026-11-01T00:00:00Z',
};
const ADDRESS = 'rana@mail.example';
const TRAINEE: ConfirmEmailCheckResponse = {
  passwordNeeded: true,
  documents: [],
  email: ADDRESS,
  traineeSignUp: true,
};
/** A coach's registration chooses its password here too (T2c), and is no sign-up into the house (CX08a). */
const COACH_SIGN_UP: ConfirmEmailCheckResponse = { ...TRAINEE, traineeSignUp: false };
const COACH: ConfirmEmailCheckResponse = {
  passwordNeeded: false,
  documents: [],
  email: ADDRESS,
  traineeSignUp: false,
};
const MARK = 'tb.kept-signed-in';
/** The page's own words for a link the server refused, or one it could never read (CX07b). */
const USED_OR_OLD = 'This link was already used, or it’s more than a day old.';
const SPENT = new HttpErrorResponse({
  status: 400,
  error: {
    code: 'invalid_or_expired_token',
    message: 'This confirmation link has expired or was already used.',
  },
});

const confirmationLinks = vi.fn((body: ConfirmationLinkRequest) => {
  void body;
  return of({ message: 'queued', developmentActionUrl: null, emailAvailable: true });
});

interface Visit {
  readonly params?: Record<string, string>;
  readonly check?: (request: ConfirmEmailCheckRequest) => Observable<ConfirmEmailCheckResponse>;
  readonly confirm?: (request: ConfirmEmailRequest) => Observable<void>;
  /** Who the session read finds after confirming: the person, or nobody (a blocked account). */
  readonly signedInAfter?: boolean;
}

async function render(visit: Visit = {}) {
  const scrubber = { scrub: vi.fn(() => Promise.resolve()) };
  const user = signal<{ id: string; email: string } | null>(null);
  const auth = {
    user,
    initialize: vi.fn(() => {
      if (visit.signedInAfter ?? true) user.set({ id: 'user-rana', email: 'rana@mail.example' });
      return Promise.resolve();
    }),
  };
  const csrf = { refresh: vi.fn(() => Promise.resolve()) };
  const api = {
    check: vi.fn<(request: ConfirmEmailCheckRequest) => Observable<ConfirmEmailCheckResponse>>(
      visit.check ?? (() => of(TRAINEE)),
    ),
    confirm: vi.fn<(request: ConfirmEmailRequest) => Observable<void>>(
      visit.confirm ?? (() => of(undefined)),
    ),
  };
  await TestBed.configureTestingModule({
    imports: [ConfirmEmail],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: link(visit.params ?? LINK) },
      { provide: ConfirmEmailApi, useValue: api },
      { provide: AuthStore, useValue: auth },
      { provide: CsrfService, useValue: csrf },
      { provide: ActionTokenScrubber, useValue: scrubber },
      { provide: ConfirmationLinkApi, useValue: { request: confirmationLinks } },
    ],
  }).compileComponents();

  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ConfirmEmail);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api,
    auth,
    csrf,
    scrubber,
    navigate,
  };
}

function link(params: Record<string, string>) {
  return { snapshot: { queryParamMap: convertToParamMap(params) } };
}

function summary(host: HTMLElement): HTMLElement {
  return query<HTMLElement>(host, '#confirm-email-summary');
}

/** One box (CX07b, the coachless plan's default 13): the password is asked once, with its eye. */
function choosePassword(host: HTMLElement): void {
  fill(host, 'Password', PASSWORD);
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('ConfirmEmail', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('opening the link', () => {
    /**
     * E21: a mail scanner that opens the link and runs its scripts used to confirm the account and take a
     * week's place. Now the page only reads the link, which spends nothing, and waits for the person.
     */
    it('reads the link without confirming it, then asks for a password before anything is confirmed', async () => {
      const { host, api, csrf, scrubber } = await render();

      expect(csrf.refresh).toHaveBeenCalled();
      expect(api.check).toHaveBeenCalledExactlyOnceWith({
        userId: ACCOUNT,
        code: 'confirm-code-1',
      });
      expect(api.confirm).not.toHaveBeenCalled();
      // The code stays in the address while nothing has been presented for good: a reload still works.
      expect(scrubber.scrub).not.toHaveBeenCalled();
      // The link's own account is named (CX07b), and a password manager is told which account it is.
      expect(textOf(query(host, '.auth-lead'))).toBe(
        'Choose a password for rana@mail.example. You’ll use it to sign in.',
      );
      expect(query(host, '.auth-lead bdi').textContent).toBe(ADDRESS);
      const username = query<HTMLInputElement>(host, 'input[autocomplete="username"]');
      expect(username.value).toBe(ADDRESS);
      expect(username.hidden).toBe(true);
      expect(username.readOnly).toBe(true);
      expect(username.form).toBe(query(host, 'form'));
      const password = query<HTMLInputElement>(host, '#confirm-email-password');
      expect(password.type).toBe('password');
      expect(password.autocomplete).toBe('new-password');
      // One box with its eye: "Confirm password" went (default 13).
      expect(host.querySelectorAll('input[type="password"]')).toHaveLength(1);
      expect(host.querySelector('app-password-reveal button')).not.toBeNull();
      expect(host.textContent).not.toContain('Confirm password');
      // The rule is said before typing (T2b), in the words of the rule T2a2 built.
      expect(host.textContent).toContain(RULE);
      expect(host.textContent).not.toContain('upper, lower');
      expect(button(host, 'Confirm and sign in')).toBeTruthy();
      expect(host.querySelector('fieldset[data-legal]')).toBeNull();
    });

    it('says it is reading the link while the server works, with the ellipsis character', async () => {
      const { host, api } = await render({ check: () => new Subject<ConfirmEmailCheckResponse>() });

      // Audit WEB-16: the app writes "…", never three dots.
      expect(query(host, '[role="status"]').textContent?.trim()).toBe('Checking your link…');
      expect(api.confirm).not.toHaveBeenCalled();
    });

    it('shows the documents in force beside their own sentences, from the link itself', async () => {
      const { host } = await render({
        check: () => of({ ...TRAINEE, documents: [TERMS] }),
      });

      const legal = query(host, 'fieldset[data-legal]');
      expect(legal.textContent).toContain('Placeholder sentence for the Consumer terms.');
      expect(query<HTMLAnchorElement>(legal, 'a').getAttribute('href')).toBe('/legal/terms-1');
    });

    it('keeps the earlier sentence when a link that checks out names no address', async () => {
      const { host } = await render({ check: () => of({ ...TRAINEE, email: '' }) });

      expect(textOf(query(host, '.auth-lead'))).toBe(
        'Choose a password to finish. You’ll use it to sign in.',
      );
    });

    it('says the link is incomplete instead of calling the server with nothing', async () => {
      const { host, api, scrubber } = await render({ params: { userId: 'user-1' } });

      expect(api.check).not.toHaveBeenCalled();
      expect(host.textContent).toContain('This confirmation link is incomplete.');
      expect(scrubber.scrub).toHaveBeenCalledOnce();
      expect(host.querySelector('form')).toBeNull();
    });

    it('reports a spent or expired link in its own words, naming no account, and takes its code out of the address', async () => {
      const { host, api, scrubber } = await render({ check: () => throwError(() => SPENT) });

      expect(host.textContent).toContain(USED_OR_OLD);
      expect(host.textContent).not.toContain('expired or was already used');
      expect(host.textContent).not.toContain('@');
      expect(host.querySelector('form')).toBeNull();
      // A status drawn already filled is not read out: the focus brings the notice to a screen reader.
      expect(document.activeElement).toBe(query(host, '.auth-message--notice'));
      expect(api.confirm).not.toHaveBeenCalled();
      expect(scrubber.scrub).toHaveBeenCalledOnce();
    });

    it('offers Try again when the link could not be read, and keeps the code for it', async () => {
      const answers = [
        () => throwError(() => new HttpErrorResponse({ status: 0 })),
        () => of(TRAINEE),
      ];
      const { fixture, host, api, scrubber } = await render({
        check: () => (answers.shift() ?? (() => of(TRAINEE)))(),
      });

      expect(query(host, '[role="alert"]').textContent).toContain('connection');
      expect(host.querySelector('[data-resend]')).toBeNull();
      expect(scrubber.scrub).not.toHaveBeenCalled();

      press(host, 'Try again');
      await settle(fixture);

      expect(api.check).toHaveBeenCalledTimes(2);
      expect(button(host, 'Confirm and sign in')).toBeTruthy();
      // The pressed button went with the failure; focus goes on to the page's heading, not to the page.
      expect(document.activeElement).toBe(query(host, 'h1'));
    });

    it('asks nothing of the server for a link whose account is not a real id, and offers the email page', async () => {
      // The server cannot read such an id (400 request_invalid), so Try again could never help.
      const { host, api, scrubber } = await render({ params: { userId: 'user-1', code: 'abc' } });

      expect(api.check).not.toHaveBeenCalled();
      expect(host.textContent).toContain(USED_OR_OLD);
      expect(host.textContent).not.toContain('Try again');
      expect(scrubber.scrub).toHaveBeenCalledOnce();
      const anchor = [...host.querySelectorAll('a')].find(
        (candidate) => candidate.textContent?.trim() === 'Send a new link',
      );
      expect(anchor?.getAttribute('href')).toBe('/auth/confirmation-link');
    });
  });

  describe('choosing the password', () => {
    it('asks for the password once and each document before sending anything', async () => {
      const { fixture, host, api } = await render({
        check: () => of({ ...TRAINEE, documents: [TERMS] }),
      });

      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(api.confirm).not.toHaveBeenCalled();
      const said = summary(host).textContent ?? '';
      expect(said).toContain('Your account can');
      expect(said).toContain('Use at least 12 characters. A few words together work well.');
      expect(said).not.toContain('Enter the same password again.');
      expect(said).toContain('Tick the box for the Consumer terms.');
    });

    it('confirms with the password and the ticked documents, reads the session again and opens Today', async () => {
      const { fixture, host, api, auth, csrf, scrubber, navigate } = await render({
        check: () => of({ ...TRAINEE, documents: [TERMS] }),
      });

      choosePassword(host);
      tick(host, 'Placeholder sentence for the Consumer terms.');
      await settle(fixture);
      csrf.refresh.mockClear();
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(csrf.refresh).toHaveBeenCalled();
      expect(api.confirm).toHaveBeenCalledExactlyOnceWith({
        userId: ACCOUNT,
        code: 'confirm-code-1',
        password: PASSWORD,
        legalDocumentIds: ['terms-1'],
        keepSignedIn: true,
      });
      // The new session's antiforgery token comes with reading the session again (L26).
      expect(auth.initialize).toHaveBeenCalledWith(true);
      expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true });
      expect(scrubber.scrub).toHaveBeenCalledOnce();
    });

    it('says Confirming… while the server works and sends one confirmation for two taps', async () => {
      const pending = new Subject<void>();
      const { fixture, host, api } = await render({ confirm: () => pending });

      choosePassword(host);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);
      expect(host.textContent).toContain('Confirming…');
      query<HTMLButtonElement>(host, 'button[type="submit"]').click();
      await settle(fixture);

      expect(api.confirm).toHaveBeenCalledOnce();
    });

    it('keeps a refused password in its box, with the rule’s own words under it until it changes (CX07b)', async () => {
      const refused = new HttpErrorResponse({
        status: 400,
        error: {
          errors: {
            password: ['This password is too common and easy to guess. Try a few words together.'],
          },
        },
      });
      const { fixture, host, auth } = await render({ confirm: () => throwError(() => refused) });

      choosePassword(host);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      const words = 'This password is too common and easy to guess. Try a few words together.';
      expect(query(host, '#confirm-email-password-error').textContent).toContain(words);
      expect(summary(host).textContent).toContain(words);
      expect(query<HTMLInputElement>(host, '#confirm-email-password').value).toBe(PASSWORD);
      expect(auth.initialize).not.toHaveBeenCalled();
      expect(document.activeElement?.id).toBe('confirm-email-summary');

      // Leaving the field (Enter sent the form from it, then focus moved) keeps the server's words.
      query<HTMLInputElement>(host, '#confirm-email-password').dispatchEvent(new Event('blur'));
      await settle(fixture);
      expect(query(host, '#confirm-email-password-error').textContent).toContain(words);

      // A new password puts the help back, and takes the refusal out of the summary too (V11).
      fill(host, 'Password', 'a different long password');
      await settle(fixture);
      expect(host.querySelector('#confirm-email-password-error')).toBeNull();
      expect(host.textContent).toContain(RULE);
      expect(summary(host).textContent?.trim()).toBe('');
    });

    it('leaves a page the person already left alone when the answer comes', async () => {
      const pending = new Subject<void>();
      const { fixture, host, scrubber, auth } = await render({ confirm: () => pending });

      choosePassword(host);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);
      fixture.destroy();
      pending.next();
      pending.complete();
      await new Promise((resolve) => setTimeout(resolve));

      // Scrubbing a page left would navigate back to it.
      expect(scrubber.scrub).not.toHaveBeenCalled();
      expect(auth.initialize).not.toHaveBeenCalled();
    });

    it('reads the documents again from the link when the server says they changed', async () => {
      const answers = [{ ...TRAINEE }, { ...TRAINEE, documents: [TERMS] }];
      const { fixture, host, api } = await render({
        check: () => of(answers.shift() ?? { ...TRAINEE, documents: [TERMS] }),
        confirm: () =>
          throwError(
            () =>
              new HttpErrorResponse({
                status: 400,
                error: { code: 'legal_acceptance_required', message: 'Read and accept.' },
              }),
          ),
      });

      choosePassword(host);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(api.check).toHaveBeenCalledTimes(2);
      expect(summary(host).textContent).toContain(
        'The documents to accept changed while this page was open.',
      );
      expect(host.querySelector('fieldset[data-legal]')).not.toBeNull();
    });

    it('goes on to sign in when the account is confirmed without a session (a blocked account)', async () => {
      const { fixture, host, navigate } = await render({ signedInAfter: false });

      choosePassword(host);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(navigate).not.toHaveBeenCalled();
      expect(host.textContent).toContain('Email confirmed');
      expect(query<HTMLAnchorElement>(host, 'a.tb-button').getAttribute('href')).toBe(
        '/auth/sign-in',
      );
    });
  });

  /** Q8 (a): "Keep me signed in on this phone", ticked, on a trainee's password page alone (CX08b). */
  describe('staying signed in on this phone', () => {
    const box = (host: HTMLElement) => host.querySelector<HTMLInputElement>('#confirm-email-keep');

    it('offers a trainee the box ticked, under the password, with its hint tied to it', async () => {
      const { host } = await render();

      const keep = box(host)!;
      expect(keep.checked).toBe(true);
      expect(textOf(keep.closest('app-checkbox'))).toBe('Keep me signed in on this phone');
      const hint = query(host, '#confirm-email-keep-help');
      expect(textOf(hint)).toBe('Not your phone? Untick this.');
      expect(keep.getAttribute('aria-describedby')?.split(' ')).toContain(
        'confirm-email-keep-help',
      );
      // Under the password, before the button.
      const password = query(host, '#confirm-email-password');
      expect(
        password.compareDocumentPosition(keep) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('keeps the trainee signed in as the box stands, and leaves the mark on this phone', async () => {
      const { fixture, host, api, navigate } = await render();

      choosePassword(host);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(api.confirm.mock.calls[0][0].keepSignedIn).toBe(true);
      expect(localStorage.getItem(MARK)).toBe('1');
      expect(navigate).toHaveBeenCalledWith('/', { replaceUrl: true });
    });

    it('sends false once unticked, and removes a mark another sign-in left', async () => {
      localStorage.setItem(MARK, '1');
      localStorage.setItem('tb.me:user-omar:first-run.not-now', 'closed');
      const { fixture, host, api } = await render();

      choosePassword(host);
      tick(host, 'Keep me signed in on this phone', false);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(api.confirm.mock.calls[0][0].keepSignedIn).toBe(false);
      expect(localStorage.getItem(MARK)).toBeNull();
      expect(localStorage.getItem('tb.me:user-omar:first-run.not-now')).toBeNull();
    });

    it('offers a coach’s registration no box, sends false and leaves no mark', async () => {
      const { fixture, host, api } = await render({ check: () => of(COACH_SIGN_UP) });

      expect(box(host)).toBeNull();
      expect(host.textContent).not.toContain('Not your phone?');
      choosePassword(host);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(api.confirm.mock.calls[0][0].keepSignedIn).toBe(false);
      expect(localStorage.getItem(MARK)).toBeNull();
    });

    it('leaves no mark when the confirmation makes no session: a blocked account', async () => {
      const { fixture, host, api } = await render({ signedInAfter: false });

      choosePassword(host);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(api.confirm.mock.calls[0][0].keepSignedIn).toBe(true);
      expect(localStorage.getItem(MARK)).toBeNull();
    });
  });

  /** The frame's line names meals, check-ins and messages for coaches' clients: a trainee's door leaves it out (T24c). */
  describe('the frame’s line for coaches', () => {
    const summary = (host: HTMLElement) => host.querySelector('.auth__summary');

    it('leaves it out on a trainee’s password page', async () => {
      const { host } = await render();

      expect(query(host, '#confirm-email-password')).toBeTruthy();
      expect(summary(host)).toBeNull();
    });

    it('keeps it on a coach’s registration', async () => {
      const { host } = await render({ check: () => of(COACH_SIGN_UP) });

      expect(textOf(summary(host))).toBe(
        'Training, meals, check-ins and messages for every client, in one place.',
      );
    });
  });

  describe('a link that needs no password', () => {
    it('confirms with one tap and goes on to sign in, with no session read', async () => {
      const { fixture, host, api, auth } = await render({ check: () => of(COACH) });

      expect(host.querySelector('input[type="password"]')).toBeNull();
      // The account is named over the one button (CX07b); no username field, since no password is saved.
      expect(textOf(query(host, '.auth-lead'))).toBe('Confirm the email rana@mail.example.');
      expect(host.querySelector('input[autocomplete="username"]')).toBeNull();
      expect(api.confirm).not.toHaveBeenCalled();

      press(host, 'Confirm my email');
      await settle(fixture);

      expect(api.confirm).toHaveBeenCalledExactlyOnceWith({
        userId: ACCOUNT,
        code: 'confirm-code-1',
        password: null,
        legalDocumentIds: null,
        keepSignedIn: false,
      });
      expect(auth.initialize).not.toHaveBeenCalled();
      expect(host.textContent).toContain('Email confirmed');
      expect(document.activeElement?.textContent?.trim()).toBe('Email confirmed');
      // Nothing to send again once the email is confirmed.
      expect(host.querySelector('[data-resend]')).toBeNull();
    });
  });

  describe('a link that stopped working', () => {
    it('offers a new link when it was spent before the person confirmed', async () => {
      const { fixture, host } = await render({ confirm: () => throwError(() => SPENT) });

      choosePassword(host);
      await settle(fixture);
      press(host, 'Confirm and sign in');
      await settle(fixture);

      expect(host.querySelector('form')).toBeNull();
      expect(host.textContent).toContain(USED_OR_OLD);
      expect(host.querySelector('app-confirmation-link-resend')).not.toBeNull();
      // A notice, not an error: most who meet it have finished signing up (CX07b).
      const notice = query(host, '.auth-message');
      expect(document.activeElement).toBe(notice);
      expect(notice.classList).toContain('auth-message--notice');
      expect(notice.getAttribute('role')).toBe('status');
      expect(host.querySelector('[role="alert"]')).toBeNull();
    });

    it('offers Sign in first, then a new link, and no small Return to sign in (CX07b)', async () => {
      const { host } = await render({ check: () => throwError(() => SPENT) });

      const choices = Array.from(host.querySelectorAll('[data-resend] .auth-choice'));
      expect(choices.map((choice) => textOf(choice.querySelector('p')))).toEqual([
        'Already chose your password?',
        'Never finished signing up?',
      ]);
      const signIn = query<HTMLAnchorElement>(choices[0], 'a');
      expect(textOf(signIn)).toBe('Sign in');
      expect(signIn.getAttribute('href')).toBe('/auth/sign-in');
      // Filled first, outlined second.
      expect(signIn.classList).toContain('tb-button--filled');
      const resend = query<HTMLButtonElement>(choices[1], 'app-confirmation-link-resend button');
      expect(textOf(resend)).toBe('Send a new link');
      expect(resend.classList).toContain('tb-button--outlined');
      // Not resting at the start: this page sent nothing.
      expect(resend.disabled).toBe(false);
      expect(host.textContent).not.toContain('Return to sign in');
    });

    it('sends a new link for the account the failed link named, read before the scrub (T1b)', async () => {
      confirmationLinks.mockClear();
      const { fixture, host, scrubber } = await render({ check: () => throwError(() => SPENT) });
      expect(scrubber.scrub).toHaveBeenCalledOnce();

      press(host, 'Send a new link');
      await settle(fixture);

      expect(confirmationLinks).toHaveBeenCalledWith({ email: null, userId: ACCOUNT });
      expect(host.querySelector('[data-resend] [role="status"]')?.textContent).toContain(
        'a new link is on its way',
      );
      // Outside the page's own line, so the answer is announced once.
      expect(host.querySelector('.auth-message [data-resend]')).toBeNull();
      // The button then rests, its clock hidden from screen readers.
      const resend = query<HTMLButtonElement>(
        host,
        '[data-resend] app-confirmation-link-resend button',
      );
      expect(resend.disabled).toBe(true);
      // Real timers: a second may pass before the read, so the clock is matched, not pinned.
      expect(textOf(resend)).toMatch(/^Send a new link in [12]:\d\d$/);
    });

    it('sends a link that names no account to the page that asks for the email', async () => {
      const visits: Visit[] = [
        { params: { userId: 'user-1', code: 'stale' } },
        { params: { code: 'stale' } },
      ];
      for (const visit of visits) {
        const { host, api } = await render(visit);

        expect(api.check).not.toHaveBeenCalled();
        expect(host.querySelector('app-confirmation-link-resend')).toBeNull();
        const anchor = [...host.querySelectorAll('a')].find(
          (candidate) => candidate.textContent?.trim() === 'Send a new link',
        );
        expect(anchor?.getAttribute('href')).toBe('/auth/confirmation-link');
        // Outlined, second after Sign in (CX07b).
        expect(anchor?.classList).toContain('tb-button--outlined');
        expect(anchor?.closest('[data-new-link]')).not.toBeNull();
        TestBed.resetTestingModule();
      }
    });
  });
});
