#!/usr/bin/env bash
# ゲーム本体が使う配布物（git 管理外）を用意する：声での選択の Vosk のモデル（スパイク A で用意済みのものから、使わない部分を外す）、
# 案内の声（chibi-tts で作る。モデルは固定した版を tools/.models/ に取得して照合する。配らない）、効果音、曲。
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
# 版とハッシュは、固定した chibi-runtime の js/catalog.mjs に従う
get() { # repo revision file sha256
  local dest="tools/.models/${1#*/}/$3"
  [ -f "$dest" ] && [ "$(shasum -a 256 "$dest" | cut -d' ' -f1)" = "$4" ] && return
  mkdir -p "$(dirname "$dest")"
  curl -fL --silent --show-error "https://huggingface.co/$1/resolve/$2/$3" -o "$dest"
  [ "$(shasum -a 256 "$dest" | cut -d' ' -f1)" = "$4" ] || { echo "ハッシュ不一致：$dest" >&2; exit 1; }
}
get simulacra-inc/chibi-tts f1d97065f3bd87586e2af41aef24e9acc8569c95 chibi-runtime/chibi-tts-int4.gguf 1679d028b8a70e3fe5838b1b96be94ec3f97dd375dfd7122b038b9cdd1004fe2
get simulacra-inc/chibi-yomi d76d99c3c193db5bdd3086cb1723e80fb70749fd chibi-runtime/chibi-yomi-int4.gguf a3257c28c7c8666c9918bcd59e9865098d94382af58bb515198816bade85a873
get simulacra-inc/chibi-yomi d76d99c3c193db5bdd3086cb1723e80fb70749fd words.tsv 81fe65501b38d1428b8b23b721163d4cd80a2add9789f30fa1b66f799c0e5c3e
bun tools/gen-guide.ts
bun tools/setup-sfx.ts
bun tools/setup-bgm.ts
