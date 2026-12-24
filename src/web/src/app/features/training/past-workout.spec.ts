import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingUpcomingView,
  ClientWorkoutDetailResult,
  ClientWorkoutView,
} from '../../core/api/generated';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { clientGuard } from '../../core/auth/auth.guards';
import { confirmSheetLeave } from '../../core/forms/leave-guard';
import { CsrfService } from '../../core/security/csrf.service';
import { REDESIGNED } from '../../core/theme/redesigned-route';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { UiToast } from '../../ui/toast';
import { button, field, fill, menuChoices, press, query, settle } from '../../../testing/dom';
import { housePlansView, proPlusOffer } from '../../../testing/house-program-fixtures';
import { finishedProfile } from '../../../testing/intake-fixtures';
import {
  coachWorkoutView,
  loggedOwnSetView,
  ownExerciseView,
  ownSetView,
  ownWorkoutNote,
  ownWorkoutView,
  routinesView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import { programView } from '../../../testing/training-program-fixtures';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans, type HousePlans } from '../account/house-plans.models';
import { OwnWorkoutApi } from './own-workout-api';
import { PastWorkoutPage } from './past-workout';
import { trainingRoutes } from './training.routes';

@Component({ selector: 'app-training-stub', template: '<p>Training</p>' })
class TrainingStub {}
@Component({ selector: 'app-player-stub', template: '<p>The player</p>' })
class PlayerStub {}

/** A finished workout of one's own: Goblet squat 24 kg × 10 at RPE 8, a record, then a set not logged. */
function ownDetail(overrides: Partial<ClientWorkoutDetailResult> = {}): ClientWorkoutDetailResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: null,
    own: ownWorkoutView({
      status: 'Completed',
      completedAtUtc: '2026-11-13T07:15:00Z',
      version: 7,
      exercises: [
        ownExerciseView({
          sets: [
            loggedOwnSetView({ actualRpe: 8 }),
            ownSetView({ performanceId: 'own-set-2', position: 2 }),
          ],
        }),
      ],
      notes: [ownWorkoutNote('Felt strong.')],
    }),
    programName: null,
    startedOn: '2026-11-13',
    plannedOn: null,
    summary: {
      durationSeconds: 900,
      completedSetCount: 1,
      totalSetCount: 2,
      volume: [],
      personalRecords: [
        {
          setPerformanceId: 'own-set-1',
          exerciseName: 'Goblet squat',
          kind: 'StrongestSet',
          repetitions: 10,
          load: 24,
          unit: 'Kilogram',
          estimatedMax: 32,
          ruleKey: 'StrengthRecords',
          ruleVersion: 2,
        },
      ],
      startingLines: [],
      finishedProgram: null,
    },
    actions: {
      canLog: false,
      canFinish: false,
      canDiscard: false,
      canRemove: true,
      canCorrect: true,
    },
    nextNotesSkip: null,
    ...overrides,
  };
}

function programSet(overrides: Partial<ClientSetView> = {}): ClientSetView {
  return {
    prescriptionId: 'set-1',
    performanceId: 'set-performance-1',
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 6,
    prescribedRepetitionsMaximum: 8,
    prescribedLoad: 60,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'LastTimeStep',
    loadStep: 2.5,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: 120,
    tempo: null,
    coachNotes: null,
    actualRepetitions: 7,
    actualLoad: 62.5,
    actualLoadUnit: 'Kilogram',
    actualRpe: null,
    actualRir: null,
    isCompleted: true,
    clientNote: 'Knees felt good.',
    ...overrides,
  };
}

function programExercise(sets: ClientSetView[]): ClientExerciseView {
  return {
    prescriptionId: 'prescription-1',
    performanceId: 'exercise-performance-1',
    prescribedExerciseId: 'exercise-1',
    prescribedExerciseName: 'Back squat',
    actualExerciseId: 'exercise-1',
    actualExerciseName: 'Back squat',
    wasSubstituted: false,
    modificationPolicy: 'Locked',
    alternatives: [],
    coachNotes: null,
    mediaAssetIds: [],
    previousPerformance: null,
    sets,
  };
}

/** A program's workout, finished, done on Thu 12 Nov for Wed 11 Nov: read only everywhere (D5). */
function programDetail(sets: ClientSetView[] = [programSet()]): ClientWorkoutDetailResult {
  const workout: ClientWorkoutView = {
    sessionId: 'session-1',
    mesocycleId: 'mesocycle-1',
    workoutExecutionId: 'execution-1',
    name: 'Lower A',
    coachNotes: null,
    status: 'Completed',
    exercises: [programExercise(sets)],
    notes: [
      {
        id: 'note-coach',
        exercisePerformanceId: null,
        authorUserId: 'coach-1',
        authorRole: 'Coach',
        text: 'Great depth.',
        createdAtUtc: '2026-11-12T09:00:00Z',
      },
    ],
    executionVersion: 4,
  };
  return {
    ...ownDetail(),
    own: null,
    program: workout,
    programName: 'Strength Foundations',
    startedOn: '2026-11-12',
    plannedOn: '2026-11-11',
    summary: { ...ownDetail().summary!, durationSeconds: 2400, personalRecords: [] },
    actions: {
      canLog: false,
      canFinish: false,
      canDiscard: false,
      canRemove: false,
      canCorrect: false,
    },
  };
}

function upcoming(overrides: Partial<ClientTrainingUpcomingView> = {}): ClientTrainingUpcomingView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-11-13',
    timeZoneId: 'Asia/Beirut',
    hasAssignedProgram: false,
    hasVisibleSessions: false,
    searchThrough: '2026-12-11',
    nextSession: null,
    unfinishedWorkouts: [],
    nextSkip: null,
    todayCoverage: null,
    ...overrides,
  };
}

type Get = (id: string, notesSkip?: number) => Observable<ClientWorkoutDetailResult>;

interface Options {
  readonly url?: string;
  readonly get?: Get;
  readonly api?: Record<string, unknown>;
  readonly own?: Record<string, unknown>;
  /** The kg or lb the account chose (T4b); left to the real service unless told. */
  readonly accountUnit?: 'Kilogram' | 'Pound';
  /** The antiforgery read, held or failed by a test. */
  readonly refresh?: () => Promise<void>;
  /** The house's plans, read for Pro's price at Free's routines limit (CX21b2): before paying opens, unless told. */
  readonly housePlans?: () => Observable<HousePlans>;
}

