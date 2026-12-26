import type { FastifyInstance } from "fastify";
import {
  GitHubGradeWebhookPayloadSchema,
  MlLabReportPayloadSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import {
  WebhookProcessingError,
  processGitHubGradeWebhook,
  verifyGitHubWebhookSignature,
} from "../services/githubWebhook.js";
import {
  MlReportProcessingError,
  evaluateAndRecordMlLabReport,
} from "../services/mlReport.js";

export interface WebhookRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
  webhookSecret?: string;
}

export async function registerWebhookRoutes(
  app: FastifyInstance,
  deps: WebhookRoutesDeps,
): Promise<void> {
  const { dbHandle, curriculumLoader } = deps;
  const resolvedWebhookSecret =
    deps.webhookSecret !== undefined
      ? deps.webhookSecret
      : process.env.GITHUB_WEBHOOK_SECRET;

  // Encapsulated plugin preserves exact raw request bytes for HMAC-SHA256 verification
  // without affecting JSON parsing on any other Fastify route.
  await app.register(async (webhookScope) => {
    webhookScope.addContentTypeParser(
      "application/json",
      { parseAs: "buffer" },
      (_req, body, done) => {
        done(null, body);
      },
    );

    webhookScope.addContentTypeParser(
      "text/plain",
      { parseAs: "buffer" },
      (_req, body, done) => {
        done(null, body);
      },
    );

    webhookScope.post("/api/webhooks/github", async (request, reply) => {
      const rawBody = Buffer.isBuffer(request.body)
        ? request.body
        : typeof request.body === "string"
          ? Buffer.from(request.body, "utf8")
          : Buffer.alloc(0);

      const signatureHeader = request.headers["x-hub-signature-256"];
      if (
        !verifyGitHubWebhookSignature(
          rawBody,
          signatureHeader,
          resolvedWebhookSecret,
        )
      ) {
        return reply.code(401).send({
          error: "Invalid or missing GitHub webhook signature",
        });
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawBody.toString("utf8")) as unknown;
      } catch {
        return reply.code(400).send({ error: "Invalid JSON payload" });
      }

      const parsed = GitHubGradeWebhookPayloadSchema.safeParse(rawJson);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "Invalid GitHub grade webhook payload",
          issues: parsed.error.issues,
        });
      }

      try {
        const result = processGitHubGradeWebhook(
          dbHandle,
          curriculumLoader.getSnapshot(),
          parsed.data,
        );
        return reply.code(200).send(result);
      } catch (err) {
        if (err instanceof WebhookProcessingError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    });
  });

  // Protected by static APP_AUTH_TOKEN (via registerAuth)
  app.post("/api/labs/ml-report", async (request, reply) => {
    const parsed = MlLabReportPayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid ML lab report payload",
        issues: parsed.error.issues,
      });
    }

    try {
      const result = evaluateAndRecordMlLabReport(
        dbHandle,
        curriculumLoader.getSnapshot(),
        parsed.data,
      );
      return reply.code(200).send(result);
    } catch (err) {
      if (err instanceof MlReportProcessingError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });
}
