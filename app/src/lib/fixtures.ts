// テスト用の小さなデータ。
import { emptyData, type Data, type Meal } from './types';

export function fixture(): Data {
  const d = emptyData();
  const ing = (id: string, name: string, section: string, seasoning = false) =>
    d.ingredients.push({ id, name, section, seasoning: seasoning ? 'TRUE' : 'FALSE', unit: '', archived: 'FALSE', updated_at: 't0' });
  ing('i_onion', '玉ねぎ', '野菜');
  ing('i_chicken', '鶏もも肉', '肉');
  ing('i_egg', '卵', '卵');
  ing('i_rice', '米', '米');
  ing('i_soy', 'しょうゆ', '乾物・缶詰', true);
  ing('i_mitsuba', '三つ葉', '野菜');
  ing('i_pork', '豚肉', '肉');
  ing('i_x', '謎の食材', '存在しない売り場');
  const dish = (id: string, name: string, items: [string, string, string][]) => {
    d.dishes.push({ id, name, url: '', memo: '', archived: 'FALSE', updated_at: 't0' });
    items.forEach(([ingredient_id, qty, unit], i) =>
      d.dish_items.push({ id: `${id}_${i}`, dish_id: id, ingredient_id, qty, unit, sort: String(i + 1), updated_at: 't0' }),
    );
  };
  dish('d_rice', 'ごはん', [['i_rice', '1', '合']]);
  dish('d_egg', '目玉焼き', [['i_egg', '2', '個']]);
  dish('d_oyako', '親子丼', [
    ['i_chicken', '300', 'g'],
    ['i_onion', '1/2', '個'],
    ['i_egg', '3', '個'],
    ['i_mitsuba', '少々', ''],
    ['i_soy', '2', '大さじ'],
  ]);
  dish('d_pork', '生姜焼き', [
    ['i_pork', '250', 'g'],
    ['i_onion', '1/2', '個'],
  ]);
  dish('d_pork2', '豚汁', [
    ['i_pork', '1', 'パック'],
    ['i_x', '1', '個'],
  ]);
  d.settings.push({ key: 'sections', value: '果物,パン,野菜,豆腐,魚,日用品,乾物・缶詰,肉,乳製品,卵,冷凍,菓子,米', updated_at: 't0' });
  d.settings.push({ key: 'breakfast_default', value: 'd_rice:1,d_egg:1', updated_at: 't0' });
  // いつもの夕食は空にしておく（ごはんの自動の既定は個別のテストで確かめる）
  d.settings.push({ key: 'dinner_default', value: '', updated_at: 't0' });
  return d;
}

let n = 0;
export function meal(date: string, slot: Meal['slot'], dish_id: string, scale = ''): Meal {
  n++;
  return { id: `m${n}`, date, slot, dish_id, scale, sort: String(n), updated_at: 't0' };
}
