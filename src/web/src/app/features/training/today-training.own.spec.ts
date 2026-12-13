import { HttpErrorResponse } from '@angular/common/http';
import { signal, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { config, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type { TenantMembership, TraineeAnswers } from '../../core/api/api.models';
import { AccountWeightUnit } from '../../core/auth/account-weight-unit';
import { AuthStore } from '../../core/auth/auth.store';
import { KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { ClientDayStore } from '../../core/client-day/client-day.store';
import type {
  ClientTrainingDayResult,
  ClientTrainingUpcomingView,
  ClientWorkoutDetailResult,
  ClientWorkoutView,
  MediaAccessView,
  OwnWorkoutExerciseView,
  OwnWorkoutSetView,
  OwnWorkoutView,
  PreviousExercisePerformanceView,
  RecordSetActualRequest,
  WorkoutExecutionView,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { LIBRARY_SEARCH_PAUSE } from '../../ui/paged-search';
import { UiToast } from '../../ui/toast';
import {
  button,
  chooseOption,
  field,
  fill,
  fold,
  menuChoices,
  press,
  query,
  settle,
  toggleFold,
} from '../../../testing/dom';
import { fakeFasting } from '../../../testing/fasting';
import { fakeHealthCheck } from '../../../testing/health-check';
import { housePlansView, proPlusOffer } from '../../../testing/house-program-fixtures';
import { finishedProfile } from '../../../testing/intake-fixtures';
import {
  COACH_WORKOUT_ID,
  coachSourceView,
  coachWorkoutView,
  gobletGuideView,
  guideSetView,
  keptOwnExercise,
  loggedOwnSetView,
  ownExercisesList,
  ownExerciseView,
  ownSetView,
  ownWorkoutNote,
  ownWorkoutView,
  POOL_BENCH_PRESS,
  POOL_GOBLET_SQUAT,
  POOL_PLANK,
  poolPage,
  routineExerciseView,
  routinesView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import { endLine, starterEndView } from '../../../testing/program-end-fixtures';
import { personalRecord } from '../../../testing/share-card-fixtures';
import { fakeShareCardMaker } from '../../../testing/share-card-maker-fake';
import { HouseCoachStore } from '../../core/house/house-coach.store';
import { ShareCardMaker } from '../share-cards/share-card-maker';
import { HousePlansApi } from '../account/house-plans-api';
import { toHousePlans } from '../account/house-plans.models';
import { AnswersApi } from '../answers/answers-api';
import { ExercisePoolApi } from './exercise-pool-api';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnWorkoutApi } from './own-workout-api';
import { PLAYER_WAIT_MS, SAVING_SHOWN_AFTER_MS } from './player-limit';
import { RestClock } from './rest-clock';
import { RestLengths } from './rest-lengths';
import { SetsWaiting } from './sets-waiting';
import { TodayTraining } from './today-training';
import { WorkoutMemory } from './workout-memory';

/** The idempotency key the phone's queue sends Add set and Remove last set under (CX34a, CX34b3). */
const KEY = expect.any(String);

/** TB Gym's own space, the only one with workouts of one's own: the player's words are plain there (CX03b2). */
const HOUSE: TenantMembership = {
  tenantId: 'house',
  tenantName: 'TB Gym coaching space',
  tenantSlug: 'tb-gym-coaching-space',
  role: 'Client',
  isHouse: true,
};

/** Goblet squat last time, on Tue 10 Nov: 24 kg × 10, then 24 kg × 8. */
const LAST_TIME: PreviousExercisePerformanceView = {
  date: '2026-11-10',
  bestLoad: 24,
  unit: 'Kilogram',
  repetitions: 10,
  rpe: null,
  sets: [
    { position: 1, repetitions: 10, load: 24, loadUnit: 'Kilogram', rpe: null },
    { position: 2, repetitions: 8, load: 24, loadUnit: 'Kilogram', rpe: null },
  ],
};

/** Goblet squat, done before, with the sets given: one empty set unless told. */
function goblet(sets: OwnWorkoutSetView[] = [ownSetView()]) {
  return ownExerciseView({ previousPerformance: LAST_TIME, sets });
}

/** Goblet squat's second set, empty or logged. */
function secondSet(logged = false): OwnWorkoutSetView {
  return logged
    ? loggedOwnSetView({ performanceId: 'own-set-2', position: 2, actualRepetitions: 8 })
    : ownSetView({ performanceId: 'own-set-2', position: 2 });
}

/** Romanian deadlift, second in the workout, with the sets given. */
function deadlift(sets: OwnWorkoutSetView[]) {
  return ownExerciseView({
    performanceId: 'own-exercise-2',
    exerciseId: 'pool-romanian-deadlift',
    exerciseName: 'Romanian deadlift',
    position: 2,
    sets,
  });
}

/** The trainee's workout in progress: Goblet squat with one empty set, at version 5. */
function gobletWorkout(overrides: Partial<OwnWorkoutView> = {}): OwnWorkoutView {
  return ownWorkoutView({ exercises: [goblet()], ...overrides });
}

/** `GET /api/training/me/today` with a workout of one's own beside the program's workouts. */
function ownDay(
  own: OwnWorkoutView | null = gobletWorkout(),
  workouts: ClientWorkoutView[] = [],
): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-11-13',
    workouts,
    ownWorkout: own,
  };
}

/** A trainee's upcoming read: open, and no program assigned. */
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

function saved(overrides: Partial<WorkoutSetSaveView> = {}): WorkoutSetSaveView {
  return {
    workoutExecutionId: 'own-1',
    executionVersion: 7,
    setPerformanceId: 'own-set-1',
    actualRepetitions: 10,
    actualLoad: 24,
    actualLoadUnit: 'Kilogram',
    actualRpe: null,
    actualRir: null,
    isCompleted: true,
    clientNote: null,
    ...overrides,
  };
}

function finished(): WorkoutExecutionView {
  return {
    id: 'own-1',
    status: 'Completed',
    version: 6,
    startedAtUtc: '2026-11-13T07:00:00Z',
    completedAtUtc: '2026-11-13T07:15:00Z',
    finishSummary: {
      durationSeconds: 900,
      completedSetCount: 0,
      totalSetCount: 1,
      volume: [],
      personalRecords: [],
      startingLines: [],
    },
  };
}

/** T9a's read of a workout that is still there: the player only asks whether it answers 404. */
function stillThere(): ClientWorkoutDetailResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: null,
    own: gobletWorkout({ status: 'Completed' }),
    programName: null,
    startedOn: '2026-11-13',
    plannedOn: null,
    summary: null,
    actions: {
      canLog: false,
      canFinish: false,
      canDiscard: false,
      canRemove: true,
      canCorrect: true,
    },
    nextNotesSkip: null,
  };
}

/** A read of the workout still running, as the phone’s queue reads it before sending again what it sent with no answer (CX34b3). */
function runningRead(own: OwnWorkoutView = gobletWorkout()): ClientWorkoutDetailResult {
  return {
    ...stillThere(),
    own,
    actions: {
      canLog: true,
      canFinish: true,
      canDiscard: true,
      canRemove: false,
      canCorrect: false,
    },
  };
}

/** A refusal of N9b2's routes: a 409 with its code and the server's English. */
function refused(code: string, message: string): HttpErrorResponse {
  return new HttpErrorResponse({ status: 409, error: { code, message } });
}

interface Options {
  readonly today?: ClientTrainingDayResult;
  readonly upcoming?: Partial<ClientTrainingUpcomingView>;
  readonly api?: Partial<ApiClient>;
  readonly own?: Partial<OwnWorkoutApi>;
  readonly pool?: Partial<ExercisePoolApi>;
  /** The trainee's exercises of their own (T11b): switched off, every route a 404, unless told. */
  readonly ownExercises?: Partial<OwnExerciseApi>;
  /** The kg or lb the account chose (T4b); none unless told, as for someone who never chose. */
  readonly accountUnit?: 'Kilogram' | 'Pound' | null;
  /** The address's query, as the exercise page's "Add to your workout" opens the player (T5a). */
  readonly route?: Record<string, string>;
  /** Providers a test adds, such as the health self-check faked (CX15). */
  readonly providers?: Provider[];
  /**
   * The house's plans, which the finish reads for Pro's price at Free's routines limit (CX21b2): USD 10 for 5 weeks
   * before paying opens, unless told.
   */
  readonly housePlans?: Partial<HousePlansApi>;
}

async function render(options: Options = {}) {
  const today = options.today ?? ownDay();
  const refresh = vi.fn(() => Promise.resolve());
  const tenant = signal<string | null>('house');
  const api = {
    getMyTrainingToday: vi.fn(() => of(today)),
    getMyUpcomingTraining: vi.fn(() => of(upcoming(options.upcoming))),
    // A trainee of TB Gym's own space (CLI-026), asked once on each arrival (T3b).
    getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true }))),
    recordMyTrainingSet: vi.fn(() => of(saved())),
    startMyWorkout: vi.fn(() => of(undefined)),
    completeMyWorkout: vi.fn(() => of(finished())),
    addWorkoutNote: vi.fn(() => of(undefined)),
    ...options.api,
  };
  const own = {
    start: vi.fn<OwnWorkoutApi['start']>(() =>
      of(ownWorkoutView({ workoutExecutionId: 'own-2', version: 1, exercises: [] })),
    ),
    addExercise: vi.fn<OwnWorkoutApi['addExercise']>(() => of(gobletWorkout())),
    removeExercise: vi.fn<OwnWorkoutApi['removeExercise']>(() => of(gobletWorkout())),
    addSet: vi.fn<OwnWorkoutApi['addSet']>(() => of(gobletWorkout())),
    removeSet: vi.fn<OwnWorkoutApi['removeSet']>(() => of(gobletWorkout())),
    discard: vi.fn<OwnWorkoutApi['discard']>(() => of(undefined)),
    // A workout's own read (T9a): it is still there unless a test says it was discarded elsewhere.
    get: vi.fn<OwnWorkoutApi['get']>(() => of(stillThere())),
    ...options.own,
  };
  const pool = {
    search: vi.fn<ExercisePoolApi['search']>(() =>
      of(poolPage([POOL_BENCH_PRESS, POOL_GOBLET_SQUAT, POOL_PLANK])),
    ),
    ...options.pool,
  };
  const ownExercises = {
    list: vi.fn<OwnExerciseApi['list']>(() =>
      throwError(() => new HttpErrorResponse({ status: 404 })),
    ),
    add: vi.fn<OwnExerciseApi['add']>(),
    change: vi.fn<OwnExerciseApi['change']>(),
    remove: vi.fn<OwnExerciseApi['remove']>(),
    ...options.ownExercises,
  };
  const units = { chosen: signal(options.accountUnit ?? null), adopt: vi.fn() };
  const housePlans = {
    plans: vi.fn<HousePlansApi['plans']>(() =>
      of(
        toHousePlans(
          housePlansView({
            asksOpen: false,
            whishNumber: null,
            plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
          }),
        ),
      ),
    ),
    ...options.housePlans,
  };
  await TestBed.configureTestingModule({
    imports: [TodayTraining],
    providers: [
      provideRouter([]),
      { provide: ApiClient, useValue: api },
      { provide: OwnWorkoutApi, useValue: own },
      { provide: ExercisePoolApi, useValue: pool },
      { provide: OwnExerciseApi, useValue: ownExercises },
      { provide: LIBRARY_SEARCH_PAUSE, useValue: 0 },
      { provide: CsrfService, useValue: { refresh } },
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: tenant,
          selectedMembership: signal<TenantMembership | undefined>(HOUSE),
        },
      },
      { provide: ShareCardMaker, useValue: fakeShareCardMaker() },
      { provide: AccountWeightUnit, useValue: units },
      { provide: HousePlansApi, useValue: housePlans },
      ...(options.route
        ? [
            {
              provide: ActivatedRoute,
              useValue: { snapshot: { queryParamMap: convertToParamMap(options.route) } },
            },
          ]
        : []),
      ...(options.providers ?? []),
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(TodayTraining);
  await settle(fixture);
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    api,
    own,
    pool,
    ownExercises,
    refresh,
    tenant,
    units,
    housePlans,
  };
}

const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The last dialog open, which the kit draws at the end of the body, outside the player. */
const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};

/** The picker's sheet over the player, also drawn at the end of the body. */
const sheet = () => query<HTMLElement>(document, '.tb-modal-pane--sheet [role="dialog"]');

/** A row of the picker, found by the name a screen reader hears ("Add Plank"). */
const pick = (label: string) =>
  query<HTMLButtonElement>(sheet(), `button.pick[aria-label="${label}"]`);

/** What the picker said last, for a screen reader, in its own live region over the page's. */
const pickerSaid = () => textOf(query(sheet(), 'p.tb-visually-hidden[role="status"]'));

const setCards = (host: HTMLElement) => Array.from(host.querySelectorAll<HTMLElement>('.set-card'));

/** The exercise on show: "EXERCISE n OF m" and its name. */
const shown = (host: HTMLElement) => [
  textOf(query(host, '.workout-exercise .eyebrow')),
  textOf(query(host, '.workout-exercise h2')),
];

const errorLine = (host: HTMLElement) => textOf(query(host, '#training-error-summary'));
const saidLine = (host: HTMLElement) => textOf(query(host, '.save-status'));
const eyebrow = (host: HTMLElement) => textOf(query(host, '.player-top .eyebrow'));

