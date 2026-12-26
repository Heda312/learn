import crypto from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  ChatMessageResponseSchema,
  HintLevelSchema,
  Layer2ToolArgsSchema,
  Layer2ToolNameSchema,
  type ChatMessageRequest,
  type ChatMessageResponse,
  type HintLevel,
  type Layer2ToolName,
  type MistakeLogItem,
  type SnapshotPayload,
} from "@learnforge/shared";
import type { CurriculumLoader, LoadedModule } from "../curriculum/loader.js";
import {
  chatMessages,
  chatSessions,
  learningEvents,
  unitProgress,
  type ChatMessageRow,
  type ChatSessionRow,
  type DatabaseHandle,
} from "../db/index.js";
import {
  createMistake,
  listMistakes,
  updateMistake,
} from "../services/mistakes.js";
import { isCompletedStatus } from "../services/progress.js";
import type { WsHub } from "../ws/hub.js";
import type { GitHubDiffClient } from "./githubDiff.js";
import type { LlmChatMessage, LlmClient } from "./llmClient.js";
import {
  LAYER2_LLM_TOOLS,
  buildFeynmanSystemPrompt,
  buildGrillMeSystemPrompt,
  buildTutorSystemPrompt,
  parseEvaluationTag,
  parseTutorReplyAndMistake,
  resolveEffectiveHintLevel,
  type ExtractedMistake,
} from "./prompts.js";

export const MAX_TOOL_ITERATIONS = 3;
const MAX_HISTORY_MESSAGES = 12;

export class ChatOrchestratorError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "ChatOrchestratorError";
    this.statusCode = statusCode;
  }
}

export interface AiTutorOrchestratorDeps {
  dbHandle: DatabaseHandle;
  curriculumLoader: CurriculumLoader;
  wsHub: WsHub;
  llmClient: LlmClient;
  gitHubDiffClient: GitHubDiffClient;
}

interface SnapshotMetaRecord {
  file: string | null;
  languageId: string | null;
  cursorLine: number | null;
  diagnosticCount: number;
  hasTerminalLog: boolean;
  sliceRange: [number, number] | null;
  errorSignatures: string[];
}

function normalizeErrorSignature(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bline\s+\d+\b/g, "line N")
    .replace(/:\d+(?::\d+)?/g, ":N")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function extractErrorSignatures(
  snapshot: SnapshotPayload | null,
  userMessage: string,
): string[] {
  const sigs = new Set<string>();

  if (snapshot) {
    for (const diag of snapshot.diagnostics) {
      if (diag.severity === "error") {
        sigs.add(normalizeErrorSignature(`${diag.source}:${diag.message}`));
      }
    }

    const terminalLines = snapshot.lastTerminalLog
      .replace(/\r\n/g, "\n")
      .split("\n");
    for (const line of terminalLines) {
      const trimmed = line.trim();
      if (
        /(?:Error|Exception|AssertionError|TypeError|ReferenceError|SyntaxError|ECONNREFUSED|EADDRINUSE|FAIL|502|413)/i.test(
          trimmed,
        )
      ) {
        sigs.add(normalizeErrorSignature(trimmed));
      }
    }
  }

  if (
    /(?:again|still failing|same error|keeps failing|recurring)/i.test(
      userMessage,
    )
  ) {
    sigs.add("user-reported-recurring-error");
  }

  return Array.from(sigs).slice(0, 8);
}

function buildSnapshotMeta(
  snapshot: SnapshotPayload | null,
  errorSignatures: ReadonlyArray<string>,
): string | null {
  if (!snapshot && errorSignatures.length === 0) {
    return null;
  }
  const record: SnapshotMetaRecord = {
    file: snapshot?.file ?? null,
    languageId: snapshot?.languageId ?? null,
    cursorLine: snapshot?.cursorLine ?? null,
    diagnosticCount: snapshot?.diagnostics.length ?? 0,
    hasTerminalLog: Boolean(
      snapshot && snapshot.lastTerminalLog.trim().length > 0,
    ),
    sliceRange: snapshot?.codeSlice
      ? [snapshot.codeSlice.startLine, snapshot.codeSlice.endLine]
      : null,
    errorSignatures: [...errorSignatures],
  };
  return JSON.stringify(record);
}

function parseSnapshotMetaSignatures(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { errorSignatures?: unknown };
    if (Array.isArray(parsed.errorSignatures)) {
      return parsed.errorSignatures.filter(
        (item): item is string => typeof item === "string" && item.length > 0,
      );
    }
    return [];
  } catch {
    return [];
  }
}

