# Mini Capstone: Indexed & Transactional Wallet Ledger REST Service

Combine composite B-Tree indexing, `EXPLAIN QUERY PLAN` hygiene, N+1-free batched reads, `BEGIN IMMEDIATE` atomic transfers, tenant-scoped idempotency, transport guards, and `SQLITE_BUSY` resilience into a single production-grade Node.js service (`server.mjs`).

## Acceptance Criteria (`server.mjs`)
Export `createLedgerService({ dbPath, busyTimeoutMs = 300, maxBodyBytes = 16384 })` returning `{ server, db }`:

1. **SQLite Hardening & Schema:**
   - Enable `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = <busyTimeoutMs>`, and `PRAGMA journal_mode = WAL` (when `dbPath !== ":memory:"`).
   - Tables:
     - `accounts (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0), created_at INTEGER NOT NULL)`
     - `transfers (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, from_account_id TEXT NOT NULL REFERENCES accounts(id), to_account_id TEXT NOT NULL REFERENCES accounts(id), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), memo TEXT NOT NULL, payload_hash TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (tenant_id, idempotency_key))`
     - `ledger_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id), transfer_id TEXT NOT NULL REFERENCES transfers(id), delta_cents INTEGER NOT NULL, created_at INTEGER NOT NULL)`
   - Required composite/foreign-key indexes:
     - `idx_transfers_tenant_created ON transfers(tenant_id, created_at DESC)`
     - `idx_ledger_tenant_account_created ON ledger_entries(tenant_id, account_id, created_at DESC)`
     - `idx_ledger_transfer_id ON ledger_entries(transfer_id)`

2. **Endpoints & Transport Guards:**
   - **`GET /health`**: Returns `200 OK` `{ "status": "ok" }`.
   - **`POST /accounts`**:
     - Requires `Content-Type: application/json` (`415`), enforces `maxBodyBytes` (`413`), parses JSON (`400`), validates non-empty `id`, `tenantId`, and non-negative safe integer `initialBalanceCents` (`422`).
     - Inserts account (`409 Conflict` if `id` already exists) and responds `201 Created`, `Location: /accounts/<id>`, `{ id, tenantId, balanceCents, createdAt }`.
   - **`POST /transfers`**:
     - Enforces `415`, `413`, `400` (malformed JSON or missing/blank `Idempotency-Key` header), and `422` (non-empty `tenantId`, `fromAccountId`, `toAccountId`, `memo`, distinct accounts, positive safe integer `amountCents`).
     - Inside **`BEGIN IMMEDIATE` ... `COMMIT`** (`ROLLBACK` in `catch`):
       - Checks tenant-scoped `(tenant_id, idempotency_key)`: identical payload hash replays `201 Created` (`Location: /transfers/<id>`) without double-debiting; mismatched payload hash returns `409 Conflict`.
       - Verifies both accounts exist **and belong to `tenantId`** (`404 Not Found` if missing or cross-tenant).
       - Atomically debits sender (`WHERE id = ? AND tenant_id = ? AND balance_cents >= ?`); if `changes !== 1`, rolls back and returns `409 Conflict` (`Insufficient funds`).
       - Credits recipient, inserts `transfers` row + 2 balanced `ledger_entries` rows (`-amountCents` and `+amountCents`), commits, and responds `201 Created` + `Location: /transfers/<id>`.
     - Maps SQLite lock/busy errors (`errcode === 5 || errcode === 6`) to sanitized `503 Service Unavailable`.
   - **`GET /tenants/:tenantId/transfers?limit=<1..50>`**:
     - Default `limit = 20` (`422` if outside `1..50`).
     - Uses `idx_transfers_tenant_created` + at most 1 batched `WHERE transfer_id IN (?, ...)` query (**<= 2 `SELECT` queries total**) and returns `200 OK` `{ transfers: [{ id, fromAccountId, toAccountId, amountCents, memo, createdAt, entries: [{ accountId, deltaCents }] }] }`.
   - **`GET /accounts/:id/statement?tenantId=<t>&sinceMs=<ms>&limit=<1..50>`**:
     - Requires non-empty `tenantId` and valid `limit` (`1..50`, default `20`; `sinceMs` default `0`; `422` otherwise).
     - Returns `404` if account does not exist or belongs to another tenant; otherwise returns `200 OK` `{ account: { id, tenantId, balanceCents }, entries: [{ id, transferId, deltaCents, createdAt }] }` backed by `idx_ledger_tenant_account_created`.
   - **Unsupported HTTP methods** on any matched route return `405 Method Not Allowed` with an accurate `Allow` header.
