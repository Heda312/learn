#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/exporter.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: exporter.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { exportFilteredPosts } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const posts = [
  { id: 1, userId: 2, title: "Node Event Loop", body: "Understanding non-blocking async I/O in JavaScript runtimes." },
  { id: 2, userId: 2, title: "CSS Grid", body: "Building responsive layouts with grid areas." },
  { id: 3, userId: 5, title: "Node Streams", body: "Handling backpressure in Node.js pipelines." },
];

const srv = http.createServer((req, res) => {
  if (req.url === "/posts") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(posts));
  } else {
    res.writeHead(500);
    res.end("Server Error");
  }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const outPath = path.join(os.tmpdir(), `mod1-cap-${Date.now()}.json`);

try {
  const report = await exportFilteredPosts({
    apiUrl: `${base}/posts`,
    outputPath: outPath,
    userId: 2,
    keyword: "node",
  });
  assert.equal(report.totalFetched, 3);
  assert.equal(report.totalExported, 1);
  assert.equal(report.items[0].id, 1);
  assert.equal(report.items[0].preview.length, 40);

  const saved = JSON.parse(await fs.readFile(outPath, "utf8"));
  assert.equal(saved.totalExported, 1);

  // Negative test: HTTP 500 must reject cleanly
  await assert.rejects(() => exportFilteredPosts({ apiUrl: `${base}/boom`, outputPath: outPath }));
  // Negative test: missing apiUrl must reject
  await assert.rejects(() => exportFilteredPosts({ apiUrl: "", outputPath: outPath }));
} finally {
  srv.close();
  await fs.rm(outPath, { force: true });
}

console.log("PASS: Module 1 Capstone CLI exporter verified.");
EOF
