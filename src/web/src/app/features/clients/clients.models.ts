import { formatDate } from '@angular/common';
import type { FormerClient } from '../../core/api/api.models';
import { dayInZone } from '../../core/i18n/house-dates';
import { houseTierName, type HouseTierKey } from '../../core/i18n/house-tier-names';
import type {
  ClientOverviewRow,
  ClientOverviewStatus,
  ClientOverviewView,
  ClientPlanStatus,
  CoachAttentionItemView,
  CoachAttentionKind,
  SessionDayCountView,
  TraineeWeekView,
} from '../../core/api/generated';
import { initialsOf } from '../../shell/initials';
import { ageOn } from '../../ui/calendar';
import type { UiMenuItem } from '../../ui/menu';
import type { StatusPillTone } from '../../ui/status-pill';
import { duration } from '../commercial/products.models';
import {
  ago,
  attentionTarget,
  daysBetween,
  isPlanAsk,
  weightsToApplyLine,
} from '../dashboard/coach-today.models';
import { featureLabels, money, sessionsLeft } from './client-service.models';
import {
  starterProgress,
  starterSummary,
  workoutCount,
  workoutsLastSevenDays,
} from './trainee-week';

/**
 * The coach's client list (C2, critique B4a) in coach words: the server's status, attention, plan and
 * last seven days (CLI-018) turned into rows a template can draw. Status, gating, counting and whether a
 * plan ends soon stay on the server; this only phrases them and decides which filter chips a row
 * answers to. Dates are measured against the workspace date the server sent; only "2 hours ago" uses
 * the device clock.
 */

export type ClientFilter = 'all' | 'attention' | 'asks' | 'ending' | 'paused' | 'new';

/** The chips in order. "Asks for a plan" holds the house's money asks (D14) and shows only while it holds any. */
export const CLIENT_FILTERS: readonly ClientFilter[] = [
  'all',
  'attention',
  'asks',
  'ending',
  'paused',
  'new',
];

/** A day of the last seven, as the client's page draws it. */
export type DayMark = 'done' | 'partial' | 'missed' | 'due' | 'rest';

/**
 * A day of the last seven, as the list's strip draws it and its legend names it: ✓ done, × missed,
 * – still due, and a quiet dot for a day with no workout.
 */
export type StripMark = 'done' | 'missed' | 'due' | 'rest';

export interface ClientDay {
  date: string;
  mark: StripMark;
}

export interface ClientWeek {
  /** Empty when nothing was scheduled: seven blank days would say nothing the words don't. */
  days: ClientDay[];
  /** "3 of 4", or "None scheduled", beside the strip; a trainee's "2 of 6 done" or "3 workouts" (CX14e). */
  value: string;
  /** The strip in words, for screen readers. */
  summary: string;
  /** Nothing to count ("None scheduled", "No workouts"): the value is drawn muted. */
  quiet: boolean;
  /**
   * The starter a trainee follows, named before the value in its own direction (CX14e): the value then counts the
   * whole starter, not the last seven days. Null otherwise.
   */
  starter: string | null;
}

/** Something waiting for the coach, as a tag on the client's row that opens where it is handled. */
export interface ReasonTag {
  kind: CoachAttentionKind;
  /** "2 check-ins to review": what waits, with its count. */
  label: string;
  link: string;
  queryParams: Record<string, string> | null;
}

/** The plan whose end the row shows (critique B4a), in short lines. */
export interface PlanCell {
  /** Its name as it was booked, "Online coaching" (critique B4c); null without a plan. */
  name: string | null;
  /** What it includes, "Training, Nutrition, Check-ins"; null without a plan. */
  includes: string | null;
  /** Its length as sold and its price, "12 weeks · USD 330"; null without a plan. */
  terms: string | null;
  /** When it ends, or where it stands: "Ends Sun 20 Dec", "Paused since Tue 20 Oct · ends Fri 11 Dec". */
  end: string;
  /** The server flags the plan ending soon (CLI-018), so its end is drawn warm. */
  soon: boolean;
  /** "+1 more plan" while others run or are booked beside it; their prices are never added. */
  more: string | null;
}

