import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import {
  ChatMessageResponseSchema,
  ChatSessionDetailResponseSchema,
  ChatSessionListResponseSchema,
  ChatSessionSummarySchema,
  CompactChatSessionResponseSchema,
  DeleteChatSessionResponseSchema,
  type WsMessage,
} from "@learnforge/shared";
import {
  buildExtractiveSummary,
  resolveContextBudgetConfig,
  sanitizeSnapshotForBudget,
  selectHistoryWindow,
  type ChatContextBudgetConfig,
} from "../ai/contextBudget.js";
import type {
  GitHubDiffFetcher,
  GitHubDiffResult,
} from "../ai/githubClient.js";
import type {
  LlmClient,
  LlmCompletionRequest,
  LlmCompletionResponse,
} from "../ai/llmClient.js";
import { buildApp } from "../app.js";
import {
  CurriculumLoader,
  resolveDefaultCurriculumDir,
} from "../curriculum/loader.js";
import { chatMessages, createDatabase, unitProgress } from "../db/index.js";

const TEST_TOKEN = "chat-session-budget-test-token";
const sharedCurriculumLoader = new CurriculumLoader(
  resolveDefaultCurriculumDir(),
  { runGitPull: false },
);
const bearerHeaders = { authorization: `Bearer ${TEST_TOKEN}` };

class RecordingLlmClient implements LlmClient {
  public readonly requests: LlmCompletionRequest[] = [];
  private readonly handler: (
    req: LlmCompletionRequest,
    index: number,
  ) => LlmCompletionResponse;

  constructor(
    handler: (
      req: LlmCompletionRequest,
      index: number,
    ) => LlmCompletionResponse,
  ) {
    this.handler = handler;
  }

  public isConfigured(): boolean {
    return true;
  }

  public async complete(
    request: LlmCompletionRequest,
  ): Promise<LlmCompletionResponse> {
    const idx = this.requests.length;
    this.requests.push(request);
    return this.handler(request, idx);
  }
}

class StubGitHubDiffFetcher implements GitHubDiffFetcher {
  constructor(private readonly result: GitHubDiffResult) {}

  public async fetchCommitDiff(): Promise<GitHubDiffResult> {
    return this.result;
  }
}

const cleanups: Array<{
  app: FastifyInstance;
  tmpDir: string;
  sockets: WebSocket[];
}> = [];

async function createTestServer(options: {
  llmClient: LlmClient;
  contextBudget?: Partial<ChatContextBudgetConfig>;
  dbPath?: string;
  listen?: boolean;
}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-chat-"));
  const dbPath = options.dbPath ?? path.join(tmpDir, "learnforge.db");
  const sockets: WebSocket[] = [];

  const app = await buildApp({
    authToken: TEST_TOKEN,
    dbPath,
    curriculumLoader: sharedCurriculumLoader,
    runGitPullOnSync: false,
    llmClient: options.llmClient,
    githubDiffFetcher: new StubGitHubDiffFetcher({
      ok: true,
      diff: "diff --git a/server.mjs b/server.mjs\n+const ok = true;",
      truncated: false,
    }),
    ...(options.contextBudget ? { contextBudget: options.contextBudget } : {}),
  });

  cleanups.push({ app, tmpDir, sockets });

  let wsBaseUrl = "";
  if (options.listen) {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected TCP server address");
    }
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  }

  return { app, dbPath, wsBaseUrl, sockets };
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const item = cleanups.pop();
    if (!item) continue;
    for (const ws of item.sockets) {
      if (ws.readyState <= WebSocket.OPEN) {
        ws.close();
      }
    }
    await item.app.close();
    if (fs.existsSync(item.tmpDir)) {
      fs.rmSync(item.tmpDir, { recursive: true, force: true });
    }
  }
});

