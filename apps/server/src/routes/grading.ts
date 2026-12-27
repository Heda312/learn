import type { FastifyInstance } from "fastify";
import {
  GitHubGradeWebhookPayloadSchema,
  MlLabReportPayloadSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import {
  GradingServiceError,
  processGitHubGradeWebhook,
  processMlLabReport,
  verifyGitHubWebhookSignature,
} from "../services/grading.js";
import type { WsHub } from "../ws/hub.js";

export interface GradingRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
  wsHub?: WsHub;
  githubWebhookSecret?: string;
}

export async function registerGradingRoutes(
  app: FastifyInstance,
  deps: GradingRoutesDeps,
): Promise<void> {
  const { dbHandle, curriculumLoader, wsHub, githubWebhookSecret } = deps;

  // Encapsulated plugin so raw Buffer body parsing ONLY applies to /api/webhooks/github
  await app.register(async (webhookApp) => {
    webhookApp.removeAllContentTypeParsers();
    webhookApp.addContentTypeParser(
      "application/json",
      { parseAs: "buffer" },
      (_request, body, done) => {
        done(null, body);
      },
    );
    webhookApp.addContentTypeParser(
      "*",
      { parseAs: "buffer" },
      (_request, body, done) => {
        done(null, body);
      },
    );

    webhookApp.post("/api/webhooks/github", async (request, reply) => {
      const rawBody = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.from(
            typeof request.body === "string" ? request.body : "",
            "utf8",
          );

      const rawSignatureHeader = request.headers["x-hub-signature-256"];
      const signatureHeader = Array.isArray(rawSignatureHeader)
        ? rawSignatureHeader[0]
        : rawSignatureHeader;

      if (
        !verifyGitHubWebhookSignature(
          rawBody,
          signatureHeader,
          githubWebhookSecret,
        )
      ) {
        return reply
          .code(401)
          .send({ error: "Invalid or missing X-Hub-Signature-256 signature" });
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody.toString("utf8")) as unknown;
      } catch {
        return reply.code(400).send({ error: "Invalid JSON webhook payload" });
      }

      const parsedPayload =
        GitHubGradeWebhookPayloadSchema.safeParse(parsedJson);
      if (!parsedPayload.success) {
        return reply.code(400).send({
          error: "Invalid GitHub webhook payload",
          issues: parsedPayload.error.issues,
        });
      }

      try {
        const result = processGitHubGradeWebhook(
          dbHandle,
          curriculumLoader.getSnapshot(),
          parsedPayload.data,
        );
        wsHub?.broadcastProgressUpdated(result.moduleId, result.unitId);
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof GradingServiceError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    });
  });

  app.post("/api/labs/ml-report", async (request, reply) => {
    const parsed = MlLabReportPayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid ML lab report payload",
        issues: parsed.error.issues,
      });
    }

    try {
      const result = processMlLabReport(
        dbHandle,
        curriculumLoader.getSnapshot(),
        parsed.data,
      );
      wsHub?.broadcastProgressUpdated(result.moduleId, result.unitId);
      return reply.code(200).send(result);
    } catch (err) {
      if (err instanceof GradingServiceError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });
}
