import { describe, expect, it } from 'vitest';
import type { WorkoutPersonalRecordView, WorkoutRecordKind } from '../../core/api/generated';
import type { ShareableRecord } from '../share-cards/share-card.models';
import { personalRecords, record } from '../../../testing/client-profile-fixtures';
import { mostRepsRecord, personalRecord } from '../../../testing/share-card-fixtures';
import {
  bestOfEachKind,
  estimateLine,
  estimateWords,
  recordFigures,
  recordListExercises,
  recordMark,
  spokenMark,
} from './record-marks';

const TODAY = '2026-10-01';

/** A marked set of the owner's example lift, as a workout's records send it. */
function marked(
  setId: string,
  kind: ShareableRecord['kind'],
  load: number,
  repetitions: number,
  overrides: Partial<ShareableRecord> = {},
): WorkoutPersonalRecordView {
  return personalRecord({
    setPerformanceId: setId,
    exerciseName: 'Back squat',
    kind,
    load,
    repetitions,
    estimatedMax: null,
    ...overrides,
  });
}

describe('record marks (StrengthRecords v2 on screen, T12b)', () => {
  it('names each kind, and says PR in words to a screen reader', () => {
    const kinds: WorkoutRecordKind[] = ['StrongestSet', 'HeaviestWeight', 'MostReps'];
    expect(kinds.map((kind) => recordMark(kind))).toEqual(['PR', 'Heaviest weight', 'Most reps']);
    expect(spokenMark('StrongestSet')).toBe('Personal record');
    expect(spokenMark('HeaviestWeight')).toBe('Heaviest weight');
    expect(spokenMark('MostReps')).toBe('Most reps');
  });

  it('tells a set in the unit it was lifted in, to the gram, and most reps as a count alone', () => {
    expect(recordFigures('StrongestSet', 15, '110.000', 'Kilogram', 'en-US')).toBe('110 kg × 15');
    expect(recordFigures('HeaviestWeight', 5, 120, 'Kilogram', 'en-US')).toBe('120 kg × 5');
    // Pounds stay pounds; weights are never rounded further than the gram (decision 22).
    expect(recordFigures('StrongestSet', 8, '132.125', 'Pound', 'en-US')).toBe('132.125 lb × 8');
    // No weight was lifted: the server sends no load and no unit, and "0 kg" is never invented.
    expect(recordFigures('MostReps', 15, null, null, 'en-US')).toBe('15');
    expect(recordFigures('MostReps', '15', null, null, 'en-US')).toBe('15');
  });

  it('says the estimate in whole units, and nothing when the server sent none', () => {
    expect(estimateWords('165.000', 'Kilogram', 'en-US')).toBe('about 165 kg estimated max');
    expect(estimateWords('133.333', 'Kilogram', 'en-US')).toBe('about 133 kg estimated max');
    expect(estimateWords(364.5, 'Pound', 'en-US')).toBe('about 365 lb estimated max');
    expect(estimateLine('165.000', 'Kilogram', 'en-US')).toBe('About 165 kg estimated max');
    // A trainee on Free is sent no number: the mark shows, the estimate does not.
    expect(estimateWords(null, 'Kilogram', 'en-US')).toBeNull();
    expect(estimateLine(undefined, 'Kilogram', 'en-US')).toBeNull();
  });
});

