#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
COMPOSE_FILE="${SUBMISSION_DIR}/docker-compose.yml"
SETUP_SCRIPT="${SUBMISSION_DIR}/setup-routing.sh"

if [[ ! -f "${COMPOSE_FILE}" ]] || [[ ! -f "${SETUP_SCRIPT}" ]]; then
  echo "FAIL: docker-compose.yml and setup-routing.sh are required in ${SUBMISSION_DIR}"
  exit 1
fi

cd "${SUBMISSION_DIR}"
export COMPOSE_PROJECT_NAME="lf_net_lab0_$$"
trap "docker compose down -v" EXIT

docker compose up -d
sleep 2

# Negative pre-check: client must NOT reach api on its own loopback 127.0.0.1:8080
if docker compose exec -T client curl -fsS --max-time 2 http://127.0.0.1:8080/ping >/dev/null 2>&1; then
  echo "FAIL: client 127.0.0.1:8080 unexpectedly responded (network namespaces must stay isolated)"
  exit 1
fi

# Run learner's Linux routing & DNS diagnostic script
OUTPUT="$(bash "${SETUP_SCRIPT}")"
echo "${OUTPUT}"

if ! echo "${OUTPUT}" | grep -q "DNS_API_IP=10\.42\.20\.10"; then
  echo "FAIL: Expected setup-routing.sh to resolve 'api' via 127.0.0.11 and output DNS_API_IP=10.42.20.10"
  exit 1
fi

if ! echo "${OUTPUT}" | grep -q ":8080"; then
  echo "FAIL: Expected setup-routing.sh to verify listening socket :8080 using ss -tln"
  exit 1
fi

# Positive check: cross-subnet HTTP request from client -> router -> api:8080
BODY="$(docker compose exec -T client curl -fsS --max-time 3 http://10.42.20.10:8080/ping)"
if [[ "${BODY}" != "pong" ]]; then
  echo "FAIL: Expected 'pong' from http://10.42.20.10:8080/ping, got '${BODY}'"
  exit 1
fi

# Negative check: closed port 9090 on api must refuse connection cleanly
if docker compose exec -T client curl -fsS --max-time 2 http://10.42.20.10:9090/ >/dev/null 2>&1; then
  echo "FAIL: Unexpected response on closed port 9090"
  exit 1
fi

echo "PASS: lab-0-linux-netns-routing-dns passed routing, DNS, socket, and negative checks."
