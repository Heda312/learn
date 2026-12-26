import crypto from "node:crypto";
import "@fastify/cookie";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  AuthLoginRequestSchema,
  AuthStatusResponseSchema,
  ChangePasswordRequestSchema,
  ChangePasswordResponseSchema,
} from "@learnforge/shared";
import {
  ownerAuth,
  type DatabaseHandle,
  type OwnerAuthRow,
} from "./db/index.js";

export const AUTH_COOKIE_NAME = "learnforge_token";
export const DEFAULT_AUTH_USERNAME = "admin";

const SESSION_COOKIE_PREFIX = "lf1";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LEN = 64;

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_FAILURES = 20;

const PUBLIC_API_PATHS = new Set<string>([
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/status",
  "/api/webhooks/github",
]);

interface SessionPayload {
  u: string;
  v: number;
  iat: number;
  exp: number;
}

export interface AuthConfigOptions {
  authToken: string;
  dbHandle: DatabaseHandle;
  initialUsername?: string;
  initialPassword?: string;
}

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function verifyAuthToken(
  candidate: string | undefined,
  expected: string,
): boolean {
  if (!candidate || !expected) {
    return false;
  }
  const candidateDigest = sha256(candidate);
  const expectedDigest = sha256(expected);
  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(password, salt, SCRYPT_KEY_LEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    })
    .toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(
  candidate: string,
  storedHash: string,
): boolean {
  if (!candidate || !storedHash) {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  let expectedBuf: Buffer;
  try {
    expectedBuf = Buffer.from(expectedHex, "hex");
  } catch {
    return false;
  }
  if (expectedBuf.length !== SCRYPT_KEY_LEN) {
    return false;
  }

  const candidateBuf = crypto.scryptSync(candidate, salt, SCRYPT_KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });

  if (candidateBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

function constantTimeUsernameMatch(candidate: string, expected: string): boolean {
  const a = sha256(candidate.trim().toLowerCase());
  const b = sha256(expected.trim().toLowerCase());
  return crypto.timingSafeEqual(a, b);
}

function signSessionPart(payloadB64Url: string, signingSecret: string): string {
  return crypto
    .createHmac("sha256", signingSecret)
    .update(payloadB64Url, "utf8")
    .digest("hex");
}

export function createSessionCookieValue(
  owner: Pick<OwnerAuthRow, "username" | "sessionVersion">,
  signingSecret: string,
  nowMs: number = Date.now(),
): string {
  const iat = Math.floor(nowMs / 1000);
  const payload: SessionPayload = {
    u: owner.username,
    v: owner.sessionVersion,
    iat,
    exp: iat + SESSION_TTL_SECONDS,
  };
  const payloadB64Url = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const sig = signSessionPart(payloadB64Url, signingSecret);
  return `${SESSION_COOKIE_PREFIX}.${payloadB64Url}.${sig}`;
}

export function verifySessionCookieValue(
  cookieValue: string | undefined,
  signingSecret: string,
  owner: Pick<OwnerAuthRow, "username" | "sessionVersion">,
  nowMs: number = Date.now(),
): boolean {
  if (!cookieValue || !signingSecret) {
    return false;
  }
  const parts = cookieValue.split(".");
  if (parts.length !== 3 || parts[0] !== SESSION_COOKIE_PREFIX) {
    return false;
  }
  const [, payloadB64Url, sigHex] = parts;
  if (!payloadB64Url || !sigHex) {
    return false;
  }

  const expectedSigHex = signSessionPart(payloadB64Url, signingSecret);
  const candidateSigBuf = Buffer.from(sigHex, "utf8");
  const expectedSigBuf = Buffer.from(expectedSigHex, "utf8");
  if (
    candidateSigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(candidateSigBuf, expectedSigBuf)
  ) {
    return false;
  }

  let parsed: unknown;
  try {
    const json = Buffer.from(payloadB64Url, "base64url").toString("utf8");
    parsed = JSON.parse(json) as unknown;
  } catch {
    return false;
  }

  if (parsed === null || typeof parsed !== "object") {
    return false;
  }
  const record = parsed as Record<string, unknown>;
  if (
    typeof record["u"] !== "string" ||
    typeof record["v"] !== "number" ||
    typeof record["exp"] !== "number"
  ) {
    return false;
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (record["exp"] <= nowSec) {
    return false;
  }

  if (record["v"] !== owner.sessionVersion) {
    return false;
  }

  return constantTimeUsernameMatch(record["u"], owner.username);
}

export function ensureOwnerAuth(
  dbHandle: DatabaseHandle,
  initialUsername: string,
  initialPassword: string,
): OwnerAuthRow {
  const existing = dbHandle.db
    .select()
    .from(ownerAuth)
    .where(eq(ownerAuth.id, 1))
    .get();
  if (existing) {
    return existing;
  }

  const cleanUsername = initialUsername.trim() || DEFAULT_AUTH_USERNAME;
  const now = Date.now();
  const inserted = dbHandle.db
    .insert(ownerAuth)
    .values({
      id: 1,
      username: cleanUsername,
      passwordHash: hashPassword(initialPassword),
      sessionVersion: 1,
      updatedAt: now,
    })
    .returning()
    .get();
  return inserted;
}

export function getOwnerAuth(dbHandle: DatabaseHandle): OwnerAuthRow | undefined {
  return dbHandle.db
    .select()
    .from(ownerAuth)
    .where(eq(ownerAuth.id, 1))
    .get();
}

export function extractBearerToken(
  request: FastifyRequest,
): string | undefined {
  const authHeader = request.headers.authorization;
  if (typeof authHeader === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    const bearerToken = match?.[1]?.trim();
    if (bearerToken) {
      return bearerToken;
    }
  }
  return undefined;
}

export function extractCookieToken(
  request: FastifyRequest,
): string | undefined {
  const cookieToken = request.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.length > 0) {
    return cookieToken;
  }
  return undefined;
}

export function extractRequestToken(
  request: FastifyRequest,
): string | undefined {
  return extractBearerToken(request) ?? extractCookieToken(request);
}

export function isRequestAuthenticated(
  request: FastifyRequest,
  authToken: string,
  dbHandle: DatabaseHandle,
): boolean {
  const bearerToken = extractBearerToken(request);
  if (bearerToken && verifyAuthToken(bearerToken, authToken)) {
    return true;
  }

  const cookieToken = extractCookieToken(request);
  if (!cookieToken) {
    return false;
  }

  const owner = getOwnerAuth(dbHandle);
  if (!owner) {
    return false;
  }
  return verifySessionCookieValue(cookieToken, authToken, owner);
}

function getPathname(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf("?");
  return queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
}

function setSessionCookie(
  reply: FastifyReply,
  owner: Pick<OwnerAuthRow, "username" | "sessionVersion">,
  signingSecret: string,
): void {
  const cookieValue = createSessionCookieValue(owner, signingSecret);
  reply.setCookie(AUTH_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production",
  });
}

export function registerAuth(
  app: FastifyInstance,
  options: AuthConfigOptions,
): void {
  const { authToken, dbHandle } = options;
  const initialUsername =
    options.initialUsername?.trim() ||
    process.env.AUTH_USERNAME?.trim() ||
    DEFAULT_AUTH_USERNAME;
  const initialPassword =
    options.initialPassword && options.initialPassword.length > 0
      ? options.initialPassword
      : process.env.AUTH_PASSWORD && process.env.AUTH_PASSWORD.length > 0
        ? process.env.AUTH_PASSWORD
        : authToken;

  ensureOwnerAuth(dbHandle, initialUsername, initialPassword);

  const failedAttemptsByIp = new Map<string, number[]>();

  const isRateLimited = (ip: string, now: number): boolean => {
    const entries = failedAttemptsByIp.get(ip);
    if (!entries) return false;
    const recent = entries.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (recent.length === 0) {
      failedAttemptsByIp.delete(ip);
      return false;
    }
    failedAttemptsByIp.set(ip, recent);
    return recent.length >= RATE_LIMIT_MAX_FAILURES;
  };

  const recordFailure = (ip: string, now: number): void => {
    const existing = failedAttemptsByIp.get(ip) ?? [];
    const recent = existing.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    recent.push(now);
    failedAttemptsByIp.set(ip, recent);
  };

  app.addHook(
    "onRequest",
    async (request: FastifyRequest, reply: FastifyReply) => {
      const pathname = getPathname(request.url);
      if (!pathname.startsWith("/api/") && pathname !== "/api") {
        return;
      }
      if (PUBLIC_API_PATHS.has(pathname)) {
        return;
      }

      if (!isRequestAuthenticated(request, authToken, dbHandle)) {
        return reply.code(401).send({ error: "Unauthorized" });
      }
    },
  );

  app.post("/api/auth/login", async (request, reply) => {
    const now = Date.now();
    const clientIp = request.ip || "unknown";
    if (isRateLimited(clientIp, now)) {
      return reply
        .code(429)
        .send({ error: "Too many failed login attempts. Try again later." });
    }

    const parsed = AuthLoginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid login payload",
        issues: parsed.error.issues,
      });
    }

    const owner = getOwnerAuth(dbHandle);
    if (!owner) {
      return reply.code(500).send({ error: "Owner account not initialized" });
    }

    const usernameOk = constantTimeUsernameMatch(
      parsed.data.username,
      owner.username,
    );
    const passwordOk = verifyPassword(parsed.data.password, owner.passwordHash);

    if (!usernameOk || !passwordOk) {
      recordFailure(clientIp, now);
      return reply.code(401).send({ error: "Invalid username or password" });
    }

    failedAttemptsByIp.delete(clientIp);
    setSessionCookie(reply, owner, authToken);

    return reply.code(200).send(
      AuthStatusResponseSchema.parse({
        authenticated: true,
        username: owner.username,
      }),
    );
  });

  app.post("/api/auth/logout", async (_request, reply) => {
    reply.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
    });

    return reply.code(200).send(
      AuthStatusResponseSchema.parse({ authenticated: false }),
    );
  });

  app.get("/api/auth/status", async (request, reply) => {
    const authenticated = isRequestAuthenticated(request, authToken, dbHandle);
    const owner = authenticated ? getOwnerAuth(dbHandle) : undefined;
    return reply.code(200).send(
      AuthStatusResponseSchema.parse({
        authenticated,
        ...(owner ? { username: owner.username } : {}),
      }),
    );
  });

  app.post("/api/auth/change-password", async (request, reply) => {
    const parsed = ChangePasswordRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid password change payload",
        issues: parsed.error.issues,
      });
    }

    const owner = getOwnerAuth(dbHandle);
    if (!owner) {
      return reply.code(500).send({ error: "Owner account not initialized" });
    }

    if (!verifyPassword(parsed.data.currentPassword, owner.passwordHash)) {
      return reply.code(401).send({ error: "Current password is incorrect" });
    }

    if (parsed.data.newPassword === parsed.data.currentPassword) {
      return reply.code(400).send({
        error: "New password must be different from current password",
      });
    }

    const nextVersion = owner.sessionVersion + 1;
    const updated = dbHandle.db
      .update(ownerAuth)
      .set({
        passwordHash: hashPassword(parsed.data.newPassword),
        sessionVersion: nextVersion,
        updatedAt: Date.now(),
      })
      .where(eq(ownerAuth.id, 1))
      .returning()
      .get();

    if (!updated) {
      return reply.code(500).send({ error: "Failed to update password" });
    }

    setSessionCookie(reply, updated, authToken);

    return reply.code(200).send(
      ChangePasswordResponseSchema.parse({
        ok: true,
        username: updated.username,
      }),
    );
  });
}
