# Mini Capstone: Relational Task Manager API (Users & Tasks 1:N + Migrations)

Hubungkan Task Manager API Anda ke lapisan penyimpanan relasional (`db.mjs` + `server.mjs`):
1. `schema.sql`: Definisikan tabel `users` dan `tasks` (relasi 1:N dengan `REFERENCES users(id) ON DELETE CASCADE` dan index pada `tasks(user_id)`).
2. `server.mjs`: Ekspor `createRelationalTaskServer()` yang mengembalikan `http.Server` dengan store relasional termigrasi & ter-seed:
   - `POST /users` -> membuat user (`201`, menolak email duplikat dengan `409`).
   - `POST /tasks` -> mewajibkan `userId` yang sudah ada (`404` jika user tidak ditemukan — penegakan FK!), mengembalikan `201`.
   - `GET /tasks?userId=<id>&status=<status>&page=<int>&limit=<int>` -> mengembalikan `200` `{ items, total }` di mana setiap task menyertakan hasil JOIN `owner: { id, name, email }`.
   - `DELETE /users/:id` -> menghapus user beserta seluruh task miliknya secara cascade (`204`).
