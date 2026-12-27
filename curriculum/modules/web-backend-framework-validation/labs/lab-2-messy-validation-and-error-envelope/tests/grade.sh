#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/boundary.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: boundary.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { parseTaskQuery, formatErrorResponse } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const q1 = parseTaskQuery(new URLSearchParams("done=false&limit=25&priority=high"));
assert.deepEqual(q1, { done: false, limit: 25, priority: "high" }, "done=false must coerce to boolean false");

const q2 = parseTaskQuery(new URLSearchParams(""));
assert.equal(q2.done, undefined);
assert.equal(q2.limit, 10);

assert.throws(() => parseTaskQuery(new URLSearchParams("done=maybe")));
assert.throws(() => parseTaskQuery(new URLSearchParams("limit=999")));

// Unexpected error must be sanitized
const secretErr = new TypeError("DB password=supersecret failed at /app/db.js:42");
const formatted500 = formatErrorResponse(secretErr);
assert.equal(formatted500.statusCode, 500);
assert.equal(formatted500.body.success, false);
assert.equal(formatted500.body.error.code, "INTERNAL_ERROR");
assert.ok(!JSON.stringify(formatted500).includes("supersecret"), "Must never leak internal error messages/stacks");

// Operational error preserves details
const opErr = Object.assign(new Error("Invalid field"), { isOperational: true, statusCode: 422, code: "VALIDATION_ERROR", details: [{ path: "title" }] });
const formatted422 = formatErrorResponse(opErr);
assert.equal(formatted422.statusCode, 422);
assert.equal(formatted422.body.error.code, "VALIDATION_ERROR");

console.log("PASS: Lab 2 query coercion & global error envelope verified.");
EOF
