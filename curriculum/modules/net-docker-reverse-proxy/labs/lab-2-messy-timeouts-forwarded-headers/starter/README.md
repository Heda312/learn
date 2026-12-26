# Case 2 (Messy Reality): Upstream Timeouts, Failover Retries & Safe Forwarded Headers

Production backends stall, return intermittent `502`/`503` responses, and external clients try to spoof `X-Real-IP` and upload oversized payloads.

## Topology (`docker-compose.yml`)
- `api-flaky` (`MODE=flaky`): returns `503` on `/flaky` and stalls for 15 seconds on `/hang`.
- `api-healthy` (`MODE=healthy`): responds immediately with `200 OK` on `/flaky` and `/whoami`, and also stalls for 15 seconds on `/hang` (simulating a full upstream outage).

## Requirements (`nginx.conf`)
Configure Nginx in `nginx.conf`:
1. Define an `upstream api_pool` containing `server api-flaky:3000 max_fails=1 fail_timeout=5s;` and `server api-healthy:3000;`.
2. Enforce `client_max_body_size 1m;` so oversized uploads return `413 Content Too Large`.
3. Under `location /api/`:
   - Forward to `http://api_pool/;`.
   - Set tight timeouts: `proxy_connect_timeout 1s;`, `proxy_read_timeout 2s;`, `proxy_send_timeout 2s;`.
   - Configure `proxy_next_upstream error timeout http_502 http_503;` and `proxy_next_upstream_tries 2;` (do NOT include `non_idempotent`).
   - Sanitize headers: overwrite `X-Real-IP` with `$remote_addr`, `X-Forwarded-For` with `$remote_addr`, `X-Forwarded-Proto` with `$scheme`, and pass `Host $host`.
