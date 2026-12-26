import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp, resolveDefaultWebDistDir } from "./app.js";

export {
  buildApp,
  resolveDefaultWebDistDir,
  type BuildAppOptions,
} from "./app.js";
export {
  AUTH_COOKIE_NAME,
  extractBearerToken,
  extractRequestToken,
  registerAuth,
  verifyAuthToken,
} from "./auth.js";
export {
  CurriculumLoader,
  resolveDefaultCurriculumDir,
  sanitizeAssessmentForClient,
  sanitizeQuestionForClient,
  type CurriculumLoaderOptions,
  type CurriculumSnapshot,
  type LoadedModule,
} from "./curriculum/loader.js";
export * from "./db/index.js";
export {
  AssessmentSubmissionError,
  gradeQuestion,
  isBasicUnit,
  submitAssessment,
} from "./services/assessments.js";
export {
  createMistake,
  deleteMistake,
  exportMistakesMarkdown,
  getMistakeById,
  listMistakes,
  toMistakeLogItem,
  updateMistake,
  type MistakeLogFilters,
} from "./services/mistakes.js";
export {
  computeModuleMetrics,
  computePathProgress,
  computeSingleModulePercent,
  getLearningTimeline,
  isCompletedStatus,
  listPathSummaries,
  roundPercent,
  toLearningEventItem,
  type ModuleProgressMetrics,
  type TimelineQueryOptions,
} from "./services/progress.js";
export {
  WarmupValidationError,
  selectWarmupItems,
  submitWarmup,
} from "./services/warmup.js";
export { buildLabStarterArchive } from "./services/starterArchive.js";
export {
  DEFAULT_WS_REQUEST_TIMEOUT_MS,
  WsHub,
  type WsHubOptions,
} from "./ws/hub.js";
export {
  GitHubDiffClient,
  MAX_DIFF_CHARS,
  normalizeGitHubRepo,
  type GitHubDiffClientOptions,
  type GitHubDiffResult,
} from "./ai/githubDiff.js";
export {
  LlmNotConfiguredError,
  LlmUpstreamError,
  OpenAiCompatibleLlmClient,
  redactSecrets,
  resolveLlmConfigFromEnv,
  type LlmChatMessage,
  type LlmClient,
  type LlmCompletionInput,
  type LlmCompletionOutput,
  type LlmConfig,
  type LlmToolCall,
  type LlmToolDefinition,
} from "./ai/llmClient.js";
export {
  AiTutorOrchestrator,
  ChatOrchestratorError,
  MAX_TOOL_ITERATIONS,
  type AiTutorOrchestratorDeps,
} from "./ai/orchestrator.js";
export {
  ExtractedMistakeSchema,
  LAYER2_LLM_TOOLS,
  buildFeynmanSystemPrompt,
  buildGrillMeSystemPrompt,
  buildTutorSystemPrompt,
  formatLayer1SnapshotContext,
  parseEvaluationTag,
  parseTutorReplyAndMistake,
  resolveEffectiveHintLevel,
  type ExtractedMistake,
  type FeynmanPromptInput,
  type GrillMePromptInput,
  type ResolveHintLevelInput,
  type ResolveHintLevelResult,
  type TutorPromptInput,
} from "./ai/prompts.js";
export {
  WebhookProcessingError,
  processGitHubGradeWebhook,
  signGitHubWebhookPayload,
  verifyGitHubWebhookSignature,
} from "./services/githubWebhook.js";
export {
  MlReportProcessingError,
  evaluateAndRecordMlLabReport,
  evaluateMlReportChecks,
} from "./services/mlReport.js";

async function startServer(): Promise<void> {
  const authToken = process.env.APP_AUTH_TOKEN?.trim();
  if (!authToken) {
    console.error("Fatal: APP_AUTH_TOKEN environment variable is required.");
    process.exit(1);
  }

  const rawPort = process.env.PORT ?? "3000";
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    console.error(`Fatal: Invalid PORT "${rawPort}".`);
    process.exit(1);
  }

  const serveStatic = process.env.SERVE_STATIC
    ? process.env.SERVE_STATIC === "true"
    : process.env.NODE_ENV === "production" ||
      resolveDefaultWebDistDir() !== null;

  const app = await buildApp({
    authToken,
    dbPath: process.env.DB_PATH,
    curriculumDir: process.env.CURRICULUM_DIR,
    serveStatic,
    logger: true,
  });

  const shutdown = async (): Promise<void> => {
    try {
      await app.close();
      process.exit(0);
    } catch {
      process.exit(1);
    }
  };

  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });

  await app.listen({ port, host: "0.0.0.0" });
}

function isMainModule(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) return false;
  const entryPath = path.resolve(entryArg);
  const currentPath = path.resolve(fileURLToPath(import.meta.url));
  return entryPath.toLowerCase() === currentPath.toLowerCase();
}

if (isMainModule()) {
  void startServer().catch((err) => {
    console.error(
      "Failed to start LearnForge server:",
      err instanceof Error ? err.message : String(err),
    );
    process.exit(1);
  });
}