export interface ClientRow {
  id: string;
  name: string;
  initials: string;
  /** "Age 34", worked out for the workspace's today (CLI-005); null without a birth date. */
  age: string | null;
  goal: string | null;
  link: string;
  /** The client's coach, shown to an Owner for a team member's client; null for the caller's own. */
  coach: string | null;
  /** Nobody coaches the client (N9d1b): the row says "Waiting for a coach" where a coach is named. */
  waiting: boolean;
  /** A trainee of TB Gym's own space (CLI-026, T15), on Max too; never in a coach's space. */
  trainee: boolean;
  /**
   * A trainee Max does not coach (Free, Pro, or blocked with no tier): the row says "Trains on their own" where a
   * coach is named, and they never wait for a coach (CLI-020).
   */
  onOwn: boolean;
  /**
   * Who coaches the client, the caller included: what the owner's Coach filter keeps (B3a),
   * `WAITING_FOR_COACH` for a client waiting for one, and `NOBODY_NAMED` for a trainee nobody is named for.
   */
  coachId: string;
  /** What the Tier chip keeps (T15): the house's invited clients, or the trainee's tier; null while blocked. */
  tier: TierFilter | null;
  /**
   * What waits for the coach, in Today's order, each a link to where it is handled. A plan's end
   * and sessions running out have pills of their own, so neither is a tag.
   */
  tags: ReasonTag[];
  /** A trainee's tier, "Free", "Pro" or "Max", or "Trainee" while blocked (T15); null for anyone else. */
  tierPill: { label: string; tone: StatusPillTone } | null;
  /**
   * The plan's own status, shown beside the tags whatever they are (CLI-018 v4). Null for a trainee on track:
   * their tier's pill stands in its place (T15).
   */
  planPill: { label: string; tone: StatusPillTone } | null;
  /**
   * "2 sessions left" (critique B10c), while sessions are in today's plan; warm once the server says
   * they are running out (SES-008), so its count is never this screen's own.
   */
  sessions: { label: string; tone: StatusPillTone } | null;
  /**
   * The client has not finished setting up their profile: "Not set up yet" (audit LOST-12). Never for a trainee Max
   * does not coach, whose answers are optional (T15).
   */
  notSetUp: boolean;
  /** Null when training is not in the client's plan. */
  week: ClientWeek | null;
  plan: PlanCell;
  /** "Sent 2 days ago", "None sent yet", or "Not in plan" while check-ins are not in today's plan. */
  checkIn: string;
  checkInAt: string | null;
  /**
   * What the client last did; null for a client the caller does not coach (CLI-013, N9d1a), whose
   * activity the server withholds, so the row says nothing of it rather than "No activity yet".
   */
  activity: string | null;
  activityAt: string | null;
  filters: ReadonlySet<ClientFilter>;
  /** Name and goal, lower-cased and without accents, for the search box. */
  searchText: string;
}

export interface ClientList {
  rows: ClientRow[];
  counts: Record<ClientFilter, number>;
}

export interface FormerClientRow {
  id: string;
  name: string;
  initials: string;
  link: string;
  ended: string;
  endedAt: string;
  how: string;
  reason: string;
}

export interface ClientListContext {
  locale: string;
  /** The device clock, for elapsed time only. */
  now: Date;
  /** The signed-in coach: their own client does not name its coach. */
  userId: string | null;
}

/** Kinds that have a pill of their own instead of a warning tag on the row. */
const NOT_TAGS: ReadonlySet<CoachAttentionKind> = new Set(['PlanEndingSoon', 'SessionsRunningOut']);

export function mapClientList(view: ClientOverviewView, context: ClientListContext): ClientList {
  const rows = view.clients.map((row) => clientRow(row, view.today, context));
  return { rows, counts: filterCounts(rows) };
}

/** How many of these rows each chip holds: the whole list's, or one coach's (critique B3a). */
export function filterCounts(rows: readonly ClientRow[]): Record<ClientFilter, number> {
  return Object.fromEntries(
    CLIENT_FILTERS.map((filter) => [filter, rows.filter((row) => row.filters.has(filter)).length]),
  ) as Record<ClientFilter, number>;
}

