import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setDayNote, setShopDone, moveItem, saveDish, stopCarry, moveToNextWeek, undoMoveToNextWeek, removeExtra, addExtra, addEatout, addFrozen, addMeal, restoreDinner, setDinnerDefault, setMealNote, addWish, setEatoutPlace, removeMeal, removeWish, restoreBreakfast, setMealLeftover, setMealScale, setHave, setRegulars, setSections, shiftDinners, toggleLine, unplanWish } from './actions';
import { demoHandle } from './demo';
import { fixture } from './fixtures';
import { startTab, dinnerAlertWeek, undecidedDinners, dayNote, isShopDone, recipeLines, dishInUse, lastUsed, optionalSections, sections, slotEntries, visibleWishes, wishStatus } from './model';
import { buildShopping } from './shopping';
import * as store from './store';
import { describePending } from './pending';

const D = '2026-12-14';

beforeEach(() => {
  localStorage.clear();
  store.__resetForTest({ server: fixture() });
});

describe('いつもの朝食（§5.2）', () => {
  it('手で変えていない日は、いつもの朝食を表示し、シートには書かない', () => {
    const e = slotEntries(store.getState().data, D, 'breakfast');
    expect(e.map((x) => x.dish_id)).toEqual(['d_rice', 'd_egg']);
    expect(e.every((x) => x.isDefault)).toBe(true);
    expect(store.getState().data.meals).toHaveLength(0);
  });

  it('朝に料理を足すと、いつもの朝食を書き出してから足し、手で変えた印を付ける', () => {
    addMeal(D, 'breakfast', 'd_oyako', 1);
    const s = store.getState();
    expect(slotEntries(s.data, D, 'breakfast').map((x) => x.dish_id)).toEqual(['d_rice', 'd_egg', 'd_oyako']);
    expect(s.data.meals.filter((m) => m.date === D)).toHaveLength(3);
    expect(s.data.settings.find((x) => x.key === `breakfast_custom:${D}`)?.value).toBe('TRUE');
    // 1 回の操作で、行 3 つ＋設定 1 つが未保存になる
    expect(Object.keys(s.pending)).toHaveLength(4);
  });

  it('いつもの朝食の 1 品を外すと、残りの 1 品だけになる', () => {
    removeMeal(D, 'breakfast', 1);
    expect(slotEntries(store.getState().data, D, 'breakfast').map((x) => x.dish_id)).toEqual(['d_rice']);
  });

  it('全部外すと朝食なし（いつもの朝食は出ない）', () => {
    removeMeal(D, 'breakfast', 0);
    removeMeal(D, 'breakfast', 0);
    expect(slotEntries(store.getState().data, D, 'breakfast')).toEqual([]);
  });

  it('倍率を変えられる', () => {
    setMealScale(D, 'breakfast', 0, 2);
    expect(slotEntries(store.getState().data, D, 'breakfast')[0].scale).toBe(2);
  });

  it('「いつもの朝食に戻す」で元に戻り、未保存の変更も消える（保存前なら）', () => {
    addMeal(D, 'breakfast', 'd_oyako', 1);
    restoreBreakfast(D);
    const s = store.getState();
    expect(slotEntries(s.data, D, 'breakfast').every((x) => x.isDefault)).toBe(true);
    expect(Object.keys(s.pending)).toHaveLength(0);
  });
});

describe('保存と競合（デモの疑似サーバーで）', () => {
  beforeEach(async () => {
    vi.useRealTimers();
    // 疑似サーバーを用意して、その内容で store を始める
    await demoHandle({ action: 'ping' });
    const res = await demoHandle({ action: 'getAll', from: '2000-01-01', to: '2100-01-01' });
    if (!res.ok) throw new Error();
    store.__resetForTest({ server: { ...fixture(), ...res.data } as never, conn: { url: 'demo', token: '', name: 'A' } });
  });

  it('保存すると未保存が空になり、updated_at と updated_by が付く', async () => {
    const dish = store.getState().data.dishes[0];
    const id = addMeal(D, 'dinner', dish.id, 1);
    expect(await store.save()).toBe(true);
    const s = store.getState();
    expect(Object.keys(s.pending)).toHaveLength(0);
    // デモの見本は今日の週に入るので、日付ではなく id で探す
    const m = s.server.meals.find((x) => x.id === id)!;
    expect(m.updated_by).toBe('A');
    expect(m.updated_at).toBeTruthy();
  });

  it('もう 1 人が先に同じ行を変えていたら競合。上書きも、載せ直しもできる', async () => {
    const dish = store.getState().data.dishes[0];
    // もう 1 人が料理名を変える
    await demoHandle({ action: 'save', user: 'B', changes: [{ sheet: 'dishes', op: 'upsert', key: dish.id, row: { name: 'Bの名前' }, base_updated_at: dish.updated_at }] });
    await new Promise((r) => setTimeout(r, 5));
    store.upsert('dishes', { ...dish, name: 'Aの名前' });
    expect(await store.save()).toBe(false);
    expect(store.getState().conflicts?.[0].key).toBe(dish.id);

    await store.resolveByReload();
    expect(store.getState().conflicts).toBeNull();
    expect(store.getState().data.dishes.find((d) => d.id === dish.id)?.name).toBe('Aの名前'); // 自分の変更は残る
    expect(await store.save()).toBe(true);
    expect(store.getState().server.dishes.find((d) => d.id === dish.id)?.name).toBe('Aの名前');
  });

  it('チェックは自動では保存しない。保存を押すと送られ、競合は判定しない', async () => {
    vi.useFakeTimers();
    const W = '2026-12-12';
    const list = buildShopping(store.getState().data, W);
    const first = list.groups[0].lines[0];
    toggleLine(W, first);
    setHave(W, first, 'ALL');
    expect(Object.keys(store.getState().pending)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10000);
    vi.useRealTimers();
    expect(Object.keys(store.getState().pending)).toHaveLength(1);
    // もう 1 人が先に同じチェックを保存していても、競合にしない
    const key = Object.values(store.getState().pending)[0].key;
    await demoHandle({ action: 'save', user: 'B', changes: [{ sheet: 'checks', op: 'upsert', key, row: { key, week: W, ingredient_id: first.ingredient_id, unit: first.unit, checked: 'FALSE' } }] });
    expect(await store.save()).toBe(true);
    expect(store.getState().conflicts).toBeNull();
    const c = store.getState().server.checks.find((x) => x.key === key)!;
    expect([c.checked, c.have]).toEqual(['TRUE', 'ALL']);
  });
});

