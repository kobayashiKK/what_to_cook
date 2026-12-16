// 画面から呼ぶ編集操作。どれも store の「未保存の変更」に積むだけで、保存は別。

import { addDays } from './dates';
import { newId } from './ids';
import { customKey, dinnerDefault, sameDish, formatBreakfastDefault, isBreakfastCustom, isDinnerCustom, nextSatKey, shopDoneKey, dayNoteKey, planDinnerShift, slotEntries, type BreakfastItem, type Regular } from './model';
import { checkKey, STOP, type Line } from './shopping';
import { batch, getState, remove, setSetting, upsert } from './store';
import type { Dish, DishItem, Extra, Ingredient, Meal, Slot, Wish } from './types';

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

/**
 * いつもの夕食（ごはん）のままの日を「手で変えた日」にする。
 * いつもの夕食を meals の行として先頭に書き出し、枠の行を表示の順で返す。
 */
function materializeDinner(date: string): Meal[] {
  const entries = slotEntries(data(), date, 'dinner');
  if (isDinnerCustom(data(), date)) return entries.map((e) => e.meal!);
  const rows = entries.map((e, i): Meal => {
    const sort = String(i + 1);
    if (e.meal) return e.meal.sort === sort ? e.meal : { ...e.meal, sort };
    return { id: newId('mel'), date, slot: 'dinner', dish_id: e.dish_id, scale: e.scale === 1 ? '' : String(e.scale), sort };
  });
  rows.forEach((r, i) => (r !== entries[i].meal ? upsert('meals', r) : undefined));
  setSetting(customKey(date, 'dinner'), 'TRUE');
  return rows;
}

/** 枠の i 番目の献立の行（いつもの朝食・夕食なら書き出してから） */
function mealAt(date: string, slot: Slot, index: number): Meal | undefined {
  if (slot === 'breakfast') return materializeBreakfast(date)[index];
  if (slot === 'dinner' && slotEntries(data(), date, slot)[index]?.isDefault) return materializeDinner(date)[index];
  return slotEntries(data(), date, slot)[index]?.meal;
}

export interface AddMealOptions {
  /** 食べたいものから置くとき。その食べたいものを「予定あり」にする */
  wishId?: string;
  /** 残り物として置く（買い物リストに入れない） */
  leftover?: boolean;
}

/** 枠に料理を置く */
export function addMeal(date: string, slot: Slot, dishId: string, scale: number, opts: AddMealOptions = {}): string {
  const { wishId, leftover = false } = opts;
  const id = newId('mel');
  batch(() => {
    if (slot === 'breakfast') materializeBreakfast(date);
    const cur = slotEntries(data(), date, slot);
    const maxSort = cur.reduce((m, e) => Math.max(m, Number(e.meal?.sort || 0)), 0);
    const row: Meal = { id, date, slot, dish_id: dishId, scale: leftover || scale === 1 ? '' : String(scale), sort: String(maxSort + 1) };
    if (leftover) row.leftover = 'TRUE';
    upsert('meals', row);
    const w = wishId ? data().wishes.find((x) => x.id === wishId) : undefined;
    if (w) upsert('wishes', { ...w, meal_id: id, planned_date: date });
  });
  return id;
}

/** 枠から外す。食べたいものから置いた料理なら、食べたいものを未割り当てに戻す */
export function removeMeal(date: string, slot: Slot, index: number) {
  batch(() => {
    const m = mealAt(date, slot, index);
    if (!m) return;
    remove('meals', m.id);
    for (const w of data().wishes.filter((x) => x.meal_id === m.id)) upsert('wishes', { ...w, meal_id: '', planned_date: '' });
  });
}

/**
 * 作れなかった日の夕食から、空いている日の手前までを 1 日ずつ後ろにずらす（設計書 §5.11）。
 * 金曜からあふれた料理は食べたいものに戻す。残り物は外すだけ。
 */
export function shiftDinners(date: string) {
  batch(() => {
    const plan = planDinnerShift(data(), date);
    if (!plan) return;
    for (const m of plan.overflow) {
      const w = data().wishes.find((x) => x.meal_id === m.id);
      remove('meals', m.id);
      if (w) upsert('wishes', { ...w, meal_id: '', planned_date: '' });
      else if (m.dish_id && m.leftover !== 'TRUE' && m.eatout !== 'TRUE' && m.frozen !== 'TRUE') upsert('wishes', { id: newId('wsh'), dish_id: m.dish_id, memo: '', meal_id: '', planned_date: '' });
    }
    // 後ろの日から動かす（動かした先が次の移動元と混ざらないように、計画どおりに id で動かす）
    for (const mv of [...plan.moves].reverse()) {
      for (const m of mv.meals) {
        upsert('meals', { ...m, date: mv.to });
        for (const w of data().wishes.filter((x) => x.meal_id === m.id)) upsert('wishes', { ...w, planned_date: mv.to });
      }
    }
  });
}

