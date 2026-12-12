import { useEffect, type ReactNode } from 'react';

/**
 * 見えている範囲（キーボードを除いた高さ）を CSS 変数 --vvh・--vvtop に入れる。
 * iPhone ではキーボードが出ても画面下に固定した要素は動かないので、シートが隠れないようにこれに合わせる。
 */
function useVisualViewport() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement.style;
    const update = () => {
      root.setProperty('--vvh', `${vv.height}px`);
      root.setProperty('--vvtop', `${vv.offsetTop}px`);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
}

/** 下から出るシート。背景を押すと閉じる */
export function Sheet({ title, onClose, children }: { title?: ReactNode; onClose: () => void; children: ReactNode }) {
  useVisualViewport();
  return (
    <div className="dim" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="grip" />
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

/** 中央に出るダイアログ（閉じるには中のボタンを使う） */
export function Dialog({ title, children }: { title: ReactNode; children: ReactNode }) {
  useVisualViewport();
  return (
    <div className="dim center">
      <div className="dialog" role="alertdialog">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
