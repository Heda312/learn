import http from "node:http";

export function createProductionServer({ checkDb = async () => true, closeDb = async () => {} } = {}) {
  // TODO: implement /docs/openapi.json, /health/live, /health/ready, /tasks, and shutdown()
  throw new Error("Not implemented");
}
