# Mini Capstone: Resilient REST API with Validation, Idempotency & Timeout Guards

Combine framing/body safety, RFC 9110 REST semantics, `Idempotency-Key` deduplication, boundary validation, and upstream timeout handling into a single production-ready Node.js service (`server.mjs`).

## Acceptance Criteria (`server.mjs`)
Export `createGatewayServer({ paymentUrl, timeoutMs = 800, maxBodyBytes = 8192 })` returning an `http.Server`:
1. **`GET /health`**: Returns `200 OK` `{ "status": "ok" }`.
2. **`POST /charges`**:
   - Requires `Content-Type: application/json` (`415` otherwise) and rejects bodies exceeding `maxBodyBytes` (`413`).
   - Rejects malformed JSON (`400`) and validates schema (`422` with `{ error, errors }`): non-empty string `orderId`, finite positive integer `amountCents`, 3-letter uppercase string `currency`, and no `__proto__`/`constructor`/`prototype` own keys.
   - Enforces `Idempotency-Key` header:
     - Same key + same canonical payload replays stored `201` response (with original `chargeId` and `Location: /charges/<chargeId>`) WITHOUT calling `paymentUrl` a second time.
     - Same key + different payload returns `409 Conflict` immediately.
   - Calls `paymentUrl` via `POST` with `AbortSignal.timeout(timeoutMs)`:
     - Timeout/abort -> `504 Gateway Timeout` (sanitized JSON, never caches failed attempt as completed idempotency result).
     - Upstream `5xx` or invalid JSON -> `502 Bad Gateway` (sanitized JSON, no stack/upstream leak).
     - Success -> `201 Created`, `Location: /charges/<chargeId>`, accurate UTF-8 `Content-Length`.
3. **`GET /charges/:id`**: Returns `200 OK` with stored charge JSON, or `404 Not Found`.
4. **Unsupported methods on `/charges` or `/charges/:id`**: Return `405 Method Not Allowed` with an accurate `Allow` header.
