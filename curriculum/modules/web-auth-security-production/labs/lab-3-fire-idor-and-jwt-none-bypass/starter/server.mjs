import crypto from "node:crypto";
import http from "node:http";

export function createVulnerableServer({ secret = "s3cr3t", allowedOrigins = ["https://trusted.app"] } = {}) {
  const tasks = [
    { id: "t1", userId: "u-alice", title: "Alice private task" },
    { id: "t2", userId: "u-bob", title: "Bob private task" },
  ];

  function parseAuth(req) {
    const auth = req.headers.authorization ?? "";
    if (!auth.startsWith("Bearer ")) return null;
    const parts = auth.slice(7).split(".");
    if (parts.length !== 3) return null;
    const hdr = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    // BUG 1: accepts alg: "none" without checking signature!
    if (hdr.alg === "none") return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    const expected = crypto.createHmac("sha256", secret).update(`${parts[0]}.${parts[1]}`).digest("base64url");
    if (parts[2] !== expected) return null;
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  }

  return http.createServer((req, res) => {
    // BUG 2: reflects ANY Origin!
    if (req.headers.origin) res.setHeader("Access-Control-Allow-Origin", req.headers.origin);

    const user = parseAuth(req);
    if (!user) { res.writeHead(401); res.end(JSON.stringify({ error: "Unauthorized" })); return; }

    const url = new URL(req.url, "http://localhost");
    if (req.method === "DELETE" && url.pathname.startsWith("/tasks/")) {
      const id = url.pathname.slice("/tasks/".length);
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx === -1) { res.writeHead(404); res.end(); return; }
      // BUG 3: IDOR — never checks if tasks[idx].userId === user.sub!
      tasks.splice(idx, 1);
      res.writeHead(204);
      res.end();
      return;
    }

    res.writeHead(404);
    res.end();
  });
}
