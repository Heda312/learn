import http from "node:http";

/**
 * Intentionally broken production REST handler — diagnose using incident.log and fix all bugs.
 *
 * @param {{ apiToken: string, store: { save: (ticket: any) => Promise<any> } }} options
 * @returns {http.Server}
 */
export function createTicketServer({ apiToken, store }) {
  return http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }

    if (req.method === "POST" && req.url === "/tickets") {
      // BUG 1: Missing return after 401 response causes ERR_HTTP_HEADERS_SENT
      if (req.headers.authorization !== `Bearer ${apiToken}`) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
      }

      // BUG 2: Parsing JSON inside 'data' event breaks whenever payload spans multiple TCP chunks
      req.on("data", (chunk) => {
        const body = JSON.parse(chunk.toString("utf8"));

        // BUG 3: Validation does not return 422 / stops nothing
        if (!body.title) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false }));
        }

        // BUG 4: Unawaited store.save() triggers UnhandledPromiseRejection and lies with 200 OK
        store.save({ title: body.title, description: body.description ?? "" });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  });
}
