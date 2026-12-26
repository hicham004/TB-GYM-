import { describe, expect, it } from 'vitest';
import type {
  HouseMealPlanOwnPlanView,
  HouseMealPlanShelfItemView,
  HouseMealPlanShelfView,
} from '../../core/api/generated';
import { fitWords, mealPlanCard, toFoodShelf } from './food-plans.models';

const LOCALE = 'en-US';

function item(
  listingId: string,
  calories: number,
  caloriesFromTarget: number | null,
  closest = false,
): HouseMealPlanShelfItemView {
  return {
    listingId,
    planName: `Plan ${listingId}`,
    suits: ' Busy weeks ',
    dayCount: 7,
    firstDayMealCount: 4,
    calories,
    proteinGrams: 120,
    carbohydrateGrams: 220,
    fatGrams: 65,
    caloriesFromTarget,
    closest,
  };
}

function shelf(overrides: Partial<HouseMealPlanShelfView> = {}): HouseMealPlanShelfView {
  return {
    mealPlansCovered: true,
    numbersOff: false,
    targetCalories: 2150,
    plans: [item('a', 1650, -500), item('b', 2000, -150, true), item('c', 2400, 250)],
    running: null,
    endedLast: null,
    startsOn: '2026-12-26',
    ...overrides,
  };
}

/** MP4e: the shelf as Food draws it, every number the server's. */
describe('TB Gym’s meal plans on Food (MP4e)', () => {
  it('puts the plan the server marks closest first, then the others in the read’s order', () => {
    const read = toFoodShelf(shelf(), LOCALE);
    expect(read.hasTarget).toBe(true);
    expect(read.closest?.listingId).toBe('b');
    expect(read.closest?.fit).toBe('150 kcal under your target');
    expect(read.others.map((plan) => plan.listingId)).toEqual(['a', 'c']);
    expect(read.closest).toMatchObject({
      name: 'Plan b',
      suits: 'Busy weeks',
      calories: '2,000 kcal a day',
      macros: 'Protein\u00a0120\u00a0g · Carbs\u00a0220\u00a0g · Fat\u00a065\u00a0g',
      days: '7 days, then it repeats',
      meals: '4 meals a day',
    });
  });

  it('says under, over and on the target, a kcal apart or rounded to none', () => {
    expect(fitWords(-150, LOCALE)).toBe('150 kcal under your target');
    expect(fitWords(1250.4, LOCALE)).toBe('1,250 kcal over your target');
    expect(fitWords(0, LOCALE)).toBe('On your target');
    expect(fitWords(0.4, LOCALE)).toBe('On your target');
    expect(fitWords(null, LOCALE)).toBeNull();
  });

  it('with no target lists every plan in the read’s order, none closest and no distance', () => {
    const read = toFoodShelf(
      shelf({
        targetCalories: null,
        plans: [item('a', 1650, null), item('b', 2000, null), item('c', 2400, null)],
      }),
      LOCALE,
    );
    expect(read.hasTarget).toBe(false);
    expect(read.closest).toBeNull();
    expect(read.others.map((plan) => [plan.listingId, plan.fit])).toEqual([
      ['a', null],
      ['b', null],
      ['c', null],
    ]);
  });

  it('draws Food’s card from the read: none, a pick running, a coach’s plan running, the last one ended (MP4f)', () => {
    const today = '2026-12-26';
    const own = (overrides: Partial<HouseMealPlanOwnPlanView> = {}): HouseMealPlanOwnPlanView => ({
      planId: 'plan-1',
      planName: 'Lean plates',
      startDate: '2026-12-20',
      endDateExclusive: '2026-12-29',
      pickedByClient: true,
      listingId: 'b',
      stopped: false,
      version: 4,
      stopsFrom: '2026-12-27',
      ...overrides,
    });

    expect(mealPlanCard(shelf({ today }), false, LOCALE)).toEqual({
      kind: 'none',
      name: null,
      when: null,
      stop: null,
      coachLine: false,
      againListingId: null,
    });

    // Their own pick, on Max: Stop with the day the server gives, and the line that their coach can give their own.
    expect(mealPlanCard(shelf({ today, running: own(), startsOn: null }), true, LOCALE)).toEqual({
      kind: 'running',
      name: 'Lean plates',
      when: 'Runs until Mon 28 Dec.',
      stop: {
        planId: 'plan-1',
        name: 'Lean plates',
        version: 4,
        from: 'From tomorrow, you log what you eat on Food again.',
        stopName: 'Stop this plan: Lean plates',
      },
      coachLine: true,
      againListingId: null,
    });

    // Their coach's plan: no Stop, and no line about a coach's plan of their own.
    const coachs = own({
      planName: 'Everyday plates',
      pickedByClient: false,
      listingId: null,
      stopsFrom: null,
    });
    expect(
      mealPlanCard(shelf({ today, running: coachs, startsOn: null }), true, LOCALE),
    ).toMatchObject({
      kind: 'running',
      name: 'Everyday plates',
      when: 'Runs until Mon 28 Dec.',
      stop: null,
      coachLine: false,
    });

    // Nothing runs: the plan that ended last, its last day, and Start again while it is still offered.
    const ended = own({ endDateExclusive: '2026-12-25', stopped: true, stopsFrom: null });
    expect(mealPlanCard(shelf({ today, endedLast: ended }), false, LOCALE)).toEqual({
      kind: 'ended',
      name: 'Lean plates',
      when: 'Ended on Thu 24 Dec.',
      stop: null,
      coachLine: false,
      againListingId: 'b',
    });
  });

  it('while numbers are off lists no plan and says no target', () => {
    const read = toFoodShelf(shelf({ numbersOff: true, targetCalories: null, plans: [] }), LOCALE);
    expect(read.numbersOff).toBe(true);
    expect(read.hasTarget).toBe(false);
    expect(read.closest).toBeNull();
    expect(read.others).toEqual([]);
  });
});
