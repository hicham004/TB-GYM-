import { HttpErrorResponse } from '@angular/common/http';
import { EMPTY, EmptyError, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClientSetView, WorkoutNoteView } from '../../core/api/generated';
import { failureKind } from '../../core/api/api-error';
import {
  ownExerciseView,
  ownSetView,
  ownWorkoutNote,
  ownWorkoutView,
} from '../../../testing/own-workout-fixtures';
import { ownWorkoutAsPlayed } from './own-workout.models';
import {
  holdsSet,
  isPlayerTimeout,
  loggedAsTicked,
  newestOwnNote,
  PLAYER_WAIT_MS,
  PlayerDeadline,
  PlayerTimeout,
  rowsOf,
  setsOf,
  withinLimit,
} from './player-limit';
import type { WorkoutSetDraftSnapshot } from './workout-set-drafts';

function loggedSet(overrides: Partial<ClientSetView> = {}): ClientSetView {
  return {
    prescriptionId: 'prescription-1',
    performanceId: 'set-1',
    position: 1,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 5,
    prescribedRepetitionsMaximum: 5,
    prescribedLoad: 100,
    prescribedLoadUnit: 'Kilogram',
    loadStrategy: 'Direct',
    loadStep: null,
    prescribedTargetRpe: 8,
    prescribedTargetRir: null,
    restSeconds: 60,
    tempo: null,
    coachNotes: null,
    actualRepetitions: 5,
    actualLoad: '100.0',
    actualLoadUnit: 'Kilogram',
    actualRpe: 8,
    actualRir: 2,
    isCompleted: true,
    clientNote: null,
    ...overrides,
  };
}

function ticked(overrides: Partial<WorkoutSetDraftSnapshot> = {}): WorkoutSetDraftSnapshot {
  return {
    revision: 3,
    actualRepetitions: '5',
    actualLoad: 100,
    actualLoadUnit: 'Kilogram',
    actualDurationSeconds: null,
    actualRpe: 8,
    actualRir: null,
    isCompleted: true,
    clientNote: '',
    ...overrides,
  };
}

describe('the player’s limit (trainee fix plan CX05a, TRN-017)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits eight seconds, then drops the request and fails with a time-out of its own', async () => {
    vi.useFakeTimers();
    const request = new Subject<string>();
    let failure: unknown = null;
    const answer = withinLimit(request).catch((error: unknown) => (failure = error));
    expect(request.observed).toBe(true);

    await vi.advanceTimersByTimeAsync(PLAYER_WAIT_MS - 1);
    expect(failure).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await answer;

    expect(failure).toBeInstanceOf(PlayerTimeout);
    expect(isPlayerTimeout(failure)).toBe(true);
    // Unsubscribed: the browser aborts the request, and an answer that comes later is never read.
    expect(request.observed).toBe(false);
  });

  it('gives a request its answer when it comes in time', async () => {
    vi.useFakeTimers();
    const request = new Subject<string>();
    const answer = withinLimit(request);
    await vi.advanceTimersByTimeAsync(PLAYER_WAIT_MS - 1);
    request.next('logged');
    await expect(answer).resolves.toBe('logged');
  });

  it('counts one limit over a ✓’s token and its set, from when it was made', async () => {
    vi.useFakeTimers();
    const limit = new PlayerDeadline();
    let token: () => void = () => undefined;
    const tokenRead = limit.settle(new Promise<void>((resolve) => (token = resolve)));
    await vi.advanceTimersByTimeAsync(6_000);
    token();
    await tokenRead;

    const set = new Subject<string>();
    let failure: unknown = null;
    const saved = limit.answer(set).catch((error: unknown) => (failure = error));
    await vi.advanceTimersByTimeAsync(1_999);
    expect(failure).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await saved;
    expect(failure).toBeInstanceOf(PlayerTimeout);
  });

  it('gives up on a token read that never answers, and passes on its own refusal', async () => {
    vi.useFakeTimers();
    let failure: unknown = null;
    const hung = new PlayerDeadline()
      .settle(new Promise<void>(() => undefined))
      .catch((error: unknown) => (failure = error));
    await vi.advanceTimersByTimeAsync(PLAYER_WAIT_MS);
    await hung;
    expect(failure).toBeInstanceOf(PlayerTimeout);

    const refusal = new HttpErrorResponse({ status: 403 });
    await expect(new PlayerDeadline().settle(Promise.reject(refusal))).rejects.toBe(refusal);
    await expect(new PlayerDeadline().answer(of(7))).resolves.toBe(7);
  });

  it('passes a refusal on, says when nothing came, and leaves no timer behind', async () => {
    vi.useFakeTimers();
    const refusal = new HttpErrorResponse({ status: 409 });
    await expect(withinLimit(throwError(() => refusal))).rejects.toBe(refusal);
    await expect(withinLimit(EMPTY)).rejects.toBeInstanceOf(EmptyError);
    await expect(withinLimit(of(1, 2))).resolves.toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('tells a time-out from a refused connection before failureKind reads the error', () => {
    const refused = new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') });
    expect(isPlayerTimeout(refused)).toBe(false);
    expect(failureKind(refused)).toBe('connection');
    // Angular's own `timeout` option, were one set: status 0 carrying a DOMException named TimeoutError.
    const angular = new HttpErrorResponse({
      status: 0,
      error: new DOMException('signal timed out', 'TimeoutError'),
    });
    expect(isPlayerTimeout(angular)).toBe(true);
    expect(isPlayerTimeout(new HttpErrorResponse({ status: 504 }))).toBe(false);
    expect(isPlayerTimeout(new Error('Timeout has occurred'))).toBe(false);
  });
});

