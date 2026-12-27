# Case 3 (Production Fire): IDOR Leak, JWT alg:none Bypass & Open CORS

Fix all 3 critical vulnerabilities in `server.mjs`:
1. Reject any JWT whose header `alg !== "HS256"` or whose HMAC signature fails `timingSafeEqual`.
2. Enforce ownership on `DELETE /tasks/:id`: return `403 Forbidden` if `task.userId !== user.id && user.role !== "ADMIN"`.
3. Only set `Access-Control-Allow-Origin` when `req.headers.origin` is in `allowedOrigins`.
