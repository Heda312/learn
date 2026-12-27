#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/security.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: security.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createRateLimiter, getCorsHeaders, sanitizeText, canAccessResource } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const rl = createRateLimiter({ maxRequests: 2, windowMs: 1000 });
assert.equal(rl.check("1.2.3.4").allowed, true);
assert.equal(rl.check("1.2.3.4").allowed, true);
const blocked = rl.check("1.2.3.4");
assert.equal(blocked.allowed, false);
assert.ok(blocked.retryAfterSec >= 1);
assert.equal(rl.check("9.9.9.9").allowed, true, "Rate limit must be per-IP");

assert.deepEqual(getCorsHeaders("https://app.io", ["https://app.io"]), { "Access-Control-Allow-Origin": "https://app.io", Vary: "Origin" });
assert.deepEqual(getCorsHeaders("https://evil.com", ["https://app.io"]), {});

const clean = sanitizeText("<script>alert(1)</script><b>Hello</b>");
assert.ok(!clean.includes("<script>") && !clean.includes("<b>"));

assert.equal(canAccessResource({ id: "u1", role: "USER" }, "u1"), true);
assert.equal(canAccessResource({ id: "u1", role: "USER" }, "u2"), false);
assert.equal(canAccessResource({ id: "a1", role: "ADMIN" }, "u2"), true);

console.log("PASS: Lab 2 RBAC, CORS, rate limiter & sanitization verified.");
EOF
