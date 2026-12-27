# Lab 0 (Under The Hood): Mini Test Runner & OpenAPI Validator

Build the core mechanics of Vitest & OpenAPI validation in `toolkit.mjs`:
1. `createTestRunner()` -> returns `{ test(name, fn), run() }` where `run()` executes all async/sync tests sequentially, catches thrown assertions, and returns `{ passed, failed, failures: [{ name, message }] }`.
2. `validateOpenApiSpec(spec)` -> returns `{ valid: boolean, errors: string[] }` verifying:
   - `spec.openapi` starts with `"3."`
   - `spec.info.title` and `spec.info.version` are non-empty strings
   - `spec.paths` is a non-empty object where every path starts with `"/"`
   - Every operation under each path has a non-empty `responses` object.
