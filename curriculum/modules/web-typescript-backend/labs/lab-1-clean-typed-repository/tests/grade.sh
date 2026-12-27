#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/repository.mjs"
TYPES_FILE="${SUBMISSION_DIR}/types.ts"
[[ -f "${FILE}" && -f "${TYPES_FILE}" ]] || { echo "FAIL: repository.mjs or types.ts missing"; exit 1; }

node --input-type=module - "${FILE}" "${TYPES_FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const typesSrc = fs.readFileSync(path.resolve(process.argv[3]), "utf8");
assert.ok(/Omit</.test(typesSrc) && /Partial</.test(typesSrc), "types.ts must use Omit and Partial utility types");
assert.ok(!/:\s*any/.test(typesSrc), "types.ts must not use any");

const { InMemoryRepository } = await import(pathToFileURL(path.resolve(process.argv[2])).href);
const repo = new InMemoryRepository();

const t1 = repo.create({ title: "Learn TS", done: false });
assert.ok(typeof t1.id === "string" && t1.id.length > 0);
assert.equal(repo.findById(t1.id).title, "Learn TS");

const updated = repo.update(t1.id, { id: "hijacked", done: true });
assert.equal(updated.id, t1.id, "update() must not overwrite entity id");
assert.equal(updated.done, true);
assert.equal(updated.title, "Learn TS");

assert.equal(repo.update("missing-id", { done: true }), null);
assert.equal(repo.list().length, 1);
assert.equal(repo.delete(t1.id), true);
assert.equal(repo.delete(t1.id), false);
assert.equal(repo.findById(t1.id), null);

console.log("PASS: Lab 1 generic OOP repository verified.");
EOF
