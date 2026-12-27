import crypto from "node:crypto";

export function hashPassword(password) {
  throw new Error("Not implemented");
}

export function verifyPassword(password, stored) {
  throw new Error("Not implemented");
}

export function signJwt(payload, secret, options = {}) {
  throw new Error("Not implemented");
}

export function verifyJwt(token, secret) {
  throw new Error("Not implemented");
}
