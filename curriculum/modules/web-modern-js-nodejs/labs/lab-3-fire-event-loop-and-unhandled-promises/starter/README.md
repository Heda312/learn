# Case 3 (Production Fire): Unhandled Rejection, forEach(async) Race & Shared Mutation

Read `incident.log` and fix all bugs in `worker.mjs`:
1. `forEach(async ...)` returns before fetches finish, so `results` is always empty when written to disk.
2. Failed fetches (`!res.ok` or network error) trigger unhandled rejections instead of being caught and recorded in `errors`.
3. `config.tags.push("synced")` mutates the caller's `config` object.
4. `fs.writeFileSync` blocks the Event Loop; switch to `fs/promises` (`writeFile`).
