import { addDays, mdw } from '../lib/dates';

/** 週の切り替え。home を渡すと、その週以外を見ているときに「今週に戻る」を出す */
export function WeekBar({ week, onChange, suffix = '', home }: { week: string; onChange: (w: string) => void; suffix?: string; home?: string }) {
  return (
    <div className="weekbar">
      <button aria-label="前の週" onClick={() => onChange(addDays(week, -7))}>
        ‹
      </button>
      <span className="t">
        {mdw(week)} 〜 {mdw(addDays(week, 6))}
        {suffix}
        {home && week !== home && (
          <button className="home" onClick={() => onChange(home)}>
            {week > home ? '‹ ' : ''}今週に戻る{week < home ? ' ›' : ''}
          </button>
        )}
      </span>
      <button aria-label="次の週" onClick={() => onChange(addDays(week, 7))}>
        ›
      </button>
    </div>
  );
}
