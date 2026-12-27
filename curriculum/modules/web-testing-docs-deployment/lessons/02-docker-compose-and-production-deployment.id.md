# Docker Multi-Stage Build, Docker Compose & Graceful Shutdown

## 1. Masalah di Dunia Nyata
"Di laptop saya jalan kok!"—sampai Anda deploy ke server Linux VPS yang versi Node-nya beda, variabel `.env` lupa diset, atau container berjalan sebagai `root` dan memutus request pelanggan setiap kali Anda deploy versi baru.

## 2. Cara Kerja di Balik Layar
**Analogi Sederhana (Kontainer Kargo Kapal Laut Terstandar):**
**Docker** membungkus runtime Node.js, dependensi, dan aplikasi Anda ke dalam **kontainer kargo** (`Dockerfile`). Baik dijalankan di laptop, server homelab Ubuntu, Railway, Fly.io, maupun AWS, perilakunya 100% identik 24/7!
- **Multi-Stage Build**: Tahap 1 (`builder`) mengompilasi TypeScript; Tahap 2 (`runtime`) hanya menyalin `dist/` + dependensi produksi -> ukuran image menyusut dari 1 GB menjadi ~120 MB!
- **Layer Caching**: `COPY package*.json ./` -> `RUN npm ci` -> `COPY . .` membuat rebuild setelah edit kode hanya butuh 2 detik, bukan 2 menit.
- **Hardening**: Pasang `.dockerignore` (kecualikan `.env`, `node_modules`, `.git`), pindah ke `USER node` (non-root), pasang `HEALTHCHECK`, dan jaga Postgres tetap privat di jaringan internal `docker-compose.yml` dengan `restart: unless-stopped`.
- **Health Probes & Graceful Shutdown**:
  - `GET /health/live` -> `200` jika proses masih hidup.
  - `GET /health/ready` -> `200` hanya jika DB tersambung & server tidak sedang shutdown (`503` jika tidak siap).
  - Saat menerima `SIGTERM`, ubah readiness ke `false`, panggil `server.close()` untuk menuntaskan request aktif, tutup koneksi DB, lalu keluar dengan kode `0`.

```mermaid
flowchart LR
    B["Stage 1: builder
node:20-alpine
npm ci + tsc build"] -- "COPY --from=builder /app/dist" --> R["Stage 2: runtime
node:20-alpine
npm ci --omit=dev
USER node + HEALTHCHECK"]
    R --> DC["Docker Compose
api (port 3000) <-> db (jaringan privat)
restart: unless-stopped"]
```

```step-through
{
  "title": "Zero-Downtime Rolling Deploy with Graceful Shutdown",
  "steps": [
    {
      "label": "1. Orkestrator Mengirim SIGTERM",
      "state": "process.on('SIGTERM', shutdown)",
      "note": "Docker memberi masa tenggang (default 10 detik) sebelum mematikan paksa dengan SIGKILL."
    },
    {
      "label": "2. Ubah Readiness Probe ke 503",
      "state": "isShuttingDown = true -> GET /health/ready mengembalikan 503",
      "note": "Load balancer berhenti mengirim request pengguna baru ke container yang akan mati."
    },
    {
      "label": "3. Tuntaskan Request Aktif & Tutup DB",
      "state": "server.close(() => db.close().then(() => process.exit(0)))",
      "note": "Semua request yang sedang diproses selesai dengan mulus tanpa error 502!"
    }
  ]
}
```

## 3. Trade-off & Kapan TIDAK Digunakan
- **Gunakan Docker Compose** untuk deployment VPS / homelab single-server (API + Postgres + Reverse Proxy) — sederhana, konsisten, dan jalan 24/7 lewat `restart: unless-stopped`.
- **JANGAN menanam rahasia di baris `ENV` `Dockerfile`**; selalu suntikkan saat runtime lewat `env_file` atau secret manager.

## 4. Anti-Pattern di Produksi
**Anti-Pattern 1: Menjalankan `CMD ["npm", "start"]` sebagai `root`**
`npm` sering menelan sinyal `SIGTERM` sehingga container menggantung 10 detik sebelum terkena SIGKILL! Gunakan exec-form `CMD ["node", "dist/server.js"]` sebagai `USER node`.

## 5. Pertanyaan Feynman Gate
Jelaskan dalam 2-3 kalimat mengapa Dockerfile produksi menyalin package.json sebelum kode sumber aplikasi, memakai non-root USER, dan menangani sinyal SIGTERM secara graceful.
