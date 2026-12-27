#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/guards.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: guards.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { isUser, ok, err, parseUserResult } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

assert.equal(isUser({ id: "u1", email: "dev@example.com", role: "admin" }), true);
assert.equal(isUser(null), false, "null must not pass isUser");
assert.equal(isUser({ id: "", email: "dev@example.com", role: "user" }), false);
assert.equal(isUser({ id: "u1", email: "not-an-email", role: "user" }), false);
assert.equal(isUser({ id: "u1", email: "a@b.com", role: "superadmin" }), false);

const good = parseUserResult({ id: "u2", email: "u@test.io", role: "user" });
assert.deepEqual(good, ok({ id: "u2", email: "u@test.io", role: "user" }));

const bad = parseUserResult("corrupted");
assert.equal(bad.ok, false);
assert.equal(typeof bad.error, "string");
assert.deepEqual(err("x"), { ok: false, error: "x" });

console.log("PASS: Lab 0 runtime type guards & Result<T, E> verified.");
EOF
