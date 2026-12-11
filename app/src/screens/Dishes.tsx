import { useMemo, useState } from 'react';
import { md, today } from '../lib/dates';
import { lastUsed } from '../lib/model';
import { useStore } from '../lib/store';
import { isTrue } from '../lib/types';

export function Dishes({ openDish }: { openDish: (id: string | null) => void }) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const t = today();
  const used = useMemo(() => lastUsed(data, t), [data, t]);
  const count = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of data.dish_items) m.set(it.dish_id, (m.get(it.dish_id) ?? 0) + 1);
    return m;
  }, [data.dish_items]);
  const list = data.dishes
    .filter((d) => showArchived || !isTrue(d.archived))
    .filter((d) => !q.trim() || d.name.includes(q.trim()))
    .sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  const archivedCount = data.dishes.filter((d) => isTrue(d.archived)).length;

  return (
    <>
      <input className="search" placeholder="🔍 料理名で探す" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="group">
        {list.map((d) => (
          <button key={d.id} className="item" onClick={() => openDish(d.id)}>
            <span className="nm">
              {d.name}
              {isTrue(d.archived) && <span className="seas">使わない</span>}
              {d.url && <span className="seas">🔗</span>}
            </span>
            <span className="qty">
              {count.get(d.id) ? `材料 ${count.get(d.id)}` : '材料なし'}
              {used.get(d.id) ? `・${md(used.get(d.id)!)}` : ''} <span className="chev">›</span>
            </span>
          </button>
        ))}
      </div>
      {!list.length && <p className="empty">料理がありません。</p>}
      {archivedCount > 0 && (
        <label className="check" style={{ margin: '12px 4px' }}>
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          使わない料理も表示（{archivedCount}）
        </label>
      )}
    </>
  );
}
