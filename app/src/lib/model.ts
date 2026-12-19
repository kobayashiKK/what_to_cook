// 画面をまたぐ計算：設定の読み出し、いつもの朝食、枠の中身。

import { addDays, dayOfWeek, weekStart } from './dates';
import { formatQty, parseQty, parseScale } from './qty';
import { DEFAULT_SECTIONS, isTrue, type Data, type Meal, type Slot, type Wish } from './types';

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

/** 残りの品数に数えない売り場（「あったら買いたい」など）。settings の 'optional_sections' にカンマ区切り */
export function optionalSections(data: Data): string[] {
  const v = getSetting(data, 'optional_sections');
  return v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [];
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

/**
 * いつもの夕食（設定 'dinner_default'）。まだ一度も設定していなければ「ごはん」という料理を 1 人前。
 * 空にしたら（''）入れない。
 */
export function dinnerDefault(data: Data): BreakfastItem[] {
  const v = getSetting(data, 'dinner_default');
  if (v != null) return parseBreakfastDefault(v);
  const rice = data.dishes.find((d) => d.name === 'ごはん' && !isTrue(d.archived));
  return rice ? [{ dish_id: rice.id, scale: 1 }] : [];
}

/** 同じ料理か（id が同じ、または名前が同じ。「ごはん」を 2 つ登録していても同じと見る） */
export function sameDish(data: Data, a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const na = data.dishes.find((d) => d.id === a)?.name.trim();
  const nb = data.dishes.find((d) => d.id === b)?.name.trim();
  return !!na && na === nb;
}

export function slotDefault(data: Data, slot: Slot): BreakfastItem[] {
  return slot === 'breakfast' ? breakfastDefault(data) : slot === 'dinner' ? dinnerDefault(data) : [];
}

export const customKey = (date: string, slot: Slot = 'breakfast') => `${slot}_custom:${date}`;
export const nextSatKey = (week: string) => `next_sat:${week}`;
export const shopDoneKey = (week: string) => `shop_done:${week}`;
export const dayNoteKey = (date: string) => `day_note:${date}`;

/** 日付の横のひとことメモ（在宅勤務など）。無ければ '' */
export function dayNote(data: Data, date: string): string {
  return getSetting(data, dayNoteKey(date)) ?? '';
}

/** その週の買い物を「完了」にしたか（買い物タブを開くと次の週を出す） */
export function isShopDone(data: Data, week: string): boolean {
  return isTrue(getSetting(data, shopDoneKey(week)));
}

export function isBreakfastCustom(data: Data, date: string): boolean {
  return isTrue(getSetting(data, customKey(date)));
}

/** いつもの夕食をこの日だけ手で変えた（ごはんを外した・量を変えた）か */
export function isDinnerCustom(data: Data, date: string): boolean {
  return isTrue(getSetting(data, customKey(date, 'dinner')));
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
  leftover: boolean;
  eatout: boolean;
  /** 冷凍食品の仮置き（何を買うかは未定。買い物リストに「冷凍食品」として入る） */
  frozen: boolean;
  note: string;
}

const defaultEntry = (b: BreakfastItem): SlotEntry => ({ dish_id: b.dish_id, scale: b.scale, isDefault: true, leftover: false, eatout: false, frozen: false, note: '' });

/**
 * 枠の中身。
 * - 朝：手で変えていない日は、いつもの朝食だけ（置いた料理は手で変えた日にだけ出る）。
 * - 晩：手で変えていない日は、いつもの夕食（ごはん）＋置いた料理。外食の日はいつもの夕食を出さない。
 */
export function slotEntries(data: Data, date: string, slot: Slot): SlotEntry[] {
  if (slot === 'breakfast' && !isBreakfastCustom(data, date)) return breakfastDefault(data).map(defaultEntry);
  const rows = data.meals
    .filter((m) => m.date === date && m.slot === slot)
    .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
    .map(
      (m): SlotEntry => ({
        dish_id: m.dish_id,
        scale: parseScale(m.scale),
        meal: m,
        isDefault: false,
        leftover: isTrue(m.leftover),
        eatout: isTrue(m.eatout),
        frozen: isTrue(m.frozen),
        note: m.note ?? '',
      }),
    );
  if (slot === 'dinner' && !isDinnerCustom(data, date) && !rows.some((e) => e.eatout)) {
    // 同じ料理（ごはんなど）をもう手で置いてあれば、いつもの夕食の分は出さない（二重にしない）
    const defs = dinnerDefault(data).filter((b) => !rows.some((e) => !e.leftover && sameDish(data, e.dish_id, b.dish_id)));
    return [...defs.map(defaultEntry), ...rows];
  }
  return rows;
}

/** 料理ごとの最後に作った日（today 以前で最も新しい日。残り物は数えない） */
export function lastUsed(data: Data, today: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of data.meals) {
    if (m.date > today || isTrue(m.leftover) || isTrue(m.eatout) || isTrue(m.frozen)) continue;
    const cur = out.get(m.dish_id);
    if (!cur || m.date > cur) out.set(m.dish_id, m.date);
  }
  return out;
}

