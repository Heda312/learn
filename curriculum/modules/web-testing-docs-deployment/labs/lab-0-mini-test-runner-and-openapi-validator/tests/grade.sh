#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/toolkit.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: toolkit.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createTestRunner, validateOpenApiSpec } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const runner = createTestRunner();
runner.test("sync pass", () => { assert.equal(1 + 1, 2); });
runner.test("async pass", async () => { await Promise.resolve(); });
runner.test("expected fail", () => { throw new Error("boom"); });
const summary = await runner.run();
assert.equal(summary.passed, 2);
assert.equal(summary.failed, 1);
assert.equal(summary.failures[0].name, "expected fail");

const valid = validateOpenApiSpec({
  openapi: "3.0.3",
  info: { title: "Demo", version: "1.0.0" },
  paths: { "/health": { get: { responses: { "200": { description: "OK" } } } } },
});
assert.equal(valid.valid, true);
assert.equal(valid.errors.length, 0);

const invalid = validateOpenApiSpec({ openapi: "2.0", info: {}, paths: { "no-slash": { get: {} } } });
assert.equal(invalid.valid, false);
assert.ok(invalid.errors.length >= 3);

console.log("PASS: Lab 0 mini test runner & OpenAPI validator verified.");
EOF
