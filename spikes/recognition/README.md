# Spike A: 声コマンド認識（閉じた語彙・日本語）

問い: 場面ごとに2〜4個の短い日本語コマンドを、ブラウザ内（サーバー送信なし）で実用精度・実用遅延で認識できるか。

## 構成

| パス | 役割 |
| --- | --- |
| `commands.json` | 場面・選択肢・Vosk グラマー・表記ゆれ。ブラウザと Python 評価の共通定義 |
| `web/` | ブラウザ計測ハーネス（Vite + TS）。Vosk（グラマー）/ Whisper（transformers.js）/ Web Speech を同一条件で比較 |
| `eval/` | オフライン評価（Python）。`say` 合成音での回帰・グラマー調整・実声データの再評価 |

## 実声で測る（これが本題）

```sh
cd web && bun install && bun run dev      # http://127.0.0.1:5173
```

合成音のクリップ（macOS の `say`。git 管理外）は `./eval/gen_clips.sh` で `eval/clips/` に作り、ブラウザの自己診断用に `ln -s ../../eval/clips web/public/clips` で配信する。

Vosk モデルは `tmp/` に置いたものを `web/public/models/` に tar.gz 化して配信する（git 管理外）:

```sh
curl -LO https://alphacephei.com/vosk/models/vosk-model-small-ja-0.22.zip
unzip vosk-model-small-ja-0.22.zip -d tmp && tar -czf web/public/models/vosk-model-small-ja-0.22.tar.gz -C tmp vosk-model-small-ja-0.22
```

1. 有線ヘッドホン + そのマイクで開く。「エンジンを読み込む」→「マイク開始」（1.2 秒の無音キャリブレーション）。
2. 「ガイド付き試行を開始」。画面の指示どおり発声する（選択肢／独り言／無言がランダム順）。既定 5 回 × 10 コマンド + 独り言 + 無言。
3. 結果表の読み方: **誤選択**（別の分岐に進む）が最重要。**棄却**は聞き返しで済む。**OOD誤受理**は独り言の誤認。
4. 「結果 JSON を保存」→ `python eval/import_real.py <json>` → `python eval/eval_vosk.py eval/real` で、グラマーや閾値を変えて同じ録音を再評価できる。

Bluetooth ヘッドセットのマイク、ノイズ抑制 ON/OFF、スピーカー使用など、条件を変えて同じ手順を繰り返し、JSON の `meta` で区別する。

## オフライン（合成音）の結果

`say` の合成音 8 声 × 3 速度。実声の精度ではない。グラマー設計と実装の健全性確認用。

| 構成 | 正解 | 誤選択 | 独り言の誤受理 |
| --- | --- | --- | --- |
| 初版コマンド（聞く / 助けて / 違う）, `[unk]` 付き | 81.4% | 0% | 0% |
| 改版コマンド（聞き取る / 応答して / 取り消し）, `[unk]` 付き | 96.8% | 0% | 0% |
| 同, SNR 15 dB 白色雑音 | 97.4% | 0% | 0.2% |
| 同, SNR 5 dB | 77.6% | 0% | 0.6% |

- 失敗はほぼ「棄却」。別の選択肢に誤って確定した例は全構成で 0。
- 2〜3 モーラの語（聞く / 助けて / 違う）が弱い。3 モーラ以上で語彙内の単語になる語が強い。
- デコイ語の併記は効かない。`[unk]` 無しは正解率が上がるが独り言の誤受理が約 15%。
- 単語信頼度はほぼ 0.5 / 1.0 の二値で、しきい値調整の余地が小さい。
- ブラウザ（headless Chromium, wasm）の Vosk: 30 クリップで正解 28 / 誤選択 0 / OOD 誤受理 0、p50 163ms・p95 231ms（発声終了後にバッチ投入）。Python 版と傾向一致。
- 同条件の Whisper base（wasm）: 正解 19/30、p50 1.78s。短い語は別語に化ける（呼ぶ→「よく」）。閉じた語彙には不向き。

## Vosk 以外の候補（合成音、同一クリップ・同一判定）

`python eval/eval_alt.py <engine>`。自由文を出すエンジンは出力を選択肢に照合する（`web/src/match.ts` と同じ規則）。

