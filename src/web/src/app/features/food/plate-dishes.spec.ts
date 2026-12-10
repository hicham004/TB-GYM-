import { describe, expect, it } from 'vitest';
import { dishCards, PLATE_DISHES } from './plate-dishes';

const NBSP = '\u00a0';
const plain = (text: string | null) => (text ?? '').replaceAll(NBSP, ' ');

/**
 * Fixed reference cases (CX17c item 5): Hoteit M et al., F1000Research 2021, 10:12. Each name is Table 1's spelling; the
 * serving, its grams, kcal, protein, carbs and fat are Table 4's as printed (the kcal shown whole). A change here is a
 * change of source, never a rounding.
 */
const TABLE_4 = [
  ['Moujadara', '1/2 cup (100 g)', '113 kcal · protein 5.4 g · carbs 21.8 g · fat 0.5 g'],
  ['Foul moudamas', '1/2 cup (100 g)', '116 kcal · protein 5.3 g · carbs 14.2 g · fat 4.2 g'],
  ['Shawarma dajaj', '4 Tbsp (54 g)', '106 kcal · protein 16.0 g · carbs 0.5 g · fat 4.4 g'],
  ['Kafta wa batata', '1 cup (200 g)', '188 kcal · protein 17.6 g · carbs 14 g · fat 6.8 g'],
  ['Riz a dajaj', '1/2 cup (100 g)', '167 kcal · protein 7.2 g · carbs 18.8 g · fat 7 g'],
  ['Sayadiah', '1/2 cup (100 g)', '171 kcal · protein 6.5 g · carbs 22.1 g · fat 6.3 g'],
  ['Yakhnet Fassoulia', '1/2 cup (100 g)', '140 kcal · protein 8.1 g · carbs 22.6 g · fat 1.9 g'],
  ['Yakhnet Bamia', '1/2 cup (100 g)', '122 kcal · protein 3.9 g · carbs 17 g · fat 4.3 g'],
  ['Fattoush', '1 cup (200 g)', '104 kcal · protein 3 g · carbs 14.4 g · fat 3.8 g'],
  ['Tabboula', '1 cup (200 g)', '106 kcal · protein 3.8 g · carbs 12.2 g · fat 4.6 g'],
] as const;

describe('the plate guide’s ten Lebanese dishes', () => {
  it('holds ten, in the plan’s order, each as Tables 1 and 4 give it', () => {
    const cards = dishCards(true, 'en-GB');
    expect(cards.map((card) => [card.name, plain(card.serving), plain(card.numbers)])).toEqual(
      TABLE_4.map(([name, serving, numbers]) => [name, `A serving: ${serving}`, numbers]),
    );
  });

  it('keeps Table 4’s printed figures: Shawarma dajaj’s 106.3 kcal and 16.0 g', () => {
    const shawarma = PLATE_DISHES.find((dish) => dish.name === 'Shawarma dajaj')!;
    expect(shawarma.kcal).toBe(106.3);
    expect(shawarma.protein).toBe('16.0');
    expect(shawarma.grams).toBe(54);
  });

  it('binds each figure to its unit with a no-break space', () => {
    const [moujadara] = dishCards(true, 'en-GB');
    expect(moujadara.serving).toBe(`A serving: 1/2 cup (100${NBSP}g)`);
    expect(moujadara.numbers).toBe(
      `113${NBSP}kcal · protein${NBSP}5.4${NBSP}g · carbs${NBSP}21.8${NBSP}g · fat${NBSP}0.5${NBSP}g`,
    );
  });

  it('shows no number while Food’s numbers are off, and keeps the servings', () => {
    const cards = dishCards(false, 'en-GB');
    expect(cards).toHaveLength(10);
    expect(cards.every((card) => card.numbers === null)).toBe(true);
    expect(plain(cards[2].serving)).toBe('A serving: 4 Tbsp (54 g)');
  });

  it('lists no ingredient: Table 1’s are cookbook recipes, not the dishes analysed', () => {
    const words = dishCards(true, 'en-GB')
      .map((card) => `${card.serving} ${card.numbers}`)
      .join(' ');
    expect(words).not.toMatch(/lentil|rice|lamb|chicken|parsley|bulgur|olive oil|ingredient/i);
    for (const dish of PLATE_DISHES) {
      expect(Object.keys(dish).sort()).toEqual(
        ['carbs', 'fat', 'grams', 'kcal', 'measure', 'name', 'protein'].sort(),
      );
    }
  });
});
