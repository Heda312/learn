#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
LEDGER_FILE="${SUBMISSION_DIR}/ledger.mjs"

if [[ ! -f "${LEDGER_FILE}" ]]; then
  echo "FAIL: ledger.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --no-warnings --input-type=module - "${LEDGER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ledgerPath = path.resolve(process.argv[2]);
const sourceCode = fs.readFileSync(ledgerPath, "utf8");
assert.ok(
  /from\s+["']node:sqlite["']/.test(sourceCode),
  "Lab 0 must use built-in node:sqlite directly",
);
assert.ok(
  !/drizzle-orm|prisma|knex|sequelize|typeorm|node:http/.test(sourceCode),
  "Lab 0 must use raw SQL on node:sqlite without ORMs or HTTP frameworks",
);

const { createLedgerDb } = await import(pathToFileURL(ledgerPath).href);
assert.equal(typeof createLedgerDb, "function", "Expected named export createLedgerDb");

const ledger = createLedgerDb(":memory:");
try {
  // 1. Verify foreign_keys pragma is enabled
  const fkRow = ledger.db.prepare("PRAGMA foreign_keys").get();
  assert.equal(Number(fkRow.foreign_keys), 1, "PRAGMA foreign_keys must be ON (1)");

  ledger.applySchema();

  // Seed accounts and 50 historical entries across 2 accounts
  const insertAccount = ledger.db.prepare(
    "INSERT INTO accounts (id, owner, balance_cents) VALUES (?, ?, ?)",
  );
  insertAccount.run("acc-alice", "Alice", 10000);
  insertAccount.run("acc-bob", "Bob", 2500);

  const insertEntry = ledger.db.prepare(
    "INSERT INTO ledger_entries (account_id, delta_cents, reason, created_at) VALUES (?, ?, ?, ?)",
  );
  for (let i = 1; i <= 50; i += 1) {
    insertEntry.run(i % 2 === 0 ? "acc-alice" : "acc-bob", 100, `seed-${i}`, 1000 + i * 10);
  }

  // 2. EXPLAIN QUERY PLAN must confirm composite index seek with zero full scan and zero temp sort
  const indexedPlan = ledger.explainQuery(
    "SELECT id, account_id, delta_cents, reason, created_at FROM ledger_entries WHERE account_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?",
    ["acc-alice", 1100, 10],
  );
  assert.equal(indexedPlan.usesIndex, true, `Expected index usage, got: ${JSON.stringify(indexedPlan.details)}`);
  assert.equal(indexedPlan.isFullScan, false, `Expected no full table scan, got: ${JSON.stringify(indexedPlan.details)}`);
  assert.ok(
    !indexedPlan.details.some((d) => /USE TEMP B-TREE/i.test(d)),
    `Expected composite index to eliminate temp B-Tree sort, got: ${JSON.stringify(indexedPlan.details)}`,
  );

  // Sanity check that explainQuery accurately reports a full scan on an unindexed column
  const scanPlan = ledger.explainQuery(
    "SELECT id, account_id FROM ledger_entries WHERE reason = ?",
    ["seed-10"],
  );
  assert.equal(scanPlan.isFullScan, true, `Expected full scan on unindexed reason column, got: ${JSON.stringify(scanPlan.details)}`);

  // 3. Happy-path ACID transfer + double-entry ledger verification
  const txResult = ledger.recordTransfer({
    fromAccountId: "acc-alice",
    toAccountId: "acc-bob",
    amountCents: 3500,
    reason: "invoice-101",
    nowMs: 5000,
  });
  assert.deepEqual(
    { ...txResult },
    { fromBalanceCents: 6500, toBalanceCents: 6000 },
    "Happy-path transfer balances mismatch",
  );

  const aliceEntries = ledger.listAccountEntries("acc-alice", { sinceMs: 4000, limit: 5 });
  assert.equal(aliceEntries.length, 1);
  assert.equal(aliceEntries[0].delta_cents, -3500);
  assert.equal(aliceEntries[0].reason, "invoice-101");

  const bobEntries = ledger.listAccountEntries("acc-bob", { sinceMs: 4000, limit: 5 });
  assert.equal(bobEntries.length, 1);
  assert.equal(bobEntries[0].delta_cents, 3500);
  assert.equal(aliceEntries[0].delta_cents + bobEntries[0].delta_cents, 0, "Double-entry ledger deltas must sum to zero");

  // 4. Negative test: SQL injection payload in listAccountEntries returns [] and leaves DB intact
  const injected = ledger.listAccountEntries("' OR '1'='1", { sinceMs: 0, limit: 50 });
  assert.deepEqual(injected, [], "SQL injection payload must not leak ledger entries");

  // 5. Negative test: Overdraft throws INSUFFICIENT_FUNDS, rolls back, and leaves connection usable
  assert.throws(
    () =>
      ledger.recordTransfer({
        fromAccountId: "acc-alice",
        toAccountId: "acc-bob",
        amountCents: 999999,
        reason: "overdraft-attempt",
        nowMs: 6000,
      }),
    (err) => err?.code === "INSUFFICIENT_FUNDS",
    "Expected INSUFFICIENT_FUNDS error on overdraft",
  );
  const aliceAfterOverdraft = ledger.db.prepare("SELECT balance_cents FROM accounts WHERE id = ?").get("acc-alice");
  assert.equal(Number(aliceAfterOverdraft.balance_cents), 6500, "Overdraft must leave sender balance unchanged");

  // Connection must still accept a new transaction (proving ROLLBACK ran properly)
  const followUp = ledger.recordTransfer({
    fromAccountId: "acc-alice",
    toAccountId: "acc-bob",
    amountCents: 500,
    reason: "post-rollback-check",
    nowMs: 6500,
  });
  assert.deepEqual({ ...followUp }, { fromBalanceCents: 6000, toBalanceCents: 6500 });

  // 6. Negative test: Transfer to non-existent recipient rolls back sender debit cleanly
  assert.throws(
    () =>
      ledger.recordTransfer({
        fromAccountId: "acc-alice",
        toAccountId: "acc-ghost",
        amountCents: 1000,
        reason: "ghost-recipient",
        nowMs: 7000,
      }),
    (err) => err?.code === "ACCOUNT_NOT_FOUND",
    "Expected ACCOUNT_NOT_FOUND when recipient does not exist",
  );
  const aliceAfterGhost = ledger.db.prepare("SELECT balance_cents FROM accounts WHERE id = ?").get("acc-alice");
  assert.equal(Number(aliceAfterGhost.balance_cents), 6000, "Sender balance must roll back when recipient is missing");

  // 7. Negative test: Self-transfer and non-positive / fractional amounts throw INVALID_TRANSFER
  for (const bad of [
    { fromAccountId: "acc-alice", toAccountId: "acc-alice", amountCents: 100, reason: "self" },
    { fromAccountId: "acc-alice", toAccountId: "acc-bob", amountCents: -50, reason: "neg" },
    { fromAccountId: "acc-alice", toAccountId: "acc-bob", amountCents: 12.5, reason: "float" },
  ]) {
    assert.throws(
      () => ledger.recordTransfer(bad),
      (err) => err?.code === "INVALID_TRANSFER",
      `Expected INVALID_TRANSFER for ${JSON.stringify(bad)}`,
    );
  }

  console.log("PASS: lab-0-raw-sql-explain-and-acid passed all index, EXPLAIN, ACID, and negative checks.");
} finally {
  ledger.db.close();
}
EOF
