import { useState } from 'react';
import { DishPicker } from '../components/DishPicker';
import { ScalePicker } from '../components/ScalePicker';
import { Dialog, Sheet } from '../components/Sheet';
import { WeekBar } from '../components/WeekBar';
import { addMeal, addWish, removeWish, unplanWish, updateWish } from '../lib/actions';
import { dayOfWeek, mdw, today, weekDates } from '../lib/dates';
import { visibleWishes } from '../lib/model';
import { useStore } from '../lib/store';
import { SLOT_LABEL, SLOT_NAME, SLOTS, type Slot, type Wish } from '../lib/types';

/** 食べたいもの（S9）。日にちに関係なく登録し、料理担当が献立に割り振る */
export function Wishes({ week, adding, setAdding, openDish }: { week: string; adding: boolean; setAdding: (b: boolean) => void; openDish: (id: string) => void }) {
  const { data, server } = useStore();
  const t = today();
  const { open, planned } = visibleWishes(data, t);
  const [selected, setSelected] = useState<Wish | null>(null);
  const [assigning, setAssigning] = useState<Wish | null>(null);
  const dishName = (id: string) => data.dishes.find((d) => d.id === id)?.name ?? '（削除された料理）';
  const noItems = (dishId: string) => !data.dish_items.some((i) => i.dish_id === dishId);
  // 保存前に追加したもの（まだ updated_at が無い）は末尾に
  const isNew = (w: Wish) => !server.wishes.some((x) => x.id === w.id);

  return (
    <>
      <p className="note" style={{ margin: '0 2px 10px' }}>
        食べたいものを日にちに関係なく書いておき、献立の「＋」や、ここから日にちに割り振ります。
      </p>
      <div className="sec">まだ予定なし（{open.length}）</div>
      {open.length > 0 ? (
        <div className="group">
          {open.map((w) => (
            <button key={w.id} className="item" onClick={() => setSelected(w)}>
              <span className="nm">
                {dishName(w.dish_id)}
                {noItems(w.dish_id) && <span className="seas">材料なし</span>}
                {isNew(w) && <span className="hand">未保存</span>}
                {w.memo && (
                  <>
                    <br />
                    <span className="note">{w.memo}</span>
                  </>
                )}
              </span>
              <span className="btn" onClick={(e) => (e.stopPropagation(), setAssigning(w))}>
                日にちを決める
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="empty">食べたいものはありません。右上の「＋ 追加」から書けます。</p>
      )}

      {planned.length > 0 && (
        <>
          <div className="sec">予定あり（{planned.length}）</div>
          <div className="group">
            {planned.map((w) => {
              const m = data.meals.find((x) => x.id === w.meal_id);
              return (
                <button key={w.id} className="item done" onClick={() => setSelected(w)}>
                  <span className="nm" style={{ textDecoration: 'none' }}>
                    {dishName(w.dish_id)}
                    {w.memo && <span className="seas">{w.memo}</span>}
                  </span>
                  <span className="qty">
                    {mdw(w.planned_date)}
                    {m ? SLOT_NAME[m.slot] : ''}に予定
                  </span>
                </button>
              );
            })}
          </div>
          <p className="note">予定の日が過ぎると、リストから消えます。</p>
        </>
      )}

      {adding && (
        <DishPicker
          title="食べたいものを追加"
          withScale={false}
          onClose={() => setAdding(false)}
          onPick={(dishId) => {
            addWish(dishId);
            setAdding(false);
          }}
        />
      )}
      {selected && (
        <WishMenu
          wish={data.wishes.find((w) => w.id === selected.id) ?? selected}
          name={dishName(selected.dish_id)}
          onClose={() => setSelected(null)}
          onAssign={() => (setAssigning(selected), setSelected(null))}
          onEditDish={() => (openDish(selected.dish_id), setSelected(null))}
        />
      )}
      {assigning && <AssignSheet wish={assigning} name={dishName(assigning.dish_id)} initialWeek={week} onClose={() => setAssigning(null)} />}
    </>
  );
}

function WishMenu({ wish, name, onClose, onAssign, onEditDish }: { wish: Wish; name: string; onClose: () => void; onAssign: () => void; onEditDish: () => void }) {
  const [memo, setMemo] = useState(wish.memo);
  const [confirmUnplan, setConfirmUnplan] = useState(false);
  const planned = !!wish.planned_date;
  const close = () => {
    if (memo.trim() !== wish.memo) updateWish({ ...wish, memo: memo.trim() });
    onClose();
  };
  return (
    <Sheet title={`🙋 ${name}`} onClose={close}>
      <div className="field">
        <label>メモ（任意）</label>
        <input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="例：辛めで、週末に" />
      </div>
      {planned && <p className="note">{mdw(wish.planned_date)}に予定しています。</p>}
      <div className="menu">
        {!planned && <button onClick={() => (close(), onAssign())}>日にちを決めて献立に入れる</button>}
        {planned && <button onClick={() => setConfirmUnplan(true)}>予定を取り消す（献立から外す）</button>}
        <button onClick={() => (close(), onEditDish())}>料理を編集する（材料・レシピ）</button>
        <button
          className="danger"
          onClick={() => {
            removeWish(wish.id);
            onClose();
          }}
        >
          食べたいものから消す{planned ? '（献立はそのまま）' : ''}
        </button>
      </div>
      <button className="btn block" style={{ marginTop: 12 }} onClick={close}>
        閉じる
      </button>
      {confirmUnplan && (
        <Dialog title="予定を取り消しますか？">
          <p className="note">
            {mdw(wish.planned_date)}の献立から「{name}」を外し、まだ予定なしに戻します。
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn block" onClick={() => setConfirmUnplan(false)}>
              やめる
            </button>
            <button
              className="btn primary block"
              onClick={() => {
                unplanWish(wish);
                onClose();
              }}
            >
              取り消す
            </button>
          </div>
        </Dialog>
      )}
    </Sheet>
  );
}

/** 日にちと朝昼晩を選んで献立に入れる */
function AssignSheet({ wish, name, initialWeek, onClose }: { wish: Wish; name: string; initialWeek: string; onClose: () => void }) {
  const t = today();
  const [week, setWeek] = useState(initialWeek);
  const [target, setTarget] = useState<{ date: string; slot: Slot } | null>(null);
  const [scale, setScale] = useState(1);
  return (
    <Sheet title={`「${name}」をいつ作る？`} onClose={onClose}>
      <WeekBar week={week} onChange={setWeek} />
      <div className="assign">
        {weekDates(week).map((date) => {
          const dow = dayOfWeek(date);
          return (
            <div key={date} className={`arow${date < t ? ' past' : ''}`}>
              <span className={`d ${dow === 6 ? 'sat' : dow === 0 ? 'sun' : ''}`}>{mdw(date)}</span>
              {SLOTS.map((slot) => (
                <button
                  key={slot}
                  disabled={date < t}
                  className={`aslot ${slot}${target?.date === date && target.slot === slot ? ' on' : ''}`}
                  onClick={() => setTarget({ date, slot })}
                >
                  {SLOT_LABEL[slot]}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <ScalePicker value={scale} onChange={setScale} />
      <div className="row">
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button
          className="btn primary block"
          disabled={!target}
          onClick={() => {
            if (!target) return;
            addMeal(target.date, target.slot, wish.dish_id, scale, wish.id);
            onClose();
          }}
        >
          {target ? `${mdw(target.date)}${SLOT_NAME[target.slot]}に入れる` : '日にちを選ぶ'}
        </button>
      </div>
    </Sheet>
  );
}
