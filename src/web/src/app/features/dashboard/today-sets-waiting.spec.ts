import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../../../testing/dom';
import { ApiClient } from '../../core/api/api-client';
import type { ClientWorkoutDetailResult, WorkoutSetSaveView } from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { OwnWorkoutApi } from '../training/own-workout-api';
import { SetsWaiting, type NewWaitingWrite } from '../training/sets-waiting';
import { TodaySetsWaiting } from './today-sets-waiting';

function write(overrides: Partial<NewWaitingWrite> = {}): NewWaitingWrite {
  return {
    tenantId: 'tenant-1',
    workoutExecutionId: 'execution-1',
    sessionId: 'session-1',
    setPerformanceId: 'set-1',
    body: {
      repetitions: 8,
      load: 60,
      loadUnit: 'Kilogram',
      rpe: 8,
      rir: null,
      isCompleted: true,
      clientNote: null,
    },
    version: 3,
    optionsOpen: false,
    ...overrides,
  };
}

function answer(setPerformanceId: string, version: number): WorkoutSetSaveView {
  return {
    workoutExecutionId: 'execution-1',
    executionVersion: version,
    setPerformanceId,
    actualRepetitions: 8,
    actualLoad: 60,
    actualLoadUnit: 'Kilogram',
    actualRpe: 8,
    actualRir: null,
    isCompleted: true,
    clientNote: null,
  };
}

/** The workout's read by its address, running and holding the sets the tests send. */
function readAt(version: number): ClientWorkoutDetailResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: {
      workoutExecutionId: 'execution-1',
      sessionId: 'session-1',
      status: 'InProgress',
      executionVersion: version,
      exercises: [{ sets: ['set-1', 'set-2'].map((performanceId) => ({ performanceId })) }],
    },
    own: null,
  } as unknown as ClientWorkoutDetailResult;
}

const offline = () =>
  throwError(() => new HttpErrorResponse({ status: 0, error: new TypeError('Failed to fetch') }));

/** The queue for real over a set route a test drives: no signal until `online` says so. */
async function render(record?: () => Observable<WorkoutSetSaveView>) {
  let online = false;
  let version = 3;
  const recordMyTrainingSet = vi.fn(
    record ??
      ((_workout: string, setId: string) => (online ? of(answer(setId, ++version)) : offline())),
  );
  const selectedTenantId = signal<string | null>('tenant-1');
  TestBed.configureTestingModule({
    imports: [TodaySetsWaiting],
    providers: [
      { provide: ApiClient, useValue: { recordMyTrainingSet } },
      // A write sent with no answer is sent again after a read of its workout (CX34b1).
      {
        provide: OwnWorkoutApi,
        useValue: { get: vi.fn(() => (online ? of(readAt(version)) : offline())) },
      },
      { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
      { provide: AuthStore, useValue: { user: signal({ id: 'user-jana' }) } },
      { provide: TenantStore, useValue: { selectedTenantId } },
    ],
  });
  const sets = TestBed.inject(SetsWaiting);
  const fixture = TestBed.createComponent(TodaySetsWaiting);
  await settle(fixture);
  const host = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    sets,
    recordMyTrainingSet,
    selectedTenantId,
    goOnline: () => (online = true),
    /** The quiet line above the card, if drawn. */
    line: () =>
      host.querySelector('[data-sets-waiting]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
    /** What the status line holds now. */
    heard: () =>
      [...host.querySelectorAll('[role="status"] span')].map((span) => span.textContent?.trim()),
  };
}

/** Lets the sender's queued promises settle and the part draw what changed. */
async function sent(fixture: Awaited<ReturnType<typeof render>>['fixture']): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await settle(fixture);
}

describe('TodaySetsWaiting (trainee fix plan CX34b2 item 4)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('draws nothing while nothing waits, with its status line already in the page', async () => {
    const { line, heard, fixture } = await render();
    expect(line()).toBeNull();
    expect(heard()).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="status"]')).not.toBeNull();
  });

  it('says one set in the singular, then three, heard once, never at every change', async () => {
    const { sets, fixture, line, heard } = await render();
    sets.enqueue(write());
    await sent(fixture);
    expect(line()).toBe('1 set is waiting for a signal. It’s sent by itself.');
    expect(heard()).toEqual(['1 set is waiting for a signal. It’s sent by itself.']);

    sets.enqueue(write({ setPerformanceId: 'set-2' }));
    sets.enqueue(write({ setPerformanceId: 'set-3' }));
    // A set with two writes counts once.
    sets.enqueue(write({ setPerformanceId: 'set-3' }));
    await sent(fixture);
    expect(line()).toBe('3 sets are waiting for a signal. They’re sent by themselves.');
    expect(heard()).toEqual(['1 set is waiting for a signal. It’s sent by itself.']);
  });

  it('names only the chosen space’s: a coach’s client’s are their coach’s space’s', async () => {
    const { sets, fixture, line, selectedTenantId } = await render();
    sets.enqueue(write({ tenantId: 'tenant-2' }));
    await sent(fixture);
    expect(line()).toBeNull();

    selectedTenantId.set('tenant-2');
    await sent(fixture);
    expect(line()).toBe('1 set is waiting for a signal. It’s sent by itself.');
  });

  it('goes once they are saved, and “2 sets saved.” is heard once', async () => {
    const { sets, fixture, line, heard, goOnline, recordMyTrainingSet } = await render();
    sets.enqueue(write());
    sets.enqueue(write({ setPerformanceId: 'set-2' }));
    await sent(fixture);
    expect(line()).toBe('2 sets are waiting for a signal. They’re sent by themselves.');

    goOnline();
    await sets.run();
    await sent(fixture);
    expect(recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'set-2',
      expect.objectContaining({ idempotencyKey: expect.any(String) }),
    );
    expect(line()).toBeNull();
    expect(heard().at(-1)).toBe('2 sets saved.');
  });

  it('says a refusal for good on its line, once', async () => {
    const { sets, fixture, line, heard } = await render(() =>
      throwError(
        () => new HttpErrorResponse({ status: 409, error: { code: 'workout_immutable' } }),
      ),
    );
    sets.enqueue(write());
    await sent(fixture);
    const words =
      'This workout was finished on another phone or tab, so 1 set waiting here wasn’t saved.';
    expect(line()).toBe(words);
    expect(heard().at(-1)).toBe(words);
    // Taken once: Today drawn again does not say it again.
    expect(sets.takeDrops('tenant-1')).toEqual([]);
  });

  it('says a refusal that came before Today was drawn, once it is', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ApiClient,
          useValue: {
            recordMyTrainingSet: () =>
              throwError(() => new HttpErrorResponse({ status: 404, error: null })),
          },
        },
        { provide: OwnWorkoutApi, useValue: { get: vi.fn() } },
        { provide: CsrfService, useValue: { refresh: vi.fn(() => Promise.resolve()) } },
        { provide: AuthStore, useValue: { user: signal({ id: 'user-jana' }) } },
        { provide: TenantStore, useValue: { selectedTenantId: signal('tenant-1') } },
      ],
    });
    const sets = TestBed.inject(SetsWaiting);
    await sets.enqueue(write())!.outcome;

    const fixture = TestBed.createComponent(TodaySetsWaiting);
    await settle(fixture);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-sets-waiting]')?.textContent?.trim()).toBe(
      'This workout was removed, so 1 set waiting here wasn’t saved.',
    );
    expect(host.querySelector('[role="status"]')?.textContent?.trim()).toBe(
      'This workout was removed, so 1 set waiting here wasn’t saved.',
    );
  });
});
