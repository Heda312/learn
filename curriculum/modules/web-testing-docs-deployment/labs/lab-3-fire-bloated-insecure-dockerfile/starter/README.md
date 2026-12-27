# Case 3 (Production Fire): Hardening Dockerfile, .dockerignore & docker-compose.yml

Fix all production issues across 3 files:
1. `Dockerfile`:
   - Multi-stage build (`AS builder` + runtime stage).
   - Copy `package*.json` and run `npm ci` BEFORE `COPY . .`.
   - Remove hardcoded `JWT_SECRET`!
   - Switch to non-root `USER node`, include `HEALTHCHECK`, and use exec-form `CMD ["node", ...]`.
2. `.dockerignore`: Must ignore `node_modules`, `.env`, and `.git`.
3. `docker-compose.yml`: Remove public `5432:5432` port exposure on `db`, use `restart: unless-stopped`, and pass `JWT_SECRET` via `${JWT_SECRET}` env interpolation.
