#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/transformer.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: transformer.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { buildSalesReport } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const sample = [
  { id: "o1", status: "paid", category: "books", qty: 2, unitPrice: 25 },
  { id: "o2", status: "pending", category: "books", qty: 5, unitPrice: 40 },
  { id: "o3", status: "paid", category: "electronics", qty: 1, unitPrice: 120 },
  { id: "o4", status: "paid", category: "books", qty: 1, unitPrice: 15 },
];
const snapshot = JSON.stringify(sample);

const report = buildSalesReport(sample, { minTotal: 20, currency: "IDR" });
assert.equal(JSON.stringify(sample), snapshot, "Input array must not be mutated");
assert.deepEqual(report, {
  currency: "IDR",
  totalRevenue: 170,
  paidCount: 2,
  byCategory: { books: 50, electronics: 120 },
  topOrderId: "o3",
});

// Edge case: empty / no qualifying orders
const emptyReport = buildSalesReport([], { minTotal: 100 });
assert.deepEqual(emptyReport, {
  currency: "USD",
  totalRevenue: 0,
  paidCount: 0,
  byCategory: {},
  topOrderId: null,
});

console.log("PASS: Lab 1 ES6+ immutable transformer verified.");
EOF
