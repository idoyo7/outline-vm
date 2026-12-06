#!/usr/bin/env bash
# study-hugo의 도식 엔진을 app/editor/vm/vendor/ 로 복사하면서 포크용 패치를 건다.
# 사용법: scripts/vm-engine-sync.sh [study-hugo 경로]   (기본 ~/evejuni/study-hugo)
# 엔진 버전은 이 파일과 같은 폴더의 ENGINE_REF 가 정한다. 바꾸려면 ENGINE_REF 를 고친 뒤 다시 돌린다.
set -euo pipefail

SRC="${1:-$HOME/evejuni/study-hugo}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/app/editor/vm/vendor"
REF="$(tr -d '[:space:]' < "$ROOT/scripts/ENGINE_REF")"
DARK='html:has(meta[name="color-scheme"][content="dark"])'

mkdir -p "$OUT"
show() { git -C "$SRC" show "$REF:$1"; }

# 패턴이 안 맞으면(엔진이 바뀌었으면) 조용히 넘어가지 않고 멈춘다.
patch_js() {
  local name="$1" flag="$2"
  show "static/flow/$name.js" | NAME="$name" FLAG="$flag" perl -0777 -pe '
    my $n = $ENV{NAME}; my $f = $ENV{FLAG};
    # 1) 최상위 matchMedia 접근 제거: 항상 정적 렌더(애니메이션 없음)
    s/var REDUCE = window\.matchMedia[^\n]*\n/var REDUCE = true; \/\/ vm: 에디터는 항상 정적으로 그린다\n/ or die "REDUCE";
    # 2) build 가 container 의 script 태그 대신 opts.spec 을 받는다
    s/function build\(container\) \{\n\s*var specEl = [^\n]*\n[^\n]*\n\s*var spec; try[^\n]*\n\s*container\.dataset\.$f = \x271\x27;\n/function build(container, opts) {\n    var spec = opts && opts.spec;\n    if (!spec) return;\n/ or die "build";
    # 3) 모듈 평가 시 자동 init 제거 후 build 노출
    s/\n\s*function init\(\) \{[^\n]*\n\s*if \(document\.readyState[^\n]*\n/\n  return build;\n/ or die "init";
    s/^\(function \(\) \{/export var build = (function () {/m or die "iife";
    # 4) lane: 높이를 왼쪽 이름·설명의 줄 높이도 반영해 정한다(원본은 막대 라벨 줄 수만 본다).
    #    짧은 막대와 긴 이름이 만나면 이웃 lane 과 겹치거나 SVG 밖으로 잘린다.
    if ($n eq "lane") {
      s/(var laneH = Math\.max\(L\.MIN_LANE_H, [^\n]*\);\n)/$1      laneH = Math.max(laneH, Math.ceil(ln._lab.length * NLLH + (ln._sub.length ? 3 + ln._sub.length * NSLH : 0)));   \/\/ vm: 이름 블록 높이\n/ or die "laneH";
    }
  ' | { echo '/* oxlint-disable */'; cat; } > "$OUT/$name.js"
  cat > "$OUT/$name.d.ts" <<DTS
export function build(container: HTMLElement, opts: { spec: unknown }): void;
DTS
}
patch_js flow flowReady
patch_js seq seqReady
patch_js lane laneReady

for n in flow seq lane; do
  show "static/flow/$n.css" | sed "s/html\.dark/$DARK/g" > "$OUT/$n.css"
done

# custom.css 의 vm-kpis/badge/bar 구간(:root 토큰 포함)만 가져와 .vm-diagram 범위로 좁힌다.
{
  echo "/* 자동 생성: scripts/vm-engine-sync.sh (ENGINE_REF=$REF). 직접 고치지 않는다. */"
  show assets/css/custom.css | awk '/^\/\* vm-kpis\/kpi\/basis/{p=1} /^\/\* 사이드바 접기/{p=0} p' \
    | sed -e 's/^:root {/.vm-diagram {/' -e "s/^html\.dark {/$DARK .vm-diagram {/"
  cat <<'CSS'

/* diagram-render 의 kpis·badge·bar 배치(src/page.js EXTRA) */
.vm-diagram .rd-badges { display: flex; flex-wrap: wrap; gap: 8px; padding: 6px 0; }
.vm-diagram .rd-bars { display: grid; gap: 10px; padding: 6px 2px; }
.vm-diagram .rd-bar-row { display: grid; grid-template-columns: minmax(8rem, 30%) 1fr 7.5rem; gap: 14px; align-items: center; font-size: 14px; }
.vm-diagram .rd-bar-row .vm-bar { width: 100%; height: 10px; }
.vm-diagram .rd-bar-v { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 13px; color: var(--vm-muted); text-align: right; white-space: nowrap; }
CSS
} > "$OUT/vm-components.css"

echo "$REF" > "$OUT/ENGINE_REF"
echo "synced engine $REF -> $OUT"
