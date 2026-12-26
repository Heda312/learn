# Case 2 (Messy Reality): Concurrent Wallet Transfers, Double-Spend Guards & Lock Timeouts

Build a concurrent-safe Wallet Transfer API on `node:http` + `node:sqlite` that prevents double-spend races, keeps external HTTP audit calls outside database locks, and survives transient `SQLITE_BUSY` contention cleanly.

## Requirements (`server.mjs`)
Export `createWalletServer({ dbPath, busyTimeoutMs = 250, auditUrl = null, auditTimeoutMs = 400 })` returning `{ server, db }`:

1. **SQLite Hardening & Schema:**
   - Open `new DatabaseSync(dbPath)` and execute:
     - `PRAGMA foreign_keys = ON;`
     - `PRAGMA busy_timeout = <busyTimeoutMs>;`
     - `PRAGMA journal_mode = WAL;` (when `dbPath !== ":memory:"`)
   - Create tables:
     - `wallets (id TEXT PRIMARY KEY, balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0))`
     - `transfers (id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE NOT NULL, from_wallet_id TEXT NOT NULL REFERENCES wallets(id), to_wallet_id TEXT NOT NULL REFERENCES wallets(id), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), payload_hash TEXT NOT NULL, created_at INTEGER NOT NULL)`

2. **Endpoints:**
   - **`POST /wallets`**: Validates JSON (`400` bad JSON, `422` non-empty string `id` and non-negative safe integer `initialBalanceCents`). Inserts wallet and returns `201 Created` `{ id, balanceCents }`, or `409 Conflict` if `id` already exists.
   - **`GET /wallets/:id`**: Returns `200 OK` `{ id, balanceCents }`, or `404 Not Found`.
   - **`POST /transfers`**:
     - Requires non-empty `Idempotency-Key` header (`400 Bad Request` if missing/blank).
     - Validates JSON (`400` malformed JSON) and payload (`422` if `fromWalletId` or `toWalletId` is blank, `fromWalletId === toWalletId`, or `amountCents` is not a positive safe integer).
     - Compute a deterministic `payloadHash` (e.g. SHA-256 of canonical `{ fromWalletId, toWalletId, amountCents }`).
     - Inside **`BEGIN IMMEDIATE` ... `COMMIT`** (with `ROLLBACK` on any error):
       1. Look up `transfers` by `idempotency_key`:
          - If found with matching `payload_hash`, commit/rollback cleanly and replay `201 Created` with the stored transfer (`replayed: true`) without touching balances.
          - If found with different `payload_hash`, roll back and return `409 Conflict`.
       2. Verify both `fromWalletId` and `toWalletId` exist in `wallets` (`404 Not Found` if missing).
       3. Execute atomic conditional debit: `UPDATE wallets SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?`. If `changes !== 1`, roll back and return `409 Conflict` `{ error: "Insufficient funds" }`.
       4. Credit recipient `balance_cents = balance_cents + ?` and insert the `transfers` record.
       5. `COMMIT` immediately!
     - **After `COMMIT` (NEVER inside the transaction):** If `auditUrl` is non-null and this is not a replay, send a best-effort `POST` to `auditUrl` with `signal: AbortSignal.timeout(auditTimeoutMs)`. Set `auditDelivered: true` if `res.ok`, else `false` (never roll back or fail the `201` response if the audit hook times out or fails).
     - **Lock Contention Handling:** If SQLite throws a lock/busy error (`err?.errcode === 5 || err?.errcode === 6 || /database is locked|SQLITE_BUSY/i.test(String(err?.message ?? ""))`), ensure no transaction remains open and return `503 Service Unavailable` `{ error: "Database busy, please retry" }` (never leak `err.stack` or file paths).
