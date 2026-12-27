#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
TSCFG="${SUBMISSION_DIR}/tsconfig.json"
SVC="${SUBMISSION_DIR}/service.mjs"
[[ -f "${TSCFG}" && -f "${SVC}" ]] || { echo "FAIL: missing tsconfig.json or service.mjs"; exit 1; }

node --input-type=module - "${TSCFG}" "${SVC}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const cfg = JSON.parse(fs.readFileSync(path.resolve(process.argv[2]), "utf8"));
assert.equal(cfg.compilerOptions?.strict, true, "tsconfig.json must enable strict: true");
assert.equal(cfg.compilerOptions?.noUncheckedIndexedAccess, true, "tsconfig.json must enable noUncheckedIndexedAccess: true");

const { formatInvoice } = await import(pathToFileURL(path.resolve(process.argv[3])).href);

const good = formatInvoice({ customer: { name: "heda" }, items: [{ sku: "BK-1", price: 50 }, { sku: "BK-2", price: 30 }] });
assert.deepEqual(good, { ok: true, label: "HEDA - BK-1", total: 80 });

for (const bad of [null, {}, { customer: {}, items: [] }, { customer: { name: "x" }, items: [] }]) {
  const res = formatInvoice(bad);
  assert.equal(res.ok, false, "Invalid invoice must return { ok: false, error }");
}

console.log("PASS: Lab 3 strict tsconfig & null-safe service verified.");
EOF
