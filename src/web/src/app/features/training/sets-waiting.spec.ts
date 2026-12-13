import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client';
import type {
  ClientWorkoutDetailResult,
  OwnWorkoutView,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import { AuthStore } from '../../core/auth/auth.store';
import { KEPT_SETS } from '../../core/auth/kept-on-this-phone';
import { SetsLostAtEnd } from '../../core/auth/session-expiry';
import { UnsavedWork } from '../../core/forms/unsaved-work';
import { CsrfService } from '../../core/security/csrf.service';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { press } from '../../../testing/dom';
import { OwnWorkoutApi } from './own-workout-api';
import { PLAYER_WAIT_MS } from './player-limit';
import {
  MOST_WAITING,
  RUN_EVERY_MS,
  SEND_WAIT_MS,
  SetsWaiting,
  isStandInId,
  type NewWaitingAdd,
  type NewWaitingWrite,
  type WaitingEvent,
  type WaitingWrite,
} from './sets-waiting';
import { dropWords } from './waiting-sets.words';

const RANA = 'user-rana';
const STORED = `tb.me:${RANA}:sets-waiting`;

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

function answer(overrides: Partial<WorkoutSetSaveView> = {}): WorkoutSetSaveView {
  return {
    workoutExecutionId: 'execution-1',
    executionVersion: 4,
    setPerformanceId: 'set-1',
    actualRepetitions: 8,
    actualLoad: 60,
    actualLoadUnit: 'Kilogram',
    actualRpe: 8,
    actualRir: null,
    isCompleted: true,
    clientNote: null,
    ...overrides,
  };
}

/** The workout's read by its address: running at the version given, holding the sets named. */
function readAt(version: number, sets = ['set-1', 'set-2'], status = 'InProgress') {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: {
      workoutExecutionId: 'execution-1',
      sessionId: 'session-1',
      status,
      executionVersion: version,
      exercises: [{ sets: sets.map((performanceId) => ({ performanceId })) }],
    },
    own: null,
  } as unknown as ClientWorkoutDetailResult;
}

/** A workout of one’s own as TB Gym answers an add or a removal: its one exercise holding the sets named (CX34b3). */
function ownView(version: number, sets: string[], added: string | null = null): OwnWorkoutView {
  return {
    workoutExecutionId: 'execution-1',
    version,
    addedSetPerformanceId: added,
    exercises: [
      {
        performanceId: 'exercise-1',
        sets: sets.map((performanceId, index) => ({ performanceId, position: index + 1 })),
      },
    ],
  } as unknown as OwnWorkoutView;
}

/** The same workout’s read by its address, running unless told otherwise (CX34b3). */
function ownReadAt(version: number, sets = ['set-1'], exercise = 'exercise-1') {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    program: null,
    own: {
      workoutExecutionId: 'execution-1',
      status: 'InProgress',
      version,
      exercises: [
        { performanceId: exercise, sets: sets.map((performanceId) => ({ performanceId })) },
      ],
    },
  } as unknown as ClientWorkoutDetailResult;
}

/** Add set as the player asks it of the queue: set 2 of Goblet squat. */
function addOf(overrides: Partial<NewWaitingAdd> = {}): NewWaitingAdd {
  return {
    tenantId: 'tenant-1',
    workoutExecutionId: 'execution-1',
    sessionId: 'session-1',
    exercisePerformanceId: 'exercise-1',
    version: 3,
    setNumber: 2,
    exerciseName: 'Goblet squat',
    ...overrides,
  };
}

const refusal = (status: number, code?: string, headers?: HttpHeaders) =>
  throwError(
    () =>
      new HttpErrorResponse({
        status,
        headers,
        error: code ? { code, message: 'Server wording' } : null,
      }),
  );

interface Setup {
  record?: (...args: unknown[]) => Observable<WorkoutSetSaveView>;
  get?: (...args: unknown[]) => Observable<ClientWorkoutDetailResult>;
  add?: (...args: unknown[]) => Observable<OwnWorkoutView>;
  remove?: (...args: unknown[]) => Observable<OwnWorkoutView>;
  account?: string | null;
  tenant?: string;
}

