#!/usr/bin/env bash
# 弱いコマンドの代替候補の合成クリップを eval/cand/ に生成（label<TAB>spoken<TAB>vosk phrase）
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=eval/cand; rm -rf "$OUT"; mkdir -p "$OUT"
VOICES=("Kyoko" "Eddy (日本語（日本）)" "Flo (日本語（日本）)" "Reed (日本語（日本）)" "Rocko (日本語（日本）)" "Sandy (日本語（日本）)" "Shelley (日本語（日本）)" "Grandma (日本語（日本）)")
while IFS=$'\t' read -r label text _; do
  for vi in "${!VOICES[@]}"; do for r in 170 230; do
    f="$OUT/${label}__v${vi}_r${r}"
    say -v "${VOICES[$vi]}" -r "$r" -o "$f.aiff" -- "$text" 2>/dev/null || continue
    afconvert -f WAVE -d LEI16@16000 -c 1 "$f.aiff" "$f.wav" && rm "$f.aiff"
  done; done
done < eval/candidates.tsv
ls "$OUT"/*.wav | wc -l
