import http from "node:http";

/**
 * Mini Capstone: Resilient REST Payment Gateway Service.
 *
 * @param {{ paymentUrl: string, timeoutMs?: number, maxBodyBytes?: number }} options
 * @returns {http.Server}
 */
export function createGatewayServer({
  paymentUrl,
  timeoutMs = 800,
  maxBodyBytes = 8192,
}) {
  // TODO: Implement GET /health, POST /charges (415/413/400/422, Idempotency-Key replay & 409,
  // AbortSignal.timeout -> 504 / 502, 201 + Location), GET /charges/:id, and 405 + Allow.
  void paymentUrl;
  void timeoutMs;
  void maxBodyBytes;

  return http.createServer((_req, res) => {
    res.writeHead(501, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not implemented" }));
  });
}
