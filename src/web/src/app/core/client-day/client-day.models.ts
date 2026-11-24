import { dayInZone } from '../i18n/house-dates';
import type {
  ClientTrainingDayResult,
  ClientTrainingUpcomingView,
  ClientWorkoutView,
  OwnWorkoutView,
} from '../api/generated';

/**
 * The client's day of training as Today's card decides it (UI plan R7.2a, §5 M0 "The day's store"):
 * the day's two reads, their mapper, and the card's own function, which the client's dock reads too.
 * Nothing here reads a clock: "today" is always the workspace date the server returned. Words stay in
 * the features.
 */

export interface DatedWorkout {
  date: string;
  timeZoneId?: string;
  workout: ClientWorkoutView;
  hasMoreNotes: boolean;
}

export interface UpcomingTraining {
  isAllowed: boolean;
  accessReason: string;
  localDate: string;
  timeZoneId?: string;
  hasAssignedProgram: boolean;
  hasVisibleSessions: boolean;
  searchThrough: string;
  nextSession: { sessionId: string; date: string; name: string } | null;
  unfinishedWorkouts: DatedWorkout[];
  nextSkip: number | null;
  todayCoverage: TodayCoverage | null;
}

/** Which block covers the workspace's today (null when training is not allowed). */
export interface TodayCoverage {
  activeBlock: {
    id: string;
    name: string;
    weekNumber: number;
    weekCount: number;
    isCurrentWeekPublished: boolean;
  } | null;
  nextBlockStartDate: string | null;
}

export function mapUpcomingTraining(value: ClientTrainingUpcomingView): UpcomingTraining {
  return {
    ...value,
    nextSession: value.nextSession ? { ...value.nextSession } : null,
    unfinishedWorkouts: value.unfinishedWorkouts.map((item) => ({ ...item })),
    nextSkip: value.nextSkip == null ? null : Number(value.nextSkip),
    todayCoverage: value.todayCoverage
      ? {
          activeBlock: value.todayCoverage.activeBlock
            ? {
                ...value.todayCoverage.activeBlock,
                weekNumber: Number(value.todayCoverage.activeBlock.weekNumber),
                weekCount: Number(value.todayCoverage.activeBlock.weekCount),
              }
            : null,
          nextBlockStartDate: value.todayCoverage.nextBlockStartDate,
        }
      : null,
  };
}

export interface WorkoutSummary {
  exercises: number;
  sets: number;
  setsLogged: number;
}

/** "Week 4 of 6": the week of the program running today, the hero card's kicker (M1, audit UIQ-16). */
export interface ProgramWeekKicker {
  number: number;
  count: number;
}

export type TrainingCard =
  | { kind: 'hidden' }
  | { kind: 'access-closed'; reason: string }
  | {
      kind: 'scheduled';
      workout: ClientWorkoutView;
      summary: WorkoutSummary;
      moreToday: number;
      week: ProgramWeekKicker | null;
    }
  | {
      kind: 'in-progress';
      workout: ClientWorkoutView;
      summary: WorkoutSummary;
      /**
       * Set for a session of an earlier day still open: the day it was planned for, and the day it
       * was started on the workspace's calendar, which is later for a session done late (TRN-020 v2).
       */
      earlier: { plannedOn: string; startedOn: string } | null;
      /** An earlier workout outranks today's session, which is then offered as a link. */
      alsoToday: ClientWorkoutView | null;
      moreToday: number;
    }
  | {
      kind: 'completed';
      workout: ClientWorkoutView;
      summary: WorkoutSummary;
      week: ProgramWeekKicker | null;
    }
  | {
      /** A workout of one's own not finished yet (TRN-033), whatever day it was started: Carry on. */
      kind: 'own-in-progress';
      workout: OwnWorkoutView;
      summary: WorkoutSummary;
      /** The house's day it was started on. */
      startedOn: string;
    }
  | { kind: 'rest-day'; next: { date: string; name: string } | null }
  | { kind: 'week-not-shared' }
  | { kind: 'between-programs'; startsOn: string }
  | { kind: 'nothing-assigned' };

/** Exercises, sets and the sets logged, of a program's workout or of one's own. */
export function workoutSummary(workout: {
  readonly exercises: readonly { readonly sets: readonly { readonly isCompleted: boolean }[] }[];
}): WorkoutSummary {
  const sets = workout.exercises.flatMap((exercise) => exercise.sets);
  return {
    exercises: workout.exercises.length,
    sets: sets.length,
    setsLogged: sets.filter((set) => set.isCompleted).length,
  };
}

/**
 * Which training card Today shows. `hideWhenNotInPlan` is true when training is outside the plan
 * but something else is in it, so a nutrition-only client is not told nothing is assigned.
 */
export function trainingCard(
  day: ClientTrainingDayResult,
  upcoming: UpcomingTraining,
  hideWhenNotInPlan: boolean,
): TrainingCard {
  if (!day.isAllowed || !upcoming.isAllowed) {
    const reason = day.isAllowed ? upcoming.accessReason : day.accessReason;
    if (reason === 'NoEntitlement') {
      return hideWhenNotInPlan ? { kind: 'hidden' } : { kind: 'nothing-assigned' };
    }
    return { kind: 'access-closed', reason };
  }

  // A workout of one's own not finished comes first: it is what the trainee is in the middle of.
  const own = day.ownWorkout;
  if (own && own.status !== 'Completed') {
    return {
      kind: 'own-in-progress',
      workout: own,
      summary: workoutSummary(own),
      startedOn: own.date,
    };
  }

  // Today's sessions arrive in their programmed order.
  const openToday = day.workouts.filter((workout) => workout.status !== 'Completed');
  const earlier = upcoming.unfinishedWorkouts[0];
  if (earlier) {
    const started = earlier.workout.startedAtUtc;
    return {
      kind: 'in-progress',
      workout: earlier.workout,
      summary: workoutSummary(earlier.workout),
      earlier: {
        plannedOn: earlier.date,
        startedOn: started
          ? dayInZone(started, earlier.timeZoneId ?? upcoming.timeZoneId ?? null)
          : earlier.date,
      },
      alsoToday: openToday[0] ?? null,
      moreToday: Math.max(0, openToday.length - 1),
    };
  }

  const active = upcoming.todayCoverage?.activeBlock;
  const week = active ? { number: active.weekNumber, count: active.weekCount } : null;
  const primary = openToday[0];
  if (primary) {
    const moreToday = openToday.length - 1;
    return primary.status === 'InProgress'
      ? {
          kind: 'in-progress',
          workout: primary,
          summary: workoutSummary(primary),
          earlier: null,
          alsoToday: null,
          moreToday,
        }
      : { kind: 'scheduled', workout: primary, summary: workoutSummary(primary), moreToday, week };
  }

  if (day.workouts.length > 0) {
    return {
      kind: 'completed',
      workout: day.workouts[0],
      summary: workoutSummary(day.workouts[0]),
      week,
    };
  }

  // No workout today: the coverage says why, so a gap or an unshared week is never a rest day.
  const coverage = upcoming.todayCoverage;
  if (!coverage?.activeBlock) {
    return coverage?.nextBlockStartDate
      ? { kind: 'between-programs', startsOn: coverage.nextBlockStartDate }
      : { kind: 'nothing-assigned' };
  }
  if (!coverage.activeBlock.isCurrentWeekPublished) {
    return { kind: 'week-not-shared' };
  }
  return {
    kind: 'rest-day',
    next: upcoming.nextSession
      ? { date: upcoming.nextSession.date, name: upcoming.nextSession.name }
      : null,
  };
}
