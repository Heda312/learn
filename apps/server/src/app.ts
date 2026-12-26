import cookie from "@fastify/cookie";
import Fastify, { type FastifyInstance } from "fastify";
import { HealthResponseSchema } from "@learnforge/shared";
import { registerAuth } from "./auth.js";
import { CurriculumLoader } from "./curriculum/loader.js";
import { createDatabase, type DatabaseHandle } from "./db/index.js";
import { registerAssessmentRoutes } from "./routes/assessments.js";
import { registerCurriculumRoutes } from "./routes/curriculum.js";
import { registerMistakeRoutes } from "./routes/mistakes.js";
import { registerWarmupRoutes } from "./routes/warmup.js";

export interface BuildAppOptions {
  authToken: string;
  dbHandle?: DatabaseHandle;
  dbPath?: string;
  curriculumDir?: string;
  curriculumLoader?: CurriculumLoader;
  logger?: boolean;
  runGitPullOnSync?: boolean;
}

export async function buildApp(
  options: BuildAppOptions,
): Promise<FastifyInstance> {
  if (!options.authToken || options.authToken.trim().length === 0) {
    throw new Error("APP_AUTH_TOKEN must be a non-empty string");
  }

  const ownsDb = !options.dbHandle;
  const dbHandle = options.dbHandle ?? createDatabase(options.dbPath);

  let curriculumLoader: CurriculumLoader;
  try {
    curriculumLoader =
      options.curriculumLoader ??
      new CurriculumLoader(options.curriculumDir, {
        runGitPull: options.runGitPullOnSync ?? true,
      });
  } catch (err) {
    if (ownsDb) {
      dbHandle.sqlite.close();
    }
    throw err;
  }

  const app = Fastify({
    logger: options.logger ?? false,
  });

  await app.register(cookie);

  app.get("/api/health", async (_request, reply) => {
    const payload = HealthResponseSchema.parse({
      ok: true,
      status: "healthy",
      vsCodeConnected: false,
      timestamp: Date.now(),
    });
    return reply.code(200).send(payload);
  });

  registerAuth(app, options.authToken);
  registerCurriculumRoutes(app, { dbHandle, curriculumLoader });
  registerAssessmentRoutes(app, { dbHandle, curriculumLoader });
  registerMistakeRoutes(app, { dbHandle });
  registerWarmupRoutes(app, { dbHandle, curriculumLoader });

  if (ownsDb) {
    app.addHook("onClose", async () => {
      dbHandle.sqlite.close();
    });
  }

  return app;
}
