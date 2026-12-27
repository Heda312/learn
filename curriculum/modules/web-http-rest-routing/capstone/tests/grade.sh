#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createCrudApiServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const logs = [];
const srv = createCrudApiServer({ apiKey: "k-99", onLog: (entry) => logs.push(entry) });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const hdrs = { "x-api-key": "k-99", "Content-Type": "application/json" };

try {
  // Public health
  const h = await fetch(`${base}/health`);
  assert.equal(h.status, 200);

  // Protected route without key -> 401
  const u = await fetch(`${base}/books`);
  assert.equal(u.status, 401);

  // Create
  const c = await fetch(`${base}/books`, {
    method: "POST",
    headers: hdrs,
    body: JSON.stringify({ title: "Clean Code", author: "Martin" }),
  });
  assert.equal(c.status, 201);
  const book = await c.json();

  // Stats
  const st = await fetch(`${base}/books/stats`, { headers: hdrs });
  assert.equal(st.status, 200);
  assert.equal((await st.json()).total, 1);

  // Filter by author
  const list = await fetch(`${base}/books?author=Martin`, { headers: hdrs });
  assert.equal((await list.json()).items.length, 1);

  // Patch & Delete
  const p = await fetch(`${base}/books/${book.id}`, { method: "PATCH", headers: hdrs, body: JSON.stringify({ title: "Clean Architecture" }) });
  assert.equal((await p.json()).author, "Martin");
  const d = await fetch(`${base}/books/${book.id}`, { method: "DELETE", headers: hdrs });
  assert.equal(d.status, 204);

  assert.ok(logs.length >= 6, "Logger middleware must record requests");
} finally {
  srv.close();
}

console.log("PASS: Module 3 Capstone CRUD REST API verified.");
EOF
