# Middleware Pipeline, Logging & Auth Guards

## 1. The Real-World Problem
You have 25 API endpoints. Copy-pasting request logging, API-key authentication, and JSON body parsing into all 25 route handlers guarantees that someone forgets the auth check on endpoint #26—exposing private data in production.

## 2. How It Works Under the Hood
**Simple Analogy (Airport Security Checkpoints):**
A **Middleware Pipeline** is just like walking through an airport before boarding your plane (the Route Handler):
1. **Check-in Counter (Request Logger):** Records your arrival time and destination, then waves you forward (`next()`).
2. **Security / Passport Control (Auth Middleware):** Checks your boarding pass/token. If invalid, stops you right there (**short-circuit**: returns `401 Unauthorized` and NEVER calls `next()`!).
3. **Baggage Scanner (Body Parser / Validator):** Checks your suitcase contents (`JSON.parse`). If broken, rejects with `400`.
4. **Boarding Gate (Route Handler):** Runs business logic and sends the final response!

```mermaid
flowchart LR
    R["Incoming Request"] --> M1["1. Logger Middleware
calls next()"]
    M1 --> M2{"2. Auth Middleware
Valid Key?"}
    M2 -- No --> E401["Short-Circuit:
401 Unauthorized
(no next!)"]
    M2 -- Yes --> M3["3. JSON Parser
calls next()"]
    M3 --> H["4. Route Handler
200 / 201 Response"]
```

```step-through
{
  "title": "Middleware Chain Execution & Short-Circuiting",
  "steps": [
    {
      "label": "1. Logger Runs First",
      "state": "start = Date.now(); await next(); log(method, url, statusCode, ms)",
      "note": "Wrapping `await next()` lets the logger measure total duration after the route finishes."
    },
    {
      "label": "2. Auth Check Short-Circuits on Failure",
      "state": "if (!valid) { sendJson(res, 401, { error: 'Unauthorized' }); return; }",
      "note": "Returning immediately stops downstream middlewares and the route handler from executing."
    },
    {
      "label": "3. Route Handler Sends Final Response",
      "state": "sendJson(res, 200, { items })",
      "note": "Only authenticated, validated requests ever reach business logic."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use global middleware** for cross-cutting concerns needed on every route (logging, request ID, CORS, JSON parsing).
- **Use route-scoped middleware** for auth/admin checks so public endpoints like `GET /health` or `POST /auth/login` stay accessible.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Forgetting `return` after sending an error response**
```javascript
// BAD: calls next() after 401 -> ERR_HTTP_HEADERS_SENT crash!
if (!token) { res.writeHead(401); res.end(); }
next();

// GOOD: return immediately
if (!token) { res.writeHead(401); res.end(); return; }
next();
```

**Anti-Pattern 2: Forgetting `next()` in a pass-through middleware**
The HTTP connection stays open forever until the client or load balancer hits a 30–60s timeout.

## 5. Feynman Gate Prompt
Explain in 2-3 sentences how middleware short-circuiting works during an unauthorized request, and what happens to a client if a middleware forgets to call next() or end the response.