describe('食べたいもの', () => {
  const T = '2026-12-14';
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 14, 10, 0));
  });

  it('追加するとまだ予定なしに出る', () => {
    addWish('d_oyako', '辛め');
    const { open, planned } = visibleWishes(store.getState().data, T);
    expect(open.map((w) => [w.dish_id, w.memo])).toEqual([['d_oyako', '辛め']]);
    expect(planned).toEqual([]);
    vi.useRealTimers();
  });

  it('献立に入れると予定ありになり、献立の行と結びつく', () => {
    const wid = addWish('d_oyako');
    const mid = addMeal('2026-12-16', 'dinner', 'd_oyako', 2, { wishId: wid });
    const s = store.getState();
    const w = s.data.wishes.find((x) => x.id === wid)!;
    expect(w.meal_id).toBe(mid);
    expect(w.planned_date).toBe('2026-12-16');
    expect(wishStatus(w, T)).toBe('planned');
    expect(visibleWishes(s.data, T).open).toHaveLength(0);
    expect(slotEntries(s.data, '2026-12-16', 'dinner')[0].scale).toBe(2);
    vi.useRealTimers();
  });

  it('予定の日が過ぎたら表示しない（当日はまだ出る）', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-14', 'dinner', 'd_oyako', 1, { wishId: wid });
    const w = store.getState().data.wishes.find((x) => x.id === wid)!;
    expect(wishStatus(w, '2026-12-14')).toBe('planned');
    expect(wishStatus(w, '2026-12-15')).toBe('done');
    expect(visibleWishes(store.getState().data, '2026-12-15')).toEqual({ open: [], planned: [] });
    vi.useRealTimers();
  });

  it('献立から外すと、まだ予定なしに戻る', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-16', 'dinner', 'd_oyako', 1, { wishId: wid });
    removeMeal('2026-12-16', 'dinner', 0);
    const s = store.getState();
    expect(s.data.meals).toHaveLength(0);
    expect(visibleWishes(s.data, T).open.map((w) => w.id)).toEqual([wid]);
    vi.useRealTimers();
  });

  it('予定を取り消すと、献立から外れて予定なしに戻る', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-16', 'dinner', 'd_oyako', 1, { wishId: wid });
    unplanWish(store.getState().data.wishes.find((x) => x.id === wid)!);
    const s = store.getState();
    expect(s.data.meals).toHaveLength(0);
    expect(wishStatus(s.data.wishes[0], T)).toBe('open');
    vi.useRealTimers();
  });

  it('朝食に入れたあと「いつもの朝食に戻す」と、予定なしに戻る', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-16', 'breakfast', 'd_oyako', 1, { wishId: wid });
    restoreBreakfast('2026-12-16');
    expect(wishStatus(store.getState().data.wishes[0], T)).toBe('open');
    vi.useRealTimers();
  });

  it('食べたいものを消しても、献立はそのまま', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-16', 'dinner', 'd_oyako', 1, { wishId: wid });
    removeWish(wid);
    const s = store.getState();
    expect(s.data.wishes).toHaveLength(0);
    expect(s.data.meals).toHaveLength(1);
    vi.useRealTimers();
  });

  it('食べたいものに入っている料理は「使われている」扱い（削除ではなく使わないにする）', () => {
    addWish('d_pork2');
    expect(dishInUse(store.getState().data, 'd_pork2')).toBe(true);
    vi.useRealTimers();
  });
});

