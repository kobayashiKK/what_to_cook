import { useState } from 'react';
import { DishPicker } from '../components/DishPicker';
import { ScalePicker } from '../components/ScalePicker';
import { Dialog, Sheet } from '../components/Sheet';
import { setBreakfastDefault, setDinnerDefault, setRegulars, setSections } from '../lib/actions';
import { resetDemo } from '../lib/demo';
import { breakfastDefault, dinnerDefault, optionalSections, regulars, sections, type Regular } from '../lib/model';
import { newId } from '../lib/ids';
import { scaleLabel } from '../lib/qty';
import { disconnect, getState, setName, useStore } from '../lib/store';
import { OTHER_SECTION } from '../lib/types';

export function Settings({ openIngredients }: { openIngredients: () => void }) {
  const { data, conn, lastLoaded, pending } = useStore();
  const secs = sections(data);
  const [editSecs, setEditSecs] = useState(false);
  const [editRegular, setEditRegular] = useState<Regular | 'new' | null>(null);
  const regs = regulars(data);
  const [editName, setEditName] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const hasPending = Object.keys(pending).length > 0;

  return (
    <>

      <DefaultMeal slot="breakfast" />
      <DefaultMeal slot="dinner" />

      <div className="sec">毎週買う物</div>
      <div className="group">
        {regs.map((r) => (
          <button key={r.id} className="item" onClick={() => setEditRegular(r)}>
            <span className="nm">{r.name}</span>
            <span className="qty">
              {[[r.qty, r.unit].filter(Boolean).join(' '), r.section].filter(Boolean).join('・')} <span className="chev">›</span>
            </span>
          </button>
        ))}
        <button className="item" onClick={() => setEditRegular('new')}>
          <span className="nm" style={{ color: 'var(--accent)' }}>
            ＋ 毎週買う物を追加
          </span>
        </button>
      </div>
      <p className="note" style={{ margin: '4px 2px 0' }}>
        毎週の買い物リストに自動で入ります（おむつ・牛乳など）。家にある週は、買い物リストで行を押して「家にある」にできます。
      </p>

      <div className="sec">マスタ</div>
      <div className="group">
        <button className="item" onClick={openIngredients}>
          <span className="nm">食材マスタ</span>
          <span className="qty">
            {data.ingredients.length} 件 <span className="chev">›</span>
          </span>
        </button>
        <button className="item" onClick={() => setEditSecs(true)}>
          <span className="nm">売り場の順番・数えない売り場</span>
          <span className="qty">
            {secs.length} 区分 <span className="chev">›</span>
          </span>
        </button>
      </div>

      <div className="sec">接続</div>
      <div className="group">
        <button className="item" onClick={() => setEditName(true)}>
          <span className="nm">名前</span>
          <span className="qty">
            {conn?.name} <span className="chev">›</span>
          </span>
        </button>
        <div className="item">
          <span className="nm">スプレッドシートとの接続</span>
          <span className="qty">{conn?.url === 'demo' ? 'デモモード' : '接続中'}</span>
        </div>
        <div className="item">
          <span className="nm">最後に読み込んだ時刻</span>
          <span className="qty">{lastLoaded ? lastLoaded.slice(5, 16).replace('-', '/').replace('T', ' ') : '—'}</span>
        </div>
        <button className="item" onClick={() => setConfirmDisconnect(true)}>
          <span className="nm" style={{ color: 'var(--red)' }}>
            {conn?.url === 'demo' ? 'デモモードを終える' : '接続を解除する'}
          </span>
        </button>
      </div>

      {editRegular && (
        <RegularForm
          initial={editRegular === 'new' ? undefined : editRegular}
          sections={secs}
          onClose={() => setEditRegular(null)}
          onSave={(r) => {
            const exists = regs.some((x) => x.id === r.id);
            setRegulars(exists ? regs.map((x) => (x.id === r.id ? r : x)) : [...regs, r]);
            setEditRegular(null);
          }}
          onDelete={(id) => {
            setRegulars(regs.filter((x) => x.id !== id));
            setEditRegular(null);
          }}
        />
      )}
      {editSecs && <SectionsEditor initial={secs} initialOptional={optionalSections(data)} onClose={() => setEditSecs(false)} />}
      {editName && <NameEditor onClose={() => setEditName(false)} />}
      {confirmDisconnect && (
        <Dialog title={conn?.url === 'demo' ? 'デモモードを終えますか？' : '接続を解除しますか？'}>
          <p className="note">
            {hasPending ? '保存していない変更は消えます。' : ''}
            {conn?.url === 'demo' ? 'デモのデータは消えます。' : 'スプレッドシートのデータは消えません。もう一度つなぐには、ウェブアプリの URL と合言葉が必要です。'}
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn block" onClick={() => setConfirmDisconnect(false)}>
              やめる
            </button>
            <button
              className="btn danger block"
              onClick={() => {
                if (getState().conn?.url === 'demo') resetDemo();
                disconnect();
              }}
            >
              {conn?.url === 'demo' ? '終える' : '解除する'}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function SectionsEditor({ initial, initialOptional, onClose }: { initial: string[]; initialOptional: string[]; onClose: () => void }) {
  const [list, setList] = useState(initial);
  const [optional, setOptional] = useState(initialOptional);
  const toggleOptional = (s: string) => setOptional(optional.includes(s) ? optional.filter((x) => x !== s) : [...optional, s]);
  const [adding, setAdding] = useState('');
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };
  const add = () => {
    const s = adding.trim().replace(/,/g, '');
    if (!s || list.includes(s) || s === OTHER_SECTION) return;
    setList([...list, s]);
    setAdding('');
  };
  return (
    <Sheet title="売り場の順番" onClose={onClose}>
      <p className="note" style={{ marginBottom: 8 }}>
        買い物リストはこの順に並びます。売り場が決まっていない食材は末尾の「{OTHER_SECTION}」にまとまります。
        「数えない」にした売り場の物は、買い物リストの「残り◯品」に数えません（あったら買いたい物など）。
      </p>
      <div className="group">
        {list.map((s, i) => (
          <div className="item" key={s}>
            <span className="nm">{s}</span>
            <button className={`btn${optional.includes(s) ? ' on-soft' : ' faint'}`} onClick={() => toggleOptional(s)} aria-label={`${s}を残りの品数に数えない`}>
              {optional.includes(s) ? '数えない' : '数える'}
            </button>
            <button className="btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${s}を上へ`}>
              ↑
            </button>
            <button className="btn" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`${s}を下へ`}>
              ↓
            </button>
            <button className="btn danger" onClick={() => setList(list.filter((x) => x !== s))} aria-label={`${s}を消す`}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="row" style={{ margin: '10px 0' }}>
        <input className="input" style={{ flex: 3 }} value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="新しい売り場" />
        <button className="btn" style={{ flex: 'none' }} onClick={add}>
          追加
        </button>
      </div>
      <div className="row">
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button
          className="btn primary block"
          onClick={() => {
            setSections(list, optional);
            onClose();
          }}
        >
          決定
        </button>
      </div>
    </Sheet>
  );
}

function NameEditor({ onClose }: { onClose: () => void }) {
  const { conn } = useStore();
  const [name, setNameValue] = useState(conn?.name ?? '');
  return (
    <Sheet title="名前" onClose={onClose}>
      <p className="note" style={{ marginBottom: 8 }}>
        スプレッドシートの updated_by（誰が変えたか）に入ります。この端末にだけ保存します。
      </p>
      <input className="input" value={name} onChange={(e) => setNameValue(e.target.value)} />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button
          className="btn primary block"
          disabled={!name.trim()}
          onClick={() => {
            setName(name.trim());
            onClose();
          }}
        >
          決定
        </button>
      </div>
    </Sheet>
  );
}

function RegularForm({ initial, sections: secs, onSave, onClose, onDelete }: { initial?: Regular; sections: string[]; onSave: (r: Regular) => void; onClose: () => void; onDelete: (id: string) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [qty, setQty] = useState(initial?.qty ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [section, setSection] = useState(initial?.section || secs[0] || OTHER_SECTION);
  const options = [...secs, OTHER_SECTION];
  if (!options.includes(section)) options.push(section);
  return (
    <Sheet title={initial ? '毎週買う物' : '毎週買う物を追加'} onClose={onClose}>
      <div className="field">
        <label>品名</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例：おむつ" />
      </div>
      <div className="row">
        <div className="field">
          <label>分量（任意）</label>
          <input className="input" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="1" />
        </div>
        <div className="field">
          <label>単位</label>
          <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="パック" />
        </div>
      </div>
      <div className="field">
        <label>売り場</label>
        <select className="input" value={section} onChange={(e) => setSection(e.target.value)}>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="row">
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button
          className="btn primary block"
          disabled={!name.trim()}
          onClick={() => onSave({ id: initial?.id ?? newId('reg'), name: name.trim(), qty: qty.trim(), unit: unit.trim(), section })}
        >
          決定
        </button>
      </div>
      {initial && (
        <button className="danger-link" onClick={() => onDelete(initial.id)}>
          毎週買う物から外す
        </button>
      )}
    </Sheet>
  );
}

/** いつもの朝食・いつもの夕食の設定 */
function DefaultMeal({ slot }: { slot: 'breakfast' | 'dinner' }) {
  const { data } = useStore();
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const items = slot === 'breakfast' ? breakfastDefault(data) : dinnerDefault(data);
  const save = slot === 'breakfast' ? setBreakfastDefault : setDinnerDefault;
  const label = slot === 'breakfast' ? 'いつもの朝食' : 'いつもの夕食';
  const dishName = (id: string) => data.dishes.find((d) => d.id === id)?.name ?? '（削除された料理）';
  return (
    <>
      <div className="sec">{label}</div>
      <div className="card">
        <div className="slot">
          <span className={`sl ${slot}`}>{slot === 'breakfast' ? '朝' : '晩'}</span>
          {items.map((b, i) => (
            <button key={i} className="chip" onClick={() => setMenu(i)}>
              {dishName(b.dish_id)}
              {b.scale !== 1 && <em>{scaleLabel(b.scale)}</em>}
            </button>
          ))}
          <button className="add" aria-label={`${label}に追加`} onClick={() => setAdding(true)}>
            ＋
          </button>
        </div>
        <p className="note">
          {slot === 'breakfast'
            ? '手で変えていない日の朝に自動で入ります。買い物リストにも含まれます。'
            : '毎日の夕食に自動で入ります（外食の日は入りません）。その日だけ外すこともできます。買い物リストにも含まれます。'}
        </p>
      </div>
      {adding && (
        <DishPicker
          title={`${label}に追加`}
          onClose={() => setAdding(false)}
          onPick={(dish_id, scale) => {
            save([...items, { dish_id, scale }]);
            setAdding(false);
          }}
        />
      )}
      {menu !== null && items[menu] && (
        <Sheet title={`${label}：${dishName(items[menu].dish_id)}`} onClose={() => setMenu(null)}>
          <ScalePicker value={items[menu].scale} onChange={(sc) => save(items.map((b, i) => (i === menu ? { ...b, scale: sc } : b)))} />
          <div className="menu">
            <button
              className="danger"
              onClick={() => {
                save(items.filter((_, i) => i !== menu));
                setMenu(null);
              }}
            >
              {label}から外す
            </button>
          </div>
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setMenu(null)}>
            閉じる
          </button>
        </Sheet>
      )}
    </>
  );
}
