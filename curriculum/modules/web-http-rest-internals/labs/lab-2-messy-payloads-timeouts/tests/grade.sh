#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
HANDLER_FILE="${SUBMISSION_DIR}/handler.mjs"

if [[ ! -f "${HANDLER_FILE}" ]]; then
  echo "FAIL: handler.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --input-type=module - "${HANDLER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createCheckoutServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createCheckoutServer, "function", "Expected named export createCheckoutServer");

let upstreamMode = "ok";
const mockUpstream = http.createServer((req, res) => {
  if (upstreamMode === "hang") {
    // Deliberately hang far beyond timeoutMs (300ms)
    const t = setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ reservationId: "too-late" }));
      }
    }, 3000);
    t.unref();
    return;
  }
  if (upstreamMode === "crash") {
    res.writeHead(500, { "Content-Type": "text/html" });
    res.end("<html><body>FATAL_DB_PASSWORD_LEAK_STACK_TRACE</body></html>");
    return;
  }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ reservationId: "res-7781" }));
});

await new Promise((resolve) => mockUpstream.listen(0, "127.0.0.1", resolve));
const upstreamPort = mockUpstream.address().port;

const appServer = createCheckoutServer({
  inventoryUrl: `http://127.0.0.1:${upstreamPort}/reserve`,
  timeoutMs: 300,
  maxBodyBytes: 1024,
});
await new Promise((resolve) => appServer.listen(0, "127.0.0.1", resolve));
const appBase = `http://127.0.0.1:${appServer.address().port}`;

try {
  // 1. Happy path
  upstreamMode = "ok";
  const okRes = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ customerId: "cust-1", items: [{ sku: "KB-01", qty: 2 }] }),
  });
  assert.equal(okRes.status, 201, "Expected 201 on valid checkout");
  const okBody = await okRes.json();
  assert.equal(okBody.reservationId, "res-7781");

  // 2. Negative test: Wrong Content-Type -> 415
  const res415 = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ customerId: "cust-1", items: [{ sku: "KB-01", qty: 1 }] }),
  });
  assert.equal(res415.status, 415, "Expected 415 Unsupported Media Type for text/plain");

  // 3. Negative test: Malformed/truncated JSON -> 400
  const res400 = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"customerId":"cust-1","items":[',
  });
  assert.equal(res400.status, 400, "Expected 400 Bad Request for invalid JSON");

  // 4. Negative test: Oversized body -> 413
  const res413 = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerId: "x".repeat(2000), items: [{ sku: "KB-01", qty: 1 }] }),
  });
  assert.equal(res413.status, 413, "Expected 413 Content Too Large when body exceeds maxBodyBytes");

  // 5. Negative test: Invalid negative quantity + prototype pollution key -> 422
  const res422Qty = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerId: "cust-1", items: [{ sku: "KB-01", qty: -3 }] }),
  });
  assert.equal(res422Qty.status, 422, "Expected 422 Unprocessable Entity for negative qty");
  const err422 = await res422Qty.json();
  assert.ok(Array.isArray(err422.errors) && err422.errors.length >= 1, "422 must include non-empty errors array");

  const res422Proto = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"__proto__":{"isAdmin":true},"customerId":"cust-1","items":[{"sku":"KB-01","qty":1}]}',
  });
  assert.equal(res422Proto.status, 422, "Expected 422 when __proto__ key is present in JSON payload");

  // 6. Negative test: Hanging upstream -> 504 within timeout budget (< 1200ms)
  upstreamMode = "hang";
  const t0 = Date.now();
  const res504 = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerId: "cust-1", items: [{ sku: "KB-01", qty: 1 }] }),
  });
  const elapsed = Date.now() - t0;
  assert.equal(res504.status, 504, "Expected 504 Gateway Timeout on stalled upstream");
  assert.ok(elapsed < 1200, `Expected timeout abort well below 3000ms hang, took ${elapsed}ms`);

  // 7. Negative test: Upstream 500 HTML crash -> 502 without leaking upstream HTML
  upstreamMode = "crash";
  const res502 = await fetch(`${appBase}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerId: "cust-1", items: [{ sku: "KB-01", qty: 1 }] }),
  });
  assert.equal(res502.status, 502, "Expected 502 Bad Gateway when upstream returns 500");
  const text502 = await res502.text();
  assert.ok(!text502.includes("FATAL_DB_PASSWORD_LEAK"), "502 response must NOT leak raw upstream error text");

  console.log("PASS: lab-2-messy-payloads-timeouts passed all validation, timeout, and negative checks.");
} finally {
  appServer.close();
  mockUpstream.close();
}
EOF
