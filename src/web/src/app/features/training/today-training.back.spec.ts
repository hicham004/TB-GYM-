import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { TenantMembership } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  ClientWorkoutView,
  MediaAccessView,
  OwnWorkoutView,
  WorkoutExecutionView,
} from '../../core/api/generated';
import { confirmBeforeLeaving } from '../../core/forms/leave-guard';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { LIBRARY_SEARCH_PAUSE } from '../../ui/paged-search';
import {
  button,
  field,
  fill,
  menuChoices,
  press,
  query,
  settle,
  toggleFold,
} from '../../../testing/dom';
import { finishedProfile } from '../../../testing/intake-fixtures';
import {
  loggedOwnSetView,
  ownExercisesList,
  ownExerciseView,
  ownWorkoutView,
  POOL_BENCH_PRESS,
  POOL_GOBLET_SQUAT,
  poolPage,
  routinesView,
} from '../../../testing/own-workout-fixtures';
import { programSummary } from '../../../testing/share-card-fixtures';
import { fakeShareCardMaker } from '../../../testing/share-card-maker-fake';
import { ShareCardMaker } from '../share-cards/share-card-maker';
import { ExercisePoolApi } from './exercise-pool-api';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnWorkoutApi } from './own-workout-api';
import { TodayTraining } from './today-training';

/**
 * The phone's Back over the workout player (CX05b, the coachless review's L44): with a sheet, a question, a menu
 * or the demo open, one Back closes the top one and the player stays at its address; with nothing open, Back
 * leaves it as it leaves any page. The router is the app's (app.config.ts): a Back the player refuses moves
 * the browser forward to it again, so the history before it stays whole.
 */

@Component({ template: '<p>Today</p>' })
class Elsewhere {}

const COACHS_SPACE: TenantMembership = {
  tenantId: 'tenant-1',
  tenantName: 'Atlas Performance',
  tenantSlug: 'atlas-performance',
  role: 'Client',
};
const HOUSE: TenantMembership = {
  tenantId: 'house',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};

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

/** A coach's client's day: their coach's program's workouts, none of their own. */
function programDay(workouts: ClientWorkoutView[] = [workout()]): ClientTrainingDayResult {
  return { isAllowed: true, accessReason: 'Granted', localDate: '2026-08-25', workouts };
}

/** A trainee's day in TB Gym's own space: a workout of their own running, Goblet squat in it. */
function ownDay(own: OwnWorkoutView = ownWorkoutView()): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-11-13',
    workouts: [],
    ownWorkout: own,
  };
}

function finished(
  summary: Partial<WorkoutExecutionView['finishSummary']> = {},
): WorkoutExecutionView {
  return {
    id: 'execution-1',
    status: 'Completed',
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
      ...summary,
    },
  };
}

const PICTURE: MediaAccessView = {
  assetId: 'asset-1',
  kind: 'Image',
  source: 'Upload',
  contentType: 'image/webp',
  url: '/media/squat.webp',
  expiresAtUtc: '2026-08-25T12:00:00Z',
  downloadAllowed: false,
};

interface Options {
  readonly today: ClientTrainingDayResult;
  readonly house?: boolean;
  readonly api?: Partial<ApiClient>;
  readonly own?: Partial<OwnWorkoutApi>;
  readonly ownExercises?: Partial<OwnExerciseApi>;
  /** The player's address; `/training/today` unless told. */
  readonly address?: string;
}

