#!/usr/bin/env bash
# 適合確認の配布物（モデル・wasm・合成クリップ）を、harness/assets/ に用意する。git 管理外。
# スパイク A（spikes/recognition）で用意済みのものを、リンクする。なければ、README の手順で取得する。
set -euo pipefail
cd "$(dirname "$0")"
SPIKE=../../../spikes/recognition
mkdir -p assets/models
ln -sfn "$PWD/$SPIKE/eval/clips" assets/clips
ln -sfn "$PWD/$SPIKE/tmp/sherpa-wasm/sherpa-onnx-wasm-2.0.4-vad-asr-sense-voice-int8-silero-vad" assets/sherpa
# ゲームが配るものと同じ、使わない部分を外したモデルで確かめる
rm -f assets/models/vosk-model-small-ja-0.22.tar.gz assets/models/reduced.tar.gz
../../../tools/slim-vosk.sh "$SPIKE/web/public/models/vosk-model-small-ja-0.22.tar.gz" assets/models/vosk-model-small-ja-0.22-grammar.tar.gz
ls -L assets/clips/manifest.json assets/sherpa/sherpa-onnx-wasm-main-vad-asr.data assets/models/vosk-model-small-ja-0.22-grammar.tar.gz
