# Case 2 (Messy Reality): .env Parsing, Partial API Failures & Safe JSON Export

Implement two exports in `sync.mjs`:
1. `parseEnvText(text)` — parses `.env` lines (`KEY=VALUE`), ignoring blank lines and `#` comments, trimming whitespace and surrounding single/double quotes.
2. `syncSources(urls, outputPath, { timeoutMs = 500 } = {})` — fetches all `urls` concurrently with `Promise.allSettled` + `AbortSignal.timeout(timeoutMs)`.
   - Treat non-2xx responses (`!res.ok`) or invalid JSON as failed sources (do NOT crash the whole batch).
   - Filter out malformed items missing a non-empty string `id`.
   - Write `{ savedAt, succeeded, failed, items }` as pretty JSON to `outputPath` using `node:fs/promises` and return the summary object.
