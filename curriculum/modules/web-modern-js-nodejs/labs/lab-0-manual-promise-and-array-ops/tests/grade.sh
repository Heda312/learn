#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/primitives.mjs"

if [[ ! -f "${FILE}" ]]; then
  echo "FAIL: primitives.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const filePath = path.resolve(process.argv[2]);
const src = fs.readFileSync(filePath, "utf8");
assert.ok(!/\.map\s*\(|\.filter\s*\(|\.reduce\s*\(/.test(src), "Lab 0 must not call built-in .map/.filter/.reduce");

const { myMap, myFilter, myReduce, sleep, retryAsync } = await import(pathToFileURL(filePath).href);

const orig = [1, 2, 3, 4];
assert.deepEqual(myMap(orig, (x, i) => x * 10 + i), [10, 21, 32, 43]);
assert.deepEqual(orig, [1, 2, 3, 4], "myMap must not mutate input");

assert.deepEqual(myFilter(orig, (x) => x % 2 === 0), [2, 4]);
assert.equal(myReduce(orig, (acc, x) => acc + x, 0), 10);
assert.equal(myReduce([], (acc, x) => acc + x, 42), 42, "myReduce must handle empty array");

const t0 = Date.now();
await sleep(25);
assert.ok(Date.now() - t0 >= 20, "sleep(25) should wait at least ~20ms");

let attempts = 0;
const val = await retryAsync(async () => {
  attempts += 1;
  if (attempts < 3) throw new Error("transient");
  return "ok";
}, { retries: 3, delayMs: 5 });
assert.equal(val, "ok");
assert.equal(attempts, 3);

// Negative test: exhaust retries and surface final error
let failCount = 0;
await assert.rejects(
  () => retryAsync(async () => {
    failCount += 1;
    throw new Error(`boom-${failCount}`);
  }, { retries: 2, delayMs: 5 }),
  /boom-3/,
);

console.log("PASS: Lab 0 manual primitives & retryAsync verified.");
EOF
