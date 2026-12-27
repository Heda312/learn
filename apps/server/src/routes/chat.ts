import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  ChatMessageRequestSchema,
  ChatModeSchema,
  CompactChatSessionRequestSchema,
  CreateChatSessionRequestSchema,
  DeleteChatSessionResponseSchema,
} from "@learnforge/shared";
import {
  AiOrchestratorError,
  type AiOrchestrator,
} from "../ai/orchestrator.js";
import {
  LlmConfigurationError,
  LlmUpstreamError,
} from "../ai/llmClient.js";
import { resolveRequestLocale } from "../i18n.js";
import type { WsHub } from "../ws/hub.js";

const SessionParamsSchema = z.object({
  id: z.string().min(1),
});

const ListSessionsQuerySchema = z.object({
  moduleId: z.string().min(1).optional(),
  unitId: z.string().min(1).optional(),
  mode: ChatModeSchema.optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
});

export interface ChatRoutesDeps {
  aiOrchestrator: AiOrchestrator;
  wsHub?: WsHub;
}

export function registerChatRoutes(
  app: FastifyInstance,
  deps: ChatRoutesDeps,
): void {
  const { aiOrchestrator, wsHub } = deps;

  app.post("/api/chat", async (request, reply) => {
    const parsed = ChatMessageRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid chat message payload",
        issues: parsed.error.issues,
      });
    }

    try {
      const locale = resolveRequestLocale(request, parsed.data.locale);
      const response = await aiOrchestrator.handleMessage(parsed.data, locale);
      if (response.passedGate || response.unitStatus) {
        wsHub?.broadcastProgressUpdated(
          parsed.data.moduleId,
          parsed.data.unitId,
        );
      }
      return reply.code(200).send(response);
    } catch (err) {
      if (
        err instanceof AiOrchestratorError ||
        err instanceof LlmConfigurationError ||
        err instanceof LlmUpstreamError
      ) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.get("/api/chat/sessions", async (request, reply) => {
    const query = ListSessionsQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid chat sessions query",
        issues: query.error.issues,
      });
    }

    const result = aiOrchestrator.listSessions(query.data);
    return reply.code(200).send(result);
  });

  app.post("/api/chat/sessions", async (request, reply) => {
    const parsed = CreateChatSessionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid create chat session payload",
        issues: parsed.error.issues,
      });
    }

    try {
      const session = aiOrchestrator.createSession(parsed.data);
      return reply.code(201).send(session);
    } catch (err) {
      if (err instanceof AiOrchestratorError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.get("/api/chat/sessions/:id", async (request, reply) => {
    const params = SessionParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid session ID",
        issues: params.error.issues,
      });
    }

    const detail = aiOrchestrator.getSessionDetail(params.data.id);
    if (!detail) {
      return reply
        .code(404)
        .send({ error: `Chat session "${params.data.id}" not found` });
    }

    return reply.code(200).send(detail);
  });

  app.post("/api/chat/sessions/:id/compact", async (request, reply) => {
    const params = SessionParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid session ID",
        issues: params.error.issues,
      });
    }

    const body = CompactChatSessionRequestSchema.safeParse(request.body ?? {});
    if (!body.success) {
      return reply.code(400).send({
        error: "Invalid compact session payload",
        issues: body.error.issues,
      });
    }

    try {
      const result = await aiOrchestrator.compactSession(
        params.data.id,
        body.data,
      );
      if (!result) {
        return reply
          .code(404)
          .send({ error: `Chat session "${params.data.id}" not found` });
      }
      return reply.code(200).send(result);
    } catch (err) {
      if (
        err instanceof AiOrchestratorError ||
        err instanceof LlmConfigurationError ||
        err instanceof LlmUpstreamError
      ) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.delete("/api/chat/sessions/:id", async (request, reply) => {
    const params = SessionParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid session ID",
        issues: params.error.issues,
      });
    }

    const deleted = aiOrchestrator.deleteSession(params.data.id);
    if (!deleted) {
      return reply
        .code(404)
        .send({ error: `Chat session "${params.data.id}" not found` });
    }

    return reply
      .code(200)
      .send(
        DeleteChatSessionResponseSchema.parse({
          ok: true,
          deletedSessionId: params.data.id,
        }),
      );
  });
}
