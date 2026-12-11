const CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';

export function newId(prefix: string): string {
  let s = '';
  const buf = new Uint32Array(10);
  crypto.getRandomValues(buf);
  for (const n of buf) s += CHARS[n % CHARS.length];
  return `${prefix}_${s}`;
}
