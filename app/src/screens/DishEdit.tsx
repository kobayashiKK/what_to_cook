import { useState } from 'react';
import { IngredientPicker } from '../components/IngredientPicker';
import { Dialog } from '../components/Sheet';
import { deleteOrArchiveDish, moveItem, saveDish, type ItemDraft } from '../lib/actions';
import { dishInUse } from '../lib/model';
import { upsert, useStore } from '../lib/store';
import { isTrue } from '../lib/types';

/** 料理の編集（S6）。下書きを「完了」で未保存の変更に積み、ヘッダーの「保存」でスプレッドシートに送る */
export function DishEdit({ id, onDone }: { id: string | null; onDone: () => void }) {
  const { data } = useStore();
  const dish = id ? data.dishes.find((d) => d.id === id) : undefined;
  const [name, setName] = useState(dish?.name ?? '');
  const [url, setUrl] = useState(dish?.url ?? '');
  const [memo, setMemo] = useState(dish?.memo ?? '');
  const [items, setItems] = useState<ItemDraft[]>(() =>
    data.dish_items
      .filter((i) => i.dish_id === id)
      .sort((a, b) => Number(a.sort) - Number(b.sort))
      .map((i) => ({ id: i.id, ingredient_id: i.ingredient_id, qty: i.qty, unit: i.unit })),
  );
  const [picking, setPicking] = useState<number | null>(null); // 何行目の食材を選んでいるか（-1 は新しい行）
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const ing = (iid: string) => data.ingredients.find((i) => i.id === iid);
  const inUse = dish ? dishInUse(data, dish.id) : false;

  const original = JSON.stringify({ n: dish?.name ?? '', u: dish?.url ?? '', m: dish?.memo ?? '', i: data.dish_items.filter((i) => i.dish_id === id).sort((a, b) => Number(a.sort) - Number(b.sort)).map((i) => [i.ingredient_id, i.qty, i.unit]) });
  const current = JSON.stringify({ n: name, u: url, m: memo, i: items.map((i) => [i.ingredient_id, i.qty, i.unit]) });
  const dirty = original !== current;

  function done() {
    if (!name.trim()) return;
    if (dirty) saveDish({ id: dish?.id, name: name.trim(), url: url.trim(), memo: memo.trim(), archived: dish?.archived ?? 'FALSE' }, items.filter((i) => i.ingredient_id));
    onDone();
  }

  const setItem = (i: number, patch: Partial<ItemDraft>) => setItems(items.map((it, k) => (k === i ? { ...it, ...patch } : it)));

  return (
    <>
      <header className="hdr">
        <button className="btn ghost" onClick={() => (dirty ? setConfirmLeave(true) : onDone())}>
          ‹ 戻る
        </button>
        <h1 style={{ textAlign: 'center' }}>{dish ? '料理の編集' : '新しい料理'}</h1>
        <button className="btn primary" disabled={!name.trim()} onClick={done}>
          完了
        </button>
      </header>
      <main className="content">
        <div className="field">
          <label>料理名</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例：親子丼" />
        </div>
        <div className="field">
          <label>レシピ URL（任意）</label>
          <input className="input" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          {/^https?:\/\//.test(url.trim()) && (
            <a className="link" href={url.trim()} target="_blank" rel="noopener noreferrer">
              レシピを開く ↗
            </a>
          )}
        </div>
        <div className="field">
          <label>メモ（任意）</label>
          <textarea className="input" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>
        <div className="field">
          <label>材料（1 回に作る量）</label>
          {items.map((it, i) => {
            const g = ing(it.ingredient_id);
            return (
              <div className="ing" key={it.id ?? `new${i}`}>
                <span className="ord">
                  <button aria-label="上へ" disabled={i === 0} onClick={() => setItems(moveItem(items, i, -1))}>
                    ▲
                  </button>
                  <button aria-label="下へ" disabled={i === items.length - 1} onClick={() => setItems(moveItem(items, i, 1))}>
                    ▼
                  </button>
                </span>
                <button className="input namebtn" onClick={() => setPicking(i)}>
                  {g?.name ?? '（食材を選ぶ）'}
                  {g && isTrue(g.seasoning) && <span className="seas">調味料</span>}
                </button>
                <input className="input" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.value })} placeholder="分量" />
                <input className="input" value={it.unit} onChange={(e) => setItem(i, { unit: e.target.value })} placeholder="単位" />
                <button className="x" aria-label="この材料を消す" onClick={() => setItems(items.filter((_, k) => k !== i))}>
                  ✕
                </button>
              </div>
            );
          })}
          <button className="btn" style={{ marginTop: 4 }} onClick={() => setPicking(-1)}>
            ＋ 材料を追加
          </button>
          <p className="note">家族で食べる 1 回分の量を入れます（人数の設定はありません）。多めに作る日は献立で倍率を付けます。「調味料」の食材は買い物リストに出ません。分量は 300・1.5・1/2 のような数字か、少々などの文字で入力します。</p>
        </div>
        {dish && !isTrue(dish.archived) && (
          <button className="danger-link" onClick={() => setConfirmDelete(true)}>
            {inUse ? 'この料理を使わないようにする' : 'この料理を削除する'}
          </button>
        )}
        {dish && isTrue(dish.archived) && (
          <button className="btn block" onClick={() => (upsert('dishes', { ...dish, archived: 'FALSE' }), onDone())}>
            また使うようにする
          </button>
        )}
      </main>

      {picking !== null && (
        <IngredientPicker
          onClose={() => setPicking(null)}
          onPick={(g) => {
            if (picking === -1) setItems([...items, { ingredient_id: g.id, qty: '', unit: g.unit }]);
            else setItem(picking, { ingredient_id: g.id, unit: items[picking].unit || g.unit });
            setPicking(null);
          }}
        />
      )}
      {confirmDelete && dish && (
        <Dialog title={inUse ? '使わないようにしますか？' : '削除しますか？'}>
          <p className="note">{inUse ? '献立で使われているので削除はできません。料理の候補に出なくなります（過去の献立には残ります）。' : `「${dish.name}」を削除します。`}</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn block" onClick={() => setConfirmDelete(false)}>
              やめる
            </button>
            <button
              className="btn primary block"
              onClick={() => {
                deleteOrArchiveDish(dish, inUse);
                onDone();
              }}
            >
              {inUse ? '使わない' : '削除'}
            </button>
          </div>
        </Dialog>
      )}
      {confirmLeave && (
        <Dialog title="変更を捨てますか？">
          <p className="note">「完了」を押していない変更があります。</p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn block" onClick={() => setConfirmLeave(false)}>
              編集を続ける
            </button>
            <button className="btn danger block" onClick={onDone}>
              捨てて戻る
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
