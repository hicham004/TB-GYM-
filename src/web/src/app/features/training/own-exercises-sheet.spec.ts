import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OwnExerciseView, WorkoutRoutinesView } from '../../core/api/generated';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { query, settle } from '../../../testing/dom';
import {
  keptOwnExercise,
  ownExercisesList,
  routineExerciseView,
  routinesView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import { OwnExerciseApi } from './own-exercise-api';
import { OwnExercisesSheet } from './own-exercises-sheet';
import { mapOwnExercises } from './own-exercises.models';
import { OwnWorkoutApi } from './own-workout-api';
import { PLAYER_WAIT_MS } from './player-limit';

const words = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

const COUCH = keptOwnExercise('Couch stretch', { type: 'Mobility', version: 2 });
const LANDMINE = keptOwnExercise('Landmine press', { version: 4 });
const SLED = keptOwnExercise('Sled push', { type: 'Conditioning', version: 3 });
/** A routine of the trainee's that names the sled push, among TB Gym's goblet squat. */
const ROUTINES_NAMING_SLED = routinesView([
  routineView({
    exercises: [
      routineExerciseView(),
      routineExerciseView({ exerciseId: SLED.exerciseId, exerciseName: 'Sled push', position: 2 }),
    ],
  }),
]);

interface Options {
  readonly kept?: OwnExerciseView[];
  readonly routines?: () => Observable<WorkoutRoutinesView>;
  readonly remove?: OwnExerciseApi['remove'];
}

async function render(options: Options = {}) {
  const calls: string[] = [];
  const tenant = signal<string | null>('house');
  const refresh = vi.fn(() => {
    calls.push('refresh');
    return Promise.resolve();
  });
  const own = {
    list: vi.fn<OwnExerciseApi['list']>(),
    add: vi.fn<OwnExerciseApi['add']>(),
    change: vi.fn<OwnExerciseApi['change']>(),
    remove: vi.fn<OwnExerciseApi['remove']>((id, version) => {
      calls.push(`remove ${id} ${version}`);
      return options.remove ? options.remove(id, version) : of(undefined);
    }),
  };
  const workouts = {
    routines: vi.fn(options.routines ?? (() => of(routinesView([])))),
  };
  TestBed.configureTestingModule({
    imports: [OwnExercisesSheet],
    providers: [
      { provide: OwnExerciseApi, useValue: own },
      { provide: OwnWorkoutApi, useValue: workouts },
      { provide: CsrfService, useValue: { refresh } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  const fixture = TestBed.createComponent(OwnExercisesSheet);
  fixture.componentRef.setInput(
    'list',
    mapOwnExercises(ownExercisesList(options.kept ?? [COUCH, LANDMINE, SLED])),
  );
  const removed = vi.fn();
  const stale = vi.fn();
  const closed = vi.fn();
  const busy = vi.fn();
  fixture.componentInstance.removed.subscribe(removed);
  fixture.componentInstance.stale.subscribe(stale);
  fixture.componentInstance.closed.subscribe(closed);
  fixture.componentInstance.busyChange.subscribe(busy);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, own, workouts, refresh, calls, tenant, removed, stale, closed, busy };
}

/** The row's "Remove", found by the name a screen reader hears ("Remove Sled push"). */
const removeButton = (host: ParentNode, name: string) =>
  query<HTMLButtonElement>(host, `button[aria-label="Remove ${name}"]`);
const rowOf = (host: ParentNode, view: OwnExerciseView) =>
  query<HTMLElement>(host, `[data-own-row="${view.exerciseId}"]`);
const rows = (host: ParentNode) =>
  Array.from(host.querySelectorAll('[data-own-row]')).map((row) =>
    words(row.querySelector('.name')),
  );
const used = (host: ParentNode) => words(query(host, '[data-own-used]'));

async function askToRemove(
  fixture: Awaited<ReturnType<typeof render>>['fixture'],
  name: string,
): Promise<HTMLElement> {
  const host = fixture.nativeElement as HTMLElement;
  removeButton(host, name).click();
  await settle(fixture);
  return query<HTMLElement>(host, '[data-own-question]');
}

const refused = (status: number, code?: string) =>
  new HttpErrorResponse({ status, error: code ? { code } : null });

describe('OwnExercisesSheet, "Your exercises" over the picker (the trainee fix plan’s CX21b3)', () => {
  afterEach(() => {
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('says how many are used and lists each with its type and a "Remove" named with the exercise', async () => {
    const { host, workouts } = await render();

    expect(used(host)).toBe('3 of 7 used');
    expect(rows(host)).toEqual(['Couch stretch', 'Landmine press', 'Sled push']);
    expect(Array.from(host.querySelectorAll('[data-own-row] .detail')).map(words)).toEqual([
      'Mobility and flexibility',
      'Strength',
      'Conditioning',
    ]);
    expect(
      Array.from(host.querySelectorAll('[data-own-row] .name')).map((name) =>
        name.getAttribute('dir'),
      ),
    ).toEqual(['auto', 'auto', 'auto']);
    expect(words(removeButton(host, 'Sled push'))).toBe('Remove');
    // Read once as it opens, for the question's second sentence.
    expect(workouts.routines).toHaveBeenCalledOnce();
    // It removes and nothing else (L275): nothing renames or changes a type here.
    expect(host.querySelector('input, select, app-select')).toBeNull();
    expect(words(query(host, '[data-own-done]'))).toBe('Done');
  });

  it('asks in the row’s place, saying routines start without it only when one names it', async () => {
    const { fixture, host } = await render({ routines: () => of(ROUTINES_NAMING_SLED) });

    const question = await askToRemove(fixture, 'Sled push');

    expect(question.closest('[data-own-row]')).toBe(rowOf(host, SLED));
    expect(rowOf(host, SLED).querySelector('[data-own-remove]')).toBeNull();
    expect(words(query(question, 'h3'))).toBe('Remove Sled push?');
    expect(question.getAttribute('role')).toBe('group');
    expect(question.getAttribute('aria-labelledby')).toBe(query(question, 'h3').id);
    expect(Array.from(question.querySelectorAll('p')).map(words)).toEqual([
      'Workouts you did with it stay in your history.',
      'Routines that have it start without it.',
    ]);
    expect(
      Array.from(question.querySelectorAll('button')).map((button) => [
        words(button),
        button.classList.contains('danger'),
      ]),
    ).toEqual([
      ['Keep it', false],
      ['Remove exercise', true],
    ]);
    expect(document.activeElement).toBe(query(question, '[data-own-keep]'));

    // One question at a time: asking about another puts the first row back.
    const other = await askToRemove(fixture, 'Couch stretch');
    expect(host.querySelectorAll('[data-own-question]')).toHaveLength(1);
    expect(Array.from(other.querySelectorAll('p')).map(words)).toEqual([
      'Workouts you did with it stay in your history.',
    ]);
    expect(removeButton(host, 'Sled push')).toBeTruthy();
  });

  it('keeps the question’s first sentence alone when routines are switched off or could not be read', async () => {
    for (const failure of [refused(404), refused(500)]) {
      const { fixture } = await render({ routines: () => throwError(() => failure) });

      const question = await askToRemove(fixture, 'Sled push');

      expect(Array.from(question.querySelectorAll('p')).map(words)).toEqual([
        'Workouts you did with it stay in your history.',
      ]);
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });

  it('puts the row back with "Keep it", its "Remove" focused, and sends nothing', async () => {
    const { fixture, host, own } = await render();
    const question = await askToRemove(fixture, 'Landmine press');

    query<HTMLButtonElement>(question, '[data-own-keep]').click();
    await settle(fixture);

    expect(host.querySelector('[data-own-question]')).toBeNull();
    expect(document.activeElement).toBe(removeButton(host, 'Landmine press'));
    expect(own.remove).not.toHaveBeenCalled();
  });

  it('refreshes the antiforgery token, then sends the version, once on a double press, every button waiting meanwhile', async () => {
    const answer = new Subject<void>();
    const { fixture, host, own, calls, busy } = await render({ remove: () => answer });
    const question = await askToRemove(fixture, 'Sled push');
    const confirm = query<HTMLButtonElement>(question, '[data-own-remove-confirm]');

    confirm.click();
    confirm.click();
    await settle(fixture);

    expect(calls).toEqual(['refresh', 'remove own-sled-push 3']);
    expect(own.remove).toHaveBeenCalledOnce();
    expect(busy).toHaveBeenLastCalledWith(true);
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    for (const waiting of [
      query(question, '[data-own-keep]'),
      removeButton(host, 'Couch stretch'),
      query(host, '[data-own-done]'),
    ]) {
      expect(waiting.getAttribute('aria-disabled')).toBe('true');
    }
    // A press meanwhile does nothing: no second question, no close.
    removeButton(host, 'Couch stretch').click();
    query<HTMLButtonElement>(host, '[data-own-done]').click();
    await settle(fixture);
    expect(host.querySelectorAll('[data-own-question]')).toHaveLength(1);

    answer.next();
    answer.complete();
    await settle(fixture);
    expect(busy).toHaveBeenLastCalledWith(false);
  });

  it('drops the row once removed, counts one less, says so, tells its host, and focuses the next row’s "Remove"', async () => {
    const { fixture, host, removed } = await render();
    const question = await askToRemove(fixture, 'Couch stretch');

    query<HTMLButtonElement>(question, '[data-own-remove-confirm]').click();
    await settle(fixture);

    expect(rows(host)).toEqual(['Landmine press', 'Sled push']);
    expect(used(host)).toBe('2 of 7 used');
    expect(words(query(host, '[data-own-said]'))).toBe('Exercise removed.');
    expect(query(host, '[data-own-said]').getAttribute('role')).toBe('status');
    expect(removed).toHaveBeenCalledExactlyOnceWith('own-couch-stretch');
    expect(document.activeElement).toBe(removeButton(host, 'Landmine press'));

    // The last row in order removed: the row before it takes focus.
    await askToRemove(fixture, 'Sled push');
    query<HTMLButtonElement>(host, '[data-own-remove-confirm]').click();
    await settle(fixture);
    expect(rows(host)).toEqual(['Landmine press']);
    expect(document.activeElement).toBe(removeButton(host, 'Landmine press'));
  });

  it('leaves "0 of 7 used" and "Done" alone, focused, once the last is removed', async () => {
    const { fixture, host, closed } = await render({ kept: [SLED] });
    const question = await askToRemove(fixture, 'Sled push');

    query<HTMLButtonElement>(question, '[data-own-remove-confirm]').click();
    await settle(fixture);

    expect(used(host)).toBe('0 of 7 used');
    expect(host.querySelector('[data-own-row], ul')).toBeNull();
    const done = query<HTMLButtonElement>(host, '[data-own-done]');
    expect(document.activeElement).toBe(done);

    done.click();
    expect(closed).toHaveBeenCalledOnce();
  });

  it('says each refusal under its row, which stays, and asks for the list again when it moved on', async () => {
    const cases: [HttpErrorResponse, string, boolean][] = [
      [
        refused(409, 'concurrency_conflict'),
        'This exercise changed on another phone or tab. It’s up to date now, so try again.',
        true,
      ],
      [
        refused(404),
        'This exercise isn’t among yours anymore. It was removed on another phone or tab, or TB Gym switched exercises of your own off.',
        true,
      ],
      [
        refused(403),
        'Training isn’t open for you right now, so your exercises can’t change.',
        true,
      ],
      [refused(500), 'The exercise couldn’t be removed. Try again.', false],
    ];
    for (const [error, message, moved] of cases) {
      const { fixture, host, removed, stale } = await render({
        remove: () => throwError(() => error),
      });
      const question = await askToRemove(fixture, 'Landmine press');

      query<HTMLButtonElement>(question, '[data-own-remove-confirm]').click();
      await settle(fixture);

      const problem = query(rowOf(host, LANDMINE), '[data-own-problem]');
      expect(words(problem)).toBe(message);
      expect(problem.getAttribute('role')).toBe('alert');
      expect(rows(host)).toEqual(['Couch stretch', 'Landmine press', 'Sled push']);
      expect(used(host)).toBe('3 of 7 used');
      expect(removed).not.toHaveBeenCalled();
      expect(stale).toHaveBeenCalledTimes(moved ? 1 : 0);
      expect(document.activeElement).toBe(removeButton(host, 'Landmine press'));
      document.body.replaceChildren();
      TestBed.resetTestingModule();
    }
  });

  it('says a removal TB Gym did not answer within the player’s limit may not have gone through, and reads the list again', async () => {
    const { fixture, host, removed, stale, busy } = await render({
      remove: () => new Subject<void>(),
    });
    const question = await askToRemove(fixture, 'Landmine press');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      query<HTMLButtonElement>(question, '[data-own-remove-confirm]').click();
      await vi.advanceTimersByTimeAsync(PLAYER_WAIT_MS);
    } finally {
      vi.useRealTimers();
    }
    await settle(fixture);

    expect(words(query(rowOf(host, LANDMINE), '[data-own-problem]'))).toBe(
      'TB Gym didn’t answer in time, so this may not have gone through. Check your connection and try again.',
    );
    expect(removed).not.toHaveBeenCalled();
    expect(stale).toHaveBeenCalledOnce();
    expect(busy).toHaveBeenLastCalledWith(false);
  });

  it('shows the list its host reads again, and a refusal whose row went over the list', async () => {
    const { fixture, host } = await render({ remove: () => throwError(() => refused(404)) });
    const question = await askToRemove(fixture, 'Landmine press');
    query<HTMLButtonElement>(question, '[data-own-remove-confirm]').click();
    await settle(fixture);

    // Removed on another phone: the host's read no longer holds it.
    fixture.componentRef.setInput('list', mapOwnExercises(ownExercisesList([COUCH, SLED])));
    await settle(fixture);

    expect(rows(host)).toEqual(['Couch stretch', 'Sled push']);
    expect(used(host)).toBe('2 of 7 used');
    expect(words(query(host, ':scope > [data-own-problem]'))).toBe(
      'This exercise isn’t among yours anymore. It was removed on another phone or tab, or TB Gym switched exercises of your own off.',
    );
  });

  it('drops an answer that comes for another workspace, and frees its buttons', async () => {
    const answer = new Subject<void>();
    const { fixture, host, tenant, removed, busy } = await render({ remove: () => answer });
    const question = await askToRemove(fixture, 'Sled push');
    query<HTMLButtonElement>(question, '[data-own-remove-confirm]').click();
    await settle(fixture);

    tenant.set('another');
    await settle(fixture);
    answer.next();
    answer.complete();
    await settle(fixture);

    // Nothing changes but the buttons, which no longer wait.
    expect(removed).not.toHaveBeenCalled();
    expect(host.querySelectorAll('[data-own-row]')).toHaveLength(3);
    expect(used(host)).toBe('3 of 7 used');
    expect(host.querySelector('[data-own-said] span')).toBeNull();
    expect(busy).toHaveBeenLastCalledWith(false);
    expect(query(host, '[data-own-remove-confirm]').getAttribute('aria-disabled')).toBeNull();
  });
});
