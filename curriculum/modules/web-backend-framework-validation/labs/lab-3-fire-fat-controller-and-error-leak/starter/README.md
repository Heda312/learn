# Case 3 (Production Fire): Fat Controller, Stack Leak & Mass Assignment

Fix all 3 production incidents in `server.mjs`:
1. Strip unknown fields on `POST /tasks` (allow only `title` string min 3 chars, optional `done` boolean defaulting to `false`).
2. Fix `GET /tasks?done=false` boolean query parsing.
3. Catch unexpected errors in the global error wrapper and return `{ success: false, error: { code: "INTERNAL_ERROR", message: "Internal server error" } }` without leaking `err.stack` or `err.message`.
