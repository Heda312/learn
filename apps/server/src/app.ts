import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { HealthResponseSchema } from "@learnforge/shared";
import {
  RestGitHubDiffFetcher,
  type GitHubDiffFetcher,
} from "./ai/githubClient.js";
import {
  OpenAiCompatibleLlmClient,
  type LlmClient,
} from "./ai/llmClient.js";
import { AiOrchestrator } from "./ai/orchestrator.js";
import type { ChatContextBudgetConfig } from "./ai/contextBudget.js";
import { registerAuth } from "./auth.js";
import { CurriculumLoader } from "./curriculum/loader.js";
import { createDatabase, type DatabaseHandle } from "./db/index.js";
import { registerAssessmentRoutes } from "./routes/assessments.js";
import { registerChatRoutes } from "./routes/chat.js";
import { registerCurriculumRoutes } from "./routes/curriculum.js";
import { registerCurriculumEditorRoutes } from "./routes/curriculumEditor.js";
import { registerCustomQuestionRoutes } from "./routes/customQuestions.js";
import { registerGradingRoutes } from "./routes/grading.js";
import { registerMistakeRoutes } from "./routes/mistakes.js";
import { registerWarmupRoutes } from "./routes/warmup.js";
import { registerWsBridgeRoutes } from "./routes/wsBridge.js";
import {
  listAllCustomModuleOverlays,
  listAllCustomPathPlacements,
  listAllHiddenGitModules,
} from "./services/curriculumEditor.js";
import {
  listAllCustomQuestionOverlays,
  listAllCustomQuestionSets,
} from "./services/customQuestions.js";
import { WsHub } from "./ws/hub.js";

export interface BuildAppOptions {
  authToken: string;
  authUsername?: string;
  authPassword?: string;
  dbHandle?: DatabaseHandle;
  dbPath?: string;
  curriculumDir?: string;
  curriculumLoader?: CurriculumLoader;
  logger?: boolean;
  runGitPullOnSync?: boolean;
  staticDir?: string;
  serveStatic?: boolean;
  wsRequestTimeoutMs?: number;
  wsLaunchTimeoutMs?: number;
  llmBaseUrl?: string;
  llmApiKey?: string;
  llmModel?: string;
  llmClient?: LlmClient;
  contextBudget?: Partial<ChatContextBudgetConfig>;
  githubWebhookSecret?: string;
  githubWorkspaceRepo?: string;
  githubReadToken?: string;
  githubDiffFetcher?: GitHubDiffFetcher;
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
        loadCustomQuestions: () => listAllCustomQuestionOverlays(dbHandle.db),
        loadCustomQuestionSets: () => listAllCustomQuestionSets(dbHandle.db),
        loadCustomModules: () => listAllCustomModuleOverlays(dbHandle.db),
        loadCustomPathPlacements: () =>
          listAllCustomPathPlacements(dbHandle.db),
        loadHiddenGitModules: () => listAllHiddenGitModules(dbHandle.db),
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
    ...(options.wsLaunchTimeoutMs !== undefined
      ? { launchTimeoutMs: options.wsLaunchTimeoutMs }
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

  registerAuth(app, {
    authToken: options.authToken,
    dbHandle,
    ...(options.authUsername !== undefined
      ? { initialUsername: options.authUsername }
      : {}),
    ...(options.authPassword !== undefined
      ? { initialPassword: options.authPassword }
      : {}),
  });
  registerWsBridgeRoutes(app, {
    authToken: options.authToken,
    dbHandle,
    wsHub,
    curriculumLoader,
  });
  const llmClient =
    options.llmClient ??
    new OpenAiCompatibleLlmClient({
      baseUrl: options.llmBaseUrl ?? process.env.LLM_BASE_URL,
      apiKey: options.llmApiKey ?? process.env.LLM_API_KEY,
      model: options.llmModel ?? process.env.LLM_MODEL,
    });

  const githubDiffFetcher =
    options.githubDiffFetcher ??
    new RestGitHubDiffFetcher({
      workspaceRepo:
        options.githubWorkspaceRepo ?? process.env.GITHUB_WORKSPACE_REPO,
      readToken: options.githubReadToken ?? process.env.GITHUB_READ_TOKEN,
    });

  const aiOrchestrator = new AiOrchestrator({
    dbHandle,
    curriculumLoader,
    wsHub,
    llmClient,
    githubDiffFetcher,
    ...(options.contextBudget ? { contextBudget: options.contextBudget } : {}),
  });

  registerCurriculumRoutes(app, { dbHandle, curriculumLoader });
  registerCurriculumEditorRoutes(app, { dbHandle, curriculumLoader });
  registerCustomQuestionRoutes(app, { dbHandle, curriculumLoader });
  registerAssessmentRoutes(app, { dbHandle, curriculumLoader, wsHub });
  registerMistakeRoutes(app, { dbHandle });
  registerWarmupRoutes(app, { dbHandle, curriculumLoader });
  registerChatRoutes(app, { aiOrchestrator, wsHub });
  await registerGradingRoutes(app, {
    dbHandle,
    curriculumLoader,
    wsHub,
    githubWebhookSecret:
      options.githubWebhookSecret ?? process.env.GITHUB_WEBHOOK_SECRET,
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
