import http from "node:http";

/**
 * Create a checkout HTTP server hardened against malformed payloads and slow/failing upstreams.
 *
 * @param {{ inventoryUrl: string, timeoutMs?: number, maxBodyBytes?: number }} options
 * @returns {http.Server}
 */
export function createCheckoutServer({
  inventoryUrl,
  timeoutMs = 1000,
  maxBodyBytes = 16384,
}) {
  // TODO: Enforce 415 Content-Type, 413 maxBodyBytes, 400 invalid JSON,
  // 422 schema + prototype-pollution validation, and upstream AbortSignal.timeout -> 504 / 502.
  void inventoryUrl;
  void timeoutMs;
  void maxBodyBytes;

  return http.createServer((_req, res) => {
    res.writeHead(501, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not implemented" }));
  });
}
