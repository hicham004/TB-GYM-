import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RegisterTraineeRequest, TraineeRegistrationResponse } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { press, settle } from '../../../testing/dom';
import { TrainApi } from '../train/train-api';
import type { TrainSignUp } from '../train/train.models';
import { TraineeWaiting } from './trainee-waiting';

// Monday 16 November 2026, 11:00 in Beirut.
const NOW = new Date('2026-11-16T09:00:00Z');

/** A confirmed sign-up waiting while sign-up is open; the house's name is made up. */
const OPEN: TrainSignUp = {
  status: 'Open',
  workspaceName: 'Juniper Yard',
  timeZoneId: 'Asia/Beirut',
  minimumAge: 19,
  opensAgainOn: null,
  formStamp: 'stamp-1',
  caller: 'Waiting',
  waitingUntil: '2026-12-20',
  coach: null,
  contact: null,
};
const FULL: TrainSignUp = { ...OPEN, status: 'Full', opensAgainOn: '2026-11-23', formStamp: null };
/** While closed the server names only where the person's own sign-up stands (T1a). */
const CLOSED: TrainSignUp = {
  status: 'Closed',
  workspaceName: null,
  timeZoneId: null,
  minimumAge: null,
  opensAgainOn: null,
  formStamp: null,
  caller: 'Waiting',
  waitingUntil: '2027-02-14',
  coach: null,
  contact: null,
};

const JOINED: TraineeRegistrationResponse = {
  email: 'nour@example.test',
  developmentConfirmationUrl: null,
  emailAvailable: true,
  joined: true,
};

const refusal = (status: number, code: string, extra: Record<string, unknown> = {}) =>
  throwError(() => new HttpErrorResponse({ status, error: { code, ...extra } }));

