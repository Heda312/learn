# ACID Transactions, Read-Modify-Write Races & SQLite Lock Contention

## 1. The Real-World Problem
During a weekend gift-card promotion, a wallet transfer API suffered three costly production bugs at once:
1. **Double-spend race:** Users who clicked "Send \$8" twice in parallel against a \$10 wallet successfully credited the recipient **\$16**, because both requests ran `SELECT balance_cents` in JavaScript, both saw `1000 >= 800`, and both executed an unconditional debit/credit.
2. **Torn partial writes:** When inserting the recipient credit threw an error after the sender debit succeeded, the sender lost money into thin air because the statements ran in separate auto-commit writes rather than one atomic transaction.
3. **`SQLITE_BUSY: database is locked` crashes:** Under burst traffic, handlers that opened transactions in default `DEFERRED` mode or awaited external webhook calls inside an open write transaction locked out all other writers and crashed requests with unhandled 500s.

## 2. How It Works Under the Hood
Relational databases guarantee **ACID** properties across multi-statement changes only when you group them inside an explicit transaction (`BEGIN ... COMMIT` / `ROLLBACK`):
- **Atomicity (`ALL or NOTHING`):** Wrapping debit, credit, and ledger insertion inside one transaction ensures that if *any* statement throws, calling `ROLLBACK` in `catch` reverts every earlier change. Without `ROLLBACK`, the SQLite connection remains trapped in an open transaction, causing the very next request on that connection to fail with `cannot start a transaction within a transaction`.
- **Stopping Read-Modify-Write Races:** Never rely on a separate JS `if (row.balance_cents >= amount)` check followed by a blind `UPDATE`. Combine **`BEGIN IMMEDIATE`** with an **atomic conditional `UPDATE`**:
  ```sql
  UPDATE wallets
  SET balance_cents = balance_cents - ?
  WHERE id = ? AND balance_cents >= ?;
  ```
  SQLite evaluates the balance predicate and decrements the row under its write lock in one indivisible step. Inspect `result.changes === 1`: if `0`, roll back immediately and return `409 Conflict` (`Insufficient funds`).
- **`BEGIN` (`DEFERRED`) vs `BEGIN IMMEDIATE`:**
  - Plain `BEGIN` starts a `DEFERRED` transaction that acquires no lock until the first `SELECT` (shared read lock) and only tries to upgrade to a write lock at the first `UPDATE`/`INSERT`. If two connections both read first and then try to upgrade to write, SQLite detects a snapshot-upgrade deadlock and **immediately returns `SQLITE_BUSY` without waiting for `busy_timeout`**!
  - `BEGIN IMMEDIATE` acquires the reserved write lock upfront before reading any rows, so competing writers cleanly wait up to `PRAGMA busy_timeout` instead of failing instantly.
- **Essential SQLite Connection Pragmas:** Set all three once immediately after opening a `DatabaseSync(filePath)`:
  1. `PRAGMA journal_mode = WAL;` — Write-Ahead Logging lets concurrent readers read committed snapshots without blocking a writer (and vice versa).
  2. `PRAGMA busy_timeout = 3000;` — Makes competing writers retry for up to 3,000 ms before raising `SQLITE_BUSY` (`err.errcode === 5`).
  3. `PRAGMA foreign_keys = ON;` — SQLite disables foreign-key enforcement **by default** on every new connection unless you explicitly enable this pragma!

```mermaid
sequenceDiagram
    participant R1 as Request A ($8 transfer)
    participant R2 as Request B ($8 transfer)
    participant DB as SQLite (WAL + BEGIN IMMEDIATE)
    Note over DB: Wallet w1 starts at 1000 cents ($10)
    R1->>DB: BEGIN IMMEDIATE (acquires write lock)
    R2->>DB: BEGIN IMMEDIATE (waits via busy_timeout)
    R1->>DB: UPDATE wallets SET balance_cents = balance_cents - 800 WHERE id='w1' AND balance_cents >= 800
    DB-->>R1: changes = 1 (w1 now 200)
    R1->>DB: Credit w2 +800 & INSERT ledger_entries -> COMMIT
    Note over DB: Write lock released; R2 wakes up
    R2->>DB: UPDATE wallets SET balance_cents = balance_cents - 800 WHERE id='w1' AND balance_cents >= 800
    DB-->>R2: changes = 0 (200 < 800)
    R2->>DB: ROLLBACK -> HTTP 409 Insufficient funds
```