export function clientRow(
  row: ClientOverviewRow,
  today: string,
  context: ClientListContext,
): ClientRow {
  const client = row.client;
  const name = `${client.firstName} ${client.lastName}`.trim();
  const goal = row.goals?.trim() || null;
  const years = ageOn(row.birthDate, today);
  const filters = new Set<ClientFilter>(['all']);
  // A trainee's tier is null while none grants (a blocked trainee); Max coaches, the others train on their own.
  const trainee = row.trainee === true;
  const houseTier = trainee ? (row.houseTier ?? null) : null;
  const onOwn = trainee && houseTier !== 'Max';
  // The server keeps trainees off the waiting list (CLI-020): on Max they wait as a coach's client does.
  const waiting = client.assignedCoachUserId === null && !onOwn;
  // A missing flag is the old rule: the caller coaches every client listed (CLI-013).
  const coaches = client.mayCoach !== false;
  if (row.status === 'NeedsAttention') filters.add('attention');
  if (row.attention.some(isPlanAsk)) filters.add('asks');
  if (row.status === 'EndingSoon' || row.attention.includes('PlanEndingSoon')) {
    filters.add('ending');
  }
  if (row.planState === 'Paused') filters.add('paused');
  if (row.isNew) filters.add('new');

  return {
    id: client.clientProfileId,
    name,
    initials: initialsOf(name),
    age: years === null ? null : $localize`Age ${years}:age:`,
    goal,
    link: `/clients/${client.clientProfileId}`,
    coach:
      client.assignedCoachUserId !== null &&
      context.userId !== null &&
      client.assignedCoachUserId !== context.userId
        ? client.assignedCoachName
        : null,
    waiting,
    trainee,
    onOwn,
    coachId: client.assignedCoachUserId ?? (onOwn ? NOBODY_NAMED : WAITING_FOR_COACH),
    tier: !trainee ? 'clients' : houseTier === null ? null : TIER_FILTER_OF[houseTier],
    tags: row.attentionItems
      .filter((item) => !NOT_TAGS.has(item.kind))
      .map((item) => ({ kind: item.kind, label: attentionReason(item), ...attentionTarget(item) })),
    tierPill: trainee ? tierPill(houseTier) : null,
    planPill: trainee && row.planStatus === 'OnTrack' ? null : planPill(row.planStatus),
    sessions: sessionsChip(row),
    notSetUp:
      !onOwn && (row.onboardingStatus === 'NotStarted' || row.onboardingStatus === 'InProgress'),
    week: rowWeek(row, today),
    plan: planCell(row, today, context.locale),
    checkIn: lastCheckIn(row, context),
    checkInAt: row.featuresToday.includes('CheckIns') ? row.lastCheckInSentAtUtc : null,
    activity: coaches ? activityLabel(row, context) : null,
    activityAt: coaches ? row.lastActivityAtUtc : null,
    filters,
    searchText: searchable(`${name} ${goal ?? ''}`),
  };
}

/** Whether a row answers the chosen chip, the chosen coach and tier, and every word typed in the search box. */
export function matches(
  row: ClientRow,
  filter: ClientFilter,
  search: string,
  coachId = '',
  tier = '',
): boolean {
  if (!row.filters.has(filter)) return false;
  if (coachId !== '' && row.coachId !== coachId) return false;
  if (tier !== '' && row.tier !== tier) return false;
  const words = searchable(search).split(/\s+/).filter(Boolean);
  return words.every((word) => row.searchText.includes(word));
}

/**
 * The lede over the list, "12 clients · 9 need attention · 1 plan ends soon": what the chips count, so
 * it follows the owner's chosen coach as they do (critique B3a) and never seems to disagree with them.
 * In the house the trainees among them are counted apart (T15): "12 clients · 300 trainees · 9 need
 * attention", with no "0 clients" when every row is a trainee.
 */
export function listSummary(counts: Record<ClientFilter, number>, trainees = 0): string {
  if (counts.all === 0) return '';
  const invited = counts.all - trainees;
  const clients =
    trainees > 0 && invited <= 0
      ? null
      : invited === 1
        ? $localize`1 client`
        : $localize`${invited}:count: clients`;
  const traineesPart =
    trainees <= 0
      ? null
      : trainees === 1
        ? $localize`1 trainee`
        : $localize`${trainees}:count: trainees`;
  const attention =
    counts.attention === 0
      ? $localize`nobody needs attention`
      : counts.attention === 1
        ? $localize`1 needs attention`
        : $localize`${counts.attention}:count: need attention`;
  const ending =
    counts.ending === 0
      ? null
      : counts.ending === 1
        ? $localize`1 plan ends soon`
        : $localize`${counts.ending}:count: plans end soon`;
  return [clients, traineesPart, attention, ending].filter((part) => part !== null).join(' · ');
}

/**
 * The coach the owner narrowed the list to: their name, or "your" when it is the owner, or the clients
 * waiting for a coach (N9d1b).
 */
export interface ChosenCoach {
  readonly name: string;
  readonly isYou: boolean;
  readonly isWaiting?: boolean;
}

export interface EmptyList {
  heading: string;
  description: string;
  action: string;
}

/**
 * What an empty filtered list says, and the one action that brings rows back. With a coach chosen it
 * speaks for that coach's clients, and its action keeps the coach (review of B3a): the rest of the
 * list may well hold what this coach's clients do not. With a tier chosen it speaks for that tier, and
 * for the chosen coach's part of it, and its action keeps both (T15b's review).
 */
