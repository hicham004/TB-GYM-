import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import type { ClientWorkoutView } from '../../core/api/generated';
import {
  coachSourceView,
  coachWorkoutView,
  gobletGuideView,
  loggedOwnSetView,
  ownExerciseView,
  ownSetView,
  ownWorkoutNote,
  ownWorkoutView,
  poolExercise,
} from '../../../testing/own-workout-fixtures';
import {
  changeRefusalWords,
  coachWorkoutSource,
  discardRefusalWords,
  exerciseGuide,
  exerciseHasNote,
  isOwnWorkout,
  landingExerciseIndex,
  OWN_EXERCISE_LIMIT,
  OWN_SET_LIMIT,
  ownExerciseEquipment,
  ownRefusal,
  ownTrainingClosedWords,
  ownWorkoutAsPlayed,
  poolExerciseDetail,
  poolMuscleLabel,
  setGuide,
  shownWorkoutName,
  startRefusalWords,
} from './own-workout.models';
import { trainingReadAccessLabel } from './training-read.models';
import { setLoggingOf } from './workout-set-drafts';

/** A refusal of N9b2's routes as the API sends it: a 409 carries its code and the server's sentence. */
function refused(status: number, code?: string, message?: string): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: code === undefined ? null : { code, message },
  });
}

const CHANGE_FALLBACK = 'The set couldn’t be added. Try again.';

