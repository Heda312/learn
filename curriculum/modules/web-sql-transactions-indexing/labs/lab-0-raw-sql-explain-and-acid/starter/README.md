# Lab 0 (Under the Hood): Raw SQL Query Planner, Composite Indexes & Manual ACID Ledger

Build a transactional double-entry ledger directly on Node's built-in `node:sqlite` (`DatabaseSync`) — **no ORM, no query builder, and no HTTP layer**.

## Requirements (`ledger.mjs`)
Export `createLedgerDb(dbPath = ":memory:")` returning `{ db, applySchema, explainQuery, listAccountEntries, recordTransfer }`:

1. **Connection Setup (`createLedgerDb`):**
   - Open `new DatabaseSync(dbPath)`.
   - Enable `PRAGMA foreign_keys = ON` and `PRAGMA busy_timeout = 3000`.
   - When `dbPath !== ":memory:"`, also enable `PRAGMA journal_mode = WAL`.

2. **`applySchema()`:**
   - Create table `accounts`:
     - `id TEXT PRIMARY KEY`
     - `owner TEXT NOT NULL`
     - `balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0)`
   - Create table `ledger_entries`:
     - `id INTEGER PRIMARY KEY AUTOINCREMENT`
     - `account_id TEXT NOT NULL REFERENCES accounts(id)`
     - `delta_cents INTEGER NOT NULL`
     - `reason TEXT NOT NULL`
     - `created_at INTEGER NOT NULL`
   - Create a composite index `idx_ledger_account_created` on `ledger_entries(account_id, created_at DESC)` so filtered, time-sorted account queries avoid full table scans and temporary B-Tree sorts.

3. **`explainQuery(sql, params = [])`:**
   - Run `EXPLAIN QUERY PLAN ${sql}` with bound `params`.
   - Return `{ details, usesIndex, isFullScan }`:
     - `details`: array of `row.detail` strings.
     - `usesIndex`: `true` if any detail contains `USING INDEX` or `USING COVERING INDEX`.
     - `isFullScan`: `true` if any detail matches `/\bSCAN\b/` without `USING COVERING INDEX`.

4. **`listAccountEntries(accountId, { sinceMs = 0, limit = 20 } = {})`:**
   - Query `ledger_entries` with **parameterized `?` placeholders** (`WHERE account_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT ?`).
   - Return plain JS objects (`{ id, account_id, delta_cents, reason, created_at }`).

5. **`recordTransfer({ fromAccountId, toAccountId, amountCents, reason, nowMs = Date.now() })`:**
   - Validate `amountCents` is a positive safe integer (`> 0`), `fromAccountId` and `toAccountId` are non-empty distinct strings, and `reason` is a non-empty string. On failure throw an `Error` with `err.code = "INVALID_TRANSFER"`.
   - Execute atomically inside `BEGIN IMMEDIATE` ... `COMMIT` with `ROLLBACK` in `catch`:
     - Confirm both `fromAccountId` and `toAccountId` exist in `accounts` (if either is missing, roll back and throw `err.code = "ACCOUNT_NOT_FOUND"`).
     - Atomically debit sender: `UPDATE accounts SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?`. If `changes !== 1`, roll back and throw `err.code = "INSUFFICIENT_FUNDS"`.
     - Credit recipient `balance_cents = balance_cents + ?`.
     - Insert two `ledger_entries` rows (`-amountCents` for sender, `+amountCents` for recipient) with `reason` and `nowMs`.
     - Commit and return `{ fromBalanceCents, toBalanceCents }`.
