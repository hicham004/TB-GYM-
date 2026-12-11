import type {
  HouseProgramLevel,
  TraineeOfferKind,
  TraineeOffersView,
  TraineeOfferView,
  TrainingLoadUnit,
} from '../../core/api/generated';
import { houseTierName } from '../../core/i18n/house-tier-names';
import { houseDay, type HousePlans } from '../account/house-plans.models';
import {
  daysAWeekPart,
  levelWords,
  priceLine,
  proOfferOnSale,
  weeksPart,
} from '../training/house-programs.models';
import { bestSet } from '../training/starting-lines.models';

/**
 * TB Gym's one offer from the trainee's log (TRN-047, the trainee fix plan's CX21a and CX21b1; the coachless plan's 3.4),
 * as Today's one ask draws it. The server decides whether an offer stands and which (`TraineeOffers` 1.0); this only
 * says it, and holds the starter's offer and a stall back where the screen cannot say a price (the lead's call L265).
 */
export type TodayOffer = ProOnOffer | AfterStarterOffer | StallOffer;

interface OfferBase {
  readonly kind: TraineeOfferKind;
  /** What "Not interested" names: the Pro plan, the program's listing, or the lift. */
  readonly subjectId: string;
  /** The house's day the read was made on, which the Pro plan's last day is written against. */
  readonly today: string;
}

/** Pro is on and no program holds days: choose one. */
export interface ProOnOffer extends OfferBase {
  readonly kind: 'ProOn';
  readonly lastDay: string;
}

/** The starter's last week, or the starter finished: the program after it (the lead's calls L253 and L254). */
export interface AfterStarterOffer extends OfferBase {
  readonly kind: 'AfterStarter';
  /** The followed starter is finished, so it can be run again: "run the starter again" is then a link (L269). */
  readonly starterFinished: boolean;
  readonly listingId: string;
  readonly programName: string;
  readonly weeks: number;
  /** The days of its week 1 that hold a session; 0 for none. */
  readonly daysAWeek: number;
  readonly level: HouseProgramLevel | null;
}

/** A lift that stopped moving (`LiftStall` 1.0): the set it has stood at. */
export interface StallOffer extends OfferBase {
  readonly kind: 'Stall';
  readonly exerciseName: string;
  readonly repetitions: number;
  readonly load: number;
  readonly unit: TrainingLoadUnit;
}

/** The read's one offer, or null: with Training closed, with none, or with a kind whose part did not come. */
export function toTodayOffer(view: TraineeOffersView): TodayOffer | null {
  return view.isAllowed && view.offer ? toOffer(view.offer, view.today) : null;
}

function toOffer(view: TraineeOfferView, today: string): TodayOffer | null {
  const base = { subjectId: view.subjectId, today };
  switch (view.kind) {
    case 'ProOn':
      return view.proOn ? { ...base, kind: 'ProOn', lastDay: view.proOn.lastDay } : null;
    case 'AfterStarter': {
      const part = view.afterStarter;
      if (!part) return null;
      return {
        ...base,
        kind: 'AfterStarter',
        starterFinished: part.starterFinished,
        listingId: part.listingId,
        programName: part.programName.trim().replace(/\s+/g, ' '),
        weeks: Number(part.weeks),
        daysAWeek: Number(part.daysAWeek),
        level: part.level ?? null,
      };
    }
    case 'Stall': {
      const part = view.stall;
      if (!part) return null;
      return {
        ...base,
        kind: 'Stall',
        exerciseName: part.exerciseName.trim().replace(/\s+/g, ' '),
        repetitions: Number(part.repetitions),
        load: Number(part.load),
        unit: part.unit,
      };
    }
    default:
      return null;
  }
}

/**
 * Whether the offer read may show in Today's one ask (builds 3 and 4, the lead's calls L261, L265 and L268): nothing
 * while the slot is not open to offers (not a trainee's start card or starter's card, or Max) or with no offer; the
 * Pro-on offer always, since it names no price and stands first; the starter's offer and a stall only while the fasting
 * ask does not hold the slot and the house's plans were read with a Pro option on sale, so their price can be said.
 */
export function shownOffer(
  offer: TodayOffer | null,
  open: boolean,
  held: boolean,
  plans: HousePlans | null,
): TodayOffer | null {
  if (!open || offer === null) return null;
  if (offer.kind === 'ProOn') return offer;
  if (held || plans === null || proOfferOnSale(plans.plans) === null) return null;
  return offer;
}

/** "Pro is on until Sun 24 Jan.": the plan's name from one source, the day as the plan line writes days (L262). */
export function proOnHeading(offer: ProOnOffer, locale: string): string {
  const day = houseDay(offer.lastDay, offer.today, locale);
  return $localize`${houseTierName('ProPlus')}:plan: is on until ${day}:date:.`;
}

/**
 * "4 weeks · 2 days a week · for people who’ve used a barbell.", in the shelf's pieces: no days when week 1 holds no
 * session, no level when none is set.
 */
export function afterStarterFacts(offer: AfterStarterOffer): string {
  const parts = [weeksPart(offer.weeks)];
  if (offer.daysAWeek > 0) parts.push(daysAWeekPart(offer.daysAWeek));
  if (offer.level !== null) parts.push(levelWords(offer.level));
  return $localize`${parts.join(' · ')}:facts:.`;
}

/**
 * "With Pro · USD 10 for 5 weeks · paying opens soon." while asks are closed, without "paying opens soon" once they
 * are open or while the trainee's own ask is open: the shelf's price line with a full stop. No "Get Pro" (L266).
 */
export function afterStarterPrice(plans: HousePlans, locale: string): string {
  return $localize`${priceLine(plans, locale).text}:price:.`;
}

/** The name a screen reader hears for "See it": "See Strength Base 1" (the lead's call L263). */
export function seeProgramName(offer: AfterStarterOffer): string {
  return $localize`See ${offer.programName}:program:`;
}

/** The set a stalled lift stood at, as the app writes sets: "65 kg × 6", "62.5 kg × 6", "135 lb × 5" (L264). */
export function stallSet(offer: StallOffer, locale: string): string {
  return bestSet(offer.repetitions, offer.load, offer.unit, locale);
}
