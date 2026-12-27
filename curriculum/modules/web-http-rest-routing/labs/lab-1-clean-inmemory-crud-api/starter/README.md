# Case 1 (Clean Build): In-Memory RESTful CRUD API for Notes

Export `createNotesServer()` in `server.mjs` returning an `http.Server` supporting:
- `GET /notes` -> `200 OK` array of all notes.
- `POST /notes` -> requires non-empty string `title` (`422` if invalid), creates `{ id, title, body: body ?? "" }`, returns `201 Created` with `Location: /notes/<id>`.
- `GET /notes/:id` -> `200 OK` or `404 Not Found`.
- `PATCH /notes/:id` -> updates provided fields (`title`, `body`), returns `200 OK` or `404`.
- `DELETE /notes/:id` -> deletes note and returns `204 No Content` (empty body) or `404`.
