#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/migrator.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: migrator.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { MigrationRunner } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const runner = new MigrationRunner();

const m1 = { id: "001_users", up: (s) => { s.users = []; } };
const m2 = { id: "002_tasks", up: (s) => { s.tasks = []; } };
assert.deepEqual(runner.runMigrations([m1, m2]), ["001_users", "002_tasks"]);
assert.deepEqual(runner.runMigrations([m1, m2]), [], "Re-running applied migrations must be idempotent");

// Atomic rollback test
const badMig = {
  id: "003_broken",
  up: (s) => {
    s.users.push({ id: "corrupt" });
    throw new Error("Constraint failure midway");
  },
};
assert.throws(() => runner.runMigrations([badMig]));
assert.equal(runner.state.users.length, 0, "Failed migration must roll back partial changes");
assert.equal(runner.applied.has("003_broken"), false);

// Idempotent seeding
const inserted1 = runner.seedIdempotent("users", [{ id: "u1", email: "a@b.com" }, { id: "u2", email: "c@d.com" }], "email");
assert.equal(inserted1, 2);
const inserted2 = runner.seedIdempotent("users", [{ id: "u1", email: "a@b.com" }, { id: "u3", email: "e@f.com" }], "email");
assert.equal(inserted2, 1);
assert.equal(runner.state.users.length, 3);

console.log("PASS: Lab 2 idempotent migrations, rollback & seeding verified.");
EOF
