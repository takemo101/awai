#!/usr/bin/env bash
# 声の操作の、配布物と、試験用の音を用意する（git 管理外）。スパイク A（spikes/recognition）で用意済みのものを、リンク・複製する。
# 試験用の音は、macOS の `say` で作った合成音（実声ではない）。
set -euo pipefail
cd "$(dirname "$0")/.."
A=../recognition
mkdir -p public/models public/clips
ln -sfn "$PWD/$A/web/public/models/vosk-model-small-ja-0.22.tar.gz" public/models/vosk-model-small-ja-0.22.tar.gz
ln -sfn "$PWD/$A/tmp/sherpa-wasm/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad" public/sherpa
# システム音声（chibi-tts）のモデル：spikes/tts で取得済みのものを、リンクする（先に `cd ../tts && bun install && ./tools/fetch_models.sh`）
for m in chibi-tts chibi-yomi; do ln -sfn "$PWD/../tts/public/models/$m" "public/models/$m"; done
for c in radio.help branch.water hall.call distractor.d0; do cp "$A/eval/clips/${c}__v0_r200.wav" "public/clips/$c.wav"; done
say -v Kyoko -r 200 -o public/clips/again.aiff -- "もう一度"
afconvert -f WAVE -d LEI16@16000 -c 1 public/clips/again.aiff public/clips/again.wav && rm public/clips/again.aiff
ls -L public/models public/clips public/sherpa | head -20