describe('a workout of one’s own in the player (notes plan N9b3, TRN-033)', () => {
  it('plays as a workout with nothing prescribed, keyed by its own id', () => {
    const lastTime = {
      date: '2026-11-10',
      bestLoad: 24,
      unit: 'Kilogram' as const,
      repetitions: 10,
      rpe: null,
      sets: [{ position: 1, repetitions: 10, load: 24, loadUnit: 'Kilogram' as const, rpe: null }],
    };
    const view = ownWorkoutView({
      notes: [ownWorkoutNote('Short on time today.')],
      exercises: [
        ownExerciseView({
          mediaAssetIds: ['m-goblet-video'],
          previousPerformance: lastTime,
          // How to do it, as the pool reads it now (trainee fix plan T7).
          instructions: 'Hold the bell at the chest.\nSit between the heels.',
          sets: [
            loggedOwnSetView({
              actualRpe: 8,
              actualRir: 2,
              clientNote: 'Felt easy.',
            }),
          ],
        }),
      ],
    });

    expect(ownWorkoutAsPlayed(view)).toEqual({
      own: true,
      sourceRoutineId: null,
      // No session behind it, so no guide (CX11b2).
      source: null,
      guides: {},
      // A read from before CX36a2 says nothing of the equipment: no plates, no added weight.
      equipment: { 'own-exercise-1': { takesPlates: false, bodyweight: false } },
      sessionId: 'own-1',
      mesocycleId: '',
      workoutExecutionId: 'own-1',
      name: 'Workout',
      coachNotes: null,
      status: 'InProgress',
      executionVersion: 5,
      startedAtUtc: '2026-11-13T07:00:00Z',
      durationSeconds: null,
      notes: [ownWorkoutNote('Short on time today.')],
      exercises: [
        {
          prescriptionId: 'own-exercise-1',
          performanceId: 'own-exercise-1',
          prescribedExerciseId: 'pool-goblet-squat',
          prescribedExerciseName: 'Goblet squat',
          actualExerciseId: 'pool-goblet-squat',
          actualExerciseName: 'Goblet squat',
          wasSubstituted: false,
          modificationPolicy: 'Locked',
          alternatives: [],
          coachNotes: null,
          mediaAssetIds: ['m-goblet-video'],
          previousPerformance: lastTime,
          weightNote: null,
          instructions: 'Hold the bell at the chest.\nSit between the heels.',
          loggedAs: 'Reps',
          sets: [
            {
              prescriptionId: 'own-set-1',
              performanceId: 'own-set-1',
              position: 1,
              setType: 'Normal',
              prescribedRepetitionsMinimum: null,
              prescribedRepetitionsMaximum: null,
              prescribedLoad: null,
              prescribedLoadUnit: null,
              loadStrategy: null,
              loadStep: null,
              prescribedTargetRpe: null,
              prescribedTargetRir: null,
              restSeconds: null,
              tempo: null,
              coachNotes: null,
              actualRepetitions: 10,
              actualLoad: 24,
              actualLoadUnit: 'Kilogram',
              actualRpe: 8,
              actualRir: 2,
              isCompleted: true,
              clientNote: 'Felt easy.',
              actualDurationSeconds: null,
            },
          ],
        },
      ],
    });
  });

  it('carries how each exercise is logged, its equipment by the exercise, and each set’s time (CX36b1)', () => {
    const view = ownWorkoutView({
      exercises: [
        ownExerciseView({
          performanceId: 'own-plank',
          exerciseName: 'Plank',
          loggedAs: 'Seconds',
          takesPlates: false,
          bodyweight: true,
          sets: [loggedOwnSetView({ actualRepetitions: null, actualDurationSeconds: 45 })],
        }),
        ownExerciseView({
          performanceId: 'own-walk',
          exerciseName: 'Treadmill walk',
          position: 2,
          loggedAs: 'Minutes',
          takesPlates: true,
          bodyweight: false,
          sets: [ownSetView({ performanceId: 'own-walk-set', actualDurationSeconds: '1500' })],
        }),
        ownExerciseView({
          performanceId: 'own-squat',
          exerciseName: 'Back squat',
          position: 3,
          loggedAs: 'Reps',
          takesPlates: true,
          bodyweight: false,
        }),
      ],
    });

    const played = ownWorkoutAsPlayed(view);

    expect(played.exercises.map((exercise) => exercise.loggedAs)).toEqual([
      'Seconds',
      'Minutes',
      'Reps',
    ]);
    expect(played.exercises.map((exercise) => exercise.sets[0].actualDurationSeconds)).toEqual([
      45,
      '1500',
      null,
    ]);
    expect(played.equipment).toEqual({
      'own-plank': { takesPlates: false, bodyweight: true },
      'own-walk': { takesPlates: true, bodyweight: false },
      'own-squat': { takesPlates: true, bodyweight: false },
    });
    expect(ownExerciseEquipment(played, played.exercises[0])).toEqual({
      takesPlates: false,
      bodyweight: true,
    });
    // A program's workout carries no equipment, and its exercises are logged in reps.
    const program = {
      ...played,
      own: undefined,
      exercises: [{ ...played.exercises[2], loggedAs: undefined }],
    } as unknown as ClientWorkoutView;
    expect(ownExerciseEquipment(program, program.exercises[0])).toBeNull();
    expect(setLoggingOf(program.exercises[0])).toBe('Reps');
  });

  it('orders its exercises and their sets by position, as numbers, leaving the server’s answer as it was', () => {
    const view = ownWorkoutView({
      exercises: [
        ownExerciseView({
          performanceId: 'own-exercise-10',
          exerciseName: 'Plank',
          position: '10',
          sets: [
            ownSetView({ performanceId: 'own-set-c', position: '10' }),
            ownSetView({ performanceId: 'own-set-a', position: '2' }),
            ownSetView({ performanceId: 'own-set-b', position: '9' }),
          ],
        }),
        ownExerciseView({
          performanceId: 'own-exercise-9',
          exerciseName: 'Bench press',
          position: 9,
        }),
      ],
    });

    const played = ownWorkoutAsPlayed(view);

    // As text, "10" would come before "9".
    expect(played.exercises.map((exercise) => exercise.actualExerciseName)).toEqual([
      'Bench press',
      'Plank',
    ]);
    expect(played.exercises[1].sets.map((set) => set.performanceId)).toEqual([
      'own-set-a',
      'own-set-b',
      'own-set-c',
    ]);
    expect(view.exercises.map((exercise) => exercise.performanceId)).toEqual([
      'own-exercise-10',
      'own-exercise-9',
    ]);
    expect(view.exercises[0].sets.map((set) => set.performanceId)).toEqual([
      'own-set-c',
      'own-set-a',
      'own-set-b',
    ]);
  });

  it('carries a finished workout’s status and an empty one’s exercises as they are', () => {
    const finished = ownWorkoutAsPlayed(
      ownWorkoutView({ status: 'Completed', version: 9, exercises: [] }),
    );
    expect(finished).toMatchObject({ status: 'Completed', executionVersion: 9, exercises: [] });
  });

  it('tells a workout of one’s own from a program’s', () => {
    const played = ownWorkoutAsPlayed(ownWorkoutView());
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

    expect(isOwnWorkout(played)).toBe(true);
    expect(isOwnWorkout(program)).toBe(false);
    expect(isOwnWorkout(null)).toBe(false);
    expect(isOwnWorkout(undefined)).toBe(false);
  });

  it('finds the exercises a note names, which then stay in the workout', () => {
    const played = ownWorkoutAsPlayed(
      ownWorkoutView({
        exercises: [
          ownExerciseView(),
          ownExerciseView({ performanceId: 'own-exercise-2', exerciseName: 'Plank', position: 2 }),
        ],
        notes: [
          ownWorkoutNote('Short on time today.'),
          ownWorkoutNote('Knee felt it on the way down.', 'own-exercise-1'),
        ],
      }),
    );

    expect(exerciseHasNote(played, 'own-exercise-1')).toBe(true);
    // A note on the whole workout names no exercise.
    expect(exerciseHasNote(played, 'own-exercise-2')).toBe(false);
  });

  it('holds the server’s limits, so the buttons say so before it refuses', () => {
    expect(OWN_EXERCISE_LIMIT).toBe(40);
    expect(OWN_SET_LIMIT).toBe(20);
  });
});

