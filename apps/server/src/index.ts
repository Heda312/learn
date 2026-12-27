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
  DEFAULT_AUTH_USERNAME,
  createSessionCookieValue,
  ensureOwnerAuth,
  extractBearerToken,
  extractCookieToken,
  extractRequestToken,
  getOwnerAuth,
  hashPassword,
  isRequestAuthenticated,
  registerAuth,
  verifyAuthToken,
  verifyPassword,
  verifySessionCookieValue,
} from "./auth.js";
export {
  CurriculumLoader,
  mergeAssessmentQuestions,
  resolveDefaultCurriculumDir,
  sanitizeAssessmentForClient,
  sanitizeQuestionForClient,
  type CurriculumLoaderOptions,
  type CurriculumSnapshot,
  type CustomQuestionOverlayRecord,
  type LoadedModule,
} from "./curriculum/loader.js";
export * from "./db/index.js";
export {
  CustomQuestionError,
  clearCustomQuestions,
  deleteCustomQuestion,
  exportModuleAssessmentJson,
  getModuleCustomQuestions,
  importCustomQuestions,
  listAllCustomQuestionOverlays,
  listCustomQuestionsOverview,
  type ExportedAssessmentPayload,
} from "./services/customQuestions.js";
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
  DEFAULT_WS_HEARTBEAT_INTERVAL_MS,
  DEFAULT_WS_LAUNCH_TIMEOUT_MS,
  DEFAULT_WS_REQUEST_TIMEOUT_MS,
  WsHub,
  type WsHubOptions,
} from "./ws/hub.js";
export {
  DEFAULT_CONTEXT_BUDGET,
  buildCompactSummaryMessage,
  buildExtractiveSummary,
  estimateMessageTokens,
  estimateMessagesTokens,
  estimateTokens,
  resolveContextBudgetConfig,
  sanitizeSnapshotForBudget,
  selectHistoryWindow,
  truncateHead,
  truncateTail,
  type ChatContextBudgetConfig,
  type HistoryCandidateMessage,
  type HistoryWindowSelection,
} from "./ai/contextBudget.js";
export {
  LlmConfigurationError,
  LlmUpstreamError,
  OpenAiCompatibleLlmClient,
  type LlmChatMessage,
  type LlmClient,
  type LlmCompletionRequest,
  type LlmCompletionResponse,
  type LlmTokenUsage,
  type LlmToolCall,
  type LlmToolDefinition,
  type OpenAiClientConfig,
} from "./ai/llmClient.js";
export {
  RestGitHubDiffFetcher,
  truncateDiffForPrompt,
  type GitHubDiffFetcher,
  type GitHubDiffResult,
  type RestGitHubDiffFetcherOptions,
} from "./ai/githubClient.js";
export {
  buildCompactionSummaryPrompt,
  buildFeynmanSystemPrompt,
  buildGrillMeSystemPrompt,
  buildHintLadderDirective,
  buildL4ConfirmationRequiredMessage,
  buildTutorSystemPrompt,
  formatSnapshotForPrompt,
  parseFeynmanEvaluation,
  parseGrillMeEvaluation,
  resolveEffectiveHintLevel,
} from "./ai/prompts.js";
export {
  AiOrchestrator,
  AiOrchestratorError,
  type AiOrchestratorDeps,
  type ListChatSessionsFilters,
} from "./ai/orchestrator.js";
export {
  GradingServiceError,
  computeGitHubWebhookSignature,
  processGitHubGradeWebhook,
  processMlLabReport,
  verifyGitHubWebhookSignature,
} from "./services/grading.js";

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
    authUsername: process.env.AUTH_USERNAME,
    authPassword: process.env.AUTH_PASSWORD,
    dbPath: process.env.DB_PATH,
    curriculumDir: process.env.CURRICULUM_DIR,
    llmBaseUrl: process.env.LLM_BASE_URL,
    llmApiKey: process.env.LLM_API_KEY,
    llmModel: process.env.LLM_MODEL,
    githubWebhookSecret: process.env.GITHUB_WEBHOOK_SECRET,
    githubWorkspaceRepo: process.env.GITHUB_WORKSPACE_REPO,
    githubReadToken: process.env.GITHUB_READ_TOKEN,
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
