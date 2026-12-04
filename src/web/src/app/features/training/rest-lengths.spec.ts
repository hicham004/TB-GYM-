import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../core/auth/auth.store';
import { KEPT_SIGNED_IN, KeptOnThisPhone } from '../../core/auth/kept-on-this-phone';
import { TenantContext } from '../../core/tenancy/tenant-context';
import { TenantStore } from '../../core/tenancy/tenant.store';
import {
  coachWorkoutView,
  gobletGuideView,
  guideSetView,
  loggedOwnSetView,
  ownExerciseView,
  ownSetView,
  ownWorkoutView,
} from '../../../testing/own-workout-fixtures';
import { ownWorkoutAsPlayed } from './own-workout.models';
import {
  keptLengths,
  REST_LENGTHS_KEPT,
  REST_LENGTHS_LIMIT,
  REST_UNTIL_CHOSEN,
  RestLengths,
} from './rest-lengths';

const RANA = 'account-rana';
const OMAR = 'account-omar';
const keyOf = (account: string) => `tb.me:${account}:${REST_LENGTHS_KEPT}`;

function setup(account: string | null = RANA) {
  const user = signal<{ id: string } | null>(account === null ? null : { id: account });
  const tenant = signal<string | null>('house');
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthStore, useValue: { user } },
      { provide: TenantStore, useValue: { selectedTenantId: tenant } },
    ],
  });
  return { lengths: TestBed.inject(RestLengths), user, tenant };
}

/** What this phone keeps for the account, wherever it is kept. */
const stored = (account: string) =>
  sessionStorage.getItem(keyOf(account)) ?? localStorage.getItem(keyOf(account));