/** Pro before paying opens: USD 10 for 5 weeks, asks closed. */
const plansBeforePaying = () =>
  toHousePlans(
    housePlansView({
      asksOpen: false,
      whishNumber: null,
      plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
    }),
  );

async function render(options: Options = {}) {
  const api = {
    // A trainee of TB Gym's own space unless a test says otherwise (CLI-026).
    getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))),
    getMyTrainingProgram: vi.fn(() => of(programView({ program: null }))),
    getMyUpcomingTraining: vi.fn(() => of(upcoming())),
    ...options.api,
  };
  const ownApi = {
    get: vi.fn<Get>(options.get ?? (() => of(ownDetail()))),
    start: vi.fn(() =>
      of(ownWorkoutView({ workoutExecutionId: 'own-copy', version: 1, exercises: [] })),
    ),
    remove: vi.fn(() => of(undefined)),
    correctSet: vi.fn((_id: string, _set: string, request: { load: number | null }) =>
      of(
        ownDetail({
          own: {
            ...ownDetail().own!,
            version: 8,
            exercises: [
              ownExerciseView({
                sets: [
                  loggedOwnSetView({ actualLoad: request.load, actualRpe: 8, isCorrected: true }),
                  ownSetView({ performanceId: 'own-set-2', position: 2 }),
                ],
              }),
            ],
          },
        }),
      ),
    ),
    ...options.own,
  };
  const refresh = vi.fn(options.refresh ?? (() => Promise.resolve()));
  const housePlans = { plans: vi.fn(options.housePlans ?? (() => of(plansBeforePaying()))) };
  const selectedTenantId = signal<string | null>('tenant-house');
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'training/program', component: TrainingStub },
        { path: 'training/workouts/:workoutId', component: PastWorkoutPage },
        { path: 'training/today', component: PlayerStub },
      ]),
      { provide: ApiClient, useValue: api },
      { provide: OwnWorkoutApi, useValue: ownApi },
      { provide: CsrfService, useValue: { refresh } },
      { provide: TenantStore, useValue: { selectedTenantId } },
      { provide: HousePlansApi, useValue: housePlans },
      ...(options.accountUnit
        ? [{ provide: AccountWeightUnit, useValue: { chosen: signal(options.accountUnit) } }]
        : []),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(options.url ?? '/training/workouts/own-1', PastWorkoutPage);
  await settle(harness.fixture);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
  return {
    harness,
    host: harness.routeNativeElement as HTMLElement,
    api,
    ownApi,
    refresh,
    navigate,
    selectedTenantId,
    housePlans,
    settle: () => settle(harness.fixture),
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** A row's parts, each its own word group (the page sets them apart with gaps), less what `drop` names. */
function parts(row: Element, drop: string | null = null): string {
  const copy = row.cloneNode(true) as HTMLElement;
  if (drop) copy.querySelectorAll(drop).forEach((node) => node.remove());
  return Array.from(copy.children)
    .map((child) => textOf(child))
    .filter(Boolean)
    .join(' ');
}

/** What a screen reader hears of each set row, without what is hidden from it. */
const setLines = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('.set-line')).map((line) => parts(line, '[aria-hidden="true"]'));

/** What the eye reads of each set row. */
const setsSeen = (host: HTMLElement) =>
  Array.from(host.querySelectorAll('.set-line')).map((line) => parts(line, '.tb-visually-hidden'));

const firstNote = (host: HTMLElement) => parts(query(host, '.note-list li'));

const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

const workoutMore = (host: HTMLElement) =>
  host.querySelector<HTMLButtonElement>('.head button[aria-label="More for this workout"]');

function refused(code: string, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { code, message } });
}

