#!/usr/bin/env bash
# 블로그(study-hugo)의 도식 spec 전부를 에디터 검증기와 렌더러(jsdom)에 돌린다.
# 사용: bash scripts/vm-blog-specs.sh [study-hugo 경로]   (기본 ~/evejuni/study-hugo, 읽기만 한다)
set -euo pipefail
cd "$(dirname "$0")/.."
BLOG="${1:-$HOME/evejuni/study-hugo}"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
node_modules/.bin/esbuild scripts/vm-blog-specs.ts --bundle --platform=node --format=cjs \
  --loader:.css=empty --alias:@shared=./shared --alias:~=./app --external:jsdom \
  --outfile="$OUT/run.cjs" --log-level=warning
NODE_PATH="$PWD/node_modules" node "$OUT/run.cjs" "$BLOG"
