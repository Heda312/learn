# Mini Capstone: Framing-Safe HTTP Health & Echo Server

Build a minimal HTTP/1.1 server directly on Node's `node:net` TCP socket layer (no `node:http` or Express) that:
1. Buffers fragmented TCP chunks until `\r\n\r\n` and exact `Content-Length` UTF-8 bytes arrive.
2. Responds to `GET /health` with `200 OK` and JSON body `{"status":"ok"}` using accurate `Buffer.byteLength`.
3. Responds to `POST /echo` by echoing the exact UTF-8 request body.
4. Enforces `MAX_HEADER_BYTES` (8192 bytes) and returns `413 Content Too Large` when `Content-Length` exceeds `65536`.
