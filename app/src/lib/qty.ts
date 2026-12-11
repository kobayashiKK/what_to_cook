// 分量の解析と表示。'300' '1.5' '1/2' '1 1/2' は数字、'少々' などは文字として扱う。

/** 全角数字・記号を半角にする */
export function normalizeQty(s: string): string {
  return s
    .replace(/[０-９．／]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, ' ')
    .trim();
}

/** 数字として読めれば数値、読めなければ null */
export function parseQty(raw: string | undefined): number | null {
  if (raw == null) return null;
  const s = normalizeQty(raw);
  if (s === '') return null;
  let m = s.match(/^(\d+(?:\.\d+)?)$/);
  if (m) return Number(m[1]);
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m && Number(m[2]) !== 0) return Number(m[1]) / Number(m[2]);
  m = s.match(/^(\d+) (\d+)\/(\d+)$/);
  if (m && Number(m[3]) !== 0) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  return null;
}

const FRACTIONS: [number, string][] = [
  [0.25, '1/4'],
  [1 / 3, '1/3'],
  [0.5, '1/2'],
  [2 / 3, '2/3'],
  [0.75, '3/4'],
];

/** 表示用。1 未満のよくある分数は分数で、それ以外は小数第 2 位まで（末尾の 0 は出さない） */
export function formatQty(n: number): string {
  if (n > 0 && n < 1) {
    for (const [v, label] of FRACTIONS) if (Math.abs(n - v) < 0.005) return label;
  }
  const r = Math.round(n * 100) / 100;
  return String(r);
}

/** 倍率。空や不正な値は 1 */
export function parseScale(s: string | undefined): number {
  const n = parseQty(s ?? '');
  return n && n > 0 ? n : 1;
}

export function scaleLabel(n: number): string {
  return `×${Math.round(n * 100) / 100}`;
}
