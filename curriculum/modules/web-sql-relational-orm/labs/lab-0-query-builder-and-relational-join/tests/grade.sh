#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/queryBuilder.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: queryBuilder.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { selectFrom } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const q = selectFrom("tasks", ["id", "title"])
  .where("user_id", 42)
  .where("status", "' OR '1'='1")
  .orderBy("created_at", "DESC")
  .limit(10)
  .offset(20)
  .toSql();

assert.equal(q.sql, "SELECT id, title FROM tasks WHERE user_id = $1 AND status = $2 ORDER BY created_at DESC LIMIT 10 OFFSET 20");
assert.deepEqual(q.params, [42, "' OR '1'='1"]);
assert.ok(!q.sql.includes("OR '1'='1"), "Values must NEVER be interpolated into SQL");

// Negative: invalid identifier / direction must throw
assert.throws(() => selectFrom("tasks; DROP TABLE users;--"));
assert.throws(() => selectFrom("tasks").orderBy("id", "SIDEWAYS"));

console.log("PASS: Lab 0 parameterized SQL query builder verified.");
EOF
