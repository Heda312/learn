#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
[[ -f "${SUBMISSION_DIR}/taskService.mjs" && -f "${SUBMISSION_DIR}/taskController.mjs" ]] || {
  echo "FAIL: missing taskService.mjs or taskController.mjs"
  exit 1
}

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const svcSrc = fs.readFileSync(path.join(dir, "taskService.mjs"), "utf8");
assert.ok(!/node:http|writeHead|res\.end/.test(svcSrc), "TaskService must not depend on HTTP primitives");

const { TaskService } = await import(pathToFileURL(path.join(dir, "taskService.mjs")).href);
const { createTaskController } = await import(pathToFileURL(path.join(dir, "taskController.mjs")).href);

const svc = new TaskService();
const ctrl = createTaskController(svc);

const created = ctrl.create({ title: "Build API", priority: "high" });
assert.equal(created.status, 201);
assert.equal(created.body.data.status, "todo");

// Duplicate title -> 409
assert.throws(() => svc.create({ title: "Build API" }), (e) => e.statusCode === 409);

// Valid transition todo -> done
const done = ctrl.updateStatus(created.body.data.id, { status: "done" });
assert.equal(done.status, 200);
assert.equal(done.body.data.status, "done");

// Invalid transition done -> todo -> 409
assert.throws(() => svc.updateStatus(created.body.data.id, "todo"), (e) => e.statusCode === 409);

// Missing id -> 404
assert.throws(() => svc.updateStatus("nope", "done"), (e) => e.statusCode === 404);

console.log("PASS: Lab 1 layered controller/service architecture verified.");
EOF
