import { useEffect, useMemo, useState } from 'react';
import { IngredientPicker } from '../components/IngredientPicker';
import { Sheet } from '../components/Sheet';
import { WeekBar } from '../components/WeekBar';
import { addExtra, moveToNextWeek, removeExtra, setHave, setShopDone, stopCarry, undoMoveToNextWeek, setNextSat, toggleLine, updateExtra } from '../lib/actions';
import { addDays, md, mdw, today, weekStart, weekdayLabel } from '../lib/dates';
import { useWeekSwipe } from '../lib/useWeekSwipe';
import { includesNextSat, isShopDone, optionalSections, sections } from '../lib/model';
import { buildShopping, CARRY_WEEKS, type Group, type Line } from '../lib/shopping';
import { parseQty } from '../lib/qty';
import { ensureRange, refreshSheets, useStore } from '../lib/store';
import { Dialog } from '../components/Sheet';
import { OTHER_SECTION, SLOT_NAME, type Extra } from '../lib/types';

const POLL_MS = 30000;

export function Shopping({ week, setWeek, adding, setAdding, openSettings }: { week: string; setWeek: (w: string) => void; adding: boolean; setAdding: (b: boolean) => void; openSettings: () => void }) {
  const { data } = useStore();
  const list = useMemo(() => buildShopping(data, week), [data, week]);
  const [open, setOpen] = useState<Line | null>(null);
  const [editing, setEditing] = useState<Extra | null>(null);
  // 開いている行は、変更のあとも最新の内容で出す
  const openLine = open ? [...list.groups.flatMap((g) => g.lines), ...list.movedLines, ...list.haveLines].find((l) => l.key === open.key) ?? { ...open, have: '', haveQty: '', qty: open.fullQty, moved: '' } : null;
  const nextSat = includesNextSat(data, week);
  const prevNextSat = includesNextSat(data, addDays(week, -7));

  // 数えない売り場の物を引き継ぐために、前の週の分まで読んでおく（§5.17）
  useEffect(() => {
    void ensureRange(addDays(week, -7 * CARRY_WEEKS), addDays(week, 6));
  }, [week]);
  const optional = optionalSections(data);
  const done = isShopDone(data, week);
  const [confirmDone, setConfirmDone] = useState(false);
  // 買い物を終えたら完了にして、次の週のリストを出す
  const finish = () => {
    setShopDone(week, true);
    setConfirmDone(false);
    swipe.go(1);
  };
  // 左右スワイプで週を移る（献立と同じ）
  const swipe = useWeekSwipe(week, setWeek);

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
      <WeekBar week={week} home={weekStart(today())} onChange={(w) => swipe.go(w > week ? 1 : -1, w)} suffix=" の週" />
      <div {...swipe.props} key={week}>
      {done && (
        <div className="card donebox">
          <span>✅ この週の買い物は完了しました</span>
          <button className="btn" onClick={() => setShopDone(week, false)}>
            取り消す
          </button>
        </div>
      )}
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

      {list.groups
        .filter((g) => !g.optional)
        .map((g) => (
          <GroupView key={g.section} g={g} week={week} onOpen={setOpen} />
        ))}
      {!list.groups.length && !list.haveLines.length && !list.movedLines.length && <p className="empty">この週の買い物はまだありません。<br />献立に料理を置くと、材料がここに出ます。</p>}

      {list.haveLines.length > 0 && (
        <>
          <div className="divider have">
            <span>🏠 今週は買う必要がない（家にある）</span>
          </div>
          <div className="group havegroup">
            {list.haveLines.map((l) => (
              <div key={l.key} className="item have" onClick={() => setOpen(l)}>
                <span className="box havebox" aria-hidden>
                  🏠
                </span>
                <span className="nm">
                  {l.name}
                  <small className="secname">{l.section}</small>
                </span>
                <span className="qty">{l.have === 'ALL' ? `${l.qty || '全部'}` : `${l.qty} ある`}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {list.movedLines.length > 0 && (
        <>
          <div className="divider moved">
            <span>➡️ 買えなかった（{mdw(addDays(week, 7))}の週へ回した）</span>
          </div>
          <div className="group movedgroup">
            {list.movedLines.map((l) => (
              <div key={l.key} className="item moved" onClick={() => setOpen(l)}>
                <span className="box movedbox" aria-hidden>
                  ➡️
                </span>
                <span className="nm">
                  {l.name}
                  <small className="secname">{l.section}</small>
                </span>
                <span className="qty">{l.qty}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {list.groups.some((g) => g.optional) && (
        <div className="divider">
          <span>ここから下は残りに数えない</span>
        </div>
      )}
      {list.groups
        .filter((g) => g.optional)
        .map((g) => (
          <GroupView key={g.section} g={g} week={week} onOpen={setOpen} />
        ))}

      {!done && list.total > 0 && (
        <button className="btn primary block finish" onClick={() => (list.remaining > 0 ? setConfirmDone(true) : finish())}>
          ✓ この週の買い物を完了
        </button>
      )}
      </div>

      {confirmDone && (
        <Dialog title="買い物を完了しますか？">
          <p className="note">
            まだチェックの付いていない物が {list.remaining} 品あります。完了にしても、この週のリストには残ります（売っていなかった物は、行を開いて「買えなかった」で次の週へ回せます）。
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn block" onClick={() => setConfirmDone(false)}>
              やめる
            </button>
            <button className="btn primary block" onClick={finish}>
              完了して次の週へ
            </button>
          </div>
        </Dialog>
      )}

      {openLine && (
        <LineSheet
          line={openLine}
          onClose={() => setOpen(null)}
          onHave={(h) => setHave(week, openLine, h)}
          nextWeek={addDays(week, 7)}
          onMove={() => moveToNextWeek(week, openLine)}
          onUndoMove={() => undoMoveToNextWeek(openLine)}
          optional={optional.includes(openLine.section)}
          onStop={() => stopCarry(week, openLine)}
          onEdit={openLine.kind === 'extra' ? () => (setOpen(null), setEditing(openLine.extra!)) : openLine.kind === 'regular' ? () => (setOpen(null), openSettings()) : undefined}
        />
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

/** 引き継いだ週の数：'先週から'、'3 週前から' */
function carriedLabel(from: string, week: string): string {
  const n = Math.round((Date.parse(week) - Date.parse(from)) / (7 * 86400000));
  return n <= 1 ? '先週から' : `${n} 週前から`;
}

function GroupView({ g, week, onOpen }: { g: Group; week: string; onOpen: (l: Line) => void }) {
  return (
    <>
      <div className="sec">{g.section}</div>
      <div className="group">
        {g.lines.map((l) => (
          <div key={l.key} className={`item${l.checked ? ' done' : ''}`}>
            <button className="box" aria-label={`${l.name}をチェック`} onClick={() => toggleLine(week, l)} />
            <span className="nm" onClick={() => onOpen(l)}>
              {l.name}
              {l.kind === 'extra' &&
                // 数えない売り場は毎週引き継ぐのがふつうなので「先週から」は出さない
                (g.optional ? (
                  <span className="hand">手</span>
                ) : l.carried ? (
                  <span className="hand carried">{carriedLabel(l.carried, week)}</span>
                ) : l.extra?.from_week ? (
                  <span className="hand carried">先週から</span>
                ) : (
                  <span className="hand">手</span>
                ))}
              {l.kind === 'regular' && <span className="hand weekly">毎週</span>}
            </span>
            <span className="qty" onClick={() => onOpen(l)}>
              {l.qty}
              {l.haveQty && <small className="havenote">家に {l.haveQty}</small>}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

/** 行を押したとき：使う料理、家にある分 */
function LineSheet({
  line,
  onClose,
  onHave,
  onEdit,
  nextWeek,
  onMove,
  onUndoMove,
  optional,
  onStop,
}: {
  line: Line;
  onClose: () => void;
  onHave: (have: string) => void;
  onEdit?: () => void;
  nextWeek: string;
  onMove: () => void;
  onUndoMove: () => void;
  /** 数えない売り場の物（チェックしなければ自動で次の週へ引き継ぐので、「買えなかった」は出さない） */
  optional: boolean;
  onStop: () => void;
}) {
  const partial = line.have !== '' && line.have !== 'ALL' ? line.have : '';
  const [n, setN] = useState(partial);
  const v = parseQty(n);
  return (
    <Sheet title={line.name} onClose={onClose}>
      <p className="note">
        {line.kind === 'auto' ? '献立で使う分' : line.kind === 'regular' ? '毎週買う分' : line.carried ? `${mdw(line.carried)}の週から引き継いだ分` : line.extra?.from_week ? `${mdw(line.extra.from_week)}の週に買えなかった分` : '手で追加した分'}：{line.fullQty || '（分量なし）'}
        {optional && !line.moved && (
          <>
            <br />
            ↪︎ 残りに数えない売り場の物なので、チェックしなければ次の週へ自動で引き継ぎます（{CARRY_WEEKS} 週まで）。
          </>
        )}
        {line.moved && (
          <>
            <br />
            ➡️ 買えなかったので {mdw(nextWeek)}の週のリストへ回しました（{line.qty || '分量なし'}）
          </>
        )}
        {line.have === 'ALL' && (
          <>
            <br />
            🏠 全部家にあります（今週は買わない）
          </>
        )}
        {partial && (
          <>
            <br />
            🏠 家に {line.haveQty} ある → 買うのは {line.qty || 'なし'}
          </>
        )}
      </p>
      {line.sources.length > 0 && (
        <div className="from" style={{ margin: '0 0 10px' }}>
          {line.sources.map((s, i) => (
            <div key={i}>
              {s.dishName}
              {s.scale !== 1 ? ` ×${s.scale}` : ''}（{md(s.date)} {weekdayLabel(s.date)}・{SLOT_NAME[s.slot]}）{s.qty}
            </div>
          ))}
        </div>
      )}
      {line.countable && !line.moved && (
        <div className="field">
          <label htmlFor="have-qty">家にある分{line.unit ? `（${line.unit}）` : ''}</label>
          <div className="row">
            <input id="have-qty" className="input" style={{ flex: 2 }} inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} placeholder="例：4" />
            <button className="btn primary" style={{ flex: 'none' }} disabled={v == null || v <= 0} onClick={() => (onHave(n), onClose())}>
              この分だけある
            </button>
          </div>
        </div>
      )}
      <div className="menu">
        {line.moved ? (
          <button onClick={() => (onUndoMove(), onClose())}>次の週へ回したのを取り消す（今週買う）</button>
        ) : (
          line.have !== 'ALL' &&
          !line.checked &&
          !optional && <button onClick={() => (onMove(), onClose())}>🛒 買えなかった（{mdw(nextWeek)}の週へ回す）</button>
        )}
        {!line.moved && line.have !== 'ALL' && <button onClick={() => (onHave('ALL'), onClose())}>🏠 全部家にある（今週は買わない）</button>}
        {!line.moved && line.have !== '' && <button onClick={() => (onHave(''), onClose())}>家にある分を取り消す（全部買う）</button>}
        {line.carried && !line.checked && <button onClick={() => (onStop(), onClose())}>もう探さない（この週から出さない）</button>}
        {onEdit && <button onClick={onEdit}>{line.kind === 'extra' ? (line.carried ? '手で追加した物を編集する（引き継いでいる週にも反映）' : '手で追加した物を編集する') : '毎週買う物を編集する（設定）'}</button>}
      </div>
      <button className="btn block" style={{ marginTop: 12 }} onClick={onClose}>
        閉じる
      </button>
    </Sheet>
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
