import { describe, expect, it } from 'vitest';
import {
  BANANA_FOOD,
  emptyDay,
  FOOD_TODAY,
  FOOD_WEEK_START,
  freeDay,
  maxMealPlanDay,
  PITA_FOOD,
  proDay,
} from '../../../testing/trainee-food-fixtures';
import {
  addDays,
  amountProblems,
  caloriesProblems,
  foodShows,
  macroProblems,
  nameProblems,
  toFoodDay,
  toFoodPick,
  typedNumber,
} from './food-page.models';

const LOCALE = 'en-US';

describe('Food’s day (CX17b1)', () => {
  it('heads the day as Membership writes days, with its total in kcal, and no macros on Free', () => {
    const day = toFoodDay(freeDay(), LOCALE);
    expect(day.heading).toBe('Today · Thu 3 Dec');
    expect(day.total).toBe('647 kcal today');
    expect(day.macros).toBeNull();
    expect(
      day.entries.map((entry) => [entry.name, entry.amount, entry.kcal, entry.macros]),
    ).toEqual([
      ['Banana', '120 g', '107 kcal', null],
      ['Mum’s mujaddara', null, '540 kcal', null],
    ]);
    expect(day.entries[0].removeLabel).toBe('Remove Banana');
  });

  it('says nothing is logged yet on an empty day', () => {
    expect(toFoodDay(emptyDay(), LOCALE).total).toBe('Nothing logged yet today.');
    expect(toFoodDay(emptyDay(), LOCALE).entries).toEqual([]);
  });

  it('adds protein, carbs and fat on Pro and Max, protein first, the day’s and each item’s that has them', () => {
    const day = toFoodDay(proDay(), LOCALE);
    expect(day.macros).toBe(
      'Protein\u00a01.3\u00a0g · Carbs\u00a027.4\u00a0g · Fat\u00a00.4\u00a0g',
    );
    expect(day.entries[0].macros).toBe(
      'Protein\u00a01.3\u00a0g · Carbs\u00a027.4\u00a0g · Fat\u00a00.4\u00a0g',
    );
    // A typed item given none has none.
    expect(day.entries[1].macros).toBeNull();
  });

  it('draws the house’s week from its first day, seven days, today marked and the days to come empty', () => {
    const week = toFoodDay(freeDay(), LOCALE).week;
    expect(week.map((day) => day.date)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(week.map((day) => day.letter)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(week.map((day) => day.kcal)).toEqual(['1,840', null, null, '647', null, null, null]);
    expect(week.filter((day) => day.today).map((day) => day.date)).toEqual([FOOD_TODAY]);
    expect(week[0].label).toBe('Monday 30 November: 1,840 kcal');
    expect(week[1].label).toBe('Tuesday 1 December: nothing logged');
    expect(week[3].label).toBe('Thursday 3 December: 647 kcal (today)');
    expect(week.every((day) => day.protein === null)).toBe(true);
  });

  it('adds each logged day’s protein on Pro and Max', () => {
    const week = toFoodDay(proDay(), LOCALE).week;
    expect(week[0].protein).toBe('P 92\u00a0g');
    expect(week[0].label).toBe('Monday 30 November: 1,840 kcal, 92\u00a0g protein');
    expect(week[1].protein).toBeNull();
    // Whole grams in the narrow day; the spoken label keeps the tenth.
    expect(week[3].protein).toBe('P 1\u00a0g');
    expect(week[3].label).toBe('Thursday 3 December: 647 kcal, 1.3\u00a0g protein (today)');
  });

  it('starts the week on the house’s own first day, whatever it is', () => {
    const week = toFoodDay(freeDay({ weekStart: '2026-11-29' }), LOCALE).week;
    expect(week[0].date).toBe('2026-11-29');
    expect(week[0].letter).toBe('S');
    expect(week[6].date).toBe('2026-12-05');
  });

  it('offers today, then this week’s earlier days newest first, for the add sheet’s Day', () => {
    expect(toFoodDay(freeDay(), LOCALE).days).toEqual([
      { value: FOOD_TODAY, label: 'Today' },
      { value: '2026-12-02', label: 'Wed 2 Dec' },
      { value: '2026-12-01', label: 'Tue 1 Dec' },
      { value: FOOD_WEEK_START, label: 'Mon 30 Nov' },
    ]);
    // On the week's first day there is nothing earlier to choose.
    expect(
      toFoodDay(freeDay({ today: FOOD_WEEK_START, date: FOOD_WEEK_START }), LOCALE).days,
    ).toEqual([{ value: FOOD_WEEK_START, label: 'Today' }]);
  });

  it('marks a day the meal plan covers, its log counted in the total', () => {
    const day = toFoodDay(maxMealPlanDay(), LOCALE);
    expect(day.mealPlanDay).toBe(true);
    expect(day.total).toBe('1,450 kcal today');
    expect(toFoodDay(proDay(), LOCALE).mealPlanDay).toBe(false);
  });

  it('carries numbers off and its version as the read gives them', () => {
    expect(toFoodDay(freeDay(), LOCALE)).toMatchObject({
      numbersOff: false,
      numbersOffVersion: null,
    });
    expect(toFoodDay(freeDay({ numbersOff: true, numbersOffVersion: '7' }), LOCALE)).toMatchObject({
      numbersOff: true,
      numbersOffVersion: 7,
    });
  });
});

describe('what stands where the numbers are', () => {
  it('asks the check until this phone holds an answer', () => {
    expect(foodShows(false, false, false)).toBe('check');
    expect(foodShows(false, true, false)).toBe('numbers');
  });

  it('shows numbers off first, answer or not, and the check after Show numbers', () => {
    expect(foodShows(true, true, false)).toBe('off');
    expect(foodShows(true, false, false)).toBe('off');
    expect(foodShows(true, false, true)).toBe('check');
  });
});

describe('the add sheet’s words and numbers', () => {
  it('lists a food with its own line: per its basis, or per serving', () => {
    expect(toFoodPick(BANANA_FOOD, LOCALE)).toEqual({
      versionId: 'version-banana',
      name: 'Banana',
      unit: 'Gram',
      line: '89 kcal per 100 g',
    });
    expect(toFoodPick(PITA_FOOD, LOCALE).line).toBe('165 kcal per serving');
  });

  it('reads digits in any script, and the Arabic decimal sign', () => {
    expect(typedNumber('١٢٠')).toBe(120);
    expect(typedNumber('۱۲٫۵')).toBe(12.5);
    expect(typedNumber('１２')).toBe(12);
    expect(typedNumber('1,200')).toBe(1200);
    expect(typedNumber(' 89.5 ')).toBe(89.5);
    expect(typedNumber('')).toBeNull();
    expect(typedNumber('12a')).toBeNaN();
    expect(typedNumber('1,20')).toBeNaN();
  });

  it('says what is wrong in CX17a’s own words before anything is sent', () => {
    expect(nameProblems('  ')).toEqual(['Give the food a name of up to 200 characters.']);
    expect(nameProblems('x'.repeat(201))).toHaveLength(1);
    expect(nameProblems('Labneh')).toEqual([]);
    expect(caloriesProblems(null)).toEqual(['Give the calories, from 0 to 20,000.']);
    expect(caloriesProblems(20_001)).toHaveLength(1);
    expect(caloriesProblems(0)).toEqual([]);
    expect(amountProblems(0)).toEqual(['Give an amount above 0 and up to 100,000.']);
    expect(amountProblems(150)).toEqual([]);
    expect(macroProblems([null, null, null])).toEqual([]);
    expect(macroProblems([10, null, 3])).toEqual([
      'Give protein, carbs and fat together, or none of them.',
    ]);
    expect(macroProblems([10, 10_001, 3])).toEqual([
      'Protein, carbs and fat each run from 0 to 10,000 g.',
    ]);
    expect(macroProblems([10, 20, 3])).toEqual([]);
  });

  it('counts calendar days across a month and a year', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-12-01', -1)).toBe('2026-11-30');
  });
});
