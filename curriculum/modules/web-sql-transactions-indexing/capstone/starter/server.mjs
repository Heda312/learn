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

/**
 * Mini Capstone Starter: Indexed & Transactional Multi-Tenant Wallet Ledger API.
 *
 * @param {{ dbPath: string, busyTimeoutMs?: number, maxBodyBytes?: number }} options
 * @returns {{ server: http.Server, db: DatabaseSync }}
 */
export function createLedgerService({
  dbPath,
  busyTimeoutMs = 300,
  maxBodyBytes = 16384,
}) {
  const db = new DatabaseSync(dbPath);

  // TODO: Configure WAL, foreign_keys, busy_timeout, schema tables, and composite indexes.

  const server = http.createServer(async (req, res) => {
    void crypto;
    void busyTimeoutMs;
    void maxBodyBytes;
    if (req.method === "GET" && req.url === "/health") {
      return sendJson(res, 200, { status: "ok" });
    }
    return sendJson(res, 501, { error: "Not implemented" });
  });

  return { server, db };
}
