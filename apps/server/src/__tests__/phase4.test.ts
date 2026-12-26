import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import {
  ChatMessageResponseSchema,
  ChatSessionDetailResponseSchema,
  GitHubGradeWebhookResponseSchema,
  MlLabReportResponseSchema,
  type SnapshotPayload,
  type WsMessage,
} from "@learnforge/shared";
import {
  buildHintLadderDirective,
  buildTutorSystemPrompt,
  parseFeynmanEvaluation,
  parseGrillMeEvaluation,
  resolveEffectiveHintLevel,
} from "../ai/prompts.js";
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
import {
  computeGitHubWebhookSignature,
  verifyGitHubWebhookSignature,
} from "../services/grading.js";

const TEST_TOKEN = "phase4-bearer-secret";
const TEST_WEBHOOK_SECRET = "phase4-hmac-webhook-secret";
const sharedCurriculumLoader = new CurriculumLoader(
  resolveDefaultCurriculumDir(),
  { runGitPull: false },
);

const bearerHeaders = {
  authorization: `Bearer ${TEST_TOKEN}`,
};

class ScriptedLlmClient implements LlmClient {
  public readonly requests: LlmCompletionRequest[] = [];
  private readonly handlers: Array<
    (req: LlmCompletionRequest) => LlmCompletionResponse
  >;

  constructor(
    handlers: Array<(req: LlmCompletionRequest) => LlmCompletionResponse>,
  ) {
    this.handlers = [...handlers];
  }

  public isConfigured(): boolean {
    return true;
  }

  public async complete(
    request: LlmCompletionRequest,
  ): Promise<LlmCompletionResponse> {
    this.requests.push(request);
    const handler = this.handlers.shift();
    if (!handler) {
      return { content: "Default mock LLM reply", toolCalls: [] };
    }
    return handler(request);
  }
}

class MockGitHubDiffFetcher implements GitHubDiffFetcher {
  public readonly requestedShas: string[] = [];
  private readonly result: GitHubDiffResult;

  constructor(result: GitHubDiffResult) {
    this.result = result;
  }

  public async fetchCommitDiff(commitSha: string): Promise<GitHubDiffResult> {
    this.requestedShas.push(commitSha);
    return this.result;
  }
}

const cleanups: Array<{
  app: FastifyInstance;
  tmpDir: string;
  sockets: WebSocket[];
}> = [];

async function createPhase4Server(options?: {
  llmClient?: LlmClient;
  githubWebhookSecret?: string;
  githubDiffFetcher?: GitHubDiffFetcher;
  listen?: boolean;
}): Promise<{
  app: FastifyInstance;
  baseUrl: string;
  wsBaseUrl: string;
  sockets: WebSocket[];
}> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-p4-"));
  const dbPath = path.join(tmpDir, "learnforge.db");
  const sockets: WebSocket[] = [];

  const app = await buildApp({
    authToken: TEST_TOKEN,
    dbPath,
    curriculumLoader: sharedCurriculumLoader,
    runGitPullOnSync: false,
    wsRequestTimeoutMs: 1_500,
    githubWebhookSecret:
      options && "githubWebhookSecret" in options
        ? options.githubWebhookSecret
        : TEST_WEBHOOK_SECRET,
    ...(options?.llmClient ? { llmClient: options.llmClient } : {}),
    ...(options?.githubDiffFetcher
      ? { githubDiffFetcher: options.githubDiffFetcher }
      : {}),
  });

  cleanups.push({ app, tmpDir, sockets });

  let baseUrl = "";
  let wsBaseUrl = "";
  if (options?.listen) {
    await app.listen({ port: 0, host: "127.0.0.1" });
    const addr = app.server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("Expected TCP server address");
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  }

  return { app, baseUrl, wsBaseUrl, sockets };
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

