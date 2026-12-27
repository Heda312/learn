#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/server.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: server.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createVulnerableServer } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const secret = "prod-secret-xyz";
const srv = createVulnerableServer({ secret, allowedOrigins: ["https://trusted.app"] });
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

function makeToken(payload) {
  const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const p = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const s = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${s}`;
}

try {
  // 1. alg:none must be rejected with 401
  const noneH = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const noneP = Buffer.from(JSON.stringify({ sub: "u-alice", role: "ADMIN" })).toString("base64url");
  const rNone = await fetch(`${base}/tasks/t1`, { method: "DELETE", headers: { Authorization: `Bearer ${noneH}.${noneP}.`, Origin: "https://evil.com" } });
  assert.equal(rNone.status, 401, "alg:none token must be rejected");
  assert.equal(rNone.headers.get("access-control-allow-origin"), null, "Evil origin must not be allowed");

  // 2. Bob cannot delete Alice's task -> 403
  const bobTok = makeToken({ sub: "u-bob", role: "USER" });
  const rIdor = await fetch(`${base}/tasks/t1`, { method: "DELETE", headers: { Authorization: `Bearer ${bobTok}`, Origin: "https://trusted.app" } });
  assert.equal(rIdor.status, 403, "IDOR must return 403 Forbidden");
  assert.equal(rIdor.headers.get("access-control-allow-origin"), "https://trusted.app");

  // 3. Alice can delete her own task -> 204
  const aliceTok = makeToken({ sub: "u-alice", role: "USER" });
  const rOwn = await fetch(`${base}/tasks/t1`, { method: "DELETE", headers: { Authorization: `Bearer ${aliceTok}` } });
  assert.equal(rOwn.status, 204);
} finally {
  srv.close();
}

console.log("PASS: Lab 3 IDOR, alg:none & CORS vulnerabilities fixed.");
EOF