// ───────── 食べたいもの ─────────

export function addWish(dishId: string, memo = ''): string {
  const id = newId('wsh');
  upsert('wishes', { id, dish_id: dishId, memo: memo.trim(), meal_id: '', planned_date: '' });
  return id;
}

export function updateWish(w: Wish) {
  upsert('wishes', w);
}

/** 食べたいものを消す（献立に置いた料理はそのまま） */
export function removeWish(id: string) {
  remove('wishes', id);
}

/** 予定を取り消す：献立から外し、食べたいものを未割り当てに戻す */
export function unplanWish(w: Wish) {
  batch(() => {
    const m = data().meals.find((x) => x.id === w.meal_id);
    if (m) remove('meals', m.id);
    upsert('wishes', { ...w, meal_id: '', planned_date: '' });
  });
}

/** 料理の無い枠（外食・冷凍食品）を置く。note は外食ならどこで食べるか、冷凍食品なら何にするかのメモ */
function addPlaceholder(date: string, slot: Slot, kind: 'eatout' | 'frozen', note: string): string {
  const id = newId('mel');
  batch(() => {
    if (slot === 'breakfast') materializeBreakfast(date);
    const cur = slotEntries(data(), date, slot);
    const maxSort = cur.reduce((m, e) => Math.max(m, Number(e.meal?.sort || 0)), 0);
    upsert('meals', { id, date, slot, dish_id: '', scale: '', sort: String(maxSort + 1), [kind]: 'TRUE', note: note.trim() });
  });
  return id;
}

/** 外食の枠を置く（料理なし。place はどこで食べるか） */
export const addEatout = (date: string, slot: Slot, place: string) => addPlaceholder(date, slot, 'eatout', place);

/** 冷凍食品の枠を仮に置く（何を買うかは未定。買い物リストに「冷凍食品」として入る） */
export const addFrozen = (date: string, slot: Slot, memo: string) => addPlaceholder(date, slot, 'frozen', memo);

/** 外食の場所・冷凍食品のメモを変える */
export function setMealNote(date: string, slot: Slot, index: number, note: string) {
  batch(() => {
    const m = mealAt(date, slot, index);
    if (m) upsert('meals', { ...m, note: note.trim() });
  });
}
export const setEatoutPlace = setMealNote;

/** 残り物にする／作る料理に戻す */
export function setMealLeftover(date: string, slot: Slot, index: number, leftover: boolean) {
  batch(() => {
    const m = mealAt(date, slot, index);
    if (m) upsert('meals', { ...m, leftover: leftover ? 'TRUE' : 'FALSE', scale: leftover ? '' : m.scale });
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
    for (const e of slotEntries(data(), date, 'breakfast')) {
      if (!e.meal) continue;
      remove('meals', e.meal.id);
      for (const w of data().wishes.filter((x) => x.meal_id === e.meal!.id)) upsert('wishes', { ...w, meal_id: '', planned_date: '' });
    }
    setSetting(customKey(date), null);
  });
}

/** いつもの夕食（ごはん）を戻す：その日に書き出したいつもの夕食の行を消し、手で変えた印を外す */
export function restoreDinner(date: string) {
  batch(() => {
    const def = dinnerDefault(data());
    for (const e of slotEntries(data(), date, 'dinner')) {
      if (!e.meal || e.leftover || !def.some((b) => sameDish(data(), e.dish_id, b.dish_id))) continue;
      remove('meals', e.meal.id);
      for (const w of data().wishes.filter((x) => x.meal_id === e.meal!.id)) upsert('wishes', { ...w, meal_id: '', planned_date: '' });
    }
    setSetting(customKey(date, 'dinner'), null);
  });
}

export function setBreakfastDefault(items: BreakfastItem[]) {
  setSetting('breakfast_default', formatBreakfastDefault(items));
}

/** いつもの夕食を変える（空にすると '' を保存して、ごはんも入れない） */
export function setDinnerDefault(items: BreakfastItem[]) {
  setSetting('dinner_default', formatBreakfastDefault(items));
}

/** 日付の横のひとことメモ。空にすると消す */
export function setDayNote(date: string, text: string) {
  const v = text.replace(/\s+/g, ' ').trim();
  setSetting(dayNoteKey(date), v || null);
}

export function setShopDone(week: string, on: boolean) {
  setSetting(shopDoneKey(week), on ? 'TRUE' : null);
}

export function setNextSat(week: string, on: boolean) {
  setSetting(nextSatKey(week), on ? 'TRUE' : null);
}

export function setSections(list: string[], optional?: string[]) {
  batch(() => {
    setSetting('sections', list.join(','));
    if (optional) {
      const keep = optional.filter((s) => list.includes(s));
      setSetting('optional_sections', keep.length ? keep.join(',') : null);
    }
  });
}

// ───────── 買い物リスト ─────────

