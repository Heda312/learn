import crypto from "node:crypto";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body, "utf8"),
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/**
 * Intentionally broken production checkout service — diagnose using incident.log and fix all bugs.
 *
 * @param {{ dbPath: string, busyTimeoutMs?: number }} options
 * @returns {{ server: http.Server, db: DatabaseSync }}
 */
export function createCheckoutServer({ dbPath, busyTimeoutMs = 200 }) {
  void busyTimeoutMs;
  const db = new DatabaseSync(dbPath);

  // BUG 1: Missing PRAGMA journal_mode = WAL, PRAGMA foreign_keys = ON, and PRAGMA busy_timeout
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      sku TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      stock INTEGER NOT NULL CHECK (stock >= 0)
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      region TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      sku TEXT NOT NULL REFERENCES products(sku),
      qty INTEGER NOT NULL CHECK (qty > 0),
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0)
    );
    -- BUG 2a: Index only on (created_at) fails leftmost-prefix rule for WHERE region = ? ORDER BY created_at DESC
    CREATE INDEX IF NOT EXISTS idx_orders_created_only ON orders(created_at);
  `);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, { status: "ok" });
    }

    if (req.method === "GET" && url.pathname === "/catalog/orders") {
      const region = url.searchParams.get("region") ?? "";
      const limit = Number(url.searchParams.get("limit") ?? 20);
      try {
        // BUG 2b: String interpolation allows SQL injection & N+1 loop executes 1 + N SELECT queries
        const rows = db
          .prepare(
            `SELECT id, region, customer_id, total_cents, created_at FROM orders WHERE region = '${region}' ORDER BY created_at DESC LIMIT ${limit}`,
          )
          .all();

        const orders = rows.map((row) => {
          const items = db
            .prepare(`SELECT sku, qty, price_cents FROM order_items WHERE order_id = '${row.id}'`)
            .all()
            .map((it) => ({ sku: it.sku, qty: it.qty, priceCents: it.price_cents }));
          return {
            id: row.id,
            region: row.region,
            customerId: row.customer_id,
            totalCents: row.total_cents,
            createdAt: row.created_at,
            items,
          };
        });
        return sendJson(res, 200, { orders });
      } catch (err) {
        return sendJson(res, 500, { error: err.stack });
      }
    }

    if (req.method === "POST" && url.pathname === "/checkout") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: "Malformed JSON" });
      }

      try {
        const orderId = `ord-${crypto.randomUUID().slice(0, 8)}`;
        const createdAt = Date.now();

        // BUG 3: Non-transactional writes leave orphan order rows & lost stock when a later item fails
        db.prepare(
          "INSERT INTO orders (id, region, customer_id, total_cents, created_at) VALUES (?, ?, ?, ?, ?)",
        ).run(orderId, body.region, body.customerId, 0, createdAt);

        let totalCents = 0;
        const resolvedItems = [];
        for (const item of body.items ?? []) {
          const prod = db.prepare("SELECT sku, price_cents, stock FROM products WHERE sku = ?").get(item.sku);
          const priceCents = prod ? Number(prod.price_cents) : 0;
          if (prod && Number(prod.stock) < item.qty) {
            return sendJson(res, 409, { error: "Out of stock" });
          }
          if (prod) {
            db.prepare("UPDATE products SET stock = stock - ? WHERE sku = ?").run(item.qty, item.sku);
          }
          db.prepare(
            "INSERT INTO order_items (order_id, sku, qty, price_cents) VALUES (?, ?, ?, ?)",
          ).run(orderId, item.sku, item.qty, priceCents);
          totalCents += priceCents * item.qty;
          resolvedItems.push({ sku: item.sku, qty: item.qty, priceCents });
        }

        db.prepare("UPDATE orders SET total_cents = ? WHERE id = ?").run(totalCents, orderId);
        return sendJson(
          res,
          201,
          { id: orderId, region: body.region, customerId: body.customerId, totalCents, createdAt, items: resolvedItems },
          { Location: `/orders/${orderId}` },
        );
      } catch (err) {
        // BUG 4: Leaks internal stack traces and never maps SQLITE_BUSY to 503
        return sendJson(res, 500, { error: err.stack });
      }
    }

    return sendJson(res, 404, { error: "Not found" });
  });

  return { server, db };
}
