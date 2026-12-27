#!/usr/bin/env bash
set -euo pipefail

SUBMISSION_DIR="${1:?Usage: bash grade.sh <submission_dir>}"
for f in Dockerfile .dockerignore docker-compose.yml; do
  [[ -f "${SUBMISSION_DIR}/${f}" ]] || { echo "FAIL: missing ${f}"; exit 1; }
done

node --input-type=module - "${SUBMISSION_DIR}" <<'EOF'
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2]);
const df = fs.readFileSync(path.join(dir, "Dockerfile"), "utf8");
const di = fs.readFileSync(path.join(dir, ".dockerignore"), "utf8");
const dc = fs.readFileSync(path.join(dir, "docker-compose.yml"), "utf8");

// Dockerfile checks
assert.ok((df.match(/^FROM\s+/gim) ?? []).length >= 2, "Must use multi-stage build (>= 2 FROM statements)");
assert.ok(!/super_hardcoded_secret|JWT_SECRET\s*=/.test(df), "Must not hardcode JWT_SECRET in Dockerfile");
const copyPkgIdx = df.search(/COPY\s+package/i);
const copyAllIdx = df.search(/COPY\s+\.\s+\./i);
assert.ok(copyPkgIdx !== -1 && (copyAllIdx === -1 || copyPkgIdx < copyAllIdx), "COPY package*.json must come before COPY . .");
assert.ok(/USER\s+node/i.test(df), "Must run as non-root USER node");
assert.ok(/HEALTHCHECK\s+/i.test(df), "Must define HEALTHCHECK");
assert.ok(/CMD\s+\[\s*"node"/i.test(df), "Must use exec-form CMD ["node", ...]");

// .dockerignore checks
for (const entry of ["node_modules", ".env", ".git"]) {
  assert.ok(di.includes(entry), `.dockerignore must exclude ${entry}`);
}

// docker-compose checks
assert.ok(!/5432:5432/.test(dc), "Must not expose Postgres 5432 publicly in production compose");
assert.ok(!/hardcoded_db_password/.test(dc), "Must not hardcode DB password");
assert.ok(/restart:\s*(unless-stopped|always)/.test(dc), "Must configure restart: unless-stopped");

console.log("PASS: Lab 3 hardened Dockerfile, .dockerignore & docker-compose.yml verified.");
EOF
