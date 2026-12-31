#!/usr/bin/env bash
# 마크다운 파일 안의 도식 코드 블록(```flow·seq·lane·kpis·badge·bar·svg)을 에디터와 같은 검증기·렌더러(jsdom)로 확인한다.
# 위키에 올리기 전에 쓴다. 사용: bash scripts/vm-check.sh 문서.md [문서2.md ...]   (실패가 있으면 종료 코드 1)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FILES=()
for f in "$@"; do FILES+=("$(cd "$(dirname "$f")" && pwd)/$(basename "$f")"); done
[ ${#FILES[@]} -gt 0 ] || { sed -n '2,3p' "$0"; exit 2; }
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
cd "$ROOT"
node_modules/.bin/esbuild scripts/vm-check.ts --bundle --platform=node --format=cjs \
  --loader:.css=empty --alias:@shared=./shared --alias:~=./app --external:jsdom \
  --outfile="$OUT/run.cjs" --log-level=warning
NODE_PATH="$ROOT/node_modules" node "$OUT/run.cjs" "${FILES[@]}"
