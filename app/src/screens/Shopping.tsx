import { useEffect, useMemo, useState } from 'react';
import { IngredientPicker } from '../components/IngredientPicker';
import { Sheet } from '../components/Sheet';
import { WeekBar } from '../components/WeekBar';
import { addExtra, removeExtra, setNextSat, setRegularSkipped, toggleLine, updateExtra } from '../lib/actions';
import { addDays, md, mdw, weekdayLabel } from '../lib/dates';
import { includesNextSat, sections } from '../lib/model';
import { buildShopping, type Line } from '../lib/shopping';
import { refreshSheets, useStore } from '../lib/store';
import { OTHER_SECTION, SLOT_NAME, type Extra } from '../lib/types';

const POLL_MS = 30000;

export function Shopping({ week, setWeek, adding, setAdding, openSettings }: { week: string; setWeek: (w: string) => void; adding: boolean; setAdding: (b: boolean) => void; openSettings: () => void }) {
  const { data } = useStore();
  const list = useMemo(() => buildShopping(data, week), [data, week]);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Extra | null>(null);
  const [regular, setRegular] = useState<Line | null>(null);
  const nextSat = includesNextSat(data, week);
  const prevNextSat = includesNextSat(data, addDays(week, -7));

  // 買い物中は、もう 1 人のチェックを 30 秒ごとに反映する
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') void refreshSheets(['checks', 'extras'], week, week);
    };
    const id = setInterval(tick, POLL_MS);
    return () => clearInterval(id);
  }, [week]);

  const period = `${mdw(list.dates[0] ?? week)} 〜 ${mdw(addDays(week, 6))}${nextSat ? ` ＋ ${mdw(addDays(week, 7))}` : ''}`;

  return (
    <>
      <WeekBar week={week} onChange={setWeek} suffix=" の週" />
      <div className="card">
        <div className="toggle">
          <span>
            <b>次の土曜分も含める</b>
            <br />
            <span className="note">日曜に買い物する週はオン</span>
          </span>
          <button className={`sw${nextSat ? ' on' : ''}`} aria-label="次の土曜分も含める" onClick={() => setNextSat(week, !nextSat)} />
        </div>
        <p className="note">
          対象：{period}
          <br />
          {prevNextSat && (
            <>
              {mdw(week)}の分は前の週のリストに入っています。
              <br />
            </>
          )}
          残り {list.remaining} / {list.total} 品
        </p>
      </div>

      {list.noItemDishes.length > 0 && (
        <div className="banner warn" style={{ borderRadius: 10, marginBottom: 6 }}>
          <span>材料が登録されていない料理：{list.noItemDishes.join('、')}。「料理」タブで材料を足すとリストに出ます。</span>
        </div>
      )}

      {list.groups.map((g) => (
        <div key={g.section}>
          <div className="sec">
            {g.section}
            {g.optional && <span className="seas">残りに数えない</span>}
          </div>
          <div className="group">
            {g.lines.map((l) => (
              <LineRow
                key={l.key}
                line={l}
                open={open === l.key}
                onToggle={() => toggleLine(week, l)}
                onOpen={() => (l.kind === 'extra' ? setEditing(l.extra!) : l.kind === 'regular' ? setRegular(l) : setOpen(open === l.key ? null : l.key))}
              />
            ))}
          </div>
        </div>
      ))}
      {!list.total && <p className="empty">この週の買い物はまだありません。<br />献立に料理を置くと、材料がここに出ます。</p>}

      {regular && (
        <Sheet title={`毎週買う物：${regular.name}`} onClose={() => setRegular(null)}>
          <div className="menu">
            {regular.skipped ? (
              <button onClick={() => (setRegularSkipped(week, regular, false), setRegular(null))}>今週も買う</button>
            ) : (
              <button onClick={() => (setRegularSkipped(week, regular, true), setRegular(null))}>今週は買わない（家にある）</button>
            )}
            <button onClick={() => (setRegular(null), openSettings())}>毎週買う物を編集する（設定）</button>
          </div>
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setRegular(null)}>
            閉じる
          </button>
        </Sheet>
      )}

      {adding && <ExtraForm title="手で追加" onClose={() => setAdding(false)} onSave={(x) => (addExtra(week, x), setAdding(false))} />}
      {editing && (
        <ExtraForm
          title="手で追加した物"
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={(x) => (updateExtra({ ...editing, ...x }), setEditing(null))}
          onDelete={() => (removeExtra(editing.id), setEditing(null))}
        />
      )}
    </>
  );
}

