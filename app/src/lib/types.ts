// シートの行型。値はすべて文字列（スプレッドシートの書式なしテキストと同じ）。

export interface Meta {
  updated_at?: string;
  updated_by?: string;
}

export interface Ingredient extends Meta {
  id: string;
  name: string;
  section: string;
  seasoning: string; // 'TRUE' | 'FALSE'
  unit: string;
  archived: string; // 'TRUE' | 'FALSE'
}

export interface Dish extends Meta {
  id: string;
  name: string;
  url: string;
  memo: string;
  archived: string;
}

export interface DishItem extends Meta {
  id: string;
  dish_id: string;
  ingredient_id: string;
  qty: string;
  unit: string;
  sort: string;
}

export type Slot = 'breakfast' | 'lunch' | 'dinner';

export interface Meal extends Meta {
  id: string;
  date: string; // YYYY-MM-DD
  slot: Slot;
  dish_id: string;
  scale: string; // 空なら 1
  sort: string;
  leftover?: string; // 'TRUE' なら残り物（買い物リストに入れない）
  eatout?: string; // 'TRUE' なら外食（dish_id は空）
  frozen?: string; // 'TRUE' なら冷凍食品の仮置き（dish_id は空。note に何にするかのメモ）
  note?: string; // 外食の場所など
}

export interface Extra extends Meta {
  id: string;
  week: string; // 土曜の日付
  name: string;
  qty: string;
  unit: string;
  section: string;
  ingredient_id: string;
  checked: string;
  /** 前の週に「買えなかった」で回してきた物なら、その週（土曜の日付） */
  from_week?: string;
}

export interface Check extends Meta {
  key: string; // `${week}|${ingredient_id}|${unit}`
  week: string;
  ingredient_id: string;
  unit: string;
  checked: string;
  /** 家にある分（§5.13）。'ALL'＝全部ある、数字＝その分だけある、空＝なし */
  have?: string;
  /** 「買えなかった（次の週へ）」で回した先：次の週に作った手で追加の行の id */
  moved?: string;
}

export interface Setting extends Meta {
  key: string;
  value: string;
}

/** 食べたいもの。献立に割り振ると meal_id と planned_date が入る */
export interface Wish extends Meta {
  id: string;
  dish_id: string;
  memo: string;
  meal_id: string;
  planned_date: string;
}

export interface Data {
  ingredients: Ingredient[];
  dishes: Dish[];
  dish_items: DishItem[];
  meals: Meal[];
  extras: Extra[];
  checks: Check[];
  settings: Setting[];
  wishes: Wish[];
}

export type SheetName = keyof Data;
export type RowOf<S extends SheetName> = Data[S][number];

export const SHEET_NAMES: SheetName[] = ['ingredients', 'dishes', 'dish_items', 'meals', 'extras', 'checks', 'settings', 'wishes'];

/** 主キーの列 */
export const KEY: Record<SheetName, string> = {
  ingredients: 'id',
  dishes: 'id',
  dish_items: 'id',
  meals: 'id',
  extras: 'id',
  checks: 'key',
  settings: 'key',
  wishes: 'id',
};

/** 期間で絞る列。これがあるシートは読込範囲の分だけ端末に持つ */
export const DATE_COL: Partial<Record<SheetName, string>> = {
  meals: 'date',
  extras: 'week',
  checks: 'week',
};

/** 各シートの列（gas/Code.gs の SHEETS と同じにする） */
export const COLUMNS: Record<SheetName, string[]> = {
  ingredients: ['id', 'name', 'section', 'seasoning', 'unit', 'archived', 'updated_at', 'updated_by'],
  dishes: ['id', 'name', 'url', 'memo', 'archived', 'updated_at', 'updated_by'],
  dish_items: ['id', 'dish_id', 'ingredient_id', 'qty', 'unit', 'sort', 'updated_at', 'updated_by'],
  meals: ['id', 'date', 'slot', 'dish_id', 'scale', 'sort', 'updated_at', 'updated_by', 'leftover', 'eatout', 'note', 'frozen'],
  extras: ['id', 'week', 'name', 'qty', 'unit', 'section', 'ingredient_id', 'checked', 'updated_at', 'updated_by', 'from_week'],
  checks: ['key', 'week', 'ingredient_id', 'unit', 'checked', 'updated_at', 'updated_by', 'have', 'moved'],
  settings: ['key', 'value', 'updated_at', 'updated_by'],
  wishes: ['id', 'dish_id', 'memo', 'meal_id', 'planned_date', 'updated_at', 'updated_by'],
};

export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner'];
export const SLOT_LABEL: Record<Slot, string> = { breakfast: '朝', lunch: '昼', dinner: '晩' };
export const SLOT_NAME: Record<Slot, string> = { breakfast: '朝', lunch: '昼', dinner: '晩' };

export const OTHER_SECTION = 'その他';
export const DEFAULT_SECTIONS = ['果物', 'パン', '野菜', '豆腐', '魚', '日用品', '乾物・缶詰', '肉', '乳製品', '卵', '冷凍', '菓子', '米'];

export function emptyData(): Data {
  return { ingredients: [], dishes: [], dish_items: [], meals: [], extras: [], checks: [], settings: [], wishes: [] };
}

export const isTrue = (v: string | undefined) => v === 'TRUE';
