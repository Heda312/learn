#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/repo.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: repo.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { buildSearchQuery, loadUsersWithTasks } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const q = buildSearchQuery("' OR '1'='1");
assert.ok(q.sql.includes("$1"), "Query must use $1 placeholder");
assert.ok(!q.sql.includes("OR '1'='1"), "Input must never be interpolated into SQL");
assert.deepEqual(q.params, ["%' OR '1'='1%"]);

let calls = 0;
const fakeDb = {
  async getAllUsers() { calls++; return [{ id: "u1", name: "A" }, { id: "u2", name: "B" }, { id: "u3", name: "C" }]; },
  async getTasksByUserId() { calls++; throw new Error("N+1 detected: do not call getTasksByUserId in a loop!"); },
  async getTasksByUserIds(ids) {
    calls++;
    assert.deepEqual(ids, ["u1", "u2", "u3"]);
    return [{ id: "t1", userId: "u1", title: "One" }, { id: "t2", userId: "u1", title: "Two" }];
  },
};

const result = await loadUsersWithTasks(fakeDb);
assert.equal(calls, 2, "Must execute exactly 2 batched DB queries (no N+1)");
assert.equal(result[0].tasks.length, 2);
assert.equal(result[1].tasks.length, 0);

console.log("PASS: Lab 3 SQL injection & N+1 incident fixed.");
EOF