function toHintLevel(raw: number | undefined): HintLevel {
  const parsed = HintLevelSchema.safeParse(raw);
  return parsed.success ? parsed.data : 1;
}

export class AiTutorOrchestrator {
  private readonly dbHandle: DatabaseHandle;
  private readonly curriculumLoader: CurriculumLoader;
  private readonly wsHub: WsHub;
  private readonly llmClient: LlmClient;
  private readonly gitHubDiffClient: GitHubDiffClient;

  constructor(deps: AiTutorOrchestratorDeps) {
    this.dbHandle = deps.dbHandle;
    this.curriculumLoader = deps.curriculumLoader;
    this.wsHub = deps.wsHub;
    this.llmClient = deps.llmClient;
    this.gitHubDiffClient = deps.gitHubDiffClient;
  }

  public async handleChatMessage(
    req: ChatMessageRequest,
  ): Promise<ChatMessageResponse> {
    const snapshot = this.curriculumLoader.getSnapshot();
    const loadedModule = snapshot.modulesById.get(req.moduleId);
    if (!loadedModule) {
      throw new ChatOrchestratorError(
        `Module "${req.moduleId}" not found`,
        404,
      );
    }

    switch (req.mode) {
      case "tutor":
        return this.handleTutorMode(loadedModule, req);
      case "feynman":
        return this.handleFeynmanMode(loadedModule, req);
      case "grill_me":
        return this.handleGrillMeMode(loadedModule, req);
    }
  }

  private resolveSession(
    req: ChatMessageRequest,
    resolvedUnitId: string,
  ): {
    sessionId: string;
    isNew: boolean;
    existingSession: ChatSessionRow | null;
    priorMessages: ChatMessageRow[];
  } {
    if (req.sessionId) {
      const existing = this.dbHandle.db
        .select()
        .from(chatSessions)
        .where(eq(chatSessions.id, req.sessionId))
        .get();

      if (existing) {
        if (existing.mode !== req.mode || existing.moduleId !== req.moduleId) {
          throw new ChatOrchestratorError(
            `Session "${req.sessionId}" belongs to mode="${existing.mode}" module="${existing.moduleId}" and cannot be reused for mode="${req.mode}" module="${req.moduleId}"`,
            400,
          );
        }

        const priorMessages = this.dbHandle.db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.sessionId, existing.id))
          .orderBy(asc(chatMessages.id))
          .all();

        return {
          sessionId: existing.id,
          isNew: false,
          existingSession: existing,
          priorMessages,
        };
      }

