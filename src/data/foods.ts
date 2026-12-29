import type { Food } from '../engine/food';

const f = (name: string, serving: string, kcal: number, protein: number, carbs: number, fat: number): Food => ({
  name, serving, kcal, protein, carbs, fat,
});

/**
 * Starter list of common foods, so logging works with no connection.
 * Values are rounded, typical figures. Online search (USDA) and barcodes give exact products.
 */
export const COMMON_FOODS: Food[] = [
  f('Banana', '1 medium', 105, 1, 27, 0),
  f('Apple', '1 medium', 95, 0, 25, 0),
  f('Orange', '1 medium', 62, 1, 15, 0),
  f('Blueberries', '1 cup', 84, 1, 21, 0),
  f('Strawberries', '1 cup', 49, 1, 12, 0),
  f('Grapes', '1 cup', 104, 1, 27, 0),
  f('Greek yogurt, plain nonfat', '1 cup', 130, 23, 9, 0),
  f('Yogurt, plain whole milk', '1 cup', 150, 8, 11, 8),
  f('Milk, 2%', '1 cup', 122, 8, 12, 5),
  f('Milk, whole', '1 cup', 149, 8, 12, 8),
  f('Soy milk, unsweetened', '1 cup', 80, 7, 4, 4),
  f('Cheddar cheese', '1 oz', 115, 7, 1, 9),
  f('Cottage cheese, 2%', '1 cup', 183, 24, 11, 5),
  f('Egg', '1 large', 72, 6, 0, 5),
  f('Butter', '1 tbsp', 102, 0, 0, 12),
  f('Olive oil', '1 tbsp', 119, 0, 0, 14),
  f('Peanut butter', '2 tbsp', 190, 7, 7, 16),
  f('Almonds', '1 oz', 164, 6, 6, 14),
  f('Walnuts', '1 oz', 185, 4, 4, 18),
  f('Chicken breast, cooked', '4 oz', 187, 35, 0, 4),
  f('Chicken thigh, cooked', '4 oz', 236, 28, 0, 13),
  f('Ground beef 90% lean, cooked', '4 oz', 246, 29, 0, 13),
  f('Ground turkey, cooked', '4 oz', 230, 31, 0, 12),
  f('Salmon, cooked', '4 oz', 233, 25, 0, 14),
  f('Tuna, canned in water', '1 can (5 oz)', 120, 26, 0, 1),
  f('Shrimp, cooked', '4 oz', 112, 27, 0, 0),
  f('Pork chop, cooked', '4 oz', 235, 30, 0, 12),
  f('Deli turkey', '2 oz', 60, 10, 2, 1),
  f('Tofu, firm', '1/2 cup', 181, 22, 4, 11),
  f('Black beans, cooked', '1 cup', 227, 15, 41, 1),
  f('Lentils, cooked', '1 cup', 230, 18, 40, 1),
  f('Chickpeas, cooked', '1 cup', 269, 15, 45, 4),
  f('Hummus', '2 tbsp', 70, 2, 4, 5),
  f('Brown rice, cooked', '1 cup', 218, 5, 46, 2),
  f('White rice, cooked', '1 cup', 205, 4, 45, 0),
  f('Pasta, cooked', '1 cup', 220, 8, 43, 1),
  f('Quinoa, cooked', '1 cup', 222, 8, 39, 4),
  f('Oats, dry', '1/2 cup', 150, 5, 27, 3),
  f('Whole wheat bread', '1 slice', 81, 4, 14, 1),
  f('White bread', '1 slice', 75, 2, 14, 1),
  f('Flour tortilla, large', '1 tortilla', 290, 8, 48, 7),
  f('Bagel', '1 medium', 270, 10, 53, 2),
  f('Cereal, corn flakes', '1 cup', 100, 2, 24, 0),
  f('Potato, baked', '1 medium', 161, 4, 37, 0),
  f('Sweet potato, baked', '1 medium', 103, 2, 24, 0),
  f('Broccoli, cooked', '1 cup', 55, 4, 11, 1),
  f('Spinach, raw', '2 cups', 14, 2, 2, 0),
  f('Carrots, raw', '1 cup', 52, 1, 12, 0),
  f('Mixed salad greens', '2 cups', 18, 2, 3, 0),
  f('Tomato', '1 medium', 22, 1, 5, 0),
  f('Avocado', '1/2 fruit', 160, 2, 9, 15),
  f('Honey', '1 tbsp', 64, 0, 17, 0),
  f('Jam', '1 tbsp', 56, 0, 14, 0),
  f('Orange juice', '1 cup', 112, 2, 26, 0),
  f('Sports drink', '12 fl oz', 80, 0, 21, 0),
  f('Energy gel', '1 packet', 100, 0, 25, 0),
  f('Granola bar', '1 bar (1.5 oz)', 190, 4, 29, 7),
  f('Whey protein powder', '1 scoop', 120, 24, 3, 2),
  f('Coffee, black', '1 cup', 2, 0, 0, 0),
  f('Cola', '12 fl oz', 140, 0, 39, 0),
  f('Beer', '12 fl oz', 153, 2, 13, 0),
  f('Cheese pizza', '1 slice', 285, 12, 36, 10),
  f('French fries', '1 medium order', 365, 4, 48, 17),
];

export function searchFoods(foods: Food[], query: string, limit = 8): Food[] {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
  const find = (list: string[]) => foods.filter((x) => list.every((w) => x.name.toLowerCase().includes(w)));
  const exact = find(words);
  // "eggs" and "potatoes" should still find "Egg" and "Potato".
  return (exact.length ? exact : find(words.map((w) => (w.length > 3 ? w.replace(/(oes|s)$/, (end) => (end === 'oes' ? 'o' : '')) : w)))).slice(0, limit);
}
