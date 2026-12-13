import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Component, signal, type Provider } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { TenantMembership } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { AuthStore } from '../../core/auth/auth.store';
import { KEPT_SETS } from '../../core/auth/kept-on-this-phone';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  ClientWorkoutDetailResult,
  ClientWorkoutView,
  WorkoutFinishSummaryView,
  WorkoutExecutionView,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import { confirmBeforeLeaving } from '../../core/forms/leave-guard';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  button,
  click,
  field,
  fill,
  fold,
  press,
  query,
  settle,
  toggleFold,
} from '../../../testing/dom';
import { fakeFasting } from '../../../testing/fasting';
import { fakeHealthCheck } from '../../../testing/health-check';
import { finishedProfile } from '../../../testing/intake-fixtures';
import { personalRecord, programSummary } from '../../../testing/share-card-fixtures';
import { fakeShareCardMaker } from '../../../testing/share-card-maker-fake';
import { ShareCardMaker } from '../share-cards/share-card-maker';
import { standingReason, weightNote } from '../../../testing/lift-weight-fixtures';
import { OwnWorkoutApi } from './own-workout-api';
import { PLAYER_WAIT_MS, SAVING_SHOWN_AFTER_MS } from './player-limit';
import { RestClock } from './rest-clock';
import { TodayTraining } from './today-training';
import { WorkoutMemory } from './workout-memory';
import { trainingRoutes } from './training.routes';

function set(overrides: Partial<ClientSetView> = {}): ClientSetView {
  return {
    prescriptionId: 'prescription-1',
    performanceId: 'performance-1',
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 6,
    prescribedRepetitionsMaximum: 8,
    prescribedLoad: 60,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'Direct',
    loadStep: null,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: 120,
    tempo: null,
    coachNotes: null,
    actualRepetitions: null,
    actualLoad: null,
    actualLoadUnit: null,
    actualRpe: null,
    actualRir: null,
    isCompleted: false,
    clientNote: null,
    ...overrides,
  };
}

function exercise(overrides: Partial<ClientExerciseView> = {}): ClientExerciseView {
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
    sets: [set()],
    ...overrides,
  };
}

function workout(overrides: Partial<ClientWorkoutView> = {}): ClientWorkoutView {
  return {
    sessionId: 'session-1',
    mesocycleId: 'mesocycle-1',
    workoutExecutionId: 'execution-1',
    name: 'Lower A',
    coachNotes: null,
    status: 'InProgress',
    exercises: [exercise()],
    notes: [],
    executionVersion: 3,
    ...overrides,
  };
}

function day(overrides: Partial<ClientTrainingDayResult> = {}): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-08-25',
    workouts: [workout()],
    ...overrides,
  };
}

function saved(overrides: Partial<WorkoutSetSaveView> = {}): WorkoutSetSaveView {
  return {
    workoutExecutionId: 'execution-1',
    executionVersion: 4,
    setPerformanceId: 'performance-1',
    actualRepetitions: 8,
    actualLoad: 62.5,
    actualLoadUnit: 'Kilogram',
    actualRpe: 8.5,
    actualRir: null,
    isCompleted: true,
    clientNote: 'Felt heavy.',
    ...overrides,
  };
}

