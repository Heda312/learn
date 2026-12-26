import crypto from "node:crypto";
import "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  AuthLoginRequestSchema,
  AuthStatusResponseSchema,
} from "@learnforge/shared";

export const AUTH_COOKIE_NAME = "learnforge_token";

const PUBLIC_API_PATHS = new Set<string>([
  "/api/health",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/status",
  // Authenticated via strict X-Hub-Signature-256 HMAC-SHA256 against GITHUB_WEBHOOK_SECRET
  "/api/webhooks/github",
]);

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

export function extractRequestToken(request: FastifyRequest): string | undefined {
  const bearerToken = extractBearerToken(request);
  if (bearerToken) {
    return bearerToken;
  }

  const cookieToken = request.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken.length > 0) {
    return cookieToken;
  }

  return undefined;
}

function getPathname(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf("?");
  return queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
}

export function registerAuth(app: FastifyInstance, authToken: string): void {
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

      const token = extractRequestToken(request);
      if (!verifyAuthToken(token, authToken)) {
        return reply.code(401).send({ error: "Unauthorized" });
      }
    },
  );

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = AuthLoginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid login payload",
        issues: parsed.error.issues,
      });
    }

    if (!verifyAuthToken(parsed.data.token, authToken)) {
      return reply.code(401).send({ error: "Invalid token" });
    }

    reply.setCookie(AUTH_COOKIE_NAME, parsed.data.token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
    });

    return reply.code(200).send(
      AuthStatusResponseSchema.parse({ authenticated: true }),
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
    const authenticated = verifyAuthToken(
      extractRequestToken(request),
      authToken,
    );
    return reply.code(200).send(
      AuthStatusResponseSchema.parse({ authenticated }),
    );
  });
}
