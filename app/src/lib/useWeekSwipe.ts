import { useRef, useState, type TouchEvent } from 'react';
import { addDays } from './dates';
import { swipeStep } from './swipe';

/**
 * 左右スワイプで週を移る（献立・買い物で共通）。どちらから来たかでスライドの向きを変える。
 * 返す props を週の中身を包む要素に付ける（包む要素には key={week} を付けてアニメーションをやり直す）。
 */
export function useWeekSwipe(week: string, setWeek: (w: string) => void) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [slide, setSlide] = useState<'' | 'next' | 'prev'>('');
  const go = (step: -1 | 1, to = addDays(week, step * 7)) => {
    setSlide(step > 0 ? 'next' : 'prev');
    setWeek(to);
  };
  const props = {
    className: `weekdays${slide ? ` slide-${slide}` : ''}`,
    onTouchStart: (e: TouchEvent) => {
      const p = e.touches[0];
      touch.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = touch.current;
      touch.current = null;
      if (!s) return;
      const p = e.changedTouches[0];
      const step = swipeStep(p.clientX - s.x, p.clientY - s.y);
      if (step) go(step);
    },
  };
  return { go, props };
}
