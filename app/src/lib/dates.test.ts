import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, defaultWeek, mdw, weekDates, weekStart } from './dates';

describe('weekStart（週の初日は土曜）', () => {
  it.each([
    ['2026-12-12', '2026-12-12'], // 土
    ['2026-12-13', '2026-12-12'], // 日
    ['2026-12-18', '2026-12-12'], // 金
    ['2026-12-19', '2026-12-19'], // 次の土
    ['2027-01-01', '2026-12-26'], // 年をまたぐ（金）
  ])('%s → %s', (d, w) => expect(weekStart(d)).toBe(w));
});

describe('weekDates', () => {
  it('土曜から金曜までの 7 日', () => {
    const ds = weekDates('2026-12-12');
    expect(ds).toHaveLength(7);
    expect(ds[0]).toBe('2026-12-12');
    expect(ds[6]).toBe('2026-12-18');
  });
});

describe('defaultWeek（起動時に開く週）', () => {
  afterEach(() => vi.useRealTimers());
  it('木曜は今日を含む週', () => {
    expect(defaultWeek(new Date(2026, 11, 17, 20, 0))).toBe('2026-12-12');
  });
  it('金曜 14:59 は今日を含む週', () => {
    expect(defaultWeek(new Date(2026, 11, 18, 14, 59))).toBe('2026-12-12');
  });
  it('金曜 15:00 以降は次の週', () => {
    expect(defaultWeek(new Date(2026, 11, 18, 15, 0))).toBe('2026-12-19');
  });
  it('土曜は今日からの週', () => {
    expect(defaultWeek(new Date(2026, 11, 19, 9, 0))).toBe('2026-12-19');
  });
});

describe('表示', () => {
  it('mdw', () => expect(mdw('2026-12-12')).toBe('12/12（土）'));
  it('addDays は月をまたぐ', () => expect(addDays('2026-12-31', 1)).toBe('2027-01-01'));
});