describe('what a read shows of a write whose wait ran out (CX05a)', () => {
  it('finds a ✓ landed when TB Gym holds the set as it would be sent', () => {
    expect(loggedAsTicked(ticked(), loggedSet(), 'Kilogram')).toBe(true);
    // Reps left sent alone is compared alone; RPE wins when both are there (STR-003).
    expect(
      loggedAsTicked(
        ticked({ actualRpe: null, actualRir: 2 }),
        loggedSet({ actualRpe: 8, actualRir: 2 }),
        'Kilogram',
      ),
    ).toBe(true);
    expect(
      loggedAsTicked(
        ticked({ actualRpe: null, actualLoad: null, clientNote: ' felt easy ' }),
        loggedSet({ actualRpe: null, actualRir: null, actualLoad: null, clientNote: 'felt easy' }),
        'Kilogram',
      ),
    ).toBe(true);
  });

  it('finds it not landed when the set is not logged, or logged with other numbers', () => {
    expect(loggedAsTicked(ticked(), loggedSet({ isCompleted: false }), 'Kilogram')).toBe(false);
    expect(loggedAsTicked(ticked({ actualRepetitions: 6 }), loggedSet(), 'Kilogram')).toBe(false);
    expect(loggedAsTicked(ticked({ actualLoad: 102.5 }), loggedSet(), 'Kilogram')).toBe(false);
    expect(loggedAsTicked(ticked({ actualLoadUnit: 'Pound' }), loggedSet(), 'Kilogram')).toBe(
      false,
    );
    expect(loggedAsTicked(ticked({ actualRpe: 9 }), loggedSet(), 'Kilogram')).toBe(false);
    expect(loggedAsTicked(ticked({ clientNote: 'sore' }), loggedSet(), 'Kilogram')).toBe(false);
  });

  it('compares a hold’s and a walk’s time by the exercise’s way (CX36b1)', () => {
    const hold = ticked({ actualRepetitions: null, actualDurationSeconds: 45 });
    const heldSet = loggedSet({ actualRepetitions: null, actualDurationSeconds: 45 });
    expect(loggedAsTicked(hold, heldSet, 'Kilogram', 'Seconds')).toBe(true);
    expect(
      loggedAsTicked(
        hold,
        loggedSet({ actualRepetitions: null, actualDurationSeconds: 50 }),
        'Kilogram',
        'Seconds',
      ),
    ).toBe(false);
    // Cardio is its minutes alone: whatever else a draft holds is not sent, so not compared.
    const walk = ticked({ actualDurationSeconds: 1500 });
    const walked = loggedSet({
      actualRepetitions: null,
      actualLoad: null,
      actualLoadUnit: null,
      actualRpe: null,
      actualRir: null,
      actualDurationSeconds: 1500,
    });
    expect(loggedAsTicked(walk, walked, null, 'Minutes')).toBe(true);
    // A set of reps sends no time, so one TB Gym holds is not this tick.
    expect(loggedAsTicked(ticked(), loggedSet({ actualDurationSeconds: 45 }), 'Kilogram')).toBe(
      false,
    );
  });

  it('reads the newest note the person left on the whole workout', () => {
    const at = (note: WorkoutNoteView, createdAtUtc: string, authorRole = note.authorRole) => ({
      ...note,
      createdAtUtc,
      authorRole,
    });
    const workout = ownWorkoutAsPlayed(
      ownWorkoutView({
        notes: [
          at(ownWorkoutNote('Older words'), '2026-11-13T07:10:00Z'),
          at(ownWorkoutNote('  Felt strong  '), '2026-11-13T07:30:00Z'),
          at(ownWorkoutNote('On the squat', 'own-exercise-1'), '2026-11-13T07:40:00Z'),
          at(ownWorkoutNote('From the coach'), '2026-11-13T07:50:00Z', 'Coach'),
        ],
      }),
    );
    expect(newestOwnNote(workout)).toBe('Felt strong');
    expect(newestOwnNote(ownWorkoutAsPlayed(ownWorkoutView()))).toBeNull();
  });

  it('counts an exercise’s rows and a row’s sets, and finds a set by its id', () => {
    const workout = ownWorkoutAsPlayed(
      ownWorkoutView({
        exercises: [
          ownExerciseView({
            sets: [ownSetView(), ownSetView({ performanceId: 'own-set-2', position: 2 })],
          }),
          ownExerciseView({ performanceId: 'own-exercise-2', sets: [] }),
        ],
      }),
    );
    const goblet = workout.exercises[0].actualExerciseId;
    expect(rowsOf(workout, goblet)).toBe(2);
    expect(rowsOf(workout, 'unknown')).toBe(0);
    expect(setsOf(workout, 'own-exercise-1')).toBe(2);
    expect(setsOf(workout, 'own-exercise-2')).toBe(0);
    expect(setsOf(workout, 'gone')).toBeNull();
    expect(holdsSet(workout, 'own-set-2')).toBe(true);
    expect(holdsSet(workout, 'gone')).toBe(false);
  });
});