describe('毎週買う物', () => {
  const W = '2026-12-12';
  it('チェック → 外す、全部家にある → 家にあるに移り、取り消すと買う側に戻る（チェックは残る）', () => {
    setRegulars([{ id: 'r1', name: 'おむつ', qty: '1', unit: 'パック', section: '日用品' }]);
    const list = () => buildShopping(store.getState().data, W);
    const line = () => list().groups.flatMap((g) => g.lines).find((l) => l.kind === 'regular');
    toggleLine(W, line()!);
    expect(line()!.checked).toBe(true);
    toggleLine(W, line()!);
    expect(line()!.checked).toBe(false);
    setHave(W, line()!, 'ALL');
    expect(line()).toBeUndefined();
    expect(list().haveLines.map((l) => l.name)).toEqual(['おむつ']);
    setHave(W, list().haveLines[0], '');
    expect(line()!.have).toBe('');
  });

  it('古い「今週は買わない」（SKIP）から家にある分を入れ直すと SKIP は消える', () => {
    setRegulars([{ id: 'r1', name: '牛乳', qty: '2', unit: '本', section: '乳製品' }]);
    store.upsert('checks', { key: `${W}|r1|`, week: W, ingredient_id: 'r1', unit: '', checked: 'SKIP' });
    const l = buildShopping(store.getState().data, W).haveLines[0];
    setHave(W, l, '1');
    const c = store.getState().data.checks.find((x) => x.key === `${W}|r1|`)!;
    expect([c.checked, c.have]).toEqual(['FALSE', '1']);
  });
});

describe('残り物', () => {
  const W = '2026-12-12';
  const shopTotal = () => buildShopping(store.getState().data, W).groups.flatMap((g) => g.lines).filter((l) => l.kind === 'auto');
  beforeEach(() => {
    store.upsert('settings', { key: 'breakfast_default', value: '' });
  });

  it('残り物として置くと倍率なしで印が付き、買い物リストは増えない', () => {
    addMeal('2026-12-13', 'dinner', 'd_pork', 2);
    const before = JSON.stringify(shopTotal().map((l) => [l.name, l.qty]));
    addMeal('2026-12-14', 'lunch', 'd_pork', 2, { leftover: true });
    const e = slotEntries(store.getState().data, '2026-12-14', 'lunch')[0];
    expect([e.leftover, e.scale]).toEqual([true, 1]);
    expect(JSON.stringify(shopTotal().map((l) => [l.name, l.qty]))).toBe(before);
  });

  it('残り物 ⇄ 作る料理を切り替えると、買い物リストに入る／外れる', () => {
    addMeal('2026-12-14', 'lunch', 'd_pork', 1, { leftover: true });
    expect(shopTotal()).toHaveLength(0);
    setMealLeftover('2026-12-14', 'lunch', 0, false);
    expect(shopTotal().map((l) => l.name)).toEqual(['玉ねぎ', '豚肉']);
    setMealLeftover('2026-12-14', 'lunch', 0, true);
    expect(shopTotal()).toHaveLength(0);
  });

  it('朝食に残り物を置いても、いつもの朝食はそのまま行になって買い物に入る', () => {
    store.upsert('settings', { key: 'breakfast_default', value: 'd_egg:1' });
    addMeal('2026-12-14', 'breakfast', 'd_pork', 1, { leftover: true });
    const es = slotEntries(store.getState().data, '2026-12-14', 'breakfast');
    expect(es.map((e) => [e.dish_id, e.leftover])).toEqual([
      ['d_egg', false],
      ['d_pork', true],
    ]);
  });

  it('「最近作った日」に残り物は数えない', () => {
    addMeal('2026-12-10', 'dinner', 'd_pork', 1);
    addMeal('2026-12-11', 'lunch', 'd_pork', 1, { leftover: true });
    expect(lastUsed(store.getState().data, '2026-12-14').get('d_pork')).toBe('2026-12-10');
  });
});

