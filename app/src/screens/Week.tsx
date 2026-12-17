import { useEffect, useState } from 'react';
import { DishPicker } from '../components/DishPicker';
import { ScalePicker } from '../components/ScalePicker';
import { Sheet } from '../components/Sheet';
import { WeekBar } from '../components/WeekBar';
import { addEatout, addFrozen, addMeal, removeMeal, setMealNote, restoreBreakfast, restoreDinner, setDayNote, setMealLeftover, setMealScale, shiftDinners } from '../lib/actions';
import { Dialog } from '../components/Sheet';
import { SlotPicker } from '../components/SlotPicker';
import { Recipe } from '../components/Recipe';
import { dayOfWeek, mdw, today, weekDates, weekStart } from '../lib/dates';
import { useWeekSwipe } from '../lib/useWeekSwipe';
import { dayNote, breakfastDefault, dinnerDefault, sameDish, isBreakfastCustom, isDinnerCustom, planDinnerShift, slotEntries, wishOfMeal } from '../lib/model';
import { scaleLabel } from '../lib/qty';
import { useStore } from '../lib/store';
import { SLOT_LABEL, SLOT_NAME, SLOTS, type Slot } from '../lib/types';

interface Target {
  date: string;
  slot: Slot;
}

export function Week({ week, setWeek, openDish }: { week: string; setWeek: (w: string) => void; openDish: (id: string) => void }) {
  const { data } = useStore();
  const [adding, setAdding] = useState<Target | null>(null);
  const [menu, setMenu] = useState<(Target & { index: number }) | null>(null);
  const [shiftFrom, setShiftFrom] = useState<string | null>(null);
  const shiftPlan = shiftFrom ? planDinnerShift(data, shiftFrom) : null;
  const [leftoverFrom, setLeftoverFrom] = useState<(Target & { dishId: string }) | null>(null);
  const t = today();
  // 左右スワイプで週を移る
  const swipe = useWeekSwipe(week, setWeek);
  const go = swipe.go;
  const dishName = (id: string) => data.dishes.find((d) => d.id === id)?.name ?? '（削除された料理）';
  const hasDefault = breakfastDefault(data).length > 0;
  const dinnerDef = dinnerDefault(data);

  const menuEntry = menu ? slotEntries(data, menu.date, menu.slot)[menu.index] : undefined;
  const menuDish = menuEntry ? data.dishes.find((d) => d.id === menuEntry.dish_id) : undefined;

  const [noteDate, setNoteDate] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const openNote = (date: string) => {
    setNoteText(dayNote(data, date));
    setNoteDate(date);
  };

  // 開いたとき（と今日を含む週に移ったとき）は今日の欄までスクロールする。
  // タブを替えたときの「先頭へ戻す」より後に動くよう、次の描画で行う
  const thisWeek = week === weekStart(t);
  useEffect(() => {
    if (!thisWeek) return;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('.day.today');
      if (!el) return;
      const hdr = document.querySelector<HTMLElement>('.hdr')?.offsetHeight ?? 0;
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - hdr - 8) });
    });
    return () => cancelAnimationFrame(id);
  }, [thisWeek]);

  // ほかの週へ移ったら、その週の先頭（週の表示）から見せる
  useEffect(() => {
    if (thisWeek) return;
    const id = requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    return () => cancelAnimationFrame(id);
  }, [week]);

  return (
    <>
      <WeekBar week={week} home={weekStart(t)} onChange={(w) => go(w > week ? 1 : -1, w)} />
      <div {...swipe.props} key={week}>
      {weekDates(week).map((date) => {
        const dow = dayOfWeek(date);
        const custom = isBreakfastCustom(data, date);
        return (
          <div key={date} className={`day${date === t ? ' today' : ''}${date < t ? ' past' : ''}`}>
            <h3>
              <span className={dow === 6 ? 'sat' : dow === 0 ? 'sun' : ''}>{mdw(date)}</span>
              {date === t && <span className="tag">今日</span>}
              <button className={`daynote${dayNote(data, date) ? '' : ' empty'}`} onClick={() => openNote(date)}>
                {dayNote(data, date) || '＋ メモ'}
              </button>
            </h3>
            {SLOTS.map((slot) => {
              const entries = slotEntries(data, date, slot);
              const isDef = slot === 'breakfast' && entries.length > 0 && entries[0].isDefault;
              // 手で変えた日の夕食に、いつもの夕食（ごはん）が足りなければ戻せるように
              const dinnerMissing =
                slot === 'dinner' &&
                isDinnerCustom(data, date) &&
                !entries.some((e) => e.eatout) &&
                dinnerDef.some((b) => !entries.some((e) => !e.leftover && sameDish(data, e.dish_id, b.dish_id)));
              return (
                <div className="slot" key={slot}>
                  <span className={`sl ${slot}`}>{SLOT_LABEL[slot]}</span>
                  {entries.map((e, i) => (
                    <button
                      key={e.meal?.id ?? `def${i}`}
                      className={`chip${e.isDefault ? ' def' : ''}${e.leftover ? ' left' : ''}${e.eatout ? ' eatout' : ''}${e.frozen ? ' frozen' : ''}`}
                      onClick={() => setMenu({ date, slot, index: i })}
                    >
                      {e.eatout || e.frozen ? (
                        <>
                          {e.eatout ? '🍴 外食' : '🍲 冷凍食品'}
                          {e.note && <small className="place">{e.note}</small>}
                        </>
                      ) : (
                        <>
                      {e.meal && wishOfMeal(data, e.meal.id) && <span title="食べたいものから">🙋</span>}
                      {e.leftover && <span title="残り物">🍛</span>}
                      {dishName(e.dish_id)}
                      {e.leftover ? <small className="lefttag">残り</small> : e.scale !== 1 && <em>{scaleLabel(e.scale)}</em>}
                        </>
                      )}
                    </button>
                  ))}
                  {isDef && <span className="deflabel">いつもの</span>}
                  <button className="add" aria-label={`${mdw(date)}${SLOT_NAME[slot]}に追加`} onClick={() => setAdding({ date, slot })}>
                    ＋
                  </button>
                  {slot === 'breakfast' && custom && hasDefault && (
                    <button className="btn ghost" style={{ fontSize: 11, marginLeft: 'auto' }} onClick={() => restoreBreakfast(date)}>
                      いつもの朝食に戻す
                    </button>
                  )}
                  {dinnerMissing && (
                    <button className="btn ghost" style={{ fontSize: 11, marginLeft: 'auto' }} onClick={() => restoreDinner(date)}>
                      {dinnerDef.map((b) => dishName(b.dish_id)).join('・')}を戻す
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      </div>

      {adding && (
        <DishPicker
          title={`${mdw(adding.date)}${SLOT_NAME[adding.slot]}に追加`}
          withWishes
          withLeftover
          onClose={() => setAdding(null)}
          onEatout={(place) => {
            addEatout(adding.date, adding.slot, place);
            setAdding(null);
          }}
          onFrozen={(memo) => {
            addFrozen(adding.date, adding.slot, memo);
            setAdding(null);
          }}
          onPick={(dishId, scale, opts) => {
            addMeal(adding.date, adding.slot, dishId, scale, opts);
            setAdding(null);
          }}
        />
      )}

      {shiftFrom && shiftPlan && (
        <Dialog title={`${mdw(shiftFrom)}の夕食を 1 日ずつ後ろへ`}>
          <p className="note">{mdw(shiftFrom)}の夕食は空になります。空いている日の手前までを、次の日にずらします。</p>
          <ul className="pendinglist">
            {shiftPlan.moves.map((mv) => (
              <li key={mv.from}>
                {mdw(mv.from)} → {mdw(mv.to)}：{mv.meals.map((m) => dishName(m.dish_id) + (m.leftover === 'TRUE' ? '（残り）' : '')).join('、')}
              </li>
            ))}
            {shiftPlan.overflow.length > 0 && (
              <li>
                金曜からあふれる：
                {shiftPlan.overflow.map((m) => dishName(m.dish_id) + (m.leftover === 'TRUE' ? '（残り・外すだけ）' : '')).join('、')}
                {shiftPlan.overflow.some((m) => m.leftover !== 'TRUE') && ' → 食べたいものに戻します'}
              </li>
            )}
          </ul>
          <div className="row">
            <button className="btn block" onClick={() => setShiftFrom(null)}>
              やめる
            </button>
            <button
              className="btn primary block"
              onClick={() => {
                shiftDinners(shiftFrom);
                setShiftFrom(null);
              }}
            >
              ずらす
            </button>
          </div>
        </Dialog>
      )}

      {leftoverFrom && (
        <SlotPicker
          title={`「${dishName(leftoverFrom.dishId)}」の残りをいつ食べる？`}
          note={`${mdw(leftoverFrom.date)}${SLOT_NAME[leftoverFrom.slot]}に作った分の残りです。買い物リストには入りません。多めに作るときは、作る日の倍率を上げてください。`}
          initialWeek={week}
          minDate={leftoverFrom.date}
          withScale={false}
          onClose={() => setLeftoverFrom(null)}
          onSubmit={(t) => {
            addMeal(t.date, t.slot, leftoverFrom.dishId, 1, { leftover: true });
            setLeftoverFrom(null);
          }}
        />
      )}

      {menu && (menuEntry?.eatout || menuEntry?.frozen) && (
        <Sheet
          title={
            <>
              {mdw(menu.date)}
              {SLOT_NAME[menu.slot]}：{menuEntry.eatout ? '🍴 外食' : '🍲 冷凍食品'}
            </>
          }
          onClose={() => setMenu(null)}
        >
          <p className="note">
            {menuEntry.eatout
              ? '材料なしの枠です。買い物リストには入りません。「作れなかった」でずらすときも動きません。'
              : '何を買うかは未定の枠です。買い物リストに「冷凍食品」として入ります（売り場は「冷凍」）。'}
          </p>
          <div className="field">
            <label htmlFor="meal-note">{menuEntry.eatout ? 'どこで食べる？' : 'メモ（何にするか）'}</label>
            <input
              id="meal-note"
              className="input"
              key={menuEntry.meal?.id}
              defaultValue={menuEntry.note}
              placeholder="（任意）"
              onBlur={(e) => e.target.value.trim() !== menuEntry.note && setMealNote(menu.date, menu.slot, menu.index, e.target.value)}
            />
          </div>
          <div className="menu">
            {menuEntry.frozen && menu.slot === 'dinner' && (
              <button
                onClick={() => {
                  setShiftFrom(menu.date);
                  setMenu(null);
                }}
              >
                ⏩ 作れなかった（夕食を 1 日ずつ後ろへ）
              </button>
            )}
            <button
              className="danger"
              onClick={() => {
                removeMeal(menu.date, menu.slot, menu.index);
                setMenu(null);
              }}
            >
              この枠から外す
            </button>
          </div>
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setMenu(null)}>
            閉じる
          </button>
        </Sheet>
      )}

      {menu && menuEntry && !menuEntry.eatout && !menuEntry.frozen && (
        <Sheet
          title={
            <>
              {mdw(menu.date)}
              {SLOT_NAME[menu.slot]}：{dishName(menuEntry.dish_id)}
            </>
          }
          onClose={() => setMenu(null)}
        >
          {menuEntry.isDefault && (
            <p className="note">
              {menu.slot === 'dinner' ? 'いつもの夕食です（設定で変えられます）。' : 'いつもの朝食です。'}変えると、この日だけ手で変えた{menu.slot === 'dinner' ? '夕食' : '朝食'}になります。
            </p>
          )}
          {menuEntry.meal && wishOfMeal(data, menuEntry.meal.id) && <p className="note">🙋 食べたいものから置いた料理です。外すと食べたいものに戻ります。</p>}
          {menuEntry.leftover ? (
            <p className="note">🍛 残り物です。買い物リストには入りません。</p>
          ) : (
            <ScalePicker value={menuEntry.scale} onChange={(s) => setMealScale(menu.date, menu.slot, menu.index, s)} />
          )}
          <div className="menu">
            {menu.slot === 'dinner' && !menuEntry.isDefault && (
              <button
                onClick={() => {
                  setShiftFrom(menu.date);
                  setMenu(null);
                }}
              >
                ⏩ 作れなかった（夕食を 1 日ずつ後ろへ）
              </button>
            )}
            {!menuEntry.leftover && (
              <button
                onClick={() => {
                  setLeftoverFrom({ date: menu.date, slot: menu.slot, dishId: menuEntry.dish_id });
                  setMenu(null);
                }}
              >
                🍛 残りを別の日に置く
              </button>
            )}
            {menuEntry.leftover ? (
              <button onClick={() => setMealLeftover(menu.date, menu.slot, menu.index, false)}>作る料理に戻す（買い物に入れる）</button>
            ) : (
              <button onClick={() => setMealLeftover(menu.date, menu.slot, menu.index, true)}>残り物にする（買い物に入れない）</button>
            )}
            {menuDish && (
              <button
                onClick={() => {
                  setMenu(null);
                  openDish(menuDish.id);
                }}
              >
                料理を編集する
              </button>
            )}
            <button
              className="danger"
              onClick={() => {
                removeMeal(menu.date, menu.slot, menu.index);
                setMenu(null);
              }}
            >
              この枠から外す
            </button>
          </div>
          {menuDish && <Recipe data={data} dish={menuDish} scale={menuEntry.leftover ? 1 : menuEntry.scale} />}
          <button className="btn block" style={{ marginTop: 12 }} onClick={() => setMenu(null)}>
            閉じる
          </button>
        </Sheet>
      )}
      {noteDate && (
        <Sheet title={`${mdw(noteDate)}のメモ`} onClose={() => setNoteDate(null)}>
          <div className="field">
            <input
              className="input"
              autoFocus
              value={noteText}
              placeholder="在宅勤務・飲み会 など"
              onChange={(e) => setNoteText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) (setDayNote(noteDate, noteText), setNoteDate(null));
              }}
            />
          </div>
          <div className="row">
            {dayNote(data, noteDate) && (
              <button className="btn block" onClick={() => (setDayNote(noteDate, ''), setNoteDate(null))}>
                消す
              </button>
            )}
            <button className="btn primary block" onClick={() => (setDayNote(noteDate, noteText), setNoteDate(null))}>
              決める
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
