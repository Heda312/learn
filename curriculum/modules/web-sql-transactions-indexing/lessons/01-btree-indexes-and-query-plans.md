# B-Tree Indexes, EXPLAIN QUERY PLAN & Eliminating N+1 Bottlenecks

## 1. The Real-World Problem
A merchant order-history page loaded in **4 ms** on a developer laptop with 200 seeded rows. Two weeks after launch—once the `orders` table grew past 250,000 rows—`GET /orders?tenantId=acme&limit=50` spiked to **4.8 seconds** at p99 and pinned the API server's CPU to 100%.

Profiling revealed two compounding database bugs that small dev datasets hide:
1. Every request ran a **full table scan** across all 250,000 `orders` rows and sorted them in a temporary buffer because the table lacked a matching composite index.
2. After loading 50 orders, the route looped in JavaScript and fired **50 extra `SELECT` queries** against `order_items` (the classic **N+1 query pattern**), multiplying query round-trips by page size.

## 2. How It Works Under the Hood
SQLite stores table rows inside a **table B-Tree** ordered by an internal integer `rowid` (or `INTEGER PRIMARY KEY`). When a query filters by a non-primary column like `tenant_id`, SQLite has no shortcut—it must read every single page from start to finish (`SCAN orders`).

A **secondary B-Tree index** creates a compact sorted lookup structure mapping indexed column values to each matching row's `rowid`:
- **Composite Index & Leftmost-Prefix Rule:** An index defined as `CREATE INDEX idx_orders_tenant_created ON orders(tenant_id, created_at DESC)` sorts keys first by `tenant_id`, and *within the same `tenant_id`*, by `created_at DESC`—just like a phone book sorted by `(last_name, first_name)`.
  - `WHERE tenant_id = ?` -> uses the leftmost column (`SEARCH`).
  - `WHERE tenant_id = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 20` -> jumps directly to the matching range already in sorted order (`SEARCH ... USING INDEX`, **no** `USE TEMP B-TREE FOR ORDER BY`).
  - `WHERE created_at >= ?` (skipping `tenant_id`) -> cannot jump to a contiguous slice because timestamps are scattered across every tenant, forcing `SCAN orders`.
- **Reading `EXPLAIN QUERY PLAN`:** Prefix any `SELECT` with `EXPLAIN QUERY PLAN` to inspect the exact access path before shipping:
  - `SCAN orders`: full table scan ($O(N)$ pages).
  - `SEARCH orders USING INDEX idx_orders_tenant_created (tenant_id=? AND created_at>?)`: B-Tree seek ($O(\log N + K)$).
  - `USE TEMP B-TREE FOR ORDER BY`: SQLite had to allocate and sort rows manually because the index order did not satisfy `ORDER BY`.
- **Parameterized Prepared Statements (`?`):** Passing user values through `?` placeholders compiles the SQL syntax tree *before* binding values. Even if an attacker sends `acme' OR '1'='1`, SQLite compares that exact literal string against `tenant_id` instead of altering SQL logic.
- **Replacing N+1 with Batched `IN (...)`:** Fetch the 50 parent `orders` in **query #1**, collect their `id`s, run **query #2** (`SELECT ... FROM order_items WHERE order_id IN (?, ?, ...)` backed by an index on `order_items(order_id)`), and group child items in memory with a JavaScript `Map`.

```mermaid
flowchart TD
    Q["GET /orders?tenantId=acme&limit=50"] --> Q1["Query 1: SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50"]
    Q1 --> IDX1["B-Tree Seek: idx_orders_tenant_created (tenant_id, created_at DESC)"]
    IDX1 --> IDS["Collect 50 order_ids in JS (short-circuit if empty)"]
    IDS --> Q2["Query 2: SELECT * FROM order_items WHERE order_id IN (?, ..., ?)"]
    Q2 --> IDX2["B-Tree Seek: idx_order_items_order_id (order_id)"]
    IDX2 --> MAP["Group items by order_id in JS Map (2 queries total, zero N+1)"]
```

