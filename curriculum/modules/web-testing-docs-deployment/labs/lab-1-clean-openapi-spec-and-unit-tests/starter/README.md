# Case 1 (Clean Build): OpenAPI 3.0 Spec & Isolated Unit Tests

1. Complete `openapi.json` for the Task Manager API with:
   - `"openapi": "3.0.3"`, `info` (`title`, `version`)
   - `components.securitySchemes.bearerAuth` (`type: "http"`, `scheme: "bearer"`, `bearerFormat: "JWT"`)
   - `components.schemas.Task`
   - `paths` documenting `/health`, `/tasks` (`get`, `post` including `201` and `422`), and `/tasks/{id}` (`delete` including `204` and `403`).
2. Complete `taskMath.test.mjs` exporting `runSuite()` (using `node:assert/strict`) with at least 3 isolated tests for `calculateCompletionRate(tasks)` (including empty array edge case!).