async function render(options: Options) {
  const api = {
    getMyTrainingToday: vi.fn(() => of(options.today)),
    getMyUpcomingTraining: vi.fn(() =>
      of({
        isAllowed: true,
        accessReason: 'Granted',
        localDate: options.today.localDate,
        hasAssignedProgram: !options.house,
        hasVisibleSessions: !options.house,
        searchThrough: '2026-12-11',
        nextSession: null,
        unfinishedWorkouts: [],
        nextSkip: null,
        todayCoverage: null,
      }),
    ),
    getSelfProfile: vi.fn(() =>
      of(options.house ? finishedProfile({ selfDirected: true }) : finishedProfile()),
    ),
    recordMyTrainingSet: vi.fn(),
    startMyWorkout: vi.fn(() => of(undefined)),
    completeMyWorkout: vi.fn(() => of(finished())),
    addWorkoutNote: vi.fn(() => of(undefined)),
    substituteMyTrainingExercise: vi.fn(() => of(undefined)),
    createMediaAccess: vi.fn(() => of(PICTURE)),
    ...options.api,
  };
  const own = {
    removeSet: vi.fn<OwnWorkoutApi['removeSet']>(() => of(ownWorkoutView())),
    discard: vi.fn<OwnWorkoutApi['discard']>(() => of(undefined)),
    routines: vi.fn<OwnWorkoutApi['routines']>(() =>
      throwError(() => new HttpErrorResponse({ status: 404 })),
    ),
    ...options.own,
  };
  const ownExercises = {
    list: vi.fn<OwnExerciseApi['list']>(() =>
      throwError(() => new HttpErrorResponse({ status: 404 })),
    ),
    ...options.ownExercises,
  };
  const space = options.house ? HOUSE : COACHS_SPACE;
  TestBed.configureTestingModule({
    providers: [
      provideLocationMocks(),
      provideRouter(
        [
          { path: '', component: Elsewhere },
          // A page whose file cannot be fetched, offline in a gym: the leave fails after the guard let it go.
          { path: 'offline', loadComponent: () => Promise.reject(new Error('offline')) },
          {
            path: 'training/today',
            component: TodayTraining,
            canDeactivate: [confirmBeforeLeaving],
          },
        ],
        withRouterConfig({ canceledNavigationResolution: 'computed' }),
      ),
      { provide: ApiClient, useValue: api },
      { provide: OwnWorkoutApi, useValue: own },
      {
        provide: ExercisePoolApi,
        useValue: { search: vi.fn(() => of(poolPage([POOL_BENCH_PRESS, POOL_GOBLET_SQUAT]))) },
      },
      { provide: OwnExerciseApi, useValue: ownExercises },
      { provide: LIBRARY_SEARCH_PAUSE, useValue: 0 },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal<string | null>(space.tenantId),
          selectedMembership: signal<TenantMembership | undefined>(space),
        },
      },
      { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
      { provide: AccountWeightUnit, useValue: { chosen: signal(null), adopt: vi.fn() } },
    ],
  });
  const harness = await RouterTestingHarness.create('/');
  const router = TestBed.inject(Router);
  router.setUpLocationChangeListener();
  const address = options.address ?? '/training/today';
  await harness.navigateByUrl(address);
  await settle(harness.fixture);
  const location = TestBed.inject(Location);
  const fixture = harness.fixture;
  return {
    fixture,
    host: () => harness.routeNativeElement as HTMLElement,
    api,
    own,
    router,
    location,
    address,
    /** The phone's Back, and the router's answer to it: it hears the browser a task later. */
    back: async () => {
      location.back();
      for (let turn = 0; turn < 6; turn++) await new Promise((resolve) => setTimeout(resolve));
      await settle(fixture);
    },
  };
}

type Player = Awaited<ReturnType<typeof render>>;

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** The kit's modals open over the player, newest last, each drawn at the end of the body. */
const modals = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.tb-modal-pane [role="dialog"]'));
const top = () => modals().at(-1) ?? null;
const titleOf = (element: HTMLElement | null) => textOf(element?.querySelector('h2'));
const menuList = () => document.querySelector<HTMLElement>('.tb-menu-pane');

/** The player is still on screen at its own address, the history behind it untouched. */
function stayed(player: Player): void {
  expect(player.router.url).toBe(player.address);
  expect(player.location.path()).toBe(player.address);
  expect(player.host().querySelector('.player-top')).not.toBeNull();
}

/** With nothing left open, the next Back leaves the player for the page before it. */
async function leavesOnNextBack(player: Player): Promise<void> {
  await player.back();
  expect(player.router.url).toBe('/');
  expect(player.location.path()).toBe('/');
}

