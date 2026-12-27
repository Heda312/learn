#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createNotesServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const srv = createNotesServer();
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

try {
  // POST valid
  const c = await fetch(`${base}/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "REST 101", body: "Learn verbs" }),
  });
  assert.equal(c.status, 201);
  const created = await c.json();
  assert.ok(created.id);
  assert.equal(c.headers.get("location"), `/notes/${created.id}`);

  // GET by id
  const g = await fetch(`${base}/notes/${created.id}`);
  assert.equal(g.status, 200);
  assert.equal((await g.json()).title, "REST 101");

  // PATCH partial
  const p = await fetch(`${base}/notes/${created.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "REST Updated" }),
  });
  assert.equal(p.status, 200);
  const patched = await p.json();
  assert.equal(patched.title, "REST Updated");
  assert.equal(patched.body, "Learn verbs");

  // Negative: invalid title -> 422
  const bad = await fetch(`${base}/notes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "" }),
  });
  assert.equal(bad.status, 422);

  // DELETE -> 204 then 404
  const d = await fetch(`${base}/notes/${created.id}`, { method: "DELETE" });
  assert.equal(d.status, 204);
  const d2 = await fetch(`${base}/notes/${created.id}`);
  assert.equal(d2.status, 404);
} finally {
  srv.close();
}

console.log("PASS: Lab 1 in-memory CRUD REST API verified.");
EOF
