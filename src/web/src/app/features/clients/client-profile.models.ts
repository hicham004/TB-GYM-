import { formatDate, formatNumber } from '@angular/common';
import type {
  CheckInAssignmentListItem,
  ClientPlanState,
  CoachAttentionItemView,
  CoachAttentionKind,
  CoachWeekView,
  FeatureAccessReason,
  MesocycleSummary,
} from '../../core/api/generated';
import type { StatusPillTone } from '../../ui/status-pill';
import {
  ago,
  askedAge,
  overdueDetail,
  weightsDetail,
  weightsToApplyLine,
  withSessionsLeft,
} from '../dashboard/coach-today.models';
import type {
  DashboardNutrition,
  DashboardSection,
  ProgressDashboard,
} from '../progress/progress-dashboard.models';
import { activeBlock, addDays, bodyweightSummary, daysBetween } from './client-overview.models';
import { sessionsLeft } from './client-service.models';
import { dayMark, type DayMark } from './clients.models';

/**
 * One client's page (C3) in coach words. Every figure is something a server read already decided
 * (CLI-018 for what needs the coach and the week, TRN-019 for records, ADR 0013 for the dashboard);
 * this only phrases it. Workspace dates ("today", "in 5 days") are measured against the date the
 * server sent, never the browser's, and only elapsed time ("2 hours ago") uses the device clock.
 */

export interface ProfileContext {
  locale: string;
  /** The device clock, for elapsed time only. */
  now: Date;
  clientId: string;
  /** The name the sentences use: "Maya asked to renew". */
  firstName: string;
}

export interface PageAction {
  label: string;
  link: string;
  queryParams: Record<string, string> | null;
  /**
   * Remind with no chat yet (critique B4a): a button that starts the coach's chat with the client and
   * opens it, as the header's Message does, rather than a link.
   */
  startsChat?: boolean;
}

// ------------------------------------------------------------------------------------------------
// Needs you
// ------------------------------------------------------------------------------------------------

export type NeedTone = 'review' | 'message' | 'renew' | 'ending' | 'share' | 'missed' | 'new';

export interface NeedRow {
  key: string;
  kind: CoachAttentionKind;
  tone: NeedTone;
  tag: string;
  heading: string;
  detail: string;
  action: PageAction;
  /**
   * The client's own coach acts on it, or the coach still to be chosen, never the reader (N9d1a): the
   * detail says who, and `action` only opens the client's page, which the client's page itself drops.
   */
  elsewhere?: boolean;
}

/** What waits for the coach on this client, in the server's order, each with its one action. */
export function needRows(
  items: readonly CoachAttentionItemView[],
  today: string,
  context: ProfileContext,
): NeedRow[] {
  return items.map((item) => needRow(item, today, context));
}