describe("Phase 4: HMAC-SHA256 Webhook Verification & Grading", () => {
  it("verifies valid signatures and rejects missing, malformed, or tampered signatures", () => {
    const rawBody = Buffer.from(
      JSON.stringify({
        module_id: "sample-http",
        unit_id: "lab-0-raw-http-parser",
        status: "passed",
        commit_sha: "abc1234",
      }),
      "utf8",
    );
    const validSig = computeGitHubWebhookSignature(rawBody, TEST_WEBHOOK_SECRET);

    expect(
      verifyGitHubWebhookSignature(rawBody, validSig, TEST_WEBHOOK_SECRET),
    ).toBe(true);
    expect(
      verifyGitHubWebhookSignature(rawBody, undefined, TEST_WEBHOOK_SECRET),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(rawBody, "sha1=deadbeef", TEST_WEBHOOK_SECRET),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(
        rawBody,
        `sha256=${"0".repeat(64)}`,
        TEST_WEBHOOK_SECRET,
      ),
    ).toBe(false);
    expect(
      verifyGitHubWebhookSignature(
        Buffer.from(`${rawBody.toString("utf8")} `, "utf8"),
        validSig,
        TEST_WEBHOOK_SECRET,
      ),
    ).toBe(false);
    expect(verifyGitHubWebhookSignature(rawBody, validSig, "")).toBe(false);
  });

  it("enforces HTTP 401 on invalid/missing HMAC and updates lab & capstone progress on valid signed webhooks", async () => {
    const { app } = await createPhase4Server();

    const labPayload = JSON.stringify({
      module_id: "sample-http",
      unit_id: "lab-0-raw-http-parser",
      status: "passed",
      commit_sha: "a1b2c3d",
      log_tail: "ALL TESTS PASSED",
    });

    // Missing signature -> 401
    const missingSigRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: { "content-type": "application/json" },
      payload: labPayload,
    });
    expect(missingSigRes.statusCode).toBe(401);

    // Invalid signature -> 401
    const invalidSigRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": `sha256=${"f".repeat(64)}`,
      },
      payload: labPayload,
    });
    expect(invalidSigRes.statusCode).toBe(401);

    // Valid signature for lab pass -> 200 & unit_progress updated + learning_events inserted
    const validSig = computeGitHubWebhookSignature(
      labPayload,
      TEST_WEBHOOK_SECRET,
    );
    const passRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": validSig,
      },
      payload: labPayload,
    });
    expect(passRes.statusCode).toBe(200);
    const parsedLabRes = GitHubGradeWebhookResponseSchema.parse(passRes.json());
    expect(parsedLabRes).toMatchObject({
      ok: true,
      moduleId: "sample-http",
      unitId: "lab-0-raw-http-parser",
      unitType: "lab",
      passed: true,
      status: "passed",
      commitSha: "a1b2c3d",
      grillMeUnlocked: false,
    });

    // Subsequent failed push must NOT downgrade an already passed lab
    const failedLabPayload = JSON.stringify({
      module_id: "sample-http",
      unit_id: "lab-0-raw-http-parser",
      status: "failed",
      commit_sha: "b2c3d4e",
      log_tail: "FAIL: assertion failed",
    });
    const failedRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": computeGitHubWebhookSignature(
          failedLabPayload,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: failedLabPayload,
    });
    expect(failedRes.statusCode).toBe(200);
    expect(GitHubGradeWebhookResponseSchema.parse(failedRes.json()).status).toBe(
      "passed",
    );

    // Capstone pass unlocks Grill Me (status remains "passed", not "mastered")
    const capstonePayload = JSON.stringify({
      module_id: "sample-http",
      unit_id: "capstone-framing-safe-server",
      status: "passed",
      commit_sha: "deadbeef1234",
      log_tail: "CAPSTONE PASS",
    });
    const capstoneRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": computeGitHubWebhookSignature(
          capstonePayload,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: capstonePayload,
    });
    expect(capstoneRes.statusCode).toBe(200);
    const parsedCapstone = GitHubGradeWebhookResponseSchema.parse(
      capstoneRes.json(),
    );
    expect(parsedCapstone).toMatchObject({
      unitType: "capstone",
      passed: true,
      status: "passed",
      grillMeUnlocked: true,
    });

    // Timeline should include exactly 1 lab_passed event (and no capstone_mastered yet)
    const timelineRes = await app.inject({
      method: "GET",
      url: "/api/progress/timeline?moduleId=sample-http",
      headers: bearerHeaders,
    });
    expect(timelineRes.statusCode).toBe(200);
    const events = (timelineRes.json() as { events: Array<{ eventType: string }> })
      .events;
    expect(events.filter((e) => e.eventType === "lab_passed")).toHaveLength(1);
    expect(
      events.filter((e) => e.eventType === "capstone_mastered"),
    ).toHaveLength(0);
  });

  it("rejects webhooks with HTTP 401 when GITHUB_WEBHOOK_SECRET is not configured", async () => {
    const { app } = await createPhase4Server({ githubWebhookSecret: "" });
    const body = JSON.stringify({
      module_id: "sample-http",
      unit_id: "lab-0-raw-http-parser",
      status: "passed",
      commit_sha: "abc1234",
    });
    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": computeGitHubWebhookSignature(body, "any"),
      },
      payload: body,
    });
    expect(res.statusCode).toBe(401);
  });
});

