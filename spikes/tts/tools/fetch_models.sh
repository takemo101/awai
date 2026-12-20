#!/usr/bin/env bash
# chibi-tts・chibi-yomi のモデルを、固定したリビジョンで取得して、public/models/ に置く（git 管理外）。
# リビジョンとハッシュは、chibi-runtime の catalog.mjs（node_modules/chibi-runtime/js/catalog.mjs）に従う。
set -euo pipefail
cd "$(dirname "$0")/.."
get() { # repo revision file sha256 dest
  local url="https://huggingface.co/$1/resolve/$2/$3"
  [ -f "$5" ] && [ "$(shasum -a 256 "$5" | cut -d' ' -f1)" = "$4" ] && { echo "ok  $5"; return; }
  curl -fL --silent --show-error "$url" -o "$5"
  [ "$(shasum -a 256 "$5" | cut -d' ' -f1)" = "$4" ] || { echo "ハッシュ不一致：$5" >&2; exit 1; }
  echo "got $5"
}
get simulacra-inc/chibi-tts  f1d97065f3bd87586e2af41aef24e9acc8569c95 chibi-runtime/chibi-tts-int4.gguf  1679d028b8a70e3fe5838b1b96be94ec3f97dd375dfd7122b038b9cdd1004fe2 public/models/chibi-tts/chibi-runtime/chibi-tts-int4.gguf
get simulacra-inc/chibi-yomi d76d99c3c193db5bdd3086cb1723e80fb70749fd chibi-runtime/chibi-yomi-int4.gguf a3257c28c7c8666c9918bcd59e9865098d94382af58bb515198816bade85a873 public/models/chibi-yomi/chibi-runtime/chibi-yomi-int4.gguf
get simulacra-inc/chibi-yomi d76d99c3c193db5bdd3086cb1723e80fb70749fd words.tsv 81fe65501b38d1428b8b23b721163d4cd80a2add9789f30fa1b66f799c0e5c3e public/models/chibi-yomi/words.tsv
ls -l public/models/*/ public/models/*/chibi-runtime | grep -v total
