#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/parser.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: parser.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { parsePaymentEvent } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

assert.deepEqual(
  parsePaymentEvent({ method: "card", amount: 50000, last4: "4242" }),
  { ok: true, summary: "CARD ****4242: 50000" },
);
assert.deepEqual(
  parsePaymentEvent({ method: "bank_transfer", amount: 150000, bankCode: "BCA" }),
  { ok: true, summary: "BANK BCA: 150000" },
);

for (const bad of [
  null,
  undefined,
  "string",
  { method: "card", amount: -10, last4: "4242" },
  { method: "card", amount: 100, last4: "12" },
  { method: "crypto", amount: 100 },
  { method: "bank_transfer", amount: Number.NaN, bankCode: "BCA" },
]) {
  const res = parsePaymentEvent(bad);
  assert.equal(res.ok, false, `Expected failure for ${JSON.stringify(bad)}`);
  assert.equal(typeof res.error, "string");
}

console.log("PASS: Lab 2 untrusted union narrowing verified.");
EOF
