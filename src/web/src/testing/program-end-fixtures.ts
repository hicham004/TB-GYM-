import type { ProgramEndView, ProgramProgressLineView } from '../app/core/api/generated';

/**
 * A program's end as CX22a's read and finish carry it (TRN-050), for the trainee fix plan's CX22b. Imports no test
 * runner, so the mocked Playwright specs use it too. The defaults: TB Gym's starter of three weeks, six sessions done
 * from Thu 3 Sep to Sun 20 Sep 2026 (three house weeks from Monday), the goblet squat stronger and said, the push-up by
 * reps, and Strength Base 1 after it.
 */

/** A lift's first numbers against its last; kg, said, from day 1 to Sun 20 Sep, unless the test says otherwise. */
export function endLine(overrides: Partial<ProgramProgressLineView> = {}): ProgramProgressLineView {
  return {
    exerciseId: 'goblet-squat',
    exerciseName: 'Goblet squat',
    unit: 'Kilogram',
    first: { on: '2026-09-03', repetitions: 10, load: 8 },
    last: { on: '2026-09-20', repetitions: 10, load: 14 },
    best: null,
    stronger: true,
    headline: true,
    ...overrides,
  };
}

export function starterEndView(overrides: Partial<ProgramEndView> = {}): ProgramEndView {
  return {
    kind: 'Starter',
    id: 'follow-1',
    name: 'Full Body Starter',
    today: '2026-09-20',
    weekCount: 3,
    sessionCount: 6,
    doneCount: 6,
    firstWorkoutOn: '2026-09-03',
    lastWorkoutOn: '2026-09-20',
    weeksTaken: 3,
    lines: [
      endLine(),
      endLine({
        exerciseId: 'push-up',
        exerciseName: 'Push-up',
        unit: null,
        first: { on: '2026-09-03', repetitions: 8, load: null },
        last: { on: '2026-09-17', repetitions: 12, load: null },
        headline: false,
      }),
    ],
    again: { listingId: 'listing-starter', name: 'Full Body Starter' },
    next: { listingId: 'listing-strength-base-1', name: 'Strength Base 1' },
    progressRuleKey: 'ProgramProgress',
    progressRuleVersion: 1,
    ...overrides,
  };
}

/**
 * A house program's end (CX22a's `ProgramEndView` of kind Program), for the trainee fix plan's CX22c: Strength Base 1,
 * four weeks of two sessions, all eight done from Thu 3 Sep to Sat 26 Sep 2026. The back squat ended stronger, with a
 * best above both marks (its last week lighter on purpose, L279), and is the one the finish says; the bench press ended
 * lighter, said as it is; the row ended stronger with no best. Strength Base 1 can be run again and Strength Base 2
 * comes next.
 */
export function houseProgramEndView(overrides: Partial<ProgramEndView> = {}): ProgramEndView {
  return {
    kind: 'Program',
    id: 'program-1',
    name: 'Strength Base 1',
    today: '2026-09-26',
    weekCount: 4,
    sessionCount: 8,
    doneCount: 8,
    firstWorkoutOn: '2026-09-03',
    lastWorkoutOn: '2026-09-26',
    weeksTaken: 4,
    lines: [
      endLine({
        exerciseId: 'back-squat',
        exerciseName: 'Back Squat',
        first: { on: '2026-09-03', repetitions: 5, load: 70 },
        last: { on: '2026-09-26', repetitions: 5, load: 72.5 },
        best: { on: '2026-09-19', repetitions: 5, load: 80 },
      }),
      endLine({
        exerciseId: 'bench-press',
        exerciseName: 'Bench Press',
        first: { on: '2026-09-03', repetitions: 5, load: 50 },
        last: { on: '2026-09-26', repetitions: 5, load: 47.5 },
        best: { on: '2026-09-19', repetitions: 5, load: 55 },
        stronger: false,
        headline: false,
      }),
      endLine({
        exerciseId: 'barbell-row',
        exerciseName: 'Barbell Row',
        first: { on: '2026-09-05', repetitions: 8, load: 50 },
        last: { on: '2026-09-24', repetitions: 8, load: 55 },
        headline: false,
      }),
    ],
    again: { listingId: 'listing-strength-base-1', name: 'Strength Base 1' },
    next: { listingId: 'listing-strength-base-2', name: 'Strength Base 2' },
    progressRuleKey: 'ProgramProgress',
    progressRuleVersion: 1,
    ...overrides,
  };
}