describe('a coach’s workout in the player (the trainee fix plan’s CX11b2, TRN-038)', () => {
  it('carries its session and each exercise’s guide, by the exercise, with nothing prescribed', () => {
    const played = ownWorkoutAsPlayed(coachWorkoutView());

    expect(played.source).toEqual(coachSourceView());
    expect(played.name).toBe('Day A');
    expect(Object.keys(played.guides)).toEqual(['coach-goblet', 'coach-row']);
    expect(played.guides['coach-goblet']).toEqual(gobletGuideView());
    // The guide's notes show where a coach's notes do: on the exercise and on its last set.
    const [goblet, row] = played.exercises;
    expect(goblet.coachNotes).toBe('Sit back, chest up.');
    expect(goblet.sets.map((set) => set.coachNotes)).toEqual([
      null,
      null,
      'Last one: slow on the way down.',
    ]);
    expect(row.coachNotes).toBeNull();
    // Its numbers never become a prescription: no reps, weight, unit, effort or rest to log against.
    for (const set of [...goblet.sets, ...row.sets]) {
      expect(set).toMatchObject({
        prescribedRepetitionsMinimum: null,
        prescribedRepetitionsMaximum: null,
        prescribedLoad: null,
        prescribedLoadUnit: null,
        prescribedTargetRpe: null,
        restSeconds: null,
        tempo: null,
      });
    }
    expect(coachWorkoutSource(played)).toEqual(coachSourceView());
  });

  it('reads a set’s guide by its place among the exercise’s sets, the guide’s sets ordered by position', () => {
    const guide = gobletGuideView();
    const view = coachWorkoutView();
    // The server's guide sets in another order: the mapping puts them back in theirs.
    const played = ownWorkoutAsPlayed({
      ...view,
      exercises: [
        { ...view.exercises[0], guide: { ...guide, sets: [...guide.sets].reverse() } },
        view.exercises[1],
      ],
    });
    const [goblet] = played.exercises;

    expect(exerciseGuide(played, goblet)?.programExerciseId).toBe('program-exercise-goblet');
    expect(goblet.sets.map((set) => setGuide(played, goblet, set)?.isWarmUp)).toEqual([
      true,
      false,
      false,
    ]);
    expect(setGuide(played, goblet, goblet.sets[2])?.note).toBe('Last one: slow on the way down.');
  });

  it('gives a set added beyond the guide, and an exercise added later, no guide', () => {
    const view = coachWorkoutView();
    const played = ownWorkoutAsPlayed({
      ...view,
      exercises: [
        {
          ...view.exercises[0],
          sets: [
            ...view.exercises[0].sets,
            ownSetView({ performanceId: 'coach-goblet-set-4', position: 4 }),
          ],
        },
        ownExerciseView({ performanceId: 'added-later', position: 3, guide: null }),
      ],
    });
    const [goblet, added] = played.exercises;

    expect(setGuide(played, goblet, goblet.sets[3])).toBeNull();
    expect(exerciseGuide(played, added)).toBeNull();
    expect(setGuide(played, added, added.sets[0])).toBeNull();
    expect(Object.keys(played.guides)).toEqual(['coach-goblet']);
  });

  it('reads no source and no guide on a workout with no session, nor on a program’s workout', () => {
    // A guide with no source is no coach's workout: nothing of it is read.
    const played = ownWorkoutAsPlayed(
      ownWorkoutView({ exercises: [ownExerciseView({ guide: gobletGuideView() })] }),
    );
    const [exercise] = played.exercises;

    expect(played.source).toBeNull();
    expect(played.guides).toEqual({});
    expect(exercise.coachNotes).toBeNull();
    expect(exerciseGuide(played, exercise)).toBeNull();
    expect(setGuide(played, exercise, exercise.sets[0])).toBeNull();

    const program = { ...played, own: undefined } as unknown as ClientWorkoutView;
    expect(coachWorkoutSource(program)).toBeNull();
    expect(exerciseGuide(program, exercise)).toBeNull();
  });
});

