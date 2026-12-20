import type { Food, Macros } from './db';

const OFF = 'https://world.openfoodfacts.org';
const FIELDS = 'code,product_name,product_name_nl,product_name_en,brands,nutriments,serving_quantity';

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_nl?: string;
  product_name_en?: string;
  brands?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | string | undefined>;
}

const num = (v: unknown) => {
  const n = typeof v === 'string' ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : 0;
};

function toFood(p: OffProduct): Omit<Food, 'id' | 'updatedAt' | 'deleted'> | null {
  const n = p.nutriments ?? {};
  let kcal = num(n['energy-kcal_100g']);
  if (!kcal && n['energy_100g']) kcal = num(n['energy_100g']) / 4.184;
  const name = p.product_name_en || p.product_name || p.product_name_nl;
  if (!name || !kcal) return null;
  return {
    name: name.trim(),
    brand: p.brands?.split(',')[0]?.trim(),
    barcode: p.code,
    per100: {
      kcal: Math.round(kcal),
      protein: num(n['proteins_100g']),
      carbs: num(n['carbohydrates_100g']),
      fat: num(n['fat_100g']),
    },
    portion: num(p.serving_quantity) || undefined,
    source: 'off',
  };
}

export async function lookupBarcode(code: string) {
  const r = await fetch(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Food database error ${r.status}`);
  const j = await r.json();
  return j.status === 1 ? toFood(j.product) : null;
}

/** Search runs on submit only: Open Food Facts allows ~10 searches a minute. */
export async function searchFoods(q: string) {
  const url = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&fields=${FIELDS}&countries_tags_en=netherlands`;
  const r = await fetch(url);
  if (r.status === 429) throw new Error('Too many searches. Wait a minute and try again.');
  if (!r.ok) throw new Error(`Food database error ${r.status}`);
  const j = await r.json();
  return ((j.products ?? []) as OffProduct[]).map(toFood).filter((f): f is NonNullable<typeof f> => !!f);
}

export const scale = (per100: Macros, grams: number): Macros => ({
  kcal: Math.round((per100.kcal * grams) / 100),
  protein: Math.round(per100.protein * grams) / 100,
  carbs: Math.round(per100.carbs * grams) / 100,
  fat: Math.round(per100.fat * grams) / 100,
});

type G = [string, number, number, number, number, number?];
/** Approximate generic values per 100 g, for offline use. Branded items come from Open Food Facts. */
const GENERIC: G[] = [
  ['Chicken breast, raw', 110, 23, 0, 1.5, 150],
  ['Chicken breast, cooked', 165, 31, 0, 3.6, 120],
  ['Chicken thigh, raw, skinless', 120, 20, 0, 4.5, 120],
  ['Beef mince 5% fat, raw', 125, 21, 0, 5, 125],
  ['Beef mince 15% fat, raw', 215, 18, 0, 15, 125],
  ['Steak (sirloin), raw', 160, 22, 0, 8, 200],
  ['Salmon, raw', 200, 20, 0, 13, 125],
  ['Tuna in water, drained', 115, 26, 0, 1, 112],
  ['Cod, raw', 80, 18, 0, 0.7, 125],
  ['Egg, whole', 143, 12.6, 0.7, 9.5, 55],
  ['Egg white', 52, 11, 0.7, 0.2, 33],
  ['Greek yoghurt 0%', 57, 10, 4, 0.2, 150],
  ['Greek yoghurt 10%', 120, 4, 4, 10, 150],
  ['Skyr, plain', 63, 11, 4, 0.2, 150],
  ['Kwark, magere (low-fat quark)', 55, 9, 4, 0.1, 250],
  ['Milk, semi-skimmed', 46, 3.5, 4.8, 1.5, 250],
  ['Milk, whole', 63, 3.3, 4.7, 3.5, 250],
  ['Cottage cheese', 98, 11, 3.4, 4.3, 150],
  ['Gouda cheese 48+', 356, 25, 0, 28, 20],
  ['Whey protein powder', 380, 78, 7, 5, 30],
  ['Oats, rolled', 372, 13, 60, 7, 60],
  ['White rice, dry', 356, 7, 79, 0.6, 75],
  ['White rice, cooked', 130, 2.7, 28, 0.3, 200],
  ['Brown rice, dry', 357, 7.5, 74, 2.7, 75],
  ['Pasta, dry', 355, 12.5, 71, 1.5, 85],
  ['Pasta, cooked', 150, 5.5, 30, 0.9, 200],
  ['Potatoes, raw', 77, 2, 17, 0.1, 250],
  ['Sweet potato, raw', 86, 1.6, 20, 0.1, 200],
  ['Bread, whole wheat', 240, 10, 41, 3.5, 35],
  ['Bread, white', 260, 8.5, 49, 3, 35],
  ['Wrap / tortilla', 300, 8.5, 50, 7, 60],
  ['Banana', 89, 1.1, 23, 0.3, 120],
  ['Apple', 52, 0.3, 14, 0.2, 180],
  ['Blueberries', 57, 0.7, 14, 0.3, 100],
  ['Orange', 47, 0.9, 12, 0.1, 150],
  ['Broccoli', 34, 2.8, 7, 0.4, 150],
  ['Spinach', 23, 2.9, 3.6, 0.4, 100],
  ['Mixed vegetables', 40, 2, 7, 0.3, 200],
  ['Avocado', 160, 2, 9, 15, 70],
  ['Olive oil', 884, 0, 0, 100, 10],
  ['Butter', 717, 0.9, 0.1, 81, 10],
  ['Peanut butter', 600, 25, 15, 50, 15],
  ['Almonds', 580, 21, 22, 50, 30],
  ['Walnuts', 650, 15, 14, 65, 30],
  ['Honey', 304, 0.3, 82, 0, 15],
  ['Dark chocolate 70%', 580, 8, 36, 43, 20],
  ['Kidney beans, canned, drained', 110, 7, 15, 0.5, 125],
  ['Chickpeas, canned, drained', 140, 7, 18, 2.5, 125],
  ['Lentils, cooked', 116, 9, 20, 0.4, 150],
  ['Tofu, firm', 145, 15, 3, 8.5, 100],
  ['Hummus', 260, 7, 12, 20, 30],
  ['Creatine monohydrate', 0, 0, 0, 0, 5],
];

export const GENERIC_FOODS: Omit<Food, 'id' | 'updatedAt' | 'deleted'>[] = GENERIC.map(([name, kcal, protein, carbs, fat, portion]) => ({
  name,
  per100: { kcal, protein, carbs, fat },
  portion,
  source: 'generic',
}));
