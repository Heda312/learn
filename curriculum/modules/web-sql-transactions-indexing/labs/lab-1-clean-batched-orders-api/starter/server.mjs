import crypto from "node:crypto";
import http from "node:http";

/**
 * Helper: send a JSON response with exact UTF-8 Content-Length.
 */
function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body, "utf8"),
    ...extraHeaders,
  });
  res.end(body);
}

/**
 * Helper: read and parse a UTF-8 JSON request body.
 */
async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return JSON.parse(text);
}

/**
 * Initialize orders + order_items schema and composite indexes on a DatabaseSync handle.
 * @param {import("node:sqlite").DatabaseSync} db
 */
export function initOrdersDb(db) {
  // TODO: Enable PRAGMA foreign_keys = ON, create orders & order_items tables,
  // and create idx_orders_customer_created + idx_order_items_order_id.
  throw new Error("Not implemented: initOrdersDb");
}

/**
 * Create the Orders REST API server backed by parameterized queries and batched item reads.
 * @param {{ db: import("node:sqlite").DatabaseSync }} options
 * @returns {http.Server}
 */
export function createOrdersServer({ db }) {
  return http.createServer(async (req, res) => {
    void db;
    void crypto;
    void readJsonBody;
    sendJson(res, 501, { error: "Not implemented" });
  });
}