describe('the exercise a workout of one’s own opens on (trainee fix plan T5a)', () => {
  /** Exercise n of the workout, with the sets given: one empty set unless told. */
  const row = (n: number, sets = [ownSetView({ performanceId: `own-set-${n}` })]) =>
    ownExerciseView({ performanceId: `own-exercise-${n}`, position: n, sets });
  const logged = (n: number) => row(n, [loggedOwnSetView({ performanceId: `own-set-${n}` })]);
  const played = (...exercises: ReturnType<typeof row>[]) =>
    ownWorkoutAsPlayed(ownWorkoutView({ exercises }));

  it('opens on the row the exercise page names', () => {
    const workout = played(row(1), row(2), row(3));

    expect(landingExerciseIndex(workout, 'own-exercise-3')).toBe(2);
    expect(landingExerciseIndex(workout, 'own-exercise-1')).toBe(0);
  });

  it('else on the first exercise with a set still to log, one with no set yet counting as work left', () => {
    expect(landingExerciseIndex(played(logged(1), row(2), row(3)))).toBe(1);
    expect(landingExerciseIndex(played(logged(1), row(2, []), row(3)))).toBe(1);
    // A set logged and one not: work is left there.
    const partly = row(1, [
      loggedOwnSetView({ performanceId: 'own-set-1' }),
      ownSetView({ performanceId: 'own-set-2', position: 2 }),
    ]);
    expect(landingExerciseIndex(played(partly, row(2)))).toBe(0);
  });

  it('else on the last, where Finish is, and on the first of an empty workout', () => {
    expect(landingExerciseIndex(played(logged(1), logged(2), logged(3)))).toBe(2);
    expect(landingExerciseIndex(played())).toBe(0);
  });

  it('falls back to where work is left when the row named is not in the workout', () => {
    expect(landingExerciseIndex(played(logged(1), row(2)), 'own-exercise-9')).toBe(1);
    expect(landingExerciseIndex(played(logged(1), row(2)), null)).toBe(1);
  });

  it('opens a program’s workout on the first, or on the one a rest was left on, and a finished one on the first', () => {
    const program = { ...played(logged(1), row(2)), own: false } as unknown as ClientWorkoutView;
    expect(landingExerciseIndex(program)).toBe(0);
    // The plate during a rest names the exercise the player was left on (UI plan R7.3).
    expect(landingExerciseIndex(program, 'own-exercise-2')).toBe(1);
    expect(landingExerciseIndex(program, 'own-exercise-9')).toBe(0);

    const finished = ownWorkoutAsPlayed(
      ownWorkoutView({ status: 'Completed', exercises: [logged(1), row(2)] }),
    );
    expect(landingExerciseIndex(finished)).toBe(0);
    expect(landingExerciseIndex(finished, 'own-exercise-2')).toBe(0);
  });

  it('else on the exercise last shown while the app is open, for every running workout (CX45a)', () => {
    const none = () => false;
    // Rima's walk: the first exercise's only set logged, she comes back to it, not to where work is left.
    expect(landingExerciseIndex(played(logged(1), row(2)), null, none, 'own-exercise-1')).toBe(0);
    const program = {
      ...played(row(1), row(2), row(3)),
      own: false,
    } as unknown as ClientWorkoutView;
    expect(landingExerciseIndex(program, null, none, 'own-exercise-3')).toBe(2);
    // The exercise named and the one holding typed numbers come first.
    expect(landingExerciseIndex(program, 'own-exercise-2', none, 'own-exercise-3')).toBe(1);
    const typed = (set: { performanceId: string | null }) => set.performanceId === 'own-set-2';
    expect(landingExerciseIndex(program, null, typed, 'own-exercise-3')).toBe(1);
    // One no longer in the workout falls through to T5a's rule; a finished workout opens on the first.
    expect(landingExerciseIndex(played(logged(1), row(2)), null, none, 'own-exercise-9')).toBe(1);
    expect(landingExerciseIndex(program, null, none, 'own-exercise-9')).toBe(0);
    const finished = ownWorkoutAsPlayed(
      ownWorkoutView({ status: 'Completed', exercises: [logged(1), row(2)] }),
    );
    expect(landingExerciseIndex(finished, null, none, 'own-exercise-2')).toBe(0);
  });
});

