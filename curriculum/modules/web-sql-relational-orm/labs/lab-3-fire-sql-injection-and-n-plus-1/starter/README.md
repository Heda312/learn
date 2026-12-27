# Case 3 (Production Fire): SQL Injection & N+1 Query Storm

Fix both bugs in `repo.mjs`:
1. `buildSearchQuery(keyword)` — replace raw string interpolation with parameterized `{ sql, params }` (`WHERE title ILIKE $1`, `[`%${keyword}%`]`).
2. `loadUsersWithTasks(db)` — eliminate the N+1 loop (`for (const u of users) await db.getTasksByUserId(u.id)`) by calling `db.getTasksByUserIds(userIds)` ONCE (total 2 DB calls regardless of whether there are 5 or 500 users!).