function needRow(item: CoachAttentionItemView, today: string, context: ProfileContext): NeedRow {
  const count = Number(item.count ?? 0);
  const name = context.firstName;
  const page = `/clients/${context.clientId}`;
  const date = (value: string | null) =>
    value ? formatDate(value, 'EEE d MMM', context.locale) : '';
  const since = elapsed(item.since, context);
  const base = { key: item.kind, kind: item.kind };
  // A client the reader does not coach (N9d1a): the server withholds what a private item points at
  // (the check-in, the last workout's day), so its row says who acts on it, never what is missing,
  // and offers only the client's page, which the private links would answer with a 404.
  const elsewhere = (detail: string) => ({
    detail,
    action: { label: $localize`See client`, link: page, queryParams: null },
    elsewhere: true,
  });
  // A missing flag (an older answer, a test double) is the reader's own client.
  const closed = item.client?.mayCoach === false;

  switch (item.kind) {
    case 'CheckInToReview':
      return {
        ...base,
        tone: 'review',
        tag: $localize`Check-in`,
        heading:
          count > 1
            ? $localize`${count}:count: check-ins to review`
            : $localize`Check-in ready to review`,
        ...(closed
          ? elsewhere(whoActs(item, 'review', count))
          : {
              // The newest is the one the coach may not have seen yet (CLIENT-19).
              detail:
                count > 1 && item.newestAt
                  ? $localize`The newest was sent ${elapsed(item.newestAt, context)}:newest:, the first ${since}:ago:`
                  : count > 1
                    ? $localize`The first was sent ${since}:ago:`
                    : $localize`Sent ${since}:ago:`,
              // One waiting opens straight at its review; several open the list, where each can be read.
              action:
                item.subjectId && count <= 1
                  ? {
                      label: $localize`Review`,
                      link: `${page}/checkins/${item.subjectId}`,
                      queryParams: null,
                    }
                  : { label: $localize`Review`, link: `${page}/checkins`, queryParams: null },
            }),
      };
    case 'UnreadMessages':
      return {
        ...base,
        tone: 'message',
        tag: $localize`Message`,
        heading:
          count > 1 ? $localize`${count}:count: unread messages` : $localize`1 unread message`,
        detail: count > 1 ? $localize`The first came ${since}:ago:` : $localize`Sent ${since}:ago:`,
        action: {
          label: $localize`Reply`,
          link: '/messages',
          queryParams: item.subjectId ? { conversation: item.subjectId } : null,
        },
      };
    case 'RenewalRequested':
      return {
        ...base,
        tone: 'renew',
        tag: $localize`Renewal`,
        heading: $localize`${name}:name: asked to renew`,
        detail: $localize`Plan ended ${date(item.date)}:date:`,
        action: renewAction(page, item.subjectId),
      };
    case 'PlanEndingSoon': {
      const left = daysBetween(today, item.date ?? today);
      return {
        ...base,
        tone: 'ending',
        tag: $localize`Ending soon`,
        heading:
          left <= 0
            ? $localize`Plan ends today`
            : left === 1
              ? $localize`Plan ends tomorrow`
              : $localize`Plan ends in ${left}:count: days`,
        // Only a paid plan covers days (BEB-7): a renewal waiting for payment is what to act on.
        detail:
          count > 0
            ? $localize`Paid until ${date(item.date)}:date: · The renewal isn’t paid yet`
            : withSessionsLeft(item, $localize`Last day ${date(item.date)}:date:`),
        action:
          count > 0 && item.subjectId
            ? {
                label: $localize`Record payment`,
                link: `${page}/service`,
                queryParams: { pay: item.subjectId },
              }
            : renewAction(page, item.subjectId),
      };
    }
    case 'SessionsRunningOut':
      // What is left is what matters; the packs' last day says how long there is to use it (SES-008).
      return {
        ...base,
        tone: 'ending',
        tag: $localize`Sessions`,
        heading: sessionsLeft(Number(item.sessionsLeft ?? 0)),
        detail:
          count > 0
            ? $localize`Last day ${date(item.date)}:date: · The next pack isn’t paid yet`
            : $localize`Last day ${date(item.date)}:date:`,
        action:
          count > 0 && item.subjectId
            ? {
                label: $localize`Record payment`,
                link: `${page}/service`,
                queryParams: { pay: item.subjectId },
              }
            : {
                label: $localize`Renew pack`,
                link: `${page}/service`,
                queryParams: item.subjectId ? { renew: item.subjectId } : null,
              },
      };
    case 'WeekNotShared': {
      const week = Number(item.weekNumber ?? 0);
      const startsIn = daysBetween(today, item.date ?? today);
      return {
        ...base,
        tone: 'share',
        tag: $localize`Program`,
        heading: $localize`Week ${week}:week: isn’t shared with ${name}:name: yet`,
        detail:
          startsIn === 0
            ? $localize`It starts today`
            : startsIn === 1
              ? $localize`It starts tomorrow`
              : startsIn > 1
                ? $localize`It starts ${date(item.date)}:date:`
                : $localize`It started ${date(item.date)}:date:`,
        action: { label: $localize`Share week`, link: `${page}/training`, queryParams: null },
      };
    }
    case 'MissedSessions':
      return {
        ...base,
        tone: 'missed',
        tag: $localize`Missed`,
        heading: $localize`Missed ${count}:count: workouts in a row`,
        ...(closed
          ? elsewhere(whoActs(item, 'follow', count))
          : {
              detail: item.date
                ? $localize`Last trained ${date(item.date)}:date:`
                : $localize`No workout logged yet`,
              action: {
                label: $localize`See training`,
                link: `${page}/training`,
                queryParams: null,
              },
            }),
      };
    case 'CheckInOverdue':
      // Never sent, so there is nothing to read (CHK-015). Only the client's own coach messages them,
      // while messaging is in the plan, else they are sent to the client's check-ins (CLI-013).
      return {
        ...base,
        tone: 'missed',
        tag: $localize`Overdue`,
        heading:
          count > 1 ? $localize`${count}:count: check-ins overdue` : $localize`Check-in overdue`,
        ...(closed
          ? elsewhere(whoActs(item, 'follow', count))
          : {
              detail: overdueDetail(count, date(item.date)),
              action: item.canMessage
                ? {
                    label: $localize`Remind`,
                    link: '/messages',
                    queryParams: item.subjectId ? { conversation: item.subjectId } : null,
                    startsChat: !item.subjectId,
                  }
                : {
                    label: $localize`See check-ins`,
                    link: `${page}/checkins`,
                    queryParams: null,
                  },
            }),
      };
    case 'NoProgram':
      return {
        ...base,
        tone: 'new',
        tag: $localize`Program`,
        heading: item.subjectId ? $localize`No program running` : $localize`No program yet`,
        detail: $localize`Joined ${date(item.date)}:date:`,
        // Opens the Training section with the Assign program sheet already open.
        action: {
          label: $localize`Assign program`,
          link: `${page}/training`,
          queryParams: { action: 'assign' },
        },
      };
    case 'NoPlan':
      // A new client with no plan at all (COACH-9): nothing else can reach the coach until one runs.
      return {
        ...base,
        tone: 'new',
        tag: $localize`New`,
        heading: $localize`No plan yet`,
        detail: $localize`Joined ${date(item.date)}:date:. Start a plan so ${name}:name: can use what it includes.`,
        // Opens Service & access with the Start a plan sheet already open.
        action: {
          label: $localize`Start a plan`,
          link: `${page}/service`,
          queryParams: { action: 'start' },
        },
      };
    case 'WeightsToApply':
      // The coach's weekly homework (notes plan N6d): opens the Training section at Weights to apply.
      return {
        ...base,
        tone: 'share',
        tag: $localize`Weights`,
        heading: weightsToApplyLine(item),
        detail: weightsDetail(today, item.date, context.locale),
        action: {
          label: $localize`Review weights`,
          link: `${page}/training`,
          queryParams: { action: 'weights' },
        },
      };
    case 'PlanAskMoneySent':
      // The house's money asks (D14): any staff member books it, whoever the trainee's record names (CLI-013).
      return {
        ...base,
        tone: 'renew',
        tag: $localize`Payment`,
        heading: $localize`${name}:name: says they’ve paid`,
        detail: $localize`Said ${since}:ago: · asked ${askedAge(item.date, today)}:age:`,
        action: askAction($localize`Book plan`, page, item.subjectId),
      };
    case 'PlanAskWaiting':
      return {
        ...base,
        tone: 'renew',
        tag: $localize`Plan ask`,
        heading: $localize`${name}:name: asked for a plan`,
        detail: $localize`Asked ${askedAge(item.date, today)}:age: · no money said sent yet`,
        action: askAction($localize`Open ask`, page, item.subjectId),
      };
  }
}