describe("Global context budget helpers", () => {
  it("strips code fences and caps rolling extractive summary to summaryMaxChars", () => {
    const summary = buildExtractiveSummary(
      "- U: Initial question about framing",
      [
        {
          id: 1,
          role: "user",
          content:
            "Here is my code:\n```js\n" +
            "const x = 1;\n".repeat(100) +
            "```\nWhy does Content-Length fail with UTF-8?",
          snapshotMeta: { file: "parser.mjs", primaryErrorLine: 18 },
        },
        {
          id: 2,
          role: "assistant",
          content:
            "Check byte length using Buffer.byteLength instead of string.length.",
          snapshotMeta: null,
        },
      ],
      220,
    );

    expect(summary).not.toBeNull();
    expect(summary!.length).toBeLessThanOrEqual(220);
    expect(summary).not.toContain("const x = 1;");
    expect(summary).toContain("[parser.mjs:L18]");
    expect(summary).toContain("Buffer.byteLength");
  });

  it("enforces both maxHistoryMessages and remaining global maxContextTokens", () => {
    const budget = resolveContextBudgetConfig({
      maxContextTokens: 200,
      maxHistoryTokens: 150,
      maxHistoryMessages: 6,
    });

    const messages = Array.from({ length: 6 }, (_, i) => ({
      id: i + 1,
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      content: `msg-${i + 1} ` + "a".repeat(120), // ~36 tokens each incl overhead
      snapshotMeta: null,
    }));

    const selection = selectHistoryWindow({
      messages,
      systemPromptTokens: 100,
      summaryTokens: 20,
      currentUserTokens: 10,
      budget,
    });

    // Remaining global budget = 200 - 100 - 20 - 10 = 70 tokens -> fits at most 1 message
    expect(selection.effectiveHistoryBudget).toBe(70);
    expect(selection.selected.length).toBeLessThanOrEqual(2);
    expect(selection.selected.at(-1)?.id).toBe(6);
    expect(selection.droppedCount).toBe(6 - selection.selected.length);
  });

  it("bounds oversized snapshots cleanly without throwing", () => {
    const bounded = sanitizeSnapshotForBudget(
      {
        file: "big.mjs",
        languageId: "javascript",
        cursorLine: 10,
        selectedRange: null,
        codeSlice: {
          startLine: 1,
          endLine: 50,
          content: "line\n".repeat(1_000),
        },
        diagnostics: [],
        lastTerminalLog: "err\n".repeat(1_000),
      },
      1_000,
    );

    expect(bounded).not.toBeNull();
    expect(bounded!.codeSlice!.content.length).toBeLessThanOrEqual(700);
    expect(bounded!.lastTerminalLog.length).toBeLessThanOrEqual(450);
  });
});

