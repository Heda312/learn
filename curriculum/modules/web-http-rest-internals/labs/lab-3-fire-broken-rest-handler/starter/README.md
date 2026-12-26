# Case 3 (Production Fire): Broken REST Handler Incident

## Incident Summary
On-call paged at 02:14 UTC after deploying `server.mjs` for `POST /tickets`. Read `incident.log` and inspect `server.mjs` to identify and fix **all 4 production bugs**:

1. Payloads larger than 16 KB crash with `SyntaxError: Unexpected end of JSON input` because `req.on("data")` parses each chunk independently instead of accumulating chunks until `end`.
2. Unauthorized requests (`Authorization` header missing or wrong) crash the server with `ERR_HTTP_HEADERS_SENT` because the `401` guard does not `return`.
3. Invalid JSON or invalid fields (`title` empty) fall through or fail without cleanly returning `400` / `422`.
4. When `store.save(ticket)` rejects asynchronously, the rejection is either swallowed or leaves `res.statusCode = 200` instead of returning a sanitized `500` JSON error while keeping the server healthy for subsequent requests.

## Contract (`server.mjs`)
Keep the exported signature `createTicketServer({ apiToken, store })` returning an `http.Server`:
- Require `Authorization: Bearer <apiToken>` on `POST /tickets` (return `401` JSON and stop execution on mismatch).
- Buffer the full request body before calling `JSON.parse` (invalid JSON -> `400`).
- Validate `title` is a non-empty string and `description` is a string (invalid -> `422`).
- `await store.save(ticket)` inside `try/catch`; on success return `201 Created` with saved ticket JSON; on storage error return `500 Internal Server Error` with sanitized JSON `{ error: "Storage failure" }` (never crash the process or leak `err.stack`).
- Support `GET /health` -> `200 OK` `{ "status": "ok" }`.