/** A coach's own space, the one every test here opens unless it says otherwise. */
const COACHS_SPACE: TenantMembership = {
  tenantId: 'tenant-1',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
/** TB Gym's own space, whose player reads a set in plain words (trainee fix plan CX03b2). */
const HOUSE: TenantMembership = {
  tenantId: 'tenant-1',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};

/**
 * The account's kg or lb as `AccountWeightUnit` reads it (T4b): the unit once the person chose it, else
 * none. `adopt` stands for saving a first pick as the account's, which that service decides on its own.
 */
function accountUnit(chosen: 'Kilogram' | 'Pound' | null = null) {
  return { chosen: signal(chosen), adopt: vi.fn() };
}

async function render(
  api: Partial<ApiClient> = {},
  today: ClientTrainingDayResult = day(),
  tenant = signal<string | null>('tenant-1'),
  units = accountUnit(),
  membership: TenantMembership = COACHS_SPACE,
  /** Providers a test adds, such as a workout's own read by its address (CX05a). */
  extra: Provider[] = [],
) {
  await TestBed.configureTestingModule({
    imports: [TodayTraining],
    providers: [
      provideRouter([]),
      {
        provide: ApiClient,
        useValue: {
          getMyTrainingToday: vi.fn(() => of(today)),
          getMyUpcomingTraining: vi.fn(() =>
            of({
              isAllowed: true,
              accessReason: 'Granted',
              localDate: today.localDate,
              hasAssignedProgram: true,
              hasVisibleSessions: true,
              searchThrough: '2026-11-23',
              nextSession: null,
              unfinishedWorkouts: [],
              nextSkip: null,
              todayCoverage: null,
            }),
          ),
          recordMyTrainingSet: vi.fn(() => of(saved())),
          startMyWorkout: vi.fn(() => of(undefined)),
          completeMyWorkout: vi.fn(() =>
            of({
              id: 'execution-1',
              status: 'Completed',
              version: 5,
              startedAtUtc: '2026-08-25T10:00:00Z',
              completedAtUtc: '2026-08-25T11:00:00Z',
            }),
          ),
          addWorkoutNote: vi.fn(() => of(undefined)),
          substituteMyTrainingExercise: vi.fn(() => of(undefined)),
          // A coach's client unless a test says otherwise: the player asks who reads it on arrival (T3b).
          getSelfProfile: vi.fn(() => of(finishedProfile())),
          ...api,
        },
      },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: { selectedTenantId: tenant, selectedMembership: signal(membership) },
      },
      { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
      { provide: AccountWeightUnit, useValue: units },
      ...extra,
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(TodayTraining);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api: TestBed.inject(ApiClient),
    tenant,
    units,
  };
}

/** The open menu's list, which the kit draws in an overlay of its own, outside the player. */
const menuList = () => query<HTMLElement>(document, '.tb-menu-pane');

describe('TodayTraining interactions', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /**
   * Logging a set is the client's primary action in the whole training feature, and every input on
   * the row is a one-way `[ngModel]` writing back through `(ngModelChange)`. A control that fails
   * to write its draft would send the previous value, or null, while the screen showed what the
   * client typed.
   */
  it('records the set the client actually entered', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Actual load', '62.5');
    // The coach prescribed kilograms, so the workout's choice starts there.
    expect(field(host, 'kg').checked).toBe(true);
    fill(host, 'Actual repetitions', '8');
    await toggleFold(fixture, host, 'More options');
    fill(host, 'Actual RPE', '8.5');
    fill(host, 'Note for your coach', 'Felt heavy.');
    await settle(fixture);

    expect(button(host, 'Log set').disabled).toBe(false);
    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledWith('execution-1', 'performance-1', {
      repetitions: 8,
      load: 62.5,
      loadUnit: 'Kilogram',
      rpe: 8.5,
      rir: null,
      isCompleted: true,
      clientNote: 'Felt heavy.',
      // The workout version the row was rendered at, so a stale save conflicts.
      version: 3,
      // Every ✓ carries a key of its own, so a retry is written once (CX34b1).
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(host.textContent).toContain('Set saved.');
  });

  /**
   * The saved row takes the server's values, and the draft stops being dirty, so completing the
   * workout is no longer blocked by an edit that has in fact been persisted.
   */
  it('clears the unsaved state once the server has the set', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    expect(button(host, 'Finish workout').disabled).toBe(false);

    press(host, 'Log set');
    await settle(fixture);

    expect(button(host, 'Finish workout').disabled).toBe(false);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    // Completion carries the version the last save returned, not the one first rendered.
    expect(api.completeMyWorkout).toHaveBeenCalledWith('execution-1', { version: 4 });
  });

  it('offers the program a workout finished and its records as share cards on the summary', async () => {
    const summary = {
      durationSeconds: 3000,
      completedSetCount: 1,
      totalSetCount: 1,
      volume: [{ unit: 'Kilogram' as const, loadTimesRepetitions: 500 }],
      personalRecords: [personalRecord()],
      startingLines: [],
      finishedProgram: programSummary(),
    };
    const { fixture, host } = await render({
      completeMyWorkout: vi.fn(() =>
        of({
          id: 'execution-1',
          status: 'Completed' as const,
          version: 5,
          startedAtUtc: '2026-08-25T10:00:00Z',
          completedAtUtc: '2026-08-25T11:00:00Z',
          finishSummary: summary,
        }),
      ),
    });
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const teaser = query(host, '.finish-summary app-share-teaser');
    expect(teaser.querySelector('.kicker')?.textContent?.trim()).toBe('Program complete');
    expect(button(teaser, 'Share your progress').disabled).toBe(false);
    // The teaser sits before the way back, which stays the summary's one main action.
    expect(
      teaser.compareDocumentPosition(query(host, '.finish-home')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('offers no share card after a workout that set no record and finished no program', async () => {
    const { fixture, host } = await render({
      completeMyWorkout: vi.fn(() =>
        of({
          id: 'execution-1',
          status: 'Completed' as const,
          version: 5,
          startedAtUtc: '2026-08-25T10:00:00Z',
          completedAtUtc: '2026-08-25T11:00:00Z',
          finishSummary: {
            durationSeconds: 3000,
            completedSetCount: 1,
            totalSetCount: 1,
            volume: [],
            personalRecords: [],
            startingLines: [],
          },
        }),
      ),
    });
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(query(host, '.finish-summary').textContent).toContain('Workout done.');
    expect(host.querySelector('app-share-teaser')).toBeNull();
  });

  /** An edited set that was never saved must not be silently dropped by completing the workout. */
  it('refuses to complete a workout with an unsaved set', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Actual repetitions', '8');
    await settle(fixture);

    expect(button(host, 'Finish workout').disabled).toBe(false);
    press(host, 'Finish workout');
    await settle(fixture);
    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'Set 1 of Back squat has numbers you haven’t logged. Log it with its tick, then finish.',
    );
    expect(api.completeMyWorkout).not.toHaveBeenCalled();
  });

  /**
   * A load with no unit is not a load, and the server would have to guess kg or lb: ✓ asks "kg or lb?" with
   * two plates and never refuses (TRN-016, CX01). The pick is a tap on the unit at the top.
   */
  it('asks kg or lb at a load with no unit, and logs it in the plate picked', async () => {
    const noPrescribedUnit = day({
      workouts: [
        workout({
          exercises: [
            exercise({ sets: [set({ prescribedLoad: null, prescribedLoadUnit: null })] }),
          ],
        }),
      ],
    });
    const { fixture, host, api, units } = await render({}, noPrescribedUnit);

    // Nothing says kg or lb and the account never chose a unit, so neither is chosen (TRN-016).
    expect(field(host, 'kg').checked).toBe(false);
    expect(field(host, 'lb').checked).toBe(false);
    fill(host, 'Actual load', '60');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);

    // The question, before anything is sent: two plates named by their stamps, and where to change it.
    const question = dialog()!;
    expect(textOf(query(question, 'h2'))).toBe('kg or lb?');
    expect(textOf(question)).toContain('Pick what your gym’s plates say.');
    expect(textOf(question)).toContain('Change it any time on Me.');
    expect(button(question, '20 kg')).toBeTruthy();
    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    expect(units.adopt).not.toHaveBeenCalled();

    // "45 lb" is a tap on lb: the 60 typed before it stays 60, now in pounds, the account is offered lb,
    // and the same tap goes on to log the set.
    press(question, '45 lb');
    await settle(fixture);
    expect(dialog()).toBeNull();
    expect(units.adopt).toHaveBeenCalledExactlyOnceWith('Pound');
    expect(field(host, 'lb').checked).toBe(true);
    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ load: 60, loadUnit: 'Pound', isCompleted: true }),
    );
    expect(TestBed.inject(RestClock).remaining()).toBe(120);
    expect(document.body.textContent).not.toContain('Select kg or lb before saving a load.');
  });

  /** The set falls back to the prescribed unit rather than asking again for the obvious answer. */
  it('sends the prescribed unit when the client does not change it', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Actual load', '60');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ load: 60, loadUnit: 'Kilogram' }),
    );
  });

  it('opens the Plates sheet on the set being entered, a reading that changes no set (W11)', async () => {
    const { fixture, host } = await render();
    const plates = () => document.querySelector<HTMLElement>('[role="dialog"] app-plates-sheet');

    // The coach's 60 kg: 20 a side on the 20 kg bar.
    press(host, 'Plates');
    await settle(fixture);
    expect(document.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe('Plates');
    expect(plates()?.querySelector('.weight')?.textContent?.replace(/s+/g, ' ').trim()).toBe(
      '60 kg',
    );
    expect(plates()?.querySelector('.per-side')?.textContent?.trim()).toBe('Per side: 20');
    // The sheet's stepper moves the sheet's weight; the set keeps its own.
    plates()?.querySelector<HTMLButtonElement>('button[aria-label="More weight"]')?.click();
    await settle(fixture);
    expect(plates()?.querySelector('.per-side')?.textContent?.trim()).toBe('Per side: 20, 1.25');
    expect(field(host, 'Actual load').value).toBe('60');
    document.querySelector<HTMLButtonElement>('[role="dialog"] .tb-modal__header button')?.click();
    await settle(fixture);
    expect(plates()).toBeNull();

    // A typed draft is what the sheet reads next time.
    fill(host, 'Actual load', '82.5');
    await settle(fixture);
    press(host, 'Plates');
    await settle(fixture);
    expect(plates()?.querySelector('.per-side')?.textContent?.trim()).toBe(
      'Per side: 20, 10, 1.25',
    );
    document.querySelector<HTMLButtonElement>('[role="dialog"] .tb-modal__header button')?.click();
    await settle(fixture);

    // The target weight in the set's target line is a tap on the coach's number.
    const target = query<HTMLButtonElement>(host, '.target-weight');
    expect(target.textContent?.replace(/s+/g, ' ').trim()).toBe('60 kg');
    target.click();
    await settle(fixture);
    expect(plates()?.querySelector('.weight')?.textContent?.replace(/s+/g, ' ').trim()).toBe(
      '60 kg',
    );
    expect(field(host, 'Actual load').value).toBe('82.5');
  });

  it('starts a workout that has not been started', async () => {
    const notStarted = day({
      workouts: [workout({ workoutExecutionId: null, status: null, executionVersion: null })],
    });
    const { fixture, host, api } = await render({}, notStarted);

    // Nothing is loggable until the workout exists on the server.
    expect(field(host, 'Actual load').disabled).toBe(true);
    press(host, 'Start workout');
    await settle(fixture);

    expect(api.startMyWorkout).toHaveBeenCalledWith('session-1');
  });

  describe('the health self-check before a program’s session starts (CX15)', () => {
    const STOP =
      'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.';
    const trainee = () => of(finishedProfile({ selfDirected: true }));
    const notStarted = () =>
      day({
        workouts: [workout({ workoutExecutionId: null, status: null, executionVersion: null })],
      });
    /** The day before the start, and the workout running once it was sent. */
    function startedOnce() {
      let started = false;
      return {
        getMyTrainingToday: vi.fn(() => of(started ? day() : notStarted())),
        startMyWorkout: vi.fn(() => {
          started = true;
          // The player reads the day again after a start; the start's own answer is not read.
          return of({} as WorkoutExecutionView);
        }),
      };
    }
    const sheet = () => document.querySelector<HTMLElement>('[role="dialog"]');
    const stopLine = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-stop-line]');

    afterEach(() => {
      sessionStorage.clear();
      localStorage.clear();
    });

    it('asks a trainee dark over the player before the start; three No start it, and the session shows the stop line', async () => {
      const reads = startedOnce();
      const { fixture, host, api } = await render(
        { ...reads, getSelfProfile: vi.fn(trainee) },
        notStarted(),
        undefined,
        undefined,
        HOUSE,
      );

      press(host, 'Start workout');
      await settle(fixture);
      await settle(fixture);
      expect(sheet()!.querySelector('.tb-modal__title')!.textContent!.trim()).toBe(
        'Before you start',
      );
      expect(sheet()!.closest('.cdk-overlay-pane')!.getAttribute('data-mode')).toBe('dark');
      expect(api.startMyWorkout).not.toHaveBeenCalled();
      sheet()!
        .querySelectorAll('fieldset')
        .forEach((group) => group.querySelector<HTMLInputElement>('input[value="no"]')!.click());
      await settle(fixture);
      press(sheet()!, 'Continue');
      await settle(fixture);
      await settle(fixture);

      expect(api.startMyWorkout).toHaveBeenCalledExactlyOnceWith('session-1');
      const line = stopLine(host)!;
      expect(line.textContent!.trim()).toBe(STOP);
      expect(line.getAttribute('role')).toBe('note');
      expect(line.hasAttribute('aria-live')).toBe(false);
      // In the flow above the exercise shown, inside the player's body.
      expect(line.parentElement!.classList).toContain('player-body');
      expect(
        line.compareDocumentPosition(host.querySelector('section.workout-exercise')!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('starts nothing when the sheet is closed, and Start workout works again', async () => {
      const reads = startedOnce();
      const { fixture, host, api } = await render(
        { ...reads, getSelfProfile: vi.fn(trainee) },
        notStarted(),
        undefined,
        undefined,
        HOUSE,
      );

      press(host, 'Start workout');
      await settle(fixture);
      await settle(fixture);
      sheet()!.querySelector<HTMLButtonElement>('.tb-modal__header button')!.click();
      await settle(fixture);
      await settle(fixture);

      expect(sheet()).toBeNull();
      expect(api.startMyWorkout).not.toHaveBeenCalled();
      expect(stopLine(host)).toBeNull();
      expect(button(host, 'Start workout').disabled).toBe(false);
    });

    it('never asks a coach’s client, whose session shows no stop line', async () => {
      const reads = startedOnce();
      const { fixture, host, api } = await render(reads, notStarted());

      press(host, 'Start workout');
      await settle(fixture);
      await settle(fixture);

      expect(sheet()).toBeNull();
      expect(api.startMyWorkout).toHaveBeenCalledExactlyOnceWith('session-1');
      expect(stopLine(host)).toBeNull();
    });

    it('shows the stop line on the workout that took it, again when shown again, and on no other', async () => {
      const health = fakeHealthCheck();
      health.fake.owe('execution-1');
      const first = await render(
        { getSelfProfile: vi.fn(trainee) },
        day(),
        undefined,
        undefined,
        HOUSE,
        [health.provider],
      );
      expect(stopLine(first.host)!.textContent!.trim()).toBe(STOP);
      expect(health.fake.shown).toHaveBeenCalledWith('execution-1');

      // The player shown again while the app stays open.
      first.fixture.destroy();
      const again = TestBed.createComponent(TodayTraining);
      await settle(again);
      expect(stopLine(again.nativeElement as HTMLElement)).not.toBeNull();
      again.destroy();
      TestBed.resetTestingModule();

      // Another workout running: no line.
      const other = fakeHealthCheck();
      other.fake.owe('execution-1');
      const next = await render(
        { getSelfProfile: vi.fn(trainee) },
        day({ workouts: [workout({ workoutExecutionId: 'execution-2' })] }),
        undefined,
        undefined,
        HOUSE,
        [other.provider],
      );
      expect(stopLine(next.host)).toBeNull();
      TestBed.resetTestingModule();

      // Finished: no line.
      const done = fakeHealthCheck();
      done.fake.owe('execution-1');
      const finished = await render(
        { getSelfProfile: vi.fn(trainee) },
        day({ workouts: [workout({ status: 'Completed' })] }),
        undefined,
        undefined,
        HOUSE,
        [done.provider],
      );
      expect(stopLine(finished.host)).toBeNull();
      TestBed.resetTestingModule();

      // A reload: a fresh app owes no line.
      const reloaded = await render(
        { getSelfProfile: vi.fn(trainee) },
        day(),
        undefined,
        undefined,
        HOUSE,
      );
      expect(stopLine(reloaded.host)).toBeNull();
    });

    it('says “Stop training at once” under the stop line while “I’m fasting” is on (CX38a item 4)', async () => {
      const health = fakeHealthCheck();
      health.fake.owe('execution-1');
      const fasting = fakeFasting();
      const { host } = await render(
        { getSelfProfile: vi.fn(trainee) },
        day(),
        undefined,
        undefined,
        HOUSE,
        [health.provider, fasting.provider],
      );

      const line = host.querySelector<HTMLElement>('[data-fasting-line]')!;
      expect(line.textContent!.trim()).toBe(
        'Feel faint, shaky or confused? Stop training at once.',
      );
      expect(line.getAttribute('role')).toBe('note');
      expect(line.hasAttribute('aria-live')).toBe(false);
      expect(line.parentElement!.classList).toContain('player-body');
      expect(line.previousElementSibling).toBe(stopLine(host));
      expect(
        line.compareDocumentPosition(host.querySelector('section.workout-exercise')!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      TestBed.resetTestingModule();

      // Off: no line. A coach's space: none, though the switch is the person's (L97).
      const off = await render(
        { getSelfProfile: vi.fn(trainee) },
        day(),
        undefined,
        undefined,
        HOUSE,
        [fakeFasting(null).provider],
      );
      expect(off.host.querySelector('[data-fasting-line]')).toBeNull();
      TestBed.resetTestingModule();

      const coached = await render({}, day(), undefined, undefined, COACHS_SPACE, [
        fakeFasting().provider,
      ]);
      expect(coached.host.querySelector('section.workout-exercise')).not.toBeNull();
      expect(coached.host.querySelector('[data-fasting-line]')).toBeNull();
    });
  });

  it('adds a workout note and clears the box', async () => {
    const { fixture, host, api } = await render();

    await toggleFold(fixture, host, 'Note for your coach');
    fill(host, 'Workout note', 'Knee felt fine today.');
    await settle(fixture);

    press(host, 'Send note');
    await settle(fixture);

    expect(api.addWorkoutNote).toHaveBeenCalledWith('execution-1', {
      exercisePerformanceId: null,
      text: 'Knee felt fine today.',
    });
    expect(field(host, 'Workout note').value).toBe('');
  });

  it('offers no note button until something has been typed', async () => {
    const { fixture, host } = await render();

    await toggleFold(fixture, host, 'Note for your coach');
    expect(button(host, 'Send note').disabled).toBe(true);
  });

  /** A swap is only offered where the coach captured alternatives and allowed the policy. */
  it('records an approved substitution chosen from the offered alternatives', async () => {
    const swappable = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              modificationPolicy: 'CoachApprovedSwap',
              alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
            }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, swappable);

    press(host, 'Swap exercise');
    await settle(fixture);
    // The prescribed lift is listed first and marked as the one in use.
    expect(
      button(menuList(), 'Back squatThe one your coach prescribed').getAttribute('aria-current'),
    ).toBe('true');
    press(menuList(), 'Hack squat');
    await settle(fixture);

    expect(api.substituteMyTrainingExercise).toHaveBeenCalledWith(
      'execution-1',
      'exercise-performance-1',
      { exerciseId: 'exercise-2', version: 3 },
    );
    expect(host.textContent).toContain('Swapped to Hack squat.');
  });

  it('offers the way back to the prescribed lift after a swap', async () => {
    const swapped = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              modificationPolicy: 'CoachApprovedSwap',
              alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
              wasSubstituted: true,
              actualExerciseId: 'exercise-2',
              actualExerciseName: 'Hack squat',
            }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, swapped);

    press(host, 'Swap exercise');
    await settle(fixture);
    expect(button(menuList(), 'Hack squat').getAttribute('aria-current')).toBe('true');
    press(menuList(), 'Back squatThe one your coach prescribed');
    await settle(fixture);

    expect(api.substituteMyTrainingExercise).toHaveBeenCalledWith(
      'execution-1',
      'exercise-performance-1',
      { exerciseId: 'exercise-1', version: 3 },
    );
  });

  /** A set logged as a lift stays that lift's set, so its record is never another lift's (CLIENT-2). */
  it('keeps the lift a set was logged as and says why the others are closed', async () => {
    const logged = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              modificationPolicy: 'CoachApprovedSwap',
              alternatives: [
                { exerciseId: 'exercise-2', name: 'Hack squat' },
                { exerciseId: 'exercise-3', name: 'Leg press' },
              ],
              wasSubstituted: true,
              actualExerciseId: 'exercise-2',
              actualExerciseName: 'Hack squat',
              sets: [
                set({
                  actualRepetitions: 8,
                  actualLoad: 100,
                  actualLoadUnit: 'Kilogram',
                  isCompleted: true,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, logged);

    press(host, 'Swap exercise');
    await settle(fixture);
    const why = 'Not this workout: a set is logged as Hack squat';
    expect(button(menuList(), `Back squat${why}`).getAttribute('aria-disabled')).toBe('true');
    expect(button(menuList(), `Leg press${why}`).getAttribute('aria-disabled')).toBe('true');
    expect(button(menuList(), 'Hack squat').getAttribute('aria-current')).toBe('true');
    press(menuList(), `Back squat${why}`);
    await settle(fixture);
    expect(api.substituteMyTrainingExercise).not.toHaveBeenCalled();
  });

  it('shows the workout as it is now when a set was logged on another device first', async () => {
    const swappable = exercise({
      modificationPolicy: 'CoachApprovedSwap',
      alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
    });
    const before = day({ workouts: [workout({ exercises: [swappable] })] });
    const after = day({
      workouts: [
        workout({
          executionVersion: 4,
          exercises: [
            {
              ...swappable,
              sets: [set({ actualRepetitions: 8, actualLoad: 60, isCompleted: true })],
            },
          ],
        }),
      ],
    });
    const getMyTrainingToday = vi.fn().mockReturnValueOnce(of(before)).mockReturnValue(of(after));
    const { fixture, host } = await render({
      getMyTrainingToday,
      substituteMyTrainingExercise: vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'substitution_after_logged_set',
                message: 'You logged a set as Back squat, so this exercise stays Back squat.',
              },
            }),
        ),
      ),
    });

    press(host, 'Swap exercise');
    await settle(fixture);
    press(menuList(), 'Hack squat');
    await settle(fixture);

    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(query(host, '[role="alert"]').textContent).toContain(
      'You logged a set as Back squat, so this exercise stays Back squat for this workout.',
    );
    // The day read again: the other choice is closed now, saying why.
    press(host, 'Swap exercise');
    await settle(fixture);
    expect(
      button(menuList(), 'Hack squatNot this workout: a set is logged as Back squat').getAttribute(
        'aria-disabled',
      ),
    ).toBe('true');
  });

  it('keeps Swap closed while a set is still being saved', async () => {
    const pending = new Subject<WorkoutSetSaveView>();
    const swappable = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              modificationPolicy: 'CoachApprovedSwap',
              alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
            }),
          ],
        }),
      ],
    });
    const { fixture, host } = await render(
      { recordMyTrainingSet: vi.fn(() => pending) },
      swappable,
    );

    press(host, 'Log set');
    await settle(fixture);
    expect(button(host, 'Swap exercise').disabled).toBe(true);

    pending.next(saved());
    pending.complete();
    await settle(fixture);
    expect(button(host, 'Swap exercise').disabled).toBe(false);
  });

  it('offers no swap control for a locked main lift', async () => {
    const { host } = await render();

    expect(host.querySelector('.swap-picker')).toBeNull();
  });

  it('renders a completed workout read-only', async () => {
    const done = day({ workouts: [workout({ status: 'Completed' })] });
    const { host } = await render({}, done);

    expect(host.querySelector('input[aria-label="Actual load"]')).toBeNull();
    expect(host.querySelector('app-status-label')?.textContent).toContain('Completed · read only');
    expect(() => button(host, 'Finish workout')).toThrow();
  });

  /** The player is always on the night colour, so the kit pieces in it read the dark tokens. */
  it('draws on the dark tokens and says an empty day with the kit’s empty state', async () => {
    const { host } = await render({}, day({ workouts: [] }));

    expect(host.getAttribute('data-mode')).toBe('dark');
    expect(host.querySelector('app-empty-state h2')?.textContent).toBe('Rest day');
    expect(host.querySelector('.empty-state, .player-empty')).toBeNull();
  });

  /** An unentitled day says why, and offers no workout to log against. */
  it('explains a closed entitlement instead of showing an empty day', async () => {
    const closed = day({ isAllowed: false, accessReason: 'Expired', workouts: [] });
    const { host } = await render({}, closed);

    expect(host.textContent).toContain('Training is not available');
    expect(host.textContent).not.toContain('Rest day');
    expect(host.querySelector('.workout')).toBeNull();
  });

  /** The empty day names what comes next as Today does, its name kept apart from the date's direction (T8). */
  it('names the next session on an empty day: "Next:", its day and its name', async () => {
    const { host } = await render(
      {
        getMyUpcomingTraining: vi.fn(() =>
          of({
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-11-15',
            timeZoneId: 'Asia/Beirut',
            hasAssignedProgram: true,
            hasVisibleSessions: true,
            searchThrough: '2026-12-13',
            nextSession: { sessionId: 'session-b', date: '2026-11-18', name: 'Day B' },
            unfinishedWorkouts: [],
            nextSkip: null,
            todayCoverage: null,
          }),
        ),
      },
      day({ localDate: '2026-11-15', workouts: [] }),
    );

    // True on a real rest day and on the day of a session done before it, which today's list leaves out (T8).
    expect(host.querySelector('app-empty-state')?.textContent).toContain(
      'Nothing left to do today.',
    );
    const next = query<HTMLElement>(host, '.next-up');
    expect(next.textContent?.replace(/\s+/g, ' ').trim()).toBe('Next: Wed 18 Nov · Day B');
    expect(next.querySelector('bdi')?.getAttribute('dir')).toBe('auto');
    expect(next.querySelector('bdi')?.textContent).toBe('Day B');
  });

  it('distinguishes a real recovery day from a closed one', async () => {
    const rest = day({ workouts: [] });
    const { host } = await render({}, rest);

    expect(host.textContent).toContain('Rest day');
    expect(host.textContent).not.toContain('Training is not available');
  });

  it('says a set TB Gym refused in its words and puts its numbers back, unticked, to log again (CX34b1)', async () => {
    const refused = new HttpErrorResponse({
      status: 400,
      error: { message: 'The set could not be recorded.' },
    });
    const record = vi.fn(() => throwError(() => refused));
    const { fixture, host } = await render({ recordMyTrainingSet: record });

    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);

    expect(record).toHaveBeenCalledTimes(1);
    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'This set wasn’t saved. Check its numbers and log it again.',
    );
    expect(host.textContent).not.toContain('The set could not be recorded.');
    expect(field(host, 'Actual repetitions').value).toBe('8');
    expect(button(host, 'Log set').disabled).toBe(false);
    expect(host.textContent).not.toContain('Set saved.');
    expect(host.querySelector('[data-waiting-line]')).toBeNull();
  });

  it('reports a failed load instead of rendering a day with no workouts', async () => {
    const { host } = await render({
      getMyTrainingToday: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 400 }))),
    });

    expect(query(host, '[role="alert"]').textContent).toContain(
      "Today's training could not be loaded.",
    );
    expect(host.textContent).not.toContain('Rest day');
  });

  it('says a lost connection in the app’s words and loads the workout again on Try again', async () => {
    const load = vi
      .fn()
      // Angular's fetch backend: status 0 with the browser's TypeError (audit UIQ-2).
      .mockReturnValueOnce(
        throwError(
          () => new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') }),
        ),
      )
      .mockReturnValue(of(day()));
    const { fixture, host } = await render({ getMyTrainingToday: load });

    expect(query(host, '[role="alert"]').textContent?.trim()).toBe(
      'The app couldn’t connect. Check your connection and try again.',
    );
    expect(host.textContent).toContain('Your workout couldn’t be loaded');
    expect(host.textContent).not.toContain('Failed to fetch');

    press(host, 'Try again');
    await settle(fixture);

    expect(load).toHaveBeenCalledTimes(2);
    expect(host.textContent).not.toContain('Your workout couldn’t be loaded');
    expect(query(host, '[role="alert"]').textContent?.trim()).toBe('');
    expect(host.querySelectorAll('.set-card').length).toBeGreaterThan(0);
  });

  it('draws a set that met no signal or a server fault as waiting, never asking for another tap (CX34b1)', async () => {
    const record = vi
      .fn()
      .mockReturnValueOnce(
        throwError(
          () => new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') }),
        ),
      )
      .mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 500, error: { title: 'boom' } })),
      );
    const { fixture, host } = await render({ recordMyTrainingSet: record }, twoSetDay(false, 3));
    const [first, second] = host.querySelectorAll<HTMLElement>('.set-card');

    fill(first, 'Actual repetitions', '8');
    await settle(fixture);
    press(first, 'Log set');
    await settle(fixture);
    expect(record).toHaveBeenCalledTimes(1);
    expect(textOf(query(first, '[data-set-waiting]'))).toBe(
      'Waiting for a signal. It’s sent by itself.',
    );
    expect(first.classList).toContain('waiting');
    expect(textOf(query(host, '[data-waiting-line]'))).toBe(
      '1 set is waiting for a signal. It’s sent by itself.',
    );
    expect(textOf(query(host, '#training-error-summary'))).toBe('');

    fill(second, 'Actual repetitions', '6');
    await settle(fixture);
    press(second, 'Log set');
    await settle(fixture);
    expect(textOf(query(host, '[data-waiting-line]'))).toBe(
      '2 sets are waiting for a signal. They’re sent by themselves.',
    );
    expect(host.querySelectorAll('[data-set-waiting]')).toHaveLength(2);
    expect(host.textContent).not.toContain('Tap the tick');
    expect(host.textContent).not.toContain('boom');
    expect(host.textContent).not.toContain('Failed to fetch');
  });

  it('keeps the other set’s typed numbers while one waits, and Finish waits for both (CX34b1)', async () => {
    const record = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 })));
    const { fixture, host, api } = await render(
      { recordMyTrainingSet: record },
      twoSetDay(false, 3),
    );
    const cards = host.querySelectorAll<HTMLElement>('.set-card');
    fill(cards[0], 'Actual repetitions', '7');
    fill(cards[1], 'Actual repetitions', '9');
    await settle(fixture);
    press(cards[0], 'Log set');
    await settle(fixture);
    expect(cards[0].textContent).toContain('Waiting for a signal.');
    expect(field(cards[1], 'Actual repetitions').value).toBe('9');
    press(host, 'Finish workout');
    await settle(fixture);
    expect(dialog()).toBeNull();
    expect(textOf(query(host, '#training-error-summary'))).toBe(
      'A set is still waiting for a signal. Finish once it’s saved.',
    );
    expect(api.completeMyWorkout).not.toHaveBeenCalled();
  });

  it('serializes clicks on two sets using the version returned by the first save', async () => {
    const first = new Subject<WorkoutSetSaveView>();
    const record = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(
        of(
          saved({
            setPerformanceId: 'performance-2',
            executionVersion: 5,
          }),
        ),
      );
    const twoSets = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              sets: [
                set(),
                set({
                  prescriptionId: 'prescription-2',
                  performanceId: 'performance-2',
                  position: 2,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host } = await render({ recordMyTrainingSet: record }, twoSets);
    const cards = host.querySelectorAll<HTMLElement>('.set-card');
    press(cards[0], 'Log set');
    press(cards[1], 'Log set');
    await settle(fixture);
    expect(record).toHaveBeenCalledTimes(1);
    first.next(saved());
    first.complete();
    await settle(fixture);
    expect(record).toHaveBeenNthCalledWith(
      2,
      'execution-1',
      'performance-2',
      expect.objectContaining({ version: 4, isCompleted: true }),
    );
  });

  it('reopens an earlier workout and logs using its own saved version', async () => {
    const earlier = workout({ sessionId: 'yesterday', executionVersion: 12 });
    const { fixture, host, api } = await render(
      {
        getMyUpcomingTraining: vi.fn(() =>
          of({
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-08-25',
            timeZoneId: 'Asia/Beirut',
            hasAssignedProgram: true,
            hasVisibleSessions: true,
            searchThrough: '2026-11-23',
            nextSession: null,
            unfinishedWorkouts: [
              {
                date: '2026-08-24',
                timeZoneId: 'Asia/Beirut',
                workout: earlier,
                hasMoreNotes: false,
              },
            ],
            nextSkip: null,
            todayCoverage: null,
          }),
        ),
      },
      day({ workouts: [] }),
    );
    expect(host.textContent).toContain('Started for Mon 24 Aug');
    fill(host, 'Actual repetitions', '8');
    press(host, 'Log set');
    await settle(fixture);
    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ version: 12 }),
    );
  });

  it('shows rest, tempo and RPE meaning and never sends calculated RIR alongside RPE', async () => {
    const today = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              sets: [
                set({
                  tempo: '3-1-1',
                  actualRpe: 8,
                  actualRir: 2,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, today);
    expect(host.textContent).toContain('rest 2:00');
    expect(host.textContent).toContain('tempo 3-1-1');
    expect(host.textContent).toContain('about 2 reps left');
    press(host, 'Log set');
    await settle(fixture);
    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ rpe: 8, rir: null }),
    );
  });

  it('shows the coach’s note on a set under its target, and nothing for a set without one (C3)', async () => {
    const today = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              sets: [
                set({ coachNotes: 'Pause two seconds at the bottom.' }),
                set({ prescriptionId: 'prescription-2', performanceId: 'performance-2' }),
              ],
            }),
          ],
        }),
      ],
    });
    const { host } = await render({}, today);

    const cards = Array.from(host.querySelectorAll('.set-card'));
    expect(cards).toHaveLength(2);
    const note = cards[0].querySelector('.coach-note');
    expect(note?.textContent?.trim()).toBe('Pause two seconds at the bottom.');
    expect(note?.getAttribute('dir')).toBe('auto');
    // It comes right after the target line, before the client's own options.
    expect(note?.previousElementSibling?.classList.contains('prescription')).toBe(true);
    expect(cards[1].querySelector('.coach-note')).toBeNull();
  });

  it('asks for confirmation when finishing with unlogged sets, in the kit’s dialog (E14)', async () => {
    const { fixture, host, api } = await render();
    press(host, 'Finish workout');
    await settle(fixture);
    // The question is a dialog named by its heading, and focus moves into it, so it is read out.
    const question = dialog()!;
    expect(question.getAttribute('aria-modal')).toBe('true');
    expect(textOf(query(question, 'h2'))).toBe('Finish workout?');
    expect(question.getAttribute('aria-labelledby')).toBe(query(question, 'h2').id);
    expect(question.contains(document.activeElement)).toBe(true);
    expect(textOf(query(question, '.message'))).toBe(
      '0 of 1 sets logged. You can’t change this workout afterwards.',
    );
    // A thumb's answers on a client's screen (X8).
    expect(button(question, 'Confirm finish').classList).toContain('tb-button--touch');
    expect(button(question, 'Keep training').classList).toContain('tb-button--touch');
    expect(host.querySelector('.finish-confirmation')).toBeNull();
    expect(api.completeMyWorkout).not.toHaveBeenCalled();
    press(question, 'Keep training');
    await settle(fixture);
    expect(dialog()).toBeNull();
    expect(api.completeMyWorkout).not.toHaveBeenCalled();
  });

  it('keeps approved-upload demo entry points on the runner', async () => {
    const withDemo = day({
      workouts: [workout({ exercises: [exercise({ mediaAssetIds: ['asset-1'] })] })],
    });
    const { host } = await render({}, withDemo);

    expect(button(host, 'Watch demo 1').disabled).toBe(false);
  });

  it('focuses the persistent error summary when finishing is refused', async () => {
    const { fixture, host } = await render();
    document.body.append(host);

    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    const finish = button(host, 'Finish workout');
    finish.focus();
    finish.click();
    await settle(fixture);

    expect(document.activeElement).toBe(query(host, '#training-error-summary'));
  });

  it('moves focus from a logged set to Edit set and back to its inputs', async () => {
    const { fixture, host } = await render();
    document.body.append(host);

    const log = button(host, 'Log set');
    log.focus();
    log.click();
    await settle(fixture);

    const edit = button(host, 'Edit set');
    expect(document.activeElement).toBe(edit);
    edit.focus();
    edit.click();
    await settle(fixture);

    expect(document.activeElement).toBe(field(host, 'Actual load'));
  });

  it('moves focus through a logged set without taking it from another set while saving', async () => {
    const firstSave = new Subject<WorkoutSetSaveView>();
    const twoSets = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              sets: [
                set(),
                set({
                  prescriptionId: 'prescription-2',
                  performanceId: 'performance-2',
                  position: 2,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host } = await render(
      { recordMyTrainingSet: vi.fn(() => firstSave) },
      twoSets,
    );
    document.body.append(host);
    const cards = host.querySelectorAll<HTMLElement>('.set-card');
    const firstLog = query<HTMLButtonElement>(cards[0], '.log-set');
    firstLog.focus();
    firstLog.click();
    await Promise.resolve();
    await Promise.resolve();

    const secondRepetitions = field(cards[1], 'Actual repetitions');
    secondRepetitions.focus();
    firstSave.next(saved());
    firstSave.complete();
    await settle(fixture);

    expect(document.activeElement).toBe(secondRepetitions);
  });

  /**
   * TRN-029, the review's D1: one tap logs what the coach prescribed. Last time's numbers stay on
   * screen as a reference, and the row shows exactly what ✓ sends.
   */
  it('logs the prescription in one tap, with last time as a reference', async () => {
    const withHistory = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              previousPerformance: {
                date: '2026-08-18',
                bestLoad: 57.5,
                unit: 'Kilogram',
                repetitions: 7,
                rpe: 8,
                sets: [{ position: 1, repetitions: 7, load: 57.5, loadUnit: 'Kilogram', rpe: 8 }],
              },
            }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, withHistory);

    expect(field(host, 'Actual load').value).toBe('60');
    expect(field(host, 'Actual repetitions').value).toBe('6');
    // Last time's set, with its unit, named on the row itself for a phone (WEA-7).
    expect(query(host, '.set-previous').textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Last time 57.5 kg × 7',
    );
    expect(query(host, '.previous-performance').textContent).toContain('57.5');

    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ load: 60, loadUnit: 'Kilogram', repetitions: 6 }),
    );
  });

  /** The rest after an exercise's last set is the rest before the next one. */
  it('starts the rest after a logged set and keeps it through Next exercise', async () => {
    const twoExercises = day({
      workouts: [
        workout({
          exercises: [
            exercise(),
            exercise({
              prescriptionId: 'prescription-row',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-3',
              prescribedExerciseName: 'Row',
              actualExerciseId: 'exercise-3',
              actualExerciseName: 'Row',
              sets: [
                set({
                  prescriptionId: 'prescription-row-1',
                  performanceId: 'performance-row-1',
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host } = await render({}, twoExercises);
    expect(host.querySelector('[role="timer"]')).toBeNull();

    press(host, 'Log set');
    await settle(fixture);
    expect(query(host, '[role="timer"]').textContent).toContain('2:00');

    press(host, 'Next exercise →');
    await settle(fixture);
    expect(host.querySelector('h2')?.textContent).toContain('Row');
    expect(host.querySelector('[role="timer"]')).not.toBeNull();
  });

  // The trainee fix plan's CX12 gives a workout of one's own a rest chip; a coach's client's program has none.
  it('rests a program’s set as prescribed, a program’s own rest, and shows no rest chip', async () => {
    const start = vi.spyOn(RestClock.prototype, 'start');
    const { fixture, host } = await render();
    expect(host.querySelector('app-menu.rest-length')).toBeNull();

    press(host, 'Log set');
    await settle(fixture);

    expect(start).toHaveBeenCalledExactlyOnceWith(120, {
      sessionId: 'session-1',
      name: expect.any(String),
      exercise: 'exercise-performance-1',
      own: false,
    });
    expect(TestBed.inject(ClientDayStore).rest()).toMatchObject({ total: 120, own: false });
    expect(host.querySelector('app-menu.rest-length')).toBeNull();
  });

  it('switches between today’s workout and an unfinished earlier one from a menu', async () => {
    const earlier = workout({
      sessionId: 'yesterday',
      name: 'Upper B',
      exercises: [exercise({ actualExerciseName: 'Bench press' })],
    });
    const { fixture, host } = await render({
      getMyUpcomingTraining: vi.fn(() =>
        of({
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-08-25',
          timeZoneId: 'Asia/Beirut',
          hasAssignedProgram: true,
          hasVisibleSessions: true,
          searchThrough: '2026-11-23',
          nextSession: null,
          unfinishedWorkouts: [
            {
              date: '2026-08-24',
              timeZoneId: 'Asia/Beirut',
              workout: earlier,
              hasMoreNotes: false,
            },
          ],
          nextSkip: null,
          todayCoverage: null,
        }),
      ),
    });
    expect(host.querySelector('h1')?.textContent).toContain('Lower A');
    expect(host.querySelector('select')).toBeNull();

    press(host, 'Choose workout');
    await settle(fixture);
    expect(button(menuList(), 'Lower AToday · in progress').getAttribute('aria-current')).toBe(
      'true',
    );
    press(menuList(), 'Upper BStarted for Mon 24 Aug');
    await settle(fixture);

    expect(host.querySelector('h1')?.textContent).toContain('Upper B');
    expect(host.querySelector('h2')?.textContent).toContain('Bench press');
  });

  it('drops a stale workout-start response after leaving the tenant', async () => {
    const started = new Subject<void>();
    const notStarted = day({
      workouts: [workout({ workoutExecutionId: null, status: null, executionVersion: null })],
    });
    const { fixture, host, api, tenant } = await render(
      { startMyWorkout: vi.fn(() => started) as unknown as ApiClient['startMyWorkout'] },
      notStarted,
    );

    press(host, 'Start workout');
    // The start is out (its token read and the player's limit take a few microtasks), then the space changes.
    await vi.waitFor(() => expect(api.startMyWorkout).toHaveBeenCalledWith('session-1'));

    tenant.set(null);
    await settle(fixture);
    started.next();
    started.complete();
    await settle(fixture);

    expect(host.querySelector('.workout')).toBeNull();
    expect(host.textContent).not.toContain('Workout started.');
  });
});

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

function twoSetDay(secondLogged = false, version = 3): ClientTrainingDayResult {
  return day({
    workouts: [
      workout({
        executionVersion: version,
        exercises: [
          exercise({
            sets: [
              set(),
              set({
                prescriptionId: 'prescription-2',
                performanceId: 'performance-2',
                position: 2,
                ...(secondLogged
                  ? {
                      actualRepetitions: 7,
                      actualLoad: 60,
                      actualLoadUnit: 'Kilogram' as const,
                      isCompleted: true,
                    }
                  : {}),
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function finishedWith(summary: Partial<WorkoutFinishSummaryView> = {}) {
  return vi.fn(() =>
    of({
      id: 'execution-1',
      status: 'Completed' as const,
      version: 5,
      startedAtUtc: '2026-08-25T10:00:00Z',
      completedAtUtc: '2026-08-25T10:50:00Z',
      finishSummary: {
        durationSeconds: 3000,
        completedSetCount: 1,
        totalSetCount: 1,
        volume: [],
        personalRecords: [],
        startingLines: [],
        ...summary,
      },
    }),
  );
}

/** Audit batch A4 (docs/FULL-AUDIT-2026-10.md section 11): the workout player. */
describe('TodayTraining, the audit’s player fixes', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  describe('kg or lb (CLIENT-1)', () => {
    it('is no edit: lb and back to kg keeps the coach’s load and Finish opens', async () => {
      const { fixture, host, api } = await render();
      expect(field(host, 'Actual load').value).toBe('60');
      expect(textOf(query(host, '.set-step label span'))).toBe('Load (kg)');

      field(host, 'lb').click();
      await settle(fixture);
      // The coach wrote 60 kg and nothing is converted: the load waits for the client's own, and
      // the player says why instead of emptying it silently.
      expect(field(host, 'Actual load').value).toBe('');
      expect(textOf(query(host, '.set-step label span'))).toBe('Load (lb)');
      expect(textOf(query(host, '.unit-note'))).toBe(
        'Your coach set these loads in kg. Type what you lift in lb.',
      );

      field(host, 'kg').click();
      await settle(fixture);
      expect(field(host, 'Actual load').value).toBe('60');
      expect(textOf(query(host, '.unit-note'))).toBe('');
      press(host, 'Finish workout');
      await settle(fixture);
      expect(host.textContent).not.toContain('haven’t logged');
      expect(textOf(dialog())).toContain('0 of 1 sets logged');
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    });

    it('keeps a typed load’s number in the unit chosen after it', async () => {
      const { fixture, host, api } = await render();
      fill(host, 'Actual load', '135');
      await settle(fixture);
      field(host, 'lb').click();
      await settle(fixture);
      expect(field(host, 'Actual load').value).toBe('135');

      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 135, loadUnit: 'Pound' }),
      );
    });

    it('starts an untouched set from last time’s load in the unit chosen', async () => {
      const lastTimeInPounds = day({
        workouts: [
          workout({
            exercises: [
              exercise({
                previousPerformance: {
                  date: '2026-08-18',
                  bestLoad: 135,
                  unit: 'Pound',
                  repetitions: 6,
                  rpe: 8,
                  sets: [{ position: 1, repetitions: 6, load: 135, loadUnit: 'Pound', rpe: 8 }],
                },
              }),
            ],
          }),
        ],
      });
      const { fixture, host, api } = await render({}, lastTimeInPounds);
      expect(field(host, 'Actual load').value).toBe('60');

      field(host, 'lb').click();
      await settle(fixture);
      expect(field(host, 'Actual load').value).toBe('135');
      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 135, loadUnit: 'Pound', repetitions: 6 }),
      );
    });

    it('keeps the unit chosen when the day is read again', async () => {
      const { fixture, host, api } = await render();
      field(host, 'lb').click();
      await settle(fixture);
      await toggleFold(fixture, host, 'Note for your coach');
      fill(host, 'Workout note', 'Only pound plates here.');
      await settle(fixture);
      press(host, 'Send note');
      await settle(fixture);

      // Sending the note read the day again.
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(field(host, 'lb').checked).toBe(true);
      expect(field(host, 'Actual load').value).toBe('');
      expect(textOf(query(host, '.set-step label span'))).toBe('Load (lb)');
    });
  });

  describe('the account’s kg or lb (TRN-029 v3)', () => {
    /** Back squat with nothing prescribed and no last time: only the account can name a unit. */
    const nothingNamed = (sets: ClientSetView[] = [set()]) =>
      day({
        workouts: [
          workout({
            exercises: [
              exercise({
                sets: sets.map((item) => ({
                  ...item,
                  prescribedLoad: null,
                  prescribedLoadUnit: null,
                })),
              }),
            ],
          }),
        ],
      });

    it('opens on the unit the account chose, and a typed load logs in it', async () => {
      const { fixture, host, api, units } = await render(
        {},
        nothingNamed(),
        undefined,
        accountUnit('Pound'),
      );

      expect(field(host, 'lb').checked).toBe(true);
      expect(field(host, 'kg').checked).toBe(false);
      expect(textOf(query(host, '.set-step label span'))).toBe('Load (lb)');
      fill(host, 'Actual load', '60');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);

      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 60, loadUnit: 'Pound' }),
      );
      expect(host.textContent).not.toContain('Select kg or lb before saving a load.');
      // The account's unit names it, so nothing asks (CX01); nothing was picked, it is only shown.
      expect(dialog()).toBeNull();
      expect(units.adopt).not.toHaveBeenCalled();
    });

    it('keeps the coach’s kg over the account’s lb', async () => {
      const { fixture, host, api } = await render({}, day(), undefined, accountUnit('Pound'));

      expect(field(host, 'kg').checked).toBe(true);
      expect(field(host, 'lb').checked).toBe(false);
      expect(field(host, 'Actual load').value).toBe('60');
      press(host, 'Log set');
      await settle(fixture);

      // The prescribed unit names it, so nothing asks (CX01).
      expect(dialog()).toBeNull();
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 60, loadUnit: 'Kilogram' }),
      );
    });

    it('offers the first unit tapped to the account, once for each pick', async () => {
      const { fixture, host, api, units } = await render({}, nothingNamed());
      expect(field(host, 'kg').checked).toBe(false);
      expect(field(host, 'lb').checked).toBe(false);
      expect(units.adopt).not.toHaveBeenCalled();

      field(host, 'lb').click();
      await settle(fixture);
      expect(units.adopt).toHaveBeenCalledExactlyOnceWith('Pound');

      // Logging the set offers nothing more.
      fill(host, 'Actual load', '135');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 135, loadUnit: 'Pound' }),
      );
      expect(units.adopt).toHaveBeenCalledTimes(1);

      // Another pick is offered too: the account takes only the first while none was chosen.
      field(host, 'kg').click();
      await settle(fixture);
      expect(units.adopt).toHaveBeenCalledTimes(2);
      expect(units.adopt).toHaveBeenLastCalledWith('Kilogram');
    });

    it('opens again on the unit of the load logged last in the workout, over the account’s', async () => {
      const loggedInPounds = nothingNamed([
        set({ actualRepetitions: 6, actualLoad: 135, actualLoadUnit: 'Pound', isCompleted: true }),
        set({ prescriptionId: 'prescription-2', performanceId: 'performance-2', position: 2 }),
      ]);
      const recordMyTrainingSet = vi.fn(() =>
        of(
          saved({
            setPerformanceId: 'performance-2',
            actualRepetitions: 6,
            actualLoad: 140,
            actualLoadUnit: 'Pound',
          }),
        ),
      );
      const { fixture, host, units } = await render(
        { recordMyTrainingSet },
        loggedInPounds,
        undefined,
        accountUnit('Kilogram'),
      );

      expect(field(host, 'lb').checked).toBe(true);
      expect(field(host, 'kg').checked).toBe(false);
      const open = host.querySelectorAll<HTMLElement>('.set-card')[1];
      fill(open, 'Actual load', '140');
      fill(open, 'Actual repetitions', '6');
      await settle(fixture);
      press(open, 'Log set');
      await settle(fixture);

      expect(recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-2',
        expect.objectContaining({ load: 140, loadUnit: 'Pound' }),
      );
      expect(units.adopt).not.toHaveBeenCalled();
    });

    it('opens on neither for an account that never chose, and asks for a unit before a load', async () => {
      const { fixture, host, api, units } = await render(
        {},
        nothingNamed(),
        undefined,
        accountUnit(null),
      );

      expect(field(host, 'kg').checked).toBe(false);
      expect(field(host, 'lb').checked).toBe(false);
      fill(host, 'Actual load', '60');
      await settle(fixture);
      const tick = press(host, 'Log set');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('kg or lb?');

      // Closing it (×) logs nothing: the set stays as typed and not done, no rest starts, focus is on ✓.
      click(dialog()!, 'button[aria-label="Close"]');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(units.adopt).not.toHaveBeenCalled();
      expect(TestBed.inject(RestClock).remaining()).toBe(0);
      expect(field(host, 'Actual load').value).toBe('60');
      expect(field(host, 'kg').checked).toBe(false);
      expect(field(host, 'lb').checked).toBe(false);
      expect(button(host, 'Log set')).toBe(tick);
      expect(document.activeElement).toBe(tick);
      expect(document.body.textContent).not.toContain('Select kg or lb before saving a load.');

      // Escape closes it the same way; the next ✓ asks again, and "20 kg" logs it in kilograms.
      press(host, 'Log set');
      await settle(fixture);
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
      );
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      press(host, 'Log set');
      await settle(fixture);
      press(dialog()!, '20 kg');
      await settle(fixture);
      expect(units.adopt).toHaveBeenCalledExactlyOnceWith('Kilogram');
      expect(field(host, 'kg').checked).toBe(true);
      expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 60, loadUnit: 'Kilogram' }),
      );
    });

    it('never asks for reps alone, and sends them with no load', async () => {
      const { fixture, host, api } = await render({}, nothingNamed(), undefined, accountUnit(null));

      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);

      expect(dialog()).toBeNull();
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ repetitions: 8, load: null, loadUnit: null }),
      );
    });

    it('takes the question away when the space changes under it, with nothing logged', async () => {
      const { fixture, host, api, tenant, units } = await render(
        {},
        nothingNamed(),
        undefined,
        accountUnit(null),
      );
      fill(host, 'Actual load', '60');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(dialog()).not.toBeNull();

      tenant.set('tenant-2');
      await settle(fixture);

      expect(dialog()).toBeNull();
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(units.adopt).not.toHaveBeenCalled();
    });

    it('follows last time’s lb once Start brings it into the sets, over the account’s kg', async () => {
      // Before Start the sets hold no draft, so only the account names a unit; Start reads the day again
      // and last time's 50 lb fills the set, which outranks the account (the label follows the draft).
      const shaped = (started: boolean) =>
        day({
          workouts: [
            workout({
              ...(started
                ? {}
                : { workoutExecutionId: null, status: null, executionVersion: null }),
              exercises: [
                exercise({
                  previousPerformance: {
                    date: '2026-08-18',
                    bestLoad: 50,
                    unit: 'Pound',
                    repetitions: 8,
                    rpe: 8,
                    sets: [{ position: 1, repetitions: 8, load: 50, loadUnit: 'Pound', rpe: 8 }],
                  },
                  sets: [
                    set({
                      prescribedLoad: null,
                      prescribedLoadUnit: null,
                      ...(started ? {} : { performanceId: null }),
                    }),
                  ],
                }),
              ],
            }),
          ],
        });
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(shaped(false)))
        .mockReturnValue(of(shaped(true)));
      const { fixture, host, api, units } = await render(
        { getMyTrainingToday },
        shaped(false),
        undefined,
        accountUnit('Kilogram'),
      );

      press(host, 'Start workout');
      await settle(fixture);

      expect(field(host, 'lb').checked).toBe(true);
      expect(field(host, 'kg').checked).toBe(false);
      expect(textOf(query(host, '.set-step label span'))).toBe('Load (lb)');
      expect(field(host, 'Actual load').value).toBe('50');
      press(host, 'Log set');
      await settle(fixture);
      // Last time's unit names it, so nothing asks (CX01).
      expect(dialog()).toBeNull();
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ load: 50, loadUnit: 'Pound' }),
      );
      expect(units.adopt).not.toHaveBeenCalled();
    });
  });

  describe('another phone or tab (CLIENT-3)', () => {
    const conflict = new HttpErrorResponse({
      status: 409,
      error: {
        code: 'concurrency_conflict',
        message: 'Training data was changed by another request.',
      },
    });

    /** The workout's read by its address, as the queue reads it before a resend (CX34b1). */
    const readAt = (version: number) =>
      vi.fn(() =>
        of({ ...readByAddress('InProgress'), program: workout({ executionVersion: version }) }),
      );

    it('reads the workout by its address and sends the set again on the version it has now', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(twoSetDay(false, 3)))
        // Read after the run: the other phone's set 2, and this one's set 1, at the version the answer gave.
        .mockReturnValue(
          of({
            ...twoSetDay(true, 7),
            workouts: twoSetDay(true, 7).workouts.map((item) => ({
              ...item,
              exercises: item.exercises.map((one) => ({
                ...one,
                sets: one.sets.map((row, index) =>
                  index === 0
                    ? {
                        ...row,
                        actualRepetitions: 8,
                        actualLoad: 62.5,
                        actualLoadUnit: 'Kilogram' as const,
                        isCompleted: true,
                      }
                    : row,
                ),
              })),
            })),
          }),
        );
      const record = vi
        .fn()
        .mockReturnValueOnce(throwError(() => conflict))
        .mockReturnValueOnce(of(saved({ executionVersion: 7, actualRepetitions: 8 })));
      const get = readAt(6);
      const { fixture, host, api } = await render(
        { getMyTrainingToday, recordMyTrainingSet: record },
        undefined,
        undefined,
        undefined,
        undefined,
        [{ provide: OwnWorkoutApi, useValue: { get } }],
      );
      const first = host.querySelectorAll<HTMLElement>('.set-card')[0];
      fill(first, 'Actual repetitions', '8');
      await settle(fixture);
      press(first, 'Log set');
      await settle(fixture);

      expect(get).toHaveBeenCalledExactlyOnceWith('execution-1');
      expect(record).toHaveBeenNthCalledWith(
        1,
        'execution-1',
        'performance-1',
        expect.objectContaining({ repetitions: 8, version: 3 }),
      );
      // The same key the second time, so TB Gym writes it once whatever happened to the first.
      const key = record.mock.calls[0][2].idempotencyKey;
      expect(record).toHaveBeenNthCalledWith(
        2,
        'execution-1',
        'performance-1',
        expect.objectContaining({ repetitions: 8, version: 6, idempotencyKey: key }),
      );
      expect(host.textContent).toContain('Set saved.');
      expect(textOf(query(host, '#training-error-summary'))).toBe('');
      expect(host.querySelector('[data-waiting-line]')).toBeNull();
      // The set the other phone logged is on this one too: the day was read again.
      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(host.querySelectorAll('.set-card .logged-set')).toHaveLength(2);
      // Finish carries the version the answer gave.
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(api.completeMyWorkout).toHaveBeenCalledWith('execution-1', { version: 7 });
    });

    it('rests a workout that keeps changing until the next run, its set still waiting with no words of a fault (L397)', async () => {
      const record = vi.fn(() => throwError(() => conflict));
      const get = readAt(6);
      const { fixture, host } = await render(
        { recordMyTrainingSet: record },
        undefined,
        undefined,
        undefined,
        undefined,
        [{ provide: OwnWorkoutApi, useValue: { get } }],
      );
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);

      // Two in a row, then the day read again (it moved on another phone), which runs the queue once more: two more,
      // and it rests until the next run.
      expect(record).toHaveBeenCalledTimes(4);
      await settle(fixture);
      expect(record).toHaveBeenCalledTimes(4);
      expect(textOf(query(host, '[data-set-waiting]'))).toBe(
        'Waiting for a signal. It’s sent by itself.',
      );
      expect(textOf(query(host, '#training-error-summary'))).toBe('');
      expect(host.textContent).not.toContain('Training data was changed by another request.');
    });

    it('drops the waiting set once the workout was finished there, says so once and shows it finished', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(day()))
        .mockReturnValue(
          of(day({ workouts: [workout({ status: 'Completed', executionVersion: 9 })] })),
        );
      const record = vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'workout_immutable',
                message: 'Completed workout history is immutable.',
              },
            }),
        ),
      );
      const { fixture, host } = await render({ getMyTrainingToday, recordMyTrainingSet: record });
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);

      expect(record).toHaveBeenCalledTimes(1);
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'This workout was finished on another phone or tab, so 1 set waiting here wasn’t saved.',
      );
      expect(textOf(host.querySelector('app-status-label'))).toContain('Completed · read only');
      expect(host.querySelector('[data-waiting-line]')).toBeNull();
      // A finished workout takes nothing more, so leaving has nothing to ask about.
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });
  });

  /**
   * A program of TB Gym's whose plan stopped (TRN-034, TRN-040): nothing more is logged in a workout left open, so it
   * turns finish-only at once with no read, keeps what was typed in its boxes, switched off, and Finish still works
   * (the trainee fix plan's CX20b3).
   */
  describe('a program whose plan stopped', () => {
    const closed = () =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'program_plan_closed', message: 'Server wording' },
          }),
      );
    const words =
      'This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.';
    const BANNER =
      'This program’s plan isn’t running now. You can’t log more here. Finish the workout to keep what you logged.';
    const banner = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-finish-only]');
    const summary = () => document.getElementById('training-error-summary');
    const trainee = () => of(finishedProfile({ selfDirected: true }));

    /** The player in TB Gym's own space, for a trainee, on the reads given. */
    function renderHouse(
      api: Partial<ApiClient> = {},
      today: ClientTrainingDayResult = day(),
      extra: Provider[] = [],
    ) {
      return render(
        { getSelfProfile: vi.fn(trainee), ...api },
        today,
        undefined,
        undefined,
        HOUSE,
        extra,
      );
    }

    /** Upcoming's first page holding the workout left open when its plan stopped, as CX20a2 marks it. */
    const leftOpen = (shown: ClientWorkoutView = workout()) =>
      vi.fn(() =>
        of({
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-08-25',
          timeZoneId: 'Asia/Beirut',
          hasAssignedProgram: true,
          hasVisibleSessions: true,
          searchThrough: '2026-11-23',
          nextSession: null,
          unfinishedWorkouts: [
            {
              date: '2026-08-24',
              timeZoneId: 'Asia/Beirut',
              workout: shown,
              hasMoreNotes: false,
              finishOnly: true,
              programName: 'Strength Base 1',
            },
          ],
          nextSkip: null,
          todayCoverage: null,
        }),
      );

    it('turns finish-only on a set’s 409 with no read, the typed numbers kept in their boxes, switched off; leaving asks nothing and Finish sends the version', async () => {
      const getMyTrainingToday = vi.fn(() => of(twoSetDay(false, 3)));
      const record = vi.fn(closed);
      const { fixture, host, api } = await renderHouse({
        getMyTrainingToday,
        recordMyTrainingSet: record,
      });
      const [first, second] = host.querySelectorAll<HTMLElement>('.set-card');
      expect(banner(host)).toBeNull();
      fill(first, 'Actual repetitions', '9');
      fill(second, 'Actual repetitions', '4');
      await settle(fixture);
      press(first, 'Log set');
      await settle(fixture);

      expect(record).toHaveBeenCalledTimes(1);
      expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
      expect(textOf(banner(host))).toBe(BANNER);
      // The page's line says TB Gym's sentence and the set it could not save, aloud and with focus, the tick pressed
      // being off now (CX34b1: a ✓ goes through the queue, which drops the workout's waiting sets).
      expect(textOf(summary())).toBe(`${words} 1 set waiting here wasn’t saved.`);
      expect(document.activeElement).toBe(summary());
      expect(host.textContent).not.toContain('Server wording');
      // The numbers typed stay where they were typed, switched off (L195).
      expect(host.querySelectorAll('.set-card')).toHaveLength(2);
      expect(field(first, 'Actual repetitions').value).toBe('9');
      expect(field(second, 'Actual repetitions').value).toBe('4');
      expect(field(first, 'Actual repetitions').disabled).toBe(true);
      expect(field(second, 'Actual repetitions').disabled).toBe(true);
      expect(button(first, 'Log set').disabled).toBe(true);
      expect(button(second, 'Log set').disabled).toBe(true);
      expect(host.querySelector('textarea[name="workout-note"]')).toBeNull();
      // Neither a sign-out nor another page of TB Gym asks for numbers that can no longer be logged.
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      const unload = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      fixture.componentInstance['onBeforeUnload'](unload);
      expect(unload.defaultPrevented).toBe(false);

      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, '.message'))).toBe(
        '0 of 2 sets logged. You can’t change this workout afterwards.',
      );
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 3 });
      expect(api.addWorkoutNote).not.toHaveBeenCalled();
      expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
      expect(host.textContent).toContain('Workout completed.');
    });

    it('a refused swap turns it finish-only at once, the swap switched off', async () => {
      const swappable = day({
        workouts: [
          workout({
            exercises: [
              exercise({
                modificationPolicy: 'CoachApprovedSwap',
                alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
              }),
            ],
          }),
        ],
      });
      const getMyTrainingToday = vi.fn(() => of(swappable));
      const { fixture, host } = await renderHouse({
        getMyTrainingToday,
        substituteMyTrainingExercise: vi.fn(closed),
      });

      press(host, 'Swap exercise');
      await settle(fixture);
      press(menuList(), 'Hack squat');
      await settle(fixture);
      expect(textOf(summary())).toBe(words);
      expect(document.activeElement).toBe(summary());
      expect(host.textContent).not.toContain('Swapped to Hack squat.');
      expect(textOf(banner(host))).toBe(BANNER);
      expect(button(host, 'Swap exercise').disabled).toBe(true);
      expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
      expect(host.querySelector('.set-card')).not.toBeNull();
    });

    it('a refused note turns it finish-only and keeps its words in the box, switched off, to copy', async () => {
      const getMyTrainingToday = vi.fn(() => of(day()));
      const { fixture, host, api } = await renderHouse({
        getMyTrainingToday,
        addWorkoutNote: vi.fn(closed),
      });
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Felt strong.');
      await settle(fixture);
      press(host, 'Save note');
      await settle(fixture);

      expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
      expect(textOf(summary())).toBe(words);
      expect(textOf(banner(host))).toBe(BANNER);
      const box = field<HTMLTextAreaElement>(host, 'Workout note');
      expect(box.value).toBe('Felt strong.');
      expect(box.readOnly).toBe(true);
      expect(button(host, 'Save note').disabled).toBe(true);
      expect(getMyTrainingToday).toHaveBeenCalledTimes(1);
      // Its words are not asked about on a sign-out: they can no longer be saved.
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('a note at Finish refused because the plan stopped turns it finish-only, and the next Finish sends no note (L196)', async () => {
      const { fixture, host, api } = await renderHouse({ addWorkoutNote: vi.fn(closed) });
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Felt strong.');
      await settle(fixture);

      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, '.message'))).toContain(
        'Your note is saved with the workout.',
      );
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
      expect(api.completeMyWorkout).not.toHaveBeenCalled();
      // The refusal's own words stand, after what was not done.
      expect(textOf(summary())).toBe(
        `Your note isn’t saved, so the workout isn’t finished yet. ${words}`,
      );
      expect(textOf(banner(host))).toBe(BANNER);
      expect(field(host, 'Workout note').value).toBe('Felt strong.');
      expect(host.querySelector('.finish-summary')).toBeNull();

      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, '.message'))).toBe(
        '0 of 1 sets logged. You can’t change this workout afterwards.',
      );
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 3 });
      expect(host.textContent).toContain('Workout completed.');
    });

    it('holds Finish while a tick is still on its way, then finishes once it is answered', async () => {
      const pending = new Subject<WorkoutSetSaveView>();
      const { fixture, host, api } = await renderHouse(
        {
          recordMyTrainingSet: vi.fn(() => pending.asObservable()),
          addWorkoutNote: vi.fn(closed),
        },
        twoSetDay(false, 3),
      );
      const [first, second] = host.querySelectorAll<HTMLElement>('.set-card');
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Felt strong.');
      fill(second, 'Actual repetitions', '4');
      await settle(fixture);
      press(first, 'Log set');
      await settle(fixture);
      press(host, 'Save note');
      await settle(fixture);
      expect(textOf(banner(host))).toBe(BANNER);

      // Finish runs the queue first and waits for the set on its way (L394).
      press(host, 'Finish workout');
      await settle(fixture);
      expect(dialog()).toBeNull();

      pending.error(
        new HttpErrorResponse({
          status: 409,
          error: { code: 'program_plan_closed', message: 'Server wording' },
        }),
      );
      await settle(fixture);
      // Set 2's typed reps never hold it back (CX20b3).
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 3 });
      expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
    });

    it('marked finish-only by the read, a 409 at Finish says the server’s sentence, reads the workout by its address and finishes on the version it gives', async () => {
      const conflict = new HttpErrorResponse({
        status: 409,
        error: {
          code: 'concurrency_conflict',
          message: 'Training data was changed by another request.',
        },
      });
      const completeMyWorkout = vi
        .fn()
        .mockReturnValueOnce(throwError(() => conflict))
        .mockReturnValue(
          of({
            id: 'execution-1',
            status: 'Completed',
            version: 8,
            startedAtUtc: '2026-08-24T10:00:00Z',
            completedAtUtc: '2026-08-25T11:00:00Z',
          }),
        );
      const get = vi.fn(() =>
        of({ ...readByAddress('InProgress'), program: workout({ executionVersion: 7 }) }),
      );
      const { fixture, host } = await renderHouse(
        { getMyUpcomingTraining: leftOpen(), completeMyWorkout },
        day({ workouts: [] }),
        [{ provide: OwnWorkoutApi, useValue: { get } }],
      );
      expect(textOf(banner(host))).toBe(BANNER);

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(completeMyWorkout).toHaveBeenNthCalledWith(1, 'execution-1', { version: 3 });
      expect(get).toHaveBeenCalledExactlyOnceWith('execution-1');
      expect(textOf(summary())).toBe('Training data was changed by another request.');
      expect(host.querySelector('.finish-summary')).toBeNull();

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(completeMyWorkout).toHaveBeenNthCalledWith(2, 'execution-1', { version: 7 });
      expect(host.textContent).toContain('Workout completed.');
    });

    it('a 409 at Finish whose read by address shows it finished opens the finish screen from that read', async () => {
      const completeMyWorkout = vi.fn(() =>
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'concurrency_conflict',
                message: 'Training data was changed by another request.',
              },
            }),
        ),
      );
      const get = vi.fn(() => of(readByAddress('Completed')));
      const { fixture, host } = await renderHouse(
        { getMyUpcomingTraining: leftOpen(), completeMyWorkout },
        day({ workouts: [] }),
        [{ provide: OwnWorkoutApi, useValue: { get } }],
      );

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(completeMyWorkout).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledExactlyOnceWith('execution-1');
      expect(host.querySelector('.finish-summary')).not.toBeNull();
      expect(host.textContent).toContain('Workout completed.');
      expect(textOf(summary())).toBe('');
    });

    it('a read that no longer marks it opens the workout whole again, as a plan resumed does', async () => {
      const marked = leftOpen();
      const getMyUpcomingTraining = vi
        .fn()
        .mockImplementationOnce(marked)
        .mockReturnValue(
          of({
            isAllowed: true,
            accessReason: 'Granted',
            localDate: '2026-08-25',
            hasAssignedProgram: true,
            hasVisibleSessions: true,
            searchThrough: '2026-11-23',
            nextSession: null,
            unfinishedWorkouts: [],
            nextSkip: null,
            todayCoverage: null,
          }),
        );
      // Today's read leaves out a program's workout whose plan stopped, and carries it again once the plan runs.
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(day({ workouts: [] })))
        .mockReturnValue(of(day()));
      const { fixture, host } = await renderHouse({ getMyUpcomingTraining, getMyTrainingToday });
      expect(textOf(banner(host))).toBe(BANNER);
      expect(field(host, 'Actual repetitions').disabled).toBe(true);

      await fixture.componentInstance['load'](false);
      await settle(fixture);
      expect(banner(host)).toBeNull();
      expect(field(host, 'Actual repetitions').disabled).toBe(false);
    });
  });

  describe('leaving (WEA-1)', () => {
    /** The router leaves the player for another page of TB Gym and comes back: a new page, the same app (CX05b2). */
    async function leaveAndReturn(fixture: ComponentFixture<TodayTraining>) {
      expect(await fixture.componentInstance.canLeave()).toBe(true);
      expect(dialog()).toBeNull();
      fixture.destroy();
      const again = TestBed.createComponent(TodayTraining);
      await settle(again);
      return { fixture: again, host: again.nativeElement as HTMLElement };
    }

    /** Back squat, then a Row of one set. */
    const squatThenRow = () =>
      day({
        workouts: [
          workout({
            exercises: [
              exercise(),
              exercise({
                prescriptionId: 'prescription-row',
                performanceId: 'exercise-performance-2',
                prescribedExerciseId: 'exercise-3',
                prescribedExerciseName: 'Row',
                actualExerciseId: 'exercise-3',
                actualExerciseName: 'Row',
                sets: [
                  set({ prescriptionId: 'prescription-row-1', performanceId: 'performance-row-1' }),
                ],
              }),
            ],
          }),
        ],
      });

    it('keeps a set changed but not logged when the router takes the player away, and shows it again (CX05b2)', async () => {
      const { fixture, host, api } = await render();
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      fill(host, 'Actual repetitions', '8');
      fill(host, 'Actual load', '62.5');
      await settle(fixture);

      const back = await leaveAndReturn(fixture);
      expect(field(back.host, 'Actual repetitions').value).toBe('8');
      expect(field(back.host, 'Actual load').value).toBe('62.5');
      expect(back.host.querySelector('.logged-set')).toBeNull();
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();

      // Taken back, the player holds it again: its ✓ logs it, and then nothing waits.
      press(back.host, 'Log set');
      await settle(back.fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ repetitions: 8, load: 62.5, isCompleted: true }),
      );
      expect(await back.fixture.componentInstance.canLeave()).toBe(true);
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
    });

    it('asks before a sign-out or a space switch drops a set changed, and forgets it once left', async () => {
      const { fixture, host } = await render();
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      const answer = TestBed.inject(UnsavedWork).confirmLeave();
      await settle(fixture);
      expect(textOf(dialog())).toContain('Leave without saving?');
      expect(textOf(dialog())).toContain(
        'Sets you changed aren’t logged. If you leave now, the changes are lost.',
      );
      press(dialog()!, 'Stay');
      expect(await answer).toBe(false);
      expect(field(host, 'Actual repetitions').value).toBe('8');

      const again = TestBed.inject(UnsavedWork).confirmLeave();
      await settle(fixture);
      press(dialog()!, 'Leave without saving');
      expect(await again).toBe(true);
      // The sign-out itself ends the session, and with it what the player held.
      TestBed.inject(TenantContext).invalidate();
      await settle(fixture);
      const back = await leaveAndReturn(fixture);
      expect(field(back.host, 'Actual repetitions').value).not.toBe('8');
    });

    it('asks when an ended session’s way to sign-in would drop a set changed', async () => {
      const { fixture, host } = await render();
      vi.spyOn(TestBed.inject(AuthStore), 'ended').mockReturnValue(true);
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);

      const answer = fixture.componentInstance.canLeave();
      await settle(fixture);
      expect(textOf(dialog())).toContain(
        'Sets you changed aren’t logged. If you leave now, the changes are lost.',
      );
      press(dialog()!, 'Stay');
      expect(await answer).toBe(false);
      const again = fixture.componentInstance.canLeave();
      await settle(fixture);
      press(dialog()!, 'Leave without saving');
      expect(await again).toBe(true);
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
    });

    it('leaves what waits for the next player when a read lands while the page goes', async () => {
      const slow = new Subject<ClientTrainingDayResult>();
      const read = vi
        .fn()
        .mockReturnValueOnce(of(day()))
        .mockReturnValueOnce(slow)
        .mockReturnValue(of(day()));
      const { fixture, host } = await render({ getMyTrainingToday: read });
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      expect(await fixture.componentInstance.canLeave()).toBe(true);
      fixture.destroy();

      // The next player is let go before its first read is answered, and the read lands while the page goes.
      const going = TestBed.createComponent(TodayTraining);
      await settle(going);
      expect(await going.componentInstance.canLeave()).toBe(true);
      slow.next(day());
      slow.complete();
      await settle(going);
      expect(TestBed.inject(WorkoutMemory).kept()).toHaveLength(1);
      going.destroy();

      const back = TestBed.createComponent(TodayTraining);
      await settle(back);
      expect(field(back.nativeElement as HTMLElement, 'Actual repetitions').value).toBe('8');
    });

    it('drops kept numbers off the player with no question when the session ends there', async () => {
      const { fixture, host } = await render();
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      expect(await fixture.componentInstance.canLeave()).toBe(true);
      fixture.destroy();
      expect(TestBed.inject(WorkoutMemory).kept()).toHaveLength(1);

      // Off the player nothing asks (CX34 decides that); the session's end forgets what was kept.
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      expect(dialog()).toBeNull();
      TestBed.inject(TenantContext).invalidate();
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
    });

    it('opens again on the first exercise holding typed numbers, after the one the address names', async () => {
      const { fixture, host } = await render({}, squatThenRow());
      press(host, 'Next exercise →');
      await settle(fixture);
      fill(host, 'Actual repetitions', '9');
      await settle(fixture);

      const back = await leaveAndReturn(fixture);
      expect(back.host.querySelector('h2')?.textContent).toContain('Row');
      expect(field(back.host, 'Actual repetitions').value).toBe('9');
    });

    it('keeps a draft over a set logged elsewhere meanwhile, as a read again does (TRN-017)', async () => {
      const loggedElsewhere = day({
        workouts: [
          workout({
            executionVersion: 4,
            exercises: [
              exercise({
                sets: [
                  set({
                    actualRepetitions: 6,
                    actualLoad: 60,
                    actualLoadUnit: 'Kilogram',
                    isCompleted: true,
                  }),
                ],
              }),
            ],
          }),
        ],
      });
      const read = vi.fn().mockReturnValueOnce(of(day())).mockReturnValue(of(loggedElsewhere));
      const { fixture, host } = await render({ getMyTrainingToday: read });
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);

      const back = await leaveAndReturn(fixture);
      expect(field(back.host, 'Actual repetitions').value).toBe('8');
      press(back.host, 'Finish workout');
      await settle(back.fixture);
      expect(back.host.textContent).toContain(
        'Set 1 of Back squat has numbers you haven’t logged. Log it with its tick, then finish.',
      );
    });

    it('keeps a ✓ still on its way when the person leaves: the next player draws it waiting, and it is saved once (CX34b1)', async () => {
      const out = new Subject<WorkoutSetSaveView>();
      const record = vi.fn(() => out);
      const { fixture, host, api } = await render({ recordMyTrainingSet: record });
      const cards = host.querySelectorAll<HTMLElement>('.set-card');
      fill(cards[0], 'Actual repetitions', '8');
      await settle(fixture);
      press(cards[0], 'Log set');
      await settle(fixture);
      expect(record).toHaveBeenCalledTimes(1);

      const back = await leaveAndReturn(fixture);
      const set1 = () => back.host.querySelectorAll<HTMLElement>('.set-card')[0];
      expect(set1().querySelector('.logged-set')).not.toBeNull();
      expect(set1().querySelector('[data-set-waiting]')).not.toBeNull();
      // Its numbers are the queue's, not kept twice as typed ones.
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);

      out.next(saved({ actualRepetitions: 8 }));
      out.complete();
      await settle(back.fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledTimes(1);
      expect(set1().querySelector('[data-set-waiting]')).toBeNull();
      expect(back.host.querySelector('[data-waiting-line]')).toBeNull();
      expect(back.host.textContent).toContain('Set saved.');
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('forgets what was kept for a workout a read shows finished', async () => {
      const finished = day({ workouts: [workout({ status: 'Completed', executionVersion: 5 })] });
      const read = vi.fn().mockReturnValueOnce(of(day())).mockReturnValue(of(finished));
      const { fixture, host } = await render({ getMyTrainingToday: read });
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);

      const back = await leaveAndReturn(fixture);
      expect(() => field(back.host, 'Actual repetitions')).toThrow();
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('keeps the note’s words through a route change, with its fold open again', async () => {
      const { fixture, host } = await render();
      await toggleFold(fixture, host, 'Note for your coach');
      fill(host, 'Workout note', 'Knee felt fine today.');
      await settle(fixture);

      const back = await leaveAndReturn(fixture);
      expect(field<HTMLTextAreaElement>(back.host, 'Workout note').value).toBe(
        'Knee felt fine today.',
      );
      const answer = TestBed.inject(UnsavedWork).confirmLeave();
      await settle(back.fixture);
      expect(textOf(dialog())).toContain(
        'Your note to your coach isn’t sent. If you leave now, it is lost.',
      );
      press(dialog()!, 'Stay');
      expect(await answer).toBe(false);
    });

    it('is asked by a workspace switch or a sign-out about a note not sent', async () => {
      const { fixture, host } = await render();
      await toggleFold(fixture, host, 'Note for your coach');
      fill(host, 'Workout note', 'Knee felt fine today.');
      await settle(fixture);

      const pending = TestBed.inject(UnsavedWork).confirmLeave();
      await settle(fixture);
      expect(textOf(dialog())).toContain(
        'Your note to your coach isn’t sent. If you leave now, it is lost.',
      );
      press(dialog()!, 'Leave without saving');
      expect(await pending).toBe(true);
      fixture.destroy();
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('has the browser ask before a reload drops typed work, and only then', async () => {
      const { fixture, host } = await render();
      const clean = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(clean);
      expect(clean.defaultPrevented).toBe(false);

      fill(host, 'Actual load', '62.5');
      await settle(fixture);
      const typed = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(typed);
      expect(typed.defaultPrevented).toBe(true);
    });

    it('guards the player’s route', () => {
      expect(trainingRoutes.find((route) => route.path === 'today')?.canDeactivate).toEqual([
        confirmBeforeLeaving,
      ]);
    });
  });

  it('starts the first set’s rest when a second set is ticked before it saved (WEA-11)', async () => {
    const first = new Subject<WorkoutSetSaveView>();
    const second = new Subject<WorkoutSetSaveView>();
    const record = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const restThenNone = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              sets: [
                set({ restSeconds: 120 }),
                set({
                  prescriptionId: 'prescription-2',
                  performanceId: 'performance-2',
                  position: 2,
                  restSeconds: null,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host } = await render({ recordMyTrainingSet: record }, restThenNone);
    const cards = host.querySelectorAll<HTMLElement>('.set-card');
    press(cards[0], 'Log set');
    press(cards[1], 'Log set');
    await settle(fixture);

    first.next(saved());
    first.complete();
    await settle(fixture);
    second.next(saved({ setPerformanceId: 'performance-2', executionVersion: 5 }));
    second.complete();
    await settle(fixture);

    expect(record).toHaveBeenCalledTimes(2);
    expect(query(host, '[role="timer"]').textContent).toContain('2:00');
  });

  describe('the clock (UIQ-1)', () => {
    it('shows the time a finished workout took, not the time since it started', async () => {
      const done = day({
        workouts: [
          workout({
            status: 'Completed',
            startedAtUtc: '2026-08-25T10:00:00Z',
            durationSeconds: 1925,
          }),
        ],
      });
      const { host } = await render({}, done);
      expect(textOf(query(host, '.clock'))).toBe('Workout took 32:05');
    });

    it('turns to the summary’s time once the workout is finished here', async () => {
      const running = day({
        workouts: [workout({ startedAtUtc: new Date(Date.now() - 600_000).toISOString() })],
      });
      const { fixture, host } = await render({ completeMyWorkout: finishedWith() }, running);
      expect(textOf(query(host, '.clock'))).toMatch(/^Workout time 10:0\d$/);

      press(host, 'Log set');
      await settle(fixture);
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(textOf(query(host, '.clock'))).toBe('Workout took 50:00');
    });

    it('shows no clock for a finished workout whose time is not known', async () => {
      const { host } = await render({}, day({ workouts: [workout({ status: 'Completed' })] }));
      expect(host.querySelector('.clock')).toBeNull();
    });

    /** Upcoming's read in a zone, with a workout left open on an earlier day (TRN-040) in its own zone, or none. */
    function upcomingWith(
      started: ClientWorkoutView | null,
      ownZone: string,
      upcomingZone: string,
    ) {
      return vi.fn(() =>
        of({
          isAllowed: true,
          accessReason: 'Granted',
          localDate: '2026-08-25',
          timeZoneId: upcomingZone,
          hasAssignedProgram: true,
          hasVisibleSessions: true,
          searchThrough: '2026-11-23',
          nextSession: null,
          unfinishedWorkouts: started
            ? [{ date: '2026-08-24', timeZoneId: ownZone, workout: started, hasMoreNotes: false }]
            : [],
          nextSkip: null,
          todayCoverage: null,
        }),
      );
    }

    async function finishShown(fixture: ComponentFixture<TodayTraining>, host: HTMLElement) {
      press(host, 'Log set');
      await settle(fixture);
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      return query<HTMLElement>(host, '.finish-summary');
    }

    it('shows no time for a workout started on an earlier day, its "Started for" saying enough (CX47c2, L332)', async () => {
      // 08:00 UTC on 24 August is 11:00 that day in Beirut, a day before the read's 25 August.
      const earlier = workout({ sessionId: 'yesterday', startedAtUtc: '2026-08-24T08:00:00Z' });
      const { host } = await render(
        { getMyUpcomingTraining: upcomingWith(earlier, 'Asia/Beirut', 'Asia/Beirut') },
        day({ workouts: [] }),
      );
      expect(host.textContent).toContain('Started for Mon 24 Aug');
      expect(host.querySelector('.clock')).toBeNull();
    });

    it('reads the start on the listed workout’s own clock before Upcoming’s (CX47c2)', async () => {
      // 21:30 UTC on 24 August is 00:30 on the 25th in Beirut: today on the workout's clock, not on UTC's.
      const late = workout({ sessionId: 'yesterday', startedAtUtc: '2026-08-24T21:30:00Z' });
      const { host } = await render(
        { getMyUpcomingTraining: upcomingWith(late, 'Asia/Beirut', 'UTC') },
        day({ workouts: [] }),
      );
      expect(textOf(query(host, '.clock'))).toMatch(/^Workout time \d+:\d\d$/);
    });

    it('shows no "Workout took" for a finished workout that started on an earlier day (CX47c2)', async () => {
      const done = day({
        workouts: [
          workout({
            status: 'Completed',
            startedAtUtc: '2026-08-23T10:00:00Z',
            durationSeconds: 134540,
          }),
        ],
      });
      const { host } = await render({}, done);
      expect(host.querySelector('.clock')).toBeNull();
      expect(host.textContent).not.toContain('Workout took');
    });

    it('draws a coach’s space’s tiles with no time tile after a workout started on an earlier day (CX47c2)', async () => {
      const earlier = workout({ sessionId: 'yesterday', startedAtUtc: '2026-08-24T08:00:00Z' });
      const { fixture, host } = await render(
        {
          getMyUpcomingTraining: upcomingWith(earlier, 'Asia/Beirut', 'Asia/Beirut'),
          completeMyWorkout: finishedWith({ durationSeconds: 134540 }),
        },
        day({ workouts: [] }),
      );
      const summary = await finishShown(fixture, host);
      expect(summary.querySelector('[data-stat="time"]')).toBeNull();
      expect(textOf(query(summary, '.summary-stats > div:first-child strong'))).toBe('1 / 1');
      expect(summary.textContent).not.toContain('2242:20');
      expect(host.querySelector('.clock')).toBeNull();
    });

    it('starts the house’s one line at its sets after a workout started on an earlier day (CX47c2)', async () => {
      // A workout of today's read started two days before, in Upcoming's zone.
      const started = workout({ startedAtUtc: '2026-08-23T08:00:00Z' });
      const { fixture, host } = await render(
        {
          getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))),
          getMyUpcomingTraining: upcomingWith(null, 'Asia/Beirut', 'Asia/Beirut'),
          completeMyWorkout: finishedWith({ durationSeconds: 134540 }),
        },
        day({ workouts: [started] }),
        signal<string | null>('tenant-1'),
        accountUnit(),
        HOUSE,
      );
      expect(host.querySelector('.clock')).toBeNull();
      const summary = await finishShown(fixture, host);
      expect(textOf(query(summary, '.finish-line'))).toBe('1 set · 1 move');
    });

    it('keeps the clock and the summary’s time of a workout started today (CX47c2)', async () => {
      const today = workout({ startedAtUtc: '2026-08-25T06:00:00Z' });
      const { fixture, host } = await render(
        {
          getMyUpcomingTraining: upcomingWith(null, 'Asia/Beirut', 'Asia/Beirut'),
          completeMyWorkout: finishedWith(),
        },
        day({ workouts: [today] }),
      );
      expect(textOf(query(host, '.clock'))).toMatch(/^Workout time \d+:\d\d$/);
      const summary = await finishShown(fixture, host);
      expect(textOf(query(summary, '[data-stat="time"] strong'))).toBe('50:00');
      expect(textOf(query(host, '.clock'))).toBe('Workout took 50:00');
    });
  });

  describe('effort (CLIENT-5, CLIENT-9)', () => {
    it('logs reps left when that is how the client counts effort', async () => {
      const { fixture, host, api } = await render();
      await toggleFold(fixture, host, 'More options');
      fill(host, 'Actual RPE', '8');
      await settle(fixture);
      // One or the other is sent (STR-003): reps left typed after RPE takes its place.
      fill(host, 'Actual reps left', '1.5');
      await settle(fixture);
      expect(field(host, 'Actual RPE').value).toBe('');

      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ rpe: null, rir: 1.5 }),
      );
    });

    it('opens More options again on a refused effort, with the box and its reason (critique B2b)', async () => {
      const { fixture, host, api } = await render();
      await toggleFold(fixture, host, 'More options');
      fill(host, 'Actual RPE', '8.3');
      await settle(fixture);
      await toggleFold(fixture, host, 'More options', false);

      press(host, 'Log set');
      await settle(fixture);

      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(fold(host, 'More options').open).toBe(true);
      expect(field(host, 'Actual RPE').getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(query(host, '#training-error-summary'));
    });

    it('says the RPE range before the save, and sends nothing outside it', async () => {
      const { fixture, host, api } = await render();
      await toggleFold(fixture, host, 'More options');
      fill(host, 'Actual RPE', '8.3');
      await settle(fixture);
      const rpe = field(host, 'Actual RPE');
      expect(rpe.getAttribute('aria-invalid')).toBe('true');
      const hint = query(host, `#${rpe.getAttribute('aria-describedby')}`);
      expect(textOf(hint)).toBe('5 to 10, in half steps');
      expect(hint.classList).toContain('hint-wrong');

      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'RPE is a number from 5 to 10 in half steps, like 8 or 8.5.',
      );

      fill(host, 'Actual RPE', '8.5');
      await settle(fixture);
      expect(rpe.getAttribute('aria-invalid')).toBeNull();
      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ rpe: 8.5, rir: null }),
      );
    });

    it('says the range of reps left before the save', async () => {
      const { fixture, host, api } = await render();
      await toggleFold(fixture, host, 'More options');
      fill(host, 'Actual reps left', '6');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'Reps left is a number from 0 to 5 in half steps, like 2 or 1.5.',
      );
    });
  });

  describe('a set’s words (trainee fix plan CX03b2)', () => {
    /** The words a set's column head shows, Set to Reps. */
    const heads = (host: HTMLElement) =>
      Array.from(query(host, '.set-head').querySelectorAll('span'), textOf).filter(Boolean);
    /** The hint a box names as its description. */
    const hintOf = (host: HTMLElement, box: HTMLInputElement) =>
      textOf(query(host, `#${box.getAttribute('aria-describedby')}`));

    it('keeps a coach’s words for a coach’s client: Load, RPE and Reps left', async () => {
      const { fixture, host, api } = await render();

      expect(heads(host)).toEqual(['Set', 'Last time', 'Load', 'Reps']);
      expect(field(host, 'Load (kg)')).toBe(field(host, 'Actual load'));
      await toggleFold(fixture, host, 'More options');
      const rpe = field(host, 'RPE (optional)');
      const rir = field(host, 'Reps left (optional)');
      expect(rpe).toBe(field(host, 'Actual RPE'));
      expect(rir).toBe(field(host, 'Actual reps left'));
      expect(hintOf(host, rpe)).toBe('5 to 10, in half steps');
      expect(hintOf(host, rir)).toBe('0 to 5, in half steps');
      expect(host.textContent).not.toContain('How hard');

      fill(host, 'Actual RPE', '8.3');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'RPE is a number from 5 to 10 in half steps, like 8 or 8.5.',
      );
      fill(host, 'Actual reps left', '6');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'Reps left is a number from 0 to 5 in half steps, like 2 or 1.5.',
      );
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    });

    it('reads plain words in TB Gym’s own space, the same program set: Weight, How hard and Reps you had left', async () => {
      const { fixture, host, api } = await render(
        // A trainee of the house on one of TB Gym's programs (T3b).
        { getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))) },
        day(),
        signal<string | null>('tenant-1'),
        accountUnit(),
        HOUSE,
      );

      expect(heads(host)).toEqual(['Set', 'Last time', 'Weight', 'Reps']);
      expect(field(host, 'Weight (kg)')).toBe(field(host, 'Actual weight'));
      await toggleFold(fixture, host, 'More options');
      const rpe = field(host, 'How hard (optional)');
      const rir = field(host, 'Reps you had left (optional)');
      // Each box's name holds the words beside it (label in name).
      expect(rpe).toBe(field(host, 'How hard'));
      expect(rir).toBe(field(host, 'Reps you had left'));
      expect(hintOf(host, rpe)).toBe('RPE, 5 to 10 in half steps');
      expect(hintOf(host, rir)).toBe('0 to 5, in half steps');
      expect(
        host.querySelector('[aria-label="Actual load"], [aria-label="Actual RPE"]'),
      ).toBeNull();

      fill(host, 'How hard', '8.3');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'How hard is a number from 5 to 10 in half steps, like 8 or 8.5.',
      );
      fill(host, 'Reps you had left', '6');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(textOf(query(host, '#training-error-summary'))).toBe(
        'Reps you had left is a number from 0 to 5 in half steps, like 2 or 1.5.',
      );
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();

      fill(host, 'Reps you had left', '1.5');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({ rpe: null, rir: 1.5 }),
      );
    });
  });

  it('calls the summary’s volume what was lifted, as Training does (CLIENT-5)', async () => {
    const { fixture, host } = await render({
      completeMyWorkout: finishedWith({
        volume: [{ unit: 'Kilogram', loadTimesRepetitions: 2187.5 }],
      }),
    });
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const lifted = Array.from(host.querySelectorAll('.summary-stats > div')).find(
      (stat) => textOf(stat.querySelector('span')) === 'kg lifted',
    );
    expect(textOf(lifted?.querySelector('strong'))).toBe('2,187.5');
    expect(host.textContent).not.toContain('× reps');
  });
});

