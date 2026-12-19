import { useEffect, useRef, useState } from 'react';
import { Dialog, Sheet } from './components/Sheet';
import { addDays, defaultWeek, today, weekdayLabel } from './lib/dates';
import { describePending } from './lib/pending';
import { dinnerAlertWeek, isShopDone, startTab, undecidedDinners } from './lib/model';
import { discardPending, dismissError, ensureRange, getState, reload, resolveByOverwrite, resolveByReload, save, useStore } from './lib/store';
import { DishEdit } from './screens/DishEdit';
import { Dishes } from './screens/Dishes';
import { Ingredients } from './screens/Ingredients';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';
import { Shopping } from './screens/Shopping';
import { Week } from './screens/Week';
import { Wishes } from './screens/Wishes';

type Tab = 'week' | 'wish' | 'shop' | 'dishes' | 'settings';
type Page = { kind: 'dish'; id: string | null } | { kind: 'ingredients' } | null;

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'wish', icon: '🙋', label: '食べたい' },
  { id: 'week', icon: '🍳', label: '献立' },
  { id: 'shop', icon: '🛒', label: '買い物' },
  { id: 'dishes', icon: '📖', label: '料理' },
  { id: 'settings', icon: '⚙︎', label: '設定' },
];

export function App() {
  const s = useStore();
  // 起動時のタブ：土日は買い物（その週の買い物を完了していれば献立）、平日は献立（§3）。
  // 手元の控えで決め、最初の読み込みが終わったら、まだタブを触っていなければ決め直す
  const [tab, setTabState] = useState<Tab>(() => startTab(getState().data, today()));
  const tabPicked = useRef(false);
  const firstLoaded = useRef(getState().lastLoaded);
  const setTab = (t: Tab) => {
    tabPicked.current = true;
    setTabState(t);
  };
  useEffect(() => {
    // 最初の読み込みのときだけ（保存や読み直しのたびに勝手に替えない）
    if (!s.lastLoaded || s.lastLoaded === firstLoaded.current || tabPicked.current) return;
    tabPicked.current = true;
    setTabState(startTab(s.data, today()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.lastLoaded]);
  // 献立（と食べたいもの）の週と買い物の週は別に持つ。買い物を完了して次の週へ移っても、献立は今の週のまま
  const [week, setWeek] = useState(defaultWeek);
  const [shopWeek, setShopWeek] = useState(defaultWeek);
  const [page, setPage] = useState<Page>(null);
  const [shopAdding, setShopAdding] = useState(false);
  const [wishAdding, setWishAdding] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  // 木・金に、来週（次の土曜から）の夕食が未定の日があれば献立・買い物の上に出す。✕ で開いている間は隠す
  const [alertHidden, setAlertHidden] = useState(false);
  const alertWeek = dinnerAlertWeek(today());
  const alertLoaded = !!alertWeek && !!s.lastLoaded && !!s.range && s.range.from <= alertWeek && addDays(alertWeek, 6) <= s.range.to;
  const undecided = alertWeek && alertLoaded ? undecidedDinners(s.data, alertWeek) : [];
  const pendingList = Object.values(s.pending);

  // 起動時に読み込み、アプリが前面に戻ったら（未保存が無ければ）読み直す
  useEffect(() => {
    if (!getState().conn) return;
    void reload();
    const onVis = () => {
      if (document.visibilityState === 'visible' && !Object.keys(getState().pending).length) void reload();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [s.conn?.url]);

  // 表示する週（と次の土曜）が読込範囲の外なら読み足す
  useEffect(() => {
    void ensureRange(week, addDays(week, 7));
    void ensureRange(shopWeek, addDays(shopWeek, 7));
  }, [week, shopWeek, s.range]);

  // 開いたままでも、週が替わったら（前面に戻ったとき）今の週を見ていた方は新しい週にする
  const curRef = useRef(defaultWeek());
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      const old = curRef.current;
      const now = defaultWeek();
      if (now === old) return;
      curRef.current = now;
      setWeek((w) => (w === old ? now : w));
      setShopWeek((w) => (w === old ? now : w));
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // 買い物タブを開いたとき（起動時も）、今の週の買い物が完了済みなら次の週を出す。
  // 開いたあとに自分で今の週へ戻したときは動かさない（タブと完了の状態が変わったときだけ見る）
  const cur = defaultWeek();
  const curDone = isShopDone(s.data, cur);
  useEffect(() => {
    if (tab === 'shop' && curDone && shopWeek === cur) setShopWeek(addDays(cur, 7));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, curDone]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, page]);

  if (!s.conn) return <Setup />;

  if (page?.kind === 'dish') return <div className="app"><DishEdit id={page.id} onDone={() => setPage(null)} /></div>;
  if (page?.kind === 'ingredients') return <div className="app"><Ingredients onBack={() => setPage(null)} /></div>;

  const title = tab === 'wish' ? '食べたいもの' : TABS.find((t) => t.id === tab)!.label;

  return (
    <div className="app">
      <header className="hdr">
        <h1>{title}</h1>
        {tab === 'shop' && (
          <button className="btn" onClick={() => setShopAdding(true)}>
            ＋ 手で追加
          </button>
        )}
        {tab === 'dishes' && (
          <button className="btn" onClick={() => setPage({ kind: 'dish', id: null })}>
            ＋ 新しい料理
          </button>
        )}
        <button className="btn" aria-label="最新を読み込む" disabled={s.loading || pendingList.length > 0} onClick={() => reload()} title={pendingList.length ? '保存してから読み込めます' : ''}>
          <span className={s.loading ? 'spin' : ''}>↻</span>
        </button>
        {pendingList.length > 0 && (
          <button className="btn primary" disabled={s.saving} onClick={() => setConfirmSave(true)}>
            {s.saving ? '保存中…' : `保存（${pendingList.length}）`}
          </button>
        )}
      </header>
      {s.error && (
        <div className="banner err">
          <span>{s.error}</span>
          <button className="btn" onClick={dismissError}>
            閉じる
          </button>
        </div>
      )}
      {!alertHidden && undecided.length > 0 && (tab === 'week' || tab === 'shop') && (
        <div className="banner warn alert">
          <button className="alert-go" onClick={() => (setTab('week'), setWeek(alertWeek!))}>
            ⚠️ 来週の夕食が {undecided.length} 日未定です
            <small>{undecided.map((d) => weekdayLabel(d)).join('・')}　→ 献立を開く</small>
          </button>
          <button className="btn ghost" aria-label="アラートを閉じる" onClick={() => setAlertHidden(true)}>
            ✕
          </button>
        </div>
      )}
      {s.missingColumns.length > 0 && (
        <div className="banner warn">
          <span>スプレッドシートに無いシート・列があります：{s.missingColumns.join('、')}。シートが無いときは Apps Script で setup を実行、列が無いときはシートの 1 行目の末尾に列名を足してください。</span>
        </div>
      )}
      {s.conn.url === 'demo' && (
        <div className="banner warn">
          <span>デモモードです。データはこの端末にだけ残ります。</span>
        </div>
      )}

      <main className="content">
        {tab === 'week' && <Week week={week} setWeek={setWeek} openDish={(id) => setPage({ kind: 'dish', id })} />}
        {tab === 'wish' && <Wishes week={week} adding={wishAdding} setAdding={setWishAdding} openDish={(id) => setPage({ kind: 'dish', id })} />}
        {tab === 'shop' && <Shopping week={shopWeek} setWeek={setShopWeek} adding={shopAdding} setAdding={setShopAdding} openSettings={() => setTab('settings')} />}
        {tab === 'dishes' && <Dishes openDish={(id) => setPage({ kind: 'dish', id })} />}
        {tab === 'settings' && <Settings openIngredients={() => setPage({ kind: 'ingredients' })} />}
      </main>

      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <b>{t.icon}</b>
            {t.label}
          </button>
        ))}
      </nav>

      {confirmSave && (
        <Sheet title={`スプレッドシートに保存（${pendingList.length} 件）`} onClose={() => setConfirmSave(false)}>
          <ul className="pendinglist">
            {pendingList.map((p) => (
              <li key={`${p.sheet}:${p.key}`}>{describePending(p, s.data, s.server)}</li>
            ))}
          </ul>
          <button
            className="btn primary block"
            disabled={s.saving}
            onClick={async () => {
              setConfirmSave(false);
              await save();
            }}
          >
            保存する
          </button>
          <button
            className="danger-link"
            onClick={() => {
              discardPending();
              setConfirmSave(false);
            }}
          >
            変更をすべて取り消す
          </button>
        </Sheet>
      )}

      {s.conflicts && (
        <Dialog title="ほかの人が先に変更していました">
          <p className="note">
            {s.conflicts.length} 件の行が、読み込んだあとにほかの端末で変更されています。どうしますか？
          </p>
          <button className="btn primary block" style={{ marginTop: 12 }} onClick={() => resolveByReload()}>
            最新を読み込む（自分の変更は載せ直す）
          </button>
          <p className="note">最新の内容を確認してから、もう一度「保存」を押します。</p>
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => resolveByOverwrite()}>
            自分の変更で上書き保存
          </button>
        </Dialog>
      )}
    </div>
  );
}
