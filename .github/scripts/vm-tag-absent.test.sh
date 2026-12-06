#!/usr/bin/env bash
# 사용: bash .github/scripts/vm-tag-absent.test.sh
# 모의 레지스트리(python http.server)로 vm-tag-absent.sh 의 판정을 확인한다. 네트워크·비밀값 불필요.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')"
SERVER="$(mktemp)"
cat > "$SERVER" <<'PY'
import base64, json, os, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

MODE = os.environ["MODE"]

class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, code, body):
        data = json.dumps(body).encode() if not isinstance(body, bytes) else body
        self.send_response(code)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        auth = self.headers.get("Authorization", "")
        if self.path.startswith("/token"):
            if MODE == "token401":
                return self.reply(401, {"errors": [{"code": "UNAUTHORIZED"}]})
            if MODE == "tokenbad":
                return self.reply(200, {"nope": 1})
            want = "Basic " + base64.b64encode(b"actor:secret").decode()
            if auth != want or "scope=repository:o/i:pull,push" not in self.path:
                return self.reply(401, {})
            return self.reply(200, {"token": "bearer-abc"})
        if auth != "Bearer bearer-abc":
            return self.reply(401, {"errors": [{"code": "UNAUTHORIZED"}]})
        if MODE == "exists":
            return self.reply(200, {})
        if MODE == "unknown":
            return self.reply(404, {"errors": [{"code": "MANIFEST_UNKNOWN"}]})
        if MODE == "name_unknown":
            return self.reply(404, {"errors": [{"code": "NAME_UNKNOWN"}]})
        if MODE == "404other":
            return self.reply(404, {"errors": [{"code": "OTHER"}]})
        return self.reply(500, {})

HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
PY

fail=0
check() { # 이름 모드 기대 종료코드
  MODE="$2" python3 "$SERVER" "$PORT" & local pid=$!
  for _ in $(seq 50); do (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && break; sleep 0.1; done
  local code=0
  REGISTRY_URL="http://127.0.0.1:${PORT}" GITHUB_ACTOR=actor TOKEN=secret \
    bash "$DIR/vm-tag-absent.sh" ghcr.io/o/i 1.0-vm.1 >/dev/null 2>&1 || code=$?
  kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true
  if [ "$code" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1 (종료코드 $code, 기대 $3)"; fail=1; fi
}

check "태그 없음(MANIFEST_UNKNOWN)" unknown 0
check "패키지 없음(NAME_UNKNOWN)" name_unknown 0
check "이미 있음" exists 1
check "404 지만 없음 코드가 아님" 404other 1
check "토큰 교환 401" token401 1
check "토큰 교환 응답에 token 없음" tokenbad 1
check "조회 5xx" 500 1

rm -f "$SERVER"
exit "$fail"
