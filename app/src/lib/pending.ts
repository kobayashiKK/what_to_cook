// 保存前の「変更の明細」の文言。

import { mdw } from './dates';
import { regulars } from './model';
import { FROZEN_ID, FROZEN_NAME } from './shopping';
import type { Pending } from './store';
import { SLOT_NAME, type Data, type Slot } from './types';

const SHEET_LABEL: Record<string, string> = {
  ingredients: '食材',
  dishes: '料理',
  dish_items: '料理の材料',
  meals: '献立',
  extras: '買い物（手で追加）',
  checks: '買い物のチェック',
  settings: '設定',
  wishes: '食べたいもの',
};

function find(data: Data, sheet: keyof Data, key: string): Record<string, string> | undefined {
  const k = sheet === 'checks' || sheet === 'settings' ? 'key' : 'id';
  return (data[sheet] as unknown as Record<string, string>[]).find((r) => r[k] === key);
}

export function describePending(p: Pending, data: Data, server: Data): string {
  const verb = p.op === 'delete' ? '削除' : find(server, p.sheet, p.key) ? '変更' : '追加';
  const row = p.row ?? find(server, p.sheet, p.key) ?? {};
  const dishName = (id: string) => data.dishes.find((d) => d.id === id)?.name ?? server.dishes.find((d) => d.id === id)?.name ?? '（料理）';
  let what = '';
  switch (p.sheet) {
    case 'meals':
      what = row.date
        ? `${mdw(row.date)}${SLOT_NAME[row.slot as Slot] ?? ''} ${row.eatout === 'TRUE' ? `外食${row.note ? `（${row.note}）` : ''}` : row.frozen === 'TRUE' ? `冷凍食品${row.note ? `（${row.note}）` : ''}` : dishName(row.dish_id)}${row.leftover === 'TRUE' ? '（残り物）' : ''}`
        : '';
      break;
    case 'dishes':
    case 'ingredients':
    case 'extras':
      what = row.name ?? '';
      break;
    case 'dish_items':
    case 'wishes':
      what = dishName(row.dish_id);
      if (p.sheet === 'wishes' && row.planned_date) what += `（${mdw(row.planned_date)}に予定）`;
      break;
    case 'settings':
      if (p.key.startsWith('breakfast_custom:')) what = `${mdw(p.key.slice(17))}の朝食を手で変更`;
      else if (p.key.startsWith('dinner_custom:')) what = `${mdw(p.key.slice(14))}の夕食を手で変更`;
      else if (p.key.startsWith('day_note:')) what = `${mdw(p.key.slice(9))}のメモ`;
      else if (p.key.startsWith('shop_done:')) what = `${mdw(p.key.slice(10))}の週：買い物完了`;
      else if (p.key.startsWith('next_sat:')) what = `${mdw(p.key.slice(9))}の週：次の土曜分`;
      else if (p.key === 'breakfast_default') what = 'いつもの朝食';
      else if (p.key === 'dinner_default') what = 'いつもの夕食';
      else if (p.key === 'sections') what = '売り場の順番';
      else if (p.key === 'regulars') what = '毎週買う物';
      else if (p.key === 'optional_sections') what = '残りに数えない売り場';
      else what = p.key;
      break;
    case 'checks':
      {
        const name =
          data.ingredients.find((i) => i.id === row.ingredient_id)?.name ??
          data.extras.find((x) => x.id === row.ingredient_id)?.name ??
          regulars(data).find((r) => r.id === row.ingredient_id)?.name ??
          (row.ingredient_id === FROZEN_ID ? FROZEN_NAME : undefined) ??
          '';
        const prev = server.checks.find((c) => c.key === p.key);
        what =
          row.moved !== undefined && row.moved !== (prev?.moved ?? '')
            ? `${row.moved === 'STOP' ? 'もう探さない' : row.moved ? '次の週へ回す' : '次の週へ回したのを取り消す'}：${name}`
            : row.have !== undefined && row.have !== (prev?.have ?? '')
              ? `家にある：${name}`
              : name;
      }
      break;
  }
  return `${SHEET_LABEL[p.sheet]}を${verb}${what ? `：${what}` : ''}`;
}
