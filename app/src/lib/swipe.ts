// 左右スワイプの判定（献立の週の移動に使う）。

/** 横に 60px 以上、かつ縦の動きの 1.5 倍以上動いたら週を移る。左へ払う → 次の週（+1）、右へ払う → 前の週（-1） */
export function swipeStep(dx: number, dy: number, min = 60): -1 | 0 | 1 {
  if (Math.abs(dx) < min || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