export function emptyList(
  filter: ClientFilter,
  search: string,
  coach: ChosenCoach | null,
  tier: TierFilter | null = null,
): EmptyList {
  if (tier !== null) return emptyTierList(filter, search, coach, tier);
  const typed = search.trim();
  if (typed !== '') {
    return {
      heading:
        coach === null
          ? $localize`No client matches “${typed}:search:”`
          : coach.isWaiting
            ? $localize`Nobody waiting for a coach matches “${typed}:search:”`
            : coach.isYou
              ? $localize`None of your clients matches “${typed}:search:”`
              : $localize`None of ${coach.name}:coach:’s clients matches “${typed}:search:”`,
      description: $localize`Search looks at names and goals.`,
      action: $localize`Clear search`,
    };
  }
  const description = $localize`Clients will show up here when this changes.`;
  if (coach === null) {
    const headings: Record<ClientFilter, string> = {
      all: '',
      attention: $localize`Nobody needs attention right now`,
      asks: $localize`No ask for a plan is open`,
      ending: $localize`No plan ends in the next 14 days`,
      paused: $localize`No plan is paused`,
      new: $localize`No new clients in the last 14 days`,
    };
    return { heading: headings[filter], description, action: $localize`Show all clients` };
  }
  if (coach.isWaiting) {
    const headings: Record<ClientFilter, string> = {
      all: '',
      attention: $localize`Nobody waiting for a coach needs attention right now`,
      asks: $localize`Nobody waiting for a coach has an ask for a plan open`,
      ending: $localize`Nobody waiting for a coach has a plan ending in the next 14 days`,
      paused: $localize`Nobody waiting for a coach has a paused plan`,
      new: $localize`Nobody waiting for a coach joined in the last 14 days`,
    };
    return {
      heading: headings[filter],
      description,
      action: $localize`Show everyone waiting for a coach`,
    };
  }
  if (coach.isYou) {
    const headings: Record<ClientFilter, string> = {
      all: '',
      attention: $localize`None of your clients needs attention right now`,
      asks: $localize`None of your clients has an ask for a plan open`,
      ending: $localize`None of your clients has a plan ending in the next 14 days`,
      paused: $localize`None of your clients has a paused plan`,
      new: $localize`None of your clients joined in the last 14 days`,
    };
    return { heading: headings[filter], description, action: $localize`Show all your clients` };
  }
  const name = coach.name;
  const headings: Record<ClientFilter, string> = {
    all: '',
    attention: $localize`None of ${name}:coach:’s clients needs attention right now`,
    asks: $localize`None of ${name}:coach:’s clients has an ask for a plan open`,
    ending: $localize`None of ${name}:coach:’s clients has a plan ending in the next 14 days`,
    paused: $localize`None of ${name}:coach:’s clients has a paused plan`,
    new: $localize`None of ${name}:coach:’s clients joined in the last 14 days`,
  };
  return {
    heading: headings[filter],
    description,
    action: $localize`Show all of ${name}:coach:’s clients`,
  };
}

/**
 * An empty list under a chosen tier (T15b's review): "No Free trainee needs attention right now", not a
 * claim about the whole list, and an action that keeps the tier and any chosen coach, as it says.
 */
function emptyTierList(
  filter: ClientFilter,
  search: string,
  coach: ChosenCoach | null,
  tier: TierFilter,
): EmptyList {
  const kind =
    tier === 'clients'
      ? $localize`:one client the house invited, as in No invited client needs attention:invited client`
      : $localize`:one trainee on a tier, as in No Free trainee needs attention:${houseTierName(HOUSE_TIER_OF[tier])}:tier: trainee`;
  const group =
    coach === null
      ? kind
      : coach.isWaiting
        ? $localize`${kind}:group: waiting for a coach`
        : coach.isYou
          ? $localize`${kind}:group: of yours`
          : $localize`${kind}:group: of ${coach.name}:coach:’s`;
  const typed = search.trim();
  if (typed !== '') {
    return {
      heading: $localize`No ${group}:group: matches “${typed}:search:”`,
      description: $localize`Search looks at names and goals.`,
      action: $localize`Clear search`,
    };
  }
  const headings: Record<ClientFilter, string> = {
    all: '',
    attention: $localize`No ${group}:group: needs attention right now`,
    asks: $localize`No ${group}:group: has an ask for a plan open`,
    ending: $localize`No ${group}:group: has a plan ending in the next 14 days`,
    paused: $localize`No ${group}:group: has a paused plan`,
    new: $localize`No ${group}:group: joined in the last 14 days`,
  };
  return {
    heading: headings[filter],
    description: $localize`Clients will show up here when this changes.`,
    action: $localize`Show every ${group}:group:`,
  };
}

/** The owner's Coach filter (critique B3a), a chip with a menu as the exercise library's are. */
export interface CoachChip {
  /** "Coach", or "Coach: Lea Khoury" once one is chosen: the chip's words and its name. */
  readonly name: string;
  /** Whether the list is narrowed to the chosen coach, a coach the list still holds. */
  readonly active: boolean;
  /** The coach the list is narrowed to, for the words that speak for their clients alone. */
  readonly chosen: ChosenCoach | null;
  readonly items: readonly UiMenuItem[];
}

/** The Coach filter's value for the clients waiting for a coach (N9d1b), who have no coach id. */
export const WAITING_FOR_COACH = 'waiting';

