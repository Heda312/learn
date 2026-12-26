# Mini Capstone: Dual-Network Reverse Proxy Gateway dengan Failover & Rate Limiting

Bangun edge gateway Nginx + Docker Compose yang ter-harden di depan dua replika API internal (`api-1`, `api-2`).

## Kriteria Penerimaan (`docker-compose.yml` & `nginx.conf`)
1. **Isolasi Dual-Network (`docker-compose.yml`):**
   - `proxy` bergabung ke `edge_net` (mengekspos `127.0.0.1:${PROXY_PORT:-8084}:80`) dan `internal_net` (`internal: true`).
   - `api-1` dan `api-2` bergabung HANYA ke `internal_net` tanpa satu pun host `ports:` dipublikasikan.
2. **Pool Upstream & Failover (`nginx.conf`):**
   - Definisikan `upstream gateway_pool` dengan `api-1:3000 max_fails=1 fail_timeout=5s` dan `api-2:3000 max_fails=1 fail_timeout=5s`.
   - Setel `proxy_connect_timeout 1s;`, `proxy_read_timeout 2s;`, dan `proxy_next_upstream error timeout http_502 http_503;`.
   - Menghentikan `api-1` harus melakukan failover trafik `/api/ping` secara transparan ke `api-2` dengan respons `200 OK`.
3. **Edge Rate Limiting (`429 Too Many Requests`):**
   - Konfigurasikan `limit_req_zone $binary_remote_addr zone=edge_rl:10m rate=2r/s;` dengan `limit_req_status 429;` dan terapkan `limit_req zone=edge_rl burst=3 nodelay;` pada `location /api/`.
   - Membanjiri `/api/ping` melebihi burst harus mengembalikan `429`.
4. **Sanitasi Header & Batas Body:**
   - Timpa `X-Real-IP $remote_addr`, `X-Forwarded-For $remote_addr`, dan `X-Forwarded-Proto $scheme`.
   - Tegakkan `client_max_body_size 1m;` (menolak unggahan 1,5 MB dengan `413`).
   - Ekspos `GET /healthz` yang mengembalikan `200 OK` tanpa menerapkan rate limit pada health check.
