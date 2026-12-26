import { DatabaseSync } from "node:sqlite";

/**
 * Lab 0 Starter: Raw SQL Query Planner, Composite Indexes & Manual ACID Ledger.
 * Complete the TODOs below using built-in node:sqlite only.
 *
 * @param {string} [dbPath=":memory:"]
 */
export function createLedgerDb(dbPath = ":memory:") {
  const db = new DatabaseSync(dbPath);

  // TODO: Enable PRAGMA foreign_keys = ON, PRAGMA busy_timeout = 3000,
  // and PRAGMA journal_mode = WAL when dbPath !== ":memory:".

  function applySchema() {
    // TODO: Create accounts, ledger_entries, and composite index idx_ledger_account_created
    throw new Error("Not implemented: applySchema");
  }

  function explainQuery(sql, params = []) {
    // TODO: Execute EXPLAIN QUERY PLAN with bound params and return { details, usesIndex, isFullScan }
    throw new Error("Not implemented: explainQuery");
  }

  function listAccountEntries(accountId, { sinceMs = 0, limit = 20 } = {}) {
    // TODO: Run parameterized SELECT using idx_ledger_account_created and return plain objects
    throw new Error("Not implemented: listAccountEntries");
  }

  function recordTransfer({ fromAccountId, toAccountId, amountCents, reason, nowMs = Date.now() }) {
    // TODO: Validate inputs, wrap debit + credit + 2 ledger inserts in BEGIN IMMEDIATE / COMMIT / ROLLBACK
    throw new Error("Not implemented: recordTransfer");
  }

  return { db, applySchema, explainQuery, listAccountEntries, recordTransfer };
}
