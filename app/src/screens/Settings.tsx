import { useState } from 'react';
import { DishPicker } from '../components/DishPicker';
import { ScalePicker } from '../components/ScalePicker';
import { Dialog, Sheet } from '../components/Sheet';
import { setBreakfastDefault, setSections } from '../lib/actions';
import { resetDemo } from '../lib/demo';
import { breakfastDefault, sections } from '../lib/model';
import { scaleLabel } from '../lib/qty';
import { disconnect, getState, setName, useStore } from '../lib/store';
import { OTHER_SECTION } from '../lib/types';

export function Settings({ openIngredients }: { openIngredients: () => void }) {
  const { data, conn, lastLoaded, pending } = useStore();
  const bf = breakfastDefault(data);
  const secs = sections(data);
  const [addingBf, setAddingBf] = useState(false);
  const [bfMenu, setBfMenu] = useState<number | null>(null);
  const [editSecs, setEditSecs] = useState(false);
  const [editName, setEditName] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const dishName = (id: string) => data.dishes.find((d) => d.id === id)?.name ?? '（削除された料理）';
  const hasPending = Object.keys(pending).length > 0;

  return (
    <>
      <div className="sec">いつもの朝食</div>
      <div className="card">
        <div className="slot">
          <span className="sl breakfast">朝</span>
          {bf.map((b, i) => (
            <button key={i} className="chip" onClick={() => setBfMenu(i)}>
              {dishName(b.dish_id)}
              {b.scale !== 1 && <em>{scaleLabel(b.scale)}</em>}
            </button>
          ))}
          <button className="add" aria-label="いつもの朝食に追加" onClick={() => setAddingBf(true)}>
            ＋
          </button>
        </div>
        <p className="note">手で変えていない日の朝に自動で入ります。買い物リストにも含まれます。</p>
      </div>

      <div className="sec">マスタ</div>
      <div className="group">
        <button className="item" onClick={openIngredients}>
          <span className="nm">食材マスタ</span>
          <span className="qty">
            {data.ingredients.length} 件 <span className="chev">›</span>
          </span>
        </button>
        <button className="item" onClick={() => setEditSecs(true)}>
          <span className="nm">売り場の順番</span>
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

      {addingBf && (
        <DishPicker
          title="いつもの朝食に追加"
          onClose={() => setAddingBf(false)}
          onPick={(dish_id, scale) => {
            setBreakfastDefault([...bf, { dish_id, scale }]);
            setAddingBf(false);
          }}
        />
      )}
      {bfMenu !== null && bf[bfMenu] && (
        <Sheet title={`いつもの朝食：${dishName(bf[bfMenu].dish_id)}`} onClose={() => setBfMenu(null)}>
          <ScalePicker value={bf[bfMenu].scale} onChange={(s) => setBreakfastDefault(bf.map((b, i) => (i === bfMenu ? { ...b, scale: s } : b)))} />
          <div className="menu">
            <button
              className="danger"
              onClick={() => {
                setBreakfastDefault(bf.filter((_, i) => i !== bfMenu));
                setBfMenu(null);
              }}
            >
              いつもの朝食から外す
            </button>
          </div>
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setBfMenu(null)}>
            閉じる
          </button>
        </Sheet>
      )}
      {editSecs && <SectionsEditor initial={secs} onClose={() => setEditSecs(false)} />}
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

function SectionsEditor({ initial, onClose }: { initial: string[]; onClose: () => void }) {
  const [list, setList] = useState(initial);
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
      </p>
      <div className="group">
        {list.map((s, i) => (
          <div className="item" key={s}>
            <span className="nm">{s}</span>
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
            setSections(list);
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
