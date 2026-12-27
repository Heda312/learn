# Mini Capstone: Production-Ready Task Manager (Swagger, Tests, Healthchecks & Docker)

Kemas layanan Task Manager siap produksi yang dapat berjalan 24/7 di Docker:
1. `openapi.json`: Spesifikasi OpenAPI 3.0.3 valid dengan `bearerAuth`, skema `Task`, serta path `/health/live`, `/health/ready`, `/tasks`.
2. `server.mjs`: Ekspor `createProductionServer({ checkDb, closeDb })` yang mengembalikan `{ server, shutdown }` dan melayani:
   - `GET /docs/openapi.json` -> `200 OK` menyajikan `openapi.json`.
   - `GET /health/live` -> `200 OK`.
   - `GET /health/ready` -> `200 OK` saat DB sehat & belum shutdown (`503` jika tidak).
   - `GET /tasks` & `POST /tasks` dengan validasi JSON (`422` jika title kosong).
3. `Dockerfile` (multi-stage, `USER node`, `HEALTHCHECK`, exec-form `CMD`, tanpa hardcoded secret), `.dockerignore`, dan `docker-compose.yml` (`restart: unless-stopped`, jaringan DB privat).
