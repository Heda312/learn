# Case 2 (Messy Reality): Idempotent Migrations, Seeding & Atomic Rollback

Implement `MigrationRunner` in `migrator.mjs`:
- `runMigrations(migrations)` — each migration is `{ id, up(state) }`.
  - Skip any `id` already recorded in `this.applied`.
  - Execute `up(draftState)` atomically: if `up()` throws, **rollback** all state changes from that migration and rethrow the error (never mark a failed migration as applied!).
  - Return array of newly applied migration IDs.
- `seedIdempotent(tableName, rows, uniqueKey)` — inserts rows into `state[tableName]` only if no existing row shares `row[uniqueKey]`, returning count of newly inserted rows.
