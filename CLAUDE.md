# CLAUDE.md

## このリポジトリ
アプリ名「なにたべ？」。食べたいもの・献立・買い物リストのアプリ。スプレッドシート × Apps Script × ブラウザアプリ（GitHub Pages）の構成。
仕様の正は `docs/basic-design.md`。仕様を変えたら設計書と `docs/test-spec.md` も直す。

## 構成
- `gas/Code.gs`：Apps Script（ping / getAll / getRange / save、合言葉、楽観ロック）。列の正は `SHEETS`。
- `app/src/lib/types.ts`：行型と `COLUMNS`（`SHEETS` とそろえる）。
- `app/src/lib/store.ts`：状態管理。編集は未保存の変更に溜め、保存でまとめて送る（自動保存はしない。チェック・手で追加・次の土曜分は保存時に競合を判定しない）。
- `app/src/lib/shopping.ts`：買い物リストの集計。`model.ts`：いつもの朝食・設定。`actions.ts`：画面からの編集操作。
- 食べたいもの（`wishes`）：献立に入れると `meal_id`・`planned_date` が入る。献立から外す操作では必ず未割り当てに戻す（`actions.ts`）。
- 残り物：`meals.leftover = 'TRUE'`。買い物リストに入れない（`shopping.ts`）。列を足すときは `SHEETS` の末尾に。Apps Script が保存時・setup 時に足りない列を末尾に足す（`ensureColumns_`）。
- 外食：`meals.eatout = 'TRUE'`、`dish_id` は空、場所は `note`。買い物リストに入れない。夕食をずらすときは動かさず、その日を飛ばす（`model.ts` の `planDinnerShift`）。
- いつもの夕食：`dinner_default`（無ければ「ごはん」）。朝と違い置いた料理の前に足す。外すと `dinner_custom:日付` で書き出す（`model.ts` の `slotEntries`、`actions.ts` の `materializeDinner`）。テストの fixture は空にしてある。
- 冷凍食品の仮置き：`meals.frozen = 'TRUE'`、`dish_id` は空、メモは `note`。買い物リストでは `FROZEN_ID` の 1 行（「冷凍食品 n 食分」）。
- 買えなかった物：`moveToNextWeek` が次の週の `extras`（`from_week` 付き）を作り、今週の checks 行（`haveKey`）の `moved` にその id。`shopping.ts` が `movedLines` に分け、品数に数えない。
- 数えない売り場の手で追加した物：チェックなしなら次の週以降にも出す（`shopping.ts` の `carriedExtras`、`CARRY_WEEKS` 週まで）。行は書かず表示で計算。引き継いだ週のチェック等は `週|extra.id|` の checks 行、「もう探さない」は `moved = 'STOP'`。
- 買い物の完了：設定 `shop_done:週`。買い物タブを開いたとき今の週が完了済みなら次の週を出す（`App.tsx`）。献立の週（`week`）と買い物の週（`shopWeek`）は別。
- 日付のメモ：設定 `day_note:日付`（`model.ts` の `dayNote`、`actions.ts` の `setDayNote`）。
- 来週の夕食が未定のアラート：木・金だけ（`model.ts` の `dinnerAlertWeek`・`undecidedDinners`、表示は `App.tsx`）。ごはんだけの日は未定。
- 起動時のタブ：平日は献立、土日は買い物（その週を完了済みなら献立）。`model.ts` の `startTab`。
- 家にある分：`checks.have`（`'ALL'` か数字）。`shopping.ts` が買う側と `haveLines` に分ける。手で追加した物は `週|extra.id|` の checks 行。古い `checked = 'SKIP'` は全部家にあると読む。
- `app/src/lib/demo.ts`：デモモードの疑似サーバー（シードは `SHEETS` と同じ列）。

## 約束ごと
- 値はすべて文字列。日付は `YYYY-MM-DD`、真偽は `'TRUE'`/`'FALSE'`。
- 週は土曜始まり（`weekStart`）。
- Apps Script へは `Content-Type: text/plain` で POST（`application/json` は CORS で失敗する）。
- 型チェックは `tsc --noEmit` だけ（`src/` に `.js` を出さない）。
- `today()` に依存するテストは `vi.useFakeTimers()` + `vi.setSystemTime()`。
- 既存の動きを説明するときは、先にコードを読んで `ファイル:行` を示す。
- URL・合言葉・個人データはコミットしない。
- `Code.gs` を変えたら、ユーザーに「新バージョン」での再デプロイを伝える。

## コマンド
`cd app && npm test` / `npm run build` / `npm run dev`
