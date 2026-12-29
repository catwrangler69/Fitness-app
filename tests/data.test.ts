import { describe, expect, it } from 'vitest';
import { COMMON_FOODS, searchFoods } from '../src/data/foods';
import { MEAL_IDEAS } from '../src/data/meals';
import { fullBarcode, parseOpenFoodFacts, parseUsda } from '../src/data/online';
import { allowedIdea } from '../src/engine/food';
import type { Allergen, Diet } from '../src/engine/types';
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
  it('treats blank and impossible numbers as missing', () => {
    const product = (kcal: unknown, fat: unknown) => ({
      product: { product_name: 'x', nutriments: { 'energy-kcal_100g': kcal, proteins_100g: 1, carbohydrates_100g: 1, fat_100g: fat } },
    });
    expect(parseOpenFoodFacts(product(17, '1'))?.serving).toBe('100 g (or ml)');
    expect(parseOpenFoodFacts(product(17, ''))).toBeNull();
    expect(parseOpenFoodFacts(product(1700, 1))).toBeNull();
    expect(parseOpenFoodFacts(product(17, 200))).toBeNull();
  });
  it('expands short US barcodes and leaves the rest alone', () => {
    expect(fullBarcode('04252614')).toBe('042100005264');
    expect(fullBarcode('01234531')).toBe('012300000451');
    expect(fullBarcode('01234543')).toBe('012340000053');
    expect(fullBarcode('01234565')).toBe('012345000065');
    expect(fullBarcode('96385074')).toBe('96385074');
    expect(fullBarcode('3017620422003')).toBe('3017620422003');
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
  it('finds plurals and ignores commas', () => {
    expect(searchFoods(COMMON_FOODS, 'eggs').map((f) => f.name)).toEqual(['Egg']);
    expect(searchFoods(COMMON_FOODS, 'potatoes')[0].name).toBe('Potato, baked');
    expect(searchFoods(COMMON_FOODS, 'chicken, breast')[0].name).toBe('Chicken breast, cooked');
    expect(searchFoods(COMMON_FOODS, 'zzz')).toEqual([]);
  });
});

describe('meal ideas', () => {
  // Words in a name that must carry a tag, or rule out a diet.
  const needs: [RegExp, Allergen][] = [
    [/yogurt|cheese|milk|butter|toast/i, 'dairy'], [/egg/i, 'eggs'], [/toast|bread|oats|pasta|tortilla|stir-fry|chili|soup/i, 'gluten'],
    [/tofu|soy|toast|stir-fry|soup/i, 'soy'], [/salmon|tuna/i, 'fish'], [/shrimp/i, 'shellfish'], [/seeds|peanut/i, 'peanuts'], [/seeds|almond|walnut/i, 'treeNuts'],
  ];
  it('have plausible calories and careful allergen and diet tags', () => {
    for (const m of MEAL_IDEAS) {
      expect(Math.abs(m.protein * 4 + m.carbs * 4 + m.fat * 9 - m.kcal) / m.kcal, m.name).toBeLessThan(0.1);
      for (const [word, tag] of needs) if (word.test(m.name)) expect(m.allergens, m.name).toContain(tag);
      if (/chicken|turkey|salmon/i.test(m.name)) expect(m.diet, m.name).toBe('any');
      if (/yogurt|cheese|egg/i.test(m.name)) expect(m.diet, m.name).not.toBe('vegan');
    }
  });
  it('leave a safe choice for every diet and every mix of allergies', () => {
    const all: Allergen[] = ['dairy', 'eggs', 'peanuts', 'treeNuts', 'gluten', 'soy', 'fish', 'shellfish'];
    for (const diet of ['any', 'vegetarian', 'vegan'] as Diet[]) {
      for (let mask = 0; mask < 256; mask++) {
        const allergies = all.filter((_, i) => mask & (1 << i));
        const ideas = MEAL_IDEAS.filter((m) => allowedIdea(m, diet, allergies));
        expect(ideas.length, `${diet} ${allergies}`).toBeGreaterThan(0);
        expect(ideas.some((m) => m.allergens.some((a) => allergies.includes(a)))).toBe(false);
      }
    }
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
  it('remembers pain for every day it lasted and never swaps chest pain for a milder area', () => {
    let s = reducer(initialState, { type: 'reportPain', date: '2026-12-29', area: 'chest' });
    s = reducer(s, { type: 'reportPain', date: '2026-12-30', area: 'lower' });
    expect(s.pain?.area).toBe('chest');
    s = reducer(s, { type: 'clearPain', date: '2027-01-12' });
    expect(s.pain).toBeNull();
    expect(s.checkIns['2027-01-06'].hurt).toBe(true);
  });
});