describe('a refusal of a workout of one’s own', () => {
  it('reads each code N9b2’s routes send, and what a 403 or a 404 means there', () => {
    const codes: [string, ReturnType<typeof ownRefusal>][] = [
      ['own_workout_in_progress', 'in-progress'],
      ['own_workout_daily_limit', 'daily-limit'],
      ['exercise_library_empty', 'library-empty'],
      ['own_workout_nothing_to_copy', 'nothing-to-copy'],
      ['own_exercise_has_note', 'has-note'],
      ['own_workout_limit', 'limit'],
      ['own_workout_not_last_set', 'not-last-set'],
      ['workout_immutable', 'finished'],
      ['concurrency_conflict', 'changed'],
      // T9a's and T9b's: a program's workout, one still running, a set never logged, a former trainee.
      ['own_workout_only', 'own-only'],
      ['own_workout_not_finished', 'not-finished'],
      ['set_not_logged', 'not-logged'],
      ['client_released', 'released'],
    ];
    for (const [code, refusal] of codes) {
      expect(ownRefusal(refused(409, code, 'The server’s sentence.')), code).toBe(refusal);
    }

    // The own-workout routes forbid with no body, and answer 404 outside the house.
    expect(ownRefusal(refused(403))).toBe('closed');
    expect(ownRefusal(refused(404))).toBe('gone');
  });

  it('words a refused discard (T9c): finished or changed elsewhere, gone, else the server’s', () => {
    expect(
      discardRefusalWords(
        refused(409, 'workout_immutable', 'Completed workout history is immutable.'),
      ),
    ).toBe('This workout was finished on another phone or tab, so it can’t be discarded now.');
    expect(
      discardRefusalWords(
        refused(409, 'concurrency_conflict', 'Training data was changed by another request.'),
      ),
    ).toBe('This workout changed on another phone or tab. It’s up to date now, so try again.');
    expect(discardRefusalWords(refused(404))).toBe(
      'This workout isn’t here anymore. It was taken out on another phone or tab.',
    );
    expect(discardRefusalWords(refused(403))).toBe(
      'Training isn’t open for you right now, so this workout can’t change.',
    );
    expect(
      discardRefusalWords(
        refused(409, 'own_workout_only', 'Only a workout of your own can be discarded.'),
      ),
    ).toBe('Only a workout of your own can be discarded.');
    expect(discardRefusalWords(refused(500))).toBe('The workout couldn’t be discarded. Try again.');
  });

  it('leaves every other failure to the screen’s own words', () => {
    expect(ownRefusal(refused(409, 'substitution_after_logged_set', 'Locked.'))).toBeNull();
    expect(ownRefusal(refused(409))).toBeNull();
    expect(ownRefusal(refused(400, 'own_workout_limit', 'Not a conflict.'))).toBeNull();
    expect(ownRefusal(refused(500))).toBeNull();
    expect(ownRefusal(refused(0))).toBeNull();
    expect(ownRefusal(new Error('own_workout_in_progress'))).toBeNull();
    expect(ownRefusal(null)).toBeNull();
  });

  it('says why a start was refused in words a trainee can act on', () => {
    expect(startRefusalWords(refused(409, 'own_workout_in_progress', 'In progress.'))).toBe(
      'You have a workout you haven’t finished. Carry on with it, or finish it first.',
    );
    expect(startRefusalWords(refused(409, 'own_workout_daily_limit', 'Ten a day.'))).toBe(
      'You’ve started 10 workouts today, the most one day holds. Start the next one tomorrow.',
    );
    expect(startRefusalWords(refused(403))).toBe(
      'Training isn’t open for you right now, so a workout can’t be started.',
    );
    expect(startRefusalWords(refused(404))).toBe(
      'Workouts of your own are for people who train with TB Gym.',
    );
  });

  it('says in its own words that TB Gym’s exercise library is empty, never the server’s sentence (T4)', () => {
    expect(
      startRefusalWords(
        refused(
          409,
          'exercise_library_empty',
          "TB Gym hasn't added any exercises yet, so there is nothing to log. Check back soon.",
        ),
      ),
    ).toBe('TB Gym hasn’t added any exercises yet, so there is nothing to log. Check back soon.');
    expect(startRefusalWords(refused(409, 'exercise_library_empty', 'Something else.'))).toBe(
      'TB Gym hasn’t added any exercises yet, so there is nothing to log. Check back soon.',
    );
  });

  it('says in its own words why a past workout cannot be started, never the server’s “pool” (T3b)', () => {
    const own = 'That workout has no exercises in TB Gym’s exercise library to start from.';
    expect(
      startRefusalWords(
        refused(409, 'own_workout_nothing_to_copy', 'That workout has no exercises to start from.'),
      ),
    ).toBe(own);
    expect(
      startRefusalWords(
        refused(
          409,
          'own_workout_nothing_to_copy',
          "None of that workout's exercises is in the exercise pool now.",
        ),
      ),
    ).toBe(own);
  });

  it('passes the server’s sentence through where it gives the limit', () => {
    expect(
      startRefusalWords(refused(409, 'own_workout_limit', 'A workout holds at most 40 exercises.')),
    ).toBe('A workout holds at most 40 exercises.');
  });

  it('falls back to its own sentence, and to the app’s for a lost connection', () => {
    expect(startRefusalWords(new Error('Boom'))).toBe(
      'The workout couldn’t be started. Try again.',
    );
    expect(startRefusalWords(refused(500))).toBe('The workout couldn’t be started. Try again.');
    expect(startRefusalWords(refused(0))).toBe(
      'The app couldn’t connect. Check your connection and try again.',
    );
  });

  it('says why a change was refused in words a trainee can act on', () => {
    const words: [HttpErrorResponse, string][] = [
      [
        refused(409, 'own_exercise_has_note', 'Noted.'),
        'This exercise has a note, so it stays in this workout.',
      ],
      [
        refused(409, 'own_workout_not_last_set', 'Last only.'),
        'Only an exercise’s last set can be removed.',
      ],
      [
        refused(409, 'workout_immutable', 'Completed workout history is immutable.'),
        'This workout was finished on another phone or tab, so it can’t change now.',
      ],
      [
        refused(409, 'concurrency_conflict', 'Training data was changed by another request.'),
        'This workout changed on another phone or tab. It’s up to date now, so try again.',
      ],
      [refused(403), 'Training isn’t open for you right now, so this workout can’t change.'],
      [refused(404), 'That isn’t in this workout or in the exercise library anymore.'],
    ];
    for (const [error, sentence] of words) {
      expect(changeRefusalWords(error, CHANGE_FALLBACK)).toBe(sentence);
    }
  });

  it('passes the server’s sentence through for a limit, which says which one', () => {
    expect(
      changeRefusalWords(
        refused(409, 'own_workout_limit', 'A workout holds at most 40 exercises.'),
        CHANGE_FALLBACK,
      ),
    ).toBe('A workout holds at most 40 exercises.');
    expect(
      changeRefusalWords(
        refused(409, 'own_workout_limit', 'An exercise holds at most 20 sets.'),
        CHANGE_FALLBACK,
      ),
    ).toBe('An exercise holds at most 20 sets.');
    expect(
      changeRefusalWords(
        refused(409, 'own_workout_nothing_to_copy', 'That workout has no exercises to start from.'),
        CHANGE_FALLBACK,
      ),
    ).toBe('That workout has no exercises to start from.');
  });

  it('falls back to the sentence the change brings for anything else', () => {
    expect(changeRefusalWords(new Error('Boom'), CHANGE_FALLBACK)).toBe(CHANGE_FALLBACK);
    expect(changeRefusalWords(refused(500), CHANGE_FALLBACK)).toBe(CHANGE_FALLBACK);
    expect(changeRefusalWords(refused(409), CHANGE_FALLBACK)).toBe(CHANGE_FALLBACK);
  });

  it('says why Training is closed as TB Gym would, to someone with no coach to contact', () => {
    expect(ownTrainingClosedWords('RelationshipBlocked')).toBe('TB Gym has paused your access.');
    expect(ownTrainingClosedWords('MembershipInactive')).toBe(
      'You no longer train with TB Gym, so training is closed.',
    );
    expect(ownTrainingClosedWords('PlatformBlocked')).toBe(
      'Your account is blocked. Contact support.',
    );
    // Every other reason keeps its meaning, said without a coach (T3b).
    expect(ownTrainingClosedWords('Expired')).toBe('Training is closed for now. Check back soon.');
    expect(ownTrainingClosedWords('PaymentRequired')).toBe(
      'Training opens once TB Gym has your payment.',
    );
    expect(ownTrainingClosedWords('Paused')).toBe('Your plan is paused.');
    expect(ownTrainingClosedWords('Unknown')).toBe('Training isn’t available right now.');
  });

  it('says it in the same words as Training does to a trainee, one vocabulary for both (T3b)', () => {
    for (const reason of [
      'RelationshipBlocked',
      'Expired',
      'NotStarted',
      'NoEntitlement',
      'Paused',
      'Cancelled',
      'PaymentRequired',
      'PlatformBlocked',
      'MembershipInactive',
      'Unknown',
    ]) {
      const words = ownTrainingClosedWords(reason);
      expect(words).toBe(trainingReadAccessLabel(reason, 'trainee'));
      expect(words).not.toMatch(/coach/i);
    }
  });
});

