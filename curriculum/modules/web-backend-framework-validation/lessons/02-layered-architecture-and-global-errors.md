# Layered Architecture (Routes, Controllers, Services) & Global Error Handling

## 1. The Real-World Problem
Putting routing, validation, business rules, and database queries inside one 800-line `server.ts` file makes every feature change terrifying: you cannot test business logic without spinning up HTTP sockets, and every endpoint returns a slightly different error JSON format (`{ msg }`, `{ error }`, or raw HTML).

## 2. How It Works Under the Hood
**Simple Analogy (A Well-Run Restaurant):**
- **Routes (`routes/`) = Menu Board:** Maps `POST /tasks` to the right counter and attaches validation middleware.
- **Controllers (`controllers/`) = Cashier / Waiter:** Reads HTTP `req`, hands clean data to the kitchen, and packs the kitchen's output into an HTTP `res` (`201`, `200`). Never cooks food!
- **Services (`services/`) = Chef (OOP Class):** Holds all business rules (e.g., "cannot archive an already deleted task"). Does NOT know HTTP exists—takes plain objects, returns plain objects, throws typed `AppError`s!
- **Global Error Handler (`errors/`) = Manager:** Catches every thrown error in one central place and sends a uniform JSON envelope `{ success: false, error: { code, message, details } }`.

```mermaid
flowchart LR
    R["Route
(URL + Method + Schema)"] --> C["Controller
(HTTP Req/Res Adapter)"]
    C --> S["Service (OOP Class)
(Pure Business Logic)"]
    S --> Repo["Repository
(Data Storage)"]
    S -. "throws AppError" .-> GEH["Global Error Handler
Consistent JSON Envelope"]
```

```step-through
{
  "title": "Centralized Error Flow from Service to Client",
  "steps": [
    {
      "label": "1. Service Throws Domain Error",
      "state": "throw new AppError('NOT_FOUND', 'Task 99 not found', 404)",
      "note": "Service stays decoupled from `res.writeHead`—just throws a typed error."
    },
    {
      "label": "2. Global Error Handler Intercepts",
      "state": "if (err instanceof AppError) -> status=404; else -> log(err), status=500",
      "note": "Operational 4xx errors keep their safe message; unexpected 500s hide internal stack traces."
    },
    {
      "label": "3. Uniform JSON Response Sent",
      "state": "{ success: false, error: { code: 'NOT_FOUND', message: 'Task 99 not found' } }",
      "note": "Frontend & mobile apps only need ONE error parser for the entire API."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use Routes -> Controllers -> Services** for any backend with >3 endpoints or real business rules.
- **Avoid adding 6+ extra layers** (AbstractFactoryProviderProxy) for a simple CRUD app—3 clean layers + schemas + errors hit the sweet spot.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Swallowing errors with empty `catch (e) {}`**
Silent failures leave clients hanging or falsely returning `200 OK`. Always forward errors to the Global Error Handler.

**Anti-Pattern 2: Returning `err.stack` in HTTP responses**
Stack traces reveal server paths, library versions, and SQL snippets to attackers.

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why business logic belongs in Services rather than Controllers, and how a Global Error Handler prevents leaking stack traces while keeping JSON error responses consistent.
