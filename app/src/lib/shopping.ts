// 買い物リストの集計（設計書 §5.3〜5.5）。

import { addDays, weekDates } from './dates';
import { includesNextSat, optionalSections, regulars, sections, slotEntries } from './model';
import { formatQty, parseQty } from './qty';
import { isTrue, OTHER_SECTION, SLOTS, type Check, type Data, type Extra, type Slot } from './types';

/** 週のリストの対象日（§5.3） */
export function targetDates(data: Data, week: string): string[] {
  let dates = weekDates(week);
  if (includesNextSat(data, addDays(week, -7))) dates = dates.slice(1);
  if (includesNextSat(data, week)) dates = [...dates, addDays(week, 7)];
  return dates;
}

export const checkKey = (week: string, ingredientId: string, unit: string) => `${week}|${ingredientId}|${unit}`;

/** 冷凍食品の仮置きをまとめる行の ingredient_id と単位（checks の行もこの key で持つ） */
export const FROZEN_ID = 'frozen';
export const FROZEN_NAME = '冷凍食品';
export const FROZEN_UNIT = '食分';

/** 数えない売り場の手で追加した物を、チェックなしで何週まで引き継ぐか（§5.17） */
export const CARRY_WEEKS = 8;
/** checks.moved にこの値があれば、引き継いだ物を「もう探さない」（その週から出さない） */
export const STOP = 'STOP';

export interface Source {
  date: string;
  slot: Slot;
  dishName: string;
  scale: number;
  qty: string; // この料理の分（倍率込み）の表示
}

export interface Line {
  kind: 'auto' | 'extra' | 'regular';
  key: string; // auto: checkKey / extra: extra.id / regular: checkKey(週, 毎週買う物の id, '')
  name: string;
  section: string;
  qty: string; // 表示用（単位込み）。家にある分を引いたあと（家にある側の行では、家にある分）
  checked: boolean;
  ingredient_id: string; // regular のときは毎週買う物の id
  unit: string;
  sources: Source[];
  extra?: Extra;
  /** 必要な分（家にある分を引く前） */
  fullQty: string;
  /** 数字で数えられる分量か（「一部だけ家にある」を入れられる） */
  countable: boolean;
  /** 家にある分：'ALL'＝全部、数字＝その分、''＝なし（§5.13） */
  have: string;
  /** 家にある分の表示（'4 個'）。無ければ '' */
  haveQty: string;
  /** 家にある分を持つ checks の行の key */
  haveKey: string;
  /** 「買えなかった（次の週へ）」で回した先の、次の週の手で追加の行の id。回していなければ '' */
  moved: string;
  /** 次の週へ回すときの分量と単位（買う側の分。家にある分は引いたあと） */
  carry: { qty: string; unit: string };
  /** 数えない売り場の物を前の週から自動で引き継いでいるなら、もとの週（§5.17）。チェックなどは checks の haveKey の行 */
  carried?: string;
}

export interface Group {
  section: string;
  lines: Line[];
  /** 残りの品数に数えない売り場 */
  optional: boolean;
}

export interface ShoppingList {
  dates: string[];
  /** 買う物（数える売り場 → 数えない売り場の順） */
  groups: Group[];
  /** 今週は買う必要がない（家にある）物。売り場の順 */
  haveLines: Line[];
  /** 買えなかったので次の週へ回した物。売り場の順。残り・全体の品数に数えない */
  movedLines: Line[];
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

/** 並び順：未チェック → チェック済み */
const rank = (l: Line) => (l.checked ? 1 : 0);

type RawLine = Omit<Line, 'qty' | 'fullQty' | 'countable' | 'have' | 'haveQty' | 'moved' | 'carry'> & { sum: number | null; texts: string[]; haveRaw: string };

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
  const allChecks = new Map(data.checks.map((c) => [c.key, c]));
  const checks = new Map(data.checks.filter((c) => c.week === week).map((c) => [c.key, c]));
  const optional = new Set(optionalSections(data));
  const order = sections(data);

