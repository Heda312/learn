#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
APP_FILE="${SUBMISSION_DIR}/app.mjs"

if [[ ! -f "${APP_FILE}" ]]; then
  echo "FAIL: app.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --input-type=module - "${APP_FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createOrdersServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createOrdersServer, "function", "Expected named export createOrdersServer");

const server = createOrdersServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  // 1. Happy path POST /orders with Idempotency-Key
  const createRes = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "idem-001" },
    body: JSON.stringify({ item: "mechanical-keyboard", quantity: 2 }),
  });
  assert.equal(createRes.status, 201, "Expected 201 Created");
  const location = createRes.headers.get("location");
  assert.ok(location && location.startsWith("/orders/"), "Expected Location header /orders/:id");
  const created = await createRes.json();
  assert.equal(created.status, "pending");
  assert.equal(created.quantity, 2);

  // 2. Identical retry with same Idempotency-Key replays same order ID without duplication
  const replayRes = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "idem-001" },
    body: JSON.stringify({ quantity: 2, item: "mechanical-keyboard" }),
  });
  assert.equal(replayRes.status, 201, "Idempotent replay must return cached 201");
  const replayed = await replayRes.json();
  assert.equal(replayed.id, created.id, "Idempotent replay must return the exact same order id");

  const listAfterReplay = await (await fetch(`${base}/orders`)).json();
  assert.equal(listAfterReplay.orders.length, 1, "Idempotent replay must NOT create a duplicate order");

  // 3. Negative test: Same Idempotency-Key with DIFFERENT payload -> 409 Conflict
  const conflictKeyRes = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "idem-001" },
    body: JSON.stringify({ item: "mechanical-keyboard", quantity: 99 }),
  });
  assert.equal(conflictKeyRes.status, 409, "Reusing Idempotency-Key with different payload must return 409 Conflict");

  // 4. Negative test: Illegal status jump pending -> shipped must return 409 Conflict
  const illegalJump = await fetch(`${base}/orders/${created.id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "shipped" }),
  });
  assert.equal(illegalJump.status, 409, "Expected 409 for illegal pending -> shipped transition");

  // 5. Valid transition pending -> paid -> shipped
  const payRes = await fetch(`${base}/orders/${created.id}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "paid" }),
  });
  assert.equal(payRes.status, 200);
  assert.equal((await payRes.json()).status, "paid");

  // 6. Negative test: Deleting a non-pending order must return 409 Conflict
  const delPaidRes = await fetch(`${base}/orders/${created.id}`, { method: "DELETE" });
  assert.equal(delPaidRes.status, 409, "Expected 409 when deleting an already paid order");

  // 7. Create a second pending order and DELETE -> 204 No Content with zero body bytes
  const o2Res = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item: "usb-c-cable", quantity: 1 }),
  });
  const o2 = await o2Res.json();
  const delRes = await fetch(`${base}/orders/${o2.id}`, { method: "DELETE" });
  assert.equal(delRes.status, 204, "Expected 204 No Content on DELETE of pending order");
  assert.equal((await delRes.text()).length, 0, "204 No Content response MUST have an empty body");

  // 8. Negative test: GET deleted order -> 404 Not Found
  const missingRes = await fetch(`${base}/orders/${o2.id}`);
  assert.equal(missingRes.status, 404, "Expected 404 after deleting order");

  console.log("PASS: lab-1-clean-rest-orders passed all lifecycle, idempotency, and negative checks.");
} finally {
  server.close();
}
EOF
