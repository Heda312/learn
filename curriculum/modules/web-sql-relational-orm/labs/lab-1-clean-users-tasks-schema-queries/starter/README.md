# Case 1 (Clean Build): Relational Users, Tasks & Tags Schema (1:N & M:N)

1. Author `schema.sql` containing:
   - `users` table (`PRIMARY KEY`, unique `email`)
   - `tasks` table (`PRIMARY KEY`, `user_id` with `REFERENCES users(id) ON DELETE CASCADE`)
   - `tags` table (`PRIMARY KEY`, unique `name`)
   - `task_tags` junction table (`task_id REFERENCES tasks(id)`, `tag_id REFERENCES tags(id)`)
   - `CREATE INDEX` on `tasks(user_id)`
2. Implement `RelationalStore` in `store.mjs` enforcing FK constraints (throwing if `userId` does not exist on `createTask`), cascade delete on `deleteUser(userId)`, and `listTasksWithOwner()` returning tasks joined with `{ ownerName, ownerEmail }`.
