#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/worker.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: worker.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const filePath = path.resolve(process.argv[2]);
const src = await fs.readFile(filePath, "utf8");
assert.ok(!/writeFileSync/.test(src), "Must not use blocking writeFileSync");

const { runSyncWorker } = await import(pathToFileURL(filePath).href);

const srv = http.createServer((req, res) => {
  if (req.url === "/ok") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ id: 1, ok: true }));
  } else {
    res.writeHead(503, { "Content-Type": "text/plain" });
    res.end("Service Unavailable");
  }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const outPath = path.join(os.tmpdir(), `mod1-lab3-${Date.now()}.json`);
const sharedCfg = { tags: ["core"] };

try {
  const out = await runSyncWorker([`${base}/ok`, `${base}/bad`], outPath, sharedCfg);
  assert.deepEqual(sharedCfg.tags, ["core"], "Must not mutate caller config.tags");
  assert.deepEqual(out.tags, ["core", "synced"]);
  assert.equal(out.results.length, 1);
  assert.equal(out.errors.length, 1);

  const onDisk = JSON.parse(await fs.readFile(outPath, "utf8"));
  assert.equal(onDisk.results.length, 1);
  assert.equal(onDisk.errors.length, 1);
} finally {
  srv.close();
  await fs.rm(outPath, { force: true });
}

console.log("PASS: Lab 3 production fire worker fixed.");
EOF