/** Service & access at the ask (D14): the booking sheet once the money was said sent, else the ask itself. */
function askAction(label: string, page: string, askId: string | null): PageAction {
  return { label, link: `${page}/service`, queryParams: askId ? { ask: askId } : null };
}

/**
 * Who acts on a private item about a client the reader does not coach: their coach by name, or, while
 * the client waits for one (N9d1b), the coach the owner is still to choose.
 */
function whoActs(item: CoachAttentionItemView, act: 'review' | 'follow', count: number): string {
  const coach = item.client.assignedCoachUserId !== null ? item.client.assignedCoachName : null;
  if (!coach) return $localize`Their new coach follows up once you choose one.`;
  if (act === 'follow') return $localize`${coach}:coach: follows up.`;
  return count > 1
    ? $localize`${coach}:coach: reviews them.`
    : $localize`${coach}:coach: reviews it.`;
}

function renewAction(page: string, enrollmentId: string | null): PageAction {
  return {
    label: $localize`Renew plan`,
    link: `${page}/service`,
    queryParams: enrollmentId ? { renew: enrollmentId } : null,
  };
}

// ------------------------------------------------------------------------------------------------
// Why training is closed
// ------------------------------------------------------------------------------------------------

/**
 * The server's reason a feature is closed, read from where the client's plan stands: the week is
 * missing from the read exactly when training is not available, and `planState` says why.
 */
