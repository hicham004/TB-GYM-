import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal, type DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { RegistrationResponse } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { WebsiteAnalytics } from '../../core/website/website-analytics';
import { WebsiteSettingsStore } from '../../core/website/website-settings';
import { button, field, fill, press, query, settle, tick } from '../../../testing/dom';
import { ConfirmationLinkApi } from './confirmation-link-sender';
import { RegisterCoach } from './register-coach';

const REGISTERED: RegistrationResponse = {
  email: 'coach@example.test',
  developmentConfirmationUrl: null,
  emailAvailable: true,
};

/** The zone this test's device says it is in; registration starts there. */
function deviceZone(timeZone: string) {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    timeZone,
  } as Intl.ResolvedDateTimeFormatOptions);
}

const confirmationLinks = vi.fn(() =>
  of({ message: 'queued', developmentActionUrl: null, emailAvailable: true }),
);

/**
 * The page with its session's answer: `user` is who is known when the page opens (nobody, unless a
 * test says so), and the check resolves at once unless the test holds it until `session.answer`.
 */
async function render(
  api: Partial<ApiClient> = {},
  visit: { user?: object | null; holdTheCheck?: boolean } = {},
) {
  const userState = signal<object | null>(visit.user ?? null);
  let answer: () => void = () => undefined;
  const check = visit.holdTheCheck
    ? new Promise<void>((resolve) => (answer = resolve))
    : Promise.resolve();
  const auth = { user: userState, initialize: vi.fn(() => check) };
  const settings = { load: vi.fn(() => Promise.resolve()) };
  const closed = vi.fn();
  // The count's end comes with the page's own DestroyRef: the double notes when that page closes.
  const analytics = { pageview: vi.fn((page: DestroyRef) => void page.onDestroy(closed)) };
  await TestBed.configureTestingModule({
    imports: [RegisterCoach],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: { registerCoach: vi.fn(() => of(REGISTERED)), ...api },
      },
      { provide: ConfirmationLinkApi, useValue: { request: confirmationLinks } },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: AuthStore, useValue: auth },
      { provide: WebsiteSettingsStore, useValue: settings },
      { provide: WebsiteAnalytics, useValue: analytics },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(RegisterCoach);
  await settle(fixture);
  const session = {
    answer: async (who: object | null) => {
      userState.set(who);
      answer();
      await check;
      if (fixture.componentRef.hostView.destroyed)
        await new Promise((resolve) => setTimeout(resolve));
      else await settle(fixture);
    },
  };
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api: TestBed.inject(ApiClient),
    auth,
    settings,
    analytics,
    closed,
    session,
  };
}

/** Fills every field the form requires: the name, the space's name and the email (T2c: no password). */
function fillRegistration(host: HTMLElement) {
  fill(host, 'Your name', 'Tarek Bou');
  fill(host, 'Coaching space name', 'TB Gym');
  fill(host, 'Email', 'coach@example.test');
}

/** Each link's words and where it goes. */
const links = (root: Element) =>
  Array.from(root.querySelectorAll('a')).map((link) => [
    (link.textContent ?? '').replace(/\s+/g, ' ').trim(),
    link.getAttribute('href'),
  ]);

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The sheet on top, which the CDK draws outside the page. */
const sheet = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

