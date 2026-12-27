#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
for rel in errors/appError.mjs schemas/taskSchema.mjs services/taskService.mjs controllers/taskController.mjs app.mjs; do
  [[ -f "${SUBMISSION_DIR}/${rel}" ]] || { echo "FAIL: missing ${rel}"; exit 1; }
done

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const svcSrc = fs.readFileSync(path.join(dir, "services/taskService.mjs"), "utf8");
assert.ok(!/node:http|writeHead/.test(svcSrc), "TaskService must remain HTTP-agnostic");

const { createTaskManagerApp } = await import(pathToFileURL(path.join(dir, "app.mjs")).href);
const srv = createTaskManagerApp();
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const hdrs = { "Content-Type": "application/json" };

try {
  // Create valid + strip unknown
  const c = await fetch(`${base}/tasks`, {
    method: "POST",
    headers: hdrs,
    body: JSON.stringify({ title: "Design layered API", priority: "high", hackerField: 123 }),
  });
  assert.equal(c.status, 201);
  const created = (await c.json()).data;
  assert.equal(created.hackerField, undefined);

  // Invalid body -> 422 with uniform error envelope
  const bad = await fetch(`${base}/tasks`, {
    method: "POST",
    headers: hdrs,
    body: JSON.stringify({ title: "" }),
  });
  assert.equal(bad.status, 422);
  const badJson = await bad.json();
  assert.equal(badJson.success, false);
  assert.ok(badJson.error && badJson.error.code);

  // Patch & Get & Delete
  const p = await fetch(`${base}/tasks/${created.id}`, {
    method: "PATCH",
    headers: hdrs,
    body: JSON.stringify({ status: "done" }),
  });
  assert.equal(p.status, 200);
  assert.equal((await p.json()).data.status, "done");

  const d = await fetch(`${base}/tasks/${created.id}`, { method: "DELETE" });
  assert.equal(d.status, 204);

  const missing = await fetch(`${base}/tasks/${created.id}`);
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).success, false);
} finally {
  srv.close();
}

console.log("PASS: Module 4 Capstone layered Task Manager API verified.");
EOF