/**
 * Notes plan N6a, TRN-029 v2: a last time + step set counts only with the reps the client did
 * (decision 22), so its reps box starts empty and ✓ asks for them before anything is sent.
 */
describe('TodayTraining, a last time + step set', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** A lateral raise of 10 reps, 7 kg to start and 2 kg a step, done at 5 kg × 12 last time. */
  function stepDay(
    workoutChanges: Partial<ClientWorkoutView> = {},
    setChanges: Partial<ClientSetView> = {},
  ): ClientTrainingDayResult {
    return day({
      workouts: [
        workout({
          exercises: [
            exercise({
              prescribedExerciseName: 'Lateral raise',
              actualExerciseName: 'Lateral raise',
              previousPerformance: {
                date: '2026-08-18',
                bestLoad: 5,
                unit: 'Kilogram',
                repetitions: 12,
                rpe: null,
                sets: [{ position: 1, repetitions: 12, load: 5, loadUnit: 'Kilogram', rpe: null }],
              },
              sets: [
                set({
                  prescribedRepetitionsMinimum: 10,
                  prescribedRepetitionsMaximum: 10,
                  prescribedLoad: 7,
                  loadStrategy: 'LastTimeStep',
                  loadStep: 2,
                  prescribedTargetRpe: null,
                  ...setChanges,
                }),
              ],
            }),
          ],
          ...workoutChanges,
        }),
      ],
    });
  }

  const raiseSaved = () =>
    saved({ actualRepetitions: 10, actualLoad: 7, actualRpe: null, clientNote: null });

  it('starts the reps box empty and the weight at the coach’s, with last time beside it', async () => {
    const { host } = await render({}, stepDay());

    // Neither the coach's 10 nor last time's 12.
    expect(field(host, 'Actual repetitions').value).toBe('');
    expect(field(host, 'Actual load').value).toBe('7');
    expect(textOf(query(host, '.set-previous'))).toBe('Last time 5 kg × 12');
    // The Target line is the client's as before; the step is the coach's (decision 21).
    const target = textOf(query(host, '.prescription'));
    expect(target).toContain('Target: 10 reps · 7 kg');
    expect(target).not.toMatch(/last time|\+/i);
    // Nothing is asked until ✓ asks it.
    expect(field(host, 'Actual repetitions').getAttribute('aria-invalid')).toBeNull();
  });

  it('starts the reps box empty before the workout is started too', async () => {
    const { host } = await render(
      {},
      stepDay(
        { workoutExecutionId: null, status: null, executionVersion: null },
        { performanceId: null },
      ),
    );

    expect(field(host, 'Actual repetitions').value).toBe('');
    expect(field(host, 'Actual repetitions').disabled).toBe(true);
    expect(field(host, 'Actual load').value).toBe('7');
  });

  it('asks for the reps before ✓ sends anything, and nothing waits on that set', async () => {
    const sound = vi.spyOn(RestClock.prototype, 'prepareSound');
    const { fixture, host, api } = await render({}, stepDay());
    document.body.append(host);

    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    const summary = query(host, '#training-error-summary');
    expect(textOf(summary)).toBe('Type your reps first.');
    expect(document.activeElement).toBe(summary);
    const error = query(host, '.set-card .player-error');
    expect(textOf(error)).toBe('Type your reps first.');
    const reps = field(host, 'Actual repetitions');
    expect(reps.getAttribute('aria-invalid')).toBe('true');
    expect(error.id).not.toBe('');
    expect(reps.getAttribute('aria-describedby')).toBe(error.id);
    // No rest starts, nor its tone, for a set not logged.
    expect(host.querySelector('[role="timer"]')).toBeNull();
    expect(sound).not.toHaveBeenCalled();
    // The set is untouched: Finish opens its question, and leaving asks nothing.
    expect(button(host, 'Log set').disabled).toBe(false);
    press(host, 'Finish workout');
    await settle(fixture);
    expect(host.textContent).not.toContain('haven’t logged');
    expect(textOf(dialog())).toContain('0 of 1 sets logged');
    expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
  });

  it('logs the set once the reps are typed, at the coach’s starting weight', async () => {
    const sound = vi.spyOn(RestClock.prototype, 'prepareSound');
    const { fixture, host, api } = await render(
      { recordMyTrainingSet: vi.fn(() => of(raiseSaved())) },
      stepDay(),
    );
    press(host, 'Log set');
    await settle(fixture);

    fill(host, 'Actual repetitions', '10');
    await settle(fixture);
    // A number in the box ends the mark on it; the words stay until the next ✓.
    expect(field(host, 'Actual repetitions').getAttribute('aria-invalid')).toBeNull();
    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledTimes(1);
    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({
        repetitions: 10,
        load: 7,
        loadUnit: 'Kilogram',
        isCompleted: true,
      }),
    );
    expect(sound).toHaveBeenCalledTimes(1);
    expect(textOf(query(host, '#training-error-summary'))).toBe('');
    expect(host.querySelector('.set-card .player-error')).toBeNull();
    expect(host.textContent).toContain('Set saved.');
    expect(query(host, '[role="timer"]').textContent).toContain('2:00');
  });

  it('takes 0 from the − stepper as reps done (decision 22)', async () => {
    const { fixture, host, api } = await render({}, stepDay());

    query<HTMLButtonElement>(host, 'button[aria-label="One rep less"]').click();
    await settle(fixture);
    expect(field(host, 'Actual repetitions').value).toBe('0');
    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ repetitions: 0, load: 7 }),
    );
  });

  it('asks nothing of a set with another weight choice, whose reps the client emptied', async () => {
    const { fixture, host, api } = await render();

    fill(host, 'Actual repetitions', '');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ repetitions: null, load: 60 }),
    );
    expect(host.textContent).not.toContain('Type your reps first.');
  });
});

