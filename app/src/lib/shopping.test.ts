import { describe, expect, it } from 'vitest';
import { fixture, meal } from './fixtures';
import { buildShopping, targetDates } from './shopping';

const W = '2026-12-12'; // 土曜

function names(list: ReturnType<typeof buildShopping>) {
  return list.groups.flatMap((g) => g.lines.map((l) => `${g.section}/${l.name} ${l.qty}${l.checked ? ' ✓' : ''}`));
}

describe('targetDates（§5.3）', () => {
  it('基本は土〜金', () => {
    const ds = targetDates(fixture(), W);
    expect(ds[0]).toBe('2026-12-12');
    expect(ds.at(-1)).toBe('2026-12-18');
    expect(ds).toHaveLength(7);
  });
  it('この週で「次の土曜分」オンなら次の土曜を足す', () => {
    const d = fixture();
    d.settings.push({ key: `next_sat:${W}`, value: 'TRUE' });
    const ds = targetDates(d, W);
    expect(ds).toHaveLength(8);
    expect(ds.at(-1)).toBe('2026-12-19');
  });
  it('前の週で「次の土曜分」オンなら土曜を除く', () => {
    const d = fixture();
    d.settings.push({ key: 'next_sat:2026-12-05', value: 'TRUE' });
    const ds = targetDates(d, W);
    expect(ds).toHaveLength(6);
    expect(ds[0]).toBe('2026-12-13');
  });
  it('両方オンなら日〜次の土', () => {
    const d = fixture();
    d.settings.push({ key: 'next_sat:2026-12-05', value: 'TRUE' });
    d.settings.push({ key: `next_sat:${W}`, value: 'TRUE' });
    const ds = targetDates(d, W);
    expect(ds[0]).toBe('2026-12-13');
    expect(ds.at(-1)).toBe('2026-12-19');
    expect(ds).toHaveLength(7);
  });
});