describe('a pool exercise’s line in the picker', () => {
  it('names its equipment, then its main muscle, as the library reads them', () => {
    expect(
      poolExerciseDetail(
        poolExercise('Hip thrust', {
          equipment: 'SpecialtyBar',
          muscles: [
            { muscle: 'Hamstrings', role: 'Secondary' },
            { muscle: 'Glutes', role: 'Primary' },
          ],
        }),
      ),
    ).toBe('Specialty bar · Glutes');
  });

  it('leaves out equipment of None', () => {
    expect(
      poolExerciseDetail(
        poolExercise('Burpee', {
          equipment: 'None',
          muscles: [{ muscle: 'FullBody', role: 'Primary' }],
        }),
      ),
    ).toBe('Full body');
  });

  it('names the first muscle when none is the main one, and nothing when it has none', () => {
    expect(
      poolExerciseDetail(
        poolExercise('Wrist curl', {
          equipment: 'Dumbbell',
          muscles: [
            { muscle: 'Forearms', role: 'Secondary' },
            { muscle: 'Biceps', role: 'Secondary' },
          ],
        }),
      ),
    ).toBe('Dumbbell · Forearms');
    expect(poolExerciseDetail(poolExercise('Bar hang', { equipment: 'Other', muscles: [] }))).toBe(
      'Other',
    );
    expect(poolExerciseDetail(poolExercise('Stretch', { equipment: 'None', muscles: [] }))).toBe(
      '',
    );
  });

  it('names a thigh in plain words (trainee fix plan CX03b2)', () => {
    expect(
      poolExerciseDetail(
        poolExercise('Goblet squat', {
          equipment: 'Kettlebell',
          muscles: [
            { muscle: 'Glutes', role: 'Secondary' },
            { muscle: 'Quadriceps', role: 'Primary' },
          ],
        }),
      ),
    ).toBe('Kettlebell · Front of thighs');
    expect(
      poolExerciseDetail(
        poolExercise('Romanian deadlift', {
          muscles: [{ muscle: 'Hamstrings', role: 'Primary' }],
        }),
      ),
    ).toBe('Barbell · Back of thighs');
  });
});

