import { addDays, mdw } from '../lib/dates';

export function WeekBar({ week, onChange, suffix = '' }: { week: string; onChange: (w: string) => void; suffix?: string }) {
  return (
    <div className="weekbar">
      <button aria-label="前の週" onClick={() => onChange(addDays(week, -7))}>
        ‹
      </button>
      <span className="t">
        {mdw(week)} 〜 {mdw(addDays(week, 6))}
        {suffix}
      </span>
      <button aria-label="次の週" onClick={() => onChange(addDays(week, 7))}>
        ›
      </button>
    </div>
  );
}