/**
 * Notes plan N6c (STR-020): a weight the coach applied from where the lift stood comes with one line saying why,
 * under the lift's "Last time" and outside the sets, from the day's own date. The Target line stays as it was.
 */
describe('TodayTraining, a weight the coach applied', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** The lateral raise at 7 kg, last time 5 kg × 12 on Tue 18 Aug; today is Tue 25 Aug. */
  function appliedDay(changes: Partial<ClientExerciseView> = {}): ClientTrainingDayResult {
    return day({
      workouts: [
        workout({
          workoutExecutionId: null,
          status: null,
          executionVersion: null,
          exercises: [
            exercise({
              prescribedExerciseName: 'Lateral raise',
              actualExerciseName: 'Lateral raise',
              sets: [
                set({
                  performanceId: null,
                  prescribedRepetitionsMinimum: 12,
                  prescribedRepetitionsMaximum: 12,
                  prescribedLoad: 7,
                  loadStrategy: 'LastTimeStep',
                  loadStep: 2,
                }),
              ],
              weightNote: weightNote({
                increases: [2],
                lastTimeDay: '2026-08-18',
                workingSets: 1,
                repetitionsAsked: 12,
              }),
              ...changes,
            }),
          ],
        }),
      ],
    });
  }

  it('says why the weight went up, under Last time and outside the sets', async () => {
    const { host } = await render({}, appliedDay());

    const note = query(host, '.weight-note');
    expect(textOf(note)).toBe('Up 2 kg · 1 × 12 done on Tue 18 Aug');
    expect(textOf(note.querySelector('strong'))).toBe('Up 2 kg');
    expect(note.closest('.set-card')).toBeNull();
    // The Target line keeps the client's own words (decision 21).
    expect(textOf(query(host, '.prescription'))).toContain('Target: 12 reps · 7 kg');
    expect(textOf(query(host, '.prescription'))).not.toMatch(/Up|last time|\+/i);
  });

  it('says why last time’s weight was kept', async () => {
    const { host } = await render(
      {},
      appliedDay({
        weightNote: weightNote({
          move: 'SameAsLastTime',
          increases: [],
          lastTimeDay: '2026-08-18',
          workingSets: 1,
          repetitionsAsked: 12,
          reason: standingReason({
            kind: 'RepsShort',
            day: '2026-08-18',
            setNumber: 1,
            repetitions: 11,
            repetitionsAsked: 12,
          }),
        }),
      }),
    );

    expect(textOf(query(host, '.weight-note'))).toBe(
      'Same weight as last time · set 1 reached 11 of 12 on Tue 18 Aug',
    );
  });

  it('says nothing on a swap, nor without a weight the coach applied', async () => {
    const swapped = await render(
      {},
      appliedDay({
        wasSubstituted: true,
        actualExerciseId: 'exercise-9',
        actualExerciseName: 'Cable raise',
      }),
    );
    expect(swapped.host.querySelector('.weight-note')).toBeNull();
    TestBed.resetTestingModule();

    const plain = await render({}, appliedDay({ weightNote: null }));
    expect(plain.host.querySelector('.weight-note')).toBeNull();
  });
});

