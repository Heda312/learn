import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  CurriculumEditorOverviewResponseSchema,
  DeleteModuleOverlayResponseSchema,
  DeleteModuleUnitResponseSchema,
  EditableModuleDetailResponseSchema,
  KebabIdSchema,
  ParseModuleUploadRequestSchema,
  ParseModuleUploadResponseSchema,
  RestoreHiddenModuleResponseSchema,
  SaveModuleOverlayRequestSchema,
  SaveModuleOverlayResponseSchema,
} from "@learnforge/shared";
import type { CurriculumLoader } from "../curriculum/loader.js";
import type { DatabaseHandle } from "../db/index.js";
import {
  CurriculumEditorError,
  deleteOrResetModuleOverlay,
  deleteUnitFromModuleOverlay,
  exportModuleBundleJson,
  exportModuleBundleZip,
  getCurriculumEditorOverview,
  getEditableModuleDetail,
  parseUploadedModule,
  restoreHiddenGitModule,
  saveModuleOverlay,
} from "../services/curriculumEditor.js";

const ModuleIdParamSchema = z.object({
  id: KebabIdSchema,
});

const ModuleUnitParamSchema = z.object({
  id: KebabIdSchema,
  unitId: KebabIdSchema,
});

const DeleteModuleQuerySchema = z.object({
  mode: z.enum(["auto", "reset", "delete"]).default("auto"),
});

const ExportFormatQuerySchema = z.object({
  format: z.enum(["zip", "json"]).default("zip"),
});

export interface CurriculumEditorRoutesDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
}

export function registerCurriculumEditorRoutes(
  app: FastifyInstance,
  deps: CurriculumEditorRoutesDeps,
): void {
  const { dbHandle, curriculumLoader } = deps;

  app.get("/api/curriculum-editor/overview", async (_request, reply) => {
    const overview = getCurriculumEditorOverview(
      curriculumLoader.getSnapshot(),
    );
    return reply
      .code(200)
      .send(CurriculumEditorOverviewResponseSchema.parse(overview));
  });

  app.get("/api/curriculum-editor/modules/:id", async (request, reply) => {
    const params = ModuleIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid module ID",
        issues: params.error.issues,
      });
    }

    try {
      const detail = getEditableModuleDetail(
        curriculumLoader.getSnapshot(),
        params.data.id,
      );
      return reply
        .code(200)
        .send(EditableModuleDetailResponseSchema.parse(detail));
    } catch (err) {
      if (err instanceof CurriculumEditorError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post(
    "/api/curriculum-editor/modules/parse-upload",
    { bodyLimit: 18 * 1024 * 1024 },
    async (request, reply) => {
      const body = ParseModuleUploadRequestSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({
          error: "Invalid module upload payload",
          issues: body.error.issues,
        });
      }

      try {
        const parsed = parseUploadedModule(
          curriculumLoader.getSnapshot(),
          body.data,
        );
        return reply
          .code(200)
          .send(ParseModuleUploadResponseSchema.parse(parsed));
      } catch (err) {
        if (err instanceof CurriculumEditorError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.post(
    "/api/curriculum-editor/modules",
    { bodyLimit: 18 * 1024 * 1024 },
    async (request, reply) => {
      const body = SaveModuleOverlayRequestSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({
          error: "Invalid module overlay payload",
          issues: body.error.issues,
        });
      }

      try {
        const saved = saveModuleOverlay(
          dbHandle,
          curriculumLoader,
          body.data,
        );
        return reply
          .code(200)
          .send(SaveModuleOverlayResponseSchema.parse(saved));
      } catch (err) {
        if (err instanceof CurriculumEditorError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.delete("/api/curriculum-editor/modules/:id", async (request, reply) => {
    const params = ModuleIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid module ID",
        issues: params.error.issues,
      });
    }

    const query = DeleteModuleQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid delete mode (expected auto, reset, or delete)",
        issues: query.error.issues,
      });
    }

    try {
      const result = deleteOrResetModuleOverlay(
        dbHandle,
        curriculumLoader,
        params.data.id,
        query.data.mode,
      );
      return reply
        .code(200)
        .send(DeleteModuleOverlayResponseSchema.parse(result));
    } catch (err) {
      if (err instanceof CurriculumEditorError) {
        return reply.code(err.statusCode).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post(
    "/api/curriculum-editor/modules/:id/restore",
    async (request, reply) => {
      const params = ModuleIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module ID",
          issues: params.error.issues,
        });
      }

      try {
        const result = restoreHiddenGitModule(
          dbHandle,
          curriculumLoader,
          params.data.id,
        );
        return reply
          .code(200)
          .send(RestoreHiddenModuleResponseSchema.parse(result));
      } catch (err) {
        if (err instanceof CurriculumEditorError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.delete(
    "/api/curriculum-editor/modules/:id/units/:unitId",
    async (request, reply) => {
      const params = ModuleUnitParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module or unit ID",
          issues: params.error.issues,
        });
      }

      try {
        const result = deleteUnitFromModuleOverlay(
          dbHandle,
          curriculumLoader,
          params.data.id,
          params.data.unitId,
        );
        return reply
          .code(200)
          .send(DeleteModuleUnitResponseSchema.parse(result));
      } catch (err) {
        if (err instanceof CurriculumEditorError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );

  app.get(
    "/api/curriculum-editor/modules/:id/export",
    async (request, reply) => {
      const params = ModuleIdParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({
          error: "Invalid module ID",
          issues: params.error.issues,
        });
      }

      const query = ExportFormatQuerySchema.safeParse(request.query);
      if (!query.success) {
        return reply.code(400).send({
          error: "Invalid export format (expected zip or json)",
          issues: query.error.issues,
        });
      }

      try {
        if (query.data.format === "json") {
          const bundle = exportModuleBundleJson(
            curriculumLoader.getSnapshot(),
            params.data.id,
          );
          return reply
            .code(200)
            .header("content-type", "application/json; charset=utf-8")
            .header(
              "content-disposition",
              `attachment; filename="${params.data.id}-bundle.json"`,
            )
            .send(`${JSON.stringify(bundle, null, 2)}\n`);
        }

        const zipBuffer = exportModuleBundleZip(
          curriculumLoader.getSnapshot(),
          params.data.id,
        );
        return reply
          .code(200)
          .header("content-type", "application/zip")
          .header(
            "content-disposition",
            `attachment; filename="${params.data.id}.zip"`,
          )
          .send(zipBuffer);
      } catch (err) {
        if (err instanceof CurriculumEditorError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
    },
  );
}
