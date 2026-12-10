import { formatNumber } from '@angular/common';

/**
 * Ten Lebanese dishes for the plate guide (the trainee fix plan's CX17c item 5): ten of the thirty that Hoteit M et al.,
 * "Development of a Lebanese food exchange system based on frequently consumed Eastern Mediterranean traditional dishes
 * and Arabic sweets", F1000Research 2021, 10:12 (CC BY 4.0), had made in a Beirut kitchen and analysed in a laboratory.
 * Each name is Table 1's spelling; each serving, its grams and its numbers are Table 4's as printed. No dish is composed or
 * portioned here, and no ingredient is listed: Table 1's ingredients are cookbook recipes, not the dishes analysed. These
 * are the guide's own text, never one of TB Gym's foods (ADR 0008 seeds none), so nothing here is added to the log.
 */

/** Table 4's household measure for one serving. */
export type DishMeasure = 'halfCup' | 'cup' | 'fourTablespoons';

export interface PlateDish {
  /** Table 1's spelling (Table 4 writes "Sayadia"). */
  readonly name: string;
  readonly measure: DishMeasure;
  /** The serving's weight in grams, Table 4's. */
  readonly grams: number;
  /** Table 4's kcal for one serving as printed; shown whole. */
  readonly kcal: number;
  /** Table 4's grams for one serving as printed: "16.0" stays "16.0", "14" stays "14". */
  readonly protein: string;
  readonly carbs: string;
  readonly fat: string;
}

/** The ten, in the plan's order (CX17c item 5). */
export const PLATE_DISHES: readonly PlateDish[] = [
  {
    name: 'Moujadara',
    measure: 'halfCup',
    grams: 100,
    kcal: 113,
    protein: '5.4',
    carbs: '21.8',
    fat: '0.5',
  },
  {
    name: 'Foul moudamas',
    measure: 'halfCup',
    grams: 100,
    kcal: 116,
    protein: '5.3',
    carbs: '14.2',
    fat: '4.2',
  },
  {
    name: 'Shawarma dajaj',
    measure: 'fourTablespoons',
    grams: 54,
    kcal: 106.3,
    protein: '16.0',
    carbs: '0.5',
    fat: '4.4',
  },
  {
    name: 'Kafta wa batata',
    measure: 'cup',
    grams: 200,
    kcal: 188,
    protein: '17.6',
    carbs: '14',
    fat: '6.8',
  },
  {
    name: 'Riz a dajaj',
    measure: 'halfCup',
    grams: 100,
    kcal: 167,
    protein: '7.2',
    carbs: '18.8',
    fat: '7',
  },
  {
    name: 'Sayadiah',
    measure: 'halfCup',
    grams: 100,
    kcal: 171,
    protein: '6.5',
    carbs: '22.1',
    fat: '6.3',
  },
  {
    name: 'Yakhnet Fassoulia',
    measure: 'halfCup',
    grams: 100,
    kcal: 140,
    protein: '8.1',
    carbs: '22.6',
    fat: '1.9',
  },
  {
    name: 'Yakhnet Bamia',
    measure: 'halfCup',
    grams: 100,
    kcal: 122,
    protein: '3.9',
    carbs: '17',
    fat: '4.3',
  },
  {
    name: 'Fattoush',
    measure: 'cup',
    grams: 200,
    kcal: 104,
    protein: '3',
    carbs: '14.4',
    fat: '3.8',
  },
  {
    name: 'Tabboula',
    measure: 'cup',
    grams: 200,
    kcal: 106,
    protein: '3.8',
    carbs: '12.2',
    fat: '4.6',
  },
];

/** A dish as its card shows it. */
export interface DishCard {
  readonly name: string;
  /** "A serving: 1/2 cup (100 g)". */
  readonly serving: string;
  /** "113 kcal · protein 5.4 g · carbs 21.8 g · fat 0.5 g" while numbers show; null while they are off. */
  readonly numbers: string | null;
}

function measureWords(measure: DishMeasure): string {
  switch (measure) {
    case 'halfCup':
      return $localize`:A Lebanese dish's serving, Table 4's household measure:1/2 cup`;
    case 'cup':
      return $localize`:A Lebanese dish's serving, Table 4's household measure:1 cup`;
    case 'fourTablespoons':
      return $localize`:A Lebanese dish's serving, Table 4's household measure:4 Tbsp`;
  }
}

/** The ten cards; numbers only while Food's numbers show (NUT-017: none while they are off or the check stands). */
export function dishCards(numbersShown: boolean, locale: string): DishCard[] {
  return PLATE_DISHES.map((dish) => ({
    name: dish.name,
    serving: $localize`:A Lebanese dish's serving and its weight:A serving: ${measureWords(dish.measure)}:measure: (${formatNumber(dish.grams, locale, '1.0-0')}:grams:\u00a0g)`,
    numbers: numbersShown
      ? $localize`:A Lebanese dish's numbers for one serving, Table 4's:${formatNumber(Math.round(dish.kcal), locale, '1.0-0')}:kcal:\u00a0kcal · protein\u00a0${dish.protein}:protein:\u00a0g · carbs\u00a0${dish.carbs}:carbs:\u00a0g · fat\u00a0${dish.fat}:fat:\u00a0g`
      : null,
  }));
}
