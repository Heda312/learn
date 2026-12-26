#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
SERVER_FILE="${SUBMISSION_DIR}/server.mjs"

if [[ ! -f "${SERVER_FILE}" ]]; then
  echo "FAIL: server.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --input-type=module - "${SERVER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

process.on("unhandledRejection", (err) => {
  console.error("FAIL: Unhandled promise rejection:", err);
  process.exit(1);
});
process.on("uncaughtException", (err) => {
  console.error("FAIL: Uncaught exception:", err);
  process.exit(1);
});

const { createTicketServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createTicketServer, "function", "Expected named export createTicketServer");

let shouldFailStore = false;
const saved = [];
const store = {
  async save(ticket) {
    await new Promise((r) => setTimeout(r, 15));
    if (shouldFailStore) {
      throw new Error("SQLITE_BUSY_INTERNAL_SECRET_DETAIL");
    }
    const record = { id: `tkt-${saved.length + 1}`, ...ticket };
    saved.push(record);
    return record;
  },
};

const server = createTicketServer({ apiToken: "ops-secret-token", store });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  // 1. Negative test: Unauthorized request must return 401 without ERR_HTTP_HEADERS_SENT crash
  const unauthRes = await fetch(`${base}/tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer wrong" },
    body: JSON.stringify({ title: "Broken", description: "Should be blocked" }),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(unauthRes.status, 401, "Expected 401 for wrong Bearer token");
  assert.equal(saved.length, 0, "Unauthorized request must not write to store");

  // 2. Multi-chunk 48 KB JSON payload must parse cleanly and return 201
  const largeDescription = "A".repeat(48 * 1024);
  const largeRes = await fetch(`${base}/tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer ops-secret-token" },
    body: JSON.stringify({ title: "Large payload incident", description: largeDescription }),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(largeRes.status, 201, "Expected 201 Created for 48KB multi-chunk JSON payload");
  const created = await largeRes.json();
  assert.equal(created.title, "Large payload incident");
  assert.equal(created.description.length, largeDescription.length);

  // 3. Negative test: Malformed JSON -> 400
  const badJsonRes = await fetch(`${base}/tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer ops-secret-token" },
    body: '{"title": "cut off',
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(badJsonRes.status, 400, "Expected 400 Bad Request for malformed JSON");

  // 4. Negative test: Missing title -> 422
  const emptyTitleRes = await fetch(`${base}/tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer ops-secret-token" },
    body: JSON.stringify({ title: "   ", description: "no title" }),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(emptyTitleRes.status, 422, "Expected 422 Unprocessable Entity for blank title");

  // 5. Negative test: Async storage rejection -> sanitized 500, zero unhandled rejections
  shouldFailStore = true;
  const storeErrRes = await fetch(`${base}/tickets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer ops-secret-token" },
    body: JSON.stringify({ title: "DB Locked", description: "Trigger failure" }),
    signal: AbortSignal.timeout(2000),
  });
  assert.equal(storeErrRes.status, 500, "Expected 500 when store.save rejects");
  const errBodyText = await storeErrRes.text();
  assert.ok(!errBodyText.includes("SQLITE_BUSY_INTERNAL_SECRET_DETAIL"), "500 response must not leak raw storage error");

  // 6. Health check proves server stayed alive with zero uncaught errors
  const healthRes = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) });
  assert.equal(healthRes.status, 200);
  await new Promise((r) => setTimeout(r, 40));

  console.log("PASS: lab-3-fire-broken-rest-handler passed all incident reproduction and stability checks.");
} finally {
  server.close();
}
EOF