describe('夕食を 1 日ずつ後ろへ（作れなかった日）', () => {
  // 週：12/12（土）〜 12/18（金）
  const dinners = () => {
    const out: Record<string, string> = {};
    for (const m of store.getState().data.meals.filter((x) => x.slot === 'dinner').sort((a, b) => a.date.localeCompare(b.date) || Number(a.sort) - Number(b.sort))) {
      out[m.date] = (out[m.date] ? out[m.date] + '+' : '') + (m.eatout === 'TRUE' ? `外食(${m.note})` : m.dish_id) + (m.leftover === 'TRUE' ? '(残)' : '');
    }
    return out;
  };

  it('例：月に作れなかった → 空きの木曜までずれ、金曜はそのまま', () => {
    addMeal('2026-12-14', 'dinner', 'd_oyako', 1); // 月
    addMeal('2026-12-15', 'dinner', 'd_pork', 1); // 火
    addMeal('2026-12-16', 'dinner', 'd_egg', 1); // 水
    addMeal('2026-12-18', 'dinner', 'd_rice', 1); // 金（木は空き）
    shiftDinners('2026-12-14');
    expect(dinners()).toEqual({ '2026-12-15': 'd_oyako', '2026-12-16': 'd_pork', '2026-12-17': 'd_egg', '2026-12-18': 'd_rice' });
  });

  it('空きが無いまま金曜まで続いたら、金曜の分は食べたいものに戻す（食べたいもの由来は予定なしに、残り物は外すだけ）', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-16', 'dinner', 'd_pork', 1); // 水
    addMeal('2026-12-17', 'dinner', 'd_egg', 1); // 木
    addMeal('2026-12-18', 'dinner', 'd_oyako', 1, { wishId: wid }); // 金（食べたいもの由来）
    addMeal('2026-12-18', 'dinner', 'd_rice', 1); // 金（ふつう）
    addMeal('2026-12-18', 'dinner', 'd_pork', 1, { leftover: true }); // 金（残り物）
    shiftDinners('2026-12-16');
    expect(dinners()).toEqual({ '2026-12-17': 'd_pork', '2026-12-18': 'd_egg' });
    const ws = store.getState().data.wishes;
    expect(ws.map((w) => [w.dish_id, w.planned_date]).sort()).toEqual([
      ['d_oyako', ''],
      ['d_rice', ''],
    ]);
  });

  it('同じ日の夕食はまとめて動き、食べたいものの予定日も動く。昼と朝は動かない', () => {
    const wid = addWish('d_oyako');
    addMeal('2026-12-14', 'dinner', 'd_oyako', 1, { wishId: wid });
    addMeal('2026-12-14', 'dinner', 'd_pork', 1, { leftover: true });
    addMeal('2026-12-14', 'lunch', 'd_rice', 1);
    shiftDinners('2026-12-14');
    expect(dinners()).toEqual({ '2026-12-15': 'd_oyako+d_pork(残)' });
    expect(store.getState().data.wishes[0].planned_date).toBe('2026-12-15');
    expect(slotEntries(store.getState().data, '2026-12-14', 'lunch').map((e) => e.dish_id)).toEqual(['d_rice']);
  });

  it('金曜に作れなかった → 金曜の分がそのまま食べたいものに戻る', () => {
    addMeal('2026-12-18', 'dinner', 'd_pork', 1);
    shiftDinners('2026-12-18');
    expect(dinners()).toEqual({});
    expect(store.getState().data.wishes.map((w) => w.dish_id)).toEqual(['d_pork']);
  });

  it('次の週の土曜には出さない（土曜は次の週の始まり）', () => {
    addMeal('2026-12-17', 'dinner', 'd_pork', 1);
    addMeal('2026-12-18', 'dinner', 'd_egg', 1);
    addMeal('2026-12-19', 'dinner', 'd_rice', 1); // 次の週の土曜
    shiftDinners('2026-12-17');
    expect(dinners()).toEqual({ '2026-12-18': 'd_pork', '2026-12-19': 'd_rice' });
  });

  it('外食の日は動かさず飛ばす。外食しか無い日は何もしない', () => {
    addMeal('2026-12-14', 'dinner', 'd_oyako', 1); // 月
    addEatout('2026-12-15', 'dinner', '実家'); // 火（外食）
    addMeal('2026-12-16', 'dinner', 'd_pork', 1); // 水
    shiftDinners('2026-12-14');
    expect(dinners()).toEqual({ '2026-12-15': '外食(実家)', '2026-12-16': 'd_oyako', '2026-12-17': 'd_pork' });
    shiftDinners('2026-12-15');
    expect(dinners()).toEqual({ '2026-12-15': '外食(実家)', '2026-12-16': 'd_oyako', '2026-12-17': 'd_pork' });
  });

  it('外食と料理が同じ日なら料理だけ動く。金曜の外食の先はあふれる', () => {
    addMeal('2026-12-17', 'dinner', 'd_pork', 1); // 木
    addEatout('2026-12-18', 'dinner', ''); // 金（外食）
    shiftDinners('2026-12-17');
    expect(dinners()).toEqual({ '2026-12-18': '外食()' });
    expect(store.getState().data.wishes.map((w) => w.dish_id)).toEqual(['d_pork']);
  });

  it('夕食が空の日は何もしない', () => {
    addMeal('2026-12-15', 'dinner', 'd_pork', 1);
    shiftDinners('2026-12-14');
    expect(dinners()).toEqual({ '2026-12-15': 'd_pork' });
  });
});

describe('外食の枠', () => {
  it('材料なしで置け、場所をあとから変えられる。朝食に置くといつもの朝食は手で変えた朝食になる', () => {
    addEatout('2026-12-14', 'dinner', ' 〇〇食堂 ');
    const e = slotEntries(store.getState().data, '2026-12-14', 'dinner');
    expect(e.map((x) => [x.dish_id, x.eatout, x.note])).toEqual([['', true, '〇〇食堂']]);
    setEatoutPlace('2026-12-14', 'dinner', 0, '実家');
    expect(slotEntries(store.getState().data, '2026-12-14', 'dinner')[0].note).toBe('実家');
    addEatout('2026-12-15', 'breakfast', 'カフェ');
    const b = slotEntries(store.getState().data, '2026-12-15', 'breakfast');
    expect(b.at(-1)?.eatout).toBe(true);
    expect(b.every((x) => !x.isDefault)).toBe(true);
  });
});