describe('TodayTraining, a workout of one’s own (notes plan N9b3, TRN-033)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  it('shows the workout Today reads, with nothing prescribed and last time beside each set', async () => {
    const { fixture, host, api } = await render();

    expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
    expect(textOf(query(host, '.player-top h1'))).toBe('Your workout');
    expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
    expect(textOf(query(host, '.previous-performance span'))).toBe('Last time · 10 Nov');
    expect(textOf(query(host, '.previous-performance strong'))).toBe('24 kg × 10');
    const [card] = setCards(host);
    expect(textOf(query(card, '.set-previous'))).toBe('Last time 24 kg × 10');
    // Nothing is prescribed: no target line, and the set starts at last time's numbers (TRN-029).
    expect(host.querySelector('.prescription')).toBeNull();
    expect(host.textContent).not.toContain('Target:');
    expect(field(card, 'Actual weight').value).toBe('24');
    expect(field(card, 'Actual repetitions').value).toBe('10');
    expect(field(host, 'kg').checked).toBe(true);

    // No coach reads it: the notes are the trainee's own.
    await toggleFold(fixture, card, 'More options');
    expect(field(card, 'Note (optional)').value).toBe('');
    expect(fold(host, 'Workout note')).toBeTruthy();
    expect(host.textContent).not.toContain('Note for your coach');
    // Who reads it is asked once, on arrival, whatever is in progress (T3b).
    expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
  });

  it('puts it first, ahead of the program’s workout, chosen by its own id', async () => {
    const program: ClientWorkoutView = {
      sessionId: 'session-1',
      mesocycleId: 'mesocycle-1',
      workoutExecutionId: 'execution-1',
      name: 'Lower A',
      coachNotes: null,
      status: 'InProgress',
      exercises: [],
      notes: [],
      executionVersion: 3,
    };
    const { fixture, host } = await render({
      today: ownDay(gobletWorkout(), [program]),
      upcoming: { hasAssignedProgram: true, hasVisibleSessions: true },
    });
    expect(textOf(query(host, '.player-top h1'))).toBe('Your workout');

    const chooser = button(host, 'Choose workout');
    chooser.click();
    await settle(fixture);
    expect(
      menuChoices(chooser).map((item) => [
        textOf(item.querySelector('.item-title')),
        textOf(item.querySelector('.item-hint')),
      ]),
    ).toEqual([
      ['Your workout', 'Your own · in progress'],
      ['Lower A', 'Today · in progress'],
    ]);
    expect(menuChoices(chooser)[0].getAttribute('aria-current')).toBe('true');

    menuChoices(chooser)[1].click();
    await settle(fixture);
    expect(eyebrow(host)).toBe('YOUR WORKOUT');
    expect(textOf(query(host, '.player-top h1'))).toBe('Lower A');

    button(host, 'Choose workout').click();
    await settle(fixture);
    menuChoices(button(host, 'Choose workout'))[0].click();
    await settle(fixture);
    expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
    expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
  });

  it('names one nobody named “Your workout” on its title, its region and its choice, and a program’s session named Workout as it is (CX03b2)', async () => {
    const program: ClientWorkoutView = {
      sessionId: 'session-1',
      mesocycleId: 'mesocycle-1',
      workoutExecutionId: 'execution-1',
      name: 'Workout',
      coachNotes: null,
      status: 'InProgress',
      exercises: [],
      notes: [],
      executionVersion: 3,
    };
    const { fixture, host } = await render({
      today: ownDay(gobletWorkout(), [program]),
      upcoming: { hasAssignedProgram: true, hasVisibleSessions: true },
    });
    expect(textOf(query(host, '.player-top h1'))).toBe('Your workout');
    expect(query(host, 'article.workout').getAttribute('aria-label')).toBe('Your workout');

    const chooser = button(host, 'Choose workout');
    chooser.click();
    await settle(fixture);
    expect(menuChoices(chooser).map((item) => textOf(item.querySelector('.item-title')))).toEqual([
      'Your workout',
      'Workout',
    ]);

    // A program's session keeps the name its program gave it.
    menuChoices(chooser)[1].click();
    await settle(fixture);
    expect(eyebrow(host)).toBe('YOUR WORKOUT');
    expect(textOf(query(host, '.player-top h1'))).toBe('Workout');
    expect(query(host, 'article.workout').getAttribute('aria-label')).toBe('Workout');
  });

  describe('a set’s words in TB Gym’s own space (trainee fix plan CX03b2)', () => {
    /** The hint a box names as its description. */
    const hintOf = (host: HTMLElement, box: HTMLInputElement) =>
      textOf(query(host, `#${box.getAttribute('aria-describedby')}`));

    it('reads Weight, How hard and Reps you had left, each box named by the words beside it', async () => {
      const { fixture, host } = await render();

      expect(
        Array.from(query(host, '.set-head').querySelectorAll('span'), textOf).filter(Boolean),
      ).toEqual(['Set', 'Last time', 'Weight', 'Reps']);
      const [card] = setCards(host);
      expect(field(card, 'Weight (kg)')).toBe(field(card, 'Actual weight'));
      await toggleFold(fixture, card, 'More options');
      const rpe = field(card, 'How hard (optional)');
      const rir = field(card, 'Reps you had left (optional)');
      expect(rpe).toBe(field(card, 'How hard'));
      expect(rir).toBe(field(card, 'Reps you had left'));
      expect(hintOf(host, rpe)).toBe('RPE, 5 to 10 in half steps');
      expect(hintOf(host, rir)).toBe('0 to 5, in half steps');
      expect(host.textContent).not.toContain('RPE (optional)');
      expect(host.textContent).not.toContain('Reps left (optional)');
    });

    it('says each effort’s range in the same words before the save, and sends nothing outside it', async () => {
      const { fixture, host, api } = await render();
      const [card] = setCards(host);
      fill(card, 'Actual weight', '24');
      fill(card, 'Actual repetitions', '10');
      await toggleFold(fixture, card, 'More options');
      fill(card, 'How hard', '8.3');
      await settle(fixture);
      expect(field(card, 'How hard').getAttribute('aria-invalid')).toBe('true');
      press(card, 'Log set');
      await settle(fixture);
      expect(errorLine(host)).toBe(
        'How hard is a number from 5 to 10 in half steps, like 8 or 8.5.',
      );

      fill(card, 'Reps you had left', '6');
      await settle(fixture);
      press(card, 'Log set');
      await settle(fixture);
      expect(errorLine(host)).toBe(
        'Reps you had left is a number from 0 to 5 in half steps, like 2 or 1.5.',
      );
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    });
  });

  describe('its exercises', () => {
    const bench = (sets: OwnWorkoutSetView[]) =>
      ownExerciseView({
        performanceId: 'own-exercise-2',
        exerciseId: POOL_BENCH_PRESS.id,
        exerciseName: 'Bench press',
        position: 2,
        sets,
      });
    /** Bench press a second time in the same workout: a row of its own. */
    const benchAgain = (sets: OwnWorkoutSetView[]) =>
      ownExerciseView({
        performanceId: 'own-exercise-3',
        exerciseId: POOL_BENCH_PRESS.id,
        exerciseName: 'Bench press',
        position: 3,
        sets,
      });
    const plank = (sets: OwnWorkoutSetView[]) =>
      ownExerciseView({
        performanceId: 'own-exercise-3',
        exerciseId: POOL_PLANK.id,
        exerciseName: 'Plank',
        position: 3,
        sets,
      });

    it('adds one from the pool with one empty set, each change on the version the last answer carried', async () => {
      const addExercise = vi.fn(() =>
        of(gobletWorkout({ version: 6, exercises: [goblet(), bench([])] })),
      );
      const addSet = vi.fn(() =>
        of(
          gobletWorkout({
            version: 7,
            exercises: [goblet(), bench([ownSetView({ performanceId: 'own-set-9' })])],
          }),
        ),
      );
      const { fixture, host, pool } = await render({ own: { addExercise, addSet } });

      press(host, 'Add an exercise');
      await settle(fixture);
      expect(textOf(query(sheet(), 'h2'))).toBe('Add an exercise');
      // Dark over the player, as the player is (R6.1a).
      expect(sheet().closest<HTMLElement>('.tb-modal-pane')?.dataset['mode']).toBe('dark');
      expect(pool.search).toHaveBeenCalledExactlyOnceWith({ query: '', skip: 0, take: 50 });
      // Goblet squat is in the workout already: offered again, and said to be.
      expect(textOf(pick('Add Goblet squat again').querySelector('.mark'))).toBe('In this workout');

      pick('Add Bench press').click();
      await settle(fixture);

      expect(addExercise).toHaveBeenCalledExactlyOnceWith('own-1', POOL_BENCH_PRESS.id, 5);
      // The server adds no set: the player adds the one to type into, on the version just answered, through the
      // phone's queue under a key (CX34b3).
      expect(addSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-2', 6, KEY);
      expect(textOf(pick('Add Bench press again').querySelector('.mark.added'))).toBe('Added');
      expect(textOf(query(sheet(), 'p.tb-visually-hidden[role="status"]'))).toBe(
        'Bench press added.',
      );

      // The picker stays open for the next one, until Done.
      press(sheet(), 'Done');
      await settle(fixture);
      expect(document.querySelector('.tb-modal-pane--sheet')).toBeNull();
      expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Bench press']);
      expect(setCards(host)).toHaveLength(1);
      // Never done before: nothing to start from.
      expect(textOf(query(host, '.set-previous'))).toBe('Last time —');
    });

    it('adds nothing more when a row is pressed again while the first press is on its way', async () => {
      const answer = new Subject<OwnWorkoutView>();
      // A second press that got through would be sent once the first is answered, and answered too.
      const addExercise = vi
        .fn<OwnWorkoutApi['addExercise']>()
        .mockReturnValueOnce(answer)
        .mockReturnValue(
          of(
            gobletWorkout({
              version: 8,
              exercises: [
                goblet(),
                bench([ownSetView({ performanceId: 'own-set-9' })]),
                benchAgain([]),
              ],
            }),
          ),
        );
      const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
        of(
          gobletWorkout({
            version: 7,
            exercises: [goblet(), bench([ownSetView({ performanceId: 'own-set-9' })])],
          }),
        ),
      );
      const { fixture, host } = await render({ own: { addExercise, addSet } });
      press(host, 'Add an exercise');
      await settle(fixture);

      pick('Add Bench press').click();
      await settle(fixture);
      // Sent, and not answered yet.
      expect(addExercise).toHaveBeenCalledExactlyOnceWith('own-1', POOL_BENCH_PRESS.id, 5);
      pick('Add Bench press').click();
      await settle(fixture);
      expect(addExercise).toHaveBeenCalledTimes(1);

      answer.next(gobletWorkout({ version: 6, exercises: [goblet(), bench([])] }));
      answer.complete();
      await settle(fixture);

      expect(addExercise).toHaveBeenCalledTimes(1);
      expect(addSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-2', 6, KEY);
      expect(sheet().querySelector('.problem')).toBeNull();
      expect(textOf(pick('Add Bench press again').querySelector('.mark.added'))).toBe('Added');
      expect(pickerSaid()).toBe('Bench press added.');
      expect(errorLine(host)).toBe('');
    });

    it('gives each of two exercises picked before the first is answered its own empty set, and shows the first of them (T5a)', async () => {
      const answer = new Subject<OwnWorkoutView>();
      const addExercise = vi
        .fn<OwnWorkoutApi['addExercise']>()
        .mockReturnValueOnce(answer)
        .mockReturnValueOnce(
          of(
            gobletWorkout({
              version: 8,
              exercises: [goblet(), bench([ownSetView({ performanceId: 'own-set-9' })]), plank([])],
            }),
          ),
        );
      const addSet = vi
        .fn<OwnWorkoutApi['addSet']>()
        .mockReturnValueOnce(
          of(
            gobletWorkout({
              version: 7,
              exercises: [goblet(), bench([ownSetView({ performanceId: 'own-set-9' })])],
            }),
          ),
        )
        .mockReturnValueOnce(
          of(
            gobletWorkout({
              version: 9,
              exercises: [
                goblet(),
                bench([ownSetView({ performanceId: 'own-set-9' })]),
                plank([ownSetView({ performanceId: 'own-set-10' })]),
              ],
            }),
          ),
        );
      const { fixture, host } = await render({ own: { addExercise, addSet } });
      press(host, 'Add an exercise');
      await settle(fixture);

      pick('Add Bench press').click();
      await settle(fixture);
      pick('Add Plank').click();
      await settle(fixture);
      // One change at a time: the second waits for the first's answer and the version it brings.
      expect(addExercise).toHaveBeenCalledTimes(1);

      answer.next(gobletWorkout({ version: 6, exercises: [goblet(), bench([])] }));
      answer.complete();
      await settle(fixture);

      // Each pick's own row gets its one set: never the first new row twice and the second none. The first row's set
      // goes through the phone's queue before the second exercise is added (CX34b3, L405).
      expect(addExercise.mock.calls).toEqual([
        ['own-1', POOL_BENCH_PRESS.id, 5],
        ['own-1', POOL_PLANK.id, 7],
      ]);
      expect(addSet.mock.calls).toEqual([
        ['own-1', 'own-exercise-2', 6, KEY],
        ['own-1', 'own-exercise-3', 8, KEY],
      ]);
      expect(textOf(pick('Add Bench press again').querySelector('.mark.added'))).toBe('Added');
      expect(textOf(pick('Add Plank again').querySelector('.mark.added'))).toBe('Added');
      expect(pickerSaid()).toBe('Plank added.');
      expect(sheet().querySelector('.problem')).toBeNull();

      press(sheet(), 'Done');
      await settle(fixture);
      // The player shows the first one this visit added, where to start, with its set to type into (T5a).
      expect(shown(host)).toEqual(['EXERCISE 2 OF 3', 'Bench press']);
      expect(setCards(host)).toHaveLength(1);
      press(host, 'Next exercise →');
      await settle(fixture);
      expect(shown(host)).toEqual(['EXERCISE 3 OF 3', 'Plank']);
      expect(setCards(host)).toHaveLength(1);
      expect(errorLine(host)).toBe('');
    });

    it('adds the same exercise again as a row of its own, seen and heard as a second, showing the first added (T5a)', async () => {
      const set9 = [ownSetView({ performanceId: 'own-set-9' })];
      const addExercise = vi
        .fn<OwnWorkoutApi['addExercise']>()
        .mockReturnValueOnce(of(gobletWorkout({ version: 6, exercises: [goblet(), bench([])] })))
        .mockReturnValueOnce(
          of(gobletWorkout({ version: 8, exercises: [goblet(), bench(set9), benchAgain([])] })),
        );
      const addSet = vi
        .fn<OwnWorkoutApi['addSet']>()
        .mockReturnValueOnce(of(gobletWorkout({ version: 7, exercises: [goblet(), bench(set9)] })))
        .mockReturnValueOnce(
          of(
            gobletWorkout({
              version: 9,
              exercises: [
                goblet(),
                bench(set9),
                benchAgain([ownSetView({ performanceId: 'own-set-10' })]),
              ],
            }),
          ),
        );
      const { fixture, host } = await render({ own: { addExercise, addSet } });
      press(host, 'Add an exercise');
      await settle(fixture);

      pick('Add Bench press').click();
      await settle(fixture);
      expect(pickerSaid()).toBe('Bench press added.');
      expect(textOf(pick('Add Bench press again').querySelector('.mark.added'))).toBe('Added');

      pick('Add Bench press again').click();
      await settle(fixture);

      expect(addExercise).toHaveBeenLastCalledWith('own-1', POOL_BENCH_PRESS.id, 7);
      // The new row gets its set, not the Bench press added first.
      expect(addSet.mock.calls).toEqual([
        ['own-1', 'own-exercise-2', 6, KEY],
        ['own-1', 'own-exercise-3', 8, KEY],
      ]);
      expect(textOf(pick('Add Bench press again').querySelector('.mark.added'))).toBe('Added ×2');
      expect(pickerSaid()).toBe('Bench press added again.');

      press(sheet(), 'Done');
      await settle(fixture);
      // The first row this visit added, not the second of the same name (T5a).
      expect(shown(host)).toEqual(['EXERCISE 2 OF 3', 'Bench press']);
      expect(setCards(host)).toHaveLength(1);
      expect(setCards(host)[0].dataset['setId']).toBe('own-set-9');

      // Opened again, the picker counts from nothing: the workout's own mark is back.
      press(host, 'Add an exercise');
      await settle(fixture);
      expect(textOf(pick('Add Bench press again').querySelector('.mark'))).toBe('In this workout');
      expect(pickerSaid()).toBe('');
    });

    it('says in the picker why one was not added, in the server’s words for a limit', async () => {
      const addExercise = vi.fn(() =>
        throwError(() => refused('own_workout_limit', 'A workout holds at most 40 exercises.')),
      );
      const { fixture, host, api, own } = await render({ own: { addExercise } });
      press(host, 'Add an exercise');
      await settle(fixture);

      pick('Add Plank').click();
      await settle(fixture);

      expect(textOf(query(sheet(), 'p.problem[role="alert"]'))).toBe(
        'A workout holds at most 40 exercises.',
      );
      expect(errorLine(host)).toBe('A workout holds at most 40 exercises.');
      expect(own.addSet).not.toHaveBeenCalled();
      expect(pick('Add Plank').querySelector('.mark')).toBeNull();
      // A limit is no change made elsewhere: nothing is read again.
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);
    });

    it('keeps focus in the picker when a press there is refused, where its own line says why', async () => {
      const addExercise = vi.fn(() =>
        throwError(() => refused('own_workout_limit', 'A workout holds at most 40 exercises.')),
      );
      const { fixture, host } = await render({ own: { addExercise } });
      press(host, 'Add an exercise');
      await settle(fixture);

      // While the sheet is open, the page behind it is hidden from assistive technology.
      expect(query(host, '#training-error-summary').closest('[aria-hidden="true"]')).not.toBeNull();
      // A keyboard press: focus is on the row.
      pick('Add Plank').focus();
      expect(document.activeElement).toBe(pick('Add Plank'));
      pick('Add Plank').click();
      await settle(fixture);

      // Said at the top of the sheet, beside the search, which stays in view however far it scrolled.
      expect(textOf(query(sheet(), '.top p.problem[role="alert"]'))).toBe(
        'A workout holds at most 40 exercises.',
      );
      // The player's own line is under the open sheet, which hides the page behind it from assistive
      // technology (aria-hidden): focus sent there would leave the sheet open with nothing focused in it.
      expect(document.activeElement).not.toBe(query(host, '#training-error-summary'));
      expect(sheet().contains(document.activeElement)).toBe(true);
      expect(document.activeElement).toBe(pick('Add Plank'));
    });

    it('asks before taking away one with logged sets, then shows an exercise still in the workout', async () => {
      const removeExercise = vi.fn(() => of(gobletWorkout({ version: 6 })));
      const { fixture, host } = await render({
        today: ownDay(
          gobletWorkout({
            exercises: [
              goblet(),
              deadlift([
                loggedOwnSetView({ performanceId: 'own-set-2' }),
                loggedOwnSetView({ performanceId: 'own-set-3', position: 2 }),
              ]),
            ],
          }),
        ),
        own: { removeExercise },
      });

      press(host, 'Next exercise →');
      await settle(fixture);
      expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
      press(host, 'Remove exercise');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Remove Romanian deadlift?');
      expect(textOf(dialog())).toContain('Its 2 logged sets go with it.');
      press(dialog()!, 'Remove exercise');
      await settle(fixture);

      expect(removeExercise).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-2', 5);
      // The second of two went: the first is on show, not an empty page.
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
      expect(saidLine(host)).toBe('Romanian deadlift removed.');
      // Its button went with it: focus is on Add an exercise.
      expect(document.activeElement).toBe(query(host, '[data-add-exercise]'));
    });

    it('takes one with nothing logged away at once, and asks in the singular about one logged set', async () => {
      const left = deadlift([loggedOwnSetView({ performanceId: 'own-set-2' })]);
      const removeExercise = vi.fn(() => of(gobletWorkout({ version: 6, exercises: [left] })));
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet(), left] })),
        own: { removeExercise },
      });

      press(host, 'Remove exercise');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(removeExercise).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-1', 5);
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Romanian deadlift']);
      expect(saidLine(host)).toBe('Goblet squat removed.');

      press(host, 'Remove exercise');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Remove Romanian deadlift?');
      expect(textOf(dialog())).toContain('Its logged set goes with it.');
      press(dialog()!, 'Keep it');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(removeExercise).toHaveBeenCalledTimes(1);
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Romanian deadlift']);
    });

    it('keeps one a note names, saying why, with no Remove', async () => {
      const { host } = await render({
        today: ownDay(
          gobletWorkout({
            notes: [ownWorkoutNote('Knee felt it on the way down.', 'own-exercise-1')],
          }),
        ),
      });

      expect(textOf(query(host, '.own-stays'))).toBe(
        'This exercise has a note, so it stays in this workout.',
      );
      expect(host.querySelector('[data-remove-exercise]')).toBeNull();
    });

    it('reads the workout again when a note written on another phone keeps one, and says why', async () => {
      const noted = gobletWorkout({
        version: 6,
        notes: [ownWorkoutNote('Knee felt it on the way down.', 'own-exercise-1')],
      });
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay()))
        .mockReturnValue(of(ownDay(noted)));
      const removeExercise = vi.fn(() =>
        throwError(() =>
          refused('own_exercise_has_note', 'An exercise a note names stays in the workout.'),
        ),
      );
      const { fixture, host } = await render({
        api: { getMyTrainingToday },
        own: { removeExercise },
      });

      press(host, 'Remove exercise');
      await settle(fixture);

      expect(removeExercise).toHaveBeenCalledTimes(1);
      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(errorLine(host)).toBe('This exercise has a note, so it stays in this workout.');
      expect(textOf(query(host, '.own-stays'))).toBe(
        'This exercise has a note, so it stays in this workout.',
      );
      expect(host.querySelector('[data-remove-exercise]')).toBeNull();
      expect(textOf(query(host, '.note-history'))).toContain('Knee felt it on the way down.');
    });

    it('closes the picker when the workspace changes under it', async () => {
      const { fixture, host, tenant } = await render();
      press(host, 'Add an exercise');
      await settle(fixture);
      expect(textOf(query(sheet(), 'h2'))).toBe('Add an exercise');

      tenant.set(null);
      await settle(fixture);

      expect(document.querySelector('.tb-modal-pane--sheet')).toBeNull();
      expect(host.querySelector('.workout')).toBeNull();
    });
  });

  describe('its sets', () => {
    it('adds a set, and takes the last away at once while it is not logged', async () => {
      const addSet = vi.fn(() =>
        of(gobletWorkout({ version: 6, exercises: [goblet([ownSetView(), secondSet()])] })),
      );
      const removeSet = vi.fn(() => of(gobletWorkout({ version: 7 })));
      const { fixture, host } = await render({ own: { addSet, removeSet } });

      press(host, 'Add set');
      await settle(fixture);
      expect(addSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-1', 5, KEY);
      expect(setCards(host)).toHaveLength(2);
      expect(saidLine(host)).toBe('Set added.');
      // The new set starts at last time's second set (TRN-029).
      const second = setCards(host)[1];
      expect(textOf(query(second, '.set-previous'))).toBe('Last time 24 kg × 8');
      expect(field(second, 'Actual repetitions').value).toBe('8');

      press(host, 'Remove last set');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(removeSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-2', 6, KEY);
      expect(setCards(host)).toHaveLength(1);
      expect(saidLine(host)).toBe('Set removed.');
    });

    it('asks before taking away a logged last set, and Keep it keeps it', async () => {
      const removeSet = vi.fn(() =>
        of(gobletWorkout({ version: 6, exercises: [goblet([loggedOwnSetView()])] })),
      );
      const { fixture, host } = await render({
        today: ownDay(
          gobletWorkout({ exercises: [goblet([loggedOwnSetView(), secondSet(true)])] }),
        ),
        own: { removeSet },
      });

      press(host, 'Remove last set');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Remove set 2?');
      expect(textOf(dialog())).toContain(
        'It’s logged. Once it’s removed, it’s gone from this workout.',
      );
      press(dialog()!, 'Keep it');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(removeSet).not.toHaveBeenCalled();
      expect(setCards(host)).toHaveLength(2);

      press(host, 'Remove last set');
      await settle(fixture);
      press(dialog()!, 'Remove set');
      await settle(fixture);
      expect(removeSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-2', 5, KEY);
      expect(setCards(host)).toHaveLength(1);
    });

    it('takes an exercise’s only set away and keeps focus in its row, on Add set', async () => {
      const removeSet = vi.fn(() => of(gobletWorkout({ version: 6, exercises: [goblet([])] })));
      const { fixture, host } = await render({ own: { removeSet } });

      press(host, 'Remove last set');
      await settle(fixture);

      expect(removeSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-1', 5, KEY);
      expect(setCards(host)).toHaveLength(0);
      expect(textOf(query(host, '.own-no-sets'))).toBe('No sets yet. Add one to log it.');
      expect(host.querySelector('[data-remove-set]')).toBeNull();
      expect(document.activeElement).toBe(button(host, 'Add set'));
    });

    it('logs a set on the version the workout holds after its last change, with a note of one’s own', async () => {
      const addSet = vi.fn(() =>
        of(gobletWorkout({ version: 6, exercises: [goblet([ownSetView(), secondSet()])] })),
      );
      const recordMyTrainingSet = vi.fn(() => of(saved({ clientNote: 'Felt easy.' })));
      const { fixture, host } = await render({ own: { addSet }, api: { recordMyTrainingSet } });
      press(host, 'Add set');
      await settle(fixture);

      const [first] = setCards(host);
      await toggleFold(fixture, first, 'More options');
      fill(first, 'Note (optional)', 'Felt easy.');
      await settle(fixture);
      press(first, 'Log set');
      await settle(fixture);

      expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-1', {
        repetitions: 10,
        load: 24,
        loadUnit: 'Kilogram',
        rpe: null,
        rir: null,
        isCompleted: true,
        clientNote: 'Felt easy.',
        version: 6,
        idempotencyKey: expect.any(String),
      });
      expect(saidLine(host)).toBe('Set saved.');
    });

    it('draws a set added while a ✓ is saving at once, and sends the add after it on the version the save answered', async () => {
      const save = new Subject<WorkoutSetSaveView>();
      const recordMyTrainingSet = vi.fn(() => save);
      const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
        of(gobletWorkout({ version: 8, exercises: [goblet([loggedOwnSetView(), secondSet()])] })),
      );
      const { fixture, host } = await render({ api: { recordMyTrainingSet }, own: { addSet } });

      press(setCards(host)[0], 'Log set');
      await settle(fixture);
      expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
      // Pressed while the ✓ is on its way, which moves the workout's version: drawn at once, sent after it (CX34b3).
      press(host, 'Add set');
      await settle(fixture);
      expect(addSet).not.toHaveBeenCalled();
      expect(setCards(host)).toHaveLength(2);
      expect(saidLine(host)).toBe('Set added.');

      save.next(saved());
      save.complete();
      await settle(fixture);

      expect(addSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-1', 7, KEY);
      // Nothing changed elsewhere: no conflict is said, and the set and the new one, under TB Gym's id, are both there.
      expect(errorLine(host)).toBe('');
      expect(setCards(host).map((card) => card.dataset['setId'])).toEqual([
        'own-set-1',
        'own-set-2',
      ]);
    });

    it('asks before taking away a set whose ✓ is still saving, or its exercise, and removes it only after the save', async () => {
      const save = new Subject<WorkoutSetSaveView>();
      const recordMyTrainingSet = vi.fn(() => save);
      const removeSet = vi.fn<OwnWorkoutApi['removeSet']>(() =>
        of(gobletWorkout({ version: 8, exercises: [goblet([])] })),
      );
      const removeExercise = vi.fn<OwnWorkoutApi['removeExercise']>(() =>
        of(gobletWorkout({ version: 8, exercises: [] })),
      );
      const { fixture, host } = await render({
        api: { recordMyTrainingSet },
        own: { removeSet, removeExercise },
      });

      press(setCards(host)[0], 'Log set');
      await settle(fixture);

      // Not logged on the server yet, but on its way: taking it away is asked about.
      press(host, 'Remove last set');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Remove set 1?');
      expect(textOf(dialog())).toContain(
        'It’s logged. Once it’s removed, it’s gone from this workout.',
      );
      press(dialog()!, 'Keep it');
      await settle(fixture);
      expect(dialog()).toBeNull();

      press(host, 'Remove exercise');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Remove Goblet squat?');
      expect(textOf(dialog())).toContain('Its logged set goes with it.');
      press(dialog()!, 'Keep it');
      await settle(fixture);
      expect(dialog()).toBeNull();
      expect(removeSet).not.toHaveBeenCalled();
      expect(removeExercise).not.toHaveBeenCalled();

      // Drawn gone on the answer to the question (CX34b3), and sent once the save is in, on the version it answered.
      press(host, 'Remove last set');
      await settle(fixture);
      press(dialog()!, 'Remove set');
      await settle(fixture);
      expect(removeSet).not.toHaveBeenCalled();
      expect(setCards(host)).toHaveLength(0);
      expect(saidLine(host)).toBe('Set removed.');

      save.next(saved());
      save.complete();
      await settle(fixture);

      expect(removeSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-1', 7, KEY);
      expect(removeExercise).not.toHaveBeenCalled();
      expect(errorLine(host)).toBe('');
      expect(setCards(host)).toHaveLength(0);
      // The ✓ of a set taken away says nothing when it lands: the removal said last.
      expect(saidLine(host)).toBe('Set removed.');
    });

    it('takes away the set last at each press, drawn gone at once and sent in order (CX34b3)', async () => {
      const removed = new Subject<OwnWorkoutView>();
      const removeSet = vi
        .fn<OwnWorkoutApi['removeSet']>()
        .mockReturnValueOnce(removed)
        .mockReturnValue(of(gobletWorkout({ version: 7, exercises: [goblet([])] })));
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet([ownSetView(), secondSet()])] })),
        own: { removeSet },
      });

      press(host, 'Remove last set');
      await settle(fixture);
      expect(removeSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-2', 5, KEY);
      expect(setCards(host)).toHaveLength(1);
      // The second press finds set 1 last: it goes too, sent once set 2's removal is answered.
      press(host, 'Remove last set');
      await settle(fixture);
      expect(setCards(host)).toHaveLength(0);
      expect(removeSet).toHaveBeenCalledTimes(1);

      removed.next(gobletWorkout({ version: 6, exercises: [goblet([ownSetView()])] }));
      removed.complete();
      await settle(fixture);

      expect(removeSet.mock.calls).toEqual([
        ['own-1', 'own-set-2', 5, KEY],
        ['own-1', 'own-set-1', 6, KEY],
      ]);
      expect(setCards(host)).toHaveLength(0);
      expect(errorLine(host)).toBe('');
      expect(saidLine(host)).toBe('Set removed.');
    });

    it('takes an exercise away once however often it is pressed while that is on its way', async () => {
      const removed = new Subject<OwnWorkoutView>();
      const left = deadlift([ownSetView({ performanceId: 'own-set-2' })]);
      const removeExercise = vi
        .fn<OwnWorkoutApi['removeExercise']>()
        .mockReturnValueOnce(removed)
        .mockReturnValue(of(gobletWorkout({ version: 7, exercises: [] })));
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet(), left] })),
        own: { removeExercise },
      });

      press(host, 'Remove exercise');
      await settle(fixture);
      expect(removeExercise).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-1', 5);
      press(host, 'Remove exercise');
      await settle(fixture);

      removed.next(gobletWorkout({ version: 6, exercises: [left] }));
      removed.complete();
      await settle(fixture);

      expect(removeExercise).toHaveBeenCalledTimes(1);
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Romanian deadlift']);
      expect(errorLine(host)).toBe('');
      expect(saidLine(host)).toBe('Goblet squat removed.');
    });

    it('says an exercise holds 20 sets and a workout 40 exercises before the server would refuse', async () => {
      const sets = Array.from({ length: 20 }, (_, index) =>
        ownSetView({ performanceId: `own-set-${index + 1}`, position: index + 1 }),
      );
      const others = Array.from({ length: 39 }, (_, index) =>
        ownExerciseView({
          performanceId: `own-exercise-${index + 2}`,
          exerciseId: `pool-exercise-${index + 2}`,
          exerciseName: `Exercise ${index + 2}`,
          position: index + 2,
        }),
      );
      const { host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet(sets), ...others] })),
      });

      expect(button(host, 'Add set').disabled).toBe(true);
      expect(button(host, 'Add an exercise').disabled).toBe(true);
      expect(Array.from(host.querySelectorAll('.own-limit')).map((line) => textOf(line))).toEqual([
        'An exercise holds at most 20 sets.',
        'A workout holds at most 40 exercises.',
      ]);
      // Taking away is still open.
      expect(button(host, 'Remove last set').disabled).toBe(false);
    });
  });

  describe('kg or lb (TRN-016, TRN-029)', () => {
    /** Bench press, first in the workout and never done before: nothing to start a unit from. */
    const newBench = (sets: OwnWorkoutSetView[]) =>
      ownExerciseView({
        performanceId: 'own-exercise-2',
        exerciseId: POOL_BENCH_PRESS.id,
        exerciseName: 'Bench press',
        position: 1,
        sets,
      });
    /** Goblet squat, added second, last done in kg. */
    const addedGoblet = (sets: OwnWorkoutSetView[]) =>
      ownExerciseView({ position: 2, previousPerformance: LAST_TIME, sets });

    it('starts where last time puts it once an exercise is added, and a load typed before takes it', async () => {
      const benchSet = [ownSetView({ performanceId: 'own-set-5' })];
      const addExercise = vi.fn<OwnWorkoutApi['addExercise']>(() =>
        of(ownWorkoutView({ version: 6, exercises: [newBench(benchSet), addedGoblet([])] })),
      );
      const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
        of(
          ownWorkoutView({
            version: 7,
            exercises: [newBench(benchSet), addedGoblet([ownSetView()])],
          }),
        ),
      );
      const recordMyTrainingSet = vi.fn(() =>
        of(
          saved({
            setPerformanceId: 'own-set-5',
            executionVersion: 8,
            actualRepetitions: 8,
            actualLoad: 60,
          }),
        ),
      );
      const { fixture, host } = await render({
        today: ownDay(ownWorkoutView({ exercises: [newBench(benchSet)] })),
        own: { addExercise, addSet },
        api: { recordMyTrainingSet },
      });

      // Nothing says kg or lb yet: no coach, and no last time.
      expect(field(host, 'kg').checked).toBe(false);
      expect(field(host, 'lb').checked).toBe(false);
      const [typed] = setCards(host);
      expect(textOf(query(typed, '.set-previous'))).toBe('Last time —');
      fill(typed, 'Weight', '60');
      fill(typed, 'Actual repetitions', '8');
      await settle(fixture);

      press(host, 'Add an exercise');
      await settle(fixture);
      pick('Add Goblet squat').click();
      await settle(fixture);
      press(sheet(), 'Done');
      await settle(fixture);

      // Goblet squat was last done in kg: the workout is in kg, its set starting at last time's load.
      expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Goblet squat']);
      expect(field(host, 'kg').checked).toBe(true);
      expect(field(host, 'lb').checked).toBe(false);
      const [goblet] = setCards(host);
      expect(field(goblet, 'Weight (kg)').value).toBe('24');
      expect(field(goblet, 'Actual repetitions').value).toBe('10');

      // The load typed before any unit was shown keeps its number, in the unit now shown.
      press(host, 'Previous exercise');
      await settle(fixture);
      const [bench] = setCards(host);
      expect(field(bench, 'Weight (kg)').value).toBe('60');
      press(bench, 'Log set');
      await settle(fixture);

      expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-5', {
        repetitions: 8,
        load: 60,
        loadUnit: 'Kilogram',
        rpe: null,
        rir: null,
        isCompleted: true,
        clientNote: null,
        version: 7,
        idempotencyKey: expect.any(String),
      });
      expect(errorLine(host)).toBe('');
      expect(host.textContent).not.toContain('Select kg or lb before saving a load.');
    });

    it('holds the unit for every exercise: one last done in the other unit starts with no load, its last time beside it', async () => {
      /** Dumbbell curl, last done in lb: 30 lb × 12 on Tue 10 Nov. */
      const curl = ownExerciseView({
        performanceId: 'own-exercise-2',
        exerciseId: 'pool-dumbbell-curl',
        exerciseName: 'Dumbbell curl',
        position: 2,
        previousPerformance: {
          date: '2026-11-10',
          bestLoad: 30,
          unit: 'Pound',
          repetitions: 12,
          rpe: null,
          sets: [{ position: 1, repetitions: 12, load: 30, loadUnit: 'Pound', rpe: null }],
        },
        sets: [ownSetView({ performanceId: 'own-set-2' })],
      });
      const recordMyTrainingSet = vi.fn(() =>
        of(
          saved({
            setPerformanceId: 'own-set-2',
            actualRepetitions: 12,
            actualLoad: 14,
            actualLoadUnit: 'Kilogram',
          }),
        ),
      );
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet(), curl] })),
        api: { recordMyTrainingSet },
      });

      // Goblet squat, first, was last done in kg: the workout is in kg.
      expect(field(host, 'kg').checked).toBe(true);
      expect(field(setCards(host)[0], 'Weight (kg)').value).toBe('24');

      press(host, 'Next exercise →');
      await settle(fixture);
      expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Dumbbell curl']);
      expect(field(host, 'kg').checked).toBe(true);
      expect(textOf(query(host, '.previous-performance strong'))).toBe('30 lb × 12');
      const [set] = setCards(host);
      // Last time stays in the unit it was lifted in; its number is never shown as kg.
      expect(textOf(query(set, '.set-previous'))).toBe('Last time 30 lb × 12');
      expect(field(set, 'Weight (kg)').value).toBe('');
      expect(field(set, 'Actual repetitions').value).toBe('12');

      fill(set, 'Weight (kg)', '14');
      await settle(fixture);
      press(set, 'Log set');
      await settle(fixture);

      expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-2', {
        repetitions: 12,
        load: 14,
        loadUnit: 'Kilogram',
        rpe: null,
        rir: null,
        isCompleted: true,
        clientNote: null,
        version: 5,
        idempotencyKey: expect.any(String),
      });
      expect(errorLine(host)).toBe('');
    });

    /** Goblet squat last time in lb: 50 lb × 10 on Tue 10 Nov. */
    const LAST_TIME_IN_POUNDS: PreviousExercisePerformanceView = {
      date: '2026-11-10',
      bestLoad: 50,
      unit: 'Pound',
      repetitions: 10,
      rpe: null,
      sets: [{ position: 1, repetitions: 10, load: 50, loadUnit: 'Pound', rpe: null }],
    };

    it('shows the account’s chosen kg on an exercise never done before, and a typed load logs in it', async () => {
      const recordMyTrainingSet = vi.fn(() =>
        of(saved({ setPerformanceId: 'own-set-5', actualRepetitions: 8, actualLoad: 60 })),
      );
      const { fixture, host, units } = await render({
        today: ownDay(
          ownWorkoutView({ exercises: [newBench([ownSetView({ performanceId: 'own-set-5' })])] }),
        ),
        api: { recordMyTrainingSet },
        accountUnit: 'Kilogram',
      });

      expect(field(host, 'kg').checked).toBe(true);
      expect(field(host, 'lb').checked).toBe(false);
      const [bench] = setCards(host);
      expect(textOf(query(bench, '.set-previous'))).toBe('Last time —');
      fill(bench, 'Weight (kg)', '60');
      fill(bench, 'Actual repetitions', '8');
      await settle(fixture);
      press(bench, 'Log set');
      await settle(fixture);

      expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-5', {
        repetitions: 8,
        load: 60,
        loadUnit: 'Kilogram',
        rpe: null,
        rir: null,
        isCompleted: true,
        clientNote: null,
        version: 5,
        idempotencyKey: expect.any(String),
      });
      expect(units.adopt).not.toHaveBeenCalled();
    });

    it('opens an exercise last done in lb in lb, whatever the account’s kg', async () => {
      const { host } = await render({
        today: ownDay(
          gobletWorkout({
            exercises: [ownExerciseView({ previousPerformance: LAST_TIME_IN_POUNDS })],
          }),
        ),
        accountUnit: 'Kilogram',
      });

      expect(field(host, 'lb').checked).toBe(true);
      expect(field(host, 'kg').checked).toBe(false);
      expect(field(setCards(host)[0], 'Weight (lb)').value).toBe('50');
    });

    it('moves from the account’s kg to lb when an exercise last done in lb is added', async () => {
      const benchSet = [ownSetView({ performanceId: 'own-set-5' })];
      const gobletInPounds = (sets: OwnWorkoutSetView[]) =>
        ownExerciseView({ position: 2, previousPerformance: LAST_TIME_IN_POUNDS, sets });
      const addExercise = vi.fn<OwnWorkoutApi['addExercise']>(() =>
        of(ownWorkoutView({ version: 6, exercises: [newBench(benchSet), gobletInPounds([])] })),
      );
      const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
        of(
          ownWorkoutView({
            version: 7,
            exercises: [newBench(benchSet), gobletInPounds([ownSetView()])],
          }),
        ),
      );
      const { fixture, host } = await render({
        today: ownDay(ownWorkoutView({ exercises: [newBench(benchSet)] })),
        own: { addExercise, addSet },
        accountUnit: 'Kilogram',
      });
      // Nothing in the workout names a unit yet: the account's is shown.
      expect(field(host, 'kg').checked).toBe(true);

      press(host, 'Add an exercise');
      await settle(fixture);
      pick('Add Goblet squat').click();
      await settle(fixture);
      press(sheet(), 'Done');
      await settle(fixture);

      expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Goblet squat']);
      expect(field(host, 'lb').checked).toBe(true);
      expect(field(host, 'kg').checked).toBe(false);
      expect(field(setCards(host)[0], 'Weight (lb)').value).toBe('50');

      // The whole workout is in lb now, nothing converted.
      press(host, 'Previous exercise');
      await settle(fixture);
      expect(field(setCards(host)[0], 'Weight (lb)').value).toBe('');
    });
  });

  describe('discarding it (trainee fix plan T9c, D5)', () => {
    /** The header's menu of a running workout of one's own. */
    const more = (host: HTMLElement) =>
      host.querySelector<HTMLButtonElement>(
        '.player-top button[aria-label="More for this workout"]',
      );

    async function chooseDiscard(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
      const host = fixture.nativeElement as HTMLElement;
      more(host)!.click();
      await settle(fixture);
      const choices = menuChoices(more(host)!);
      expect(choices.map((item) => textOf(item.querySelector('.item-title')))).toEqual([
        'Discard workout',
      ]);
      expect(choices[0].classList).toContain('danger');
      choices[0].click();
      await settle(fixture);
    }

    function threeLogged(): OwnWorkoutView {
      return gobletWorkout({
        exercises: [
          goblet([loggedOwnSetView(), secondSet(true)]),
          deadlift([loggedOwnSetView({ performanceId: 'own-set-3' })]),
        ],
      });
    }

    it('offers More for this workout, 44 px, on a running workout of one’s own, and none on a program’s', async () => {
      const program: ClientWorkoutView = {
        sessionId: 'session-1',
        mesocycleId: 'mesocycle-1',
        workoutExecutionId: 'execution-1',
        name: 'Lower A',
        coachNotes: null,
        status: 'InProgress',
        exercises: [],
        notes: [],
        executionVersion: 3,
      };
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout(), [program]),
        upcoming: { hasAssignedProgram: true, hasVisibleSessions: true },
      });

      expect(more(host)).not.toBeNull();
      expect(more(host)!.classList).toContain('trigger-touch');

      button(host, 'Choose workout').click();
      await settle(fixture);
      menuChoices(button(host, 'Choose workout'))[1].click();
      await settle(fixture);
      expect(textOf(query(host, '.player-top h1'))).toBe('Lower A');
      // A program's workout is finished, even empty, and stays in history (D5): no menu, and Finish, not
      // Discard, under its empty page.
      expect(more(host)).toBeNull();
      expect(host.querySelector('[data-discard-workout]')).toBeNull();
      expect(
        Array.from(host.querySelectorAll('.player-actions button')).map((item) => textOf(item)),
      ).toEqual(['Finish workout']);
    });

    it('asks in the danger colour, counting its logged sets, then goes to Today with a toast', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, own, refresh } = await render({ today: ownDay(threeLogged()) });
        const toast = vi.spyOn(TestBed.inject(UiToast), 'show');

        await chooseDiscard(fixture);
        const asked = dialog()!;
        expect(textOf(query(asked, 'h2'))).toBe('Discard this workout?');
        expect(textOf(query(asked, '.message'))).toBe(
          'Its 3 logged sets go with it. It won’t be in your history.',
        );
        const answers = Array.from(asked.querySelectorAll<HTMLButtonElement>('.actions button'));
        expect(answers.map(textOf)).toEqual(['Keep training', 'Discard workout']);
        expect(answers[1].classList).toContain('danger');
        // Over the player it is dark, as every question of the player's is.
        expect(asked.closest('.cdk-overlay-pane')?.getAttribute('data-mode')).toBe('dark');

        press(asked, 'Discard workout');
        await settle(fixture);

        expect(own.discard).toHaveBeenCalledExactlyOnceWith('own-1', 5);
        // A fresh antiforgery token first: a write straight after sign-in is refused without it.
        expect(Math.max(...refresh.mock.invocationCallOrder)).toBeLessThan(
          vi.mocked(own.discard).mock.invocationCallOrder[0],
        );
        expect(navigate).toHaveBeenCalledWith(['/']);
        expect(toast).toHaveBeenCalledWith('Workout discarded.', { tone: 'success' });
        // Nothing it held is asked about on the way out.
        expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      } finally {
        navigate.mockRestore();
      }
    });

    it('keeps it with Keep training, and says one logged set in the singular', async () => {
      const { fixture, host, own } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet([loggedOwnSetView(), secondSet()])] })),
      });

      await chooseDiscard(fixture);
      expect(textOf(query(dialog()!, '.message'))).toBe(
        'Its logged set goes with it. It won’t be in your history.',
      );
      press(dialog()!, 'Keep training');
      await settle(fixture);

      expect(own.discard).not.toHaveBeenCalled();
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
    });

    it('stops a rest still running, with no word (UI plan R7.3)', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host } = await render({
          today: ownDay(gobletWorkout({ exercises: [] })),
        });
        const rests = TestBed.inject(RestClock);
        rests.start(90, { sessionId: 'session-1', name: 'Lower A', exercise: null, own: false });
        await settle(fixture);

        press(host, 'Discard workout');
        await settle(fixture);
        press(dialog()!, 'Discard workout');
        await settle(fixture);

        expect(rests.remaining()).toBe(0);
        expect(rests.over()).toBe(false);
        expect(TestBed.inject(ClientDayStore).rest()).toBeNull();
      } finally {
        navigate.mockRestore();
      }
    });

    it('stops the workout’s own rest, started by a ✓ (the trainee fix plan’s CX12), with no word', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host, own } = await render({
          today: ownDay(gobletWorkout({ exercises: [goblet([ownSetView(), secondSet()])] })),
        });
        const rests = TestBed.inject(RestClock);
        press(setCards(host)[0], 'Log set');
        await settle(fixture);
        expect(rests.remaining()).toBe(90);

        await chooseDiscard(fixture);
        press(dialog()!, 'Discard workout');
        await settle(fixture);

        expect(own.discard).toHaveBeenCalledOnce();
        expect(rests.remaining()).toBe(0);
        expect(rests.over()).toBe(false);
        expect(TestBed.inject(ClientDayStore).rest()).toBeNull();
      } finally {
        navigate.mockRestore();
      }
    });

    it('discards an empty workout from the button where Finish was: nothing in it is kept', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host, own } = await render({
          today: ownDay(gobletWorkout({ exercises: [] })),
        });

        press(host, 'Discard workout');
        await settle(fixture);
        expect(textOf(query(dialog()!, '.message'))).toBe('Nothing in it is kept.');
        press(dialog()!, 'Discard workout');
        await settle(fixture);

        expect(own.discard).toHaveBeenCalledExactlyOnceWith('own-1', 5);
        expect(navigate).toHaveBeenCalledWith(['/']);
      } finally {
        navigate.mockRestore();
      }
    });

    it('drops sets typed and not logged with it, without asking about them', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host, own } = await render();
        fill(setCards(host)[0], 'Reps', '9');
        await settle(fixture);

        await chooseDiscard(fixture);
        expect(textOf(query(dialog()!, '.message'))).toBe('Nothing in it is kept.');
        press(dialog()!, 'Discard workout');
        await settle(fixture);

        expect(own.discard).toHaveBeenCalledTimes(1);
        expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      } finally {
        navigate.mockRestore();
      }
    });

    it('waits for a set still saving, and sends the version the set left', async () => {
      const save = new Subject<WorkoutSetSaveView>();
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host, own } = await render({
          api: { recordMyTrainingSet: vi.fn(() => save) },
        });
        fill(setCards(host)[0], 'Reps', '10');
        await settle(fixture);
        press(setCards(host)[0], 'Log set');
        await settle(fixture);

        await chooseDiscard(fixture);
        // The ✓ on its way counts as logged.
        expect(textOf(query(dialog()!, '.message'))).toBe(
          'Its logged set goes with it. It won’t be in your history.',
        );
        press(dialog()!, 'Discard workout');
        await settle(fixture);
        expect(own.discard).not.toHaveBeenCalled();

        save.next(saved());
        save.complete();
        await settle(fixture);
        expect(own.discard).toHaveBeenCalledExactlyOnceWith('own-1', 7);
      } finally {
        navigate.mockRestore();
      }
    });

    it('reads it again when it changed on another phone, says so, stays, and the next try sends the new version', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const discard = vi
          .fn()
          .mockReturnValueOnce(
            throwError(() =>
              refused('concurrency_conflict', 'Training data was changed by another request.'),
            ),
          )
          .mockReturnValue(of(undefined));
        const getMyTrainingToday = vi
          .fn()
          .mockReturnValueOnce(of(ownDay()))
          .mockReturnValue(of(ownDay(gobletWorkout({ version: 6 }))));
        const { fixture, host, api } = await render({
          own: { discard },
          api: { getMyTrainingToday },
        });

        await chooseDiscard(fixture);
        press(dialog()!, 'Discard workout');
        await settle(fixture);

        expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
        expect(errorLine(host)).toBe(
          'This workout changed on another phone or tab. It’s up to date now, so try again.',
        );
        expect(navigate).not.toHaveBeenCalled();
        expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);

        await chooseDiscard(fixture);
        press(dialog()!, 'Discard workout');
        await settle(fixture);
        expect(discard).toHaveBeenLastCalledWith('own-1', 6);
        expect(navigate).toHaveBeenCalledWith(['/']);
      } finally {
        navigate.mockRestore();
      }
    });

    it('sends nothing when the workspace changes while the token is read, and stays put', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, own, refresh, tenant } = await render();
        let letGo: () => void = () => undefined;
        refresh.mockImplementationOnce(() => new Promise<void>((resolve) => (letGo = resolve)));

        await chooseDiscard(fixture);
        press(dialog()!, 'Discard workout');
        await settle(fixture);
        tenant.set('another-space');
        await settle(fixture);
        letGo();
        await settle(fixture);

        expect(own.discard).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalledWith(['/']);
      } finally {
        navigate.mockRestore();
      }
    });

    it('says so when it was finished on another phone, and keeps it on show, read only', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay()))
        .mockReturnValue(of(ownDay(null)));
      const discard = vi.fn(() =>
        throwError(() => refused('workout_immutable', 'Completed workout history is immutable.')),
      );
      const { fixture, host } = await render({ api: { getMyTrainingToday }, own: { discard } });

      await chooseDiscard(fixture);
      press(dialog()!, 'Discard workout');
      await settle(fixture);

      expect(errorLine(host)).toBe(
        'This workout was finished on another phone or tab, so it can’t be discarded now.',
      );
      expect(textOf(query(host, 'app-status-label'))).toBe('Completed · read only');
      expect(more(host)).toBeNull();
    });

    it('takes a workout discarded on another phone out of the player, where it read as finished before', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay()))
        .mockReturnValue(of(ownDay(null)));
      const removeExercise = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
      const get = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 404 })));
      const { fixture, host } = await render({
        api: { getMyTrainingToday },
        own: { removeExercise, get },
      });

      press(host, 'Remove exercise');
      await settle(fixture);

      expect(get).toHaveBeenCalledExactlyOnceWith('own-1');
      expect(host.querySelector('.workout-exercise')).toBeNull();
      expect(host.textContent).not.toContain('Completed · read only');
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });
  });

  describe('when it changed or closed elsewhere', () => {
    it('reads it again when it changed on another phone, says so, and removes on the version it has now', async () => {
      const left = deadlift([ownSetView({ performanceId: 'own-set-2' })]);
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay(gobletWorkout({ exercises: [goblet(), left] }))))
        .mockReturnValue(
          of(
            ownDay(
              gobletWorkout({ version: 8, exercises: [goblet([ownSetView(), secondSet()]), left] }),
            ),
          ),
        );
      const removeExercise = vi
        .fn()
        .mockReturnValueOnce(
          throwError(() =>
            refused('concurrency_conflict', 'Training data was changed by another request.'),
          ),
        )
        .mockReturnValueOnce(of(gobletWorkout({ version: 9, exercises: [left] })));
      const { fixture, host } = await render({
        api: { getMyTrainingToday },
        own: { removeExercise },
      });

      press(host, 'Remove exercise');
      await settle(fixture);

      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      // A change of an exercise is never sent again by itself.
      expect(removeExercise).toHaveBeenCalledTimes(1);
      expect(errorLine(host)).toBe(
        'This workout changed on another phone or tab. It’s up to date now, so try again.',
      );
      expect(host.textContent).not.toContain('Training data was changed by another request.');
      expect(setCards(host)).toHaveLength(2);

      press(host, 'Remove exercise');
      await settle(fixture);
      expect(removeExercise).toHaveBeenLastCalledWith('own-1', 'own-exercise-1', 8);
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Romanian deadlift']);
      expect(errorLine(host)).toBe('');
    });

    it('keeps it on show, read only, once it was finished on another phone', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay()))
        // Today's read carries only an unfinished workout of one's own.
        .mockReturnValue(of(ownDay(null)));
      const removeExercise = vi.fn(() =>
        throwError(() => refused('workout_immutable', 'Completed workout history is immutable.')),
      );
      const { fixture, host, api } = await render({
        api: { getMyTrainingToday },
        own: { removeExercise },
      });

      press(host, 'Remove exercise');
      await settle(fixture);

      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(errorLine(host)).toBe(
        'This workout was finished on another phone or tab, so it can’t change now.',
      );
      expect(textOf(query(host, 'app-status-label'))).toBe('Completed · read only');
      expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
      for (const control of [
        '[data-add-set]',
        '[data-remove-set]',
        '[data-remove-exercise]',
        '[data-add-exercise]',
        '.log-set',
        '.finish-button',
      ]) {
        expect(host.querySelector(control), control).toBeNull();
      }
      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('says an exercise finished elsewhere with no sets had none logged, inviting nothing', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay(gobletWorkout({ exercises: [goblet([])] }))))
        .mockReturnValue(of(ownDay(null)));
      const addSet = vi.fn(() =>
        throwError(() => refused('workout_immutable', 'Completed workout history is immutable.')),
      );
      const { fixture, host } = await render({ api: { getMyTrainingToday }, own: { addSet } });
      expect(textOf(query(host, '.own-no-sets'))).toBe('No sets yet. Add one to log it.');

      press(host, 'Add set');
      await settle(fixture);

      expect(textOf(query(host, 'app-status-label'))).toBe('Completed · read only');
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
      expect(textOf(query(host, '.own-no-sets'))).toBe('No sets were logged for this exercise.');
      expect(host.textContent).not.toContain('Add one to log it.');
      expect(host.querySelector('[data-add-set]')).toBeNull();
    });

    it('says a workout finished elsewhere with nothing in it holds no exercises, inviting none', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay(gobletWorkout({ exercises: [] }))))
        .mockReturnValue(of(ownDay(null)));
      const addExercise = vi.fn(() =>
        throwError(() => refused('workout_immutable', 'Completed workout history is immutable.')),
      );
      const { fixture, host } = await render({
        api: { getMyTrainingToday },
        own: { addExercise },
      });
      expect(textOf(query(host, '.own-empty h2'))).toBe('No exercises yet');

      press(host, 'Add an exercise');
      await settle(fixture);
      pick('Add Plank').click();
      await settle(fixture);
      expect(textOf(query(sheet(), 'p.problem[role="alert"]'))).toBe(
        'This workout was finished on another phone or tab, so it can’t change now.',
      );
      press(sheet(), 'Done');
      await settle(fixture);

      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(textOf(query(host, 'app-status-label'))).toBe('Completed · read only');
      expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
      expect(textOf(query(host, '.own-empty h2'))).toBe('No exercises');
      expect(textOf(query(host, '.own-empty p'))).toBe(
        'This workout was finished with no exercises in it.',
      );
      expect(host.textContent).not.toContain('Add your first exercise');
      expect(host.querySelector('[data-add-exercise]')).toBeNull();
      expect(host.querySelector('.finish-button')).toBeNull();
    });

    it('reads access again when a change is refused for it, and says Training is closed', async () => {
      const getMyUpcomingTraining = vi
        .fn()
        .mockReturnValueOnce(of(upcoming()))
        .mockReturnValue(of(upcoming({ isAllowed: false, accessReason: 'MembershipInactive' })));
      // The own-workout routes forbid with no body.
      const removeExercise = vi.fn(() => throwError(() => new HttpErrorResponse({ status: 403 })));
      const { fixture, host, api } = await render({
        api: { getMyUpcomingTraining },
        own: { removeExercise },
      });

      press(host, 'Remove exercise');
      await settle(fixture);

      expect(getMyUpcomingTraining).toHaveBeenCalledTimes(2);
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);
      expect(errorLine(host)).toBe(
        'Training isn’t open for you right now, so this workout can’t change.',
      );
      expect(textOf(query(host, 'app-empty-state h2'))).toBe('Training is not available');
      expect(textOf(query(host, 'app-empty-state p'))).toBe(
        'You no longer train with TB Gym, so training is closed.',
      );
    });
  });

  describe('routines at the finish (the trainee fix plan’s T10b, D9)', () => {
    const routinesOn = (list = routinesView([])) => ({
      routines: vi.fn<OwnWorkoutApi['routines']>(() => of(list)),
    });
    /** A workout started from Push day (Goblet squat, 3 sets), with the sets given. */
    const fromPushDay = (sets: OwnWorkoutSetView[]) =>
      ownDay(
        gobletWorkout({
          name: 'Push day',
          sourceRoutineId: 'routine-1',
          exercises: [goblet(sets)],
        }),
      );
    const nameBox = () => field(dialog()!, 'Name this workout (optional)');

    it('asks the workout’s name in Finish workout? while the house keeps routines, and finishes it under that name', async () => {
      const { fixture, host, api } = await render({ own: routinesOn() });
      // Its title reads "Your workout" (CX03b2), while the box still compares the stored "Workout".
      expect(textOf(query(host, '.player-top h1'))).toBe('Your workout');

      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Finish workout?');
      expect(textOf(query(dialog()!, '.message'))).toBe(
        'Nothing is logged yet. Finish it empty, or discard it.',
      );
      // A workout still named only "Workout" gives the box nothing to start from.
      expect(nameBox().value).toBe('');
      expect(nameBox().getAttribute('maxlength')).toBe('60');
      expect(nameBox().getAttribute('dir')).toBe('auto');
      fill(dialog()!, 'Name this workout (optional)', '  Push day ');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', {
        version: 5,
        name: 'Push day',
      });
      expect(textOf(query(host, '.finish-summary p[dir="auto"]'))).toBe('Push day');
    });

    it('shows a routine’s name as it is on the title and the region (CX03b2)', async () => {
      const { host } = await render({ today: fromPushDay([ownSetView()]), own: routinesOn() });

      expect(textOf(query(host, '.player-top h1'))).toBe('Push day');
      expect(query(host, 'article.workout').getAttribute('aria-label')).toBe('Push day');
    });

    it('keeps the workout’s name when the box is left as it was, and Keep training finishes nothing', async () => {
      const { fixture, host, api } = await render({ own: routinesOn() });

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Keep training');
      await settle(fixture);
      expect(api.completeMyWorkout).not.toHaveBeenCalled();

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', { version: 5 });
      expect(host.querySelector('.finish-summary p[dir="auto"]')).toBeNull();
    });

    it('asks no name and offers no routine while the house keeps routines switched off', async () => {
      const routines = vi.fn<OwnWorkoutApi['routines']>(() =>
        throwError(() => new HttpErrorResponse({ status: 404 })),
      );
      const { fixture, host } = await render({ own: { routines } });

      press(host, 'Finish workout');
      await settle(fixture);
      expect(routines).toHaveBeenCalledTimes(1);
      expect(dialog()!.querySelector('input')).toBeNull();
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(host.querySelector('app-finish-routine')).toBeNull();
    });

    it('saves the finished workout as a routine from the finish screen, its name typed at the finish', async () => {
      const saveRoutine = vi.fn<OwnWorkoutApi['saveRoutine']>(() =>
        of(routineView({ name: 'Push day' })),
      );
      const { fixture, host } = await render({ own: { ...routinesOn(), saveRoutine } });

      press(host, 'Finish workout');
      await settle(fixture);
      fill(dialog()!, 'Name this workout (optional)', 'Push day');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      const save = button(query(host, '.finish-summary'), 'Save as a routine');
      expect(save.classList).toContain('tb-button--outlined');
      // What Free keeps, before the limit (CX21b2, L271): a quiet line under the button.
      const count = query(host, '[data-routine-count]');
      expect(textOf(count)).toBe('Routines saved: 0 of 3');
      expect(save.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Back to Today stays the finish screen's one filled way on, after it.
      expect(
        save.compareDocumentPosition(query(host, '.finish-home')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      save.click();
      await settle(fixture);
      expect(textOf(query(sheet(), 'h2'))).toBe('Save as a routine');
      expect(field(sheet(), 'Name').value).toBe('Push day');
      press(sheet(), 'Save routine');
      await settle(fixture);

      expect(saveRoutine).toHaveBeenCalledExactlyOnceWith('Push day', 'own-1');
      const savedLine = query(host, '[data-routine-saved]');
      expect(textOf(savedLine)).toBe('Saved as a routine. Start it from Today or Training.');
      // The button that had focus is gone: the line in its place takes it, and is read out.
      expect(savedLine.getAttribute('role')).toBe('status');
      expect(document.activeElement).toBe(savedLine);
      expect(host.querySelector('[data-save-routine]')).toBeNull();
      expect(host.querySelector('[data-routine-count]')).toBeNull();
      expect(host.querySelector('[data-routine-limit]')).toBeNull();
    });

    it('reads the routines for a workout started in the player itself, and asks its name at the finish', async () => {
      const routines = vi.fn<OwnWorkoutApi['routines']>(() => of(routinesView([])));
      const { fixture, host } = await render({
        today: ownDay(null),
        own: { routines, start: vi.fn(() => of(gobletWorkout())) },
      });
      expect(routines).not.toHaveBeenCalled();

      press(host, 'Start a workout');
      await settle(fixture);
      expect(routines).toHaveBeenCalledTimes(1);
      press(host, 'Finish workout');
      await settle(fixture);
      expect(nameBox()).not.toBeNull();
    });

    it('waits for the routines’ read before asking Finish workout?, so a quick Finish still asks the name', async () => {
      const answer = new Subject<ReturnType<typeof routinesView>>();
      const { fixture, host } = await render({
        own: { routines: vi.fn<OwnWorkoutApi['routines']>(() => answer) },
      });

      press(host, 'Finish workout');
      await settle(fixture);
      expect(dialog()).toBeNull();
      answer.next(routinesView([]));
      answer.complete();
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Finish workout?');
      expect(nameBox()).not.toBeNull();
    });

    it('asks before the save sheet closes on a name typed and not saved', async () => {
      const saveRoutine = vi.fn<OwnWorkoutApi['saveRoutine']>(() => of(routineView()));
      const { fixture, host } = await render({ own: { ...routinesOn(), saveRoutine } });
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      press(host, 'Save as a routine');
      await settle(fixture);

      fill(sheet(), 'Name', 'Legs');
      await settle(fixture);
      press(sheet(), 'Cancel');
      await settle(fixture);
      const question = dialog()!;
      expect(textOf(query(question, 'h2'))).toBe('Discard what you typed?');
      expect(question.closest('.tb-modal-pane')?.getAttribute('data-mode')).toBe('dark');
      press(question, 'Keep editing');
      await settle(fixture);
      expect(field(sheet(), 'Name').value).toBe('Legs');
      expect(saveRoutine).not.toHaveBeenCalled();
    });

    it('says Free’s limit in Save’s place once the trainee keeps as many as they may, with what Pro keeps and costs', async () => {
      const { fixture, host, housePlans } = await render({
        own: routinesOn(routinesView([routineView(), routineView(), routineView()])),
      });

      press(host, 'Finish workout');
      await settle(fixture);
      expect(housePlans.plans).not.toHaveBeenCalled();
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(host.querySelector('[data-save-routine]')).toBeNull();
      expect(host.querySelector('[data-routine-count]')).toBeNull();
      expect(textOf(query(host, '[data-routine-limit]'))).toBe(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
      // CX21b2 (L270): the price in the shelf's words, with no way to pay before paying opens. It lands a turn
      // after the limit, which a loaded machine shows.
      expect(housePlans.plans).toHaveBeenCalledTimes(1);
      await settle(fixture);
      expect(textOf(query(host, '[data-price-line]'))).toBe(
        'With Pro · USD 10 for 5 weeks · paying opens soon',
      );
      expect(host.querySelector('[data-get-pro]')).toBeNull();
      // Back to Today stays after it, the finish's one filled way on.
      expect(
        query(host, '[data-price-line]').compareDocumentPosition(query(host, '.finish-home')) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('says a paid plan’s limit alone at the finish, with no count before it and no price', async () => {
      const paid = await render({
        own: routinesOn(routinesView([routineView()], { limit: 50, isFreeLimit: false })),
      });
      press(paid.host, 'Finish workout');
      await settle(paid.fixture);
      press(dialog()!, 'Confirm finish');
      await settle(paid.fixture);
      expect(button(paid.host, 'Save as a routine')).toBeTruthy();
      expect(paid.host.querySelector('[data-routine-count]')).toBeNull();
      TestBed.resetTestingModule();

      const full = await render({
        own: routinesOn(
          routinesView(
            Array.from({ length: 50 }, (_, index) => routineView({ routineId: `r${index}` })),
            { limit: 50, isFreeLimit: false, canSave: false },
          ),
        ),
      });
      press(full.host, 'Finish workout');
      await settle(full.fixture);
      press(dialog()!, 'Confirm finish');
      await settle(full.fixture);
      expect(textOf(query(full.host, '[data-routine-limit]'))).toBe(
        'You can keep 50 routines. Remove one to save another.',
      );
      expect(full.host.querySelector('[data-price-line]')).toBeNull();
      expect(full.housePlans.plans).not.toHaveBeenCalled();
    });

    it('offers Update {name} to match, in one tap, after a workout from a routine that came out different', async () => {
      const changeRoutine = vi.fn<OwnWorkoutApi['changeRoutine']>(() =>
        of(routineView({ version: 2, exercises: [routineExerciseView({ sets: 1 })] })),
      );
      const { fixture, host, api } = await render({
        today: fromPushDay([loggedOwnSetView()]),
        own: { ...routinesOn(routinesView([routineView()])), changeRoutine },
      });

      press(host, 'Finish workout');
      await settle(fixture);
      // The routine's name is the workout's own: left as it is, nothing more is sent.
      expect(nameBox().value).toBe('Push day');
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', { version: 5 });

      expect(host.querySelector('[data-save-routine]')).toBeNull();
      const update = button(host, 'Update Push day to match');
      expect(update.classList).toContain('tb-button--outlined');
      update.click();
      await settle(fixture);

      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(changeRoutine).toHaveBeenCalledExactlyOnceWith('routine-1', {
        version: 1,
        fromWorkoutId: 'own-1',
      });
      expect(textOf(query(host, '[data-routine-updated]'))).toBe(
        'Push day now matches this workout.',
      );
    });

    it('offers nothing for a routine done as it is, and says why an update was refused', async () => {
      const done = await render({
        today: fromPushDay(
          [1, 2, 3].map((position) =>
            loggedOwnSetView({ performanceId: `own-set-${position}`, position }),
          ),
        ),
        own: routinesOn(routinesView([routineView()])),
      });
      press(done.host, 'Finish workout');
      await settle(done.fixture);
      press(dialog()!, 'Confirm finish');
      await settle(done.fixture);
      expect(done.host.querySelector('[data-update-routine]')).toBeNull();
      expect(done.host.querySelector('[data-save-routine]')).toBeNull();
      TestBed.resetTestingModule();

      const routines = vi.fn<OwnWorkoutApi['routines']>(() => of(routinesView([routineView()])));
      const changeRoutine = vi.fn<OwnWorkoutApi['changeRoutine']>(() =>
        throwError(() => refused('concurrency_conflict', 'Changed.')),
      );
      const { fixture, host } = await render({
        today: fromPushDay([loggedOwnSetView()]),
        own: { routines, changeRoutine },
      });
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      press(host, 'Update Push day to match');
      await settle(fixture);

      expect(textOf(query(host, 'app-finish-routine [role="alert"]'))).toBe(
        'This routine changed on another phone or tab. It’s up to date now, so try again.',
      );
      expect(routines).toHaveBeenCalledTimes(2);
    });
  });

  describe('finishing and leaving', () => {
    /** The router leaves the player for another page of TB Gym and comes back: a new page, the same app (CX05b2). */
    async function leaveAndReturn(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
      expect(await fixture.componentInstance.canLeave()).toBe(true);
      expect(dialog()).toBeNull();
      fixture.destroy();
      const again = TestBed.createComponent(TodayTraining);
      await settle(again);
      return { fixture: again, host: again.nativeElement as HTMLElement };
    }

    it('keeps its typed numbers and note through a route change, and a discard forgets them (CX05b2)', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host, own, api } = await render();
        fill(setCards(host)[0], 'Actual repetitions', '9');
        await toggleFold(fixture, host, 'Workout note');
        fill(host, 'Workout note', 'Short on time today.');
        await settle(fixture);

        const back = await leaveAndReturn(fixture);
        expect(field(setCards(back.host)[0], 'Actual repetitions').value).toBe('9');
        expect(field<HTMLTextAreaElement>(back.host, 'Workout note').value).toBe(
          'Short on time today.',
        );
        expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
        expect(api.addWorkoutNote).not.toHaveBeenCalled();

        // Discarded here, it is gone, and nothing typed for it waits.
        back.host
          .querySelector<HTMLButtonElement>(
            '.player-top button[aria-label="More for this workout"]',
          )!
          .click();
        await settle(back.fixture);
        menuChoices(
          back.host.querySelector<HTMLButtonElement>(
            '.player-top button[aria-label="More for this workout"]',
          )!,
        )[0].click();
        await settle(back.fixture);
        press(dialog()!, 'Discard workout');
        await settle(back.fixture);
        expect(own.discard).toHaveBeenCalledExactlyOnceWith('own-1', 5);
        expect(await back.fixture.componentInstance.canLeave()).toBe(true);
        expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
      } finally {
        navigate.mockRestore();
      }
    });

    it('opens where work is left when a ✓ still out as the person left went in meanwhile', async () => {
      let sent: RecordSetActualRequest | null = null;
      // Set 2 of Goblet squat, empty, or logged as its ✓ sent it.
      const second = (): OwnWorkoutSetView =>
        sent
          ? ownSetView({
              performanceId: 'own-set-2',
              position: 2,
              actualRepetitions: sent.repetitions,
              actualLoad: sent.load,
              actualLoadUnit: sent.loadUnit,
              actualRpe: sent.rpe,
              actualRir: sent.rir,
              clientNote: sent.clientNote,
              isCompleted: true,
            })
          : secondSet();
      const read = vi.fn(() =>
        of(
          ownDay(
            gobletWorkout({
              exercises: [
                goblet([loggedOwnSetView(), second()]),
                deadlift([ownSetView({ performanceId: 'own-set-3' })]),
              ],
            }),
          ),
        ),
      );
      // The ✓ is still out when the person leaves.
      const record = vi.fn(() => new Subject<WorkoutSetSaveView>());
      const { fixture, host, api } = await render({
        api: { getMyTrainingToday: read, recordMyTrainingSet: record },
      });
      expect(shown(host)[1]).toBe('Goblet squat');
      fill(setCards(host)[1], 'Actual repetitions', '8');
      await settle(fixture);
      press(setCards(host)[1], 'Log set');
      await settle(fixture);
      expect(record).toHaveBeenCalledTimes(1);
      sent = (record.mock.calls[0] as unknown[])[2] as RecordSetActualRequest;
      // Left on the deadlift: Goblet squat must not win back the opening as an exercise holding typed numbers.
      press(host, 'Next exercise →');
      await settle(fixture);

      const back = await leaveAndReturn(fixture);
      // The read shows set 2 in as its ✓ sent it: Goblet squat holds nothing typed, so it opens on the deadlift,
      // the exercise last shown (CX45a).
      expect(shown(back.host)[1]).toBe('Romanian deadlift');
      expect(api.recordMyTrainingSet).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
    });

    it('forgets what was kept for a workout of one’s own that today’s read no longer carries', async () => {
      const read = vi
        .fn()
        .mockReturnValueOnce(of(ownDay()))
        .mockReturnValue(of(ownDay(null)));
      const { fixture, host } = await render({ api: { getMyTrainingToday: read } });
      fill(setCards(host)[0], 'Actual repetitions', '9');
      await settle(fixture);
      expect(await fixture.componentInstance.canLeave()).toBe(true);
      expect(TestBed.inject(WorkoutMemory).kept()).toHaveLength(1);
      fixture.destroy();

      // Finished or discarded on another phone: the read carries none running, so nothing waits for it.
      const again = TestBed.createComponent(TodayTraining);
      await settle(again);
      expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('asks before finishing with nothing logged: finish it empty, or discard it (T9c)', async () => {
      const { fixture, host, api } = await render();

      press(host, 'Finish workout');
      await settle(fixture);
      // A finished workout of one's own can still be removed or corrected, so nothing is promised about afterwards.
      expect(textOf(query(dialog()!, '.message'))).toBe(
        'Nothing is logged yet. Finish it empty, or discard it.',
      );
      // Finishing is no danger: its answer keeps the filled look.
      expect(button(dialog()!, 'Confirm finish').classList).not.toContain('danger');
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', { version: 5 });
      expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
      // Every set of one's own was the person's own: the count has no "of" (T5a), in the house's one line (CX14d).
      expect(textOf(query(host, '.finish-summary .finish-line'))).toBe('15 min · 0 sets · 0 moves');
    });

    it('counts the sets logged before finishing, and says only what stays true afterwards (T9c)', async () => {
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet([loggedOwnSetView(), secondSet()])] })),
      });

      press(host, 'Finish workout');
      await settle(fixture);
      // A logged set can be corrected from the workout's page later; an empty one is never logged.
      expect(textOf(query(dialog()!, '.message'))).toBe(
        '1 of 2 sets logged. The empty ones can’t be logged afterwards.',
      );
      press(dialog()!, 'Keep training');
      await settle(fixture);
      fixture.componentInstance['heldDay'].update((day) =>
        day
          ? {
              ...day,
              workouts: day.workouts.map((workout) => ({
                ...workout,
                exercises: workout.exercises.map((exercise) => ({
                  ...exercise,
                  sets: exercise.sets.map((set) => ({ ...set, isCompleted: true })),
                })),
              })),
            }
          : day,
      );
      await settle(fixture);
      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, '.message'))).toBe('2 of 2 sets logged.');
    });

    it('saves a note of one’s own, and before leaving one unsaved asks in words for nobody else', async () => {
      const { fixture, host, api } = await render();
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Short on time today.');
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
      expect(api.addWorkoutNote).toHaveBeenCalledExactlyOnceWith('own-1', {
        exercisePerformanceId: null,
        text: 'Short on time today.',
      });
      expect(saidLine(host)).toBe('Workout note added.');
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      // A trainee's own note says nothing of who is told: nobody ever is (T3b).
      expect(host.querySelector('.note-hint')).toBeNull();
    });

    it('saves a note typed and not saved before finishing, and says so in the question (CX04)', async () => {
      const order: string[] = [];
      const { fixture, host, api } = await render({
        api: {
          addWorkoutNote: vi.fn(() => {
            order.push('note');
            return of(finished());
          }),
          completeMyWorkout: vi.fn(() => {
            order.push('finish');
            return of(finished());
          }),
        },
      });
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Short on time today.');
      await settle(fixture);

      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, '.message'))).toBe(
        'Nothing is logged yet. Finish it empty, or discard it. Your note is saved with the workout.',
      );
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.addWorkoutNote).toHaveBeenCalledExactlyOnceWith('own-1', {
        exercisePerformanceId: null,
        text: 'Short on time today.',
      });
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', { version: 5 });
      expect(order).toEqual(['note', 'finish']);
      expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
      expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
    });

    it('asks the same with the name box while routines are kept, and sends the note before the name (CX04)', async () => {
      const { fixture, host, api } = await render({
        own: { routines: vi.fn(() => of(routinesView([]))) },
      });
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Short on time today.');
      await settle(fixture);

      press(host, 'Finish workout');
      await settle(fixture);
      expect(textOf(query(dialog()!, '.message'))).toBe(
        'Nothing is logged yet. Finish it empty, or discard it. Your note is saved with the workout.',
      );
      fill(dialog()!, 'Name this workout (optional)', 'Push day');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', {
        version: 5,
        name: 'Push day',
      });
      const [noted] = vi.mocked(api.addWorkoutNote).mock.invocationCallOrder;
      const [named] = vi.mocked(api.completeMyWorkout).mock.invocationCallOrder;
      expect(noted).toBeLessThan(named);
    });

    it('finishes nothing when the note is refused: the box keeps its words and Finish works again (CX04)', async () => {
      const addWorkoutNote = vi.fn<ApiClient['addWorkoutNote']>(() =>
        throwError(() =>
          refused(
            'workout_note_limit',
            'You’ve added 30 notes to this workout, the most it holds.',
          ),
        ),
      );
      const { fixture, host, api } = await render({ api: { addWorkoutNote } });
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Short on time today.');
      await settle(fixture);

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.completeMyWorkout).not.toHaveBeenCalled();
      expect(errorLine(host)).toBe(
        'Your note isn’t saved, so the workout isn’t finished yet. You’ve added 30 notes to this workout, the most it holds.',
      );
      expect(field(host, 'Workout note').value).toBe('Short on time today.');
      expect(host.querySelector('.finish-summary')).toBeNull();

      // Once the note goes, Finish finishes.
      addWorkoutNote.mockReturnValue(of(finished()));
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(addWorkoutNote).toHaveBeenCalledTimes(2);
      expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', { version: 5 });
      expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
    });

    it('shows the note among the workout’s notes when it went in but the finish was refused (CX04)', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay()))
        .mockReturnValue(
          of(ownDay(gobletWorkout({ notes: [ownWorkoutNote('Short on time today.')] }))),
        );
      const { fixture, host, api } = await render({
        api: {
          getMyTrainingToday,
          completeMyWorkout: vi.fn(() =>
            throwError(() =>
              refused('workout_state_conflict', 'The workout session is unavailable.'),
            ),
          ),
        },
      });
      await toggleFold(fixture, host, 'Workout note');
      fill(host, 'Workout note', 'Short on time today.');
      await settle(fixture);

      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);

      expect(api.addWorkoutNote).toHaveBeenCalledTimes(1);
      expect(api.completeMyWorkout).toHaveBeenCalledTimes(1);
      expect(errorLine(host)).toBe('The workout session is unavailable.');
      expect(host.querySelector('.finish-summary')).toBeNull();
      expect(field(host, 'Workout note').value).toBe('');
      expect(textOf(host)).toContain('Short on time today.');
    });

    it('tells a trainee Max coaches that their coach isn’t told about notes on their own workouts (D11)', async () => {
      const { fixture, host, api } = await render({
        api: {
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
          ),
        },
      });
      await toggleFold(fixture, host, 'Workout note');

      const hint = query<HTMLElement>(host, '.note-hint');
      expect(textOf(hint)).toBe('Your coach isn’t told about notes on your own workouts.');
      expect(
        field<HTMLTextAreaElement>(host, 'Workout note').getAttribute('aria-describedby'),
      ).toBe(hint.id);
      expect(host.textContent).not.toContain('Note for your coach');
      fill(host, 'Workout note', 'Short on time today.');
      await settle(fixture);
      press(host, 'Save note');
      await settle(fixture);

      expect(api.addWorkoutNote).toHaveBeenCalledExactlyOnceWith('own-1', {
        exercisePerformanceId: null,
        text: 'Short on time today.',
      });
      expect(saidLine(host)).toBe('Workout note added.');
    });
  });

  describe('with nothing in progress and no program (CLI-026)', () => {
    it('offers a trainee a workout of their own, which starts empty, ready for its first exercise', async () => {
      const { fixture, host, api, own, refresh } = await render({ today: ownDay(null) });

      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(textOf(query(host, 'app-empty-state h2'))).toBe('No workout in progress');
      expect(textOf(query(host, 'app-empty-state p'))).toBe(
        'Start one, add exercises from TB Gym’s exercise library and log each set as you go.',
      );
      expect(host.textContent).not.toContain('Nothing assigned yet');

      // A keyboard press: focus is on the button, which goes with the empty state.
      button(host, 'Start a workout').focus();
      press(host, 'Start a workout');
      await settle(fixture);

      expect(refresh).toHaveBeenCalled();
      expect(own.start).toHaveBeenCalledExactlyOnceWith();
      expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
      expect(textOf(query(host, '.own-empty h2'))).toBe('No exercises yet');
      expect(textOf(query(host, '.own-empty p'))).toBe(
        'Add your first exercise from TB Gym’s exercise library, then log its sets.',
      );
      expect(button(host, 'Add an exercise').disabled).toBe(false);
      expect(saidLine(host)).toBe('Workout started.');
      // Heard, not seen (T5b, V12): nothing drawn over the trainee's player (CX45a).
      expect(query(host, '.save-status span').classList).toContain('tb-visually-hidden');
      expect(host.querySelector('.save-status .save-status-text')).toBeNull();
      // Focus moves to the one next step rather than falling to the page.
      expect(document.activeElement).toBe(query(host, '[data-add-exercise]'));
      // The answer is the workout: nothing is read again, and nobody is asked again who they are.
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);
      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
    });

    it('starts one workout when Start is pressed twice before the page redraws', async () => {
      const { fixture, host, own } = await render({ today: ownDay(null) });

      const start = button(host, 'Start a workout');
      start.click();
      start.click();
      await settle(fixture);

      // The second press neither starts another nor stops the first.
      expect(own.start).toHaveBeenCalledTimes(1);
      expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
      expect(textOf(query(host, '.own-empty h2'))).toBe('No exercises yet');
      expect(saidLine(host)).toBe('Workout started.');
      expect(errorLine(host)).toBe('');
    });

    it('offers a trainee Max coaches a workout of their own too', async () => {
      const { host } = await render({
        today: ownDay(null),
        api: {
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, coachedByTheHouse: true })),
          ),
        },
      });

      expect(textOf(query(host, 'app-empty-state h2'))).toBe('No workout in progress');
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
    });

    it('tells a coach’s client their coach will put the program here', async () => {
      const { host } = await render({
        today: ownDay(null),
        api: { getSelfProfile: vi.fn(() => of(finishedProfile())) },
      });

      expect(textOf(query(host, 'app-empty-state h2'))).toBe('Nothing assigned yet');
      expect(textOf(query(host, 'app-empty-state p'))).toBe(
        'Your coach will put your program here.',
      );
      expect(host.querySelector('[data-start-own]')).toBeNull();
    });

    it('says the workout couldn’t be loaded when who is asking cannot be read, and Try again asks again (T3)', async () => {
      let fails = true;
      const getSelfProfile = vi.fn(() =>
        fails
          ? throwError(() => new HttpErrorResponse({ status: 500 }))
          : of(finishedProfile({ selfDirected: true })),
      );
      const { fixture, host } = await render({ today: ownDay(null), api: { getSelfProfile } });

      expect(query(host, '[data-profile-failed]').getAttribute('role')).toBe('alert');
      expect(textOf(query(host, '[data-profile-failed] h2'))).toBe(
        'Your workout couldn’t be loaded',
      );
      expect(textOf(query(host, '[data-profile-failed] p'))).toBe('Nothing you logged is lost.');
      expect(host.querySelector('[data-start-own]')).toBeNull();
      expect(textOf(host)).not.toContain('No workouts yet');
      expect(textOf(host)).not.toContain('Nothing assigned yet');

      fails = false;
      query<HTMLButtonElement>(host, '[data-retry-profile]').click();
      await settle(fixture);
      await new Promise((resolve) => setTimeout(resolve));
      expect(getSelfProfile).toHaveBeenCalledTimes(2);
      expect(host.querySelector('[data-profile-failed]')).toBeNull();
      expect(host.querySelector('[data-start-own]')).not.toBeNull();
      // Focus moves to what replaced Try again.
      expect(document.activeElement).toBe(host.querySelector('[data-start-own]'));
    });

    it('asks a client with a program who they are once, on arrival, and says their rest day', async () => {
      const { host, api } = await render({
        today: ownDay(null),
        upcoming: { hasAssignedProgram: true, hasVisibleSessions: true },
      });

      expect(api.getSelfProfile).toHaveBeenCalledTimes(1);
      expect(textOf(query(host, 'app-empty-state h2'))).toBe('Rest day');
    });

    it('shows the workout started elsewhere when a start is refused for one in progress', async () => {
      const getMyTrainingToday = vi
        .fn()
        .mockReturnValueOnce(of(ownDay(null)))
        .mockReturnValue(of(ownDay()));
      const start = vi.fn(() =>
        throwError(() =>
          refused('own_workout_in_progress', 'You have a workout of your own in progress.'),
        ),
      );
      const { fixture, host } = await render({ api: { getMyTrainingToday }, own: { start } });

      press(host, 'Start a workout');
      await settle(fixture);

      expect(start).toHaveBeenCalledTimes(1);
      expect(getMyTrainingToday).toHaveBeenCalledTimes(2);
      expect(errorLine(host)).toBe(
        'You have a workout you haven’t finished. Carry on with it, or finish it first.',
      );
      expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
    });

    it('says a day holds ten starts, reading nothing again', async () => {
      const start = vi.fn(() =>
        throwError(() =>
          refused('own_workout_daily_limit', 'Ten workouts of your own a day at most.'),
        ),
      );
      const { fixture, host, api } = await render({ today: ownDay(null), own: { start } });

      press(host, 'Start a workout');
      await settle(fixture);

      expect(errorLine(host)).toBe(
        'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
      );
      expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);
      expect(textOf(query(host, 'app-empty-state h2'))).toBe('No workout in progress');
    });
  });

  /**
   * Trainee fix plan T5a, items 1 to 7: a set starts from the one logged above it, ✓ asks for something
   * typed and before a load far off, the empty player's accent, where the player opens, the one accent at
   * the end of an exercise, and the finish screen of a workout of one's own.
   */
  describe('the player’s basics (trainee fix plan T5a)', () => {
    /** Goblet squat never done before: nothing last time to start a set from. */
    const fresh = (sets: OwnWorkoutSetView[]) => ownExerciseView({ sets });
    /** Set 1 logged at 60 kg × 8. */
    const LOGGED = loggedOwnSetView({ actualRepetitions: 8, actualLoad: 60 });
    /** Goblet squat last time: 80 kg × 5. */
    const LAST_80: PreviousExercisePerformanceView = {
      date: '2026-11-10',
      bestLoad: 80,
      unit: 'Kilogram',
      repetitions: 5,
      rpe: null,
      sets: [{ position: 1, repetitions: 5, load: 80, loadUnit: 'Kilogram', rpe: null }],
    };
    const squat80 = (sets: OwnWorkoutSetView[] = [ownSetView()]) =>
      ownExerciseView({ previousPerformance: LAST_80, sets });
    /** Plank, third in the workout, with its one set. */
    const plankThird = () =>
      ownExerciseView({
        performanceId: 'own-exercise-3',
        exerciseId: POOL_PLANK.id,
        exerciseName: 'Plank',
        position: 3,
        sets: [ownSetView({ performanceId: 'own-set-3' })],
      });
    /** The buttons that end an exercise, in their order on the page. */
    const actions = (host: HTMLElement) =>
      Array.from(host.querySelectorAll('.player-actions button')).map((item) => textOf(item));
    /** A set's weight box, where Fix it sends focus. */
    const loadBox = (host: HTMLElement, setId: string) =>
      query<HTMLInputElement>(host, `input[data-set-focus="input"][data-set-id="${setId}"]`);
    const conflict = () =>
      throwError(() =>
        refused('concurrency_conflict', 'Training data was changed by another request.'),
      );

    describe('where it opens', () => {
      it('opens on the next exercise with a set to log when the first is all logged', async () => {
        const { host } = await render({
          today: ownDay(
            gobletWorkout({
              exercises: [
                goblet([loggedOwnSetView()]),
                deadlift([ownSetView({ performanceId: 'own-set-2' })]),
              ],
            }),
          ),
        });

        expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
      });

      it('opens on the last exercise once everything is logged, where Finish is the accent', async () => {
        const { host } = await render({
          today: ownDay(
            gobletWorkout({
              exercises: [
                goblet([loggedOwnSetView()]),
                deadlift([loggedOwnSetView({ performanceId: 'own-set-2' })]),
              ],
            }),
          ),
        });

        expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
        expect(button(host, 'Finish workout').classList).not.toContain('finish-quiet');
      });

      it('opens on the row the exercise page added, named in the address, once', async () => {
        const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
        try {
          const addSet = vi.fn<OwnWorkoutApi['addSet']>(conflict);
          const { fixture, host, api } = await render({
            today: ownDay(
              gobletWorkout({
                exercises: [goblet(), deadlift([ownSetView({ performanceId: 'own-set-2' })])],
              }),
            ),
            own: { addSet },
            route: { sessionId: 'own-1', exercise: 'own-exercise-2' },
          });
          // Goblet squat still has its set to log: the row named wins.
          expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
          // The row leaves the address in place, so a reload or Back opens where work is left.
          expect(navigate).toHaveBeenCalledTimes(1);
          expect(navigate).toHaveBeenCalledWith(
            [],
            expect.objectContaining({
              queryParams: { exercise: null },
              queryParamsHandling: 'merge',
              replaceUrl: true,
            }),
          );

          press(host, 'Previous exercise');
          await settle(fixture);
          press(host, 'Add set');
          await settle(fixture);

          // Read again: the address is not followed a second time.
          expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
          expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);
          expect(navigate).toHaveBeenCalledTimes(1);
        } finally {
          navigate.mockRestore();
        }
      });

      it('keeps its place when the workout is read again', async () => {
        const addSet = vi.fn<OwnWorkoutApi['addSet']>(conflict);
        const { fixture, host, api } = await render({
          today: ownDay(
            gobletWorkout({
              exercises: [
                goblet([loggedOwnSetView()]),
                deadlift([ownSetView({ performanceId: 'own-set-2' })]),
              ],
            }),
          ),
          own: { addSet },
        });
        expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
        press(host, 'Previous exercise');
        await settle(fixture);
        expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);

        // Refused for a change made elsewhere: the workout is read again, and the player stays put.
        press(host, 'Add set');
        await settle(fixture);

        expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
        expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);
      });

      it('gives focus back to Add an exercise however the picker closes: Done, × or Escape', async () => {
        const { fixture, host } = await render();
        const add = () => query<HTMLButtonElement>(host, '[data-add-exercise]');
        const close = async (how: () => void) => {
          // A tap on a phone's Safari focuses nothing, so the sheet has nothing of its own to give back.
          (document.activeElement as HTMLElement | null)?.blur();
          press(host, 'Add an exercise');
          await settle(fixture);
          expect(sheet().contains(document.activeElement)).toBe(true);
          how();
          await settle(fixture);
          expect(document.querySelector('.tb-modal-pane--sheet')).toBeNull();
        };

        await close(() => press(sheet(), 'Done'));
        expect(document.activeElement, 'Done').toBe(add());

        await close(() => query<HTMLButtonElement>(sheet(), 'button[aria-label="Close"]').click());
        expect(document.activeElement, '×').toBe(add());

        await close(() =>
          document.activeElement!.dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
          ),
        );
        expect(document.activeElement, 'Escape').toBe(add());
      });

      it('closes the picker with the player when it goes, throwing nothing on the way', async () => {
        const { fixture, host } = await render();
        press(host, 'Add an exercise');
        await settle(fixture);
        // RxJS reports an error thrown in a subscriber on a later task, through this hook.
        const unhandled = vi.fn();
        const before = config.onUnhandledError;
        config.onUnhandledError = unhandled;
        try {
          fixture.destroy();
          await new Promise((resolve) => setTimeout(resolve));
        } finally {
          config.onUnhandledError = before;
        }

        expect(document.querySelector('.tb-modal-pane--sheet')).toBeNull();
        expect(unhandled).not.toHaveBeenCalled();
      });
    });

    describe('a set', () => {
      it('starts a set added below a logged one from it, says “Same as set 1”, and last time again once a number differs', async () => {
        const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
          of(gobletWorkout({ version: 6, exercises: [fresh([LOGGED, secondSet()])] })),
        );
        const { fixture, host } = await render({
          today: ownDay(gobletWorkout({ exercises: [fresh([LOGGED])] })),
          own: { addSet },
        });

        press(host, 'Add set');
        await settle(fixture);

        const [first, second] = setCards(host);
        expect(textOf(query(second, '.set-previous'))).toBe('Same as set 1');
        expect(query(second, '.set-previous').classList).toContain('set-copied');
        expect(field(second, 'Actual repetitions').value).toBe('8');
        expect(field(second, 'Actual weight').value).toBe('60');
        // The set logged above keeps its own line.
        expect(textOf(query(first, '.set-previous'))).toBe('Last time —');

        fill(second, 'Actual repetitions', '6');
        await settle(fixture);
        expect(textOf(query(setCards(host)[1], '.set-previous'))).toBe('Last time —');
        expect(setCards(host)[1].querySelector('.set-copied')).toBeNull();
      });

      it('asks kg or lb at the first weighted set of one’s own, and the set below starts from it in that unit (CX01)', async () => {
        const recordMyTrainingSet = vi
          .fn()
          .mockReturnValueOnce(
            of(saved({ actualRepetitions: 10, actualLoad: 20, actualLoadUnit: 'Pound' })),
          )
          .mockReturnValueOnce(
            of(
              saved({
                setPerformanceId: 'own-set-2',
                executionVersion: 8,
                actualRepetitions: 10,
                actualLoad: 20,
                actualLoadUnit: 'Pound',
              }),
            ),
          );
        const { fixture, host, units } = await render({
          today: ownDay(gobletWorkout({ exercises: [fresh([ownSetView(), secondSet()])] })),
          api: { recordMyTrainingSet },
        });
        const [first] = setCards(host);
        fill(first, 'Actual weight', '20');
        fill(first, 'Actual repetitions', '10');
        await settle(fixture);

        press(first, 'Log set');
        await settle(fixture);
        const question = dialog()!;
        expect(textOf(query(question, 'h2'))).toBe('kg or lb?');
        expect(recordMyTrainingSet).not.toHaveBeenCalled();

        press(question, '45 lb');
        await settle(fixture);
        expect(dialog()).toBeNull();
        expect(units.adopt).toHaveBeenCalledExactlyOnceWith('Pound');
        expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
          'own-1',
          'own-set-1',
          expect.objectContaining({ repetitions: 10, load: 20, loadUnit: 'Pound' }),
        );

        // The set below picks the logged one up, in pounds, and logs with no question.
        const second = setCards(host)[1];
        expect(textOf(query(second, '.set-previous'))).toBe('Same as set 1');
        expect(field(second, 'Actual weight').value).toBe('20');
        press(second, 'Log set');
        await settle(fixture);
        expect(dialog()).toBeNull();
        expect(recordMyTrainingSet).toHaveBeenLastCalledWith(
          'own-1',
          'own-set-2',
          expect.objectContaining({ repetitions: 10, load: 20, loadUnit: 'Pound' }),
        );
        expect(units.adopt).toHaveBeenCalledTimes(1);
        expect(host.textContent).not.toContain('Select kg or lb before saving a load.');
      });

      it('starts an untouched set from the set just logged above it, and keeps one typed as typed', async () => {
        const recordMyTrainingSet = vi.fn(() =>
          of(saved({ actualRepetitions: 8, actualLoad: 60 })),
        );
        const { fixture, host } = await render({
          today: ownDay(
            gobletWorkout({
              exercises: [
                fresh([
                  ownSetView(),
                  secondSet(),
                  ownSetView({ performanceId: 'own-set-3', position: 3 }),
                ]),
              ],
            }),
          ),
          api: { recordMyTrainingSet },
          accountUnit: 'Kilogram',
        });
        const [first, , third] = setCards(host);
        fill(first, 'Actual weight', '60');
        fill(first, 'Actual repetitions', '8');
        fill(third, 'Actual repetitions', '5');
        await settle(fixture);
        expect(textOf(query(setCards(host)[1], '.set-previous'))).toBe('Last time —');
        expect(field(setCards(host)[1], 'Actual repetitions').value).toBe('');

        press(first, 'Log set');
        await settle(fixture);

        expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
          'own-1',
          'own-set-1',
          expect.objectContaining({ repetitions: 8, load: 60, loadUnit: 'Kilogram' }),
        );
        const [, second, typed] = setCards(host);
        expect(textOf(query(second, '.set-previous'))).toBe('Same as set 1');
        expect(field(second, 'Actual repetitions').value).toBe('8');
        expect(field(second, 'Actual weight').value).toBe('60');
        expect(field(typed, 'Actual repetitions').value).toBe('5');
        expect(field(typed, 'Actual weight').value).toBe('');
        expect(textOf(query(typed, '.set-previous'))).toBe('Last time —');
      });

      it('asks for the reps when ✓ is pressed with nothing typed, and sends nothing', async () => {
        const { fixture, host, api } = await render({
          today: ownDay(gobletWorkout({ exercises: [fresh([ownSetView()])] })),
        });
        const [card] = setCards(host);
        expect(field(card, 'Actual repetitions').value).toBe('');
        expect(field(card, 'Actual weight').value).toBe('');

        press(card, 'Log set');
        await settle(fixture);

        expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
        const summary = query(host, '#training-error-summary');
        expect(textOf(summary)).toBe('Type your reps first.');
        expect(document.activeElement).toBe(summary);
        const error = query(card, '.player-error');
        expect(textOf(error)).toBe('Type your reps first.');
        const reps = field(card, 'Actual repetitions');
        expect(reps.getAttribute('aria-invalid')).toBe('true');
        expect(error.id).not.toBe('');
        expect(reps.getAttribute('aria-describedby')).toBe(error.id);
        // The set is untouched: ✓ is still there, and leaving asks nothing.
        expect(button(card, 'Log set').disabled).toBe(false);
        expect(await TestBed.inject(UnsavedWork).confirmLeave()).toBe(true);
      });

      it('logs reps alone, with no weight', async () => {
        const { fixture, host, api } = await render({
          today: ownDay(gobletWorkout({ exercises: [fresh([ownSetView()])] })),
        });
        const [card] = setCards(host);
        press(card, 'Log set');
        await settle(fixture);

        fill(card, 'Actual repetitions', '8');
        await settle(fixture);
        // A number in the box ends the mark on it.
        expect(field(card, 'Actual repetitions').getAttribute('aria-invalid')).toBeNull();
        press(card, 'Log set');
        await settle(fixture);

        expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
          'own-1',
          'own-set-1',
          expect.objectContaining({ repetitions: 8, load: null, isCompleted: true }),
        );
        expect(errorLine(host)).toBe('');
      });

      it('logs a weight alone, with no reps', async () => {
        const { fixture, host, api } = await render({
          today: ownDay(gobletWorkout({ exercises: [fresh([ownSetView()])] })),
          accountUnit: 'Kilogram',
        });
        const [card] = setCards(host);
        fill(card, 'Actual weight', '20');
        await settle(fixture);

        press(card, 'Log set');
        await settle(fixture);

        expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
          'own-1',
          'own-set-1',
          expect.objectContaining({
            repetitions: null,
            load: 20,
            loadUnit: 'Kilogram',
            isCompleted: true,
          }),
        );
        expect(host.textContent).not.toContain('Type your reps first.');
      });
    });

    describe('a load far above last time', () => {
      it('asks “Is that right?” after “kg or lb?”, in the unit picked (CX01)', async () => {
        // Last time's best was 80 kg, but no set of it brings a unit into this one: only the pick names it.
        const best80: PreviousExercisePerformanceView = { ...LAST_80, sets: [] };
        const recordMyTrainingSet = vi.fn(() =>
          of(saved({ actualRepetitions: 5, actualLoad: 800 })),
        );
        const { fixture, host } = await render({
          today: ownDay(
            gobletWorkout({ exercises: [ownExerciseView({ previousPerformance: best80 })] }),
          ),
          api: { recordMyTrainingSet },
        });
        const [card] = setCards(host);
        expect(field(card, 'Actual weight').value).toBe('');
        fill(card, 'Actual weight', '800');
        fill(card, 'Actual repetitions', '5');
        await settle(fixture);

        press(card, 'Log set');
        await settle(fixture);
        press(dialog()!, '20 kg');
        await settle(fixture);

        const question = dialog()!;
        expect(textOf(query(question, 'h2'))).toBe('Is that right?');
        expect(textOf(question)).toContain('800 kg is far above your last 80 kg.');
        expect(recordMyTrainingSet).not.toHaveBeenCalled();
        press(question, 'Log it');
        await settle(fixture);

        expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
          'own-1',
          'own-set-1',
          expect.objectContaining({ repetitions: 5, load: 800, loadUnit: 'Kilogram' }),
        );
      });

      it('asks “Is that right?” before 800 kg after last time’s 80 kg; Fix it or × sends nothing and goes back to the weight', async () => {
        const { fixture, host, api } = await render({
          today: ownDay(gobletWorkout({ exercises: [squat80()] })),
        });
        const [card] = setCards(host);
        expect(field(card, 'Actual weight').value).toBe('80');
        fill(card, 'Actual weight', '800');
        await settle(fixture);

        press(card, 'Log set');
        await settle(fixture);

        const question = dialog()!;
        expect(textOf(query(question, 'h2'))).toBe('Is that right?');
        expect(textOf(question)).toContain('800 kg is far above your last 80 kg.');
        expect(button(question, 'Log it').disabled).toBe(false);
        expect(button(question, 'Fix it').disabled).toBe(false);
        expect(api.recordMyTrainingSet).not.toHaveBeenCalled();

        press(question, 'Fix it');
        await settle(fixture);

        expect(dialog()).toBeNull();
        expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(loadBox(host, 'own-set-1'));
        expect(loadBox(host, 'own-set-1').value).toBe('800');
        expect(errorLine(host)).toBe('');

        // Closed by ×, the question is answered as Fix it.
        press(setCards(host)[0], 'Log set');
        await settle(fixture);
        query<HTMLButtonElement>(dialog()!, 'button[aria-label="Close"]').click();
        await settle(fixture);

        expect(dialog()).toBeNull();
        expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(loadBox(host, 'own-set-1'));
      });

      it('logs it on Log it, and asks no more for a set below that holds the same weight', async () => {
        const recordMyTrainingSet = vi
          .fn()
          .mockReturnValueOnce(of(saved({ actualRepetitions: 5, actualLoad: 800 })))
          .mockReturnValueOnce(
            of(
              saved({
                setPerformanceId: 'own-set-2',
                executionVersion: 9,
                actualRepetitions: 5,
                actualLoad: 800,
              }),
            ),
          );
        const logged800 = loggedOwnSetView({ actualRepetitions: 5, actualLoad: 800 });
        const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
          of(gobletWorkout({ version: 8, exercises: [squat80([logged800, secondSet()])] })),
        );
        const { fixture, host } = await render({
          today: ownDay(gobletWorkout({ exercises: [squat80()] })),
          api: { recordMyTrainingSet },
          own: { addSet },
        });
        fill(setCards(host)[0], 'Actual weight', '800');
        await settle(fixture);
        press(setCards(host)[0], 'Log set');
        await settle(fixture);

        press(dialog()!, 'Log it');
        await settle(fixture);

        expect(dialog()).toBeNull();
        expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-set-1', {
          repetitions: 5,
          load: 800,
          loadUnit: 'Kilogram',
          rpe: null,
          rir: null,
          isCompleted: true,
          clientNote: null,
          version: 5,
          idempotencyKey: expect.any(String),
        });
        expect(saidLine(host)).toBe('Set saved.');

        // Set 2 starts from set 1's 800 kg, which the person already said was right.
        press(host, 'Add set');
        await settle(fixture);
        const second = setCards(host)[1];
        expect(field(second, 'Actual weight').value).toBe('800');
        press(second, 'Log set');
        await settle(fixture);

        expect(dialog()).toBeNull();
        expect(recordMyTrainingSet).toHaveBeenLastCalledWith(
          'own-1',
          'own-set-2',
          expect.objectContaining({ load: 800, loadUnit: 'Kilogram', version: 8 }),
        );
      });

      it('asks nothing below the line: 150 kg is not more than twice last time’s 80 kg', async () => {
        const { fixture, host, api } = await render({
          today: ownDay(gobletWorkout({ exercises: [squat80()] })),
        });
        fill(setCards(host)[0], 'Actual weight', '150');
        await settle(fixture);

        press(setCards(host)[0], 'Log set');
        await settle(fixture);

        expect(dialog()).toBeNull();
        expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
          'own-1',
          'own-set-1',
          expect.objectContaining({ load: 150, loadUnit: 'Kilogram', repetitions: 5 }),
        );
      });
    });

    describe('the buttons that end an exercise', () => {
      it('gives an empty workout’s accent to Add an exercise, with Discard grey where Finish was (T9c)', async () => {
        const { host } = await render({ today: ownDay(gobletWorkout({ exercises: [] })) });

        expect(button(host, 'Add an exercise').classList).toContain('own-add-first');
        const discard = button(host, 'Discard workout');
        expect(discard.classList).toContain('discard-button');
        expect(discard.disabled).toBe(false);
        expect(actions(host)).toEqual(['Discard workout']);
        expect(host.querySelector('.finish-button')).toBeNull();
      });

      it('ends each exercise with one accent: Next while there is one, Finish grey before it, else Finish', async () => {
        const { fixture, host } = await render({
          today: ownDay(
            gobletWorkout({
              exercises: [
                goblet(),
                deadlift([ownSetView({ performanceId: 'own-set-2' })]),
                plankThird(),
              ],
            }),
          ),
        });
        // With an exercise in, Add an exercise is no longer the accent.
        expect(button(host, 'Add an exercise').classList).not.toContain('own-add-first');
        expect(actions(host)).toEqual(['Finish workout', 'Next exercise →']);
        expect(button(host, 'Finish workout').classList).toContain('finish-quiet');

        press(host, 'Next exercise →');
        await settle(fixture);
        expect(actions(host)).toEqual(['Previous exercise', 'Finish workout', 'Next exercise →']);
        expect(button(host, 'Finish workout').classList).toContain('finish-quiet');

        press(host, 'Next exercise →');
        await settle(fixture);
        expect(shown(host)).toEqual(['EXERCISE 3 OF 3', 'Plank']);
        expect(actions(host)).toEqual(['Previous exercise', 'Finish workout']);
        expect(button(host, 'Finish workout').classList).not.toContain('finish-quiet');
      });
    });

    describe('the finish screen', () => {
      const oneLogged = (name = 'Workout') =>
        ownDay(gobletWorkout({ name, exercises: [goblet([loggedOwnSetView()])] }));
      const completeMyWorkout = () =>
        vi.fn(() =>
          of({
            ...finished(),
            finishSummary: {
              durationSeconds: 900,
              completedSetCount: 1,
              totalSetCount: 1,
              volume: [],
              personalRecords: [],
              startingLines: [],
            },
          }),
        );
      const finish = async (fixture: Awaited<ReturnType<typeof render>>['fixture']) => {
        const host = fixture.nativeElement as HTMLElement;
        press(host, 'Finish workout');
        await settle(fixture);
        press(dialog()!, 'Confirm finish');
        await settle(fixture);
        return query<HTMLElement>(host, '.finish-summary');
      };

      it('says no SESSION COMPLETE, no name line saying Workout again, and its counts as one line (T5a, CX14d)', async () => {
        const { fixture } = await render({
          today: oneLogged(),
          api: { completeMyWorkout: completeMyWorkout() },
        });

        const summary = await finish(fixture);

        expect(textOf(query(summary, 'h2'))).toBe('Workout done.');
        expect(summary.querySelector('.eyebrow')).toBeNull();
        expect(textOf(summary)).not.toContain('SESSION COMPLETE');
        // Nothing between "Workout done." and the numbers: the name would only say "Workout" again. In TB Gym's own
        // space the tiles are one line, the sets as one number and no volume (CX14d).
        expect(
          Array.from(summary.querySelectorAll(':scope > p')).map((line) => textOf(line)),
        ).toEqual(['15 min · 1 set · 1 move']);
        expect(query(summary, ':scope > p').classList).toContain('finish-line');
        expect(summary.querySelector('.summary-stats, [data-stat]')).toBeNull();
        // A trainee with no answers kept on the profile read is not asked their days (CX14d item 2).
        expect(summary.querySelector('app-finish-days')).toBeNull();
      });

      it('says a first workout’s starting lines in kg, in lb and with no weight, and no records tile (CX04)', async () => {
        const { fixture } = await render({
          today: oneLogged(),
          api: {
            completeMyWorkout: vi.fn(() =>
              of({
                ...finished(),
                finishSummary: {
                  ...finished().finishSummary!,
                  completedSetCount: 4,
                  totalSetCount: 4,
                  startingLines: [
                    {
                      exerciseId: 'goblet',
                      exerciseName: 'Goblet squat',
                      unit: 'Kilogram' as const,
                      setCount: 3,
                      repetitions: 8,
                      load: 24,
                    },
                    {
                      exerciseId: 'goblet',
                      exerciseName: 'Goblet squat',
                      unit: 'Pound' as const,
                      setCount: 1,
                      repetitions: 10,
                      load: '45',
                    },
                    {
                      exerciseId: 'plank',
                      exerciseName: 'Push-up',
                      unit: null,
                      setCount: 1,
                      repetitions: 12,
                      load: null,
                    },
                  ],
                },
              }),
            ),
          },
        });

        const summary = await finish(fixture);

        expect(summary.querySelector('[data-stat="records"]')).toBeNull();
        expect(textOf(summary)).not.toContain('0 records');
        // Counted in TB Gym's own space (CX14d): the goblet squat in kg and in lb is one move.
        expect(textOf(query(summary, 'h3'))).toBe('Your starting line: 2 moves, 5 sets.');
        expect(
          Array.from(summary.querySelectorAll('.start-list li')).map((row) => textOf(row)),
        ).toEqual([
          'Goblet squat 3 sets · best 24 kg × 8',
          'Goblet squat 1 set · 45 lb × 10',
          'Push-up 1 set · 12 reps',
        ]);
        expect(textOf(query(summary, '.start-next'))).toBe(
          'Next time, these are the numbers to beat.',
        );
        // No word for anyone else, and nothing to beat said as a record.
        expect(textOf(summary)).not.toContain('coach');
        expect(textOf(summary)).not.toContain('Day A');
        expect(summary.querySelector('.pr-list')).toBeNull();
      });

      it('keeps the name line of a workout of one’s own named otherwise', async () => {
        const { fixture } = await render({
          today: oneLogged('Legs'),
          api: { completeMyWorkout: completeMyWorkout() },
        });

        const summary = await finish(fixture);

        expect(summary.querySelector('.eyebrow')).toBeNull();
        expect(
          Array.from(summary.querySelectorAll(':scope > p')).map((line) => textOf(line)),
        ).toEqual(['Legs', '15 min · 1 set · 1 move']);
      });
    });
  });

  describe('its exercise’s demo (notes plan N9b4)', () => {
    afterEach(() => {
      document.body.replaceChildren();
      TestBed.resetTestingModule();
      // After the player is gone, so the clip letting go of its video still meets the stubs.
      vi.restoreAllMocks();
    });

    /** An uploaded clip's grant: the same-origin address its cookie opens (MED-004, MED-017). */
    const clipGrant = (assetId: string): MediaAccessView => ({
      assetId,
      kind: 'Video',
      source: 'Upload',
      contentType: 'video/webm',
      url: `/api/media/${assetId}/content`,
      expiresAtUtc: '2026-11-13T08:00:00Z',
      downloadAllowed: false,
    });

    /** Goblet squat with its demo, which the workout reads from TB Gym's pool as it is now. */
    function withDemo(): OwnWorkoutView {
      return gobletWorkout({
        exercises: [
          ownExerciseView({ previousPerformance: LAST_TIME, mediaAssetIds: ['m-goblet-video'] }),
        ],
      });
    }

    it('plays it under the exercise’s name and before its sets, as a coach’s client’s plays', async () => {
      // jsdom's <video> neither loads nor plays (`play()` answers undefined): it answers as a browser does.
      const play = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockImplementation(() => Promise.resolve());
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
      vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
      const batch = vi.fn((ids: readonly string[]) => of({ items: ids.map(clipGrant) }));
      const { fixture, host, refresh } = await render({
        today: ownDay(withDemo()),
        api: { createMediaAccessBatch: batch },
      });

      const clip = query<HTMLElement>(host, '.workout-exercise app-demo-clip.exercise-clip');
      expect(query(host, '.workout-exercise header.exercise-heading').nextElementSibling).toBe(
        clip,
      );
      expect(
        clip.compareDocumentPosition(setCards(host)[0]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      // Nothing is asked for before it is seen; jsdom never sees it, so it waits for a press.
      expect(batch).not.toHaveBeenCalled();

      press(host, 'Play the demo');
      await settle(fixture);

      expect(batch).toHaveBeenCalledExactlyOnceWith(['m-goblet-video']);
      expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(batch.mock.invocationCallOrder[0]);
      const video = query<HTMLVideoElement>(clip, 'video');
      expect(video.getAttribute('src')).toBe('/api/media/m-goblet-video/content');
      expect(video.muted).toBe(true);
      expect(video.loop).toBe(true);
      expect(video.playsInline).toBe(true);
      expect(video.hasAttribute('controls')).toBe(false);
      expect(video.getAttribute('aria-label')).toBe('How to do Goblet squat');
      expect(play).toHaveBeenCalled();
      // Its own pause, for a loop that plays by itself (WCAG 2.2.2); Watch demo opens it bigger.
      expect(query(clip, 'button[data-clip-toggle]')).toBeTruthy();
      expect(button(host, 'Watch demo 1').disabled).toBe(false);
    });

    it('draws none for an exercise without a demo', async () => {
      const { host } = await render();

      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
      expect(host.querySelector('app-demo-clip')).toBeNull();
      expect(host.textContent).not.toContain('Watch demo');
    });
  });
});

