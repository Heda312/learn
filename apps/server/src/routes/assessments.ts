import type { FastifyInstance } from "fastify";
import {
  SubmitAssessmentRequestSchema,
  SubmitAssessmentResponseSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import { resolveRequestLocale } from "../i18n.js";
import {
  AssessmentSubmissionError,
  submitAssessment,
} from "../services/assessments.js";
import type { WsHub } from "../ws/hub.js";

export interface AssessmentRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
  wsHub?: WsHub;
}

export function registerAssessmentRoutes(
  app: FastifyInstance,
  deps: AssessmentRoutesDeps,
): void {
  const { dbHandle, curriculumLoader, wsHub } = deps;

  app.post("/api/assessments/submit", async (request, reply) => {
    const parsed = SubmitAssessmentRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid assessment submission payload",
        issues: parsed.error.issues,
      });
    }

    const loadedModule = curriculumLoader
      .getSnapshot()
      .modulesById.get(parsed.data.moduleId);
    if (!loadedModule) {
      return reply
        .code(404)
        .send({ error: `Module "${parsed.data.moduleId}" not found` });
    }

    try {
      const locale = resolveRequestLocale(request, parsed.data.locale);
      const result = submitAssessment(
        dbHandle,
        loadedModule,
        parsed.data,
        locale,
      );
      wsHub?.broadcastProgressUpdated(parsed.data.moduleId, parsed.data.testType);
      return reply
        .code(200)
        .send(SubmitAssessmentResponseSchema.parse(result));
    } catch (err) {
      if (err instanceof AssessmentSubmissionError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });
}
