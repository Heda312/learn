import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  AssessmentTestTypeSchema,
  CustomQuestionExportScopeSchema,
  CustomQuestionsOverviewResponseSchema,
  DeleteCustomQuestionResponseSchema,
  ImportCustomQuestionsRequestSchema,
  ImportCustomQuestionsResponseSchema,
  KebabIdSchema,
  ModuleCustomQuestionsResponseSchema,
  ReorderCustomQuestionsRequestSchema,
  ReorderCustomQuestionsResponseSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import { resolveRequestLocale } from "../i18n.js";
import {
  CustomQuestionError,
  clearCustomQuestions,
  deleteCustomQuestion,
  exportModuleAssessmentJson,
  getModuleCustomQuestions,
  importCustomQuestions,
  listCustomQuestionsOverview,
  reorderCustomQuestions,
} from "../services/customQuestions.js";

const ModuleIdParamSchema = z.object({
  id: KebabIdSchema,
});

const ModuleQuestionParamSchema = z.object({
  id: KebabIdSchema,
  questionId: z.string().trim().min(1),
});

const TestTypeQuerySchema = z.object({
  testType: AssessmentTestTypeSchema,
});

const DeleteQuestionQuerySchema = z.object({
  testType: AssessmentTestTypeSchema,
  hideBase: z
    .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
    .optional()
    .transform((v) => v === true || v === "true" || v === "1"),
});

const ExportQuerySchema = z.object({
  testType: AssessmentTestTypeSchema,
  scope: CustomQuestionExportScopeSchema.default("merged"),
});

export interface CustomQuestionRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
}

export function registerCustomQuestionRoutes(
  app: FastifyInstance,
  deps: CustomQuestionRoutesDeps,
): void {
  const { dbHandle, curriculumLoader } = deps;

  app.get("/api/custom-questions/overview", async (request, reply) => {
    const locale = resolveRequestLocale(request);
    const overview = listCustomQuestionsOverview(
      dbHandle.db,
      curriculumLoader.getSnapshot(),
      locale,
    );
    return reply
      .code(200)
      .send(CustomQuestionsOverviewResponseSchema.parse(overview));
  });

  app.get("/api/modules/:id/custom-questions", async (request, reply) => {
    const params = ModuleIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid module ID",
        issues: params.error.issues,
      });
    }

    const query = TestTypeQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid testType query parameter (expected pretest or posttest)",
        issues: query.error.issues,
      });
    }

    const loadedModule = curriculumLoader
      .getSnapshot()
      .modulesById.get(params.data.id);
    if (!loadedModule) {
      return reply
        .code(404)
        .send({ error: `Module "${params.data.id}" not found` });
    }

    const result = getModuleCustomQuestions(
      dbHandle.db,
      loadedModule,
      query.data.testType,
    );
    return reply
      .code(200)
      .send(ModuleCustomQuestionsResponseSchema.parse(result));
  });

  app.post(
    "/api/modules/:id/custom-questions/import",
    async (request, reply) => {
      const params = ModuleIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module ID",
          issues: params.error.issues,
        });
      }

      const body = ImportCustomQuestionsRequestSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({
          error: "Invalid custom questions payload",
          issues: body.error.issues,
        });
      }

      try {
        const result = importCustomQuestions(
          dbHandle,
          curriculumLoader,
          params.data.id,
          body.data,
        );
        return reply
          .code(200)
          .send(ImportCustomQuestionsResponseSchema.parse(result));
      } catch (err) {
        if (err instanceof CustomQuestionError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.post(
    "/api/modules/:id/custom-questions/reorder",
    async (request, reply) => {
      const params = ModuleIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module ID",
          issues: params.error.issues,
        });
      }

      const body = ReorderCustomQuestionsRequestSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({
          error: "Invalid question reorder payload",
          issues: body.error.issues,
        });
      }

      try {
        const result = reorderCustomQuestions(
          dbHandle,
          curriculumLoader,
          params.data.id,
          body.data,
        );
        return reply
          .code(200)
          .send(ReorderCustomQuestionsResponseSchema.parse(result));
      } catch (err) {
        if (err instanceof CustomQuestionError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.delete("/api/modules/:id/custom-questions", async (request, reply) => {
    const params = ModuleIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid module ID",
        issues: params.error.issues,
      });
    }

    const query = TestTypeQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid testType query parameter (expected pretest or posttest)",
        issues: query.error.issues,
      });
    }

    try {
      const result = clearCustomQuestions(
        dbHandle,
        curriculumLoader,
        params.data.id,
        query.data.testType,
      );
      return reply
        .code(200)
        .send(DeleteCustomQuestionResponseSchema.parse(result));
    } catch (err) {
      if (err instanceof CustomQuestionError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.delete(
    "/api/modules/:id/custom-questions/:questionId",
    async (request, reply) => {
      const params = ModuleQuestionParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module or question ID",
          issues: params.error.issues,
        });
      }

      const query = DeleteQuestionQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send({
          error:
            "Invalid testType query parameter (expected pretest or posttest)",
          issues: query.error.issues,
        });
      }

      try {
        const result = deleteCustomQuestion(
          dbHandle,
          curriculumLoader,
          params.data.id,
          query.data.testType,
          params.data.questionId,
          { hideBase: query.data.hideBase },
        );
        return reply
          .code(200)
          .send(DeleteCustomQuestionResponseSchema.parse(result));
      } catch (err) {
        if (err instanceof CustomQuestionError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.get(
    "/api/modules/:id/custom-questions/export",
    async (request, reply) => {
      const params = ModuleIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module ID",
          issues: params.error.issues,
        });
      }

      const query = ExportQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send({
          error: "Invalid export query parameters",
          issues: query.error.issues,
        });
      }

      const loadedModule = curriculumLoader
        .getSnapshot()
        .modulesById.get(params.data.id);
      if (!loadedModule) {
        return reply
          .code(404)
          .send({ error: `Module "${params.data.id}" not found` });
      }

      const exported = exportModuleAssessmentJson(
        dbHandle.db,
        loadedModule,
        query.data.testType,
        query.data.scope,
      );

      const suffix = query.data.scope === "custom" ? "-custom" : "";
      const filename = `${params.data.id}-${query.data.testType}${suffix}.json`;
      const body = `${JSON.stringify(exported, null, 2)}\n`;

      return reply
        .code(200)
        .header("content-type", "application/json; charset=utf-8")
        .header("content-disposition", `attachment; filename="${filename}"`)
        .send(body);
    },
  );
}
