#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createTaskApi } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

// 1. Mass assignment & query bug check
const srv = createTaskApi();
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

try {
  const c = await fetch(`${base}/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Fix security", isAdmin: true }),
  });
  assert.equal(c.status, 201);
  const created = (await c.json()).data;
  assert.equal(created.isAdmin, undefined, "Unknown field isAdmin must be stripped");

  const badTitle = await fetch(`${base}/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "a" }),
  });
  assert.equal(badTitle.status, 422);

  const qFalse = await fetch(`${base}/tasks?done=false`);
  const falseItems = (await qFalse.json()).data;
  assert.equal(falseItems.every((t) => t.done === false), true, "done=false must return only undone tasks");
} finally {
  srv.close();
}

// 2. Error leak check
const failing = createTaskApi({ failOnList: true });
await new Promise((r) => failing.listen(0, "127.0.0.1", r));
try {
  const r = await fetch(`http://127.0.0.1:${failing.address().port}/tasks`);
  assert.equal(r.status, 500);
  const text = await r.text();
  assert.ok(!text.includes("secret") && !text.includes("postgres"), "Must not leak DB secrets or stack traces");
  const json = JSON.parse(text);
  assert.equal(json.success, false);
  assert.equal(json.error.code, "INTERNAL_ERROR");
} finally {
  failing.close();
}

console.log("PASS: Lab 3 fat controller & error leak incident fixed.");
EOF
