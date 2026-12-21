import { formatDate } from '@angular/common';
import type {
  EffectiveEnrollmentStatus,
  HouseTier,
  OwnFreePlanView,
  OwnPlansView,
  OwnPlanView,
  OwnSessionView,
} from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import type { StatusPillTone } from '../../ui/status-pill';
import { daysBetween } from '../clients/client-overview.models';
import { dateRange, shortDate } from '../clients/client-service.models';
import { featureChip, LISTED_FEATURES, type FeatureChip } from '../commercial/products.models';
import { firstName, sessionsLine } from './own-sessions.models';

/**
 * My plan (critique B10a, SUB-017): a client's own plans in their own words. Pure functions of the
 * server's answer and the workspace's today, which the answer carries, so every rule here has a
 * fixed test. The server decides each plan's status; this only says it.
 */

/** A session held or charged that stands, as its client reads it (critique B10c, SES-007). */
export interface OwnSession {
  readonly key: string;
  /** "Tue 20 Oct" */
  readonly day: string;
  /** "Held", or "Charged" with the reason the coach wrote for them. */
  readonly what: string;
  readonly reason: string | null;
}

/** What a pack holds: where it stands, and what happened to each session so far, newest first. */
export interface OwnPackSessions {
  /** "7 of 10 sessions with Karim left, until 9 January"; null while it waits for payment. */
  readonly line: string | null;
  readonly history: readonly OwnSession[];
}

export interface OwnPlan {
  readonly id: string;
  /** "Online Coaching" */
  readonly name: string;
  /** The name of the price, "12 weeks" or the coach's own, as sold. */
  readonly option: string;
  /** "Mon 5 Oct – Sat 28 Nov" */
  readonly dates: string;
  readonly pill: { readonly label: string; readonly tone: StatusPillTone };
  /** What the status means for them, where the pill alone leaves a question. */
  readonly note: string | null;
  /** The plan has ended, so Ask to renew, or else Today, is where it goes on from (ADR 0029). */
  readonly ended: boolean;
  /** What's included, in one fixed order. */
  readonly includes: readonly FeatureChip[];
  readonly description: string | null;
  /** A session pack's sessions; null on a coaching plan. */
  readonly sessions: OwnPackSessions | null;
  /** The server's status, which Membership reads to place TB Gym's WhatsApp under a plan still to end. */
  readonly status: EffectiveEnrollmentStatus;
  /** The house's tier the plan was sold as (its enrollment's copy); null for a plan of no tier. */
  readonly houseTier: HouseTier | null;
  /** A running Pro plan of a self-directed trainee offers TB Gym's programs (CX02b). */
  readonly programs: boolean;
  /**
   * Free time a coach gave after a plan (SUB-023), said in place of its option and dates: "Free time from Karim until
   * Sat 3 Jan", `from` the giver's first name, null without one; null on any other plan.
   */
  readonly freeTime: { readonly from: string | null; readonly until: string } | null;
}

/** The days left in a running plan, its last two by name. */
function runningLabel(today: string, lastDay: string): string {
  const left = daysBetween(today, lastDay);
  if (left <= 0) return $localize`Ends today`;
  if (left === 1) return $localize`Ends tomorrow`;
  return $localize`Active · ${left}:count: days left`;
}

function startsLabel(today: string, startDate: string): string {
  const until = daysBetween(today, startDate);
  return until === 1 ? $localize`Starts tomorrow` : $localize`Starts in ${until}:count: days`;
}

/**
 * A plan's pill and what it means. For a self-directed trainee of the house (`trainee`), TB Gym stands
 * where a coach would, and a paid plan that ran out leaves them on Free (notes plan N9c2).
 */