      return {
        sessionId: req.sessionId,
        isNew: true,
        existingSession: null,
        priorMessages: [],
      };
    }

    return {
      sessionId: crypto.randomUUID(),
      isNew: true,
      existingSession: null,
      priorMessages: [],
    };
  }

  private detectRecurringErrorSignal(
    moduleId: string,
    currentSignatures: ReadonlyArray<string>,
    priorSessionMessages: ReadonlyArray<ChatMessageRow>,
  ): boolean {
    if (currentSignatures.includes("user-reported-recurring-error")) {
      return true;
    }

    const tutorSessions = this.dbHandle.db
      .select({ id: chatSessions.id })
      .from(chatSessions)
      .where(
        and(
          eq(chatSessions.moduleId, moduleId),
          eq(chatSessions.mode, "tutor"),
        ),
      )
      .all();

    if (tutorSessions.length > 0 && currentSignatures.length > 0) {
      const sessionIds = tutorSessions.map((s) => s.id);
      const recentUserRows = this.dbHandle.db
        .select()
        .from(chatMessages)
        .where(
          and(
            inArray(chatMessages.sessionId, sessionIds),
            eq(chatMessages.role, "user"),
          ),
        )
        .orderBy(desc(chatMessages.id))
        .limit(12)
        .all();

      const priorSigSet = new Set<string>();
      let priorErrorTurns = 0;

      for (const row of recentUserRows) {
        const sigs = parseSnapshotMetaSignatures(row.snapshotMeta);
        if (sigs.length > 0) {
          priorErrorTurns += 1;
          for (const sig of sigs) {
            priorSigSet.add(sig);
          }
        }
      }

      if (currentSignatures.some((sig) => priorSigSet.has(sig))) {
        return true;
      }

      if (priorErrorTurns >= 1) {
        return true;
      }
    }

    const priorUserCount = priorSessionMessages.filter(
      (m) => m.role === "user",
    ).length;
    return priorUserCount >= 2;
  }

  private upsertExtractedMistake(
    moduleId: string,
    domain: LoadedModule["config"]["domain"],
    extracted: ExtractedMistake,
  ): MistakeLogItem {
    const existingList = listMistakes(this.dbHandle.db, { moduleId });
    const normalizedTag = extracted.topicTag.trim().toLowerCase();
    const matched = existingList.find(
      (item) => item.topicTag.trim().toLowerCase() === normalizedTag,
    );

    if (matched) {
      const updated = updateMistake(this.dbHandle.db, matched.id, {
        symptom: extracted.symptom,
        rootCause: extracted.rootCause,
        takeaway: extracted.takeaway,
      });
      if (updated) {
        return updated;
      }
    }

    return createMistake(this.dbHandle.db, {
      moduleId,
      domain,
      topicTag: extracted.topicTag,
      symptom: extracted.symptom,
      rootCause: extracted.rootCause,
      takeaway: extracted.takeaway,
    });
  }

  private async handleTutorMode(
    loadedModule: LoadedModule,
    req: ChatMessageRequest,
  ): Promise<ChatMessageResponse> {
    const matchedUnit = loadedModule.config.units.find(
      (u) => u.id === req.unitId,
    );
    const resolvedUnitId = matchedUnit ? matchedUnit.id : req.unitId;
    const unitTitle = matchedUnit
      ? matchedUnit.type === "feynman"
        ? (matchedUnit.title ?? matchedUnit.id)
        : matchedUnit.title
      : undefined;

    const sessionCtx = this.resolveSession(req, resolvedUnitId);
    const isFollowUpTurn = sessionCtx.priorMessages.some(
      (m) => m.role === "user",
    );

    const { hintLevel, downgradedFromL4 } = resolveEffectiveHintLevel({
      requestedHintLevel: req.requestedHintLevel,
      sessionHintLevel: sessionCtx.existingSession
        ? toHintLevel(sessionCtx.existingSession.hintLevel)
        : undefined,
      isFollowUpTurn,
      confirmFullSolution: req.confirmFullSolution,
    });

    // Pull-on-Ask Layer 1 Surgical Snapshot (or reuse snapshot forwarded by Alt+A)
    let snapshot: SnapshotPayload | null = null;
    if (req.snapshot) {
      snapshot = req.snapshot;
    } else {
      const snapResult = await this.wsHub.requestSnapshot();
      if (snapResult.ok && snapResult.snapshot) {
        snapshot = snapResult.snapshot;
      }
    }
    const snapshotUsed = snapshot !== null;

    const currentSignatures = extractErrorSignatures(snapshot, req.message);
    const isRecurringErrorSignal = this.detectRecurringErrorSignal(
      loadedModule.config.id,
      currentSignatures,
      sessionCtx.priorMessages,
    );

    const existingMistakes = listMistakes(this.dbHandle.db, {
      moduleId: loadedModule.config.id,
    });
    const existingMistakeTags = existingMistakes.map((m) => m.topicTag);

    const vsCodeConnected = this.wsHub.isConnected();
    const systemPrompt = buildTutorSystemPrompt({
      moduleId: loadedModule.config.id,
      moduleTitle: loadedModule.config.title,
      domain: loadedModule.config.domain,
      unitId: resolvedUnitId,
      ...(unitTitle ? { unitTitle } : {}),
      hintLevel,
      downgradedFromL4,
      snapshot,
      vsCodeConnected,
      isRecurringErrorSignal,
      existingMistakeTags,
    });

    const llmMessages: LlmChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...sessionCtx.priorMessages.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: req.message },
    ];

    const toolCallsUsed: Layer2ToolName[] = [];
    const availableTools = vsCodeConnected ? [...LAYER2_LLM_TOOLS] : undefined;

    let completion = await this.llmClient.complete({
      messages: llmMessages,
      ...(availableTools ? { tools: availableTools } : {}),
      temperature: 0.3,
    });

    let iteration = 0;
    while (
      availableTools &&
      completion.toolCalls.length > 0 &&
      iteration < MAX_TOOL_ITERATIONS
    ) {
      iteration += 1;
      llmMessages.push({
        role: "assistant",
        content: completion.content || null,
        toolCalls: completion.toolCalls,
      });

      for (const tc of completion.toolCalls) {
        const parsedName = Layer2ToolNameSchema.safeParse(tc.name);
        if (!parsedName.success) {
          llmMessages.push({
            role: "tool",
            toolCallId: tc.id,
            content: `Unsupported tool "${tc.name}". Allowed tools: get_file_outline, read_lines, search_workspace.`,
          });
          continue;
        }

        let rawArgs: unknown = {};
        try {
          rawArgs = tc.argumentsJson ? (JSON.parse(tc.argumentsJson) as unknown) : {};
        } catch {
          rawArgs = {};
        }
        const parsedArgs = Layer2ToolArgsSchema.safeParse(rawArgs);
        if (!parsedArgs.success) {
          llmMessages.push({
            role: "tool",
            toolCallId: tc.id,
            content: `Invalid tool arguments for ${parsedName.data}.`,
          });
          continue;
        }

        toolCallsUsed.push(parsedName.data);
        const toolResult = await this.wsHub.callTool(
          parsedName.data,
          parsedArgs.data,
        );
        llmMessages.push({
          role: "tool",
          toolCallId: tc.id,
          content: toolResult.ok
            ? (toolResult.data ?? "")
            : `Tool execution failed: ${toolResult.error ?? "unknown error"}`,
        });
      }

      const nextTools =
        iteration < MAX_TOOL_ITERATIONS ? availableTools : undefined;
      completion = await this.llmClient.complete({
        messages: llmMessages,
        ...(nextTools ? { tools: nextTools } : {}),
        temperature: 0.3,
      });
    }

    const { cleanReply, extractedMistake } = parseTutorReplyAndMistake(
      completion.content,
    );
    const finalReply =
      cleanReply.length > 0
        ? cleanReply
        : "I reviewed your context, but the model returned an empty reply. Please try rephrasing your question.";

    const now = Date.now();
    const snapshotMetaJson = buildSnapshotMeta(snapshot, currentSignatures);

    let mistakeLogged: MistakeLogItem | undefined;

    const persistTx = this.dbHandle.sqlite.transaction(() => {
      if (sessionCtx.isNew) {
        this.dbHandle.db
          .insert(chatSessions)
          .values({
            id: sessionCtx.sessionId,
            moduleId: loadedModule.config.id,
            unitId: resolvedUnitId,
            mode: "tutor",
            hintLevel,
            createdAt: now,
          })
          .run();
      } else {
        this.dbHandle.db
          .update(chatSessions)
          .set({ hintLevel })
          .where(eq(chatSessions.id, sessionCtx.sessionId))
          .run();
      }

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: sessionCtx.sessionId,
          role: "user",
          content: req.message,
          snapshotMeta: snapshotMetaJson,
          createdAt: now,
        })
        .run();

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: sessionCtx.sessionId,
          role: "assistant",
          content: finalReply,
          snapshotMeta: null,
          createdAt: now + 1,
        })
        .run();

      if (extractedMistake) {
        mistakeLogged = this.upsertExtractedMistake(
          loadedModule.config.id,
          loadedModule.config.domain,
          extractedMistake,
        );
      }
    });

    persistTx();

    return ChatMessageResponseSchema.parse({
      sessionId: sessionCtx.sessionId,
      mode: "tutor",
      reply: finalReply,
      hintLevel,
      snapshotUsed,
      snapshot,
      ...(toolCallsUsed.length > 0 ? { toolCallsUsed } : {}),
      ...(mistakeLogged ? { mistakeLogged } : {}),
    });
  }

  private async handleFeynmanMode(
    loadedModule: LoadedModule,
    req: ChatMessageRequest,
  ): Promise<ChatMessageResponse> {
    const feynmanUnit =
      req.unitId === "workspace"
        ? loadedModule.config.units.find((u) => u.type === "feynman")
        : loadedModule.config.units.find((u) => u.id === req.unitId);

    if (!feynmanUnit) {
      throw new ChatOrchestratorError(
        `Feynman unit "${req.unitId}" not found in module "${loadedModule.config.id}"`,
        404,
      );
    }
    if (feynmanUnit.type !== "feynman") {
      throw new ChatOrchestratorError(
        `Unit "${feynmanUnit.id}" is of type "${feynmanUnit.type}", not "feynman"`,
        400,
      );
    }

    const lesson = loadedModule.lessons.find(
      (l) => l.unitId === feynmanUnit.id,
    );
    const sessionCtx = this.resolveSession(req, feynmanUnit.id);

    const systemPrompt = buildFeynmanSystemPrompt({
      moduleTitle: loadedModule.config.title,
      unitTitle: lesson?.title ?? feynmanUnit.title ?? feynmanUnit.id,
      feynmanPrompt: feynmanUnit.feynman_prompt,
      lessonMarkdown: lesson?.markdown ?? "",
    });

    const llmMessages: LlmChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...sessionCtx.priorMessages.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: req.message },
    ];

    const completion = await this.llmClient.complete({
      messages: llmMessages,
      temperature: 0.2,
    });

    const { cleanReply, passed } = parseEvaluationTag(completion.content);
    const finalReply =
      cleanReply.length > 0
        ? cleanReply
        : passed
          ? "Solid causal explanation — Feynman gate passed."
          : "Please expand on the underlying causal mechanism in 2-3 clear sentences and retry.";

    const now = Date.now();
    const moduleId = loadedModule.config.id;
    const unitId = feynmanUnit.id;

    const persistTx = this.dbHandle.sqlite.transaction(() => {
      if (sessionCtx.isNew) {
        this.dbHandle.db
          .insert(chatSessions)
          .values({
            id: sessionCtx.sessionId,
            moduleId,
            unitId,
            mode: "feynman",
            hintLevel: 1,
            createdAt: now,
          })
          .run();
      }

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: sessionCtx.sessionId,
          role: "user",
          content: req.message,
          snapshotMeta: null,
          createdAt: now,
        })
        .run();

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: sessionCtx.sessionId,
          role: "assistant",
          content: finalReply,
          snapshotMeta: null,
          createdAt: now + 1,
        })
        .run();

      const existing = this.dbHandle.db
        .select()
        .from(unitProgress)
        .where(
          and(
            eq(unitProgress.moduleId, moduleId),
            eq(unitProgress.unitId, unitId),
          ),
        )
        .get();

      if (passed) {
        const nextStatus =
          existing?.status === "mastered" ? "mastered" : "passed";
        const wasAlreadyPassed =
          existing?.status === "passed" || existing?.status === "mastered";

        if (existing) {
          this.dbHandle.db
            .update(unitProgress)
            .set({
              status: nextStatus,
              score: 100,
              updatedAt: now,
            })
            .where(
              and(
                eq(unitProgress.moduleId, moduleId),
                eq(unitProgress.unitId, unitId),
              ),
            )
            .run();
        } else {
          this.dbHandle.db
            .insert(unitProgress)
            .values({
              moduleId,
              unitId,
              unitType: "feynman",
              status: nextStatus,
              score: 100,
              commitSha: null,
              updatedAt: now,
            })
            .run();
        }

        if (!wasAlreadyPassed) {
          this.dbHandle.db
            .insert(learningEvents)
            .values({
              moduleId,
              unitId,
              eventType: "feynman_passed",
              metaJson: JSON.stringify({ sessionId: sessionCtx.sessionId }),
              createdAt: now,
            })
            .run();
        }
      } else if (!existing) {
        this.dbHandle.db
          .insert(unitProgress)
          .values({
            moduleId,
            unitId,
            unitType: "feynman",
            status: "in_progress",
            score: null,
            commitSha: null,
            updatedAt: now,
          })
          .run();
      } else if (!isCompletedStatus(existing.status)) {
        this.dbHandle.db
          .update(unitProgress)
          .set({ status: "in_progress", updatedAt: now })
          .where(
            and(
              eq(unitProgress.moduleId, moduleId),
              eq(unitProgress.unitId, unitId),
            ),
          )
          .run();
      }
    });

    persistTx();

    return ChatMessageResponseSchema.parse({
      sessionId: sessionCtx.sessionId,
      mode: "feynman",
      reply: finalReply,
      hintLevel: 1,
      passedGate: passed,
      snapshotUsed: false,
    });
  }

  private async handleGrillMeMode(
    loadedModule: LoadedModule,
    req: ChatMessageRequest,
  ): Promise<ChatMessageResponse> {
    const capstoneUnit =
      req.unitId === "workspace"
        ? loadedModule.config.units.find((u) => u.type === "capstone")
        : loadedModule.config.units.find((u) => u.id === req.unitId);

    if (!capstoneUnit) {
      throw new ChatOrchestratorError(
        `Capstone unit "${req.unitId}" not found in module "${loadedModule.config.id}"`,
        404,
      );
    }
    if (capstoneUnit.type !== "capstone") {
      throw new ChatOrchestratorError(
        `Unit "${capstoneUnit.id}" is of type "${capstoneUnit.type}", not "capstone"`,
        400,
      );
    }

    const moduleId = loadedModule.config.id;
    const unitId = capstoneUnit.id;

    const capstoneProgress = this.dbHandle.db
      .select()
      .from(unitProgress)
      .where(
        and(
          eq(unitProgress.moduleId, moduleId),
          eq(unitProgress.unitId, unitId),
        ),
      )
      .get();

    if (
      !capstoneProgress ||
      (capstoneProgress.status !== "passed" &&
        capstoneProgress.status !== "mastered")
    ) {
      throw new ChatOrchestratorError(
        "Capstone auto-grader has not passed yet. Push your capstone solution and pass GitHub Actions CI before starting Grill Me review.",
        409,
      );
    }

    const sessionCtx = this.resolveSession(req, unitId);
    const priorAssistantCount = sessionCtx.priorMessages.filter(
      (m) => m.role === "assistant",
    ).length;
    const isQuestionPhase = priorAssistantCount === 0;

    const diffResult = await this.gitHubDiffClient.fetchCommitDiff({
      commitSha: capstoneProgress.commitSha,
      moduleId,
      unitId,
    });

    const systemPrompt = buildGrillMeSystemPrompt({
      moduleTitle: loadedModule.config.title,
      capstoneTitle: capstoneUnit.title,
      ...(capstoneUnit.grill_me_focus
        ? { grillMeFocus: capstoneUnit.grill_me_focus }
        : {}),
      rubric: loadedModule.capstoneRubric,
      commitSha: capstoneProgress.commitSha,
      commitDiff: diffResult.diff,
      diffNote: diffResult.note,
      isQuestionPhase,
    });

    const llmMessages: LlmChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...sessionCtx.priorMessages.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
        role: m.role,
        content: m.content,
      })),
      { role: "user", content: req.message },
    ];

    const completion = await this.llmClient.complete({
      messages: llmMessages,
      temperature: 0.3,
    });

    const parsedEval = parseEvaluationTag(completion.content);
    // Strict guardrail: Turn 1 MUST ask the 2 architectural questions first and can never pass prematurely
    const effectivePassed = !isQuestionPhase && parsedEval.passed;

    const finalReply =
      parsedEval.cleanReply.length > 0
        ? parsedEval.cleanReply
        : isQuestionPhase
          ? "1. Walk through your primary architectural trade-off in this capstone.\n2. Describe what happens under your worst-case failure mode."
          : effectivePassed
            ? "Strong architectural reasoning — Capstone marked mastered."
            : "Please address both architectural questions with concrete trade-offs from your implementation.";

    const now = Date.now();

    const persistTx = this.dbHandle.sqlite.transaction(() => {
      if (sessionCtx.isNew) {
        this.dbHandle.db
          .insert(chatSessions)
          .values({
            id: sessionCtx.sessionId,
            moduleId,
            unitId,
            mode: "grill_me",
            hintLevel: 1,
            createdAt: now,
          })
          .run();
      }

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: sessionCtx.sessionId,
          role: "user",
          content: req.message,
          snapshotMeta: null,
          createdAt: now,
        })
        .run();

      this.dbHandle.db
        .insert(chatMessages)
        .values({
          sessionId: sessionCtx.sessionId,
          role: "assistant",
          content: finalReply,
          snapshotMeta: null,
          createdAt: now + 1,
        })
        .run();

      if (effectivePassed) {
        const wasAlreadyMastered = capstoneProgress.status === "mastered";

        this.dbHandle.db
          .update(unitProgress)
          .set({
            status: "mastered",
            score: 100,
            updatedAt: now,
          })
          .where(
            and(
              eq(unitProgress.moduleId, moduleId),
              eq(unitProgress.unitId, unitId),
            ),
          )
          .run();

        if (!wasAlreadyMastered) {
          this.dbHandle.db
            .insert(learningEvents)
            .values({
              moduleId,
              unitId,
              eventType: "capstone_mastered",
              metaJson: JSON.stringify({
                sessionId: sessionCtx.sessionId,
                commitSha: capstoneProgress.commitSha,
              }),
              createdAt: now,
            })
            .run();
        }
      }
    });

    persistTx();

    return ChatMessageResponseSchema.parse({
      sessionId: sessionCtx.sessionId,
      mode: "grill_me",
      reply: finalReply,
      hintLevel: 1,
      passedGate: effectivePassed,
      snapshotUsed: false,
    });
  }
}