| エンジン | 正解 | 誤選択 | 独り言の誤受理 | 備考 |
| --- | --- | --- | --- | --- |
| Vosk grammar（基準） | 96.8% | 0% | 0% | 保守されているのはモデルより JS ラッパー側 |
| sherpa-onnx + SenseVoice small(int8, 239MB) | 86.9% | 0% | 0% | 自由文。誤りは音響的な聞き違い（水路→通路 等）。かな読みへの正規化（pykakasi）は効かない |
| sherpa-onnx + ReazonSpeech zipformer + hotwords | 84.6〜86.9% | 0% | 0〜0.6%（score 2〜5） | score を上げても 87% で頭打ち。8 で誤受理 5% |
| 同, hotwords 無し | 67% | 0% | 0% | |
| whisper.cpp small, 自由文（3 声のみ n=39） | 41% | 0% | 0% | |
| whisper.cpp small + GBNF 文法（3 声のみ n=39） | 79.5% | 2.6% | 36.7% | 強制選択になり棄却できない |

未試験: Moonshine（日本語ストリーミング版 MIT）、Qwen3-ASR、Picovoice Rhino（商用ライセンス要）。

## 認識エンジンの抽象と切り替え

`web/src/engines/types.ts` の `CommandRecognizer`（`load` / `recognize(pcm16k, options) → {text, choice, ms}`）が契約。ゲーム側は `createRecognizer(kind)`（`engines/index.ts`）経由で使い、実装は差し替え可能。

| kind | 実装 | 方式 |
| --- | --- | --- |
| `vosk` | vosk-browser（0.0.8 固定）+ small-ja-0.22 | グラマー拘束。選択肢をデコーダに渡して直接分類 |
| `sherpa` | sherpa-onnx wasm 2.0.4 + SenseVoice small int8 | 自由文を書き起こし → `matchOption` で選択肢に照合 |
| `whisper` | transformers.js | 自由文 → 照合（比較用） |

契約: 選択肢以外は選ばない。迷ったら `choice: null`（棄却＝聞き返し）。別の選択肢への誤確定より棄却を優先する。
適合確認は同じ合成クリップの自己診断（`?selftest=1&engines=vosk,sherpa`）で行う。

sherpa-onnx の配布物は公式リリースから取り、`web/public/sherpa` に置く（git 管理外、`.data` に ~240MB のモデルを内蔵）:

```sh
curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad.tar.bz2
mkdir tmp/sherpa-wasm && tar xjf sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad.tar.bz2 -C tmp/sherpa-wasm
ln -s ../../tmp/sherpa-wasm/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad web/public/sherpa
```

ブラウザ自己診断（headless Chromium, 3 声 × r200, 45 クリップ）:

| engine | 正解 | 誤選択 | 独り言の誤受理 | p50 / p95 ms |
| --- | --- | --- | --- | --- |
| vosk | 28/30 | 0 | 0/15 | 158 / 224 |
| sherpa (SenseVoice) | 24/30 | 0 | 0/15 | 315 / 433 |

Python（全 8 声）の書き起こしとはブラウザ wasm で 37/45 一致（余白長・数値差による揺れ）。

## 未検証（実声・実機が必要）

- 実声（男女・年齢・声量・早口）での精度。合成音で弱かった声（Sandy, Shelley）は 37〜46% 失敗しており、声質差の影響は大きい。
- 実マイク経路。headless Chromium は `getUserMedia` を差し替えたテストダブルで VAD → 16kHz 化 → 認識までを確認した。実デバイスは未確認。
- Bluetooth ヘッドセット（HFP 切り替え）、Safari / Firefox、モバイル。
- Web Speech の実測（ライブ専用で、自動検証していない）。
- ストリーミング投入によるレイテンシ短縮（現状はバッチ）。

## 判定の目安（案）

- 語彙内の初回正解率 90% 以上、聞き返し 1 回込みで 98% 以上。
- 誤選択 1% 未満。
- 独り言の誤受理 5% 未満。
- 発声終了から確定まで p95 で 1 秒未満（確認音は VAD 終了で即時に鳴らす）。
