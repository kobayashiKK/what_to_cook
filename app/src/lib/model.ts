// 画面をまたぐ計算：設定の読み出し、いつもの朝食、枠の中身。

import { addDays } from './dates';
import { parseScale } from './qty';
import { DEFAULT_SECTIONS, isTrue, type Data, type Meal, type Slot } from './types';

export function getSetting(data: Data, key: string): string | undefined {
  return data.settings.find((s) => s.key === key)?.value;
}

export function sections(data: Data): string[] {
  const v = getSetting(data, 'sections');
  if (v == null) return DEFAULT_SECTIONS;
  return v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface BreakfastItem {
  dish_id: string;
  scale: number;
}

/** 'dsh_a:1,dsh_b:2' → [{dish_id, scale}] */
export function parseBreakfastDefault(v: string | undefined): BreakfastItem[] {
  if (!v) return [];
  return v
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const [dish_id, scale] = p.split(':');
      return { dish_id, scale: parseScale(scale) };
    });
}

export function formatBreakfastDefault(items: BreakfastItem[]): string {
  return items.map((i) => `${i.dish_id}:${i.scale}`).join(',');
}

export function breakfastDefault(data: Data): BreakfastItem[] {
  return parseBreakfastDefault(getSetting(data, 'breakfast_default'));
}

export const customKey = (date: string) => `breakfast_custom:${date}`;
export const nextSatKey = (week: string) => `next_sat:${week}`;

export function isBreakfastCustom(data: Data, date: string): boolean {
  return isTrue(getSetting(data, customKey(date)));
}

export function includesNextSat(data: Data, week: string): boolean {
  return isTrue(getSetting(data, nextSatKey(week)));
}

/** 枠に表示する料理。meal があれば実際の行、無ければいつもの朝食 */
export interface SlotEntry {
  dish_id: string;
  scale: number;
  meal?: Meal;
  isDefault: boolean;
}

export function slotEntries(data: Data, date: string, slot: Slot): SlotEntry[] {
  if (slot === 'breakfast' && !isBreakfastCustom(data, date)) {
    return breakfastDefault(data).map((b) => ({ dish_id: b.dish_id, scale: b.scale, isDefault: true }));
  }
  return data.meals
    .filter((m) => m.date === date && m.slot === slot)
    .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
    .map((m) => ({ dish_id: m.dish_id, scale: parseScale(m.scale), meal: m, isDefault: false }));
}

/** 料理ごとの最後に使った日（today 以前で最も新しい日。無ければ未来の最も近い日） */
export function lastUsed(data: Data, today: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of data.meals) {
    if (m.date > today) continue;
    const cur = out.get(m.dish_id);
    if (!cur || m.date > cur) out.set(m.dish_id, m.date);
  }
  return out;
}

/** 献立や材料で使われているか（使われていれば削除せず archived にする） */
export function dishInUse(data: Data, dishId: string): boolean {
  return data.meals.some((m) => m.dish_id === dishId) || breakfastDefault(data).some((b) => b.dish_id === dishId);
}

export function ingredientInUse(data: Data, ingId: string): boolean {
  return data.dish_items.some((i) => i.ingredient_id === ingId) || data.extras.some((e) => e.ingredient_id === ingId);
}

/** 読込範囲：今週の 2 週前〜4 週後 */
export function rangeAround(week: string): { from: string; to: string } {
  return { from: addDays(week, -14), to: addDays(week, 7 * 5 - 1) };
}
