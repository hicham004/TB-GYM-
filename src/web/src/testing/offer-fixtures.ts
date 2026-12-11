import type { TraineeOffersView, TraineeOfferView } from '../app/core/api/generated';

// TB Gym's offers from the log as GET /api/training/me/offers answers them (the trainee fix plan's CX21a), for Today's
// one ask (CX21b1). Plain objects with type imports alone, so both Vitest and the mocked browser checks use them.

/** The Pro plan, Strength Base 1's listing and the bench press, as the offers name them. */
export const PRO_PLAN_ID = '00000000-0000-4000-8000-0000000000c9';
export const BASE_ONE_LISTING_ID = '00000000-0000-4000-8000-00000000b510';
export const BENCH_ID = '00000000-0000-4000-8000-00000000be01';

/** `GET /api/training/me/offers`: no offer by default, `TraineeOffers` 1.0, Training open. */
export function offersView(
  offer: TraineeOfferView | null = null,
  overrides: Partial<TraineeOffersView> = {},
): TraineeOffersView {
  return {
    isAllowed: true,
    accessReason: 'Granted',
    today: '2026-09-21',
    rule: 'TraineeOffers',
    ruleVersion: '1.0',
    offer,
    ...overrides,
  };
}

/** Pro is on until Sun 11 Oct and no program holds days. */
export function proOnOfferView(lastDay = '2026-10-11'): TraineeOfferView {
  return {
    kind: 'ProOn',
    subjectId: PRO_PLAN_ID,
    proOn: { lastDay },
    afterStarter: null,
    stall: null,
  };
}

/** The starter's last week: Strength Base 1 after it, 4 weeks, 2 days a week, for people who've used a barbell. */
export function afterStarterOfferView(
  overrides: Partial<NonNullable<TraineeOfferView['afterStarter']>> = {},
): TraineeOfferView {
  return {
    kind: 'AfterStarter',
    subjectId: BASE_ONE_LISTING_ID,
    proOn: null,
    afterStarter: {
      starterFinished: false,
      listingId: BASE_ONE_LISTING_ID,
      programName: 'Strength Base 1',
      weeks: 4,
      daysAWeek: 2,
      level: 'UsedABarbell',
      ...overrides,
    },
    stall: null,
  };
}

/** The bench press stood at 65 kg × 6 for three workouts (`LiftStall` 1.0). */
export function stallOfferView(
  overrides: Partial<NonNullable<TraineeOfferView['stall']>> = {},
): TraineeOfferView {
  return {
    kind: 'Stall',
    subjectId: overrides.exerciseId ?? BENCH_ID,
    proOn: null,
    afterStarter: null,
    stall: {
      exerciseId: BENCH_ID,
      exerciseName: 'Bench press',
      repetitions: 6,
      load: 65,
      unit: 'Kilogram',
      rule: 'LiftStall',
      ruleVersion: '1.0',
      ...overrides,
    },
  };
}
