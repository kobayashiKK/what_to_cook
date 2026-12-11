// 買い物リストの集計（設計書 §5.3〜5.5）。

import { addDays, weekDates } from './dates';
import { includesNextSat, optionalSections, regulars, sections, slotEntries } from './model';
import { formatQty, parseQty } from './qty';
import { isTrue, OTHER_SECTION, SLOTS, type Data, type Extra, type Slot } from './types';

/** 週のリストの対象日（§5.3） */
export function targetDates(data: Data, week: string): string[] {
  let dates = weekDates(week);
  if (includesNextSat(data, addDays(week, -7))) dates = dates.slice(1);
  if (includesNextSat(data, week)) dates = [...dates, addDays(week, 7)];
  return dates;
}

export const checkKey = (week: string, ingredientId: string, unit: string) => `${week}|${ingredientId}|${unit}`;

export interface Source {
  date: string;
  slot: Slot;
  dishName: string;
  scale: number;
  qty: string; // この料理の分（倍率込み）の表示
}

export interface Line {
  kind: 'auto' | 'extra' | 'regular';
  key: string; // auto: checkKey / extra: extra.id
  name: string;
  section: string;
  qty: string; // 表示用（単位込み）
  checked: boolean;
  /** 毎週買う物を「今週は買わない」にした */
  skipped: boolean;
  ingredient_id: string; // regular のときは毎週買う物の id
  unit: string;
  sources: Source[];
  extra?: Extra;
}

export interface Group {
  section: string;
  lines: Line[];
  /** 残りの品数に数えない売り場 */
  optional: boolean;
}

export interface ShoppingList {
  dates: string[];
  groups: Group[];
  total: number;
  remaining: number;
  /** 対象期間に置かれているのに材料が 1 つも無い料理の名前（材料の登録漏れに気づけるように） */
  noItemDishes: string[];
}

/** 数字の合計と文字の分量から表示を作る：'600 g'、'300 g＋少々'、'少々' */
export function qtyText(sum: number | null, texts: string[], unit: string): string {
  const parts: string[] = [];
  if (sum != null) parts.push(unit ? `${formatQty(sum)} ${unit}` : formatQty(sum));
  for (const t of texts) parts.push(t);
  return parts.join('＋');
}

function itemQty(raw: string, scale: number): { n: number | null; text: string | null } {
  const n = parseQty(raw);
  if (n != null) return { n: n * scale, text: null };
  const t = (raw ?? '').trim();
  return { n: null, text: t || null };
}

/** 並び順：未チェック → チェック済み → 今週は買わない */
const rank = (l: Line) => (l.skipped ? 2 : l.checked ? 1 : 0);

