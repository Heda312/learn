# Password Hashing (bcrypt/argon2/scrypt), JWT & Session Cookies

## 1. The Real-World Problem
A startup stores passwords as `SHA-256(password)` (or worse, plaintext) and issues JWTs that never expire (`exp` omitted). When a database backup leaks, attackers crack 80% of passwords in 10 minutes with a GPU—and stolen JWTs stay valid forever with no way to revoke them.

## 2. How It Works Under the Hood
**Simple Analogy (One-Way Fingerprint + VIP Concert Wristband):**
- **Salted Password Hashing (`argon2` / `bcrypt` / `scrypt`)**: Imagine turning a password into a **one-way blended smoothie with a unique pinch of random spice (salt)**. Even if two users choose `"123456"`, their random salts produce completely different hashes—and the blender is deliberately slow (~100 ms) so attackers cannot guess millions per second!
- **JWT (Access + Refresh Token)**:
  - **Access Token (short-lived, e.g. 15 min)** = A **VIP concert wristband** signed with an unforgeable UV stamp (HMAC/RSA signature). Bouncers (stateless API servers) verify the stamp offline without calling the ticket office!
  - **Refresh Token (longer-lived, stored in DB/HttpOnly cookie)** = Your **re-entry receipt** used to mint a fresh wristband when the 15-minute one expires (and revocable on logout!).
- **Session Cookies**: Server stores session state in Redis/DB and gives the browser an `HttpOnly; Secure; SameSite=Lax` cookie ID—great for traditional web apps where instant revocation matters.

```mermaid
sequenceDiagram
    participant C as Client
    participant API as Auth API
    participant DB as Users & Refresh Store
    C->>API: POST /auth/login { email, password }
    API->>DB: Fetch user + salted passwordHash
    API->>API: Verify via scrypt/bcrypt + timingSafeEqual
    API-->>C: 200 OK { accessToken (15m), refreshToken (7d) }
    C->>API: GET /tasks (Authorization: Bearer <accessToken>)
    API->>API: Verify HMAC signature + exp locally
    API-->>C: 200 OK (User's own tasks)
```

```step-through
{
  "title": "Anatomy of an HS256 JWT (Header.Payload.Signature)",
  "steps": [
    {
      "label": "1. Header (Base64URL)",
      "state": "{ alg: 'HS256', typ: 'JWT' } -> eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
      "note": "Declares algorithm—server MUST still verify alg === 'HS256' and reject 'none'."
    },
    {
      "label": "2. Payload (Base64URL, NOT encrypted!)",
      "state": "{ sub: 'u1', role: 'USER', exp: 1798369200 }",
      "note": "Readable by anyone! Store only non-sensitive identity claims (sub, role, exp)."
    },
    {
      "label": "3. Signature (HMAC-SHA256)",
      "state": "HMAC_SHA256(secret, headerB64 + '.' + payloadB64)",
      "note": "If an attacker edits role from USER to ADMIN, the signature no longer matches and verification rejects with 401."
    }
  ]
}
```

## 3. Trade-offs & When NOT to Use
- **Use JWT Access + Refresh Tokens** for mobile apps, SPAs, and multi-service APIs.
- **Use Server-Side Sessions (Redis + HttpOnly Cookie)** when you want trivial instant logout across all devices on a single web app.

## 4. Production Anti-Patterns
**Anti-Pattern 1: Hardcoding `JWT_SECRET = "secret123"` in source code**
Always load a 32+ byte random secret from `.env` and fail fast on startup if missing.

**Anti-Pattern 2: Returning `passwordHash` inside `/auth/register` or `/users/me`**
Always explicitly pick public fields (`id`, `email`, `role`).

## 5. Feynman Gate Prompt
Explain in 2-3 sentences why passwords must be hashed with a unique per-user salt using slow algorithms like argon2/bcrypt/scrypt instead of SHA-256, and why JWT access tokens are kept short-lived alongside refresh tokens.