export function planStateReason(state: ClientPlanState): FeatureAccessReason {
  switch (state) {
    case 'Paused':
      return 'Paused';
    case 'PaymentDue':
      return 'PaymentRequired';
    case 'NotStarted':
      return 'NotStarted';
    case 'Ended':
      return 'Expired';
    case 'Blocked':
      return 'RelationshipBlocked';
    case 'Running':
    case 'None':
      return 'NoEntitlement';
  }
}

/**
 * Why a client's training is not shown, in a sentence. "Not part of the plan" and "the plan has
 * ended" are different facts, and saying the first about the second would be wrong.
 */
export function trainingClosed(reason: FeatureAccessReason, name: string): string {
  switch (reason) {
    case 'NoEntitlement':
      return $localize`Training isn’t part of ${name}:name:’s plan.`;
    case 'Expired':
      return $localize`${name}:name:’s plan has ended, so their training isn’t shown.`;
    case 'Cancelled':
      return $localize`${name}:name:’s plan was cancelled, so their training isn’t shown.`;
    case 'Paused':
      return $localize`${name}:name:’s plan is paused, so their training isn’t shown.`;
    case 'PaymentRequired':
      return $localize`${name}:name:’s plan is waiting for payment, so their training isn’t shown.`;
    case 'NotStarted':
      return $localize`${name}:name:’s plan hasn’t started yet.`;
    case 'RelationshipBlocked':
      return $localize`You have blocked ${name}:name:, so their training isn’t shown.`;
    case 'MembershipInactive':
      return $localize`${name}:name: is no longer with you, so their training isn’t shown.`;
    case 'PlatformBlocked':
      return $localize`${name}:name:’s access is blocked, so their training isn’t shown.`;
    default:
      return $localize`${name}:name:’s training isn’t available right now.`;
  }
}

// ------------------------------------------------------------------------------------------------
// This week
// ------------------------------------------------------------------------------------------------

export interface WeekDayView {
  date: string;
  /** "Mon", and in full for assistive technology. */
  label: string;
  /** "M": shown instead of "Mon" when the strip is too narrow for it, as at 200% text (UIQ-3). */
  narrowLabel: string;
  longLabel: string;
  mark: DayMark;
  isToday: boolean;
  scheduled: number;
  completed: number;
  /** What the day's mark means, in words, for screen readers. */
  state: string;
}

export interface WeekStory {
  /** "Mon 28 Sep – Sun 4 Oct". */
  range: string;
  done: number;
  scheduled: number;
  days: WeekDayView[];
  summary: string;
}

/** The workspace's calendar week as seven marks, counted by the server as Today counts it. */
export function weekStory(week: CoachWeekView, today: string, locale: string): WeekStory {
  const days = week.days.map((day) => {
    const scheduled = Number(day.scheduled);
    const completed = Math.min(Number(day.completed), scheduled);
    const mark = dayMark(scheduled, completed, day.date, today);
    return {
      date: day.date,
      label: formatDate(day.date, 'EEE', locale),
      narrowLabel: formatDate(day.date, 'EEEEE', locale),
      longLabel: formatDate(day.date, 'EEEE d MMMM', locale),
      mark,
      isToday: day.date === today,
      scheduled,
      completed,
      state: markState(mark, scheduled, completed),
    };
  });
  const done = Number(week.completed);
  const scheduled = Number(week.scheduled);
  const last = addDays(week.toExclusive, -1);
  return {
    range: $localize`${formatDate(week.from, 'EEE d MMM', locale)}:from: – ${formatDate(last, 'EEE d MMM', locale)}:to:`,
    done,
    scheduled,
    days,
    summary:
      scheduled === 0
        ? $localize`No workouts scheduled this week`
        : $localize`${done}:done: of ${scheduled}:scheduled: workouts done this week`,
  };
}

