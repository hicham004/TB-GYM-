import { describe, expect, it } from 'vitest';
import {
  afterStarterOfferView,
  BASE_ONE_LISTING_ID,
  BENCH_ID,
  offersView,
  PRO_PLAN_ID,
  proOnOfferView,
  stallOfferView,
} from '../../../testing/client-day-fixtures';
import { housePlansView, proPlusAsk, proPlusOffer } from '../../../testing/house-program-fixtures';
import { toHousePlans } from '../account/house-plans.models';
import {
  afterStarterFacts,
  afterStarterPrice,
  proOnHeading,
  seeProgramName,
  shownOffer,
  stallSet,
  toTodayOffer,
  type AfterStarterOffer,
  type ProOnOffer,
  type StallOffer,
} from './today-offer.models';

const LOCALE = 'en-GB';

const proOn = (lastDay = '2026-10-11', today = '2026-09-21') =>
  toTodayOffer(offersView(proOnOfferView(lastDay), { today })) as ProOnOffer;
const afterStarter = (fields: Parameters<typeof afterStarterOfferView>[0] = {}) =>
  toTodayOffer(offersView(afterStarterOfferView(fields))) as AfterStarterOffer;
const stall = (fields: Parameters<typeof stallOfferView>[0] = {}) =>
  toTodayOffer(offersView(stallOfferView(fields))) as StallOffer;
const plans = (overrides: Parameters<typeof housePlansView>[0] = {}) =>
  toHousePlans(housePlansView(overrides));

describe('toTodayOffer: the offers read as Today holds it (CX21b1 build 1)', () => {
  it('maps each kind with the subject "Not interested" names', () => {
    expect(toTodayOffer(offersView(proOnOfferView()))).toEqual({
      kind: 'ProOn',
      subjectId: PRO_PLAN_ID,
      today: '2026-09-21',
      lastDay: '2026-10-11',
    });
    expect(toTodayOffer(offersView(afterStarterOfferView({ weeks: '4', daysAWeek: '2' })))).toEqual(
      {
        kind: 'AfterStarter',
        subjectId: BASE_ONE_LISTING_ID,
        today: '2026-09-21',
        starterFinished: false,
        listingId: BASE_ONE_LISTING_ID,
        programName: 'Strength Base 1',
        weeks: 4,
        daysAWeek: 2,
        level: 'UsedABarbell',
      },
    );
    expect(toTodayOffer(offersView(stallOfferView({ load: '62.5', repetitions: '6' })))).toEqual({
      kind: 'Stall',
      subjectId: BENCH_ID,
      today: '2026-09-21',
      exerciseName: 'Bench press',
      repetitions: 6,
      load: 62.5,
      unit: 'Kilogram',
    });
  });

  it('holds no offer with Training closed, with none, or with a kind whose part did not come', () => {
    expect(toTodayOffer(offersView())).toBeNull();
    expect(
      toTodayOffer(offersView(proOnOfferView(), { isAllowed: false, accessReason: 'Blocked' })),
    ).toBeNull();
    expect(toTodayOffer(offersView({ ...proOnOfferView(), proOn: null }))).toBeNull();
    expect(toTodayOffer(offersView({ ...afterStarterOfferView(), afterStarter: null }))).toBeNull();
    expect(toTodayOffer(offersView({ ...stallOfferView(), stall: null }))).toBeNull();
  });

  it('writes a typed name on one line, its spaces as one', () => {
    expect(afterStarter({ programName: '  Strength\n Base   1 ' }).programName).toBe(
      'Strength Base 1',
    );
    expect(stall({ exerciseName: ' Romanian  deadlift ' }).exerciseName).toBe('Romanian deadlift');
  });
});

describe('The cards’ words (CX21b1 build 2, the coachless plan’s 3.4)', () => {
  it('says Pro is on until its last day, the year only in another year (L262)', () => {
    expect(proOnHeading(proOn('2027-01-24', '2027-01-10'), LOCALE)).toBe(
      'Pro is on until Sun 24 Jan.',
    );
    expect(proOnHeading(proOn('2027-01-24', '2026-12-12'), LOCALE)).toBe(
      'Pro is on until 24 Jan 2027.',
    );
  });

  it('says the program after the starter in the shelf’s pieces', () => {
    expect(afterStarterFacts(afterStarter())).toBe(
      '4 weeks · 2 days a week · for people who’ve used a barbell.',
    );
    expect(afterStarterFacts(afterStarter({ weeks: 1, daysAWeek: 1, level: 'NewToTheGym' }))).toBe(
      '1 week · 1 day a week · for people new to the gym.',
    );
    // No days when week 1 holds no session, no level when none is set.
    expect(afterStarterFacts(afterStarter({ weeks: 6, daysAWeek: 0, level: null }))).toBe(
      '6 weeks.',
    );
    expect(seeProgramName(afterStarter())).toBe('See Strength Base 1');
  });

  it('says what Pro costs as the shelf does, with a full stop and never Get Pro', () => {
    const closed = plans({
      asksOpen: false,
      whishNumber: null,
      plans: [proPlusOffer({ priceAmount: 10, durationCount: 5 })],
    });
    expect(afterStarterPrice(closed, LOCALE)).toBe(
      'With Pro · USD 10 for 5 weeks · paying opens soon.',
    );
    expect(afterStarterPrice(plans(), LOCALE)).toBe('With Pro · USD 47.50 for 4 weeks.');
    // While the trainee's own ask is open, the price alone, asks open or closed.
    for (const asksOpen of [true, false]) {
      expect(afterStarterPrice(plans({ asksOpen, asks: [proPlusAsk()] }), LOCALE)).toBe(
        'With Pro · USD 47.50 for 4 weeks.',
      );
    }
  });

  it('writes the stalled set as the app writes sets, with its unit (L264)', () => {
    expect(stallSet(stall(), LOCALE)).toBe('65 kg × 6');
    expect(stallSet(stall({ load: 62.5 }), LOCALE)).toBe('62.5 kg × 6');
    expect(stallSet(stall({ load: 135, repetitions: 5, unit: 'Pound' }), LOCALE)).toBe(
      '135 lb × 5',
    );
  });
});

describe('shownOffer: what Today’s one ask may hold (CX21b1 builds 3 and 4)', () => {
  const onSale = plans();
  const noPro = plans({ plans: [proPlusOffer({ tier: 'Max' })] });

  it('shows nothing while the slot is closed to offers, or with no offer', () => {
    for (const offer of [proOn(), afterStarter(), stall()]) {
      expect(shownOffer(offer, false, false, onSale)).toBeNull();
    }
    expect(shownOffer(null, true, false, onSale)).toBeNull();
  });

  it('shows the starter’s offer and a stall only unheld, with Pro on sale in a plans read (L265)', () => {
    for (const offer of [afterStarter(), stall()]) {
      expect(shownOffer(offer, true, false, onSale)).toBe(offer);
      // The fasting ask holds the slot.
      expect(shownOffer(offer, true, true, onSale)).toBeNull();
      // No Pro option on sale, or the plans unread.
      expect(shownOffer(offer, true, false, noPro)).toBeNull();
      expect(shownOffer(offer, true, false, plans({ plans: [] }))).toBeNull();
      expect(shownOffer(offer, true, false, null)).toBeNull();
    }
  });

  it('shows the Pro-on offer through all four, while the slot is open', () => {
    const offer = proOn();
    for (const held of [false, true]) {
      for (const read of [onSale, noPro, null]) {
        expect(shownOffer(offer, true, held, read)).toBe(offer);
      }
    }
  });
});
