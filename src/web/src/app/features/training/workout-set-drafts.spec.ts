import { describe, expect, it } from 'vitest';
import type {
  ClientExerciseView,
  ClientSetView,
  ClientTrainingDayResult,
  ClientWorkoutView,
  OwnWorkoutSetView,
  PreviousExercisePerformanceView,
  PreviousSetPerformanceView,
  SetLogging,
  TrainingLoadUnit,
  WorkoutSetSaveView,
} from '../../core/api/generated';
import {
  coachWorkoutView,
  loggedOwnSetView,
  ownExerciseView,
  ownSetView,
  ownWorkoutView,
} from '../../../testing/own-workout-fixtures';
import { ownWorkoutAsPlayed } from './own-workout.models';
import {
  applyWorkoutSetSave,
  applyWorkoutSetSaveToDay,
  copiedSetNumber,
  effortOutOfRange,
  farAboveLastTime,
  hasLoadUnitForActualLoad,
  keepsLoggedUnit,
  nothingTyped,
  previousSetFor,
  reconcileWorkoutSetDrafts,
  repsMissing,
  snapshotWorkoutSetDraft,
  startingWorkoutUnit,
  startsWithoutReps,
  timeOutOfRange,
  toRecordSetRequest,
  updateWorkoutSetDraft,
  wantsLoadUnit,
  withWorkoutUnit,
  type WorkoutSetDrafts,
} from './workout-set-drafts';

