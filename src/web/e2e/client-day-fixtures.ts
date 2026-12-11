import { offersView } from '../src/testing/offer-fixtures';

/**
 * The client's day as `GET /api/training/me/today` and `/upcoming` answer it under mocks: a session of
 * Upper Body — Strength B and every state of Today's card. Today's checks (client-today.e2e.ts) and the
 * dock's (client-dock.e2e.ts, the plate of UI plan R7.2b) share them, and `mockSession` answers a rest
 * day with them for any client, so no client page logs a 404 for the plate's reads.
 */
export const TODAY = '2026-09-20';
export const trainingWeek = {
  isAllowed: true,
  accessReason: 'Granted',
  localDate: TODAY,
  weekStart: '2026-09-14',
  days: ['14', '15', '16', '17', '18', '19', '20'].map((date, index) => ({
    date: `2026-09-${date}`,
    scheduled: index === 0 || index === 2 || index === 6 ? 1 : 0,
    completed: index === 0 || index === 2 ? 1 : 0,
  })),
};

export const sets = (count: number, done = 0) =>
  Array.from({ length: count }, (_, index) => ({ isCompleted: index < done }));
export const strengthB = (overrides: Record<string, unknown> = {}) => ({
  sessionId: '00000000-0000-4000-8000-00000000b001',
  mesocycleId: '00000000-0000-4000-8000-00000000a001',
  workoutExecutionId: null,
  name: 'Upper Body — Strength B',
  coachNotes: 'Top set first. Stop the back-off sets if bar speed drops.',
  status: null,
  exercises: [{ sets: sets(4) }, { sets: sets(3) }, { sets: sets(3) }],
  notes: [],
  executionVersion: null,
  ...overrides,
});
export const coverage = (published = true) => ({
  activeBlock: {
    id: 'block',
    name: 'Upper-Body Strength v3',
    weekNumber: 4,
    weekCount: 8,
    isCurrentWeekPublished: published,
  },
  nextBlockStartDate: null,
});
export const day = (workouts: unknown[] = [], isAllowed = true, accessReason = 'Granted') => ({
  isAllowed,
  accessReason,
  localDate: TODAY,
  workouts,
});
export const upcoming = (overrides: Record<string, unknown> = {}) => ({
  isAllowed: true,
  accessReason: 'Granted',
  localDate: TODAY,
  timeZoneId: 'Asia/Beirut',
  hasAssignedProgram: true,
  hasVisibleSessions: true,
  searchThrough: '2026-12-19',
  nextSession: null,
  unfinishedWorkouts: [],
  nextSkip: null,
  todayCoverage: coverage(),
  ...overrides,
});

/** Each state and the heading it must show. */
export const STATES = {
  scheduled: { day: day([strengthB()]), upcoming: upcoming(), heading: 'Upper Body — Strength B' },
  'in progress': {
    day: day([
      strengthB({
        status: 'InProgress',
        workoutExecutionId: 'x',
        exercises: [{ sets: sets(4, 4) }, { sets: sets(3) }, { sets: sets(3) }],
      }),
    ]),
    upcoming: upcoming(),
    heading: 'Upper Body — Strength B',
  },
  completed: {
    day: day([strengthB({ status: 'Completed', workoutExecutionId: 'x' })]),
    upcoming: upcoming(),
    heading: 'Upper Body — Strength B',
  },
  'rest day': {
    day: day(),
    upcoming: upcoming({
      nextSession: { sessionId: 'next', date: '2026-09-22', name: 'Lower Body — Strength A' },
    }),
    heading: 'Rest day',
  },
  'week not shared': {
    day: day(),
    upcoming: upcoming({ todayCoverage: coverage(false) }),
    heading: 'This week’s plan is on its way.',
  },
  'between programs': {
    day: day(),
    upcoming: upcoming({ todayCoverage: { activeBlock: null, nextBlockStartDate: '2026-10-05' } }),
    heading: 'Your next program starts Mon 5 Oct',
  },
  'nothing assigned': {
    day: day(),
    upcoming: upcoming({
      hasAssignedProgram: false,
      todayCoverage: { activeBlock: null, nextBlockStartDate: null },
    }),
    heading: 'Nothing assigned yet',
  },
  'access closed': {
    day: day([], false, 'Paused'),
    upcoming: upcoming(),
    heading: 'Training is not available',
  },
} as const;

