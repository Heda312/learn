#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/sync.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: sync.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { parseEnvText, syncSources } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const env = parseEnvText("# comment

API_KEY="secret_123"
PORT=3000
MODE='prod'
");
assert.deepEqual(env, { API_KEY: "secret_123", PORT: "3000", MODE: "prod" });

const srv = http.createServer((req, res) => {
  if (req.url === "/good") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify([{ id: "u1", name: "Ana" }, { id: "", name: "Bad" }, { name: "NoId" }]));
  } else if (req.url === "/fail") {
    res.writeHead(500);
    res.end("Internal Error");
  } else if (req.url === "/slow") {
    setTimeout(() => { res.writeHead(200); res.end("[]"); }, 1000);
  }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const outPath = path.join(os.tmpdir(), `mod1-lab2-${Date.now()}.json`);

try {
  const result = await syncSources([`${base}/good`, `${base}/fail`, `${base}/slow`], outPath, { timeoutMs: 150 });
  assert.equal(result.succeeded, 1);
  assert.equal(result.failed, 2);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].id, "u1");

  const saved = JSON.parse(await fs.readFile(outPath, "utf8"));
  assert.equal(saved.items.length, 1);
  assert.equal(saved.failed, 2);
} finally {
  srv.close();
  await fs.rm(outPath, { force: true });
}

console.log("PASS: Lab 2 messy async .env & partial failure sync verified.");
EOF
