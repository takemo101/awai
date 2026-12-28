#!/usr/bin/env bash
# 素材を含めてビルドし、GitHub Pages に配る（https://takemo101.github.io/awai/）。
# 曲の zip・効果音の候補・認識モデルは git にないので、それがある手元で実行する。
# 使い方（main と同じ内容で、未コミットの変更がないときに）: ./tools/deploy-pages.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch --quiet origin main
if [ -n "$(git status --porcelain)" ] || ! git diff --quiet origin/main; then
  echo "origin/main と違う内容は配りません（未コミットの変更や、未マージの枝を確かめてください）" >&2
  exit 1
fi
bun tools/gen-voices.ts --takes-only
bash tools/setup-web-assets.sh
BASE_PATH=/awai/ pnpm --filter @sound-adv/web build
archive=$(mktemp -d)/site.tar.gz
COPYFILE_DISABLE=1 tar -czf "$archive" -C apps/web/dist .
gh release view pages-site >/dev/null 2>&1 ||
  gh release create pages-site --prerelease --title "Pages の配信物" --notes "tools/deploy-pages.sh が置く配信用のファイル。版の配布ではない。"
gh release upload pages-site "$archive" --clobber
# Pages の公開元を、このワークフローにする（初回だけ）
gh api 'repos/{owner}/{repo}/pages' >/dev/null 2>&1 ||
  gh api -X POST 'repos/{owner}/{repo}/pages' -f build_type=workflow >/dev/null
latest() { gh run list --workflow pages.yml --limit 1 --json databaseId --jq '.[0].databaseId // 0'; }
before=$(latest)
gh workflow run pages.yml
# 配信の成否まで見届ける
for _ in $(seq 30); do
  run=$(latest)
  [ "$run" != "$before" ] && break
  sleep 2
done
# 新しい実行が現れないまま前の実行を見ると、前の結果で成功と表示してしまう
if [ "$run" = "$before" ]; then
  echo "配信のワークフロー（pages.yml）の新しい実行が現れません（gh run list --workflow pages.yml で確かめてください）" >&2
  exit 1
fi
gh run watch "$run" --exit-status
