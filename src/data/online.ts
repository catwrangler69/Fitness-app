import type { Food } from '../engine/food';

/**
 * Online food data. USDA FoodData Central is public domain. Open Food Facts requires credit and
 * share-alike for combined databases, so its results are never merged into the built-in list.
 */
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
};
const round = (n: number) => Math.round(n * 10) / 10;

/** Returns null unless energy and all three macros are present, so gaps never show up as zeros. */
export function parseOpenFoodFacts(json: any): Food | null {
  const p = json?.product;
  if (!p) return null;
  const n = p.nutriments ?? {};
  const kcal = num(n['energy-kcal_100g']);
  const protein = num(n.proteins_100g);
  const carbs = num(n.carbohydrates_100g);
  const fat = num(n.fat_100g);
  if (kcal === null || protein === null || carbs === null || fat === null) return null;
  const grams = num(p.serving_quantity);
  const share = grams ? grams / 100 : 1;
  const brand = typeof p.brands === 'string' ? p.brands.split(',')[0].trim() : '';
  const name = [p.product_name || 'Unnamed product', brand].filter(Boolean).join(', ');
  return {
    name,
    serving: grams ? p.serving_size || `${grams} g` : '100 g',
    kcal: Math.round(kcal * share),
    protein: round(protein * share),
    carbs: round(carbs * share),
    fat: round(fat * share),
  };
}

export function parseUsda(json: any): Food[] {
  const foods: any[] = Array.isArray(json?.foods) ? json.foods : [];
  return foods.flatMap((food) => {
    const get = (...numbers: string[]) => {
      for (const want of numbers) {
        const hit = (food.foodNutrients ?? []).find((x: any) => String(x.nutrientNumber) === want);
        const v = num(hit?.value);
        if (v !== null) return v;
      }
      return null;
    };
    const kcal = get('208', '957', '958');
    const protein = get('203');
    const carbs = get('205');
    const fat = get('204');
    if (kcal === null || protein === null || carbs === null || fat === null || !food.description) return [];
    return [{ name: String(food.description), serving: '100 g', kcal: Math.round(kcal), protein: round(protein), carbs: round(carbs), fat: round(fat) }];
  });
}

async function getJson(url: string, headers?: Record<string, string>): Promise<{ status: number; json: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    return { status: res.status, json: res.ok ? await res.json() : null };
  } finally {
    clearTimeout(timer);
  }
}

export async function searchUsda(query: string): Promise<Food[]> {
  // DEMO_KEY is heavily rate limited. A free key from api.data.gov raises the limit.
  const key = process.env.EXPO_PUBLIC_USDA_API_KEY || 'DEMO_KEY';
  const params = new URLSearchParams({ api_key: key, query, pageSize: '10', dataType: 'Foundation,SR Legacy' });
  const { status, json } = await getJson(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`);
  if (status === 429) throw new Error('USDA search limit reached. Try again later, or add your own free key (see README).');
  if (!json) throw new Error('USDA search is not available right now.');
  return parseUsda(json);
}

export async function lookupBarcode(code: string): Promise<Food | null> {
  const clean = code.replace(/\D/g, '');
  if (clean.length < 8 || clean.length > 14) return null;
  const { status, json } = await getJson(
    `https://world.openfoodfacts.org/api/v2/product/${clean}.json?fields=product_name,brands,nutriments,serving_size,serving_quantity`,
    { 'User-Agent': 'FitnessCoachApp/0.1 (https://github.com/catwrangler69/Fitness-app)' },
  );
  if (status === 404) return null;
  if (!json) throw new Error('Barcode lookup is not available right now.');
  return parseOpenFoodFacts(json);
}
