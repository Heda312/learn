# Case 1 (Clean Build): Dual-Network Docker Isolation & Nginx Reverse Proxy

Build a clean dual-network Compose topology where Nginx (`proxy`) terminates edge HTTP traffic on `edge_net` and forwards `/api/` requests over an isolated `internal_net` (`internal: true`) to `api-backend`.

## Requirements (`docker-compose.yml` & `nginx.conf`)
1. **`docker-compose.yml`:**
   - Define `edge_net` (`driver: bridge`) and `internal_net` (`driver: bridge`, `internal: true`).
   - Attach `proxy` (`nginx:1.27-alpine`) to BOTH `edge_net` and `internal_net`, publishing `${PROXY_PORT:-8081}:80` and mounting `./nginx.conf:/etc/nginx/conf.d/default.conf:ro`.
   - Attach `api-backend` (`node:22-alpine`) ONLY to `internal_net` with **NO host `ports:`** published.
2. **`nginx.conf`:**
   - `GET /healthz` returns `200 OK` with `ok` directly from Nginx.
   - `location /api/` strips the `/api/` prefix (`proxy_pass http://api-backend:3000/;`) so `/api/items` reaches `/items` on `api-backend`.
   - Unmatched paths (e.g. `/internal-metrics`) return `404`.
