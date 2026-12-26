# Case 1 (Clean Build): Parameterized Orders & Batched Line-Items REST API

Build an indexed, N+1-free Orders REST service using Node's built-in `node:http` and `node:sqlite`.

## Requirements (`server.mjs`)
Export `initOrdersDb(db)` and `createOrdersServer({ db })` (returning an `http.Server`):

1. **`initOrdersDb(db)`:**
   - Enable `PRAGMA foreign_keys = ON`.
   - Create `orders (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, status TEXT NOT NULL, total_cents INTEGER NOT NULL, created_at INTEGER NOT NULL)`.
   - Create `order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, sku TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0))`.
   - Create indexes `idx_orders_customer_created ON orders(customer_id, created_at DESC)` and `idx_order_items_order_id ON order_items(order_id)`.

2. **`POST /orders`:**
   - Reject malformed JSON with `400 Bad Request`.
   - Validate `customerId` (non-empty string) and `items` (non-empty array where every element has non-empty string `sku`, positive safe integer `qty`, and non-negative safe integer `unitPriceCents`); return `422 Unprocessable Entity` on validation failure without inserting any rows.
   - Compute `totalCents = sum(qty * unitPriceCents)` server-side and insert into `orders` + `order_items` atomically inside `BEGIN IMMEDIATE` ... `COMMIT` (with `ROLLBACK` on error).
   - Return `201 Created`, header `Location: /orders/<id>`, and JSON `{ id, customerId, status: "confirmed", totalCents, createdAt, items }`.

3. **`GET /orders?customerId=<id>&limit=<1..50>`:**
   - Require non-empty `customerId` and integer `limit` between `1` and `50` (default `20`), otherwise return `422`.
   - Return `200 OK` `{ orders: [...] }` sorted by `created_at DESC`, with each order's `items` hydrated in **at most 2 `SELECT` queries total** (1 query on `orders`, 1 batched `WHERE order_id IN (?, ...)` query on `order_items` — zero N+1 loops!). Short-circuit with `{ orders: [] }` if no orders match.

4. **`GET /orders/:id` & Method Handling:**
   - Return `200 OK` with `{ id, customerId, status, totalCents, createdAt, items }` or `404 Not Found`.
   - Return `405 Method Not Allowed` with an accurate `Allow` header for unsupported HTTP methods on `/orders` or `/orders/:id`.