describe('いつもの夕食（ごはん）', () => {
  // fixture は dinner_default を空にしているので、ここでは設定を消して「まだ設定していない」状態にする
  const useAutoRice = () => store.__resetForTest({ server: { ...fixture(), settings: fixture().settings.filter((x) => x.key !== 'dinner_default') } });
  const dinner = (date: string) => slotEntries(store.getState().data, date, 'dinner').map((e) => `${e.dish_id || (e.eatout ? '外食' : '冷凍')}${e.isDefault ? '*' : ''}`);

  it('設定していなければ「ごはん」が毎日の夕食に入る（シートには書かない）。置いた料理はその後ろ', () => {
    useAutoRice();
    expect(dinner(D)).toEqual(['d_rice*']);
    addMeal(D, 'dinner', 'd_oyako', 1);
    expect(dinner(D)).toEqual(['d_rice*', 'd_oyako']);
    expect(store.getState().data.meals.map((m) => m.dish_id)).toEqual(['d_oyako']);
    // 昼には入らない
    expect(slotEntries(store.getState().data, D, 'lunch')).toEqual([]);
  });

  it('ごはんをもう手で置いてある夕食には、いつもの夕食のごはんを足さない（買い物も 1 回分）', () => {
    useAutoRice();
    addMeal(D, 'dinner', 'd_oyako', 1);
    addMeal(D, 'dinner', 'd_rice', 1);
    expect(dinner(D)).toEqual(['d_oyako', 'd_rice']);
    // 名前が同じ別の料理（ごはんを 2 つ登録していた）でも重ねない
    store.upsert('dishes', { id: 'd_rice2', name: 'ごはん', url: '', memo: '', archived: 'FALSE' });
    addMeal('2026-12-16', 'dinner', 'd_rice2', 1);
    expect(dinner('2026-12-16')).toEqual(['d_rice2']);
    // 残り物のごはんは別（いつもの夕食は入る）
    addMeal('2026-12-15', 'dinner', 'd_rice', 1, { leftover: true });
    expect(dinner('2026-12-15')).toEqual(['d_rice*', 'd_rice']);
  });

  it('外食の日はごはんを出さない。冷凍食品の日は出す', () => {
    useAutoRice();
    addEatout(D, 'dinner', '');
    expect(dinner(D)).toEqual(['外食']);
    addFrozen('2026-12-15', 'dinner', '');
    expect(dinner('2026-12-15')).toEqual(['d_rice*', '冷凍']);
  });

  it('ごはんを外す・量を変えると、その日だけ手で変えた夕食になり、戻せる', () => {
    useAutoRice();
    addMeal(D, 'dinner', 'd_oyako', 1);
    removeMeal(D, 'dinner', 0);
    expect(dinner(D)).toEqual(['d_oyako']);
    expect(store.getState().data.settings.find((x) => x.key === `dinner_custom:${D}`)?.value).toBe('TRUE');
    expect(dinner('2026-12-15')).toEqual(['d_rice*']);
    restoreDinner(D);
    expect(dinner(D)).toEqual(['d_rice*', 'd_oyako']);
    setMealScale(D, 'dinner', 0, 2);
    const e = slotEntries(store.getState().data, D, 'dinner');
    expect(e.map((x) => [x.dish_id, x.scale, x.isDefault])).toEqual([
      ['d_rice', 2, false],
      ['d_oyako', 1, false],
    ]);
  });

  it('設定で変えられ、空にすると入らない', () => {
    useAutoRice();
    setDinnerDefault([{ dish_id: 'd_egg', scale: 1 }]);
    expect(dinner(D)).toEqual(['d_egg*']);
    setDinnerDefault([]);
    expect(dinner(D)).toEqual([]);
    expect(dishInUse(store.getState().data, 'd_rice')).toBe(true); // 朝食で使っている
  });

  it('買い物リストに 7 日分入る', () => {
    useAutoRice();
    setBreakfastNone();
    const list = buildShopping(store.getState().data, '2026-12-12');
    expect(list.groups.flatMap((g) => g.lines).map((l) => `${l.name} ${l.qty}`)).toEqual(['米 7 合']);
  });

  it('「作れなかった」でずらしても、ごはんは動かさない（手で変えた日のごはんも）', () => {
    useAutoRice();
    addMeal(D, 'dinner', 'd_oyako', 1);
    setMealScale(D, 'dinner', 0, 2); // 月は手で変えた日（ごはんが行になる）
    shiftDinners(D);
    expect(dinner(D)).toEqual(['d_rice']);
    expect(dinner('2026-12-15')).toEqual(['d_rice*', 'd_oyako']);
  });
});

