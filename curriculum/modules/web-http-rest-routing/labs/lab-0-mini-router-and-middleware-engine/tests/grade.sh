#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
FILE="${SUBMISSION_DIR}/miniApp.mjs"
[[ -f "${FILE}" ]] || { echo "FAIL: miniApp.mjs missing"; exit 1; }

node --input-type=module - "${FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { createMiniApp } = await import(pathToFileURL(path.resolve(process.argv[2])).href);

const app = createMiniApp();
const trace = [];
app.use((req, res, next) => { trace.push("mw1"); next(); });
app.use((req, res, next) => {
  if (req.headers["x-block"] === "1") {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Blocked" }));
    return;
  }
  trace.push("mw2");
  next();
});
app.route("GET", "/users/:id", (req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ id: req.params.id, role: req.query.role ?? null }));
});

const srv = app.createServer();
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;

try {
  const r1 = await fetch(`${base}/users/42?role=admin`);
  assert.equal(r1.status, 200);
  assert.deepEqual(await r1.json(), { id: "42", role: "admin" });
  assert.deepEqual(trace, ["mw1", "mw2"]);

  // Short-circuit test
  const r2 = await fetch(`${base}/users/42`, { headers: { "x-block": "1" } });
  assert.equal(r2.status, 403);

  // 404 test
  const r3 = await fetch(`${base}/unknown`);
  assert.equal(r3.status, 404);
} finally {
  srv.close();
}

console.log("PASS: Lab 0 mini router & middleware engine verified.");
EOF