```step-through
{
  "title": "Preventing Double-Spend & SQLITE_BUSY Under Concurrent Transfers",
  "steps": [
    {
      "label": "1. Harden Connection on Startup",
      "state": "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;",
      "note": "WAL decouples readers from writers, foreign_keys blocks orphan child rows, and busy_timeout lets writers queue cleanly."
    },
    {
      "label": "2. Validate Before Locking",
      "state": "Check JSON syntax (400), amountCents > 0 & fromId !== toId (422) in JS before BEGIN IMMEDIATE",
      "note": "Keep write locks as short as possible—never acquire a DB write lock for malformed requests or external HTTP calls."
    },
    {
      "label": "3. Atomic Conditional Debit Inside BEGIN IMMEDIATE",
      "state": "Request A: changes = 1 (balance 1000 -> 200); Request B waits on lock, then sees balance 200 -> changes = 0",
      "note": "Because BEGIN IMMEDIATE serializes writers and WHERE balance_cents >= ? runs atomically, Request B cannot double-spend."
    },
    {
      "label": "4. Commit First, External I/O After",
      "state": "COMMIT releases write lock (<1 ms), THEN await fetch(auditUrl, { signal: AbortSignal.timeout(400) })",
      "note": "Even if the downstream audit webhook hangs for 400 ms, other writers keep flowing with zero SQLITE_BUSY cascade."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Single-writer ceiling:** Even in `WAL` mode, SQLite permits only **one active writer at a time** on a single machine. For single-node web services with short millisecond transactions (tens of thousands of reads/sec and hundreds to low thousands of writes/sec), SQLite is remarkably fast and simple. When you need multi-node horizontal write scaling or row-level concurrent writers across many app servers, migrate to a client-server RDBMS like PostgreSQL (`SELECT ... FOR UPDATE`).
- **Local filesystem requirement:** SQLite `WAL` mode relies on shared-memory (`-shm`) and write-ahead (`-wal`) files on local POSIX/NTFS storage; do **not** run WAL SQLite over NFS/SMB network mounts where file locking is unreliable.
- **`busy_timeout` is a shock absorber, not infinite magic:** If a lock truly outlasts `busy_timeout`, catch `err.errcode === 5` (`database is locked`) and return a sanitized `503 Service Unavailable` so clients can retry with backoff instead of leaking stack traces.

## 4. Production Anti-Patterns
1. **Read-modify-write balance check in JavaScript:**
   ```js
   // Bad: two parallel requests both read balance 1000 and both debit 800
   const row = db.prepare("SELECT balance_cents FROM wallets WHERE id = ?").get(fromId);
   if (row.balance_cents < amountCents) return sendJson(res, 409, { error: "Insufficient funds" });
   db.prepare("UPDATE wallets SET balance_cents = ? WHERE id = ?").run(row.balance_cents - amountCents, fromId);

   // Good: BEGIN IMMEDIATE + atomic conditional UPDATE inside one transaction
   db.exec("BEGIN IMMEDIATE");
   try {
     const debit = db.prepare(
       "UPDATE wallets SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?"
     ).run(amountCents, fromId, amountCents);
     if (debit.changes !== 1) throw Object.assign(new Error("Insufficient funds"), { code: "INSUFFICIENT_FUNDS" });
     db.prepare("UPDATE wallets SET balance_cents = balance_cents + ? WHERE id = ?").run(amountCents, toId);
     db.exec("COMMIT");
   } catch (err) {
     db.exec("ROLLBACK");
     throw err;
   }
   ```
2. **Awaiting external HTTP requests inside an open SQLite transaction:**
   ```js
   // Bad: holds exclusive write lock across slow network I/O -> SQLITE_BUSY outage
   db.exec("BEGIN IMMEDIATE");
   debitAndCredit();
   await fetch(auditWebhookUrl, { method: "POST", body });
   db.exec("COMMIT");

   // Good: commit in <1 ms, then call external services outside the lock
   db.exec("BEGIN IMMEDIATE");
   try {
     debitAndCredit();
     db.exec("COMMIT");
   } catch (err) {
     db.exec("ROLLBACK");
     throw err;
   }
   await fetch(auditWebhookUrl, { method: "POST", body, signal: AbortSignal.timeout(400) });
   ```
3. **Forgetting `ROLLBACK` in `catch` or `PRAGMA foreign_keys = ON`:**
   ```js
   // Bad: leaves transaction open after error; foreign keys silently unenforced
   db.exec("BEGIN IMMEDIATE");
   try {
     runWrites();
     db.exec("COMMIT");
   } catch (err) {
     return sendJson(res, 500, { error: err.stack });
   }

   // Good: enable PRAGMA foreign_keys = ON at startup, always ROLLBACK if in tx, sanitize errors
   db.exec("PRAGMA foreign_keys = ON");
   // Inside catch: check tx state and execute ROLLBACK before returning sanitized JSON
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why reading a wallet balance in JavaScript and running a separate UPDATE statement allows two concurrent requests to double-spend, and how an atomic transaction or conditional UPDATE prevents it.
