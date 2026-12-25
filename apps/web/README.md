# apps/web — ゲーム本体

配信者の物語の前半（開始〜母のこと）を、画面・声・声での選択で遊ぶ。構成は [構成説明](../../docs/architecture.md)。

## 動かす

```bash
bun tools/gen-voices.ts        # 台詞の声を macOS の say で作る（apps/web/public/voices/。git に入れない）
./tools/setup-web-assets.sh    # Vosk のモデル（spikes/recognition で取得したもの）をリンクする
pnpm --filter @sound-adv/web dev   # http://127.0.0.1:5180/
```

WebGPU が使えるブラウザ（Chrome・Edge の最近の版）と、ヘッドホンが要る。WebGPU とマイクは、安全な接続（https か localhost）でだけ使える。

## 遊び方

- 準備（耳 → 声 → 文字）のあと、物語が始まる。遊んでいる間の操作は、右上の歯車の設定（文字・音量・選択肢をもう一度・この声を飛ばす。開いている間は物語が止まる）。
- 選択は、言葉をそのまま言う（「もう一度」で読み直し）か、言葉を押す。キー：1・2・3（または ← →）・R・S・T。

## 確認用の URL

- `?from=<カード id>&chosen=人違い,思い出す`：途中から始める。`?debug=1` でカードへのリンク。
- `?voice=0`（声を使わない）・`?fakemic=人違い,思い出す`（マイクの代わりに合成音を、選択ごとに 1 語）・`?rec=0`（収録した声を使わない）。
- `?scene=1&synth=1`：合成のスペクトルで、画面の場面を `__stageScene(0〜9)` で見る。
- 進行の記録は `window.__stageLog`。

## 自分の声で収録する（開発用）

開発サーバーの `/rec.html`。録れた台詞だけが置き換わる。保存先は `apps/web/rec-data/`（端末の中だけ。git に入れない）。`public/` の外なので、製品のビルドには入らない。
