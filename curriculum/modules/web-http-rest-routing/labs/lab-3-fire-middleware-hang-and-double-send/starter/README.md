# Case 3 (Production Fire): Hung Middleware, Double-Send Headers & Route Shadowing

Inspect `incident.log` and fix all bugs in `server.mjs`:
1. Auth middleware must `return` immediately after sending `401` (prevent `ERR_HTTP_HEADERS_SENT`).
2. Logger middleware must call `next()` so requests do not hang.
3. Static route `GET /tasks/stats` must match BEFORE `GET /tasks/:id`.
4. `PATCH /tasks/:id` must only overwrite fields that are actually defined in the request body.
