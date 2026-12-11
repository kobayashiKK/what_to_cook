// 画面から呼ぶ編集操作。どれも store の「未保存の変更」に積むだけで、保存は別。

import { newId } from './ids';
import { customKey, formatBreakfastDefault, isBreakfastCustom, nextSatKey, slotEntries, type BreakfastItem } from './model';
import { checkKey, type Line } from './shopping';
import { batch, getState, remove, setSetting, upsert } from './store';
import type { Dish, DishItem, Extra, Ingredient, Meal, Slot } from './types';

const data = () => getState().data;

/**
 * いつもの朝食のままの日を「手で変えた日」にする（設計書 §5.2）。
 * いつもの朝食を meals の行として書き出し、その行を返す。
 */
function materializeBreakfast(date: string): Meal[] {
  if (isBreakfastCustom(data(), date)) return slotEntries(data(), date, 'breakfast').map((e) => e.meal!);
  const rows = slotEntries(data(), date, 'breakfast').map(
    (e, i): Meal => ({ id: newId('mel'), date, slot: 'breakfast', dish_id: e.dish_id, scale: e.scale === 1 ? '' : String(e.scale), sort: String(i + 1) }),
  );
  for (const r of rows) upsert('meals', r);
  setSetting(customKey(date), 'TRUE');
  return rows;
}

/** 枠の i 番目の献立の行（いつもの朝食なら書き出してから） */
function mealAt(date: string, slot: Slot, index: number): Meal | undefined {
  if (slot === 'breakfast') return materializeBreakfast(date)[index];
  return slotEntries(data(), date, slot)[index]?.meal;
}

export function addMeal(date: string, slot: Slot, dishId: string, scale: number) {
  batch(() => {
    if (slot === 'breakfast') materializeBreakfast(date);
    const cur = slotEntries(data(), date, slot);
    const maxSort = cur.reduce((m, e) => Math.max(m, Number(e.meal?.sort || 0)), 0);
    upsert('meals', { id: newId('mel'), date, slot, dish_id: dishId, scale: scale === 1 ? '' : String(scale), sort: String(maxSort + 1) });
  });
}

export function removeMeal(date: string, slot: Slot, index: number) {
  batch(() => {
    const m = mealAt(date, slot, index);
    if (m) remove('meals', m.id);
  });
}

export function setMealScale(date: string, slot: Slot, index: number, scale: number) {
  batch(() => {
    const m = mealAt(date, slot, index);
    if (m) upsert('meals', { ...m, scale: scale === 1 ? '' : String(scale) });
  });
}

/** いつもの朝食に戻す */
export function restoreBreakfast(date: string) {
  batch(() => {
    for (const e of slotEntries(data(), date, 'breakfast')) if (e.meal) remove('meals', e.meal.id);
    setSetting(customKey(date), null);
  });
}

export function setBreakfastDefault(items: BreakfastItem[]) {
  setSetting('breakfast_default', formatBreakfastDefault(items));
}

export function setNextSat(week: string, on: boolean) {
  setSetting(nextSatKey(week), on ? 'TRUE' : null);
}

export function setSections(list: string[]) {
  setSetting('sections', list.join(','));
}

// ───────── 買い物リスト ─────────

export function toggleLine(week: string, line: Line) {
  const checked = line.checked ? 'FALSE' : 'TRUE';
  if (line.kind === 'extra' && line.extra) {
    upsert('extras', { ...line.extra, checked });
  } else {
    upsert('checks', { key: checkKey(week, line.ingredient_id, line.unit), week, ingredient_id: line.ingredient_id, unit: line.unit, checked });
  }
}

export function addExtra(week: string, x: Omit<Extra, 'id' | 'week' | 'checked'>) {
  upsert('extras', { ...x, id: newId('ext'), week, checked: 'FALSE' });
}

export function updateExtra(x: Extra) {
  upsert('extras', x);
}

export function removeExtra(id: string) {
  remove('extras', id);
}

// ───────── 料理・食材 ─────────

export interface ItemDraft {
  id?: string;
  ingredient_id: string;
  qty: string;
  unit: string;
}

/** 料理と材料をまとめて保存（未保存の変更に積む）。新しい料理なら id を作って返す */
export function saveDish(dish: Omit<Dish, 'id'> & { id?: string }, items: ItemDraft[]): string {
  const id = dish.id ?? newId('dsh');
  batch(() => {
    upsert('dishes', { ...dish, id } as Dish);
    const keep = new Set<string>();
    items.forEach((it, i) => {
      const itemId = it.id ?? newId('itm');
      keep.add(itemId);
      const row: DishItem = { id: itemId, dish_id: id, ingredient_id: it.ingredient_id, qty: it.qty.trim(), unit: it.unit.trim(), sort: String(i + 1) };
      const old = data().dish_items.find((x) => x.id === itemId);
      if (!old || old.ingredient_id !== row.ingredient_id || old.qty !== row.qty || old.unit !== row.unit || old.sort !== row.sort) upsert('dish_items', row);
    });
    for (const old of data().dish_items.filter((x) => x.dish_id === id)) if (!keep.has(old.id)) remove('dish_items', old.id);
  });
  return id;
}

/** 使われていなければ削除、使われていれば「使わない」にする */
export function deleteOrArchiveDish(dish: Dish, inUse: boolean) {
  batch(() => {
    if (inUse) {
      upsert('dishes', { ...dish, archived: 'TRUE' });
    } else {
      for (const it of data().dish_items.filter((x) => x.dish_id === dish.id)) remove('dish_items', it.id);
      remove('dishes', dish.id);
    }
  });
}

export function saveIngredient(ing: Omit<Ingredient, 'id'> & { id?: string }): string {
  const id = ing.id ?? newId('ing');
  upsert('ingredients', { ...ing, id } as Ingredient);
  return id;
}

export function deleteOrArchiveIngredient(ing: Ingredient, inUse: boolean) {
  if (inUse) upsert('ingredients', { ...ing, archived: 'TRUE' });
  else remove('ingredients', ing.id);
}
