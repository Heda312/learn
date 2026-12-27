#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
for f in openapi.json server.mjs Dockerfile .dockerignore docker-compose.yml; do
  [[ -f "${SUBMISSION_DIR}/${f}" ]] || { echo "FAIL: missing ${f}"; exit 1; }
done

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const df = fs.readFileSync(path.join(dir, "Dockerfile"), "utf8");
const di = fs.readFileSync(path.join(dir, ".dockerignore"), "utf8");
const dc = fs.readFileSync(path.join(dir, "docker-compose.yml"), "utf8");

assert.ok((df.match(/^FROM\s+/gim) ?? []).length >= 2, "Multi-stage Dockerfile required");
assert.ok(/USER\s+node/i.test(df) && /HEALTHCHECK/i.test(df), "USER node and HEALTHCHECK required");
assert.ok(di.includes("node_modules") && di.includes(".env"), ".dockerignore must exclude node_modules and .env");
assert.ok(/restart:\s*(unless-stopped|always)/.test(dc), "docker-compose.yml must set restart policy");

const { createProductionServer } = await import(pathToFileURL(path.join(dir, "server.mjs")).href);
let dbOk = true;
let closed = false;
const { server, shutdown } = createProductionServer({
  checkDb: async () => dbOk,
  closeDb: async () => { closed = true; },
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  // Swagger endpoint
  const docRes = await fetch(`${base}/docs/openapi.json`);
  assert.equal(docRes.status, 200);
  const spec = await docRes.json();
  assert.ok(String(spec.openapi).startsWith("3.") && spec.components?.securitySchemes?.bearerAuth);

  // Health probes
  assert.equal((await fetch(`${base}/health/live`)).status, 200);
  assert.equal((await fetch(`${base}/health/ready`)).status, 200);
  dbOk = false;
  assert.equal((await fetch(`${base}/health/ready`)).status, 503);

  // Tasks validation
  const bad = await fetch(`${base}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "" }) });
  assert.equal(bad.status, 422);

  await shutdown();
  assert.equal(closed, true);
} finally {
  if (server.listening) server.close();
}

console.log("PASS: Module 7 Capstone production-ready Task Manager platform verified.");
EOF
