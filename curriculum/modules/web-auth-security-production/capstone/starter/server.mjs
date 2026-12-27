import crypto from "node:crypto";
import http from "node:http";

export function createSecureTaskServer({
  jwtSecret = "capstone-secret-key",
  allowedOrigins = ["https://app.local"],
  maxRequestsPerMin = 60,
} = {}) {
  // TODO: implement secure multi-user Task Manager API
  throw new Error("Not implemented");
}