describe('TodayTraining, a coach’s workout and its guide (the trainee fix plan’s CX11b2, TRN-038)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Day A's set as the server answers ✓: logged with the reps and weight given, at version 4. */
  const coachSaved = (setPerformanceId: string, overrides: Partial<WorkoutSetSaveView> = {}) =>
    saved({
      workoutExecutionId: COACH_WORKOUT_ID,
      setPerformanceId,
      executionVersion: 4,
      actualRepetitions: 10,
      actualLoad: null,
      actualLoadUnit: null,
      ...overrides,
    });
  const guideLines = (host: HTMLElement) =>
    setCards(host).map((card) => textOf(card.querySelector('.guide-line')));

  it('names its program and week over its session’s name, and reads its guide under each move and on each set', async () => {
    const { fixture, host } = await render({ today: ownDay(coachWorkoutView()) });

    expect(eyebrow(host)).toBe('Full Body Starter · Week 1');
    expect(query(host, '.player-top .eyebrow').getAttribute('dir')).toBe('auto');
    expect(textOf(query(host, '.player-top h1'))).toBe('Day A');
    expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);
    expect(textOf(query(host, '.guide-sets'))).toBe('2 × 10–12 + 1 warm-up set');
    expect(textOf(query(host, '.guide-could-lift'))).toBe(
      'Pick a weight you could lift about 14 times.',
    );
    // Its note shows where a coach's note does, and its last set's under that set.
    expect(textOf(query(host, '.exercise-about .coach-note'))).toBe('Sit back, chest up.');
    expect(guideLines(host)).toEqual([
      'Guide: warm-up · 10 reps · rest 1:00',
      'Guide: 10–12 reps · about 2 reps left · rest 1:30',
      'Guide: 10–12 reps · about 2 reps left · rest 1:30',
    ]);
    expect(textOf(setCards(host)[2].querySelector('.coach-note'))).toBe(
      'Last one: slow on the way down.',
    );
    expect(host.textContent).not.toContain('Target:');
    // The reps start at the guide's lowest (TRN-029 v4); nothing done before, so no weight and no unit.
    const [warmUp, first] = setCards(host);
    expect(field(warmUp, 'Actual repetitions').value).toBe('10');
    expect(field(first, 'Actual repetitions').value).toBe('10');
    expect(field(first, 'Actual weight').value).toBe('');
    expect(field(host, 'kg').checked).toBe(false);
    expect(field(host, 'lb').checked).toBe(false);

    // The row's guide types 12 kg: words on its sets, never the box's weight or the workout's unit.
    press(host, 'Next exercise →');
    await settle(fixture);
    expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Dumbbell row']);
    expect(textOf(query(host, '.guide-sets'))).toBe('2 × 8');
    expect(host.querySelector('.guide-could-lift')).toBeNull();
    expect(host.querySelector('.exercise-about .coach-note')).toBeNull();
    expect(guideLines(host)).toEqual([
      'Guide: 8 reps · 12 kg · rest 1:00 · tempo 3-1-1',
      'Guide: 8 reps · 12 kg · rest 1:00 · tempo 3-1-1',
    ]);
    expect(field(setCards(host)[0], 'Actual repetitions').value).toBe('8');
    expect(field(setCards(host)[0], 'Actual weight').value).toBe('');
  });

  it('names a try as one in its eyebrow', async () => {
    const { host } = await render({
      today: ownDay(
        coachWorkoutView({
          source: coachSourceView({ kind: 'Try', programName: 'Strength Base 1', followId: null }),
        }),
      ),
    });

    expect(eyebrow(host)).toBe('Strength Base 1 · Week 1 · Try');
  });

  it('rests on a guided set’s guide, the rest owned as a program’s: the workout’s id, its name and the exercise', async () => {
    const { fixture, host, api } = await render({
      today: ownDay(coachWorkoutView()),
      api: {
        recordMyTrainingSet: vi.fn(() => of(coachSaved('coach-goblet-set-1'))),
      },
    });
    const rests = TestBed.inject(RestClock);

    press(setCards(host)[0], 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      COACH_WORKOUT_ID,
      'coach-goblet-set-1',
      expect.objectContaining({ repetitions: 10, load: null, loadUnit: null, version: 3 }),
    );
    expect(rests.remaining()).toBe(60);
    expect(TestBed.inject(ClientDayStore).rest()).toMatchObject({
      total: 60,
      sessionId: COACH_WORKOUT_ID,
      name: 'Day A',
      exercise: 'coach-goblet',
      own: true,
    });
    expect(query(host, '[role="timer"]').textContent).toMatch(/0:59|1:00/);
  });

  it('tells the rest’s clock which exercise is shown, so the plate opens the player where it was left', async () => {
    const showing = vi.spyOn(RestClock.prototype, 'showing');
    const { fixture, host } = await render({ today: ownDay(coachWorkoutView()) });

    expect(showing).toHaveBeenLastCalledWith(COACH_WORKOUT_ID, 'coach-goblet');
    press(host, 'Next exercise →');
    await settle(fixture);
    expect(showing).toHaveBeenLastCalledWith(COACH_WORKOUT_ID, 'coach-row');

    // The plate's address names the exercise: the player opens on it.
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    const reopened = await render({
      today: ownDay(coachWorkoutView()),
      route: { sessionId: COACH_WORKOUT_ID, exercise: 'coach-row' },
    });
    expect(shown(reopened.host)).toEqual(['EXERCISE 2 OF 2', 'Dumbbell row']);
  });

  it('tells the rest’s clock of a workout of one’s own with no session behind it too, whose sets rest (CX12)', async () => {
    const showing = vi.spyOn(RestClock.prototype, 'showing');
    const { fixture, host } = await render({
      today: ownDay(
        gobletWorkout({
          exercises: [goblet(), deadlift([ownSetView({ performanceId: 'own-set-3' })])],
        }),
      ),
    });

    expect(showing).toHaveBeenLastCalledWith('own-1', 'own-exercise-1');
    press(setCards(host)[0], 'Log set');
    await settle(fixture);
    expect(TestBed.inject(RestClock).remaining()).toBe(90);
    press(host, 'Next exercise →');
    await settle(fixture);

    expect(showing).toHaveBeenLastCalledWith('own-1', 'own-exercise-2');
    expect(TestBed.inject(ClientDayStore).rest()?.exercise).toBe('own-exercise-2');
  });

  it('rests the exercise’s kept length on a set beyond the guide, which reads no guide line (CX12)', async () => {
    const view = coachWorkoutView();
    const logged = (position: number) =>
      loggedOwnSetView({
        performanceId: `coach-goblet-set-${position}`,
        position,
        actualLoad: 16,
      });
    const today = ownDay({
      ...view,
      exercises: [
        {
          ...view.exercises[0],
          sets: [
            logged(1),
            logged(2),
            logged(3),
            ownSetView({ performanceId: 'coach-goblet-set-4', position: 4 }),
          ],
        },
        view.exercises[1],
      ],
    });
    const { fixture, host, api } = await render({
      today,
      api: {
        recordMyTrainingSet: vi.fn(() =>
          of(coachSaved('coach-goblet-set-4', { actualLoad: 16, actualLoadUnit: 'Kilogram' })),
        ),
      },
    });

    expect(guideLines(host)).toEqual([
      'Guide: warm-up · 10 reps · rest 1:00',
      'Guide: 10–12 reps · about 2 reps left · rest 1:30',
      'Guide: 10–12 reps · about 2 reps left · rest 1:30',
      '',
    ]);
    // Beyond the guide it starts from the set logged above it (T5a): its "Same as set 3".
    const fourth = setCards(host)[3];
    expect(textOf(query(fourth, '.set-copied'))).toBe('Same as set 3');
    TestBed.inject(RestLengths).choose(POOL_GOBLET_SQUAT.id, 120);
    press(fourth, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledOnce();
    expect(TestBed.inject(RestClock).remaining()).toBe(120);
  });

  it('finishes with no name box while the house keeps routines: it keeps its session’s name', async () => {
    const routines = vi.fn<OwnWorkoutApi['routines']>(() => of(routinesView([])));
    const { fixture, host, api } = await render({
      today: ownDay(coachWorkoutView()),
      own: { routines },
      api: {
        completeMyWorkout: vi.fn(() => of({ ...finished(), id: COACH_WORKOUT_ID, version: 4 })),
      },
    });

    press(host, 'Finish workout');
    await settle(fixture);
    expect(textOf(query(dialog()!, 'h2'))).toBe('Finish workout?');
    expect(dialog()!.querySelector('input')).toBeNull();
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith(COACH_WORKOUT_ID, {
      version: 3,
    });
  });
});

