#!/usr/bin/env bash
# 比較の基準：macOS の `say`（試作の声。Kyoko Enhanced）で、同じ文を、16kHz の WAV にする（git 管理外）。
# 聞き比べ・ASR の往復の比較に使う。`bun tools/say_baseline.ts` が、data/phrases.ts の文を渡す。
set -euo pipefail
cd "$(dirname "$0")/.."
bun tools/say_baseline.ts
