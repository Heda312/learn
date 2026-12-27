# Reverse Proxy Isolation, Forwarding Headers & Upstream Timeout Failover

## 1. Masalah di Dunia Nyata
Saat terjadi lonjakan trafik, salah satu dari dua kontainer API backend macet pada query lambat. Karena Nginx memakai `proxy_read_timeout` default 60 detik, request yang masuk menumpuk hingga seluruh worker connection penuh dan keseluruhan situs tumbang. Lebih parah lagi, sebuah bug di `/v1/` meneruskan request kembali ke `http://proxy:80/v1/`, memicu infinite self-routing loop, dan penyerang mem-bypass rate limit IP hanya dengan mengirim header `X-Real-IP: 1.2.3.4` pada setiap request.

## 2. Cara Kerja di Balik Layar
Reverse proxy Layer-7 mengakhiri koneksi HTTP klien pada jaringan edge eksternal dan meneruskan request yang sudah disanitasi melalui jaringan internal terisolasi (`internal: true`) ke pool upstream:

1. **Isolasi Dual-Network:** `proxy` terhubung ke `edge_net` (port yang diekspos di host) DAN `internal_net` (`internal: true`). Backend terhubung HANYA ke `internal_net` tanpa satu pun `ports:` dipublikasikan di host.
2. **Semantik Kegagalan yang Tepat (`502` vs `504`):**
   - `502 Bad Gateway`: proxy gagal terhubung (`111 Connection refused`), backend crash di tengah respons, atau backend mengembalikan HTTP tidak valid.
   - `504 Gateway Timeout`: proxy berhasil terhubung, tetapi upstream gagal mengirim header/data sebelum `proxy_read_timeout` habis (`110 Operation timed out`).
3. **Timeout Terbatas & Failover Aman:** Mengatur `proxy_connect_timeout` yang ketat (misalnya `1s`) dan `proxy_read_timeout` (misalnya `2s`) dipasangkan dengan `proxy_next_upstream error timeout http_502 http_503` melakukan failover otomatis untuk request idempotent (`GET`/`HEAD`) ke replika sehat—sambil secara sadar TIDAK me-retry mutasi `POST` yang non-idempotent kecuali dirancang khusus untuk idempotency.
4. **Batas Kepercayaan pada Forwarding Header:** Edge proxy WAJIB menimpa `X-Real-IP` dengan `$remote_addr` dan `X-Forwarded-Proto` dengan `$scheme` (jangan pernah menyalin `$http_x_real_ip` klien yang tidak tepercaya), serta menambahkan `$remote_addr` alih-alih mempercayai nilai `X-Forwarded-For` yang dipalsukan pemanggil.

```mermaid
sequenceDiagram
    participant Client as Klien Eksternal
    participant Proxy as Nginx Edge Proxy
    participant B1 as api-flaky (internal_net)
    participant B2 as api-healthy (internal_net)
    Client->>Proxy: GET /api/catalog (X-Real-IP palsu: 9.9.9.9)
    Note over Proxy: Timpa X-Real-IP = $remote_addr; cek limit_req
    Proxy->>B1: Teruskan request (proxy_read_timeout 2s)
    Note over B1: Macet > 2s (timeout terpicu)
    Proxy->>B2: failover proxy_next_upstream (GET idempotent)
    B2-->>Proxy: 200 OK {"items":[...]}
    Proxy-->>Client: 200 OK
```

```step-through
{
  "title": "Failover Timeout Upstream & Sanitasi Header di Nginx",
  "steps": [
    {
      "label": "1. Edge Admission & Batas Body",
      "state": "client_max_body_size 1m; limit_req zone=api_limit burst=5 nodelay",
      "note": "Request melebihi 1 MB langsung ditolak dengan 413 Content Too Large, dan banjir request mendapat 429 Too Many Requests sebelum menyentuh backend."
    },
    {
      "label": "2. Sanitasi Header",
      "state": "X-Real-IP ditimpa dari '9.9.9.9' -> '$remote_addr'; X-Forwarded-Proto -> '$scheme'",
      "note": "Backend kini dapat mempercayai X-Real-IP untuk log audit karena edge proxy telah menimpa header apa pun yang disuntikkan klien."
    },
    {
      "label": "3. Upstream Utama Macet",
      "state": "upstream api-flaky:3000 mengenai proxy_read_timeout (2s)",
      "note": "Nginx memutus socket upstream yang menggantung alih-alih memblokir worker selama 60 detik dan menandai api-flaky gagal sementara."
    },
    {
      "label": "4. Failover Aman atau 504 Cepat",
      "state": "GET melakukan retry ke api-healthy:3000 -> 200 OK (jika semua backend macet -> 504 Gateway Timeout)",
      "note": "Replika sehat melayani GET secara mulus; jika semua replika macet, Nginx segera mengembalikan 504 dalam batas latensi yang terukur."
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Passive upstream failover (`max_fails` + `fail_timeout` + `proxy_next_upstream`)** tidak membutuhkan control plane eksternal dan langsung bekerja pada Nginx open-source, tetapi request pertama yang mengenai replika mati akan menanggung satu kali penalti koneksi/timeout.
- **Jangan pernah mengaktifkan `proxy_next_upstream ... non_idempotent`** pada endpoint mutasi (`POST /charges`) tanpa idempotency key di sisi server, karena timeout backend setelah commit akan membuat Nginx mengeksekusi penagihan dua kali pada replika kedua.
- **Aturan trailing slash pada `proxy_pass`:** `location /api/ { proxy_pass http://api:3000/; }` menghapus prefix `/api/` sebelum meneruskan; menghilangkan trailing slash (`proxy_pass http://api:3000;`) meneruskan `/api/...` apa adanya. Tertukar keduanya menyebabkan `404` yang membingungkan.

## 4. Anti-Pattern di Produksi
1. **Routing loop `proxy_pass` yang menunjuk ke dirinya sendiri:**
   ```nginx
   # Buruk: mengirim /v1/ kembali ke Nginx sendiri hingga worker_connections habis
   location /v1/ {
     proxy_pass http://proxy:80/v1/;
   }

   # Baik: teruskan langsung ke pool upstream backend internal
   location /v1/ {
     proxy_pass http://api_pool/;
   }
   ```
2. **Meneruskan header IP klien yang bisa dipalsukan secara membabi buta:**
   ```nginx
   # Buruk: mempercayai nilai X-Real-IP apa pun yang dikirim penyerang
   proxy_set_header X-Real-IP $http_x_real_ip;

   # Baik: timpa dengan alamat peer TCP yang diverifikasi kernel
   proxy_set_header X-Real-IP $remote_addr;
   proxy_set_header X-Forwarded-For $remote_addr;
   ```

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2–3 kalimat perbedaan antara 502 Bad Gateway dan 504 Gateway Timeout pada reverse proxy, serta mengapa mempercayai header X-Forwarded-For atau X-Real-IP yang dikirim klien secara membabi buta menciptakan kerentanan IP spoofing.
