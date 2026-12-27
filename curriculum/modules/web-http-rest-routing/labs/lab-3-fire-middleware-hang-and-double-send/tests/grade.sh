#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createBrokenTaskServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const srv = createBrokenTaskServer({ apiKey: "secret-123" });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const hdrs = { "x-api-key": "secret-123", "Content-Type": "application/json" };

try {
  // 401 must not crash server
  const unauth = await fetch(`${base}/tasks/stats`);
  assert.equal(unauth.status, 401);

  // /tasks/stats must not be shadowed by /:id
  const stats = await fetch(`${base}/tasks/stats`, { headers: hdrs });
  assert.equal(stats.status, 200);
  assert.deepEqual(await stats.json(), { total: 1, done: false });

  // PATCH must preserve untouched fields
  const patch = await fetch(`${base}/tasks/1`, {
    method: "PATCH",
    headers: hdrs,
    body: JSON.stringify({ done: true }),
  });
  assert.equal(patch.status, 200);
  const updated = await patch.json();
  assert.equal(updated.title, "Ship API");
  assert.equal(updated.done, true);
} finally {
  srv.close();
}

console.log("PASS: Lab 3 middleware & route shadowing incident fixed.");
EOF
