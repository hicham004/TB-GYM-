import { dayInZone } from '../i18n/house-dates';
import type {
  ClientStarterDayView,
  ClientStarterSessionView,
  ClientTrainingDayResult,
  ClientTrainingUpcomingView,
  ClientWorkoutView,
  OwnWorkoutView,
  PreviousExercisePerformanceView,
  SessionGuideExerciseView,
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
  /**
   * A program's workout left open when its plan stopped (TRN-040, CX20a2): on Upcoming's first page alone, to be
   * finished and nothing more logged. Missing reads as false.
   */
  finishOnly?: boolean;
  /** Its program's name, on a finish-only item alone (CX20a2's L152); missing reads as none. */
  programName?: string | null;
}

export interface UpcomingTraining {
  isAllowed: boolean;
  accessReason: string;
  localDate: string;
  timeZoneId?: string;
  hasAssignedProgram: boolean;
  hasVisibleSessions: boolean;
  searchThrough: string;
  /** A program's next session, or for a follower of TB Gym's starter its next placed one, with its letter (CX14a). */
  nextSession: { sessionId: string; date: string; name: string; letter?: string | null } | null;
  unfinishedWorkouts: DatedWorkout[];
  nextSkip: number | null;
  todayCoverage: TodayCoverage | null;
  /**
   * For a trainee of TB Gym's own space with a program: the earliest session of this house week planned before today
   * and not started, which Training's "Do it now" starts late (TRN-020 v2, CX14a); null otherwise.
   */
  stillHere: { sessionId: string; date: string; name: string } | null;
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
    nextSession: value.nextSession
      ? {
          sessionId: value.nextSession.sessionId,
          date: value.nextSession.date,
          name: value.nextSession.name,
          letter: value.nextSession.letter ?? null,
        }
      : null,
    stillHere: value.stillHere
      ? {
          sessionId: value.stillHere.sessionId,
          date: value.stillHere.date,
          name: value.stillHere.name,
        }
      : null,
    unfinishedWorkouts: value.unfinishedWorkouts.map((item) => ({
      ...item,
      finishOnly: item.finishOnly === true,
      programName: item.programName ?? null,
    })),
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

/** A session of TB Gym's starter on its follower's day (TRN-039, CX14a's `ClientStarterSessionView`). */
export interface StarterSessionDay {
  readonly sessionId: string;
  /** A, B, … by its place in its program week. */
  readonly letter: string;
  /** As the page before a session names it: "Day A". */
  readonly name: string;
  readonly weekNumber: number;
  /** The day it is placed on, or the day it was done once done. */
  readonly day: string;
  /** The moves a start would take now. */
  readonly exerciseCount: number;
}

/** A move of the session due: the library's name, its guide (`SessionGuide`) and last time (TRN-029). */
export interface StarterMoveDay {
  readonly exerciseId: string;
  readonly name: string;
  readonly guide: SessionGuideExerciseView;
  /** The trainee's own last sets of it, in the unit they were logged in; null the first time. */
  readonly lastTime: PreviousExercisePerformanceView | null;
}

/** The starter's session due today, or still here from an earlier day of this house week (L83). */
export interface StarterDueDay extends StarterSessionDay {
  readonly stillHere: boolean;
  readonly moves: readonly StarterMoveDay[];
  /** While still here, the day "Move it to" names (CX14b2 sends it); null when there is none. */
  readonly moveTo: string | null;
}

/** TB Gym's starter as its follower's day holds it (`StarterWeek` 2.0, CX14a): nothing in it counts a miss. */
export interface StarterDay {
  readonly programName: string;
  readonly followId: string;
  readonly version: number;
  /** This house week's first day, which a pause names. */
  readonly weekOf: string;
  readonly programWeek: number;
  readonly weekCount: number;
  readonly weekSessionCount: number;
  readonly weekDoneCount: number;
  readonly doneCount: number;
  readonly sessionCount: number;
  readonly startsOn: string;
  readonly paused: boolean;
  /** Today is the house week's first day and the week places a session after today. */
  readonly newWeek: boolean;
  readonly minutesPerSession: number | null;
  readonly due: StarterDueDay | null;
  readonly doneToday: StarterSessionDay | null;
  readonly weekDoneToday: boolean;
  readonly next: StarterSessionDay | null;
  /** The day its first session ever was finished; null while none was. */
  readonly firstDoneOn: string | null;
  readonly finished: boolean;
}

const wholeNumber = (value: number | string): number => Number(value);

function mapStarterSession(view: ClientStarterSessionView): StarterSessionDay {
  return {
    sessionId: view.sessionId,
    letter: view.letter,
    name: view.name,
    weekNumber: wholeNumber(view.weekNumber),
    day: view.day,
    exerciseCount: wholeNumber(view.exerciseCount),
  };
}

export function mapStarterDay(view: ClientStarterDayView): StarterDay {
  const due = view.due;
  return {
    programName: view.programName,
    followId: view.followId,
    version: wholeNumber(view.version),
    weekOf: view.weekOf,
    programWeek: wholeNumber(view.programWeek),
    weekCount: wholeNumber(view.weekCount),
    weekSessionCount: wholeNumber(view.weekSessionCount),
    weekDoneCount: wholeNumber(view.weekDoneCount),
    doneCount: wholeNumber(view.doneCount),
    sessionCount: wholeNumber(view.sessionCount),
    startsOn: view.startsOn,
    paused: view.paused,
    newWeek: view.newWeek,
    minutesPerSession:
      view.minutesPerSession === null || view.minutesPerSession === undefined
        ? null
        : wholeNumber(view.minutesPerSession),
    due: due
      ? {
          ...mapStarterSession(due),
          stillHere: due.stillHere,
          moves: due.exercises.map((move) => ({
            exerciseId: move.exerciseId,
            name: move.name,
            guide: move.guide,
            lastTime: move.lastTime ?? null,
          })),
          moveTo: due.moveTo ?? null,
        }
      : null,
    doneToday: view.doneToday ? mapStarterSession(view.doneToday) : null,
    weekDoneToday: view.weekDoneToday,
    next: view.next ? mapStarterSession(view.next) : null,
    firstDoneOn: view.firstDoneOn ?? null,
    finished: view.finished,
  };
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
      /**
       * Upcoming's first unfinished workout is a program's left open when its plan stopped (TRN-040, CX20b5): it can
       * only be finished. The card and the plate keep a workout begun's kind; only the card's words change.
       */
      finishOnly: boolean;
      /** That workout's program, which the card names; null otherwise. */
      programName: string | null;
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
      /** Today's first program session not finished, which a workout of one's own never stands for (TRN-045). */
      alsoToday: ClientWorkoutView | null;
    }
  | {
      kind: 'rest-day';
      next: { date: string; name: string } | null;
      /** A session of this house week not started, which Training's "Do it now" takes (CX14b, L88). */
      stillHere: { sessionId: string; date: string; name: string } | null;
    }
  /** TB Gym's starter's session due today, or still here from an earlier day of this week (CX14b). */
  | { kind: 'starter-due'; starter: StarterDay; due: StarterDueDay }
  /** A starter session finished today, and whether it finished its program week. */
  | {
      kind: 'starter-done';
      starter: StarterDay;
      done: StarterSessionDay;
      weekDone: boolean;
      next: StarterSessionDay | null;
    }
  /** A day of the starter with nothing due: before its start day, a rest day, a new week or a paused one. */
  | { kind: 'starter-rest'; starter: StarterDay; next: StarterSessionDay | null; everDone: boolean }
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