describe("Phase 4: POST /api/labs/ml-report", () => {
  it("enforces sanity gates and per-unit ml_thresholds (both min and max inflation caps)", async () => {
    const { app } = await createPhase4Server();

    // Unauthenticated -> 401
    const unauth = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      payload: {},
    });
    expect(unauth.statusCode).toBe(401);

    // Sanity gate failure (scaler leaked + target leakage) & inflated F1 > max 0.96
    const leakyRes = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      headers: bearerHeaders,
      payload: {
        module_id: "ml-gradient-descent-eval",
        unit_id: "lab-2-messy-imbalance-leakage-trap",
        metrics: {
          val_f1: 0.99,
          precision: 0.98,
          recall: 0.99,
          baseline_beat: 0.6,
        },
        split_meta: {
          train_rows: 1000,
          val_rows: 250,
          scaler_fit_on_train_only: false,
          no_target_leakage: false,
        },
      },
    });
    expect(leakyRes.statusCode).toBe(200);
    const parsedLeaky = MlLabReportResponseSchema.parse(leakyRes.json());
    expect(parsedLeaky.passed).toBe(false);
    expect(parsedLeaky.status).toBe("in_progress");
    expect(parsedLeaky.failures.length).toBeGreaterThanOrEqual(3);
    expect(parsedLeaky.failures.some((f) => f.includes("scaler_fit_on_train_only"))).toBe(true);
    expect(parsedLeaky.failures.some((f) => f.includes("no_target_leakage"))).toBe(true);
    expect(parsedLeaky.failures.some((f) => f.includes("exceeds maximum threshold"))).toBe(true);

    // Valid leak-free ML report passing all thresholds
    const cleanRes = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      headers: bearerHeaders,
      payload: {
        module_id: "ml-gradient-descent-eval",
        unit_id: "lab-2-messy-imbalance-leakage-trap",
        metrics: {
          val_f1: 0.81,
          precision: 0.79,
          recall: 0.83,
          baseline_beat: 0.45,
        },
        split_meta: {
          train_rows: 1000,
          val_rows: 250,
          scaler_fit_on_train_only: true,
          no_target_leakage: true,
        },
      },
    });
    expect(cleanRes.statusCode).toBe(200);
    const parsedClean = MlLabReportResponseSchema.parse(cleanRes.json());
    expect(parsedClean.passed).toBe(true);
    expect(parsedClean.status).toBe("passed");
    expect(parsedClean.failures).toEqual([]);

    // Non-ML unit rejected with 400
    const nonMlRes = await app.inject({
      method: "POST",
      url: "/api/labs/ml-report",
      headers: bearerHeaders,
      payload: {
        module_id: "sample-http",
        unit_id: "lab-0-raw-http-parser",
        metrics: { val_f1: 0.9 },
        split_meta: {
          train_rows: 100,
          val_rows: 20,
          scaler_fit_on_train_only: true,
          no_target_leakage: true,
        },
      },
    });
    expect(nonMlRes.statusCode).toBe(400);
  });
});