function setBreakfastNone() {
  store.upsert('settings', { key: 'breakfast_default', value: '' });
}

describe('冷凍食品の仮置き', () => {
  it('料理なしで置け、メモを変えられる。買い物リストに「冷凍食品 n 食分」として冷凍の売り場に 1 行で入る', () => {
    addFrozen('2026-12-14', 'dinner', ' 餃子 ');
    addFrozen('2026-12-16', 'lunch', '');
    const e = slotEntries(store.getState().data, '2026-12-14', 'dinner');
    expect(e.map((x) => [x.dish_id, x.frozen, x.note])).toEqual([['', true, '餃子']]);
    setMealNote('2026-12-14', 'dinner', 0, 'パスタ');
    setBreakfastNone();
    const list = buildShopping(store.getState().data, '2026-12-12');
    expect(list.groups.map((g) => [g.section, g.lines.map((l) => `${l.name} ${l.qty}`)])).toEqual([['冷凍', ['冷凍食品 2 食分']]]);
    expect(list.groups[0].lines[0].sources.map((s) => `${s.date} ${s.dishName}`)).toEqual(['2026-12-14 冷凍食品（パスタ）', '2026-12-16 冷凍食品']);
    expect(list.noItemDishes).toEqual([]);
  });

  it('家にある分も入れられる（2 食分のうち 1 食分ある → 買うのは 1 食分）', () => {
    addFrozen('2026-12-14', 'dinner', '');
    addFrozen('2026-12-15', 'dinner', '');
    setBreakfastNone();
    const line = buildShopping(store.getState().data, '2026-12-12').groups[0].lines[0];
    setHave('2026-12-12', line, '1');
    const list = buildShopping(store.getState().data, '2026-12-12');
    expect(list.groups[0].lines.map((l) => l.qty)).toEqual(['1 食分']);
    expect(list.haveLines.map((l) => `${l.name} ${l.qty}`)).toEqual(['冷凍食品 1 食分']);
  });

  it('「作れなかった」でずれる。金曜からあふれても食べたいものには戻さない', () => {
    addFrozen('2026-12-17', 'dinner', '');
    addMeal('2026-12-18', 'dinner', 'd_pork', 1);
    shiftDinners('2026-12-17');
    const d = store.getState().data;
    expect(slotEntries(d, '2026-12-18', 'dinner').map((e) => e.frozen)).toEqual([true]);
    expect(d.wishes.map((w) => w.dish_id)).toEqual(['d_pork']);
    addFrozen('2026-12-18', 'dinner', '');
    shiftDinners('2026-12-18');
    expect(store.getState().data.wishes.map((w) => w.dish_id)).toEqual(['d_pork']);
  });
});

describe('献立から見るレシピ', () => {
  it('材料を並び順に、倍率を掛けた分量で出す。文字の分量はそのまま、調味料も出して印を付ける', () => {
    const lines = recipeLines(store.getState().data, 'd_oyako', 2);
    expect(lines.map((l) => `${l.name} ${l.qty}${l.seasoning ? '（調）' : ''}`)).toEqual(['鶏もも肉 600 g', '玉ねぎ 1 個', '卵 6 個', '三つ葉 少々', 'しょうゆ 4 大さじ（調）']);
    expect(recipeLines(store.getState().data, 'd_none', 1)).toEqual([]);
  });
});

describe('起動時のタブ', () => {
  it('平日は献立、土日は買い物。土日でもその週の買い物を完了していれば献立', () => {
    const d = () => store.getState().data;
    expect(startTab(d(), '2026-12-16')).toBe('week'); // 水
    expect(startTab(d(), '2026-12-18')).toBe('week'); // 金
    expect(startTab(d(), '2026-12-19')).toBe('shop'); // 土
    expect(startTab(d(), '2026-12-20')).toBe('shop'); // 日
    setShopDone('2026-12-19', true);
    expect(startTab(d(), '2026-12-19')).toBe('week');
    expect(startTab(d(), '2026-12-20')).toBe('week');
    expect(startTab(d(), '2026-12-26')).toBe('shop'); // 次の土曜は次の週の買い物を見る
  });
});

describe('来週の夕食が未定のアラート', () => {
  it('木・金だけ、次の土曜からの週を見る', () => {
    expect(dinnerAlertWeek('2027-01-06')).toBe(null); // 水
    expect(dinnerAlertWeek('2027-01-07')).toBe('2027-01-09'); // 木
    expect(dinnerAlertWeek('2027-01-08')).toBe('2027-01-09'); // 金
    expect(dinnerAlertWeek('2027-01-09')).toBe(null); // 土
  });
  it('料理・外食・冷凍・残り物を置いた日は決まり。何も無い日、ごはんだけの日は未定', () => {
    const W = '2027-01-09';
    setDinnerDefault([{ dish_id: 'd_rice', scale: 1 }]);
    addMeal(W, 'dinner', 'd_oyako', 1); // 土：料理
    addEatout('2027-01-10', 'dinner', ''); // 日：外食
    addFrozen('2027-01-11', 'dinner', ''); // 月：冷凍
    addMeal('2027-01-12', 'dinner', 'd_oyako', 1, { leftover: true }); // 火：残り物
    addMeal('2027-01-13', 'dinner', 'd_rice', 1); // 水：ごはんを手で置いただけ
    addMeal('2027-01-14', 'lunch', 'd_oyako', 1); // 木：昼だけ（夕食は未定）
    expect(undecidedDinners(store.getState().data, W)).toEqual(['2027-01-13', '2027-01-14', '2027-01-15']);
  });
});

