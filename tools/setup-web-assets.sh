#!/usr/bin/env bash
# ゲーム本体が使う配布物（git 管理外）を用意する：声での選択の Vosk のモデル（スパイク A で用意済みのものから、使わない部分を外す）、
# 案内の声（scenarios/streamer/voices/ の収録から）、効果音、曲。
set -euo pipefail
cd "$(dirname "$0")/.."
MODEL=vosk-model-small-ja-0.22
SOURCE="spikes/recognition/web/public/models/$MODEL.tar.gz"
[ -e "$SOURCE" ] || { echo "スパイク A の Vosk モデルがありません：$SOURCE（spikes/recognition の手順で取得してください）" >&2; exit 1; }
mkdir -p apps/web/public/models
# 前の版で置いたものは、公開物に入らないように消す
rm -rf "apps/web/public/models/$MODEL.tar.gz" apps/web/public/models/chibi-tts apps/web/public/models/chibi-yomi
tools/slim-vosk.sh "$SOURCE" "apps/web/public/models/$MODEL-grammar.tar.gz"
ls -l apps/web/public/models
bun tools/gen-guide.ts
bun tools/setup-sfx.ts
bun tools/setup-bgm.ts