function status(
  plan: OwnPlanView,
  today: string,
  locale: string,
  trainee = false,
): Pick<OwnPlan, 'pill' | 'note'> {
  switch (plan.status) {
    case 'Active':
      return { pill: { label: runningLabel(today, plan.lastDay), tone: 'success' }, note: null };
    case 'Upcoming':
      return { pill: { label: startsLabel(today, plan.startDate), tone: 'info' }, note: null };
    case 'PendingPayment':
      return {
        pill: { label: $localize`Waiting for payment`, tone: 'warm' },
        note: trainee
          ? $localize`It starts once TB Gym has your payment.`
          : $localize`It starts once your coach has your payment.`,
      };
    case 'Paused':
      return {
        pill: { label: $localize`Paused`, tone: 'warning' },
        // A pause has no end of its own (SUB-006), which a client would not guess.
        note: trainee
          ? $localize`TB Gym has paused this plan. It still ends on ${shortDate(plan.lastDay, locale)}:date:.`
          : $localize`Your coach has paused this plan. It still ends on ${shortDate(plan.lastDay, locale)}:date:.`,
      };
    case 'Blocked':
      return {
        pill: { label: $localize`Access paused`, tone: 'warning' },
        note: trainee
          ? $localize`TB Gym has paused your access.`
          : $localize`Your coach has paused your access.`,
      };
    case 'Cancelled':
      return {
        pill: {
          // The day it was cancelled, never its last day, which may still be to come (COACH-20).
          label: plan.cancelledOn
            ? $localize`Cancelled ${shortDate(plan.cancelledOn, locale)}:date:`
            : $localize`Cancelled`,
          tone: 'neutral',
        },
        // TB Gym's own words for a trainee's plan it cancelled (CX02b, as its notice says); a coach's client's
        // pill alone, as before.
        note: trainee
          ? $localize`TB Gym cancelled this plan. You’re on ${houseTierName('Free')}:plan:, and everything you logged stays yours.`
          : null,
      };
    case 'Expired':
      return {
        pill: { label: $localize`Ended`, tone: 'neutral' },
        note: trainee
          ? $localize`You’re back on ${houseTierName('Free')}:plan:. Everything you logged stays yours.`
          : $localize`If you’d like to keep going, ask your coach to renew it.`,
      };
  }
}

function ownSession(session: OwnSessionView, index: number, locale: string): OwnSession {
  return {
    key: `${session.day}-${index}`,
    day: shortDate(session.day, locale),
    what: session.outcome === 'Held' ? $localize`Held` : $localize`Charged`,
    reason: session.reason,
  };
}

export function ownPlan(
  plan: OwnPlanView,
  today: string,
  locale: string,
  coachName: string | null = null,
  trainee = false,
): OwnPlan {
  return {
    id: plan.id,
    name: plan.name,
    option: plan.optionLabel,
    dates: dateRange(plan.startDate, plan.lastDay, { today, locale }),
    ...status(plan, today, locale, trainee),
    ended: plan.status === 'Expired',
    includes: LISTED_FEATURES.filter((feature) => plan.features.includes(feature)).map(featureChip),
    description: plan.description,
    sessions: plan.sessions
      ? {
          line: sessionsLine(plan, coachName, today, locale),
          history: plan.sessions.sessions.map((session, index) =>
            ownSession(session, index, locale),
          ),
        }
      : null,
    status: plan.status,
    houseTier: plan.houseTier ?? null,
    programs: trainee && plan.status === 'Active' && plan.houseTier === 'ProPlus',
    freeTime: plan.isFreeTime
      ? { from: firstName(plan.freeTimeGivenBy), until: shortDate(plan.lastDay, locale) }
      : null,
  };
}

/**
 * The plans in the server's order. Only a self-directed trainee of the house has Free (N9b1), so `trainee`
 * follows it unless the caller says otherwise.
 */
export function ownPlans(
  view: OwnPlansView,
  locale: string,
  trainee = view.free !== null && view.free !== undefined,
): OwnPlan[] {
  return view.plans.map((plan) =>
    ownPlan(plan, view.today, locale, view.coachName ?? null, trainee),
  );
}

/**
 * Free, TB Gym's own plan under every trainee's paid ones (N9b1), as one row of Membership (CX02b): it never ends,
 * so it has no end date, and what it holds is said in a sentence, not a list.
 */
export interface FreePlan {
  /** "Free · no end date · since Thu 1 Oct", or "Free · access paused". */
  readonly line: string;
  /** "Your own workouts from TB Gym's exercises. It keeps running beside any plan you add." */
  readonly note: string;
  readonly blocked: boolean;
}

export function freePlan(free: OwnFreePlanView, today: string, locale: string): FreePlan {
  const name = houseTierName('Free');
  const since =
    free.since.slice(0, 4) === today.slice(0, 4)
      ? shortDate(free.since, locale)
      : formatDate(free.since, 'd MMM y', locale);
  const note = $localize`Your own workouts from TB Gym’s exercises. It keeps running beside any plan you add.`;
  switch (free.status) {
    case 'Active':
      return {
        line: $localize`${name}:plan: · no end date · since ${since}:date:`,
        note,
        blocked: false,
      };
    case 'Blocked':
      return {
        line: $localize`${name}:plan: · access paused`,
        note: $localize`TB Gym has paused your access.`,
        blocked: true,
      };
    default: {
      // Never a last day: the plan's own pill, read as if Free ended the day it began, says none.
      const pill = status(
        {
          id: 'free',
          name: free.name,
          optionLabel: '',
          description: null,
          startDate: free.since,
          lastDay: free.since,
          cancelledOn: null,
          status: free.status,
          features: free.features,
        },
        today,
        locale,
        true,
      ).pill;
      return { line: `${name} · ${pill.label}`, note, blocked: false };
    }
  }
}
