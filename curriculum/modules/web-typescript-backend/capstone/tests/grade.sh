#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
[[ -f "${SUBMISSION_DIR}/tsconfig.json" && -f "${SUBMISSION_DIR}/types.ts" && -f "${SUBMISSION_DIR}/exporter.mjs" ]] || {
  echo "FAIL: missing required capstone files"
  exit 1
}

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.resolve(process.argv[2]);
const tsconfig = JSON.parse(await fs.readFile(path.join(dir, "tsconfig.json"), "utf8"));
assert.equal(tsconfig.compilerOptions?.strict, true, "strict: true required");
assert.equal(tsconfig.compilerOptions?.noUncheckedIndexedAccess, true, "noUncheckedIndexedAccess: true required");

const typesSrc = await fs.readFile(path.join(dir, "types.ts"), "utf8");
assert.ok(!/:\s*any|<any>/.test(typesSrc), "types.ts must not contain any");
assert.ok(/Pick</.test(typesSrc), "types.ts must use Pick<>");
assert.ok(/ApiResult\s*<T/.test(typesSrc), "types.ts must define generic ApiResult<T>");

const { exportTypedPosts } = await import(pathToFileURL(path.join(dir, "exporter.mjs")).href);

const srv = http.createServer((req, res) => {
  if (req.url === "/ok") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify([{ id: 10, userId: 1, title: "TS Strict", body: "Generics make backend APIs safe and clean." }]));
  } else if (req.url === "/bad-shape") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ notAnArray: true }));
  } else {
    res.writeHead(500);
    res.end("boom");
  }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const outPath = path.join(os.tmpdir(), `mod2-cap-${Date.now()}.json`);

try {
  const okRes = await exportTypedPosts({ apiUrl: `${base}/ok`, outputPath: outPath, userId: 1 });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.data.items.length, 1);

  const badShape = await exportTypedPosts({ apiUrl: `${base}/bad-shape`, outputPath: outPath });
  assert.equal(badShape.ok, false);

  const badHttp = await exportTypedPosts({ apiUrl: `${base}/err`, outputPath: outPath });
  assert.equal(badHttp.ok, false);
} finally {
  srv.close();
  await fs.rm(outPath, { force: true });
}

console.log("PASS: Module 2 Capstone strict TypeScript migration verified.");
EOF
