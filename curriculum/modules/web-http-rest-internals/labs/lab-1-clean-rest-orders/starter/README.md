# Case 1 (Clean Build): RESTful Orders Resource with Idempotency & Status Codes

Build a clean RESTful Orders HTTP API in `app.mjs` using `node:http`.

## Requirements (`app.mjs`)
Export `createOrdersServer()` returning an `http.Server`:
- `POST /orders`
  - Requires JSON body `{ item: string (non-empty), quantity: positive integer }`; invalid body returns `400` (malformed JSON) or `422` (invalid fields).
  - Supports `Idempotency-Key` header:
    - First request creates the order (`status: "pending"`), returns `201 Created`, `Location: /orders/<id>`, and JSON `{ id, item, quantity, status }`.
    - Retrying with the SAME `Idempotency-Key` and SAME canonical payload replays the original `201` response and same `id` without creating a second order.
    - Reusing the SAME `Idempotency-Key` with a DIFFERENT payload returns `409 Conflict`.
- `GET /orders` -> `200 OK` returning `{ orders: [...] }`.
- `GET /orders/:id` -> `200 OK` with the order JSON, or `404 Not Found`.
- `PATCH /orders/:id/status`
  - Body `{ status: "paid" | "shipped" }`.
  - Allowed forward transitions ONLY: `pending -> paid`, `paid -> shipped`.
  - Any illegal transition (e.g. `pending -> shipped` or `shipped -> pending`) returns `409 Conflict`.
  - Unknown order returns `404 Not Found`.
- `DELETE /orders/:id`
  - If `status === "pending"`, delete the order and return `204 No Content` with **zero body bytes**.
  - If `status !== "pending"` (e.g., already paid or shipped), return `409 Conflict`.
  - Unknown order returns `404 Not Found`.
- Unsupported HTTP methods on known paths return `405 Method Not Allowed` with an `Allow` header.