/**
 * Notes plan N9b4: the shown exercise's demo plays like a GIF under its name, muted, looping and small,
 * with its own pause, for a coach's client as for a trainee. Watch demo still opens it bigger.
 */
describe('TodayTraining, the exercise’s demo as a clip', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    // After the player is gone, so the clip letting go of its video still meets the stubs.
    vi.restoreAllMocks();
  });

  /** jsdom's <video> neither loads nor plays (`play()` answers undefined): it answers as a browser does. */
  function stubVideo() {
    return {
      play: vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockImplementation(() => Promise.resolve()),
      pause: vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined),
      load: vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined),
    };
  }

  /** The server's batch grant: a clip or a picture by its id (a workout names its demos by id alone). */
  const batchGrant = () =>
    vi.fn((ids: readonly string[]) =>
      of({
        items: ids.map((id) => ({
          assetId: id,
          kind: id.startsWith('photo') ? ('Image' as const) : ('Video' as const),
          source: 'Upload' as const,
          contentType: id.startsWith('photo') ? 'image/jpeg' : 'video/webm',
          url: `/api/media/${id}/content`,
          expiresAtUtc: '2026-08-25T11:00:00Z',
          downloadAllowed: false,
        })),
      }),
    );

  /** Lower A: Back squat with a clip and a picture, then Walking lunge with no demo. */
  function demoDay(): ClientTrainingDayResult {
    return day({
      workouts: [
        workout({
          exercises: [
            exercise({ mediaAssetIds: ['clip-squat', 'photo-squat'] }),
            exercise({
              prescriptionId: 'prescription-2',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-2',
              prescribedExerciseName: 'Walking lunge',
              actualExerciseId: 'exercise-2',
              actualExerciseName: 'Walking lunge',
              sets: [set({ prescriptionId: 'prescription-3', performanceId: 'performance-3' })],
            }),
          ],
        }),
      ],
    });
  }

  it('draws the shown exercise’s demo under its name and before its sets, and none for an exercise without one', async () => {
    const batch = batchGrant();
    const { fixture, host } = await render({ createMediaAccessBatch: batch }, demoDay());

    const clip = query<HTMLElement>(host, '.workout-exercise app-demo-clip.exercise-clip');
    expect(query(host, '.workout-exercise header.exercise-heading').nextElementSibling).toBe(clip);
    expect(
      clip.compareDocumentPosition(query(host, '.set-card')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Not a thumbnail in a list: named for assistive technology, with its own control.
    expect(clip.getAttribute('aria-hidden')).toBeNull();
    // Nothing is asked for before it is seen; jsdom never sees it, so it waits for a press.
    expect(batch).not.toHaveBeenCalled();
    expect(button(host, 'Play the demo').disabled).toBe(false);
    // Watch demo stays, one button a demo, for the bigger view with the browser's controls.
    expect(button(host, 'Watch demo 1').disabled).toBe(false);
    expect(button(host, 'Watch demo 2').disabled).toBe(false);

    press(host, 'Next exercise →');
    await settle(fixture);

    expect(textOf(query(host, '.workout-exercise h2'))).toBe('Walking lunge');
    expect(host.querySelector('app-demo-clip')).toBeNull();
    expect(host.textContent).not.toContain('Watch demo');
    expect(batch).not.toHaveBeenCalled();
  });

  /**
   * A swap changes the exercise's name, never its demos: they stay the prescribed one's. A clip would
   * loop that movement under the swapped-in name, so a swapped exercise shows none; Watch demo stays.
   */
  it('draws no clip once the exercise is swapped, and keeps Watch demo for its demos', async () => {
    stubVideo();
    const squat = (swapped: boolean) =>
      day({
        workouts: [
          workout({
            exercises: [
              exercise({
                mediaAssetIds: ['clip-squat', 'photo-squat'],
                modificationPolicy: 'CoachApprovedSwap',
                alternatives: [{ exerciseId: 'exercise-2', name: 'Goblet squat' }],
                ...(swapped
                  ? {
                      wasSubstituted: true,
                      actualExerciseId: 'exercise-2',
                      actualExerciseName: 'Goblet squat',
                    }
                  : {}),
              }),
            ],
          }),
        ],
      });
    let swapped = false;
    const batch = batchGrant();
    const { fixture, host, api } = await render(
      { createMediaAccessBatch: batch, getMyTrainingToday: vi.fn(() => of(squat(swapped))) },
      squat(false),
    );

    // Not swapped: the prescribed exercise's clip, named for it.
    const clip = query<HTMLElement>(host, '.workout-exercise app-demo-clip.exercise-clip');
    press(host, 'Play the demo');
    await settle(fixture);
    expect(query(clip, 'video').getAttribute('aria-label')).toBe('How to do Back squat');

    swapped = true;
    press(host, 'Swap exercise');
    await settle(fixture);
    press(menuList(), 'Goblet squat');
    await settle(fixture);

    expect(api.substituteMyTrainingExercise).toHaveBeenCalledWith(
      'execution-1',
      'exercise-performance-1',
      { exerciseId: 'exercise-2', version: 3 },
    );
    expect(textOf(query(host, '.workout-exercise h2'))).toBe('Goblet squat');
    expect(host.textContent).toContain('Prescribed: Back squat');
    expect(host.querySelector('app-demo-clip')).toBeNull();
    expect(host.querySelector('[aria-label="How to do Goblet squat"]')).toBeNull();
    // The demos the coach gave the prescribed exercise, behind Watch demo as before the clip.
    expect(button(host, 'Watch demo 1').disabled).toBe(false);
    expect(button(host, 'Watch demo 2').disabled).toBe(false);
  });

  it('draws a swapped exercise with no clip from the first read, and an unswapped one with its clip', async () => {
    const batch = batchGrant();
    const swappedFirst = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              mediaAssetIds: ['clip-squat'],
              wasSubstituted: true,
              actualExerciseId: 'exercise-9',
              actualExerciseName: 'Hack squat',
            }),
            exercise({
              prescriptionId: 'prescription-2',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-2',
              prescribedExerciseName: 'Walking lunge',
              actualExerciseId: 'exercise-2',
              actualExerciseName: 'Walking lunge',
              mediaAssetIds: ['clip-lunge'],
              sets: [set({ prescriptionId: 'prescription-3', performanceId: 'performance-3' })],
            }),
          ],
        }),
      ],
    });
    const { fixture, host } = await render({ createMediaAccessBatch: batch }, swappedFirst);

    expect(textOf(query(host, '.workout-exercise h2'))).toBe('Hack squat');
    expect(host.querySelector('app-demo-clip')).toBeNull();
    expect(button(host, 'Watch demo 1').disabled).toBe(false);

    press(host, 'Next exercise →');
    await settle(fixture);

    expect(textOf(query(host, '.workout-exercise h2'))).toBe('Walking lunge');
    expect(host.querySelector('.workout-exercise app-demo-clip.exercise-clip')).not.toBeNull();
    expect(button(host, 'Watch demo 1').disabled).toBe(false);
    expect(batch).not.toHaveBeenCalled();
  });

  it('asks a workout’s demos together on a press, and plays its video muted and looping, with a pause', async () => {
    const media = stubVideo();
    const batch = batchGrant();
    const { fixture, host } = await render({ createMediaAccessBatch: batch }, demoDay());
    const refresh = vi.mocked(TestBed.inject(CsrfService).refresh);
    expect(refresh).not.toHaveBeenCalled();

    press(host, 'Play the demo');
    await settle(fixture);

    // The workout names its demos by id alone: both asked at once, after the antiforgery read.
    expect(batch).toHaveBeenCalledExactlyOnceWith(['clip-squat', 'photo-squat']);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(batch.mock.invocationCallOrder[0]);
    const clip = query<HTMLElement>(host, 'app-demo-clip.exercise-clip');
    const video = query<HTMLVideoElement>(clip, 'video');
    expect(video.getAttribute('src')).toBe('/api/media/clip-squat/content');
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.playsInline).toBe(true);
    // Small and plain: its own pause is the control, not the browser's.
    expect(video.hasAttribute('controls')).toBe(false);
    expect(video.getAttribute('aria-label')).toBe('How to do Back squat');
    expect(media.play).toHaveBeenCalled();
    expect(query(clip, 'button[data-clip-toggle]')).toBeTruthy();
  });
});