describe("Phase 4: Hint Ladder Prompt Builder & Parsers", () => {
  it("blocks unconfirmed L4 disclosure and generates distinct L1-L4 directives", () => {
    expect(
      resolveEffectiveHintLevel({
        requestedHintLevel: 4,
        confirmFullSolution: false,
      }),
    ).toEqual({ effectiveHintLevel: 3, blockedL4: true });

    expect(
      resolveEffectiveHintLevel({
        requestedHintLevel: 4,
        confirmFullSolution: true,
      }),
    ).toEqual({ effectiveHintLevel: 4, blockedL4: false });

    const d1 = buildHintLadderDirective(1, "en");
    const d2 = buildHintLadderDirective(2, "en");
    const d3 = buildHintLadderDirective(3, "id");
    const d4 = buildHintLadderDirective(4, "en");

    expect(d1).toContain("LEVEL 1");
    expect(d1).toContain("Do NOT provide code snippets");
    expect(d2).toContain("LEVEL 2");
    expect(d2).toContain("exact file, line number");
    expect(d3).toContain("LEVEL 3");
    expect(d3).toContain("Bahasa Indonesia");
    expect(d4).toContain("LEVEL 4");
    expect(d4).toContain("explicitly confirmed full solution");

    const prompt = buildTutorSystemPrompt({
      moduleConfig: {
        id: "sample-http",
        title: "HTTP Framing",
        domain: "web",
        difficulty: "beginner",
        estimated_hours: 3,
        prerequisites: [],
        pass_thresholds: { pretest_skip_score: 80, posttest_pass_score: 80 },
        units: [
          {
            id: "lab-0-raw-http-parser",
            type: "lab",
            level: "under_the_hood",
            lab_runtime: "web",
            title: "Lab 0",
          },
        ],
      },
      unitId: "lab-0-raw-http-parser",
      hintLevel: 2,
      snapshot: {
        file: "src/parser.mjs",
        languageId: "javascript",
        cursorLine: 3,
        selectedRange: null,
        codeSlice: {
          startLine: 1,
          endLine: 5,
          content: "3: const contentLength = body.length;",
        },
        diagnostics: [
          {
            line: 3,
            severity: "error",
            source: "eslint",
            message: "Expected byte length for UTF-8",
          },
        ],
        lastTerminalLog: "AssertionError: expected 15 to equal 12",
      },
      vsCodeConnected: true,
      locale: "en",
    });

    expect(prompt).toContain("src/parser.mjs");
    expect(prompt).toContain("ERROR L3 (eslint)");
    expect(prompt).toContain("read_lines");
  });

  it("parses raw JSON, fenced JSON, and plain text fallback for Feynman and Grill Me", () => {
    expect(
      parseFeynmanEvaluation('{"passed": true, "feedback": "Clear explanation."}'),
    ).toEqual({ passed: true, feedback: "Clear explanation." });

    expect(
      parseFeynmanEvaluation(
        '```json\n{"passed": false, "feedback": "Explain framing boundary."}\n```',
      ),
    ).toEqual({ passed: false, feedback: "Explain framing boundary." });

    expect(parseFeynmanEvaluation("Needs more detail on TCP streams.")).toEqual({
      passed: false,
      feedback: "Needs more detail on TCP streams.",
    });

    expect(
      parseGrillMeEvaluation(
        'Here is my review:\n{"mastered": true, "feedback": "Solid trade-off defense."}',
      ),
    ).toEqual({ mastered: true, feedback: "Solid trade-off defense." });
  });
});

