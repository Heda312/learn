# Mini Capstone: Public API Fetch, Filter & Local JSON CLI Exporter

Build a complete Node.js ESM CLI exporter (`exporter.mjs`) that fetches records from a public HTTP API, filters & transforms them immutably, and saves a clean local JSON report.

## Acceptance Criteria (`exporter.mjs`)
Export `exportFilteredPosts({ apiUrl, outputPath, userId = null, keyword = "", timeoutMs = 2000 })`:
1. Validate `apiUrl` and `outputPath` are non-empty strings (throw an Error if missing).
2. Fetch JSON array from `apiUrl` using `fetch` with `AbortSignal.timeout(timeoutMs)` and check `res.ok`.
3. Filter posts:
   - If `userId !== null`, keep only posts with `post.userId === userId`.
   - If `keyword` is non-empty, keep only posts whose `title` or `body` includes `keyword` (case-insensitive).
4. Map each kept post to `{ id, userId, title, preview }` where `preview` is the first 40 characters of `body`.
5. Save `{ exportedAt, totalFetched, totalExported, filters: { userId, keyword }, items }` to `outputPath` using `node:fs/promises` (`writeFile`) and return the saved object.