describe('日付のメモ', () => {
  it('書くと day_note:日付 に入り、空白はまとめ、空にすると消える。競合判定はしない', () => {
    setDayNote('2026-12-14', '  在宅勤務\n（午後から） ');
    expect(dayNote(store.getState().data, '2026-12-14')).toBe('在宅勤務 （午後から）');
    expect(dayNote(store.getState().data, '2026-12-15')).toBe('');
    const p = Object.values(store.getState().pending).find((x) => x.key === 'day_note:2026-12-14')!;
    expect(store.isLastWriteWins(p)).toBe(true);
    expect(describePending(p, store.getState().data, store.getState().server)).toContain('のメモ');
    setDayNote('2026-12-14', ' ');
    expect(dayNote(store.getState().data, '2026-12-14')).toBe('');
  });
});

describe('買い物の完了', () => {
  it('完了にすると設定 shop_done:週 が TRUE になり、取り消すと消える。競合判定はしない', () => {
    setShopDone('2026-12-12', true);
    expect(isShopDone(store.getState().data, '2026-12-12')).toBe(true);
    expect(isShopDone(store.getState().data, '2026-12-19')).toBe(false);
    const p = Object.values(store.getState().pending).find((x) => x.key === 'shop_done:2026-12-12')!;
    expect(store.isLastWriteWins(p)).toBe(true);
    expect(describePending(p, store.getState().data, store.getState().server)).toContain('買い物完了');
    setShopDone('2026-12-12', false);
    expect(isShopDone(store.getState().data, '2026-12-12')).toBe(false);
  });
});

