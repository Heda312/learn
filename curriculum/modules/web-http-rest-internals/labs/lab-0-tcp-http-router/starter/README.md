# Lab 0 (Under the Hood): Raw Node TCP HTTP/1.1 Parser & Method/Path Router

Build an HTTP/1.1 server directly on `node:net` (NO `node:http`, Express, or Fastify).

## Requirements (`server.mjs`)
Export `createRawHttpServer(routes, options)` returning a `net.Server` instance:
- `routes`: array of `{ method, pattern, handler }` where `pattern` supports static paths (e.g. `/health`) and single-segment params (e.g. `/users/:id`), and `handler(req)` returns `{ status, headers?, body? }`.
- `options`: `{ maxHeaderBytes = 8192, maxBodyBytes = 65536 }`.
- Each parsed `req` passed to `handler(req)` must contain:
  - `method` (uppercase string), `path` (pathname without query string), `query` (plain object of query params), `params` (route params object), `version` (`"HTTP/1.1"`), `headers` (lowercase keys, preserving colons in values), and `body` (UTF-8 string).
- Framing & Keep-Alive rules:
  - Buffer TCP chunks until `\r\n\r\n` arrives. If header bytes exceed `maxHeaderBytes`, respond `431 Request Header Fields Too Large` with `Connection: close` and end the socket.
  - Validate request line (`METHOD TARGET HTTP/1.1`) and non-negative integer `Content-Length`. Malformed framing must return `400 Bad Request` with `Connection: close`.
  - If `Content-Length > maxBodyBytes`, return `413 Content Too Large` with `Connection: close`.
  - Wait until `Content-Length` UTF-8 bytes are buffered; slice ONLY consumed bytes so coalesced keep-alive requests on the same socket are processed in order.
  - Compute response `Content-Length` using `Buffer.byteLength(bodyText, "utf8")`.
- Routing rules:
  - If a pattern matches the path and method, invoke `handler(req)`.
  - If a pattern matches the path for OTHER methods only, respond `405 Method Not Allowed` with an `Allow` header listing those methods (e.g. `Allow: GET, POST`).
  - Otherwise respond `404 Not Found`.