describe("Chat sessions REST API & global compaction", () => {
  it("supports create, list (with totals & budget), detail, and delete cascade", async () => {
    const llm = new RecordingLlmClient(() => ({
      content: "Short tutor reply",
      toolCalls: [],
      usage: { promptTokens: 120, completionTokens: 30, totalTokens: 150 },
    }));
    const { app, dbPath } = await createTestServer({ llmClient: llm });

    // Explicit create session
    const createRes = await app.inject({
      method: "POST",
      url: "/api/chat/sessions",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = ChatSessionSummarySchema.parse(createRes.json());
    expect(created.messageCount).toBe(0);
    expect(created.totalTokens).toBe(0);

    // Send one turn into created session
    const chatRes = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: created.sessionId,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Why is my CRLF split wrong?",
      },
    });
    expect(chatRes.statusCode).toBe(200);
    const chatBody = ChatMessageResponseSchema.parse(chatRes.json());
    expect(chatBody.tokenUsage?.totalTokens).toBe(150);
    expect(chatBody.tokenUsage?.sessionTotalTokens).toBe(150);

    // List sessions includes token usage + global totals + active budget
    const listRes = await app.inject({
      method: "GET",
      url: "/api/chat/sessions?moduleId=sample-http",
      headers: bearerHeaders,
    });
    expect(listRes.statusCode).toBe(200);
    const listed = ChatSessionListResponseSchema.parse(listRes.json());
    expect(listed.sessions).toHaveLength(1);
    expect(listed.sessions[0]!.messageCount).toBe(2);
    expect(listed.sessions[0]!.totalTokens).toBe(150);
    expect(listed.sessions[0]!.lastMessagePreview).toBe("Short tutor reply");
    expect(listed.totals).toMatchObject({
      totalSessions: 1,
      totalMessages: 2,
      promptTokens: 120,
      completionTokens: 30,
      totalTokens: 150,
    });
    expect(listed.budget.maxOutputTokens).toBeGreaterThan(0);

    // Detail returns token totals
    const detailRes = await app.inject({
      method: "GET",
      url: `/api/chat/sessions/${created.sessionId}`,
      headers: bearerHeaders,
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = ChatSessionDetailResponseSchema.parse(detailRes.json());
    expect(detail.totalTokens).toBe(150);
    expect(detail.messages).toHaveLength(2);

    // Delete cascades chat_messages
    const delRes = await app.inject({
      method: "DELETE",
      url: `/api/chat/sessions/${created.sessionId}`,
      headers: bearerHeaders,
    });
    expect(delRes.statusCode).toBe(200);
    expect(DeleteChatSessionResponseSchema.parse(delRes.json())).toEqual({
      ok: true,
      deletedSessionId: created.sessionId,
    });

    const checkDb = createDatabase(dbPath);
    try {
      const remaining = checkDb.db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.sessionId, created.sessionId))
        .all();
      expect(remaining).toHaveLength(0);
    } finally {
      checkDb.sqlite.close();
    }

    // Missing session returns 404
    const missingDel = await app.inject({
      method: "DELETE",
      url: `/api/chat/sessions/${created.sessionId}`,
      headers: bearerHeaders,
    });
    expect(missingDel.statusCode).toBe(404);
  });

  it("auto-compacts older turns globally without losing UI history and caps maxTokens", async () => {
    const llm = new RecordingLlmClient(() => ({
      content: "Concise reply about buffering chunks.",
      toolCalls: [],
      usage: { promptTokens: 200, completionTokens: 20, totalTokens: 220 },
    }));
    const { app } = await createTestServer({
      llmClient: llm,
      contextBudget: {
        maxHistoryMessages: 4,
        compactKeepRecent: 2,
        compactTriggerTokens: 200,
        maxOutputTokens: 321,
        summaryMaxChars: 500,
        autoCompact: true,
      },
    });

    let sessionId: string | undefined;
    let lastCompacted = false;

    for (let i = 1; i <= 4; i += 1) {
      const res = await app.inject({
        method: "POST",
        url: "/api/chat",
        headers: bearerHeaders,
        payload: {
          ...(sessionId ? { sessionId } : {}),
          moduleId: "sample-http",
          unitId: "lab-0-raw-http-parser",
          mode: "tutor",
          message: `Turn ${i}: ` + "chunk boundary issue ".repeat(15),
        },
      });
      expect(res.statusCode).toBe(200);
      const parsed = ChatMessageResponseSchema.parse(res.json());
      sessionId = parsed.sessionId;
      lastCompacted = Boolean(parsed.compacted);
    }

    // Turn 4 saw 6 uncompacted messages (> maxHistoryMessages: 4) -> auto-compacted!
    expect(lastCompacted).toBe(true);
    // Zero extra LLM calls were made for auto-compaction
    expect(llm.requests).toHaveLength(4);
    expect(llm.requests.every((r) => r.maxTokens === 321)).toBe(true);

    const lastLlmMessages = llm.requests[3]!.messages;
    const summaryMsg = lastLlmMessages.find(
      (m) =>
        m.role === "system" &&
        m.content.includes("Prior conversation summary"),
    );
    expect(summaryMsg).toBeDefined();
    expect(summaryMsg?.content).toContain("Turn 1:");

    // UI history still retains all 8 messages (4 user + 4 assistant)
    const detailRes = await app.inject({
      method: "GET",
      url: `/api/chat/sessions/${sessionId!}`,
      headers: bearerHeaders,
    });
    const detail = ChatSessionDetailResponseSchema.parse(detailRes.json());
    expect(detail.messages).toHaveLength(8);
    expect(detail.summary).toBeTruthy();
    expect(detail.summaryUntilMessageId).not.toBeNull();
    expect(detail.totalTokens).toBe(880);
  });

  it("supports manual compaction with both extractive (0 token) and optional LLM modes", async () => {
    const llm = new RecordingLlmClient((req) => {
      if (
        req.messages[0]?.role === "system" &&
        req.messages[0].content.includes("compress earlier tutoring chat turns")
      ) {
        return {
          content: "- Bug in parser.mjs L12: missing CRLF check.",
          toolCalls: [],
          usage: { promptTokens: 80, completionTokens: 15, totalTokens: 95 },
        };
      }
      return {
        content: "Tutor answer",
        toolCalls: [],
        usage: { promptTokens: 100, completionTokens: 10, totalTokens: 110 },
      };
    });

    const { app } = await createTestServer({
      llmClient: llm,
      contextBudget: { autoCompact: false, compactKeepRecent: 2 },
    });

    let sessionId: string | undefined;
    for (let i = 1; i <= 3; i += 1) {
      const res = await app.inject({
        method: "POST",
        url: "/api/chat",
        headers: bearerHeaders,
        payload: {
          ...(sessionId ? { sessionId } : {}),
          moduleId: "sample-http",
          unitId: "lab-0-raw-http-parser",
          mode: "tutor",
          message: `Question ${i} about headers`,
        },
      });
      sessionId = ChatMessageResponseSchema.parse(res.json()).sessionId;
    }

    // Extractive compaction (zero extra LLM tokens)
    const extRes = await app.inject({
      method: "POST",
      url: `/api/chat/sessions/${sessionId!}/compact`,
      headers: bearerHeaders,
      payload: { keepRecent: 4 },
    });
    expect(extRes.statusCode).toBe(200);
    const ext = CompactChatSessionResponseSchema.parse(extRes.json());
    expect(ext.compacted).toBe(true);
    expect(ext.compactedCount).toBe(2);
    expect(ext.method).toBe("extractive");
    expect(ext.tokensUsed).toBe(0);

    // Optional LLM compaction folds the next older turns
    const llmCompactRes = await app.inject({
      method: "POST",
      url: `/api/chat/sessions/${sessionId!}/compact`,
      headers: bearerHeaders,
      payload: { useLlm: true, keepRecent: 2 },
    });
    expect(llmCompactRes.statusCode).toBe(200);
    const llmComp = CompactChatSessionResponseSchema.parse(llmCompactRes.json());
    expect(llmComp.compacted).toBe(true);
    expect(llmComp.method).toBe("llm");
    expect(llmComp.tokensUsed).toBe(95);
    expect(llmComp.summary).toContain("parser.mjs L12");
  });

  it("preserves Grill Me 2-turn mastery gate even after compaction trims history", async () => {
    const llm = new RecordingLlmClient((_req, idx) => ({
      content: JSON.stringify({
        mastered: idx >= 1,
        feedback: idx === 0 ? "Why handle split TCP chunks?" : "Mastered!",
      }),
      toolCalls: [],
      usage: { promptTokens: 150, completionTokens: 25, totalTokens: 175 },
    }));
    const { app, dbPath } = await createTestServer({
      llmClient: llm,
      contextBudget: {
        maxHistoryMessages: 1,
        compactKeepRecent: 1,
        autoCompact: true,
      },
    });

    // Mark capstone as passed so Grill Me is unlocked
    const seedDb = createDatabase(dbPath);
    try {
      seedDb.db
        .insert(unitProgress)
        .values({
          moduleId: "sample-http",
          unitId: "capstone-framing-safe-server",
          unitType: "capstone",
          status: "passed",
          score: 100,
          commitSha: "abcdef1",
          updatedAt: Date.now(),
        })
        .run();
    } finally {
      seedDb.sqlite.close();
    }

    const turn1 = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message: "Turn 1 explanation of framing.",
      },
    });
    const t1 = ChatMessageResponseSchema.parse(turn1.json());
    expect(t1.passedGate).toBe(false);

    const turn2 = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: t1.sessionId,
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message: "Turn 2 explanation of Content-Length bytes.",
      },
    });
    const t2 = ChatMessageResponseSchema.parse(turn2.json());
    expect(t2.compacted).toBe(true);
    expect(t2.passedGate).toBe(true);
    expect(t2.unitStatus).toBe("mastered");
  });

  it("caps oversized Layer 2 workspace tool outputs before sending them back to the LLM", async () => {
    const hugeToolOutput = "x".repeat(5_000);
    const llm = new RecordingLlmClient((_req, idx) => {
      if (idx === 0) {
        return {
          content: "",
          toolCalls: [
            {
              id: "call-1",
              name: "read_lines",
              argumentsJson: JSON.stringify({
                path: "server.mjs",
                startLine: 1,
                endLine: 40,
              }),
            },
          ],
        };
      }
      return { content: "Done inspecting.", toolCalls: [] };
    });

    const { app, wsBaseUrl, sockets } = await createTestServer({
      llmClient: llm,
      contextBudget: { maxToolOutputChars: 300 },
      listen: true,
    });

    const ws = new WebSocket(`${wsBaseUrl}/ws`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    sockets.push(ws);

    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => {
        ws.send(
          JSON.stringify({
            type: "HELLO",
            token: TEST_TOKEN,
            workspacePath: "/tmp/lab",
            activeModule: "sample-http",
          } satisfies WsMessage),
        );
        resolve();
      });
      ws.once("error", reject);
    });

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString()) as WsMessage;
      if (msg.type === "REQUEST_SNAPSHOT") {
        ws.send(
          JSON.stringify({
            type: "SNAPSHOT_RESPONSE",
            requestId: msg.requestId,
            payload: {
              file: "server.mjs",
              languageId: "javascript",
              cursorLine: 10,
              selectedRange: null,
              codeSlice: { startLine: 1, endLine: 10, content: "const a = 1;" },
              diagnostics: [],
              lastTerminalLog: "",
            },
          } satisfies WsMessage),
        );
      } else if (msg.type === "TOOL_CALL") {
        ws.send(
          JSON.stringify({
            type: "TOOL_RESULT",
            requestId: msg.requestId,
            ok: true,
            data: hugeToolOutput,
          } satisfies WsMessage),
        );
      }
    });

    // Wait briefly for HELLO registration
    await new Promise((r) => setTimeout(r, 80));

    const res = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Inspect server.mjs",
      },
    });
    expect(res.statusCode).toBe(200);
    expect(llm.requests).toHaveLength(2);
    const toolMessage = llm.requests[1]!.messages.find(
      (m) => m.role === "tool",
    );
    expect(toolMessage).toBeDefined();
    expect(toolMessage!.content.length).toBeLessThanOrEqual(300);
    expect(toolMessage!.content).toContain("truncated for token budget");
  });
});