/** A session of TB Gym's starter on a day (the trainee fix plan's CX14b, on CX14a's read): Day A today by default. */
export const starterSession = (overrides: Record<string, unknown> = {}) => ({
  sessionId: '00000000-0000-4000-8000-00000000c0a1',
  letter: 'A',
  name: 'Day A',
  weekNumber: 1,
  day: TODAY,
  exerciseCount: 4,
  ...overrides,
});
const starterGuide = (low: number, high: number) => ({
  programExerciseId: `guide-${low}-${high}`,
  note: null,
  workingSetCount: 2,
  warmUpSetCount: 0,
  repetitionsLow: low,
  repetitionsHigh: high,
  restSeconds: 90,
  weight: null,
  weightUnit: null,
  couldLiftAbout: 12,
  sets: [],
});
const lastTime = (bestLoad: number | null, repetitions: number) => ({
  date: '2026-09-17',
  bestLoad,
  unit: bestLoad === null ? null : 'Kilogram',
  repetitions,
  rpe: null,
});
/** Day A due: four moves, two done once before. */
export const starterDue = (overrides: Record<string, unknown> = {}) => ({
  ...starterSession(),
  stillHere: false,
  exercises: [
    {
      exerciseId: 'goblet',
      name: 'Goblet squat',
      guide: starterGuide(10, 10),
      lastTime: lastTime(8, 10),
    },
    { exerciseId: 'push-up', name: 'Push-up', guide: starterGuide(6, 12), lastTime: null },
    {
      exerciseId: 'row',
      name: 'One-arm dumbbell row',
      guide: starterGuide(8, 10),
      lastTime: lastTime(12, 10),
    },
    { exerciseId: 'bridge', name: 'Glute bridge', guide: starterGuide(12, 12), lastTime: null },
  ],
  moveTo: null,
  ...overrides,
});
/**
 * The day read of a follower of the starter whom no program covers today: Full Body Starter, two sessions a week for
 * three weeks, about 35 minutes each, started Thursday 17 Sep; nothing due, done or next unless the test says so.
 */
export const starterDay = (starter: Record<string, unknown> = {}) => ({
  ...day(),
  starter: {
    programName: 'Full Body Starter',
    followId: '00000000-0000-4000-8000-00000000f011',
    version: 3,
    weekOf: '2026-09-14',
    rule: 'StarterWeek',
    ruleVersion: '2.0',
    programWeek: 1,
    weekCount: 3,
    weekSessionCount: 2,
    weekDoneCount: 0,
    doneCount: 0,
    sessionCount: 6,
    startsOn: '2026-09-17',
    paused: false,
    newWeek: false,
    minutesPerSession: 35,
    due: null,
    doneToday: null,
    weekDoneToday: false,
    next: null,
    firstDoneOn: null,
    finished: false,
    ...starter,
  },
});

/**
 * CX14a's week standing of a follower of the starter, as Today's bar draws it (the trainee fix plan's CX14b2): week 1
 * of Full Body Starter, Day A on Thursday 17 Sep and Day B today, neither done yet.
 */
export const starterStanding = (overrides: Record<string, unknown> = {}) => ({
  kind: 'Starter',
  target: 2,
  done: 0,
  doneOn: null,
  paused: false,
  programName: 'Full Body Starter',
  week: 1,
  weeks: 3,
  pairs: [
    { letter: 'A', day: '2026-09-17', done: false, moved: false },
    { letter: 'B', day: TODAY, done: false, moved: false },
  ],
  rule: 'StarterWeek',
  ruleVersion: '2.0',
  ...overrides,
});

/**
 * TB Gym's offers from the log (the trainee fix plan's CX21a), as `mockSession` answers `GET /api/training/me/offers`
 * for any trainee of the house: no offer, on Today's date, unless the spec answers otherwise (CX21b1).
 */
export const NO_OFFER = offersView(null, { today: TODAY });