describe('TodayTraining, a rest after each set of one’s own (the trainee fix plan’s CX12, TRN-033)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** Goblet squat with two empty sets: set 1 saves at version 6, set 2 at version 7. */
  async function twoSets(options: Options = {}) {
    const recordMyTrainingSet = vi
      .fn()
      .mockReturnValueOnce(of(saved({ executionVersion: 6 })))
      .mockReturnValueOnce(of(saved({ setPerformanceId: 'own-set-2', executionVersion: 7 })));
    const rendered = await render({
      today: ownDay(gobletWorkout({ exercises: [goblet([ownSetView(), secondSet()])] })),
      api: { recordMyTrainingSet },
      ...options,
    });
    return { ...rendered, recordMyTrainingSet };
  }

  const chip = (host: HTMLElement) =>
    host.querySelector<HTMLButtonElement>('.exercise-actions app-menu.rest-length button');
  const choices = (host: HTMLElement) => menuChoices(chip(host)!);
  async function choose(fixture: { detectChanges(): void }, host: HTMLElement, label: string) {
    chip(host)!.click();
    await settle(fixture as never);
    choices(host)
      .find((item) => textOf(item.querySelector('.item-title')) === label)!
      .click();
    await settle(fixture as never);
  }

  it('starts a rest of 1:30 after ✓, owned by the workout’s id, its name and the exercise, with the sound prepared inside the tap', async () => {
    const prepare = vi.spyOn(RestClock.prototype, 'prepareSound');
    const start = vi.spyOn(RestClock.prototype, 'start');
    const { fixture, host, recordMyTrainingSet } = await twoSets();

    press(setCards(host)[0], 'Log set');
    await settle(fixture);

    // Prepared before the save went out, still inside the tap; started once it saved.
    expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(
      recordMyTrainingSet.mock.invocationCallOrder[0],
    );
    expect(start).toHaveBeenCalledExactlyOnceWith(90, {
      sessionId: 'own-1',
      name: 'Workout',
      exercise: 'own-exercise-1',
      own: true,
    });
    expect(TestBed.inject(RestClock).remaining()).toBe(90);
    expect(TestBed.inject(ClientDayStore).rest()).toMatchObject({
      total: 90,
      sessionId: 'own-1',
      name: 'Workout',
      exercise: 'own-exercise-1',
      own: true,
    });
    // The card and its words as for a program's rest.
    expect(query(host, '[role="timer"]').textContent).toMatch(/1:29|1:30/);
    expect(button(host, 'Skip')).toBeTruthy();
    expect(button(host, '+15 s')).toBeTruthy();
  });

  it('rests the length kept for the exercise, and starts none on “No timer”', async () => {
    const { fixture, host } = await twoSets();
    const rests = TestBed.inject(RestClock);
    TestBed.inject(RestLengths).choose(POOL_GOBLET_SQUAT.id, 120);
    await settle(fixture);
    expect(textOf(chip(host))).toBe('Rest 2:00');

    press(setCards(host)[0], 'Log set');
    await settle(fixture);
    expect(rests.remaining()).toBe(120);
    press(host, 'Skip');
    await settle(fixture);

    TestBed.inject(RestLengths).choose(POOL_GOBLET_SQUAT.id, 0);
    await settle(fixture);
    expect(textOf(chip(host))).toBe('No rest timer');
    press(setCards(host)[1], 'Log set');
    await settle(fixture);
    expect(rests.remaining()).toBe(0);
    expect(TestBed.inject(ClientDayStore).rest()).toBeNull();
  });

  it('offers the eight lengths on a 44 px chip first among the tools, the current one marked, and keeps a choice under the account from the next set', async () => {
    const { fixture, host } = await twoSets();
    vi.spyOn(TestBed.inject(AuthStore), 'user').mockReturnValue({ id: 'trainee-1' } as never);
    const keep = vi.spyOn(TestBed.inject(KeptOnThisPhone), 'keep');
    const rests = TestBed.inject(RestClock);

    expect(textOf(chip(host))).toBe('Rest 1:30');
    expect(chip(host)!.classList).toContain('chip-touch');
    expect(
      query(host, '.exercise-actions').firstElementChild?.matches('app-menu.rest-length'),
    ).toBe(true);
    chip(host)!.click();
    await settle(fixture);
    expect(choices(host).map((item) => textOf(item.querySelector('.item-title')))).toEqual([
      'No timer',
      '0:30',
      '1:00',
      '1:30',
      '2:00',
      '3:00',
      '4:00',
      '5:00',
    ]);
    expect(choices(host).map((item) => item.getAttribute('aria-current'))).toEqual([
      null,
      null,
      null,
      'true',
      null,
      null,
      null,
      null,
    ]);
    chip(host)!.click();
    await settle(fixture);

    // A rest counting keeps its time when a length is chosen; the next set rests the new one.
    press(setCards(host)[0], 'Log set');
    await settle(fixture);
    expect(rests.total()).toBe(90);
    await choose(fixture, host, '2:00');
    expect(textOf(chip(host))).toBe('Rest 2:00');
    expect(document.activeElement).toBe(chip(host));
    expect(keep).toHaveBeenLastCalledWith(
      'trainee-1',
      'rest-lengths',
      JSON.stringify([[POOL_GOBLET_SQUAT.id, 120]]),
    );
    expect(rests.total()).toBe(90);
    expect(rests.remaining()).toBeGreaterThan(85);

    press(setCards(host)[1], 'Log set');
    await settle(fixture);
    expect(rests.total()).toBe(120);
    expect(rests.remaining()).toBe(120);
    // One clock: the new rest replaced the one counting.
    expect(host.querySelectorAll('[role="timer"]')).toHaveLength(1);
  });

  it('starts no rest after a refused save, and one after Enter as after ✓', async () => {
    // Refused for good: a set waiting for a signal is logged on the phone, so its rest starts (CX34b1).
    const recordMyTrainingSet = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400 })))
      .mockReturnValueOnce(of(saved()));
    const { fixture, host } = await render({ api: { recordMyTrainingSet } });
    const rests = TestBed.inject(RestClock);

    press(setCards(host)[0], 'Log set');
    await settle(fixture);
    expect(recordMyTrainingSet).toHaveBeenCalledOnce();
    expect(rests.remaining()).toBe(0);

    const reps = field(setCards(host)[0], 'Actual repetitions');
    reps.focus();
    reps.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await settle(fixture);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(2);
    expect(rests.remaining()).toBe(90);
  });

  it('stops its rest at Finish, with no word', async () => {
    const { fixture, host, api } = await twoSets({
      own: { routines: vi.fn<OwnWorkoutApi['routines']>(() => of(routinesView([]))) },
    });
    const rests = TestBed.inject(RestClock);
    press(setCards(host)[0], 'Log set');
    await settle(fixture);
    expect(rests.remaining()).toBe(90);

    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    expect(api.completeMyWorkout).toHaveBeenCalledOnce();
    expect(rests.remaining()).toBe(0);
    expect(rests.over()).toBe(false);
    expect(TestBed.inject(ClientDayStore).rest()).toBeNull();
  });

  it('shows no chip on a finished workout of one’s own', async () => {
    const { host } = await render({
      today: ownDay(
        gobletWorkout({ status: 'Completed', exercises: [goblet([loggedOwnSetView()])] }),
      ),
    });

    expect(textOf(query(host, '.player-top h1'))).toBe('Your workout');
    expect(chip(host)).toBeNull();
  });

  it('rests 1:30 where the phone refuses storage, and a choice then holds while the app is open', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
    }
    const { fixture, host } = await twoSets();
    vi.spyOn(TestBed.inject(AuthStore), 'user').mockReturnValue({ id: 'trainee-1' } as never);

    expect(textOf(chip(host))).toBe('Rest 1:30');
    await choose(fixture, host, '1:00');
    expect(textOf(chip(host))).toBe('Rest 1:00');
    press(setCards(host)[0], 'Log set');
    await settle(fixture);
    expect(TestBed.inject(RestClock).remaining()).toBe(60);
  });

  describe('a coach’s workout (CX11b2)', () => {
    const coachSaved = (setPerformanceId: string, executionVersion: number) =>
      of(
        saved({
          workoutExecutionId: COACH_WORKOUT_ID,
          setPerformanceId,
          executionVersion,
          actualRepetitions: 10,
          actualLoad: null,
          actualLoadUnit: null,
        }),
      );

    it('reads the guide’s rest on the chip, and rests on it, with one clock throughout', async () => {
      const recordMyTrainingSet = vi
        .fn()
        .mockReturnValueOnce(coachSaved('coach-goblet-set-1', 4))
        .mockReturnValueOnce(coachSaved('coach-goblet-set-2', 5));
      const { fixture, host } = await render({
        today: ownDay(coachWorkoutView()),
        api: { recordMyTrainingSet },
      });
      const rests = TestBed.inject(RestClock);

      // The warm-up's guide rests 1:00, the working sets' 1:30.
      expect(textOf(chip(host))).toBe('Rest 1:00');
      press(setCards(host)[0], 'Log set');
      await settle(fixture);
      expect(rests.remaining()).toBe(60);
      expect(TestBed.inject(ClientDayStore).rest()).toMatchObject({ own: true, total: 60 });
      expect(textOf(chip(host))).toBe('Rest 1:30');

      press(setCards(host)[1], 'Log set');
      await settle(fixture);
      expect(rests.total()).toBe(90);
      expect(host.querySelectorAll('[role="timer"]')).toHaveLength(1);
    });

    it('rests the kept length on a guided exercise whose guide gives no rest', async () => {
      const view = coachWorkoutView();
      const { fixture, host } = await render({
        today: ownDay({
          ...view,
          exercises: [
            {
              ...view.exercises[0],
              guide: gobletGuideView({
                restSeconds: null,
                sets: [1, 2, 3].map((position) => guideSetView({ position, restSeconds: null })),
              }),
            },
          ],
        }),
        api: { recordMyTrainingSet: vi.fn(() => coachSaved('coach-goblet-set-1', 4)) },
      });
      TestBed.inject(RestLengths).choose(POOL_GOBLET_SQUAT.id, 30);
      await settle(fixture);

      expect(textOf(chip(host))).toBe('Rest 0:30');
      press(setCards(host)[0], 'Log set');
      await settle(fixture);
      expect(TestBed.inject(RestClock).remaining()).toBe(30);
    });

    it('rests a choice made there over the guide from the next set, kept for the exercise as any choice is', async () => {
      const recordMyTrainingSet = vi
        .fn()
        .mockReturnValueOnce(coachSaved('coach-goblet-set-1', 4))
        .mockReturnValueOnce(coachSaved('coach-goblet-set-2', 5));
      const { fixture, host } = await render({
        today: ownDay(coachWorkoutView()),
        api: { recordMyTrainingSet },
      });
      const rests = TestBed.inject(RestClock);

      await choose(fixture, host, '3:00');
      expect(textOf(chip(host))).toBe('Rest 3:00');
      press(setCards(host)[0], 'Log set');
      await settle(fixture);
      expect(rests.remaining()).toBe(180);
      press(setCards(host)[1], 'Log set');
      await settle(fixture);
      expect(rests.total()).toBe(180);
      expect(TestBed.inject(RestLengths).lengthOf(POOL_GOBLET_SQUAT.id)).toBe(180);

      // The row's chip still reads its own guide: the choice was the squat's.
      press(host, 'Next exercise →');
      await settle(fixture);
      expect(textOf(chip(host))).toBe('Rest 1:00');
    });
  });
});

