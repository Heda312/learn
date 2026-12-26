import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  KebabIdSchema,
  ModuleDetailResponseSchema,
  PathListResponseSchema,
  PathProgressResponseSchema,
  PublicAssessmentResponseSchema,
  TimelineResponseSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import {
  localizeCapstoneReadme,
  localizeCapstoneRubric,
  localizeLearningPath,
  localizeModuleConfig,
  localizeModuleLessons,
  sanitizeAssessmentForClient,
} from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import { resolveRequestLocale } from "../i18n.js";
import {
  computePathProgress,
  computeSingleModulePercent,
  getLearningTimeline,
  listPathSummaries,
} from "../services/progress.js";

const IdParamSchema = z.object({
  id: KebabIdSchema,
});

const ModuleAssessmentParamsSchema = z.object({
  id: KebabIdSchema,
  testType: z.enum(["pretest", "posttest"]),
});

const TimelineQuerySchema = z.object({
  moduleId: KebabIdSchema.optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
});

export interface CurriculumRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
}

export function registerCurriculumRoutes(
  app: FastifyInstance,
  deps: CurriculumRoutesDeps,
): void {
  const { dbHandle, curriculumLoader } = deps;

  app.post("/api/curriculum/sync", async (_request, reply) => {
    try {
      const result = curriculumLoader.sync();
      return reply.code(200).send(result);
    } catch (err) {
      return reply.code(500).send({
        error: "Curriculum sync failed",
        details: err instanceof Error ? err.message : String(err),
      });
    }
  });

  app.get("/api/paths", async (request, reply) => {
    const locale = resolveRequestLocale(request);
    const paths = listPathSummaries(
      dbHandle.db,
      curriculumLoader.getSnapshot(),
      locale,
    );
    return reply.code(200).send(PathListResponseSchema.parse({ paths }));
  });

  app.get("/api/paths/:id", async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid path ID",
        issues: params.error.issues,
      });
    }

    const learningPath = curriculumLoader
      .getSnapshot()
      .pathsById.get(params.data.id);
    if (!learningPath) {
      return reply
        .code(404)
        .send({ error: `Learning path "${params.data.id}" not found` });
    }

    const locale = resolveRequestLocale(request);
    return reply.code(200).send(localizeLearningPath(learningPath, locale));
  });

  app.get("/api/paths/:id/progress", async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid path ID",
        issues: params.error.issues,
      });
    }

    const locale = resolveRequestLocale(request);
    const progress = computePathProgress(
      dbHandle.db,
      curriculumLoader.getSnapshot(),
      params.data.id,
      locale,
    );
    if (!progress) {
      return reply
        .code(404)
        .send({ error: `Learning path "${params.data.id}" not found` });
    }

    return reply.code(200).send(PathProgressResponseSchema.parse(progress));
  });

  app.get("/api/progress/timeline", async (request, reply) => {
    const query = TimelineQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid timeline query parameters",
        issues: query.error.issues,
      });
    }

    const events = getLearningTimeline(dbHandle.db, {
      ...(query.data.moduleId ? { moduleId: query.data.moduleId } : {}),
      ...(query.data.limit !== undefined ? { limit: query.data.limit } : {}),
    });

    return reply.code(200).send(TimelineResponseSchema.parse({ events }));
  });

  app.get("/api/modules/:id", async (request, reply) => {
    const params = IdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid module ID",
        issues: params.error.issues,
      });
    }

    const loaded = curriculumLoader
      .getSnapshot()
      .modulesById.get(params.data.id);
    if (!loaded) {
      return reply
        .code(404)
        .send({ error: `Module "${params.data.id}" not found` });
    }

    const { percentDone, rows } = computeSingleModulePercent(
      dbHandle.db,
      loaded.config,
    );
    const locale = resolveRequestLocale(request);

    const payload = ModuleDetailResponseSchema.parse({
      module: localizeModuleConfig(loaded.config, locale),
      lessons: localizeModuleLessons(loaded, locale),
      capstoneReadme: localizeCapstoneReadme(loaded, locale),
      capstoneRubric: localizeCapstoneRubric(loaded.capstoneRubric, locale),
      progress: rows.map((row) => ({
        moduleId: row.moduleId,
        unitId: row.unitId,
        unitType: row.unitType,
        status: row.status,
        score: row.score,
        commitSha: row.commitSha,
        updatedAt: row.updatedAt,
      })),
      percentDone,
    });

    return reply.code(200).send(payload);
  });

  app.get("/api/modules/:id/assessments/:testType", async (request, reply) => {
    const params = ModuleAssessmentParamsSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid module assessment parameters",
        issues: params.error.issues,
      });
    }

    const loaded = curriculumLoader
      .getSnapshot()
      .modulesById.get(params.data.id);
    if (!loaded) {
      return reply
        .code(404)
        .send({ error: `Module "${params.data.id}" not found` });
    }

    const locale = resolveRequestLocale(request);
    const assessment =
      params.data.testType === "pretest" ? loaded.pretest : loaded.posttest;
    const sanitized = sanitizeAssessmentForClient(assessment, locale);

    return reply
      .code(200)
      .send(PublicAssessmentResponseSchema.parse(sanitized));
  });
}
