#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/lifecycle.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: lifecycle.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createManagedServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

let dbHealthy = true;
let dbClosed = 0;
const { server, shutdown } = createManagedServer({
  checkDb: async () => dbHealthy,
  closeDb: async () => { dbClosed += 1; },
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  assert.equal((await fetch(`${base}/health/live`)).status, 200);
  assert.equal((await fetch(`${base}/health/ready`)).status, 200);

  // DB outage: live stays 200, ready becomes 503
  dbHealthy = false;
  assert.equal((await fetch(`${base}/health/live`)).status, 200, "Liveness must stay 200 when DB blips");
  assert.equal((await fetch(`${base}/health/ready`)).status, 503, "Readiness must return 503 when DB is down");

  await shutdown();
  assert.equal(dbClosed, 1, "shutdown() must close DB cleanly once");
} finally {
  if (server.listening) server.close();
}

console.log("PASS: Lab 2 health probes & graceful shutdown verified.");
EOF
