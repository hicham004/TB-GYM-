import type { OwnPlansView, OwnPlanView } from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { houseDay, openAskOf, type HousePlans } from '../account/house-plans.models';

/**
 * Today's word on a self-directed trainee's plan (trainee fix plan CX02b, item 3): one line under the day's card, a
 * link to Membership. Pure functions of the two reads, so every line and its order have fixed tests. The server
 * decides each plan's and each ask's state; this only says it, in the words Membership uses. Since CX21b1 the card on
 * Pro with no program is TB Gym's Pro-on offer, which the server decides (`today-offer.models.ts`).
 */
export interface TodayPlanNews {
  /** The line under the day's card, the first that holds; null for none. */
  readonly line: string | null;
}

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
 * no line, as on any failure). While the Pro-on offer shows (`proOnCard`, CX21b1) the card says the plan already,
 * so the line names only an ask or a next plan; once it is put away, "{plan} runs until {date}." comes back.
 */
export function todayPlanNews(
  plans: OwnPlansView,
  house: HousePlans | null,
  proOnCard: boolean,
  locale: string,
): TodayPlanNews {
  const day = (date: string) => houseDay(date, plans.today, locale);
  // Free never stands here: the plans read names it apart, and a plan of its tier is not a paid one.
  const paid = plans.plans.filter((plan) => plan.houseTier !== 'Free');
  return { line: house ? planLine(paid, house, proOnCard, day) : null };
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
