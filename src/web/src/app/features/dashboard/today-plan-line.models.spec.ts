import { describe, expect, it } from 'vitest';
import type { HousePlanAskView, OwnPlansView, OwnPlanView } from '../../core/api/generated';
import { toHousePlans, type HousePlans } from '../account/house-plans.models';
import { todayPlanNews } from './today-plan-line.models';

const TODAY = '2026-11-14';
const LOCALE = 'en-GB';

function plan(fields: Partial<OwnPlanView> = {}): OwnPlanView {
  return {
    id: 'pro',
    name: 'Pro+ Programs',
    optionLabel: '4 weeks',
    description: null,
    startDate: '2026-11-01',
    lastDay: '2026-11-28',
    cancelledOn: null,
    status: 'Active',
    features: ['Training'],
    houseTier: 'ProPlus',
    ...fields,
  };
}

const plans = (...items: OwnPlanView[]): OwnPlansView => ({
  today: TODAY,
  plans: items,
  coachName: null,
});

function ask(fields: Partial<HousePlanAskView> = {}): HousePlanAskView {
  return {
    id: 'ask-1',
    offerId: 'offer-1',
    tier: 'ProPlus',
    planName: 'Pro+ Programs',
    optionLabel: '4 weeks',
    priceAmount: 47.5,
    priceCurrency: 'USD',
    durationCount: 4,
    durationUnit: 'Week',
    askedOn: '2026-11-13',
    state: 'Asked',
    moneySent: null,
    outcome: null,
    ...fields,
  };
}

const house = (...asks: HousePlanAskView[]): HousePlans =>
  toHousePlans({ today: TODAY, asksOpen: true, whishNumber: null, plans: [], asks });

const lineOf = (view: OwnPlansView, read: HousePlans | null = house(), pro = false) =>
  todayPlanNews(view, read, pro, LOCALE).line;

describe('todayPlanNews: the line under the day’s card (CX02b, item 3)', () => {
  it('says an open ask first of all, whatever plans run', () => {
    expect(lineOf(plans(plan()), house(ask()))).toBe(
      'Your ask for Pro is waiting for your payment.',
    );
    expect(lineOf(plans(plan()), house(ask({ state: 'MoneySent' })))).toBe(
      'You told TB Gym you paid for Pro. It’s booked once the money is there.',
    );
    expect(lineOf(plans(), house(ask({ tier: 'Max', placeOpen: false })))).toBe(
      'Your ask for Max is waiting for a place.',
    );
    // A Max place open: the ask waits for the money, as any ask does.
    expect(lineOf(plans(), house(ask({ tier: 'Max', placeOpen: true })))).toBe(
      'Your ask for Max is waiting for your payment.',
    );
  });

  it('passes over asks TB Gym booked or closed', () => {
    expect(lineOf(plans(plan()), house(ask({ state: 'Booked' }), ask({ state: 'Closed' })))).toBe(
      'Pro runs until Sat 28 Nov.',
    );
  });

  it('names a running plan by its tier, the highest first, else by its own name', () => {
    expect(
      lineOf(
        plans(
          plan({ id: 'pro', lastDay: '2026-12-31' }),
          plan({ id: 'max', houseTier: 'Max', lastDay: '2026-11-20' }),
        ),
      ),
    ).toBe('Max runs until Fri 20 Nov.');
    expect(lineOf(plans(plan({ houseTier: null, name: 'Strength block' })))).toBe(
      'Strength block runs until Sat 28 Nov.',
    );
    // Another year's day is written with its year, as Membership writes it.
    expect(lineOf(plans(plan({ lastDay: '2027-01-08' })))).toBe('Pro runs until 8 Jan 2027.');
  });

  it('says the earliest plan still to start while none runs', () => {
    expect(
      lineOf(
        plans(
          plan({ id: 'b', status: 'Upcoming', startDate: '2026-12-20' }),
          plan({ id: 'a', status: 'Upcoming', startDate: '2026-11-29' }),
        ),
      ),
    ).toBe('Your next plan starts Sun 29 Nov.');
  });

  it('says nothing while a plan is paused, once every plan has ended, or for Free', () => {
    expect(
      lineOf(plans(plan({ status: 'Paused' }), plan({ id: 'n', status: 'Upcoming' }))),
    ).toBeNull();
    expect(lineOf(plans(plan({ status: 'Expired' }), plan({ status: 'Cancelled' })))).toBeNull();
    expect(lineOf(plans(plan({ status: 'PendingPayment' })))).toBeNull();
    expect(lineOf(plans(plan({ houseTier: 'Free' })))).toBeNull();
    expect(lineOf(plans())).toBeNull();
  });

  it('says nothing when the house could not be read', () => {
    expect(lineOf(plans(plan()), null)).toBeNull();
  });
});

describe('todayPlanNews beside TB Gym’s Pro-on offer (CX21b1 build 3)', () => {
  it('names no running plan while the Pro-on card shows, and says it again once the card is put away', () => {
    expect(todayPlanNews(plans(plan()), house(), true, LOCALE)).toEqual({ line: null });
    expect(todayPlanNews(plans(plan()), house(), false, LOCALE)).toEqual({
      line: 'Pro runs until Sat 28 Nov.',
    });
  });

  it('keeps an open ask and a next plan in the line beside the card, unchanged', () => {
    expect(todayPlanNews(plans(plan()), house(ask({ tier: 'Max' })), true, LOCALE).line).toBe(
      'Your ask for Max is waiting for your payment.',
    );
    expect(
      todayPlanNews(plans(plan()), house(ask({ state: 'MoneySent' })), true, LOCALE).line,
    ).toBe('You told TB Gym you paid for Pro. It’s booked once the money is there.');
    expect(
      todayPlanNews(
        plans(
          plan(),
          plan({ id: 'max', houseTier: 'Max', status: 'Upcoming', startDate: '2026-11-29' }),
        ),
        house(),
        true,
        LOCALE,
      ).line,
    ).toBe('Your next plan starts Sun 29 Nov.');
  });

  it('says nothing with the house unread, card or none', () => {
    expect(todayPlanNews(plans(plan()), null, true, LOCALE).line).toBeNull();
    expect(todayPlanNews(plans(plan()), null, false, LOCALE).line).toBeNull();
  });
});