/**
 * A trainee nobody is named for (T15): they train on their own, so no Coach choice keeps them (CLI-020); never a
 * user id, and never offered as a choice, since such a row names no coach.
 */
export const NOBODY_NAMED = 'nobody';

/**
 * One choice per coach with clients here: you first, then the others by name, then the clients waiting
 * for a coach (N9d1b, `?coach=waiting`). A list with one coach, as every coach's own list is, has nothing
 * to filter by, so it has no chip; a coach with no name to show is no choice either, so no item is blank.
 */
export function coachChip(
  rows: readonly ClientRow[],
  chosen: string,
  me: string | null,
  locale: string,
): CoachChip | null {
  const you = $localize`You`;
  const waiting = $localize`Waiting for a coach`;
  const coaches = new Map<string, string>();
  for (const row of rows) {
    if (coaches.has(row.coachId)) continue;
    const label = row.waiting ? waiting : row.coachId === me ? you : row.coach?.trim();
    if (label) coaches.set(row.coachId, label);
  }
  if (coaches.size < 2) return null;

  const others = [...coaches]
    .filter(([id]) => id !== me && id !== WAITING_FOR_COACH)
    .sort(([, a], [, b]) => a.localeCompare(b, locale));
  const items: UiMenuItem[] = [
    { label: $localize`Every coach`, action: '' },
    ...(me !== null && coaches.has(me) ? [{ label: you, action: me }] : []),
    ...others.map(([id, name]) => ({ label: name, action: id })),
    ...(coaches.has(WAITING_FOR_COACH) ? [{ label: waiting, action: WAITING_FOR_COACH }] : []),
  ];
  const chosenName = coaches.get(chosen);
  if (chosenName === undefined) {
    return { name: $localize`Coach`, active: false, chosen: null, items };
  }
  const isWaiting = chosen === WAITING_FOR_COACH;
  return {
    // "Coach: Waiting for a coach" would say coach twice.
    name: isWaiting ? waiting : $localize`Coach: ${chosenName}:coach:`,
    active: true,
    chosen: { name: chosenName, isYou: chosen === me, isWaiting },
    items,
  };
}

/** The Tier chip's values (T15), kept in the address as `?tier=`: Pro's stays `proplus`, the code's name. */
export type TierFilter = 'clients' | 'free' | 'proplus' | 'max';

const TIER_FILTER_OF: Record<HouseTierKey, TierFilter> = {
  Free: 'free',
  ProPlus: 'proplus',
  Max: 'max',
};

const HOUSE_TIER_OF: Record<Exclude<TierFilter, 'clients'>, HouseTierKey> = {
  free: 'Free',
  proplus: 'ProPlus',
  max: 'Max',
};

const TIER_FILTERS: readonly TierFilter[] = ['clients', 'free', 'proplus', 'max'];

/** The house's Tier filter (T15), a chip with a menu as the Coach chip is. */
export interface TierChip {
  /** "Tier", or "Tier: Pro" once one is chosen; "Invited clients" for the house's own clients. */
  readonly name: string;
  /** Whether the list is narrowed to the chosen tier, one these rows still hold. */
  readonly active: boolean;
  readonly items: readonly UiMenuItem[];
}

/**
 * In the house, on a list that holds a trainee (T15): Everyone, then the clients the house invited and each tier, as
 * far as these rows hold them, so no choice opens an empty list. A blocked trainee has no tier: Everyone keeps them.
 * An address naming a tier these rows do not hold narrows nothing, as the Coach chip's does.
 */
export function tierChip(rows: readonly ClientRow[], chosen: string): TierChip | null {
  if (!rows.some((row) => row.trainee)) return null;
  const held = new Set(rows.map((row) => row.tier));
  const label = (tier: TierFilter) =>
    tier === 'clients' ? $localize`Invited clients` : houseTierName(HOUSE_TIER_OF[tier]);
  const items: UiMenuItem[] = [
    { label: $localize`Everyone`, action: '' },
    ...TIER_FILTERS.filter((tier) => held.has(tier)).map((tier) => ({
      label: label(tier),
      action: tier,
    })),
  ];
  const tier = TIER_FILTERS.find((value) => value === chosen && held.has(value));
  if (tier === undefined) return { name: $localize`Tier`, active: false, items };
  return {
    // "Tier: Invited clients" would read as if invited clients were a plan.
    name: tier === 'clients' ? label(tier) : $localize`Tier: ${label(tier)}:tier:`,
    active: true,
    items,
  };
}

/**
 * A former client as the list reads them. The day coaching ended is the one it was on the workspace's
 * calendar (audit WEB-17), never the device's: a browser a day ahead would otherwise move it.
 */