describe('TodayTraining, how to do each exercise of a workout of one’s own (trainee fix plan T7)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  const GOBLET_WORDS = 'Hold the bell at the chest.\nSit between the heels.';
  const BENCH_WORDS = 'Feet flat.\nBar to the lower chest.';

  it('folds each exercise’s words as the pool reads them under its name, and none for an exercise without words', async () => {
    const { fixture, host } = await render({
      today: ownDay(
        gobletWorkout({
          exercises: [
            ownExerciseView({ previousPerformance: LAST_TIME, instructions: GOBLET_WORDS }),
            deadlift([ownSetView({ performanceId: 'own-set-2' })]),
          ],
        }),
      ),
    });

    const how = query<HTMLElement>(host, '.workout-exercise app-disclosure.exercise-how');
    expect(query(host, '.workout-exercise header.exercise-heading').nextElementSibling).toBe(how);
    await toggleFold(fixture, host, 'How to do it');
    const words = query<HTMLElement>(how, '.how-text');
    expect(words.textContent).toBe(GOBLET_WORDS);
    expect(words.getAttribute('dir')).toBe('auto');

    press(host, 'Next exercise →');
    await settle(fixture);
    expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
    expect(host.querySelector('app-disclosure.exercise-how')).toBeNull();
  });

  it('shows the words of an exercise just added from the picker, as the server’s answer reads them', async () => {
    const bench = (sets: OwnWorkoutSetView[]) =>
      ownExerciseView({
        performanceId: 'own-exercise-2',
        exerciseId: POOL_BENCH_PRESS.id,
        exerciseName: POOL_BENCH_PRESS.name,
        position: 2,
        instructions: BENCH_WORDS,
        sets,
      });
    const addExercise = vi.fn(() =>
      of(gobletWorkout({ version: 6, exercises: [goblet(), bench([])] })),
    );
    const addSet = vi.fn(() =>
      of(
        gobletWorkout({
          version: 7,
          exercises: [goblet(), bench([ownSetView({ performanceId: 'own-set-9' })])],
        }),
      ),
    );
    const { fixture, host } = await render({ own: { addExercise, addSet } });
    expect(host.querySelector('app-disclosure.exercise-how')).toBeNull();

    press(host, 'Add an exercise');
    await settle(fixture);
    pick('Add Bench press').click();
    await settle(fixture);
    press(sheet(), 'Done');
    await settle(fixture);

    expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Bench press']);
    await toggleFold(fixture, host, 'How to do it');
    expect(query(host, '.workout-exercise .how-text').textContent).toBe(BENCH_WORDS);
  });
});

