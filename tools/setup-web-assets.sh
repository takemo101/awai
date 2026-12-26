#!/usr/bin/env bash
# ゲーム本体が使う配布物（git 管理外）を用意する：声での選択の Vosk のモデル（スパイク A で用意済みのものをリンクする）と、効果音、曲。
set -euo pipefail
cd "$(dirname "$0")/.."
MODEL=vosk-model-small-ja-0.22.tar.gz
SOURCE="spikes/recognition/web/public/models/$MODEL"
[ -e "$SOURCE" ] || { echo "スパイク A の Vosk モデルがありません：$SOURCE（spikes/recognition の手順で取得してください）" >&2; exit 1; }
mkdir -p apps/web/public/models
ln -sfn "$PWD/$SOURCE" "apps/web/public/models/$MODEL"
ls -L apps/web/public/models
bun tools/setup-sfx.ts
bun tools/setup-bgm.ts
