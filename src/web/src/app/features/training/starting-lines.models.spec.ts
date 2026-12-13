import { describe, expect, it } from 'vitest';
import type { ClientPersonalRecordView, WorkoutStartingLineView } from '../../core/api/generated';
import {
  bestSet,
  mapStartingLines,
  recordsStartingLines,
  startingLineFigures,
  startingLineRows,
  type StartingLine,
} from './starting-lines.models';

const view = (overrides: Partial<WorkoutStartingLineView> = {}): WorkoutStartingLineView => ({
  exerciseId: 'squat',
  exerciseName: 'Back squat',
  unit: 'Kilogram',
  setCount: 3,
  repetitions: 8,
  load: 60,
  ...overrides,
});

const line = (overrides: Partial<StartingLine> = {}): StartingLine => ({
  exerciseId: 'squat',
  exercise: 'Back squat',
  unit: 'Kilogram',
  setCount: 3,
  repetitions: 8,
  load: 60,
  ...overrides,
});

describe('a workout’s starting lines in words (the trainee fix plan’s CX42b, moved from CX04’s finish)', () => {
  it('reads the server’s lines as numbers, a blank load as none, and a missing list as none', () => {
    expect(
      mapStartingLines([
        view({ setCount: '2', repetitions: '5', load: '135', unit: 'Pound' }),
        view({ exerciseId: 'plank', exerciseName: 'Plank', unit: null, load: '' }),
      ]),
    ).toEqual([
      line({ setCount: 2, repetitions: 5, load: 135, unit: 'Pound' }),
      line({ exerciseId: 'plank', exercise: 'Plank', unit: null, load: null }),
    ]);
    expect(mapStartingLines(undefined)).toEqual([]);
    expect(mapStartingLines(null)).toEqual([]);
  });

  it('says a line’s sets and its best set, with no weight in reps, each in its own unit', () => {
    expect(startingLineFigures(line(), 'en-US')).toBe('3 sets · best 60 kg × 8');
    expect(startingLineFigures(line({ setCount: 1 }), 'en-US')).toBe('1 set · 60 kg × 8');
    expect(startingLineFigures(line({ unit: 'Pound', load: 135.5 }), 'en-US')).toBe(
      '3 sets · best 135.5 lb × 8',
    );
    expect(
      startingLineFigures(line({ unit: null, load: null, setCount: 2, repetitions: 12 }), 'en-US'),
    ).toBe('2 sets · best 12 reps');
    expect(
      startingLineFigures(line({ unit: null, load: null, setCount: 1, repetitions: 12 }), 'en-US'),
    ).toBe('1 set · 12 reps');
    expect(
      startingLineFigures(line({ unit: null, load: null, setCount: 1, repetitions: 1 }), 'en-US'),
    ).toBe('1 set · 1 rep');
  });

  it('keys each row by its exercise and unit, so a lift in kg and in lb is two rows', () => {
    const rows = startingLineRows(
      [line(), line({ unit: 'Pound', load: 135 }), line({ unit: null, load: null })],
      'en-US',
    );
    expect(rows.map((row) => row.key)).toEqual(['squat:Kilogram', 'squat:Pound', 'squat:none']);
    expect(rows[1]).toEqual({
      key: 'squat:Pound',
      exercise: 'Back squat',
      figures: '3 sets · best 135 lb × 8',
    });
  });

  it('says a line’s best set in its own unit, or its reps with no weight', () => {
    expect(bestSet(8, 60, 'Kilogram', 'en-US')).toBe('60 kg × 8');
    expect(bestSet(5, '135.500', 'Pound', 'en-US')).toBe('135.5 lb × 5');
    expect(bestSet(12, null, null, 'en-US')).toBe('12 reps');
    expect(bestSet(1, '', null, 'en-US')).toBe('1 rep');
  });

  it('reads the records list as one workout’s starting line: each exercise in each unit once, its PR’s set, no heaviest weight (CX42c)', () => {
    const record = (overrides: Partial<ClientPersonalRecordView>): ClientPersonalRecordView => ({
      exerciseId: 'squat',
      exerciseName: 'Back squat',
      kind: 'StrongestSet',
      date: '2026-12-02',
      repetitions: 8,
      load: '60.000',
      unit: 'Kilogram',
      estimatedMax: '76.000',
      ruleKey: 'StrengthRecords',
      ruleVersion: 2,
      ...overrides,
    });
    const lines = recordsStartingLines(
      [
        record({}),
        record({ kind: 'HeaviestWeight', repetitions: 6, load: '62.500', estimatedMax: null }),
        record({ repetitions: '5', load: 135, unit: 'Pound', estimatedMax: null }),
        record({
          exerciseId: 'push-up',
          exerciseName: 'Push-up',
          kind: 'MostReps',
          repetitions: 12,
          load: null,
          unit: null,
          estimatedMax: null,
          date: '2025-12-30',
        }),
      ],
      '2026-12-05',
      'en-US',
    );

    expect(lines).toEqual([
      {
        key: 'squat:Kilogram',
        // The exercise's id, whose lift's page the name opens in TB Gym's own space (CX37b).
        exerciseId: 'squat',
        exercise: 'Back squat',
        figures: 'best 60 kg × 8',
        day: 'Wed 2 Dec',
        isoDate: '2026-12-02',
      },
      {
        key: 'squat:Pound',
        exerciseId: 'squat',
        exercise: 'Back squat',
        figures: 'best 135 lb × 5',
        day: 'Wed 2 Dec',
        isoDate: '2026-12-02',
      },
      // Another year's day carries its year, as every day the app writes.
      {
        key: 'push-up:none',
        exerciseId: 'push-up',
        exercise: 'Push-up',
        figures: 'best 12 reps',
        day: '30 Dec 2025',
        isoDate: '2025-12-30',
      },
    ]);
    expect(recordsStartingLines([], '2026-12-05', 'en-US')).toEqual([]);
  });
});