describe('TodayTraining, exercises of one’s own in the picker (the trainee fix plan’s T11b)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  const SLED = keptOwnExercise('Sled push', { type: 'Conditioning' });
  /**
   * The workout once the trainee's own Sled push is in it, with no set yet: the player adds its one empty set, and TB
   * Gym answers that add with the set given.
   */
  const withSled = (version: number, sets: OwnWorkoutSetView[] = []) =>
    gobletWorkout({
      version,
      exercises: [
        goblet(),
        ownExerciseView({
          performanceId: 'own-exercise-2',
          exerciseId: SLED.exerciseId,
          exerciseName: 'Sled push',
          position: 2,
          mediaAssetIds: [],
          instructions: null,
          previousPerformance: null,
          sets,
        }),
      ],
    });
  const sledSet = () => [ownSetView({ performanceId: 'own-set-9' })];

  it('adds one of one’s own as any exercise, through the same route, with its one empty set and no demo or instructions', async () => {
    const addExercise = vi.fn<OwnWorkoutApi['addExercise']>(() => of(withSled(6)));
    const addSet = vi.fn<OwnWorkoutApi['addSet']>(() => of(withSled(7, sledSet())));
    const { fixture, host } = await render({
      own: { addExercise, addSet },
      ownExercises: { list: vi.fn(() => of(ownExercisesList([SLED]))) },
    });
    press(host, 'Add an exercise');
    await settle(fixture);

    expect(textOf(query(sheet(), '[data-own-list] h3'))).toBe('Your exercises');
    pick('Add Sled push').click();
    await settle(fixture);

    expect(addExercise).toHaveBeenCalledExactlyOnceWith('own-1', 'own-sled-push', 5);
    expect(addSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-2', 6, KEY);
    expect(pickerSaid()).toBe('Sled push added.');
    press(sheet(), 'Done');
    await settle(fixture);
    expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Sled push']);
    expect(host.querySelector('.player-stage app-demo-clip, app-exercise-demo')).toBeNull();
  });

  it('adds one made in the sheet to the workout at once, as a press does', async () => {
    const addExercise = vi.fn<OwnWorkoutApi['addExercise']>(() => of(withSled(6)));
    const addSet = vi.fn<OwnWorkoutApi['addSet']>(() => of(withSled(7, sledSet())));
    const add = vi.fn<OwnExerciseApi['add']>(() => of(SLED));
    const { fixture, host, refresh } = await render({
      own: { addExercise, addSet },
      ownExercises: { list: vi.fn(() => of(ownExercisesList([]))), add },
    });
    press(host, 'Add an exercise');
    await settle(fixture);
    fill(sheet(), 'Search exercises', 'sled');
    await settle(fixture);
    press(sheet(), 'Add your own exercise');
    await settle(fixture);

    const added = dialog()!;
    expect(textOf(query(added, 'h2'))).toBe('Add your own exercise');
    await chooseOption(fixture, added, 'Type', 'Conditioning');
    fill(added, 'Name', 'Sled push');
    press(added, 'Add exercise');
    await settle(fixture);

    expect(add).toHaveBeenCalledExactlyOnceWith('Sled push', 'Conditioning', 'Reps');
    expect(addExercise).toHaveBeenCalledExactlyOnceWith('own-1', 'own-sled-push', 5);
    expect(refresh).toHaveBeenCalled();
    // The picker stays open over the player, the new exercise in it, added.
    expect(textOf(query(sheet(), 'h2'))).toBe('Add an exercise');
    expect(textOf(pick('Add Sled push again').querySelector('.mark.added'))).toBe('Added');
    expect(pickerSaid()).toBe('Sled push added.');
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

const CHANGE_TIMED_OUT =
  'TB Gym didn’t answer in time, so this may not have gone through. Check your connection and try again.';

/**
 * A save that hangs, in a workout of one's own (the trainee fix plan's CX05a, TRN-017): each change waits eight
 * seconds, and after a time-out the next tap reads first, so nothing is added or taken away twice.
 */
describe('TodayTraining, a workout of one’s own when TB Gym doesn’t answer (CX05a)', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  const plankRow = (sets: OwnWorkoutSetView[]) =>
    ownExerciseView({
      performanceId: 'own-exercise-3',
      exerciseId: POOL_PLANK.id,
      exerciseName: 'Plank',
      position: 2,
      sets,
    });

  it('says Saving… on the page after a second, and after Remove exercise ran out of time removes nothing twice', async () => {
    const hung = new Subject<OwnWorkoutView>();
    const removeExercise = vi.fn<OwnWorkoutApi['removeExercise']>(() => hung);
    const left = deadlift([ownSetView({ performanceId: 'own-set-2' })]);
    const { fixture, host, api } = await render({
      today: ownDay(gobletWorkout({ exercises: [goblet(), left] })),
      own: { removeExercise },
    });

    fakeClocks();
    press(host, 'Remove exercise');
    await pass(fixture, SAVING_SHOWN_AFTER_MS);
    expect(saidLine(host)).toBe('Saving…');
    // Still drawn, on a line of its own in the flow under the header, until the write ends (CX45a): nothing pinned.
    expect(textOf(query(host, '.save-status .save-status-text'))).toBe('Saving…');
    expect(query(host, '.save-status').classList).toContain('save-status-live');
    expect(query(host, '.save-status').classList).not.toContain('save-status-pinned');
    await pass(fixture, PLAYER_WAIT_MS - SAVING_SHOWN_AFTER_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(hung.observed).toBe(false);
    expect(errorLine(host)).toBe(CHANGE_TIMED_OUT);
    expect(saidLine(host)).toBe('');
    expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);
    expect(button(host, 'Remove exercise').disabled).toBe(false);
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(1);

    // TB Gym had taken it away: the tap again reads first, shows it gone, and sends nothing.
    vi.mocked(api.getMyTrainingToday).mockReturnValue(
      of(ownDay(gobletWorkout({ version: 6, exercises: [left] }))),
    );
    press(host, 'Remove exercise');
    await settle(fixture);

    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(removeExercise).toHaveBeenCalledTimes(1);
    expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Romanian deadlift']);
    expect(errorLine(host)).toBe('');
    expect(saidLine(host)).toBe('Goblet squat removed.');
  });

  it('keeps an Add set TB Gym never answered on the phone, the set drawn, and sends it again under its key (CX34b3)', async () => {
    const addSet = vi
      .fn<OwnWorkoutApi['addSet']>()
      .mockReturnValueOnce(new Subject<OwnWorkoutView>())
      .mockReturnValue(
        of(gobletWorkout({ version: 6, exercises: [goblet([ownSetView(), secondSet()])] })),
      );
    // TB Gym had not added it: the read before it is sent again shows the one set.
    const get = vi.fn<OwnWorkoutApi['get']>(() => of(runningRead()));
    const { fixture, host } = await render({ own: { addSet, get } });

    fakeClocks();
    press(host, 'Add set');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    // Not a time-out to the player: the set stays drawn, ready to type into, and nothing is said against it.
    expect(errorLine(host)).toBe('');
    expect(setCards(host)).toHaveLength(2);
    expect(saidLine(host)).toBe('Set added.');
    expect(addSet).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('online'));
    await settle(fixture);

    expect(get).toHaveBeenCalledWith('own-1');
    expect(addSet).toHaveBeenCalledTimes(2);
    const [first, again] = addSet.mock.calls;
    expect(again).toEqual(['own-1', 'own-exercise-1', 5, first[3]]);
    expect(setCards(host).map((card) => card.dataset['setId'])).toEqual(['own-set-1', 'own-set-2']);
    expect(errorLine(host)).toBe('');
  });

  it('keeps a Remove last set TB Gym never answered, drawn gone, and sends it again under its key on the version read (CX34b3)', async () => {
    const removeSet = vi
      .fn<OwnWorkoutApi['removeSet']>()
      .mockReturnValueOnce(new Subject<OwnWorkoutView>())
      .mockReturnValue(of(gobletWorkout({ version: 8 })));
    // Still there, at version 7 (a set logged on another phone meanwhile): it goes out on that.
    const get = vi.fn<OwnWorkoutApi['get']>(() =>
      of(
        runningRead(
          gobletWorkout({ version: 7, exercises: [goblet([ownSetView(), secondSet()])] }),
        ),
      ),
    );
    // The day read once the run ends, since the workout moved on elsewhere, shows TB Gym’s workout after the removal.
    const getMyTrainingToday = vi
      .fn()
      .mockReturnValueOnce(
        of(ownDay(gobletWorkout({ exercises: [goblet([ownSetView(), secondSet()])] }))),
      )
      .mockReturnValue(of(ownDay(gobletWorkout({ version: 8 }))));
    const { fixture, host } = await render({
      api: { getMyTrainingToday },
      own: { removeSet, get },
    });

    fakeClocks();
    press(host, 'Remove last set');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(errorLine(host)).toBe('');
    expect(setCards(host)).toHaveLength(1);
    expect(saidLine(host)).toBe('Set removed.');

    window.dispatchEvent(new Event('online'));
    await settle(fixture);

    expect(get).toHaveBeenCalledWith('own-1');
    const [first, again] = removeSet.mock.calls;
    expect(removeSet).toHaveBeenCalledTimes(2);
    expect(first).toEqual(['own-1', 'own-set-2', 5, KEY]);
    expect(again).toEqual(['own-1', 'own-set-2', 7, first[3]]);
    expect(setCards(host)).toHaveLength(1);
    expect(errorLine(host)).toBe('');
  });

  it('says on the picker’s line when an exercise’s add ran out of time, and adds it once when it had landed', async () => {
    const addExercise = vi
      .fn<OwnWorkoutApi['addExercise']>()
      .mockReturnValueOnce(new Subject<OwnWorkoutView>());
    const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
      of(
        gobletWorkout({
          version: 7,
          exercises: [goblet(), plankRow([ownSetView({ performanceId: 'own-set-9' })])],
        }),
      ),
    );
    const { fixture, host, api } = await render({ own: { addExercise, addSet } });
    press(host, 'Add an exercise');
    await settle(fixture);

    fakeClocks();
    pick('Add Plank').click();
    // The picker's own line says it, since the page's is behind the sheet.
    await pass(fixture, SAVING_SHOWN_AFTER_MS);
    expect(pickerSaid()).toBe('Saving…');
    expect(saidLine(host)).toBe('');
    await pass(fixture, PLAYER_WAIT_MS - SAVING_SHOWN_AFTER_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(textOf(query(sheet(), 'p.problem[role="alert"]'))).toBe(CHANGE_TIMED_OUT);
    expect(addSet).not.toHaveBeenCalled();

    // TB Gym had added the row, with no set yet: read first, the row is not added again, and its set goes.
    vi.mocked(api.getMyTrainingToday).mockReturnValue(
      of(ownDay(gobletWorkout({ version: 6, exercises: [goblet(), plankRow([])] }))),
    );
    pick('Add Plank').click();
    await settle(fixture);

    expect(addExercise).toHaveBeenCalledTimes(1);
    expect(addSet).toHaveBeenCalledExactlyOnceWith('own-1', 'own-exercise-3', 6, KEY);
    expect(pickerSaid()).toBe('Plank added.');
    expect(sheet().querySelector('.problem')).toBeNull();
  });

  it('after a discard ran out of time, reads first and goes to Today once TB Gym had discarded it', async () => {
    const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    try {
      const discard = vi
        .fn<OwnWorkoutApi['discard']>()
        .mockReturnValueOnce(new Subject<undefined>());
      const { fixture, host, api, own } = await render({ own: { discard } });
      const toast = vi.spyOn(TestBed.inject(UiToast), 'show');
      const more = () =>
        host.querySelector<HTMLButtonElement>(
          '.player-top button[aria-label="More for this workout"]',
        )!;
      const askToDiscard = async () => {
        more().click();
        await settle(fixture);
        menuChoices(more())[0].click();
        await settle(fixture);
      };

      await askToDiscard();
      fakeClocks();
      press(dialog()!, 'Discard workout');
      await pass(fixture, PLAYER_WAIT_MS);
      vi.useRealTimers();
      await settle(fixture);
      expect(errorLine(host)).toBe(CHANGE_TIMED_OUT);
      expect(navigate).not.toHaveBeenCalled();
      expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);

      // Gone from TB Gym: today's read no longer carries it and its own read answers 404.
      vi.mocked(api.getMyTrainingToday).mockReturnValue(of(ownDay(null)));
      vi.mocked(own.get).mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      await askToDiscard();
      press(dialog()!, 'Discard workout');
      await settle(fixture);

      expect(discard).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/']);
      expect(toast).toHaveBeenCalledWith('Workout discarded.', { tone: 'success' });
    } finally {
      navigate.mockRestore();
    }
  });

  it('after a start ran out of time, shows the workout TB Gym started, with no “Carry on”', async () => {
    const start = vi.fn<OwnWorkoutApi['start']>(() => new Subject<OwnWorkoutView>());
    const { fixture, host, api } = await render({ today: ownDay(null), own: { start } });

    fakeClocks();
    press(host, 'Start a workout');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so the workout may not have started. Try again.',
    );
    expect(button(host, 'Start a workout').disabled).toBe(false);

    vi.mocked(api.getMyTrainingToday).mockReturnValue(of(ownDay(gobletWorkout())));
    press(host, 'Start a workout');
    await settle(fixture);

    expect(start).toHaveBeenCalledTimes(1);
    expect(eyebrow(host)).toBe('YOUR OWN WORKOUT');
    expect(shown(host)).toEqual(['EXERCISE 1 OF 1', 'Goblet squat']);
    expect(errorLine(host)).toBe('');
    expect(host.textContent).not.toContain('Carry on');
    expect(saidLine(host)).toBe('Workout started.');
  });

  it('keeps the note when it ran out of time at Finish, and sends it again only when the read shows it is not in', async () => {
    const addWorkoutNote = vi
      .fn<ApiClient['addWorkoutNote']>()
      .mockReturnValueOnce(new Subject<never>())
      .mockReturnValue(of(finished()));
    const { fixture, host, api } = await render({ api: { addWorkoutNote } });
    await toggleFold(fixture, host, 'Workout note');
    fill(host, 'Workout note', 'Short on time today.');
    await settle(fixture);
    press(host, 'Finish workout');
    await settle(fixture);

    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so your note may not be saved and the workout isn’t finished yet. The note is still in the box.',
    );
    expect(field(host, 'Workout note').value).toBe('Short on time today.');
    expect(api.completeMyWorkout).not.toHaveBeenCalled();

    // The read shows an older note of theirs only: this one is sent, then the finish.
    vi.mocked(api.getMyTrainingToday).mockReturnValue(
      of(ownDay(gobletWorkout({ notes: [ownWorkoutNote('Warm-up felt slow.')] }))),
    );
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    expect(addWorkoutNote).toHaveBeenCalledTimes(2);
    expect(api.completeMyWorkout).toHaveBeenCalledExactlyOnceWith('own-1', { version: 5 });
    expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
  });

  it('opens the finish TB Gym holds when Finish ran out of time but the workout was finished there', async () => {
    const hung = new Subject<WorkoutExecutionView>();
    const get = vi.fn<OwnWorkoutApi['get']>(() =>
      of({
        ...stillThere(),
        own: gobletWorkout({
          status: 'Completed',
          version: 6,
          completedAtUtc: '2026-11-13T07:15:00Z',
        }),
        summary: finished().finishSummary!,
      }),
    );
    const { fixture, host } = await render({
      api: { completeMyWorkout: vi.fn(() => hung) },
      own: { get },
    });
    press(host, 'Finish workout');
    await settle(fixture);
    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(get).toHaveBeenCalledWith('own-1');
    expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
    expect(errorLine(host)).toBe('');
  });

  it('after a Remove last set TB Gym never answered had landed, reads first and sends nothing more (CX34b3)', async () => {
    const removeSet = vi.fn<OwnWorkoutApi['removeSet']>(() => new Subject<OwnWorkoutView>());
    // TB Gym had taken it away: the read shows one set.
    const get = vi.fn<OwnWorkoutApi['get']>(() =>
      of(runningRead(gobletWorkout({ version: 6, exercises: [goblet([ownSetView()])] }))),
    );
    const getMyTrainingToday = vi
      .fn()
      .mockReturnValueOnce(
        of(ownDay(gobletWorkout({ exercises: [goblet([ownSetView(), secondSet()])] }))),
      )
      .mockReturnValue(
        of(ownDay(gobletWorkout({ version: 6, exercises: [goblet([ownSetView()])] }))),
      );
    const { fixture, host } = await render({
      api: { getMyTrainingToday },
      own: { removeSet, get },
    });
    fakeClocks();
    press(host, 'Remove last set');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(errorLine(host)).toBe('');
    expect(setCards(host)).toHaveLength(1);

    window.dispatchEvent(new Event('online'));
    await settle(fixture);

    expect(get).toHaveBeenCalledWith('own-1');
    expect(removeSet).toHaveBeenCalledTimes(1);
    expect(setCards(host)).toHaveLength(1);
    expect(errorLine(host)).toBe('');
    expect(TestBed.inject(SetsWaiting).changesIn(HOUSE.tenantId)).toEqual([]);
  });

  it('opens the finish TB Gym holds when Finish is tapped again after one that ran out of time had landed', async () => {
    const completed: ClientWorkoutDetailResult = {
      ...stillThere(),
      own: gobletWorkout({
        status: 'Completed',
        version: 6,
        completedAtUtc: '2026-11-13T07:15:00Z',
      }),
      summary: finished().finishSummary!,
    };
    const get = vi
      .fn<OwnWorkoutApi['get']>()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValue(of(completed));
    const completeMyWorkout = vi.fn(() => new Subject<WorkoutExecutionView>());
    const { fixture, host, api } = await render({ api: { completeMyWorkout }, own: { get } });
    press(host, 'Finish workout');
    await settle(fixture);
    fakeClocks();
    press(dialog()!, 'Confirm finish');
    await pass(fixture, PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'TB Gym didn’t answer in time, so your workout may not be finished.',
    );

    // It had landed: today's read no longer carries it, and its own read finds it finished.
    vi.mocked(api.getMyTrainingToday).mockReturnValue(of(ownDay(null)));
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);

    expect(completeMyWorkout).toHaveBeenCalledTimes(1);
    expect(textOf(query(host, '.finish-summary h2'))).toBe('Workout done.');
    expect(errorLine(host)).toBe('');
  });

  it('says the workout couldn’t be loaded when who is asking is never answered, and Try again asks again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    const getSelfProfile = vi
      .fn<ApiClient['getSelfProfile']>()
      .mockReturnValueOnce(new Subject<never>())
      .mockReturnValue(of(finishedProfile({ selfDirected: true })));
    const { fixture, host } = await render({ today: ownDay(null), api: { getSelfProfile } });
    expect(host.querySelector('[data-profile-failed]')).toBeNull();
    await vi.advanceTimersByTimeAsync(PLAYER_WAIT_MS);
    vi.useRealTimers();
    await settle(fixture);

    expect(textOf(query(host, '[data-profile-failed] h2'))).toBe('Your workout couldn’t be loaded');
    press(host, 'Try again');
    await settle(fixture);
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
    expect(textOf(query(host, 'app-empty-state h2'))).toBe('No workout in progress');
  });
});

