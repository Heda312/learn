#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/cryptoAuth.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: cryptoAuth.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const filePath = path.resolve(process.argv[2]);
const src = fs.readFileSync(filePath, "utf8");
assert.ok(src.includes("timingSafeEqual"), "Must use crypto.timingSafeEqual");

const { hashPassword, verifyPassword, signJwt, verifyJwt } = await import(pathToFileURL(filePath).href);

const h1 = hashPassword("my-secret-pw");
const h2 = hashPassword("my-secret-pw");
assert.notEqual(h1, h2, "Same password must produce different salted hashes");
assert.equal(verifyPassword("my-secret-pw", h1), true);
assert.equal(verifyPassword("wrong-pw", h1), false);

const secret = "super-strong-secret-key-32-chars!";
const token = signJwt({ sub: "u1", role: "USER" }, secret, { expiresInSec: 60 });
const decoded = verifyJwt(token, secret);
assert.equal(decoded.sub, "u1");
assert.equal(decoded.role, "USER");

// Negative: tampered payload must fail
const parts = token.split(".");
const forgedPayload = Buffer.from(JSON.stringify({ sub: "u1", role: "ADMIN", exp: decoded.exp })).toString("base64url");
assert.throws(() => verifyJwt(`${parts[0]}.${forgedPayload}.${parts[2]}`, secret));

// Negative: alg:none must fail
const noneHdr = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
assert.throws(() => verifyJwt(`${noneHdr}.${parts[1]}.`, secret));

// Negative: expired token must fail
const expired = signJwt({ sub: "u1" }, secret, { expiresInSec: -10 });
assert.throws(() => verifyJwt(expired, secret));

console.log("PASS: Lab 0 scrypt password hashing & HS256 JWT verified.");
EOF
