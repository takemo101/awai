#!/usr/bin/env bash
# macOS `say` で合成した日本語クリップを 16kHz mono WAV で生成する（パイプライン検証用。実声の精度ではない）
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=eval/clips
rm -rf "$OUT"; mkdir -p "$OUT"
VOICES=("Kyoko" "Kyoko (Enhanced)" "Eddy (日本語（日本）)" "Flo (日本語（日本）)" "Reed (日本語（日本）)" "Rocko (日本語（日本）)" "Sandy (日本語（日本）)" "Shelley (日本語（日本）)")
RATES=(150 200 250)
i=0
gen() { # label text
  local label="$1" text="$2" vi ri
  for vi in "${!VOICES[@]}"; do for r in "${RATES[@]}"; do
    f="$OUT/${label}__v${vi}_r${r}"
    say -v "${VOICES[$vi]}" -r "$r" -o "$f.aiff" -- "$text" 2>/dev/null || continue
    afconvert -f WAVE -d LEI16@16000 -c 1 "$f.aiff" "$f.wav" && rm "$f.aiff"
  done; done
}
python3 - <<'PY' > "$OUT/manifest.tsv"
import json
d=json.load(open("commands.json"))
for s in d["scenes"]:
    for o in s["options"]: print(f'{s["id"]}.{o["id"]}\t{o["spoken"]}')
for o in d["global"]: print(f'global.{o["id"]}\t{o["spoken"]}')
for n,t in enumerate(d["distractors"]): print(f'distractor.d{n}\t{t}')
PY
while IFS=$'\t' read -r label text; do gen "$label" "$text"; done < "$OUT/manifest.tsv"
python3 -c "import os,json;d='$OUT';json.dump(sorted(f for f in os.listdir(d) if f.endswith('.wav')),open(d+'/manifest.json','w'))"
ls "$OUT"/*.wav | wc -l
