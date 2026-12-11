import type { ReactNode } from 'react';

/** 下から出るシート。背景を押すと閉じる */
export function Sheet({ title, onClose, children }: { title?: ReactNode; onClose: () => void; children: ReactNode }) {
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
  return (
    <div className="dim center">
      <div className="dialog" role="alertdialog">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}