describe('RestLengths, a rest after each set of one’s own (the trainee fix plan’s CX12)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('rests 1:30 until a length is chosen, and stores nothing for an exercise never chosen', () => {
    const { lengths } = setup();

    expect(REST_UNTIL_CHOSEN).toBe(90);
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(90);
    expect(lengths.lengthOf(null)).toBe(90);
    expect(stored(RANA)).toBeNull();
  });

  it('keeps a choice per exercise under the account, through the phone rule’s helper, and 0 for none', () => {
    const { lengths } = setup();
    const keep = vi.spyOn(TestBed.inject(KeptOnThisPhone), 'keep');

    lengths.choose('pool-goblet-squat', 120);
    lengths.choose('pool-plank', 0);

    expect(lengths.lengthOf('pool-goblet-squat')).toBe(120);
    expect(lengths.lengthOf('pool-plank')).toBe(0);
    expect(lengths.lengthOf('pool-bench-press')).toBe(90);
    expect(keep).toHaveBeenLastCalledWith(
      RANA,
      'rest-lengths',
      JSON.stringify([
        ['pool-goblet-squat', 120],
        ['pool-plank', 0],
      ]),
    );
    // No mark on this browser: session storage, which belongs to this tab alone.
    expect(sessionStorage.getItem(keyOf(RANA))).not.toBeNull();
    expect(localStorage.getItem(keyOf(RANA))).toBeNull();
  });

  it('keeps it in local storage while the browser holds the mark of a sign-in kept on this phone', () => {
    localStorage.setItem(KEPT_SIGNED_IN, '1');
    const { lengths } = setup();

    lengths.choose('pool-goblet-squat', 180);

    expect(localStorage.getItem(keyOf(RANA))).toBe(JSON.stringify([['pool-goblet-squat', 180]]));
  });

  it('reads the phone once and holds the choices in memory', () => {
    sessionStorage.setItem(keyOf(RANA), JSON.stringify([['pool-goblet-squat', 60]]));
    const { lengths } = setup();
    const read = vi.spyOn(Storage.prototype, 'getItem');

    expect(lengths.lengthOf('pool-goblet-squat')).toBe(60);
    const reads = read.mock.calls.length;
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(60);
    expect(lengths.lengthOf('pool-plank')).toBe(90);
    expect(read.mock.calls.length).toBe(reads);
  });

  it('keeps at most 200 exercises, the one chosen longest ago dropped first', () => {
    const { lengths } = setup();

    for (let index = 0; index < REST_LENGTHS_LIMIT; index++)
      lengths.choose(`exercise-${index}`, 60);
    // Chosen again, the first is now the latest; the second is then the one chosen longest ago.
    lengths.choose('exercise-0', 120);
    lengths.choose('exercise-new', 30);

    const kept = JSON.parse(stored(RANA)!) as [string, number][];
    expect(kept).toHaveLength(200);
    expect(kept[0]).toEqual(['exercise-2', 60]);
    expect(kept.slice(-2)).toEqual([
      ['exercise-0', 120],
      ['exercise-new', 30],
    ]);
    expect(lengths.lengthOf('exercise-1')).toBe(90);
    expect(lengths.lengthOf('exercise-0')).toBe(120);
  });

  it('counts a kept length that is not on the chip as not chosen, and refuses to keep one', () => {
    sessionStorage.setItem(
      keyOf(RANA),
      JSON.stringify([
        ['pool-goblet-squat', 75],
        ['pool-plank', 120],
        ['pool-bench-press', '60'],
        'junk',
        ['', 60],
      ]),
    );
    const { lengths } = setup();

    expect(lengths.lengthOf('pool-goblet-squat')).toBe(90);
    expect(lengths.lengthOf('pool-plank')).toBe(120);
    expect(lengths.lengthOf('pool-bench-press')).toBe(90);

    lengths.choose('pool-plank', 75);
    expect(lengths.lengthOf('pool-plank')).toBe(120);
    expect(keptLengths('not json')).toEqual(new Map());
    expect(keptLengths('{"pool-plank":60}')).toEqual(new Map());
  });

  it('never reads another account’s choices', () => {
    sessionStorage.setItem(keyOf(RANA), JSON.stringify([['pool-goblet-squat', 240]]));
    const { lengths, user } = setup(OMAR);
    const read = vi.spyOn(Storage.prototype, 'getItem');

    expect(lengths.lengthOf('pool-goblet-squat')).toBe(90);
    user.set({ id: RANA });
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(240);
    user.set({ id: OMAR });
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(90);
    const keys = read.mock.calls.map(([key]) => key);
    expect(keys.filter((key) => key.startsWith('tb.me:'))).toEqual([
      keyOf(OMAR),
      keyOf(OMAR),
      keyOf(RANA),
      keyOf(RANA),
      keyOf(OMAR),
      keyOf(OMAR),
    ]);
  });

  it('is gone with the helper’s wipes: sign-out, an ended session, a space switch reads the phone again', () => {
    const { lengths, tenant } = setup();
    lengths.choose('pool-goblet-squat', 120);

    // A space switch forgets what is held; the phone still keeps it.
    tenant.set('another-space');
    TestBed.inject(ApplicationRef).tick();
    tenant.set('house');
    TestBed.inject(ApplicationRef).tick();
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(120);

    // Sign-out wipes the phone and ends the session: nothing is left.
    TestBed.inject(KeptOnThisPhone).wipe();
    TestBed.inject(TenantContext).invalidate();
    expect(stored(RANA)).toBeNull();
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(90);
  });

  it('rests 1:30 where storage is refused, and a choice then holds while the app is open', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
    }
    const { lengths } = setup();

    expect(lengths.lengthOf('pool-goblet-squat')).toBe(90);
    expect(() => lengths.choose('pool-goblet-squat', 120)).not.toThrow();
    expect(lengths.lengthOf('pool-goblet-squat')).toBe(120);
  });

  it('holds a choice in memory for nobody signed in, and keeps nothing', () => {
    const { lengths } = setup(null);

    lengths.choose('pool-goblet-squat', 60);

    expect(lengths.lengthOf('pool-goblet-squat')).toBe(60);
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });

  describe('a set of one’s own', () => {
    const goblet = (sets = [ownSetView()]) => ownExerciseView({ sets });

    it('rests the exercise’s length, and its chip reads the rest the next set starts', () => {
      const { lengths } = setup();
      const workout = ownWorkoutAsPlayed(ownWorkoutView({ exercises: [goblet()] }));
      const [exercise] = workout.exercises;

      expect(lengths.restAfter(workout, exercise, exercise.sets[0])).toBe(90);
      lengths.chooseFor(workout, exercise, 0);
      expect(lengths.restAfter(workout, exercise, exercise.sets[0])).toBe(0);
      expect(lengths.nextRest(workout, exercise)).toBe(0);
      expect(lengths.lengthOf(exercise.actualExerciseId)).toBe(0);
    });

    it('on a coach’s workout rests a guided set on its guide, any other on the kept length', () => {
      const { lengths } = setup();
      const view = coachWorkoutView();
      const workout = ownWorkoutAsPlayed({
        ...view,
        exercises: [
          {
            ...view.exercises[0],
            sets: [...view.exercises[0].sets, ownSetView({ performanceId: 'beyond', position: 4 })],
          },
          {
            ...view.exercises[1],
            guide: gobletGuideView({ sets: [guideSetView({ restSeconds: null })] }),
          },
        ],
      });
      const [squat, row] = workout.exercises;

      // The warm-up rests 1:00 and the working sets 1:30 on the guide; the set beyond it, the kept length.
      expect(squat.sets.map((set) => lengths.restAfter(workout, squat, set))).toEqual([
        60, 90, 90, 90,
      ]);
      lengths.choose(squat.actualExerciseId, 180);
      expect(squat.sets.map((set) => lengths.restAfter(workout, squat, set))).toEqual([
        60, 90, 90, 180,
      ]);
      // A guide with no rest rests the kept length.
      expect(lengths.restAfter(workout, row, row.sets[0])).toBe(90);
      expect(lengths.nextRest(workout, squat)).toBe(60);
    });

    it('holds a choice made on a coach’s workout over its guide in that workout alone', () => {
      const { lengths } = setup();
      const workout = ownWorkoutAsPlayed(coachWorkoutView());
      const next = ownWorkoutAsPlayed(coachWorkoutView({ workoutExecutionId: 'own-coach-2' }));
      const [squat] = workout.exercises;

      lengths.chooseFor(workout, squat, 240);

      expect(squat.sets.map((set) => lengths.restAfter(workout, squat, set))).toEqual([
        240, 240, 240,
      ]);
      expect(lengths.nextRest(workout, squat)).toBe(240);
      // Kept for the exercise as any choice is; the next coach's workout rests on its guide again.
      expect(lengths.lengthOf(squat.actualExerciseId)).toBe(240);
      const [nextSquat] = next.exercises;
      expect(nextSquat.sets.map((set) => lengths.restAfter(next, nextSquat, set))).toEqual([
        60, 90, 90,
      ]);
    });

    it('reads the kept length on the chip once every set of a guided exercise is logged', () => {
      const { lengths } = setup();
      const view = coachWorkoutView();
      const workout = ownWorkoutAsPlayed({
        ...view,
        exercises: [
          {
            ...view.exercises[0],
            sets: [1, 2, 3].map((position) =>
              loggedOwnSetView({ performanceId: `coach-goblet-set-${position}`, position }),
            ),
          },
        ],
      });

      expect(lengths.nextRest(workout, workout.exercises[0])).toBe(90);
      lengths.choose(workout.exercises[0].actualExerciseId, 30);
      expect(lengths.nextRest(workout, workout.exercises[0])).toBe(30);
    });
  });
});
