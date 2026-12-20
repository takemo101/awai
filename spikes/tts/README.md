# スパイク E：ブラウザ内の音声合成（chibi-tts）

問い：**chibi-tts（chibi-runtime 0.2.0）で、案内（F18・F27）や動的な台詞を、ブラウザ内で、実用の速さ・大きさで作れるか。** 記録は [docs/verification.md](../../docs/verification.md#スパイクeブラウザ内の音声合成chibi-tts)。使い捨てのスパイク（`packages/` へ、テストをつけて移す。ここから `packages/` を import しない：ASR の往復の評価だけ、`packages/recognition-engines/src/{resample,sherpa}` を相対パスで読む）。

## 手順

```bash
cd spikes/tts
bun install
./tools/fetch_models.sh          # モデルを、固定したリビジョンで取得し、SHA-256 を照合（public/models/。git 管理外）
./tools/say_baseline.sh          # 比較の基準（macOS の say。public/say/）
ln -sfn "$PWD/../recognition/tmp/sherpa-wasm/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad" public/sherpa   # asr=1 のときだけ
./node_modules/.bin/vite --host 127.0.0.1 --port 5178
```

- `http://127.0.0.1:5178/?run=1&mode=main|worker&cache=0|1[&asr=1]`：評価。タイトルが RUNNING → DONE（失敗は ERROR）。結果は `out/results-*.json`・聞き比べの WAV は `out/*.wav`。
- `http://127.0.0.1:5178/?play=1`：聞き比べ（ヘッドホン）。chibi の 2 声と `say` を、同じ文で鳴らす。**人間の確認 #13**。
- `bun tools/analyze.ts`：結果の表。
- `bun tools/synth_node.ts <文の id> <mio|yamato> <出力.wav>`：ブラウザを使わず、Bun で合成（ビルド時の事前生成の可否）。

## 注意

- モデルは、**実行時に Hugging Face から取らない**（`load` に `base` を渡して、自前のサーバーから配る。照合は、chibi-runtime が行う）。
- 同じ環境では、同じ入力から同じ音声ができる。ブラウザと Bun では、音声が一致しない。
- 「1/4」のような分数は読めない。辞書にない英単語は誤って読まれる（`add_word` で足す）。
- 日本語でない入力（空・記号だけ・絵文字）は、例外になる。
