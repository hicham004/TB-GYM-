import type { FeatureAccessDecision, FeatureAccessReason } from '../../core/api/api.models';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import { dayInZone } from '../../core/i18n/house-dates';
import type {
  CheckInAssignmentListItem,
  CheckInAssignmentListView,
  ClientTrainingDayResult,
  ClientTrainingWeekView,
  ClientWorkoutView,
  OwnPlansView,
  OwnWorkoutView,
} from '../../core/api/generated';
import { todaySessions, type TodaySessions } from '../account/own-sessions.models';

export interface TrainingWeek {
  isAllowed: boolean;
  accessReason: string;
  localDate: string;
  weekStart: string;
  /** A program's sessions planned and done each day, and the workouts of one's own finished (TRN-033). */
  days: { date: string; scheduled: number; completed: number; ownCompleted: number }[];
}

export function mapTrainingWeek(value: ClientTrainingWeekView): TrainingWeek {
  return {
    ...value,
    days: value.days.map((day) => ({
      date: day.date,
      scheduled: Number(day.scheduled),
      completed: Number(day.completed),
      // A read from before workouts of one's own carries none.
      ownCompleted: Number(day.ownCompleted ?? 0),
    })),
  };
}

/**
 * A day of the week strip is ticked once every session its program planned is done and anything was done:
 * a session, or a workout of one's own (trainee fix plan T6, V6).
 */
export function weekDayDone(day: TrainingWeek['days'][number]): boolean {
  return day.completed >= day.scheduled && day.completed + day.ownCompleted > 0;
}

/**
 * How much of a day's ring is filled, 0 to 100: the sessions done and the workouts of one's own, over the
 * sessions planned and those workouts (V6). An open session beside a finished workout of one's own is half.
 */
export function weekDayShare(day: TrainingWeek['days'][number]): number {
  const total = day.scheduled + day.ownCompleted;
  return total === 0 ? 0 : Math.min(100, (100 * (day.completed + day.ownCompleted)) / total);
}
import type { Conversation } from '../messaging/messaging.models';
import type { NutritionDay } from '../nutrition/nutrition.models';
import type { UpcomingTraining } from '../training/training-read.models';

/**
 * The rules behind the client's Today (339:2140 and its annotations), kept apart from the template
 * so every state has a fixed test. Nothing here reads a clock: "today" is always the workspace date
 * the server returned.
 */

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

/** The outcome of one section's own read. `missing` is a 404, `denied` a 403. */
export type ReadState<T> =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'missing' }
  | { kind: 'denied' }
  | { kind: 'ok'; value: T };

export type RowState<T> =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'closed'; reason: FeatureAccessReason }
  | { kind: 'ready'; value: T };

/**
 * One feature's access decision against its read. A feature outside the plan has no row, a closed
 * one says why, and null leaves the rest to the read.
 */
function rowAccess<T>(
  decision: FeatureAccessDecision | null,
  read: ReadState<unknown>,
): RowState<T> | null {
  if (decision && !decision.isAllowed) {
    return decision.reason === 'NoEntitlement'
      ? { kind: 'hidden' }
      : { kind: 'closed', reason: decision.reason };
  }
  if (read.kind === 'loading') return { kind: 'loading' };
  if (read.kind === 'failed') return { kind: 'failed' };
  if (read.kind === 'denied') {
    // Refused while the decision is unknown: say it is closed without inventing a reason.
    return { kind: 'closed', reason: decision?.reason ?? 'Granted' };
  }
  return null;
}

export type NutritionRow =
  | { kind: 'no-plan' }
  | { kind: 'planned'; total: number }
  | { kind: 'logging'; logged: number; total: number }
  | { kind: 'completed'; logged: number; total: number };

/**
 * The nutrition row. The day read answers 404 both for "no plan today" and "no access", so a 404 is
 * "no plan" only once the access decision says nutrition is allowed; while the decision is still
 * loading the row keeps loading, and if it could not be read the row offers a retry.
 */
