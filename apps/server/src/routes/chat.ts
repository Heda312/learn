import type { FastifyInstance } from "fastify";
import { ChatMessageRequestSchema } from "@learnforge/shared";
import {
  LlmNotConfiguredError,
  LlmUpstreamError,
} from "../ai/llmClient.js";
import {
  ChatOrchestratorError,
  type AiTutorOrchestrator,
} from "../ai/orchestrator.js";

export interface ChatRoutesDeps {
  orchestrator: AiTutorOrchestrator;
}

export function registerChatRoutes(
  app: FastifyInstance,
  deps: ChatRoutesDeps,
): void {
  const { orchestrator } = deps;

  app.post("/api/chat", async (request, reply) => {
    const parsed = ChatMessageRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid chat message payload",
        issues: parsed.error.issues,
      });
    }

    try {
      const result = await orchestrator.handleChatMessage(parsed.data);
      return reply.code(200).send(result);
    } catch (err) {
      if (
        err instanceof ChatOrchestratorError ||
        err instanceof LlmNotConfiguredError ||
        err instanceof LlmUpstreamError
      ) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });
}
