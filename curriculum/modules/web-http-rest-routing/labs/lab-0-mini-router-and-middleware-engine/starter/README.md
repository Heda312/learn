# Lab 0 (Under The Hood): Mini HTTP Router & Middleware Engine

Build a mini Express/Hono-style app engine on raw `node:http` in `miniApp.mjs`:
Export `createMiniApp()` returning an object with:
- `use(mw)` — registers `(req, res, next)` middleware run in registration order.
- `route(method, pattern, handler)` — supports static segments and `:param` path parameters (attaching `req.params` and `req.query`).
- `createServer()` — returns a `node:http` Server that runs middlewares, then matches the route (returning `404` JSON if no route matches).
