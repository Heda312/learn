# Case 2 (Messy Reality): Query Coercion & Global Error Envelope

Implement two exports in `boundary.mjs`:
1. `parseTaskQuery(searchParams)` — safely parses `done` (`"true"` -> `true`, `"false"` -> `false`, omitted -> `undefined`, anything else throws 422 `AppError`), `limit` (integer 1..50, default 10), and `priority` (`"low"|"medium"|"high"`, optional).
2. `formatErrorResponse(err)` — converts any error into `{ statusCode, body: { success: false, error: { code, message, details } } }`.
   - Known errors with `err.isOperational === true` preserve `statusCode`, `code`, `message`, `details`.
   - Unknown errors (e.g., `TypeError`, `ReferenceError`) ALWAYS return `statusCode: 500`, `code: "INTERNAL_ERROR"`, `message: "Internal server error"`, `details: null` (NEVER leak `err.stack` or raw message!).
