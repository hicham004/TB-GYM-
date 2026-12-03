import type {
  CoachAttentionItemView,
  CoachAttentionKind,
  CoachClientRef,
  CoachTodayView,
} from '../api/generated';

/**
 * The part of Coach Today's mapping (C1, `features/dashboard/coach-today.models.ts`) that the coach's day
 * store needs off Today (UI plan R9.2a, §5 C0 "The coach's day in one place"), moved here so a core store
 * maps what it reads; the feature file exports each again. It imports nothing under `features/`.
 */

/** The re-read's beat while the tab is in view and the coach is around (motion plan W6). */
export const POLL_MS = 4000;
/** The beat after fifteen minutes without input or a message: this is the heaviest overview read. */
export const IDLE_POLL_MS = 60_000;
/** The beat after a read failed, so a server that is down is not hammered. */
export const FAILED_POLL_MS = 15_000;
/** How long without input or a realtime bump counts as idle. */
export const IDLE_AFTER_MS = 15 * 60_000;

/** A client this many days or fewer past joining is New on a no-program row. */
const NEW_CLIENT_DAYS = 14;

/**
 * The kinds whose place is the client's private side (C8, notes plan N9d1a): their check-ins and their training. The
 * server sends an Owner the first three for a client they do not coach, with what would open them withheld, and the
 * other three only for the clients they coach; any of them reaching such a client opens the client's page instead.
 */
const PRIVATE_KINDS: ReadonlySet<CoachAttentionKind> = new Set<CoachAttentionKind>([
  'CheckInToReview',
  'MissedSessions',
  'CheckInOverdue',
  'WeekNotShared',
  'NoProgram',
  'WeightsToApply',
]);

/** An item the caller cannot act on: about a client they do not coach, and of a private kind (notes plan N9d1a). */
export function isWithheld(item: CoachAttentionItemView): boolean {
  return item.client.mayCoach === false && PRIVATE_KINDS.has(item.kind);
}

export function fullName(client: CoachClientRef): string {
  return `${client.firstName} ${client.lastName}`.trim();
}

/** Whole days from one workspace date to another; both are calendar dates, so no clock is read. */
export function daysBetween(from: string, to: string | null): number {
  if (!to) return 0;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The word a Needs-you row carries for its kind ("Check-in", "Renewal"), measured against the workspace's today. */
export function attentionTag(item: CoachAttentionItemView, today: string): string {
  switch (item.kind) {
    case 'CheckInToReview':
      return $localize`Check-in`;
    case 'UnreadMessages':
      return $localize`Message`;
    case 'RenewalRequested':
      return $localize`Renewal`;
    case 'PlanEndingSoon':
      return $localize`Ending soon`;
    case 'SessionsRunningOut':
      return $localize`Sessions`;
    case 'WeekNotShared':
      return $localize`Program`;
    case 'MissedSessions':
      return $localize`Missed`;
    case 'CheckInOverdue':
      return $localize`Overdue`;
    case 'NoPlan':
      return $localize`New`;
    case 'NoProgram':
      return item.date !== null && -daysBetween(today, item.date) < NEW_CLIENT_DAYS
        ? $localize`New`
        : $localize`Program`;
    case 'WeightsToApply':
      return $localize`Weights`;
    case 'PlanAskMoneySent':
      return $localize`Payment`;
    case 'PlanAskWaiting':
      return $localize`Plan ask`;
  }
}

/** Distinct clients with anything in the queue: the number Today's greeting and the coach's plate say. */
export function needsCountOf(attention: readonly CoachAttentionItemView[]): number {
  return new Set(attention.map((item) => item.client.clientProfileId)).size;
}

/**
 * How many check-ins wait for the reader's review: the queue's check-in items, an item with no count being one. An
 * item about a client the reader does not coach is left out, since Check-ins lists only their own clients (CHK-014).
 */
export function checkInsToReviewOf(attention: readonly CoachAttentionItemView[]): number {
  return attention
    .filter((item) => item.kind === 'CheckInToReview' && !isWithheld(item))
    .reduce((total, item) => {
      const count = Number(item.count ?? 0);
      return total + (count > 0 ? count : 1);
    }, 0);
}

/** The queue's first row, whose and what, as Today draws it. */
export interface CoachNext {
  /** Today's key for the row: `{kind}:{clientProfileId}`. */
  readonly key: string;
  readonly kind: CoachAttentionKind;
  readonly clientId: string;
  /** The client's full name, as the row's sentence says it. */
  readonly name: string;
  readonly firstName: string;
  /** The row's word for its kind, as its tag says it. */
  readonly tag: string;
  /** What the item counts (check-ins, messages, missed workouts), zero where it counts nothing. */
  readonly count: number;
  /** About a client the reader does not coach, so its action only opens the client's page (N9d1a). */
  readonly withheld: boolean;
}

/** What the coach's plate and dock show of the day (UI plan R9.2a, §5 C0). */
export interface CoachDay {
  /** The workspace's date the server answered for. */
  readonly localDate: string;
  /** The distinct clients in the queue. */
  readonly needsCount: number;
  /** The queue's first row, or null while nothing waits. */
  readonly next: CoachNext | null;
  /** The check-ins waiting for the reader's review. */
  readonly checkInsToReview: number;
}

export function coachNextOf(item: CoachAttentionItemView, today: string): CoachNext {
  const client = item.client;
  return {
    key: `${item.kind}:${client.clientProfileId}`,
    kind: item.kind,
    clientId: client.clientProfileId,
    name: fullName(client),
    firstName: client.firstName.trim(),
    tag: attentionTag(item, today),
    count: Number(item.count ?? 0),
    withheld: isWithheld(item),
  };
}

/** The day `GET /api/coach-today` answered, as Today draws it. */
export function coachDayOf(view: CoachTodayView): CoachDay {
  const first = view.attention[0];
  return {
    localDate: view.today,
    needsCount: needsCountOf(view.attention),
    next: first === undefined ? null : coachNextOf(first, view.today),
    checkInsToReview: checkInsToReviewOf(view.attention),
  };
}