describe('a muscle as TB Gym’s exercise library names it (trainee fix plan CX03b2)', () => {
  it('names the four thighs in plain words', () => {
    expect(poolMuscleLabel('Quadriceps')).toBe('Front of thighs');
    expect(poolMuscleLabel('Hamstrings')).toBe('Back of thighs');
    expect(poolMuscleLabel('Adductors')).toBe('Inner thighs');
    expect(poolMuscleLabel('Abductors')).toBe('Outer thighs');
  });

  it('keeps every other muscle’s name', () => {
    expect(poolMuscleLabel('Glutes')).toBe('Glutes');
    expect(poolMuscleLabel('Chest')).toBe('Chest');
    expect(poolMuscleLabel('FullBody')).toBe('Full body');
  });
});

describe('a workout’s name as a trainee reads it (trainee fix plan CX03b2)', () => {
  it('reads "Your workout" for a workout of one’s own nobody named', () => {
    expect(shownWorkoutName('Workout', true)).toBe('Your workout');
  });

  it('keeps a name given to a workout of one’s own', () => {
    expect(shownWorkoutName('Push', true)).toBe('Push');
  });

  it('keeps a program session’s name, even "Workout"', () => {
    expect(shownWorkoutName('Workout', false)).toBe('Workout');
    expect(shownWorkoutName('Day A', false)).toBe('Day A');
  });
});