function setUp({ record, get, add, remove, account = RANA, tenant = 'tenant-1' }: Setup = {}) {
  const recordMyTrainingSet = vi.fn(record ?? (() => of(answer())));
  const read = vi.fn(get ?? (() => of(readAt(3))));
  const addSet = vi.fn(add ?? (() => of(ownView(4, ['set-1', 'set-2'], 'set-2'))));
  const removeSet = vi.fn(remove ?? (() => of(ownView(4, ['set-1']))));
  const refresh = vi.fn(() => Promise.resolve());
  const user = signal<{ id: string } | null>(account ? { id: account } : null);
  const selectedTenantId = signal<string | null>(tenant);
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: { recordMyTrainingSet } },
      { provide: OwnWorkoutApi, useValue: { get: read, addSet, removeSet } },
      { provide: CsrfService, useValue: { refresh } },
      { provide: AuthStore, useValue: { user } },
      { provide: TenantStore, useValue: { selectedTenantId } },
    ],
  });
  const sets = TestBed.inject(SetsWaiting);
  // Its effects run: the account followed and its copy read back.
  TestBed.tick();
  const events: WaitingEvent[] = [];
  sets.listen((event) => events.push(event));
  return {
    sets,
    recordMyTrainingSet,
    read,
    addSet,
    removeSet,
    refresh,
    user,
    selectedTenantId,
    events,
  };
}

