# Mini Capstone: Layanan REST Wallet Ledger Terindeks & Transaksional

Gabungkan composite B-Tree indexing, kebersihan `EXPLAIN QUERY PLAN`, pembacaan batch bebas N+1, transfer atomik dengan `BEGIN IMMEDIATE`, idempotency per-tenant, transport guard, serta ketahanan terhadap `SQLITE_BUSY` ke dalam satu layanan Node.js siap produksi (`server.mjs`).

## Kriteria Penerimaan (`server.mjs`)
Ekspor `createLedgerService({ dbPath, busyTimeoutMs = 300, maxBodyBytes = 16384 })` yang mengembalikan `{ server, db }`:

1. **Hardening SQLite & Skema:**
   - Aktifkan `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = <busyTimeoutMs>`, dan `PRAGMA journal_mode = WAL` (ketika `dbPath !== ":memory:"`).
   - Tabel:
     - `accounts (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0), created_at INTEGER NOT NULL)`
     - `transfers (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, from_account_id TEXT NOT NULL REFERENCES accounts(id), to_account_id TEXT NOT NULL REFERENCES accounts(id), amount_cents INTEGER NOT NULL CHECK (amount_cents > 0), memo TEXT NOT NULL, payload_hash TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE (tenant_id, idempotency_key))`
     - `ledger_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id TEXT NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id), transfer_id TEXT NOT NULL REFERENCES transfers(id), delta_cents INTEGER NOT NULL, created_at INTEGER NOT NULL)`
   - Composite/foreign-key index wajib:
     - `idx_transfers_tenant_created ON transfers(tenant_id, created_at DESC)`
     - `idx_ledger_tenant_account_created ON ledger_entries(tenant_id, account_id, created_at DESC)`
     - `idx_ledger_transfer_id ON ledger_entries(transfer_id)`

2. **Endpoint & Transport Guard:**
   - **`GET /health`**: Mengembalikan `200 OK` `{ "status": "ok" }`.
   - **`POST /accounts`**:
     - Mewajibkan `Content-Type: application/json` (`415`), menegakkan `maxBodyBytes` (`413`), mem-parse JSON (`400`), memvalidasi `id` tidak kosong, `tenantId` tidak kosong, dan `initialBalanceCents` berupa safe integer non-negatif (`422`).
     - Menyisipkan akun (`409 Conflict` jika `id` sudah ada) dan merespons `201 Created`, `Location: /accounts/<id>`, `{ id, tenantId, balanceCents, createdAt }`.
   - **`POST /transfers`**:
     - Menegakkan `415`, `413`, `400` (JSON tidak valid atau header `Idempotency-Key` hilang/kosong), dan `422` (`tenantId`, `fromAccountId`, `toAccountId`, `memo` tidak kosong, akun pengirim & penerima berbeda, `amountCents` berupa safe integer positif).
     - Di dalam **`BEGIN IMMEDIATE` ... `COMMIT`** (`ROLLBACK` di `catch`):
       - Memeriksa `(tenant_id, idempotency_key)` lingkup tenant: payload hash identik memutar ulang respons `201 Created` (`Location: /transfers/<id>`) tanpa mendebit dua kali; payload hash berbeda mengembalikan `409 Conflict`.
       - Memverifikasi kedua akun ada **dan dimiliki oleh `tenantId`** (`404 Not Found` jika tidak ada atau lintas tenant).
       - Mendebit pengirim secara atomik (`WHERE id = ? AND tenant_id = ? AND balance_cents >= ?`); jika `changes !== 1`, lakukan rollback dan kembalikan `409 Conflict` (`Insufficient funds`).
       - Mengkredit penerima, menyisipkan baris `transfers` + 2 baris `ledger_entries` yang seimbang (`-amountCents` dan `+amountCents`), commit, lalu merespons `201 Created` + `Location: /transfers/<id>`.
     - Memetakan error lock/busy SQLite (`errcode === 5 || errcode === 6`) ke `503 Service Unavailable` yang telah disanitasi.
   - **`GET /tenants/:tenantId/transfers?limit=<1..50>`**:
     - Default `limit = 20` (`422` jika di luar `1..50`).
     - Menggunakan `idx_transfers_tenant_created` + maksimal 1 query batch `WHERE transfer_id IN (?, ...)` (**total <= 2 query `SELECT`**) dan mengembalikan `200 OK` `{ transfers: [{ id, fromAccountId, toAccountId, amountCents, memo, createdAt, entries: [{ accountId, deltaCents }] }] }`.
   - **`GET /accounts/:id/statement?tenantId=<t>&sinceMs=<ms>&limit=<1..50>`**:
     - Mewajibkan `tenantId` tidak kosong dan `limit` valid (`1..50`, default `20`; `sinceMs` default `0`; `422` jika tidak valid).
     - Mengembalikan `404` jika akun tidak ada atau milik tenant lain; jika valid mengembalikan `200 OK` `{ account: { id, tenantId, balanceCents }, entries: [{ id, transferId, deltaCents, createdAt }] }` yang didukung oleh `idx_ledger_tenant_account_created`.
   - **Metode HTTP yang tidak didukung** pada route mana pun yang cocok mengembalikan `405 Method Not Allowed` dengan header `Allow` yang akurat.
