#!/usr/bin/env bash
# Check the live site over HTTPS: TLS, redirects, every asset, and the deployed version.
set -euo pipefail

URL="${1:-https://nineholes.cheridesigns.co.za}"
URL="${URL%/}"
# Some LANs resolve the domain to a private address; pass e.g. RESOLVE_IP=174.82.108.94 to pin it.
CURL=(curl -sS --max-time 15)
if [[ -n "${RESOLVE_IP:-}" ]]; then
  host="${URL#https://}"; host="${host%%/*}"
  CURL+=(--resolve "${host}:443:${RESOLVE_IP}" --resolve "${host}:80:${RESOLVE_IP}")
fi

fail=0
check() { # path expected-status expected-content-type-substring
  local out code type
  out=$("${CURL[@]}" -o /dev/null -w '%{http_code} %{content_type}' "$URL$1") || { echo "FAIL $1 (request error)"; fail=1; return; }
  code=${out%% *}; type=${out#* }
  if [[ "$code" == "$2" && "$type" == *"$3"* ]]; then echo "ok   $1 $code $type"; else echo "FAIL $1 got $code $type, want $2 $3"; fail=1; fi
}

check /                     200 text/html
check /css/styles.css       200 text/css
check /js/app.js            200 javascript
check /js/game.js           200 javascript
check /favicon.svg          200 image/svg
check /manifest.webmanifest 200 ""
check /does-not-exist       404 ""

http_code=$("${CURL[@]}" -o /dev/null -w '%{http_code}' "http://${URL#https://}/")
if [[ "$http_code" == 301 || "$http_code" == 308 ]]; then echo "ok   http -> https redirect ($http_code)"; else echo "FAIL http gave $http_code"; fail=1; fi

if "${CURL[@]}" "$URL/" | grep -q '<title>Nine Holes</title>'; then echo "ok   page title"; else echo "FAIL page title"; fail=1; fi
echo "live version: $("${CURL[@]}" -f "$URL/version.txt" 2>/dev/null || echo unknown)"

exit $fail
