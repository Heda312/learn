#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
SERVER_FILE="${SUBMISSION_DIR}/server.mjs"

if [[ ! -f "${SERVER_FILE}" ]]; then
  echo "FAIL: server.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --no-warnings --input-type=module - "${SERVER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const mod = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof mod.initOrdersDb, "function", "Expected named export initOrdersDb");
assert.equal(typeof mod.createOrdersServer, "function", "Expected named export createOrdersServer");

const db = new DatabaseSync(":memory:");
mod.initOrdersDb(db);

const server = mod.createOrdersServer({ db });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

try {
  // 1. Verify PRAGMA foreign_keys = ON
  const fk = db.prepare("PRAGMA foreign_keys").get();
  assert.equal(Number(fk.foreign_keys), 1, "PRAGMA foreign_keys must be enabled");

  // 2. Seed 25 orders for cust-1 (3 items each) and 5 orders for cust-2 via POST /orders
  let lastOrderId = null;
  for (let i = 1; i <= 25; i += 1) {
    const res = await fetch(`${base}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: "cust-1",
        items: [
          { sku: `SKU-A-${i}`, qty: 1, unitPriceCents: 500 },
          { sku: `SKU-B-${i}`, qty: 2, unitPriceCents: 250 },
          { sku: `SKU-C-${i}`, qty: 1, unitPriceCents: 100 * i },
        ],
      }),
    });
    assert.equal(res.status, 201, `Expected 201 Created for order #${i}`);
    const body = await res.json();
    assert.equal(res.headers.get("location"), `/orders/${body.id}`, "Expected Location header");
    assert.equal(body.totalCents, 1000 + 100 * i, "Server must compute totalCents accurately");
    assert.equal(body.items.length, 3);
    lastOrderId = body.id;
  }

  for (let i = 1; i <= 5; i += 1) {
    const res = await fetch(`${base}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: "cust-2",
        items: [{ sku: `OTHER-${i}`, qty: 1, unitPriceCents: 900 }],
      }),
    });
    assert.equal(res.status, 201);
  }

  // 3. Verify GET /orders/:id and 404
  const oneRes = await fetch(`${base}/orders/${lastOrderId}`);
  assert.equal(oneRes.status, 200);
  const oneBody = await oneRes.json();
  assert.equal(oneBody.id, lastOrderId);
  assert.equal(oneBody.items.length, 3);

  const missingRes = await fetch(`${base}/orders/ord-does-not-exist`);
  assert.equal(missingRes.status, 404);

  // 4. Verify EXPLAIN QUERY PLAN uses indexes for both parent and batched child queries
  const ordersPlan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT id, customer_id, status, total_cents, created_at FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .all("cust-1", 25)
    .map((r) => String(r.detail));
  assert.ok(
    ordersPlan.some((d) => /USING (?:COVERING )?INDEX/i.test(d)),
    `Orders query must use composite index, got: ${JSON.stringify(ordersPlan)}`,
  );
  assert.ok(
    !ordersPlan.some((d) => /USE TEMP B-TREE/i.test(d)),
    `Orders query must not use temp B-Tree sort, got: ${JSON.stringify(ordersPlan)}`,
  );

  const itemsPlan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT id, order_id, sku, qty, unit_price_cents FROM order_items WHERE order_id IN (?, ?, ?)",
    )
    .all("o1", "o2", "o3")
    .map((r) => String(r.detail));
  assert.ok(
    itemsPlan.some((d) => /USING (?:COVERING )?INDEX/i.test(d)),
    `Batched order_items query must use idx_order_items_order_id, got: ${JSON.stringify(itemsPlan)}`,
  );

  // 5. Anti-N+1 verification: spy on db.prepare while serving 25 orders with 75 items
  let selectCount = 0;
  const origPrepare = db.prepare.bind(db);
  db.prepare = (sql, ...rest) => {
    if (/^\s*SELECT\b/i.test(String(sql))) {
      selectCount += 1;
    }
    return origPrepare(sql, ...rest);
  };

  try {
    const listRes = await fetch(`${base}/orders?customerId=cust-1&limit=25`);
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.orders.length, 25, "Expected 25 orders for cust-1");
    assert.ok(
      listBody.orders.every((o) => o.customerId === "cust-1" && Array.isArray(o.items) && o.items.length === 3),
      "Every hydrated order must belong to cust-1 and contain its 3 items",
    );
    for (let i = 1; i < listBody.orders.length; i += 1) {
      assert.ok(
        listBody.orders[i - 1].createdAt >= listBody.orders[i].createdAt,
        "Orders must be sorted by createdAt DESC",
      );
    }
    assert.ok(
      selectCount <= 2,
      `N+1 detected! Expected <= 2 SELECT statements for 25 orders, observed ${selectCount}`,
    );
  } finally {
    db.prepare = origPrepare;
  }

  // Empty customer list must short-circuit cleanly without SQL syntax error on empty IN ()
  const emptyRes = await fetch(`${base}/orders?customerId=cust-empty&limit=10`);
  assert.equal(emptyRes.status, 200);
  const emptyBody = await emptyRes.json();
  assert.deepEqual(emptyBody.orders, []);

  // 6. Negative test: SQL injection in customerId returns empty orders list
  const sqliRes = await fetch(`${base}/orders?customerId=${encodeURIComponent("cust-1' OR '1'='1")}&limit=25`);
  assert.equal(sqliRes.status, 200);
  const sqliBody = await sqliRes.json();
  assert.deepEqual(sqliBody.orders, [], "SQL injection in customerId must not leak rows");

  // 7. Negative test: Invalid item #3 in POST /orders returns 422 and writes zero orphan rows
  const countBefore = Number(db.prepare("SELECT COUNT(*) AS c FROM orders").get().c);
  const itemsBefore = Number(db.prepare("SELECT COUNT(*) AS c FROM order_items").get().c);
  const badItemsRes = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customerId: "cust-1",
      items: [
        { sku: "OK-1", qty: 1, unitPriceCents: 100 },
        { sku: "OK-2", qty: 2, unitPriceCents: 200 },
        { sku: "BAD-3", qty: -2, unitPriceCents: 300 },
      ],
    }),
  });
  assert.equal(badItemsRes.status, 422, "Expected 422 when an order item has negative qty");
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS c FROM orders").get().c), countBefore, "Zero orphan order rows allowed");
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS c FROM order_items").get().c), itemsBefore, "Zero orphan order_item rows allowed");

  // 8. Negative test: Malformed JSON -> 400, missing customerId / out-of-range limit -> 422, DELETE /orders -> 405 + Allow
  const badJsonRes = await fetch(`${base}/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"customerId": "cut',
  });
  assert.equal(badJsonRes.status, 400);

  const missingCustRes = await fetch(`${base}/orders?limit=10`);
  assert.equal(missingCustRes.status, 422);

  const hugeLimitRes = await fetch(`${base}/orders?customerId=cust-1&limit=500`);
  assert.equal(hugeLimitRes.status, 422);

  const methodRes = await fetch(`${base}/orders`, { method: "DELETE" });
  assert.equal(methodRes.status, 405);
  const allow = (methodRes.headers.get("allow") ?? "").toUpperCase();
  assert.ok(allow.includes("GET") && allow.includes("POST"), `Expected Allow header with GET, POST; got "${allow}"`);

  console.log("PASS: lab-1-clean-batched-orders-api passed all indexing, anti-N+1, and negative checks.");
} finally {
  server.close();
  db.close();
}
EOF