export function nutritionRow(
  decision: FeatureAccessDecision | null,
  accessStatus: 'idle' | 'loading' | 'loaded' | 'failed',
  read: ReadState<NutritionDay>,
): RowState<NutritionRow> {
  const access = rowAccess<NutritionRow>(decision, read);
  if (access) return access;
  if (read.kind === 'missing') {
    if (decision?.isAllowed) return { kind: 'ready', value: { kind: 'no-plan' } };
    return accessStatus === 'failed' ? { kind: 'failed' } : { kind: 'loading' };
  }
  if (read.kind !== 'ok') return { kind: 'failed' };
  const day = read.value;
  const total = day.slots.length;
  const logged = day.slots.filter((slot) => slot.selectedChoiceId).length;
  if (day.logStatus === 'Completed')
    return { kind: 'ready', value: { kind: 'completed', logged, total } };
  if (day.logStatus === 'InProgress')
    return { kind: 'ready', value: { kind: 'logging', logged, total } };
  return { kind: 'ready', value: { kind: 'planned', total } };
}

export type CheckInRow =
  | {
      kind: 'due';
      /** The row opens this check-in directly, at the question it was left on. */
      assignmentId: string;
      title: string;
      dueDate: string;
      when: 'today' | 'later' | 'overdue';
      draft: boolean;
    }
  | { kind: 'submitted-today'; title: string }
  | { kind: 'reviewed-today'; title: string }
  | { kind: 'nothing-due' };

/**
 * The check-in row: the open assignment (not started or a draft) due first; otherwise one sent today.
 * Only the first page (50, newest due date first) is read, so an open assignment beyond it is missed.
 */
export function checkInRow(
  decision: FeatureAccessDecision | null,
  read: ReadState<CheckInAssignmentListView>,
  today: string | null,
): RowState<CheckInRow> {
  const access = rowAccess<CheckInRow>(decision, read);
  if (access) return access;
  if (read.kind !== 'ok') return { kind: 'failed' };
  const items = read.value.items;
  const isOpen = (item: CheckInAssignmentListItem) =>
    item.response === null || item.response.status === 'Draft';
  const next = items
    .filter(isOpen)
    .sort((a, b) => a.assignment.dueDate.localeCompare(b.assignment.dueDate))[0];
  if (next) {
    const due = next.assignment.dueDate;
    const when = today === null || due > today ? 'later' : due === today ? 'today' : 'overdue';
    return {
      kind: 'ready',
      value: {
        kind: 'due',
        assignmentId: next.assignment.id,
        title: next.assignment.formTitle,
        dueDate: due,
        when,
        draft: next.response?.status === 'Draft',
      },
    };
  }
  // Whether one was sent today needs the workspace's date: until Today has it, the row waits rather
  // than saying "Nothing due" for a moment before "Sent today" (audit A9, CLIENT-17).
  if (today === null && items.some((item) => item.response?.submittedDate)) {
    return { kind: 'loading' };
  }
  const sentToday =
    today === null ? undefined : items.find((item) => item.response?.submittedDate === today);
  if (sentToday?.response?.status === 'Submitted') {
    return {
      kind: 'ready',
      value: { kind: 'submitted-today', title: sentToday.assignment.formTitle },
    };
  }
  if (sentToday?.response?.status === 'Reviewed') {
    return {
      kind: 'ready',
      value: { kind: 'reviewed-today', title: sentToday.assignment.formTitle },
    };
  }
  return { kind: 'ready', value: { kind: 'nothing-due' } };
}

/**
 * A pack that has ended, or none at all: Today says nothing of sessions and need not ask the server.
 * Any other answer, a pause or a pack still to come among them, is said in the row's own words.
 */
export function sessionsAreClosed(
  decision: FeatureAccessDecision | null,
  accessStatus: 'idle' | 'loading' | 'loaded' | 'failed',
): boolean {
  if (accessStatus !== 'loaded') return false;
  return (
    !decision ||
    decision.reason === 'NoEntitlement' ||
    decision.reason === 'Expired' ||
    decision.reason === 'Cancelled'
  );
}

