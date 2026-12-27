#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
[[ -f "${SUBMISSION_DIR}/schema.sql" && -f "${SUBMISSION_DIR}/store.mjs" ]] || {
  echo "FAIL: missing schema.sql or store.mjs"
  exit 1
}

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const sql = fs.readFileSync(path.join(dir, "schema.sql"), "utf8").toUpperCase();
assert.ok(sql.includes("CREATE TABLE") && sql.includes("USERS") && sql.includes("TASKS") && sql.includes("TASK_TAGS"), "schema.sql must define users, tasks, and task_tags");
assert.ok(sql.includes("REFERENCES USERS") && sql.includes("ON DELETE CASCADE"), "tasks must reference users with ON DELETE CASCADE");
assert.ok(sql.includes("CREATE INDEX"), "schema.sql must create an index on tasks(user_id)");

const { RelationalStore } = await import(pathToFileURL(path.join(dir, "store.mjs")).href);
const store = new RelationalStore();
store.createUser({ id: "u1", name: "Heda", email: "heda@example.com" });
store.createTask({ id: "t1", userId: "u1", title: "Learn SQL" });

// Negative: FK violation must throw
assert.throws(() => store.createTask({ id: "t2", userId: "missing-user", title: "Orphan" }));

const joined = store.listTasksWithOwner();
assert.equal(joined.length, 1);
assert.equal(joined[0].ownerName, "Heda");
assert.equal(joined[0].ownerEmail, "heda@example.com");

// Cascade delete
store.deleteUser("u1");
assert.equal(store.listTasksWithOwner().length, 0, "Deleting user must cascade-delete their tasks");

console.log("PASS: Lab 1 relational schema & FK store verified.");
EOF
