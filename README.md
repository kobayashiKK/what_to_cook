# なにたべ？（what_to_cook）— 食べたいもの・献立・買い物リスト

1 週間（土曜〜金曜）の献立を朝・昼・晩の枠に組み、そこから買い物リストを自動で作るアプリ。
家族 2 人がスマホで使う。データは Google スプレッドシート、API は Google Apps Script、画面は GitHub Pages。

- 設計書：[docs/basic-design.md](docs/basic-design.md)
- 画面モック：[docs/mockups/](docs/mockups/)
- セットアップ：[docs/setup-gas.md](docs/setup-gas.md)
- テスト仕様：[docs/test-spec.md](docs/test-spec.md)

## 開発

```sh
cd app
npm install
npm run dev     # http://localhost:5173 （「デモモードで試す」でサーバー無しで動く）
npm test        # vitest
npm run build   # 型チェック＋ビルド
```

接続情報（ウェブアプリの URL・合言葉）と個人データはコミットしない。
