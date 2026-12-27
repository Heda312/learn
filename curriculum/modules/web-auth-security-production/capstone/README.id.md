# Mini Capstone: Multi-User Secure Task Manager API

Upgrade Task Manager API menjadi layanan produksi multi-user yang aman di `server.mjs`:
Ekspor `createSecureTaskServer({ jwtSecret, allowedOrigins = ["https://app.local"], maxRequestsPerMin = 60 })`:
1. **Auth**: `POST /auth/register` (hash `scrypt` bersalt, jangan pernah mengembalikan `passwordHash`), `POST /auth/login` (mengembalikan `accessToken` HS256).
2. **Task Multi-User (Anti-IDOR + RBAC)**:
   - `POST /tasks`: membuat task milik `req.user.sub` (membersihkan tag `<script>` pada `title`).
   - `GET /tasks`: `USER` hanya melihat task miliknya sendiri; `ADMIN` melihat semua task.
   - `DELETE /tasks/:id`: `USER` hanya boleh menghapus task miliknya (`403` untuk milik orang lain); `ADMIN` boleh menghapus task siapa saja.
3. **Proteksi Produksi**: CORS allowlist ketat + rate limiting per IP (`429` + `Retry-After`) + header `X-Content-Type-Options: nosniff`.
