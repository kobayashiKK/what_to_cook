import { recipeLines } from '../lib/model';
import { scaleLabel } from '../lib/qty';
import type { Data, Dish } from '../lib/types';

/** 献立のチップから見るレシピ：材料（倍率込み）・メモ・レシピのリンク */
export function Recipe({ data, dish, scale }: { data: Data; dish: Dish; scale: number }) {
  const lines = recipeLines(data, dish.id, scale);
  const url = /^https?:\/\//.test(dish.url.trim()) ? dish.url.trim() : '';
  if (!lines.length && !dish.memo.trim() && !url) {
    return <p className="note recipe-empty">レシピ（材料・メモ・URL）がまだありません。「料理を編集する」から入れられます。</p>;
  }
  return (
    <div className="recipe">
      {lines.length > 0 && (
        <>
          <div className="rh">材料{scale !== 1 && <em>（{scaleLabel(scale)} の分量）</em>}</div>
          <ul>
            {lines.map((l, i) => (
              <li key={i} className={l.seasoning ? 'seasoning' : ''}>
                <span>{l.name}</span>
                <span className="q">{l.qty}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {dish.memo.trim() && (
        <>
          <div className="rh">メモ</div>
          <p className="memo">{dish.memo}</p>
        </>
      )}
      {url && (
        <a className="btn block" href={url} target="_blank" rel="noopener noreferrer">
          レシピのページを開く ↗
        </a>
      )}
    </div>
  );
}
