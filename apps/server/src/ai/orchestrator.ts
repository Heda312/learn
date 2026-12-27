import crypto from "node:crypto";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import {
  ChatMessageResponseSchema,
  ChatSessionDetailResponseSchema,
  ChatSessionListResponseSchema,
  ChatSessionSummarySchema,
  CompactChatSessionResponseSchema,
  DEFAULT_LOCALE,
  HintLevelSchema,
  Layer2ToolArgsSchema,
  Layer2ToolNameSchema,
  type ChatContextBudgetConfig,
  type ChatMessageRequest,
  type ChatMessageResponse,
  type ChatMode,
  type ChatSessionDetailResponse,
  type ChatSessionListResponse,
  type ChatSessionSummary,
  type CompactChatSessionRequest,
  type CompactChatSessionResponse,
  type CreateChatSessionRequest,
  type HintLevel,
  type Locale,
  type SnapshotPayload,
  type UnitStatus,
} from "@learnforge/shared";
import {
  localizeModuleLessons,
  type CurriculumLoader,
  type LoadedModule,
} from "../curriculum/loader.js";
import {
  chatMessages,
  chatSessions,
  learningEvents,
  mistakeLogs,
  unitProgress,
  type ChatSessionRow,
  type DatabaseHandle,
} from "../db/index.js";
import { createMistake } from "../services/mistakes.js";
import { isCompletedStatus } from "../services/progress.js";
import type { WsHub } from "../ws/hub.js";
import {
  buildCompactSummaryMessage,
  buildExtractiveSummary,
  estimateMessageTokens,
  estimateMessagesTokens,
  estimateTokens,
  resolveContextBudgetConfig,
  selectHistoryWindow,
  truncateTail,
  type HistoryCandidateMessage,
} from "./contextBudget.js";
import type { GitHubDiffFetcher } from "./githubClient.js";
import type {
  LlmChatMessage,
  LlmClient,
  LlmCompletionResponse,
  LlmToolDefinition,
} from "./llmClient.js";
import {
  buildCompactionSummaryPrompt,
  buildFeynmanSystemPrompt,
  buildGrillMeSystemPrompt,
  buildL4ConfirmationRequiredMessage,
  buildTutorSystemPrompt,
  parseFeynmanEvaluation,
  parseGrillMeEvaluation,
  resolveEffectiveHintLevel,
} from "./prompts.js";

export class AiOrchestratorError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "AiOrchestratorError";
    this.statusCode = statusCode;
  }
}

export interface AiOrchestratorDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
  wsHub: WsHub;
  llmClient: LlmClient;
  githubDiffFetcher: GitHubDiffFetcher;
  contextBudget?: Partial<ChatContextBudgetConfig>;
}

export interface ListChatSessionsFilters {
  moduleId?: string;
  unitId?: string;
  mode?: ChatMode;
  limit?: number;
}

interface TokenUsageDelta {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

interface ActiveSessionState {
  id: string;
  hintLevel: HintLevel;
  summary: string | null;
  summaryUntilMessageId: number | null;
  totalTokens: number;
}

const RecordMistakeToolArgsSchema = z.object({
  topicTag: z.string().trim().min(1).max(80),
  symptom: z.string().trim().min(1).max(400),
  rootCause: z.string().trim().min(1).max(500),
  takeaway: z.string().trim().min(1).max(400),
});

const MAX_TOOL_LOOP_STEPS = 4;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 200;
const COMPACTION_LLM_MAX_TOKENS = 300;

const LAYER2_WORKSPACE_TOOLS: LlmToolDefinition[] = [
  {
    name: "get_file_outline",
    description:
      "Inspect top-level functions, classes, exports, or sections of a workspace file (capped at 80 lines).",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Workspace-relative file path to inspect.",
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "read_lines",
    description:
      "Read a bounded line range (max 80 lines) from a workspace file when Layer 1 snapshot is insufficient.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Workspace-relative file path.",
        },
        startLine: {
          type: "integer",
          minimum: 1,
          description: "1-indexed start line.",
        },
        endLine: {
          type: "integer",
          minimum: 1,
          description: "1-indexed inclusive end line (max 80 lines span).",
        },
      },
      required: ["path", "startLine", "endLine"],
      additionalProperties: false,
    },
  },
  {
    name: "search_workspace",
    description:
      "Search the active workspace (respecting .gitignore, max 80 matching lines) for a symbol or string.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search string or identifier.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
];

const RECORD_MISTAKE_TOOL: LlmToolDefinition = {
  name: "record_mistake_log",
  description:
    "Record a concise, high-signal engineering mistake for the learner's spaced-repetition mistake_logs when a concrete bug root cause or recurring misconception is identified.",
  parameters: {
    type: "object",
    properties: {
      topicTag: {
        type: "string",
        description:
          "Short kebab-case or concise topic tag (e.g. 'utf8-byte-length', 'data-leakage').",
      },
      symptom: {
        type: "string",
        description: "Observed failure symptom, error message, or broken behavior.",
      },
      rootCause: {
        type: "string",
        description: "Underlying technical root cause.",
      },
      takeaway: {
        type: "string",
        description: "Actionable rule or check to prevent repeating this mistake.",
      },
    },
    required: ["topicTag", "symptom", "rootCause", "takeaway"],
    additionalProperties: false,
  },
};

