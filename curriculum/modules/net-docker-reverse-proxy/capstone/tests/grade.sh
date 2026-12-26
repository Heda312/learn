#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"

if [[ ! -f "${SUBMISSION_DIR}/docker-compose.yml" ]] || [[ ! -f "${SUBMISSION_DIR}/nginx.conf" ]]; then
  echo "FAIL: docker-compose.yml and nginx.conf are required in ${SUBMISSION_DIR}"
  exit 1
fi

cd "${SUBMISSION_DIR}"
export COMPOSE_PROJECT_NAME="lf_net_capstone_$$"
export PROXY_PORT=0
trap "docker compose down -v" EXIT

docker compose up -d
sleep 2

PROXY_ADDR="$(docker compose port proxy 80)"
BASE_URL="http://${PROXY_ADDR}"

# 1. /healthz returns 200
HEALTH_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/healthz")"
if [[ "${HEALTH_STATUS}" != "200" ]]; then
  echo "FAIL: Expected 200 on /healthz, got ${HEALTH_STATUS}"
  exit 1
fi

# 2. Negative isolation check: neither api-1 nor api-2 exposes host ports or joins edge_net
for svc in api-1 api-2; do
  CID="$(docker compose ps -q "${svc}")"
  PORTS="$(docker inspect -f '{{json .NetworkSettings.Ports}}' "${CID}")"
  if echo "${PORTS}" | grep -q '"HostPort":"[0-9]'; then
    echo "FAIL: ${svc} must NOT publish host ports (${PORTS})"
    exit 1
  fi
  NETS="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "${CID}")"
  if echo "${NETS}" | grep -q "edge_net"; then
    echo "FAIL: ${svc} must NOT join edge_net (${NETS})"
    exit 1
  fi
done

INTERNAL_NET_NAME="${COMPOSE_PROJECT_NAME}_internal_net"
if [[ "$(docker network inspect -f '{{.Internal}}' "${INTERNAL_NET_NAME}")" != "true" ]]; then
  echo "FAIL: internal_net must set internal: true"
  exit 1
fi

# 3. Negative header spoofing check: forged X-Real-IP must be overwritten
PING_BODY="$(curl -fsS --max-time 3 -H 'X-Real-IP: 198.51.100.77' "${BASE_URL}/api/ping")"
if echo "${PING_BODY}" | grep -q '198\.51\.100\.77'; then
  echo "FAIL: Forged X-Real-IP leaked to backend: ${PING_BODY}"
  exit 1
fi

# 4. Active failover check: stop api-1 and verify api-2 serves traffic
docker compose stop api-1 >/dev/null
sleep 1
FAILOVER_BODY="$(curl -fsS --max-time 4 "${BASE_URL}/api/ping")"
if ! echo "${FAILOVER_BODY}" | grep -q '"instance":"api-2"'; then
  echo "FAIL: Expected failover to api-2 after stopping api-1, got: ${FAILOVER_BODY}"
  exit 1
fi

# 5. Negative rate-limit check: burst flood of 12 fast requests must trigger at least one 429
GOT_429=0
for _ in $(seq 1 12); do
  CODE="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/api/ping")"
  if [[ "${CODE}" == "429" ]]; then
    GOT_429=1
    break
  fi
done
if [[ "${GOT_429}" -ne 1 ]]; then
  echo "FAIL: Expected 429 Too Many Requests under burst flood on /api/ping"
  exit 1
fi

# 6. Negative payload size check: 1.5MB upload returns 413
TMP_PAYLOAD="$(mktemp)"
dd if=/dev/zero of="${TMP_PAYLOAD}" bs=1024 count=1536 2>/dev/null
UPLOAD_CODE="$(curl -s -o /dev/null -w '%{http_code}' -X POST --data-binary "@${TMP_PAYLOAD}" "${BASE_URL}/api/upload")"
rm -f "${TMP_PAYLOAD}"
if [[ "${UPLOAD_CODE}" != "413" ]]; then
  echo "FAIL: Expected 413 Content Too Large on 1.5MB upload, got ${UPLOAD_CODE}"
  exit 1
fi

echo "PASS: capstone-zero-trust-api-gateway passed isolation, failover, rate-limit, spoofing, and 413 checks."
