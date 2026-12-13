import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';
import {
  keptOwnExercise,
  ownExercisesList,
  routineExerciseView,
  routineView,
} from '../../../testing/own-workout-fixtures';
import {
  mapOwnExercise,
  mapOwnExercises,
  matchesOwnSearch,
  OWN_EXERCISE_TYPES,
  ownExerciseLimitWords,
  ownExerciseRefusal,
  ownExerciseRefusalWords,
  ownExerciseRemoveTitle,
  ownExerciseRemoveWords,
  ownExercisesUsedLine,
  ownNameIssues,
  ownNameLength,
  routineNames,
  withOwnExercise,
  withoutOwnExercise,
} from './own-exercises.models';

const refused = (status: number, code?: string, message?: string) =>
  new HttpErrorResponse({ status, error: code ? { code, message } : null });

describe('exercises of one’s own (the trainee fix plan’s T11b)', () => {
  it('maps the list the server answers, its numbers as numbers and each type in the library’s words', () => {
    const list = mapOwnExercises(
      ownExercisesList(
        [
          keptOwnExercise('Landmine press', { version: '3', isLogged: true }),
          keptOwnExercise('Couch stretch', { type: 'Mobility', logging: 'Seconds' }),
        ],
        { limit: '7', used: '2' },
      ),
    );

    expect(list).toEqual({
      exercises: [
        {
          id: 'own-landmine-press',
          name: 'Landmine press',
          type: 'Strength',
          typeLabel: 'Strength',
          logging: 'Reps',
          loggingLabel: 'Reps and weight',
          version: 3,
          isLogged: true,
        },
        {
          id: 'own-couch-stretch',
          name: 'Couch stretch',
          type: 'Mobility',
          typeLabel: 'Mobility and flexibility',
          logging: 'Seconds',
          loggingLabel: 'Seconds (a hold)',
          version: 1,
          isLogged: false,
        },
      ],
      limit: 7,
      used: 2,
      canAdd: true,
    });
  });

  it('offers the library’s seven types in its own order, never a name of Other’s own', () => {
    expect(OWN_EXERCISE_TYPES).toEqual([
      'Strength',
      'Power',
      'Conditioning',
      'Mobility',
      'Balance',
      'WarmUp',
      'Other',
    ]);
  });

  it('puts an added one in its place by name as the server orders them (ICU’s root, digit by digit)', () => {
    // The server's own order for these two: "Row 10" before "Row 2".
    const list = mapOwnExercises(
      ownExercisesList([keptOwnExercise('Row 10'), keptOwnExercise('Row 2')]),
    );
    const added = withOwnExercise(list, mapOwnExercise(keptOwnExercise('row 3')));

    expect(added.exercises.map((item) => item.name)).toEqual(['Row 10', 'Row 2', 'row 3']);
    expect(added.used).toBe(3);
    expect(added.canAdd).toBe(true);
  });

  it('counts an added one, and stops offering another at the number', () => {
    const list = mapOwnExercises(
      ownExercisesList(
        Array.from({ length: 6 }, (_, index) => keptOwnExercise(`Drill ${index + 1}`)),
      ),
    );
    const full = withOwnExercise(list, mapOwnExercise(keptOwnExercise('Drill 7')));

    expect(full.used).toBe(7);
    expect(full.canAdd).toBe(false);
  });

  it('changes an edited one in its place without counting it again', () => {
    const list = mapOwnExercises(
      ownExercisesList([keptOwnExercise('Alpha'), keptOwnExercise('Beta')]),
    );
    const renamed = withOwnExercise(
      list,
      mapOwnExercise(keptOwnExercise('Alpha', { name: 'Zulu', version: 2 })),
    );

    expect(renamed.exercises.map((item) => [item.name, item.version])).toEqual([
      ['Beta', 1],
      ['Zulu', 2],
    ]);
    expect(renamed.used).toBe(2);
  });

  it('frees a removed one’s place (L11), and changes nothing for one it does not hold', () => {
    const full = mapOwnExercises(
      ownExercisesList([keptOwnExercise('Alpha'), keptOwnExercise('Beta')], {
        limit: 2,
        canAdd: false,
      }),
    );
    const freed = withoutOwnExercise(full, 'own-alpha');

    expect(freed.exercises.map((item) => item.name)).toEqual(['Beta']);
    expect(freed.used).toBe(1);
    expect(freed.canAdd).toBe(true);
    expect(withoutOwnExercise(full, 'own-gamma')).toBe(full);
  });

  it('searches as the server searches TB Gym’s names: every word, any order and case', () => {
    expect(matchesOwnSearch('Landmine press', '')).toBe(true);
    expect(matchesOwnSearch('Landmine press', '  ')).toBe(true);
    expect(matchesOwnSearch('Landmine press', 'PRESS land')).toBe(true);
    expect(matchesOwnSearch('Landmine press', 'mine')).toBe(true);
    expect(matchesOwnSearch('Landmine press', 'press bench')).toBe(false);
    expect(matchesOwnSearch('ضغط الكتف', 'الكتف')).toBe(true);
    // Never the browser's own locale, whose "I" may lower to a dotless "ı".
    expect(matchesOwnSearch('Incline press', 'incline')).toBe(true);
  });

  it('reads only the first eight words of a search, as the server does', () => {
    expect(matchesOwnSearch('a b c d e f g h', 'a b c d e f g h zzz')).toBe(true);
  });

  it('says how many are kept of the house’s number, and the limit in the server’s own words', () => {
    const list = mapOwnExercises(ownExercisesList([keptOwnExercise('Alpha')]));

    expect(ownExercisesUsedLine(list)).toBe('1 of 7 used');
    expect(ownExerciseLimitWords(list)).toBe(
      'You can keep 7 exercises of your own. Remove one to add another.',
    );
    expect(ownExerciseLimitWords({ ...list, limit: 1 })).toBe(
      'You can keep 1 exercise of your own. Remove it to add another.',
    );
  });

  it('counts a name by its characters, as the server does: an emoji is one', () => {
    expect(ownNameLength('  Ab  ')).toBe(2);
    expect(ownNameLength('💪💪')).toBe(2);
    expect(ownNameIssues('💪'.repeat(80), [], null)).toEqual([]);
    expect(ownNameIssues('💪'.repeat(81), [], null)).toEqual([
      'Give the exercise a name of 2 to 80 characters.',
    ]);
  });

  it('asks for a name of 2 to 80 characters, trimmed, not one of their own already', () => {
    const kept = mapOwnExercises(ownExercisesList([keptOwnExercise('Landmine press')])).exercises;

    expect(ownNameIssues('   ', kept, null)).toEqual(['Give the exercise a name.']);
    expect(ownNameIssues(' A ', kept, null)).toEqual([
      'Give the exercise a name of 2 to 80 characters.',
    ]);
    expect(ownNameIssues('x'.repeat(81), kept, null)).toEqual([
      'Give the exercise a name of 2 to 80 characters.',
    ]);
    expect(ownNameIssues(' LANDMINE PRESS ', kept, null)).toEqual([
      'You already have an exercise of your own with that name.',
    ]);
    // Its own name, while it is edited, is no other's.
    expect(ownNameIssues('landmine press', kept, 'own-landmine-press')).toEqual([]);
    expect(ownNameIssues('Couch stretch', kept, null)).toEqual([]);
  });

  it('compares names one character at a time, as the server keeps them unique', () => {
    const kept = mapOwnExercises(ownExercisesList([keptOwnExercise('Strasse walk')])).exercises;

    // JavaScript's capitals make "ß" "SS"; the server's keep it "ß", so it takes this name.
    expect(ownNameIssues('Straße walk', kept, null)).toEqual([]);
    expect(ownNameIssues('STRASSE WALK', kept, null)).toEqual([
      'You already have an exercise of your own with that name.',
    ]);
  });

  it('reads the codes it answers in its own words, and nothing else', () => {
    expect(ownExerciseRefusal(refused(409, 'own_exercise_limit'))).toBe('limit');
    expect(ownExerciseRefusal(refused(409, 'own_exercise_name_taken'))).toBe('name-taken');
    expect(ownExerciseRefusal(refused(409, 'own_exercise_type_locked'))).toBe('type-locked');
    expect(ownExerciseRefusal(refused(409, 'own_exercise_logging_locked'))).toBe('logging-locked');
    expect(ownExerciseRefusal(refused(409, 'own_workout_limit'))).toBeNull();
    expect(ownExerciseRefusal(refused(404))).toBeNull();
    expect(ownExerciseRefusal(new Error('offline'))).toBeNull();
  });

  it('words each refusal so the trainee can act on it', () => {
    const fallback = 'The exercise couldn’t be added. Try again.';

    expect(ownExerciseRefusalWords(refused(409, 'own_exercise_name_taken'), 'add', fallback)).toBe(
      'You already have an exercise of your own with that name.',
    );
    expect(
      ownExerciseRefusalWords(
        refused(
          409,
          'own_exercise_limit',
          'You can keep 7 exercises of your own. Remove one to add another.',
        ),
        'add',
        fallback,
      ),
    ).toBe('You can keep 7 exercises of your own. Remove one to add another.');
    expect(
      ownExerciseRefusalWords(refused(409, 'own_exercise_type_locked'), 'change', fallback),
    ).toBe('Sets are logged on this exercise now, so its type stays as it is.');
    // Another phone logged a set while the way was being changed (CX36b2): the sheet's one line under both locks.
    expect(
      ownExerciseRefusalWords(refused(409, 'own_exercise_logging_locked'), 'change', fallback),
    ).toBe('Sets are logged on it, so its type and how it’s logged stay as they are.');
    expect(ownExerciseRefusalWords(refused(409, 'concurrency_conflict'), 'change', fallback)).toBe(
      'This exercise changed on another phone or tab. It’s up to date now, so try again.',
    );
    expect(ownExerciseRefusalWords(refused(404), 'add', fallback)).toBe(
      'Exercises of your own can’t be added now. TB Gym has switched them off.',
    );
    expect(ownExerciseRefusalWords(refused(404), 'change', fallback)).toBe(
      'This exercise isn’t among yours anymore. It was removed on another phone or tab, or TB Gym switched exercises of your own off.',
    );
    expect(ownExerciseRefusalWords(refused(403), 'change', fallback)).toBe(
      'Training isn’t open for you right now, so your exercises can’t change.',
    );
    expect(ownExerciseRefusalWords(new Error('offline'), 'add', fallback)).toBe(fallback);
  });
});