/** Trainee fix plan T3b: a program's workout in the words of who reads it (D11, E15). */
describe('TodayTraining, a program’s workout in the words of who reads it (T3b)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  const asTrainee = () => ({
    getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))),
  });
  const asMax = () => ({
    getSelfProfile: vi.fn(() =>
      of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
    ),
  });
  const unread = () => ({
    getSelfProfile: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 }))),
  });
  const note = (authorRole: 'Coach' | 'Client', text: string) => ({
    id: `note-${authorRole}`,
    exercisePerformanceId: null,
    authorUserId: `${authorRole}-user`,
    authorRole,
    text,
    createdAtUtc: '2026-08-25T10:30:00Z',
  });
  const noted = () =>
    day({
      workouts: [
        workout({ notes: [note('Client', 'Felt strong.'), note('Coach', 'Nice depth.')] }),
      ],
    });
  const swappable = () =>
    day({
      workouts: [
        workout({
          exercises: [
            exercise({
              modificationPolicy: 'CoachApprovedSwap',
              alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
            }),
          ],
        }),
      ],
    });
  const authors = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('.note-history strong')).map((author) => textOf(author));

  it('tells a trainee their note is kept with the workout and nobody at TB Gym is told (D11)', async () => {
    const { fixture, host, api } = await render(asTrainee());
    expect(api.getSelfProfile).toHaveBeenCalledTimes(1);

    await toggleFold(fixture, host, 'More options');
    expect(field(host, 'Note (optional)')).toBeTruthy();
    expect(host.textContent).not.toContain('Note for your coach');
    await toggleFold(fixture, host, 'Workout note');
    const hint = query<HTMLElement>(host, '.note-hint');
    expect(textOf(hint)).toBe('Kept with this workout. Nobody at TB Gym is told.');
    expect(field<HTMLTextAreaElement>(host, 'Workout note').getAttribute('aria-describedby')).toBe(
      hint.id,
    );
    fill(host, 'Workout note', 'Knee felt fine today.');
    await settle(fixture);

    const answer = TestBed.inject(UnsavedWork).confirmLeave();
    await settle(fixture);
    expect(textOf(dialog())).toContain(
      'Your workout note isn’t saved. If you leave now, it is lost.',
    );
    press(dialog()!, 'Stay');
    expect(await answer).toBe(false);

    press(host, 'Save note');
    await settle(fixture);
    expect(api.addWorkoutNote).toHaveBeenCalledWith('execution-1', {
      exercisePerformanceId: null,
      text: 'Knee felt fine today.',
    });
    expect(textOf(query(host, '.save-status'))).toBe('Note saved.');
    // The write read the day again, and nobody was asked again who reads it.
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
  });

  it('says a trainee’s loads are the program’s, and names TB Gym on its notes', async () => {
    const { fixture, host } = await render(asTrainee(), noted());

    expect(authors(host)).toEqual(['You', 'TB Gym']);
    field(host, 'lb').click();
    await settle(fixture);
    expect(textOf(query(host, '.unit-note'))).toBe(
      'This program’s loads are in kg. Type what you lift in lb.',
    );
  });

  it('offers a trainee the lift the program lists, never one a coach prescribed', async () => {
    const { fixture, host } = await render(asTrainee(), swappable());

    press(host, 'Swap exercise');
    await settle(fixture);
    expect(
      button(menuList(), 'Back squatThe one the program lists').getAttribute('aria-current'),
    ).toBe('true');
    expect(menuList().textContent).not.toContain('coach');
  });

  it('says what is true for anyone while who reads is unknown, with no line about who is told', async () => {
    const { fixture, host } = await render(unread(), noted());

    expect(authors(host)).toEqual(['You', 'Coach']);
    expect(host.textContent).not.toContain('Note for your coach');
    await toggleFold(fixture, host, 'Workout note');
    expect(host.querySelector('.note-hint')).toBeNull();
    expect(
      field<HTMLTextAreaElement>(host, 'Workout note').getAttribute('aria-describedby'),
    ).toBeNull();
    expect(button(host, 'Save note').disabled).toBe(true);
    field(host, 'lb').click();
    await settle(fixture);
    expect(textOf(query(host, '.unit-note'))).toBe(
      'This program’s loads are in kg. Type what you lift in lb.',
    );
  });

  it('keeps a trainee Max coaches on the coach’s words for a program’s workout', async () => {
    const { fixture, host } = await render(asMax(), noted());

    expect(authors(host)).toEqual(['You', 'Coach']);
    await toggleFold(fixture, host, 'Note for your coach');
    expect(button(host, 'Send note').disabled).toBe(true);
    expect(host.querySelector('.note-hint')).toBeNull();
    fill(host, 'Workout note', 'Knee felt fine today.');
    await settle(fixture);
    const answer = TestBed.inject(UnsavedWork).confirmLeave();
    await settle(fixture);
    expect(textOf(dialog())).toContain(
      'Your note to your coach isn’t sent. If you leave now, it is lost.',
    );
    press(dialog()!, 'Leave without saving');
    expect(await answer).toBe(true);
  });

  it('names each set and each note’s author in words a translation can reach (E15)', async () => {
    const { host } = await render({}, noted());

    expect(query(host, '.set-card').getAttribute('aria-label')).toBe('Set 1');
    expect(authors(host)).toEqual(['You', 'Coach']);
  });

  it('says why Training is closed in the words of who reads it, asking even then', async () => {
    const closed = day({ isAllowed: false, accessReason: 'RelationshipBlocked', workouts: [] });
    const trainee = await render(asTrainee(), closed);
    expect(trainee.api.getSelfProfile).toHaveBeenCalledTimes(1);
    expect(textOf(query(trainee.host, 'app-empty-state p'))).toBe('TB Gym has paused your access.');
    TestBed.resetTestingModule();

    const client = await render({}, closed);
    expect(textOf(query(client.host, 'app-empty-state p'))).toBe(
      'Your coach has paused your access.',
    );
    TestBed.resetTestingModule();

    const unknown = await render(unread(), closed);
    expect(textOf(query(unknown.host, 'app-empty-state p'))).toBe('Your access is paused.');
  });
});

/**
 * Trainee fix plan T5a changed the player of a workout of one's own; a program's workout, a coach's
 * client's, keeps how it logs, opens and finishes. Only the one accent at the end of an exercise is
 * shared (item 6).
 */
