# RBAC, Anti-IDOR Ownership, CORS, Rate Limiting & Input Sanitization

## 1. The Real-World Problem
Your API now requires a valid JWT—great! Except User A logs in, changes `/tasks/12` to `/tasks/13`, and reads/deletes User B's private tasks! Meanwhile, a bot hammers `POST /auth/login` 10,000 times per minute because there is no rate limit.

## 2. How It Works Under the Hood
**Simple Analogy (Office Building Badge + Stadium Turnstile):**
- **Authentication (`401`)**: Proving you work in the building at the front lobby (valid JWT).
- **Authorization / RBAC (`403`)**: Checking if your badge opens the **Server Room (`ADMIN`)** vs **General Floor (`USER`)**.
- **Ownership Check (Anti-IDOR, `403`)**: Checking that you only open **your own desk drawer** (`task.userId === req.user.id || req.user.role === 'ADMIN'`).
- **CORS Allowlist**: Browser rule controlling which frontend domains (`https://myapp.com`) may read responses from your API. Never reflect arbitrary `Origin` headers!
- **Rate Limiting (`429 Too Many Requests`)**: A stadium turnstile allowing e.g. 60 requests/min per IP (and stricter 5/min on `/auth/login`).
- **Input Sanitization**: Stripping/escaping `<script>` tags and setting `X-Content-Type-Options: nosniff` to defend against XSS.

```mermaid
flowchart LR
    Req["Request"] --> RL{"Rate Limiter
Within quota?"}
    RL -- No --> R429["429 Too Many Requests
+ Retry-After"]
    RL -- Yes --> Auth{"JWT Valid?"}
    Auth -- No --> R401["401 Unauthorized"]
    Auth -- Yes --> Own{"Owner OR ADMIN?"}
    Own -- No --> R403["403 Forbidden (Anti-IDOR)"]
    Own -- Yes --> OK["200 / 204 Allowed"]
```

```step-through
{
  "title": "Defense-in-Depth Security Gate Order",
  "steps": [
    {
      "label": "1. CORS & Rate Limiter First",
      "state": "Check Origin against allowlist; decrement IP token bucket",
      "note": "Blocks brute-force bots before spending CPU on crypto/DB calls."
    },
    {
      "label": "2. Authenticate (401)",
      "state": "Verify Bearer JWT -> attach req.user = { id, role }",
      "note": "Establishes verified identity."
    },
    {
      "label": "3. Authorize RBAC + Resource Ownership (403)",
      "state": "if (task.userId !== req.user.id && req.user.role !== 'ADMIN') return 403",
      "note": "Eliminates IDOR (Insecure Direct Object Reference)—the #1 OWASP API vulnerability!"
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **In-memory rate limiting** is great for single-instance servers; scale to **Redis** when running multiple Docker replicas behind a load balancer.
- **Keep CORS strict** (`ALLOWED_ORIGINS` env var)—never use `*` on authenticated endpoints.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Checking `req.user` exists, but forgetting `task.userId === req.user.id`**
This is classic IDOR and accounts for a huge percentage of real-world bug bounty payouts.

**Anti-Pattern 2: Reflecting `req.headers.origin` straight into `Access-Control-Allow-Origin`**
That effectively disables CORS for every malicious website on the internet!

## 5. Feynman Gate Prompt
Explain in 2-3 sentences the difference between Authentication (401) and Authorization/IDOR checks (403), and why setting Access-Control-Allow-Origin: * together with credentials is dangerous.