function markState(mark: DayMark, scheduled: number, completed: number): string {
  switch (mark) {
    case 'done':
      return scheduled > 1 ? $localize`all ${scheduled}:count: workouts done` : $localize`done`;
    case 'partial':
      return $localize`${completed}:done: of ${scheduled}:scheduled: workouts done`;
    case 'missed':
      return scheduled > 1 ? $localize`${scheduled}:count: workouts missed` : $localize`missed`;
    case 'due':
      return scheduled > 1
        ? $localize`${scheduled}:count: workouts to do`
        : $localize`workout to do`;
    case 'rest':
      return $localize`no workout`;
  }
}

/** "Lean & Strong · Phase 2 · Week 3 of 6", for the block covering today, if there is one. */
export function programLine(blocks: readonly MesocycleSummary[], today: string): string | null {
  const block = activeBlock(blocks, today);
  if (!block) return null;
  const weeks = Math.max(1, Math.round(daysBetween(block.startDate, block.endDateExclusive) / 7));
  const week = Math.min(
    weeks,
    Math.max(1, Math.floor(daysBetween(block.startDate, today) / 7) + 1),
  );
  return $localize`${block.name}:name: · Week ${week}:week: of ${weeks}:weeks:`;
}

export interface NutritionWeek {
  logged: number;
  elapsed: number;
  text: string;
}

/**
 * Days logged so far this week, never more than the days that have happened: the window the
 * dashboard counts over also holds days still to come.
 */
export function nutritionWeek(
  section: DashboardSection<DashboardNutrition>,
  elapsedDays: number,
): NutritionWeek | null {
  if (!section.available || !section.context) return null;
  const logged = Math.min(section.context.recentLoggedDayCount, elapsedDays);
  return {
    logged,
    elapsed: elapsedDays,
    text: $localize`${logged}:logged: of ${elapsedDays}:elapsed: days logged so far`,
  };
}

// ------------------------------------------------------------------------------------------------
// Weight
// ------------------------------------------------------------------------------------------------

export interface WeightStory {
  /** The latest weekly average, "71.4". */
  value: string;
  unit: string;
  /** "↓ 0.8 kg vs last week": a fact about the averages, never judged good or bad. */
  context: string;
  /** The latest weigh-in, "Last weighed Fri 2 Oct", or null when there is none in the window. */
  lastWeighed: string | null;
  /** Weekly averages, oldest first, for the sparkline. */
  values: number[];
  summary: string;
}

export function weightStory(
  dashboard: ProgressDashboard,
  locale: string,
  weeks: number,
): WeightStory | null {
  const summary = bodyweightSummary(dashboard.bodyweight.weeks);
  if (summary.latest === null) return null;
  const unit = dashboard.displayUnit === 'Pound' ? 'lb' : 'kg';
  const amount = (value: number) => formatNumber(Math.abs(value), locale, '1.1-1');
  const change = summary.change;
  const lastDate = dashboard.bodyweight.latestDate;
  return {
    value: formatNumber(summary.latest.value, locale, '1.1-1'),
    unit,
    context:
      change === null
        ? $localize`One week of weigh-ins so far`
        : change === 0
          ? $localize`No change on last week`
          : change < 0
            ? $localize`↓ ${amount(change)}:amount: ${unit}:unit: vs last week`
            : $localize`↑ ${amount(change)}:amount: ${unit}:unit: vs last week`,
    lastWeighed: lastDate
      ? $localize`Last weighed ${formatDate(lastDate, 'EEE d MMM', locale)}:date:`
      : null,
    values: summary.points.map((point) => point.value),
    summary: $localize`Weekly average weight over the last ${weeks}:weeks: weeks, from ${formatNumber(summary.points[0].value, locale, '1.1-1')}:first: to ${formatNumber(summary.latest.value, locale, '1.1-1')}:last: ${unit}:unit:`,
  };
}

// ------------------------------------------------------------------------------------------------
// Strength records
// ------------------------------------------------------------------------------------------------

// The records list is `recordListExercises` (training/record-marks.ts), shared with Progress (T12b).

