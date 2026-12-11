// 日付は常に 'YYYY-MM-DD' 文字列で扱う（端末のローカル時刻）。

const pad = (n: number) => String(n).padStart(2, '0');

export function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(): string {
  return toYmd(new Date());
}

export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return toYmd(d);
}

/** 0=日 … 6=土 */
export function dayOfWeek(s: string): number {
  return parseYmd(s).getDay();
}

const WD = ['日', '月', '火', '水', '木', '金', '土'];

export function weekdayLabel(s: string): string {
  return WD[dayOfWeek(s)];
}

/** その日以前で最も近い土曜日（週の初日） */
export function weekStart(s: string): string {
  const dow = dayOfWeek(s);
  return addDays(s, -((dow + 1) % 7));
}

/** 週の 7 日（土〜金） */
export function weekDates(week: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(week, i));
}

/** 起動時に開く週。金曜 15 時以降は次の週。 */
export function defaultWeek(now: Date = new Date()): string {
  const w = weekStart(toYmd(now));
  if (now.getDay() === 5 && now.getHours() >= 15) return addDays(w, 7);
  return w;
}

/** '12/12（土）' */
export function mdw(s: string): string {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}/${d.getDate()}（${weekdayLabel(s)}）`;
}

/** '12/12' */
export function md(s: string): string {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
