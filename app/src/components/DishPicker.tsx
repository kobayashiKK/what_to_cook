import { useMemo, useState } from 'react';
import { saveDish } from '../lib/actions';
import { md, today } from '../lib/dates';
import { lastUsed, visibleWishes } from '../lib/model';
import { useStore } from '../lib/store';
import { isTrue } from '../lib/types';
import { ScalePicker } from './ScalePicker';
import { Sheet } from './Sheet';

type Sel = { dishId: string; wishId?: string } | null;

/**
 * 料理を選ぶ（S3）。検索、最近使った順、倍率、その場で新しい料理を作る。
 * withWishes のときは「食べたいもの」（まだ献立に入っていないもの）を上に出す。
 */
export function DishPicker({
  title,
  onPick,
  onClose,
  withScale = true,
  withWishes = false,
  withLeftover = false,
  submitLabel = '追加する',
  onEatout,
  onFrozen,
}: {
  title: string;
  onPick: (dishId: string, scale: number, opts: { wishId?: string; leftover: boolean }) => void;
  onClose: () => void;
  withScale?: boolean;
  withWishes?: boolean;
  /** 「残り物として置く」を選べるようにする */
  withLeftover?: boolean;
  submitLabel?: string;
  /** 渡すと「🍴 外食（材料なし）」を選べる。place はどこで食べるか（空でもよい） */
  onEatout?: (place: string) => void;
  /** 冷凍食品の仮置き（memo は何にするかのメモ） */
  onFrozen?: (memo: string) => void;
}) {
  const { data } = useStore();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Sel>(null);
  const [scale, setScale] = useState(1);
  const [leftover, setLeftover] = useState(false);
  const [mode, setMode] = useState<'eatout' | 'frozen' | null>(null);
  const [place, setPlace] = useState('');
  const t = today();
  const used = useMemo(() => lastUsed(data, t), [data, t]);
  const dishName = (id: string) => data.dishes.find((d) => d.id === id)?.name ?? '（削除された料理）';

  const kw = q.trim();
  const wishes = useMemo(
    () => (withWishes ? visibleWishes(data, t).open.filter((w) => !kw || dishName(w.dish_id).includes(kw) || w.memo.includes(kw)) : []),
    [data, t, kw, withWishes],
  );

  const list = useMemo(() => {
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
  }, [data.dishes, kw, used]);

  const exact = data.dishes.some((d) => d.name === kw && !isTrue(d.archived));

  function createNew() {
    if (!kw) return;
    const id = saveDish({ name: kw, url: '', memo: '', archived: 'FALSE' }, []);
    setSel({ dishId: id });
    setQ('');
  }

  const placeholder = mode === 'eatout' ? onEatout : mode === 'frozen' ? onFrozen : undefined;
  if (mode && placeholder) {
    const eat = mode === 'eatout';
    return (
      <Sheet title={title} onClose={onClose}>
        <p className="note">
          {eat ? '🍴 外食の枠です。材料が無いので買い物リストには入りません。' : '🧊 冷凍食品の枠です。何を買うかは決めなくて大丈夫。買い物リストに「冷凍食品」として入ります。'}
        </p>
        <input
          className="search"
          placeholder={eat ? 'どこで食べる？（任意。例：〇〇食堂、実家）' : 'メモ（任意。例：餃子、パスタ）'}
          value={place}
          autoFocus
          onChange={(e) => setPlace(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && placeholder(place)}
        />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn block" onClick={() => setMode(null)}>
            料理を選ぶ
          </button>
          <button className="btn primary block" onClick={() => placeholder(place)}>
            {eat ? '外食にする' : '冷凍食品にする'}
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <input className="search" placeholder="🔍 料理名で探す・新しく作る" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="picklist">
        {onEatout && !kw && (
          <button className="pick eatoutpick" onClick={() => setMode('eatout')}>
            <span>🍴 外食にする（材料なし）</span>
          </button>
        )}
        {onFrozen && !kw && (
          <button className="pick eatoutpick" onClick={() => setMode('frozen')}>
            <span>🧊 冷凍食品にする（買う物は未定）</span>
          </button>
        )}
        {kw && !exact && (
          <button className="pick" onClick={createNew}>
            <span>＋「{kw}」を新しい料理として作る</span>
          </button>
        )}
        {wishes.length > 0 && (
          <>
            <div className="sub">🙋 食べたいもの</div>
            {wishes.map((w) => (
              <button key={w.id} className={`pick${sel?.wishId === w.id ? ' sel' : ''}`} onClick={() => setSel({ dishId: w.dish_id, wishId: w.id })}>
                <span>{dishName(w.dish_id)}</span>
                <small>{w.memo}</small>
              </button>
            ))}
            <div className="sub">すべての料理</div>
          </>
        )}
        {list.map((d) => {
          const u = used.get(d.id);
          return (
            <button key={d.id} className={`pick${sel && !sel.wishId && sel.dishId === d.id ? ' sel' : ''}`} onClick={() => setSel({ dishId: d.id })}>
              <span>{d.name}</span>
              <small>{u ? (u === t ? '今日' : `${md(u)} 以来`) : ''}</small>
            </button>
          );
        })}
        {!list.length && !kw && <p className="empty">料理がまだありません。名前を入れて作ってください。</p>}
      </div>
      {withLeftover && (
        <label className="check" style={{ marginTop: 10 }}>
          <input type="checkbox" checked={leftover} onChange={(e) => setLeftover(e.target.checked)} />
          🍱 残り物として置く（買い物リストに入れない）
        </label>
      )}
      {withScale && !leftover && <ScalePicker value={scale} onChange={setScale} />}
      <div className="row" style={{ marginTop: withScale && !leftover ? 0 : 12 }}>
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button className="btn primary block" disabled={!sel} onClick={() => sel && onPick(sel.dishId, leftover ? 1 : scale, { wishId: sel.wishId, leftover })}>
          {submitLabel}
        </button>
      </div>
    </Sheet>
  );
}
