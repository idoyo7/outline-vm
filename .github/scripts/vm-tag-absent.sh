#!/usr/bin/env bash
# 사용: TOKEN=<GITHUB_TOKEN> vm-tag-absent.sh ghcr.io/<owner>/<image> <tag>
#
# GHCR 레지스트리 API 로 태그의 manifest 를 조회한다. 발행해도 되는 경우(태그가 '없음')만 0 으로 끝나고,
# 이미 있거나 판별할 수 없는 모든 경우는 실패한다(fail closed).
#   404 + MANIFEST_UNKNOWN / NAME_UNKNOWN  없음(패키지가 아직 없는 첫 발행 포함) -> 통과
#   200                                    이미 있음 -> 실패
#   그 밖(401·403·429·5xx·네트워크 오류·응답 해석 불가) -> 실패
set -euo pipefail

REPO="${1:?image repo}"
TAG="${2:?tag}"
: "${TOKEN:?TOKEN}"

NAME="${REPO#ghcr.io/}"
BODY="$(mktemp)"
trap 'rm -f "$BODY"' EXIT

# ghcr.io 는 GITHUB_TOKEN 을 base64 로 감싼 값을 Bearer 로 받는다.
AUTH="$(printf '%s' "$TOKEN" | base64 -w0)"
CODE="$(curl -sS --max-time 30 --retry 2 --retry-connrefused -o "$BODY" -w '%{http_code}' \
  -H "Authorization: Bearer ${AUTH}" \
  -H 'Accept: application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.docker.distribution.manifest.list.v2+json' \
  "${REGISTRY_URL:-https://ghcr.io}/v2/${NAME}/manifests/${TAG}")" || { echo "태그 조회 실패(네트워크): ${REPO}:${TAG}"; exit 1; }

case "$CODE" in
  200)
    echo "이미 있는 태그다: ${REPO}:${TAG}"; exit 1 ;;
  404)
    if grep -Eq '"code" *: *"(MANIFEST_UNKNOWN|NAME_UNKNOWN)"' "$BODY"; then
      echo "태그 없음 확인: ${REPO}:${TAG}"; exit 0
    fi
    echo "404 이지만 '없음' 코드가 아니다. 발행하지 않는다."; exit 1 ;;
  *)
    echo "태그 조회 응답 ${CODE}. 없음을 확인하지 못해 발행하지 않는다."; exit 1 ;;
esac
