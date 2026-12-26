#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
SERVER_FILE="${SUBMISSION_DIR}/server.mjs"

if [[ ! -f "${SERVER_FILE}" ]]; then
  echo "FAIL: server.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --input-type=module - "${SERVER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

const serverPath = path.resolve(process.argv[2]);
const sourceCode = fs.readFileSync(serverPath, "utf8");
assert.ok(
  !/from\s+["']node:http["']|from\s+["']http["']|require\(["'](?:node:)?http["']\)/.test(sourceCode),
  "Lab 0 must be built on node:net without importing node:http",
);

const { createRawHttpServer } = await import(pathToFileURL(serverPath).href);
assert.equal(typeof createRawHttpServer, "function", "Expected named export createRawHttpServer");

const routes = [
  {
    method: "GET",
    pattern: "/health",
    handler: () => ({ status: 200, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ok: true }) }),
  },
  {
    method: "GET",
    pattern: "/users/:id",
    handler: (req) => ({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: req.params.id, role: req.query.role ?? null, host: req.headers.host }),
    }),
  },
  {
    method: "POST",
    pattern: "/echo",
    handler: (req) => ({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: req.body,
    }),
  },
];

const server = createRawHttpServer(routes, { maxHeaderBytes: 2048, maxBodyBytes: 128 });
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();

function readResponses(socket, expectedCount) {
  return new Promise((resolve, reject) => {
    let buf = Buffer.alloc(0);
    const parsed = [];
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${expectedCount} HTTP response(s)`)), 4000);

    function tryParse() {
      while (true) {
        const idx = buf.indexOf("\r\n\r\n");
        if (idx === -1) break;
        const headText = buf.subarray(0, idx).toString("utf8");
        const lines = headText.split("\r\n");
        const statusLine = lines[0];
        const statusCode = Number(statusLine.split(" ")[1]);
        const headers = {};
        for (const line of lines.slice(1)) {
          const sep = line.indexOf(":");
          if (sep !== -1) headers[line.slice(0, sep).trim().toLowerCase()] = line.slice(sep + 1).trim();
        }
        const len = Number(headers["content-length"] ?? 0);
        if (buf.length < idx + 4 + len) break;
        const body = buf.subarray(idx + 4, idx + 4 + len).toString("utf8");
        buf = buf.subarray(idx + 4 + len);
        parsed.push({ statusCode, headers, body });
        if (parsed.length >= expectedCount) {
          clearTimeout(timer);
          socket.end();
          resolve(parsed);
          return;
        }
      }
    }

    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      tryParse();
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

try {
  // 1. Fragmented multi-byte UTF-8 POST across 3 TCP chunks
  const utf8Body = JSON.stringify({ city: "Zürich", note: "café 🚀" });
  const utf8Bytes = Buffer.byteLength(utf8Body, "utf8");
  const rawReq = `POST /echo HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\ncontent-length: ${utf8Bytes}\r\n\r\n${utf8Body}`;
  const s1 = net.connect(port, "127.0.0.1");
  const p1 = readResponses(s1, 1);
  s1.write(rawReq.slice(0, 18));
  await new Promise((r) => setTimeout(r, 25));
  s1.write(rawReq.slice(18, 48));
  await new Promise((r) => setTimeout(r, 25));
  s1.write(rawReq.slice(48));
  const [r1] = await p1;
  assert.equal(r1.statusCode, 200, "Expected 200 on fragmented UTF-8 POST");
  assert.equal(r1.body, utf8Body, "UTF-8 payload was truncated or corrupted");
  assert.equal(Number(r1.headers["content-length"]), utf8Bytes, "Response Content-Length must equal UTF-8 byte length");

  // 2. Two keep-alive pipelined requests coalesced into a SINGLE write() + :param + query + Host with port colon
  const s2 = net.connect(port, "127.0.0.1");
  const p2 = readResponses(s2, 2);
  s2.write(
    `GET /users/u-42?role=admin HTTP/1.1\r\nHost: api.local:3000\r\n\r\n` +
    `GET /health HTTP/1.1\r\nHost: api.local:3000\r\nConnection: close\r\n\r\n`,
  );
  const [r2a, r2b] = await p2;
  assert.equal(r2a.statusCode, 200);
  assert.deepEqual(JSON.parse(r2a.body), { id: "u-42", role: "admin", host: "api.local:3000" });
  assert.equal(r2b.statusCode, 200);
  assert.deepEqual(JSON.parse(r2b.body), { ok: true });

  // 3. Negative test: 405 Method Not Allowed with Allow header vs 404 Not Found
  const s3 = net.connect(port, "127.0.0.1");
  const p3 = readResponses(s3, 1);
  s3.write(`DELETE /users/u-42 HTTP/1.1\r\nHost: api.local\r\nConnection: close\r\n\r\n`);
  const [r3] = await p3;
  assert.equal(r3.statusCode, 405, "Expected 405 Method Not Allowed for unsupported method on matching route");
  assert.ok((r3.headers.allow ?? "").toUpperCase().includes("GET"), "405 response must include Allow: GET");

  // 4. Negative test: 413 Content Too Large when Content-Length > maxBodyBytes (128)
  const s4 = net.connect(port, "127.0.0.1");
  const p4 = readResponses(s4, 1);
  s4.write(`POST /echo HTTP/1.1\r\nHost: api.local\r\nContent-Length: 500\r\n\r\n${"x".repeat(500)}`);
  const [r4] = await p4;
  assert.equal(r4.statusCode, 413, "Expected 413 Content Too Large when Content-Length exceeds maxBodyBytes");

  // 5. Negative test: 400 Bad Request for malformed Content-Length
  const s5 = net.connect(port, "127.0.0.1");
  const p5 = readResponses(s5, 1);
  s5.write(`POST /echo HTTP/1.1\r\nHost: api.local\r\nContent-Length: -5\r\n\r\n`);
  const [r5] = await p5;
  assert.equal(r5.statusCode, 400, "Expected 400 Bad Request for negative Content-Length");

  console.log("PASS: lab-0-tcp-http-router passed all framing, keep-alive, routing, and negative checks.");
} finally {
  server.close();
}
EOF
