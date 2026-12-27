import http from "node:http";

export function createManagedServer({ checkDb = async () => true, closeDb = async () => {} } = {}) {
  // TODO: implement /health/live, /health/ready, and graceful shutdown()
  throw new Error("Not implemented");
}