describe('removing one of one’s own, the library page’s words and the picker’s sheet’s (the trainee fix plan’s CX21b3)', () => {
  it('words the question, what it keeps, the answers and what is said after, as the library page typed them', () => {
    expect(ownExerciseRemoveTitle('Sled push')).toBe('Remove Sled push?');
    expect(ownExerciseRemoveWords.keeps()).toBe('Workouts you did with it stay in your history.');
    expect(ownExerciseRemoveWords.routines()).toBe('Routines that have it start without it.');
    expect(ownExerciseRemoveWords.confirm()).toBe('Remove exercise');
    expect(ownExerciseRemoveWords.cancel()).toBe('Keep it');
    expect(ownExerciseRemoveWords.done()).toBe('Exercise removed.');
    expect(ownExerciseRemoveWords.failed()).toBe('The exercise couldn’t be removed. Try again.');
  });

  it('says whether a routine names the exercise, among exercises out of use too', () => {
    const sled = 'own-sled-push';
    const naming = routineView({
      exercises: [routineExerciseView({ exerciseId: sled, exerciseName: 'Sled push' })],
    });
    const another = routineView({ routineId: 'routine-2', exercises: [routineExerciseView()] });
    const amongOutOfUse = routineView({
      routineId: 'routine-3',
      exercises: [
        routineExerciseView({ exerciseId: 'gone-1', inUse: false }),
        routineExerciseView({ exerciseId: sled, exerciseName: 'Sled push', position: 2 }),
        routineExerciseView({ exerciseId: 'gone-2', inUse: false, position: 3 }),
      ],
    });

    expect(routineNames([another, naming], sled)).toBe(true);
    expect(routineNames([another], sled)).toBe(false);
    expect(routineNames([amongOutOfUse], sled)).toBe(true);
    expect(routineNames([], sled)).toBe(false);
  });
});
