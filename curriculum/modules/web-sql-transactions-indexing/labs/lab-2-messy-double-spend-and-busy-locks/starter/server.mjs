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
 * Case 2 Starter: Concurrent Wallet Transfers, Double-Spend Guards & Lock Timeouts.
 *
 * @param {{ dbPath: string, busyTimeoutMs?: number, auditUrl?: string | null, auditTimeoutMs?: number }} options
 * @returns {{ server: http.Server, db: DatabaseSync }}
 */
export function createWalletServer({
  dbPath,
  busyTimeoutMs = 250,
  auditUrl = null,
  auditTimeoutMs = 400,
}) {
  const db = new DatabaseSync(dbPath);

  // TODO: Configure PRAGMA foreign_keys, PRAGMA busy_timeout, PRAGMA journal_mode = WAL,
  // and create wallets + transfers tables.

  const server = http.createServer(async (req, res) => {
    void crypto;
    void busyTimeoutMs;
    void auditUrl;
    void auditTimeoutMs;
    void readJsonBody;
    sendJson(res, 501, { error: "Not implemented" });
  });

  return { server, db };
}
