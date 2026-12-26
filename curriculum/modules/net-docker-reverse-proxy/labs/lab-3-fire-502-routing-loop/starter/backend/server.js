const http = require("node:http");

const bindHost = process.env.BIND_HOST || "127.0.0.1";

const server = http.createServer((req, res) => {
  if (req.url === "/status" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, backend: "api-backend", path: req.url }));
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found", path: req.url }));
});

server.listen(3000, bindHost, () => {
  console.log(`api-backend listening on ${bindHost}:3000`);
});
