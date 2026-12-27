# Case 2 (Messy Reality): Query Pagination, Malformed JSON & 405 Allow Headers

Export `createCatalogServer(initialItems)` in `server.mjs`:
- `GET /items`: supports `?category=<str>&page=<int>&limit=<int>`.
  - Clamp `page >= 1` (default 1) and `1 <= limit <= 50` (default 10); handle `NaN`/negative values safely.
  - Return `200 OK` `{ page, limit, total, items }`.
- `POST /items`:
  - Require `Content-Type` containing `application/json` (`415` otherwise).
  - Return `400` on malformed JSON body.
  - Return `201` on valid `{ name, category }`.
- Any other method on `/items` (e.g., `DELETE /items`) -> `405 Method Not Allowed` with `Allow: GET, POST`.