// ------------------------------------------------------------------------------------------------
// Latest check-in
// ------------------------------------------------------------------------------------------------

export interface CheckInCard {
  /** The newest check-in the client sent, or a plain line when none has been sent. */
  heading: string;
  detail: string;
  pill: { label: string; tone: StatusPillTone } | null;
  /** The next one still owed: when it is due, or that it is overdue, in warm words. Null when none is open. */
  next: { text: string; late: boolean } | null;
  /**
   * The one thing to do about it, or null when there is nothing to do. It is shown quietly: Needs
   * you already carries the filled Review for the same check-in.
   */
  action: PageAction | null;
}

/**
 * The newest check-in the client sent, and the next one owed: workflow facts only. It never reads,
 * rates or compares an answer (CHK-012); comparing answers belongs to the review screen. Lateness is
 * a recorded fact, so it may be said, and overdue is the server's word on each one (CHK-015), so this
 * card and the tag on Clients say it on the same days (critique B11).
 */
export function checkInCard(
  items: readonly CheckInAssignmentListItem[],
  today: string,
  context: ProfileContext,
): CheckInCard {
  const page = `/clients/${context.clientId}`;
  const date = (value: string) => formatDate(value, 'EEE d MMM', context.locale);
  const latest = items
    .filter(
      (item) =>
        (item.response?.status === 'Submitted' || item.response?.status === 'Reviewed') &&
        item.response.submittedAtUtc !== null,
    )
    .sort((a, b) => b.response!.submittedAtUtc!.localeCompare(a.response!.submittedAtUtc!))[0];
  const open = items
    .filter((item) => item.response === null || item.response.status === 'Draft')
    .sort((a, b) => a.assignment.dueDate.localeCompare(b.assignment.dueDate));
  // A client who missed several is told about the most recent one; the next one due comes after.
  const overdue = open.filter((item) => item.isOverdue).at(-1);
  const unsent = open.filter((item) => item.assignment.dueDate < today).at(-1);
  const upcoming = open.find((item) => item.assignment.dueDate >= today);
  const next = overdue
    ? {
        text: $localize`Was due ${date(overdue.assignment.dueDate)}:date:, not sent`,
        late: true,
      }
    : unsent
      ? { text: $localize`Due ${date(unsent.assignment.dueDate)}:date:, not sent yet`, late: false }
      : upcoming
        ? { text: $localize`Next one due ${date(upcoming.assignment.dueDate)}:date:`, late: false }
        : null;

  if (!latest) {
    return items.length === 0
      ? {
          heading: $localize`No check-ins yet`,
          detail: $localize`Once one is assigned, ${context.firstName}:name: reports in here.`,
          pill: null,
          next: null,
          action: {
            label: $localize`Open check-ins`,
            link: `${page}/checkins`,
            queryParams: null,
          },
        }
      : {
          heading: $localize`No check-in sent yet`,
          detail: '',
          pill: null,
          next,
          action: null,
        };
  }

  const response = latest.response!;
  const sent = elapsed(response.submittedAtUtc, context);
  const needsReview = response.status === 'Submitted';
  const detail = needsReview
    ? response.isLate
      ? $localize`Sent ${sent}:ago:, after its due date`
      : $localize`Sent ${sent}:ago:`
    : response.isLate
      ? $localize`Sent ${sent}:ago:, after its due date. Reviewed ${elapsed(response.reviewedAtUtc, context)}:reviewed:`
      : $localize`Sent ${sent}:ago:. Reviewed ${elapsed(response.reviewedAtUtc, context)}:reviewed:`;
  return {
    heading: latest.assignment.formTitle,
    detail,
    pill: needsReview
      ? { label: $localize`Needs review`, tone: 'warning' }
      : { label: $localize`Reviewed`, tone: 'success' },
    next,
    action: needsReview
      ? {
          label: $localize`Review`,
          link: `${page}/checkins/${latest.assignment.id}`,
          queryParams: null,
        }
      : null,
  };
}

// ------------------------------------------------------------------------------------------------

/** "just now", "35 minutes ago", "yesterday", in the reader's language. */
function elapsed(instant: string | null, context: ProfileContext): string {
  return ago(instant, { locale: context.locale, now: context.now, userId: null });
}
