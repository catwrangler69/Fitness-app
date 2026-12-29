import type { MealIdea } from '../engine/food';

/**
 * Meal ideas with approximate values. `diet` is the strictest diet the meal suits.
 * Allergens are tagged for the usual recipe, not the most careful one: bread often has dairy and soy,
 * oats and seasoning mixes often have gluten, seeds are often packed with nuts. When unsure, tag it.
 */
export const MEAL_IDEAS: MealIdea[] = [
  { name: 'Chicken rice bowl with vegetables and olive oil', serving: '1 bowl', kcal: 635, protein: 45, carbs: 80, fat: 15, allergens: [], diet: 'any' },
  { name: 'Salmon, potatoes and greens with olive oil', serving: '1 plate', kcal: 580, protein: 40, carbs: 55, fat: 22, allergens: ['fish'], diet: 'any' },
  { name: 'Turkey and bean chili', serving: '1 large bowl', kcal: 520, protein: 42, carbs: 55, fat: 14, allergens: ['gluten', 'soy'], diet: 'any' },
  { name: 'Greek yogurt, oats and berries', serving: '1 bowl', kcal: 315, protein: 25, carbs: 40, fat: 6, allergens: ['dairy', 'gluten'], diet: 'vegetarian' },
  { name: 'Eggs, toast and fruit', serving: '1 plate', kcal: 430, protein: 22, carbs: 45, fat: 18, allergens: ['eggs', 'gluten', 'dairy', 'soy'], diet: 'vegetarian' },
  { name: 'Cottage cheese and pineapple', serving: '1 bowl', kcal: 220, protein: 25, carbs: 22, fat: 4, allergens: ['dairy'], diet: 'vegetarian' },
  { name: 'Tofu stir-fry with rice', serving: '1 plate', kcal: 600, protein: 30, carbs: 82, fat: 17, allergens: ['soy', 'gluten', 'peanuts'], diet: 'vegan' },
  { name: 'Lentil and vegetable soup with potatoes', serving: '1 large bowl', kcal: 450, protein: 23, carbs: 78, fat: 6, allergens: ['gluten', 'soy'], diet: 'vegan' },
  { name: 'Black bean and rice bowl with salsa and avocado', serving: '1 bowl', kcal: 560, protein: 21, carbs: 95, fat: 12, allergens: [], diet: 'vegan' },
  { name: 'Banana and a handful of pumpkin seeds', serving: '1 snack', kcal: 265, protein: 10, carbs: 30, fat: 14, allergens: ['peanuts', 'treeNuts'], diet: 'vegan' },
];
