import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ChatMessageRequestSchema } from "@learnforge/shared";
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
}
