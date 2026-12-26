# Case 3 (Production Fire): 502 Bad Gateway & Infinite Proxy Routing Loop Outage

## Incident Summary
After a deployment migrating endpoints from `/api/` to `/v1/`, both `/api/status` and `/v1/status` are returning `502 Bad Gateway` and Nginx workers are exhausting connections. Inspect `incident.log`, `docker-compose.yml`, `nginx.conf`, and `backend/server.js` to diagnose and fix **all 4 infrastructure bugs**:

1. `proxy` and `api-backend` are placed on disconnected Docker networks (`proxy` on `edge_net` only, `api-backend` on `internal_net`).
2. `backend/server.js` binds to `127.0.0.1` instead of `0.0.0.0` (refusing bridge traffic with `111 Connection refused`).
3. `nginx.conf` proxies `/api/` to `http://127.0.0.1:3000/` instead of the Compose service `http://api-backend:3000/`.
4. `nginx.conf` proxies `/v1/` back to `http://proxy:80/v1/`, causing an infinite self-routing loop.

## Acceptance Criteria
- `GET /api/status` returns `200 OK` JSON from `api-backend`.
- `GET /v1/status` returns `200 OK` JSON from `api-backend` with zero routing loops.
- `api-backend` remains isolated on `internal_net` (`internal: true`) with NO published host ports.
- Unknown paths under `/v1/missing` return `404` cleanly (not `502` or `500`).
