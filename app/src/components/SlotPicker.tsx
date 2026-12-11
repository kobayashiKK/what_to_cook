import { useState } from 'react';
import { dayOfWeek, mdw, today, weekDates } from '../lib/dates';
import { SLOT_LABEL, SLOT_NAME, SLOTS, type Slot } from '../lib/types';
import { ScalePicker } from './ScalePicker';
import { Sheet } from './Sheet';
import { WeekBar } from './WeekBar';

export interface SlotTarget {
  date: string;
  slot: Slot;
}

/** 日にちと朝・昼・晩を選ぶ。minDate より前の日は選べない */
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
  const [target, setTarget] = useState<SlotTarget | null>(null);
  const [scale, setScale] = useState(1);
  return (
    <Sheet title={title} onClose={onClose}>
      {note && <p className="note" style={{ marginTop: -4, marginBottom: 8 }}>{note}</p>}
      <WeekBar week={week} onChange={setWeek} />
      <div className="assign">
        {weekDates(week).map((date) => {
          const dow = dayOfWeek(date);
          const past = date < minDate;
          return (
            <div key={date} className={`arow${past ? ' past' : ''}`}>
              <span className={`d ${dow === 6 ? 'sat' : dow === 0 ? 'sun' : ''}`}>{mdw(date)}</span>
              {SLOTS.map((slot) => (
                <button
                  key={slot}
                  disabled={past}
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
