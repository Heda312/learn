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
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const { createCheckoutServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
assert.equal(typeof createCheckoutServer, "function", "Expected named export createCheckoutServer");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lf-sql-lab3-"));
const dbPath = path.join(tmpDir, "checkout.db");

const { server, db } = createCheckoutServer({ dbPath, busyTimeoutMs: 80 });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let blockerDb = null;

try {
  // 1. Verify connection pragmas
  const fk = db.prepare("PRAGMA foreign_keys").get();
  assert.equal(Number(fk.foreign_keys), 1, "PRAGMA foreign_keys must be ON");
  const jm = db.prepare("PRAGMA journal_mode").get();
  assert.equal(String(jm.journal_mode).toLowerCase(), "wal", "PRAGMA journal_mode must be WAL");

  // Seed products + 300 orders (900 items) across regions
  const insProd = db.prepare("INSERT INTO products (sku, name, price_cents, stock) VALUES (?, ?, ?, ?)");
  insProd.run("SKU-BASE", "Base Widget", 1000, 5);
  insProd.run("SKU-LIMITED", "Limited Widget", 2500, 1);
  insProd.run("SKU-BULK", "Bulk Widget", 500, 1000);

  db.exec("BEGIN IMMEDIATE");
  const insOrd = db.prepare("INSERT INTO orders (id, region, customer_id, total_cents, created_at) VALUES (?, ?, ?, ?, ?)");
  const insItem = db.prepare("INSERT INTO order_items (order_id, sku, qty, price_cents) VALUES (?, ?, ?, ?)");
  const regions = ["apac", "emea", "amer"];
  for (let i = 1; i <= 300; i += 1) {
    const id = `seed-ord-${i}`;
    const region = regions[i % 3];
    insOrd.run(id, region, `cust-${i}`, 1500, 1700000000000 + i * 1000);
    insItem.run(id, "SKU-BULK", 1, 500);
    insItem.run(id, "SKU-BULK", 1, 500);
    insItem.run(id, "SKU-BULK", 1, 500);
  }
  db.exec("COMMIT");

  // 2. Verify composite index eliminates SCAN orders and temp B-Tree sort
  const plan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT id, region, customer_id, total_cents, created_at FROM orders WHERE region = ? ORDER BY created_at DESC LIMIT ?",
    )
    .all("apac", 25)
    .map((r) => String(r.detail));
  assert.ok(
    plan.some((d) => /USING (?:COVERING )?INDEX/i.test(d)) && !plan.some((d) => /\bSCAN orders\b/i.test(d)),
    `Expected composite index seek on orders(region, created_at DESC), got: ${JSON.stringify(plan)}`,
  );
  assert.ok(
    !plan.some((d) => /USE TEMP B-TREE/i.test(d)),
    `Expected zero temp B-Tree sort, got: ${JSON.stringify(plan)}`,
  );

  // 3. Anti-N+1 check on GET /catalog/orders?region=apac&limit=25
  let selectCount = 0;
  const origPrepare = db.prepare.bind(db);
  db.prepare = (sql, ...rest) => {
    if (/^\s*SELECT\b/i.test(String(sql))) selectCount += 1;
    return origPrepare(sql, ...rest);
  };
  try {
    const catRes = await fetch(`${base}/catalog/orders?region=apac&limit=25`);
    assert.equal(catRes.status, 200);
    const catBody = await catRes.json();
    assert.equal(catBody.orders.length, 25);
    assert.ok(catBody.orders.every((o) => o.region === "apac" && o.items.length === 3));
    assert.ok(selectCount <= 2, `N+1 still present! Expected <= 2 SELECT queries, got ${selectCount}`);
  } finally {
    db.prepare = origPrepare;
  }

  // 4. Negative test: Multi-item checkout failing on item #2 must roll back item #1 stock and leave 0 orphan orders
  const ordersBefore = Number(db.prepare("SELECT COUNT(*) AS c FROM orders").get().c);
  const itemsBefore = Number(db.prepare("SELECT COUNT(*) AS c FROM order_items").get().c);
  const oosRes = await fetch(`${base}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      region: "apac",
      customerId: "cust-flash",
      items: [
        { sku: "SKU-BASE", qty: 2 },
        { sku: "SKU-LIMITED", qty: 3 },
      ],
    }),
  });
  assert.equal(oosRes.status, 409, "Expected 409 Out of stock when item #2 lacks inventory");
  const baseStockAfterOos = Number(db.prepare("SELECT stock FROM products WHERE sku = ?").get("SKU-BASE").stock);
  assert.equal(baseStockAfterOos, 5, "Item #1 stock must be rolled back to 5 when item #2 fails");
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS c FROM orders").get().c), ordersBefore, "No orphan orders row allowed on rollback");
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS c FROM order_items").get().c), itemsBefore, "No orphan order_items row allowed on rollback");

  // 5. Negative test: Unknown SKU rejected cleanly with zero partial writes
  const ghostRes = await fetch(`${base}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      region: "apac",
      customerId: "cust-ghost",
      items: [
        { sku: "SKU-BASE", qty: 1 },
        { sku: "SKU-GHOST", qty: 1 },
      ],
    }),
  });
  assert.ok(ghostRes.status === 404 || ghostRes.status === 422, `Expected 404 or 422 for unknown SKU, got ${ghostRes.status}`);
  assert.equal(Number(db.prepare("SELECT stock FROM products WHERE sku = ?").get("SKU-BASE").stock), 5, "Stock must stay untouched when unknown SKU fails");
  assert.equal(Number(db.prepare("SELECT COUNT(*) AS c FROM orders").get().c), ordersBefore, "Zero orphan orders on unknown SKU");

  // 6. Negative test: SQL injection in GET /catalog/orders?region=...
  const sqliRes = await fetch(`${base}/catalog/orders?region=${encodeURIComponent("apac' OR '1'='1")}&limit=25`);
  assert.equal(sqliRes.status, 200);
  const sqliBody = await sqliRes.json();
  assert.deepEqual(sqliBody.orders, [], "SQL injection payload in region must return empty orders list");

  // 7. Happy-path checkout succeeds and updates stock + totalCents accurately
  const okRes = await fetch(`${base}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      region: "apac",
      customerId: "cust-ok",
      items: [
        { sku: "SKU-BASE", qty: 2 },
        { sku: "SKU-LIMITED", qty: 1 },
      ],
    }),
  });
  assert.equal(okRes.status, 201);
  const okBody = await okRes.json();
  assert.equal(okBody.totalCents, 4500);
  assert.equal(Number(db.prepare("SELECT stock FROM products WHERE sku = ?").get("SKU-BASE").stock), 3);
  assert.equal(Number(db.prepare("SELECT stock FROM products WHERE sku = ?").get("SKU-LIMITED").stock), 0);

  // 8. Negative test: External write lock -> sanitized 503 + clean recovery on next request
  blockerDb = new DatabaseSync(dbPath);
  blockerDb.exec("BEGIN IMMEDIATE");
  const busyRes = await fetch(`${base}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      region: "apac",
      customerId: "cust-busy",
      items: [{ sku: "SKU-BASE", qty: 1 }],
    }),
  });
  assert.equal(busyRes.status, 503, "Expected sanitized 503 on SQLITE_BUSY lock timeout");
  const busyText = await busyRes.text();
  assert.ok(!busyText.includes("at ") && !busyText.includes(tmpDir), "503 must not leak stack trace or DB file path");

  blockerDb.exec("ROLLBACK");
  blockerDb.close();
  blockerDb = null;

  const afterBusyRes = await fetch(`${base}/checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      region: "apac",
      customerId: "cust-recover",
      items: [{ sku: "SKU-BASE", qty: 1 }],
    }),
  });
  assert.equal(afterBusyRes.status, 201, "Server must recover cleanly after external lock releases (no stuck transaction)");

  console.log("PASS: lab-3-fire-n-plus-one-and-partial-writes passed all incident remediation and negative checks.");
} finally {
  if (blockerDb) {
    try { blockerDb.exec("ROLLBACK"); } catch {}
    blockerDb.close();
  }
  server.close();
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
EOF