describe('buildShopping（§5.4）', () => {
  it('いつもの朝食は 7 日分入る（米 7 合・卵 14 個）', () => {
    const list = buildShopping(fixture(), W);
    expect(names(list)).toEqual(['卵/卵 14 個', '米/米 7 合']);
  });

  it('同じ食材・同じ単位は合計し、倍率を掛ける。調味料は出ない。文字の分量は添える', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-13', 'dinner', 'd_oyako', '2'));
    d.meals.push(meal('2026-12-15', 'dinner', 'd_pork'));
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['野菜/玉ねぎ 1.5 個', '野菜/三つ葉 少々', '肉/鶏もも肉 600 g', '肉/豚肉 250 g', '卵/卵 6 個']);
    const onion = list.groups[0].lines[0];
    expect(onion.sources.map((s) => `${s.dishName}×${s.scale} ${s.qty}`)).toEqual(['親子丼×2 1 個', '生姜焼き×1 1/2 個']);
  });

  it('単位が違えば別の行。売り場が無い食材は「その他」', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-14', 'dinner', 'd_pork'));
    d.meals.push(meal('2026-12-16', 'dinner', 'd_pork2'));
    expect(names(buildShopping(d, W))).toEqual(['野菜/玉ねぎ 1/2 個', '肉/豚肉 250 g', '肉/豚肉 1 パック', 'その他/謎の食材 1 個']);
  });

  it('対象期間の外の献立は入らない', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-11', 'dinner', 'd_pork')); // 前の週の金曜
    d.meals.push(meal('2026-12-19', 'dinner', 'd_pork')); // 次の週の土曜
    expect(buildShopping(d, W).total).toBe(0);
    d.settings.push({ key: `next_sat:${W}`, value: 'TRUE' });
    expect(buildShopping(d, W).total).toBe(2);
  });

  it('手で変えた日の朝食は、いつもの朝食ではなく実際の行を使う', () => {
    const d = fixture();
    d.settings.push({ key: 'breakfast_custom:2026-12-13', value: 'TRUE' }); // 日曜は朝食なし
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['卵/卵 12 個', '米/米 6 合']);
  });

  it('チェックは週＋食材＋単位で効き、チェック済みは売り場の末尾', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-13', 'dinner', 'd_oyako'));
    d.checks.push({ key: `${W}|i_onion|個`, week: W, ingredient_id: 'i_onion', unit: '個', checked: 'TRUE' });
    d.checks.push({ key: `2026-12-05|i_chicken|g`, week: '2026-12-05', ingredient_id: 'i_chicken', unit: 'g', checked: 'TRUE' });
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['野菜/三つ葉 少々', '野菜/玉ねぎ 1/2 個 ✓', '肉/鶏もも肉 300 g', '卵/卵 3 個']);
    expect(list.remaining).toBe(3);
    expect(list.total).toBe(4);
  });

  it('手で追加した物は同じ売り場に混ざる。その週の分だけ', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.extras.push({ id: 'x1', week: W, name: 'ベビー用ヨーグルト', qty: '2', unit: '個', section: '乳製品', ingredient_id: '', checked: 'FALSE' });
    d.extras.push({ id: 'x2', week: W, name: '電池', qty: '', unit: '', section: '', ingredient_id: '', checked: 'TRUE' });
    d.extras.push({ id: 'x3', week: '2026-12-19', name: '別の週', qty: '', unit: '', section: '乳製品', ingredient_id: '', checked: 'FALSE' });
    expect(names(buildShopping(d, W))).toEqual(['乳製品/ベビー用ヨーグルト 2 個', 'その他/電池  ✓']);
  });

  it('単位なしの「少々」は、同じ食材のほかの行にまとめる', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.dishes.push({ id: 'd_a', name: 'A', url: '', memo: '', archived: 'FALSE' }, { id: 'd_b', name: 'B', url: '', memo: '', archived: 'FALSE' });
    d.dish_items.push(
      { id: 'a1', dish_id: 'd_a', ingredient_id: 'i_mitsuba', qty: '1', unit: '束', sort: '1' },
      { id: 'b1', dish_id: 'd_b', ingredient_id: 'i_mitsuba', qty: '適量', unit: '', sort: '1' },
    );
    d.meals.push(meal('2026-12-13', 'dinner', 'd_b'));
    d.meals.push(meal('2026-12-14', 'dinner', 'd_a'));
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['野菜/三つ葉 1 束＋適量']);
    expect(list.groups[0].lines[0].sources.map((s) => s.dishName)).toEqual(['B', 'A']);
  });

  it('材料が無い料理は名前を返す（重複なし）', () => {
    const d = fixture();
    d.dishes.push({ id: 'd_none', name: 'ロールキャベツ', url: '', memo: '', archived: 'FALSE' });
    d.meals.push(meal('2026-12-13', 'dinner', 'd_none'));
    d.meals.push(meal('2026-12-14', 'dinner', 'd_none'));
    d.meals.push(meal('2026-12-20', 'dinner', 'd_none')); // 期間外
    expect(buildShopping(d, W).noItemDishes).toEqual(['ロールキャベツ']);
    expect(buildShopping(fixture(), W).noItemDishes).toEqual([]);
  });

  it('毎週買う物は毎週のリストに入り、チェックはその週だけ。古い「今週は買わない」（SKIP）は家にあるに出て数に入らない', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.settings.push({
      key: 'regulars',
      value: JSON.stringify([
        { id: 'r1', name: 'おむつ', qty: '1', unit: 'パック', section: '日用品' },
        { id: 'r2', name: '牛乳', qty: '2', unit: '本', section: '乳製品' },
        { id: 'r3', name: '電池', qty: '', unit: '', section: '' },
      ]),
    });
    expect(names(buildShopping(d, W))).toEqual(['日用品/おむつ 1 パック', '乳製品/牛乳 2 本', 'その他/電池 ']);
    d.checks.push({ key: `${W}|r1|`, week: W, ingredient_id: 'r1', unit: '', checked: 'TRUE' });
    d.checks.push({ key: `${W}|r2|`, week: W, ingredient_id: 'r2', unit: '', checked: 'SKIP' });
    const list = buildShopping(d, W);
    expect(list.groups.flatMap((g) => g.lines.map((l) => [l.name, l.checked]))).toEqual([
      ['おむつ', true],
      ['電池', false],
    ]);
    expect(list.haveLines.map((l) => [l.name, l.have, l.qty])).toEqual([['牛乳', 'ALL', '2 本']]);
    expect(list.total).toBe(2);
    expect(list.remaining).toBe(1);
    // 次の週はまっさら
    expect(buildShopping(d, '2026-12-19').remaining).toBe(3);
  });

  it('家にある分：卵 14 個のうち 4 個ある → 買うのは 10 個、家にあるに 4 個。数は買う側で 1 品', () => {
    const d = fixture();
    const key = `${W}|i_egg|個`;
    d.checks.push({ key, week: W, ingredient_id: 'i_egg', unit: '個', checked: 'FALSE', have: '4' });
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['卵/卵 10 個', '米/米 7 合']);
    const egg = list.groups.flatMap((g) => g.lines).find((l) => l.name === '卵')!;
    expect([egg.fullQty, egg.haveQty, egg.countable]).toEqual(['14 個', '4 個', true]);
    expect(list.haveLines.map((l) => [l.name, l.section, l.qty, l.have])).toEqual([['卵', '卵', '4 個', '4']]);
    expect([list.total, list.remaining]).toEqual([2, 2]);
  });

  it('家にある分が必要な分以上、または「全部」なら、買う側から消えて家にあるだけに出る', () => {
    const d = fixture();
    d.checks.push({ key: `${W}|i_egg|個`, week: W, ingredient_id: 'i_egg', unit: '個', checked: 'FALSE', have: '20' });
    d.checks.push({ key: `${W}|i_rice|合`, week: W, ingredient_id: 'i_rice', unit: '合', checked: 'FALSE', have: 'ALL' });
    const list = buildShopping(d, W);
    expect(names(list)).toEqual([]);
    expect(list.haveLines.map((l) => [l.name, l.qty, l.have])).toEqual([
      ['卵', '14 個', 'ALL'],
      ['米', '7 合', 'ALL'],
    ]);
    expect(list.total).toBe(0);
  });

  it('「少々」が混ざる物は、数字の分だけ家にあるにでき、少々は買う側に残る。手で追加した物も家にあるにできる', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-14', 'dinner', 'd_oyako'));
    d.dish_items.push({ id: 'z1', dish_id: 'd_oyako', ingredient_id: 'i_onion', qty: '少々', unit: '', sort: '9' });
    d.checks.push({ key: `${W}|i_onion|個`, week: W, ingredient_id: 'i_onion', unit: '個', checked: 'FALSE', have: '1' });
    d.extras.push({ id: 'x1', week: W, name: '牛乳', qty: '2', unit: '本', section: '乳製品', ingredient_id: '', checked: 'FALSE' });
    d.checks.push({ key: `${W}|x1|`, week: W, ingredient_id: 'x1', unit: '', checked: 'FALSE', have: '1' });
    const list = buildShopping(d, W);
    expect(names(list)).toContain('野菜/玉ねぎ 少々');
    expect(names(list)).toContain('乳製品/牛乳 1 本');
    expect(list.haveLines.map((l) => [l.name, l.qty])).toEqual([
      ['玉ねぎ', '1/2 個'],
      ['牛乳', '1 本'],
    ]);
  });

  it('数えない売り場は、設定の並びに関係なく数える売り場の下に出る', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default' && s.key !== 'sections');
    d.settings.push({ key: 'sections', value: 'あったら買いたインパラ,野菜' });
    d.settings.push({ key: 'optional_sections', value: 'あったら買いたインパラ' });
    d.extras.push({ id: 'x1', week: W, name: 'いいチーズ', qty: '', unit: '', section: 'あったら買いたインパラ', ingredient_id: '', checked: 'FALSE' });
    d.extras.push({ id: 'x2', week: W, name: 'にんじん', qty: '', unit: '', section: '野菜', ingredient_id: '', checked: 'FALSE' });
    expect(buildShopping(d, W).groups.map((g) => g.section)).toEqual(['野菜', 'あったら買いたインパラ']);
  });

  it('毎週買う物の設定が壊れていても落ちない', () => {
    const d = fixture();
    d.settings.push({ key: 'regulars', value: '{壊れた' });
    expect(() => buildShopping(d, W)).not.toThrow();
  });

  it('残り物は買い物リストに入らない（材料なしの注意にも出さない）', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-13', 'dinner', 'd_pork', '2'));
    d.meals.push({ ...meal('2026-12-14', 'lunch', 'd_pork'), leftover: 'TRUE' });
    d.dishes.push({ id: 'd_none', name: '材料なし', url: '', memo: '', archived: 'FALSE' });
    d.meals.push({ ...meal('2026-12-15', 'lunch', 'd_none'), leftover: 'TRUE' });
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['野菜/玉ねぎ 1 個', '肉/豚肉 500 g']);
    expect(list.groups[0].lines[0].sources).toHaveLength(1);
    expect(list.noItemDishes).toEqual([]);
  });

  it('外食の枠は買い物リストに入らない（材料なしの注意にも出さない）', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default');
    d.meals.push(meal('2026-12-13', 'dinner', 'd_pork'));
    d.meals.push({ ...meal('2026-12-14', 'dinner', ''), eatout: 'TRUE', note: '〇〇食堂' });
    const list = buildShopping(d, W);
    expect(names(list)).toEqual(['野菜/玉ねぎ 1/2 個', '肉/豚肉 250 g']);
    expect(list.noItemDishes).toEqual([]);
  });

  it('「数えない」売り場の物は表示するが、残り・全体の品数に数えない', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'breakfast_default' && s.key !== 'sections');
    d.settings.push({ key: 'sections', value: '野菜,イオン２階,あったら買いたインパラ' });
    d.settings.push({ key: 'optional_sections', value: 'あったら買いたインパラ' });
    d.extras.push({ id: 'x1', week: W, name: 'いいチーズ', qty: '', unit: '', section: 'あったら買いたインパラ', ingredient_id: '', checked: 'FALSE' });
    d.extras.push({ id: 'x2', week: W, name: '靴下', qty: '', unit: '', section: 'イオン２階', ingredient_id: '', checked: 'FALSE' });
    d.extras.push({ id: 'x3', week: W, name: 'にんじん', qty: '', unit: '', section: '野菜', ingredient_id: '', checked: 'TRUE' });
    const list = buildShopping(d, W);
    expect(list.groups.map((g) => [g.section, g.optional])).toEqual([
      ['野菜', false],
      ['イオン２階', false],
      ['あったら買いたインパラ', true],
    ]);
    expect([list.remaining, list.total]).toEqual([1, 2]);
  });

  it('売り場の順番は設定に従う', () => {
    const d = fixture();
    d.settings = d.settings.filter((s) => s.key !== 'sections');
    d.settings.push({ key: 'sections', value: '米,卵' });
    expect(buildShopping(d, W).groups.map((g) => g.section)).toEqual(['米', '卵']);
  });
});