export function formerClientRow(
  client: FormerClient,
  locale: string,
  timeZone: string | null,
): FormerClientRow {
  const name = `${client.firstName} ${client.lastName}`.trim();
  return {
    id: client.id,
    name,
    initials: initialsOf(name),
    link: `/clients/${client.id}`,
    ended: formatDate(dayInZone(client.releasedAtUtc, timeZone), 'EEE d MMM y', locale),
    endedAt: client.releasedAtUtc,
    how:
      client.departureKind === 'LeftByClient'
        ? $localize`Left by client`
        : $localize`Ended by owner`,
    reason: client.reason,
  };
}

/** The one status the chat's client panel shows (CLI-018). */
export function statusPill(status: ClientOverviewStatus): { label: string; tone: StatusPillTone } {
  switch (status) {
    case 'NeedsAttention':
      return { label: $localize`Needs attention`, tone: 'warning' };
    case 'Paused':
      return { label: $localize`Paused`, tone: 'info' };
    case 'EndingSoon':
      return { label: $localize`Ending soon`, tone: 'warm' };
    case 'OnTrack':
      return { label: $localize`On track`, tone: 'success' };
    case 'NoActivePlan':
      return { label: $localize`No active plan`, tone: 'neutral' };
  }
}

/** A trainee's tier in place of "On track" (T15); "Trainee" while blocked, when no tier grants. */
function tierPill(tier: HouseTierKey | null): { label: string; tone: StatusPillTone } {
  return tier === null
    ? { label: $localize`:a trainee with no plan granting, blocked:Trainee`, tone: 'neutral' }
    : { label: houseTierName(tier), tone: 'success' };
}

/** The plan's own status beside the reasons (CLI-018 v4: a plan's end keeps its own status). */
export function planPill(status: ClientPlanStatus): { label: string; tone: StatusPillTone } {
  switch (status) {
    case 'OnTrack':
      return { label: $localize`On track`, tone: 'success' };
    case 'Paused':
      return { label: $localize`Plan paused`, tone: 'info' };
    case 'EndingSoon':
      return { label: $localize`Plan ends soon`, tone: 'warm' };
    case 'NoActivePlan':
      return { label: $localize`No active plan`, tone: 'neutral' };
    case 'AccessBlocked':
      return { label: $localize`Access blocked`, tone: 'danger' };
  }
}

function sessionsChip(
  row: Pick<ClientOverviewRow, 'sessionsLeft' | 'attention'>,
): ClientRow['sessions'] {
  const left = row.sessionsLeft;
  if (left === null || left === undefined) return null;
  return {
    label: sessionsLeft(Number(left)),
    tone: row.attention.includes('SessionsRunningOut') ? 'warm' : 'neutral',
  };
}

/** What waits for the coach, in a short tag with its count: "2 check-ins to review". */
export function attentionReason(item: CoachAttentionItemView): string {
  const count = Number(item.count ?? 0);
  switch (item.kind) {
    case 'CheckInToReview':
      return count > 1
        ? $localize`${count}:count: check-ins to review`
        : $localize`1 check-in to review`;
    case 'UnreadMessages':
      return count > 1 ? $localize`${count}:count: unread messages` : $localize`1 unread message`;
    case 'RenewalRequested':
      return $localize`Asked to renew`;
    case 'PlanEndingSoon':
      return $localize`Plan ends soon`;
    case 'SessionsRunningOut':
      return sessionsLeft(Number(item.sessionsLeft ?? 0));
    case 'WeekNotShared':
      return $localize`Week not shared`;
    case 'MissedSessions':
      return count > 1 ? $localize`${count}:count: missed workouts` : $localize`1 missed workout`;
    case 'CheckInOverdue':
      return count > 1
        ? $localize`${count}:count: check-ins overdue`
        : $localize`1 check-in overdue`;
    case 'NoProgram':
      return item.subjectId ? $localize`No program running` : $localize`No program yet`;
    case 'NoPlan':
      return $localize`Joined, no plan yet`;
    case 'WeightsToApply':
      return weightsToApplyLine(item);
    case 'PlanAskMoneySent':
      return $localize`Says they’ve paid`;
    case 'PlanAskWaiting':
      return $localize`Asked for a plan`;
  }
}

/**
 * What a client last did, in words; the list, a client's own page and the chat's panel say it the same
 * way. The list also names a finished workout ("Trained Lower A · 2 days ago").
 */
