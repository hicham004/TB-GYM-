import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  BodyweightUnit,
  ClientSelfProfile,
  CurrentUser,
  UpdateClientIntakeRequest,
} from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { announced, press, settle } from '../../../testing/dom';
import { newTraineeProfile } from '../../../testing/intake-fixtures';
import { firstRunRequest } from '../intake/intake.models';
import { firstRunClosedHere, TodayFirstRun } from './today-first-run';

const RANA: CurrentUser = {
  id: 'user-rana',
  email: 'rana@example.test',
  displayName: 'Rana Haddad',
  preferredCulture: 'en-LB',
  preferredThemeMode: 'system',
  preferredWeightUnit: 'Kilogram',
  weightUnitChosen: false,
  hidesWeightLine: false,
  emailConfirmed: true,
  roles: [],
};

/** What the server answers a first run's save: the answers kept, the profile moved to InProgress. */
const answered = (request: UpdateClientIntakeRequest): ClientSelfProfile =>
  newTraineeProfile({
    goals: request.goals,
    trainingBackground: request.trainingBackground,
    onboardingStatus: 'InProgress',
    version: Number(request.version) + 1,
  });

/** The server's refusal of a stale version. */
const conflict = () =>
  new HttpErrorResponse({
    status: 409,
    error: {
      code: 'concurrency_conflict',
      message: 'The client profile was changed by another request.',
    },
  });

