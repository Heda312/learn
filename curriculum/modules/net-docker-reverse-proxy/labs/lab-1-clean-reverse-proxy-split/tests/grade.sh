#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"

if [[ ! -f "${SUBMISSION_DIR}/docker-compose.yml" ]] || [[ ! -f "${SUBMISSION_DIR}/nginx.conf" ]]; then
  echo "FAIL: docker-compose.yml and nginx.conf are required in ${SUBMISSION_DIR}"
  exit 1
fi

cd "${SUBMISSION_DIR}"
export COMPOSE_PROJECT_NAME="lf_net_lab1_$$"
export PROXY_PORT=0
trap "docker compose down -v" EXIT

docker compose up -d
sleep 2

PROXY_ADDR="$(docker compose port proxy 80)"
BASE_URL="http://${PROXY_ADDR}"

# 1. Positive checks: /healthz and /api/items
HEALTH_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/healthz")"
if [[ "${HEALTH_STATUS}" != "200" ]]; then
  echo "FAIL: Expected 200 on /healthz, got ${HEALTH_STATUS}"
  exit 1
fi

ITEMS_BODY="$(curl -fsS --max-time 3 "${BASE_URL}/api/items")"
if ! echo "${ITEMS_BODY}" | grep -q '"service":"api-backend"'; then
  echo "FAIL: Expected proxied JSON from /api/items, got: ${ITEMS_BODY}"
  exit 1
fi

# 2. Negative security check: api-backend MUST NOT publish host ports
BACKEND_ID="$(docker compose ps -q api-backend)"
PUBLISHED_PORTS="$(docker inspect -f '{{json .NetworkSettings.Ports}}' "${BACKEND_ID}")"
if echo "${PUBLISHED_PORTS}" | grep -q '"HostPort":"[0-9]'; then
  echo "FAIL: api-backend must NOT publish host ports (got ${PUBLISHED_PORTS})"
  exit 1
fi

# 3. Negative network isolation check: api-backend MUST NOT be on edge_net, and internal_net MUST be internal=true
BACKEND_NETS="$(docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "${BACKEND_ID}")"
if echo "${BACKEND_NETS}" | grep -q "edge_net"; then
  echo "FAIL: api-backend must NOT be attached to edge_net (got: ${BACKEND_NETS})"
  exit 1
fi

INTERNAL_NET_NAME="${COMPOSE_PROJECT_NAME}_internal_net"
IS_INTERNAL="$(docker network inspect -f '{{.Internal}}' "${INTERNAL_NET_NAME}")"
if [[ "${IS_INTERNAL}" != "true" ]]; then
  echo "FAIL: internal_net must be configured with internal: true (got: ${IS_INTERNAL})"
  exit 1
fi

# 4. Negative routing check: unmapped path returns 404
NOT_FOUND_STATUS="$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/internal-metrics")"
if [[ "${NOT_FOUND_STATUS}" != "404" ]]; then
  echo "FAIL: Expected 404 for unmapped path /internal-metrics, got ${NOT_FOUND_STATUS}"
  exit 1
fi

echo "PASS: lab-1-clean-reverse-proxy-split passed routing and dual-network isolation checks."
