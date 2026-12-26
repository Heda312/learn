import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { HealthResponseSchema } from "@learnforge/shared";
import { GitHubDiffClient } from "./ai/githubDiff.js";
import {
  OpenAiCompatibleLlmClient,
  type LlmClient,
  type LlmConfig,
} from "./ai/llmClient.js";
import { AiTutorOrchestrator } from "./ai/orchestrator.js";
import { registerAuth } from "./auth.js";
import { CurriculumLoader } from "./curriculum/loader.js";
import { createDatabase, type DatabaseHandle } from "./db/index.js";
import { registerAssessmentRoutes } from "./routes/assessments.js";
import { registerChatRoutes } from "./routes/chat.js";
import { registerCurriculumRoutes } from "./routes/curriculum.js";
import { registerMistakeRoutes } from "./routes/mistakes.js";
import { registerWarmupRoutes } from "./routes/warmup.js";
import { registerWebhookRoutes } from "./routes/webhooks.js";
import { registerWsBridgeRoutes } from "./routes/wsBridge.js";
import { WsHub } from "./ws/hub.js";

export interface BuildAppOptions {
  authToken: string;
  dbHandle?: DatabaseHandle;
  dbPath?: string;
  curriculumDir?: string;
  curriculumLoader?: CurriculumLoader;
  logger?: boolean;
  runGitPullOnSync?: boolean;
  staticDir?: string;
  serveStatic?: boolean;
  wsRequestTimeoutMs?: number;
  llmClient?: LlmClient;
  llmConfig?: Partial<LlmConfig>;
  webhookSecret?: string;
  githubWorkspaceRepo?: string;
  githubReadToken?: string;
  githubFetchImpl?: typeof fetch;
}

function hasIndexHtml(dirPath: string): boolean {
  return (
    fs.existsSync(dirPath) &&
    fs.statSync(dirPath).isDirectory() &&
    fs.existsSync(path.join(dirPath, "index.html"))
  );
}

export function resolveDefaultWebDistDir(): string | null {
  const candidates: string[] = [];

  const envDir = process.env.WEB_DIST_DIR?.trim();
  if (envDir) {
    candidates.push(path.resolve(envDir));
  }

  // Docker Stage 2 serves built SPA from ./public; monorepo runs from root or apps/server
  candidates.push(
    path.resolve(process.cwd(), "public"),
    path.resolve(process.cwd(), "apps/web/dist"),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../web/dist"),
  );

  for (const candidate of candidates) {
    if (hasIndexHtml(candidate)) {
      return candidate;
    }
  }

  return null;
}

function getPathname(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf("?");
  return queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);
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
  await app.register(websocket);

  const wsHub = new WsHub({
    authToken: options.authToken,
    ...(options.wsRequestTimeoutMs !== undefined
      ? { requestTimeoutMs: options.wsRequestTimeoutMs }
      : {}),
  });

  app.get("/api/health", async (_request, reply) => {
    const payload = HealthResponseSchema.parse({
      ok: true,
      status: "healthy",
      vsCodeConnected: wsHub.isConnected(),
      timestamp: Date.now(),
    });
    return reply.code(200).send(payload);
  });

  const llmClient =
    options.llmClient ?? new OpenAiCompatibleLlmClient(options.llmConfig);
  const gitHubDiffClient = new GitHubDiffClient({
    ...(options.githubWorkspaceRepo !== undefined
      ? { workspaceRepo: options.githubWorkspaceRepo }
      : {}),
    ...(options.githubReadToken !== undefined
      ? { readToken: options.githubReadToken }
      : {}),
    ...(options.githubFetchImpl ? { fetchImpl: options.githubFetchImpl } : {}),
  });
  const orchestrator = new AiTutorOrchestrator({
    dbHandle,
    curriculumLoader,
    wsHub,
    llmClient,
    gitHubDiffClient,
  });

  registerAuth(app, options.authToken);
  registerWsBridgeRoutes(app, {
    authToken: options.authToken,
    wsHub,
    curriculumLoader,
  });
  registerCurriculumRoutes(app, { dbHandle, curriculumLoader });
  registerAssessmentRoutes(app, { dbHandle, curriculumLoader });
  registerMistakeRoutes(app, { dbHandle });
  registerWarmupRoutes(app, { dbHandle, curriculumLoader });
  registerChatRoutes(app, { orchestrator });
  await registerWebhookRoutes(app, {
    dbHandle,
    curriculumLoader,
    ...(options.webhookSecret !== undefined
      ? { webhookSecret: options.webhookSecret }
      : {}),
  });

  const resolvedStaticDir = options.staticDir
    ? path.resolve(options.staticDir)
    : resolveDefaultWebDistDir();
  const shouldServeStatic =
    options.serveStatic ??
    (process.env.NODE_ENV === "production" || Boolean(options.staticDir));

  if (
    shouldServeStatic &&
    resolvedStaticDir &&
    hasIndexHtml(resolvedStaticDir)
  ) {
    await app.register(fastifyStatic, {
      root: resolvedStaticDir,
      prefix: "/",
      wildcard: false,
    });

    app.setNotFoundHandler((request, reply) => {
      const pathname = getPathname(request.url);
      if (
        pathname === "/api" ||
        pathname.startsWith("/api/") ||
        pathname === "/ws" ||
        pathname.startsWith("/ws/")
      ) {
        return reply.code(404).send({ error: "Not Found" });
      }

      if (
        (request.method === "GET" || request.method === "HEAD") &&
        path.posix.extname(pathname) === ""
      ) {
        return reply
          .type("text/html; charset=utf-8")
          .sendFile("index.html");
      }

      return reply.code(404).send({ error: "Not Found" });
    });
  }

  app.addHook("onClose", async () => {
    wsHub.closeAll();
    if (ownsDb) {
      dbHandle.sqlite.close();
    }
  });

  return app;
}
