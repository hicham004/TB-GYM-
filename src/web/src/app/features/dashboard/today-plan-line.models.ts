import type { OwnPlansView, OwnPlanView } from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { houseDay, openAskOf, type HousePlans } from '../account/house-plans.models';

/**
 * Today's word on a self-directed trainee's plan (trainee fix plan CX02b, items 3 and 4): one line under the
 * day's card, a link to Membership, and on Pro with no program a card that offers TB Gym's programs. Pure
 * functions of the two reads, so every line and its order have fixed tests. The server decides each plan's and
 * each ask's state; this only says it, in the words Membership uses.
 */
export interface TodayPlanNews {
  /** The line under the day's card, the first that holds; null for none. */
  readonly line: string | null;
  /** The Pro card's heading, "You're on Pro until Fri 12 Dec."; null when the card does not show. */
  readonly pro: string | null;
}

export const NO_PLAN_NEWS: TodayPlanNews = { line: null, pro: null };

/** A plan by the house's name for its tier, else by its own name (Q3). */
function planName(plan: Pick<OwnPlanView, 'name' | 'houseTier'>): string {
  return plan.houseTier ? houseTierName(plan.houseTier) : plan.name;
}

const RANK: Readonly<Record<string, number>> = { Max: 2, ProPlus: 1 };

/** The plan running now that says most: the highest tier, then the one that ends last. */
function runningPlan(plans: readonly OwnPlanView[]): OwnPlanView | null {
  return (
    [...plans]
      .filter((plan) => plan.status === 'Active')
      .sort(
        (a, b) =>
          (RANK[b.houseTier ?? ''] ?? 0) - (RANK[a.houseTier ?? ''] ?? 0) ||
          b.lastDay.localeCompare(a.lastDay),
      )[0] ?? null
  );
}

/**
 * What Today says, from the plans read and, for the asks, the house's read (null when it could not be read: then
 * no line, as on any failure). `proCandidate` is a trainee on Pro by their own profile, whose day's card is the
 * start card: the Pro card then shows while a Pro plan runs, and the line names only an ask or a next plan.
 */
export function todayPlanNews(
  plans: OwnPlansView,
  house: HousePlans | null,
  proCandidate: boolean,
  locale: string,
): TodayPlanNews {
  const day = (date: string) => houseDay(date, plans.today, locale);
  // Free never stands here: the plans read names it apart, and a plan of its tier is not a paid one.
  const paid = plans.plans.filter((plan) => plan.houseTier !== 'Free');
  const runningPro = paid.find((plan) => plan.status === 'Active' && plan.houseTier === 'ProPlus');
  const pro =
    proCandidate && runningPro
      ? $localize`You’re on ${houseTierName('ProPlus')}:plan: until ${day(runningPro.lastDay)}:date:.`
      : null;
  return { line: house ? planLine(paid, house, pro !== null, day) : null, pro };
}

function planLine(
  paid: readonly OwnPlanView[],
  house: HousePlans,
  proCard: boolean,
  day: (date: string) => string,
): string | null {
  const ask = openAskOf(house.asks);
  if (ask) {
    const name = houseTierName(ask.tier);
    if (ask.state === 'MoneySent') {
      return $localize`You told TB Gym you paid for ${name}:plan:. It’s booked once the money is there.`;
    }
    return ask.placeOpen === false
      ? $localize`Your ask for ${name}:plan: is waiting for a place.`
      : $localize`Your ask for ${name}:plan: is waiting for your payment.`;
  }
  // A paused plan says nothing here: Membership says why, and when it still ends.
  if (paid.some((plan) => plan.status === 'Paused')) return null;
  const running = runningPlan(paid);
  if (running && !proCard) {
    return $localize`${planName(running)}:plan: runs until ${day(running.lastDay)}:date:.`;
  }
  const next = paid
    .filter((plan) => plan.status === 'Upcoming')
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return next ? $localize`Your next plan starts ${day(next.startDate)}:date:.` : null;
}
