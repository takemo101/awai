#!/usr/bin/env bash
# Vosk のモデルから、グラマー方式では使わない言語モデル（graph/Gr.fst）を外して固め直す（約 50MB → 約 33MB）。
# 使い方: tools/slim-vosk.sh <元の tar.gz> <出力の tar.gz>
set -euo pipefail
src=$1 dest=$2
[ "$dest" -nt "$src" ] && exit 0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
tar -xzf "$src" -C "$tmp"
dir=$(ls "$tmp")
rm "$tmp/$dir/graph/Gr.fst"
printf '\ngraph/Gr.fst is removed from this copy (unused in grammar mode).\n' >>"$tmp/$dir/README"
COPYFILE_DISABLE=1 tar -cf - -C "$tmp" "$dir" | gzip -9 >"$dest.part"
mv "$dest.part" "$dest"
