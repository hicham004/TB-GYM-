import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import { type KeptWorkout, WorkoutMemory } from './workout-memory';

/** Set 2 of a workout, 60 kg × 8 typed and not logged, and a note's words. */
function typed(workoutId = 'execution-1', overrides: Partial<KeptWorkout> = {}): KeptWorkout {
  return {
    workoutExecutionId: workoutId,
    sessionId: 'session-1',
    own: false,
    drafts: {
      'performance-2': {
        actualRepetitions: 8,
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
        actualDurationSeconds: null,
        actualRpe: null,
        actualRir: null,
        isCompleted: false,
        clientNote: null,
        revision: 3,
        dirty: true,
      },
    },
    note: 'Knee felt fine today.',
    unit: null,
    optionsOpen: [],
    unsettledSetIds: [],
    unsettledNote: null,
    ...overrides,
  };
}

describe('WorkoutMemory (trainee fix plan CX05b2)', () => {
  let memory: WorkoutMemory;
  let tenant: WritableSignal<string | null>;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    tenant = signal<string | null>('tenant-1');
    TestBed.configureTestingModule({
      providers: [{ provide: TenantStore, useValue: { selectedTenantId: tenant } }],
    });
    memory = TestBed.inject(WorkoutMemory);
    TestBed.tick();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('keeps typed work by workout and hands it back once', () => {
    memory.keep('execution-1', typed());
    memory.keep('own-1', typed('own-1', { own: true, sessionId: 'own-1' }));

    expect(memory.kept().map((work) => work.workoutExecutionId)).toEqual(['execution-1', 'own-1']);
    expect(memory.take('execution-1')).toEqual(typed());
    // Taken, the player holds it: a second take finds nothing, and the other workout stays.
    expect(memory.take('execution-1')).toBeNull();
    expect(memory.kept().map((work) => work.workoutExecutionId)).toEqual(['own-1']);
  });

  it('keeps a hold’s typed time and a weight on it, in seconds, and hands them back (CX36b1)', () => {
    const hold = typed('own-1', {
      own: true,
      sessionId: 'own-1',
      drafts: {
        'own-plank-1': {
          ...typed().drafts['performance-2'],
          actualRepetitions: null,
          actualLoad: 10,
          actualDurationSeconds: 45,
        },
      },
    });
    memory.keep('own-1', hold);

    expect(memory.take('own-1')?.drafts['own-plank-1']).toMatchObject({
      actualDurationSeconds: 45,
      actualLoad: 10,
      actualRepetitions: null,
      dirty: true,
    });
  });

  it('keeps the newest of a workout, and forgets it when told nothing is typed', () => {
    memory.keep('execution-1', typed());
    memory.keep('execution-1', typed('execution-1', { note: 'Second thoughts.' }));
    expect(memory.kept()).toEqual([typed('execution-1', { note: 'Second thoughts.' })]);

    // Every set logged and the note sent: the player keeps nothing for it.
    memory.keep('execution-1', null);
    expect(memory.kept()).toEqual([]);
  });

  it('forgets a workout finished or discarded, and only that one', () => {
    memory.keep('execution-1', typed());
    memory.keep('execution-2', typed('execution-2'));

    memory.forget('execution-1');
    expect(memory.kept().map((work) => work.workoutExecutionId)).toEqual(['execution-2']);
    expect(memory.take('execution-1')).toBeNull();
  });

  it('keeps nothing with no space chosen', () => {
    tenant.set(null);
    TestBed.tick();
    memory.keep('execution-1', typed());
    expect(memory.kept()).toEqual([]);
  });

  describe('forgets everything at once (Q8 (a))', () => {
    for (const [what, leave] of [
      [
        'a switch to another coaching space',
        () => {
          tenant.set('tenant-2');
          TestBed.tick();
        },
      ],
      [
        'a sign-out, everywhere included',
        () => {
          tenant.set(null);
          TestBed.inject(TenantContext).invalidate();
        },
      ],
      ['an ended session', () => TestBed.inject(TenantContext).invalidate()],
      // Another account's sign-in unloads the spaces (`TenantStore.unload`), then chooses one: the same space's id
      // under a new session.
      [
        'another account signing in',
        () => {
          TestBed.inject(TenantContext).invalidate();
          TestBed.inject(TenantContext).invalidate();
        },
      ],
    ] as const) {
      it(`on ${what}`, () => {
        memory.keep('execution-1', typed());
        memory.keep('own-1', typed('own-1', { own: true }));
        memory.show('execution-1', 'exercise-performance-2', false);
        memory.show('own-1', 'own-exercise-2', true);

        leave();
        expect(memory.kept()).toEqual([]);
        expect(memory.take('execution-1')).toBeNull();
        // The exercise last shown goes with the rest (CX45a).
        expect(memory.shownWorkouts()).toEqual([]);
        expect(memory.lastShown('execution-1')).toBeNull();
        expect(memory.lastShown('own-1')).toBeNull();
      });
    }

    it('and a space left and chosen again starts empty', () => {
      memory.keep('execution-1', typed());
      tenant.set('tenant-2');
      TestBed.tick();
      tenant.set('tenant-1');
      TestBed.tick();
      expect(memory.kept()).toEqual([]);
    });

    it('even when asked before the scope has heard of the change', () => {
      memory.keep('execution-1', typed());
      // A switch the scope's effect has not run for yet: the key read on the way in sees it.
      tenant.set('tenant-2');
      expect(memory.kept()).toEqual([]);
      memory.keep('execution-2', typed('execution-2'));
      tenant.set('tenant-1');
      expect(memory.take('execution-2')).toBeNull();
    });
  });

  describe('the exercise last shown (CX45a)', () => {
    it("keeps the newest by workout, for a program's workout and for one of one's own", () => {
      memory.show('execution-1', 'exercise-performance-1', false);
      memory.show('execution-1', 'exercise-performance-2', false);
      memory.show('own-1', 'own-exercise-3', true);

      expect(memory.lastShown('execution-1')).toBe('exercise-performance-2');
      expect(memory.lastShown('own-1')).toBe('own-exercise-3');
      expect(memory.lastShown('execution-9')).toBeNull();
      expect(memory.shownWorkouts()).toEqual([
        { workoutExecutionId: 'execution-1', own: false },
        { workoutExecutionId: 'own-1', own: true },
      ]);
    });

    it('stays when typed work is taken or nothing is typed, and goes with a finish or a discard', () => {
      memory.keep('execution-1', typed());
      memory.show('execution-1', 'exercise-performance-2', false);
      memory.show('execution-2', 'exercise-performance-5', false);

      memory.take('execution-1');
      memory.keep('execution-1', null);
      expect(memory.lastShown('execution-1')).toBe('exercise-performance-2');

      memory.keep('execution-1', typed());
      memory.forget('execution-1');
      expect(memory.lastShown('execution-1')).toBeNull();
      expect(memory.kept()).toEqual([]);
      // Only that workout: the other's place stays.
      expect(memory.lastShown('execution-2')).toBe('exercise-performance-5');
    });

    it('keeps nothing with no space chosen', () => {
      tenant.set(null);
      TestBed.tick();
      memory.show('execution-1', 'exercise-performance-2', false);
      expect(memory.lastShown('execution-1')).toBeNull();
      expect(memory.shownWorkouts()).toEqual([]);
    });
  });

  it('writes nothing to the phone: a reload ends what is kept', () => {
    const stored = vi.spyOn(Storage.prototype, 'setItem');
    memory.keep('execution-1', typed());
    memory.take('execution-1');
    memory.keep('execution-1', typed());
    memory.show('execution-1', 'exercise-performance-2', false);
    memory.lastShown('execution-1');
    memory.forget('execution-1');

    expect(stored).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});
