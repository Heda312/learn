import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  BridgeSnapshotResponseSchema,
  BridgeToolCallRequestSchema,
  BridgeToolCallResponseSchema,
  KebabIdSchema,
  LabStarterArchiveSchema,
  LaunchLabRequestSchema,
  LaunchLabResponseSchema,
  WsBridgeStatusResponseSchema,
} from "@learnforge/shared";
import {
  extractBearerToken,
  isRequestAuthenticated,
  verifyAuthToken,
} from "../auth.js";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import { buildLabStarterArchive } from "../services/starterArchive.js";
import type { WsHub } from "../ws/hub.js";

const StarterParamsSchema = z.object({
  moduleId: KebabIdSchema,
  labId: KebabIdSchema,
});

export interface WsBridgeRoutesDeps {
  authToken: string;
  dbHandle: DatabaseHandle;
  wsHub: WsHub;
  curriculumLoader: CurriculumLoader;
}

function resolveStarterArchiveUrl(
  request: FastifyRequest,
  moduleId: string,
  labId: string,
): string {
  const configuredBase = process.env.PUBLIC_BASE_URL?.trim();
  const baseUrl = configuredBase
    ? configuredBase.replace(/\/+$/, "")
    : (() => {
        const forwardedProto = request.headers["x-forwarded-proto"];
        const proto =
          typeof forwardedProto === "string" && forwardedProto.trim().length > 0
            ? forwardedProto.split(",")[0]!.trim()
            : request.protocol;
        const forwardedHost = request.headers["x-forwarded-host"];
        const host =
          typeof forwardedHost === "string" && forwardedHost.trim().length > 0
            ? forwardedHost.split(",")[0]!.trim()
            : (request.headers.host ?? "127.0.0.1:3000");
        return `${proto}://${host}`;
      })();

  return `${baseUrl}/api/labs/${encodeURIComponent(moduleId)}/${encodeURIComponent(labId)}/starter`;
}

export function registerWsBridgeRoutes(
  app: FastifyInstance,
  deps: WsBridgeRoutesDeps,
): void {
  const { authToken, dbHandle, wsHub, curriculumLoader } = deps;

  // VS Code Extension WebSocket endpoint — strictly enforces Authorization: Bearer <token>
  app.get(
    "/ws",
    {
      websocket: true,
      preValidation: async (request, reply) => {
        const bearerToken = extractBearerToken(request);
        if (!verifyAuthToken(bearerToken, authToken)) {
          return reply.code(401).send({ error: "Unauthorized" });
        }
      },
    },
    (socket) => {
      wsHub.attachExtensionSocket(socket);
    },
  );

  // Web Portal live status & ASK_FROM_EDITOR stream — accepts signed session cookie or Bearer auth
  app.get(
    "/ws/ui",
    {
      websocket: true,
      preValidation: async (request, reply) => {
        if (!isRequestAuthenticated(request, authToken, dbHandle)) {
          return reply.code(401).send({ error: "Unauthorized" });
        }
      },
    },
    (socket) => {
      wsHub.attachUiSocket(socket);
    },
  );

  app.get("/api/ws/status", async (_request, reply) => {
    return reply
      .code(200)
      .send(WsBridgeStatusResponseSchema.parse(wsHub.getStatus()));
  });

  app.post("/api/ws/snapshot", async (_request, reply) => {
    const result = await wsHub.requestSnapshot();
    return reply.code(200).send(BridgeSnapshotResponseSchema.parse(result));
  });

  app.post("/api/ws/tool", async (request, reply) => {
    const parsed = BridgeToolCallRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid tool call payload",
        issues: parsed.error.issues,
      });
    }

    const result = await wsHub.callTool(parsed.data.tool, parsed.data.args);
    return reply.code(200).send(BridgeToolCallResponseSchema.parse(result));
  });

  app.get("/api/labs/:moduleId/:labId/starter", async (request, reply) => {
    const params = StarterParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid lab starter parameters",
        issues: params.error.issues,
      });
    }

    const archive = buildLabStarterArchive(
      curriculumLoader.getSnapshot(),
      params.data.moduleId,
      params.data.labId,
    );
    if (!archive) {
      return reply.code(404).send({
        error: `Starter archive for "${params.data.moduleId}/${params.data.labId}" not found`,
      });
    }

    return reply.code(200).send(LabStarterArchiveSchema.parse(archive));
  });

  app.post("/api/labs/launch", async (request, reply) => {
    const parsed = LaunchLabRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid launch lab payload",
        issues: parsed.error.issues,
      });
    }

    const { moduleId, labId } = parsed.data;
    const archive = buildLabStarterArchive(
      curriculumLoader.getSnapshot(),
      moduleId,
      labId,
    );
    if (!archive) {
      return reply.code(404).send({
        error: `Lab or capstone "${moduleId}/${labId}" not found`,
      });
    }

    const starterArchiveUrl = resolveStarterArchiveUrl(request, moduleId, labId);
    const result = await wsHub.launchLab({
      moduleId,
      labId,
      labType: archive.labType,
      starterArchiveUrl,
    });

    return reply.code(200).send(LaunchLabResponseSchema.parse(result));
  });
}
