#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createCatalogServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const seed = Array.from({ length: 12 }, (_, i) => ({ id: String(i + 1), name: `Item ${i + 1}`, category: i % 2 === 0 ? "tech" : "book" }));
const srv = createCatalogServer(seed);
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

try {
  // Clamped messy query
  const r1 = await fetch(`${base}/items?category=tech&page=-5&limit=999`);
  assert.equal(r1.status, 200);
  const d1 = await r1.json();
  assert.equal(d1.page, 1);
  assert.equal(d1.limit, 50);
  assert.equal(d1.total, 6);

  // Wrong Content-Type -> 415
  const r2 = await fetch(`${base}/items`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "hi" });
  assert.equal(r2.status, 415);

  // Malformed JSON -> 400
  const r3 = await fetch(`${base}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{broken" });
  assert.equal(r3.status, 400);

  // Unsupported method -> 405 + Allow
  const r4 = await fetch(`${base}/items`, { method: "DELETE" });
  assert.equal(r4.status, 405);
  assert.ok((r4.headers.get("allow") ?? "").includes("GET") && (r4.headers.get("allow") ?? "").includes("POST"));
} finally {
  srv.close();
}

console.log("PASS: Lab 2 messy query & header handling verified.");
EOF