function parseJsonObjectSafe(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function summarizeSnapshotMeta(
  snapshot: SnapshotPayload | null,
): Record<string, unknown> | null {
  if (!snapshot) return null;
  const primaryError = snapshot.diagnostics.find((d) => d.severity === "error");
  return {
    file: snapshot.file,
    languageId: snapshot.languageId,
    cursorLine: snapshot.cursorLine,
    diagnosticCount: snapshot.diagnostics.length,
    ...(primaryError
      ? {
          primaryErrorKey: `${primaryError.source}:${primaryError.message}`.slice(
            0,
            200,
          ),
          primaryErrorLine: primaryError.line,
          primaryErrorMessage: primaryError.message.slice(0, 200),
        }
      : {}),
  };
}

function parseHintLevelOrDefault(raw: number): HintLevel {
  const parsed = HintLevelSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

function addTokenUsage(a: TokenUsageDelta, b: TokenUsageDelta): TokenUsageDelta {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    completionTokens: a.completionTokens + b.completionTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

function measureCompletionUsage(
  requestMessages: ReadonlyArray<LlmChatMessage>,
  completion: LlmCompletionResponse,
): TokenUsageDelta {
  if (completion.usage) {
    const promptTokens = Math.max(0, Math.round(completion.usage.promptTokens));
    const completionTokens = Math.max(
      0,
      Math.round(completion.usage.completionTokens),
    );
    const totalTokens = Math.max(
      promptTokens + completionTokens,
      Math.round(completion.usage.totalTokens),
    );
    return { promptTokens, completionTokens, totalTokens };
  }

  const promptTokens = estimateMessagesTokens(requestMessages);
  const completionTokens = estimateMessageTokens({
    role: "assistant",
    content: completion.content,
    ...(completion.toolCalls.length > 0
      ? { toolCalls: completion.toolCalls }
      : {}),
  });
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

function estimateHistoryListTokens(
  rows: ReadonlyArray<{ role: string; content: string }>,
): number {
  let total = 0;
  for (const row of rows) {
    total += estimateMessageTokens({ role: row.role, content: row.content });
  }
  return total;
}

function toPreviewText(content: string | null | undefined): string | null {
  if (!content) return null;
  const compact = content.replace(/\s+/g, " ").trim();
  if (!compact) return null;
  return compact.length <= 120 ? compact : `${compact.slice(0, 117)}...`;
}

export class AiOrchestrator {
  private readonly dbHandle: DatabaseHandle;
  private readonly curriculumLoader: CurriculumLoader;
  private readonly wsHub: WsHub;
  private readonly llmClient: LlmClient;
  private readonly githubDiffFetcher: GitHubDiffFetcher;
  private readonly contextBudget: ChatContextBudgetConfig;

  constructor(deps: AiOrchestratorDeps) {
    this.dbHandle = deps.dbHandle;
    this.curriculumLoader = deps.curriculumLoader;
    this.wsHub = deps.wsHub;
    this.llmClient = deps.llmClient;
    this.githubDiffFetcher = deps.githubDiffFetcher;
    this.contextBudget = resolveContextBudgetConfig(deps.contextBudget);
  }

  public getContextBudget(): ChatContextBudgetConfig {
    return { ...this.contextBudget };
  }

  public createSession(req: CreateChatSessionRequest): ChatSessionSummary {
    const loadedModule = this.curriculumLoader
      .getSnapshot()
      .modulesById.get(req.moduleId);
    if (!loadedModule) {
      throw new AiOrchestratorError(`Module "${req.moduleId}" not found`, 404);
    }

    const now = Date.now();
    const id = crypto.randomUUID();
    const initialHintLevel: HintLevel =
      req.requestedHintLevel === 4 ? 3 : (req.requestedHintLevel ?? 1);

    this.dbHandle.db
      .insert(chatSessions)
      .values({
        id,
        moduleId: req.moduleId,
        unitId: req.unitId,
        mode: req.mode,
        hintLevel: initialHintLevel,
        summary: null,
        summaryUntilMessageId: null,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        updatedAt: now,
        createdAt: now,
      })
      .run();

    return ChatSessionSummarySchema.parse({
      sessionId: id,
      moduleId: req.moduleId,
      unitId: req.unitId,
      mode: req.mode,
      hintLevel: initialHintLevel,
      messageCount: 0,
      summary: null,
      summaryUntilMessageId: null,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedHistoryTokens: 0,
      lastMessagePreview: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  public listSessions(
    filters: ListChatSessionsFilters = {},
  ): ChatSessionListResponse {
    const limit = Math.min(
      MAX_LIST_LIMIT,
      Math.max(1, filters.limit ?? DEFAULT_LIST_LIMIT),
    );

    const conditions = [];
    if (filters.moduleId) {
      conditions.push(eq(chatSessions.moduleId, filters.moduleId));
    }
    if (filters.unitId) {
      conditions.push(eq(chatSessions.unitId, filters.unitId));
    }
    if (filters.mode) {
      conditions.push(eq(chatSessions.mode, filters.mode));
    }

    const baseQuery = this.dbHandle.db.select().from(chatSessions);
    const sessionRows = (
      conditions.length > 0 ? baseQuery.where(and(...conditions)) : baseQuery
    )
      .orderBy(
        desc(sql`COALESCE(${chatSessions.updatedAt}, ${chatSessions.createdAt})`),
        desc(chatSessions.createdAt),
      )
      .limit(limit)
      .all();

    const sessions: ChatSessionSummary[] = sessionRows.map((session) =>
      this.buildSessionSummary(session),
    );

    const globalSessionsAgg = this.dbHandle.db
      .select({
        totalSessions: sql<number>`COUNT(*)`,
        promptTokens: sql<number>`COALESCE(SUM(${chatSessions.promptTokens}), 0)`,
        completionTokens: sql<number>`COALESCE(SUM(${chatSessions.completionTokens}), 0)`,
        totalTokens: sql<number>`COALESCE(SUM(${chatSessions.totalTokens}), 0)`,
      })
      .from(chatSessions)
      .get();

    const globalMessagesAgg = this.dbHandle.db
      .select({
        totalMessages: sql<number>`COUNT(*)`,
      })
      .from(chatMessages)
      .get();

    return ChatSessionListResponseSchema.parse({
      sessions,
      totals: {
        totalSessions: Number(globalSessionsAgg?.totalSessions ?? 0),
        totalMessages: Number(globalMessagesAgg?.totalMessages ?? 0),
        promptTokens: Number(globalSessionsAgg?.promptTokens ?? 0),
        completionTokens: Number(globalSessionsAgg?.completionTokens ?? 0),
        totalTokens: Number(globalSessionsAgg?.totalTokens ?? 0),
      },
      budget: this.getContextBudget(),
    });
  }

  public deleteSession(sessionId: string): boolean {
    const existing = this.dbHandle.db
      .select({ id: chatSessions.id })
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId))
      .get();
    if (!existing) {
      return false;
    }

    this.dbHandle.db
      .delete(chatSessions)
      .where(eq(chatSessions.id, sessionId))
      .run();
    return true;
  }

  public async compactSession(
    sessionId: string,
    options: CompactChatSessionRequest = {},
  ): Promise<CompactChatSessionResponse | null> {
    const session = this.dbHandle.db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId))
      .get();
    if (!session) {
      return null;
    }

    const keepRecent =
      options.keepRecent ?? this.contextBudget.compactKeepRecent;
    const uncompacted = this.loadUncompactedHistory(
      session.id,
      session.summaryUntilMessageId ?? null,
    );

    if (uncompacted.length <= keepRecent) {
      return CompactChatSessionResponseSchema.parse({
        sessionId: session.id,
        compacted: false,
        compactedCount: 0,
        method: "none",
        summary: session.summary ?? null,
        summaryUntilMessageId: session.summaryUntilMessageId ?? null,
        estimatedHistoryTokens:
          estimateHistoryListTokens(uncompacted) +
          (session.summary ? estimateTokens(session.summary) : 0),
        tokensUsed: 0,
      });
    }

    const cutoffIndex = uncompacted.length - keepRecent;
    const toCompact = uncompacted.slice(0, cutoffIndex);
    const remaining = uncompacted.slice(cutoffIndex);
    const newCursorId = toCompact[toCompact.length - 1]!.id;

    let nextSummary: string | null = null;
    let method: "extractive" | "llm" = "extractive";
    let usageDelta: TokenUsageDelta = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    if (options.useLlm) {
      method = "llm";
      const transcriptLines = toCompact.map(
        (m) =>
          `${m.role === "user" ? "User" : "Assistant"}: ${truncateTail(
            m.content,
            600,
            "...",
          )}`,
      );
      const compactMessages: LlmChatMessage[] = [
        {
          role: "system",
          content: buildCompactionSummaryPrompt(
            this.contextBudget.summaryMaxChars,
          ),
        },
        {
          role: "user",
          content: [
            session.summary
              ? `Existing summary:\n${session.summary}\n`
              : "",
            "New older turns to fold in:",
            transcriptLines.join("\n"),
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ];

      const completion = await this.llmClient.complete({
        messages: compactMessages,
        temperature: 0.1,
        maxTokens: COMPACTION_LLM_MAX_TOKENS,
      });
      usageDelta = measureCompletionUsage(compactMessages, completion);
      const rawSummary = completion.content.trim();
      nextSummary = rawSummary
        ? truncateTail(rawSummary, this.contextBudget.summaryMaxChars, "...")
        : buildExtractiveSummary(
            session.summary ?? null,
            toCompact,
            this.contextBudget.summaryMaxChars,
          );
    } else {
      nextSummary = buildExtractiveSummary(
        session.summary ?? null,
        toCompact,
        this.contextBudget.summaryMaxChars,
      );
    }

    const now = Date.now();
    this.dbHandle.db
      .update(chatSessions)
      .set({
        summary: nextSummary,
        summaryUntilMessageId: newCursorId,
        promptTokens: sql`${chatSessions.promptTokens} + ${usageDelta.promptTokens}`,
        completionTokens: sql`${chatSessions.completionTokens} + ${usageDelta.completionTokens}`,
        totalTokens: sql`${chatSessions.totalTokens} + ${usageDelta.totalTokens}`,
        updatedAt: now,
      })
      .where(eq(chatSessions.id, session.id))
      .run();

    const estimatedHistoryTokens =
      estimateHistoryListTokens(remaining) +
      (nextSummary ? estimateTokens(nextSummary) : 0);

    return CompactChatSessionResponseSchema.parse({
      sessionId: session.id,
      compacted: true,
      compactedCount: toCompact.length,
      method,
      summary: nextSummary,
      summaryUntilMessageId: newCursorId,
      estimatedHistoryTokens,
      tokensUsed: usageDelta.totalTokens,
    });
  }

  public getSessionDetail(sessionId: string): ChatSessionDetailResponse | null {
    const session = this.dbHandle.db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId))
      .get();
    if (!session) {
      return null;
    }

    const rows = this.dbHandle.db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, session.id))
      .orderBy(asc(chatMessages.id))
      .all();

    const cursorId = session.summaryUntilMessageId ?? null;
    const uncompactedRows =
      cursorId === null ? rows : rows.filter((row) => row.id > cursorId);
    const estimatedHistoryTokens =
      estimateHistoryListTokens(uncompactedRows) +
      (session.summary ? estimateTokens(session.summary) : 0);

    return ChatSessionDetailResponseSchema.parse({
      sessionId: session.id,
      moduleId: session.moduleId,
      unitId: session.unitId,
      mode: session.mode,
      hintLevel: parseHintLevelOrDefault(session.hintLevel),
      createdAt: session.createdAt,
      updatedAt: session.updatedAt ?? session.createdAt,
      summary: session.summary ?? null,
      summaryUntilMessageId: cursorId,
      promptTokens: session.promptTokens,
      completionTokens: session.completionTokens,
      totalTokens: session.totalTokens,
      estimatedHistoryTokens,
      messages: rows.map((row) => ({
        id: row.id,
        role: row.role,
        content: row.content,
        snapshotMeta: parseJsonObjectSafe(row.snapshotMeta),
        createdAt: row.createdAt,
      })),
    });
  }

  public async handleMessage(
    req: ChatMessageRequest,
    locale: Locale = req.locale ?? DEFAULT_LOCALE,
  ): Promise<ChatMessageResponse> {
    const loadedModule = this.curriculumLoader
      .getSnapshot()
      .modulesById.get(req.moduleId);
    if (!loadedModule) {
      throw new AiOrchestratorError(`Module "${req.moduleId}" not found`, 404);
    }

    const session = this.ensureSession(req);

    switch (req.mode) {
      case "tutor":
        return this.handleTutorMode(req, loadedModule, session, locale);
      case "feynman":
        return this.handleFeynmanMode(req, loadedModule, session, locale);
      case "grill_me":
        return this.handleGrillMeMode(req, loadedModule, session, locale);
    }
  }

  private buildSessionSummary(session: ChatSessionRow): ChatSessionSummary {
    const countRow = this.dbHandle.db
      .select({
        messageCount: sql<number>`COUNT(*)`,
      })
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, session.id))
      .get();

    const lastMessage = this.dbHandle.db
      .select({ content: chatMessages.content })
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, session.id))
      .orderBy(desc(chatMessages.id))
      .limit(1)
      .get();

    const uncompacted = this.loadUncompactedHistory(
      session.id,
      session.summaryUntilMessageId ?? null,
    );
    const estimatedHistoryTokens =
      estimateHistoryListTokens(uncompacted) +
      (session.summary ? estimateTokens(session.summary) : 0);

    return ChatSessionSummarySchema.parse({
      sessionId: session.id,
      moduleId: session.moduleId,
      unitId: session.unitId,
      mode: session.mode,
      hintLevel: parseHintLevelOrDefault(session.hintLevel),
      messageCount: Number(countRow?.messageCount ?? 0),
      summary: session.summary ?? null,
      summaryUntilMessageId: session.summaryUntilMessageId ?? null,
      promptTokens: session.promptTokens,
      completionTokens: session.completionTokens,
      totalTokens: session.totalTokens,
      estimatedHistoryTokens,
      lastMessagePreview: toPreviewText(lastMessage?.content),
      createdAt: session.createdAt,
      updatedAt: session.updatedAt ?? session.createdAt,
    });
  }

  private ensureSession(req: ChatMessageRequest): ActiveSessionState {
    if (req.sessionId) {
      const existing = this.dbHandle.db
        .select()
        .from(chatSessions)
        .where(eq(chatSessions.id, req.sessionId))
        .get();

      if (
        existing &&
        existing.moduleId === req.moduleId &&
        existing.mode === req.mode
      ) {
        return {
          id: existing.id,
          hintLevel: parseHintLevelOrDefault(existing.hintLevel),
          summary: existing.summary ?? null,
          summaryUntilMessageId: existing.summaryUntilMessageId ?? null,
          totalTokens: existing.totalTokens,
        };
      }
    }

    const now = Date.now();
    const id = crypto.randomUUID();
    const initialHintLevel: HintLevel =
      req.requestedHintLevel === 4 && req.confirmFullSolution !== true
        ? 3
        : (req.requestedHintLevel ?? 1);

    this.dbHandle.db
      .insert(chatSessions)
      .values({
        id,
        moduleId: req.moduleId,
        unitId: req.unitId,
        mode: req.mode,
        hintLevel: initialHintLevel,
        summary: null,
        summaryUntilMessageId: null,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        updatedAt: now,
        createdAt: now,
      })
      .run();

    return {
      id,
      hintLevel: initialHintLevel,
      summary: null,
      summaryUntilMessageId: null,
      totalTokens: 0,
    };
  }

  private loadUncompactedHistory(
    sessionId: string,
    summaryUntilMessageId: number | null,
  ): HistoryCandidateMessage[] {
    const condition =
      summaryUntilMessageId === null
        ? eq(chatMessages.sessionId, sessionId)
        : and(
            eq(chatMessages.sessionId, sessionId),
            gt(chatMessages.id, summaryUntilMessageId),
          );

    const rows = this.dbHandle.db
      .select()
      .from(chatMessages)
      .where(condition)
      .orderBy(asc(chatMessages.id))
      .all();

    return rows.map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      snapshotMeta: parseJsonObjectSafe(row.snapshotMeta),
    }));
  }

  private loadRecentDiagnosticHistory(
    sessionId: string,
    limit = 12,
  ): Array<{
    role: "user" | "assistant";
    snapshotMeta: Record<string, unknown> | null;
  }> {
    const rows = this.dbHandle.db
      .select({
        role: chatMessages.role,
        snapshotMeta: chatMessages.snapshotMeta,
      })
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, sessionId))
      .orderBy(desc(chatMessages.id))
      .limit(limit)
      .all();

    return rows.reverse().map((row) => ({
      role: row.role,
      snapshotMeta: parseJsonObjectSafe(row.snapshotMeta),
    }));
  }

  private countUserTurns(sessionId: string): number {
    const row = this.dbHandle.db
      .select({ count: sql<number>`COUNT(*)` })
      .from(chatMessages)
      .where(
        and(
          eq(chatMessages.sessionId, sessionId),
          eq(chatMessages.role, "user"),
        ),
      )
      .get();
    return Number(row?.count ?? 0);
  }

  private prepareTurnContext(params: {
    session: ActiveSessionState;
    systemPrompt: string;
    userMessage: string;
  }): {
    messages: LlmChatMessage[];
    compacted: boolean;
    summary: string | null;
    summaryUntilMessageId: number | null;
    estimatedContextTokens: number;
  } {
    const { session, systemPrompt, userMessage } = params;
    const budget = this.contextBudget;

    let summary = session.summary;
    let summaryUntilMessageId = session.summaryUntilMessageId;
    let compacted = false;

    let uncompacted = this.loadUncompactedHistory(
      session.id,
      summaryUntilMessageId,
    );
    const uncompactedTokens = estimateHistoryListTokens(uncompacted);

    if (
      budget.autoCompact &&
      uncompacted.length > budget.compactKeepRecent &&
      (uncompactedTokens > budget.compactTriggerTokens ||
        uncompacted.length > budget.maxHistoryMessages)
    ) {
      const cutoffIndex = uncompacted.length - budget.compactKeepRecent;
      const toCompact = uncompacted.slice(0, cutoffIndex);
      const nextSummary = buildExtractiveSummary(
        summary,
        toCompact,
        budget.summaryMaxChars,
      );
      const nextCursorId = toCompact[toCompact.length - 1]!.id;

      summary = nextSummary;
      summaryUntilMessageId = nextCursorId;
      uncompacted = uncompacted.slice(cutoffIndex);
      compacted = true;

      this.dbHandle.db
        .update(chatSessions)
        .set({
          summary: nextSummary,
          summaryUntilMessageId: nextCursorId,
          updatedAt: Date.now(),
        })
        .where(eq(chatSessions.id, session.id))
        .run();
    }

    const boundedUserContent = truncateTail(
      userMessage,
      budget.maxUserMessageChars,
      "\n... [message truncated for token budget]",
    );
    const summaryBlock = summary ? buildCompactSummaryMessage(summary) : null;

    const systemPromptTokens = estimateMessageTokens({
      role: "system",
      content: systemPrompt,
    });
    const summaryTokens = summaryBlock
      ? estimateMessageTokens({ role: "system", content: summaryBlock })
      : 0;
    const currentUserTokens = estimateMessageTokens({
      role: "user",
      content: boundedUserContent,
    });

    const selection = selectHistoryWindow({
      messages: uncompacted,
      systemPromptTokens,
      summaryTokens,
      currentUserTokens,
      budget,
    });

    const messages: LlmChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...(summaryBlock
        ? [{ role: "system" as const, content: summaryBlock }]
        : []),
      ...selection.selected.map((entry) => ({
        role: entry.role,
        content: entry.content,
      })),
      { role: "user", content: boundedUserContent },
    ];

    return {
      messages,
      compacted,
      summary,
      summaryUntilMessageId,
      estimatedContextTokens: estimateMessagesTokens(messages),
    };
  }

  private persistTurn(params: {
    sessionId: string;
    userMessage: string;
    assistantReply: string;
    hintLevel: HintLevel;
    snapshotMeta: Record<string, unknown> | null;
    usageDelta?: TokenUsageDelta;
    summary?: string | null;
    summaryUntilMessageId?: number | null;
  }): void {
    const now = Date.now();
    const metaStr = params.snapshotMeta
      ? JSON.stringify(params.snapshotMeta)
      : null;
    const usage = params.usageDelta ?? {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    const runTx = this.dbHandle.sqlite.transaction(() => {
      this.dbHandle.db
        .update(chatSessions)
        .set({
          hintLevel: params.hintLevel,
          promptTokens: sql`${chatSessions.promptTokens} + ${usage.promptTokens}`,
          completionTokens: sql`${chatSessions.completionTokens} + ${usage.completionTokens}`,
          totalTokens: sql`${chatSessions.totalTokens} + ${usage.totalTokens}`,
          updatedAt: now,
          ...(params.summary !== undefined ? { summary: params.summary } : {}),
          ...(params.summaryUntilMessageId !== undefined
            ? { summaryUntilMessageId: params.summaryUntilMessageId }
            : {}),
        })
        .where(eq(chatSessions.id, params.sessionId))
        .run();

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: params.sessionId,
          role: "user",
          content: params.userMessage,
          snapshotMeta: metaStr,
          createdAt: now,
        })
        .run();

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: params.sessionId,
          role: "assistant",
          content: params.assistantReply,
          snapshotMeta: null,
          createdAt: now + 1,
        })
        .run();
    });

    runTx();
  }

  private recordMistakeDeduplicated(
    loadedModule: LoadedModule,
    input: {
      topicTag: string;
      symptom: string;
      rootCause: string;
      takeaway: string;
    },
  ): boolean {
    const existing = this.dbHandle.db
      .select()
      .from(mistakeLogs)
      .where(
        and(
          eq(mistakeLogs.moduleId, loadedModule.config.id),
          eq(mistakeLogs.topicTag, input.topicTag),
        ),
      )
      .all();

    const normalizedCause = input.rootCause.trim().toLowerCase();
    const duplicate = existing.some(
      (row) => row.rootCause.trim().toLowerCase() === normalizedCause,
    );
    if (duplicate) {
      return false;
    }

    createMistake(this.dbHandle.db, {
      moduleId: loadedModule.config.id,
      domain: loadedModule.config.domain,
      topicTag: input.topicTag,
      symptom: input.symptom,
      rootCause: input.rootCause,
      takeaway: input.takeaway,
    });
    return true;
  }

  private maybeAutoLogRecurringDiagnostic(
    loadedModule: LoadedModule,
    unitId: string,
    history: ReadonlyArray<{
      role: "user" | "assistant";
      snapshotMeta: Record<string, unknown> | null;
    }>,
    currentMeta: Record<string, unknown> | null,
  ): boolean {
    if (!currentMeta) return false;
    const errorKey = currentMeta["primaryErrorKey"];
    const errorMsg = currentMeta["primaryErrorMessage"];
    if (typeof errorKey !== "string" || typeof errorMsg !== "string") {
      return false;
    }

    const previousOccurrences = history.filter(
      (entry) =>
        entry.role === "user" &&
        entry.snapshotMeta?.["primaryErrorKey"] === errorKey,
    ).length;

    if (previousOccurrences < 1) {
      return false;
    }

    const fileName =
      typeof currentMeta["file"] === "string" ? currentMeta["file"] : unitId;
    return this.recordMistakeDeduplicated(loadedModule, {
      topicTag: `${unitId}-diagnostic`,
      symptom: `Recurring LSP error in ${fileName}: ${errorMsg}`,
      rootCause: errorMsg,
      takeaway: `Re-verify the contract around ${fileName} before rerunning tests when seeing "${errorMsg}".`,
    });
  }

  private async handleTutorMode(
    req: ChatMessageRequest,
    loadedModule: LoadedModule,
    session: ActiveSessionState,
    locale: Locale,
  ): Promise<ChatMessageResponse> {
    const resolvedHint = resolveEffectiveHintLevel({
      requestedHintLevel: req.requestedHintLevel,
      sessionHintLevel: session.hintLevel,
      confirmFullSolution: req.confirmFullSolution,
    });

    if (resolvedHint.blockedL4) {
      const refusal = buildL4ConfirmationRequiredMessage(locale);
      this.persistTurn({
        sessionId: session.id,
        userMessage: req.message,
        assistantReply: refusal,
        hintLevel: resolvedHint.effectiveHintLevel,
        snapshotMeta: summarizeSnapshotMeta(req.snapshot ?? null),
      });

      return ChatMessageResponseSchema.parse({
        sessionId: session.id,
        mode: "tutor",
        reply: refusal,
        hintLevel: resolvedHint.effectiveHintLevel,
        snapshotUsed: Boolean(req.snapshot),
        snapshot: req.snapshot ?? null,
        toolCallsUsed: [],
        mistakeLogged: false,
        compacted: false,
      });
    }

    let snapshot: SnapshotPayload | null = req.snapshot ?? null;
    if (!snapshot && this.wsHub.isConnected()) {
      const snapRes = await this.wsHub.requestSnapshot();
      if (snapRes.ok && snapRes.snapshot) {
        snapshot = snapRes.snapshot;
      }
    }

    const vsCodeConnected = this.wsHub.isConnected();
    const diagnosticHistory = this.loadRecentDiagnosticHistory(session.id);

    const systemPrompt = buildTutorSystemPrompt({
      moduleConfig: loadedModule.config,
      unitId: req.unitId,
      hintLevel: resolvedHint.effectiveHintLevel,
      snapshot,
      vsCodeConnected,
      locale,
      maxSnapshotChars: this.contextBudget.maxSnapshotChars,
    });

    const context = this.prepareTurnContext({
      session,
      systemPrompt,
      userMessage: req.message,
    });
    const messages: LlmChatMessage[] = [...context.messages];

    const availableTools: LlmToolDefinition[] = [
      ...(vsCodeConnected ? LAYER2_WORKSPACE_TOOLS : []),
      RECORD_MISTAKE_TOOL,
    ];

    const toolCallsUsed: string[] = [];
    let mistakeLogged = false;
    let finalReply = "";
    let usageDelta: TokenUsageDelta = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    for (let step = 0; step < MAX_TOOL_LOOP_STEPS; step += 1) {
      const isLastStep = step === MAX_TOOL_LOOP_STEPS - 1;
      const completion = await this.llmClient.complete({
        messages,
        maxTokens: this.contextBudget.maxOutputTokens,
        ...(isLastStep ? {} : { tools: availableTools }),
      });
      usageDelta = addTokenUsage(
        usageDelta,
        measureCompletionUsage(messages, completion),
      );

      if (completion.toolCalls.length === 0 || isLastStep) {
        finalReply = completion.content.trim();
        break;
      }

      messages.push({
        role: "assistant",
        content: completion.content || null,
        toolCalls: completion.toolCalls,
      });

      for (const tc of completion.toolCalls) {
        const resultText = await this.executeTutorToolCall(
          tc.name,
          tc.argumentsJson,
          loadedModule,
          () => {
            mistakeLogged = true;
          },
          (usedName) => {
            toolCallsUsed.push(usedName);
          },
        );

        messages.push({
          role: "tool",
          toolCallId: tc.id,
          name: tc.name,
          content: resultText,
        });
      }
    }

    if (!finalReply) {
      finalReply =
        locale === "id"
          ? "Saya telah menganalisis konteks editor Anda. Coba jelaskan bagian spesifik mana yang sedang menghasilkan error."
          : "I inspected your editor context. Share the specific symptom or failing assertion you want to debug next.";
    }

    const snapshotMeta = summarizeSnapshotMeta(snapshot);
    if (!mistakeLogged) {
      mistakeLogged = this.maybeAutoLogRecurringDiagnostic(
        loadedModule,
        req.unitId,
        diagnosticHistory,
        snapshotMeta,
      );
    }

    this.persistTurn({
      sessionId: session.id,
      userMessage: req.message,
      assistantReply: finalReply,
      hintLevel: resolvedHint.effectiveHintLevel,
      snapshotMeta,
      usageDelta,
    });

    return ChatMessageResponseSchema.parse({
      sessionId: session.id,
      mode: "tutor",
      reply: finalReply,
      hintLevel: resolvedHint.effectiveHintLevel,
      snapshotUsed: snapshot !== null,
      snapshot,
      toolCallsUsed,
      mistakeLogged,
      compacted: context.compacted,
      tokenUsage: {
        promptTokens: usageDelta.promptTokens,
        completionTokens: usageDelta.completionTokens,
        totalTokens: usageDelta.totalTokens,
        sessionTotalTokens: session.totalTokens + usageDelta.totalTokens,
        estimatedContextTokens: context.estimatedContextTokens,
        contextBudgetTokens: this.contextBudget.maxContextTokens,
      },
    });
  }

  private async executeTutorToolCall(
    toolName: string,
    rawArgsJson: string,
    loadedModule: LoadedModule,
    onMistakeLogged: () => void,
    onWorkspaceToolUsed: (toolName: string) => void,
  ): Promise<string> {
    let rawArgs: unknown = {};
    try {
      rawArgs = rawArgsJson.trim() ? (JSON.parse(rawArgsJson) as unknown) : {};
    } catch {
      return JSON.stringify({
        ok: false,
        error: "Invalid JSON arguments for tool call",
      });
    }

    if (toolName === "record_mistake_log") {
      const parsed = RecordMistakeToolArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return JSON.stringify({
          ok: false,
          error: "Invalid mistake log payload",
        });
      }
      const inserted = this.recordMistakeDeduplicated(
        loadedModule,
        parsed.data,
      );
      if (inserted) {
        onMistakeLogged();
      }
      return JSON.stringify({
        ok: true,
        recorded: inserted,
        note: inserted
          ? "Saved to mistake_logs"
          : "Equivalent mistake already logged",
      });
    }

    const parsedToolName = Layer2ToolNameSchema.safeParse(toolName);
    if (!parsedToolName.success) {
      return JSON.stringify({
        ok: false,
        error: `Unknown tool "${toolName}"`,
      });
    }

    const parsedToolArgs = Layer2ToolArgsSchema.safeParse(rawArgs);
    if (!parsedToolArgs.success) {
      return JSON.stringify({
        ok: false,
        error: `Invalid arguments for "${toolName}"`,
      });
    }

    onWorkspaceToolUsed(parsedToolName.data);
    const toolResult = await this.wsHub.callTool(
      parsedToolName.data,
      parsedToolArgs.data,
    );
    if (!toolResult.ok) {
      return JSON.stringify({
        ok: false,
        error: toolResult.error ?? "Workspace tool execution failed",
      });
    }

    return truncateTail(
      toolResult.data ?? "",
      this.contextBudget.maxToolOutputChars,
      "\n... [tool output truncated for token budget]",
    );
  }

  private async handleFeynmanMode(
    req: ChatMessageRequest,
    loadedModule: LoadedModule,
    session: ActiveSessionState,
    locale: Locale,
  ): Promise<ChatMessageResponse> {
    const feynmanUnit = loadedModule.config.units.find(
      (u) => u.type === "feynman" && u.id === req.unitId,
    );
    if (!feynmanUnit || feynmanUnit.type !== "feynman") {
      throw new AiOrchestratorError(
        `Feynman unit "${req.unitId}" not found in module "${req.moduleId}"`,
        404,
      );
    }

    const lessonSource = localizeModuleLessons(loadedModule, locale);
    const lessonContent =
      lessonSource.find((l) => l.unitId === feynmanUnit.id)?.markdown ?? "";

    const systemPrompt = buildFeynmanSystemPrompt({
      moduleConfig: loadedModule.config,
      unit: feynmanUnit,
      lessonMarkdown: lessonContent,
      locale,
    });

    const context = this.prepareTurnContext({
      session,
      systemPrompt,
      userMessage: req.message,
    });

    const completion = await this.llmClient.complete({
      messages: context.messages,
      temperature: 0.1,
      maxTokens: this.contextBudget.maxOutputTokens,
    });
    const usageDelta = measureCompletionUsage(context.messages, completion);

    const evaluation = parseFeynmanEvaluation(completion.content);
    let unitStatus: UnitStatus = "in_progress";

    const now = Date.now();
    const runTx = this.dbHandle.sqlite.transaction(() => {
      const existing = this.dbHandle.db
        .select()
        .from(unitProgress)
        .where(
          and(
            eq(unitProgress.moduleId, loadedModule.config.id),
            eq(unitProgress.unitId, feynmanUnit.id),
          ),
        )
        .get();

      const wasCompleted =
        existing !== undefined && isCompletedStatus(existing.status);

      if (evaluation.passed) {
        unitStatus = existing?.status === "mastered" ? "mastered" : "passed";
        if (existing) {
          this.dbHandle.db
            .update(unitProgress)
            .set({ status: unitStatus, updatedAt: now })
            .where(
              and(
                eq(unitProgress.moduleId, loadedModule.config.id),
                eq(unitProgress.unitId, feynmanUnit.id),
              ),
            )
            .run();
        } else {
          this.dbHandle.db
            .insert(unitProgress)
            .values({
              moduleId: loadedModule.config.id,
              unitId: feynmanUnit.id,
              unitType: "feynman",
              status: unitStatus,
              score: null,
              commitSha: null,
              updatedAt: now,
            })
            .run();
        }

        if (!wasCompleted) {
          this.dbHandle.db
            .insert(learningEvents)
            .values({
              moduleId: loadedModule.config.id,
              unitId: feynmanUnit.id,
              eventType: "feynman_passed",
              metaJson: JSON.stringify({ sessionId: session.id }),
              createdAt: now,
            })
            .run();
        }
      } else {
        unitStatus = existing?.status ?? "in_progress";
        if (!existing) {
          this.dbHandle.db
            .insert(unitProgress)
            .values({
              moduleId: loadedModule.config.id,
              unitId: feynmanUnit.id,
              unitType: "feynman",
              status: "in_progress",
              score: null,
              commitSha: null,
              updatedAt: now,
            })
            .run();
        }
      }
    });

    runTx();

    this.persistTurn({
      sessionId: session.id,
      userMessage: req.message,
      assistantReply: evaluation.feedback,
      hintLevel: 1,
      snapshotMeta: null,
      usageDelta,
    });

    return ChatMessageResponseSchema.parse({
      sessionId: session.id,
      mode: "feynman",
      reply: evaluation.feedback,
      hintLevel: 1,
      passedGate: evaluation.passed,
      snapshotUsed: false,
      unitStatus,
      compacted: context.compacted,
      tokenUsage: {
        promptTokens: usageDelta.promptTokens,
        completionTokens: usageDelta.completionTokens,
        totalTokens: usageDelta.totalTokens,
        sessionTotalTokens: session.totalTokens + usageDelta.totalTokens,
        estimatedContextTokens: context.estimatedContextTokens,
        contextBudgetTokens: this.contextBudget.maxContextTokens,
      },
    });
  }

  private async handleGrillMeMode(
    req: ChatMessageRequest,
    loadedModule: LoadedModule,
    session: ActiveSessionState,
    locale: Locale,
  ): Promise<ChatMessageResponse> {
    const capstoneUnit = loadedModule.config.units.find(
      (u) => u.type === "capstone" && u.id === req.unitId,
    );
    if (!capstoneUnit || capstoneUnit.type !== "capstone") {
      throw new AiOrchestratorError(
        `Capstone unit "${req.unitId}" not found in module "${req.moduleId}"`,
        404,
      );
    }

    const existingCapstone = this.dbHandle.db
      .select()
      .from(unitProgress)
      .where(
        and(
          eq(unitProgress.moduleId, loadedModule.config.id),
          eq(unitProgress.unitId, capstoneUnit.id),
        ),
      )
      .get();

    const isUnlocked =
      existingCapstone?.status === "passed" ||
      existingCapstone?.status === "mastered";

    if (!isUnlocked) {
      const lockedMessage =
        locale === "id"
          ? `Mode Grill Me untuk "${capstoneUnit.id}" terkunci sampai grader Capstone lulus (via push GitHub Actions atau ML Report). Selesaikan dan luluskan pengujian Capstone terlebih dahulu.`
          : `Grill Me mode for "${capstoneUnit.id}" is locked until the capstone grader passes (via GitHub Actions webhook or ML report). Pass the automated capstone checks first.`;

      this.persistTurn({
        sessionId: session.id,
        userMessage: req.message,
        assistantReply: lockedMessage,
        hintLevel: 1,
        snapshotMeta: null,
      });

      return ChatMessageResponseSchema.parse({
        sessionId: session.id,
        mode: "grill_me",
        reply: lockedMessage,
        hintLevel: 1,
        passedGate: false,
        snapshotUsed: false,
        unitStatus: existingCapstone?.status ?? "in_progress",
        diffUsed: false,
        compacted: false,
      });
    }

    let commitDiff: string | null = null;
    if (existingCapstone?.commitSha) {
      const diffRes = await this.githubDiffFetcher.fetchCommitDiff(
        existingCapstone.commitSha,
      );
      if (diffRes.ok && diffRes.diff) {
        commitDiff = diffRes.diff;
      }
    }

    // Count ALL persisted user turns in SQLite so compaction never resets the 2-turn mastery gate.
    const previousUserTurns = this.countUserTurns(session.id);
    const userTurnsIncludingCurrent = previousUserTurns + 1;

    const systemPrompt = buildGrillMeSystemPrompt({
      moduleConfig: loadedModule.config,
      unit: capstoneUnit,
      rubric: loadedModule.capstoneRubric,
      commitSha: existingCapstone?.commitSha ?? null,
      commitDiff,
      userTurnsIncludingCurrent,
      locale,
    });

    const context = this.prepareTurnContext({
      session,
      systemPrompt,
      userMessage: req.message,
    });

    const completion = await this.llmClient.complete({
      messages: context.messages,
      temperature: 0.2,
      maxTokens: this.contextBudget.maxOutputTokens,
    });
    const usageDelta = measureCompletionUsage(context.messages, completion);

    const evaluation = parseGrillMeEvaluation(completion.content);
    // Hard blueprint guardrail: require at least 2 architectural Q&A rounds before mastery
    const masteredNow = evaluation.mastered && userTurnsIncludingCurrent >= 2;
    let unitStatus: UnitStatus = existingCapstone?.status ?? "passed";

    if (masteredNow) {
      const now = Date.now();
      const wasMastered = existingCapstone?.status === "mastered";
      unitStatus = "mastered";

      const runTx = this.dbHandle.sqlite.transaction(() => {
        this.dbHandle.db
          .update(unitProgress)
          .set({ status: "mastered", updatedAt: now })
          .where(
            and(
              eq(unitProgress.moduleId, loadedModule.config.id),
              eq(unitProgress.unitId, capstoneUnit.id),
            ),
          )
          .run();

        if (!wasMastered) {
          this.dbHandle.db
            .insert(learningEvents)
            .values({
              moduleId: loadedModule.config.id,
              unitId: capstoneUnit.id,
              eventType: "capstone_mastered",
              metaJson: JSON.stringify({
                sessionId: session.id,
                commitSha: existingCapstone?.commitSha ?? null,
              }),
              createdAt: now,
            })
            .run();
        }
      });

      runTx();
    }

    this.persistTurn({
      sessionId: session.id,
      userMessage: req.message,
      assistantReply: evaluation.feedback,
      hintLevel: 1,
      snapshotMeta: existingCapstone?.commitSha
        ? {
            commitSha: existingCapstone.commitSha,
            diffUsed: commitDiff !== null,
          }
        : null,
      usageDelta,
    });

    return ChatMessageResponseSchema.parse({
      sessionId: session.id,
      mode: "grill_me",
      reply: evaluation.feedback,
      hintLevel: 1,
      passedGate: masteredNow,
      snapshotUsed: false,
      unitStatus,
      diffUsed: commitDiff !== null,
      compacted: context.compacted,
      tokenUsage: {
        promptTokens: usageDelta.promptTokens,
        completionTokens: usageDelta.completionTokens,
        totalTokens: usageDelta.totalTokens,
        sessionTotalTokens: session.totalTokens + usageDelta.totalTokens,
        estimatedContextTokens: context.estimatedContextTokens,
        contextBudgetTokens: this.contextBudget.maxContextTokens,
      },
    });
  }
}
