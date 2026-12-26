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
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createGatewayServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createGatewayServer, "function", "Expected named export createGatewayServer");

let upstreamMode = "ok";
let upstreamCalls = 0;
const mockPayment = http.createServer((_req, res) => {
  upstreamCalls += 1;
  if (upstreamMode === "hang") {
    const t = setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ providerRef: "late" }));
      }
    }, 2500);
    t.unref();
    return;
  }
  if (upstreamMode === "error") {
    res.writeHead(503, { "Content-Type": "text/plain" });
    res.end("INTERNAL_PROCESSOR_SECRET_TOKEN_XYZ");
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ providerRef: `prov-${upstreamCalls}` }));
});

await new Promise((resolve) => mockPayment.listen(0, "127.0.0.1", resolve));
const paymentUrl = `http://127.0.0.1:${mockPayment.address().port}/charge`;

const gateway = createGatewayServer({ paymentUrl, timeoutMs: 300, maxBodyBytes: 1024 });
await new Promise((resolve) => gateway.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${gateway.address().port}`;

try {
  // 1. Health endpoint
  const hRes = await fetch(`${base}/health`);
  assert.equal(hRes.status, 200);
  assert.equal((await hRes.json()).status, "ok");

  // 2. Happy charge + Idempotency-Key replay does NOT call upstream twice
  const payload = { orderId: "ord-500", amountCents: 2500, currency: "USD" };
  const c1 = await fetch(`${base}/charges`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "chg-key-1" },
    body: JSON.stringify(payload),
  });
  assert.equal(c1.status, 201, "Expected 201 Created");
  const loc = c1.headers.get("location");
  assert.ok(loc && loc.startsWith("/charges/"), "Expected Location header /charges/:id");
  const body1 = await c1.json();
  assert.equal(upstreamCalls, 1, "Expected exactly 1 upstream payment call");

  const c1Replay = await fetch(`${base}/charges`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "chg-key-1" },
    body: JSON.stringify({ currency: "USD", orderId: "ord-500", amountCents: 2500 }),
  });
  assert.equal(c1Replay.status, 201);
  const bodyReplay = await c1Replay.json();
  assert.equal(bodyReplay.id ?? bodyReplay.chargeId, body1.id ?? body1.chargeId);
  assert.equal(upstreamCalls, 1, "Idempotent replay must NOT invoke upstream paymentUrl again");

  // 3. GET /charges/:id retrieves created charge
  const getRes = await fetch(`${base}${loc}`);
  assert.equal(getRes.status, 200);

  // 4. Negative test: Same Idempotency-Key with different payload -> 409
  const cConflict = await fetch(`${base}/charges`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "chg-key-1" },
    body: JSON.stringify({ orderId: "ord-500", amountCents: 9999, currency: "USD" }),
  });
  assert.equal(cConflict.status, 409, "Expected 409 Conflict on Idempotency-Key payload mismatch");

  // 5. Negative tests: 415, 413, 400, 422, 405
  assert.equal(
    (await fetch(`${base}/charges`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "{}" })).status,
    415,
  );
  assert.equal(
    (await fetch(`${base}/charges`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: "x".repeat(2000), amountCents: 100, currency: "USD" }),
    })).status,
    413,
  );
  assert.equal(
    (await fetch(`${base}/charges`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad" })).status,
    400,
  );
  assert.equal(
    (await fetch(`${base}/charges`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: "ord-1", amountCents: -50, currency: "usd" }),
    })).status,
    422,
  );
  const res405 = await fetch(`${base}/charges`, { method: "DELETE" });
  assert.equal(res405.status, 405, "Expected 405 Method Not Allowed for DELETE /charges");
  assert.ok((res405.headers.get("allow") ?? "").toUpperCase().includes("POST"), "405 must include Allow header");

  // 6. Negative test: Upstream timeout -> 504 and does NOT poison Idempotency-Key
  upstreamMode = "hang";
  const t0 = Date.now();
  const res504 = await fetch(`${base}/charges`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "chg-retry-after-504" },
    body: JSON.stringify({ orderId: "ord-504", amountCents: 1200, currency: "EUR" }),
  });
  assert.equal(res504.status, 504, "Expected 504 Gateway Timeout");
  assert.ok(Date.now() - t0 < 1200, "Timeout abort took too long");

  // Retry same key after upstream recovers must succeed with 201
  upstreamMode = "ok";
  const resRecovered = await fetch(`${base}/charges`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "chg-retry-after-504" },
    body: JSON.stringify({ orderId: "ord-504", amountCents: 1200, currency: "EUR" }),
  });
  assert.equal(resRecovered.status, 201, "Retry after 504 with same Idempotency-Key should succeed once upstream recovers");

  // 7. Negative test: Upstream 503 -> sanitized 502
  upstreamMode = "error";
  const res502 = await fetch(`${base}/charges`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "chg-502" },
    body: JSON.stringify({ orderId: "ord-502", amountCents: 500, currency: "USD" }),
  });
  assert.equal(res502.status, 502, "Expected 502 Bad Gateway on upstream error");
  assert.ok(!(await res502.text()).includes("INTERNAL_PROCESSOR_SECRET_TOKEN_XYZ"), "502 must not leak upstream text");

  console.log("PASS: capstone-resilient-rest-gateway passed all positive and negative checks.");
} finally {
  gateway.close();
  mockPayment.close();
}
EOF