describe('bestOfEachKind (the finish summary and a history row, T12b item 2)', () => {
  it('keeps the owner example as two lines: the PR, then the heavier set its own mark', () => {
    // After 100 kg × 10 (133.333): 110 × 15 (165) is a PR, then 120 × 5 (140) the heaviest weight alone.
    const lines = bestOfEachKind([
      marked('s1', 'StrongestSet', 110, 15),
      marked('s2', 'HeaviestWeight', 120, 5),
    ]);
    expect(lines.map((line) => [line.kind, line.load, line.repetitions])).toEqual([
      ['StrongestSet', 110, 15],
      ['HeaviestWeight', 120, 5],
    ]);
  });

  it('keeps the best set of each kind, the last the server marked of it', () => {
    const lines = bestOfEachKind([
      marked('s1', 'StrongestSet', 100, 11),
      marked('s2', 'StrongestSet', 105, 10),
      marked('s3', 'HeaviestWeight', 125, 1),
      marked('s4', 'HeaviestWeight', 130, 1),
    ]);
    expect(lines.map((line) => line.setPerformanceId)).toEqual(['s2', 's4']);
  });

  it('drops a heaviest weight that the workout PR then matched or passed', () => {
    // 115 × 1 was the heaviest yet, then 120 × 12 beat everything: it is the PR, and the heaviest too.
    expect(
      bestOfEachKind([
        marked('s1', 'HeaviestWeight', 115, 1),
        marked('s2', 'StrongestSet', 120, 12),
      ]).map((line) => line.setPerformanceId),
    ).toEqual(['s2']);
    // At the same weight the PR adds no second line, as the records lists leave it out.
    expect(
      bestOfEachKind([
        marked('s1', 'HeaviestWeight', 120, 1),
        marked('s2', 'StrongestSet', 120, 8),
      ]).map((line) => line.setPerformanceId),
    ).toEqual(['s2']);
  });

  it('never compares kilograms and pounds, and keeps most reps beside the weighted marks', () => {
    const lines = bestOfEachKind([
      marked('kg', 'StrongestSet', 100, 5),
      marked('lb', 'StrongestSet', 225, 5, { unit: 'Pound' }),
      marked('lb-heavy', 'HeaviestWeight', 250, 1, { unit: 'Pound' }),
      mostRepsRecord({ setPerformanceId: 'reps', exerciseName: 'Back squat', repetitions: 20 }),
    ]);
    expect(lines.map((line) => line.setPerformanceId)).toEqual(['kg', 'lb', 'lb-heavy', 'reps']);
  });

  it('lists exercises by their first mark, each PR first, and a lift done twice as one', () => {
    const lines = bestOfEachKind([
      mostRepsRecord({ setPerformanceId: 'p1', repetitions: 12 }),
      marked('b1', 'HeaviestWeight', 140, 1),
      marked('b2', 'StrongestSet', 120, 10),
      mostRepsRecord({ setPerformanceId: 'p2', repetitions: 16 }),
      // The same lift a second time later in the session (a lift prescribed twice).
      marked('b3', 'StrongestSet', 125, 10),
    ]);
    expect(lines.map((line) => [line.exerciseName, line.setPerformanceId])).toEqual([
      ['Push-up', 'p2'],
      ['Back squat', 'b3'],
      ['Back squat', 'b1'],
    ]);
  });

  it('reads the heaviest weight from every mark, a PR a later PR passed included (review of T12b)', () => {
    // Before: strength 150 and 118 kg the heaviest. 120 × 1 is the heaviest weight, 125 × 8 a PR (and heavier
    // still), 100 × 20 a stronger PR: the workout's heaviest weight is 125 × 8, as the records lists say.
    const lines = bestOfEachKind([
      marked('h', 'HeaviestWeight', 120, 1),
      marked('p1', 'StrongestSet', 125, 8, { estimatedMax: 158.333 }),
      marked('p2', 'StrongestSet', 100, 20, { estimatedMax: 166.667 }),
    ]);
    expect(
      lines.map((line) => [line.setPerformanceId, line.kind, line.load, line.estimatedMax]),
    ).toEqual([
      ['p2', 'StrongestSet', 100, 166.667],
      // Listed as the heaviest weight, so it carries no estimate.
      ['p1', 'HeaviestWeight', 125, null],
    ]);
  });

  it('lists no heaviest weight the marks cannot prove: two PRs alone', () => {
    // Without a heaviest-weight mark, 125 × 8 may have been lighter than the lift's heaviest before the workout.
    expect(
      bestOfEachKind([
        marked('p1', 'StrongestSet', 125, 8),
        marked('p2', 'StrongestSet', 100, 20),
      ]).map((line) => line.setPerformanceId),
    ).toEqual(['p2']);
  });

  it('is empty without records', () => {
    expect(bestOfEachKind([])).toEqual([]);
  });
});

