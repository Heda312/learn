#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createAuthServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const srv = createAuthServer({ jwtSecret: "secret-123456" });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const hdrs = { "Content-Type": "application/json" };

try {
  const reg = await fetch(`${base}/auth/register`, { method: "POST", headers: hdrs, body: JSON.stringify({ email: "dev@app.io", password: "Password123!" }) });
  assert.equal(reg.status, 201);
  const regBody = await reg.json();
  assert.equal(regBody.user.passwordHash, undefined, "Never expose passwordHash");

  const badLogin = await fetch(`${base}/auth/login`, { method: "POST", headers: hdrs, body: JSON.stringify({ email: "dev@app.io", password: "wrong" }) });
  assert.equal(badLogin.status, 401);

  const login = await fetch(`${base}/auth/login`, { method: "POST", headers: hdrs, body: JSON.stringify({ email: "dev@app.io", password: "Password123!" }) });
  assert.equal(login.status, 200);
  const { accessToken, refreshToken } = await login.json();
  assert.ok(accessToken && refreshToken);

  const me = await fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, "dev@app.io");

  const ref = await fetch(`${base}/auth/refresh`, { method: "POST", headers: hdrs, body: JSON.stringify({ refreshToken }) });
  assert.equal(ref.status, 200);
  assert.ok((await ref.json()).accessToken);
} finally {
  srv.close();
}

console.log("PASS: Lab 1 auth register/login/refresh verified.");
EOF
