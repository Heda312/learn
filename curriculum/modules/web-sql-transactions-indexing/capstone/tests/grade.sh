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
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const { createLedgerService } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createLedgerService, "function", "Expected named export createLedgerService");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-sql-capstone-"));
const dbPath = path.join(tmpDir, "ledger.db");

const { server, db } = createLedgerService({
  dbPath,
  busyTimeoutMs: 90,
  maxBodyBytes: 1024,
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let blockerDb = null;

try {
  // 1. Health + SQLite pragmas
  const healthRes = await fetch(`${base}/health`);
  assert.equal(healthRes.status, 200);
  assert.deepEqual(await healthRes.json(), { status: "ok" });

  assert.equal(Number(db.prepare("PRAGMA foreign_keys").get().foreign_keys), 1, "PRAGMA foreign_keys must be ON");
  assert.equal(String(db.prepare("PRAGMA journal_mode").get().journal_mode).toLowerCase(), "wal", "PRAGMA journal_mode must be WAL");

  // 2. Transport guards: 415, 413, 400, 422, 405 + Allow
  const badCt = await fetch(`${base}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "id=a1",
  });
  assert.equal(badCt.status, 415, "Expected 415 for non-JSON Content-Type");

  const hugeBody = await fetch(`${base}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "a-big", tenantId: "t1", initialBalanceCents: 0, pad: "x".repeat(2048) }),
  });
  assert.equal(hugeBody.status, 413, "Expected 413 when payload exceeds maxBodyBytes");

  const badJson = await fetch(`${base}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"id": "broken',
  });
  assert.equal(badJson.status, 400, "Expected 400 for malformed JSON");

  const badAccount = await fetch(`${base}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "a-neg", tenantId: "t1", initialBalanceCents: -5 }),
  });
  assert.equal(badAccount.status, 422, "Expected 422 for negative initialBalanceCents");

  const method405 = await fetch(`${base}/accounts`, { method: "DELETE" });
  assert.equal(method405.status, 405);
  assert.ok((method405.headers.get("allow") ?? "").toUpperCase().includes("POST"), "405 must include Allow header");

  // 3. Create accounts across 2 tenants (t-alpha and t-beta)
  for (const acc of [
    { id: "acc-a1", tenantId: "t-alpha", initialBalanceCents: 1000 },
    { id: "acc-a2", tenantId: "t-alpha", initialBalanceCents: 200 },
    { id: "acc-b1", tenantId: "t-beta", initialBalanceCents: 5000 },
    { id: "acc-b2", tenantId: "t-beta", initialBalanceCents: 0 },
  ]) {
    const res = await fetch(`${base}/accounts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(acc),
    });
    assert.equal(res.status, 201, `Expected 201 creating ${acc.id}`);
    assert.equal(res.headers.get("location"), `/accounts/${acc.id}`);
  }

  // Duplicate account -> 409
  const dupAcc = await fetch(`${base}/accounts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "acc-a1", tenantId: "t-alpha", initialBalanceCents: 100 }),
  });
  assert.equal(dupAcc.status, 409, "Expected 409 on duplicate account id");

  // 4. Negative test: Cross-tenant transfer must be rejected with 404 (zero balance change)
  const crossTenant = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "cross-1" },
    body: JSON.stringify({
      tenantId: "t-alpha",
      fromAccountId: "acc-a1",
      toAccountId: "acc-b1",
      amountCents: 100,
      memo: "cross-tenant attempt",
    }),
  });
  assert.equal(crossTenant.status, 404, "Cross-tenant transfer must fail with 404");

  // 5. Concurrent overdraft race: 8 parallel 600-cent transfers against 1000-cent balance
  const race = await Promise.all(
    Array.from({ length: 8 }, (_, idx) =>
      fetch(`${base}/transfers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": `race-${idx}`,
        },
        body: JSON.stringify({
          tenantId: "t-alpha",
          fromAccountId: "acc-a1",
          toAccountId: "acc-a2",
          amountCents: 600,
          memo: `race-transfer-${idx}`,
        }),
      }),
    ),
  );
  const raceStatuses = race.map((r) => r.status);
  assert.equal(raceStatuses.filter((s) => s === 201).length, 1, `Expected exactly 1 201 in race, got ${JSON.stringify(raceStatuses)}`);
  assert.equal(raceStatuses.filter((s) => s === 409).length, 7, `Expected 7 409 conflicts in race, got ${JSON.stringify(raceStatuses)}`);

  // 6. Tenant-scoped Idempotency-Key: same key across different tenants both succeed; same tenant replays or 409s
  const tAlphaTx = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "shared-key-1" },
    body: JSON.stringify({
      tenantId: "t-alpha",
      fromAccountId: "acc-a1",
      toAccountId: "acc-a2",
      amountCents: 100,
      memo: "alpha-payment",
    }),
  });
  assert.equal(tAlphaTx.status, 201);
  const tAlphaBody = await tAlphaTx.json();
  assert.equal(tAlphaTx.headers.get("location"), `/transfers/${tAlphaBody.id}`);

  const tBetaTx = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "shared-key-1" },
    body: JSON.stringify({
      tenantId: "t-beta",
      fromAccountId: "acc-b1",
      toAccountId: "acc-b2",
      amountCents: 250,
      memo: "beta-payment",
    }),
  });
  assert.equal(tBetaTx.status, 201, "Idempotency-Key must be scoped per tenant_id");

  const replayTx = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "shared-key-1" },
    body: JSON.stringify({
      tenantId: "t-alpha",
      fromAccountId: "acc-a1",
      toAccountId: "acc-a2",
      amountCents: 100,
      memo: "alpha-payment",
    }),
  });
  assert.equal(replayTx.status, 201);
  const replayBody = await replayTx.json();
  assert.equal(replayBody.id, tAlphaBody.id, "Replay must return original transfer id");

  const mismatchTx = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "shared-key-1" },
    body: JSON.stringify({
      tenantId: "t-alpha",
      fromAccountId: "acc-a1",
      toAccountId: "acc-a2",
      amountCents: 150,
      memo: "alpha-payment",
    }),
  });
  assert.equal(mismatchTx.status, 409, "Mismatched payload for existing (tenant_id, idempotency_key) must return 409");

  // Seed 15 more transfers in t-beta so N+1 check is meaningful
  for (let i = 1; i <= 15; i += 1) {
    const r = await fetch(`${base}/transfers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": `beta-bulk-${i}` },
      body: JSON.stringify({
        tenantId: "t-beta",
        fromAccountId: "acc-b1",
        toAccountId: "acc-b2",
        amountCents: 10,
        memo: `bulk-${i}`,
      }),
    });
    assert.equal(r.status, 201);
  }

  // 7. Double-entry conservation invariant across entire database
  const netDelta = Number(db.prepare("SELECT COALESCE(SUM(delta_cents), 0) AS s FROM ledger_entries").get().s);
  assert.equal(netDelta, 0, "Global SUM(ledger_entries.delta_cents) must equal 0");

  // 8. EXPLAIN QUERY PLAN checks for composite indexes
  const txPlan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT id, from_account_id, to_account_id, amount_cents, memo, created_at FROM transfers WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .all("t-beta", 20)
    .map((r) => String(r.detail));
  assert.ok(
    txPlan.some((d) => /USING (?:COVERING )?INDEX/i.test(d)) && !txPlan.some((d) => /USE TEMP B-TREE/i.test(d)),
    `Tenant transfers query must use composite index without temp sort, got: ${JSON.stringify(txPlan)}`,
  );

  const stmtPlan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT id, transfer_id, delta_cents, created_at FROM ledger_entries WHERE tenant_id = ? AND account_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?",
    )
    .all("t-beta", "acc-b1", 0, 20)
    .map((r) => String(r.detail));
  assert.ok(
    stmtPlan.some((d) => /USING (?:COVERING )?INDEX/i.test(d)) && !stmtPlan.some((d) => /USE TEMP B-TREE/i.test(d)),
    `Account statement query must use composite index without temp sort, got: ${JSON.stringify(stmtPlan)}`,
  );

  // 9. Anti-N+1 verification on GET /tenants/t-beta/transfers?limit=20 (16 transfers -> 32 ledger entries)
  let selectCount = 0;
  const origPrepare = db.prepare.bind(db);
  db.prepare = (sql, ...rest) => {
    if (/^\s*SELECT\b/i.test(String(sql))) selectCount += 1;
    return origPrepare(sql, ...rest);
  };
  try {
    const listRes = await fetch(`${base}/tenants/t-beta/transfers?limit=20`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.transfers.length, 16);
    assert.ok(listBody.transfers.every((t) => Array.isArray(t.entries) && t.entries.length === 2));
    assert.ok(selectCount <= 2, `N+1 detected on /tenants/:tenantId/transfers! Observed ${selectCount} SELECT queries`);
  } finally {
    db.prepare = origPrepare;
  }

  // 10. Statement endpoint + tenant isolation + SQL injection negative test
  const stmtRes = await fetch(`${base}/accounts/acc-a1/statement?tenantId=t-alpha&sinceMs=0&limit=10`);
  assert.equal(stmtRes.status, 200);
  const stmtBody = await stmtRes.json();
  assert.equal(stmtBody.account.balanceCents, 300, "acc-a1 balance should be 1000 - 600 - 100 = 300");
  assert.equal(stmtBody.entries.length, 2);

  const wrongTenantStmt = await fetch(`${base}/accounts/acc-a1/statement?tenantId=t-beta&sinceMs=0&limit=10`);
  assert.equal(wrongTenantStmt.status, 404, "Statement must enforce tenant isolation");

  const sqliTenant = await fetch(`${base}/tenants/${encodeURIComponent("t-alpha' OR '1'='1")}/transfers?limit=20`);
  assert.equal(sqliTenant.status, 200);
  assert.deepEqual((await sqliTenant.json()).transfers, [], "SQL injection in tenantId must return empty transfers");

  // 11. Negative test: External write lock -> sanitized 503 + clean recovery
  blockerDb = new DatabaseSync(dbPath);
  blockerDb.exec("BEGIN IMMEDIATE");
  const busyRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "busy-cap-1" },
    body: JSON.stringify({
      tenantId: "t-alpha",
      fromAccountId: "acc-a1",
      toAccountId: "acc-a2",
      amountCents: 50,
      memo: "busy-check",
    }),
  });
  assert.equal(busyRes.status, 503, "Expected sanitized 503 on SQLITE_BUSY");
  const busyText = await busyRes.text();
  assert.ok(!busyText.includes("at ") && !busyText.includes(tmpDir), "503 response must not leak stack trace or path");

  blockerDb.exec("ROLLBACK");
  blockerDb.close();
  blockerDb = null;

  const recoverRes = await fetch(`${base}/transfers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": "busy-cap-1" },
    body: JSON.stringify({
      tenantId: "t-alpha",
      fromAccountId: "acc-a1",
      toAccountId: "acc-a2",
      amountCents: 50,
      memo: "busy-check",
    }),
  });
  assert.equal(recoverRes.status, 201, "Expected 201 recovery once external lock releases");

  console.log("PASS: capstone-transactional-wallet-api passed all indexing, ACID, concurrency, transport, and negative checks.");
} finally {
  if (blockerDb) {
    try { blockerDb.exec("ROLLBACK"); } catch {}
    blockerDb.close();
  }
  server.close();
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
EOF
