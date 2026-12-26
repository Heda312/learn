# Reverse Proxy Isolation, Forwarding Headers & Upstream Timeout Failover

## 1. The Real-World Problem
During a traffic burst, one of two backend API containers wedged on a slow query. Because Nginx used its default 60-second `proxy_read_timeout`, incoming requests stacked up until all worker connections filled and the entire site went down. Worse, a bug in `/v1/` proxied requests back to `http://proxy:80/v1/`, causing an infinite self-routing loop, and an attacker bypassed IP rate limits simply by sending `X-Real-IP: 1.2.3.4` in every request.

## 2. How It Works Under the Hood
A Layer-7 reverse proxy terminates client HTTP connections on an external edge network and forwards sanitized requests over an isolated internal network (`internal: true`) to upstream pools:

1. **Dual-Network Isolation:** `proxy` attaches to `edge_net` (host-exposed port) AND `internal_net` (`internal: true`). Backends attach ONLY to `internal_net` with zero `ports:` published on the host.
2. **Exact Failure Semantics (`502` vs `504`):**
   - `502 Bad Gateway`: proxy failed to connect (`111 Connection refused`), backend crashed mid-response, or backend returned invalid HTTP.
   - `504 Gateway Timeout`: proxy connected, but the upstream failed to send headers/data before `proxy_read_timeout` expired (`110 Operation timed out`).
3. **Bounded Timeouts & Safe Failover:** Setting tight `proxy_connect_timeout` (e.g. `1s`) and `proxy_read_timeout` (e.g. `2s`) paired with `proxy_next_upstream error timeout http_502 http_503` fails over idempotent requests (`GET`/`HEAD`) to healthy replicas automatically—while deliberately NOT retrying non-idempotent `POST` mutations unless explicitly designed for idempotency.
4. **Trust Boundaries on Forwarding Headers:** An edge proxy MUST overwrite `X-Real-IP` with `$remote_addr` and `X-Forwarded-Proto` with `$scheme` (never copy untrusted client `$http_x_real_ip`), and append `$remote_addr` rather than trusting caller-forged `X-Forwarded-For` values.

```mermaid
sequenceDiagram
    participant Client as External Client
    participant Proxy as Nginx Edge Proxy
    participant B1 as api-flaky (internal_net)
    participant B2 as api-healthy (internal_net)
    Client->>Proxy: GET /api/catalog (forged X-Real-IP: 9.9.9.9)
    Note over Proxy: Overwrite X-Real-IP = $remote_addr; check limit_req
    Proxy->>B1: Forward request (proxy_read_timeout 2s)
    Note over B1: Stalls > 2s (timeout fires)
    Proxy->>B2: proxy_next_upstream failover (idempotent GET)
    B2-->>Proxy: 200 OK {"items":[...]}
    Proxy-->>Client: 200 OK
```

```step-through
{
  "title": "Upstream Timeout Failover & Header Sanitization in Nginx",
  "steps": [
    {
      "label": "1. Edge Admission & Body Cap",
      "state": "client_max_body_size 1m; limit_req zone=api_limit burst=5 nodelay",
      "note": "Requests exceeding 1 MB are rejected immediately with 413 Content Too Large, and request floods receive 429 Too Many Requests before touching backends."
    },
    {
      "label": "2. Header Sanitization",
      "state": "X-Real-IP overwritten from '9.9.9.9' -> '$remote_addr'; X-Forwarded-Proto -> '$scheme'",
      "note": "Backends can now trust X-Real-IP for audit logs because the edge proxy overwrote any client-injected header."
    },
    {
      "label": "3. Primary Upstream Stalls",
      "state": "upstream api-flaky:3000 hits proxy_read_timeout (2s)",
      "note": "Nginx aborts the hung upstream socket instead of blocking a worker for 60s and marks api-flaky temporarily failed."
    },
    {
      "label": "4. Safe Failover or Fast 504",
      "state": "GET retries api-healthy:3000 -> 200 OK (if all backends hang -> 504 Gateway Timeout)",
      "note": "Healthy sibling replica serves the GET seamlessly; if every replica hangs, Nginx returns 504 promptly within bounded latency."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Passive upstream failover (`max_fails` + `fail_timeout` + `proxy_next_upstream`)** requires zero external control plane and works out of the box in open-source Nginx, but the first request hitting a dead replica pays one connection/timeout penalty.
- **Never enable `proxy_next_upstream ... non_idempotent`** on mutation endpoints (`POST /charges`) without server-side idempotency keys, because a backend timeout after commit will cause Nginx to execute the charge twice on a second replica.
- **Trailing slash rules in `proxy_pass`:** `location /api/ { proxy_pass http://api:3000/; }` strips `/api/` before forwarding; omitting the trailing slash (`proxy_pass http://api:3000;`) forwards `/api/...` unchanged. Mixing them up causes silent `404`s.

## 4. Production Anti-Patterns
1. **Self-referencing `proxy_pass` routing loop:**
   ```nginx
   # Bad: sends /v1/ right back into Nginx itself until worker_connections exhausts
   location /v1/ {
     proxy_pass http://proxy:80/v1/;
   }

   # Good: forward directly to the internal backend upstream pool
   location /v1/ {
     proxy_pass http://api_pool/;
   }
   ```
2. **Blindly forwarding spoofable client IP headers:**
   ```nginx
   # Bad: trusts whatever X-Real-IP the attacker sent
   proxy_set_header X-Real-IP $http_x_real_ip;

   # Good: overwrite with the kernel-verified TCP peer address
   proxy_set_header X-Real-IP $remote_addr;
   proxy_set_header X-Forwarded-For $remote_addr;
   ```

## 5. Feynman Gate Prompt
Explain in 2-3 sentences the difference between a 502 Bad Gateway and a 504 Gateway Timeout at a reverse proxy, and why trusting client-supplied X-Forwarded-For or X-Real-IP headers blindly creates an IP spoofing vulnerability.
