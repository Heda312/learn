#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
PARSER_FILE="${SUBMISSION_DIR}/parser.mjs"

if [[ ! -f "${PARSER_FILE}" ]]; then
  echo "FAIL: parser.mjs not found in ${SUBMISSION_DIR}"
  exit 1
fi

node --input-type=module - "${PARSER_FILE}" <<'EOF'
import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const parserPath = path.resolve(process.argv[2]);
const { parseHttpRequest } = await import(pathToFileURL(parserPath).href);

// Happy path: lowercase header normalization + colon inside Host header value
const parsed = parseHttpRequest(
  "POST /items HTTP/1.1\r\nHost: localhost:3000\r\nContent-Type: application/json\r\nContent-Length: 11\r\n\r\n{\"ok\":true}",
);
assert.equal(parsed.method, "POST");
assert.equal(parsed.path, "/items");
assert.equal(parsed.version, "HTTP/1.1");
assert.equal(parsed.headers["host"], "localhost:3000");
assert.equal(parsed.body, "{\"ok\":true}");

// Negative edge case: missing header terminator must throw
assert.throws(
  () => parseHttpRequest("GET /broken HTTP/1.1\r\nHost: localhost"),
  /./,
  "Expected malformed request without CRLFCRLF to throw",
);

console.log("PASS: lab-0-raw-http-parser passed all positive and negative checks.");
EOF
