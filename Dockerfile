# ==============================================================================
# Stage 1: Builder (Debian/glibc for clean better-sqlite3 Linux native bindings)
# ==============================================================================
FROM node:22-slim AS builder

WORKDIR /build

# Build toolchain kept in builder stage only as fallback if better-sqlite3 ever
# lacks a prebuilt N-API binary for the target Linux architecture.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates g++ make python3 \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@10

# Copy workspace manifests first for optimal Docker layer caching.
# apps/vscode-ext/package.json is included solely to satisfy pnpm-lock.yaml importer checks;
# apps/vscode-ext is neither installed, built, nor bundled into the runtime image.
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/validator/package.json ./packages/validator/package.json
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY apps/vscode-ext/package.json ./apps/vscode-ext/package.json

RUN pnpm install --frozen-lockfile \
  --filter . \
  --filter @learnforge/shared \
  --filter @learnforge/web \
  --filter @learnforge/server

# Copy source code for shared, web, and server only (never apps/vscode-ext)
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web
COPY apps/server ./apps/server

# Build @learnforge/shared -> @learnforge/web -> @learnforge/server
RUN pnpm --filter @learnforge/shared build \
  && pnpm --filter @learnforge/web build \
  && pnpm --filter @learnforge/server build

# Create isolated production deployment of @learnforge/server (prod deps only, no devDeps or vscode-ext).
# Explicitly copy compiled dist/ trees because root .gitignore lists dist/, which npm-packlist omits during deploy.
RUN pnpm --filter @learnforge/server --prod deploy --legacy /prod/server \
  && rm -rf /prod/server/dist /prod/server/node_modules/@learnforge/shared/dist \
  && cp -a /build/apps/server/dist /prod/server/dist \
  && cp -a /build/packages/shared/dist /prod/server/node_modules/@learnforge/shared/dist

# Ensure better-sqlite3 native Linux .node addon loads (uses bundled glibc prebuild on x64/arm64;
# falls back to node-gyp source build if building on an architecture without a prebuild).
RUN cd /prod/server \
  && (node --input-type=module -e 'import Database from "better-sqlite3"; const db = new Database(":memory:"); const r = db.prepare("SELECT 1 AS ok").get(); if (!r || r.ok !== 1) process.exit(1); db.close();' \
    || (cd node_modules/better-sqlite3 && npx --yes node-gyp@13 rebuild --release --force_build=1))

# ==============================================================================
# Stage 2: Production Runtime (Single-container Fastify API + WS Hub + Web SPA)
# ==============================================================================
FROM node:22-slim AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/db/learnforge.db \
    CURRICULUM_DIR=/data/curriculum-repo/curriculum \
    WEB_DIST_DIR=/app/public

WORKDIR /app

# Runtime OS packages:
# - git + ca-certificates: POST /api/curriculum/sync (`git pull --ff-only` over HTTPS)
# - curl: container healthcheck against http://localhost:3000/api/health
# - gosu: fix bind-mount ownership on /data/* at startup and drop privileges to non-root `node` user
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl git gosu \
  && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory '*' \
  && gosu node git config --global --add safe.directory '*'

# Pre-create persistent volume mount targets owned by non-root `node` user
RUN mkdir -p /data/db /data/curriculum-repo /app/public /app/curriculum-seed \
  && chown -R node:node /data /app

# Copy production server bundle, built Vite SPA -> ./public, and fallback curriculum seed
COPY --chown=node:node --from=builder /prod/server ./
COPY --chown=node:node --from=builder /build/apps/web/dist ./public
COPY --chown=node:node curriculum ./curriculum-seed

# Write LF-clean POSIX entrypoint that seeds empty curriculum volume on first boot,
# ensures /data/db and /data/curriculum-repo permissions for bind mounts, and drops to `node`.
RUN printf '%s\n' \
  '#!/bin/sh' \
  'set -eu' \
  '' \
  'DB_FILE="${DB_PATH:-/data/db/learnforge.db}"' \
  'DB_DIR="$(dirname "$DB_FILE")"' \
  'TARGET_CURRICULUM_DIR="${CURRICULUM_DIR:-/data/curriculum-repo/curriculum}"' \
  '' \
  'mkdir -p "$DB_DIR"' \
  '' \
  'if [ ! -d "$TARGET_CURRICULUM_DIR/paths" ] || [ ! -d "$TARGET_CURRICULUM_DIR/modules" ]; then' \
  '  if [ -d "/app/curriculum-seed/paths" ] && [ -d "/app/curriculum-seed/modules" ]; then' \
  '    mkdir -p "$TARGET_CURRICULUM_DIR"' \
  '    cp -a /app/curriculum-seed/. "$TARGET_CURRICULUM_DIR/"' \
  '  fi' \
  'fi' \
  '' \
  'if [ "$(id -u)" = "0" ]; then' \
  '  chown -R node:node "$DB_DIR" 2>/dev/null || true' \
  '  if [ -d "/data/curriculum-repo" ]; then' \
  '    chown -R node:node /data/curriculum-repo 2>/dev/null || true' \
  '  fi' \
  '  chown -R node:node "$TARGET_CURRICULUM_DIR" 2>/dev/null || true' \
  '  exec gosu node "$@"' \
  'fi' \
  '' \
  'exec "$@"' \
  > /usr/local/bin/docker-entrypoint.sh \
  && chmod +x /usr/local/bin/docker-entrypoint.sh

# Build-time smoke gate inside final runtime stage as non-root `node` user:
# verifies better-sqlite3 native .node binding (WAL mode), Fastify /api/health, and /app/public SPA serving.
RUN gosu node node --input-type=module -e 'import fs from "node:fs"; import Database from "better-sqlite3"; import { buildApp } from "./dist/app.js"; const p = "/tmp/lf-verify.db"; const db = new Database(p); db.pragma("journal_mode = WAL"); const r = db.prepare("SELECT 1 AS ok").get(); if (!r || r.ok !== 1) process.exit(1); db.close(); fs.rmSync(p, { force: true }); fs.rmSync(p + "-wal", { force: true }); fs.rmSync(p + "-shm", { force: true }); const app = await buildApp({ authToken: "verify-token", dbPath: ":memory:", curriculumDir: "/app/curriculum-seed", staticDir: "/app/public", serveStatic: true }); const h = await app.inject({ method: "GET", url: "/api/health" }); const s = await app.inject({ method: "GET", url: "/" }); await app.close(); if (h.statusCode !== 200 || s.statusCode !== 200 || !s.body.includes("id=\"root\"")) process.exit(1); console.log("LearnForge runtime image verification passed");'

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://localhost:3000/api/health >/dev/null || exit 1

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
