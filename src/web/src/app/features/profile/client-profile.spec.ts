import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By, Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { BodyweightUnit, ClientSelfProfile } from '../../core/api/api.models';
import { AuthStore } from '../../core/auth/auth.store';
import { ClientSelfStore } from '../../core/client-self/client-self.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { field, fill, formSummary, press, settle, type } from '../../../testing/dom';
import { AnswersApi } from '../answers/answers-api';
import type { FirstRun } from '../answers/answers.models';
import { YourAnswers } from '../answers/your-answers';
import {
  finishedProfile,
  halfwayProfile,
  newProfile,
  workspace,
} from '../../../testing/intake-fixtures';
import { ClientProfilePage } from './client-profile';

interface Options {
  api?: Partial<Record<keyof ApiClient, unknown>>;
  /** The answers' routes (CX13b2): the first run's read, a change, the reveal. */
  answers?: Partial<Record<keyof AnswersApi, unknown>>;
  unit?: BodyweightUnit;
  /** Whether the account already chose its unit (T4b); never, unless a test says so. */
  chosen?: boolean;
  currentDate?: string;
}

/** The first run's read for a trainee off Max: nothing asked of the place, no starter followed. */
function firstRunRead(overrides: Partial<FirstRun> = {}): FirstRun {
  return {
    due: false,
    mayRun: true,
    ended: true,
    following: null,
    askPlace: false,
    today: '2026-10-10',
    weekStartsOn: 'Monday',
    startsOn: null,
    freeStarter: null,
    matches: [],
    rule: 'StarterMatch',
    ruleVersion: '1.0',
    version: 4,
    answers: {
      experience: null,
      place: null,
      days: [],
      daysPerWeek: null,
      daysPerWeekNotSure: false,
      goal: null,
    },
    ...overrides,
  };
}

const PHONE_WORDS =
  'Enter a phone number: 7 to 15 digits, with a + in front if you like and spaces or dashes between groups.';