describe('recordListExercises (the records lists, T12b item 3)', () => {
  it('lists each exercise once with its lines, the estimate under a PR alone', () => {
    const exercises = recordListExercises(
      [
        record('Back Squat', 15, 110, '2026-09-28'),
        record('Back Squat', 5, 120, '2026-09-29', 'Kilogram', 'HeaviestWeight'),
        record('Bench Press', 8, 132.5, '2026-09-10', 'Pound'),
        record('Deadlift', 3, 100, '2025-12-02'),
        record('Push-up', 15, null, '2026-09-30', 'Kilogram', 'MostReps'),
      ],
      TODAY,
      'en-US',
    );

    expect(
      exercises.map((exercise) => [
        exercise.exercise,
        exercise.lines.map((line) => [line.mark, line.figures, line.day, line.estimate]),
      ]),
    ).toEqual([
      [
        'Back Squat',
        [
          ['PR', '110 kg × 15', 'Mon 28 Sep', 'about 165 kg estimated max'],
          ['Heaviest weight', '120 kg × 5', 'Tue 29 Sep', null],
        ],
      ],
      // Pounds stay pounds: nothing is converted.
      ['Bench Press', [['PR', '132.5 lb × 8', 'Thu 10 Sep', 'about 168 lb estimated max']]],
      // A day in another year says the year.
      ['Deadlift', [['PR', '100 kg × 3', '2 Dec 2025', 'about 110 kg estimated max']]],
      ['Push-up', [['Most reps', '15', 'Wed 30 Sep', null]]],
    ]);
    expect(exercises[0].lines[0].isoDate).toBe('2026-09-28');
    expect(exercises[0].lines[0].spoken).toBe('Personal record');
  });

  it('shows an estimate under a PR alone, whatever another line carries', () => {
    const heavy = {
      ...record('Back Squat', 5, 120, '2026-09-29', 'Kilogram', 'HeaviestWeight'),
      estimatedMax: 140,
    };
    expect(recordListExercises([heavy], TODAY, 'en-US')[0].lines[0].estimate).toBeNull();
  });

  it('says no number where the server sent none (a trainee on Free)', () => {
    const free = { ...record('Back Squat', 15, 110, '2026-09-28'), estimatedMax: null };
    expect(recordListExercises([free], TODAY, 'en-US')[0].lines[0].estimate).toBeNull();
  });

  it('keeps each line apart by its kind and unit', () => {
    const [squat] = recordListExercises(
      [
        record('Back Squat', 5, 100, '2026-09-28'),
        record('Back Squat', 5, 120, '2026-09-28', 'Kilogram', 'HeaviestWeight'),
        record('Back Squat', 5, 225, '2026-09-28', 'Pound'),
      ],
      TODAY,
      'en-US',
    );
    expect(new Set(squat.lines.map((line) => line.key)).size).toBe(3);
  });

  it('keeps the first exercises whole, never a PR without its heaviest weight', () => {
    const exercises = recordListExercises(
      [
        record('Back Squat', 15, 110, '2026-09-28'),
        record('Back Squat', 5, 120, '2026-09-29', 'Kilogram', 'HeaviestWeight'),
        record('Bench Press', 8, 80, '2026-09-10'),
        record('Deadlift', 3, 100, '2026-09-12'),
      ],
      TODAY,
      'en-US',
      2,
    );
    expect(exercises.map((exercise) => [exercise.exercise, exercise.lines.length])).toEqual([
      ['Back Squat', 2],
      ['Bench Press', 1],
    ]);
  });

  it('is empty without records', () => {
    expect(recordListExercises(personalRecords().items, TODAY, 'en-US')).toEqual([]);
  });
});
