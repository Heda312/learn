# Case 1 (Clean Build): Register, Login & Refresh Token Flow

Export `createAuthServer({ jwtSecret })` in `server.mjs`:
- `POST /auth/register`: `{ email, password, role = "USER" }` -> hashes password, stores user, returns `201` `{ user: { id, email, role } }` (NEVER return `passwordHash`!). Duplicate email -> `409`.
- `POST /auth/login`: verifies password -> returns `200` `{ accessToken, refreshToken, user: { id, email, role } }` (or `401` on invalid credentials).
- `POST /auth/refresh`: accepts `{ refreshToken }` -> verifies stored refresh token and returns `200` `{ accessToken }` (or `401` if invalid).
- `GET /auth/me`: requires valid `Authorization: Bearer <accessToken>` -> returns `200` `{ user }` (or `401`).