describe('TodayTraining, a program’s workout through the player’s basics (trainee fix plan T5a)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Back squat, then Row, each with one set. */
  function twoExercises(squat: Partial<ClientSetView> = {}): ClientTrainingDayResult {
    return day({
      workouts: [
        workout({
          exercises: [
            exercise({ sets: [set(squat)] }),
            exercise({
              prescriptionId: 'prescription-row',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-3',
              prescribedExerciseName: 'Row',
              actualExerciseId: 'exercise-3',
              actualExerciseName: 'Row',
              sets: [
                set({ prescriptionId: 'prescription-row-1', performanceId: 'performance-row-1' }),
              ],
            }),
          ],
        }),
      ],
    });
  }

  const shown = (host: HTMLElement) => [
    textOf(query(host, '.workout-exercise .eyebrow')),
    textOf(query(host, '.workout-exercise h2')),
  ];
  const actions = (host: HTMLElement) =>
    Array.from(host.querySelectorAll('.player-actions button')).map((item) => textOf(item));

  it('keeps its finish screen: SESSION COMPLETE, the session’s name and n / m', async () => {
    const { fixture, host } = await render({ completeMyWorkout: finishedWith() });
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const summary = query<HTMLElement>(host, '.finish-summary');
    expect(Array.from(summary.querySelectorAll(':scope > p')).map((line) => textOf(line))).toEqual([
      'SESSION COMPLETE',
      'Lower A',
    ]);
    expect(query(summary, ':scope > p').classList).toContain('eyebrow');
    expect(textOf(query(summary, 'h2'))).toBe('Workout done.');
    expect(textOf(query(summary, '[data-stat="sets"] strong'))).toBe('1 / 1');
  });

  it('lists a first program workout’s starting line, keeping SESSION COMPLETE and n / m, with no records tile (CX04)', async () => {
    const { fixture, host } = await render({
      completeMyWorkout: finishedWith({
        startingLines: [
          {
            exerciseId: 'exercise-1',
            exerciseName: 'Back squat',
            unit: 'Kilogram',
            setCount: 1,
            repetitions: 6,
            load: 100,
          },
        ],
      }),
    });
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const summary = query<HTMLElement>(host, '.finish-summary');
    expect(textOf(query(summary, '.eyebrow'))).toBe('SESSION COMPLETE');
    expect(textOf(query(summary, '[data-stat="sets"] strong'))).toBe('1 / 1');
    // A first log is said, never counted as a record: no "0 records" tile.
    expect(summary.querySelector('[data-stat="records"]')).toBeNull();
    expect(Array.from(summary.querySelectorAll('h3')).map((heading) => textOf(heading))).toEqual([
      'Your starting line',
    ]);
    expect(
      Array.from(summary.querySelectorAll('.start-list li')).map((row) => textOf(row)),
    ).toEqual(['Back squat 1 set · 100 kg × 6']);
    expect(textOf(query(summary, '.start-next'))).toBe('Next time, these are the numbers to beat.');
    // Nothing is marked or shared for it.
    expect(summary.querySelector('.pr-mark')).toBeNull();
    expect(summary.querySelector('app-share-teaser')).toBeNull();
  });

  it('in TB Gym’s own space says one line, counts the starting line and names the program’s next session (CX14d)', async () => {
    const { fixture, host } = await render(
      {
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))),
        completeMyWorkout: finishedWith({
          durationSeconds: 4330,
          startingLines: [
            {
              exerciseId: 'exercise-1',
              exerciseName: 'Back squat',
              unit: 'Kilogram',
              setCount: 1,
              repetitions: 6,
              load: 100,
            },
          ],
          next: { date: '2026-09-03', name: 'Lower B', letter: null },
          cameBack: false,
        }),
      },
      day(),
      signal<string | null>('tenant-1'),
      accountUnit(),
      HOUSE,
    );
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const summary = query<HTMLElement>(host, '.finish-summary');
    // A program's session keeps its eyebrow and its name; its day is the session's, never "Day A".
    expect(Array.from(summary.querySelectorAll(':scope > p')).map((line) => textOf(line))).toEqual([
      'SESSION COMPLETE',
      'Lower A',
      '1 h 12 min · 1 set · 1 move',
      'Next time, these are the numbers to beat.',
      'Next: Thu 3 Sep · Lower B',
    ]);
    expect(textOf(query(summary, 'h2'))).toBe('Workout done.');
    expect(summary.querySelector('.summary-stats, [data-stat]')).toBeNull();
    expect(textOf(query(summary, 'h3'))).toBe('Your starting line: 1 move, 1 set.');
    expect(summary.querySelector('[data-came-back]')).toBeNull();
    // A program's follower is never asked their days a week.
    expect(summary.querySelector('app-finish-days')).toBeNull();
  });

  it('keeps a coach’s client’s tiles and heading, and says nothing of what comes next (CX14d)', async () => {
    const { fixture, host } = await render({
      completeMyWorkout: finishedWith({
        startingLines: [
          {
            exerciseId: 'exercise-1',
            exerciseName: 'Back squat',
            unit: 'Kilogram',
            setCount: 1,
            repetitions: 6,
            load: 100,
          },
        ],
        starterLetter: 'A',
        next: { date: '2026-08-27', name: 'Lower B', letter: null },
        cameBack: true,
      }),
    });
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const summary = query<HTMLElement>(host, '.finish-summary');
    expect(textOf(query(summary, 'h2'))).toBe('Workout done.');
    expect(textOf(query(summary, '[data-stat="sets"] strong'))).toBe('1 / 1');
    expect(textOf(query(summary, 'h3'))).toBe('Your starting line');
    expect(
      summary.querySelector('.finish-line, [data-finish-next], [data-came-back], app-finish-days'),
    ).toBeNull();
  });

  it('says "1 record" and "2 records", the word agreeing with its number, and lists records before starting lines (CX04)', async () => {
    const squat = personalRecord();
    const row = { ...personalRecord(), setPerformanceId: 'record-row', exerciseName: 'Row' };
    const finishWith = async (records: (typeof squat)[]) => {
      const { fixture, host } = await render({
        completeMyWorkout: finishedWith({
          personalRecords: records,
          startingLines: [
            {
              exerciseId: 'exercise-9',
              exerciseName: 'Push-up',
              unit: null,
              setCount: 2,
              repetitions: 12,
              load: null,
            },
          ],
        }),
      });
      press(host, 'Log set');
      await settle(fixture);
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      return query<HTMLElement>(host, '.finish-summary');
    };

    const one = await finishWith([squat]);
    expect(textOf(query(one, '[data-stat="records"] strong'))).toBe('1');
    expect(textOf(query(one, '[data-stat="records"] span'))).toBe('record');
    expect(Array.from(one.querySelectorAll('h3')).map((heading) => textOf(heading))).toEqual([
      'New records',
      'Your starting line',
    ]);
    expect(textOf(query(one, '.start-list li'))).toBe('Push-up 2 sets · best 12 reps');
    document.body.replaceChildren();
    TestBed.resetTestingModule();

    const two = await finishWith([squat, row]);
    expect(textOf(query(two, '[data-stat="records"] strong'))).toBe('2');
    expect(textOf(query(two, '[data-stat="records"] span'))).toBe('records');
  });

  it('gives "Workout done." focus once the summary replaces Finish workout, and still says Workout completed. (CX04, B26)', async () => {
    const { fixture, host } = await render({ completeMyWorkout: finishedWith() });
    document.body.append(host);
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    const heading = query<HTMLElement>(host, '.finish-summary h2');
    expect(heading.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(heading);
    expect(textOf(query(host, '.save-status'))).toBe('Workout completed.');
  });

  it('sends a coach’s client’s note typed at Finish to the coach first, and says so in the question (CX04)', async () => {
    const order: string[] = [];
    const { fixture, host, api } = await render({
      addWorkoutNote: vi.fn(() => {
        order.push('note');
        return of({
          id: 'execution-1',
          status: 'InProgress' as const,
          version: 3,
          startedAtUtc: '2026-08-25T10:00:00Z',
          completedAtUtc: null,
        });
      }),
      completeMyWorkout: vi.fn(() => {
        order.push('finish');
        return finishedWith()();
      }),
    });
    await toggleFold(fixture, host, 'Note for your coach');
    fill(host, 'Workout note', '  Knee felt fine today.  ');
    await settle(fixture);

    press(host, 'Finish workout');
    await settle(fixture);
    expect(textOf(query(dialog()!, '.message'))).toBe(
      '0 of 1 sets logged. You can’t change this workout afterwards. Your note is sent to your coach.',
    );
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    expect(api.addWorkoutNote).toHaveBeenCalledExactlyOnceWith('execution-1', {
      exercisePerformanceId: null,
      text: 'Knee felt fine today.',
    });
    expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 3 });
    expect(order).toEqual(['note', 'finish']);
    expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
    expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
  });

  it('opens on the first exercise even when it is all logged', async () => {
    const { host } = await render(
      {},
      twoExercises({
        isCompleted: true,
        actualRepetitions: 6,
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
      }),
    );

    expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Back squat']);
  });

  it('ends each exercise with one accent: Finish grey before Next, and the accent on the last', async () => {
    const { fixture, host } = await render({}, twoExercises());

    expect(actions(host)).toEqual(['Finish workout', 'Next exercise →']);
    expect(button(host, 'Finish workout').classList).toContain('finish-quiet');

    press(host, 'Next exercise →');
    await settle(fixture);

    expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Row']);
    expect(actions(host)).toEqual(['Previous exercise', 'Finish workout']);
    expect(button(host, 'Finish workout').classList).not.toContain('finish-quiet');
  });

  it('logs a set with nothing typed, which means something on a program’s set', async () => {
    const { fixture, host, api } = await render(
      {},
      day({
        workouts: [
          workout({
            exercises: [
              exercise({
                sets: [
                  set({
                    prescribedLoad: null,
                    prescribedLoadUnit: null,
                    prescribedRepetitionsMinimum: null,
                    prescribedRepetitionsMaximum: null,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
    expect(field(host, 'Actual repetitions').value).toBe('');
    expect(field(host, 'Actual load').value).toBe('');

    press(host, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ repetitions: null, load: null, isCompleted: true }),
    );
    expect(host.textContent).not.toContain('Type your reps first.');
  });

  it('starts a set below a logged one empty, with last time’s line, and asks nothing of a load far off', async () => {
    const open = {
      prescribedLoad: null,
      prescribedLoadUnit: null,
      prescribedRepetitionsMinimum: null,
      prescribedRepetitionsMaximum: null,
    };
    const { fixture, host, api } = await render(
      {},
      day({
        workouts: [
          workout({
            exercises: [
              exercise({
                previousPerformance: {
                  date: '2026-08-18',
                  bestLoad: 57.5,
                  unit: 'Kilogram',
                  repetitions: 7,
                  rpe: 8,
                  sets: [{ position: 1, repetitions: 7, load: 57.5, loadUnit: 'Kilogram', rpe: 8 }],
                },
                sets: [
                  set({
                    ...open,
                    isCompleted: true,
                    actualRepetitions: 7,
                    actualLoad: 60,
                    actualLoadUnit: 'Kilogram',
                  }),
                  set({
                    ...open,
                    prescriptionId: 'prescription-2',
                    performanceId: 'performance-2',
                    position: 2,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
    const second = query<HTMLElement>(host, '.set-card[data-set-id="performance-2"]');
    expect(textOf(query(second, '.set-previous'))).toBe('Last time —');
    expect(field(second, 'Actual repetitions').value).toBe('');
    expect(field(second, 'Actual load').value).toBe('');

    fill(second, 'Actual load', '800');
    fill(second, 'Actual repetitions', '1');
    await settle(fixture);
    press(second, 'Log set');
    await settle(fixture);

    expect(dialog()).toBeNull();
    expect(api.recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'performance-2',
      expect.objectContaining({ repetitions: 1, load: 800, loadUnit: 'Kilogram' }),
    );
  });
});

/**
 * Trainee fix plan T5b: the player on every phone. Each of these reaches a coach's client's player too:
 * the screen kept on, the swipe, the started line, a logged set's unit and where × goes.
 */
describe('TodayTraining on every phone (trainee fix plan T5b)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  describe('the screen kept on (X3)', () => {
    interface Sentinel {
      released: boolean;
      readonly release: ReturnType<typeof vi.fn>;
    }
    let sentinels: Sentinel[];
    let request: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      sentinels = [];
      request = vi.fn(async () => {
        const sentinel: Sentinel = {
          released: false,
          release: vi.fn(async () => {
            sentinel.released = true;
          }),
        };
        sentinels.push(sentinel);
        return sentinel;
      });
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    });

    afterEach(() => {
      delete (navigator as { wakeLock?: unknown }).wakeLock;
      delete (document as { visibilityState?: unknown }).visibilityState;
    });

    const comeBack = () => document.dispatchEvent(new Event('visibilitychange'));

    it('is asked for when the player opens on a workout in progress, and again once the phone let it go', async () => {
      const { fixture } = await render();
      expect(request).toHaveBeenCalledExactlyOnceWith('screen');

      // A lock still held is not asked for twice.
      comeBack();
      await settle(fixture);
      expect(request).toHaveBeenCalledTimes(1);

      // The phone locked, which releases the lock; coming back asks again.
      sentinels[0].released = true;
      comeBack();
      await settle(fixture);
      expect(request).toHaveBeenCalledTimes(2);
      expect(sentinels[1].released).toBe(false);
    });

    it('is asked for once a workout not started is started, and given back when it is finished', async () => {
      const notStarted = day({
        workouts: [workout({ workoutExecutionId: null, status: null, executionVersion: null })],
      });
      const { fixture, host } = await render({
        getMyTrainingToday: vi.fn().mockReturnValueOnce(of(notStarted)).mockReturnValue(of(day())),
      });
      expect(request).not.toHaveBeenCalled();

      press(host, 'Start workout');
      await settle(fixture);
      // The read after Start asks, and Start's own ask finds one already on its way.
      expect(request).toHaveBeenCalledExactlyOnceWith('screen');
      expect(sentinels[0].released).toBe(false);

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(sentinels[0].release).toHaveBeenCalled();
      comeBack();
      await settle(fixture);
      expect(request).toHaveBeenCalledTimes(1);
    });

    it('gives back a lock that arrives after the workout was finished', async () => {
      let arrive!: () => void;
      request.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            const sentinel: Sentinel = {
              released: false,
              release: vi.fn(async () => {
                sentinel.released = true;
              }),
            };
            sentinels.push(sentinel);
            arrive = () => resolve(sentinel);
          }),
      );
      const { fixture, host } = await render();
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      arrive();
      await settle(fixture);
      expect(sentinels[0].release).toHaveBeenCalled();
      comeBack();
      await settle(fixture);
      expect(request).toHaveBeenCalledTimes(1);
    });

    it('lets the screen sleep when Choose workout shows one that is not running', async () => {
      const inProgressFirst = day({
        workouts: [
          workout(),
          workout({
            sessionId: 'session-2',
            workoutExecutionId: 'execution-2',
            name: 'Upper A',
            status: 'Completed',
          }),
        ],
      });
      const { fixture } = await render({}, inProgressFirst);
      expect(request).toHaveBeenCalledTimes(1);

      (fixture.componentInstance as unknown as { selectWorkout(id: string): void }).selectWorkout(
        'session-2',
      );
      await settle(fixture);
      expect(sentinels[0].release).toHaveBeenCalled();
      comeBack();
      await settle(fixture);
      expect(request).toHaveBeenCalledTimes(1);
    });

    it('is asked for when Choose workout shows one in progress, never for a finished one', async () => {
      const finishedFirst = day({
        workouts: [
          workout({ status: 'Completed' }),
          workout({ sessionId: 'session-2', workoutExecutionId: 'execution-2', name: 'Upper A' }),
        ],
      });
      const { fixture } = await render({}, finishedFirst);
      expect(request).not.toHaveBeenCalled();

      (fixture.componentInstance as unknown as { selectWorkout(id: string): void }).selectWorkout(
        'session-2',
      );
      await settle(fixture);
      expect(request).toHaveBeenCalledExactlyOnceWith('screen');
    });
  });

  describe('the swipe (E13)', () => {
    function twoExercises(): ClientTrainingDayResult {
      return day({
        workouts: [
          workout({
            exercises: [
              exercise(),
              exercise({
                prescriptionId: 'prescription-row',
                performanceId: 'exercise-performance-2',
                prescribedExerciseName: 'Row',
                actualExerciseName: 'Row',
                sets: [set({ prescriptionId: 'row-1', performanceId: 'performance-row-1' })],
              }),
            ],
          }),
        ],
      });
    }
    const touch = (host: HTMLElement, type: string, clientX: number, clientY: number) => {
      const event = new Event(type, { bubbles: true });
      Object.defineProperty(event, 'changedTouches', { value: [{ clientX, clientY }] });
      query(host, '.player').dispatchEvent(event);
    };
    const swipe = async (
      fixture: Awaited<ReturnType<typeof render>>['fixture'],
      from: [number, number],
      to: [number, number],
    ) => {
      const host = fixture.nativeElement as HTMLElement;
      touch(host, 'touchstart', ...from);
      touch(host, 'touchend', ...to);
      await settle(fixture);
    };
    const shown = (host: HTMLElement) => textOf(query(host, '.workout-exercise h2'));

    it('changes exercise when the finger moves more sideways than up or down', async () => {
      const { fixture, host } = await render({}, twoExercises());
      expect(shown(host)).toBe('Back squat');

      await swipe(fixture, [300, 400], [180, 430]);
      expect(shown(host)).toBe('Row');
      await swipe(fixture, [100, 400], [240, 380]);
      expect(shown(host)).toBe('Back squat');
    });

    it('never changes exercise on a scroll that drifts sideways, nor on a short one', async () => {
      const { fixture, host } = await render({}, twoExercises());

      // Down the sets, drifting 100 px: a scroll, not a swipe.
      await swipe(fixture, [300, 600], [200, 380]);
      expect(shown(host)).toBe('Back squat');
      // Exactly as far down as across is no swipe either.
      await swipe(fixture, [300, 400], [200, 500]);
      expect(shown(host)).toBe('Back squat');
      await swipe(fixture, [300, 400], [250, 400]);
      expect(shown(host)).toBe('Back squat');
    });

    it('forgets a touch the browser cancelled', async () => {
      const { fixture, host } = await render({}, twoExercises());
      touch(host, 'touchstart', 300, 400);
      touch(host, 'touchcancel', 300, 400);
      touch(host, 'touchend', 100, 400);
      await settle(fixture);
      expect(shown(host)).toBe('Back squat');
    });
  });

  it('says Workout started., Set saved. and a record to screen readers only: nothing is drawn over the page (V12, CX45a)', async () => {
    const notStarted = day({
      workouts: [
        workout({
          workoutExecutionId: null,
          status: null,
          executionVersion: null,
          exercises: [
            exercise({
              sets: [
                set(),
                set({
                  prescriptionId: 'prescription-2',
                  performanceId: 'performance-2',
                  position: 2,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const started = day({
      workouts: [
        workout({
          exercises: [
            exercise({
              sets: [
                set(),
                set({
                  prescriptionId: 'prescription-2',
                  performanceId: 'performance-2',
                  position: 2,
                }),
              ],
            }),
          ],
        }),
      ],
    });
    const recordMyTrainingSet = vi
      .fn<ApiClient['recordMyTrainingSet']>()
      .mockReturnValueOnce(of(saved()))
      .mockReturnValueOnce(
        of(
          saved({
            setPerformanceId: 'performance-2',
            actualLoad: 110,
            actualRepetitions: 15,
            isPersonalRecord: true,
            recordKind: 'StrongestSet',
          }),
        ),
      );
    const { fixture, host } = await render({
      getMyTrainingToday: vi.fn().mockReturnValueOnce(of(notStarted)).mockReturnValue(of(started)),
      recordMyTrainingSet,
    });
    press(host, 'Start workout');
    await settle(fixture);

    const status = query(host, '.save-status');
    expect(status.getAttribute('role')).toBe('status');
    // In the flow, never pinned over the header; it stays in the page while a workout is open.
    expect(status.classList).toContain('save-status-live');
    expect(status.classList).not.toContain('save-status-pinned');
    expect(textOf(status)).toBe('Workout started.');
    expect(status.querySelector('.save-status-text')).toBeNull();
    expect(query(status, 'span').classList).toContain('tb-visually-hidden');

    query<HTMLButtonElement>(host.querySelectorAll('.set-card')[0], '.log-set').click();
    await settle(fixture);
    expect(textOf(status)).toBe('Set saved.');
    expect(status.querySelector('.save-status-text')).toBeNull();
    expect(query(status, 'span').classList).toContain('tb-visually-hidden');

    // A record's sentence is heard too; its chip on the set shows it.
    press(host, 'Log set');
    await settle(fixture);
    expect(textOf(status)).toBe('New PR: 110 kg × 15');
    expect(status.querySelector('.save-status-text')).toBeNull();
    expect(query(status, 'span').classList).toContain('tb-visually-hidden');
    expect(query(host, '.save-status')).toBe(status);
    expect(status.classList).toContain('save-status-live');
  });

  it('captions a logged set from its own unit after a switch, and an edit keeps it (E12)', async () => {
    const { fixture, host, api } = await render({
      recordMyTrainingSet: vi.fn(() => of(saved({ actualLoad: 60, actualLoadUnit: 'Kilogram' }))),
    });
    press(host, 'Log set');
    await settle(fixture);

    field(host, 'lb').click();
    await settle(fixture);
    press(host, 'Edit set');
    await settle(fixture);
    expect(textOf(query(host, '.set-step label span'))).toBe('Load (kg)');
    expect(field(host, 'Actual load').value).toBe('60');

    // The step and the unit sent are the set's own: 2.5 kg, never 5 lb.
    query<HTMLButtonElement>(host, 'button[aria-label="More weight"]').click();
    await settle(fixture);
    expect(field(host, 'Actual load').value).toBe('62.5');
    expect(textOf(query(host, '.set-step label span'))).toBe('Load (kg)');
    press(host, 'Log set');
    await settle(fixture);
    expect(api.recordMyTrainingSet).toHaveBeenLastCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ load: 62.5, loadUnit: 'Kilogram' }),
    );
  });

  it('logs a load typed on a logged set in the set’s own unit after a switch (E12)', async () => {
    const { fixture, host, api } = await render({
      recordMyTrainingSet: vi.fn(() => of(saved({ actualLoad: 60, actualLoadUnit: 'Kilogram' }))),
    });
    press(host, 'Log set');
    await settle(fixture);
    field(host, 'lb').click();
    await settle(fixture);
    press(host, 'Edit set');
    await settle(fixture);

    fill(host, 'Actual load', '65');
    await settle(fixture);
    expect(textOf(query(host, '.set-step label span'))).toBe('Load (kg)');
    press(host, 'Log set');
    await settle(fixture);
    expect(api.recordMyTrainingSet).toHaveBeenLastCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ load: 65, loadUnit: 'Kilogram' }),
    );
  });

  it('gives a load typed on a set logged with reps alone the unit the workout shows (E12)', async () => {
    const { fixture, host, api } = await render({
      recordMyTrainingSet: vi.fn(() =>
        of(
          saved({ actualRepetitions: 8, actualLoad: null, actualLoadUnit: null, actualRpe: null }),
        ),
      ),
    });
    fill(host, 'Actual load', '');
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Edit set');
    await settle(fixture);
    expect(textOf(query(host, '.set-step label span'))).toBe('Load (kg)');

    fill(host, 'Actual load', '20');
    await settle(fixture);
    field(host, 'lb').click();
    await settle(fixture);
    // No unit of its own: the box and what ✓ sends follow the workout's choice together.
    expect(textOf(query(host, '.set-step label span'))).toBe('Load (lb)');
    press(host, 'Log set');
    await settle(fixture);
    expect(api.recordMyTrainingSet).toHaveBeenLastCalledWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ load: 20, loadUnit: 'Pound' }),
    );
  });

  it('takes “Finish workout?” away when the workspace changes under it', async () => {
    const { fixture, host, api, tenant } = await render();
    press(host, 'Finish workout');
    await settle(fixture);
    expect(textOf(query(dialog()!, 'h2'))).toBe('Finish workout?');

    tenant.set(null);
    await settle(fixture);
    expect(dialog()).toBeNull();
    expect(api.completeMyWorkout).not.toHaveBeenCalled();
  });

  it('names every box of a set for the browser, with nothing to fill in from before (X9)', async () => {
    const { host } = await render();
    for (const [label, name] of [
      ['Actual load', 'set-load'],
      ['Actual repetitions', 'set-reps'],
    ] as const) {
      const box = query<HTMLInputElement>(host, `input[aria-label="${label}"]`);
      expect(box.getAttribute('name')).toBe(name);
      expect(box.getAttribute('autocomplete')).toBe('off');
    }
  });

  describe('the × (E16)', () => {
    @Component({ template: '<p>Another page</p>' })
    class Elsewhere {}

    async function openedFrom(url: string | null) {
      await TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: '', component: Elsewhere },
            { path: 'training/program', component: Elsewhere },
            { path: 'training/pool/:exerciseId', component: Elsewhere },
            { path: 'messages', component: Elsewhere },
            { path: 'training/today', component: TodayTraining },
          ]),
          {
            provide: ApiClient,
            useValue: {
              getMyTrainingToday: vi.fn(() => of(day())),
              getMyUpcomingTraining: vi.fn(() =>
                of({
                  isAllowed: true,
                  accessReason: 'Granted',
                  localDate: '2026-08-25',
                  hasAssignedProgram: true,
                  hasVisibleSessions: true,
                  searchThrough: '2026-11-23',
                  nextSession: null,
                  unfinishedWorkouts: [],
                  nextSkip: null,
                  todayCoverage: null,
                }),
              ),
              getSelfProfile: vi.fn(() => of(finishedProfile())),
            },
          },
          { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
          {
            provide: TenantStore,
            useValue: {
              selectedTenantId: signal('tenant-1'),
              selectedMembership: signal(COACHS_SPACE),
            },
          },
          { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
          { provide: AccountWeightUnit, useValue: accountUnit() },
        ],
      }).compileComponents();
      const harness = await RouterTestingHarness.create();
      if (url) await harness.navigateByUrl(url);
      await harness.navigateByUrl('/training/today?sessionId=session-1');
      return query<HTMLAnchorElement>(harness.routeNativeElement!, '.player-top a.round');
    }

    it('goes back to Training, with its address as it was', async () => {
      const close = await openedFrom('/training/program?week=2');
      expect(close.getAttribute('href')).toBe('/training/program?week=2');
      expect(close.getAttribute('aria-label')).toBe('Back to Training');
    });

    it('goes back to the exercise page it was opened from', async () => {
      const close = await openedFrom('/training/pool/exercise-9');
      expect(close.getAttribute('href')).toBe('/training/pool/exercise-9');
      expect(close.getAttribute('aria-label')).toBe('Back to the exercise');
    });

    it('goes to Today from Today, from any other page, and when opened with nothing before it', async () => {
      for (const from of ['/', '/messages', null]) {
        TestBed.resetTestingModule();
        const close = await openedFrom(from);
        expect(close.getAttribute('href')).toBe('/');
        expect(close.getAttribute('aria-label')).toBe('Back to Today');
      }
    });
  });
});

describe('TodayTraining, how to do each lift (trainee fix plan T7, TRN-012)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  const SQUAT_WORDS = 'Brace before you unrack.\nSit between the hips.\nDrive the floor away.';
  const GOBLET_WORDS = 'Hold the bell at the chest.\nSit between the heels.';

  /** Lower A: Back squat with a clip and its words, then Walking lunge with neither. */
  function howDay(status: ClientWorkoutView['status'] = 'InProgress'): ClientTrainingDayResult {
    return day({
      workouts: [
        workout({
          status,
          exercises: [
            exercise({ mediaAssetIds: ['clip-squat'], instructions: SQUAT_WORDS }),
            exercise({
              prescriptionId: 'prescription-2',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-2',
              prescribedExerciseName: 'Walking lunge',
              actualExerciseId: 'exercise-2',
              actualExerciseName: 'Walking lunge',
              instructions: null,
              sets: [set({ prescriptionId: 'prescription-3', performanceId: 'performance-3' })],
            }),
          ],
        }),
      ],
    });
  }

  it('folds the lift’s words under its clip, kept closed until opened, line breaks kept, and none for a lift without words', async () => {
    const batch = vi.fn(() => of({ items: [] }));
    const { fixture, host } = await render({ createMediaAccessBatch: batch }, howDay());

    const clip = query<HTMLElement>(host, '.workout-exercise app-demo-clip.exercise-clip');
    const how = query<HTMLElement>(host, '.workout-exercise app-disclosure.exercise-how');
    expect(clip.nextElementSibling).toBe(how);
    expect(
      how.compareDocumentPosition(query(host, '.set-card')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // The kit's fold, closed, its words made only once it opens; it names no lift of its own.
    expect(fold(host, 'How to do it').open).toBe(false);
    expect(how.querySelector('.how-text')).toBeNull();
    expect(how.querySelector('[aria-label]')).toBeNull();

    await toggleFold(fixture, host, 'How to do it');

    const words = query<HTMLElement>(how, '.how-text');
    expect(words.textContent).toBe(SQUAT_WORDS);
    expect(words.getAttribute('dir')).toBe('auto');
    expect(getComputedStyle(words).whiteSpace).toBe('pre-line');

    press(host, 'Next exercise →');
    await settle(fixture);
    expect(textOf(query(host, '.workout-exercise h2'))).toBe('Walking lunge');
    expect(host.querySelector('app-disclosure.exercise-how')).toBeNull();
    expect(host.textContent).not.toContain('How to do it');
  });

  it('reads the swapped lift’s words once the exercise is swapped, the fold then right under its name', async () => {
    const squat = (swapped: boolean) =>
      day({
        workouts: [
          workout({
            exercises: [
              exercise({
                mediaAssetIds: ['clip-squat'],
                modificationPolicy: 'CoachApprovedSwap',
                alternatives: [{ exerciseId: 'exercise-2', name: 'Goblet squat' }],
                instructions: swapped ? GOBLET_WORDS : SQUAT_WORDS,
                ...(swapped
                  ? {
                      wasSubstituted: true,
                      actualExerciseId: 'exercise-2',
                      actualExerciseName: 'Goblet squat',
                    }
                  : {}),
              }),
            ],
          }),
        ],
      });
    let swapped = false;
    const { fixture, host } = await render(
      {
        createMediaAccessBatch: vi.fn(() => of({ items: [] })),
        getMyTrainingToday: vi.fn(() => of(squat(swapped))),
      },
      squat(false),
    );
    await toggleFold(fixture, host, 'How to do it');
    expect(query(host, '.workout-exercise .how-text').textContent).toBe(SQUAT_WORDS);

    swapped = true;
    press(host, 'Swap exercise');
    await settle(fixture);
    press(menuList(), 'Goblet squat');
    await settle(fixture);

    // No clip after a swap (the demos stay the prescribed lift's): the fold follows the name, and the
    // words are the swapped lift's, as the server read them again.
    expect(textOf(query(host, '.workout-exercise h2'))).toBe('Goblet squat');
    expect(host.querySelector('app-demo-clip')).toBeNull();
    const how = query<HTMLElement>(host, '.workout-exercise app-disclosure.exercise-how');
    expect(query(host, '.workout-exercise header.exercise-heading').nextElementSibling).toBe(how);
    await toggleFold(fixture, host, 'How to do it');
    expect(query(how, '.how-text').textContent).toBe(GOBLET_WORDS);
  });

  it('keeps the fold on a finished workout, which is only read', async () => {
    const { fixture, host } = await render(
      { createMediaAccessBatch: vi.fn(() => of({ items: [] })) },
      howDay('Completed'),
    );

    await toggleFold(fixture, host, 'How to do it');
    expect(query(host, '.workout-exercise .how-text').textContent).toBe(SQUAT_WORDS);
  });
});

describe('TodayTraining tells the day’s store what happens (UI plan R7.2a)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('tells a started workout once, then each set logged and the finish', async () => {
    const told = vi.spyOn(ClientDayStore.prototype, 'fromPlayer');
    const { fixture, host } = await render();
    expect(told.mock.calls.map(([word]) => word)).toEqual([
      {
        localDate: '2026-08-25',
        sessionId: 'session-1',
        own: false,
        status: 'InProgress',
        setsLogged: 0,
        sets: 1,
      },
    ]);

    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    // A draft typed tells nothing: only what the server has.
    expect(told).toHaveBeenCalledTimes(1);
    press(host, 'Log set');
    await settle(fixture);
    expect(told).toHaveBeenCalledTimes(2);
    expect(told.mock.calls[1][0]).toMatchObject({
      sessionId: 'session-1',
      status: 'InProgress',
      setsLogged: 1,
      sets: 1,
    });

    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(told.mock.calls[2][0]).toMatchObject({ sessionId: 'session-1', status: 'Completed' });
  });

  it('tells nothing of a workout already finished when the player opened', async () => {
    const told = vi.spyOn(ClientDayStore.prototype, 'fromPlayer');
    await render(
      {},
      day({
        workouts: [
          workout({
            status: 'Completed',
            exercises: [exercise({ sets: [set({ isCompleted: true })] })],
          }),
        ],
      }),
    );

    expect(told).not.toHaveBeenCalled();
  });
});

/** UI plan R7.3, §5 M0 "The rest on the plate": the rest is the clock's, and leaving the player keeps it. */
describe('TodayTraining and a rest that outlives it', () => {
  @Component({ template: '<p>Another page</p>' })
  class Elsewhere {}

  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Lower A: Back squat, then Row, each set with a rest of two minutes. */
  const lowerA = () =>
    day({
      workouts: [
        workout({
          exercises: [
            exercise(),
            exercise({
              prescriptionId: 'prescription-row',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-3',
              prescribedExerciseName: 'Row',
              actualExerciseId: 'exercise-3',
              actualExerciseName: 'Row',
              sets: [
                set({ prescriptionId: 'prescription-row-1', performanceId: 'performance-row-1' }),
              ],
            }),
          ],
        }),
      ],
    });

  async function routed() {
    await TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Elsewhere },
          { path: 'training/program', component: Elsewhere },
          { path: 'training/today', component: TodayTraining },
        ]),
        {
          provide: ApiClient,
          useValue: {
            getMyTrainingToday: vi.fn(() => of(lowerA())),
            getMyUpcomingTraining: vi.fn(() =>
              of({
                isAllowed: true,
                accessReason: 'Granted',
                localDate: '2026-08-25',
                hasAssignedProgram: true,
                hasVisibleSessions: true,
                searchThrough: '2026-11-23',
                nextSession: null,
                unfinishedWorkouts: [],
                nextSkip: null,
                todayCoverage: null,
              }),
            ),
            recordMyTrainingSet: vi.fn(() => of(saved())),
            getSelfProfile: vi.fn(() => of(finishedProfile())),
          },
        },
        { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
        {
          provide: TenantStore,
          useValue: {
            selectedTenantId: signal('tenant-1'),
            selectedMembership: signal(COACHS_SPACE),
          },
        },
        { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
        { provide: AccountWeightUnit, useValue: accountUnit() },
      ],
    }).compileComponents();
    const harness = await RouterTestingHarness.create();
    const host = () => harness.routeNativeElement as HTMLElement;
    const go = async (url: string) => {
      await harness.navigateByUrl(url);
      await settle(harness.fixture);
    };
    return { harness, host, go };
  }

  it('goes on after the player closes, and the player opens again on the exercise it was left on', async () => {
    const { harness, host, go } = await routed();
    const rests = TestBed.inject(RestClock);
    const days = TestBed.inject(ClientDayStore);
    await go('/training/today?sessionId=session-1');

    press(host(), 'Log set');
    await settle(harness.fixture);
    expect(rests.remaining()).toBe(120);
    expect(days.rest()).toMatchObject({
      total: 120,
      sessionId: 'session-1',
      name: 'Lower A',
      exercise: 'exercise-performance-1',
    });

    // The rest after an exercise's last set is the rest before the next: it now belongs to Row.
    press(host(), 'Next exercise →');
    await settle(harness.fixture);
    expect(days.rest()?.exercise).toBe('exercise-performance-2');

    // Leaving the player no longer ends the rest.
    await go('/training/program');
    expect(host().textContent).toContain('Another page');
    expect(rests.remaining()).toBeGreaterThan(110);
    expect(days.rest()?.exercise).toBe('exercise-performance-2');

    // The plate's address: the player opens on Row, its card picking the running rest up.
    await go('/training/today?sessionId=session-1&exercise=exercise-performance-2');
    expect(host().querySelector('h2')?.textContent).toContain('Row');
    expect(query(host(), '[role="timer"]').textContent).toMatch(/1:5\d|2:00/);
  });

  it('ends with Finish, with no word', async () => {
    const { fixture, host } = await render();
    const rests = TestBed.inject(RestClock);
    press(host, 'Log set');
    await settle(fixture);
    expect(rests.remaining()).toBe(120);

    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    expect(rests.remaining()).toBe(0);
    expect(rests.over()).toBe(false);
    expect(TestBed.inject(ClientDayStore).rest()).toBeNull();
    expect(host.querySelector('[role="timer"]')).toBeNull();
    expect(host.textContent).not.toContain('Rest is over');
  });

  it('ends silently when the coaching space changes under the player', async () => {
    const { fixture, host, tenant } = await render();
    const rests = TestBed.inject(RestClock);
    press(host, 'Log set');
    await settle(fixture);
    expect(rests.remaining()).toBe(120);

    tenant.set('tenant-2');
    await settle(fixture);
    expect(rests.remaining()).toBe(0);
    expect(rests.over()).toBe(false);
  });
});

/** The player's limit and "Saving…" run on these clocks while an act plays out; `settle` needs real ones (CX05a). */
function fakeClocks(): void {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
}

/** Lets `ms` pass on the faked clocks, then draws what they changed. */
async function pass(fixture: { detectChanges(): void }, ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  fixture.detectChanges();
}

/** The workout's own read by its address (T9a), finished with its summary or still running. */
function readByAddress(status: 'Completed' | 'InProgress'): ClientWorkoutDetailResult {
  const finished = status === 'Completed';
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: workout({ status, executionVersion: finished ? 5 : 3 }),
    own: null,
    programName: 'Strength block',
    startedOn: '2026-08-25',
    plannedOn: '2026-08-25',
    summary: finished
      ? {
          durationSeconds: 3000,
          completedSetCount: 0,
          totalSetCount: 1,
          volume: [],
          personalRecords: [],
          startingLines: [],
        }
      : null,
    actions: {
      canLog: !finished,
      canFinish: !finished,
      canDiscard: false,
      canRemove: false,
      canCorrect: finished,
    },
    nextNotesSkip: null,
  };
}

const WAITING = 'Waiting for a signal. It’s sent by itself.';
const errorLine = (host: HTMLElement) => textOf(query(host, '#training-error-summary'));
/** The workout's read by its address as the queue reads it before sending again (CX34b1): Back squat's two sets. */
const readsBy = (version = 3): Provider[] => [
  {
    provide: OwnWorkoutApi,
    useValue: {
      get: vi.fn(() =>
        of({ ...readByAddress('InProgress'), program: twoSetDay(false, version).workouts[0] }),
      ),
    },
  },
];
const offline = () =>
  throwError(() => new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') }));

/**
 * Sets in chalk (the trainee fix plan's CX34b1, TRN-059): a ✓ answered within eight seconds reads as before; one that
 * is not is drawn logged with "Waiting for a signal." and sent by itself under its key, once, in order, with one line
 * for the sets saved late. A coach's client here; the player is shared, so a trainee's workout of their own has the
 * same (today-training.own.spec.ts). The CX05a waits for a note, a Finish and a read stay below.
 */
describe('TodayTraining, sets waiting for a signal (trainee fix plan CX34b1)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('says Saving… after a second, at eight seconds draws the set waiting with the workout’s line, and sends it again under its key once there is a signal', async () => {
    const hung = new Subject<WorkoutSetSaveView>();
    const record = vi
      .fn<ApiClient['recordMyTrainingSet']>()
      .mockReturnValueOnce(hung)
      .mockReturnValue(of(saved({ actualRepetitions: 8 })));
    const { fixture, host, api } = await render(
      { recordMyTrainingSet: record },
      undefined,
      undefined,
      undefined,
      undefined,
      readsBy(),
    );
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);

    fakeClocks();
    press(host, 'Log set');
    await pass(fixture, SAVING_SHOWN_AFTER_MS);
    expect(textOf(query(host, '.set-card .set-saving'))).toBe('Saving…');
    await pass(fixture, PLAYER_WAIT_MS - SAVING_SHOWN_AFTER_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(textOf(query(host, '[data-set-waiting]'))).toBe(WAITING);
    expect(textOf(query(host, '[data-waiting-line]'))).toBe(
      '1 set is waiting for a signal. It’s sent by itself.',
    );
    expect(host.querySelector('.set-card .logged-set')).not.toBeNull();
    expect(button(host, 'Edit set')).toBeTruthy();
    expect(errorLine(host)).toBe('');
    expect(host.textContent).not.toContain('Tap the tick');
    expect(record).toHaveBeenCalledTimes(1);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('online'));
    await settle(fixture);
    expect(record).toHaveBeenCalledTimes(2);
    expect(record.mock.calls[1][2].idempotencyKey).toBe(record.mock.calls[0][2].idempotencyKey);
    expect(host.querySelector('[data-set-waiting]')).toBeNull();
    expect(host.querySelector('[data-waiting-line]')).toBeNull();
    expect(host.textContent).toContain('Set saved.');
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);
  });

  it('logs the next set while one waits, and saves both in order, on the version each answer gives, with one line for both', async () => {
    const record = vi
      .fn<ApiClient['recordMyTrainingSet']>()
      .mockReturnValueOnce(offline())
      .mockReturnValueOnce(offline())
      .mockReturnValueOnce(of(saved({ executionVersion: 4, actualRepetitions: 7 })))
      .mockReturnValueOnce(
        of(
          saved({
            executionVersion: 5,
            setPerformanceId: 'performance-2',
            actualRepetitions: 9,
            clientNote: null,
          }),
        ),
      );
    const { fixture, host, api } = await render(
      { recordMyTrainingSet: record },
      twoSetDay(),
      undefined,
      undefined,
      undefined,
      readsBy(),
    );
    const cards = () => host.querySelectorAll<HTMLElement>('.set-card');
    fill(cards()[0], 'Actual repetitions', '7');
    fill(cards()[1], 'Actual repetitions', '9');
    await settle(fixture);
    press(cards()[0], 'Log set');
    await settle(fixture);
    press(cards()[1], 'Log set');
    await settle(fixture);
    expect(textOf(query(host, '[data-waiting-line]'))).toBe(
      '2 sets are waiting for a signal. They’re sent by themselves.',
    );
    expect(host.querySelectorAll('[data-set-waiting]')).toHaveLength(2);

    window.dispatchEvent(new Event('online'));
    await settle(fixture);
    expect(record).toHaveBeenCalledTimes(4);
    expect(record.mock.calls[2][1]).toBe('performance-1');
    expect(record.mock.calls[3]).toEqual([
      'execution-1',
      'performance-2',
      expect.objectContaining({ repetitions: 9, version: 4 }),
    ]);
    expect(host.textContent).toContain('2 sets saved.');
    expect(host.querySelector('[data-waiting-line]')).toBeNull();
    press(host, 'Finish workout');
    await settle(fixture);
    expect(textOf(dialog())).toContain('2 of 2 sets logged');
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 5 });
  });

  it('Finish sends the waiting sets first and asks its question once they are saved', async () => {
    const record = vi
      .fn<ApiClient['recordMyTrainingSet']>()
      .mockReturnValueOnce(offline())
      .mockReturnValue(of(saved({ actualRepetitions: 8 })));
    const { fixture, host, api } = await render(
      { recordMyTrainingSet: record },
      undefined,
      undefined,
      undefined,
      undefined,
      readsBy(),
    );
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);
    expect(host.querySelector('[data-set-waiting]')).not.toBeNull();

    press(host, 'Finish workout');
    await settle(fixture);
    expect(record).toHaveBeenCalledTimes(2);
    expect(textOf(dialog())).toContain('1 of 1 sets logged');
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 4 });
  });

  it('a swap waits for the sets waiting and says so when they are still waiting; a note does not wait', async () => {
    const swappable = day({
      workouts: [
        workout({
          exercises: [
            exercise(),
            exercise({
              prescriptionId: 'prescription-row',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-3',
              prescribedExerciseName: 'Row',
              actualExerciseId: 'exercise-3',
              actualExerciseName: 'Row',
              modificationPolicy: 'CoachApprovedSwap',
              alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
              sets: [
                set({ prescriptionId: 'prescription-row-1', performanceId: 'performance-row-1' }),
              ],
            }),
          ],
        }),
      ],
    });
    const record = vi.fn<ApiClient['recordMyTrainingSet']>(offline);
    const { fixture, host, api } = await render(
      { recordMyTrainingSet: record },
      swappable,
      undefined,
      undefined,
      undefined,
      readsBy(),
    );
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);
    press(host, 'Next exercise →');
    await settle(fixture);

    // The Row's swap waits for Back squat's set, waiting in the same workout.
    press(host, 'Swap exercise');
    await settle(fixture);
    press(menuList(), 'Hack squat');
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'Sets are still waiting for a signal. Try again once they’re saved.',
    );
    expect(api.substituteMyTrainingExercise).not.toHaveBeenCalled();

    await toggleFold(fixture, host, 'Note for your coach');
    fill(host, 'Workout note', 'Knee felt fine today.');
    await settle(fixture);
    press(host, 'Send note');
    await settle(fixture);
    expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
  });

  it('a workout removed elsewhere drops its waiting sets, said once in its words', async () => {
    const getMyTrainingToday = vi
      .fn()
      .mockReturnValueOnce(of(day()))
      .mockReturnValue(of(day({ workouts: [] })));
    const record = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    const { fixture, host } = await render({ getMyTrainingToday, recordMyTrainingSet: record });
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);

    expect(record).toHaveBeenCalledTimes(1);
    expect(errorLine(host)).toBe('This workout was removed, so 1 set waiting here wasn’t saved.');
    expect(host.querySelector('[data-waiting-line]')).toBeNull();
  });

  it('a sign-out or an ended session asks with the waiting sentence; a space switch keeps them and asks nothing; the browser asks before a reload', async () => {
    const record = vi.fn<ApiClient['recordMyTrainingSet']>(offline);
    const { fixture, host } = await render(
      { recordMyTrainingSet: record },
      undefined,
      undefined,
      undefined,
      undefined,
      readsBy(),
    );
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);
    expect(host.querySelector('[data-set-waiting]')).not.toBeNull();
    const work = TestBed.inject(UnsavedWork);

    // The space switch keeps them (L393): nothing typed is lost, so nothing asks.
    expect(await work.confirmLeave('switch')).toBe(true);
    expect(dialog()).toBeNull();

    const signOut = work.confirmLeave('sign-out');
    await settle(fixture);
    expect(textOf(dialog())).toContain(
      '1 set you logged hasn’t reached TB Gym yet. If you leave now, it’s lost.',
    );
    press(dialog()!, 'Stay');
    expect(await signOut).toBe(false);

    vi.spyOn(TestBed.inject(AuthStore), 'ended').mockReturnValue(true);
    const ended = fixture.componentInstance.canLeave();
    await settle(fixture);
    expect(textOf(dialog())).toContain('1 set you logged hasn’t reached TB Gym yet.');
    press(dialog()!, 'Stay');
    expect(await ended).toBe(false);

    // With no account the phone keeps them in this page alone, so a reload would lose them.
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });

  it('asks one question at a sign-out with the player on screen: the queue’s own asks nothing over it (CX34b2, L400)', async () => {
    const record = vi.fn<ApiClient['recordMyTrainingSet']>(offline);
    const { fixture, host } = await render(
      { recordMyTrainingSet: record },
      undefined,
      undefined,
      undefined,
      undefined,
      readsBy(),
    );
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Log set');
    await settle(fixture);
    expect(host.querySelector('[data-set-waiting]')).not.toBeNull();

    const signOut = TestBed.inject(UnsavedWork).confirmLeave('sign-out');
    await settle(fixture);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Leave without saving?');
    press(dialog()!, 'Leave without saving');
    expect(await signOut).toBe(true);
    await settle(fixture);
    // No second question followed the player's.
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  });

  it('keeps a coach’s client’s waiting set in local storage after a kept sign-in, so a reload asks nothing for it (L392)', async () => {
    localStorage.setItem(KEPT_SETS, '1');
    try {
      const record = vi.fn<ApiClient['recordMyTrainingSet']>(offline);
      const { fixture, host } = await render(
        { recordMyTrainingSet: record },
        undefined,
        undefined,
        undefined,
        undefined,
        [
          ...readsBy(),
          {
            provide: AuthStore,
            useValue: { user: signal({ id: 'account-maya' }), ended: () => false },
          },
        ],
      );
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);
      press(host, 'Log set');
      await settle(fixture);
      expect(host.querySelector('[data-set-waiting]')).not.toBeNull();
      expect(localStorage.getItem('tb.me:account-maya:sets-waiting')).toContain('"v":1');
      expect(sessionStorage.getItem('tb.me:account-maya:sets-waiting')).toBeNull();

      const unload = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(false);
    } finally {
      localStorage.clear();
    }
  });
});