/** 献立や材料で使われているか（使われていれば削除せず archived にする） */
export function dishInUse(data: Data, dishId: string): boolean {
  if (!dishId) return false;
  return data.meals.some((m) => m.dish_id === dishId) || breakfastDefault(data).some((b) => b.dish_id === dishId) || dinnerDefault(data).some((b) => b.dish_id === dishId) || data.wishes.some((w) => w.dish_id === dishId);
}

export function ingredientInUse(data: Data, ingId: string): boolean {
  return data.dish_items.some((i) => i.ingredient_id === ingId) || data.extras.some((e) => e.ingredient_id === ingId);
}

/** 読込範囲：今週の 2 週前〜4 週後 */
/** 起動時に開くタブ。土日は買い物（その週の買い物を完了していれば献立）、平日は献立 */
export function startTab(data: Data, today: string): 'shop' | 'week' {
  const dow = dayOfWeek(today);
  if (dow !== 6 && dow !== 0) return 'week';
  return isShopDone(data, weekStart(today)) ? 'week' : 'shop';
}

// ───────── 来週の夕食が未定のアラート ─────────

/** アラートを出す日なら、見る週（次の土曜から）を返す。木曜・金曜だけ */
export function dinnerAlertWeek(today: string): string | null {
  const dow = dayOfWeek(today);
  if (dow !== 4 && dow !== 5) return null;
  return addDays(weekStart(today), 7);
}

/**
 * その週（土〜金）で夕食が決まっていない日。
 * 料理・外食・冷凍食品・残り物を 1 つでも置いた日は決まり。何も無い日と、いつもの夕食（ごはん）だけの日は未定。
 */
export function undecidedDinners(data: Data, week: string): string[] {
  const def = dinnerDefault(data);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  return dates.filter(
    (date) =>
      !slotEntries(data, date, 'dinner').some(
        (e) => !e.isDefault && (e.eatout || e.frozen || e.leftover || !def.some((d) => sameDish(data, d.dish_id, e.dish_id))),
      ),
  );
}

export function rangeAround(week: string): { from: string; to: string } {
  return { from: addDays(week, -14), to: addDays(week, 7 * 5 - 1) };
}

// ───────── 食べたいもの ─────────

/** open：まだ献立に入っていない／planned：今日以降に予定あり／done：予定の日が過ぎた（表示しない） */
export type WishStatus = 'open' | 'planned' | 'done';

export function wishStatus(w: Wish, today: string): WishStatus {
  if (!w.planned_date) return 'open';
  return w.planned_date < today ? 'done' : 'planned';
}

/** 表示する食べたいもの：未割り当て（古い順）→ 予定あり（日付順）。過ぎたものは出さない */
export function visibleWishes(data: Data, today: string): { open: Wish[]; planned: Wish[] } {
  const open = data.wishes.filter((w) => wishStatus(w, today) === 'open').sort((a, b) => (a.updated_at ?? '').localeCompare(b.updated_at ?? ''));
  const planned = data.wishes.filter((w) => wishStatus(w, today) === 'planned').sort((a, b) => a.planned_date.localeCompare(b.planned_date));
  return { open, planned };
}