async function render(
  signUp: TrainSignUp,
  visit: {
    readAgo?: number;
    device?: string;
    register?: () => Observable<TraineeRegistrationResponse>;
    status?: () => Observable<TrainSignUp>;
  } = {},
) {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    timeZone: visit.device ?? 'Asia/Beirut',
  } as Intl.ResolvedDateTimeFormatOptions);
  const answerWith = visit.register ?? (() => of(JOINED));
  const register = vi.fn((request: RegisterTraineeRequest) => {
    void request;
    return answerWith();
  });
  const status = vi.fn(visit.status ?? (() => of(OPEN)));
  const csrf = { refresh: vi.fn(() => Promise.resolve()) };
  await TestBed.configureTestingModule({
    imports: [TraineeWaiting],
    providers: [
      provideRouter([]),
      { provide: TrainApi, useValue: { status, register } },
      { provide: CsrfService, useValue: csrf },
      {
        provide: AuthStore,
        useValue: { user: signal({ id: 'user-1', email: 'nour@example.test' }) },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(TraineeWaiting);
  fixture.componentRef.setInput('signUp', signUp);
  fixture.componentRef.setInput('readAt', Date.now() - (visit.readAgo ?? 10_000));
  const joined = vi.fn();
  const changed = vi.fn();
  fixture.componentInstance.joined.subscribe(joined);
  fixture.componentInstance.changed.subscribe(changed);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    register,
    status,
    csrf,
    joined,
    changed,
  };
}

const heading = (host: HTMLElement) => host.querySelector('h1')?.textContent?.trim();
const description = (host: HTMLElement) =>
  host.querySelector('app-empty-state > p')?.textContent?.trim();
const answer = (host: HTMLElement) => host.querySelector<HTMLElement>('.waiting-answer');

describe('TraineeWaiting', () => {
  // Only Date is faked while rendering: every read here is ten seconds old unless a test says otherwise.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  describe('says where the sign-up stands', () => {
    it('on a full week: the place waits, TB Gym lets the person in, the day it opens and the last day kept', async () => {
      const { host } = await render(FULL);

      expect(heading(host)).toBe('Your place is waiting');
      expect(description(host)).toBe(
        'Your email is confirmed, but this week’s places are taken. TB Gym lets you in as soon as a place opens, and emails you. Sign-up opens again on Monday. We keep your sign-up until Sun 20 Dec.',
      );
      expect(host.querySelector('button')).toBeNull();
      expect(host.querySelector('[data-clock]')).toBeNull();
    });

    it('on a full week with no day named, says no day', async () => {
      const { host } = await render({ ...FULL, opensAgainOn: null });

      expect(description(host)).not.toContain('Sign-up opens again');
      expect(description(host)).toContain('We keep your sign-up until Sun 20 Dec.');
    });

    it('while open: one button and no fields', async () => {
      const { host } = await render(OPEN);

      expect(heading(host)).toBe('A place is open');
      expect(description(host)).toBe(
        'Your email is confirmed and a place is open now. We keep your sign-up until Sun 20 Dec.',
      );
      expect(host.querySelector('button')?.textContent?.trim()).toBe('Finish signing up');
      expect(host.querySelector('input')).toBeNull();
    });

    it('while closed: an email comes when a place opens, and the last day, with its year when it is next year', async () => {
      const { host } = await render(CLOSED);

      expect(heading(host)).toBe('Sign-up is closed right now');
      expect(description(host)).toBe(
        'Your email is confirmed, but TB Gym isn’t taking new sign-ups at the moment. You’ll get an email when a place opens. We keep your sign-up until 14 Feb 2027.',
      );
      expect(host.querySelector('button')).toBeNull();
    });

    it('on a device on another clock, says when the house’s new day starts there', async () => {
      const { host } = await render(FULL, { device: 'America/New_York' });

      // Beirut's midnight is 5:00 PM in New York in November; Angular writes a narrow space before PM.
      expect(host.querySelector('[data-clock]')?.textContent?.trim().replace(/\s+/g, ' ')).toBe(
        'Training days follow Beirut time. On your device’s clock, a new training day starts at 5:00 PM.',
      );
    });
  });

  describe('finishing in one tap', () => {
    it('sends the account’s email and the stamp with no name or date, and the person is in', async () => {
      const { host, register, csrf, joined } = await render(OPEN);

      press(host, 'Finish signing up');
      await settleAll();

      expect(csrf.refresh).toHaveBeenCalled();
      expect(register).toHaveBeenCalledWith({
        email: 'nour@example.test',
        formStamp: 'stamp-1',
        firstName: null,
        lastName: null,
        birthDate: null,
      });
      expect(joined).toHaveBeenCalledTimes(1);
    });

    it('waits out the three seconds the server asks after the read before sending', async () => {
      const { host, register, joined } = await render(OPEN, { readAgo: 1_000 });
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: NOW });

      press(host, 'Finish signing up');
      await vi.advanceTimersByTimeAsync(2_000);
      expect(register).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(500);
      expect(register).toHaveBeenCalledTimes(1);
      expect(joined).toHaveBeenCalledTimes(1);
    });

    it('takes a second tap, or TB Gym having let the person in first, as done', async () => {
      const { host, joined, changed } = await render(OPEN, {
        register: () => refusal(409, 'trainee_already_joined'),
      });

      press(host, 'Finish signing up');
      await settleAll();

      expect(joined).toHaveBeenCalledTimes(1);
      expect(changed).not.toHaveBeenCalled();
    });

    it('says why and reads the sign-up again when it closed or filled meanwhile, in a line that stays', async () => {
      const cases = [
        {
          answerIs: () => refusal(409, 'trainee_sign_up_closed'),
          now: CLOSED,
          says: 'Sign-up closed a moment ago. Your sign-up keeps waiting.',
        },
        {
          answerIs: () => refusal(409, 'trainee_sign_up_full', { opensAgainOn: '2026-11-23' }),
          now: FULL,
          says: 'This week’s last place was taken a moment ago. Your sign-up keeps waiting.',
        },
      ];
      for (const { answerIs, now, says } of cases) {
        const { fixture, host, changed, joined } = await render(OPEN, { register: answerIs });

        press(host, 'Finish signing up');
        await settleAll();
        expect(changed).toHaveBeenCalledTimes(1);
        expect(joined).not.toHaveBeenCalled();

        // The status read again takes the button away; the line keeps the reason, and the focus.
        fixture.componentRef.setInput('signUp', now);
        await settle(fixture);
        expect(host.querySelector('button')).toBeNull();
        expect(answer(host)?.textContent?.trim()).toBe(says);
        expect(document.activeElement).toBe(answer(host));
        TestBed.resetTestingModule();
      }
    });

    it('reads again when the sign-up itself is gone, with no sentence of its own', async () => {
      const { host, changed } = await render(OPEN, {
        register: () =>
          throwError(
            () =>
              new HttpErrorResponse({
                status: 400,
                error: { errors: { FirstName: ['Enter your first name.'] } },
              }),
          ),
      });

      press(host, 'Finish signing up');
      await settleAll();

      expect(changed).toHaveBeenCalledTimes(1);
      expect(answer(host)?.textContent?.trim()).toBe('');
    });

    it('reads a fresh stamp once when the server no longer takes the old one, and sends again', async () => {
      let sent = 0;
      const { host, register, status, joined } = await render(OPEN, {
        register: () => (sent++ === 0 ? refusal(400, 'sign_up_form_stamp_invalid') : of(JOINED)),
        status: () => of({ ...OPEN, formStamp: 'stamp-2' }),
      });

      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: NOW });
      press(host, 'Finish signing up');
      await vi.advanceTimersByTimeAsync(4_000);

      expect(status).toHaveBeenCalledTimes(1);
      expect(register.mock.calls.map(([request]) => request.formStamp)).toEqual([
        'stamp-1',
        'stamp-2',
      ]);
      expect(joined).toHaveBeenCalledTimes(1);
    });

    it('says a refusal in words in a line that takes focus, and keeps the button', async () => {
      const { fixture, host, joined } = await render(OPEN, {
        register: () => refusal(409, 'trainee_sign_up_age_not_met', { minimumAge: 21 }),
      });

      press(host, 'Finish signing up');
      await settleAll();
      await settle(fixture);

      const line = answer(host);
      expect(line?.getAttribute('role')).toBe('alert');
      expect(line?.textContent?.trim()).toBe('Sign-up is open to people aged 21 or older.');
      expect(document.activeElement).toBe(line);
      expect(host.querySelector('button')?.textContent?.trim()).toBe('Finish signing up');
      expect(joined).not.toHaveBeenCalled();
    });

    it('sends a person with documents to accept to the sign-up page', async () => {
      const { fixture, host } = await render(OPEN, {
        register: () => refusal(409, 'legal_acceptance_required'),
      });

      press(host, 'Finish signing up');
      await settleAll();
      await settle(fixture);

      expect(answer(host)?.textContent).toContain('Accept them on the sign-up page to finish.');
      expect(host.querySelector('a')?.getAttribute('href')).toBe('/train/sign-up');
    });
  });
});

/** Lets the tap's chain (token, post, answer) run out. */
async function settleAll(): Promise<void> {
  for (let index = 0; index < 8; index++) await new Promise((resolve) => setTimeout(resolve));
}