/**
 * A save that hangs on a gym floor (the trainee fix plan's CX05a, TRN-017): eight seconds for every wait but a ✓'s
 * (which goes through the queue since CX34b1), "Saving…" after one, words that say "may", a read before writing again,
 * and an honest Finish.
 */
describe('TodayTraining, a save that hangs (trainee fix plan CX05a)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('names a set holding numbers not logged at Finish, and opens the player on its exercise', async () => {
    const twoExercises = day({
      workouts: [
        workout({
          exercises: [
            exercise(),
            exercise({
              prescriptionId: 'prescription-row',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-3',
              prescribedExerciseName: 'Row',
              actualExerciseId: 'exercise-3',
              actualExerciseName: 'Row',
              sets: [
                set({ prescriptionId: 'prescription-row-1', performanceId: 'performance-row-1' }),
              ],
            }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, twoExercises);
    document.body.append(host);
    press(host, 'Next exercise →');
    await settle(fixture);
    fill(host, 'Actual repetitions', '8');
    await settle(fixture);
    press(host, 'Previous exercise');
    await settle(fixture);
    expect(textOf(host.querySelector('h2'))).toContain('Back squat');

    press(host, 'Finish workout');
    await settle(fixture);

    expect(errorLine(host)).toBe(
      'Set 1 of Row has numbers you haven’t logged. Log it with its tick, then finish.',
    );
    expect(textOf(host.querySelector('h2'))).toContain('Row');
    expect(field(host, 'Actual repetitions').value).toBe('8');
    expect(document.activeElement).toBe(query(host, '#training-error-summary'));
    expect(dialog()).toBeNull();
    expect(api.completeMyWorkout).not.toHaveBeenCalled();
  });

  it('reads the workout by its address when Finish runs out of time, and opens the finish TB Gym holds', async () => {
    const hung = new Subject<never>();
    const get = vi.fn(() => of(readByAddress('Completed')));
    const { fixture, host } = await render(
      { completeMyWorkout: vi.fn(() => hung) },
      day(),
      undefined,
      undefined,
      undefined,
      [{ provide: OwnWorkoutApi, useValue: { get } }],
    );
    press(host, 'Finish workout');
    await settle(fixture);
    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(hung.observed).toBe(false);
    expect(get).toHaveBeenCalledExactlyOnceWith('execution-1');
    expect(query(host, '.finish-summary').textContent).toContain('Workout done.');
    expect(errorLine(host)).toBe('');
  });

  it('says the workout may not be finished while TB Gym still holds it running, and Finish works again after a read', async () => {
    const hung = new Subject<never>();
    const complete = vi
      .fn<ApiClient['completeMyWorkout']>()
      .mockReturnValueOnce(hung)
      .mockImplementation(finishedWith());
    const get = vi.fn(() => of(readByAddress('InProgress')));
    const { fixture, host, api } = await render(
      { completeMyWorkout: complete },
      day(),
      undefined,
      undefined,
      undefined,
      [{ provide: OwnWorkoutApi, useValue: { get } }],
    );
    press(host, 'Finish workout');
    await settle(fixture);
    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(get).toHaveBeenCalledTimes(1);
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so your workout may not be finished.',
    );
    expect(host.querySelector('.finish-summary')).toBeNull();

    // Finish again reads first, and finishes on the version TB Gym holds.
    vi.mocked(api.getMyTrainingToday).mockReturnValue(
      of(day({ workouts: [workout({ executionVersion: 4 })] })),
    );
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1]).toEqual(['execution-1', { version: 4 }]);
    expect(query(host, '.finish-summary').textContent).toContain('Workout done.');
  });

  it('keeps the sentence when the read by address fails too', async () => {
    const get = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 503 })));
    const { fixture, host } = await render(
      { completeMyWorkout: vi.fn(() => new Subject<never>()) },
      day(),
      undefined,
      undefined,
      undefined,
      [{ provide: OwnWorkoutApi, useValue: { get } }],
    );
    press(host, 'Finish workout');
    await settle(fixture);
    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(get).toHaveBeenCalledTimes(1);
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so your workout may not be finished.',
    );
    expect(button(host, 'Finish workout').disabled).toBe(false);
  });

  it('finishes nothing when the note at Finish runs out of time, and sends it no more once it had landed (CX04)', async () => {
    const hung = new Subject<never>();
    const addWorkoutNote = vi.fn<ApiClient['addWorkoutNote']>().mockReturnValueOnce(hung);
    const { fixture, host, api } = await render({
      addWorkoutNote,
      completeMyWorkout: finishedWith(),
    });
    await toggleFold(fixture, host, 'Note for your coach');
    fill(host, 'Workout note', 'Knee felt fine today.');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);
    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(api.completeMyWorkout).not.toHaveBeenCalled();
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so your note may not be sent and the workout isn’t finished yet. The note is still in the box.',
    );
    expect(field(host, 'Workout note').value).toBe('Knee felt fine today.');
    expect(host.querySelector('.finish-summary')).toBeNull();

    // TB Gym had it: the read before the next Finish shows it, so only the finish goes.
    vi.mocked(api.getMyTrainingToday).mockReturnValue(
      of(
        day({
          workouts: [
            workout({
              notes: [
                {
                  id: 'note-1',
                  exercisePerformanceId: null,
                  authorUserId: 'client-1',
                  authorRole: 'Client',
                  text: 'Knee felt fine today.',
                  createdAtUtc: '2026-08-25T10:40:00Z',
                },
              ],
            }),
          ],
        }),
      ),
    );
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(addWorkoutNote).toHaveBeenCalledTimes(1);
    expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('execution-1', { version: 3 });
    expect(query(host, '.finish-summary').textContent).toContain('Workout done.');
  });

  it('says the workout couldn’t be loaded when the first read runs out of time, and Try again reads again', async () => {
    // Faked from the first read, and moving with real time so that `settle` still gets through the first render.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const hung = new Subject<ClientTrainingDayResult>();
    const getMyTrainingToday = vi
      .fn<ApiClient['getMyTrainingToday']>()
      .mockReturnValueOnce(hung)
      .mockReturnValue(of(day()));
    const { fixture, host } = await render({ getMyTrainingToday });
    expect(host.querySelector('.workout')).toBeNull();
    await vi.advanceTimersByTimeAsync(PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(hung.observed).toBe(false);
    expect(errorLine(host)).toBe("Today's training could not be loaded.");
    expect(textOf(query(host, 'app-empty-state h2'))).toBe('Your workout couldn’t be loaded');
    press(host, 'Try again');
    await settle(fixture);
    expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(errorLine(host)).toBe('');
    expect(textOf(host.querySelector('h2'))).toContain('Back squat');
  });

  it('empties the note box once any read shows a note that ran out of time had landed, so it is never sent twice', async () => {
    const hung = new Subject<never>();
    const addWorkoutNote = vi.fn<ApiClient['addWorkoutNote']>().mockReturnValueOnce(hung);
    const { fixture, host, api } = await render({ addWorkoutNote });
    await toggleFold(fixture, host, 'Note for your coach');
    fill(host, 'Workout note', 'Knee felt fine today.');
    await settle(fixture);
    fakeClocks();
    press(host, 'Send note');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so your note may not be sent. It’s still in the box.',
    );
    expect(field(host, 'Workout note').value).toBe('Knee felt fine today.');

    // Finish next: its read first shows the note in, so the box empties as after Send note and the note is not sent
    // again (a ✓ reads nothing since CX34b1).
    vi.mocked(api.getMyTrainingToday).mockReturnValue(
      of(
        day({
          workouts: [
            workout({
              notes: [
                {
                  id: 'note-1',
                  exercisePerformanceId: null,
                  authorUserId: 'client-1',
                  authorRole: 'Client',
                  text: 'Knee felt fine today.',
                  createdAtUtc: '2026-08-25T10:40:00Z',
                },
              ],
            }),
          ],
        }),
      ),
    );
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(addWorkoutNote).toHaveBeenCalledTimes(1);
    expect(api.completeMyWorkout).toHaveBeenCalledTimes(1);
  });
});

describe('TodayTraining, the player’s small slips (trainee fix plan CX45a)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Enter pressed in a box, as a keyboard sends it: the event, to read whether its default went. */
  function enter(box: HTMLElement, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    box.dispatchEvent(event);
    return event;
  }

  /** Back squat, then a Row of one set. */
  const squatThenRow = (status: ClientWorkoutView['status'] = 'InProgress') =>
    day({
      workouts: [
        workout({
          status,
          exercises: [
            exercise(),
            exercise({
              prescriptionId: 'prescription-row',
              performanceId: 'exercise-performance-2',
              prescribedExerciseId: 'exercise-3',
              prescribedExerciseName: 'Row',
              actualExerciseId: 'exercise-3',
              actualExerciseName: 'Row',
              sets: [
                set({ prescriptionId: 'prescription-row-1', performanceId: 'performance-row-1' }),
              ],
            }),
          ],
        }),
      ],
    });

  /** The router leaves the player for another page of TB Gym and comes back: a new page, the same app. */
  async function leaveAndReturn(fixture: ComponentFixture<TodayTraining>) {
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    fixture.destroy();
    const again = TestBed.createComponent(TodayTraining);
    await settle(again);
    return { fixture: again, host: again.nativeElement as HTMLElement };
  }

  const shownExercise = (host: HTMLElement) => textOf(query(host, '.workout-exercise h2'));

  for (const box of ['Actual load', 'Actual repetitions']) {
    it(`logs the set with Enter in its ${box === 'Actual load' ? 'weight' : 'reps'} box, as ✓ does`, async () => {
      const { fixture, host, api } = await render();
      document.body.append(host);
      fill(host, 'Actual load', '62.5');
      fill(host, 'Actual repetitions', '8');
      await settle(fixture);

      const typed = field(host, box);
      typed.focus();
      const pressed = enter(typed);
      await settle(fixture);

      expect(pressed.defaultPrevented).toBe(true);
      expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
        'execution-1',
        'performance-1',
        expect.objectContaining({
          load: 62.5,
          loadUnit: 'Kilogram',
          repetitions: 8,
          isCompleted: true,
        }),
      );
      expect(host.querySelector('.logged-set')).not.toBeNull();
      // The program's rest starts, and focus goes where ✓ sends it.
      expect(query(host, '[role="timer"]').textContent).toContain('2:00');
      const edit = button(host, 'Edit set');
      expect(document.activeElement).toBe(edit);
      // The same key still held: its next repeat lands on Edit set and must not open the set again. A fresh press
      // still edits.
      expect(enter(edit, { repeat: true }).defaultPrevented).toBe(true);
      expect(enter(edit).defaultPrevented).toBe(false);
    });
  }

  it('logs with Enter in More options’ boxes too, and every box’s phone key reads Done', async () => {
    const { fixture, host, api } = await render();
    document.body.append(host);
    await toggleFold(fixture, host, 'More options');
    for (const name of ['set-load', 'set-reps', 'set-rpe', 'set-rir', 'set-note']) {
      expect(query(host, `input[name="${name}"]`).getAttribute('enterkeyhint')).toBe('done');
    }
    fill(host, 'Actual RPE', '8.5');
    await settle(fixture);
    const rpe = field(host, 'Actual RPE');
    rpe.focus();
    enter(rpe);
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'execution-1',
      'performance-1',
      expect.objectContaining({ rpe: 8.5, isCompleted: true }),
    );
    expect(document.activeElement).toBe(button(host, 'Edit set'));
  });

  it('sends nothing for Shift+Enter, a held key’s repeats or Enter while an input method composes', async () => {
    const { fixture, host, api } = await render();
    document.body.append(host);
    const load = field(host, 'Actual load');
    load.focus();

    expect(enter(load, { shiftKey: true }).defaultPrevented).toBe(false);
    expect(enter(load, { repeat: true }).defaultPrevented).toBe(true);
    // The input method's own Enter is left alone.
    expect(enter(load, { isComposing: true }).defaultPrevented).toBe(false);
    await settle(fixture);

    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    expect(host.querySelector('.logged-set')).toBeNull();
    expect(document.activeElement).toBe(load);
  });

  it('sends nothing more for Enter while that set saves: the first save keeps its rest and its focus', async () => {
    const save = new Subject<WorkoutSetSaveView>();
    const recordMyTrainingSet = vi.fn(() => save);
    const { fixture, host } = await render({ recordMyTrainingSet });
    document.body.append(host);
    const reps = field(host, 'Actual repetitions');
    reps.focus();

    enter(reps);
    await settle(fixture);
    expect(button(host, 'Log set').disabled).toBe(true);
    expect(enter(reps).defaultPrevented).toBe(true);
    await settle(fixture);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);

    save.next(saved());
    save.complete();
    await settle(fixture);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
    expect(query(host, '[role="timer"]').textContent).toContain('2:00');
    expect(document.activeElement).toBe(button(host, 'Edit set'));
  });

  it('sends nothing with Enter on a workout not started or finished', async () => {
    const notStarted = day({
      workouts: [workout({ workoutExecutionId: null, status: null, executionVersion: null })],
    });
    const { fixture, host, api } = await render({}, notStarted);
    document.body.append(host);
    // Not started: its boxes are disabled; a key that reaches one anyway sends nothing.
    const load = field(host, 'Actual load');
    expect(load.disabled).toBe(true);
    enter(load);
    await settle(fixture);
    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
  });

  it('asks kg or lb? from Enter, and closing it gives focus back to the box', async () => {
    const nothingNamed = day({
      workouts: [
        workout({
          exercises: [
            exercise({ sets: [set({ prescribedLoad: null, prescribedLoadUnit: null })] }),
          ],
        }),
      ],
    });
    const { fixture, host, api } = await render({}, nothingNamed, undefined, accountUnit(null));
    document.body.append(host);
    fill(host, 'Actual load', '60');
    await settle(fixture);
    const load = field(host, 'Actual load');
    load.focus();
    enter(load);
    await settle(fixture);
    expect(textOf(query(dialog()!, 'h2'))).toBe('kg or lb?');
    // The kit's dialog starts on its heading, so a held Enter presses none of its buttons.
    expect(dialog()!.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.tagName).not.toBe('BUTTON');

    click(dialog()!, 'button[aria-label="Close"]');
    await settle(fixture);
    expect(dialog()).toBeNull();
    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field(host, 'Actual load'));
  });

  describe('the place kept while the app is open', () => {
    it('brings a program’s workout back on the exercise last shown, in a new player of the same app', async () => {
      const { fixture, host } = await render({}, squatThenRow());
      expect(shownExercise(host)).toBe('Back squat');
      press(host, 'Next exercise →');
      await settle(fixture);
      expect(shownExercise(host)).toBe('Row');
      expect(TestBed.inject(WorkoutMemory).lastShown('execution-1')).toBe('exercise-performance-2');

      // Nothing typed: nothing waits, but the place does.
      const back = await leaveAndReturn(fixture);
      expect(shownExercise(back.host)).toBe('Row');
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);

      // Previous is told too.
      press(back.host, 'Previous exercise');
      await settle(back.fixture);
      const again = await leaveAndReturn(back.fixture);
      expect(shownExercise(again.host)).toBe('Back squat');
    });

    it('opens on the first exercise after a reload, as a first open does', async () => {
      const first = await render({}, squatThenRow());
      press(first.host, 'Next exercise →');
      await settle(first.fixture);

      TestBed.resetTestingModule();
      const { host } = await render({}, squatThenRow());
      expect(shownExercise(host)).toBe('Back squat');
    });

    it('forgets the place once a read shows the workout finished, and keeps none for one not started', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(squatThenRow()))
        .mockReturnValue(of(squatThenRow('Completed')));
      const { fixture } = await render({ getMyTrainingToday }, squatThenRow());
      press(fixture.nativeElement as HTMLElement, 'Next exercise →');
      await settle(fixture);
      const memory = TestBed.inject(WorkoutMemory);
      expect(memory.lastShown('execution-1')).toBe('exercise-performance-2');

      // Finished on another phone: the next read shows it so.
      const back = await leaveAndReturn(fixture);
      expect(memory.lastShown('execution-1')).toBeNull();
      expect(shownExercise(back.host)).toBe('Back squat');

      TestBed.resetTestingModule();
      const notStarted = day({
        workouts: [workout({ workoutExecutionId: null, status: null, executionVersion: null })],
      });
      await render({}, notStarted);
      expect(TestBed.inject(WorkoutMemory).shownWorkouts()).toEqual([]);
    });
  });
});