describe('workout set drafts', () => {
  /**
   * TRN-029: one tap logs the set as prescribed. Live, Maya's squat target was 52.5 kg × 5 while
   * her rows started at last time's 50 × 5, so ✓ logged 50 kg under a Target line saying 52.5.
   */
  it('starts every set at the prescription, whatever was done last time', () => {
    const day = trainingDay();
    const exercise = day.workouts[0].exercises[0];
    exercise.previousPerformance = lastTime([
      { position: 1, repetitions: 9, load: 105, loadUnit: 'Kilogram', rpe: 8 },
      { position: 2, repetitions: 7, load: 230, loadUnit: 'Pound', rpe: 9 },
    ]);

    const drafts = reconcileWorkoutSetDrafts(day, {});

    for (const id of ['set-1', 'set-2', 'set-3', 'set-4']) {
      // The lowest of the 8–10 range, the coach's load and the coach's unit.
      expect(drafts[id]).toMatchObject({
        actualRepetitions: 8,
        actualLoad: 100,
        actualLoadUnit: 'Kilogram',
        dirty: false,
      });
    }
  });

  it('fills from last time only what the prescription leaves open, on the same set', () => {
    const day = trainingDay();
    const exercise = day.workouts[0].exercises[0];
    exercise.sets = exercise.sets.map((set) => ({
      ...set,
      prescribedLoad: null,
      prescribedLoadUnit: null,
      prescribedRepetitionsMinimum: null,
      prescribedRepetitionsMaximum: null,
      actualLoadUnit: null,
    }));
    exercise.sets[1].prescribedRepetitionsMinimum = 12;
    exercise.previousPerformance = lastTime([
      { position: 1, repetitions: 9, load: 40, loadUnit: 'Kilogram', rpe: 8 },
      { position: 2, repetitions: 7, load: 45, loadUnit: 'Kilogram', rpe: 8 },
      { position: 3, repetitions: 6, load: 100, loadUnit: 'Pound', rpe: 9 },
    ]);

    const drafts = reconcileWorkoutSetDrafts(day, {});

    expect(drafts['set-1']).toMatchObject({
      actualRepetitions: 9,
      actualLoad: 40,
      actualLoadUnit: 'Kilogram',
    });
    // The coach's 12 reps still win; only the open load comes from last time.
    expect(drafts['set-2']).toMatchObject({ actualRepetitions: 12, actualLoad: 45 });
    // With no prescribed unit, last time's own unit comes with its load.
    expect(drafts['set-3']).toMatchObject({
      actualRepetitions: 6,
      actualLoad: 100,
      actualLoadUnit: 'Pound',
    });
    // Nothing prescribed and nothing last time: empty, and no unit is guessed (TRN-016).
    expect(drafts['set-4']).toMatchObject({
      actualRepetitions: null,
      actualLoad: null,
      actualLoadUnit: null,
    });
  });

  it('never brings last time’s load into a set prescribed in the other unit', () => {
    const day = trainingDay();
    const exercise = day.workouts[0].exercises[0];
    exercise.sets[0] = { ...exercise.sets[0], prescribedLoad: null, actualLoadUnit: null };
    exercise.previousPerformance = lastTime([
      { position: 1, repetitions: 8, load: 225, loadUnit: 'Pound', rpe: 8 },
    ]);

    const drafts = reconcileWorkoutSetDrafts(day, {});

    expect(drafts['set-1']).toMatchObject({ actualLoad: null, actualLoadUnit: 'Kilogram' });
  });

  /** The coach wrote 100 kg for the squat; on the approved swap that number means nothing. */
  it('starts a swapped exercise from last time on it, keeping the prescribed reps', () => {
    const day = trainingDay();
    const exercise = day.workouts[0].exercises[0];
    exercise.wasSubstituted = true;
    exercise.actualExerciseId = 'exercise-2';
    exercise.actualExerciseName = 'Leg press';
    exercise.sets = exercise.sets.map((set) => ({ ...set, actualLoadUnit: null }));
    exercise.previousPerformance = lastTime([
      { position: 1, repetitions: 10, load: 160, loadUnit: 'Kilogram', rpe: 8 },
    ]);

    const drafts = reconcileWorkoutSetDrafts(day, {});

    expect(drafts['set-1']).toMatchObject({
      actualRepetitions: 8,
      actualLoad: 160,
      actualLoadUnit: 'Kilogram',
    });
    expect(drafts['set-2']).toMatchObject({
      actualRepetitions: 8,
      actualLoad: null,
      actualLoadUnit: 'Kilogram',
    });
  });

  it('keeps a logged set exactly as logged, and a typed draft over a reload', () => {
    const day = trainingDay();
    const exercise = day.workouts[0].exercises[0];
    // A bodyweight set logged with no load must not grow the prescribed 100 kg when edited.
    exercise.sets[0] = {
      ...exercise.sets[0],
      isCompleted: true,
      actualRepetitions: 12,
      actualLoad: null,
      actualLoadUnit: null,
    };
    exercise.sets[2].actualLoad = 110;

    let drafts = reconcileWorkoutSetDrafts(day, {});
    expect(drafts['set-1']).toMatchObject({
      actualRepetitions: 12,
      actualLoad: null,
      actualLoadUnit: null,
    });
    expect(drafts['set-3'].actualLoad).toBe(110);

    drafts = updateWorkoutSetDraft(drafts, 'set-2', { actualLoad: 97.5 });
    drafts = reconcileWorkoutSetDrafts(day, drafts);
    expect(drafts['set-2']).toMatchObject({ actualLoad: 97.5, dirty: true });
  });

  /** TRN-029 v3: the order the choice starts in when no tap in this workout chose a unit. */
  it('starts the kg or lb choice on the coach’s unit, else the last load logged, else last time’s, else the account’s, else on neither', () => {
    const day = trainingDay();
    const workout = day.workouts[0];
    const exercise = workout.exercises[0];
    const starting = (account: 'Kilogram' | 'Pound' | null = null) =>
      startingWorkoutUnit(workout, reconcileWorkoutSetDrafts(day, {}), account);
    const logged = (
      set: ClientSetView,
      load: number | null,
      unit: 'Kilogram' | 'Pound' | null,
    ) => ({
      ...set,
      isCompleted: true,
      actualRepetitions: 8,
      actualLoad: load,
      actualLoadUnit: unit,
    });

    // The coach's unit wins over a load logged in the other one and over the account's.
    exercise.sets[0] = logged(exercise.sets[0], 225, 'Pound');
    expect(starting('Pound')).toBe('Kilogram');

    exercise.sets = [1, 2, 3, 4].map(setView).map((set) => ({
      ...set,
      prescribedLoad: null,
      prescribedLoadUnit: null,
      actualLoadUnit: null,
    }));
    // Nothing names a unit: the account's, once chosen, else neither (TRN-016).
    expect(starting()).toBeNull();
    expect(starting('Pound')).toBe('Pound');

    exercise.previousPerformance = lastTime([
      { position: 2, repetitions: 8, load: 135, loadUnit: 'Pound', rpe: 8 },
    ]);
    expect(starting('Kilogram')).toBe('Pound');

    // A load logged in this workout wins over last time’s: the last one in the sets’ order, and a set
    // logged with no load names no unit.
    exercise.sets[0] = logged(exercise.sets[0], 140, 'Pound');
    exercise.sets[2] = logged(exercise.sets[2], 60, 'Kilogram');
    exercise.sets[3] = logged(exercise.sets[3], null, null);
    expect(starting()).toBe('Kilogram');
    expect(starting('Pound')).toBe('Kilogram');
  });

  it('reads last time’s set by its position, not its place in the list', () => {
    const exercise = trainingDay().workouts[0].exercises[0];
    exercise.previousPerformance = lastTime([
      { position: 1, repetitions: 9, load: 40, loadUnit: 'Kilogram', rpe: 8 },
      { position: 3, repetitions: 6, load: 50, loadUnit: 'Kilogram', rpe: 9 },
    ]);

    expect(previousSetFor(exercise, exercise.sets[1])).toBeNull();
    expect(previousSetFor(exercise, exercise.sets[2])?.load).toBe(50);
  });

  it('applies an authoritative save only to the submitted set', () => {
    let drafts = reconcileWorkoutSetDrafts(trainingDay(), {});
    for (let index = 1; index <= 4; index += 1) {
      drafts = updateWorkoutSetDraft(drafts, `set-${index}`, {
        actualLoad: 100 + index,
        actualRepetitions: 10 + index,
      });
    }

    const submitted = snapshotWorkoutSetDraft(drafts, 'set-1')!;
    drafts = applyWorkoutSetSave(drafts, savedSet({ actualLoad: 102.5 }), submitted.revision);

    expect(drafts['set-1'].actualLoad).toBe(102.5);
    expect(drafts['set-1'].dirty).toBe(false);
    expect(drafts['set-2'].actualLoad).toBe(102);
    expect(drafts['set-3'].actualLoad).toBe(103);
    expect(drafts['set-4'].actualLoad).toBe(104);
    expect(drafts['set-2'].dirty).toBe(true);
  });

  it('retains every draft when a save fails', () => {
    let drafts = reconcileWorkoutSetDrafts(trainingDay(), {});
    drafts = updateWorkoutSetDraft(drafts, 'set-1', { actualLoad: 111 });
    const beforeRequest = drafts;

    // A rejected request never calls applyWorkoutSetSave.
    expect(drafts).toBe(beforeRequest);
    expect(drafts['set-1'].actualLoad).toBe(111);
    expect(drafts['set-1'].dirty).toBe(true);
  });

  it('ignores a response when the athlete typed newer values while it was in flight', () => {
    let drafts = reconcileWorkoutSetDrafts(trainingDay(), {});
    drafts = updateWorkoutSetDraft(drafts, 'set-1', { actualLoad: 100 });
    const submitted = snapshotWorkoutSetDraft(drafts, 'set-1')!;
    drafts = updateWorkoutSetDraft(drafts, 'set-1', { actualLoad: 105 });

    const afterResponse = applyWorkoutSetSave(
      drafts,
      savedSet({ actualLoad: 100 }),
      submitted.revision,
    );

    expect(afterResponse['set-1'].actualLoad).toBe(105);
    expect(afterResponse['set-1'].dirty).toBe(true);
  });

  it('requires an explicit unit when an unweighted prescription receives an actual load', () => {
    const withoutUnit = {
      ...snapshotWorkoutSetDraft(reconcileWorkoutSetDrafts(trainingDay(), {}), 'set-1')!,
      actualLoad: 20,
      actualLoadUnit: null,
    };

    expect(hasLoadUnitForActualLoad(withoutUnit, null)).toBe(false);
    expect(hasLoadUnitForActualLoad({ ...withoutUnit, actualLoadUnit: 'Kilogram' }, null)).toBe(
      true,
    );
    expect(hasLoadUnitForActualLoad({ ...withoutUnit, actualLoad: null }, null)).toBe(true);
  });

  /** CX01: ✓ asks "kg or lb?" exactly where the guard would refuse, and nowhere else. */
  it('says a draft wants a unit only for a load that nothing names a unit for', () => {
    const draft = {
      ...reconcileWorkoutSetDrafts(trainingDay(), {})['set-1'],
      actualLoad: 20,
      actualLoadUnit: null,
    };

    expect(wantsLoadUnit(draft, null)).toBe(true);
    // A load typed as text is a load too; 0 is a number typed.
    expect(wantsLoadUnit({ ...draft, actualLoad: '20' }, null)).toBe(true);
    expect(wantsLoadUnit({ ...draft, actualLoad: 0 }, null)).toBe(true);
    // The prescribed unit, or the draft's own, names it.
    expect(wantsLoadUnit(draft, 'Pound')).toBe(false);
    expect(wantsLoadUnit({ ...draft, actualLoadUnit: 'Kilogram' }, null)).toBe(false);
    // Reps with no load never want one, and neither does a set with no draft.
    expect(wantsLoadUnit({ ...draft, actualLoad: null }, null)).toBe(false);
    expect(wantsLoadUnit(null, null)).toBe(false);
    expect(wantsLoadUnit(undefined, null)).toBe(false);
  });

  /**
   * Audit CLIENT-1: tapping lb then kg emptied every load, marked every set edited and so blocked
   * Finish. A choice of unit is not an edit, and kilograms and pounds are never converted.
   */
  describe('the kg or lb choice', () => {
    it('restarts an untouched set in the unit chosen, not edited, and back again', () => {
      const day = trainingDay();
      const workout = day.workouts[0];
      const start = reconcileWorkoutSetDrafts(day, {});

      const pounds = withWorkoutUnit(start, workout, 'Pound');
      // The coach wrote 100 kg: in pounds the set has no load until the client types one.
      expect(pounds['set-1']).toMatchObject({
        actualLoad: null,
        actualLoadUnit: 'Pound',
        actualRepetitions: 8,
        dirty: false,
      });

      const kilograms = withWorkoutUnit(pounds, workout, 'Kilogram');
      expect(kilograms['set-1']).toMatchObject({
        actualLoad: 100,
        actualLoadUnit: 'Kilogram',
        dirty: false,
      });
    });

    it('keeps a typed load’s number and gives it the unit chosen', () => {
      const day = trainingDay();
      let drafts = reconcileWorkoutSetDrafts(day, {});
      drafts = updateWorkoutSetDraft(drafts, 'set-2', { actualLoad: 225 });
      const typed = drafts['set-2'];

      drafts = withWorkoutUnit(drafts, day.workouts[0], 'Pound');
      expect(drafts['set-2']).toMatchObject({
        actualLoad: 225,
        actualLoadUnit: 'Pound',
        dirty: true,
      });
      // A save already on its way in kilograms must not settle the draft now in pounds.
      expect(drafts['set-2'].revision).toBe(typed.revision + 1);
      // Choosing the unit it already has changes nothing.
      expect(withWorkoutUnit(drafts, day.workouts[0], 'Pound')['set-2']).toBe(drafts['set-2']);
    });

    // T5b (E12): a set logged with a load keeps its unit when edited; one logged with reps alone has no
    // unit of its own, so a load typed into it follows the workout's choice, as its caption does.
    it('leaves a logged set’s load in its own unit, and gives a load typed on a reps-only logged set the unit chosen', () => {
      const day = trainingDay();
      const sets = day.workouts[0].exercises[0].sets;
      sets[0] = {
        ...sets[0],
        isCompleted: true,
        actualRepetitions: 8,
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
      };
      sets[1] = {
        ...sets[1],
        isCompleted: true,
        actualRepetitions: 8,
        actualLoad: null,
        actualLoadUnit: null,
      };
      expect(keepsLoggedUnit(sets[0])).toBe(true);
      expect(keepsLoggedUnit(sets[1])).toBe(false);
      expect(keepsLoggedUnit(sets[2])).toBe(false);

      let drafts = reconcileWorkoutSetDrafts(day, {});
      drafts = updateWorkoutSetDraft(drafts, 'set-1', {
        actualLoad: 62.5,
        actualLoadUnit: 'Kilogram',
      });
      drafts = updateWorkoutSetDraft(drafts, 'set-2', {
        actualLoad: 20,
        actualLoadUnit: 'Kilogram',
      });
      const logged = drafts['set-1'];
      const repsOnly = drafts['set-2'];

      drafts = withWorkoutUnit(drafts, day.workouts[0], 'Pound');
      expect(drafts['set-1']).toBe(logged);
      expect(drafts['set-2']).toMatchObject({
        actualLoad: 20,
        actualLoadUnit: 'Pound',
        dirty: true,
      });
      expect(drafts['set-2'].revision).toBe(repsOnly.revision + 1);
    });

    // T5a's review: a set logged with reps alone while another set's save settles the workout's unit must
    // still be settled by its own save, so a draft with no load keeps its revision.
    it('leaves a typed draft with no load as it is, so a save on its way still settles it', () => {
      const day = trainingDay();
      let drafts = reconcileWorkoutSetDrafts(day, {});
      drafts = updateWorkoutSetDraft(drafts, 'set-2', {
        actualLoad: null,
        actualLoadUnit: null,
        actualRepetitions: 12,
        isCompleted: true,
      });
      const typed = drafts['set-2'];

      expect(withWorkoutUnit(drafts, day.workouts[0], 'Kilogram')['set-2']).toBe(typed);
    });

    it('starts from last time’s load in the unit chosen, and leaves logged sets alone', () => {
      const day = trainingDay();
      const exercise = day.workouts[0].exercises[0];
      exercise.previousPerformance = lastTime([
        { position: 1, repetitions: 9, load: 225, loadUnit: 'Pound', rpe: 8 },
        { position: 2, repetitions: 9, load: 102.5, loadUnit: 'Kilogram', rpe: 8 },
      ]);
      exercise.sets[2] = {
        ...exercise.sets[2],
        isCompleted: true,
        actualRepetitions: 8,
        actualLoad: 100,
        actualLoadUnit: 'Kilogram',
      };

      const drafts = withWorkoutUnit(reconcileWorkoutSetDrafts(day, {}), day.workouts[0], 'Pound');
      expect(drafts['set-1']).toMatchObject({ actualLoad: 225, actualLoadUnit: 'Pound' });
      // Last time's 102.5 kg is not a pound number either.
      expect(drafts['set-2']).toMatchObject({ actualLoad: null, actualLoadUnit: 'Pound' });
      expect(drafts['set-3']).toMatchObject({ actualLoad: 100, actualLoadUnit: 'Kilogram' });
    });

    it('keeps the unit chosen when the day is read again', () => {
      const day = trainingDay();
      const drafts = reconcileWorkoutSetDrafts(day, {}, new Map([['session-1', 'Pound']]));

      expect(drafts['set-1']).toMatchObject({ actualLoad: null, actualLoadUnit: 'Pound' });
      expect(reconcileWorkoutSetDrafts(day, {})['set-1']).toMatchObject({
        actualLoad: 100,
        actualLoadUnit: 'Kilogram',
      });
    });
  });

  /**
   * TRN-029 v2 (notes plan N6a, decision 22): a last time + step set counts only with the reps the
   * client did, so its reps box starts empty and ✓ asks for them; its load starts as any set's.
   */
  describe('a last time + step set', () => {
    /** Every set of the day's exercise as 10 reps, 7 kg to start and 2 kg a step. */
    function stepSets(day: ClientTrainingDayResult, changes: Partial<ClientSetView> = {}) {
      const exercise = day.workouts[0].exercises[0];
      exercise.sets = exercise.sets.map((set) => ({
        ...set,
        prescribedRepetitionsMinimum: 10,
        prescribedRepetitionsMaximum: 10,
        prescribedLoad: 7,
        loadStrategy: 'LastTimeStep' as const,
        loadStep: 2,
        prescribedTargetRpe: null,
        ...changes,
      }));
      return exercise;
    }

    it('starts its reps empty, neither the prescribed ones nor last time’s, and its load at the coach’s', () => {
      const day = trainingDay();
      stepSets(day).previousPerformance = lastTime([
        { position: 1, repetitions: 12, load: 5, loadUnit: 'Kilogram', rpe: 8 },
      ]);

      const drafts = reconcileWorkoutSetDrafts(day, {});

      for (const id of ['set-1', 'set-2', 'set-3', 'set-4']) {
        expect(drafts[id]).toMatchObject({
          actualRepetitions: null,
          actualLoad: 7,
          actualLoadUnit: 'Kilogram',
          dirty: false,
        });
      }
    });

    it('with no starting weight starts at last time’s load in its unit, else empty, and no reps', () => {
      const day = trainingDay();
      stepSets(day, { prescribedLoad: null }).previousPerformance = lastTime([
        { position: 1, repetitions: 10, load: 5, loadUnit: 'Kilogram', rpe: 8 },
        { position: 2, repetitions: 12, load: 15, loadUnit: 'Pound', rpe: 8 },
      ]);

      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(drafts['set-1']).toMatchObject({
        actualRepetitions: null,
        actualLoad: 5,
        actualLoadUnit: 'Kilogram',
      });
      // Last time's 15 lb is not a kilogram number, and set 3 has no last time: the client picks.
      for (const id of ['set-2', 'set-3']) {
        expect(drafts[id]).toMatchObject({
          actualRepetitions: null,
          actualLoad: null,
          actualLoadUnit: 'Kilogram',
        });
      }
    });

    it('keeps what was saved earlier, what was logged, and what is typed over a reload', () => {
      const day = trainingDay();
      const exercise = stepSets(day);
      exercise.sets[0] = { ...exercise.sets[0], actualRepetitions: 9, actualLoad: 7.5 };
      exercise.sets[1] = {
        ...exercise.sets[1],
        isCompleted: true,
        actualRepetitions: 10,
        actualLoad: 7,
      };

      let drafts = reconcileWorkoutSetDrafts(day, {});
      expect(drafts['set-1']).toMatchObject({ actualRepetitions: 9, actualLoad: 7.5 });
      expect(drafts['set-2']).toMatchObject({
        actualRepetitions: 10,
        actualLoad: 7,
        isCompleted: true,
      });

      drafts = updateWorkoutSetDraft(drafts, 'set-3', { actualLoad: 8 });
      drafts = updateWorkoutSetDraft(drafts, 'set-4', { actualRepetitions: 11 });
      drafts = reconcileWorkoutSetDrafts(day, drafts);
      expect(drafts['set-3']).toMatchObject({
        actualLoad: 8,
        actualRepetitions: null,
        dirty: true,
      });
      expect(drafts['set-4']).toMatchObject({ actualLoad: 7, actualRepetitions: 11, dirty: true });
    });

    it('keeps its reps empty through the kg or lb choice', () => {
      const day = trainingDay();
      stepSets(day);
      const workout = day.workouts[0];

      const pounds = withWorkoutUnit(reconcileWorkoutSetDrafts(day, {}), workout, 'Pound');
      expect(pounds['set-1']).toMatchObject({
        actualRepetitions: null,
        actualLoad: null,
        actualLoadUnit: 'Pound',
        dirty: false,
      });

      const kilograms = withWorkoutUnit(pounds, workout, 'Kilogram');
      expect(kilograms['set-1']).toMatchObject({
        actualRepetitions: null,
        actualLoad: 7,
        actualLoadUnit: 'Kilogram',
        dirty: false,
      });
    });

    it('asks for the reps on a step set alone, and takes 0 as typed', () => {
      const step = { loadStrategy: 'LastTimeStep' } as const;
      const missing = (actualRepetitions: unknown) =>
        repsMissing(step, {
          actualRepetitions: actualRepetitions as ClientSetView['actualRepetitions'],
        });

      expect(
        [null, undefined, '', '  ', Number.NaN, Number.POSITIVE_INFINITY].map(missing),
      ).toEqual([true, true, true, true, true, true]);
      // The − stepper on an empty box writes 0, which counts as reps done (decision 22).
      expect([0, '0', 10, '10', 7.5].map(missing)).toEqual([false, false, false, false, false]);
      expect(repsMissing(step, null)).toBe(true);
      // Every other set logs with its reps or without them, as before; a workout started before
      // N6a has no weight choice, and a mocked set may lack the field.
      for (const loadStrategy of [
        'None',
        'Direct',
        'PercentageWorkingMax',
        'RpeBasedEpley',
        'RpeChart',
        null,
      ] as const) {
        expect(repsMissing({ loadStrategy }, { actualRepetitions: null })).toBe(false);
        expect(startsWithoutReps({ loadStrategy })).toBe(false);
      }
      expect(startsWithoutReps({} as Pick<ClientSetView, 'loadStrategy'>)).toBe(false);
      expect(startsWithoutReps(step)).toBe(true);
    });
  });

  describe('effort', () => {
    it('sends RPE or reps left, never both, RPE first (STR-003)', () => {
      const snapshot = snapshotWorkoutSetDraft(
        reconcileWorkoutSetDrafts(trainingDay(), {}),
        'set-1',
      )!;

      expect(
        toRecordSetRequest({ ...snapshot, actualRpe: 8, actualRir: 2 }, 'Kilogram', 4),
      ).toMatchObject({
        rpe: 8,
        rir: null,
      });
      expect(
        toRecordSetRequest({ ...snapshot, actualRpe: null, actualRir: 1.5 }, 'Kilogram', 4),
      ).toMatchObject({
        rpe: null,
        rir: 1.5,
      });
    });

    it('finds the number the server would refuse before it is sent (STR-004)', () => {
      const effort = (actualRpe: number | null, actualRir: number | null) =>
        effortOutOfRange({ actualRpe, actualRir });

      expect([effort(8.5, null), effort(5, null), effort(10, null)]).toEqual([null, null, null]);
      expect([effort(8.3, null), effort(11, null), effort(4.5, null)]).toEqual([
        'rpe',
        'rpe',
        'rpe',
      ]);
      expect([effort(null, 0), effort(null, 1.5), effort(null, 5)]).toEqual([null, null, null]);
      expect([effort(null, 6), effort(null, 0.3), effort(null, -1)]).toEqual(['rir', 'rir', 'rir']);
      // The reps left a saved set reads back from its RPE are never checked over it.
      expect(effort(8, 7)).toBeNull();
      expect(effort(null, null)).toBeNull();
    });
  });

  /**
   * Trainee fix plan T5a (TRN-029, TRN-033): with nothing prescribed and nothing last time, a set of
   * one's own starts from the set logged above it and says so; ✓ asks for something typed, and asks
   * before a load far above last time.
   */
  describe('a set of one’s own (trainee fix plan T5a)', () => {
    const LOGGED_60_X_8 = loggedOwnSetView({
      performanceId: 'own-set-1',
      actualRepetitions: 8,
      actualLoad: 60,
    });
    const second = () => ownSetView({ performanceId: 'own-set-2', position: 2 });

    it('starts a set last time has nothing for from the nearest set logged above it', () => {
      const day = ownDay([
        LOGGED_60_X_8,
        // Logged with neither reps nor a weight: nothing to start from.
        loggedOwnSetView({
          performanceId: 'own-set-2',
          position: 2,
          actualRepetitions: null,
          actualLoad: null,
          actualLoadUnit: null,
        }),
        // Saved but not logged: what it holds is never copied.
        ownSetView({
          performanceId: 'own-set-3',
          position: 3,
          actualRepetitions: 12,
          actualLoad: 70,
          actualLoadUnit: 'Kilogram',
        }),
        ownSetView({ performanceId: 'own-set-4', position: 4 }),
      ]);

      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(drafts['own-set-4']).toMatchObject({
        actualRepetitions: 8,
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
        dirty: false,
      });
      // The first set has nothing above it: empty, as before.
      expect(reconcileWorkoutSetDrafts(ownDay([ownSetView()]), {})['own-set-1']).toMatchObject({
        actualRepetitions: null,
        actualLoad: null,
        actualLoadUnit: null,
      });
    });

    it('copies the load only in the workout’s unit, and the reps in either', () => {
      const day = ownDay([LOGGED_60_X_8, second()]);
      const workout = day.workouts[0];

      expect(
        reconcileWorkoutSetDrafts(day, {}, new Map([['own-1', 'Kilogram']]))['own-set-2'],
      ).toMatchObject({ actualRepetitions: 8, actualLoad: 60, actualLoadUnit: 'Kilogram' });
      // Kilograms are never pounds: in lb the set keeps the reps and waits for a weight.
      expect(
        reconcileWorkoutSetDrafts(day, {}, new Map([['own-1', 'Pound']]))['own-set-2'],
      ).toMatchObject({
        actualRepetitions: 8,
        actualLoad: null,
        actualLoadUnit: 'Pound',
        dirty: false,
      });
      // The kg or lb choice restarts it by the same rule, and back again.
      const pounds = withWorkoutUnit(reconcileWorkoutSetDrafts(day, {}), workout, 'Pound');
      expect(pounds['own-set-2']).toMatchObject({
        actualRepetitions: 8,
        actualLoad: null,
        actualLoadUnit: 'Pound',
        dirty: false,
      });
      expect(withWorkoutUnit(pounds, workout, 'Kilogram')['own-set-2']).toMatchObject({
        actualRepetitions: 8,
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
        dirty: false,
      });
    });

    it('keeps last time at a set’s position over the set above', () => {
      const day = ownDay(
        [LOGGED_60_X_8, second(), ownSetView({ performanceId: 'own-set-3', position: 3 })],
        lastTime([
          { position: 1, repetitions: 10, load: 50, loadUnit: 'Kilogram', rpe: null },
          { position: 2, repetitions: 6, load: 55, loadUnit: 'Kilogram', rpe: null },
        ]),
      );

      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(drafts['own-set-2']).toMatchObject({ actualRepetitions: 6, actualLoad: 55 });
      // Last time had no third set: the one logged above, never set 2's untouched boxes.
      expect(drafts['own-set-3']).toMatchObject({ actualRepetitions: 8, actualLoad: 60 });
    });

    it('leaves a program’s set with nothing prescribed and no last time empty, whatever is logged above it', () => {
      const day = trainingDay();
      const exercise = day.workouts[0].exercises[0];
      exercise.sets = exercise.sets.map((set) => ({
        ...set,
        prescribedLoad: null,
        prescribedLoadUnit: null,
        prescribedRepetitionsMinimum: null,
        prescribedRepetitionsMaximum: null,
        actualLoadUnit: null,
      }));
      exercise.sets[0] = {
        ...exercise.sets[0],
        isCompleted: true,
        actualRepetitions: 8,
        actualLoad: 60,
        actualLoadUnit: 'Kilogram',
      };

      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(drafts['set-2']).toMatchObject({
        actualRepetitions: null,
        actualLoad: null,
        actualLoadUnit: null,
      });
    });

    it('names the set above whose logged numbers a set holds, until a number differs (copiedSetNumber)', () => {
      const day = ownDay([LOGGED_60_X_8, second()]);
      const workout = day.workouts[0];
      const exercise = workout.exercises[0];
      const [first, next] = exercise.sets;
      const drafts = reconcileWorkoutSetDrafts(day, {});
      const copied = (now: WorkoutSetDrafts, on: ClientWorkoutView = workout) =>
        copiedSetNumber(on, exercise, next, now['own-set-2']);
      const typed = (changes: Parameters<typeof updateWorkoutSetDraft>[2]) =>
        copied(updateWorkoutSetDraft(drafts, 'own-set-2', changes));

      expect(copied(drafts)).toBe(1);
      // The API's strings are the same numbers.
      expect(typed({ actualRepetitions: '8', actualLoad: '60' })).toBe(1);
      // A number typed differently, a weight taken away, or the same weight in the other unit, is no copy.
      expect(typed({ actualRepetitions: 6 })).toBeNull();
      expect(typed({ actualLoad: 62.5 })).toBeNull();
      expect(typed({ actualLoad: null })).toBeNull();
      expect(typed({ actualLoadUnit: 'Pound' })).toBeNull();
      // A logged set, a finished workout, a program's workout and a set with no draft say last time.
      expect(copiedSetNumber(workout, exercise, first, drafts['own-set-1'])).toBeNull();
      expect(copied(drafts, { ...workout, status: 'Completed' })).toBeNull();
      expect(copied(drafts, { ...workout, own: false } as ClientWorkoutView)).toBeNull();
      expect(copiedSetNumber(workout, exercise, next, null)).toBeNull();
    });

    it('says the copy of a set logged with no weight while the weight stays empty, and never over last time', () => {
      const bodyweight = ownDay([
        loggedOwnSetView({ actualRepetitions: 12, actualLoad: null, actualLoadUnit: null }),
        second(),
      ]);
      const workout = bodyweight.workouts[0];
      const exercise = workout.exercises[0];
      const drafts = reconcileWorkoutSetDrafts(bodyweight, {});

      expect(drafts['own-set-2']).toMatchObject({ actualRepetitions: 12, actualLoad: null });
      expect(copiedSetNumber(workout, exercise, exercise.sets[1], drafts['own-set-2'])).toBe(1);
      expect(
        copiedSetNumber(
          workout,
          exercise,
          exercise.sets[1],
          updateWorkoutSetDraft(drafts, 'own-set-2', { actualLoad: 20 })['own-set-2'],
        ),
      ).toBeNull();

      // Last time has this set: its line is last time's, even where the numbers match the set above.
      const remembered = ownDay(
        [LOGGED_60_X_8, second()],
        lastTime([{ position: 2, repetitions: 8, load: 60, loadUnit: 'Kilogram', rpe: null }]),
      );
      const rememberedExercise = remembered.workouts[0].exercises[0];
      expect(
        copiedSetNumber(
          remembered.workouts[0],
          rememberedExercise,
          rememberedExercise.sets[1],
          reconcileWorkoutSetDrafts(remembered, {})['own-set-2'],
        ),
      ).toBeNull();
    });

    it('finds a set with neither reps nor a weight typed, 0 counting as typed (nothingTyped)', () => {
      const typed = (actualRepetitions: unknown, actualLoad: unknown) =>
        nothingTyped({
          actualRepetitions: actualRepetitions as ClientSetView['actualRepetitions'],
          actualLoad: actualLoad as ClientSetView['actualLoad'],
        });

      expect(nothingTyped(null)).toBe(true);
      expect(nothingTyped(undefined)).toBe(true);
      expect(
        [
          typed(null, null),
          typed('', ''),
          typed(undefined, undefined),
          typed('  ', null),
          typed(Number.NaN, ''),
        ],
        'blank',
      ).toEqual([true, true, true, true, true]);
      // A weight alone or reps alone logs; the − stepper's 0 is typed.
      expect(
        [
          typed(0, null),
          typed(null, 0),
          typed('0', ''),
          typed(8, null),
          typed(null, 20),
          typed('', '22.5'),
        ],
        'typed',
      ).toEqual([false, false, false, false, false, false]);
    });

    describe('a load far above last time (farAboveLastTime)', () => {
      /** Goblet squat, last time as given, with the sets of this workout given. */
      const exerciseWith = (
        previous: PreviousExercisePerformanceView | null,
        sets: OwnWorkoutSetView[] = [ownSetView()],
      ): ClientExerciseView => ownDay(sets, previous).workouts[0].exercises[0];
      const far = (
        exercise: ClientExerciseView,
        actualLoad: number | string | null,
        actualLoadUnit: TrainingLoadUnit | null = 'Kilogram',
      ) => farAboveLastTime(exercise, { actualLoad, actualLoadUnit });
      const at = (load: number | null, loadUnit: TrainingLoadUnit | null = 'Kilogram') =>
        lastTime([{ position: 1, repetitions: 5, load, loadUnit, rpe: null }]);

      it('asks past twice last time’s heaviest set and at least 10 kg above it', () => {
        const squat = exerciseWith(at(80));

        expect(far(squat, 800)).toEqual({ load: 800, heaviest: 80, unit: 'Kilogram' });
        expect(far(squat, '161')).toEqual({ load: 161, heaviest: 80, unit: 'Kilogram' });
        // Twice is not more than twice.
        expect(far(squat, 160)).toBeNull();
        expect(far(squat, 150)).toBeNull();
        // Over twice a light weight, but under 10 kg above it: 13 kg after 4 kg is no slip.
        const light = exerciseWith(at(4));
        expect(far(light, 13)).toBeNull();
        expect(far(light, 14)).toEqual({ load: 14, heaviest: 4, unit: 'Kilogram' });
      });

      it('asks in lb from 20 lb above, in the load’s own unit, and never across units', () => {
        const pounds = exerciseWith(at(10, 'Pound'));

        expect(far(pounds, 29, 'Pound')).toBeNull();
        expect(far(pounds, 30, 'Pound')).toEqual({ load: 30, heaviest: 10, unit: 'Pound' });
        // Nothing is converted: last time's 80 kg says nothing of 800 lb, nor its 10 lb of 800 kg.
        expect(far(exerciseWith(at(80)), 800, 'Pound')).toBeNull();
        expect(far(pounds, 800, 'Kilogram')).toBeNull();
      });

      it('asks nothing with no weight last time, nor with no load or no unit in the box', () => {
        expect(far(exerciseWith(null), 800)).toBeNull();
        expect(far(exerciseWith(at(0)), 800)).toBeNull();
        expect(far(exerciseWith(at(null, null)), 800)).toBeNull();
        const squat = exerciseWith(at(80));
        expect(far(squat, 800, null)).toBeNull();
        expect(far(squat, null)).toBeNull();
        expect(far(squat, '')).toBeNull();
        expect(farAboveLastTime(squat, null)).toBeNull();
      });

      it('reads last time’s heaviest set, else its best load in the same unit when it has no sets', () => {
        const two = exerciseWith(
          lastTime([
            { position: 1, repetitions: 8, load: 60, loadUnit: 'Kilogram', rpe: null },
            { position: 2, repetitions: 5, load: 80, loadUnit: 'Kilogram', rpe: null },
          ]),
        );
        // 150 kg is over twice the 60 kg set, not the heaviest.
        expect(far(two, 150)).toBeNull();
        expect(far(two, 170)).toEqual({ load: 170, heaviest: 80, unit: 'Kilogram' });

        const best = (sets: PreviousSetPerformanceView[] | null, unit: TrainingLoadUnit) =>
          exerciseWith({ date: '2026-11-10', bestLoad: 80, unit, repetitions: 5, rpe: null, sets });
        expect(far(best([], 'Kilogram'), 800)).toEqual({
          load: 800,
          heaviest: 80,
          unit: 'Kilogram',
        });
        expect(far(best(null, 'Kilogram'), 800)).toEqual({
          load: 800,
          heaviest: 80,
          unit: 'Kilogram',
        });
        expect(far(best([], 'Pound'), 800)).toBeNull();
      });

      it('asks once: nothing when a set logged on the exercise in this workout holds that load or more', () => {
        const after = (set: OwnWorkoutSetView) =>
          exerciseWith(at(80), [set, ownSetView({ performanceId: 'own-set-2', position: 2 })]);
        const logged = (actualLoad: number, actualLoadUnit: TrainingLoadUnit = 'Kilogram') =>
          after(loggedOwnSetView({ actualRepetitions: 5, actualLoad, actualLoadUnit }));

        expect(far(logged(800), 800)).toBeNull();
        expect(far(logged(800), 700)).toBeNull();
        expect(far(logged(800), 900)).toEqual({ load: 900, heaviest: 80, unit: 'Kilogram' });
        // 800 lb logged says nothing of 800 kg, and a set not logged has said nothing yet.
        expect(far(logged(800, 'Pound'), 800)).toEqual({
          load: 800,
          heaviest: 80,
          unit: 'Kilogram',
        });
        expect(
          far(after(ownSetView({ actualLoad: 800, actualLoadUnit: 'Kilogram' })), 800),
        ).toEqual({ load: 800, heaviest: 80, unit: 'Kilogram' });
      });
    });
  });

  describe('a guided set of a coach’s workout (PrescriptionThenLastTime v4, trainee fix plan CX11b2)', () => {
    const coachDay = (view = coachWorkoutView()): ClientTrainingDayResult => ({
      isAllowed: true,
      accessReason: 'Granted',
      localDate: '2026-11-13',
      workouts: [ownWorkoutAsPlayed(view)],
    });
    /** Day A with Goblet squat's sets as given: the guide holds three, a warm-up of 10 and two of 10–12. */
    const withGobletSets = (sets: OwnWorkoutSetView[]) => {
      const view = coachWorkoutView();
      return coachDay({ ...view, exercises: [{ ...view.exercises[0], sets }, view.exercises[1]] });
    };

    it('starts its reps at the guide’s lowest, and never takes the guide’s typed weight or unit', () => {
      const day = coachDay();
      const drafts = reconcileWorkoutSetDrafts(day, {});

      // Nothing done before: the guide's reps, no weight and no unit.
      expect(drafts['coach-goblet-set-1']).toMatchObject({
        actualRepetitions: 10,
        actualLoad: null,
        actualLoadUnit: null,
        dirty: false,
      });
      expect(drafts['coach-goblet-set-2']).toMatchObject({
        actualRepetitions: 10,
        actualLoad: null,
        actualLoadUnit: null,
        dirty: false,
      });
      // Dumbbell row's guide types 12 kg: it is read as words, never the box's weight or the workout's unit.
      expect(drafts['coach-row-set-1']).toMatchObject({
        actualRepetitions: 8,
        actualLoad: null,
        actualLoadUnit: null,
      });
      expect(startingWorkoutUnit(day.workouts[0], drafts)).toBeNull();
    });

    it('starts its weight from last time in the workout’s unit, the reps still the guide’s', () => {
      const view = coachWorkoutView();
      const day = coachDay({
        ...view,
        exercises: [
          {
            ...view.exercises[0],
            previousPerformance: lastTime([
              { position: 2, repetitions: 12, load: 20, loadUnit: 'Kilogram', rpe: null },
            ]),
          },
          view.exercises[1],
        ],
      });
      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(drafts['coach-goblet-set-2']).toMatchObject({
        actualRepetitions: 10,
        actualLoad: 20,
        actualLoadUnit: 'Kilogram',
      });
      // In pounds, last time's kilograms bring no weight; the guide's reps stay.
      expect(withWorkoutUnit(drafts, day.workouts[0], 'Pound')['coach-goblet-set-2']).toMatchObject(
        { actualRepetitions: 10, actualLoad: null, actualLoadUnit: 'Pound', dirty: false },
      );
    });

    it('takes the set above’s weight, says "Same as set 1" only while the boxes hold its numbers, and a set beyond the guide starts as T5a’s', () => {
      const sets = (firstReps: number) => [
        loggedOwnSetView({
          performanceId: 'coach-goblet-set-1',
          position: 1,
          actualRepetitions: firstReps,
          actualLoad: 16,
        }),
        ownSetView({ performanceId: 'coach-goblet-set-2', position: 2 }),
        ownSetView({ performanceId: 'coach-goblet-set-3', position: 3 }),
        // A fourth set added in the player: beyond the guide.
        ownSetView({ performanceId: 'coach-goblet-set-4', position: 4 }),
      ];
      const same = withGobletSets(sets(10));
      const sameDrafts = reconcileWorkoutSetDrafts(same, {});
      const workout = same.workouts[0];
      const goblet = workout.exercises[0];

      expect(sameDrafts['coach-goblet-set-2']).toMatchObject({
        actualRepetitions: 10,
        actualLoad: 16,
        actualLoadUnit: 'Kilogram',
      });
      expect(
        copiedSetNumber(workout, goblet, goblet.sets[1], sameDrafts['coach-goblet-set-2']),
      ).toBe(1);

      const more = withGobletSets(sets(12));
      const moreDrafts = reconcileWorkoutSetDrafts(more, {});
      const moreGoblet = more.workouts[0].exercises[0];
      // The guide's 10 against set 1's 12: the boxes hold other numbers, so they say so no more.
      expect(moreDrafts['coach-goblet-set-3']).toMatchObject({
        actualRepetitions: 10,
        actualLoad: 16,
      });
      expect(
        copiedSetNumber(
          more.workouts[0],
          moreGoblet,
          moreGoblet.sets[2],
          moreDrafts['coach-goblet-set-3'],
        ),
      ).toBeNull();
      // Beyond the guide a set starts from the set logged above it, reps and weight.
      expect(moreDrafts['coach-goblet-set-4']).toMatchObject({
        actualRepetitions: 12,
        actualLoad: 16,
        actualLoadUnit: 'Kilogram',
      });
    });

    it('keeps typed reps over the guide: its starting reps are never counted as typed', () => {
      const day = coachDay();
      const typed = updateWorkoutSetDraft(
        reconcileWorkoutSetDrafts(day, {}),
        'coach-goblet-set-2',
        {
          actualRepetitions: 12,
        },
      );

      expect(reconcileWorkoutSetDrafts(day, typed)['coach-goblet-set-2']).toMatchObject({
        actualRepetitions: 12,
        dirty: true,
      });
      expect(reconcileWorkoutSetDrafts(day, {})['coach-goblet-set-3'].dirty).toBe(false);
    });
  });

  describe('a hold and cardio of one’s own (the trainee fix plan’s CX36b1, TRN-055)', () => {
    /** Plank held in seconds, or a treadmill walk in minutes, with the sets and last time given. */
    function timedDay(
      loggedAs: SetLogging,
      sets: OwnWorkoutSetView[],
      previousPerformance: PreviousExercisePerformanceView | null = null,
    ): ClientTrainingDayResult {
      return {
        isAllowed: true,
        accessReason: 'Granted',
        localDate: '2026-12-13',
        workouts: [
          ownWorkoutAsPlayed(
            ownWorkoutView({
              exercises: [
                ownExerciseView({
                  exerciseName: loggedAs === 'Minutes' ? 'Treadmill walk' : 'Plank',
                  loggedAs,
                  previousPerformance,
                  sets,
                }),
              ],
            }),
          ),
        ],
      };
    }
    const heldSet = (overrides: Partial<OwnWorkoutSetView> = {}) =>
      loggedOwnSetView({
        actualRepetitions: null,
        actualLoad: null,
        actualLoadUnit: null,
        actualDurationSeconds: 45,
        ...overrides,
      });
    const snapshotOf = (drafts: WorkoutSetDrafts, id: string) =>
      snapshotWorkoutSetDraft(drafts, id)!;

    it('sends a hold’s seconds with its weight and effort and never reps, and cardio’s minutes as seconds alone', () => {
      const hold = updateWorkoutSetDraft(
        reconcileWorkoutSetDrafts(timedDay('Seconds', [ownSetView()]), {}),
        'own-set-1',
        {
          actualDurationSeconds: 45,
          actualLoad: 10,
          actualLoadUnit: 'Kilogram',
          actualRpe: 8,
          // Nothing the hold's boxes show could hold reps; a stray one is never sent.
          actualRepetitions: 12,
          isCompleted: true,
        },
      );
      expect(toRecordSetRequest(snapshotOf(hold, 'own-set-1'), null, 5, 'Seconds')).toEqual({
        repetitions: null,
        load: 10,
        loadUnit: 'Kilogram',
        rpe: 8,
        rir: null,
        isCompleted: true,
        clientNote: null,
        version: 5,
        durationSeconds: 45,
      });

      // The minutes box keeps 25 minutes as 1,500 seconds; cardio sends no weight, unit or effort.
      const walk = updateWorkoutSetDraft(
        reconcileWorkoutSetDrafts(timedDay('Minutes', [ownSetView()]), {}),
        'own-set-1',
        {
          actualDurationSeconds: 25 * 60,
          actualLoad: 5,
          actualLoadUnit: 'Kilogram',
          actualRpe: 7,
          actualRir: 2,
          clientNote: ' Incline 8. ',
          isCompleted: true,
        },
      );
      expect(toRecordSetRequest(snapshotOf(walk, 'own-set-1'), null, 6, 'Minutes')).toEqual({
        repetitions: null,
        load: null,
        loadUnit: null,
        rpe: null,
        rir: null,
        isCompleted: true,
        clientNote: 'Incline 8.',
        version: 6,
        durationSeconds: 1500,
      });

      // A set of reps sends exactly what it sent before: no time at all.
      const reps = toRecordSetRequest(
        snapshotOf(reconcileWorkoutSetDrafts(ownDay([LOGGED_24_X_10()]), {}), 'own-set-1'),
        null,
        7,
      );
      expect('durationSeconds' in reps).toBe(false);
    });

    it('asks each way for its own value: reps or a weight, the seconds, the minutes', () => {
      const empty = { actualRepetitions: null, actualLoad: null, actualDurationSeconds: null };
      expect(nothingTyped(empty)).toBe(true);
      expect(nothingTyped({ ...empty, actualLoad: 20 })).toBe(false);
      // A weight alone is no hold: the seconds are asked for.
      expect(nothingTyped({ ...empty, actualLoad: 20 }, 'Seconds')).toBe(true);
      expect(nothingTyped({ ...empty, actualDurationSeconds: 45 }, 'Seconds')).toBe(false);
      expect(nothingTyped({ ...empty, actualDurationSeconds: '' }, 'Minutes')).toBe(true);
      expect(nothingTyped({ ...empty, actualDurationSeconds: 1500 }, 'Minutes')).toBe(false);
      // A time typed on a set of reps is no reps.
      expect(nothingTyped({ ...empty, actualDurationSeconds: 45 })).toBe(true);
    });

    it('says a time the server would refuse before the round trip', () => {
      expect(timeOutOfRange({ actualDurationSeconds: null }, 'Seconds')).toBe(false);
      expect(timeOutOfRange({ actualDurationSeconds: 1 }, 'Seconds')).toBe(false);
      expect(timeOutOfRange({ actualDurationSeconds: 3600 }, 'Seconds')).toBe(false);
      expect(timeOutOfRange({ actualDurationSeconds: 0 }, 'Seconds')).toBe(true);
      expect(timeOutOfRange({ actualDurationSeconds: 3601 }, 'Seconds')).toBe(true);
      expect(timeOutOfRange({ actualDurationSeconds: 45.5 }, 'Seconds')).toBe(true);
      expect(timeOutOfRange({ actualDurationSeconds: 60 }, 'Minutes')).toBe(false);
      expect(timeOutOfRange({ actualDurationSeconds: 36_000 }, 'Minutes')).toBe(false);
      expect(timeOutOfRange({ actualDurationSeconds: 90 }, 'Minutes')).toBe(true);
      expect(timeOutOfRange({ actualDurationSeconds: 36_060 }, 'Minutes')).toBe(true);
      expect(timeOutOfRange({ actualDurationSeconds: 3601 }, 'Reps')).toBe(false);
    });

    it('starts a timed set from last time’s same set, else the set logged above, never with reps', () => {
      const day = timedDay(
        'Seconds',
        [
          heldSet({ actualDurationSeconds: 50, actualLoad: 10, actualLoadUnit: 'Kilogram' }),
          ownSetView({ performanceId: 'own-set-2', position: 2 }),
          ownSetView({ performanceId: 'own-set-3', position: 3 }),
        ],
        {
          ...lastTime([
            {
              position: 2,
              repetitions: null,
              load: 5,
              loadUnit: 'Kilogram',
              rpe: null,
              durationSeconds: 40,
            },
          ]),
          durationSeconds: 40,
        },
      );

      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(drafts['own-set-2']).toMatchObject({
        actualDurationSeconds: 40,
        actualLoad: 5,
        actualRepetitions: null,
      });
      // Last time had no third set: the hold logged above.
      expect(drafts['own-set-3']).toMatchObject({
        actualDurationSeconds: 50,
        actualLoad: 10,
        actualLoadUnit: 'Kilogram',
        actualRepetitions: null,
      });

      // A walk starts from the walk above, with no weight.
      const walk = reconcileWorkoutSetDrafts(
        timedDay('Minutes', [
          heldSet({ actualDurationSeconds: 1500 }),
          ownSetView({ performanceId: 'own-set-2', position: 2 }),
        ]),
        {},
      );
      expect(walk['own-set-2']).toMatchObject({ actualDurationSeconds: 1500, actualLoad: null });
    });

    it('says “Same as set 1” only while the time, and the weight, are the set above’s', () => {
      const day = timedDay('Seconds', [
        heldSet(),
        ownSetView({ performanceId: 'own-set-2', position: 2 }),
      ]);
      const workout = day.workouts[0];
      const exercise = workout.exercises[0];
      const drafts = reconcileWorkoutSetDrafts(day, {});

      expect(copiedSetNumber(workout, exercise, exercise.sets[1], drafts['own-set-2'])).toBe(1);
      const longer = updateWorkoutSetDraft(drafts, 'own-set-2', { actualDurationSeconds: 60 });
      expect(copiedSetNumber(workout, exercise, exercise.sets[1], longer['own-set-2'])).toBeNull();
    });

    it('takes the saved time into the draft and into the day', () => {
      const day = timedDay('Seconds', [ownSetView()]);
      const typed = updateWorkoutSetDraft(reconcileWorkoutSetDrafts(day, {}), 'own-set-1', {
        actualDurationSeconds: 45,
      });
      const save: WorkoutSetSaveView = {
        workoutExecutionId: 'own-1',
        executionVersion: 6,
        setPerformanceId: 'own-set-1',
        actualRepetitions: null,
        actualLoad: null,
        actualLoadUnit: null,
        actualRpe: null,
        actualRir: null,
        isCompleted: true,
        clientNote: null,
        actualDurationSeconds: 45,
      };

      expect(
        applyWorkoutSetSave(typed, save, typed['own-set-1'].revision)['own-set-1'],
      ).toMatchObject({ actualDurationSeconds: 45, isCompleted: true, dirty: false });
      expect(applyWorkoutSetSaveToDay(day, save).workouts[0].exercises[0].sets[0]).toMatchObject({
        actualDurationSeconds: 45,
        isCompleted: true,
      });
    });
  });
});

