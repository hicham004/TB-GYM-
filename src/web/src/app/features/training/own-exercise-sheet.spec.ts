import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXERCISE_LOGGINGS, exerciseLoggingLabel } from '../../core/i18n/display-labels';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  chooseOption,
  fill,
  formSummary,
  press,
  query,
  selectField,
  selectOptionsOf,
  selectShows,
  settle,
} from '../../../testing/dom';
import { keptOwnExercise, ownExercisesList } from '../../../testing/own-workout-fixtures';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnExerciseSheet } from './own-exercise-sheet';
import { mapOwnExercise, mapOwnExercises, type OwnExerciseCard } from './own-exercises.models';

/**
 * The sheet that adds or edits an exercise of one's own, on its own (the trainee fix plan's CX36b2, L369, L370):
 * "How you log it" under Type, sent with the name and the type, and locked with the type once a set is logged.
 * The library page and the picker that open it are covered in `exercise-pool.spec.ts` and `pool-picker.spec.ts`.
 */
const textOf = (element: Element | null) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function render(exercise: OwnExerciseCard | null = null) {
  const own = {
    add: vi.fn<OwnExerciseApi['add']>((name, type, logging) =>
      of(keptOwnExercise(name, { type, logging })),
    ),
    change: vi.fn<OwnExerciseApi['change']>(),
  };
  const csrf = { refresh: vi.fn(() => Promise.resolve()) };
  TestBed.configureTestingModule({
    providers: [
      { provide: OwnExerciseApi, useValue: own },
      { provide: CsrfService, useValue: csrf },
      { provide: TenantStore, useValue: { selectedTenantId: signal('house') } },
    ],
  });
  const fixture = TestBed.createComponent(OwnExerciseSheet);
  fixture.componentRef.setInput('list', mapOwnExercises(ownExercisesList()));
  fixture.componentRef.setInput('exercise', exercise);
  const closed: (OwnExerciseCard | null)[] = [];
  const stale: unknown[] = [];
  const dirty: boolean[] = [];
  fixture.componentInstance.closed.subscribe((value) => closed.push(value));
  fixture.componentInstance.stale.subscribe(() => stale.push(true));
  fixture.componentInstance.dirtyChange.subscribe((value) => dirty.push(value));
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, own, csrf, closed, stale, dirty };
}

