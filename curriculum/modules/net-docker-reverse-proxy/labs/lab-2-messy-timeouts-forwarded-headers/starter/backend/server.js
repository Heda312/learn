const http = require("node:http");

const mode = process.env.MODE || "healthy";
const instanceName = process.env.INSTANCE_NAME || "api";

const server = http.createServer((req, res) => {
  if (req.url === "/hang") {
    setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, delayed: true }));
      }
    }, 15000);
    return;
  }

  if (req.url === "/flaky" && mode === "flaky") {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "temporary overload", instance: instanceName }));
    return;
  }

  if (req.url === "/flaky") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, servedBy: instanceName }));
    return;
  }

  if (req.url === "/whoami") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        instance: instanceName,
        xRealIp: req.headers["x-real-ip"] || null,
        xForwardedFor: req.headers["x-forwarded-for"] || null,
        xForwardedProto: req.headers["x-forwarded-proto"] || null,
      }),
    );
    return;
  }

  if (req.url === "/upload" && req.method === "POST") {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ uploaded: true }));
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "Not Found" }));
});

server.listen(3000, "0.0.0.0", () => {
  console.log(`${instanceName} listening on 0.0.0.0:3000 (mode=${mode})`);
});