export function buildShopping(data: Data, week: string): ShoppingList {
  const dates = targetDates(data, week);
  const dishes = new Map(data.dishes.map((d) => [d.id, d]));
  const ings = new Map(data.ingredients.map((i) => [i.id, i]));
  const itemsByDish = new Map<string, typeof data.dish_items>();
  for (const it of data.dish_items) {
    const arr = itemsByDish.get(it.dish_id) ?? [];
    arr.push(it);
    itemsByDish.set(it.dish_id, arr);
  }
  const checks = new Map(data.checks.filter((c) => c.week === week).map((c) => [c.key, c]));
  const order = sections(data);

  const acc = new Map<string, { ingredient_id: string; unit: string; sum: number | null; texts: string[]; sources: Source[] }>();
  const noItemDishes: string[] = [];
  for (const date of dates) {
    for (const slot of SLOTS) {
      for (const e of slotEntries(data, date, slot)) {
        if (e.leftover || e.eatout) continue; // 残り物は作った日に買っている。外食は材料なし
        const dish = dishes.get(e.dish_id);
        if (!dish) continue;
        if (!itemsByDish.get(dish.id)?.length && !noItemDishes.includes(dish.name)) noItemDishes.push(dish.name);
        for (const it of itemsByDish.get(dish.id) ?? []) {
          const ing = ings.get(it.ingredient_id);
          if (ing && isTrue(ing.seasoning)) continue;
          const unit = (it.unit ?? '').trim();
          const key = checkKey(week, it.ingredient_id, unit);
          const a = acc.get(key) ?? { ingredient_id: it.ingredient_id, unit, sum: null, texts: [], sources: [] };
          const q = itemQty(it.qty, e.scale);
          if (q.n != null) a.sum = (a.sum ?? 0) + q.n;
          if (q.text && !a.texts.includes(q.text)) a.texts.push(q.text);
          a.sources.push({
            date,
            slot,
            dishName: dish.name,
            scale: e.scale,
            qty: qtyText(q.n, q.text ? [q.text] : [], unit),
          });
          acc.set(key, a);
        }
      }
    }
  }

  // 単位なしで「少々」などだけの行は、同じ食材のほかの行に「10 g＋少々」としてまとめる
  for (const [key, a] of acc) {
    if (a.unit !== '' || a.sum != null) continue;
    const target = [...acc.entries()].find(([k, b]) => k !== key && b.ingredient_id === a.ingredient_id);
    if (!target) continue;
    const b = target[1];
    for (const t of a.texts) if (!b.texts.includes(t)) b.texts.push(t);
    b.sources.push(...a.sources);
    b.sources.sort((x, y) => (x.date + SLOTS.indexOf(x.slot)).localeCompare(y.date + SLOTS.indexOf(y.slot)));
    acc.delete(key);
  }

  const lines: Line[] = [];
  for (const [key, a] of acc) {
    const ing = ings.get(a.ingredient_id);
    const section = ing && order.includes(ing.section) ? ing.section : OTHER_SECTION;
    lines.push({
      kind: 'auto',
      key,
      name: ing?.name ?? '（不明な食材）',
      section,
      qty: qtyText(a.sum, a.texts, a.unit),
      checked: isTrue(checks.get(key)?.checked),
      skipped: false,
      ingredient_id: a.ingredient_id,
      unit: a.unit,
      sources: a.sources,
    });
  }
  for (const x of data.extras.filter((e) => e.week === week)) {
    const n = parseQty(x.qty);
    lines.push({
      kind: 'extra',
      key: x.id,
      name: x.name,
      section: order.includes(x.section) ? x.section : OTHER_SECTION,
      qty: n != null ? qtyText(n, [], x.unit) : qtyText(null, x.qty.trim() ? [x.qty.trim()] : [], x.unit) + (x.qty.trim() && x.unit ? ` ${x.unit}` : ''),
      checked: isTrue(x.checked),
      skipped: false,
      ingredient_id: x.ingredient_id,
      unit: x.unit,
      sources: [],
      extra: x,
    });
  }

  // 毎週買う物（チェックは checks に「週|毎週買う物の id|」で持つ。'SKIP' は今週は買わない）
  for (const r of regulars(data)) {
    const key = checkKey(week, r.id, '');
    const c = checks.get(key)?.checked;
    const n = parseQty(r.qty);
    lines.push({
      kind: 'regular',
      key,
      name: r.name,
      section: order.includes(r.section) ? r.section : OTHER_SECTION,
      qty: n != null ? qtyText(n, [], r.unit) : [r.qty.trim(), r.unit].filter(Boolean).join(' '),
      checked: isTrue(c),
      skipped: c === 'SKIP',
      ingredient_id: r.id,
      unit: '',
      sources: [],
    });
  }

  const optional = new Set(optionalSections(data));
  const groupOrder = [...order, OTHER_SECTION];
  const groups: Group[] = [];
  for (const section of groupOrder) {
    const ls = lines
      .filter((l) => l.section === section)
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ja'));
    if (ls.length) groups.push({ section, lines: ls, optional: optional.has(section) });
  }
  const active = lines.filter((l) => !l.skipped && !optional.has(l.section));
  return {
    dates,
    groups,
    total: active.length,
    remaining: active.filter((l) => !l.checked).length,
    noItemDishes,
  };
}
