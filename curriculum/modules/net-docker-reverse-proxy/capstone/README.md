# Mini Capstone: Dual-Network Reverse Proxy Gateway with Failover & Rate Limiting

Build a hardened Nginx + Docker Compose edge gateway fronting two internal API replicas (`api-1`, `api-2`).

## Acceptance Criteria (`docker-compose.yml` & `nginx.conf`)
1. **Dual-Network Isolation (`docker-compose.yml`):**
   - `proxy` joins `edge_net` (exposing `127.0.0.1:${PROXY_PORT:-8084}:80`) and `internal_net` (`internal: true`).
   - `api-1` and `api-2` join ONLY `internal_net` with zero host `ports:` published.
2. **Upstream Pool & Failover (`nginx.conf`):**
   - Define `upstream gateway_pool` with `api-1:3000 max_fails=1 fail_timeout=5s` and `api-2:3000 max_fails=1 fail_timeout=5s`.
   - Set `proxy_connect_timeout 1s;`, `proxy_read_timeout 2s;`, and `proxy_next_upstream error timeout http_502 http_503;`.
   - Stopping `api-1` must transparently fail over `/api/ping` traffic to `api-2` with `200 OK`.
3. **Edge Rate Limiting (`429 Too Many Requests`):**
   - Configure `limit_req_zone $binary_remote_addr zone=edge_rl:10m rate=2r/s;` with `limit_req_status 429;` and apply `limit_req zone=edge_rl burst=3 nodelay;` on `location /api/`.
   - Flooding `/api/ping` beyond burst must return `429`.
4. **Header Sanitization & Body Cap:**
   - Overwrite `X-Real-IP $remote_addr`, `X-Forwarded-For $remote_addr`, and `X-Forwarded-Proto $scheme`.
   - Enforce `client_max_body_size 1m;` (rejecting 1.5 MB uploads with `413`).
   - Expose `GET /healthz` returning `200 OK` without rate-limiting health checks.