function LineRow({ line, open, onToggle, onOpen }: { line: Line; open: boolean; onToggle: () => void; onOpen: () => void }) {
  return (
    <>
      <div className={`item${line.checked ? ' done' : ''}${line.skipped ? ' skipped' : ''}`}>
        <button className="box" aria-label={`${line.name}をチェック`} onClick={onToggle} />
        <span className="nm" onClick={onOpen}>
          {line.name}
          {line.kind === 'extra' && <span className="hand">手</span>}
          {line.kind === 'regular' && <span className="hand weekly">毎週</span>}
        </span>
        <span className="qty" onClick={onOpen}>
          {line.skipped ? '今週はなし' : line.qty}
        </span>
      </div>
      {open && line.sources.length > 0 && (
        <div className="from">
          {line.sources.map((s, i) => (
            <div key={i}>
              {s.dishName}
              {s.scale !== 1 ? ` ×${s.scale}` : ''}（{md(s.date)} {weekdayLabel(s.date)}・{SLOT_NAME[s.slot]}）{s.qty}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

type ExtraInput = Omit<Extra, 'id' | 'week' | 'checked'>;

function ExtraForm({ title, initial, onSave, onClose, onDelete }: { title: string; initial?: Extra; onSave: (x: ExtraInput) => void; onClose: () => void; onDelete?: () => void }) {
  const { data } = useStore();
  const secs = sections(data);
  const [name, setName] = useState(initial?.name ?? '');
  const [qty, setQty] = useState(initial?.qty ?? '');
  const [unit, setUnit] = useState(initial?.unit ?? '');
  const [section, setSection] = useState(initial?.section || secs[0] || OTHER_SECTION);
  const [ingredientId, setIngredientId] = useState(initial?.ingredient_id ?? '');
  const [picking, setPicking] = useState(false);

  if (picking) {
    return (
      <IngredientPicker
        onClose={() => setPicking(false)}
        onPick={(i) => {
          setName(i.name);
          setSection(secs.includes(i.section) ? i.section : OTHER_SECTION);
          setUnit(i.unit);
          setIngredientId(i.id);
          setPicking(false);
        }}
      />
    );
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="field">
        <label>品名</label>
        <div className="row">
          <input className="input" style={{ flex: 3 }} value={name} onChange={(e) => (setName(e.target.value), setIngredientId(''))} placeholder="例：ベビー用ヨーグルト" />
          <button className="btn" style={{ flex: 'none' }} onClick={() => setPicking(true)}>
            食材から
          </button>
        </div>
      </div>
      <div className="row">
        <div className="field">
          <label>分量（任意）</label>
          <input className="input" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="2" />
        </div>
        <div className="field">
          <label>単位</label>
          <input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="個" />
        </div>
      </div>
      <div className="field">
        <label>売り場</label>
        <select className="input" value={section} onChange={(e) => setSection(e.target.value)}>
          {[...secs, OTHER_SECTION].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="row">
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button className="btn primary block" disabled={!name.trim()} onClick={() => onSave({ name: name.trim(), qty: qty.trim(), unit: unit.trim(), section, ingredient_id: ingredientId })}>
          {initial ? '変更する' : '追加する'}
        </button>
      </div>
      {onDelete && (
        <button className="danger-link" onClick={onDelete}>
          リストから消す
        </button>
      )}
    </Sheet>
  );
}
