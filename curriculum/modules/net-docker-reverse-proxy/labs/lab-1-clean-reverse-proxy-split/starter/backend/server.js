const http = require("node:http");

const server = http.createServer((req, res) => {
  if (req.url === "/items" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ service: "api-backend", items: ["router", "switch", "proxy"] }));
    return;
  }
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "healthy" }));
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found", path: req.url }));
});

server.listen(3000, "0.0.0.0", () => {
  console.log("api-backend listening on 0.0.0.0:3000");
});
