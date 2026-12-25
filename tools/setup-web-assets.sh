#!/usr/bin/env bash
# 声での選択の配布物（Vosk のモデル）を用意する（git 管理外）。スパイク A（spikes/recognition）で用意済みのものを、リンクする。
set -euo pipefail
cd "$(dirname "$0")/.."
MODEL=vosk-model-small-ja-0.22.tar.gz
SOURCE="spikes/recognition/web/public/models/$MODEL"
[ -e "$SOURCE" ] || { echo "スパイク A の Vosk モデルがありません：$SOURCE（spikes/recognition の手順で取得してください）" >&2; exit 1; }
mkdir -p apps/web/public/models
ln -sfn "$PWD/$SOURCE" "apps/web/public/models/$MODEL"
ls -L apps/web/public/models
