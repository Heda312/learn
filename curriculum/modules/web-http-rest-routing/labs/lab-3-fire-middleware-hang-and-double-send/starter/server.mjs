import http from "node:http";

export function createBrokenTaskServer({ apiKey = "dev-key" } = {}) {
  const tasks = [{ id: "1", title: "Ship API", done: false }];

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;

    // BUG 1: no return after 401!
    if (req.headers["x-api-key"] !== apiKey) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
    }

    // BUG 2: /:id matches /tasks/stats before /tasks/stats!
    if (req.method === "GET" && pathname.startsWith("/tasks/")) {
      const id = pathname.slice("/tasks/".length);
      const found = tasks.find((t) => t.id === id);
      res.writeHead(found ? 200 : 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify(found ?? { error: `Task ${id} not found` }));
      return;
    }

    if (req.method === "GET" && pathname === "/tasks/stats") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ total: tasks.length, done: tasks.filter((t) => t.done).length }));
      return;
    }

    if (req.method === "PATCH" && pathname.startsWith("/tasks/")) {
      const id = pathname.slice("/tasks/".length);
      const task = tasks.find((t) => t.id === id);
      if (!task) { res.writeHead(404); res.end(); return; }
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      // BUG 3: overwrites title with undefined!
      task.title = body.title;
      task.done = body.done;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(task));
      return;
    }

    res.writeHead(404);
    res.end();
  });
}