/** Lets every queued promise of the sender settle. */
async function drain(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function stored(store: Storage = sessionStorage): WaitingWrite[] {
  const raw = store.getItem(STORED);
  return raw ? (JSON.parse(raw) as { writes: WaitingWrite[] }).writes : [];
}

describe('SetsWaiting (trainee fix plan CX34b1, TRN-059)', () => {
  const quiet = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation(quiet);
    }
  });

  afterEach(() => {
    // Nothing of a write ever reaches the console.
    expect(quiet).not.toHaveBeenCalled();
    quiet.mockReset();
    vi.useRealTimers();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('waits as long as the player does', () => {
    expect(SEND_WAIT_MS).toBe(PLAYER_WAIT_MS);
  });

  it('sends one write at a time in order, the token first, each under its key on the version the last answer gave', async () => {
    const { sets, recordMyTrainingSet, refresh, events } = setUp({
      record: (_workout, setId) =>
        of(
          answer({
            setPerformanceId: setId as string,
            executionVersion: setId === 'set-1' ? 4 : 5,
          }),
        ),
    });
    const first = sets.enqueue(write())!;
    const second = sets.enqueue(write({ setPerformanceId: 'set-2' }))!;

    expect(await first.outcome).toEqual({ kind: 'saved', answer: expect.anything() });
    expect((await second.outcome).kind).toBe('saved');
    expect(refresh).toHaveBeenCalled();
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      recordMyTrainingSet.mock.invocationCallOrder[0],
    );
    expect(recordMyTrainingSet.mock.calls.map((call) => call[1])).toEqual(['set-1', 'set-2']);
    expect(recordMyTrainingSet.mock.calls[0][2]).toEqual({
      ...write().body,
      version: 3,
      idempotencyKey: first.key,
    });
    expect(recordMyTrainingSet.mock.calls[1][2]).toMatchObject({
      version: 4,
      idempotencyKey: second.key,
    });
    expect(first.key).not.toBe(second.key);
    expect(sets.writes()).toEqual([]);
    expect(sessionStorage.getItem(STORED)).toBeNull();
    expect(events.filter((event) => event.kind === 'saved')).toHaveLength(2);
    await drain();
    expect(events.at(-1)).toMatchObject({ kind: 'ended', waiting: [] });
  });

  it('keeps a write with no signal, a server fault or a 401 for the next run, marked sent, and reads its workout first then', async () => {
    let fail: Observable<WorkoutSetSaveView> = refusal(0);
    const { sets, recordMyTrainingSet, read } = setUp({ record: () => fail });
    const queued = sets.enqueue(write())!;
    expect(await queued.outcome).toEqual({ kind: 'waiting' });
    await drain();
    expect(sets.writes()).toEqual([expect.objectContaining({ key: queued.key, sent: true })]);
    expect(stored()).toEqual([expect.objectContaining({ key: queued.key, sent: true })]);

    for (const status of [500, 503, 401]) {
      fail = refusal(status);
      await sets.run();
      expect(sets.writes()).toHaveLength(1);
    }
    expect(read).toHaveBeenCalledTimes(3);

    fail = of(answer({ executionVersion: 9 }));
    read.mockReturnValue(of(readAt(8)));
    await sets.run();
    expect(sets.writes()).toEqual([]);
    expect(recordMyTrainingSet.mock.calls.at(-1)![2]).toMatchObject({
      version: 8,
      idempotencyKey: queued.key,
    });
  });

  it('waits out a 429’s Retry-After', async () => {
    const { sets, recordMyTrainingSet } = setUp({
      record: () => refusal(429, undefined, new HttpHeaders({ 'Retry-After': '30' })),
    });
    await sets.enqueue(write())!.outcome;
    await drain();
    await sets.run();
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
    expect(sets.writes()).toHaveLength(1);
  });

  it('reads the workout and sends the same key again after another phone’s change, and rests the workout after two in a row', async () => {
    const conflict = () => refusal(409, 'concurrency_conflict');
    const { sets, recordMyTrainingSet, read } = setUp({ record: conflict });
    read.mockReturnValue(of(readAt(6)));
    const queued = sets.enqueue(write())!;
    expect(await queued.outcome).toEqual({ kind: 'waiting' });
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(1);
    expect(recordMyTrainingSet.mock.calls[1][2]).toMatchObject({
      version: 6,
      idempotencyKey: queued.key,
    });
    expect(sets.writes()).toHaveLength(1);
  });

  it.each([
    ['finished', refusal(409, 'workout_immutable')],
    ['plan-closed', refusal(409, 'program_plan_closed')],
    ['closed', refusal(403)],
    ['removed', refusal(404)],
  ] as const)(
    'drops every waiting set of the workout for good when TB Gym refuses it (%s)',
    async (reason, refused) => {
      const { sets, events } = setUp({ record: () => refused });
      const first = sets.enqueue(write())!;
      const second = sets.enqueue(write({ setPerformanceId: 'set-2' }))!;
      const other = sets.enqueue(
        write({
          workoutExecutionId: 'execution-2',
          sessionId: 'session-2',
          setPerformanceId: 'set-9',
        }),
      )!;

      expect(await first.outcome).toMatchObject({ kind: 'dropped', drop: { reason, sets: 2 } });
      expect((await second.outcome).kind).toBe('dropped');
      await other.outcome;
      expect(sets.writes().some((item) => item.workoutExecutionId === 'execution-1')).toBe(false);
      const drops = sets.takeDrops('tenant-1');
      expect(drops[0]).toMatchObject({ reason, workoutExecutionId: 'execution-1', sets: 2 });
      expect(drops[0].message).toBe(
        reason === 'plan-closed'
          ? 'This program came with a plan that isn’t running now, so its sessions are closed. What you logged stays yours.'
          : '',
      );
      expect(sets.takeDrops('tenant-1')).toEqual([]);
      expect(events.some((event) => event.kind === 'dropped')).toBe(true);
    },
  );

  it.each([
    ['a number refused', refusal(400)],
    ['a key spent on another command', refusal(409, 'idempotency_conflict')],
  ])('drops that set alone for %s, its last write handed back', async (_name, refused) => {
    const { sets } = setUp({
      record: (_workout, setId) =>
        setId === 'set-1' ? refused : of(answer({ setPerformanceId: 'set-2' })),
    });
    const first = sets.enqueue(write())!;
    const second = sets.enqueue(write({ setPerformanceId: 'set-2' }))!;
    expect(await first.outcome).toMatchObject({
      kind: 'dropped',
      drop: { reason: 'refused', setPerformanceId: 'set-1', last: { key: first.key } },
    });
    expect((await second.outcome).kind).toBe('saved');
  });

  it('drops a waiting set its workout’s read no longer holds, and a workout the read shows finished', async () => {
    const { sets, read } = setUp({ record: () => refusal(0) });
    await sets.enqueue(write())!.outcome;
    await drain();
    read.mockReturnValue(of(readAt(4, ['set-2'])));
    await sets.run();
    expect(sets.takeDrops('tenant-1')).toEqual([expect.objectContaining({ reason: 'refused' })]);

    await sets.enqueue(write())!.outcome;
    await drain();
    read.mockReturnValue(of(readAt(5, ['set-1'], 'Completed')));
    await sets.run();
    expect(sets.takeDrops('tenant-1')).toEqual([expect.objectContaining({ reason: 'finished' })]);
    expect(sets.writes()).toEqual([]);
  });

  it('replaces a write never sent with a fresh key, and lets a new one follow a write already sent', async () => {
    const hung = new Subject<WorkoutSetSaveView>();
    const { sets, recordMyTrainingSet } = setUp({ record: () => hung });
    const ahead = sets.enqueue(write({ setPerformanceId: 'set-0' }))!;
    const first = sets.enqueue(write())!;
    const again = sets.enqueue(write({ body: { ...write().body, repetitions: 9 } }))!;
    expect(await first.outcome).toEqual({ kind: 'replaced' });
    expect(sets.writes().map((item) => item.key)).toEqual([ahead.key, again.key]);
    expect(again.key).not.toBe(first.key);

    // The set ahead was sent: a ✓ on it again follows it.
    await drain();
    expect(sets.writes()[0].sent).toBe(true);
    const follow = sets.enqueue(write({ setPerformanceId: 'set-0' }))!;
    expect(sets.writes().map((item) => item.key)).toEqual([ahead.key, again.key, follow.key]);
    expect(sets.setsWaiting('execution-1')).toBe(2);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
  });

  it('holds no more than it keeps', () => {
    const { sets } = setUp({ record: () => new Subject<WorkoutSetSaveView>() });
    for (let index = 0; index < MOST_WAITING; index++) {
      expect(sets.enqueue(write({ setPerformanceId: `set-${index}` }))).not.toBeNull();
    }
    expect(sets.enqueue(write({ setPerformanceId: 'one-more' }))).toBeNull();
  });

  it('keeps the writes in local storage at a kept sign-in, and reads them back once, reading their workout before sending', async () => {
    localStorage.setItem(KEPT_SETS, '1');
    const first = setUp({ record: () => refusal(0) });
    const queued = first.sets.enqueue(write())!;
    await queued.outcome;
    await drain();
    expect(first.sets.keptPastBrowser()).toBe(true);
    expect(stored(localStorage)).toEqual([expect.objectContaining({ key: queued.key })]);
    TestBed.resetTestingModule();

    // A reload: the copy is read back, and its workout read first, whatever the write says.
    const back = setUp({ record: () => of(answer({ executionVersion: 7 })) });
    back.read.mockReturnValue(of(readAt(6)));
    expect(back.sets.writes()).toEqual([expect.objectContaining({ key: queued.key })]);
    await back.sets.run();
    expect(back.read).toHaveBeenCalledTimes(1);
    expect(back.recordMyTrainingSet.mock.calls[0][2]).toMatchObject({
      version: 6,
      idempotencyKey: queued.key,
    });
    expect(localStorage.getItem(STORED)).toBeNull();
  });

  it.each([
    ['not JSON', '{'],
    ['another shape', '{"v":2,"writes":[]}'],
    ['a write missing its key', '{"v":1,"writes":[{"tenantId":"tenant-1"}]}'],
  ])('drops a copy that is %s, and forgets it', (_name, raw) => {
    sessionStorage.setItem(STORED, raw);
    const { sets } = setUp();
    expect(sets.writes()).toEqual([]);
    expect(sessionStorage.getItem(STORED)).toBeNull();
  });

  it('keeps nothing for another account, and empties at a sign-out', async () => {
    const { sets, user, recordMyTrainingSet } = setUp({ record: () => refusal(0) });
    await sets.enqueue(write())!.outcome;
    await drain();
    user.set({ id: 'user-omar' });
    TestBed.tick();
    expect(sets.writes()).toEqual([]);
    expect(stored()).toHaveLength(1);
    user.set(null);
    TestBed.tick();
    expect(sets.writes()).toEqual([]);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
  });

  it('keeps another space’s writes through a switch and sends only the chosen space’s', async () => {
    const { sets, selectedTenantId, recordMyTrainingSet } = setUp({ record: () => of(answer()) });
    selectedTenantId.set('tenant-2');
    TestBed.tick();
    const theirs = sets.enqueue(write())!;
    await drain();
    expect(recordMyTrainingSet).not.toHaveBeenCalled();
    expect(sets.waitingIn('tenant-1')).toHaveLength(1);
    expect(sets.waitingIn('tenant-2')).toEqual([]);

    selectedTenantId.set('tenant-1');
    TestBed.tick();
    expect((await theirs.outcome).kind).toBe('saved');
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing past the browser with nobody signed in, whatever the mark says', async () => {
    localStorage.setItem(KEPT_SETS, '1');
    const { sets } = setUp({ record: () => refusal(0), account: null });
    await sets.enqueue(write())!.outcome;
    await drain();
    expect(sets.writes()).toHaveLength(1);
    expect(sets.keptPastBrowser()).toBe(false);
    expect(Object.keys(localStorage).filter((key) => key.endsWith(':sets-waiting'))).toEqual([]);
  });

  it('says when the browser refuses to keep them: they wait in the page alone', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota', 'QuotaExceededError');
    });
    const { sets } = setUp({ record: () => refusal(0) });
    await sets.enqueue(write())!.outcome;
    await drain();
    expect(sets.unkept()).toBe(true);
    expect(sets.keptPastBrowser()).toBe(false);
    expect(sets.writes()).toHaveLength(1);
  });

  it('runs again every 15 seconds while something waits, but not offline or out of view, and when the signal comes back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const { sets, recordMyTrainingSet } = setUp({ record: () => refusal(0) });
    await sets.enqueue(write())!.outcome;
    await drain();
    await vi.advanceTimersByTimeAsync(0);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);

    const online = vi.spyOn(Navigator.prototype, 'onLine', 'get').mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(RUN_EVERY_MS);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
    online.mockReturnValue(true);
    const hidden = vi.spyOn(Document.prototype, 'visibilityState', 'get').mockReturnValue('hidden');
    await vi.advanceTimersByTimeAsync(RUN_EVERY_MS);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue('visible');
    await vi.advanceTimersByTimeAsync(RUN_EVERY_MS);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(2);

    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(3);
  });

  it('holds a workout for the player’s own write, after the request out, and sends what waits once it lets go', async () => {
    const out = new Subject<WorkoutSetSaveView>();
    const { sets, recordMyTrainingSet } = setUp({ record: () => out });
    const queued = sets.enqueue(write())!;
    await drain();
    const order: string[] = [];
    const held = sets.hold('execution-1', async () => {
      order.push('held');
      return 'done';
    });
    await drain();
    expect(order).toEqual([]);
    out.next(answer());
    out.complete();
    expect(await held).toBe('done');
    expect(order).toEqual(['held']);
    expect((await queued.outcome).kind).toBe('saved');
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
  });

  it('keeps the newest version heard, never an older one the page still shows', async () => {
    const { sets } = setUp({ record: () => of(answer({ executionVersion: 7 })) });
    await sets.enqueue(write())!.outcome;
    await drain();
    sets.saw('execution-1', 5);
    expect(sets.version('execution-1')).toBe(7);
    sets.saw('execution-1', 8);
    expect(sets.version('execution-1')).toBe(8);
  });
});

