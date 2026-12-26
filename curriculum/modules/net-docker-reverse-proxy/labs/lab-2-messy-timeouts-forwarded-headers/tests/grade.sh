#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"

if [[ ! -f "${SUBMISSION_DIR}/docker-compose.yml" ]] || [[ ! -f "${SUBMISSION_DIR}/nginx.conf" ]]; then
  echo "FAIL: docker-compose.yml and nginx.conf are required in ${SUBMISSION_DIR}"
  exit 1
fi

cd "${SUBMISSION_DIR}"
export COMPOSE_PROJECT_NAME="lf_net_lab2_$$"
export PROXY_PORT=0
trap "docker compose down -v" EXIT

docker compose up -d
sleep 2

PROXY_ADDR="$(docker compose port proxy 80)"
BASE_URL="http://${PROXY_ADDR}"

# 1. Failover check: /api/flaky must succeed via api-healthy even when api-flaky returns 503
for i in 1 2 3; do
  FLAKY_BODY="$(curl -fsS --max-time 4 "${BASE_URL}/api/flaky")"
  if ! echo "${FLAKY_BODY}" | grep -q '"servedBy":"api-healthy"'; then
    echo "FAIL: Expected failover to api-healthy on attempt ${i}, got: ${FLAKY_BODY}"
    exit 1
  fi
done

# 2. Negative security test: Forged X-Real-IP header MUST be overwritten by Nginx $remote_addr
WHOAMI_BODY="$(curl -fsS --max-time 3 -H 'X-Real-IP: 203.0.113.99' -H 'X-Forwarded-For: 203.0.113.99' "${BASE_URL}/api/whoami")"
if echo "${WHOAMI_BODY}" | grep -q '203\.0\.113\.99'; then
  echo "FAIL: Forged X-Real-IP/X-Forwarded-For leaked through proxy: ${WHOAMI_BODY}"
  exit 1
fi
if ! echo "${WHOAMI_BODY}" | grep -q '"xForwardedProto":"http"'; then
  echo "FAIL: Expected X-Forwarded-Proto header set to http, got: ${WHOAMI_BODY}"
  exit 1
fi

# 3. Negative timeout test: /api/hang must return 504 within 6 seconds (not hang 15s+)
START_TS="$(date +%s)"
HANG_STATUS="$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "${BASE_URL}/api/hang")"
ELAPSED="$(( $(date +%s) - START_TS ))"
if [[ "${HANG_STATUS}" != "504" ]]; then
  echo "FAIL: Expected 504 Gateway Timeout on /api/hang, got ${HANG_STATUS}"
  exit 1
fi
if (( ELAPSED > 6 )); then
  echo "FAIL: Timeout took ${ELAPSED}s (> 6s); configure tighter proxy_read_timeout"
  exit 1
fi

# 4. Negative body size test: 1.5 MB upload must be rejected with 413
TMP_PAYLOAD="$(mktemp)"
dd if=/dev/zero of="${TMP_PAYLOAD}" bs=1024 count=1536 2>/dev/null
UPLOAD_STATUS="$(curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary "@${TMP_PAYLOAD}" "${BASE_URL}/api/upload")"
rm -f "${TMP_PAYLOAD}"
if [[ "${UPLOAD_STATUS}" != "413" ]]; then
  echo "FAIL: Expected 413 Content Too Large for 1.5MB upload, got ${UPLOAD_STATUS}"
  exit 1
fi

echo "PASS: lab-2-messy-timeouts-forwarded-headers passed failover, timeout, header-sanitization, and 413 checks."