  // Today's sessions arrive in their programmed order.
  const openToday = day.workouts.filter((workout) => workout.status !== 'Completed');

  // A workout of one's own not finished comes first: it is what the trainee is in the middle of.
  const own = day.ownWorkout;
  if (own && own.status !== 'Completed') {
    return {
      kind: 'own-in-progress',
      workout: own,
      summary: workoutSummary(own),
      startedOn: own.date,
      alsoToday: openToday[0] ?? null,
    };
  }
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
      // The order stays (L212): a workout of one's own in progress still leads it.
      finishOnly: earlier.finishOnly === true,
      programName: earlier.finishOnly === true ? (earlier.programName ?? null) : null,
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
          finishOnly: false,
          programName: null,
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
  if (coverage?.activeBlock) {
    if (!coverage.activeBlock.isCurrentWeekPublished) {
      return { kind: 'week-not-shared' };
    }
    return {
      kind: 'rest-day',
      next: upcoming.nextSession
        ? { date: upcoming.nextSession.date, name: upcoming.nextSession.name }
        : null,
      stillHere: upcoming.stillHere,
    };
  }
  // TB Gym's starter stands where a program's day would (CX14b): the server sends it only while no program block
  // covers today (L85), so a running program always wins, and a program still to come waits behind it.
  if (day.starter) return starterCard(mapStarterDay(day.starter));
  return coverage?.nextBlockStartDate
    ? { kind: 'between-programs', startsOn: coverage.nextBlockStartDate }
    : { kind: 'nothing-assigned' };
}

/**
 * The starter's card (CX14b): a session due or still here first (the plate's START opens it), then one finished today,
 * then a day with nothing due. A session still here is said by its day, never counted (R11).
 */
function starterCard(starter: StarterDay): TrainingCard {
  if (starter.due) return { kind: 'starter-due', starter, due: starter.due };
  if (starter.doneToday) {
    return {
      kind: 'starter-done',
      starter,
      done: starter.doneToday,
      weekDone: starter.weekDoneToday,
      next: starter.next,
    };
  }
  return {
    kind: 'starter-rest',
    starter,
    next: starter.next,
    everDone: starter.firstDoneOn !== null,
  };
}

/** The starter's three kinds of Today's card. */
export const STARTER_KINDS: readonly TrainingCard['kind'][] = [
  'starter-due',
  'starter-done',
  'starter-rest',
];

/**
 * What the day's two reads say beyond the card, for the dock's plate (the trainee fix plan's CX14c, on CX14a's `week`):
 * all from the day read's `week`, which the server sends for a trainee of TB Gym's own space alone, so a coach's client
 * gets none of it.
 */
export interface DayFacts {
  /** Upcoming's next session's day, kept only while the day read carries `week`. */
  readonly nextOn: string | null;
  /** The week's standing was reached today (`week.weekDoneOn` is the day's `localDate`). */
  readonly weekDoneToday: boolean;
  /** A workout was finished on an earlier day of this house week (CX18's dinner face reads it). */
  readonly trainedBefore: boolean;
  /** A workout was finished today, a program's or one's own: the day's mark, from a read alone (B21). */
  readonly trainedToday: boolean;
}

/** No facts: a coach's client, and a day kept before CX14c's reads. */
export const NO_DAY_FACTS: DayFacts = {
  nextOn: null,
  weekDoneToday: false,
  trainedBefore: false,
  trainedToday: false,
};

/** The plate's facts from the day read and upcoming (CX14c); upcoming may be missing when its read failed. */
export function dayFactsOf(
  day: ClientTrainingDayResult,
  upcoming: UpcomingTraining | null,
): DayFacts {
  const week = day.week;
  if (!week) return NO_DAY_FACTS;
  return {
    nextOn: upcoming?.nextSession?.date ?? null,
    weekDoneToday: week.weekDoneOn != null && week.weekDoneOn === day.localDate,
    trainedBefore: week.trainedBeforeToday,
    trainedToday: Number(week.trainedToday) > 0,
  };
}
