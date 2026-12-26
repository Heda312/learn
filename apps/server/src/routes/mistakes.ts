import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  CreateMistakeLogRequestSchema,
  DeleteMistakeLogResponseSchema,
  DomainSchema,
  KebabIdSchema,
  LocaleSchema,
  MistakeLogItemSchema,
  MistakeLogListResponseSchema,
  UpdateMistakeLogRequestSchema,
} from "@learnforge/shared";
import type { DatabaseHandle } from "../db/index.js";
import { resolveRequestLocale } from "../i18n.js";
import {
  createMistake,
  deleteMistake,
  exportMistakesMarkdown,
  getMistakeById,
  listMistakes,
  updateMistake,
} from "../services/mistakes.js";

const MistakeQuerySchema = z.object({
  domain: DomainSchema.optional(),
  moduleId: KebabIdSchema.optional(),
  topicTag: z.string().trim().min(1).optional(),
  lang: LocaleSchema.optional(),
});

const NumericIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export interface MistakeRoutesDeps {
  dbHandle: DatabaseHandle;
}

export function registerMistakeRoutes(
  app: FastifyInstance,
  deps: MistakeRoutesDeps,
): void {
  const { dbHandle } = deps;

  app.get("/api/mistakes", async (request, reply) => {
    const query = MistakeQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid mistake filter query",
        issues: query.error.issues,
      });
    }

    const items = listMistakes(dbHandle.db, {
      ...(query.data.domain ? { domain: query.data.domain } : {}),
      ...(query.data.moduleId ? { moduleId: query.data.moduleId } : {}),
      ...(query.data.topicTag ? { topicTag: query.data.topicTag } : {}),
    });

    return reply.code(200).send(MistakeLogListResponseSchema.parse({ items }));
  });

  // Register export routes BEFORE /api/mistakes/:id so "export" / "export.md" are never captured by :id.
  const handleMarkdownExport = async (
    request: {
      query: unknown;
      headers: Record<string, string | string[] | undefined>;
    },
    reply: {
      code: (status: number) => {
        header: (k: string, v: string) => {
          header: (k: string, v: string) => { send: (body: string) => unknown };
        };
        send: (body: unknown) => unknown;
      };
    },
  ) => {
    const query = MistakeQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({
        error: "Invalid mistake filter query",
        issues: query.error.issues,
      });
    }

    const items = listMistakes(dbHandle.db, {
      ...(query.data.domain ? { domain: query.data.domain } : {}),
      ...(query.data.moduleId ? { moduleId: query.data.moduleId } : {}),
      ...(query.data.topicTag ? { topicTag: query.data.topicTag } : {}),
    });

    const locale = resolveRequestLocale(request, query.data.lang);
    const markdown = exportMistakesMarkdown(items, locale);
    return reply
      .code(200)
      .header("Content-Type", "text/markdown; charset=utf-8")
      .header(
        "Content-Disposition",
        'attachment; filename="learnforge-mistakes.md"',
      )
      .send(markdown);
  };

  app.get("/api/mistakes/export.md", handleMarkdownExport);
  app.get("/api/mistakes/export", handleMarkdownExport);

  app.post("/api/mistakes", async (request, reply) => {
    const parsed = CreateMistakeLogRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid mistake log payload",
        issues: parsed.error.issues,
      });
    }

    const created = createMistake(dbHandle.db, parsed.data);
    return reply.code(201).send(MistakeLogItemSchema.parse(created));
  });

  app.get("/api/mistakes/:id", async (request, reply) => {
    const params = NumericIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid mistake ID",
        issues: params.error.issues,
      });
    }

    const item = getMistakeById(dbHandle.db, params.data.id);
    if (!item) {
      return reply
        .code(404)
        .send({ error: `Mistake log #${params.data.id} not found` });
    }

    return reply.code(200).send(MistakeLogItemSchema.parse(item));
  });

  app.patch("/api/mistakes/:id", async (request, reply) => {
    const params = NumericIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid mistake ID",
        issues: params.error.issues,
      });
    }

    const parsed = UpdateMistakeLogRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid mistake log update payload",
        issues: parsed.error.issues,
      });
    }

    const updated = updateMistake(dbHandle.db, params.data.id, parsed.data);
    if (!updated) {
      return reply
        .code(404)
        .send({ error: `Mistake log #${params.data.id} not found` });
    }

    return reply.code(200).send(MistakeLogItemSchema.parse(updated));
  });

  app.delete("/api/mistakes/:id", async (request, reply) => {
    const params = NumericIdParamSchema.safeParse(request.params);
    if (!params.success) {
      return reply.code(400).send({
        error: "Invalid mistake ID",
        issues: params.error.issues,
      });
    }

    const deleted = deleteMistake(dbHandle.db, params.data.id);
    if (!deleted) {
      return reply
        .code(404)
        .send({ error: `Mistake log #${params.data.id} not found` });
    }

    return reply.code(200).send(DeleteMistakeLogResponseSchema.parse({ ok: true }));
  });
}