export function activityLabel(
  row: Pick<ClientOverviewRow, 'lastActivityKind' | 'lastActivityAtUtc' | 'status'> & {
    lastActivityTitle?: string | null;
    planStatus?: ClientPlanStatus | null;
  },
  context: ClientListContext,
): string {
  const when = ago(row.lastActivityAtUtc, context);
  switch (row.lastActivityKind) {
    case 'WorkoutCompleted': {
      const title = row.lastActivityTitle?.trim();
      return title
        ? $localize`Trained ${title}:workout: · ${when}:ago:`
        : $localize`Trained ${when}:ago:`;
    }
    case 'CheckInSubmitted':
      return $localize`Sent a check-in ${when}:ago:`;
    case 'WeighInLogged':
      return $localize`Weighed in ${when}:ago:`;
    default: {
      // Activity is read only for what the plan includes today, so a plan that is not running (paused,
      // ended, waiting for payment) may hide older work, and "yet" would not be true.
      const hidden = row.planStatus
        ? row.planStatus !== 'OnTrack' && row.planStatus !== 'EndingSoon'
        : row.status === 'NoActivePlan' || row.status === 'Paused';
      return hidden ? $localize`No activity to show` : $localize`No activity yet`;
    }
  }
}

/**
 * When the client last sent a check-in. It is read only while check-ins are in today's plan (CHK-011),
 * so a row says which of "not in the plan" and "none sent" holds.
 */
export function lastCheckIn(
  row: Pick<ClientOverviewRow, 'featuresToday' | 'lastCheckInSentAtUtc'>,
  context: ClientListContext,
): string {
  if (!row.featuresToday.includes('CheckIns')) return $localize`Not in plan`;
  return row.lastCheckInSentAtUtc
    ? $localize`Sent ${ago(row.lastCheckInSentAtUtc, context)}:ago:`
    : $localize`None sent yet`;
}

/**
 * The row's week: the strip of sessions scheduled while training is in the plan, or, for a trainee with none scheduled
 * in the seven days, their week as the server reads it in place of "None scheduled" (CX14e). A trainee with a
 * program keeps the strip.
 */
function rowWeek(row: ClientOverviewRow, today: string): ClientWeek | null {
  if (!row.recentSessions) return null;
  const week = clientWeek(row.recentSessions, today);
  return week.days.length === 0 && row.trainee === true && row.traineeWeek
    ? traineeWeek(row.traineeWeek)
    : week;
}

/**
 * A trainee's week on the row (CX14e, CLI-013): to whoever coaches them, while they follow the starter, the whole
 * starter's "2 of 6 done" after its name; otherwise the workouts they finished in the last seven days, the column's
 * head giving the span.
 */
export function traineeWeek(view: TraineeWeekView): ClientWeek {
  const starter = view.starter;
  if (starter) {
    return {
      days: [],
      value: starterProgress(starter),
      summary: starterSummary(starter),
      quiet: false,
      starter: starter.name,
    };
  }
  const workouts = Number(view.workouts);
  return {
    days: [],
    value: workoutCount(workouts),
    summary: workoutsLastSevenDays(workouts),
    quiet: workouts === 0,
    starter: null,
  };
}

export function clientWeek(days: readonly SessionDayCountView[], today: string): ClientWeek {
  let done = 0;
  let scheduled = 0;
  // The marks are hidden from screen readers, so the summary says what × and – say.
  let missed = 0;
  let dueToday = 0;
  const marks = days.map((day) => {
    const planned = Number(day.scheduled);
    const completed = Math.min(Number(day.completed), planned);
    done += completed;
    scheduled += planned;
    if (day.date < today) missed += planned - completed;
    else if (day.date === today) dueToday += planned - completed;
    return {
      date: day.date,
      mark: stripMark(dayMark(planned, completed, day.date, today), day.date, today),
    };
  });
  if (scheduled === 0) {
    return {
      days: [],
      value: $localize`None scheduled`,
      summary: $localize`Nothing scheduled in the last 7 days`,
      quiet: true,
      starter: null,
    };
  }
  const summary = [
    $localize`${done}:done: of ${scheduled}:scheduled: workouts done in the last 7 days`,
  ];
  if (missed > 0) summary.push($localize`${missed}:missed: missed`);
  if (dueToday > 0) summary.push($localize`${dueToday}:due: still due today`);
  return {
    days: marks,
    value: $localize`${done}:done: of ${scheduled}:scheduled:`,
    summary: summary.join(', '),
    quiet: false,
    starter: null,
  };
}

export function dayMark(
  scheduled: number,
  completed: number,
  date: string,
  today: string,
): DayMark {
  if (scheduled === 0) return 'rest';
  if (completed >= scheduled) return 'done';
  if (completed > 0) return 'partial';
  // The window ends today, so a session due today is not missed yet.
  return date < today ? 'missed' : 'due';
}

/**
 * The strip's legend has three marks, so a day with some of its workouts done reads as the rest of
 * them: missed on a past day, still due today. "3 of 4" beside it keeps the exact count.
 */
export function stripMark(mark: DayMark, date: string, today: string): StripMark {
  if (mark !== 'partial') return mark;
  return date < today ? 'missed' : 'due';
}

/**
 * The plan whose end the row shows (R3.5b's plan), as its name as it was booked (critique B4c), what it
 * includes, its length as sold, its exact price in its own currency, and its end, or since when it is
 * paused, a pause having no end of its own (SUB-006). Other plans beside it are counted, never added to
 * its price.
 */
