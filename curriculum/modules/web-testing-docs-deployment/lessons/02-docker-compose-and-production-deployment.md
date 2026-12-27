# Docker Multi-Stage Builds, Docker Compose & Graceful Shutdown

## 1. The Real-World Problem
"Works on my machine!"—until you deploy to a Linux VPS with a different Node version, missing `.env` variables, or a container running as `root` that crashes mid-request every time you deploy a new version.

## 2. How It Works Under the Hood
**Simple Analogy (Standardized Cargo Container):**
**Docker** packs your exact Node.js runtime, dependencies, and compiled app into a sealed **shipping container** (`Dockerfile`). Whether you run it on your laptop, a homelab Ubuntu server, Railway, Fly.io, or AWS, it behaves identically 24/7!
- **Multi-Stage Build**: Stage 1 (`builder`) compiles TypeScript; Stage 2 (`runtime`) copies ONLY `dist/` + production dependencies -> image shrinks from 1 GB to ~120 MB!
- **Layer Caching**: `COPY package*.json ./` -> `RUN npm ci` -> `COPY . .` means code edits rebuild in 2 seconds instead of 2 minutes.
- **Hardening**: Add `.dockerignore` (exclude `.env`, `node_modules`, `.git`), switch to `USER node` (non-root), add `HEALTHCHECK`, and keep Postgres private inside Docker's internal network in `docker-compose.yml` with `restart: unless-stopped`.
- **Health Probes & Graceful Shutdown**:
  - `GET /health/live` -> `200` if process is alive.
  - `GET /health/ready` -> `200` only if DB is reachable & server is not shutting down (`503` otherwise).
  - On `SIGTERM`, flip readiness to `false`, call `server.close()` to drain active requests, close DB pool, then exit `0`.

```mermaid
flowchart LR
    B["Stage 1: builder
node:20-alpine
npm ci + tsc build"] -- "COPY --from=builder /app/dist" --> R["Stage 2: runtime
node:20-alpine
npm ci --omit=dev
USER node + HEALTHCHECK"]
    R --> DC["Docker Compose
api (port 3000) <-> db (private network)
restart: unless-stopped"]
```

```step-through
{
  "title": "Zero-Downtime Rolling Deploy with Graceful Shutdown",
  "steps": [
    {
      "label": "1. Orchestrator Sends SIGTERM",
      "state": "process.on('SIGTERM', shutdown)",
      "note": "Docker gives the container a grace period (default 10s) before force-killing with SIGKILL."
    },
    {
      "label": "2. Flip Readiness Probe to 503",
      "state": "isShuttingDown = true -> GET /health/ready returns 503",
      "note": "Load balancer stops routing new user requests to this dying container."
    },
    {
      "label": "3. Drain In-Flight Requests & Close DB",
      "state": "server.close(() => db.close().then(() => process.exit(0)))",
      "note": "Every active checkout/task request finishes cleanly with zero 502 errors!"
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use Docker Compose** for single-server VPS / homelab deployments (API + Postgres + Reverse Proxy) — simple, reproducible, 24/7 with `restart: unless-stopped`.
- **Do NOT bake secrets into `Dockerfile` `ENV` lines**; always pass secrets at runtime via `env_file` or platform secret managers.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Running `CMD ["npm", "start"]` as `root`**
`npm` swallows `SIGTERM` signals in many setups, causing 10-second hangs before SIGKILL! Prefer exec-form `CMD ["node", "dist/server.js"]` as `USER node`.

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why a production Dockerfile copies package.json before copying application source code, uses a non-root USER, and handles SIGTERM gracefully.
