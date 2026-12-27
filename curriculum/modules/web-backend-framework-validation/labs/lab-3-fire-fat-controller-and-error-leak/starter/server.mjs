import http from "node:http";

export function createTaskApi({ failOnList = false } = {}) {
  const tasks = [{ id: "1", title: "Seed task", done: true }];

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (req.method === "GET" && url.pathname === "/tasks") {
        if (failOnList) throw new Error("postgres://admin:secret@db:5432 connection lost");
        let list = tasks;
        if (url.searchParams.has("done")) {
          // BUG 1: Boolean('false') is true!
          const doneVal = Boolean(url.searchParams.get("done"));
          list = list.filter((t) => t.done === doneVal);
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, data: list }));
        return;
      }

      if (req.method === "POST" && url.pathname === "/tasks") {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        // BUG 2: Mass assignment & missing validation!
        const task = { id: String(tasks.length + 1), ...body };
        tasks.push(task);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true, data: task }));
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: false, error: { code: "NOT_FOUND", message: "Not found" } }));
    } catch (err) {
      // BUG 3: Leaks internal message and stack!
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: err.message, stack: err.stack }));
    }
  });
}