async function render(initial: ClientSelfProfile = newProfile(), options: Options = {}) {
  const tenantId = signal<string | null>('tenant-1');
  await TestBed.configureTestingModule({
    imports: [ClientProfilePage],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: {
          getSelfProfile: vi.fn(() => of(initial)),
          getWorkspace: vi.fn(() =>
            of(workspace({ currentDate: options.currentDate ?? '2026-10-10' })),
          ),
          updateSelfIntake: vi.fn((request: { version: number }) =>
            of({ ...initial, firstName: 'Rana', version: request.version + 1 }),
          ),
          completeSelfOnboarding: vi.fn((request: { intake: { version: number } }) =>
            of({ ...initial, onboardingStatus: 'Completed', version: request.intake.version + 1 }),
          ),
          ...options.api,
        },
      },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: AnswersApi,
        useValue: {
          firstRun: vi.fn(() => Promise.resolve(firstRunRead())),
          change: vi.fn((request: { version: number }) =>
            Promise.resolve({ ...initial, version: request.version + 1 }),
          ),
          preview: vi.fn(),
          ...options.answers,
        },
      },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: tenantId,
          selectedMembership: signal({ tenantName: 'Atlas Performance' }),
        },
      },
      {
        provide: AuthStore,
        useValue: {
          weightUnit: signal(options.unit ?? 'Kilogram'),
          user: signal({
            id: 'user-1',
            weightUnitChosen: options.chosen ?? false,
            preferredWeightUnit: options.unit ?? 'Kilogram',
          }),
          updateWeightUnit: vi.fn(() => Promise.resolve()),
        },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(ClientProfilePage);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api: TestBed.inject(ApiClient) as unknown as Record<string, ReturnType<typeof vi.fn>>,
    answersApi: TestBed.inject(AnswersApi) as unknown as Record<string, ReturnType<typeof vi.fn>>,
    auth: TestBed.inject(AuthStore) as unknown as { updateWeightUnit: ReturnType<typeof vi.fn> },
    tenantId,
    page: fixture.componentInstance,
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

const toast = () => textOf(document.querySelector('.tb-toast-host, app-toast-host'));

/** Types a birth date into the three boxes. */
function typeDate(host: ParentNode, day: string, month: string, year: string) {
  type(host, 'input.day', day);
  type(host, 'input.month', month);
  type(host, 'input.year', year);
}

describe('ClientProfilePage', () => {
  afterEach(() => {
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    TestBed.resetTestingModule();
  });

  it('starts a new client on the first of five steps, saying what is coming', async () => {
    const { host } = await render();

    expect(textOf(host.querySelector('h1'))).toBe('Set up your profile');
    expect(textOf(host.querySelector('.lede'))).toContain(
      'Your answers are saved at the end of each step.',
    );
    expect(textOf(host.querySelector('.kicker'))).toBe('Step 1 of 5');
    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('About you');
    expect(Array.from(host.querySelectorAll('.progress .name')).map(textOf)).toEqual([
      'About you',
      'Goal',
      'Day and food',
      'Health',
      'Weight',
    ]);
    // Their name is already there from the invitation, so it is shown, not asked for again.
    expect((host.querySelector('input[name="firstName"]') as HTMLInputElement).value).toBe('Rana');
  });

  it('saves each step as the person goes, sending only that step’s answers', async () => {
    const { fixture, host, api } = await render();

    typeDate(host, '2', '4', '1996');
    fill(host, 'Height', '168');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);

    expect(api['updateSelfIntake']).toHaveBeenCalledTimes(1);
    expect(api['updateSelfIntake']).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Rana',
        birthDate: '1996-04-02',
        heightValue: 168,
        heightUnit: 'Centimeter',
        goals: null,
        version: 4,
      }),
    );
    expect(textOf(host.querySelector('.kicker'))).toBe('Step 2 of 5');
    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your goal');
    expect(document.activeElement).toBe(host.querySelector('#intake-step-heading'));

    fill(host, 'Goals', 'Get stronger.');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);

    // The second save carries the version the first one returned.
    expect(api['updateSelfIntake']).toHaveBeenLastCalledWith(
      expect.objectContaining({ goals: 'Get stronger.', version: 5 }),
    );
    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your day and food');
  });

  it('asks for what is missing in words, and sends nothing, with focus on the first thing wrong', async () => {
    const { fixture, host, api } = await render();

    press(host, 'Continue');
    await settle(fixture);

    expect(api['updateSelfIntake']).not.toHaveBeenCalled();
    expect(textOf(host)).toContain('Enter a date of birth: day, month and year.');
    expect(textOf(host)).toContain('Enter a height.');
    expect(textOf(formSummary(host))).toBe('Check the fields marked above.');
    expect(document.activeElement).toBe(host.querySelector('input.day'));
  });

  it('keeps what was typed and says why when the server refuses a step', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { title: 'Your profile was changed elsewhere.' },
    });
    const { fixture, host } = await render(newProfile(), {
      api: { updateSelfIntake: vi.fn(() => throwError(() => refusal)) },
    });

    typeDate(host, '2', '4', '1996');
    fill(host, 'Height', '168');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);

    expect(textOf(formSummary(host))).toBe('Your profile was changed elsewhere.');
    expect(document.activeElement).toBe(formSummary(host));
    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('About you');
    expect((host.querySelector('input[name="heightValue"]') as HTMLInputElement).value).toBe('168');
  });

  it('picks up at the first step the saved answers do not finish, and goes back without losing anything', async () => {
    const { fixture, host } = await render(halfwayProfile());

    expect(textOf(host.querySelector('.kicker'))).toBe('Step 3 of 5');
    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your day and food');
    const done = Array.from(host.querySelectorAll('.progress .item.done .name')).map(textOf);
    expect(done).toEqual(['About you, done', 'Goal, done']);

    fill(host, 'Work (optional)', 'Teacher');
    await settle(fixture);
    press(host, 'Back');
    await settle(fixture);
    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your goal');
    press(host, 'Continue');
    await settle(fixture);
    expect((host.querySelector('input[name="workType"]') as HTMLInputElement).value).toBe(
      'Teacher',
    );
  });

  it('names who can read the health answers', async () => {
    const { fixture, host } = await render(halfwayProfile({ workType: 'Teacher' }));

    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your health');
    expect(textOf(host.querySelector('.privacy'))).toBe(
      // Their coach alone (N9d1a): the owner reads them only while coaching the client.
      'Only you and your coach can see these answers.',
    );
    await settle(fixture);
  });

  it('finishes setting up with the starting weight in the unit they chose, weighed on the workspace’s today', async () => {
    const { fixture, host, api, auth } = await render(
      halfwayProfile({ workType: 'Teacher', allergies: 'None' }),
      { unit: 'Pound' },
    );

    expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Where you start');
    expect((host.querySelector('input[name="weightValue"]') as HTMLInputElement).value).toBe('');
    expect(
      (host.querySelector('input[type="radio"][value="Pound"]') as HTMLInputElement).checked,
    ).toBe(true);
    expect(textOf(host.querySelector('app-date-field'))).toContain('Sat 10 Oct');

    fill(host, 'Weight', '154.5');
    await settle(fixture);
    press(host, 'Finish setting up');
    await settle(fixture);

    expect(api['completeSelfOnboarding']).toHaveBeenCalledWith({
      intake: expect.objectContaining({
        firstName: 'Rana',
        goals: 'Run a 10k in under an hour by June.',
        version: 6,
      }),
      initialBodyweightValue: 154.5,
      initialBodyweightUnit: 'Pound',
      measurementDate: '2026-10-10',
    });
    expect(api['updateSelfIntake']).not.toHaveBeenCalled();
    // The account never chose a unit, so the starting weight's becomes its own (CX45b1, item 9).
    expect(auth.updateWeightUnit).toHaveBeenCalledExactlyOnceWith('Pound');
    expect(textOf(host.querySelector('#done-heading'))).toBe('You’re all set, Rana');
    expect(host.querySelector('app-intake-steps')).toBeNull();
    expect(host.querySelector('a[href="/"]')).not.toBeNull();

    press(host, 'See my answers');
    await settle(fixture);
    expect(textOf(host.querySelector('h1'))).toBe('My profile');
    expect(host.querySelector('app-intake-profile')).not.toBeNull();
  });

  it('keeps a unit the account already chose, whatever the starting weight’s (CX45b1)', async () => {
    const { fixture, host, api, auth } = await render(
      halfwayProfile({ workType: 'Teacher', allergies: 'None' }),
      { unit: 'Kilogram', chosen: true },
    );

    (host.querySelector('input[type="radio"][value="Pound"]') as HTMLInputElement).click();
    fill(host, 'Weight', '154.5');
    await settle(fixture);
    press(host, 'Finish setting up');
    await settle(fixture);

    expect(api['completeSelfOnboarding']).toHaveBeenCalledWith(
      expect.objectContaining({ initialBodyweightUnit: 'Pound' }),
    );
    expect(auth.updateWeightUnit).not.toHaveBeenCalled();
  });

  it('adopts no unit when finishing setting up fails (CX45b1)', async () => {
    const { fixture, host, auth } = await render(
      halfwayProfile({ workType: 'Teacher', allergies: 'None' }),
      {
        unit: 'Pound',
        api: {
          completeSelfOnboarding: vi.fn(() =>
            throwError(() => new HttpErrorResponse({ status: 500 })),
          ),
        },
      },
    );

    fill(host, 'Weight', '154.5');
    await settle(fixture);
    press(host, 'Finish setting up');
    await settle(fixture);

    expect(textOf(host)).toContain('Setting up could not be finished. Try again.');
    expect(auth.updateWeightUnit).not.toHaveBeenCalled();
  });

  it('empties the height box when the other unit is chosen, and saves nothing (CX45b1)', async () => {
    const { fixture, host, api, page } = await render();
    const box = () => host.querySelector<HTMLInputElement>('input[name="heightValue"]')!;
    const unit = (value: string) =>
      host.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!;

    fill(host, 'Height', '176');
    await settle(fixture);
    // The unit already chosen changes nothing.
    unit('Centimeter').focus();
    unit('Centimeter').click();
    await settle(fixture);
    expect(box().value).toBe('176');

    // The other unit empties the box and never converts; focus stays on the switch.
    unit('Inch').focus();
    unit('Inch').click();
    await settle(fixture);
    expect(box().value).toBe('');
    expect(unit('Inch').checked).toBe(true);
    expect(document.activeElement).toBe(unit('Inch'));
    expect(textOf(host)).not.toContain('Height has to be between');
    expect(api['updateSelfIntake']).not.toHaveBeenCalled();

    // The step holds unsaved work, so leaving asks; the leave question keeps its words and look.
    const answer = page.canLeave();
    await settle(fixture);
    expect(textOf(dialog())).toContain('The answers on this step aren’t saved.');
    press(dialog()!, 'Stay');
    expect(await answer).toBe(false);
  });

  it('empties the starting weight’s box when the other unit is chosen (CX45b1)', async () => {
    const { fixture, host, api } = await render(
      halfwayProfile({ workType: 'Teacher', allergies: 'None' }),
      { unit: 'Pound' },
    );
    const box = () => host.querySelector<HTMLInputElement>('input[name="weightValue"]')!;

    fill(host, 'Weight', '172');
    await settle(fixture);
    host.querySelector<HTMLInputElement>('input[type="radio"][value="Kilogram"]')!.click();
    await settle(fixture);

    expect(box().value).toBe('');
    expect(api['completeSelfOnboarding']).not.toHaveBeenCalled();
    press(host, 'Finish setting up');
    await settle(fixture);
    expect(api['completeSelfOnboarding']).not.toHaveBeenCalled();
  });

  it('stops a phone that is no number at Continue, in the server’s words (CX45b1)', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Phone number (optional)', 'call me maybe');
    typeDate(host, '2', '4', '1996');
    fill(host, 'Height', '168');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);

    expect(textOf(host)).toContain(PHONE_WORDS);
    expect(api['updateSelfIntake']).not.toHaveBeenCalled();

    fill(host, 'Phone number (optional)', '+961 70 123 456');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);
    expect(api['updateSelfIntake']).toHaveBeenCalledWith(
      expect.objectContaining({ phoneNumber: '+961 70 123 456' }),
    );
  });

  it('judges a birth date against the coaching space’s today, not the browser’s', async () => {
    const { fixture, host, api } = await render(newProfile(), { currentDate: '2030-06-15' });

    fill(host, 'Height', '168');
    typeDate(host, '16', '6', '2012');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);
    // Said to its reader, the person themselves (CX45b1).
    expect(textOf(host)).toContain('You have to be 18 or older.');
    expect(textOf(host)).not.toContain('Clients have to be');
    expect(api['updateSelfIntake']).not.toHaveBeenCalled();

    typeDate(host, '15', '6', '2012');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);
    expect(api['updateSelfIntake']).toHaveBeenCalledWith(
      expect.objectContaining({ birthDate: '2012-06-15' }),
    );
  });

  it('protects completed-intake sheet edits during sign-out or switching and refresh', async () => {
    const { fixture, host } = await render(finishedProfile());
    (host.querySelector('[data-edit="about"]') as HTMLButtonElement).click();
    await settle(fixture);
    // A new number: the saved profile already holds +96170123456, and retyping it changes nothing.
    fill(dialog()!, 'Phone number (optional)', '+96171999888');
    await settle(fixture);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    const leave = TestBed.inject(UnsavedWork).confirmLeave();
    await settle(fixture);
    press(dialog()!, 'Keep editing');
    expect(await leave).toBe(false);
    fixture.destroy();
    expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
  });

  it('shows a finished profile as cards, and saves a group from its sheet', async () => {
    const { fixture, host, api } = await render(finishedProfile());

    expect(textOf(host.querySelector('h1'))).toBe('My profile');
    expect(host.querySelector('app-intake-steps')).toBeNull();
    expect(Array.from(host.querySelectorAll('.panel-head h2')).map(textOf)).toEqual([
      'About you',
      'Your goal',
      'Your day and food',
      'Your health',
    ]);

    (host.querySelector('[data-edit="life"]') as HTMLButtonElement).click();
    await settle(fixture);
    const sheet = dialog()!;
    expect(textOf(sheet.querySelector('h2'))).toBe('Your day and food');
    fill(sheet, 'Work (optional)', 'Nurse, night shifts');
    await settle(fixture);
    press(sheet, 'Save changes');
    await settle(fixture);

    expect(api['updateSelfIntake']).toHaveBeenCalledWith(
      expect.objectContaining({
        workType: 'Nurse, night shifts',
        goals: 'Run a 10k in under an hour by June.',
        version: 9,
      }),
    );
    expect(dialog()).toBeNull();
    expect(toast()).toContain('Your details were saved.');
  });

  it('says who sees the health answers in the health sheet too, not only on the first run (CLIENT-18)', async () => {
    const { fixture, host } = await render(finishedProfile());

    (host.querySelector('[data-edit="health"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(textOf(dialog()!.querySelector('.privacy'))).toBe(
      // Their coach alone (N9d1a): the owner reads them only while coaching the client.
      'Only you and your coach can see these answers.',
    );
    press(dialog()!, 'Not now');
    await settle(fixture);

    (host.querySelector('[data-edit="about"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(dialog()!.querySelector('.privacy')).toBeNull();
  });

  it('reports a failed load and tries again', async () => {
    let failing = true;
    const { fixture, host } = await render(finishedProfile(), {
      api: {
        getSelfProfile: vi.fn(() =>
          failing
            ? throwError(() => new HttpErrorResponse({ status: 500 }))
            : of(finishedProfile()),
        ),
      },
    });

    expect(textOf(host.querySelector('[role="alert"]'))).toBe('Your profile couldn’t be loaded.');
    expect(host.querySelector('app-intake-steps')).toBeNull();
    expect(host.querySelector('app-intake-profile')).toBeNull();

    failing = false;
    press(host, 'Try again');
    await settle(fixture);
    expect(host.querySelector('app-intake-profile')).not.toBeNull();
  });

  it('asks before leaving a step with typing on it, and not otherwise', async () => {
    const { fixture, host, page } = await render(halfwayProfile());

    expect(await page.canLeave()).toBe(true);

    fill(host, 'Work (optional)', 'Teacher');
    await settle(fixture);
    const answer = page.canLeave();
    await settle(fixture);
    expect(textOf(dialog())).toContain('The answers on this step aren’t saved.');
    press(dialog()!, 'Stay');
    expect(await answer).toBe(false);

    const second = page.canLeave();
    await settle(fixture);
    press(dialog()!, 'Leave without saving');
    expect(await second).toBe(true);
  });

  it('is asked by a workspace switch or a sign-out while a step holds typing', async () => {
    const { fixture, host } = await render(halfwayProfile());

    fill(host, 'Work (optional)', 'Teacher');
    await settle(fixture);
    const pending = TestBed.inject(UnsavedWork).confirmLeave();
    await settle(fixture);
    expect(dialog()).not.toBeNull();
    press(dialog()!, 'Leave without saving');
    expect(await pending).toBe(true);
  });

  describe('who reads the page, from the profile it reads (T3)', () => {
    const pageLede = (host: HTMLElement) => textOf(host.querySelector('header .lede'));
    const stepLede = (host: HTMLElement) => textOf(host.querySelector('app-intake-steps .lede'));
    const TRAINEE = { selfDirected: true, healthStepOpen: false } as const;
    const MAX = { selfDirected: true, coachedByTheHouse: true } as const;

    it('keeps a coach’s client’s words, the page’s and the steps’, as before', async () => {
      const { fixture, host } = await render();

      expect(pageLede(host)).toBe(
        'A few short questions so your coach can plan for you. Your answers are saved at the end of each step.',
      );
      expect(stepLede(host)).toBe('So your coach knows who they are working with.');
      expect(textOf(host)).toContain('So your coach can reach you.');

      fixture.destroy();
      TestBed.resetTestingModule();
      const done = await render(finishedProfile());
      expect(pageLede(done.host)).toBe(
        'What your coach knows about you. Change your answers with Edit.',
      );
    });

    it('reads Your answers to a trainee off Max, never the steps, whether not started, in progress or set up (CX13b2)', async () => {
      for (const profile of [
        newProfile(TRAINEE),
        halfwayProfile(TRAINEE),
        finishedProfile(TRAINEE),
      ]) {
        const { fixture, host } = await render(profile);
        expect(textOf(host.querySelector('h1'))).toBe('Your answers');
        expect(pageLede(host)).toBe('What you told TB Gym, and what each answer is used for.');
        expect(host.querySelector('app-intake-steps')).toBeNull();
        expect(host.querySelector('app-your-answers')).not.toBeNull();
        expect(textOf(host)).not.toContain('Set up your profile');
        expect(textOf(host)).not.toContain('your coach');
        // About you comes under the answers.
        expect(textOf(host.querySelector('.panel-head h2'))).toBe('About you');
        expect(TestBed.inject(Title).getTitle()).toBe('Your answers | TB Gym');
        fixture.destroy();
        TestBed.resetTestingModule();
      }
    });

    it('hands a goal changed on Your answers to the store every client screen reads, so Food’s plate guide reads it (CX17c)', async () => {
      const { fixture } = await render(finishedProfile(TRAINEE));
      const selves = TestBed.inject(ClientSelfStore);
      const changed: ClientSelfProfile = {
        ...finishedProfile(TRAINEE),
        answers: {
          experience: 'UnderAYear',
          place: null,
          days: ['Monday', 'Thursday'],
          daysPerWeek: 2,
          daysPerWeekNotSure: false,
          goal: 'BuildMuscle',
        },
      };

      fixture.debugElement
        .query(By.directive(YourAnswers))
        .componentInstance.profileChange.emit(changed);
      await settle(fixture);

      expect(selves.status()).toBe('loaded');
      expect(selves.profile()?.answers?.goal).toBe('BuildMuscle');
      // Nothing more is asked of the server: the change's answer is the profile as it stands.
      expect(TestBed.inject(ApiClient).getSelfProfile).toHaveBeenCalledTimes(1);
    });

    it('speaks to a trainee in TB Gym’s words in their sheets, and lets a name be fixed with no height', async () => {
      const { fixture, host, api } = await render(
        newProfile({ ...TRAINEE, birthDate: '1996-04-02' }),
      );

      (host.querySelector('[data-edit="about"]') as HTMLButtonElement).click();
      await settle(fixture);
      const sheet = dialog()!;
      expect(textOf(sheet)).toContain('So TB Gym can reach you about your plan.');
      expect(textOf(sheet)).not.toContain('your coach');
      // No height kept and nothing set up: the box is not asked.
      expect(() => field(sheet, 'Height')).toThrow('No field is labelled');
      fill(sheet, 'First name', 'Rania');
      await settle(fixture);
      press(sheet, 'Save changes');
      await settle(fixture);

      expect(api['updateSelfIntake']).toHaveBeenCalledWith(
        expect.objectContaining({
          firstName: 'Rania',
          birthDate: '1996-04-02',
          heightValue: null,
          goals: null,
        }),
      );
      expect(dialog()).toBeNull();
    });

    it('keeps a trainee’s date of birth by its own check, in the server’s words', async () => {
      const { fixture, host, api } = await render(
        newProfile({ ...TRAINEE, birthDate: '1996-04-02' }),
      );

      (host.querySelector('[data-edit="about"]') as HTMLButtonElement).click();
      await settle(fixture);
      const sheet = dialog()!;
      type(sheet, 'input.day', '');
      type(sheet, 'input.month', '');
      type(sheet, 'input.year', '');
      await settle(fixture);
      press(sheet, 'Save changes');
      await settle(fixture);

      expect(api['updateSelfIntake']).not.toHaveBeenCalled();
      expect(textOf(sheet)).toContain(
        'Your date of birth stays on your profile. Change it if it is wrong.',
      );
    });

    it('keeps a coach’s words for a trainee whom Max coaches', async () => {
      const { fixture, host } = await render(
        halfwayProfile({ ...MAX, workType: 'Teacher', allergies: 'None' }),
      );
      expect(pageLede(host)).toBe(
        'A few short questions so your coach can plan for you. Your answers are saved at the end of each step.',
      );

      fill(host, 'Weight', '61');
      await settle(fixture);
      press(host, 'Finish setting up');
      await settle(fixture);
      expect(textOf(host.querySelector('.done-text'))).toBe(
        'Your coach has your answers and can plan around them. You can change them any time from Me.',
      );
      press(host, 'See my answers');
      await settle(fixture);
      expect(pageLede(host)).toBe(
        'What your coach knows about you. Change your answers with Edit.',
      );
      (host.querySelector('[data-edit="about"]') as HTMLButtonElement).click();
      await settle(fixture);
      expect(textOf(dialog())).toContain('So your coach can reach you.');
    });

    it('says what is true for anyone while the profile is read, or when it cannot be', async () => {
      const held = new Subject<ClientSelfProfile>();
      const waiting = await render(finishedProfile(), {
        api: { getSelfProfile: vi.fn(() => held) },
      });
      expect(pageLede(waiting.host)).toBe(
        'Your details and answers. Change your answers with Edit.',
      );

      // A coach's client reads their coach's words once the profile answers.
      held.next(finishedProfile());
      held.complete();
      await settle(waiting.fixture);
      expect(pageLede(waiting.host)).toBe(
        'What your coach knows about you. Change your answers with Edit.',
      );
      waiting.fixture.destroy();
      TestBed.resetTestingModule();

      const failed = await render(finishedProfile(), {
        api: {
          getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
        },
      });
      expect(textOf(failed.host.querySelector('[role="alert"]'))).toBe(
        'Your profile couldn’t be loaded.',
      );
      expect(pageLede(failed.host)).toBe(
        'Your details and answers. Change your answers with Edit.',
      );
    });
  });

  describe('a trainee of TB Gym’s own space off Max, whose Health step is closed (N9c5a)', () => {
    const offMax = { selfDirected: true, healthStepOpen: false } as const;
    const nothingSaved = { allergies: null, medications: null, previousInjuries: null };
    const closedRefusal = () =>
      new HttpErrorResponse({
        status: 409,
        error: {
          code: 'health_step_closed',
          message:
            "Health answers open on Max, TB Gym's coaching. Your other answers can still be saved.",
        },
      });
    const progressNames = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.progress .name')).map(textOf);

    it('shows About you with no height, and leaves out Goal and Day and food while they hold nothing (CX13b2)', async () => {
      const { host } = await render(newProfile({ ...offMax, birthDate: '1996-04-02' }));

      expect(Array.from(host.querySelectorAll('.panel-head h2')).map(textOf)).toEqual([
        'About you',
      ]);
      const about = textOf(host.querySelector('.groups'));
      expect(about).toContain('Date of birth');
      expect(about).not.toContain('Height');
      expect(host.querySelectorAll('[data-edit]')).toHaveLength(1);
      expect(host.querySelector('.progress')).toBeNull();
      TestBed.resetTestingModule();

      // A height and a goal kept show, each with Edit; Day and food still holds nothing.
      const kept = await render(halfwayProfile(offMax));
      expect(Array.from(kept.host.querySelectorAll('.panel-head h2')).map(textOf)).toEqual([
        'About you',
        'Your goal',
      ]);
      expect(textOf(kept.host.querySelector('.groups'))).toContain('168 cm');
      expect(kept.host.querySelectorAll('[data-edit]')).toHaveLength(2);
    });

    it('keeps a set-up trainee’s height and goal required, as the server does', async () => {
      const { fixture, host, api } = await render(finishedProfile(offMax));

      (host.querySelector('[data-edit="about"]') as HTMLButtonElement).click();
      await settle(fixture);
      let sheet = dialog()!;
      fill(sheet, 'Height', '');
      await settle(fixture);
      press(sheet, 'Save changes');
      await settle(fixture);
      expect(textOf(sheet)).toContain('Enter a height.');
      press(sheet, 'Not now');
      await settle(fixture);
      // Typed work: the sheet asks before it is dropped.
      press(dialog()!, 'Discard');
      await settle(fixture);

      (host.querySelector('[data-edit="goal"]') as HTMLButtonElement).click();
      await settle(fixture);
      sheet = dialog()!;
      fill(sheet, 'Goals', '');
      await settle(fixture);
      press(sheet, 'Save changes');
      await settle(fixture);
      expect(textOf(sheet)).toContain('Write at least one goal, even a short one.');
      expect(api['updateSelfIntake']).not.toHaveBeenCalled();
    });

    it('has all five steps again on Max', async () => {
      const { host } = await render(
        newProfile({ selfDirected: true, coachedByTheHouse: true, healthStepOpen: true }),
      );

      expect(textOf(host.querySelector('.kicker'))).toBe('Step 1 of 5');
      expect(progressNames(host)).toEqual([
        'About you',
        'Goal',
        'Day and food',
        'Health',
        'Weight',
      ]);
    });

    it('leaves the Health card out with nothing saved', async () => {
      const { host } = await render(finishedProfile({ ...offMax, ...nothingSaved }));

      expect(Array.from(host.querySelectorAll('.panel-head h2')).map(textOf)).toEqual([
        'About you',
        'Your goal',
        'Your day and food',
      ]);
      expect(host.querySelectorAll('[data-edit]')).toHaveLength(3);
      expect(host.querySelector('[data-health-closed]')).toBeNull();
    });

    it('shows saved health answers to read, with no Edit and the line on why, and saves the rest as they are', async () => {
      const { fixture, host, api } = await render(finishedProfile(offMax));

      expect(Array.from(host.querySelectorAll('.panel-head h2')).map(textOf)).toEqual([
        'About you',
        'Your goal',
        'Your day and food',
        'Your health',
      ]);
      expect(host.querySelector('[data-edit="health"]')).toBeNull();
      expect(host.querySelectorAll('[data-edit]')).toHaveLength(3);
      expect(textOf(host.querySelector('[data-health-closed]'))).toBe(
        'Health answers open on Max, TB Gym’s coaching, so these can’t be changed now.',
      );
      expect(textOf(host)).toContain('Peanuts');
      expect(textOf(host)).toContain('Left knee, 2023');

      (host.querySelector('[data-edit="goal"]') as HTMLButtonElement).click();
      await settle(fixture);
      fill(dialog()!, 'Goals', 'Squat my bodyweight.');
      await settle(fixture);
      press(dialog()!, 'Save changes');
      await settle(fixture);

      expect(api['updateSelfIntake']).toHaveBeenCalledWith(
        expect.objectContaining({
          goals: 'Squat my bodyweight.',
          allergies: 'Peanuts',
          medications: null,
          previousInjuries: 'Left knee, 2023',
        }),
      );
    });

    it('turns to Your answers when Max ends under the health step, says why, and asks nothing on leaving', async () => {
      const open = halfwayProfile({
        selfDirected: true,
        coachedByTheHouse: true,
        workType: 'Teacher',
      });
      const closed = { ...open, coachedByTheHouse: false, healthStepOpen: false };
      const getSelfProfile = vi.fn().mockReturnValueOnce(of(open)).mockReturnValue(of(closed));
      const { fixture, host, api, page } = await render(open, {
        api: { getSelfProfile, updateSelfIntake: vi.fn(() => throwError(closedRefusal)) },
      });

      expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your health');
      fill(host, 'Allergies (optional)', 'Shellfish');
      await settle(fixture);
      press(host, 'Continue');
      await settle(fixture);

      expect(api['updateSelfIntake']).toHaveBeenCalledWith(
        expect.objectContaining({ allergies: 'Shellfish' }),
      );
      expect(getSelfProfile).toHaveBeenCalledTimes(2);
      // Off Max now: no steps, but their answers, with the reason in a toast.
      expect(host.querySelector('app-intake-steps')).toBeNull();
      expect(textOf(host.querySelector('h1'))).toBe('Your answers');
      expect(host.querySelector('app-your-answers')).not.toBeNull();
      expect(toast()).toContain(
        'Health answers open on Max, TB Gym’s coaching. Your other answers can still be saved.',
      );
      // What was typed on the closed step can never be saved, so leaving asks nothing.
      expect(await page.canLeave()).toBe(true);
      expect(dialog()).toBeNull();
    });

    it('keeps the health sheet open with the words when Max ends under it, closes its Edit, and sends nothing more', async () => {
      // On Max when the sheet opens, off Max by the time it saves: the page turns to Your answers with the sheet
      // still open on its words (CX13b2).
      const open = finishedProfile({ selfDirected: true, coachedByTheHouse: true });
      const closed = { ...open, coachedByTheHouse: false, healthStepOpen: false };
      const getSelfProfile = vi.fn().mockReturnValueOnce(of(open)).mockReturnValue(of(closed));
      const updateSelfIntake = vi.fn(() => throwError(closedRefusal));
      const { fixture, host } = await render(open, { api: { getSelfProfile, updateSelfIntake } });

      // jsdom's click does not focus: focus the Edit as a person's press would, so the sheet has it to give back.
      const editHealth = host.querySelector<HTMLButtonElement>('[data-edit="health"]')!;
      editHealth.focus();
      editHealth.click();
      await settle(fixture);
      const sheet = dialog()!;
      fill(sheet, 'Allergies (optional)', 'Shellfish');
      await settle(fixture);
      press(sheet, 'Save changes');
      await settle(fixture);

      expect(updateSelfIntake).toHaveBeenCalledTimes(1);
      expect(getSelfProfile).toHaveBeenCalledTimes(2);
      expect(dialog()).toBe(sheet);
      expect(textOf(formSummary(sheet))).toBe(
        'Health answers open on Max, TB Gym’s coaching. Your other answers can still be saved.',
      );
      expect(document.activeElement).toBe(formSummary(sheet));
      expect(host.querySelector('[data-edit="health"]')).toBeNull();
      expect(textOf(host.querySelector('[data-health-closed]'))).toContain(
        'so these can’t be changed now.',
      );
      expect(textOf(host.querySelector('h1'))).toBe('Your answers');

      // The read already says it is refused: Save changes says so again and sends nothing.
      press(sheet, 'Save changes');
      await settle(fixture);
      expect(updateSelfIntake).toHaveBeenCalledTimes(1);
      expect(textOf(formSummary(sheet))).toContain('Your other answers can still be saved.');

      // Nothing in it can be saved, so Not now closes it without asking.
      press(sheet, 'Not now');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(textOf(host)).toContain('Peanuts');
      // The Edit it came from is gone: focus goes to the Health card's heading, not to the page's body.
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toBe(host.querySelector('#intake-health'));
      expect(host.querySelector('.panel-head h2:focus')).toBe(document.activeElement);
    });

    it('moves on to Weight when Max ends between Day and food and the health step, and says why', async () => {
      const onMax = halfwayProfile({ selfDirected: true, coachedByTheHouse: true });
      const offMaxNow = { ...onMax, healthStepOpen: false };
      const getSelfProfile = vi.fn().mockReturnValueOnce(of(onMax)).mockReturnValue(of(offMaxNow));
      const updateSelfIntake = vi
        .fn()
        .mockImplementationOnce((request: { version: number }) =>
          of({ ...onMax, version: request.version + 1 }),
        )
        .mockImplementation(() => throwError(closedRefusal));
      const { fixture, host } = await render(onMax, {
        api: { getSelfProfile, updateSelfIntake },
      });

      expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your day and food');
      press(host, 'Continue');
      await settle(fixture);
      expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Your health');
      expect(textOf(host.querySelector('.kicker'))).toBe('Step 4 of 5');

      fill(host, 'Allergies (optional)', 'Shellfish');
      await settle(fixture);
      press(host, 'Continue');
      await settle(fixture);

      expect(updateSelfIntake).toHaveBeenCalledTimes(2);
      expect(getSelfProfile).toHaveBeenCalledTimes(2);
      expect(textOf(host.querySelector('#intake-step-heading'))).toBe('Where you start');
      expect(textOf(host.querySelector('.kicker'))).toBe('Step 4 of 4');
      expect(host.querySelectorAll('.progress .item.current')).toHaveLength(1);
      expect(progressNames(host)).not.toContain('Health');
      expect(() => field(host, 'Allergies (optional)')).toThrow('No field is labelled');
      expect(textOf(formSummary(host))).toBe(
        'Health answers open on Max, TB Gym’s coaching. Your other answers can still be saved.',
      );
    });
  });

  it('drops a late answer when the workspace changes while a step is being saved', async () => {
    const late = new Subject<ClientSelfProfile>();
    const { fixture, host, tenantId } = await render(newProfile(), {
      api: { updateSelfIntake: vi.fn(() => late) },
    });

    typeDate(host, '2', '4', '1996');
    fill(host, 'Height', '168');
    await settle(fixture);
    press(host, 'Continue');
    await settle(fixture);

    tenantId.set('tenant-2');
    await settle(fixture);
    late.next(newProfile({ firstName: 'Someone', lastName: 'Else', version: 99 }));
    await settle(fixture);

    expect(textOf(host)).not.toContain('Someone');
    expect(textOf(host.querySelector('#intake-step-heading'))).not.toBe('Your goal');
  });
});
