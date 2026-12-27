# Case 2 (Messy Reality): Liveness/Readiness Probes & Graceful Shutdown

Implement `createManagedServer({ checkDb, closeDb })` in `lifecycle.mjs` returning `{ server, shutdown }`:
- `GET /health/live` -> ALWAYS `200 OK` `{ status: "alive" }`.
- `GET /health/ready` -> returns `503` if `isShuttingDown` is true OR `await checkDb()` returns `false`/throws; otherwise `200` `{ status: "ready" }`.
- `shutdown()` -> sets `isShuttingDown = true`, stops accepting new connections via `server.close()`, waits for in-flight requests to complete, then calls `await closeDb()` once.
