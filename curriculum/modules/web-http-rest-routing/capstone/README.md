# Mini Capstone: Full In-Memory CRUD REST API with Logger & Auth Middleware

Build `createCrudApiServer({ apiKey, onLog })` in `server.mjs` ready to test via Postman/Insomnia/Bruno:
1. **Logger Middleware**: Calls `onLog({ method, path, statusCode })` on every completed request.
2. **Public Health Route**: `GET /health` -> `200 OK` `{ "status": "ok" }` (no API key required).
3. **Auth Middleware** on `/books*`: Requires header `x-api-key === apiKey` (`401` JSON otherwise).
4. **Full CRUD on `/books`**:
   - `GET /books`: supports `?author=<str>&page=<int>&limit=<int>` (clamped).
   - `GET /books/stats`: returns `{ total }` (must NOT be shadowed by `/books/:id`!).
   - `POST /books`: validates non-empty `title` & `author` (`422` if invalid, `400` if bad JSON), returns `201 Created` + `Location`.
   - `GET /books/:id`, `PATCH /books/:id` (partial update), `DELETE /books/:id` (`204 No Content`).
