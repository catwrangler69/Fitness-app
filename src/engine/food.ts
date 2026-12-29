import type { Allergen, Diet, Macros } from './types';

export interface Food extends Macros {
  name: string;
  /** What one serving is. */
  serving: string;
}

export interface FoodEntry extends Food {
  id: string;
  date: string;
  servings: number;
}

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

export function total(entries: (Macros & { servings: number })[]): Macros {
  const sum = entries.reduce(
    (a, e) => ({
      kcal: a.kcal + e.kcal * e.servings,
      protein: a.protein + e.protein * e.servings,
      carbs: a.carbs + e.carbs * e.servings,
      fat: a.fat + e.fat * e.servings,
    }),
    ZERO,
  );
  return { kcal: Math.round(sum.kcal), protein: Math.round(sum.protein), carbs: Math.round(sum.carbs), fat: Math.round(sum.fat) };
}

export function remaining(target: Macros, eaten: Macros): Macros {
  return {
    kcal: target.kcal - eaten.kcal,
    protein: target.protein - eaten.protein,
    carbs: target.carbs - eaten.carbs,
    fat: target.fat - eaten.fat,
  };
}

export interface MealIdea extends Food {
  allergens: Allergen[];
  diet: Diet;
}

export function allowedIdea(idea: MealIdea, diet: Diet, allergies: Allergen[]): boolean {
  if (idea.allergens.some((a) => allergies.includes(a))) return false;
  if (diet === 'vegan') return idea.diet === 'vegan';
  if (diet === 'vegetarian') return idea.diet !== 'any';
  return true;
}

/** Up to three meals that fit what is left, favouring protein. */
export function suggestMeals(ideas: MealIdea[], left: Macros, diet: Diet, allergies: Allergen[]): MealIdea[] {
  const protein = Math.max(0, left.protein);
  return ideas
    .filter((i) => allowedIdea(i, diet, allergies) && i.kcal <= left.kcal + 50)
    .sort((a, b) => Math.min(b.protein, protein) / b.kcal - Math.min(a.protein, protein) / a.kcal || b.kcal - a.kcal)
    .slice(0, 3);
}