async function render(
  options: {
    profile?: ClientSelfProfile;
    user?: Partial<CurrentUser>;
    updateSelfIntake?: (request: UpdateClientIntakeRequest) => Observable<ClientSelfProfile>;
    updateWeightUnit?: (unit: BodyweightUnit) => Promise<void>;
    refresh?: () => Promise<ClientSelfProfile | null>;
  } = {},
) {
  const user = signal<CurrentUser | null>({ ...RANA, ...options.user });
  const updateWeightUnit = vi.fn(
    options.updateWeightUnit ??
      ((unit: BodyweightUnit) => {
        user.update((current) =>
          current ? { ...current, preferredWeightUnit: unit, weightUnitChosen: true } : current,
        );
        return Promise.resolve();
      }),
  );
  const api = {
    updateSelfIntake: vi.fn(
      options.updateSelfIntake ?? ((request: UpdateClientIntakeRequest) => of(answered(request))),
    ),
  };
  const self = {
    refresh: vi.fn(options.refresh ?? (() => Promise.resolve(null))),
    accept: vi.fn(),
  };
  const csrf = { refresh: vi.fn().mockResolvedValue(undefined) };
  TestBed.configureTestingModule({
    imports: [TodayFirstRun],
    providers: [
      { provide: ApiClient, useValue: api },
      { provide: AuthStore, useValue: { user, updateWeightUnit } },
      { provide: ClientSelfStore, useValue: self },
      { provide: CsrfService, useValue: csrf },
      { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-house') } },
    ],
  });
  const profile = options.profile ?? newTraineeProfile();
  const fixture = TestBed.createComponent(TodayFirstRun);
  fixture.componentRef.setInput('profile', profile);
  const done = vi.fn();
  fixture.componentInstance.done.subscribe(done);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, api, self, csrf, user, updateWeightUnit, done, profile };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The group whose legend reads `legend`. */
function group(host: HTMLElement, legend: string): HTMLFieldSetElement {
  const found = Array.from(host.querySelectorAll('fieldset')).find(
    (fieldset) => textOf(fieldset.querySelector('legend')) === legend,
  );
  if (!found) throw new Error(`No question "${legend}".`);
  return found;
}

/** The radio of `group` whose words are `label`, clicked as a person clicks it. */
function choose(host: HTMLElement, legend: string, label: string): HTMLInputElement {
  const option = Array.from(group(host, legend).querySelectorAll('label')).find(
    (candidate) => textOf(candidate) === label,
  );
  const radio = option?.querySelector<HTMLInputElement>('input[type="radio"]');
  if (!radio) throw new Error(`No answer "${label}" to "${legend}".`);
  radio.click();
  return radio;
}

/** Whether this phone keeps the card away for the account, read the way Today reads it. */
function closedHere(userId: string | null): boolean {
  return firstRunClosedHere(TestBed.inject(KeptOnThisPhone), userId);
}

describe('TodayFirstRun (trainee fix plan T4b)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('asks three questions in a trainee’s words, as native radio groups, with nothing picked', async () => {
    const { host } = await render();

    const section = host.querySelector('section')!;
    const heading = section.querySelector('h2')!;
    expect(textOf(heading)).toBe('Three quick questions');
    expect(section.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(textOf(section.querySelector('.first-run-lead'))).toBe(
      'You can change these later from Me.',
    );
    const questions = Array.from(host.querySelectorAll('fieldset')).map((fieldset) => [
      textOf(fieldset.querySelector('legend')),
      Array.from(fieldset.querySelectorAll('label')).map((label) => textOf(label)),
    ]);
    expect(questions).toEqual([
      ['Your gym’s plates: kg or lb', ['kg', 'lb']],
      ['What are you training for?', ['Build muscle', 'Get stronger', 'Lose fat', 'Stay active']],
      [
        'How long have you trained?',
        ['New to it', 'Under a year', '1 to 3 years', 'More than 3 years'],
      ],
    ]);
    // One name per group, so each is one choice; none is picked, the account's kilograms default included.
    for (const fieldset of Array.from(host.querySelectorAll('fieldset'))) {
      const names = new Set(
        Array.from(fieldset.querySelectorAll<HTMLInputElement>('input[type="radio"]')).map(
          (radio) => radio.name,
        ),
      );
      expect(names.size).toBe(1);
    }
    expect(host.querySelectorAll('input[type="radio"]:checked')).toHaveLength(0);
    expect(textOf(host.querySelector('button[type="submit"]'))).toBe('Save');
    expect(textOf(host.querySelector('button[type="button"]'))).toBe('Not now');
    // The alert is in the page from the start, saying nothing.
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(announced(host)).toBe('');
    expect(host.querySelector('form')?.getAttribute('aria-describedby')).toBeNull();
    // Never a coach's words, nor the pool or a pass (section 1's trainee words).
    expect(textOf(host)).not.toMatch(/coach|pool|pass/i);
  });

  it('shows the account’s unit picked once it was chosen', async () => {
    const { host } = await render({
      user: { preferredWeightUnit: 'Pound', weightUnitChosen: true },
    });

    const checked = host.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked');
    expect(checked).toHaveLength(1);
    expect(textOf(checked[0].closest('label'))).toBe('lb');
  });

  it('saves the unit first, then the two answers as their words on the profile’s version, and hands the profile back', async () => {
    const { fixture, host, api, self, csrf, updateWeightUnit, done, profile } = await render();

    choose(host, 'Your gym’s plates: kg or lb', 'lb');
    choose(host, 'What are you training for?', 'Build muscle');
    choose(host, 'How long have you trained?', 'Under a year');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(updateWeightUnit).toHaveBeenCalledExactlyOnceWith('Pound');
    expect(api.updateSelfIntake).toHaveBeenCalledExactlyOnceWith(
      firstRunRequest(profile, 'Build muscle', 'Under a year'),
    );
    expect(api.updateSelfIntake.mock.calls[0][0]).toMatchObject({
      goals: 'Build muscle',
      trainingBackground: 'Under a year',
      birthDate: '1996-04-02',
      version: 4,
    });
    expect(updateWeightUnit.mock.invocationCallOrder[0]).toBeLessThan(
      api.updateSelfIntake.mock.invocationCallOrder[0],
    );
    expect(csrf.refresh).toHaveBeenCalled();
    const saved = self.accept.mock.calls[0][0] as ClientSelfProfile;
    expect(saved.onboardingStatus).toBe('InProgress');
    expect(done).toHaveBeenCalledExactlyOnceWith(saved);
    // The server's InProgress keeps the card away everywhere: nothing is kept on this device.
    expect(closedHere(RANA.id)).toBe(false);
    expect(announced(host)).toBe('');
  });

  it('sends kilograms too while the account never chose, since sending is what marks it chosen', async () => {
    const { fixture, host, updateWeightUnit, api } = await render();

    choose(host, 'Your gym’s plates: kg or lb', 'kg');
    choose(host, 'What are you training for?', 'Get stronger');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(updateWeightUnit).toHaveBeenCalledExactlyOnceWith('Kilogram');
    expect(api.updateSelfIntake.mock.calls[0][0]).toMatchObject({
      goals: 'Get stronger',
      trainingBackground: null,
    });
  });

  it('says to pick an answer when Save is pressed with nothing picked, sends nothing, and clears once one is', async () => {
    const { fixture, host, api, updateWeightUnit, done } = await render();

    press(host, 'Save');
    await settle(fixture);

    const alert = host.querySelector('[role="alert"]')!;
    expect(announced(host)).toBe('Pick an answer, or choose Not now.');
    expect(host.querySelector('form')?.getAttribute('aria-describedby')).toBe(alert.id);
    expect(updateWeightUnit).not.toHaveBeenCalled();
    expect(api.updateSelfIntake).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();

    choose(host, 'How long have you trained?', 'New to it');
    await settle(fixture);
    expect(announced(host)).toBe('');
    expect(host.querySelector('form')?.getAttribute('aria-describedby')).toBeNull();
  });

  it('reads the profile again on a stale version and sends the answers once more on the new one', async () => {
    let calls = 0;
    const fresh = newTraineeProfile({ version: 5 });
    const { fixture, host, api, self, done } = await render({
      updateSelfIntake: (request) => (++calls === 1 ? throwError(conflict) : of(answered(request))),
      refresh: () => Promise.resolve(fresh),
    });

    choose(host, 'What are you training for?', 'Lose fat');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(self.refresh).toHaveBeenCalledTimes(1);
    expect(api.updateSelfIntake).toHaveBeenCalledTimes(2);
    expect(api.updateSelfIntake.mock.calls.map(([request]) => request.version)).toEqual([4, 5]);
    expect(api.updateSelfIntake.mock.calls[1][0]).toEqual(firstRunRequest(fresh, 'Lose fat', null));
    expect(done).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ onboardingStatus: 'InProgress', goals: 'Lose fat', version: 6 }),
    );
  });

  it('retries only once: a second stale version says the answers aren’t saved and keeps the card', async () => {
    const { fixture, host, api, done } = await render({
      updateSelfIntake: () => throwError(conflict),
      refresh: () => Promise.resolve(newTraineeProfile({ version: 5 })),
    });

    choose(host, 'What are you training for?', 'Stay active');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(api.updateSelfIntake).toHaveBeenCalledTimes(2);
    // The server's English for a stale version is never shown.
    expect(announced(host)).toBe('Your answers aren’t saved. Try again.');
    expect(done).not.toHaveBeenCalled();
    expect(textOf(host.querySelector('button[type="submit"]'))).toBe('Save');
    expect(host.querySelector('button[type="submit"]')?.getAttribute('aria-disabled')).toBeNull();
  });

  it('goes without sending over answers given elsewhere when the profile read again is no longer not started', async () => {
    const elsewhere = newTraineeProfile({
      goals: 'A powerlifting meet in May',
      onboardingStatus: 'InProgress',
      version: 5,
    });
    const { fixture, host, api, self, done } = await render({
      updateSelfIntake: () => throwError(conflict),
      refresh: () => Promise.resolve(elsewhere),
    });

    choose(host, 'What are you training for?', 'Build muscle');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(api.updateSelfIntake).toHaveBeenCalledTimes(1);
    expect(self.accept).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledExactlyOnceWith(elsewhere);
    expect(announced(host)).toBe('');
  });

  it('remembers Not now on this device for this account only, and sends nothing', async () => {
    const { host, api, updateWeightUnit, done } = await render();

    choose(host, 'Your gym’s plates: kg or lb', 'lb');
    press(host, 'Not now');

    expect(done).toHaveBeenCalledExactlyOnceWith(null);
    expect(closedHere(RANA.id)).toBe(true);
    expect(closedHere('user-someone-else')).toBe(false);
    expect(closedHere(null)).toBe(false);
    expect(updateWeightUnit).not.toHaveBeenCalled();
    expect(api.updateSelfIntake).not.toHaveBeenCalled();
  });

  it('keeps Not now under the account where this phone keeps things, so it goes with the rest at sign-out (CX08b)', async () => {
    const { host } = await render();

    press(host, 'Not now');

    // No mark: for this browser only, in session storage, under the account's id; never the old key.
    expect(sessionStorage.getItem(`tb.me:${RANA.id}:first-run.not-now`)).toBe('closed');
    expect(localStorage.getItem(`tb.first-run.not-now:${RANA.id}`)).toBeNull();

    TestBed.inject(KeptOnThisPhone).wipe();
    expect(closedHere(RANA.id)).toBe(false);
  });

  it('keeps Not now past the browser on a phone that keeps the trainee signed in (CX08b)', async () => {
    localStorage.setItem('tb.kept-signed-in', '1');
    const { host } = await render();

    press(host, 'Not now');

    expect(localStorage.getItem(`tb.me:${RANA.id}:first-run.not-now`)).toBe('closed');
    expect(sessionStorage.length).toBe(0);
  });

  it('saves a unit picked alone to the account, sends no intake, and remembers the card as done here', async () => {
    const { fixture, host, api, updateWeightUnit, done } = await render();

    choose(host, 'Your gym’s plates: kg or lb', 'lb');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(updateWeightUnit).toHaveBeenCalledExactlyOnceWith('Pound');
    expect(api.updateSelfIntake).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledExactlyOnceWith(null);
    expect(closedHere(RANA.id)).toBe(true);
  });

  it('keeps the card and says so when the unit can’t be saved, sending no intake', async () => {
    const { fixture, host, api, done } = await render({
      updateWeightUnit: () => Promise.reject(new HttpErrorResponse({ status: 500 })),
    });

    choose(host, 'Your gym’s plates: kg or lb', 'kg');
    choose(host, 'How long have you trained?', 'More than 3 years');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);

    expect(announced(host)).toBe('Your answers aren’t saved. Try again.');
    expect(api.updateSelfIntake).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    expect(closedHere(RANA.id)).toBe(false);
  });

  it('saves once while the answer is on its way, however often Save is pressed', async () => {
    const answer = new Subject<ClientSelfProfile>();
    const { fixture, host, api, done } = await render({ updateSelfIntake: () => answer });

    choose(host, 'What are you training for?', 'Build muscle');
    await settle(fixture);
    press(host, 'Save');
    await settle(fixture);
    const save = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(textOf(save)).toBe('Saving…');
    expect(save.getAttribute('aria-disabled')).toBe('true');
    save.click();
    await settle(fixture);
    expect(api.updateSelfIntake).toHaveBeenCalledTimes(1);

    answer.next(newTraineeProfile({ goals: 'Build muscle', onboardingStatus: 'InProgress' }));
    answer.complete();
    await settle(fixture);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
