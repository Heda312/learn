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
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

const serverPath = path.resolve(process.argv[2]);
const { createHttpServer } = await import(pathToFileURL(serverPath).href);

const server = createHttpServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const port = typeof address === "object" && address ? address.port : 0;

function sendRaw(chunks) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
      chunks.forEach((chunk, idx) => {
        setTimeout(() => socket.write(chunk), idx * 15);
      });
    });
    const received = [];
    socket.on("data", (d) => received.push(d));
    socket.on("end", () => resolve(Buffer.concat(received).toString("utf8")));
    socket.on("error", reject);
  });
}

try {
  // Positive test: fragmented GET /health
  const healthRes = await sendRaw(["GET /hea", "lth HTTP/1.1\r\nHost: local", "host\r\nConnection: close\r\n\r\n"]);
  assert.match(healthRes, /^HTTP\/1\.1 200 /);
  assert.match(healthRes, /\{"status":"ok"\}/);

  // Negative edge case: oversized Content-Length must return 413
  const largeRes = await sendRaw([
    "POST /echo HTTP/1.1\r\nHost: localhost\r\nContent-Length: 99999999\r\nConnection: close\r\n\r\n",
  ]);
  assert.match(largeRes, /^HTTP\/1\.1 413 /);

  console.log("PASS: capstone-framing-safe-server passed all checks.");
} finally {
  server.close();
}
EOF
