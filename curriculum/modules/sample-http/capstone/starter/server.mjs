import net from "node:net";

/**
 * Create a framing-safe TCP-backed HTTP/1.1 server supporting:
 * - GET /health -> 200 OK {"status":"ok"}
 * - POST /echo  -> 200 OK echoing exact body bytes
 * - Oversized Content-Length -> 413 Content Too Large
 *
 * @returns {net.Server}
 */
export function createHttpServer() {
  return net.createServer((socket) => {
    socket.end("HTTP/1.1 501 Not Implemented\r\nContent-Length: 0\r\n\r\n");
  });
}
