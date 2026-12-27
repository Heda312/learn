# Mini Capstone: Relational Task Manager API (Users & Tasks 1:N + Migrations)

Connect your Task Manager API to a relational persistence layer (`db.mjs` + `server.mjs`):
1. `schema.sql`: Define `users` and `tasks` (1:N with `REFERENCES users(id) ON DELETE CASCADE` and index on `tasks(user_id)`).
2. `server.mjs`: Export `createRelationalTaskServer()` returning an `http.Server` backed by a migrated & seeded relational store:
   - `POST /users` -> creates user (`201`, rejects duplicate email with `409`).
   - `POST /tasks` -> requires valid existing `userId` (`404` if user does not exist — FK enforcement!), returns `201`.
   - `GET /tasks?userId=<id>&status=<status>&page=<int>&limit=<int>` -> returns `200` `{ items, total }` where each item includes joined `owner: { id, name, email }`.
   - `DELETE /users/:id` -> deletes user and cascade-deletes all their tasks (`204`).
