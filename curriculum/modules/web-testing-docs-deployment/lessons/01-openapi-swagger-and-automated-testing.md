# OpenAPI / Swagger Documentation & Automated Testing (Unit vs Integration)

## 1. The Real-World Problem
You ship a great Task Manager API, then 2 weeks later tweak one field name from `done` to `status`. Because there are no automated tests and the API docs were an outdated WhatsApp message, the mobile app breaks in production for 5,000 users!

## 2. How It Works Under the Hood
**Simple Analogy (Official Car Manual + Crash-Test Lab):**
- **OpenAPI 3.0 / Swagger (`/docs/openapi.json`)**: The **official car owner's manual** written in machine-readable JSON/YAML. Tools like Swagger UI render an interactive playground where frontend engineers test endpoints directly—and even generate TypeScript SDK clients automatically!
- **Automated Testing Pyramid (Vitest / `node:test` — just like Python `pytest`!)**:
  1. **Unit Tests (Fast, Many):** Test pure `TaskService` classes & validators in isolation (~1 ms each). Always instantiate fresh state in `beforeEach()` so tests never pollute each other.
  2. **Integration Tests (Real HTTP, Key Flows):** Spin up your real HTTP app on an ephemeral port (`0`), send real `fetch()` requests (`POST /auth/login` -> `POST /tasks` -> `GET /tasks`), and assert status codes, headers, and error envelopes!

```mermaid
flowchart TB
    E2E["End-to-End Tests
(Fewest, Slowest)"]
    INT["Integration Tests
(HTTP Routes + Auth + DB)"]
    UNIT["Unit Tests (Vitest / node:test)
(Most, Fastest, Pure Services & Validators)"]
    UNIT --> INT --> E2E
```

```step-through
{
  "title": "Anatomy of an OpenAPI 3.0 Document",
  "steps": [
    {
      "label": "1. Metadata (openapi & info)",
      "state": "{ openapi: '3.0.3', info: { title: 'Task Manager API', version: '1.0.0' } }",
      "note": "Identifies the OpenAPI version and API release version."
    },
    {
      "label": "2. Security Schemes (components.securitySchemes)",
      "state": "bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }",
      "note": "Enables the Authorize button in Swagger UI for JWT-protected endpoints."
    },
    {
      "label": "3. Reusable Schemas (components.schemas)",
      "state": "Task: { type: 'object', required: ['id','title'], properties: {...} }",
      "note": "Avoids duplicating request/response models across every endpoint."
    },
    {
      "label": "4. Paths & Responses (paths)",
      "state": "'/tasks': { get: { responses: { '200': ... } }, post: { responses: { '201': ..., '422': ... } } }",
      "note": "Documents both happy paths (200/201) AND error contracts (401/403/422)."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Write unit tests** for complex business rules, validators, and edge cases; **write integration tests** for every critical API endpoint and security boundary (auth, IDOR, 422).
- **Do NOT mock everything in integration tests**—if you mock the router, middleware, and validation, your test only proves your mocks work!

## 4. Production Anti-Patterns
**Anti-Pattern 1: Sharing mutable state across tests**
Always create a fresh service/app instance per test (`beforeEach`) so tests can run in any order.

**Anti-Pattern 2: Documenting only `200 OK` in OpenAPI**
Frontend teams need `401`, `403`, `404`, and `422` response schemas just as much as `200`.

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why unit tests alone cannot guarantee an API works in production, and how combining fast unit tests with HTTP integration tests and an OpenAPI spec prevents contract regressions.