describe('PastWorkoutPage (the trainee fix plan’s T9c)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
    vi.restoreAllMocks();
  });

  describe('a finished workout of one’s own', () => {
    it('reads as it was done: the kicker, the name, the day and minutes, each set and its marks', async () => {
      const { host, ownApi } = await render();

      expect(ownApi.get).toHaveBeenCalledExactlyOnceWith('own-1');
      expect(textOf(query(host, '.kicker'))).toBe('Your own workout');
      // Nobody named it, so it reads "Your workout" while the server keeps "Workout" (CX03b2).
      const heading = query<HTMLElement>(host, 'h1');
      expect(textOf(heading)).toBe('Your workout');
      expect(heading.getAttribute('dir')).toBe('auto');
      expect(textOf(query(host, '.when'))).toBe('Fri 13 Nov · 15 min');
      expect(textOf(query(host, '.exercise h2'))).toBe('Goblet squat');
      expect(query<HTMLElement>(host, '.exercise h2').getAttribute('dir')).toBe('auto');
      expect(setsSeen(host)).toEqual(['1 · 24 kg × 10 · RPE 8 PR', '2 · Not logged']);
      expect(setLines(host)).toEqual([
        'Set 1: 24 kg × 10 · RPE 8 , personal record',
        'Set 2: Not logged',
      ]);
      // Nothing is prescribed in a workout of one's own, so it has no target.
      expect(host.querySelector('.target')).toBeNull();
      expect(textOf(query(host, '.notes h2'))).toBe('Workout notes');
      expect(firstNote(host)).toBe('You Felt strong.');
    });

    it('reads a name given to it as it was given (trainee fix plan CX03b2)', async () => {
      const { host } = await render({
        get: () => of(ownDetail({ own: { ...ownDetail().own!, name: 'Push day' } })),
      });

      expect(textOf(query(host, 'h1'))).toBe('Push day');
    });

    it('goes back to Training, and offers Start from this workout to a trainee, which opens the player', async () => {
      const { host, ownApi, navigate, settle: done } = await render();
      const back = query<HTMLAnchorElement>(host, 'a.back');
      expect(textOf(back)).toBe('Training');
      expect(back.getAttribute('href')).toBe('/training/program');

      const start = button(host, 'Start from this workout');
      expect(start.classList).toContain('tb-button--filled');
      start.click();
      await done();

      expect(ownApi.start).toHaveBeenCalledExactlyOnceWith('own-1');
      expect(navigate).toHaveBeenCalledWith(['/training/today'], {
        queryParams: { sessionId: 'own-copy' },
      });
    });

    it('says why a start was refused, with Carry on when a workout waits', async () => {
      const { host, settle: done } = await render({
        own: {
          start: vi.fn(() =>
            throwError(() => refused('own_workout_in_progress', 'One is in progress.')),
          ),
        },
      });
      press(host, 'Start from this workout');
      await done();

      expect(textOf(query(host, '.problem'))).toBe(
        'You have a workout you haven’t finished. Carry on with it, or finish it first.',
      );
      expect(query<HTMLAnchorElement>(host, '.problem-box a').getAttribute('href')).toBe(
        '/training/today',
      );
    });

    it('offers no start beside a program that runs and whose plan grants, as history does', async () => {
      const { host, api } = await render({
        api: {
          getMyTrainingProgram: vi.fn(() => of(programView())),
          getMyUpcomingTraining: vi.fn(() => of(upcoming({ hasAssignedProgram: true }))),
        },
      });
      expect(api.getMyTrainingProgram).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-start-from]')).toBeNull();
    });

    it('offers it beside a program whose plan no longer grants (TRN-034)', async () => {
      const { host, api } = await render({
        api: { getMyTrainingProgram: vi.fn(() => of(programView())) },
      });
      expect(api.getMyUpcomingTraining).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-start-from]')).not.toBeNull();
    });
  });

  describe('a coach’s workout (the trainee fix plan’s CX11b2, TRN-038)', () => {
    it('names its program in the kicker and keeps its session’s name, its actions still one’s own', async () => {
      const { host } = await render({
        get: () =>
          of(
            ownDetail({
              own: coachWorkoutView({
                status: 'Completed',
                completedAtUtc: '2026-11-13T07:15:00Z',
                version: 7,
                exercises: [
                  ownExerciseView({
                    performanceId: 'coach-goblet',
                    sets: [loggedOwnSetView({ performanceId: 'coach-goblet-set-1' })],
                  }),
                ],
              }),
              programName: 'Full Body Starter',
            }),
          ),
      });

      const kicker = query<HTMLElement>(host, '.kicker');
      expect(textOf(kicker)).toBe('Full Body Starter');
      expect(kicker.querySelector('bdi')?.getAttribute('dir')).toBe('auto');
      expect(host.textContent).not.toContain('Your own workout');
      expect(textOf(query(host, 'h1'))).toBe('Day A');
      // Removed, corrected and saved as a routine as any workout of one's own (T9c, T10b).
      expect(workoutMore(host)).not.toBeNull();
      expect(host.querySelector('.target')).toBeNull();
    });
  });

  describe('removing it', () => {
    it('asks in the danger colour, then goes to Training with a toast', async () => {
      const { host, ownApi, navigate, refresh, settle: done } = await render();
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');
      navigate.mockResolvedValue(true);

      const more = workoutMore(host)!;
      expect(more.classList).toContain('trigger-touch');
      more.click();
      await done();
      const choices = menuChoices(more);
      expect(choices.map((item) => textOf(item.querySelector('.item-title')))).toEqual([
        'Remove workout',
      ]);
      expect(choices[0].classList).toContain('danger');
      choices[0].click();
      await done();

      const asked = dialog()!;
      expect(textOf(query(asked, 'h2'))).toBe('Remove this workout?');
      expect(textOf(query(asked, '.message'))).toBe(
        'It leaves your history, and its sets stop counting for your records and last time.',
      );
      const answers = Array.from(asked.querySelectorAll<HTMLButtonElement>('.actions button'));
      expect(answers.map(textOf)).toEqual(['Keep it', 'Remove workout']);
      expect(answers[1].classList).toContain('danger');
      press(asked, 'Remove workout');
      await done();

      expect(ownApi.remove).toHaveBeenCalledExactlyOnceWith('own-1', 7);
      // A fresh antiforgery token first: a write straight after sign-in is refused without it.
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(ownApi.remove).mock.invocationCallOrder[0],
      );
      expect(navigate).toHaveBeenCalledWith(['/training/program']);
      expect(toast).toHaveBeenCalledWith('Workout removed.', { tone: 'success' });
    });

    it('keeps it with Keep it', async () => {
      const { host, ownApi, settle: done } = await render();
      workoutMore(host)!.click();
      await done();
      menuChoices(workoutMore(host)!)[0].click();
      await done();
      press(dialog()!, 'Keep it');
      await done();
      expect(ownApi.remove).not.toHaveBeenCalled();
    });

    it('reads it again when it changed on another phone, says so, and the next try sends the new version', async () => {
      let reads = 0;
      const remove = vi
        .fn()
        .mockReturnValueOnce(
          throwError(() =>
            refused('concurrency_conflict', 'Training data was changed by another request.'),
          ),
        )
        .mockReturnValue(of(undefined));
      const {
        host,
        ownApi,
        navigate,
        settle: done,
      } = await render({
        get: () =>
          of(++reads === 1 ? ownDetail() : ownDetail({ own: { ...ownDetail().own!, version: 8 } })),
        own: { remove },
      });
      navigate.mockResolvedValue(true);
      workoutMore(host)!.click();
      await done();
      menuChoices(workoutMore(host)!)[0].click();
      await done();
      press(dialog()!, 'Remove workout');
      await done();

      expect(ownApi.get).toHaveBeenCalledTimes(2);
      expect(textOf(query(host, '.problem'))).toBe(
        'This workout changed on another phone or tab. It’s up to date now, so try again.',
      );
      expect(textOf(query(host, 'h1'))).toBe('Your workout');

      workoutMore(host)!.click();
      await done();
      menuChoices(workoutMore(host)!)[0].click();
      await done();
      press(dialog()!, 'Remove workout');
      await done();
      expect(remove).toHaveBeenLastCalledWith('own-1', 8);
    });

    it('sends nothing when the workspace changes while the token is read, and stays put', async () => {
      let letGo: () => void = () => undefined;
      const {
        host,
        ownApi,
        navigate,
        selectedTenantId,
        settle: done,
      } = await render({
        refresh: () => new Promise<void>((resolve) => (letGo = resolve)),
      });
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');
      workoutMore(host)!.click();
      await done();
      menuChoices(workoutMore(host)!)[0].click();
      await done();
      press(dialog()!, 'Remove workout');
      await done();

      selectedTenantId.set('tenant-other');
      await done();
      letGo();
      await done();

      expect(ownApi.remove).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    });
  });

  describe('correcting a set', () => {
    async function openCorrection(host: HTMLElement, done: () => Promise<void>) {
      const more = query<HTMLButtonElement>(
        host,
        '.set button[aria-label="More for set 1 of Goblet squat"]',
      );
      more.click();
      await done();
      const choices = menuChoices(more);
      expect(choices.map((item) => textOf(item.querySelector('.item-title')))).toEqual([
        'Correct this set',
      ]);
      choices[0].click();
      await done();
    }

    it('offers a menu only on a logged set', async () => {
      const { host } = await render();
      const menus = Array.from(host.querySelectorAll('.set button[aria-label^="More for set"]'));
      expect(menus.map((item) => item.getAttribute('aria-label'))).toEqual([
        'More for set 1 of Goblet squat',
      ]);
    });

    it('opens Correct this set with what it was, and saves the new weight with the effort as it stands', async () => {
      const { host, ownApi, refresh, settle: done } = await render();
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');
      await openCorrection(host, done);

      const sheet = dialog()!;
      expect(textOf(query(sheet, 'h2'))).toBe('Correct this set');
      expect(textOf(query(sheet, '[data-was]'))).toBe('Was 24 kg × 10.');
      expect(field(sheet, 'Weight').value).toBe('24');
      expect(field(sheet, 'Reps').value).toBe('10');
      fill(sheet, 'Weight', '22.5');
      await done();
      press(sheet, 'Save');
      await done();

      expect(ownApi.correctSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-1', {
        repetitions: 10,
        load: 22.5,
        loadUnit: 'Kilogram',
        rpe: 8,
        rir: null,
        version: 7,
      });
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(ownApi.correctSet).mock.invocationCallOrder[0],
      );
      expect(dialog()).toBeNull();
      expect(setsSeen(host)[0]).toBe('1 · 22.5 kg × 10 · RPE 8 PR Corrected');
      expect(toast).toHaveBeenCalledWith('Set corrected.', { tone: 'success' });
    });

    it('saves nothing when the numbers already stand, or when nothing is typed', async () => {
      const { host, ownApi, settle: done } = await render();
      await openCorrection(host, done);
      const sheet = dialog()!;

      press(sheet, 'Save');
      await done();
      expect(textOf(query(sheet, 'app-form-summary'))).toBe(
        'Those are the numbers already logged. Change one, or cancel.',
      );

      fill(sheet, 'Weight', '');
      fill(sheet, 'Reps', '');
      await done();
      press(sheet, 'Save');
      await done();
      expect(textOf(sheet)).toContain('Type your reps or a weight.');
      fill(sheet, 'Reps', '201');
      await done();
      press(sheet, 'Save');
      await done();
      expect(textOf(sheet)).toContain('Type whole reps from 0 to 200.');
      expect(ownApi.correctSet).not.toHaveBeenCalled();
    });

    it('says so when the workout changed elsewhere, takes the set as it now stands, and keeps what was typed', async () => {
      let reads = 0;
      // Corrected on another phone meanwhile: 26 kg, at version 8.
      const elsewhere = ownDetail({
        own: {
          ...ownDetail().own!,
          version: 8,
          exercises: [
            ownExerciseView({
              sets: [
                loggedOwnSetView({ actualLoad: 26, actualRpe: 8, isCorrected: true }),
                ownSetView({ performanceId: 'own-set-2', position: 2 }),
              ],
            }),
          ],
        },
      });
      const correctSet = vi
        .fn()
        .mockReturnValueOnce(
          throwError(() =>
            refused('concurrency_conflict', 'Training data was changed by another request.'),
          ),
        )
        .mockReturnValue(of(elsewhere));
      const {
        host,
        ownApi,
        settle: done,
      } = await render({
        get: () => of(++reads === 1 ? ownDetail() : elsewhere),
        own: { correctSet },
      });
      await openCorrection(host, done);
      const sheet = dialog()!;
      fill(sheet, 'Reps', '8');
      await done();
      press(sheet, 'Save');
      await done();

      expect(textOf(query(sheet, 'app-form-summary'))).toBe(
        'This workout changed on another phone or tab. It’s up to date now, so try again.',
      );
      expect(ownApi.get).toHaveBeenCalledTimes(2);
      // The set as it now stands: its "Was" line and the weight left alone follow it; the reps typed stay.
      expect(textOf(query(sheet, '[data-was]'))).toBe('Was 26 kg × 10.');
      expect(field(sheet, 'Weight').value).toBe('26');
      expect(field(sheet, 'Reps').value).toBe('8');
      press(sheet, 'Save');
      await done();
      expect(correctSet).toHaveBeenLastCalledWith('own-1', 'own-set-1', {
        repetitions: 8,
        load: 26,
        loadUnit: 'Kilogram',
        rpe: 8,
        rir: null,
        version: 8,
      });
    });

    it('keeps the page and asks for nothing more when the signal is lost, and a later save draws the set', async () => {
      const correctSet = vi
        .fn()
        .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })))
        .mockImplementation((_id: string, _set: string, request: { load: number | null }) =>
          of(
            ownDetail({
              own: {
                ...ownDetail().own!,
                version: 8,
                exercises: [
                  ownExerciseView({
                    sets: [
                      loggedOwnSetView({
                        actualLoad: request.load,
                        actualRpe: 8,
                        isCorrected: true,
                      }),
                      ownSetView({ performanceId: 'own-set-2', position: 2 }),
                    ],
                  }),
                ],
              },
            }),
          ),
        );
      const { host, ownApi, settle: done } = await render({ own: { correctSet } });
      await openCorrection(host, done);
      const sheet = dialog()!;
      fill(sheet, 'Weight', '25');
      await done();
      press(sheet, 'Save');
      await done();

      expect(textOf(query(sheet, 'app-form-summary'))).not.toBe('');
      // No refusal came, so the page is not read again and stays as it is.
      expect(ownApi.get).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.load-failed')).toBeNull();
      press(sheet, 'Save');
      await done();
      expect(dialog()).toBeNull();
      expect(setsSeen(host)[0]).toBe('1 · 25 kg × 10 · RPE 8 PR Corrected');
    });

    it('sends the unit chosen, starts a set logged with reps alone in the account’s unit, and clears the unit with the weight', async () => {
      const repsOnly = ownDetail({
        own: {
          ...ownDetail().own!,
          exercises: [
            ownExerciseView({
              sets: [loggedOwnSetView({ actualLoad: null, actualLoadUnit: null, actualRpe: 8 })],
            }),
          ],
        },
      });
      const {
        host,
        ownApi,
        settle: done,
      } = await render({
        get: () => of(repsOnly),
        accountUnit: 'Pound',
      });
      await openCorrection(host, done);
      const sheet = dialog()!;
      expect(textOf(query(sheet, '[data-was]'))).toBe('Was 10 reps.');
      expect(query<HTMLInputElement>(sheet, 'input[type="radio"][value="Pound"]').checked).toBe(
        true,
      );
      fill(sheet, 'Weight', '45');
      await done();
      press(sheet, 'Save');
      await done();
      expect(ownApi.correctSet).toHaveBeenLastCalledWith(
        'own-1',
        'own-set-1',
        expect.objectContaining({ repetitions: 10, load: 45, loadUnit: 'Pound' }),
      );
    });

    it('takes a unit changed alone as a change, and sends no unit without a weight', async () => {
      const { host, ownApi, settle: done } = await render();
      await openCorrection(host, done);
      const sheet = dialog()!;
      query<HTMLInputElement>(sheet, 'input[type="radio"][value="Pound"]').click();
      await done();
      press(sheet, 'Save');
      await done();
      expect(ownApi.correctSet).toHaveBeenLastCalledWith(
        'own-1',
        'own-set-1',
        expect.objectContaining({ repetitions: 10, load: 24, loadUnit: 'Pound' }),
      );

      await openCorrection(host, done);
      const again = dialog()!;
      fill(again, 'Weight', '');
      await done();
      press(again, 'Save');
      await done();
      expect(ownApi.correctSet).toHaveBeenLastCalledWith(
        'own-1',
        'own-set-1',
        expect.objectContaining({ repetitions: 10, load: null, loadUnit: null }),
      );
    });

    it('asks before closing with numbers typed, and the page’s way out asks too', async () => {
      const { harness, host, ownApi, settle: done } = await render();
      await openCorrection(host, done);
      const sheet = dialog()!;
      fill(sheet, 'Weight', '80');
      await done();
      press(sheet, 'Cancel');
      await done();
      const question = dialog()!;
      expect(textOf(query(question, 'h2'))).toBe('Discard what you typed?');
      press(question, 'Keep editing');
      await done();
      expect(field(dialog()!, 'Weight').value).toBe('80');

      const page = harness.routeDebugElement!.componentInstance as PastWorkoutPage;
      const leaving = page.canLeave();
      await done();
      press(dialog()!, 'Discard');
      expect(await leaving).toBe(true);
      await done();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(ownApi.correctSet).not.toHaveBeenCalled();
      // With nothing typed the way out asks nothing.
      expect(await page.canLeave()).toBe(true);
    });

    describe('a hold and a walk (the trainee fix plan’s CX36b1, TRN-055)', () => {
      /** A finished workout of one's own: Plank held 45 s with 10 kg at RPE 8, then a 25-minute incline walk. */
      const timedDetail = () =>
        ownDetail({
          own: ownWorkoutView({
            status: 'Completed',
            completedAtUtc: '2026-11-13T07:15:00Z',
            version: 7,
            exercises: [
              ownExerciseView({
                exerciseName: 'Plank',
                loggedAs: 'Seconds',
                sets: [
                  loggedOwnSetView({
                    actualRepetitions: null,
                    actualLoad: 10,
                    actualRpe: 8,
                    actualDurationSeconds: 45,
                  }),
                ],
              }),
              ownExerciseView({
                performanceId: 'own-exercise-2',
                exerciseName: 'Incline walk',
                position: 2,
                loggedAs: 'Minutes',
                sets: [
                  loggedOwnSetView({
                    performanceId: 'own-set-2',
                    actualRepetitions: null,
                    actualLoad: null,
                    actualLoadUnit: null,
                    actualDurationSeconds: 1500,
                  }),
                ],
              }),
            ],
            notes: [],
          }),
          summary: { ...ownDetail().summary!, personalRecords: [] },
        });
      async function correct(host: HTMLElement, exercise: string, done: () => Promise<void>) {
        const more = query<HTMLButtonElement>(
          host,
          `.set button[aria-label="More for set 1 of ${exercise}"]`,
        );
        more.click();
        await done();
        menuChoices(more)[0].click();
        await done();
        return dialog()!;
      }

      it('lists them in the player’s words', async () => {
        const { host } = await render({ get: () => of(timedDetail()) });
        expect(setsSeen(host)).toEqual(['1 · 45 s · 10 kg · RPE 8', '1 · 25 min']);
      });

      it('corrects a hold: its seconds, weight and how hard, the five values sent, no seconds said and not sent', async () => {
        const { host, ownApi, settle: done } = await render({ get: () => of(timedDetail()) });
        const sheet = await correct(host, 'Plank', done);

        expect(textOf(query(sheet, '[data-was]'))).toBe('Was 45 s · 10 kg.');
        expect(field(sheet, 'Seconds').value).toBe('45');
        expect(field(sheet, 'Weight').value).toBe('10');
        expect(field(sheet, 'How hard (optional)').value).toBe('8');
        expect(sheet.querySelector('input[name="reps"]')).toBeNull();

        fill(sheet, 'Seconds', '');
        await done();
        press(sheet, 'Save');
        await done();
        expect(textOf(sheet)).toContain('Type the seconds first.');
        fill(sheet, 'Seconds', '3601');
        await done();
        press(sheet, 'Save');
        await done();
        expect(textOf(sheet)).toContain('Type whole seconds from 1 to 3,600.');
        fill(sheet, 'How hard (optional)', '11');
        await done();
        press(sheet, 'Save');
        await done();
        expect(textOf(sheet)).toContain('How hard is a number from 5 to 10 in half steps');
        expect(ownApi.correctSet).not.toHaveBeenCalled();

        fill(sheet, 'Seconds', '60');
        fill(sheet, 'Weight', '12.5');
        fill(sheet, 'How hard (optional)', '8.5');
        await done();
        press(sheet, 'Save');
        await done();
        expect(ownApi.correctSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-1', {
          repetitions: null,
          load: 12.5,
          loadUnit: 'Kilogram',
          rpe: 8.5,
          rir: null,
          version: 7,
          durationSeconds: 60,
        });
      });

      it('corrects a walk: its minutes alone, within 1 to 600', async () => {
        const { host, ownApi, settle: done } = await render({ get: () => of(timedDetail()) });
        const sheet = await correct(host, 'Incline walk', done);

        expect(textOf(query(sheet, '[data-was]'))).toBe('Was 25 min.');
        expect(field(sheet, 'Minutes').value).toBe('25');
        expect(sheet.querySelector('input[name="load"]')).toBeNull();
        expect(sheet.querySelector('input[name="rpe"]')).toBeNull();

        press(sheet, 'Save');
        await done();
        expect(textOf(query(sheet, 'app-form-summary'))).toBe(
          'Those are the numbers already logged. Change one, or cancel.',
        );
        fill(sheet, 'Minutes', '601');
        await done();
        press(sheet, 'Save');
        await done();
        expect(textOf(sheet)).toContain('Type whole minutes from 1 to 600.');
        fill(sheet, 'Minutes', '');
        await done();
        press(sheet, 'Save');
        await done();
        expect(textOf(sheet)).toContain('Type the minutes first.');
        expect(ownApi.correctSet).not.toHaveBeenCalled();

        fill(sheet, 'Minutes', '30');
        await done();
        press(sheet, 'Save');
        await done();
        expect(ownApi.correctSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-2', {
          repetitions: null,
          load: null,
          loadUnit: null,
          rpe: null,
          rir: null,
          version: 7,
          durationSeconds: 1800,
        });
      });
    });
  });

  describe('saving it as a routine (the trainee fix plan’s T10b, D9)', () => {
    const routinesOn = (list = routinesView([])) => ({ routines: vi.fn(() => of(list)) });

    it('offers Save as a routine, outlined, under Start from this workout, while the house keeps routines', async () => {
      const { host } = await render({ own: routinesOn() });

      const offer = query(host, '.offer');
      const buttons = Array.from(offer.querySelectorAll('button')).map((item) => textOf(item));
      expect(buttons).toEqual(['Start from this workout', 'Save as a routine']);
      const save = button(host, 'Save as a routine');
      expect(save.classList).toContain('tb-button--outlined');
      expect(save.classList).toContain('tb-button--touch');
      // What Free keeps, before the limit (CX21b2, L271): a quiet line under the button.
      const count = query(offer, '[data-routine-count]');
      expect(textOf(count)).toBe('Routines saved: 0 of 3');
      expect(save.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('says nothing before the limit under a paid plan', async () => {
      const { host, housePlans } = await render({
        own: routinesOn(routinesView([routineView()], { limit: 50, isFreeLimit: false })),
      });
      expect(button(host, 'Save as a routine')).toBeTruthy();
      expect(host.querySelector('[data-routine-count]')).toBeNull();
      expect(housePlans.plans).not.toHaveBeenCalled();
    });

    it('offers nothing to save while routines are switched off, nor on a program’s workout', async () => {
      const off = await render({
        own: { routines: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 }))) },
      });
      expect(off.host.querySelector('[data-save-routine]')).toBeNull();
      expect(off.host.querySelector('[data-start-from]')).not.toBeNull();
      TestBed.resetTestingModule();

      const routines = vi.fn(() => of(routinesView([])));
      const program = await render({
        url: '/training/workouts/execution-1',
        get: () => of(programDetail()),
        own: { routines },
      });
      expect(program.host.querySelector('[data-save-routine]')).toBeNull();
      expect(routines).not.toHaveBeenCalled();
    });

    it('saves it under the name typed, and says where it starts', async () => {
      const saveRoutine = vi.fn(() => of(routineView({ name: 'Push day' })));
      const {
        host,
        refresh,
        settle: done,
      } = await render({
        own: { ...routinesOn(), saveRoutine },
      });
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');

      press(host, 'Save as a routine');
      await done();
      const sheet = dialog()!;
      expect(textOf(query(sheet, 'h2'))).toBe('Save as a routine');
      // A workout still named only "Workout" gives the box nothing to start from.
      expect(field(sheet, 'Name').value).toBe('');
      expect(field(sheet, 'Name').getAttribute('maxlength')).toBe('60');
      expect(field(sheet, 'Name').getAttribute('dir')).toBe('auto');
      refresh.mockClear();
      fill(sheet, 'Name', 'Push day');
      await done();
      press(sheet, 'Save routine');
      await done();

      expect(saveRoutine).toHaveBeenCalledExactlyOnceWith('Push day', 'own-1');
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(dialog()).toBeNull();
      expect(toast).toHaveBeenCalledWith('Routine saved. Start it from Today or Training.', {
        tone: 'success',
      });
      // The list moved on with the save, and the count with it.
      expect(textOf(query(host, '[data-routine-count]'))).toBe('Routines saved: 1 of 3');
    });

    it('says the limit with its price once a save takes the last place, reading the plans only then', async () => {
      const saveRoutine = vi.fn(() => of(routineView({ routineId: 'routine-3', name: 'Legs' })));
      const {
        host,
        housePlans,
        settle: done,
      } = await render({
        own: {
          ...routinesOn(routinesView([routineView(), routineView({ routineId: 'routine-2' })])),
          saveRoutine,
        },
      });
      expect(textOf(query(host, '[data-routine-count]'))).toBe('Routines saved: 2 of 3');
      expect(housePlans.plans).not.toHaveBeenCalled();

      press(host, 'Save as a routine');
      await done();
      fill(dialog()!, 'Name', 'Legs');
      await done();
      press(dialog()!, 'Save routine');
      await done();
      // The plans are read as the limit is drawn; the price lands a turn later.
      await done();

      expect(host.querySelector('[data-save-routine]')).toBeNull();
      expect(host.querySelector('[data-routine-count]')).toBeNull();
      expect(textOf(query(host, '[data-routine-limit]'))).toBe(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      expect(textOf(query(host, '[data-price-line]'))).toBe(
        'With Pro · USD 10 for 5 weeks · paying opens soon',
      );
    });

    it('starts the box from the workout’s own name', async () => {
      const { host, settle: done } = await render({
        get: () => of(ownDetail({ own: { ...ownDetail().own!, name: 'Upper' } })),
        own: routinesOn(),
      });

      press(host, 'Save as a routine');
      await done();
      expect(field(dialog()!, 'Name').value).toBe('Upper');
    });

    it('says Free’s limit in the button’s place once the trainee keeps as many as they may, with what Pro keeps and costs', async () => {
      const { host, settle: done } = await render({
        own: routinesOn(routinesView([routineView(), routineView(), routineView()])),
      });
      // The plans are read as the limit is drawn; the price lands a turn later.
      await done();

      expect(host.querySelector('[data-save-routine]')).toBeNull();
      expect(textOf(query(host, '[data-routine-limit]'))).toBe(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
      expect(textOf(query(host, '[data-price-line]'))).toBe(
        'With Pro · USD 10 for 5 weeks · paying opens soon',
      );
      expect(host.querySelector('[data-get-pro]')).toBeNull();
    });

    it('offers Get Pro to Membership at the limit while asks are open (L270, L272)', async () => {
      const { host, settle: done } = await render({
        own: routinesOn(routinesView([routineView(), routineView(), routineView()])),
        housePlans: () => of(toHousePlans(housePlansView())),
      });
      await done();
      expect(textOf(query(host, '[data-price-line]'))).toBe('With Pro · USD 47.50 for 4 weeks');
      const link = query(host, 'a[data-get-pro]');
      expect(textOf(link)).toBe('Get Pro');
      expect(link.getAttribute('href')).toBe('/plan');
      expect(link.getAttribute('aria-label')).toBe('Get Pro, to keep 50 routines');
    });

    it('keeps the sheet open with the server’s limit when it was reached on another phone, and reads the routines again', async () => {
      const routines = vi.fn(() => of(routinesView([])));
      // The server's sentence ends with what Pro keeps (CX21a); the sheet shows it as sent.
      const saveRoutine = vi.fn(() =>
        throwError(() =>
          refused(
            'routine_limit',
            'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
          ),
        ),
      );
      const { host, settle: done } = await render({ own: { routines, saveRoutine } });

      press(host, 'Save as a routine');
      await done();
      const sheet = dialog()!;
      fill(sheet, 'Name', 'Push day');
      await done();
      routines.mockReturnValue(of(routinesView([routineView(), routineView(), routineView()])));
      press(sheet, 'Save routine');
      await done();

      expect(dialog()).toBe(sheet);
      expect(textOf(query(sheet, 'app-form-summary'))).toBe(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
      expect(routines).toHaveBeenCalledTimes(2);
      expect(textOf(query(host, '[data-routine-limit]'))).toBe(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
    });
  });

  describe('a program’s workout', () => {
    it('reads with its targets and nothing to change, dated by the day done and its planned day', async () => {
      const { host } = await render({
        url: '/training/workouts/execution-1',
        get: () => of(programDetail()),
        api: { getSelfProfile: vi.fn(() => of(finishedProfile())) },
      });

      expect(textOf(query(host, '.kicker'))).toBe('Strength Foundations');
      expect(textOf(query(host, 'h1'))).toBe('Lower A');
      expect(textOf(query(host, '.when'))).toBe('Thu 12 Nov · planned for Wed 11 Nov · 40 min');
      expect(setsSeen(host)).toEqual(['1 · 62.5 kg × 7']);
      // The client's player never shows a last time + step set's step (decision 21).
      expect(textOf(query(host, '.target'))).toBe('Target: 6–8 reps · 60 kg · RPE 8');
      expect(textOf(query(host, '.set-note'))).toBe('Knees felt good.');
      expect(firstNote(host)).toBe('Your coach Great depth.');
      // A program's workout stays as it was logged, in every coaching space (D5).
      expect(host.querySelector('app-menu')).toBeNull();
      expect(host.querySelector('[data-start-from]')).toBeNull();
    });

    it('says no target where the coach keeps a finished program back (TRN-031)', async () => {
      const kept = programSet({
        prescribedRepetitionsMinimum: null,
        prescribedRepetitionsMaximum: null,
        prescribedLoad: null,
        prescribedLoadUnit: null,
        loadStrategy: null,
        loadStep: null,
        prescribedTargetRpe: null,
      });
      const { host } = await render({
        url: '/training/workouts/execution-1',
        get: () => of(programDetail([kept])),
      });
      expect(setsSeen(host)).toEqual(['1 · 62.5 kg × 7']);
      expect(host.querySelector('.target')).toBeNull();
    });

    it('keeps a session’s name, even one named "Workout" (trainee fix plan CX03b2)', async () => {
      const detail = programDetail();
      const { host } = await render({
        url: '/training/workouts/execution-1',
        get: () => of({ ...detail, program: { ...detail.program!, name: 'Workout' } }),
      });

      expect(textOf(query(host, 'h1'))).toBe('Workout');
    });

    it('names TB Gym as a trainee’s note author', async () => {
      const { host } = await render({
        url: '/training/workouts/execution-1',
        get: () => of(programDetail()),
      });
      expect(firstNote(host)).toBe('TB Gym Great depth.');
    });
  });

  describe('the lines it started (the trainee fix plan’s CX42b)', () => {
    type Line = NonNullable<ClientWorkoutDetailResult['summary']>['startingLines'][number];
    const line = (overrides: Partial<Line> = {}): Line => ({
      exerciseId: 'exercise-1',
      exerciseName: 'Goblet squat',
      unit: 'Kilogram',
      setCount: 3,
      repetitions: 8,
      load: 60,
      ...overrides,
    });
    const withLines = (detail: ClientWorkoutDetailResult, lines: Line[]) => ({
      ...detail,
      summary: { ...detail.summary!, startingLines: lines },
    });
    const section = (host: HTMLElement) => query(host, '[data-starting-lines]');
    const rows = (host: HTMLElement) =>
      Array.from(section(host).querySelectorAll('li')).map((row) => parts(row));

    it('says them after the exercises and before the notes, counted in TB Gym’s own space', async () => {
      const { host } = await render({
        get: () =>
          of(
            withLines(ownDetail(), [
              line(),
              line({
                unit: 'Pound',
                setCount: 1,
                repetitions: 5,
                load: '135' as unknown as number,
              }),
              line({
                exerciseId: 'exercise-2',
                exerciseName: 'Push-up',
                unit: null,
                setCount: 2,
                repetitions: 12,
                load: null,
              }),
              line({
                exerciseId: 'exercise-3',
                exerciseName: 'Plank',
                unit: null,
                setCount: 1,
                repetitions: 1,
                load: null,
              }),
            ]),
          ),
      });

      // Goblet squat in kg and in lb is one move.
      expect(textOf(query(section(host), 'h2'))).toBe('Your starting line: 3 moves, 7 sets.');
      expect(section(host).getAttribute('aria-labelledby')).toBe(query(section(host), 'h2').id);
      expect(rows(host)).toEqual([
        'Goblet squat 3 sets · best 60 kg × 8',
        'Goblet squat 1 set · 135 lb × 5',
        'Push-up 2 sets · best 12 reps',
        'Plank 1 set · 1 rep',
      ]);
      expect(query(section(host), '.start-exercise').getAttribute('dir')).toBe('auto');
      // After the last exercise's card, before the workout's notes; never marked, and no "Next time".
      expect(section(host).previousElementSibling?.matches('app-card')).toBe(true);
      expect(section(host).nextElementSibling?.matches('.notes')).toBe(true);
      expect(section(host).querySelector('.pr-badge')).toBeNull();
      expect(textOf(host)).not.toContain('Next time');
    });

    it('heads them plainly for a coach’s client, on a program’s workout', async () => {
      const { host } = await render({
        url: '/training/workouts/execution-1',
        get: () =>
          of(withLines(programDetail(), [line({ exerciseName: 'Back squat', setCount: 1 })])),
        api: { getSelfProfile: vi.fn(() => of(finishedProfile())) },
      });

      expect(textOf(query(section(host), 'h2'))).toBe('Your starting line');
      expect(rows(host)).toEqual(['Back squat 1 set · 60 kg × 8']);
    });

    it('says nothing of them when the workout started none, or the read names none', async () => {
      const { host } = await render();
      expect(host.querySelector('[data-starting-lines]')).toBeNull();
      expect(host.querySelector('.notes')).not.toBeNull();
      TestBed.resetTestingModule();

      const older = await render({ get: () => of({ ...ownDetail(), summary: null }) });
      expect(older.host.querySelector('[data-starting-lines]')).toBeNull();
    });
  });

  describe('its states', () => {
    it('shows a skeleton under the back link while it loads', async () => {
      const pending = new Subject<ClientWorkoutDetailResult>();
      const { host } = await render({ get: () => pending });
      expect(host.querySelector('a.back')).not.toBeNull();
      expect(host.querySelector('app-skeleton')).not.toBeNull();
      expect(host.querySelector('h1')).toBeNull();
    });

    it('says it couldn’t be loaded, with Try again', async () => {
      let calls = 0;
      const { host, settle: done } = await render({
        get: () =>
          ++calls === 1
            ? throwError(() => new HttpErrorResponse({ status: 500 }))
            : of(ownDetail()),
      });
      expect(textOf(query(host, '.load-failed [role="alert"]'))).toBe(
        'This workout couldn’t be loaded.',
      );
      press(host, 'Try again');
      await done();
      expect(textOf(query(host, 'h1'))).toBe('Your workout');
    });

    it('says a workout not there isn’t in the history, with the way back to Training', async () => {
      const { host } = await render({
        get: () => throwError(() => new HttpErrorResponse({ status: 404 })),
      });
      expect(textOf(query(host, 'app-empty-state h1'))).toBe('This workout isn’t in your history');
      expect(query<HTMLAnchorElement>(host, 'app-empty-state a').getAttribute('href')).toBe(
        '/training/program',
      );
    });

    it('answers an address that cannot be a workout without a request', async () => {
      const { host, ownApi } = await render({ url: '/training/workouts/not%20an%20id' });
      expect(ownApi.get).not.toHaveBeenCalled();
      expect(textOf(query(host, 'app-empty-state h1'))).toBe('This workout isn’t in your history');
    });

    it('says why Training is closed, in a trainee’s words and in a coach’s client’s', async () => {
      const closed = (accessReason: string) => () =>
        of({ ...ownDetail(), isAllowed: false, accessReason, own: null, summary: null });
      const { host } = await render({ get: closed('Expired') });
      expect(textOf(query(host, 'app-empty-state h1'))).toBe('Training is not available');
      expect(textOf(query(host, 'app-empty-state p'))).toBe(
        'Training is closed for now. Check back soon.',
      );
      expect(textOf(host)).not.toMatch(/coach/i);

      TestBed.resetTestingModule();
      const { host: client } = await render({
        get: closed('RelationshipBlocked'),
        api: { getSelfProfile: vi.fn(() => of(finishedProfile())) },
      });
      expect(textOf(query(client, 'app-empty-state p'))).toBe('Your coach has paused your access.');
    });

    it('opens the player on a workout still running', async () => {
      const { host } = await render({
        get: () =>
          of(
            ownDetail({
              own: ownWorkoutView(),
              actions: {
                canLog: true,
                canFinish: true,
                canDiscard: true,
                canRemove: false,
                canCorrect: false,
              },
            }),
          ),
      });
      expect(textOf(query(host, '.running'))).toBe('This workout is still running. Carry on');
      expect(query<HTMLAnchorElement>(host, '.running a').getAttribute('href')).toBe(
        '/training/today?sessionId=own-1',
      );
      expect(host.querySelector('[data-start-from]')).toBeNull();
      expect(host.querySelector('app-menu')).toBeNull();
      expect(textOf(query(host, '.when'))).toBe('Fri 13 Nov');
    });

    it('reads again in another workspace', async () => {
      const { ownApi, selectedTenantId, settle: done } = await render();
      selectedTenantId.set('tenant-other');
      await done();
      expect(ownApi.get).toHaveBeenCalledTimes(2);
    });
  });
});

describe('the past workout’s route (the trainee fix plan’s T9c)', () => {
  it('opens lazily for a client, asks before a typed correction is left, under the tab bar', async () => {
    const found = trainingRoutes.find(
      (candidate) => candidate.path === 'workouts/:workoutId',
    ) as Route;
    expect(found.canActivate).toEqual([clientGuard]);
    expect(found.canDeactivate).toEqual([confirmSheetLeave]);
    expect(found.title).toBe('Workout | TB Gym');
    expect(found.data).toEqual(REDESIGNED);
    expect(await found.loadComponent!()).toBe(PastWorkoutPage);
    // Before the redirect that sends an unknown Training address to the programs.
    const paths = trainingRoutes.map((candidate) => candidate.path);
    expect(paths.indexOf('workouts/:workoutId')).toBeLessThan(paths.indexOf(''));
  });
});