describe("Phase 4: AI Orchestrator E2E (Tutor + WS Pull-on-Ask + Feynman + Grill Me)", () => {
  it("pulls live Layer 1 VS Code snapshot, executes Layer 2 tool call, points to exact error line without full-code paste, and auto-logs mistake", async () => {
    const liveSnapshot: SnapshotPayload = {
      file: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
      languageId: "javascript",
      cursorLine: 3,
      selectedRange: [2, 4],
      codeSlice: {
        startLine: 1,
        endLine: 5,
        content: [
          "1: export function formatResponse(body) {",
          "2:   const encoded = body;",
          "3:   const len = body.length;",
          "4:   return `HTTP/1.1 200 OK\\r\\nContent-Length: ${len}\\r\\n\\r\\n${encoded}`;",
          "5: }",
        ].join("\n"),
      },
      diagnostics: [
        {
          line: 3,
          severity: "error",
          source: "ts",
          message: "Multi-byte UTF-8 body truncated by UTF-16 string length",
        },
      ],
      lastTerminalLog: "FAIL: emoji payload truncated after 12 bytes",
    };

    const mockLlm = new ScriptedLlmClient([
      // Step 1: LLM requests Layer 2 read_lines + records mistake
      (req) => {
        const systemMsg = req.messages[0]?.content ?? "";
        expect(systemMsg).toContain("HINT LADDER LEVEL 2");
        expect(systemMsg).toContain("parser.mjs");
        expect(systemMsg).toContain("L3 (ts)");
        return {
          content: "",
          toolCalls: [
            {
              id: "call-1",
              name: "read_lines",
              argumentsJson: JSON.stringify({
                path: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
                startLine: 1,
                endLine: 10,
              }),
            },
            {
              id: "call-2",
              name: "record_mistake_log",
              argumentsJson: JSON.stringify({
                topicTag: "http-content-length-utf8",
                symptom: "Emoji JSON payload truncated over HTTP/1.1",
                rootCause: "Used string.length (UTF-16 code units) instead of UTF-8 byte count",
                takeaway: "Measure HTTP Content-Length using UTF-8 byte length",
              }),
            },
          ],
        };
      },
      // Step 2: LLM receives tool results and responds with line-targeted hint (no full code paste)
      (req) => {
        const toolResults = req.messages.filter((m) => m.role === "tool");
        expect(toolResults).toHaveLength(2);
        expect(toolResults[0]?.content).toContain("3:   const len = body.length;");
        return {
          content:
            "Look closely at line 3 in parser.mjs: `body.length` counts UTF-16 code units, while HTTP `Content-Length` requires raw UTF-8 bytes. Compare how many bytes an emoji occupies versus its `.length`.",
          toolCalls: [],
        };
      },
    ]);

    const { app, baseUrl, wsBaseUrl, sockets } = await createPhase4Server({
      llmClient: mockLlm,
      listen: true,
    });

    // Attach simulated VS Code Extension client on /ws
    const extWs = new WebSocket(`${wsBaseUrl}/ws`, {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    sockets.push(extWs);

    await new Promise<void>((resolve, reject) => {
      extWs.once("open", () => {
        extWs.send(
          JSON.stringify({
            type: "HELLO",
            token: TEST_TOKEN,
            workspacePath: "/workspace/learnforge-workspace",
            activeModule: "sample-http",
          }),
        );
        resolve();
      });
      extWs.once("error", reject);
    });

    extWs.on("message", (raw) => {
      const msg = JSON.parse(raw.toString("utf8")) as WsMessage;
      if (msg.type === "REQUEST_SNAPSHOT") {
        extWs.send(
          JSON.stringify({
            type: "SNAPSHOT_RESPONSE",
            requestId: msg.requestId,
            payload: liveSnapshot,
          }),
        );
      } else if (msg.type === "TOOL_CALL") {
        extWs.send(
          JSON.stringify({
            type: "TOOL_RESULT",
            requestId: msg.requestId,
            ok: true,
            data: liveSnapshot.codeSlice?.content ?? "",
          }),
        );
      }
    });

    // Give server a tick to process HELLO
    await new Promise((r) => setTimeout(r, 40));

    // Ask AI Tutor at L2 over HTTP
    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TEST_TOKEN}`,
      },
      body: JSON.stringify({
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Why does my emoji response fail framing?",
        requestedHintLevel: 2,
        locale: "en",
      }),
    });
    expect(chatRes.status).toBe(200);
    const body = ChatMessageResponseSchema.parse(await chatRes.json());
    expect(body.snapshotUsed).toBe(true);
    expect(body.hintLevel).toBe(2);
    expect(body.reply).toContain("line 3");
    expect(body.reply).not.toContain("Buffer.byteLength");
    expect(body.toolCallsUsed).toEqual(["read_lines"]);
    expect(body.mistakeLogged).toBe(true);

    // Verify mistake was automatically persisted to mistake_logs
    const mistakesRes = await app.inject({
      method: "GET",
      url: "/api/mistakes?moduleId=sample-http",
      headers: bearerHeaders,
    });
    expect(mistakesRes.statusCode).toBe(200);
    const mistakeItems = (
      mistakesRes.json() as { items: Array<{ topicTag: string }> }
    ).items;
    expect(mistakeItems.some((m) => m.topicTag === "http-content-length-utf8")).toBe(
      true,
    );

    // Verify L4 without explicit confirmFullSolution is blocked before hitting LLM
    const callsBeforeL4 = mockLlm.requests.length;
    const blockedL4Res = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: body.sessionId,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Just give me the full solution",
        requestedHintLevel: 4,
        confirmFullSolution: false,
        locale: "en",
      },
    });
    expect(blockedL4Res.statusCode).toBe(200);
    const blockedL4 = ChatMessageResponseSchema.parse(blockedL4Res.json());
    expect(blockedL4.hintLevel).toBe(3);
    expect(blockedL4.reply).toContain("confirmFullSolution");
    expect(mockLlm.requests.length).toBe(callsBeforeL4);

    // Verify persisted session history via GET /api/chat/sessions/:id
    const sessionRes = await app.inject({
      method: "GET",
      url: `/api/chat/sessions/${body.sessionId}`,
      headers: bearerHeaders,
    });
    expect(sessionRes.statusCode).toBe(200);
    const sessionDetail = ChatSessionDetailResponseSchema.parse(
      sessionRes.json(),
    );
    expect(sessionDetail.messages).toHaveLength(4);
  });

  it("evaluates Feynman Gate and unlocks Capstone Grill Me with GitHub diff + 2-question mastery rule", async () => {
    const mockLlm = new ScriptedLlmClient([
      // Feynman attempt 1: fail
      () => ({
        content: JSON.stringify({
          passed: false,
          feedback: "Explain how Content-Length separates back-to-back requests.",
        }),
        toolCalls: [],
      }),
      // Feynman attempt 2: pass
      () => ({
        content: JSON.stringify({
          passed: true,
          feedback:
            "Accurate causal explanation of TCP byte streams and HTTP framing delimiters.",
        }),
        toolCalls: [],
      }),
      // Grill Me turn 1: even if LLM prematurely outputs mastered=true, server must enforce >= 2 turns
      (req) => {
        expect(req.messages[0]?.content).toContain("diff --git a/server.mjs");
        return {
          content: JSON.stringify({
            mastered: true,
            feedback:
              "Good start. Question 2: what happens if a slow client sends 1 byte per second?",
          }),
          toolCalls: [],
        };
      },
      // Grill Me turn 2: now user has answered 2 questions -> mastery unlocked
      () => ({
        content: JSON.stringify({
          mastered: true,
          feedback:
            "Strong timeout and backpressure reasoning. Capstone mastered!",
        }),
        toolCalls: [],
      }),
    ]);

    const mockDiff = new MockGitHubDiffFetcher({
      ok: true,
      diff: "diff --git a/server.mjs b/server.mjs\n+const headerEnd = buf.indexOf('\\r\\n\\r\\n');",
      truncated: false,
    });

    const { app } = await createPhase4Server({
      llmClient: mockLlm,
      githubDiffFetcher: mockDiff,
    });

    // 1. Feynman fail -> status in_progress
    const feynmanFail = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "lesson-1-http-framing",
        mode: "feynman",
        message: "HTTP just sends packets over TCP.",
        locale: "en",
      },
    });
    expect(feynmanFail.statusCode).toBe(200);
    const parsedFail = ChatMessageResponseSchema.parse(feynmanFail.json());
    expect(parsedFail.passedGate).toBe(false);
    expect(parsedFail.unitStatus).toBe("in_progress");

    // 2. Feynman pass -> status passed
    const feynmanPass = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: parsedFail.sessionId,
        moduleId: "sample-http",
        unitId: "lesson-1-http-framing",
        mode: "feynman",
        message:
          "TCP is an unstructured byte stream so one data event can contain half a request or two requests. HTTP uses CRLFCRLF to end headers and Content-Length bytes to delimit the body.",
        locale: "en",
      },
    });
    expect(feynmanPass.statusCode).toBe(200);
    const parsedPass = ChatMessageResponseSchema.parse(feynmanPass.json());
    expect(parsedPass.passedGate).toBe(true);
    expect(parsedPass.unitStatus).toBe("passed");

    // 3. Grill Me BEFORE capstone passes webhook -> locked!
    const lockedGrill = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message: "Ready for review!",
        locale: "en",
      },
    });
    expect(lockedGrill.statusCode).toBe(200);
    const parsedLocked = ChatMessageResponseSchema.parse(lockedGrill.json());
    expect(parsedLocked.passedGate).toBe(false);
    expect(parsedLocked.diffUsed).toBe(false);
    expect(mockDiff.requestedShas).toHaveLength(0);

    // 4. Pass capstone via signed GitHub webhook
    const capPayload = JSON.stringify({
      module_id: "sample-http",
      unit_id: "capstone-framing-safe-server",
      status: "passed",
      commit_sha: "cafebabe123",
      log_tail: "CAPSTONE OK",
    });
    const hookRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": computeGitHubWebhookSignature(
          capPayload,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: capPayload,
    });
    expect(hookRes.statusCode).toBe(200);

    // 5. Grill Me Turn 1 -> fetches diff, enforces 2-turn mastery rule
    const grill1 = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message:
          "I buffered chunks per connection and sliced strictly by Content-Length bytes.",
        locale: "en",
      },
    });
    expect(grill1.statusCode).toBe(200);
    const parsedGrill1 = ChatMessageResponseSchema.parse(grill1.json());
    expect(parsedGrill1.diffUsed).toBe(true);
    expect(parsedGrill1.passedGate).toBe(false);
    expect(parsedGrill1.unitStatus).toBe("passed");
    expect(mockDiff.requestedShas).toContain("cafebabe123");

    // 6. Grill Me Turn 2 -> mastery achieved
    const grill2 = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: parsedGrill1.sessionId,
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message:
          "I enforce a header read timeout and cap max buffered bytes to reject slowloris sockets with 408/413.",
        locale: "en",
      },
    });
    expect(grill2.statusCode).toBe(200);
    const parsedGrill2 = ChatMessageResponseSchema.parse(grill2.json());
    expect(parsedGrill2.passedGate).toBe(true);
    expect(parsedGrill2.unitStatus).toBe("mastered");

    // Verify capstone_mastered event recorded
    const timelineRes = await app.inject({
      method: "GET",
      url: "/api/progress/timeline?moduleId=sample-http",
      headers: bearerHeaders,
    });
    const events = (timelineRes.json() as { events: Array<{ eventType: string }> })
      .events;
    expect(events.some((e) => e.eventType === "feynman_passed")).toBe(true);
    expect(events.some((e) => e.eventType === "capstone_mastered")).toBe(true);
  });

  it("falls back cleanly when VS Code is offline and auto-logs recurring LSP diagnostics across turns", async () => {
    const mockLlm = new ScriptedLlmClient([
      () => ({ content: "Check your socket chunk buffering.", toolCalls: [] }),
      () => ({ content: "Look at line 4 diagnostic again.", toolCalls: [] }),
      () => ({ content: "Verify header terminator before slicing.", toolCalls: [] }),
    ]);

    const { app } = await createPhase4Server({ llmClient: mockLlm });

    // Offline VS Code -> graceful fallback (snapshotUsed: false)
    const offlineRes = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Why does my TCP parser hang?",
        requestedHintLevel: 1,
        locale: "en",
      },
    });
    expect(offlineRes.statusCode).toBe(200);
    const parsedOffline = ChatMessageResponseSchema.parse(offlineRes.json());
    expect(parsedOffline.snapshotUsed).toBe(false);
    expect(parsedOffline.mistakeLogged).toBe(false);

    // Two turns with the same recurring LSP error snapshot -> auto-logged into mistake_logs
    const recurringSnapshot: SnapshotPayload = {
      file: "src/parser.mjs",
      languageId: "javascript",
      cursorLine: 4,
      selectedRange: null,
      codeSlice: { startLine: 1, endLine: 6, content: "4: headers[name] = val;" },
      diagnostics: [
        {
          line: 4,
          severity: "error",
          source: "ts",
          message: "Cannot read properties of undefined (reading 'trim')",
        },
      ],
      lastTerminalLog: "TypeError: Cannot read properties of undefined",
    };

    const turn1 = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: parsedOffline.sessionId,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Still failing on line 4",
        requestedHintLevel: 2,
        snapshot: recurringSnapshot,
        locale: "en",
      },
    });
    expect(turn1.statusCode).toBe(200);
    expect(ChatMessageResponseSchema.parse(turn1.json()).mistakeLogged).toBe(false);

    const turn2 = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        sessionId: parsedOffline.sessionId,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Same error happened again",
        requestedHintLevel: 2,
        snapshot: recurringSnapshot,
        locale: "en",
      },
    });
    expect(turn2.statusCode).toBe(200);
    expect(ChatMessageResponseSchema.parse(turn2.json()).mistakeLogged).toBe(true);
  });

  it("returns HTTP 503 when LLM is not configured", async () => {
    const { app } = await createPhase4Server();
    const res = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Help me debug",
        locale: "en",
      },
    });
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toContain("sk-");
  });
});
