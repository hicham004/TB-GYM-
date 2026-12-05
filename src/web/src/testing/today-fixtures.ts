import { signal } from '@angular/core';
import { vi } from 'vitest';
import type { ClientAccessStatus } from '../app/core/access/client-access.store';
import type {
  CoachingFeature,
  FeatureAccessDecision,
  FeatureAccessReason,
} from '../app/core/api/api.models';
import type {
  ClientStarterDayView,
  ClientStarterDueView,
  ClientStarterSessionView,
  ClientTrainingDayResult,
  ClientWeekStandingView,
  ClientWorkoutView,
  SessionGuideExerciseView,
} from '../app/core/api/generated';
import type { UpcomingTraining } from '../app/features/training/training-read.models';

/**
 * Fixtures for the client's Today (Step 3B). The approved scenario (339:2140): Sun 20 Sep 2026, day 7 of
 * week 4 of Maya's block, session "Upper Body — Strength B" (3 exercises, 10 sets).
 */
export const TODAY = '2026-09-20';

export function workout(overrides: Partial<ClientWorkoutView> = {}): ClientWorkoutView {
  const set = (isCompleted: boolean) =>
    ({ isCompleted }) as ClientWorkoutView['exercises'][0]['sets'][0];
  return {
    sessionId: 'session-b',
    mesocycleId: 'block-1',
    workoutExecutionId: null,
    name: 'Upper Body — Strength B',
    coachNotes: 'Top set first.',
    status: null,
    exercises: [
      { sets: [set(false), set(false), set(false), set(false)] },
      { sets: [set(false), set(false), set(false)] },
      { sets: [set(false), set(false), set(false)] },
    ] as ClientWorkoutView['exercises'],
    notes: [],
    executionVersion: null,
    ...overrides,
  };
}

export function day(
  workouts: ClientWorkoutView[] = [],
  allowed = true,
  reason = 'Granted',
): ClientTrainingDayResult {
  return { isAllowed: allowed, accessReason: reason, localDate: TODAY, workouts };
}

export function upcoming(overrides: Partial<UpcomingTraining> = {}): UpcomingTraining {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    localDate: TODAY,
    hasAssignedProgram: true,
    hasVisibleSessions: true,
    searchThrough: '2026-12-19',
    nextSession: null,
    unfinishedWorkouts: [],
    nextSkip: null,
    todayCoverage: {
      activeBlock: {
        id: 'block-1',
        name: 'Upper-Body Strength v3',
        weekNumber: 4,
        weekCount: 8,
        isCurrentWeekPublished: true,
      },
      nextBlockStartDate: null,
    },
    stillHere: null,
    ...overrides,
  };
}

/**
 * TB Gym's starter on its follower's day (the trainee fix plan's CX14b, on CX14a's read): Full Body Starter, two
 * sessions a week for three weeks, started on Thursday 17 Sep, about 35 minutes a session; nothing due, done or next
 * unless the test says so.
 */
export function starterDay(overrides: Partial<ClientStarterDayView> = {}): ClientStarterDayView {
  return {
    programName: 'Full Body Starter',
    followId: 'follow-1',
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
    ...overrides,
  };
}

/** A starter session on a day: Day A today unless the test says otherwise. */
export function starterSession(
  overrides: Partial<ClientStarterSessionView> = {},
): ClientStarterSessionView {
  return {
    sessionId: 'starter-a',
    letter: 'A',
    name: 'Day A',
    weekNumber: 1,
    day: TODAY,
    exerciseCount: 2,
    ...overrides,
  };
}

/** A move's guide, "2 × 8–10" by default. */
export function starterGuide(
  overrides: Partial<SessionGuideExerciseView> = {},
): SessionGuideExerciseView {
  return {
    programExerciseId: 'guide',
    note: null,
    workingSetCount: 2,
    warmUpSetCount: 0,
    repetitionsLow: 8,
    repetitionsHigh: 10,
    restSeconds: 90,
    weight: null,
    weightUnit: null,
    couldLiftAbout: 12,
    sets: [],
    ...overrides,
  };
}

