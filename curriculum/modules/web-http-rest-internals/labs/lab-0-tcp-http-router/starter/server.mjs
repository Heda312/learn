import net from "node:net";

const DEFAULT_MAX_HEADER_BYTES = 8192;
const DEFAULT_MAX_BODY_BYTES = 65536;

/**
 * Create a raw TCP HTTP/1.1 server without using node:http.
 *
 * @param {Array<{ method: string, pattern: string, handler: (req: any) => Promise<any> | any }>} routes
 * @param {{ maxHeaderBytes?: number, maxBodyBytes?: number }} [options]
 * @returns {net.Server}
 */
export function createRawHttpServer(routes = [], options = {}) {
  const maxHeaderBytes = options.maxHeaderBytes ?? DEFAULT_MAX_HEADER_BYTES;
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;

  // TODO: Implement buffered TCP framing, header normalization, Content-Length validation,
  // keep-alive buffer slicing, :param route matching, 405 Allow header, 404, 400, 413, and 431.
  void routes;
  void maxHeaderBytes;
  void maxBodyBytes;

  return net.createServer((socket) => {
    socket.end(
      "HTTP/1.1 501 Not Implemented\r\nContent-Length: 15\r\nConnection: close\r\n\r\nNot Implemented",
    );
  });
}
