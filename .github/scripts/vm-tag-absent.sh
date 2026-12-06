#!/usr/bin/env bash
# 사용: GITHUB_ACTOR=<사용자> TOKEN=<GITHUB_TOKEN> vm-tag-absent.sh ghcr.io/<owner>/<image> <tag>
#
# GHCR 레지스트리 API 로 태그의 manifest 를 조회한다. 발행해도 되는 경우(태그가 '없음')만 0 으로 끝나고,
# 이미 있거나 판별할 수 없는 모든 경우는 실패한다(fail closed).
#   404 + errors 전부 MANIFEST_UNKNOWN/NAME_UNKNOWN  없음(패키지가 아직 없는 첫 발행 포함) -> 통과
#   200                                    이미 있음 -> 실패
#   그 밖(401·403·429·5xx·네트워크 오류·응답 해석 불가) -> 실패
set -euo pipefail

REPO="${1:?image repo}"
TAG="${2:?tag}"
: "${TOKEN:?TOKEN}"

NAME="${REPO#ghcr.io/}"
BODY="$(mktemp)"
trap 'rm -f "$BODY"' EXIT

# 1) GITHUB_TOKEN 을 ghcr.io 토큰으로 교환한다. 교환이 실패하거나 응답이 예상과 다르면 발행하지 않는다.
: "${GITHUB_ACTOR:?GITHUB_ACTOR}"
REGISTRY="${REGISTRY_URL:-https://ghcr.io}"
TCODE="$(curl -sS --max-time 30 --retry 2 --retry-connrefused -o "$BODY" -w '%{http_code}' \
  -u "${GITHUB_ACTOR}:${TOKEN}" \
  "${REGISTRY}/token?scope=repository:${NAME}:pull,push")" || { echo "토큰 교환 실패(네트워크): ${REPO}"; exit 1; }
[ "$TCODE" = "200" ] || { echo "토큰 교환 응답 ${TCODE}. 발행하지 않는다."; exit 1; }
# 응답 전체가 JSON 객체(중복 키·NaN 같은 비표준 상수 없음)이고 최상위 token 이 비어 있지 않은 문자열일 때만 받아들인다.
BEARER="$(python3 -I -c '
import json, sys
def pairs(items):
    d = {}
    for k, v in items:
        if k in d:
            raise ValueError("duplicate key")
        d[k] = v
    return d
def const(c):
    raise ValueError("non-standard constant")
try:
    d = json.load(open(sys.argv[1]), object_pairs_hook=pairs, parse_constant=const)
except Exception:
    sys.exit(0)
t = d.get("token") if isinstance(d, dict) else None
if isinstance(t, str) and t.strip():
    print(t)
' "$BODY")"
[ -n "$BEARER" ] || { echo "토큰 교환 응답에 token 이 없다. 발행하지 않는다."; exit 1; }

# 2) manifest 조회
CODE="$(curl -sS --max-time 30 --retry 2 --retry-connrefused -o "$BODY" -w '%{http_code}' \
  -H "Authorization: Bearer ${BEARER}" \
  -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.docker.distribution.manifest.list.v2+json' \
  "${REGISTRY}/v2/${NAME}/manifests/${TAG}")" || { echo "태그 조회 실패(네트워크): ${REPO}:${TAG}"; exit 1; }

case "$CODE" in
  200)
    echo "이미 있는 태그다: ${REPO}:${TAG}"; exit 1 ;;
  404)
    # 본문 전체가 JSON(중복 키·비표준 상수 없음)이고, 비어 있지 않은 errors 의 모든 항목이 부재 코드일 때만 없음으로 본다.
    if python3 -I -c '
import json, sys
def pairs(items):
    d = {}
    for k, v in items:
        if k in d:
            raise ValueError("duplicate key")
        d[k] = v
    return d
def const(c):
    raise ValueError("non-standard constant")
try:
    d = json.load(open(sys.argv[1]), object_pairs_hook=pairs, parse_constant=const)
except Exception:
    sys.exit(1)
e = d.get("errors") if isinstance(d, dict) else None
ok = isinstance(e, list) and len(e) > 0 and all(
    isinstance(x, dict) and x.get("code") in ("MANIFEST_UNKNOWN", "NAME_UNKNOWN") for x in e)
sys.exit(0 if ok else 1)
' "$BODY"; then
      echo "태그 없음 확인: ${REPO}:${TAG}"; exit 0
    fi
    echo "404 이지만 '없음' 코드가 아니다. 발행하지 않는다."; exit 1 ;;
  *)
    echo "태그 조회 응답 ${CODE}. 없음을 확인하지 못해 발행하지 않는다."; exit 1 ;;
esac