/** The starter's session due today: a goblet squat done once before at 8 kg × 10, and push-ups never done. */
export function starterDue(overrides: Partial<ClientStarterDueView> = {}): ClientStarterDueView {
  return {
    ...starterSession(),
    stillHere: false,
    exercises: [
      {
        exerciseId: 'goblet',
        name: 'Goblet squat',
        guide: starterGuide({ repetitionsLow: 10, repetitionsHigh: 10 }),
        lastTime: {
          date: '2026-09-17',
          bestLoad: 8,
          unit: 'Kilogram',
          repetitions: 10,
          rpe: null,
        },
      },
      {
        exerciseId: 'push-up',
        name: 'Push-up',
        guide: starterGuide({ repetitionsLow: 6, repetitionsHigh: 12 }),
        lastTime: null,
      },
    ],
    moveTo: null,
    ...overrides,
  };
}

/** The day read of a follower of the starter whom no program covers today. */
export function starterDayRead(
  starter: Partial<ClientStarterDayView> = {},
): ClientTrainingDayResult {
  return { ...day(), starter: starterDay(starter) };
}

/**
 * CX14a's week standing of a follower of the starter, as Today's bar draws it (CX14b): week 1 of Full Body Starter, Day A
 * done on Thursday 17 Sep and Day B placed today, Sunday 20 Sep.
 */
export function starterStanding(
  overrides: Partial<ClientWeekStandingView> = {},
): ClientWeekStandingView {
  return {
    kind: 'Starter',
    target: 2,
    done: 1,
    doneOn: null,
    paused: false,
    programName: 'Full Body Starter',
    week: 1,
    weeks: 3,
    pairs: [
      { letter: 'A', day: '2026-09-17', done: true, moved: false },
      { letter: 'B', day: TODAY, done: false, moved: false },
    ],
    rule: 'StarterWeek',
    ruleVersion: '2.0',
    ...overrides,
  };
}

/** The upcoming read of a follower of the starter: no block covers today, none comes later. */
export function starterUpcoming(overrides: Partial<UpcomingTraining> = {}): UpcomingTraining {
  return upcoming({
    hasAssignedProgram: false,
    hasVisibleSessions: false,
    todayCoverage: { activeBlock: null, nextBlockStartDate: null },
    ...overrides,
  });
}

export function decision(
  feature: FeatureAccessDecision['feature'],
  reason: FeatureAccessReason = 'Granted',
): FeatureAccessDecision {
  return {
    feature,
    isAllowed: reason === 'Granted',
    reason,
    enrollmentId: null,
    accessibleFrom: null,
    accessibleUntilExclusive: null,
  };
}

const FEATURES: CoachingFeature[] = [
  'Training',
  'Nutrition',
  'CheckIns',
  'Messaging',
  'ResourceLibrary',
  'Sessions',
];

/** Every feature is in the plan; sessions only for a client with a pack, as the server answers. */
function reasonFor(
  feature: CoachingFeature,
  reasons: Partial<Record<CoachingFeature, FeatureAccessReason>>,
): FeatureAccessReason {
  return reasons[feature] ?? (feature === 'Sessions' ? 'NoEntitlement' : 'Granted');
}

/**
 * A stand-in for ClientAccessStore. Every feature but sessions is granted unless `reasons` says
 * otherwise; `status` other than 'loaded' means no decision is known yet.
 */
export function fakeClientAccess(
  reasons: Partial<Record<CoachingFeature, FeatureAccessReason>> = {},
  status: ClientAccessStatus = 'loaded',
) {
  const decisions = signal<FeatureAccessDecision[] | null>(
    status === 'loaded'
      ? FEATURES.map((feature) => decision(feature, reasonFor(feature, reasons)))
      : null,
  );
  const statusState = signal<ClientAccessStatus>(status);
  const decisionOf = (feature: CoachingFeature) =>
    decisions()?.find((item) => item.feature === feature) ?? null;
  return {
    decisions,
    status: statusState,
    decision: decisionOf,
    notInPlan: (feature: CoachingFeature) => decisionOf(feature)?.reason === 'NoEntitlement',
    load: vi.fn(async () => undefined),
    /** Replaces the decisions, as a completed read would. */
    set(next: Partial<Record<CoachingFeature, FeatureAccessReason>>) {
      decisions.set(FEATURES.map((feature) => decision(feature, reasonFor(feature, next))));
      statusState.set('loaded');
    },
  };
}
