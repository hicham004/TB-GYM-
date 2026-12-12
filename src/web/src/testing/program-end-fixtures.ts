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
