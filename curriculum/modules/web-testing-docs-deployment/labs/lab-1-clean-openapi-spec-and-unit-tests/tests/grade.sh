#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
[[ -f "${SUBMISSION_DIR}/openapi.json" && -f "${SUBMISSION_DIR}/taskMath.test.mjs" ]] || {
  echo "FAIL: missing openapi.json or taskMath.test.mjs"
  exit 1
}

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const spec = JSON.parse(fs.readFileSync(path.join(dir, "openapi.json"), "utf8"));
assert.ok(String(spec.openapi).startsWith("3."), "OpenAPI 3.x required");
assert.ok(spec.info?.title && spec.info?.version, "info.title and info.version required");
assert.equal(spec.components?.securitySchemes?.bearerAuth?.scheme, "bearer", "bearerAuth security scheme required");
assert.ok(spec.components?.schemas?.Task, "Task schema required");
assert.ok(spec.paths?.["/health"]?.get, "/health GET required");
assert.ok(spec.paths?.["/tasks"]?.post?.responses?.["201"] && spec.paths?.["/tasks"]?.post?.responses?.["422"], "/tasks POST must document 201 and 422");
assert.ok(spec.paths?.["/tasks/{id}"]?.delete?.responses?.["204"] && spec.paths?.["/tasks/{id}"]?.delete?.responses?.["403"], "/tasks/{id} DELETE must document 204 and 403");

const { runSuite } = await import(pathToFileURL(path.join(dir, "taskMath.test.mjs")).href);
const count = await runSuite();
assert.ok(typeof count === "number" && count >= 3, "runSuite() must execute and return >= 3 passing tests");

console.log("PASS: Lab 1 OpenAPI 3.0 spec & unit test suite verified.");
EOF
