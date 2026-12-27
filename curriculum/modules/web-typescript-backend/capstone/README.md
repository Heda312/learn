# Mini Capstone: Strict TypeScript CLI Exporter Migration

Migrate the Module 1 CLI Exporter into strict TypeScript with zero `any`:
1. `tsconfig.json`: MUST set `"strict": true` and `"noUncheckedIndexedAccess": true`.
2. `types.ts`: Define `Post`, `ExportedPost = Pick<Post, "id" | "userId" | "title"> & { preview: string }`, `ExportOptions`, and generic `ApiResult<T>`. Must contain **zero** `any`.
3. `exporter.mjs`: Implement `exportTypedPosts(options)` returning `{ ok: true, data: report }` on success or `{ ok: false, error: string }` on network/HTTP/validation failure (never unhandled crashes), and saving the JSON report to `outputPath`.
