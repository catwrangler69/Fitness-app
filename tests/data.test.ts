import { describe, expect, it } from 'vitest';
import { COMMON_FOODS, searchFoods } from '../src/data/foods';
import { parseOpenFoodFacts, parseUsda } from '../src/data/online';
import { initialState, parseSaved, reducer } from '../src/store/state';

describe('online food data', () => {
  it('scales a barcode product to its serving', () => {
    const food = parseOpenFoodFacts({
      product: {
        product_name: 'Test bar', brands: 'Acme,Other', serving_quantity: '50', serving_size: '1 bar (50 g)',
        nutriments: { 'energy-kcal_100g': 400, proteins_100g: 10, carbohydrates_100g: 60, fat_100g: 14 },
      },
    });
    expect(food).toEqual({ name: 'Test bar, Acme', serving: '1 bar (50 g)', kcal: 200, protein: 5, carbs: 30, fat: 7 });
  });
  it('rejects products with missing numbers instead of counting them as zero', () => {
    expect(parseOpenFoodFacts({ product: { product_name: 'x', nutriments: { 'energy-kcal_100g': 100 } } })).toBeNull();
    expect(parseOpenFoodFacts({ status: 0 })).toBeNull();
  });
  it('reads USDA results and skips incomplete ones', () => {
    const n = (nutrientNumber: string, value: number) => ({ nutrientNumber, value });
    const foods = parseUsda({
      foods: [
        { description: 'Bananas, raw', foodNutrients: [n('208', 89), n('203', 1.09), n('205', 22.84), n('204', 0.33)] },
        { description: 'No energy', foodNutrients: [n('203', 1)] },
      ],
    });
    expect(foods).toEqual([{ name: 'Bananas, raw', serving: '100 g', kcal: 89, protein: 1.1, carbs: 22.8, fat: 0.3 }]);
  });
});

describe('built-in foods', () => {
  it('have calories that agree roughly with their macros', () => {
    for (const f of COMMON_FOODS.filter((x) => x.name !== 'Beer' && x.kcal >= 50)) {
      const fromMacros = f.protein * 4 + f.carbs * 4 + f.fat * 9;
      expect(Math.abs(fromMacros - f.kcal) / f.kcal, f.name).toBeLessThan(0.3);
    }
    expect(searchFoods(COMMON_FOODS, 'greek yog')[0].name).toContain('Greek');
  });
});

describe('saved data', () => {
  it('survives a round trip and refuses unknown data', () => {
    const state = reducer(initialState, { type: 'addFood', date: '2026-12-29', food: COMMON_FOODS[0], servings: 2, id: 'a' });
    expect(parseSaved(JSON.stringify(state))).toEqual(state);
    expect(() => parseSaved('{"version":99}')).toThrow();
    expect(() => parseSaved('not json')).toThrow();
  });
  it('toggles favorites and removes food', () => {
    let s = reducer(initialState, { type: 'toggleFavorite', food: COMMON_FOODS[0] });
    expect(s.favorites).toHaveLength(1);
    s = reducer(s, { type: 'toggleFavorite', food: COMMON_FOODS[0] });
    expect(s.favorites).toHaveLength(0);
    s = reducer(s, { type: 'addFood', date: '2026-12-29', food: COMMON_FOODS[0], servings: 1, id: 'a' });
    expect(reducer(s, { type: 'removeFood', id: 'a' }).entries).toHaveLength(0);
  });
});
