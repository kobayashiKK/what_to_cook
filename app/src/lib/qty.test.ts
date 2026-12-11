import { describe, expect, it } from 'vitest';
import { formatQty, parseQty, parseScale } from './qty';

describe('parseQty', () => {
  it.each([
    ['300', 300],
    ['1.5', 1.5],
    ['1/2', 0.5],
    ['1 1/2', 1.5],
    ['３００', 300],
    ['１／２', 0.5],
    [' 2 ', 2],
  ])('%s は数字 %d', (s, n) => expect(parseQty(s)).toBe(n));
  it.each(['少々', '適量', '', '1/0', 'abc'])('%s は数字ではない', (s) => expect(parseQty(s)).toBeNull());
});

describe('formatQty', () => {
  it.each([
    [600, '600'],
    [0.5, '1/2'],
    [0.25, '1/4'],
    [0.75, '3/4'],
    [1.5, '1.5'],
    [1 / 3, '1/3'],
    [0.1 + 0.2, '0.3'],
    [2.333333, '2.33'],
  ])('%d → %s', (n, s) => expect(formatQty(n)).toBe(s));
});

describe('parseScale', () => {
  it('空は 1', () => expect(parseScale('')).toBe(1));
  it('2', () => expect(parseScale('2')).toBe(2));
  it('0 や不正は 1', () => {
    expect(parseScale('0')).toBe(1);
    expect(parseScale('x')).toBe(1);
  });
});