describe('the phone’s Back over the workout player (CX05b)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  describe('a coach’s client', () => {
    it('leaves with nothing open and asks nothing about a set typed; coming back, it is there (CX05b2)', async () => {
      const player = await render({ today: programDay() });
      fill(player.host(), 'Actual repetitions', '8');
      await settle(player.fixture);

      await leavesOnNextBack(player);
      expect(top()).toBeNull();
      await player.router.navigateByUrl('/training/today');
      await settle(player.fixture);
      expect(field(player.host(), 'Actual repetitions').value).toBe('8');
      expect(player.host().querySelector('.logged-set')).toBeNull();
      expect(player.api.recordMyTrainingSet).not.toHaveBeenCalled();
    });

    it('after a leave that fails, a read again never brings back the copy the guard kept (CX05b2)', async () => {
      const player = await render({ today: programDay() });
      fill(player.host(), 'Actual repetitions', '8');
      await toggleFold(player.fixture, player.host(), 'Note for your coach');
      fill(player.host(), 'Workout note', 'Knee ok.');
      await settle(player.fixture);

      const went = await player.router.navigateByUrl('/offline').catch(() => false);
      await settle(player.fixture);
      expect(went).toBe(false);
      stayed(player);

      // Newer work, then a read again (Send note's): what this page holds stays.
      fill(player.host(), 'Actual repetitions', '9');
      press(player.host(), 'Send note');
      await settle(player.fixture);
      expect(player.api.addWorkoutNote).toHaveBeenCalledTimes(1);
      expect(field(player.host(), 'Actual repetitions').value).toBe('9');
      expect(field<HTMLTextAreaElement>(player.host(), 'Workout note').value).toBe('');

      // Leaving for real keeps the newest.
      await leavesOnNextBack(player);
      await player.router.navigateByUrl('/training/today');
      await settle(player.fixture);
      expect(field(player.host(), 'Actual repetitions').value).toBe('9');
    });

    it('closes Plates and stays, then leaves on the next Back', async () => {
      const player = await render({ today: programDay() });
      press(player.host(), 'Plates');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Plates');

      await player.back();
      expect(top()).toBeNull();
      stayed(player);
      await leavesOnNextBack(player);
    });

    it('closes "Finish workout?" as its × does: nothing is finished', async () => {
      const player = await render({
        today: programDay([
          workout({
            exercises: [
              exercise({
                sets: [
                  set({
                    isCompleted: true,
                    actualRepetitions: 8,
                    actualLoad: 60,
                    actualLoadUnit: 'Kilogram',
                  }),
                ],
              }),
            ],
          }),
        ]),
      });
      press(player.host(), 'Finish workout');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Finish workout?');

      await player.back();
      expect(top()).toBeNull();
      expect(player.api.completeMyWorkout).not.toHaveBeenCalled();
      stayed(player);
    });

    it('closes "kg or lb?" before anything is logged', async () => {
      const player = await render({
        today: programDay([
          workout({
            exercises: [
              exercise({ sets: [set({ prescribedLoad: null, prescribedLoadUnit: null })] }),
            ],
          }),
        ]),
      });
      fill(player.host(), 'Actual load', '60');
      await settle(player.fixture);
      press(player.host(), 'Log set');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('kg or lb?');

      await player.back();
      expect(top()).toBeNull();
      expect(player.api.recordMyTrainingSet).not.toHaveBeenCalled();
      stayed(player);
    });

    it('closes Choose workout and Swap exercise, focus back on each button, nothing chosen', async () => {
      const player = await render({
        today: programDay([
          workout({
            exercises: [
              exercise({
                modificationPolicy: 'CoachApprovedSwap',
                alternatives: [{ exerciseId: 'exercise-2', name: 'Hack squat' }],
              }),
            ],
          }),
          workout({
            sessionId: 'session-2',
            workoutExecutionId: null,
            name: 'Upper B',
            status: null,
          }),
        ]),
      });

      for (const name of ['Choose workout', 'Swap exercise']) {
        const opener = button(player.host(), name);
        opener.click();
        await settle(player.fixture);
        expect(menuList()).not.toBeNull();

        await player.back();
        expect(menuList()).toBeNull();
        expect(document.activeElement).toBe(button(player.host(), name));
        stayed(player);
      }
      expect(player.api.substituteMyTrainingExercise).not.toHaveBeenCalled();
      expect(textOf(player.host().querySelector('.player-top h1'))).toContain('Lower A');
    });

    it('closes the demo, focus back on Watch demo', async () => {
      const player = await render({
        today: programDay([workout({ exercises: [exercise({ mediaAssetIds: ['asset-1'] })] })]),
      });
      const watch = button(player.host(), 'Watch demo 1');
      watch.focus();
      watch.click();
      await settle(player.fixture);
      expect(player.host().querySelector('.media-overlay')).not.toBeNull();

      await player.back();
      await new Promise((resolve) => setTimeout(resolve));
      expect(player.host().querySelector('.media-overlay')).toBeNull();
      expect(document.activeElement).toBe(button(player.host(), 'Watch demo 1'));
      stayed(player);
    });

    it('closes the share sheet on the finish screen, which stays', async () => {
      const player = await render({
        today: programDay([
          workout({
            exercises: [
              exercise({
                sets: [
                  set({
                    isCompleted: true,
                    actualRepetitions: 8,
                    actualLoad: 60,
                    actualLoadUnit: 'Kilogram',
                  }),
                ],
              }),
            ],
          }),
        ]),
        api: {
          completeMyWorkout: vi.fn(() => of(finished({ finishedProgram: programSummary() }))),
        },
      });
      press(player.host(), 'Finish workout');
      await settle(player.fixture);
      press(top()!, 'Confirm finish');
      await settle(player.fixture);
      press(player.host(), 'Share your program');
      await settle(player.fixture);
      expect(top()).not.toBeNull();

      await player.back();
      expect(top()).toBeNull();
      expect(player.host().querySelector('.finish-summary')).not.toBeNull();
      stayed(player);
    });
  });

  describe('a trainee’s workout of their own', () => {
    /** The header's menu of a running workout of one's own. */
    const more = (player: Player) =>
      query<HTMLButtonElement>(
        player.host(),
        '.player-top button[aria-label="More for this workout"]',
      );

    it('closes the health self-check over Start workout as its × does: nothing starts, and the player stays (CX15)', async () => {
      const player = await render({
        today: programDay([workout({ workoutExecutionId: null, status: null })]),
        house: true,
      });
      press(player.host(), 'Start workout');
      await settle(player.fixture);
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Before you start');

      await player.back();
      await settle(player.fixture);
      expect(top()).toBeNull();
      expect(player.api.startMyWorkout).not.toHaveBeenCalled();
      expect(player.host().querySelector('[data-stop-line]')).toBeNull();
      stayed(player);
      expect(button(player.host(), 'Start workout').disabled).toBe(false);
      await leavesOnNextBack(player);
    });

    it('closes the picker, focus back on Add an exercise, then leaves on the next Back', async () => {
      const player = await render({ today: ownDay(), house: true });
      press(player.host(), 'Add an exercise');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Add an exercise');

      await player.back();
      await new Promise((resolve) => setTimeout(resolve));
      expect(top()).toBeNull();
      expect(document.activeElement).toBe(player.host().querySelector('[data-add-exercise]'));
      stayed(player);
      await leavesOnNextBack(player);
    });

    it('closes only the sheet on top of the picker; one holding typed work asks first, and Discard closes it alone', async () => {
      const player = await render({
        today: ownDay(),
        house: true,
        ownExercises: { list: vi.fn(() => of(ownExercisesList([]))) },
      });
      press(player.host(), 'Add an exercise');
      await settle(player.fixture);
      fill(top()!, 'Search exercises', 'sled');
      await settle(player.fixture);
      press(top()!, 'Add your own exercise');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Add your own exercise');

      // Nothing typed: it closes, the picker under it stays.
      await player.back();
      expect(titleOf(top())).toBe('Add an exercise');
      stayed(player);

      press(top()!, 'Add your own exercise');
      await settle(player.fixture);
      fill(top()!, 'Name', 'Sled push');
      await settle(player.fixture);
      await player.back();
      expect(titleOf(top())).toBe('Discard what you typed?');
      press(top()!, 'Keep editing');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Add your own exercise');
      stayed(player);

      await player.back();
      press(top()!, 'Discard');
      await settle(player.fixture);
      expect(modals().map(titleOf)).toEqual(['Add an exercise']);
      stayed(player);
    });

    it('closes "Remove set 2?" as Keep it does: nothing is taken away', async () => {
      const player = await render({
        today: ownDay(
          ownWorkoutView({
            exercises: [
              ownExerciseView({
                sets: [
                  loggedOwnSetView(),
                  loggedOwnSetView({ performanceId: 'own-set-2', position: 2 }),
                ],
              }),
            ],
          }),
        ),
        house: true,
      });
      press(player.host(), 'Remove last set');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Remove set 2?');

      await player.back();
      expect(top()).toBeNull();
      expect(player.own.removeSet).not.toHaveBeenCalled();
      expect(player.host().querySelectorAll('.set-card')).toHaveLength(2);
      stayed(player);
    });

    it('closes More for this workout, focus back on it, then "Discard this workout?" with nothing discarded', async () => {
      const player = await render({ today: ownDay(), house: true });
      more(player).click();
      await settle(player.fixture);
      expect(menuList()).not.toBeNull();

      await player.back();
      expect(menuList()).toBeNull();
      expect(document.activeElement).toBe(more(player));
      stayed(player);

      more(player).click();
      await settle(player.fixture);
      menuChoices(more(player))[0].click();
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Discard this workout?');

      await player.back();
      expect(top()).toBeNull();
      expect(player.own.discard).not.toHaveBeenCalled();
      stayed(player);
    });

    it('closes the rest chip’s list alone, focus back on it, nothing chosen, and the player stays (CX12)', async () => {
      const player = await render({
        today: ownDay(ownWorkoutView({ exercises: [ownExerciseView()] })),
        house: true,
      });
      const chip = query<HTMLButtonElement>(
        player.host(),
        '.exercise-actions app-menu.rest-length button',
      );
      expect(textOf(chip)).toBe('Rest 1:30');
      chip.click();
      await settle(player.fixture);
      expect(menuList()).not.toBeNull();

      await player.back();
      expect(menuList()).toBeNull();
      expect(document.activeElement).toBe(chip);
      expect(textOf(chip)).toBe('Rest 1:30');
      stayed(player);
      await leavesOnNextBack(player);
    });

    it('closes "Finish workout?" and the finish screen’s routine sheet, which asks first once a name is typed', async () => {
      const player = await render({
        today: ownDay(
          ownWorkoutView({ exercises: [ownExerciseView({ sets: [loggedOwnSetView()] })] }),
        ),
        house: true,
        own: { routines: vi.fn<OwnWorkoutApi['routines']>(() => of(routinesView([]))) },
        api: { completeMyWorkout: vi.fn(() => of({ ...finished(), id: 'own-1' })) },
      });
      press(player.host(), 'Finish workout');
      await settle(player.fixture);
      expect(titleOf(top())).toBe('Finish workout?');
      await player.back();
      expect(top()).toBeNull();
      expect(player.api.completeMyWorkout).not.toHaveBeenCalled();
      stayed(player);

      press(player.host(), 'Finish workout');
      await settle(player.fixture);
      press(top()!, 'Confirm finish');
      await settle(player.fixture);
      press(player.host(), 'Save as a routine');
      await settle(player.fixture);
      fill(top()!, 'Name', 'Legs');
      await settle(player.fixture);

      await player.back();
      expect(titleOf(top())).toBe('Discard what you typed?');
      press(top()!, 'Keep editing');
      await settle(player.fixture);
      expect(modals()).toHaveLength(1);
      stayed(player);
      expect(player.host().querySelector('.finish-summary')).not.toBeNull();
    });

    it('lets a link followed from a sheet go, the sheet with the player', async () => {
      const player = await render({ today: ownDay(), house: true });
      press(player.host(), 'Add an exercise');
      await settle(player.fixture);

      expect(await player.router.navigateByUrl('/')).toBe(true);
      await settle(player.fixture);
      expect(player.router.url).toBe('/');
      expect(top()).toBeNull();
    });
  });
});
