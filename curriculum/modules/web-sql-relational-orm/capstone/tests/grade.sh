#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
[[ -f "${SUBMISSION_DIR}/schema.sql" && -f "${SUBMISSION_DIR}/server.mjs" ]] || {
  echo "FAIL: missing schema.sql or server.mjs"
  exit 1
}

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const sql = fs.readFileSync(path.join(dir, "schema.sql"), "utf8").toUpperCase();
assert.ok(sql.includes("REFERENCES USERS") && sql.includes("CREATE INDEX"), "schema.sql must include FK and index");

const { createRelationalTaskServer } = await import(pathToFileURL(path.join(dir, "server.mjs")).href);
const srv = createRelationalTaskServer();
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const hdrs = { "Content-Type": "application/json" };

try {
  const uRes = await fetch(`${base}/users`, { method: "POST", headers: hdrs, body: JSON.stringify({ name: "Ani", email: "ani@dev.io" }) });
  assert.equal(uRes.status, 201);
  const user = await uRes.json();

  // Duplicate email -> 409
  const dup = await fetch(`${base}/users`, { method: "POST", headers: hdrs, body: JSON.stringify({ name: "Ani2", email: "ani@dev.io" }) });
  assert.equal(dup.status, 409);

  // FK check: missing user -> 404
  const orphan = await fetch(`${base}/tasks`, { method: "POST", headers: hdrs, body: JSON.stringify({ userId: "no-such-user", title: "Ghost" }) });
  assert.equal(orphan.status, 404);

  // Create task & query joined list
  const tRes = await fetch(`${base}/tasks`, { method: "POST", headers: hdrs, body: JSON.stringify({ userId: user.id, title: "Write migrations" }) });
  assert.equal(tRes.status, 201);

  const list = await (await fetch(`${base}/tasks?userId=${user.id}`)).json();
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].owner.email, "ani@dev.io");

  // Cascade delete
  const del = await fetch(`${base}/users/${user.id}`, { method: "DELETE" });
  assert.equal(del.status, 204);
  const after = await (await fetch(`${base}/tasks?userId=${user.id}`)).json();
  assert.equal(after.items.length, 0);
} finally {
  srv.close();
}

console.log("PASS: Module 5 Capstone relational Task Manager API verified.");
EOF