```step-through
{
  "title": "Query Planner Evolution: Full Scan + N+1 vs Composite Index + Batched Read",
  "steps": [
    {
      "label": "1. Missing Index (SCAN + Temp Sort)",
      "state": "EXPLAIN QUERY PLAN -> SCAN orders; USE TEMP B-TREE FOR ORDER BY",
      "note": "SQLite reads all 250,000 rows from disk/cache and sorts every matching row in memory before applying LIMIT 50."
    },
    {
      "label": "2. Wrong Column Order (created_at, tenant_id)",
      "state": "WHERE tenant_id = 'acme' AND created_at >= 1700000000 -> scans huge timestamp range across all tenants",
      "note": "Putting the range column before the equality column breaks direct tenant jumping; always place equality filters before range/sort columns."
    },
    {
      "label": "3. Composite Index (tenant_id, created_at DESC)",
      "state": "EXPLAIN QUERY PLAN -> SEARCH orders USING INDEX idx_orders_tenant_created (tenant_id=? AND created_at>?)",
      "note": "SQLite performs one O(log N) B-Tree seek into acme's pre-sorted slice and stops immediately after 50 rows—zero temp B-Tree sort."
    },
    {
      "label": "4. Batched Child Hydration (2 Queries Total)",
      "state": "Query 1 returns 50 orders; Query 2 runs WHERE order_id IN (?, ... x50) using idx_order_items_order_id",
      "note": "Instead of 1 + 50 = 51 SQL round-trips, the endpoint runs 2 indexed queries regardless of page size."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Write amplification & disk footprint:** Every secondary index must be updated on every `INSERT`, `UPDATE` of an indexed column, and `DELETE`. Adding 10 speculative indexes to a write-heavy log table slows writes and bloats page cache. Index only columns backed by real query patterns verified with `EXPLAIN QUERY PLAN`.
- **Low-cardinality standalone indexes:** Indexing a boolean column like `is_deleted` by itself rarely helps when 95% of rows share the same value; scanning the table directly is often faster than bouncing between index pages and table pages.
- **Unbounded `IN (...)` lists:** SQLite enforces a maximum bind-parameter limit (`SQLITE_MAX_VARIABLE_NUMBER`, commonly 999 or 32766). Always pair batched `IN (...)` queries with strict pagination (`LIMIT` capped at e.g. 50–100) or chunk large ID arrays.

## 4. Production Anti-Patterns
1. **Interpolating user input into SQL strings (SQL injection + zero plan reuse):**
   ```js
   // Bad: attacker sending "' OR '1'='1" leaks every tenant's orders
   const rows = db.prepare(`SELECT * FROM orders WHERE tenant_id = '${tenantId}'`).all();

   // Good: bind parameters strictly separate SQL structure from untrusted data
   const rows = db.prepare("SELECT * FROM orders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?").all(tenantId, limit);
   ```
2. **N+1 child queries inside a JavaScript loop:**
   ```js
   // Bad: 1 query for 50 orders + 50 separate queries for items = 51 round-trips
   for (const order of orders) {
     order.items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(order.id);
   }

   // Good: 1 batched IN (...) query + O(N) in-memory grouping
   const placeholders = orders.map(() => "?").join(", ");
   const allItems = db.prepare(`SELECT * FROM order_items WHERE order_id IN (${placeholders})`).all(...orders.map((o) => o.id));
   const byOrder = new Map();
   for (const item of allItems) {
     if (!byOrder.has(item.order_id)) byOrder.set(item.order_id, []);
     byOrder.get(item.order_id).push(item);
   }
   ```
3. **Wrapping an indexed column in a function or skipping the leading composite column:**
   ```sql
   -- Bad: LOWER(email) disables idx_users_email and forces SCAN users
   SELECT id, email FROM users WHERE LOWER(email) = ?;

   -- Good: normalize emails to lowercase on write and query the raw indexed column
   SELECT id, email FROM users WHERE email = ?;
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why an index on (tenant_id, created_at) speeds up queries filtering by tenant_id alone or both columns together, yet falls back to a full table scan when filtering only by created_at.