describe('TodayTraining, a workout of one’s own: the place kept and Enter (trainee fix plan CX45a)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** The router leaves the player for another page of TB Gym and comes back: a new page, the same app. */
  async function leaveAndReturn(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    fixture.destroy();
    const again = TestBed.createComponent(TodayTraining);
    await settle(again);
    return { fixture: again, host: again.nativeElement as HTMLElement };
  }

  /** Enter pressed in a box, as a keyboard sends it. */
  function enter(box: HTMLElement): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    box.dispatchEvent(event);
    return event;
  }

  /** Plank, third in the workout, with one empty set. */
  const plank = () =>
    ownExerciseView({
      performanceId: 'own-exercise-3',
      exerciseId: 'pool-plank',
      exerciseName: 'Plank',
      position: 3,
      sets: [ownSetView({ performanceId: 'own-set-3' })],
    });
  const deadliftToLog = () => deadlift([ownSetView({ performanceId: 'own-set-2' })]);

  describe('where it comes back while the app is open', () => {
    it('comes back on the first exercise when its only set is logged, where it was left (rima-beginner 22)', async () => {
      const read = vi
        .fn()
        .mockReturnValueOnce(of(ownDay(gobletWorkout({ exercises: [goblet(), deadliftToLog()] }))))
        .mockReturnValue(
          of(ownDay(gobletWorkout({ exercises: [goblet([loggedOwnSetView()]), deadliftToLog()] }))),
        );
      const { fixture, host, api } = await render({ api: { getMyTrainingToday: read } });
      expect(shown(host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);
      press(setCards(host)[0], 'Log set');
      await settle(fixture);
      expect(api.recordMyTrainingSet).toHaveBeenCalledTimes(1);

      // To Today and back by CONTINUE: T5a alone would open the deadlift, where work is left.
      const back = await leaveAndReturn(fixture);
      expect(shown(back.host)).toEqual(['EXERCISE 1 OF 2', 'Goblet squat']);
    });

    it('falls through to T5a’s rule when the exercise last shown is no longer in the workout', async () => {
      const read = vi
        .fn()
        .mockReturnValueOnce(
          of(
            ownDay(
              gobletWorkout({
                exercises: [goblet([loggedOwnSetView()]), deadliftToLog(), plank()],
              }),
            ),
          ),
        )
        .mockReturnValue(
          of(ownDay(gobletWorkout({ exercises: [goblet([loggedOwnSetView()]), deadliftToLog()] }))),
        );
      const { fixture, host } = await render({ api: { getMyTrainingToday: read } });
      expect(shown(host)[1]).toBe('Romanian deadlift');
      press(host, 'Next exercise →');
      await settle(fixture);
      expect(shown(host)[1]).toBe('Plank');

      // Plank removed on another phone: the first with work left.
      const back = await leaveAndReturn(fixture);
      expect(shown(back.host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
    });

    it('opens on the exercise holding kept numbers before the one last shown', async () => {
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet(), deadliftToLog()] })),
      });
      fill(setCards(host)[0], 'Actual repetitions', '9');
      await settle(fixture);
      press(host, 'Next exercise →');
      await settle(fixture);
      expect(shown(host)[1]).toBe('Romanian deadlift');

      const back = await leaveAndReturn(fixture);
      expect(shown(back.host)[1]).toBe('Goblet squat');
      expect(field(setCards(back.host)[0], 'Actual repetitions').value).toBe('9');
    });

    it('opens on the row the address names before the one last shown', async () => {
      const navigate = vi.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
      try {
        const { fixture, host } = await render({
          today: ownDay(gobletWorkout({ exercises: [goblet(), deadliftToLog()] })),
          route: { sessionId: 'own-1', exercise: 'own-exercise-2' },
        });
        expect(shown(host)[1]).toBe('Romanian deadlift');
        press(host, 'Previous exercise');
        await settle(fixture);
        expect(shown(host)[1]).toBe('Goblet squat');

        // The exercise page's "Add to your workout" names the deadlift again.
        const back = await leaveAndReturn(fixture);
        expect(shown(back.host)[1]).toBe('Romanian deadlift');
      } finally {
        navigate.mockRestore();
      }
    });

    it('opens on its own exercise last shown when chosen again from Choose workout', async () => {
      const program: ClientWorkoutView = {
        sessionId: 'session-1',
        mesocycleId: 'mesocycle-1',
        workoutExecutionId: 'execution-1',
        name: 'Lower A',
        coachNotes: null,
        status: 'InProgress',
        exercises: [],
        notes: [],
        executionVersion: 3,
      };
      const { fixture, host } = await render({
        today: ownDay(gobletWorkout({ exercises: [goblet(), deadliftToLog()] }), [program]),
        upcoming: { hasAssignedProgram: true, hasVisibleSessions: true },
      });
      expect(shown(host)[1]).toBe('Goblet squat');
      press(host, 'Next exercise →');
      await settle(fixture);

      button(host, 'Choose workout').click();
      await settle(fixture);
      menuChoices(button(host, 'Choose workout'))[1].click();
      await settle(fixture);
      expect(textOf(query(host, '.player-top h1'))).toBe('Lower A');
      button(host, 'Choose workout').click();
      await settle(fixture);
      menuChoices(button(host, 'Choose workout'))[0].click();
      await settle(fixture);

      expect(shown(host)).toEqual(['EXERCISE 2 OF 2', 'Romanian deadlift']);
    });

    it('opens as T5a’s rule says after a reload, which ends the memory', async () => {
      const today = ownDay(gobletWorkout({ exercises: [goblet(), deadliftToLog()] }));
      const first = await render({ today });
      press(first.host, 'Next exercise →');
      await settle(first.fixture);
      expect(TestBed.inject(WorkoutMemory).lastShown('own-1')).toBe('own-exercise-2');

      TestBed.resetTestingModule();
      const { host } = await render({ today });
      expect(shown(host)[1]).toBe('Goblet squat');
    });

    it('forgets the place with a finish here', async () => {
      const { fixture, host } = await render({
        today: ownDay(
          gobletWorkout({ exercises: [goblet([loggedOwnSetView()]), deadliftToLog()] }),
        ),
      });
      expect(TestBed.inject(WorkoutMemory).lastShown('own-1')).toBe('own-exercise-2');
      press(host, 'Finish workout');
      await settle(fixture);
      press(dialog()!, 'Confirm finish');
      await settle(fixture);
      expect(TestBed.inject(WorkoutMemory).lastShown('own-1')).toBeNull();
    });
  });

  describe('Enter in a set’s box', () => {
    it('says “Type your reps first.” with nothing typed, and sends nothing', async () => {
      const { fixture, host, api } = await render({
        today: ownDay(gobletWorkout({ exercises: [ownExerciseView({ sets: [ownSetView()] })] })),
      });
      const reps = field(setCards(host)[0], 'Actual repetitions');
      reps.focus();
      expect(enter(reps).defaultPrevented).toBe(true);
      await settle(fixture);

      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(errorLine(host)).toBe('Type your reps first.');
      expect(document.activeElement).toBe(query(host, '#training-error-summary'));
      expect(field(setCards(host)[0], 'Actual repetitions').getAttribute('aria-invalid')).toBe(
        'true',
      );
    });

    it('asks “Is that right?” for 800 kg after last time’s 80 kg, and Fix it goes back to the weight', async () => {
      const LAST_80: PreviousExercisePerformanceView = {
        date: '2026-11-10',
        bestLoad: 80,
        unit: 'Kilogram',
        repetitions: 5,
        rpe: null,
        sets: [{ position: 1, repetitions: 5, load: 80, loadUnit: 'Kilogram', rpe: null }],
      };
      const { fixture, host, api } = await render({
        today: ownDay(
          gobletWorkout({ exercises: [ownExerciseView({ previousPerformance: LAST_80 })] }),
        ),
      });
      fill(setCards(host)[0], 'Actual weight', '800');
      await settle(fixture);
      const weight = field(setCards(host)[0], 'Actual weight');
      weight.focus();
      enter(weight);
      await settle(fixture);

      const question = dialog()!;
      expect(textOf(query(question, 'h2'))).toBe('Is that right?');
      expect(textOf(question)).toContain('800 kg is far above your last 80 kg.');
      // The kit's dialog starts on its heading: a held Enter presses none of its buttons.
      expect(document.activeElement?.tagName).not.toBe('BUTTON');
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      press(question, 'Fix it');
      await settle(fixture);
      expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(field(setCards(host)[0], 'Actual weight'));
    });

    it('asks “kg or lb?” first and “Is that right?” next, then logs in the unit picked', async () => {
      const best80: PreviousExercisePerformanceView = {
        date: '2026-11-10',
        bestLoad: 80,
        unit: 'Kilogram',
        repetitions: 5,
        rpe: null,
        sets: [],
      };
      const recordMyTrainingSet = vi.fn(() => of(saved({ actualRepetitions: 5, actualLoad: 800 })));
      const { fixture, host } = await render({
        today: ownDay(
          gobletWorkout({ exercises: [ownExerciseView({ previousPerformance: best80 })] }),
        ),
        api: { recordMyTrainingSet },
      });
      fill(setCards(host)[0], 'Actual weight', '800');
      fill(setCards(host)[0], 'Actual repetitions', '5');
      await settle(fixture);
      const reps = field(setCards(host)[0], 'Actual repetitions');
      reps.focus();
      enter(reps);
      await settle(fixture);

      expect(textOf(query(dialog()!, 'h2'))).toBe('kg or lb?');
      press(dialog()!, '20 kg');
      await settle(fixture);
      expect(textOf(query(dialog()!, 'h2'))).toBe('Is that right?');
      press(dialog()!, 'Log it');
      await settle(fixture);

      expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
        'own-1',
        'own-set-1',
        expect.objectContaining({ repetitions: 5, load: 800, loadUnit: 'Kilogram' }),
      );
    });
  });
});

describe('TodayTraining, the health self-check’s stop line (the trainee fix plan’s CX15)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  const stopLine = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-stop-line]');

  it('never asks before a workout of one’s own, and never gives one the stop line', async () => {
    const health = fakeHealthCheck();
    const { fixture, host, own } = await render({
      today: ownDay(null),
      providers: [health.provider],
    });

    press(host, 'Start a workout');
    await settle(fixture);
    expect(own.start).toHaveBeenCalledOnce();
    expect(health.fake.ask).not.toHaveBeenCalled();
    expect(health.fake.shown).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    // Even with a line owed to it, a workout of one's own (from a routine, or a past workout) has none.
    const owed = fakeHealthCheck();
    owed.fake.owe('own-1');
    const running = await render({ providers: [owed.provider] });
    expect(stopLine(running.host)).toBeNull();
    expect(owed.fake.shown).not.toHaveBeenCalled();
  });

  it('gives a coach’s workout shown after the questions the stop line', async () => {
    const health = fakeHealthCheck();
    health.fake.owe(COACH_WORKOUT_ID);
    const { host } = await render({
      today: ownDay(coachWorkoutView()),
      providers: [health.provider],
    });

    expect(health.fake.shown).toHaveBeenCalledWith(COACH_WORKOUT_ID);
    expect(textOf(stopLine(host))).toBe(
      'Stop at once and get medical help if you feel chest pain, faintness, dizziness or unusual shortness of breath.',
    );
    expect(stopLine(host)!.getAttribute('role')).toBe('note');
  });
});

describe('TodayTraining, the fasting line (the trainee fix plan’s CX38a item 4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  const fastingLine = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-fasting-line]');

  it('says it in a workout of one’s own while “I’m fasting” is on, quietly, above the exercise', async () => {
    const { host } = await render({ providers: [fakeFasting().provider] });

    const line = fastingLine(host)!;
    expect(textOf(line)).toBe('Feel faint, shaky or confused? Stop training at once.');
    expect(line.getAttribute('role')).toBe('note');
    expect(line.hasAttribute('aria-live')).toBe(false);
    expect(line.parentElement!.classList).toContain('player-body');
    expect(host.querySelector('[data-stop-line]')).toBeNull();
  });

  it('says it in a coach’s workout too, under the self-check’s stop line', async () => {
    const health = fakeHealthCheck();
    health.fake.owe(COACH_WORKOUT_ID);
    const { host } = await render({
      today: ownDay(coachWorkoutView()),
      providers: [health.provider, fakeFasting().provider],
    });

    expect(fastingLine(host)!.previousElementSibling).toBe(host.querySelector('[data-stop-line]'));
  });

  it('says nothing while it is off', async () => {
    const { host } = await render({ providers: [fakeFasting(null).provider] });

    expect(host.querySelector('.player-body')).not.toBeNull();
    expect(fastingLine(host)).toBeNull();
  });
});

/** A trainee's answers with no days a week kept, the profile at version 9 (CX13a's answers). */
const noDays: TraineeAnswers = {
  experience: 'UnderAYear',
  place: null,
  days: [],
  daysPerWeek: null,
  daysPerWeekNotSure: false,
  goal: 'GetStronger',
};

/**
 * The finish in TB Gym's own space says what comes next, and asks a logger their days a week (the trainee fix plan's
 * CX14d, CLI-032, TRN-038).
 */
describe('TodayTraining, the finish says what comes next (the trainee fix plan’s CX14d)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** The answers' route faked: each change answers the profile with what it was sent, a version on. */
  function answersApi(change?: ReturnType<typeof vi.fn>) {
    const fake = {
      change:
        change ??
        vi.fn((request: { daysPerWeek: number | null; daysPerWeekNotSure: boolean | null }) =>
          Promise.resolve(
            finishedProfile({
              selfDirected: true,
              version: 10,
              answers: {
                ...noDays,
                daysPerWeek: request.daysPerWeek,
                daysPerWeekNotSure: request.daysPerWeekNotSure === true,
              },
            }),
          ),
        ),
    };
    return { fake, provider: { provide: AnswersApi, useValue: fake } };
  }

  const oneLogged = () => ownDay(gobletWorkout({ exercises: [goblet([loggedOwnSetView()])] }));

  async function finishIt(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
    const host = fixture.nativeElement as HTMLElement;
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    await settle(fixture);
    return query<HTMLElement>(host, '.finish-summary');
  }

  const question = (summary: HTMLElement) => summary.querySelector('[data-days-question]');
  const answer = (summary: HTMLElement, key: string) =>
    query<HTMLButtonElement>(summary, `[data-days="${key}"]`);

  it('finishes a coach’s workout as its day, says it came back and what comes next, and asks no days', async () => {
    const { fake, provider } = answersApi();
    const { fixture, host } = await render({
      today: { ...ownDay(coachWorkoutView()), starter: {} as never },
      api: {
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
        completeMyWorkout: vi.fn(() =>
          of({
            ...finished(),
            id: COACH_WORKOUT_ID,
            version: 4,
            finishSummary: {
              ...finished().finishSummary!,
              durationSeconds: 2050,
              completedSetCount: 8,
              starterLetter: 'A',
              cameBack: true,
              next: { date: '2026-11-14', name: 'Full Body Starter', letter: 'B' },
            },
          }),
        ),
      },
      providers: [provider],
    });
    document.body.append(host);

    const summary = await finishIt(fixture);

    const heading = query<HTMLElement>(summary, 'h2');
    expect(textOf(heading)).toBe('Day A done.');
    expect(textOf(query(heading, 'em'))).toBe('done.');
    expect(document.activeElement).toBe(heading);
    expect(summary.querySelector('.eyebrow')).toBeNull();
    expect(textOf(query(summary, '.finish-line'))).toMatch(/^34 min · 8 sets · \d+ moves?$/);
    expect(textOf(query(summary, '[data-came-back]'))).toBe('Back at it. That’s what counts.');
    expect(textOf(query(summary, '[data-finish-next]'))).toBe('Next: Saturday · Day B');
    expect(textOf(query(summary, '[data-finish-next] strong'))).toBe('Saturday · Day B');
    // A starter's follower is never asked their days: the starter plans their week.
    expect(question(summary)).toBeNull();
    expect(fake.change).not.toHaveBeenCalled();
  });

  it('asks a logger with no weekdays their days a week at a first finish, and never the calendar (CX29b1)', async () => {
    const { provider } = answersApi();
    const { fixture, host } = await render({
      today: oneLogged(),
      api: {
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
        completeMyWorkout: vi.fn(() =>
          of({
            ...finished(),
            finishSummary: { ...finished().finishSummary!, firstWorkout: true },
          }),
        ),
      },
      providers: [provider],
    });
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(question(summary)).not.toBeNull();
    expect(summary.querySelector('app-finish-calendar')).toBeNull();
  });

  it('asks a logger who chose weekdays to put them in their calendar at a first finish of their own (CX29b1)', async () => {
    const { fake, provider } = answersApi();
    const { fixture, host } = await render({
      today: oneLogged(),
      api: {
        getSelfProfile: vi.fn(() =>
          of(
            finishedProfile({
              selfDirected: true,
              answers: { ...noDays, days: ['Monday', 'Thursday'], daysPerWeek: 2 },
            }),
          ),
        ),
        completeMyWorkout: vi.fn(() =>
          of({
            ...finished(),
            finishSummary: { ...finished().finishSummary!, firstWorkout: true },
          }),
        ),
      },
      providers: [provider],
    });
    document.body.append(host);

    const summary = await finishIt(fixture);

    // Friday 13 November 2026; the workout began at 09:00 in Beirut.
    const ask = query<HTMLElement>(summary, 'app-finish-calendar');
    expect(textOf(query(ask, 'h3'))).toBe('Want a reminder before Monday’s session?');
    expect(query<HTMLInputElement>(ask, 'input[data-calendar-time]').value).toBe('09:00');
    expect(question(summary)).toBeNull();
    expect(fake.change).not.toHaveBeenCalled();
  });

  it('asks a logger with no days kept, and sends each answer alone under the profile’s version', async () => {
    for (const [key, sent, line] of [
      [
        '3',
        { daysPerWeek: 3, daysPerWeekNotSure: null },
        '3 days a week. Today counts your week from now.',
      ],
      [
        'not-sure',
        { daysPerWeek: null, daysPerWeekNotSure: true },
        'Not sure yet. Change it any time on Me.',
      ],
    ] as const) {
      const { fake, provider } = answersApi();
      const { fixture, host } = await render({
        today: oneLogged(),
        api: {
          getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
        },
        providers: [provider],
      });
      document.body.append(host);
      const summary = await finishIt(fixture);

      expect(textOf(query(summary, '[data-days-question] h3'))).toBe(
        'How many days a week do you want to train?',
      );
      expect(
        Array.from(summary.querySelectorAll('[data-days]')).map((item) => textOf(item)),
      ).toEqual(['2', '3', '4', 'Not sure yet']);
      expect(query(summary, '[data-days-question]').getAttribute('role')).toBe('group');
      // It never holds Back to Today.
      expect(query(summary, 'a.finish-home').getAttribute('href')).toBe('/');

      answer(summary, key).click();
      await settle(fixture);
      await settle(fixture);

      expect(fake.change).toHaveBeenCalledExactlyOnceWith({
        experience: 'UnderAYear',
        place: null,
        days: null,
        goal: 'GetStronger',
        version: 9,
        ...sent,
      });
      expect(question(summary)).toBeNull();
      const kept = query<HTMLElement>(summary, '[data-days-kept]');
      expect(textOf(kept)).toBe(line);
      expect(document.activeElement).toBe(kept);
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });

  it('reads the profile again after a conflict and sends once more on its version', async () => {
    const conflict = new HttpErrorResponse({
      status: 409,
      error: { code: 'concurrency_conflict', message: 'Changed.' },
    });
    const change = vi
      .fn()
      .mockImplementationOnce(() => Promise.reject(conflict))
      .mockReturnValueOnce(
        Promise.resolve(
          finishedProfile({
            selfDirected: true,
            version: 12,
            answers: { ...noDays, daysPerWeek: 4 },
          }),
        ),
      );
    const { provider } = answersApi(change);
    const getSelfProfile = vi
      .fn()
      .mockReturnValueOnce(of(finishedProfile({ selfDirected: true, answers: noDays })))
      .mockReturnValue(
        of(
          finishedProfile({
            selfDirected: true,
            version: 11,
            answers: { ...noDays, goal: 'LoseFat' },
          }),
        ),
      );
    const { fixture } = await render({
      today: oneLogged(),
      api: { getSelfProfile },
      providers: [provider],
    });
    const summary = await finishIt(fixture);

    answer(summary, '4').click();
    await settle(fixture);
    await settle(fixture);

    expect(change).toHaveBeenCalledTimes(2);
    expect(change.mock.calls[0][0]).toMatchObject({ daysPerWeek: 4, version: 9 });
    // The answer laid over what the profile now keeps.
    expect(change.mock.calls[1][0]).toMatchObject({ daysPerWeek: 4, goal: 'LoseFat', version: 11 });
    expect(getSelfProfile).toHaveBeenCalledTimes(2);
    expect(textOf(query(summary, '[data-days-kept]'))).toBe(
      '4 days a week. Today counts your week from now.',
    );
  });

  it('says a refusal on its line and keeps the answers', async () => {
    const change = vi.fn(() =>
      Promise.reject(
        new HttpErrorResponse({
          status: 400,
          error: { code: 'answers_invalid', message: 'Choose 2 to 7 days a week.' },
        }),
      ),
    );
    const { provider } = answersApi(change);
    const { fixture } = await render({
      today: oneLogged(),
      api: {
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
      },
      providers: [provider],
    });
    const summary = await finishIt(fixture);

    answer(summary, '2').click();
    await settle(fixture);
    await settle(fixture);

    expect(textOf(query(summary, '[data-days-problem]'))).not.toBe('');
    expect(query(summary, '[data-days-problem]').getAttribute('role')).toBe('alert');
    expect(summary.querySelectorAll('[data-days]')).toHaveLength(4);
    expect(answer(summary, '2').disabled).toBe(false);
    expect(summary.querySelector('[data-days-kept]')).toBeNull();
  });

  it('says CX05a’s words for other writes after eight seconds with no answer, and keeps the answers', async () => {
    const change = vi.fn(() => new Promise<never>(() => undefined));
    const { provider } = answersApi(change);
    const { fixture } = await render({
      today: oneLogged(),
      api: {
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
      },
      providers: [provider],
    });
    const summary = await finishIt(fixture);

    fakeClocks();
    answer(summary, '3').click();
    await pass(fixture, PLAYER_WAIT_MS - 1);
    expect(summary.querySelector('[data-days-problem]')).toBeNull();
    await pass(fixture, 1);

    expect(textOf(query(summary, '[data-days-problem]'))).toBe(CHANGE_TIMED_OUT);
    expect(summary.querySelectorAll('[data-days]')).toHaveLength(4);
    expect(summary.querySelector('[data-days-kept]')).toBeNull();
  });

  it('never asks once answered, a starter’s follower, a trainee Max coaches or one with a program', async () => {
    const cases: Options[] = [
      {
        api: {
          getSelfProfile: vi.fn(() =>
            of(
              finishedProfile({
                selfDirected: true,
                answers: { ...noDays, daysPerWeekNotSure: true },
              }),
            ),
          ),
        },
      },
      {
        api: {
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, answers: { ...noDays, daysPerWeek: 3 } })),
          ),
        },
      },
      {
        api: {
          getSelfProfile: vi.fn(() =>
            of(
              finishedProfile({
                selfDirected: true,
                answers: { ...noDays, days: ['Monday', 'Thursday'], daysPerWeek: 2 },
              }),
            ),
          ),
        },
      },
      {
        today: { ...oneLogged(), starter: {} as never },
        api: {
          getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
        },
      },
      {
        api: {
          getSelfProfile: vi.fn(() =>
            of(finishedProfile({ selfDirected: true, coachedByTheHouse: true, answers: noDays })),
          ),
        },
      },
      {
        upcoming: { hasAssignedProgram: true },
        api: {
          getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
        },
      },
    ];
    for (const options of cases) {
      const { provider, fake } = answersApi();
      const { fixture } = await render({
        today: oneLogged(),
        ...options,
        providers: [provider],
      });
      const summary = await finishIt(fixture);
      expect(question(summary)).toBeNull();
      expect(summary.querySelector('app-finish-days')).toBeNull();
      expect(fake.change).not.toHaveBeenCalled();
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });
});

