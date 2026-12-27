# Mini Capstone: Multi-User Secure Task Manager API

Upgrade the Task Manager API into a secure multi-user production service in `server.mjs`:
Export `createSecureTaskServer({ jwtSecret, allowedOrigins = ["https://app.local"], maxRequestsPerMin = 60 })`:
1. **Auth**: `POST /auth/register` (salted `scrypt` hash, never returns `passwordHash`), `POST /auth/login` (returns HS256 `accessToken`).
2. **Multi-User Tasks (Anti-IDOR + RBAC)**:
   - `POST /tasks`: creates task owned by `req.user.sub` (sanitizing `<script>` tags from `title`).
   - `GET /tasks`: `USER` sees ONLY their own tasks; `ADMIN` sees ALL users' tasks.
   - `DELETE /tasks/:id`: `USER` can delete ONLY their own task (`403` on someone else's); `ADMIN` can delete any task.
3. **Production Guards**: Strict CORS allowlist + per-IP rate limiting (`429` + `Retry-After`) + `X-Content-Type-Options: nosniff`.
