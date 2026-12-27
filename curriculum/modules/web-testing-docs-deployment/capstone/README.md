# Mini Capstone: Production-Ready Task Manager (Swagger, Tests, Healthchecks & Docker)

Package the complete production-ready Task Manager service ready to run 24/7 in Docker:
1. `openapi.json`: Valid OpenAPI 3.0.3 spec with `bearerAuth`, `Task` schema, and `/health/live`, `/health/ready`, `/tasks` paths.
2. `server.mjs`: Export `createProductionServer({ checkDb, closeDb })` returning `{ server, shutdown }` serving:
   - `GET /docs/openapi.json` -> `200 OK` serving `openapi.json`.
   - `GET /health/live` -> `200 OK`.
   - `GET /health/ready` -> `200 OK` when DB healthy & not shutting down (`503` otherwise).
   - `GET /tasks` & `POST /tasks` with JSON validation (`422` on empty title).
3. `Dockerfile` (multi-stage, `USER node`, `HEALTHCHECK`, exec-form `CMD`, no hardcoded secrets), `.dockerignore`, and `docker-compose.yml` (`restart: unless-stopped`, private DB network).