/** Goblet squat's first set as logged: 24 kg × 10. */
function LOGGED_24_X_10(): OwnWorkoutSetView {
  return loggedOwnSetView();
}

/** A workout of one's own (TRN-033) as the player holds it: Goblet squat with the sets given. */
function ownDay(
  sets: OwnWorkoutSetView[],
  previousPerformance: PreviousExercisePerformanceView | null = null,
): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: '2026-11-13',
    workouts: [
      ownWorkoutAsPlayed(
        ownWorkoutView({ exercises: [ownExerciseView({ previousPerformance, sets })] }),
      ),
    ],
  };
}

function trainingDay(): ClientTrainingDayResult {
  return {
    isAllowed: true,
    accessReason: 'Allowed',
    localDate: '2026-08-21',
    workouts: [
      {
        sessionId: 'session-1',
        mesocycleId: 'mesocycle-1',
        workoutExecutionId: 'workout-1',
        name: 'Session',
        coachNotes: null,
        status: 'InProgress',
        exercises: [
          {
            prescriptionId: 'exercise-prescription-1',
            performanceId: 'exercise-performance-1',
            prescribedExerciseId: 'exercise-1',
            prescribedExerciseName: 'Squat',
            actualExerciseId: 'exercise-1',
            actualExerciseName: 'Squat',
            wasSubstituted: false,
            modificationPolicy: 'Locked',
            alternatives: [],
            coachNotes: null,
            mediaAssetIds: [],
            previousPerformance: null,
            sets: [1, 2, 3, 4].map(setView),
          },
        ],
        notes: [],
        executionVersion: 1,
      },
    ],
  };
}

function setView(index: number): ClientSetView {
  return {
    prescriptionId: `prescription-${index}`,
    performanceId: `set-${index}`,
    position: index,
    setType: 'Normal',
    prescribedRepetitionsMinimum: 8,
    prescribedRepetitionsMaximum: 10,
    prescribedLoad: 100,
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
    actualLoadUnit: 'Kilogram',
    actualRpe: null,
    actualRir: null,
    isCompleted: false,
    clientNote: null,
  };
}

function lastTime(sets: PreviousSetPerformanceView[]): PreviousExercisePerformanceView {
  return {
    date: '2026-08-19',
    bestLoad: null,
    unit: null,
    repetitions: null,
    rpe: null,
    sets,
  };
}

function savedSet(overrides: Partial<WorkoutSetSaveView> = {}): WorkoutSetSaveView {
  return {
    workoutExecutionId: 'workout-1',
    executionVersion: 2,
    setPerformanceId: 'set-1',
    actualRepetitions: 11,
    actualLoad: 101,
    actualLoadUnit: 'Kilogram',
    actualRpe: 8,
    actualRir: null,
    isCompleted: true,
    clientNote: null,
    ...overrides,
  };
}
