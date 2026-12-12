// デモモード：localStorage で Apps Script と同じ API を真似る（サンプルデータ付き）。

import { addDays, defaultWeek } from './dates';
import { newId } from './ids';
import { COLUMNS, DATE_COL, emptyData, KEY, SHEET_NAMES, type Data, type SheetName } from './types';
import type { ApiResponse, Change } from './api';

const DB_KEY = 'wtc_demo_db';

function stamp(): string {
  const d = new Date();
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

type Db = Record<SheetName, Record<string, string>[]>;

function load(): Db {
  const raw = localStorage.getItem(DB_KEY);
  if (raw) return JSON.parse(raw);
  const db = seed() as unknown as Db;
  save(db);
  return db;
}

function save(db: Db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

export function resetDemo() {
  localStorage.removeItem(DB_KEY);
}

const ING: [string, string, boolean, string][] = [
  ['りんご', '果物', false, '個'], ['バナナ', '果物', false, '房'], ['食パン', 'パン', false, '斤'],
  ['玉ねぎ', '野菜', false, '個'], ['にんじん', '野菜', false, '本'], ['じゃがいも', '野菜', false, '個'],
  ['キャベツ', '野菜', false, '玉'], ['白菜', '野菜', false, '株'], ['ほうれん草', '野菜', false, '束'],
  ['長ねぎ', '野菜', false, '本'], ['しめじ', '野菜', false, 'パック'], ['しょうが', '野菜', false, 'かけ'],
  ['三つ葉', '野菜', false, '束'], ['豆腐', '豆腐', false, '丁'], ['油揚げ', '豆腐', false, '枚'],
  ['鮭', '魚', false, '切れ'], ['ラップ', '日用品', false, '本'], ['カレールウ', '乾物・缶詰', false, '箱'],
  ['わかめ（乾燥）', '乾物・缶詰', false, 'g'], ['鶏もも肉', '肉', false, 'g'], ['豚バラ肉', '肉', false, 'g'],
  ['豚ロース', '肉', false, 'g'], ['豚こま切れ肉', '肉', false, 'g'], ['牛乳', '乳製品', false, '本'],
  ['バター', '乳製品', false, '箱'], ['卵', '卵', false, '個'], ['冷凍うどん', '冷凍', false, '玉'],
  ['おやつ', '菓子', false, '袋'], ['米', '米', false, '合'],
  ['塩', '乾物・缶詰', true, ''], ['しょうゆ', '乾物・缶詰', true, '大さじ'], ['みりん', '乾物・缶詰', true, '大さじ'],
  ['味噌', '乾物・缶詰', true, '大さじ'], ['めんつゆ', '乾物・缶詰', true, 'ml'], ['サラダ油', '乾物・缶詰', true, '大さじ'],
  ['ポン酢', '乾物・缶詰', true, '大さじ'], ['顆粒だし', '乾物・缶詰', true, '小さじ'],
];

// [料理名, URL, メモ, [[食材, 分量, 単位]]]
const DISHES: [string, string, string, [string, string, string][]][] = [
  ['ごはん', '', '', [['米', '1', '合']]],
  ['目玉焼き', '', '', [['卵', '2', '個']]],
  ['トースト', '', '', [['食パン', '1/2', '斤'], ['バター', '少々', '']]],
  ['親子丼', 'https://www.example.com/recipe/oyakodon', '玉ねぎ多めが好評', [['鶏もも肉', '300', 'g'], ['玉ねぎ', '1/2', '個'], ['卵', '3', '個'], ['三つ葉', '少々', ''], ['めんつゆ', '50', 'ml']]],
  ['味噌汁', '', '', [['豆腐', '1/2', '丁'], ['わかめ（乾燥）', '3', 'g'], ['味噌', '2', '大さじ'], ['顆粒だし', '1', '小さじ']]],
  ['豚の生姜焼き', '', '', [['豚ロース', '250', 'g'], ['玉ねぎ', '1/2', '個'], ['しょうが', '1', 'かけ'], ['しょうゆ', '2', '大さじ'], ['みりん', '2', '大さじ']]],
  ['カレーライス', '', '', [['豚こま切れ肉', '300', 'g'], ['玉ねぎ', '2', '個'], ['にんじん', '1', '本'], ['じゃがいも', '3', '個'], ['カレールウ', '1/2', '箱']]],
  ['鮭のホイル焼き', '', '', [['鮭', '2', '切れ'], ['しめじ', '1', 'パック'], ['バター', '10', 'g']]],
  ['ほうれん草のおひたし', '', '', [['ほうれん草', '1', '束'], ['しょうゆ', '1', '大さじ']]],
  ['豚バラ白菜鍋', '', '', [['豚バラ肉', '300', 'g'], ['白菜', '1/4', '株'], ['長ねぎ', '1', '本'], ['ポン酢', '適量', '']]],
  ['焼きうどん', '', '', [['冷凍うどん', '2', '玉'], ['豚こま切れ肉', '150', 'g'], ['キャベツ', '1/4', '玉']]],
  ['麻婆豆腐', '', '', [['豆腐', '1', '丁'], ['長ねぎ', '1/2', '本']]],
  ['ロールキャベツ', '', '', []],
];

function seed(): Data {
  const now = stamp();
  const by = 'デモ';
  const d = emptyData();
  const ingId = new Map<string, string>();
  for (const [name, section, seasoning, unit] of ING) {
    const id = newId('ing');
    ingId.set(name, id);
    d.ingredients.push({ id, name, section, seasoning: seasoning ? 'TRUE' : 'FALSE', unit, archived: 'FALSE', updated_at: now, updated_by: by });
  }
  const dishId = new Map<string, string>();
  for (const [name, url, memo, items] of DISHES) {
    const id = newId('dsh');
    dishId.set(name, id);
    d.dishes.push({ id, name, url, memo, archived: 'FALSE', updated_at: now, updated_by: by });
    items.forEach(([ing, qty, unit], i) => {
      d.dish_items.push({ id: newId('itm'), dish_id: id, ingredient_id: ingId.get(ing)!, qty, unit, sort: String(i + 1), updated_at: now, updated_by: by });
    });
  }
  const set = (key: string, value: string) => d.settings.push({ key, value, updated_at: now, updated_by: by });
  set('sections', '果物,パン,野菜,豆腐,魚,日用品,乾物・缶詰,肉,乳製品,卵,冷凍,菓子,米,あったら買いたい');
  set('optional_sections', 'あったら買いたい');
  set('breakfast_default', `${dishId.get('ごはん')}:1,${dishId.get('目玉焼き')}:1`);
  set(
    'regulars',
    JSON.stringify([
      { id: newId('reg'), name: 'おむつ', qty: '1', unit: 'パック', section: '日用品' },
      { id: newId('reg'), name: '牛乳', qty: '2', unit: '本', section: '乳製品' },
    ]),
  );

  const w = defaultWeek();
  const meal = (offset: number, slot: 'breakfast' | 'lunch' | 'dinner', dish: string, scale = '', sort = 1) =>
    d.meals.push({ id: newId('mel'), date: addDays(w, offset), slot, dish_id: dishId.get(dish)!, scale, sort: String(sort), updated_at: now, updated_by: by });
  meal(0, 'lunch', '焼きうどん');
  meal(0, 'dinner', '豚バラ白菜鍋', '1.5');
  meal(1, 'breakfast', 'トースト');
  set(`breakfast_custom:${addDays(w, 1)}`, 'TRUE');
  meal(1, 'dinner', '親子丼', '2');
  meal(1, 'dinner', '味噌汁', '', 2);
  meal(2, 'dinner', '鮭のホイル焼き');
  meal(2, 'dinner', 'ほうれん草のおひたし', '', 2);
  meal(5, 'dinner', 'カレーライス');
  meal(6, 'lunch', 'カレーライス');
  d.meals[d.meals.length - 1].leftover = 'TRUE';
  d.meals.push({ id: newId('mel'), date: addDays(w, 4), slot: 'dinner', dish_id: '', scale: '', sort: '1', eatout: 'TRUE', note: '駅前の定食屋', updated_at: now, updated_by: by });
  d.meals.push({ id: newId('mel'), date: addDays(w, 3), slot: 'dinner', dish_id: '', scale: '', sort: '1', frozen: 'TRUE', note: '餃子', updated_at: now, updated_by: by });
  // 先週の「あったら買いたい」で買えなかった物（今週に自動で引き継がれる）
  d.extras.push({ id: newId('ext'), week: addDays(w, -7), name: 'いいチーズ', qty: '', unit: '', section: 'あったら買いたい', ingredient_id: '', checked: 'FALSE', updated_at: now, updated_by: by });
  const wish = (dish: string, memo = '', mealDate = '', mealId = '') =>
    d.wishes.push({ id: newId('wsh'), dish_id: dishId.get(dish)!, memo, meal_id: mealId, planned_date: mealDate, updated_at: now, updated_by: by });
  wish('麻婆豆腐', '辛さ控えめで');
  wish('ロールキャベツ', '週末にゆっくり作りたい');
  meal(3, 'dinner', '豚の生姜焼き');
  const last = d.meals[d.meals.length - 1];
  wish('豚の生姜焼き', '', last.date, last.id);
  meal(-6, 'dinner', 'カレーライス');
  meal(-4, 'dinner', '親子丼');
  return d;
}

function inRange(v: string | undefined, from?: string, to?: string) {
  if (!v) return false;
  if (from && v < from) return false;
  if (to && v > to) return false;
  return true;
}

function pick(db: Db, sheets: SheetName[], from?: string, to?: string) {
  const out: Partial<Data> = {};
  for (const s of sheets) {
    const dc = DATE_COL[s];
    const rows = db[s] ?? [];
    (out as Record<string, unknown>)[s] = dc ? rows.filter((r) => inRange(r[dc], from, to)) : rows;
  }
  return out;
}

export async function demoHandle(req: Record<string, unknown>): Promise<ApiResponse> {
  await new Promise((r) => setTimeout(r, 150));
  const db = load();
  const now = stamp();
  switch (req.action) {
    case 'ping':
      return { ok: true, now };
    case 'getAll':
      return { ok: true, now, data: pick(db, SHEET_NAMES, req.from as string, req.to as string), columns: COLUMNS };
    case 'getRange':
      return { ok: true, now, data: pick(db, (req.sheets as SheetName[]) ?? [], req.from as string, req.to as string) };
    case 'save': {
      const changes = (req.changes as Change[]) ?? [];
      const user = String(req.user ?? '');
      const conflicts = [];
      for (const c of changes) {
        if (c.base_updated_at === undefined) continue;
        const cur = (db[c.sheet] ?? []).find((r) => r[KEY[c.sheet]] === c.key) ?? null;
        if ((cur?.updated_at ?? '') !== c.base_updated_at) conflicts.push({ sheet: c.sheet, key: c.key, server: cur });
      }
      if (conflicts.length) return { ok: false, error: 'conflict', conflicts };
      const saved = [];
      for (const c of changes) {
        const k = KEY[c.sheet];
        const rows = db[c.sheet] ?? (db[c.sheet] = []);
        const i = rows.findIndex((r) => r[k] === c.key);
        if (c.op === 'delete') {
          if (i >= 0) rows.splice(i, 1);
          saved.push({ sheet: c.sheet, key: c.key, deleted: true });
          continue;
        }
        const row = { ...(i >= 0 ? rows[i] : {}), ...c.row, [k]: c.key, updated_at: now, updated_by: user };
        if (i >= 0) rows[i] = row;
        else rows.push(row);
        saved.push({ sheet: c.sheet, key: c.key, updated_at: now, updated_by: user });
      }
      save(db);
      return { ok: true, now, saved };
    }
  }
  return { ok: false, error: 'unknown action' };
}
