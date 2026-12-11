import { useMemo, useState } from 'react';
import { saveIngredient } from '../lib/actions';
import { sections } from '../lib/model';
import { useStore } from '../lib/store';
import { isTrue, type Ingredient } from '../lib/types';
import { Sheet } from './Sheet';

/** 食材を選ぶ。無ければその場で作る */
export function IngredientPicker({ onPick, onClose }: { onPick: (ing: Ingredient) => void; onClose: () => void }) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const secs = sections(data);
  const [section, setSection] = useState(secs[0] ?? '');
  const [seasoning, setSeasoning] = useState(false);
  const [unit, setUnit] = useState('');

  const list = useMemo(() => {
    const kw = q.trim();
    return data.ingredients
      .filter((i) => !isTrue(i.archived))
      .filter((i) => !kw || i.name.includes(kw))
      .sort((a, b) => {
        // 前方一致を先に
        const pa = kw && a.name.startsWith(kw) ? 0 : 1;
        const pb = kw && b.name.startsWith(kw) ? 0 : 1;
        return pa - pb || secs.indexOf(a.section) - secs.indexOf(b.section) || a.name.localeCompare(b.name, 'ja');
      });
  }, [data.ingredients, q, secs]);
  const exact = data.ingredients.some((i) => i.name === q.trim());

  function create() {
    const name = q.trim();
    if (!name) return;
    const row = { name, section, seasoning: seasoning ? 'TRUE' : 'FALSE', unit: unit.trim(), archived: 'FALSE' };
    const id = saveIngredient(row);
    onPick({ ...row, id });
  }

  if (creating) {
    return (
      <Sheet title={`新しい食材：${q.trim()}`} onClose={onClose}>
        <div className="field">
          <label>売り場</label>
          <select className="input" value={section} onChange={(e) => setSection(e.target.value)}>
            {secs.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>よく使う単位</label>
          <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="g、個、本 など" />
        </div>
        <div className="field">
          <label className="check">
            <input type="checkbox" checked={seasoning} onChange={(e) => setSeasoning(e.target.checked)} /> 調味料（買い物リストに出さない）
          </label>
        </div>
        <div className="row">
          <button className="btn block" onClick={() => setCreating(false)}>
            戻る
          </button>
          <button className="btn primary block" onClick={create}>
            追加する
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="食材を選ぶ" onClose={onClose}>
      <input className="search" placeholder="🔍 食材名で探す・新しく作る" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="picklist">
        {q.trim() && !exact && (
          <button className="pick" onClick={() => setCreating(true)}>
            <span>＋「{q.trim()}」を新しい食材として追加</span>
          </button>
        )}
        {list.map((i) => (
          <button key={i.id} className="pick" onClick={() => onPick(i)}>
            <span>
              {i.name}
              {isTrue(i.seasoning) && <span className="seas">調味料</span>}
            </span>
            <small>{i.section}</small>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