describe('TodayTraining, the starter’s last finish (the trainee fix plan’s CX22b)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  /** The starter's end as the last session's finish carries it, on the player's day (Fri 13 Nov 2026). */
  const end = () =>
    starterEndView({
      today: '2026-11-13',
      firstWorkoutOn: '2026-10-29',
      lastWorkoutOn: '2026-11-13',
      weeksTaken: 3,
      lines: [
        endLine({
          first: { on: '2026-10-29', repetitions: 10, load: 8 },
          last: { on: '2026-11-13', repetitions: 10, load: 14 },
        }),
      ],
    });

  /** The coach card's store, shared with Today: Joelle, unless the test says the read fails. */
  function coachCard(answer: 'Joelle' | 'fails' = 'Joelle') {
    const fake = {
      read: vi.fn(() =>
        answer === 'fails'
          ? Promise.reject(new HttpErrorResponse({ status: 500 }))
          : Promise.resolve({ firstName: answer, lineOne: null, lineTwo: null }),
      ),
    };
    return { fake, provider: { provide: HouseCoachStore, useValue: fake } };
  }

  /** A coach's workout of the starter finished: its letter, what comes next and the end, as the server answers. */
  function finishing(summary: Record<string, unknown>, providers: Provider[] = []) {
    return render({
      today: { ...ownDay(coachWorkoutView()), starter: {} as never },
      api: {
        getSelfProfile: vi.fn(() => of(finishedProfile({ selfDirected: true, answers: noDays }))),
        completeMyWorkout: vi.fn(() =>
          of({
            ...finished(),
            id: COACH_WORKOUT_ID,
            version: 4,
            finishSummary: {
              ...finished().finishSummary!,
              durationSeconds: 2050,
              completedSetCount: 8,
              ...summary,
            },
          }),
        ),
      },
      providers,
    });
  }

  async function finishIt(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
    const host = fixture.nativeElement as HTMLElement;
    press(host, 'Finish workout');
    await settle(fixture);
    press(dialog()!, 'Confirm finish');
    await settle(fixture);
    await settle(fixture);
    return query<HTMLElement>(host, '.finish-summary');
  }

  it('says the starter is finished, with a lift’s first numbers against today’s, {Coach}’s sentence and the program after it, and no program card', async () => {
    const coach = coachCard();
    const { fixture, host } = await finishing(
      {
        starterLetter: 'B',
        next: null,
        cameBack: false,
        personalRecords: [personalRecord()],
        programEnd: end(),
      },
      [coach.provider],
    );
    document.body.append(host);

    const summary = await finishIt(fixture);

    const heading = query<HTMLElement>(summary, 'h2');
    expect(textOf(heading)).toBe('Full Body Starter finished.');
    expect(textOf(query(heading, 'em'))).toBe('finished.');
    expect(query(heading, 'bdi').getAttribute('dir')).toBe('auto');
    expect(document.activeElement).toBe(heading);
    expect(summary.querySelector('[data-finish-day]')).toBeNull();
    // The part comes right under the one line, and the records and the way back stay as built.
    const part = query<HTMLElement>(summary, 'app-program-end');
    expect(part.previousElementSibling?.matches('.finish-line')).toBe(true);
    expect(textOf(query(part, '[data-end-line]'))).toBe(
      'Goblet squat: 8 kg × 10 on day 1, 14 kg × 10 today',
    );
    expect(textOf(query(part, '[data-end-coach] blockquote'))).toBe(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    expect(textOf(query(part, '[data-end-coach] figcaption'))).toBe(
      '— Joelle, to everyone who finishes it',
    );
    expect(query(part, 'a[data-end-next]').getAttribute('href')).toBe(
      '/training/house-programs/listing-strength-base-1',
    );
    expect(coach.fake.read).toHaveBeenCalledTimes(1);
    // The server gives no next session after the last: no "Next:" line.
    expect(summary.querySelector('[data-finish-next]')).toBeNull();
    expect(textOf(query(summary, 'h3'))).toBe('New records');
    // A record's card still shows, as on any finish; nothing offers a program's card for the starter (M9).
    const teaser = query<HTMLElement>(summary, 'app-share-teaser');
    expect(textOf(teaser)).not.toMatch(/Program complete|Share your program/);
    expect(button(teaser, 'Share your record').disabled).toBe(false);
    expect(query(summary, '.finish-home').getAttribute('href')).toBe('/');
  });

  it('leaves {Coach}’s sentence unlabelled when their card could not be read', async () => {
    const coach = coachCard('fails');
    const { fixture, host } = await finishing(
      { starterLetter: 'B', next: null, programEnd: end() },
      [coach.provider],
    );
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(textOf(query(summary, 'h2'))).toBe('Full Body Starter finished.');
    expect(textOf(query(summary, '[data-end-coach] blockquote'))).toBe(
      'Three weeks ago these moves were new. Now they’re yours.',
    );
    expect(summary.querySelector('[data-end-coach] figcaption')).toBeNull();
  });

  it('keeps “Day A done.” and what comes next on the finish before the last, and reads no coach card', async () => {
    const coach = coachCard();
    const { fixture, host } = await finishing(
      {
        starterLetter: 'A',
        next: { date: '2026-11-14', name: 'Full Body Starter', letter: 'B' },
        programEnd: null,
      },
      [coach.provider],
    );
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(textOf(query(summary, 'h2'))).toBe('Day A done.');
    expect(textOf(query(summary, '[data-finish-next]'))).toBe('Next: Saturday · Day B');
    expect(summary.querySelector('app-program-end')).toBeNull();
    expect(coach.fake.read).not.toHaveBeenCalled();
  });

  it('changes nothing in a coach’s space, whatever the summary holds', async () => {
    const coach = coachCard();
    const { fixture, host } = await finishing({ starterLetter: 'B', programEnd: end() }, [
      coach.provider,
      {
        provide: TenantStore,
        useValue: {
          selectedTenantId: signal<string | null>('atlas'),
          selectedMembership: signal<TenantMembership | undefined>({ ...HOUSE, isHouse: false }),
        },
      },
    ]);
    document.body.append(host);

    const summary = await finishIt(fixture);

    expect(textOf(query(summary, 'h2'))).toBe('Workout done.');
    expect(summary.querySelector('app-program-end')).toBeNull();
    expect(coach.fake.read).not.toHaveBeenCalled();
  });
});

describe('TodayTraining, holds and cardio in a workout of one’s own (the trainee fix plan’s CX36b1, TRN-055)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  /** Plank, held in seconds: done with the body's weight, no plates. */
  const plankHold = (overrides: Partial<OwnWorkoutExerciseView> = {}) =>
    ownExerciseView({
      performanceId: 'own-plank',
      exerciseId: 'pool-plank',
      exerciseName: 'Plank',
      loggedAs: 'Seconds',
      takesPlates: false,
      bodyweight: true,
      sets: [ownSetView({ performanceId: 'own-plank-1' })],
      ...overrides,
    });
  /** An incline walk of the trainee's own, logged in minutes (an exercise of one's own is equipment Other). */
  const walk = () =>
    ownExerciseView({
      performanceId: 'own-walk',
      exerciseId: 'own-incline-walk',
      exerciseName: 'Incline walk',
      loggedAs: 'Minutes',
      takesPlates: true,
      bodyweight: false,
      sets: [ownSetView({ performanceId: 'own-walk-1' })],
    });
  const timedDay = (exercise: OwnWorkoutExerciseView) =>
    ownDay(gobletWorkout({ exercises: [exercise] }));
  const savedTime = (setPerformanceId: string, seconds: number, load: number | null = null) =>
    saved({
      setPerformanceId,
      actualRepetitions: null,
      actualLoad: load,
      actualLoadUnit: load === null ? null : 'Kilogram',
      actualDurationSeconds: seconds,
    });
  /** A stepper, named for a screen reader alone ("More seconds"), pressed. */
  const step = (card: HTMLElement, name: string) =>
    query<HTMLButtonElement>(card, `button[aria-label="${name}"]`).click();
  const headOf = (host: HTMLElement) =>
    Array.from(query(host, '.set-head').querySelectorAll('span'))
      .map((span) => textOf(span))
      .filter(Boolean);

  it('logs a hold in seconds: its head, the weight box and Seconds, steps of 5, How hard without reps left, then “45 s”', async () => {
    const told = vi.spyOn(ClientDayStore.prototype, 'fromPlayer');
    const { fixture, host, api } = await render({
      today: timedDay(plankHold()),
      api: { recordMyTrainingSet: vi.fn(() => of(savedTime('own-plank-1', 45))) },
    });
    const [card] = setCards(host);

    expect(headOf(host)).toEqual(['Set', 'Last time', 'Weight', 'Seconds']);
    expect(card.querySelector('input[name="set-reps"]')).toBeNull();
    expect(field(card, 'Seconds').name).toBe('set-seconds');
    // Plank is done with the body's weight: the box asks for a weight on top, and says so while empty (L365).
    const added = field(card, 'Added weight');
    expect(added.getAttribute('placeholder')).toBe('Bodyweight');
    expect(added.value).toBe('');
    const seconds = field(card, 'Seconds');
    expect(seconds.value).toBe('');
    expect(seconds.max).toBe('3600');

    step(card, 'More seconds');
    await settle(fixture);
    step(card, 'More seconds');
    await settle(fixture);
    expect(field(card, 'Seconds').value).toBe('10');
    step(card, 'Fewer seconds');
    await settle(fixture);
    expect(field(card, 'Seconds').value).toBe('5');

    await toggleFold(fixture, card, 'More options');
    expect(field(card, 'How hard (optional)')).toBeTruthy();
    expect(card.textContent).not.toContain('Reps you had left');
    expect(field(card, 'Note (optional)')).toBeTruthy();

    fill(card, 'Seconds', '45');
    await settle(fixture);
    press(card, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'own-1',
      'own-plank-1',
      expect.objectContaining({
        repetitions: null,
        load: null,
        loadUnit: null,
        durationSeconds: 45,
        isCompleted: true,
      }),
    );
    // No "kg or lb?" for a hold with no weight (L368).
    expect(dialog()).toBeNull();
    expect(textOf(query(setCards(host)[0], '.logged-set'))).toBe('45 s');
    // The saved time reaches the day's store, which the dock's plate reads.
    expect(told.mock.calls.at(-1)?.[0]).toMatchObject({
      sessionId: 'own-1',
      status: 'InProgress',
      setsLogged: 1,
      sets: 1,
    });
  });

  it('logs a weighted hold: “Added weight (kg)” beside the seconds, then “45 s · 10 kg”', async () => {
    const { fixture, host, api } = await render({
      today: timedDay(plankHold()),
      accountUnit: 'Kilogram',
      api: { recordMyTrainingSet: vi.fn(() => of(savedTime('own-plank-1', 45, 10))) },
    });
    const [card] = setCards(host);
    expect(textOf(query(card, '.set-step label span'))).toBe('Added weight (kg)');

    fill(card, 'Added weight', '10');
    fill(card, 'Seconds', '45');
    await settle(fixture);
    press(card, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'own-1',
      'own-plank-1',
      expect.objectContaining({
        repetitions: null,
        load: 10,
        loadUnit: 'Kilogram',
        durationSeconds: 45,
      }),
    );
    expect(textOf(query(setCards(host)[0], '.logged-set'))).toBe('45 s · 10 kg');
  });

  it('logs cardio in minutes alone: one box, steps of a minute, the note alone under More options, then “25 min”', async () => {
    const { fixture, host, api } = await render({
      today: timedDay(walk()),
      accountUnit: 'Kilogram',
      api: { recordMyTrainingSet: vi.fn(() => of(savedTime('own-walk-1', 1500))) },
    });
    const [card] = setCards(host);

    expect(headOf(host)).toEqual(['Set', 'Last time', 'Minutes']);
    expect(card.querySelector('input[name="set-load"]')).toBeNull();
    expect(card.querySelectorAll('.set-step')).toHaveLength(1);
    expect(field(card, 'Minutes').max).toBe('600');
    expect(field(card, 'Minutes').name).toBe('set-minutes');

    step(card, 'More minutes');
    await settle(fixture);
    step(card, 'More minutes');
    await settle(fixture);
    expect(field(card, 'Minutes').value).toBe('2');
    step(card, 'Fewer minutes');
    await settle(fixture);
    expect(field(card, 'Minutes').value).toBe('1');

    await toggleFold(fixture, card, 'More options');
    expect(card.textContent).not.toContain('How hard');
    expect(card.textContent).not.toContain('Reps you had left');
    expect(field(card, 'Note (optional)')).toBeTruthy();

    fill(card, 'Minutes', '25');
    await settle(fixture);
    press(card, 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'own-1',
      'own-walk-1',
      expect.objectContaining({
        repetitions: null,
        load: null,
        loadUnit: null,
        rpe: null,
        rir: null,
        durationSeconds: 1500,
      }),
    );
    expect(textOf(query(setCards(host)[0], '.logged-set'))).toBe('25 min');
  });

  it('asks for the seconds with none typed, a weight or not, and sends nothing; Enter in the box then logs the hold', async () => {
    const { fixture, host, api } = await render({
      today: timedDay(plankHold()),
      api: { recordMyTrainingSet: vi.fn(() => of(savedTime('own-plank-1', 45))) },
    });
    const card = () => setCards(host)[0];
    fill(card(), 'Added weight', '10');
    await settle(fixture);

    press(card(), 'Log set');
    await settle(fixture);

    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    // The seconds are asked before any "kg or lb?" (L368).
    expect(dialog()).toBeNull();
    expect(errorLine(host)).toBe('Type the seconds first.');
    expect(textOf(query(card(), '.player-error'))).toBe('Type the seconds first.');
    expect(field(card(), 'Seconds').getAttribute('aria-invalid')).toBe('true');
    expect(field(card(), 'Added weight').getAttribute('aria-invalid')).toBeNull();

    fill(card(), 'Added weight', '');
    fill(card(), 'Seconds', '45');
    await settle(fixture);
    expect(field(card(), 'Seconds').getAttribute('aria-invalid')).toBeNull();
    const box = field(card(), 'Seconds');
    box.focus();
    box.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await settle(fixture);

    expect(api.recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'own-1',
      'own-plank-1',
      expect.objectContaining({ durationSeconds: 45, isCompleted: true }),
    );
  });

  it('asks for the minutes with none typed, and says a time the server would refuse before sending it', async () => {
    const { fixture, host, api } = await render({ today: timedDay(walk()) });
    const card = () => setCards(host)[0];

    press(card(), 'Log set');
    await settle(fixture);
    expect(errorLine(host)).toBe('Type the minutes first.');
    expect(field(card(), 'Minutes').getAttribute('aria-invalid')).toBe('true');

    fill(card(), 'Minutes', '601');
    await settle(fixture);
    press(card(), 'Log set');
    await settle(fixture);
    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
    expect(textOf(query(card(), '.player-error'))).toBe('Type whole minutes from 1 to 600.');
  });

  it('starts a hold from last time’s, and says last time in its words on the set and the exercise', async () => {
    const lastHold: PreviousExercisePerformanceView = {
      date: '2026-11-10',
      bestLoad: 10,
      unit: 'Kilogram',
      repetitions: null,
      rpe: null,
      durationSeconds: 60,
      sets: [
        {
          position: 1,
          repetitions: null,
          load: 10,
          loadUnit: 'Kilogram',
          rpe: null,
          durationSeconds: 60,
        },
      ],
    };
    const { host } = await render({
      today: timedDay(plankHold({ previousPerformance: lastHold })),
    });
    const [card] = setCards(host);

    expect(textOf(query(host, '.previous-performance strong'))).toBe('1 min · 10 kg');
    expect(textOf(query(card, '.set-previous'))).toBe('Last time 1 min · 10 kg');
    expect(field(card, 'Seconds').value).toBe('60');
    expect(field(card, 'Added weight').value).toBe('10');
  });

  it('keeps a typed time through a route change, the minutes box showing minutes again (CX05b2)', async () => {
    const { fixture, host, api } = await render({ today: timedDay(walk()) });
    fill(setCards(host)[0], 'Minutes', '25');
    await settle(fixture);

    expect(await fixture.componentInstance.canLeave()).toBe(true);
    fixture.destroy();
    const again = TestBed.createComponent(TodayTraining);
    await settle(again);

    expect(field(setCards(again.nativeElement as HTMLElement)[0], 'Minutes').value).toBe('25');
    expect(TestBed.inject(WorkoutMemory).kept()).toEqual([]);
    expect(api.recordMyTrainingSet).not.toHaveBeenCalled();
  });

  it('shows Plates only on a set of reps whose equipment takes plates (L367)', async () => {
    const cases: readonly [OwnWorkoutExerciseView, boolean][] = [
      [
        ownExerciseView({ exerciseName: 'Dumbbell curl', takesPlates: false, bodyweight: false }),
        false,
      ],
      [ownExerciseView({ exerciseName: 'Pull-up', takesPlates: false, bodyweight: true }), false],
      [plankHold(), false],
      [walk(), false],
      [ownExerciseView({ exerciseName: 'Back squat', takesPlates: true, bodyweight: false }), true],
      // An exercise of one's own logged in reps is equipment Other, which takes plates.
      [
        ownExerciseView({
          exerciseId: 'own-landmine-press',
          exerciseName: 'Landmine press',
          loggedAs: 'Reps',
          takesPlates: true,
          bodyweight: false,
        }),
        true,
      ],
    ];
    for (const [exercise, shown] of cases) {
      const { host } = await render({ today: timedDay(exercise) });
      expect(
        host.querySelector('button.plates-tool') !== null,
        `Plates on ${exercise.exerciseName}`,
      ).toBe(shown);
      if (exercise.exerciseName === 'Pull-up') {
        // A pull-up's box asks for an added weight too, its reps as before.
        const [card] = setCards(host);
        expect(field(card, 'Added weight').getAttribute('placeholder')).toBe('Bodyweight');
        expect(field(card, 'Actual repetitions')).toBeTruthy();
      }
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });
});

/**
 * Sets in chalk, a workout of one's own (the trainee fix plan's CX34b3, TRN-060): Add set and Remove last set with no
 * signal, through the phone's queue, a set added drawn at once under a stand-in id until TB Gym answers with its own.
 */
describe('TodayTraining, Add set and Remove last set with no signal (CX34b3)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  const noSignal = () => throwError(() => new HttpErrorResponse({ status: 0 }));
  /** TB Gym's own answers while `bars.on`, no signal otherwise: the add makes own-set-2, the ✓ on it saves. */
  function gymFloor(bars: { on: boolean }) {
    return {
      addSet: vi.fn<OwnWorkoutApi['addSet']>(() =>
        bars.on
          ? of(gobletWorkout({ version: 6, exercises: [goblet([ownSetView(), secondSet()])] }))
          : noSignal(),
      ),
      removeSet: vi.fn<OwnWorkoutApi['removeSet']>(() =>
        bars.on ? of(gobletWorkout({ version: 7 })) : noSignal(),
      ),
      get: vi.fn<OwnWorkoutApi['get']>(() => (bars.on ? of(runningRead()) : noSignal())),
      recordMyTrainingSet: vi.fn(() =>
        bars.on
          ? of(saved({ setPerformanceId: 'own-set-2', executionVersion: 7, actualRepetitions: 9 }))
          : noSignal(),
      ),
    };
  }

  it('draws two sets added with no signal at once, logs them, takes the last away with nothing sent, and sends the rest once (B15)', async () => {
    const bars = { on: false };
    const { addSet, removeSet, get, recordMyTrainingSet } = gymFloor(bars);
    const { fixture, host } = await render({
      own: { addSet, removeSet, get },
      api: { recordMyTrainingSet },
    });

    press(host, 'Add set');
    await settle(fixture);
    press(host, 'Add set');
    await settle(fixture);
    expect(setCards(host)).toHaveLength(3);
    expect(saidLine(host)).toBe('Set added.');
    expect(errorLine(host)).toBe('');
    const [, second, third] = setCards(host);
    expect(second.dataset['setId']).toMatch(/^waiting-/);
    // It starts at last time's second set, as a set TB Gym added would (TRN-029).
    expect(textOf(query(second, '.set-previous'))).toBe('Last time 24 kg × 8');

    fill(second, 'Actual repetitions', '9');
    await settle(fixture);
    press(second, 'Log set');
    await settle(fixture);
    press(third, 'Log set');
    await settle(fixture);
    // Logged on the phone, each waiting behind its add.
    expect(host.querySelectorAll('[data-set-waiting]')).toHaveLength(2);
    expect(textOf(query(host, '[data-waiting-line]'))).toContain(
      '2 sets are waiting for a signal.',
    );

    press(host, 'Remove last set');
    await settle(fixture);
    expect(textOf(query(dialog()!, 'h2'))).toBe('Remove set 3?');
    press(dialog()!, 'Remove set');
    await settle(fixture);
    expect(setCards(host)).toHaveLength(2);
    expect(saidLine(host)).toBe('Set removed.');

    bars.on = true;
    window.dispatchEvent(new Event('online'));
    await settle(fixture);

    // The first add went once with no signal and once after the read, under one key; the second never went.
    expect(get).toHaveBeenCalledWith('own-1');
    expect(addSet).toHaveBeenCalledTimes(2);
    expect(addSet.mock.calls[0]).toEqual(['own-1', 'own-exercise-1', 5, KEY]);
    expect(addSet.mock.calls[1]).toEqual(['own-1', 'own-exercise-1', 5, addSet.mock.calls[0][3]]);
    expect(removeSet).not.toHaveBeenCalled();
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
    expect(recordMyTrainingSet).toHaveBeenCalledWith(
      'own-1',
      'own-set-2',
      expect.objectContaining({ repetitions: 9, isCompleted: true, version: 6 }),
    );
    expect(setCards(host).map((card) => card.dataset['setId'])).toEqual(['own-set-1', 'own-set-2']);
    expect(host.querySelector('[data-set-waiting]')).toBeNull();
    expect(saidLine(host)).toBe('Set saved.');
    expect(TestBed.inject(SetsWaiting).writes()).toEqual([]);
  });

  it('keeps an exercise added or removed, and a discard, from going while sets wait, in CX34b1’s words (L405)', async () => {
    const bars = { on: false };
    const { addSet, get } = gymFloor(bars);
    const removeExercise = vi.fn<OwnWorkoutApi['removeExercise']>();
    const addExercise = vi.fn<OwnWorkoutApi['addExercise']>();
    const discard = vi.fn<OwnWorkoutApi['discard']>();
    const { fixture, host } = await render({
      own: { addSet, get, removeExercise, addExercise, discard },
    });
    press(host, 'Add set');
    await settle(fixture);

    press(host, 'Remove exercise');
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'Sets are still waiting for a signal. Try again once they’re saved.',
    );
    expect(removeExercise).not.toHaveBeenCalled();

    press(host, 'Add an exercise');
    await settle(fixture);
    pick('Add Plank').click();
    await settle(fixture);
    expect(textOf(query(sheet(), 'p.problem[role="alert"]'))).toBe(
      'Sets are still waiting for a signal. Try again once they’re saved.',
    );
    expect(addExercise).not.toHaveBeenCalled();
    press(sheet(), 'Done');
    await settle(fixture);

    host
      .querySelector<HTMLButtonElement>('.player-top button[aria-label="More for this workout"]')!
      .click();
    await settle(fixture);
    menuChoices(
      host.querySelector<HTMLButtonElement>(
        '.player-top button[aria-label="More for this workout"]',
      )!,
    )[0].click();
    await settle(fixture);
    press(dialog()!, 'Discard workout');
    await settle(fixture);
    expect(errorLine(host)).toBe(
      'Sets are still waiting for a signal. Try again once they’re saved.',
    );
    expect(discard).not.toHaveBeenCalled();
    expect(setCards(host)).toHaveLength(2);
  });

  it('counts a set added with no signal toward the 20 an exercise holds', async () => {
    const bars = { on: false };
    const { addSet, get } = gymFloor(bars);
    const nineteen = Array.from({ length: 19 }, (_, index) =>
      ownSetView({ performanceId: `own-set-${index + 1}`, position: index + 1 }),
    );
    const { fixture, host } = await render({
      today: ownDay(gobletWorkout({ exercises: [goblet(nineteen)] })),
      own: { addSet, get },
    });

    press(host, 'Add set');
    await settle(fixture);
    expect(setCards(host)).toHaveLength(20);
    expect(button(host, 'Add set').disabled).toBe(true);
    expect(host.textContent).toContain('An exercise holds at most 20 sets.');
  });

  it('draws a set added before a reload, its ✓ waiting with its numbers, and TB Gym’s set once it is sent', async () => {
    const queuedAt = '2026-11-13T07:00:00.000Z';
    const base = {
      tenantId: 'house',
      workoutExecutionId: 'own-1',
      sessionId: 'own-1',
      setPerformanceId: 'waiting-key-add',
      version: 5,
      queuedAt,
      sent: false,
    };
    sessionStorage.setItem(
      'tb.me:trainee-1:sets-waiting',
      JSON.stringify({
        v: 1,
        writes: [
          {
            ...base,
            key: 'key-add',
            kind: 'add',
            exercisePerformanceId: 'own-exercise-1',
            setNumber: 2,
            exerciseName: 'Goblet squat',
          },
          {
            ...base,
            key: 'key-tick',
            optionsOpen: false,
            body: {
              repetitions: 9,
              load: 24,
              loadUnit: 'Kilogram',
              rpe: null,
              rir: null,
              isCompleted: true,
              clientNote: null,
            },
          },
        ],
      }),
    );
    const bars = { on: false };
    const { addSet, get, recordMyTrainingSet } = gymFloor(bars);
    const { fixture, host } = await render({
      own: { addSet, get },
      api: { recordMyTrainingSet },
      providers: [
        {
          provide: AuthStore,
          useValue: { user: signal({ id: 'trainee-1' }), ended: () => false },
        },
      ],
    });

    expect(setCards(host)).toHaveLength(2);
    const second = setCards(host)[1];
    expect(second.dataset['setId']).toBe('waiting-key-add');
    expect(second.querySelector('[data-set-waiting]')).not.toBeNull();
    expect(textOf(second)).toContain('9');

    bars.on = true;
    window.dispatchEvent(new Event('online'));
    await settle(fixture);

    expect(addSet).toHaveBeenLastCalledWith('own-1', 'own-exercise-1', 5, 'key-add');
    expect(recordMyTrainingSet).toHaveBeenCalledWith(
      'own-1',
      'own-set-2',
      expect.objectContaining({ repetitions: 9, version: 6, idempotencyKey: 'key-tick' }),
    );
    expect(setCards(host).map((card) => card.dataset['setId'])).toEqual(['own-set-1', 'own-set-2']);
    expect(sessionStorage.getItem('tb.me:trainee-1:sets-waiting')).toBeNull();
  });

  it('takes a set TB Gym refused to add away, with its ✓, and says so once (L406)', async () => {
    const addSet = vi.fn<OwnWorkoutApi['addSet']>(() =>
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'own_workout_limit', message: 'An exercise holds at most 20 sets.' },
          }),
      ),
    );
    const recordMyTrainingSet = vi.fn();
    const { fixture, host, api } = await render({
      own: { addSet },
      api: { recordMyTrainingSet },
    });

    press(host, 'Add set');
    await settle(fixture);

    expect(addSet).toHaveBeenCalledTimes(1);
    expect(recordMyTrainingSet).not.toHaveBeenCalled();
    expect(errorLine(host)).toBe(
      'Set 2 of Goblet squat wasn’t added. The workout changed on another phone or tab.',
    );
    // The day is read again, so the page shows what TB Gym holds.
    expect(api.getMyTrainingToday).toHaveBeenCalledTimes(2);
    expect(setCards(host)).toHaveLength(1);
  });
});
