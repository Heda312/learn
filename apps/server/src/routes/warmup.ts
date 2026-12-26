import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  LocaleSchema,
  SubmitWarmupRequestSchema,
  SubmitWarmupResponseSchema,
  WarmupResponseSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import { resolveRequestLocale } from "../i18n.js";
import {
  WarmupValidationError,
  selectWarmupItems,
  submitWarmup,
} from "../services/warmup.js";

const WarmupQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(10).default(3),
  lang: LocaleSchema.optional(),
});

export interface WarmupRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
}

export function registerWarmupRoutes(
  app: FastifyInstance,
  deps: WarmupRoutesDeps,
): void {
  const { dbHandle, curriculumLoader } = deps;

  app.get("/api/warmup", async (request, reply) => {
    const query = WarmupQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid warmup query parameters",
        issues: query.error.issues,
      });
    }

    const locale = resolveRequestLocale(request, query.data.lang);
    const warmup = selectWarmupItems(
      dbHandle.db,
      curriculumLoader.getSnapshot(),
      query.data.limit,
      locale,
    );
    return reply.code(200).send(WarmupResponseSchema.parse(warmup));
  });

  app.post("/api/warmup/submit", async (request, reply) => {
    const parsed = SubmitWarmupRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid warmup submission payload",
        issues: parsed.error.issues,
      });
    }

    try {
      const locale = resolveRequestLocale(request, parsed.data.locale);
      const result = submitWarmup(
        dbHandle,
        curriculumLoader.getSnapshot(),
        parsed.data,
        locale,
      );
      return reply.code(200).send(SubmitWarmupResponseSchema.parse(result));
    } catch (err) {
      if (err instanceof WarmupValidationError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });
}
