import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import {
  loggedOwnSetView,
  ownExerciseView,
  ownSetView,
  ownWorkoutView,
  POOL_BENCH_PRESS,
  POOL_GOBLET_SQUAT,
  routineExerciseView,
  routinesView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import { ownWorkoutAsPlayed } from './own-workout.models';
import {
  differsFromRoutine,
  mapRoutine,
  mapRoutines,
  nextUpRoutine,
  routineBestWords,
  routineChangeRefusalWords,
  routineCountLine,
  routineExercisesLine,
  routineLastDoneLine,
  routineLimitWords,
  routineRefusal,
  routineStartRefusalWords,
  todayRoutineOrder,
  withRoutine,
  workoutSteps,
} from './workout-routines.models';

const LOCALE = 'en-US';
const refused = (status: number, code?: string, message?: string) =>
  new HttpErrorResponse({ status, error: code ? { code, message } : null });

/** A finished workout of one's own: Goblet squat with `squats` sets logged of 3, then Bench press with 2 of 2. */
function finished(squats = 3) {
  return ownWorkoutAsPlayed(
    ownWorkoutView({
      status: 'Completed',
      exercises: [
        ownExerciseView({
          position: 1,
          sets: [1, 2, 3].map((position) =>
            position <= squats
              ? loggedOwnSetView({ performanceId: `squat-${position}`, position })
              : ownSetView({ performanceId: `squat-${position}`, position }),
          ),
        }),
        ownExerciseView({
          performanceId: 'own-exercise-2',
          exerciseId: POOL_BENCH_PRESS.id,
          exerciseName: POOL_BENCH_PRESS.name,
          position: 2,
          sets: [1, 2].map((position) =>
            loggedOwnSetView({ performanceId: `bench-${position}`, position }),
          ),
        }),
      ],
    }),
  );
}

/** The routine that workout was started from: Goblet squat 3 sets, Bench press 2. */
const pushDay = () =>
  mapRoutine(
    routineView({
      exercises: [
        routineExerciseView(),
        routineExerciseView({
          exerciseId: POOL_BENCH_PRESS.id,
          exerciseName: POOL_BENCH_PRESS.name,
          position: 2,
          sets: 2,
        }),
      ],
    }),
  );

describe('saved routines on screen (the trainee fix plan’s T10b, D9)', () => {
  describe('the routines read', () => {
    it('keeps each routine’s name, version and the steps a start takes, in their order, the ones out of the library left out', () => {
      const routine = mapRoutine(
        routineView({
          version: '4',
          exercises: [
            routineExerciseView({ exerciseId: 'b', position: 2, sets: '2' }),
            routineExerciseView({ exerciseId: 'gone', position: 3, inUse: false }),
            routineExerciseView({ exerciseId: 'a', position: 1, sets: 5 }),
          ],
        }),
      );

      expect(routine).toEqual({
        id: 'routine-1',
        name: 'Push day',
        version: 4,
        steps: [
          { exerciseId: 'a', sets: 5 },
          { exerciseId: 'b', sets: 2 },
        ],
        lastStartedOn: '2026-11-15',
        best: null,
      });
    });

    it('carries the number a paid plan keeps and each routine’s best set as sent, null with none (CX21b2)', () => {
      const list = mapRoutines(
        routinesView(
          [
            routineView({
              best: {
                exerciseId: POOL_BENCH_PRESS.id,
                exerciseName: 'Deadlift',
                repetitions: '3',
                load: '125.5',
                unit: 'Kilogram',
              },
            }),
            routineView({ routineId: 'routine-2', name: 'Legs' }),
          ],
          { paidLimit: '50' },
        ),
      );

      expect(list.paidLimit).toBe(50);
      expect(list.routines[0].best).toEqual({
        exercise: 'Deadlift',
        repetitions: 3,
        load: '125.5',
        unit: 'Kilogram',
      });
      expect(list.routines[1].best).toBeNull();
    });

    it('keeps the number the trainee may keep, whether it is Free’s, and whether one more fits', () => {
      const list = mapRoutines(routinesView([routineView()], { limit: '50', isFreeLimit: false }));

      expect(list.limit).toBe(50);
      expect(list.isFreeLimit).toBe(false);
      expect(list.canSave).toBe(true);
      expect(list.routines.map((routine) => routine.name)).toEqual(['Push day']);
    });

    it('puts a renamed routine in its place, and a new one last, and counts again whether one more fits', () => {
      const list = mapRoutines(
        routinesView([routineView(), routineView({ routineId: 'routine-2', name: 'Legs' })]),
      );

      const renamed = withRoutine(list, { ...list.routines[0], name: 'Push', version: 2 });
      expect(renamed.routines.map((routine) => routine.name)).toEqual(['Push', 'Legs']);
      expect(renamed.canSave).toBe(true);

      const third = withRoutine(list, mapRoutine(routineView({ routineId: 'r3', name: 'Pull' })));
      expect(third.routines.map((routine) => routine.name)).toEqual(['Push day', 'Legs', 'Pull']);
      expect(third.canSave).toBe(false);
    });

    it('keeps the paid number through a save, and takes the best the server’s answer holds (CX21b2)', () => {
      const list = mapRoutines(routinesView([routineView()], { paidLimit: 40 }));
      const answer = mapRoutine(
        routineView({
          version: 2,
          best: {
            exerciseId: POOL_BENCH_PRESS.id,
            exerciseName: POOL_BENCH_PRESS.name,
            repetitions: 5,
            load: 60,
            unit: 'Kilogram',
          },
        }),
      );

      const changed = withRoutine(list, answer);
      expect(changed.paidLimit).toBe(40);
      expect(changed.routines[0].best?.exercise).toBe(POOL_BENCH_PRESS.name);
      expect(withRoutine(changed, { ...answer, best: null }).routines[0].best).toBeNull();
    });
  });

  describe('a routine’s card', () => {
    it('says how many exercises it starts with, and the day it was last done', () => {
      expect(routineExercisesLine(pushDay())).toBe('2 exercises');
      expect(routineExercisesLine(mapRoutine(routineView()))).toBe('1 exercise');
      expect(
        routineExercisesLine(
          mapRoutine(routineView({ exercises: [routineExerciseView({ inUse: false })] })),
        ),
      ).toBe('No exercise of it is in the library now');
      expect(routineLastDoneLine(pushDay(), LOCALE)).toBe('last done Sun 15 Nov');
      expect(routineLastDoneLine(mapRoutine(routineView({ lastStartedOn: null })), LOCALE)).toBe(
        null,
      );
    });

    it('says Free’s limit as the server does, for one and for more, with what Pro keeps; a paid plan’s alone', () => {
      expect(routineLimitWords({ limit: 3, isFreeLimit: true, paidLimit: 50 })).toBe(
        'Free keeps 3 routines. Remove one to save another. Pro keeps 50.',
      );
      expect(routineLimitWords({ limit: 1, isFreeLimit: true, paidLimit: 50 })).toBe(
        'Free keeps 1 routine. Remove it to save another. Pro keeps 50.',
      );
      // Both numbers are the read's, never typed.
      expect(routineLimitWords({ limit: 4, isFreeLimit: true, paidLimit: 30 })).toBe(
        'Free keeps 4 routines. Remove one to save another. Pro keeps 30.',
      );
      expect(routineLimitWords({ limit: 50, isFreeLimit: false, paidLimit: 50 })).toBe(
        'You can keep 50 routines. Remove one to save another.',
      );
    });

    it('counts the routines saved against Free’s limit while one more fits, and says nothing else (L271)', () => {
      const of = (count: number, overrides: Parameters<typeof routinesView>[1] = {}) =>
        mapRoutines(
          routinesView(
            Array.from({ length: count }, (_, index) => routineView({ routineId: `r${index}` })),
            overrides,
          ),
        );

      expect(routineCountLine(of(0))).toBe('Routines saved: 0 of 3');
      expect(routineCountLine(of(2))).toBe('Routines saved: 2 of 3');
      // A routine none of whose exercises is in the library still counts, as the server counts it.
      expect(
        routineCountLine(
          mapRoutines(
            routinesView([routineView({ exercises: [routineExerciseView({ inUse: false })] })]),
          ),
        ),
      ).toBe('Routines saved: 1 of 3');
      expect(routineCountLine(of(3))).toBeNull();
      expect(routineCountLine(of(2, { limit: 50, isFreeLimit: false, canSave: true }))).toBeNull();
    });
  });

  describe('Update {name} to match', () => {
    it('takes a workout’s steps as the server saves them: each exercise with the sets logged, at least one', () => {
      expect(workoutSteps(finished(0))).toEqual([
        { exerciseId: POOL_GOBLET_SQUAT.id, sets: 1 },
        { exerciseId: POOL_BENCH_PRESS.id, sets: 2 },
      ]);
    });

    it('offers nothing when the workout did the routine as it is', () => {
      expect(differsFromRoutine(finished(), pushDay())).toBe(false);
    });

    it('offers it for another number of sets, another exercise, another order, or one more or fewer', () => {
      const routine = pushDay();
      expect(differsFromRoutine(finished(2), routine)).toBe(true);

      const swapped = finished();
      expect(
        differsFromRoutine({ ...swapped, exercises: [...swapped.exercises].reverse() }, routine),
      ).toBe(true);
      expect(
        differsFromRoutine({ ...swapped, exercises: swapped.exercises.slice(0, 1) }, routine),
      ).toBe(true);
      expect(
        differsFromRoutine(swapped, {
          ...routine,
          steps: [...routine.steps, { exerciseId: 'plank', sets: 1 }],
        }),
      ).toBe(true);
      expect(
        differsFromRoutine(swapped, {
          ...routine,
          steps: [{ exerciseId: 'other', sets: 3 }, routine.steps[1]],
        }),
      ).toBe(true);
    });
  });

  describe('refusals', () => {
    it('reads the routine codes, and nothing else, as its own', () => {
      expect(routineRefusal(refused(409, 'routine_limit'))).toBe('limit');
      expect(routineRefusal(refused(409, 'routine_empty'))).toBe('empty');
      expect(routineRefusal(refused(409, 'routine_name_taken'))).toBe('name-taken');
      expect(routineRefusal(refused(409, 'concurrency_conflict'))).toBe(null);
      expect(routineRefusal(refused(404))).toBe(null);
      expect(routineRefusal(new Error('routine_limit'))).toBe(null);
    });

    it('words a refused save or change for the trainee, the limit in the server’s own sentence', () => {
      const fallback = 'The routine couldn’t be saved. Try again.';
      expect(
        routineChangeRefusalWords(refused(409, 'routine_name_taken', 'x'), 'save', fallback),
      ).toBe('You already have a routine with this name. Choose another name.');
      expect(
        routineChangeRefusalWords(
          refused(409, 'routine_limit', 'Free keeps 3 routines. Remove one to save another.'),
          'save',
          fallback,
        ),
      ).toBe('Free keeps 3 routines. Remove one to save another.');
      expect(routineChangeRefusalWords(refused(409, 'routine_empty'), 'save', fallback)).toBe(
        'That workout has no exercises in the exercise library now, so there is nothing to save.',
      );
      expect(routineChangeRefusalWords(refused(404), 'save', fallback)).toBe(
        'This workout isn’t in your history anymore, so it can’t be saved as a routine.',
      );
      expect(routineChangeRefusalWords(refused(404), 'change', fallback)).toBe(
        'This routine isn’t saved anymore. It was removed on another phone or tab.',
      );
      expect(
        routineChangeRefusalWords(refused(409, 'concurrency_conflict'), 'change', fallback),
      ).toBe('This routine changed on another phone or tab. It’s up to date now, so try again.');
      expect(routineChangeRefusalWords(refused(403), 'change', fallback)).toBe(
        'Training isn’t open for you right now, so routines can’t change.',
      );
      expect(routineChangeRefusalWords(refused(500), 'save', fallback)).toBe(fallback);
    });

    it('words a refused start from a routine, and leaves any other start’s refusal to its own words', () => {
      const others = () => 'any start’s words';
      expect(routineStartRefusalWords(refused(409, 'routine_empty'), others)).toBe(
        'None of this routine’s exercises is in the exercise library now, so there is nothing to start.',
      );
      expect(routineStartRefusalWords(refused(404), others)).toBe(
        'This routine isn’t saved anymore. It was removed on another phone or tab.',
      );
      expect(routineStartRefusalWords(refused(409, 'own_workout_in_progress'), others)).toBe(
        'any start’s words',
      );
    });
  });
});

describe('Next up on a logger’s Today (the trainee fix plan’s CX14d item 3)', () => {
  const routine = (id: string, lastStartedOn: string | null) =>
    mapRoutine(routineView({ routineId: id, name: id, lastStartedOn }));

  it('is the routine started longest ago, a never started one first of all, ties in the order saved', () => {
    const push = routine('Push', '2026-10-12');
    const pull = routine('Pull', '2026-10-05');
    const legs = routine('Legs', '2026-10-14');
    expect(nextUpRoutine([push, pull, legs])?.id).toBe('Pull');
    expect(nextUpRoutine([push, routine('New', null), pull])?.id).toBe('New');
    expect(nextUpRoutine([routine('A', null), routine('B', null)])?.id).toBe('A');
    expect(nextUpRoutine([routine('A', '2026-10-05'), routine('B', '2026-10-05')])?.id).toBe('A');
    expect(nextUpRoutine([])).toBeNull();
  });

  it('says a routine’s best as the app writes sets, its spaces kept whole, in the unit lifted (CX21b2, L273)', () => {
    const best = (load: number | string, unit: 'Kilogram' | 'Pound', repetitions = 3) =>
      routineBestWords(
        mapRoutine(
          routineView({
            best: { exerciseId: 'dl', exerciseName: 'Deadlift', repetitions, load, unit },
          }),
        ),
        LOCALE,
      );

    expect(best(125, 'Kilogram')).toEqual({
      exercise: 'Deadlift',
      set: '125\u00a0kg\u00a0×\u00a03',
    });
    expect(best('102.5', 'Pound', 5)?.set).toBe('102.5\u00a0lb\u00a0×\u00a05');
    expect(routineBestWords(routine('Push', null), LOCALE)).toBeNull();
  });

  it('puts Next up first on Today, even past the first three, then the others in the order saved', () => {
    const list = ['A', 'B', 'C', 'D'].map((id) => routine(id, null));
    expect(todayRoutineOrder(list, list[3], 3).map((item) => item.id)).toEqual(['D', 'A', 'B']);
    expect(todayRoutineOrder(list, list[1], 3).map((item) => item.id)).toEqual(['B', 'A', 'C']);
    expect(todayRoutineOrder(list, null, 3).map((item) => item.id)).toEqual(['A', 'B', 'C']);
    expect(todayRoutineOrder([], null, 3)).toEqual([]);
  });
});