/** The kit's dialog open last, if any. */
const dialog = () => {
  const open = document.querySelectorAll<HTMLElement>('[role="dialog"]');
  return open.length ? open[open.length - 1] : null;
};
const textOf = (element: Element | null | undefined) =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Lets the app draw what changed (the dialog) and every promise settle. */
async function drawn(): Promise<void> {
  await drain();
  TestBed.tick();
  await drain();
}

/**
 * Sets in chalk, everywhere (the trainee fix plan's CX34b2): started from any page, a sign-out asking first from any page
 * while sets wait (one question with the player on screen), and an ended session's count.
 */
describe('SetsWaiting from any page (trainee fix plan CX34b2)', () => {
  const quiet = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation(quiet);
    }
  });

  afterEach(() => {
    expect(quiet).not.toHaveBeenCalled();
    quiet.mockReset();
    vi.restoreAllMocks();
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('starts from a page that is not the player: the writes kept are read back and sent', async () => {
    sessionStorage.setItem(
      STORED,
      JSON.stringify({
        v: 1,
        writes: [
          { ...write(), key: 'key-kept', queuedAt: '2026-12-13T10:00:00.000Z', sent: false },
        ],
      }),
    );
    const { sets, recordMyTrainingSet, read } = setUp();
    sets.start();
    await drain();

    expect(read).toHaveBeenCalledTimes(1);
    expect(recordMyTrainingSet).toHaveBeenCalledWith(
      'execution-1',
      'set-1',
      expect.objectContaining({ idempotencyKey: 'key-kept', version: 3 }),
    );
    expect(sets.writes()).toEqual([]);
    expect(sessionStorage.getItem(STORED)).toBeNull();
  });

  it('starts nothing when nothing waits', async () => {
    const { sets, recordMyTrainingSet, refresh, events } = setUp();
    sets.start();
    await drain();
    expect(refresh).not.toHaveBeenCalled();
    expect(recordMyTrainingSet).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('asks at a sign-out while sets wait, from any page: Stay keeps everything, and the person signed in', async () => {
    const { sets } = setUp({ record: () => new Subject<WorkoutSetSaveView>() });
    sets.enqueue(write());
    sets.enqueue(write({ setPerformanceId: 'set-2' }));
    sets.enqueue(write({ setPerformanceId: 'set-3', tenantId: 'tenant-2' }));
    await drawn();
    const work = TestBed.inject(UnsavedWork);

    const asked = work.confirmLeave('sign-out');
    await drawn();
    // Every space's sets go with a sign-out, so it names all three.
    expect(textOf(dialog()?.querySelector('h2'))).toBe('Sign out with sets not saved?');
    expect(textOf(dialog())).toContain(
      '3 sets you logged haven’t reached TB Gym yet. If you sign out now, they’re lost.',
    );
    press(dialog()!, 'Stay');
    expect(await asked).toBe(false);
    expect(sets.writes()).toHaveLength(3);
    expect(stored()).toHaveLength(3);
  });

  it('lets the sign-out go on after “Sign out anyway”, and says “1 set” for one', async () => {
    const { sets } = setUp({ record: () => new Subject<WorkoutSetSaveView>() });
    sets.enqueue(write());
    await drawn();

    const asked = TestBed.inject(UnsavedWork).confirmLeave('sign-out');
    await drawn();
    expect(textOf(dialog())).toContain(
      '1 set you logged hasn’t reached TB Gym yet. If you sign out now, it’s lost.',
    );
    press(dialog()!, 'Sign out anyway');
    expect(await asked).toBe(true);
  });

  it('asks nothing at a space switch, which keeps them, and nothing once they are saved', async () => {
    const out = new Subject<WorkoutSetSaveView>();
    const { sets } = setUp({ record: () => out });
    const queued = sets.enqueue(write())!;
    await drawn();
    const work = TestBed.inject(UnsavedWork);

    expect(await work.confirmLeave('switch')).toBe(true);
    expect(dialog()).toBeNull();

    out.next(answer());
    out.complete();
    expect((await queued.outcome).kind).toBe('saved');
    await drawn();
    expect(await work.confirmLeave('sign-out')).toBe(true);
    expect(dialog()).toBeNull();
  });

  it('asks nothing more while the player is on screen, whose own question names them: one question', async () => {
    const { sets } = setUp({ record: () => new Subject<WorkoutSetSaveView>() });
    sets.enqueue(write());
    await drawn();
    const gone = sets.playerAsks();

    expect(await TestBed.inject(UnsavedWork).confirmLeave('sign-out')).toBe(true);
    expect(dialog()).toBeNull();

    // The player gone, a sign-out from another page asks again; a second goodbye changes nothing.
    gone();
    gone();
    const asked = TestBed.inject(UnsavedWork).confirmLeave('sign-out');
    await drawn();
    expect(dialog()).not.toBeNull();
    press(dialog()!, 'Stay');
    expect(await asked).toBe(false);
  });

  it('counts its own for an ended session, the page’s alone included, and stops counting once gone', async () => {
    const { sets } = setUp({ record: () => new Subject<WorkoutSetSaveView>() });
    const lost = TestBed.inject(SetsLostAtEnd);
    sets.enqueue(write());
    sets.enqueue(write({ setPerformanceId: 'set-2' }));
    expect(lost.count?.()).toBe(2);

    TestBed.resetTestingModule();
    expect(lost.count).toBeNull();
  });
});

/**
 * Sets in chalk, a workout of one's own (the trainee fix plan's CX34b3, TRN-060): Add set and Remove last set kept and
 * sent in order with the ✓s, a stand-in id until TB Gym answers the add.
 */
describe('SetsWaiting, sets added and removed in a workout of one’s own (CX34b3)', () => {
  const quiet = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation(quiet);
    }
  });

  afterEach(() => {
    expect(quiet).not.toHaveBeenCalled();
    quiet.mockReset();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('sends an add under its key, and gives the ✓ waiting behind its stand-in TB Gym’s id', async () => {
    const { sets, addSet, recordMyTrainingSet, events } = setUp({
      record: () => of(answer({ setPerformanceId: 'set-2', executionVersion: 5 })),
    });
    const standIn = sets.enqueueAdd(addOf())!;
    expect(isStandInId(standIn)).toBe(true);
    expect(sets.setsWaitingAnywhere()).toBe(0);
    const tick = sets.enqueue(write({ setPerformanceId: standIn }))!;
    // The stand-in and its ✓ are one set: Finish counts it, a sign-out counts the logged ✓.
    expect(sets.setsWaiting('execution-1')).toBe(1);
    expect(sets.setsWaitingAnywhere()).toBe(1);

    expect(await tick.outcome).toMatchObject({ kind: 'saved' });
    await drain();

    const key = standIn.slice('waiting-'.length);
    expect(addSet).toHaveBeenCalledExactlyOnceWith('execution-1', 'exercise-1', 3, key);
    expect(recordMyTrainingSet).toHaveBeenCalledExactlyOnceWith(
      'execution-1',
      'set-2',
      expect.objectContaining({ version: 4, idempotencyKey: tick.key }),
    );
    expect(events.filter((event) => event.kind === 'changed')).toEqual([
      expect.objectContaining({ setPerformanceId: 'set-2' }),
    ]);
    expect(sets.pairedId(standIn)).toBe('set-2');
    expect(sets.writes()).toEqual([]);
    expect(sessionStorage.getItem(STORED)).toBeNull();
  });

  it('takes a stand-in whose add was never sent away with its ✓s, and sends nothing for it (L404)', async () => {
    const save = new Subject<WorkoutSetSaveView>();
    const { sets, addSet, removeSet, recordMyTrainingSet } = setUp({ record: () => save });
    sets.enqueue(write());
    await drain();
    const standIn = sets.enqueueAdd(addOf())!;
    const tick = sets.enqueue(write({ setPerformanceId: standIn }))!;

    expect(sets.enqueueRemove({ ...addOf(), setPerformanceId: standIn })).toBe('gone');
    expect(await tick.outcome).toEqual({ kind: 'replaced' });
    expect(sets.changesIn('tenant-1')).toEqual([]);
    expect(sets.waitingIn('tenant-1').map((item) => item.setPerformanceId)).toEqual(['set-1']);

    save.next(answer());
    save.complete();
    await drain();
    expect(addSet).not.toHaveBeenCalled();
    expect(removeSet).not.toHaveBeenCalled();
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
    expect(sets.writes()).toEqual([]);
  });

  it('sends a removal after the add it waits behind, under TB Gym’s id, and drops the unsent ✓ it makes moot', async () => {
    const added = new Subject<OwnWorkoutView>();
    const { sets, addSet, removeSet, recordMyTrainingSet } = setUp({
      add: () => added,
      remove: () => of(ownView(5, ['set-1'])),
    });
    const standIn = sets.enqueueAdd(addOf())!;
    await drain();
    expect(addSet).toHaveBeenCalledTimes(1);
    const tick = sets.enqueue(write({ setPerformanceId: standIn }))!;

    expect(sets.enqueueRemove({ ...addOf(), setPerformanceId: standIn })).toBe('queued');
    expect(await tick.outcome).toEqual({ kind: 'replaced' });
    added.next(ownView(4, ['set-1', 'set-2'], 'set-2'));
    added.complete();
    await drain();

    expect(removeSet).toHaveBeenCalledExactlyOnceWith(
      'execution-1',
      'set-2',
      4,
      expect.any(String),
    );
    expect(recordMyTrainingSet).not.toHaveBeenCalled();
    expect(sets.writes()).toEqual([]);
  });

  it.each([
    ['a full exercise', 409, 'own_workout_limit'],
    ['a workout not of one’s own', 409, 'own_workout_only'],
    ['a refused request', 400, undefined],
    ['a key spent on another command', 409, 'idempotency_conflict'],
  ])(
    'drops an add refused for %s with what waits behind its stand-in, in L406’s words',
    async (_name, status, code) => {
      const { sets, recordMyTrainingSet, events } = setUp({ add: () => refusal(status, code) });
      const standIn = sets.enqueueAdd(addOf())!;
      sets.enqueue(write({ setPerformanceId: standIn }));
      await drain();

      expect(recordMyTrainingSet).not.toHaveBeenCalled();
      expect(sets.writes()).toEqual([]);
      expect(events.some((event) => event.kind === 'dropped')).toBe(true);
      const drops = sets.takeDrops('tenant-1');
      expect(drops).toEqual([
        expect.objectContaining({ reason: 'not-added', sets: 1, setPerformanceId: standIn }),
      ]);
      expect(dropWords(drops[0])).toBe(
        'Set 2 of Goblet squat wasn’t added. The workout changed on another phone or tab.',
      );
    },
  );

  it('drops a removal refused for good, said in its own words, and sends the next set’s ✓', async () => {
    const { sets, recordMyTrainingSet } = setUp({
      remove: () => refusal(409, 'own_workout_not_last_set'),
    });
    sets.enqueueRemove({ ...addOf({ setNumber: 3 }), setPerformanceId: 'set-3' });
    const tick = sets.enqueue(write())!;
    expect(await tick.outcome).toMatchObject({ kind: 'saved' });
    await drain();

    const drops = sets.takeDrops('tenant-1');
    expect(drops).toEqual([
      expect.objectContaining({ reason: 'not-removed', setPerformanceId: 'set-3' }),
    ]);
    expect(dropWords(drops[0])).toBe(
      'Set 3 of Goblet squat wasn’t removed. The workout changed on another phone or tab.',
    );
    expect(recordMyTrainingSet).toHaveBeenCalledTimes(1);
  });

  it('lets a removal answered 404 go quietly when the read shows its set gone already', async () => {
    const { sets, read } = setUp({
      remove: () => refusal(404),
      get: () => of(ownReadAt(5, ['set-1'])),
    });
    sets.enqueueRemove({ ...addOf(), setPerformanceId: 'set-2' });
    await drain();

    expect(read).toHaveBeenCalledTimes(1);
    expect(sets.takeDrops('tenant-1')).toEqual([]);
    expect(sets.writes()).toEqual([]);
  });

  it('drops only the removal answered 404 when the read shows the workout and its set still there', async () => {
    const { sets, recordMyTrainingSet } = setUp({
      remove: () => refusal(404),
      get: () => of(ownReadAt(5, ['set-1', 'set-2'])),
      record: () => of(answer({ executionVersion: 6 })),
    });
    sets.enqueueRemove({ ...addOf(), setPerformanceId: 'set-2' });
    const tick = sets.enqueue(write())!;
    expect(await tick.outcome).toMatchObject({ kind: 'saved' });
    await drain();

    expect(sets.takeDrops('tenant-1')).toEqual([
      expect.objectContaining({ reason: 'not-removed' }),
    ]);
    expect(recordMyTrainingSet.mock.calls[0][2]).toMatchObject({ version: 5 });
  });

  it('drops everything waiting for a workout gone, read 404 after a change’s 404', async () => {
    const { sets } = setUp({ add: () => refusal(404), get: () => refusal(404) });
    const standIn = sets.enqueueAdd(addOf())!;
    sets.enqueue(write({ setPerformanceId: standIn }));
    sets.enqueue(write());
    await drain();

    expect(sets.takeDrops('tenant-1')).toEqual([expect.objectContaining({ reason: 'removed' })]);
    expect(sets.writes()).toEqual([]);
  });

  it('sends an add sent with no answer again under its key after a read, and pairs its replay once', async () => {
    const { sets, addSet, read, events } = setUp({
      get: () => of(ownReadAt(4, ['set-1', 'set-2'])),
    });
    addSet.mockReturnValueOnce(refusal(0));
    const standIn = sets.enqueueAdd(addOf())!;
    await drain();
    expect(sets.changesIn('tenant-1')).toEqual([
      expect.objectContaining({ kind: 'add', sent: true }),
    ]);

    await sets.run();
    expect(read).toHaveBeenCalledTimes(1);
    expect(addSet).toHaveBeenCalledTimes(2);
    expect(addSet.mock.calls[1]).toEqual(['execution-1', 'exercise-1', 4, addSet.mock.calls[0][3]]);
    expect(events.filter((event) => event.kind === 'changed')).toHaveLength(1);
    expect(sets.pairedId(standIn)).toBe('set-2');
    expect(sets.writes()).toEqual([]);
  });

  it('reads the workout after a conflict on an add, and sends it again under its key on the version read', async () => {
    const { sets, addSet, read } = setUp({ get: () => of(ownReadAt(6)) });
    addSet.mockReturnValueOnce(refusal(409, 'concurrency_conflict'));
    sets.enqueueAdd(addOf());
    await drain();
    await sets.run();

    expect(read).toHaveBeenCalledTimes(1);
    expect(addSet.mock.calls.map((call) => call[2])).toEqual([3, 6]);
    expect(addSet.mock.calls[1][3]).toBe(addSet.mock.calls[0][3]);
    expect(sets.writes()).toEqual([]);
  });

  it('drops an add whose exercise is gone from the read, with what waits behind it', async () => {
    const { sets, addSet } = setUp({ get: () => of(ownReadAt(5, ['set-9'], 'exercise-9')) });
    addSet.mockReturnValueOnce(refusal(0));
    const standIn = sets.enqueueAdd(addOf())!;
    await drain();
    sets.enqueue(write({ setPerformanceId: standIn }));
    await sets.run();

    expect(addSet).toHaveBeenCalledTimes(1);
    expect(sets.takeDrops('tenant-1')).toEqual([expect.objectContaining({ reason: 'not-added' })]);
    expect(sets.writes()).toEqual([]);
  });

  it('keeps adds and removals on the phone with their kind and words, and reads them back', async () => {
    const { sets } = setUp({ add: () => new Subject<OwnWorkoutView>() });
    const standIn = sets.enqueueAdd(addOf())!;
    sets.enqueueRemove({ ...addOf({ setNumber: 1 }), setPerformanceId: 'set-1' });
    await drain();
    expect(stored()).toEqual([
      expect.objectContaining({
        kind: 'add',
        setPerformanceId: standIn,
        setNumber: 2,
        exerciseName: 'Goblet squat',
      }),
      expect.objectContaining({ kind: 'remove', setPerformanceId: 'set-1', setNumber: 1 }),
    ]);
    TestBed.resetTestingModule();

    const back = setUp({ add: () => new Subject<OwnWorkoutView>() });
    expect(
      back.sets.changesIn('tenant-1').map((item) => [item.kind, item.setPerformanceId]),
    ).toEqual([
      ['add', standIn],
      ['remove', 'set-1'],
    ]);
    expect(back.sets.setsWaiting('execution-1')).toBe(2);
    expect(back.sets.setsWaitingAnywhere()).toBe(0);
  });

  it('keeps no add or removal once the phone holds the most it keeps', () => {
    const { sets } = setUp({ record: () => new Subject<WorkoutSetSaveView>() });
    for (let index = 0; index < MOST_WAITING; index++) {
      sets.enqueue(write({ setPerformanceId: `set-${index}` }));
    }
    expect(sets.enqueueAdd(addOf())).toBeNull();
    expect(sets.enqueueRemove({ ...addOf(), setPerformanceId: 'set-x' })).toBeNull();
  });
});
