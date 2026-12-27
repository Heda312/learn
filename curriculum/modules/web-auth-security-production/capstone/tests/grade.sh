#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createSecureTaskServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const srv = createSecureTaskServer({ jwtSecret: "cap-sec-999", allowedOrigins: ["https://app.local"], maxRequestsPerMin: 20 });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const jsonHdr = { "Content-Type": "application/json", Origin: "https://app.local" };

async function regAndLogin(email, role = "USER") {
  await fetch(`${base}/auth/register`, { method: "POST", headers: jsonHdr, body: JSON.stringify({ email, password: "StrongPassword1!", role }) });
  const r = await fetch(`${base}/auth/login`, { method: "POST", headers: jsonHdr, body: JSON.stringify({ email, password: "StrongPassword1!" }) });
  return (await r.json()).accessToken;
}

try {
  const alice = await regAndLogin("alice@app.local", "USER");
  const bob = await regAndLogin("bob@app.local", "USER");
  const admin = await regAndLogin("admin@app.local", "ADMIN");

  // Alice creates task (with XSS attempt)
  const c = await fetch(`${base}/tasks`, {
    method: "POST",
    headers: { ...jsonHdr, Authorization: `Bearer ${alice}` },
    body: JSON.stringify({ title: "<script>evil()</script>Alice Task" }),
  });
  assert.equal(c.status, 201);
  assert.equal(c.headers.get("x-content-type-options"), "nosniff");
  const aliceTask = await c.json();
  assert.ok(!aliceTask.title.includes("<script>"));

  // Bob sees 0 tasks & gets 403 trying to delete Alice's task
  const bobList = await (await fetch(`${base}/tasks`, { headers: { Authorization: `Bearer ${bob}` } })).json();
  assert.equal(bobList.length, 0);
  const bobDel = await fetch(`${base}/tasks/${aliceTask.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${bob}` } });
  assert.equal(bobDel.status, 403);

  // Admin sees Alice's task & can delete it
  const adminList = await (await fetch(`${base}/tasks`, { headers: { Authorization: `Bearer ${admin}` } })).json();
  assert.equal(adminList.length, 1);
  const adminDel = await fetch(`${base}/tasks/${aliceTask.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${admin}` } });
  assert.equal(adminDel.status, 204);
} finally {
  srv.close();
}

console.log("PASS: Module 6 Capstone multi-user secure Task API verified.");
EOF
