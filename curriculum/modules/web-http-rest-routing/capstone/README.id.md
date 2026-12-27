# Mini Capstone: Full In-Memory CRUD REST API with Logger & Auth Middleware

Bangun `createCrudApiServer({ apiKey, onLog })` di `server.mjs` yang siap diuji dengan Postman/Insomnia/Bruno:
1. **Logger Middleware**: Memanggil `onLog({ method, path, statusCode })` pada setiap request yang selesai.
2. **Public Health Route**: `GET /health` -> `200 OK` `{ "status": "ok" }` (tanpa perlu API key).
3. **Auth Middleware** pada `/books*`: Mewajibkan header `x-api-key === apiKey` (`401` JSON jika tidak cocok).
4. **CRUD Lengkap pada `/books`**:
   - `GET /books`: mendukung `?author=<str>&page=<int>&limit=<int>` (dengan pembatasan/clamping).
   - `GET /books/stats`: mengembalikan `{ total }` (JANGAN sampai tertimpa `/books/:id`!).
   - `POST /books`: validasi `title` & `author` tidak kosong (`422` jika tidak valid, `400` jika JSON rusak), mengembalikan `201 Created` + `Location`.
   - `GET /books/:id`, `PATCH /books/:id` (update parsial), `DELETE /books/:id` (`204 No Content`).