describe('OwnExerciseSheet, how an exercise of one’s own is logged (the trainee fix plan’s CX36b2)', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('asks “How you log it” under Type, reps and weight first, in the one function’s words', async () => {
    const { fixture, host } = await render();

    // Under Type: the select comes after it in the sheet.
    expect(
      selectField(host, 'Type').compareDocumentPosition(selectField(host, 'How you log it')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(selectShows(host, 'How you log it')).toBe('Reps and weight');
    expect(await selectOptionsOf(fixture, host, 'How you log it')).toEqual([
      'Reps and weight',
      'Seconds (a hold)',
      'Minutes (cardio)',
    ]);
    expect(EXERCISE_LOGGINGS.map(exerciseLoggingLabel)).toEqual([
      'Reps and weight',
      'Seconds (a hold)',
      'Minutes (cardio)',
    ]);
  });

  it('sends the way chosen with the name and the type, after the antiforgery read, and hands back the exercise', async () => {
    const { fixture, host, own, csrf, closed, dirty } = await render();

    fill(host, 'Name', 'Treadmill walk');
    await chooseOption(fixture, host, 'Type', 'Conditioning');
    await chooseOption(fixture, host, 'How you log it', 'Minutes (cardio)');
    await settle(fixture);
    expect(dirty.at(-1)).toBe(true);
    press(host, 'Add exercise');
    await settle(fixture);

    expect(csrf.refresh).toHaveBeenCalled();
    expect(own.add).toHaveBeenCalledExactlyOnceWith('Treadmill walk', 'Conditioning', 'Minutes');
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({
      name: 'Treadmill walk',
      logging: 'Minutes',
      loggingLabel: 'Minutes (cardio)',
    });
  });

  it('sends reps and weight for a new exercise left as it starts, and counts a way changed alone as something to lose', async () => {
    const { fixture, host, own, dirty } = await render();

    await chooseOption(fixture, host, 'How you log it', 'Seconds (a hold)');
    await settle(fixture);
    expect(dirty.at(-1)).toBe(true);
    await chooseOption(fixture, host, 'How you log it', 'Reps and weight');
    await settle(fixture);
    expect(dirty.at(-1)).toBe(false);

    fill(host, 'Name', 'Zercher squat');
    press(host, 'Add exercise');
    await settle(fixture);
    expect(own.add).toHaveBeenCalledExactlyOnceWith('Zercher squat', 'Strength', 'Reps');
  });

  it('starts an edit from the exercise’s own way and sends the way only when it changed', async () => {
    const plank = mapOwnExercise(
      keptOwnExercise('Side plank', { type: 'Mobility', logging: 'Seconds', version: 2 }),
    );
    const { fixture, host, own } = await render(plank);
    own.change.mockReturnValue(
      of(keptOwnExercise('Side plank', { type: 'Mobility', logging: 'Reps', version: 3 })),
    );

    expect(selectShows(host, 'How you log it')).toBe('Seconds (a hold)');
    await chooseOption(fixture, host, 'How you log it', 'Reps and weight');
    press(host, 'Save changes');
    await settle(fixture);

    expect(own.change).toHaveBeenCalledExactlyOnceWith('own-side-plank', {
      name: 'Side plank',
      version: 2,
      logging: 'Reps',
    });
  });

  it('keeps the way out of a rename that leaves it as it is', async () => {
    const plank = mapOwnExercise(keptOwnExercise('Side plank', { logging: 'Seconds' }));
    const { fixture, host, own } = await render(plank);
    own.change.mockReturnValue(of(keptOwnExercise('Side plank hold', { logging: 'Seconds' })));

    fill(host, 'Name', 'Side plank hold');
    press(host, 'Save changes');
    await settle(fixture);

    expect(own.change).toHaveBeenCalledExactlyOnceWith('own-side-plank', {
      name: 'Side plank hold',
      version: 1,
    });
  });

  it('says “That is how it is already.” when only the way was put back, and sends nothing', async () => {
    const walk = mapOwnExercise(keptOwnExercise('Treadmill walk', { logging: 'Minutes' }));
    const { fixture, host, own } = await render(walk);

    await chooseOption(fixture, host, 'How you log it', 'Seconds (a hold)');
    await chooseOption(fixture, host, 'How you log it', 'Minutes (cardio)');
    press(host, 'Save changes');
    await settle(fixture);

    expect(textOf(formSummary(host))).toBe('That is how it is already. Change it, or cancel.');
    expect(own.change).not.toHaveBeenCalled();
  });

  it('says the type and how it’s logged of one with a set logged, one line under both, and sends neither', async () => {
    const walk = mapOwnExercise(
      keptOwnExercise('Treadmill walk', {
        type: 'Conditioning',
        logging: 'Minutes',
        isLogged: true,
        version: 4,
      }),
    );
    const { fixture, host, own } = await render(walk);
    own.change.mockReturnValue(of(keptOwnExercise('Incline walk', { isLogged: true })));

    expect(host.querySelector('app-select')).toBeNull();
    expect(Array.from(query(host, '[data-type-locked]').querySelectorAll('p')).map(textOf)).toEqual(
      [
        'Type',
        'Conditioning',
        'How you log it',
        'Minutes (cardio)',
        'Sets are logged on it, so its type and how it’s logged stay as they are.',
      ],
    );

    fill(host, 'Name', 'Incline walk');
    press(host, 'Save changes');
    await settle(fixture);
    expect(own.change).toHaveBeenCalledExactlyOnceWith('own-treadmill-walk', {
      name: 'Incline walk',
      version: 4,
    });
  });

  it('says a way refused once another phone logged a set in the one line, and asks its host to read the exercise again', async () => {
    const walk = mapOwnExercise(keptOwnExercise('Treadmill walk', { logging: 'Reps' }));
    const { fixture, host, own, stale, closed } = await render(walk);
    own.change.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({ status: 409, error: { code: 'own_exercise_logging_locked' } }),
      ),
    );

    await chooseOption(fixture, host, 'How you log it', 'Minutes (cardio)');
    press(host, 'Save changes');
    await settle(fixture);

    const summary = formSummary(host);
    expect(textOf(summary)).toBe(
      'Sets are logged on it, so its type and how it’s logged stay as they are.',
    );
    expect(document.activeElement).toBe(summary);
    expect(stale).toHaveLength(1);
    expect(closed).toEqual([]);

    // The host's fresh read has the set: the sheet says the lock instead of offering the way.
    fixture.componentRef.setInput(
      'exercise',
      mapOwnExercise(keptOwnExercise('Treadmill walk', { isLogged: true, version: 2 })),
    );
    await settle(fixture);
    expect(host.querySelector('app-select')).toBeNull();
    expect(textOf(query(host, '[data-logging-locked]'))).toBe('Reps and weight');
  });
});
