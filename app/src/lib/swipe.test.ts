import { describe, expect, it } from 'vitest';
import { swipeStep } from './swipe';

describe('スワイプで週を移る', () => {
  it('左へ払うと次の週、右へ払うと前の週', () => {
    expect(swipeStep(-100, 10)).toBe(1);
    expect(swipeStep(100, -10)).toBe(-1);
  });
  it('短い動き・縦のスクロールでは移らない', () => {
    expect(swipeStep(-40, 0)).toBe(0);
    expect(swipeStep(-80, 70)).toBe(0);
    expect(swipeStep(0, 300)).toBe(0);
  });
});