  const acc = new Map<string, { ingredient_id: string; unit: string; sum: number | null; texts: string[]; sources: Source[] }>();
  const noItemDishes: string[] = [];
  const frozen: Source[] = [];
  for (const date of dates) {
    for (const slot of SLOTS) {
      for (const e of slotEntries(data, date, slot)) {
        if (e.leftover || e.eatout) continue; // 残り物は作った日に買っている。外食は材料なし
        if (e.frozen) {
          // 何を買うかは未定。「冷凍食品 n 食分」として 1 行にまとめる
          frozen.push({ date, slot, dishName: e.note ? `${FROZEN_NAME}（${e.note}）` : FROZEN_NAME, scale: 1, qty: `1 ${FROZEN_UNIT}` });
          continue;
        }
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

  const raws: RawLine[] = [];
  for (const [key, a] of acc) {
    const ing = ings.get(a.ingredient_id);
    raws.push({
      kind: 'auto',
      key,
      name: ing?.name ?? '（不明な食材）',
      section: ing && order.includes(ing.section) ? ing.section : OTHER_SECTION,
      sum: a.sum,
      texts: a.texts,
      unit: a.unit,
      checked: isTrue(checks.get(key)?.checked),
      ingredient_id: a.ingredient_id,
      sources: a.sources,
      haveKey: key,
      haveRaw: checks.get(key)?.have ?? '',
    });
  }
  if (frozen.length) {
    const key = checkKey(week, FROZEN_ID, FROZEN_UNIT);
    raws.push({
      kind: 'auto',
      key,
      name: FROZEN_NAME,
      section: order.find((s) => s.includes('冷凍')) ?? OTHER_SECTION,
      sum: frozen.length,
      texts: [],
      unit: FROZEN_UNIT,
      checked: isTrue(checks.get(key)?.checked),
      ingredient_id: FROZEN_ID,
      sources: frozen,
      haveKey: key,
      haveRaw: checks.get(key)?.have ?? '',
    });
  }
  for (const x of data.extras.filter((e) => e.week === week)) {
    const n = parseQty(x.qty);
    const t = x.qty.trim();
    const haveKey = checkKey(week, x.id, '');
    raws.push({
      kind: 'extra',
      key: x.id,
      name: x.name,
      section: order.includes(x.section) ? x.section : OTHER_SECTION,
      sum: n,
      texts: n == null && t ? [t + (x.unit ? ` ${x.unit}` : '')] : [],
      unit: x.unit,
      checked: isTrue(x.checked),
      ingredient_id: x.ingredient_id,
      sources: [],
      extra: x,
      haveKey,
      haveRaw: checks.get(haveKey)?.have ?? '',
    });
  }
  // 数えない売り場の手で追加した物は、チェックするまで次の週へ自動で引き継ぐ（§5.17）
  for (const x of carriedExtras(data, week, optional, allChecks)) {
    const n = parseQty(x.qty);
    const t = x.qty.trim();
    const haveKey = checkKey(week, x.id, '');
    raws.push({
      kind: 'extra',
      key: `${x.id}@${week}`,
      name: x.name,
      section: x.section,
      sum: n,
      texts: n == null && t ? [t + (x.unit ? ` ${x.unit}` : '')] : [],
      unit: x.unit,
      checked: isTrue(checks.get(haveKey)?.checked),
      ingredient_id: x.ingredient_id,
      sources: [],
      extra: x,
      carried: x.week,
      haveKey,
      haveRaw: checks.get(haveKey)?.have ?? '',
    });
  }
  // 毎週買う物（チェックは checks に「週|毎週買う物の id|」で持つ。古い 'SKIP' は「全部家にある」と読む）
  for (const r of regulars(data)) {
    const key = checkKey(week, r.id, '');
    const c = checks.get(key);
    const n = parseQty(r.qty);
    const t = [r.qty.trim(), r.unit].filter(Boolean).join(' ');
    raws.push({
      kind: 'regular',
      key,
      name: r.name,
      section: order.includes(r.section) ? r.section : OTHER_SECTION,
      sum: n,
      texts: n == null && t ? [t] : [],
      unit: n != null ? r.unit : '',
      checked: isTrue(c?.checked),
      ingredient_id: r.id,
      sources: [],
      haveKey: key,
      haveRaw: c?.have || (c?.checked === 'SKIP' ? 'ALL' : ''),
    });
  }

  // 家にある分を分ける（§5.13）。買えなかった物は次の週へ回した枠へ（§5.16）
  const lines: Line[] = [];
  const haveLines: Line[] = [];
  const movedLines: Line[] = [];
  const carryOf = (n: number | null, texts: string[], unit: string, qty: string) => (n != null && !texts.length ? { qty: formatQty(n), unit } : { qty, unit: '' });
  for (const { sum, texts, haveRaw, ...r } of raws) {
    const fullQty = qtyText(sum, texts, r.unit);
    const moved = checks.get(r.haveKey)?.moved ?? '';
    if (moved === STOP) continue; // 引き継いだ物を「もう探さない」にした
    const base: Line = { ...r, qty: fullQty, fullQty, countable: sum != null, have: '', haveQty: '', moved: '', carry: carryOf(sum, texts, r.unit, fullQty) };
    const n = haveRaw === 'ALL' ? null : parseQty(haveRaw);
    let buy: Line | null = null;
    if (haveRaw === 'ALL' || (n != null && n > 0 && sum != null && n >= sum && !texts.length)) {
      haveLines.push({ ...base, have: 'ALL', haveQty: fullQty });
    } else if (n != null && n > 0 && sum != null) {
      const haveQty = qtyText(Math.min(n, sum), [], r.unit);
      const rest = n >= sum ? null : sum - n;
      const qty = qtyText(rest, texts, r.unit);
      buy = { ...base, qty, have: haveRaw, haveQty, carry: carryOf(rest, texts, r.unit, qty) };
      haveLines.push({ ...base, qty: haveQty, have: haveRaw, haveQty });
    } else {
      buy = base;
    }
    if (buy && moved) movedLines.push({ ...buy, moved });
    else if (buy) lines.push(buy);
  }

  // 数えない売り場は、設定の並びに関係なく下にまとめる
  const groupOrder = [...order, OTHER_SECTION];
  const sorted = [...groupOrder.filter((s) => !optional.has(s)), ...groupOrder.filter((s) => optional.has(s))];
  const groups: Group[] = [];
  for (const section of sorted) {
    const ls = lines
      .filter((l) => l.section === section)
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ja'));
    if (ls.length) groups.push({ section, lines: ls, optional: optional.has(section) });
  }
  const active = lines.filter((l) => !optional.has(l.section));
  const secRank = (l: Line) => groupOrder.indexOf(l.section);
  haveLines.sort((a, b) => secRank(a) - secRank(b) || a.name.localeCompare(b.name, 'ja'));
  movedLines.sort((a, b) => secRank(a) - secRank(b) || a.name.localeCompare(b.name, 'ja'));
  return {
    dates,
    groups,
    haveLines,
    movedLines,
    total: active.length,
    remaining: active.filter((l) => !l.checked).length,
    noItemDishes,
  };
}

/**
 * 前の週から引き継ぐ、数えない売り場の手で追加した物（§5.17）。
 * もとの週から week の前の週まで、どの週でもチェック・全部家にある・次の週へ回した・もう探さない、になっていない物。
 * もとの週が CARRY_WEEKS 週より前の物は出さない。
 */
function carriedExtras(data: Data, week: string, optional: Set<string>, allChecks: Map<string, Check>): Extra[] {
  const oldest = addDays(week, -7 * CARRY_WEEKS);
  const ended = (c: Check | undefined) => !!c && (isTrue(c.checked) || c.have === 'ALL' || !!c.moved);
  return data.extras.filter((x) => {
    if (x.week >= week || x.week < oldest || !optional.has(x.section) || isTrue(x.checked)) return false;
    for (let v = x.week; v < week; v = addDays(v, 7)) if (ended(allChecks.get(checkKey(v, x.id, '')))) return false;
    return true;
  });
}
