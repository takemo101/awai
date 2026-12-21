#!/usr/bin/env bash
# 声での選択の配布物（Vosk のモデル）を用意する（git 管理外）。スパイク A（spikes/recognition）で用意済みのものを、リンクする。
set -euo pipefail
cd "$(dirname "$0")/.."
A=../recognition/web/public/models/vosk-model-small-ja-0.22.tar.gz
[ -e "$A" ] || { echo "スパイク A の Vosk モデルがありません：$A（spikes/recognition の手順で取得してください）" >&2; exit 1; }
mkdir -p public/models
ln -sfn "$PWD/$A" public/models/vosk-model-small-ja-0.22.tar.gz
ls -L public/models