/** 献立の行に結びついた食べたいもの */
export function wishOfMeal(data: Data, mealId: string): Wish | undefined {
  return data.wishes.find((w) => w.meal_id === mealId);
}

// ───────── 毎週買う物 ─────────

/** 毎週の買い物リストに自動で入る物。settings の 'regulars' に JSON で持つ */
export interface Regular {
  id: string;
  name: string;
  qty: string;
  unit: string;
  section: string;
}

export function regulars(data: Data): Regular[] {
  const v = getSetting(data, 'regulars');
  if (!v) return [];
  try {
    const arr = JSON.parse(v);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((r) => r && typeof r.id === 'string' && typeof r.name === 'string')
      .map((r) => ({ id: r.id, name: r.name, qty: String(r.qty ?? ''), unit: String(r.unit ?? ''), section: String(r.section ?? '') }));
  } catch {
    return [];
  }
}

// ───────── 夕食を 1 日ずつ後ろにずらす ─────────

export interface DinnerShiftPlan {
  /** 動かす日（古い順）。from の夕食をまるごと to へ */
  moves: { from: string; to: string; meals: Meal[] }[];
  /** 金曜からあふれて食べたいものに戻す（残り物は外すだけ） */
  overflow: Meal[];
}

const dinnersOn = (data: Data, date: string) =>
  data.meals.filter((m) => m.date === date && m.slot === 'dinner').sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0));
/** 動かす夕食（外食は日にちが決まっているので動かさない。いつもの夕食（ごはん）は毎日あるので動かさない） */
const movableDinners = (data: Data, date: string) => {
  const def = dinnerDefault(data);
  return dinnersOn(data, date).filter((m) => !isTrue(m.eatout) && !(!isTrue(m.leftover) && def.some((b) => sameDish(data, m.dish_id, b.dish_id))));
};
const isEatoutDay = (data: Data, date: string) => dinnersOn(data, date).some((m) => isTrue(m.eatout));

/**
 * 作れなかった日（date）の夕食を後ろにずらす計画（設計書 §5.11）。
 * - 料理は次の日へ。次の日の料理はその次へ…と、夕食が空いている日まで続ける。
 * - 外食の日は飛ばす（外食も、その日の料理も動かさない）。
 * - その週の金曜を越える分は overflow。date に動かす料理が無ければ null。
 */
export function planDinnerShift(data: Data, date: string): DinnerShiftPlan | null {
  let carry = movableDinners(data, date);
  if (!carry.length) return null;
  const friday = addDays(weekStart(date), 6);
  const moves: DinnerShiftPlan['moves'] = [];
  let from = date;
  for (;;) {
    let to = addDays(from, 1);
    while (to <= friday && isEatoutDay(data, to)) to = addDays(to, 1);
    if (to > friday) return { moves, overflow: carry };
    moves.push({ from, to, meals: carry });
    const next = movableDinners(data, to);
    if (!next.length) return { moves, overflow: [] };
    carry = next;
    from = to;
  }
}

// ───────── レシピの表示 ─────────

export interface RecipeLine {
  name: string;
  /** 倍率を掛けた分量（'1.5 個'、'少々'）。無ければ '' */
  qty: string;
  seasoning: boolean;
}

/** 料理の材料を、倍率を掛けた分量で並べる（献立のチップから見るレシピ） */
export function recipeLines(data: Data, dishId: string, scale: number): RecipeLine[] {
  return data.dish_items
    .filter((i) => i.dish_id === dishId)
    .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0))
    .map((i) => {
      const ing = data.ingredients.find((x) => x.id === i.ingredient_id);
      const n = parseQty(i.qty);
      const unit = (i.unit ?? '').trim();
      const qty = n != null ? [formatQty(n * scale), unit].filter(Boolean).join(' ') : [(i.qty ?? '').trim(), unit].filter(Boolean).join(' ');
      return { name: ing?.name ?? '（不明な食材）', qty, seasoning: isTrue(ing?.seasoning) };
    });
}