describe('材料の並べ替え', () => {
  it('上下に動かして保存すると、その順で sort が振り直され、レシピもその順で出る', () => {
    expect(moveItem(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    const d = store.getState().data;
    const dish = d.dishes.find((x) => x.id === 'd_oyako')!;
    const items = d.dish_items.filter((i) => i.dish_id === 'd_oyako').sort((a, b) => Number(a.sort) - Number(b.sort));
    // 卵（3 番目）を一番上へ
    const moved = moveItem(moveItem(items, 2, -1), 1, -1);
    saveDish(dish, moved);
    expect(recipeLines(store.getState().data, 'd_oyako', 1).map((l) => l.name)).toEqual(['卵', '鶏もも肉', '玉ねぎ', '三つ葉', 'しょうゆ']);
    const rows = store.getState().data.dish_items.filter((i) => i.dish_id === 'd_oyako');
    expect(rows.length).toBe(items.length);
  });
});

describe('買えなかった（次の週へ回す）', () => {
  const W = '2026-12-12';
  const NW = '2026-12-19';
  const shop = (w: string) => buildShopping(store.getState().data, w);
  const find = (w: string, name: string) => shop(w).groups.flatMap((g) => g.lines).find((l) => l.name === name)!;
  beforeEach(() => {
    store.upsert('settings', { key: 'breakfast_default', value: '' });
    addMeal('2026-12-14', 'dinner', 'd_oyako', 1); // 鶏 300 g・玉ねぎ 1/2・卵 3・三つ葉 少々
  });

  it('回すと今週は「次の週へ回した」に移って品数に数えず、次の週に「先週から」の手で追加の行ができる', () => {
    const before = shop(W);
    moveToNextWeek(W, find(W, '鶏もも肉'));
    const now = shop(W);
    expect(now.movedLines.map((l) => `${l.name} ${l.qty}`)).toEqual(['鶏もも肉 300 g']);
    expect(now.groups.flatMap((g) => g.lines).some((l) => l.name === '鶏もも肉')).toBe(false);
    expect(now.total).toBe(before.total - 1);
    expect(now.remaining).toBe(before.remaining - 1);
    const next = find(NW, '鶏もも肉');
    expect([next.kind, next.qty, next.section, next.extra?.from_week, next.extra?.ingredient_id]).toEqual(['extra', '300 g', '肉', W, 'i_chicken']);
  });

  it('家にある分を引いた残りだけを回す。文字の分量はそのまま', () => {
    setHave(W, find(W, '卵'), '1');
    moveToNextWeek(W, find(W, '卵'));
    moveToNextWeek(W, find(W, '三つ葉'));
    expect(shop(W).haveLines.map((l) => `${l.name} ${l.qty}`)).toEqual(['卵 1 個']);
    expect(find(NW, '卵').qty).toBe('2 個');
    expect(find(NW, '三つ葉').qty).toBe('少々');
  });

  it('取り消すと次の週の行が消えて今週の買う物に戻る。次の週の行を消しても戻る', () => {
    moveToNextWeek(W, find(W, '鶏もも肉'));
    undoMoveToNextWeek(shop(W).movedLines[0]);
    expect(shop(W).movedLines).toEqual([]);
    expect(find(W, '鶏もも肉').qty).toBe('300 g');
    expect(shop(NW).groups.flatMap((g) => g.lines)).toEqual([]);
    const id = moveToNextWeek(W, find(W, '玉ねぎ'));
    removeExtra(id);
    expect(shop(W).movedLines).toEqual([]);
    expect(find(W, '玉ねぎ').qty).toBe('1/2 個');
  });

  it('手で追加した物も回せる', () => {
    addExtra(W, { name: 'おしりふき', qty: '2', unit: '個', section: '日用品', ingredient_id: '' });
    moveToNextWeek(W, find(W, 'おしりふき'));
    expect(shop(W).movedLines.map((l) => l.name)).toEqual(['おしりふき']);
    expect(find(NW, 'おしりふき').qty).toBe('2 個');
  });
});

describe('数えない売り場の物は自動で次の週へ引き継ぐ', () => {
  const W = '2026-12-12';
  const shop = (w: string) => buildShopping(store.getState().data, w);
  const all = (w: string) => shop(w).groups.flatMap((g) => g.lines);
  const names = (w: string) => all(w).map((l) => `${l.name}${l.carried ? `(${l.carried})` : ''}`);
  beforeEach(() => {
    store.upsert('settings', { key: 'breakfast_default', value: '' });
    setSections(['野菜', 'あったら買いたインパラ'], ['あったら買いたインパラ']);
    addExtra(W, { name: 'いいチーズ', qty: '1', unit: '個', section: 'あったら買いたインパラ', ingredient_id: '' });
    addExtra(W, { name: 'にんじん', qty: '', unit: '', section: '野菜', ingredient_id: '' });
  });

  it('チェックなしで残ると次の週・その次の週にも出る（数える売り場の物は引き継がない）。品数には数えない', () => {
    expect(names('2026-12-19')).toEqual([`いいチーズ(${W})`]);
    expect(names('2026-12-26')).toEqual([`いいチーズ(${W})`]);
    expect(shop('2026-12-19').total).toBe(0);
    // 前の週には出さない
    expect(names('2026-12-05')).toEqual([]);
  });

  it('もとの週でチェックしたら引き継がない', () => {
    toggleLine(W, all(W).find((l) => l.name === 'いいチーズ')!);
    expect(names('2026-12-19')).toEqual([]);
  });

  it('引き継いだ週でチェックすると、その週はチェック済みで、もとの行は変えず、次の週からは出ない', () => {
    toggleLine('2026-12-19', all('2026-12-19')[0]);
    expect(all('2026-12-19')[0].checked).toBe(true);
    expect(all(W).find((l) => l.name === 'いいチーズ')!.checked).toBe(false);
    expect(names('2026-12-26')).toEqual([]);
    toggleLine('2026-12-19', all('2026-12-19')[0]); // 外すとまた引き継ぐ
    expect(names('2026-12-26')).toEqual([`いいチーズ(${W})`]);
  });

  it('全部家にある・もう探さないにすると次の週から出ない。もう探さないはその週からも消える', () => {
    setHave('2026-12-19', all('2026-12-19')[0], 'ALL');
    expect(names('2026-12-26')).toEqual([]);
    setHave('2026-12-19', shop('2026-12-19').haveLines[0], '');
    stopCarry('2026-12-26', all('2026-12-26')[0]);
    expect(names('2026-12-26')).toEqual([]);
    expect(names('2027-01-02')).toEqual([]);
    expect(names('2026-12-19')).toEqual([`いいチーズ(${W})`]);
  });

  it('8 週を過ぎたら出さない。もとの行を消したら全部の週から消える', () => {
    expect(names('2027-02-06')).toEqual([`いいチーズ(${W})`]); // 8 週後
    expect(names('2027-02-13')).toEqual([]);
    removeExtra(all(W).find((l) => l.name === 'いいチーズ')!.extra!.id);
    expect(names('2026-12-19')).toEqual([]);
  });
});

describe('売り場の設定', () => {
  it('並び順と「数えない」売り場を一緒に保存し、消した売り場は「数えない」からも外す', () => {
    setSections(['野菜', 'イオン２階', 'あったら買いたインパラ'], ['あったら買いたインパラ', '消した売り場']);
    const d = store.getState().data;
    expect(sections(d)).toEqual(['野菜', 'イオン２階', 'あったら買いたインパラ']);
    expect(optionalSections(d)).toEqual(['あったら買いたインパラ']);
    setSections(['野菜'], []);
    expect(optionalSections(store.getState().data)).toEqual([]);
  });
});
