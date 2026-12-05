import { describe, expect, it } from 'vitest';
import type { WorkoutStartingLineView } from '../../core/api/generated';
import {
  mapStartingLines,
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
});
