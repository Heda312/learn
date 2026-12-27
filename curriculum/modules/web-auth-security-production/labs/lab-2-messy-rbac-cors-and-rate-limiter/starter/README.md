# Case 2 (Messy Reality): RBAC Guards, Strict CORS & Rate Limiter

Implement 3 production security guards in `security.mjs`:
1. `createRateLimiter({ maxRequests, windowMs })` -> returns `check(ip)` returning `{ allowed: true }` or `{ allowed: false, retryAfterSec }`.
2. `getCorsHeaders(origin, allowedOrigins)` -> returns `{ "Access-Control-Allow-Origin": origin, "Vary": "Origin" }` ONLY when `allowedOrigins.includes(origin)`; returns `{}` for unlisted origins (NEVER `"*"`!).
3. `sanitizeText(input)` -> strips `<script>...</script>` blocks and escapes `<`, `>`, `&`, `"` so raw HTML cannot execute.
4. `canAccessResource(user, resourceOwnerId)` -> returns `true` iff `user.role === "ADMIN"` or `user.id === resourceOwnerId`.