describe('RegisterCoach', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  /**
   * Registration is the only way a coach enters the product at all, and the form returns early on
   * an invalid model. A field the template fails to bind would leave the button live and the click
   * inert, with nothing on screen to say why.
   */
  it('creates the workspace from what was typed, in this device’s time zone and the chosen currency', async () => {
    deviceZone('Asia/Dubai');
    const { fixture, host, api } = await render();

    fillRegistration(host);
    tick(host, 'Lebanese pound');
    await settle(fixture);

    expect(button(host, 'Create coach account').disabled).toBe(false);
    press(host, 'Create coach account');
    await settle(fixture);

    // Nothing that lets a person in (T2c): no password and no document; both are chosen with the link.
    expect(api.registerCoach).toHaveBeenCalledWith({
      displayName: 'Tarek Bou',
      email: 'coach@example.test',
      workspaceName: 'TB Gym',
      timeZoneId: 'Asia/Dubai',
      defaultCulture: 'en-LB',
      defaultCurrencyCode: 'LBP',
      weekStartsOn: 'Monday',
    });
  });

  /** T2c (D19, L1): the password and the documents move to the page the emailed link opens. */
  it('asks no password and no document, and says where the password is chosen', async () => {
    const { host } = await render();

    expect(() => field(host, 'Password')).toThrow();
    expect(() => field(host, 'Confirm password')).toThrow();
    expect(host.querySelector('input[type="password"]')).toBeNull();
    expect(host.querySelector('[data-legal]')).toBeNull();
    expect(host.textContent).toContain(
      'We email you a link to confirm your address. You choose your password there.',
    );
  });

  /**
   * Audit AUTH-5: the zone was a text box that wanted "Asia/Beirut" and refused "Beirut", the
   * currency a code to type and the language a select of one. They are chosen as Settings › Name
   * and region chooses them.
   */
  it('starts in Beirut and US dollars when the device cannot say its zone, with no language to pick', async () => {
    deviceZone('Etc/Unknown');
    const { host } = await render();

    expect(textOf(host.querySelector('[data-zone] strong'))).toBe('Beirut, Asia');
    expect(field(host, 'US dollar').checked).toBe(true);
    expect(textOf(host.querySelector('[data-currency-line]'))).toBe(
      'New plans are priced in US Dollar (USD). You can change it later in Settings.',
    );
    expect(host.querySelector('select')).toBeNull();
    expect(host.textContent).toContain('Emails and invitations go out in English for now.');
    expect(() => field(host, 'Time zone')).toThrow();
  });

  it('finds the time zone by city in a light sheet and registers in it', async () => {
    deviceZone('Asia/Beirut');
    const { fixture, host, api } = await render();

    press(host, 'Change');
    await settle(fixture);
    expect(textOf(sheet()?.querySelector('h2'))).toBe('Time zone');
    // The signed-out pages are always light, so the sheet over them is too.
    expect(sheet()!.closest('.cdk-overlay-pane')?.getAttribute('data-mode')).toBe('light');
    expect(textOf(sheet()!.querySelector('[aria-current="true"] .zone-name'))).toBe('Beirut Asia');

    fill(sheet()!, 'Search by city', 'dubai');
    await settle(fixture);
    const options = Array.from(sheet()!.querySelectorAll<HTMLButtonElement>('.zone-option'));
    expect(options.map((option) => textOf(option.querySelector('.zone-name')))).toEqual([
      'Dubai Asia',
    ]);
    options[0].click();
    await settle(fixture);

    expect(sheet()).toBeNull();
    expect(textOf(host.querySelector('[data-zone] strong'))).toBe('Dubai, Asia');
    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);
    expect(api.registerCoach).toHaveBeenCalledWith(
      expect.objectContaining({ timeZoneId: 'Asia/Dubai', defaultCurrencyCode: 'USD' }),
    );
  });

  it('takes another currency by its code, and refuses one that is not a currency', async () => {
    const { fixture, host, api } = await render();

    fillRegistration(host);
    tick(host, 'Another');
    await settle(fixture);
    fill(host, 'Currency code', 'zzq');
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    expect(api.registerCoach).not.toHaveBeenCalled();
    expect(query(host, '[role="alert"]').textContent).toContain(
      'ZZQ isn’t a currency code. Try one like EUR or AED.',
    );
    expect(document.activeElement).toBe(query(host, '[role="alert"]'));

    fill(host, 'Currency code', 'eur');
    await settle(fixture);
    expect(textOf(host.querySelector('[data-currency-line]'))).toBe(
      'New plans are priced in Euro (EUR). You can change it later in Settings.',
    );
    press(host, 'Create coach account');
    await settle(fixture);
    expect(api.registerCoach).toHaveBeenCalledWith(
      expect.objectContaining({ defaultCurrencyCode: 'EUR' }),
    );
  });

  /** CX07a (D19): a new coach's address takes the trainees' rule, so a link can reach it. */
  it('refuses an address with no dot after the @ under the email and in the summary, and sends nothing', async () => {
    const { fixture, host, api } = await render();

    fillRegistration(host);
    fill(host, 'Email', 'coach@example');
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    expect(api.registerCoach).not.toHaveBeenCalled();
    const summary = query(host, '#register-summary');
    expect(Array.from(summary.querySelectorAll(':scope > span')).map(textOf)).toEqual([
      "Your coaching space can't be created yet:",
      'Enter an email address in the format name@example.com.',
    ]);
    expect(document.activeElement).toBe(summary);
    const email = field(host, 'Email');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(textOf(host.querySelector(`#${email.getAttribute('aria-describedby')}`))).toBe(
      'Enter an email address in the format name@example.com.',
    );

    fill(host, 'Email', 'coach@example.lb');
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);
    expect(api.registerCoach).toHaveBeenCalledTimes(1);
    expect(api.registerCoach).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'coach@example.lb' }),
    );
  });

  it('marks the fields for password managers and autofill', async () => {
    const { host } = await render();

    expect(field(host, 'Your name').getAttribute('autocomplete')).toBe('name');
    expect(field(host, 'Coaching space name').getAttribute('autocomplete')).toBe('organization');
    expect(field(host, 'Email').getAttribute('autocomplete')).toBe('email');
  });

  it('says it is creating the space while the server works, with the ellipsis character', async () => {
    const answer = new Subject<RegistrationResponse>();
    const { fixture, host } = await render({ registerCoach: vi.fn(() => answer) });

    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    // Audit WEB-16: the app writes "…", never three dots.
    expect(textOf(host.querySelector('button[type="submit"]'))).toBe(
      'Creating your coaching space…',
    );
    answer.next(REGISTERED);
    answer.complete();
    await settle(fixture);
    expect(host.textContent).toContain('Check your email');
  });

  /** T2c, as the trainees' form since T2b: the server answers every address alike, so the page has one answer. */
  it('answers with one screen whatever the address, the resend beside it and focus on its heading', async () => {
    const { fixture, host } = await render();

    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    const answer = query(host, '[data-registered]');
    expect(
      Array.from(answer.querySelectorAll('[role="status"] > *')).map((line) => textOf(line)),
    ).toEqual([
      'Check your email',
      'We sent a message to coach@example.test.',
      'No email after a few minutes? You may already have an account: sign in, or send the link again.',
    ]);
    // The resend's own status line is not inside the answer's region (T1b).
    expect(
      answer
        .querySelector('app-confirmation-link-resend')
        ?.parentElement?.closest('[role="status"]'),
    ).toBeNull();
    expect(links(answer)).toEqual([['Return to sign in', '/auth/sign-in']]);
    expect(document.activeElement).toBe(answer.querySelector('h2'));
    // The form is gone, so the same registration cannot be submitted twice.
    expect(host.querySelector('button[type="submit"]')).toBeNull();
  });

  it('rests Send the link again for two minutes from the form’s own link, then sends one for the email registered with', async () => {
    confirmationLinks.mockClear();
    const { fixture, host } = await render();

    fillRegistration(host);
    await settle(fixture);
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
    });
    press(host, 'Create coach account');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    // The server sends no other link for two minutes, the form's own included (CX07b).
    const resend = query<HTMLButtonElement>(
      host,
      '[data-registered] app-confirmation-link-resend button',
    );
    expect(resend.disabled).toBe(true);
    expect(textOf(resend)).toBe('Send the link again in 2:00');
    await vi.advanceTimersByTimeAsync(120_000);
    fixture.detectChanges();
    expect(textOf(resend)).toBe('Send the link again');
    vi.useRealTimers();

    press(query(host, '[data-registered]'), 'Send the link again');
    await settle(fixture);

    expect(confirmationLinks).toHaveBeenCalledWith({ email: 'coach@example.test', userId: null });
    expect(textOf(query(host, '[data-registered] app-confirmation-link-resend'))).toContain(
      'If that account is still waiting to be confirmed, a new link is on its way. It works for one day.',
    );
  });

  it('offers the development link only when the answer carries one', async () => {
    const { fixture, host } = await render({
      registerCoach: vi.fn(() =>
        of({
          ...REGISTERED,
          developmentConfirmationUrl: 'http://localhost:4200/auth/confirm-email?userId=u&code=c',
        }),
      ),
    });

    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    expect(links(query(host, '[data-registered]'))).toEqual([
      ['Open development confirmation', 'http://localhost:4200/auth/confirm-email?userId=u&code=c'],
      ['Return to sign in', '/auth/sign-in'],
    ]);
  });

  it('says plainly that no confirmation email is coming when this server sends no email', async () => {
    const { fixture, host } = await render({
      registerCoach: vi.fn(() => of({ ...REGISTERED, emailAvailable: false })),
    });

    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    // Audit LOST-1: no link will ever reach the inbox, and the one answer cannot say an account was made.
    const notice = query(host, '[role="status"]');
    expect(textOf(notice)).toContain('Email is off on this server');
    expect(textOf(notice)).toContain(
      'This server sends no email, so the link that finishes signing up can’t reach coach@example.test.',
    );
    expect(notice.textContent).toContain(
      'If you were given a sign-in for this server, use that instead.',
    );
    expect(notice.textContent).not.toContain('Check your email');
    expect(notice.textContent).not.toContain('is created');
    // No link is coming, so nothing offers to send it again.
    expect(host.querySelector('app-confirmation-link-resend')).toBeNull();
  });

  it('shows the server’s own explanation when registration is refused', async () => {
    const refused = new HttpErrorResponse({
      status: 400,
      error: { message: 'That workspace name is not allowed.' },
    });
    const { fixture, host } = await render({
      registerCoach: vi.fn(() => throwError(() => refused)),
    });

    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    const alert = query(host, '[role="alert"]');
    expect(alert.textContent).toContain('That workspace name is not allowed.');
    expect(alert.querySelector('a')).toBeNull();
    expect(document.activeElement).toBe(alert);
    // The form is still there to correct, rather than replaced by a false success.
    expect(host.querySelector('button[type="submit"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Check your email');
  });
  /**
   * The public sign-up allowance is shared by every phone behind a gym's Wi-Fi. A refusal used to
   * read "Your coach account could not be created." with nothing to do about it (audit AUTH-15).
   */
  it('says too many attempts came from this network, and when to try again', async () => {
    const limited = new HttpErrorResponse({
      status: 429,
      error: { code: 'too_many_attempts', message: 'Server wording' },
      headers: new HttpHeaders({ 'Retry-After': '45' }),
    });
    const { fixture, host } = await render({
      registerCoach: vi.fn(() => throwError(() => limited)),
    });

    fillRegistration(host);
    await settle(fixture);
    press(host, 'Create coach account');
    await settle(fixture);

    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'Too many attempts from this network. Try again in a minute.',
    );
  });

  /**
   * Notes plan N2: the sign-up page counts itself as What changed does, once per opening, for a
   * visitor alone, and only after the session has answered who is there.
   */
  it('for a visitor, reads the website’s settings and counts the visit once, after the session check, until the page closes', async () => {
    const { fixture, host, auth, settings, analytics, closed } = await render();

    expect(auth.initialize).toHaveBeenCalledTimes(1);
    expect(settings.load).toHaveBeenCalledTimes(1);
    expect(analytics.pageview).toHaveBeenCalledTimes(1);

    // Drawing the page again, or typing into it, asks for no second count.
    fill(host, 'Your name', 'Tarek Bou');
    await settle(fixture);
    await settle(fixture);
    expect(settings.load).toHaveBeenCalledTimes(1);
    expect(analytics.pageview).toHaveBeenCalledTimes(1);

    // The count was given the page's own life, so it ends when the page goes.
    expect(closed).not.toHaveBeenCalled();
    fixture.destroy();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('for someone already signed in, reads no settings and counts nothing', async () => {
    const { auth, settings, analytics } = await render({}, { user: { id: 'me' } });

    expect(auth.initialize).toHaveBeenCalledTimes(1);
    expect(settings.load).not.toHaveBeenCalled();
    expect(analytics.pageview).not.toHaveBeenCalled();
  });

  it('waits for the session’s answer: someone it signs in is not counted, a visitor is', async () => {
    // After a full load the page is drawn while the check is still on its way, with nobody known.
    const signedIn = await render({}, { holdTheCheck: true });
    expect(signedIn.auth.initialize).toHaveBeenCalledTimes(1);
    expect(signedIn.settings.load).not.toHaveBeenCalled();
    expect(signedIn.analytics.pageview).not.toHaveBeenCalled();
    await signedIn.session.answer({ id: 'me' });
    expect(signedIn.settings.load).not.toHaveBeenCalled();
    expect(signedIn.analytics.pageview).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const visitor = await render({}, { holdTheCheck: true });
    expect(visitor.settings.load).not.toHaveBeenCalled();
    expect(visitor.analytics.pageview).not.toHaveBeenCalled();
    await visitor.session.answer(null);
    expect(visitor.settings.load).toHaveBeenCalledTimes(1);
    expect(visitor.analytics.pageview).toHaveBeenCalledTimes(1);
  });

  it('counts nothing when the page closed before the session answered', async () => {
    const { fixture, settings, analytics, closed, session } = await render(
      {},
      { holdTheCheck: true },
    );

    fixture.destroy();
    await session.answer(null);

    expect(settings.load).not.toHaveBeenCalled();
    expect(analytics.pageview).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
  });
});
