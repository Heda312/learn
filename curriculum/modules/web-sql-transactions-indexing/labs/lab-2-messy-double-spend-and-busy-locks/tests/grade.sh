#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
SERVER_FILE="${SUBMISSION_DIR}/server.mjs"

if [[ ! -f "${SERVER_FILE}" ]]; then
  echo "FAIL: server.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --no-warnings --input-type=module - "${SERVER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const { createWalletServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createWalletServer, "function", "Expected named export createWalletServer");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-sql-lab2-"));
const dbPath = path.join(tmpDir, "wallets.db");

let auditDelayMs = 250;
let auditHits = 0;
const auditServer = http.createServer((req, res) => {
  auditHits += 1;
  setTimeout(() => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ received: true }));
  }, auditDelayMs);
});
await new Promise((resolve) => auditServer.listen(0, "127.0.0.1", resolve));
const auditUrl = `http://127.0.0.1:${auditServer.address().port}/audit`;

const { server, db } = createWalletServer({
  dbPath,
  busyTimeoutMs: 80,
  auditUrl,
  auditTimeoutMs: 500,
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let blockerDb = null;

try {
  // 1. Verify WAL mode and foreign keys
  const jm = db.prepare("PRAGMA journal_mode").get();
  assert.equal(String(jm.journal_mode).toLowerCase(), "wal", "Expected PRAGMA journal_mode = WAL");
  const fk = db.prepare("PRAGMA foreign_keys").get();
  assert.equal(Number(fk.foreign_keys), 1, "Expected PRAGMA foreign_keys = ON");

  // 2. Create wallets w-1 (1000 cents) and w-2 (0 cents)
  const w1Res = await fetch(`${base}/wallets`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "w-1", initialBalanceCents: 1000 }),
  });
  assert.equal(w1Res.status, 201);

  const w2Res = await fetch(`${base}/wallets`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "w-2", initialBalanceCents: 0 }),
  });
  assert.equal(w2Res.status, 201);

  // 3. Double-spend stress test: 10 parallel 600-cent transfers against 1000-cent balance
  auditDelayMs = 5;
  const burstResponses = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      fetch(`${base}/transfers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `burst-key-${idx}`,
        },
        body: JSON.stringify({
          fromWalletId: "w-1",
          toWalletId: "w-2",
          amountCents: 600,
        }),
      }),
    ),
  );
  const statuses = burstResponses.map((r) => r.status);
  const createdCount = statuses.filter((s) => s === 201).length;
  const conflictCount = statuses.filter((s) => s === 409).length;
  assert.equal(createdCount, 1, `Expected exactly 1 successful transfer, got statuses: ${JSON.stringify(statuses)}`);
  assert.equal(conflictCount, 9, `Expected 9 overdraft 409 conflicts, got statuses: ${JSON.stringify(statuses)}`);

  const w1After = await (await fetch(`${base}/wallets/w-1`)).json();
  const w2After = await (await fetch(`${base}/wallets/w-2`)).json();
  assert.equal(w1After.balanceCents, 400, "w-1 balance must be 400 after single 600-cent transfer");
  assert.equal(w2After.balanceCents, 600, "w-2 balance must be 600 after single 600-cent transfer");
  assert.equal(w1After.balanceCents + w2After.balanceCents, 1000, "Total money must be conserved");

  // 4. Slow auditUrl (250ms > busyTimeoutMs 80ms) must NOT hold the SQLite write lock across fetch()
  auditDelayMs = 250;
  const slowTransferPromise = fetch(`${base}/transfers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "slow-audit-1",
    },
    body: JSON.stringify({
      fromWalletId: "w-1",
      toWalletId: "w-2",
      amountCents: 100,
    }),
  });
  await new Promise((r) => setTimeout(r, 35));

  // While slowTransferPromise is awaiting auditUrl, another HTTP transfer must commit without lock contention
  const secondTransferPromise = fetch(`${base}/transfers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "slow-audit-2",
    },
    body: JSON.stringify({
      fromWalletId: "w-1",
      toWalletId: "w-2",
      amountCents: 100,
    }),
  });

  const [slowRes, secondRes] = await Promise.all([slowTransferPromise, secondTransferPromise]);
  assert.equal(slowRes.status, 201, "First transfer with slow audit hook must return 201");
  assert.equal(secondRes.status, 201, "Second transfer must not hit lock error while first awaits auditUrl");
  assert.ok(auditHits >= 2, "Expected auditUrl to receive notifications");

  // 5. Negative test: Idempotency replay returns 201 without double debit; payload mismatch returns 409
  const replayRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "slow-audit-1",
    },
    body: JSON.stringify({
      fromWalletId: "w-1",
      toWalletId: "w-2",
      amountCents: 100,
    }),
  });
  assert.equal(replayRes.status, 201, "Identical Idempotency-Key retry must replay 201");
  const w1PostReplay = await (await fetch(`${base}/wallets/w-1`)).json();
  assert.equal(w1PostReplay.balanceCents, 200, "Idempotency replay must not debit w-1 twice");

  const mismatchRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "slow-audit-1",
    },
    body: JSON.stringify({
      fromWalletId: "w-1",
      toWalletId: "w-2",
      amountCents: 150,
    }),
  });
  assert.equal(mismatchRes.status, 409, "Reusing Idempotency-Key with different amount must return 409");

  // 6. Negative test: Missing Idempotency-Key -> 400; self-transfer -> 422; unknown wallet -> 404
  const noKeyRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fromWalletId: "w-1", toWalletId: "w-2", amountCents: 50 }),
  });
  assert.equal(noKeyRes.status, 400);

  const selfRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "self-1" },
    body: JSON.stringify({ fromWalletId: "w-1", toWalletId: "w-1", amountCents: 50 }),
  });
  assert.equal(selfRes.status, 422);

  const missingWalletRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "ghost-1" },
    body: JSON.stringify({ fromWalletId: "w-1", toWalletId: "w-nope", amountCents: 50 }),
  });
  assert.equal(missingWalletRes.status, 404);

  // 7. Negative test: External writer holding BEGIN IMMEDIATE exceeds busyTimeoutMs -> sanitized 503 + clean recovery
  auditDelayMs = 5;
  blockerDb = new DatabaseSync(dbPath);
  blockerDb.exec("BEGIN IMMEDIATE");
  const busyRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "busy-1" },
    body: JSON.stringify({ fromWalletId: "w-1", toWalletId: "w-2", amountCents: 50 }),
  });
  assert.equal(busyRes.status, 503, "Expected 503 Service Unavailable when external lock exceeds busyTimeoutMs");
  const busyText = await busyRes.text();
  assert.ok(!busyText.includes(tmpDir) && !busyText.includes("at "), "503 response must be sanitized without stack traces or file paths");

  blockerDb.exec("ROLLBACK");
  blockerDb.close();
  blockerDb = null;

  // Retry after lock releases must succeed cleanly (proving server connection is healthy)
  const recoverRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "busy-1" },
    body: JSON.stringify({ fromWalletId: "w-1", toWalletId: "w-2", amountCents: 50 }),
  });
  assert.equal(recoverRes.status, 201, "Transfer must succeed cleanly once external write lock releases");

  console.log("PASS: lab-2-messy-double-spend-and-busy-locks passed all concurrency, lock-timeout, and negative checks.");
} finally {
  if (blockerDb) {
    try { blockerDb.exec("ROLLBACK"); } catch {}
    blockerDb.close();
  }
  server.close();
  auditServer.close();
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
EOF
