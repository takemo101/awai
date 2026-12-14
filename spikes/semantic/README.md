# Spike D: 選択肢の意味判定（MediaPipe Decision Maker・ブラウザ）

問い: 文字起こし → 選択肢の id の判定を、**ブラウザ内の小さなモデル**でできるか。日本語で、今の照合（`matchOption`）より、安全か。

## 方式

- `@mediapipe/tasks-decision` 1.4.0（Google・Apache-2.0）の `DecisionMaker`。モデルは EmbeddingGemma 2 Text 270M（約 165MB・int4・100 以上の言語）。WebGPU が要る。
- 3 通りを比べる：**zero**（選択肢の説明だけ）・**head1**（固定ヘッド。学習例 約 110 件）・**head2**（同じ例を、前置き・語尾で水増しした約 1,000 件）。固定ヘッドは、ブラウザ内で学習して書き出す（`exportFittedHeadChoice`。約 12〜15KB）。
- 各場面の選択肢に、「その他」を足す（打ち消し・無関係・迷い）。
- 検証データ（`data/scenes.ts`）：4 場面（聞こえる/応答して・水路へ/回廊へ・呼ぶ/黙る・叩く/聞き取る/隠れる）の、**手で書いた**日本語の発話 141 件（言い換え・打ち消し・音の誤りを模した表記・対比・迷い・無関係・他の場面の言葉）。録音ではない。学習例と評価の発話は、重ならない（`test/data.test.ts`）。

## 実行

```sh
bun install
cp node_modules/@mediapipe/tasks-decision/wasm/* public/mediapipe/        # wasm を、同じ起点から配る
mkdir -p public/models && curl -L -o public/models/embeddinggemma-2-text-270m.litertlm \
  "https://huggingface.co/litert-community/embeddinggemma-2-text-270m-litert-lm/resolve/main/embeddinggemma-2-text-270m.litertlm"
bun test               # データの検査
bun run dev            # http://127.0.0.1:5176/ を、WebGPU のあるブラウザで開く（タイトルが DONE になるまで。約 2 分）
bun tools/report.ts    # out/results.json を集計
```

## 限界

- 発話は、AI が書いた文字列。**実際の認識結果（Vosk・sherpa の出力の誤り方）ではない**。実声・実マイクは、未確認。
- 評価 141 件（選択肢を言った 95・その他 46）は少ない。差は、ばらつきの範囲かもしれない。
- 測ったのは、Apple の GPU（Metal）の Chromium（headless）だけ。WebGPU の使えない環境・低性能な GPU・Safari・Firefox は、未確認。
- Jev・bekko・Tiny-Jev・NLI は、比べていない。**比べない**（利用者の判断：2026-12-14。Jev は採用しない。MediaPipe に絞る）。