export function toggleLine(week: string, line: Line) {
  const checked = line.checked ? 'FALSE' : 'TRUE';
  if (line.carried && line.extra) {
    // 引き継いだ物のチェックは、その週の checks の行に持つ（もとの手で追加の行は変えない）
    const cur = data().checks.find((c) => c.key === line.haveKey);
    upsert('checks', { ...cur, key: line.haveKey, week, ingredient_id: line.extra.id, unit: '', checked });
  } else if (line.kind === 'extra' && line.extra) {
    upsert('extras', { ...line.extra, checked });
  } else {
    const cur = data().checks.find((c) => c.key === line.key);
    upsert('checks', { ...cur, key: line.key, week, ingredient_id: line.ingredient_id, unit: line.unit, checked });
  }
}

/**
 * 家にある分を入れる（§5.13）。have：'ALL'＝全部ある、数字＝その分だけある、''＝取り消す。
 * 手で追加した物も、checks に「週|手で追加した物の id|」の行で持つ。
 */
export function setHave(week: string, line: Line, have: string) {
  const cur = data().checks.find((c) => c.key === line.haveKey);
  const ingredientId = line.kind === 'extra' ? line.extra!.id : line.ingredient_id;
  const unit = line.kind === 'auto' ? line.unit : '';
  // 古い「今週は買わない」（'SKIP'）は、家にある分に置き換える
  const checked = cur?.checked === 'SKIP' ? 'FALSE' : (cur?.checked ?? 'FALSE');
  upsert('checks', { ...cur, key: line.haveKey, week, ingredient_id: ingredientId, unit, checked, have: have.trim() });
}

/**
 * 買えなかった物を次の週へ回す（§5.16）。次の週のリストに手で追加の行（from_week 付き）を作り、
 * 今週の行には回した先の id を checks.moved に持つ（今週の残りの数から外れる）。
 */
export function moveToNextWeek(week: string, line: Line): string {
  const id = newId('ext');
  batch(() => {
    upsert('extras', {
      id,
      week: addDays(week, 7),
      name: line.name,
      qty: line.carry.qty,
      unit: line.carry.unit,
      section: line.section,
      ingredient_id: line.kind === 'extra' ? (line.extra?.ingredient_id ?? '') : line.kind === 'auto' ? line.ingredient_id : '',
      checked: 'FALSE',
      from_week: week,
    });
    const cur = data().checks.find((c) => c.key === line.haveKey);
    const ingredientId = line.kind === 'extra' ? line.extra!.id : line.ingredient_id;
    const unit = line.kind === 'auto' ? line.unit : '';
    upsert('checks', { ...cur, key: line.haveKey, week, ingredient_id: ingredientId, unit, checked: cur?.checked === 'SKIP' ? 'FALSE' : (cur?.checked ?? 'FALSE'), moved: id });
  });
  return id;
}

/** 次の週へ回したのを取り消す：次の週の行を消し、今週の買う物に戻す */
export function undoMoveToNextWeek(line: Line) {
  batch(() => {
    if (line.moved) removeExtra(line.moved);
    const cur = data().checks.find((c) => c.key === line.haveKey);
    if (cur) upsert('checks', { ...cur, moved: '' });
  });
}

/** 引き継いだ物を「もう探さない」：その週から出さず、次の週へも引き継がない（§5.17） */
export function stopCarry(week: string, line: Line) {
  const cur = data().checks.find((c) => c.key === line.haveKey);
  upsert('checks', { ...cur, key: line.haveKey, week, ingredient_id: line.extra?.id ?? line.ingredient_id, unit: '', checked: cur?.checked ?? 'FALSE', moved: STOP });
}

export function setRegulars(list: Regular[]) {
  setSetting('regulars', list.length ? JSON.stringify(list) : null);
}

export function addExtra(week: string, x: Omit<Extra, 'id' | 'week' | 'checked'>) {
  upsert('extras', { ...x, id: newId('ext'), week, checked: 'FALSE' });
}

export function updateExtra(x: Extra) {
  upsert('extras', x);
}

export function removeExtra(id: string) {
  batch(() => {
    const x = data().extras.find((e) => e.id === id);
    remove('extras', id);
    // 家にある分の行も消す
    if (x && data().checks.some((c) => c.key === checkKey(x.week, id, ''))) remove('checks', checkKey(x.week, id, ''));
    // 前の週から回してきた物を消したら、前の週の行は買う物に戻す
    for (const c of data().checks.filter((c) => c.moved === id)) upsert('checks', { ...c, moved: '' });
  });
}

// ───────── 料理・食材 ─────────

export interface ItemDraft {
  id?: string;
  ingredient_id: string;
  qty: string;
  unit: string;
}

/** 並びの i 番目を step（-1 = 上へ、1 = 下へ）だけ動かした新しい配列。端からははみ出さない（料理の材料の並べ替え） */
export function moveItem<T>(list: T[], i: number, step: -1 | 1): T[] {
  const j = i + step;
  if (i < 0 || i >= list.length || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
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
