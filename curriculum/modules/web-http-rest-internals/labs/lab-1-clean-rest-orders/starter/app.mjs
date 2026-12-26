import http from "node:http";

/**
 * Create a clean RESTful Orders HTTP server with Idempotency-Key support
 * and strict RFC 9110 status semantics.
 *
 * @returns {http.Server}
 */
export function createOrdersServer() {
  // TODO: Implement POST /orders (with Idempotency-Key replay & 409 mismatch),
  // GET /orders, GET /orders/:id, PATCH /orders/:id/status, DELETE /orders/:id (204 empty body),
  // and 405 Method Not Allowed with Allow header.
  return http.createServer((_req, res) => {
    res.writeHead(501, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not implemented" }));
  });
}
