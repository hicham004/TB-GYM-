import type { FeatureAccessDecision, FeatureAccessReason } from '../../core/api/api.models';
import type { ClientVoice } from '../../core/client-self/client-self.store';
import type {
  CheckInAssignmentListItem,
  CheckInAssignmentListView,
  ClientTrainingWeekView,
  ClientWeekStandingView,
  OwnPlansView,
  WeekStandingKind,
} from '../../core/api/generated';
import type { WeekBarStanding } from '../../ui/week-bar';
import { todaySessions, type TodaySessions } from '../account/own-sessions.models';

export interface TrainingWeek {
  isAllowed: boolean;
  accessReason: string;
  localDate: string;
  weekStart: string;
  /**
   * A program's sessions planned and done each day, the workouts of one's own finished (TRN-033), and every workout
   * finished on the day it was done (`WorkoutDay` v1, TRN-035), which a logger's bar says each day by.
   */
  days: {
    date: string;
    scheduled: number;
    completed: number;
    ownCompleted: number;
    trained?: number;
  }[];
  /**
   * A trainee of TB Gym's own space: whose week it is and how it stands against their own target, which Today draws as
   * the bar (CX14a's `standing`, the trainee fix plan's CX14b); null for anyone else, who keeps the strip.
   */
  standing: WeekBarStanding | null;
}

export function mapTrainingWeek(value: ClientTrainingWeekView): TrainingWeek {
  return {
    isAllowed: value.isAllowed,
    accessReason: value.accessReason,
    localDate: value.localDate,
    weekStart: value.weekStart,
    days: value.days.map((day) => ({
      date: day.date,
      scheduled: Number(day.scheduled),
      completed: Number(day.completed),
      // A read from before workouts of one's own carries none.
      ownCompleted: Number(day.ownCompleted ?? 0),
      ...(day.trained === undefined ? {} : { trained: Number(day.trained) }),
    })),
    standing: value.standing ? mapWeekStanding(value.standing) : null,
  };
}

const STANDING_KINDS: Record<WeekStandingKind, WeekBarStanding['kind']> = {
  Starter: 'starter',
  Program: 'program',
  Logger: 'logger',
};

const wholeOrNull = (value: null | number | string | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

/** CX14a's week standing as the bar takes it: numbers as numbers, and the kind in the bar's own words. */
export function mapWeekStanding(view: ClientWeekStandingView): WeekBarStanding {
  return {
    kind: STANDING_KINDS[view.kind],
    target: wholeOrNull(view.target),
    done: Number(view.done),
    doneOn: view.doneOn,
    paused: view.paused,
    programName: view.programName,
    week: wholeOrNull(view.week),
    weeks: wholeOrNull(view.weeks),
    pairs: view.pairs.map((pair) => ({
      letter: pair.letter,
      day: pair.day,
      done: pair.done,
      moved: pair.moved,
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
// The card's decision moved to core, where the client's dock reads it too (UI plan R7.2a); exported here as before.
export {
  type ProgramWeekKicker,
  type TrainingCard,
  trainingCard,
  type WorkoutSummary,
  workoutSummary,
} from '../../core/client-day/client-day.models';

/**
 * The rules behind the client's Today (339:2140 and its annotations), kept apart from the template
 * so every state has a fixed test. Nothing here reads a clock: "today" is always the workspace date
 * the server returned.
 */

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
