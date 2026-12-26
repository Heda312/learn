# Case 2 (Messy Reality): Malformed Payloads, Schema Validation & Upstream AbortTimeouts

Real clients send wrong `Content-Type` headers, truncated JSON, negative numbers, `NaN`, prototype-pollution keys (`__proto__`), and oversized bodies—while downstream services intermittently hang or return `500` HTML error pages.

## Requirements (`handler.mjs`)
Export `createCheckoutServer({ inventoryUrl, timeoutMs = 1000, maxBodyBytes = 16384 })` returning an `http.Server`:
- Endpoint: `POST /checkout`
  1. Require `Content-Type` starting with `application/json` (case-insensitive); otherwise return `415 Unsupported Media Type`.
  2. Enforce `maxBodyBytes` while reading chunks; if exceeded, return `413 Content Too Large`.
  3. Parse UTF-8 body with `JSON.parse`; invalid JSON returns `400 Bad Request`.
  4. Validate payload schema (return `422 Unprocessable Entity` with `{ error, errors: string[] }` on failure):
     - Payload must be a non-null plain object (not an array) and must NOT contain own keys `__proto__`, `constructor`, or `prototype` (check via `Object.prototype.hasOwnProperty` or raw JSON keys).
     - `customerId`: non-empty trimmed string.
     - `items`: non-empty array where each item has non-empty string `sku` and finite positive integer `qty` (`Number.isInteger(qty) && qty > 0`).
  5. Reserve inventory by calling `fetch(inventoryUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerId, items }), signal: AbortSignal.timeout(timeoutMs) })`:
     - If upstream times out / aborts (`TimeoutError` or `AbortError`), return `504 Gateway Timeout` with sanitized JSON `{ error: "Upstream inventory timeout" }`.
     - If upstream returns non-2xx or invalid JSON, return `502 Bad Gateway` with sanitized JSON `{ error: "Upstream inventory failed" }` (NEVER leak stack traces or raw upstream HTML/messages).
     - On upstream 2xx JSON `{ reservationId }`, return `201 Created` with `{ status: "confirmed", reservationId, customerId }`.
