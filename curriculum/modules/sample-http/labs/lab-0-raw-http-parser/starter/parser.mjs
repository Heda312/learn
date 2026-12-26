/**
 * Parse a single raw HTTP/1.1 request string into method, path, version,
 * lowercase headers map, and body string.
 *
 * Throw an Error if the header terminator (\r\n\r\n) or request line is malformed.
 *
 * @param {string} rawRequest
 * @returns {{ method: string, path: string, version: string, headers: Record<string, string>, body: string }}
 */
export function parseHttpRequest(rawRequest) {
  void rawRequest;
  throw new Error("Not implemented: parse raw HTTP/1.1 request");
}
