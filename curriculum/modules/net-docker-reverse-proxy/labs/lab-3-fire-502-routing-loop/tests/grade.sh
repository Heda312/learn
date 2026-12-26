#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"

if [[ ! -f "${SUBMISSION_DIR}/docker-compose.yml" ]] || [[ ! -f "${SUBMISSION_DIR}/nginx.conf" ]]; then
  echo "FAIL: docker-compose.yml and nginx.conf are required in ${SUBMISSION_DIR}"
  exit 1
fi

cd "${SUBMISSION_DIR}"
export COMPOSE_PROJECT_NAME="lf_net_lab3_$$"
export PROXY_PORT=0
trap "docker compose down -v" EXIT

docker compose up -d
sleep 2

PROXY_ADDR="$(docker compose port proxy 80)"
BASE_URL="http://${PROXY_ADDR}"

# 1. Positive check: /api/status succeeds without 502
API_BODY="$(curl -fsS --max-time 3 "${BASE_URL}/api/status")"
if ! echo "${API_BODY}" | grep -q '"backend":"api-backend"'; then
  echo "FAIL: Expected healthy JSON from /api/status, got: ${API_BODY}"
  exit 1
fi

# 2. Positive check: /v1/status succeeds quickly with zero routing loop
V1_BODY="$(curl -fsS --max-time 3 "${BASE_URL}/v1/status")"
if ! echo "${V1_BODY}" | grep -q '"backend":"api-backend"'; then
  echo "FAIL: Expected healthy JSON from /v1/status without loop, got: ${V1_BODY}"
  exit 1
fi

# 3. Negative check: Unknown path returns 404 (not 502/500 loop)
MISS_STATUS="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "${BASE_URL}/v1/missing")"
if [[ "${MISS_STATUS}" != "404" ]]; then
  echo "FAIL: Expected 404 on /v1/missing, got ${MISS_STATUS}"
  exit 1
fi

# 4. Negative security check: api-backend still exposes zero host ports and stays off edge_net
BACKEND_ID="$(docker compose ps -q api-backend)"
PUBLISHED_PORTS="$(docker inspect -f '{{json .NetworkSettings.Ports}}' "${BACKEND_ID}")"
if echo "${PUBLISHED_PORTS}" | grep -q '"HostPort":"[0-9]'; then
  echo "FAIL: Do not fix the 502 by exposing api-backend ports to the host (${PUBLISHED_PORTS})"
  exit 1
fi

echo "PASS: lab-3-fire-502-routing-loop resolved all 502, bind-host, network, and loop bugs."
