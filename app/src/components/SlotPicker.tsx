import { useEffect, useState } from 'react';
import { addDays, dayOfWeek, mdw, today, weekDates, weekStart } from '../lib/dates';
import { useWeekSwipe } from '../lib/useWeekSwipe';
import { slotEntries, type SlotEntry } from '../lib/model';
import { ensureRange, useStore } from '../lib/store';
import type { Data } from '../lib/types';
import { SLOT_LABEL, SLOT_NAME, SLOTS, type Slot } from '../lib/types';
import { ScalePicker } from './ScalePicker';
import { Sheet } from './Sheet';
import { WeekBar } from './WeekBar';

export interface SlotTarget {
  date: string;
  slot: Slot;
}

/** 枠にもう入っている物の名前（外食・残り物・いつもの朝食も分かるように） */
function entryNames(data: Data, entries: SlotEntry[]): string[] {
  return entries.map((e) => {
    if (e.eatout) return `🍴外食${e.note ? `（${e.note}）` : ''}`;
    if (e.frozen) return `🍲冷凍食品${e.note ? `（${e.note}）` : ''}`;
    const name = data.dishes.find((d) => d.id === e.dish_id)?.name ?? '（削除された料理）';
    return e.leftover ? `🍛${name}` : name;
  });
}

/** 日にちと朝・昼・晩を選ぶ。minDate より前の日は選べない。枠にもう入っている料理も出す */
export function SlotPicker({
  title,
  note,
  initialWeek,
  minDate = today(),
  withScale = true,
  onSubmit,
  onClose,
}: {
  title: string;
  note?: string;
  initialWeek: string;
  minDate?: string;
  withScale?: boolean;
  onSubmit: (target: SlotTarget, scale: number) => void;
  onClose: () => void;
}) {
  const [week, setWeek] = useState(initialWeek);
  // 献立と同じく左右スワイプで週を移る
  const swipe = useWeekSwipe(week, setWeek);
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const [scale, setScale] = useState(1);
  const { data } = useStore();
  // 読み込んでいない週に移ったら読む
  useEffect(() => {
    void ensureRange(week, addDays(week, 6));
  }, [week]);
  const picked = target ? slotEntries(data, target.date, target.slot) : [];
  return (
    <Sheet title={title} onClose={onClose}>
      {note && <p className="note" style={{ marginTop: -4, marginBottom: 8 }}>{note}</p>}
      <WeekBar week={week} home={weekStart(today())} onChange={(w) => swipe.go(w > week ? 1 : -1, w)} />
      <div {...swipe.props} key={week}>
      <div className="assign">
        {weekDates(week).map((date) => {
          const dow = dayOfWeek(date);
          const past = date < minDate;
          return (
            <div key={date} className={`arow${past ? ' past' : ''}`}>
              <span className={`d ${dow === 6 ? 'sat' : dow === 0 ? 'sun' : ''}`}>{mdw(date)}</span>
              {SLOTS.map((slot) => {
                const entries = slotEntries(data, date, slot);
                const names = entryNames(data, entries);
                // いつもの朝食・夕食だけの枠は薄く出す（朝は「いつもの」、晩は料理名）
                const def = entries.length > 0 && entries.every((e) => e.isDefault);
                return (
                  <button
                    key={slot}
                    disabled={past}
                    className={`aslot ${slot}${target?.date === date && target.slot === slot ? ' on' : ''}${names.length ? ' filled' : ''}`}
                    onClick={() => setTarget({ date, slot })}
                  >
                    <b>{SLOT_LABEL[slot]}</b>
                    {names.length > 0 && <small className={def ? 'def' : ''}>{def && slot === 'breakfast' ? 'いつもの' : names.join('・')}</small>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      </div>
      {target && (
        <p className="note picked">
          {mdw(target.date)}
          {SLOT_NAME[target.slot]}：{picked.length ? `${entryNames(data, picked).join('、')}${picked.every((e) => e.isDefault) ? `（いつもの${target.slot === 'dinner' ? '夕食' : '朝食'}）` : ''} が入っています。ここに足します。` : '空いています。'}
        </p>
      )}
      {withScale ? <ScalePicker value={scale} onChange={setScale} /> : <div style={{ height: 12 }} />}
      <div className="row">
        <button className="btn block" onClick={onClose}>
          やめる
        </button>
        <button className="btn primary block" disabled={!target} onClick={() => target && onSubmit(target, scale)}>
          {target ? `${mdw(target.date)}${SLOT_NAME[target.slot]}に入れる` : '日にちを選ぶ'}
        </button>
      </div>
    </Sheet>
  );
}