/**
 * The 1-on-1 sessions row (critique B10c, SES-007): the client's balance, from the read My plan makes.
 * Unlike the rows beside it, it says nothing while it cannot be sure of a pack: with the access answer
 * lost too, a failed read may be a client who has none.
 */
export function sessionsRow(
  decision: FeatureAccessDecision | null,
  accessStatus: 'idle' | 'loading' | 'loaded' | 'failed',
  read: ReadState<OwnPlansView>,
  locale: string,
): RowState<TodaySessions> {
  if (sessionsAreClosed(decision, accessStatus)) return { kind: 'hidden' };
  if (read.kind === 'loading') return { kind: 'loading' };
  if (read.kind === 'failed') return decision ? { kind: 'failed' } : { kind: 'hidden' };
  if (read.kind !== 'ok') return { kind: 'hidden' };
  const value = todaySessions(read.value, locale);
  return value ? { kind: 'ready', value } : { kind: 'hidden' };
}

/**
 * The coach's latest message (M1): the newest one the coach wrote, even after the client replied
 * (audit CLIENT-13). Shown only when the coach has written something still there; a closed
 * conversation shows its reason instead of the text, and messaging outside the plan shows nothing.
 */
export function coachMessage(
  decision: FeatureAccessDecision | null,
  read: ReadState<Conversation | null>,
): RowState<Conversation> {
  if (decision?.reason === 'NoEntitlement') return { kind: 'hidden' };
  if (read.kind === 'loading') return { kind: 'loading' };
  if (read.kind !== 'ok') return read.kind === 'failed' ? { kind: 'failed' } : { kind: 'hidden' };
  const conversation = read.value;
  return conversation?.latestFromCounterpart
    ? { kind: 'ready', value: conversation }
    : { kind: 'hidden' };
}

/**
 * Why a feature is closed, short enough for a row's status line, in the words of who reads it (T3b): a
 * coach's client reads the coaching words, a trainee of TB Gym's own space (Max included) TB Gym's, and
 * while who reads is unknown, words naming neither a coach nor TB Gym.
 */
export function rowAccessLabel(reason: FeatureAccessReason, voice: ClientVoice): string {
  if (voice !== 'client') return rowClosedWithoutACoach(reason, voice !== 'unknown');
  switch (reason) {
    case 'RelationshipBlocked':
      return $localize`Your coach has paused your access`;
    case 'Paused':
      return $localize`Your coaching plan is paused`;
    case 'Expired':
      return $localize`Your coaching plan has ended`;
    case 'Cancelled':
      return $localize`Your coaching plan was cancelled`;
    case 'PaymentRequired':
      return $localize`Your coaching plan is waiting for payment`;
    case 'NotStarted':
      return $localize`Your coaching plan has not started yet`;
    case 'NoEntitlement':
      return $localize`Not in your plan. Ask your coach.`;
    case 'MembershipInactive':
      return $localize`Your coaching has ended`;
    case 'PlatformBlocked':
      return $localize`Your account is blocked`;
    default:
      return $localize`Not available right now`;
  }
}

/** A row's closed reasons without a coach: as TB Gym says them to its trainee, or true for anyone. */
function rowClosedWithoutACoach(reason: FeatureAccessReason, house: boolean): string {
  switch (reason) {
    case 'RelationshipBlocked':
      return house ? $localize`TB Gym has paused your access` : $localize`Your access is paused`;
    case 'Paused':
      return $localize`Your plan is paused`;
    case 'Expired':
      return $localize`Your plan has ended`;
    case 'Cancelled':
      return $localize`Your plan was cancelled`;
    case 'PaymentRequired':
      return $localize`Your plan is waiting for payment`;
    case 'NotStarted':
      return $localize`Your plan hasn’t started yet`;
    case 'NoEntitlement':
      return $localize`Not in your plan.`;
    case 'MembershipInactive':
      return house
        ? $localize`You no longer train with TB Gym`
        : $localize`Your place here has ended`;
    case 'PlatformBlocked':
      return $localize`Your account is blocked`;
    default:
      return $localize`Not available right now`;
  }
}
