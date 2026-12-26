# Case 3 (Production Fire): N+1 Endpoint Stall, Torn Checkout Writes & SQLITE_BUSY Outage

A flash-sale checkout service (`server.mjs`) is failing in production. Read `incident.log`, reproduce the root causes, and fix **all four defects** in `server.mjs` while preserving the exported `createCheckoutServer({ dbPath, busyTimeoutMs = 200 })` contract.

## Symptoms Observed (`incident.log`)
1. `GET /catalog/orders?region=apac&limit=25` stalls at **1.9s p99**: `EXPLAIN QUERY PLAN` shows `SCAN orders` + `USE TEMP B-TREE FOR ORDER BY`, and the route fires **1 + N SQL queries** while interpolating `region` and `order.id` directly into SQL strings.
2. `POST /checkout` with multi-item carts leaves **orphan `orders` rows** and **permanently decremented stock** for item #1 when item #2 runs out of stock (`409`).
3. Orders referencing non-existent product SKUs slip into `order_items` because `PRAGMA foreign_keys = ON` was never enabled.
4. Under concurrent write spikes, lock errors crash with unhandled `500` responses leaking raw stack traces and leave the connection stuck inside a broken state instead of returning sanitized `503 Service Unavailable`.

## Acceptance Criteria
- Enable `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = <busyTimeoutMs>`, and `PRAGMA journal_mode = WAL` (when `dbPath !== ":memory:"`).
- Replace the broken index with composite `idx_orders_region_created ON orders(region, created_at DESC)` and `idx_order_items_order_id ON order_items(order_id)`.
- Refactor `GET /catalog/orders?region=<r>&limit=<1..50>` to use parameterized queries (`?`) and hydrate items in **at most 2 `SELECT` queries total** (short-circuiting cleanly on empty results; return `422` if `region` is blank or `limit` is outside `1..50`).
- Wrap `POST /checkout` in `BEGIN IMMEDIATE` ... `COMMIT` with `ROLLBACK` in `catch`:
  - Reject bad JSON with `400` and invalid payload (`region`, `customerId`, non-empty `items` with non-empty `sku` and positive safe integer `qty`) with `422`.
  - Verify every `sku` exists in `products` (`404` `{ error: "Product not found" }` if missing).
  - Atomically decrement stock (`UPDATE products SET stock = stock - ? WHERE sku = ? AND stock >= ?`); if `changes !== 1`, roll back everything and return `409` `{ error: "Out of stock" }`.
  - Insert `orders` + `order_items` atomically and return `201 Created` with `Location: /orders/<id>`.
  - Map SQLite busy/lock errors (`errcode === 5 || errcode === 6`) to sanitized `503 Service Unavailable` and unexpected errors to sanitized `500` (zero stack trace leaks, zero stuck transactions).
