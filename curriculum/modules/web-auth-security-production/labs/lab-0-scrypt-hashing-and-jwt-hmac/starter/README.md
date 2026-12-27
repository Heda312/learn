# Lab 0 (Under The Hood): Salted scrypt Hashing & HS256 JWT

Build real cryptographic primitives using Node's built-in `node:crypto` in `cryptoAuth.mjs`:
1. `hashPassword(password)` -> generates a 16-byte random salt, derives a 32-byte key with `crypto.scryptSync`, returns `"<saltHex>:<hashHex>"`.
2. `verifyPassword(password, stored)` -> re-derives using stored salt and compares with `crypto.timingSafeEqual` (returns boolean).
3. `signJwt(payload, secret, { expiresInSec = 900 })` -> builds HS256 JWT (`base64url(header).base64url(payload).signature`) with `exp` claim.
4. `verifyJwt(token, secret)` -> verifies 3 parts, enforces `header.alg === "HS256"` (rejects `"none"`!), verifies HMAC with `timingSafeEqual`, checks `exp > now`, returns decoded payload or throws Error.
