import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmailActionResponse } from '../../core/api/api.models';
import type { ConfirmationLinkRequest } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { button, press, settle } from '../../../testing/dom';
import { ConfirmationLinkResend } from './confirmation-link-resend';
import {
  CONFIRMATION_LINK_REST_MS,
  ConfirmationLinkApi,
  restClock,
} from './confirmation-link-sender';

const SENT: EmailActionResponse = {
  message: 'If that account is still waiting to be confirmed, a new link is on its way.',
  developmentActionUrl: null,
  emailAvailable: true,
};

async function render(
  inputs: { email?: string | null; userId?: string | null; label?: string; justSent?: boolean },
  answer: () => Observable<EmailActionResponse> = () => of(SENT),
) {
  const request = vi.fn((body: ConfirmationLinkRequest) => {
    void body;
    return answer();
  });
  const csrf = { refresh: vi.fn(() => Promise.resolve()) };
  await TestBed.configureTestingModule({
    imports: [ConfirmationLinkResend],
    providers: [
      { provide: ConfirmationLinkApi, useValue: { request } },
      { provide: CsrfService, useValue: csrf },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ConfirmationLinkResend);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, request, csrf };
}

const line = (host: HTMLElement) => host.querySelector<HTMLElement>('[role="status"]')!;
const resend = (host: HTMLElement) => host.querySelector<HTMLButtonElement>('button')!;
const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The clock runs on faked time: the rest is read from `Date` each second. */
const fakeClock = () =>
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });

describe('ConfirmationLinkResend', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('asks for a link by the email, with a fresh token, and says the one answer in a line that takes focus', async () => {
    const { fixture, host, request, csrf } = await render({ email: ' nour@example.test ' });

    expect(line(host).textContent?.trim()).toBe('');
    press(host, 'Send the link again');
    await settle(fixture);

    expect(csrf.refresh).toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith({ email: 'nour@example.test', userId: null });
    expect(line(host).textContent?.trim()).toBe(
      'If that account is still waiting to be confirmed, a new link is on its way. It works for one day.',
    );
    expect(document.activeElement).toBe(line(host));
  });

  it('asks by the account id of a link when it has no email, under its own label', async () => {
    const { fixture, host, request } = await render({
      userId: '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f',
      label: 'Send a new link',
    });

    press(host, 'Send a new link');
    await settle(fixture);

    expect(request).toHaveBeenCalledWith({
      email: null,
      userId: '6f1c2a8e-1d2b-4c3d-9e4f-5a6b7c8d9e0f',
    });
  });

  it('rests two minutes after an answer, the server’s spacing, counting them down on itself (CX07b)', async () => {
    const { fixture, host, request } = await render({ email: 'nour@example.test' });
    fakeClock();

    press(host, 'Send the link again');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(CONFIRMATION_LINK_REST_MS).toBe(120_000);
    expect(resend(host).disabled).toBe(true);
    expect(textOf(resend(host))).toBe('Send the link again in 2:00');

    await vi.advanceTimersByTimeAsync(18_000);
    fixture.detectChanges();
    expect(textOf(resend(host))).toBe('Send the link again in 1:42');

    await vi.advanceTimersByTimeAsync(CONFIRMATION_LINK_REST_MS - 18_000 - 1_000);
    fixture.detectChanges();
    expect(resend(host).disabled).toBe(true);
    expect(textOf(resend(host))).toBe('Send the link again in 0:01');

    await vi.advanceTimersByTimeAsync(1_000);
    fixture.detectChanges();
    expect(resend(host).disabled).toBe(false);
    expect(button(host, 'Send the link again')).toBe(resend(host));
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('hides the clock from screen readers, which hear the button’s name and that it is unavailable', async () => {
    const { fixture, host } = await render({ email: 'nour@example.test' });
    fakeClock();

    press(host, 'Send the link again');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

    const clock = resend(host).querySelector('[aria-hidden="true"]');
    expect(clock?.textContent?.trim()).toBe('in 2:00');
    // What is left for a screen reader is the name alone; the button is unavailable (native disabled).
    const named = resend(host).cloneNode(true) as HTMLElement;
    named.querySelector('[aria-hidden="true"]')?.remove();
    expect(textOf(named)).toBe('Send the link again');
    expect(resend(host).disabled).toBe(true);
    // The answer line is not touched by the clock: it says the answer once.
    expect(line(host).textContent).not.toContain('2:00');
  });

  it('rests from the start on a page that has just sent the first link, and sends nothing meanwhile', async () => {
    // The clock alone is faked here, so rendering can still settle on real timeouts.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const { fixture, host, request } = await render({
      email: 'nour@example.test',
      label: 'Send it again',
      justSent: true,
    });

    expect(resend(host).disabled).toBe(true);
    expect(textOf(resend(host))).toBe('Send it again in 2:00');
    expect(line(host).textContent?.trim()).toBe('');

    await vi.advanceTimersByTimeAsync(CONFIRMATION_LINK_REST_MS);
    fixture.detectChanges();
    expect(textOf(resend(host))).toBe('Send it again');
    press(host, 'Send it again');
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(request).toHaveBeenCalledOnce();
  });

  it('writes the time left as minutes and two-digit seconds', () => {
    expect(restClock(120)).toBe('2:00');
    expect(restClock(102)).toBe('1:42');
    expect(restClock(61)).toBe('1:01');
    expect(restClock(9)).toBe('0:09');
    expect(restClock(0.2)).toBe('0:01');
    expect(restClock(-3)).toBe('0:00');
  });

  it('says plainly when the server sends no email at all', async () => {
    const { fixture, host } = await render({ email: 'nour@example.test' }, () =>
      of({ ...SENT, emailAvailable: false }),
    );

    press(host, 'Send the link again');
    await settle(fixture);

    expect(line(host).textContent?.trim()).toBe(
      'Email is off on this server, so no confirmation link can be sent.',
    );
  });

  it('says what the server said when it refused, and does not rest', async () => {
    const { fixture, host } = await render({ email: 'nour@example.test' }, () =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 429,
            error: { code: 'too_many_requests', message: 'Too many requests. Try again later.' },
          }),
      ),
    );

    press(host, 'Send the link again');
    await settle(fixture);

    expect(line(host).getAttribute('data-answer')).toBe('failed');
    expect(line(host).textContent?.trim()).toBe('Too many requests. Try again later.');
    expect(button(host, 'Send the link again').disabled).toBe(false);
  });

  it('lets an answer that comes back after the button left change nothing', async () => {
    const reply = new Subject<EmailActionResponse>();
    const { fixture, host } = await render({ email: 'nour@example.test' }, () => reply);

    press(host, 'Send the link again');
    await settle(fixture);
    fixture.destroy();
    reply.next(SENT);
    reply.complete();
    await new Promise((resolve) => setTimeout(resolve));

    expect(host.querySelector('[role="status"]')?.textContent?.trim() ?? '').toBe('');
  });

  it('sends nothing without an email or an account', async () => {
    const { fixture, host, request } = await render({ email: '  ' });

    press(host, 'Send the link again');
    await settle(fixture);

    expect(request).not.toHaveBeenCalled();
  });
});
