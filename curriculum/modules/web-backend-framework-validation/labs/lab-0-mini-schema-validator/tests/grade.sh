#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/miniZod.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: miniZod.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { z } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const taskSchema = z.object({
  title: z.string().min(3).max(50),
  points: z.number().int().min(1),
  status: z.enum(["todo", "doing", "done"]),
});

const ok = taskSchema.safeParse({ title: "Learn Zod", points: 5, status: "todo", isAdmin: true });
assert.equal(ok.success, true);
assert.deepEqual(ok.data, { title: "Learn Zod", points: 5, status: "todo" }, "Must strip unknown keys like isAdmin");

const bad = taskSchema.safeParse({ title: "Hi", points: 2.5, status: "archived" });
assert.equal(bad.success, false);
assert.ok(Array.isArray(bad.issues) && bad.issues.length === 3, "Expected 3 validation issues");

const nonObj = taskSchema.safeParse(null);
assert.equal(nonObj.success, false);

console.log("PASS: Lab 0 mini Zod validator verified.");
EOF
