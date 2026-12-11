import { useMemo, useState } from 'react';
import { saveDish } from '../lib/actions';
import { md, today } from '../lib/dates';
import { lastUsed } from '../lib/model';
import { useStore } from '../lib/store';
import { isTrue } from '../lib/types';
import { ScalePicker } from './ScalePicker';
import { Sheet } from './Sheet';

/** 料理を選ぶ（S3）。検索、最近使った順、倍率、その場で新しい料理を作る */
export function DishPicker({ title, onPick, onClose, withScale = true }: { title: string; onPick: (dishId: string, scale: number) => void; onClose: () => void; withScale?: boolean }) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [scale, setScale] = useState(1);
  const t = today();
  const used = useMemo(() => lastUsed(data, t), [data, t]);

  const list = useMemo(() => {
    const kw = q.trim();
    return data.dishes
      .filter((d) => !isTrue(d.archived))
      .filter((d) => !kw || d.name.includes(kw))
      .sort((a, b) => {
        // 最近使った料理を上に。使ったことが無い料理は名前順で後ろ
        const ua = used.get(a.id) ?? '';
        const ub = used.get(b.id) ?? '';
        if (ua !== ub) return ua < ub ? 1 : -1;
        return a.name.localeCompare(b.name, 'ja');
      });
  }, [data.dishes, q, used]);

  const exact = data.dishes.some((d) => d.name === q.trim() && !isTrue(d.archived));

  function createNew() {
    const name = q.trim();
    if (!name) return;
    const id = saveDish({ name, url: '', memo: '', archived: 'FALSE' }, []);
    setSel(id);
    setQ('');
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <input className="search" placeholder="🔍 料理名で探す・新しく作る" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="picklist">
        {q.trim() && !exact && (
          <button className="pick" onClick={createNew}>
            <span>＋「{q.trim()}」を新しい料理として作る</span>
          </button>
        )}
        {list.map((d) => {
          const u = used.get(d.id);
          return (
            <button key={d.id} className={`pick${sel === d.id ? ' sel' : ''}`} onClick={() => setSel(d.id)}>
              <span>{d.name}</span>
              <small>{u ? (u === t ? '今日' : `${md(u)} 以来`) : ''}</small>
            </button>
          );
        })}
        {!list.length && !q.trim() && <p className="empty">料理がまだありません。名前を入れて作ってください。</p>}
      </div>
      {withScale && <ScalePicker value={scale} onChange={setScale} />}
      <div className="row" style={{ marginTop: withScale ? 0 : 12 }}>
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button className="btn primary block" disabled={!sel} onClick={() => sel && onPick(sel, scale)}>
          追加する
        </button>
      </div>
    </Sheet>
  );
}
