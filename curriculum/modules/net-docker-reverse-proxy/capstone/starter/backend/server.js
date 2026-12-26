const http = require("node:http");

const instanceName = process.env.INSTANCE_NAME || "api";

const server = http.createServer((req, res) => {
  if (req.url === "/ping" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        ok: true,
        instance: instanceName,
        xRealIp: req.headers["x-real-ip"] || null,
        xForwardedProto: req.headers["x-forwarded-proto"] || null,
      }),
    );
    return;
  }

  if (req.url === "/upload" && req.method === "POST") {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ uploaded: true, instance: instanceName }));
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found" }));
});

server.listen(3000, "0.0.0.0", () => {
  console.log(`${instanceName} listening on 0.0.0.0:3000`);
});
