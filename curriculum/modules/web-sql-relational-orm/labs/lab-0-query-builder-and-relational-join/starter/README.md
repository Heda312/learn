# Lab 0 (Under The Hood): Parameterized SQL Query Builder

Build a Drizzle-style safe parameterized SQL builder in `queryBuilder.mjs`:
Export `selectFrom(table, columns = ["*"])` returning a chainable builder with:
- `.where(column, value)` — adds parameterized condition `column = $N` (validating column/table names match `/^[a-zA-Z_][a-zA-Z0-9_.]*$/` to block identifier injection!).
- `.orderBy(column, dir = "ASC")` — only allows `"ASC"` or `"DESC"`.
- `.limit(n)` and `.offset(n)` — non-negative integers only.
- `.toSql()` -> returns `{ sql, params }` where `params` holds all bound values (NEVER interpolated into `sql`!).