export function planCell(
  row: Pick<
    ClientOverviewRow,
    'plan' | 'planState' | 'planStatus' | 'planEndsOn' | 'planPausedSince' | 'otherPlanCount'
  >,
  today: string,
  locale: string,
): PlanCell {
  const date = (value: string) =>
    formatDate(value, value.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'd MMM y', locale);
  const plan = row.plan;
  const others = Number(row.otherPlanCount);
  const price = plan ? Number(plan.priceAmount) : 0;
  const more =
    others <= 0
      ? null
      : others === 1
        ? $localize`+1 more plan`
        : $localize`+${others}:count: more plans`;
  // The house's Free names no end and no length or price: its yearly row is bookkeeping (T15, SUB-019).
  if (plan?.isHouseFree === true) {
    return {
      name: houseTierName('Free'),
      includes: null,
      terms: null,
      end: row.planState === 'Running' ? $localize`No end date` : planEnd(row, today, date),
      soon: false,
      more,
    };
  }
  return {
    name: plan?.name.trim() || null,
    includes: plan
      ? new Intl.ListFormat(locale, { style: 'short', type: 'unit' }).format(
          featureLabels(plan.features),
        ) || null
      : null,
    terms: plan
      ? [
          duration({ durationCount: plan.lengthCount, durationUnit: plan.lengthUnit }),
          price === 0 ? $localize`Free` : money(price, plan.priceCurrency, locale),
        ].join(' · ')
      : null,
    end: planEnd(row, today, date),
    soon: row.planStatus === 'EndingSoon',
    more,
  };
}

function planEnd(
  row: Pick<ClientOverviewRow, 'planState' | 'planEndsOn' | 'planPausedSince'>,
  today: string,
  date: (value: string) => string,
): string {
  const ends = row.planEndsOn;
  const lastDay = (value: string) => {
    const left = daysBetween(today, value);
    if (left <= 0) return $localize`Ends today`;
    if (left === 1) return $localize`Ends tomorrow`;
    return $localize`Ends ${date(value)}:date:`;
  };
  switch (row.planState) {
    case 'Running':
      return ends ? lastDay(ends) : $localize`Running`;
    case 'Paused': {
      const since = row.planPausedSince;
      if (since && ends)
        return $localize`Paused since ${date(since)}:since: · ends ${date(ends)}:date:`;
      if (since) return $localize`Paused since ${date(since)}:since:`;
      return ends ? $localize`Paused · ends ${date(ends)}:date:` : $localize`Paused`;
    }
    case 'PaymentDue':
      return $localize`Payment due`;
    case 'NotStarted':
      return $localize`Not started yet`;
    case 'Ended':
      return ends ? $localize`Ended ${date(ends)}:date:` : $localize`Ended`;
    case 'Blocked':
      // The pill says it (critique B11), and a block changes no plan (SUB-010): its last day stands.
      return ends ? lastDay(ends) : $localize`Access blocked`;
    case 'None':
      return $localize`No plan yet`;
  }
}

/**
 * Where the plan stands, as the chat's client panel says it. Whether it ends soon is the server's flag
 * (CLI-018: within 14 days, today counted), never a count of the screen's own; the days are counted
 * only to say how many.
 */
export function planLabel(
  row: Pick<ClientOverviewRow, 'planState' | 'planEndsOn'>,
  today: string,
  locale: string,
  endingSoon: boolean,
): { label: string; soon: boolean } {
  const ends = row.planEndsOn;
  const date = (value: string) =>
    formatDate(value, value.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'd MMM y', locale);
  switch (row.planState) {
    case 'Running': {
      if (!ends) return { label: $localize`Plan running`, soon: false };
      const left = daysBetween(today, ends);
      if (left <= 0) return { label: $localize`Plan ends today`, soon: endingSoon };
      if (left === 1) return { label: $localize`Plan ends tomorrow`, soon: endingSoon };
      if (endingSoon) {
        return { label: $localize`Plan ends in ${left}:count: days`, soon: true };
      }
      return { label: $localize`Plan ends ${date(ends)}:date:`, soon: false };
    }
    case 'Paused':
      return { label: $localize`Plan paused`, soon: false };
    case 'PaymentDue':
      return { label: $localize`Payment due`, soon: false };
    case 'NotStarted':
      return { label: $localize`Plan not started`, soon: false };
    case 'Ended':
      return {
        label: ends ? $localize`Plan ended ${date(ends)}:date:` : $localize`Plan ended`,
        soon: false,
      };
    case 'Blocked':
      return { label: $localize`Access blocked`, soon: false };
    case 'None':
      return { label: $localize`No plan yet`, soon: false };
  }
}

/** Lower case without accents, so "elie" finds "Élie". */
function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}
