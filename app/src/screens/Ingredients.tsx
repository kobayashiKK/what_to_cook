import { useState } from 'react';
import { Sheet } from '../components/Sheet';
import { deleteOrArchiveIngredient, saveIngredient } from '../lib/actions';
import { ingredientInUse, sections } from '../lib/model';
import { useStore } from '../lib/store';
import { isTrue, OTHER_SECTION, type Ingredient } from '../lib/types';

export function Ingredients({ onBack }: { onBack: () => void }) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null);
  const secs = sections(data);
  const groups = [...secs, OTHER_SECTION]
    .map((s) => ({
      section: s,
      list: data.ingredients
        .filter((i) => (s === OTHER_SECTION ? !secs.includes(i.section) : i.section === s))
        .filter((i) => !q.trim() || i.name.includes(q.trim()))
        .sort((a, b) => Number(isTrue(a.archived)) - Number(isTrue(b.archived)) || a.name.localeCompare(b.name, 'ja')),
    }))
    .filter((g) => g.list.length);

  return (
    <>
      <header className="hdr">
        <button className="btn ghost" onClick={onBack}>
          ‹ 戻る
        </button>
        <h1 style={{ textAlign: 'center' }}>食材マスタ</h1>
        <button className="btn" onClick={() => setEditing('new')}>
          ＋ 追加
        </button>
      </header>
      <main className="content">
        <input className="search" placeholder="🔍 食材名で探す" value={q} onChange={(e) => setQ(e.target.value)} />
        {groups.map((g) => (
          <div key={g.section}>
            <div className="sec">{g.section}</div>
            <div className="group">
              {g.list.map((i) => (
                <button key={i.id} className={`item${isTrue(i.archived) ? ' done' : ''}`} onClick={() => setEditing(i)}>
                  <span className="nm" style={{ textDecoration: 'none' }}>
                    {i.name}
                    {isTrue(i.seasoning) && <span className="seas">調味料</span>}
                    {isTrue(i.archived) && <span className="seas">使わない</span>}
                  </span>
                  <span className="qty">
                    {i.unit} <span className="chev">›</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </main>
      {editing && <IngredientForm ing={editing === 'new' ? undefined : editing} initialName={editing === 'new' ? q.trim() : ''} onClose={() => setEditing(null)} />}
    </>
  );
}

function IngredientForm({ ing, initialName, onClose }: { ing?: Ingredient; initialName: string; onClose: () => void }) {
  const { data } = useStore();
  const secs = sections(data);
  const [name, setName] = useState(ing?.name ?? initialName);
  const [section, setSection] = useState(ing?.section || secs[0] || OTHER_SECTION);
  const [unit, setUnit] = useState(ing?.unit ?? '');
  const [seasoning, setSeasoning] = useState(ing ? isTrue(ing.seasoning) : false);
  const [archived, setArchived] = useState(ing ? isTrue(ing.archived) : false);
  const dup = data.ingredients.some((i) => i.name === name.trim() && i.id !== ing?.id);
  const inUse = ing ? ingredientInUse(data, ing.id) : false;
  const sectionOptions = secs.includes(section) ? secs : [...secs, section];

  return (
    <Sheet title={ing ? '食材の編集' : '新しい食材'} onClose={onClose}>
      <div className="field">
        <label>食材名</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        {dup && <p className="note" style={{ color: 'var(--red)' }}>同じ名前の食材があります。</p>}
      </div>
      <div className="row">
        <div className="field">
          <label>売り場</label>
          <select className="input" value={section} onChange={(e) => setSection(e.target.value)}>
            {sectionOptions.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>よく使う単位</label>
          <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label className="check">
          <input type="checkbox" checked={seasoning} onChange={(e) => setSeasoning(e.target.checked)} /> 調味料（買い物リストに出さない）
        </label>
      </div>
      {ing && (
        <div className="field">
          <label className="check">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> 使わない（食材を選ぶときに出さない）
          </label>
        </div>
      )}
      <div className="row">
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button
          className="btn primary block"
          disabled={!name.trim() || dup}
          onClick={() => {
            saveIngredient({ id: ing?.id, name: name.trim(), section, unit: unit.trim(), seasoning: seasoning ? 'TRUE' : 'FALSE', archived: archived ? 'TRUE' : 'FALSE' });
            onClose();
          }}
        >
          決定
        </button>
      </div>
      {ing && !inUse && (
        <button
          className="danger-link"
          onClick={() => {
            deleteOrArchiveIngredient(ing, false);
            onClose();
          }}
        >
          この食材を削除する
        </button>
      )}
      {ing && inUse && <p className="note">料理の材料で使われているので削除できません。「使わない」にできます。</p>}
    </Sheet>
  );
}
