import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket, { type RawData } from "ws";
import {
  ChatMessageResponseSchema,
  MistakeLogListResponseSchema,
  ModuleDetailResponseSchema,
  TimelineResponseSchema,
  WsMessageSchema,
  type SnapshotPayload,
} from "@learnforge/shared";
import {
  LlmNotConfiguredError,
  LlmUpstreamError,
  OpenAiCompatibleLlmClient,
  type LlmClient,
  type LlmCompletionInput,
  type LlmCompletionOutput,
} from "../ai/llmClient.js";
import {
  buildTutorSystemPrompt,
  formatLayer1SnapshotContext,
  parseEvaluationTag,
  parseTutorReplyAndMistake,
  resolveEffectiveHintLevel,
} from "../ai/prompts.js";
import { buildApp } from "../app.js";
import { resolveDefaultCurriculumDir } from "../curriculum/loader.js";
import { signGitHubWebhookPayload } from "../services/githubWebhook.js";

const TEST_AUTH_TOKEN = "phase4-ai-auth-token";
const TEST_WEBHOOK_SECRET = "phase4-ai-webhook-secret";

const cleanups: Array<{
  app?: FastifyInstance;
  httpServer?: http.Server;
  sockets?: WebSocket[];
  tmpDir?: string;
}> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const item = cleanups.pop();
    if (!item) continue;
    if (item.sockets) {
      for (const sock of item.sockets) {
        if (sock.readyState <= WebSocket.OPEN) {
          sock.terminate();
        }
      }
    }
    if (item.app) {
      await item.app.close();
    }
    if (item.httpServer) {
      await new Promise<void>((resolve) => item.httpServer!.close(() => resolve()));
    }
    if (item.tmpDir && fs.existsSync(item.tmpDir)) {
      fs.rmSync(item.tmpDir, { recursive: true, force: true });
    }
  }
});

function rawToString(raw: RawData): string {
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

const sampleErrorSnapshot: SnapshotPayload = {
  file: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
  languageId: "javascript",
  cursorLine: 11,
  selectedRange: null,
  codeSlice: {
    startLine: 7,
    endLine: 15,
    content: [
      "7: export function parseHttpRequest(rawRequest) {",
      "8:   const sep = rawRequest.indexOf('\\r\\n\\r\\n');",
      "9:   if (sep === -1) throw new Error('Missing header terminator');",
      "10:   const headerBlock = rawRequest.slice(0, sep);",
      "11:   return rawRequst.split('\\r\\n');",
      "12: }",
    ].join("\n"),
  },
  diagnostics: [
    {
      line: 11,
      severity: "error",
      source: "ts",
      message: "Cannot find name 'rawRequst'. Did you mean 'rawRequest'?",
    },
  ],
  lastTerminalLog: "ReferenceError: rawRequst is not defined at parser.mjs:11",
};

describe("Hint Ladder Prompt Builder & Parsers (Unit)", () => {
  it("enforces Hint Ladder level resolution, L4 confirmation guardrail, and follow-up escalation cap", () => {
    // Initial turn defaults to Level 1
    expect(
      resolveEffectiveHintLevel({ isFollowUpTurn: false }),
    ).toEqual({ hintLevel: 1, downgradedFromL4: false });

    // Follow-up turns auto-escalate 1 -> 2 -> 3, but NEVER auto-escalate to 4
    expect(
      resolveEffectiveHintLevel({ isFollowUpTurn: true, sessionHintLevel: 1 }),
    ).toEqual({ hintLevel: 2, downgradedFromL4: false });
    expect(
      resolveEffectiveHintLevel({ isFollowUpTurn: true, sessionHintLevel: 2 }),
    ).toEqual({ hintLevel: 3, downgradedFromL4: false });
    expect(
      resolveEffectiveHintLevel({ isFollowUpTurn: true, sessionHintLevel: 3 }),
    ).toEqual({ hintLevel: 3, downgradedFromL4: false });

    // Explicit Level 4 WITHOUT confirmFullSolution MUST clamp to Level 3
    expect(
      resolveEffectiveHintLevel({
        requestedHintLevel: 4,
        confirmFullSolution: false,
        isFollowUpTurn: true,
      }),
    ).toEqual({ hintLevel: 3, downgradedFromL4: true });
    expect(
      resolveEffectiveHintLevel({
        requestedHintLevel: 4,
        isFollowUpTurn: true,
      }),
    ).toEqual({ hintLevel: 3, downgradedFromL4: true });

    // Explicit Level 4 WITH confirmFullSolution=true is allowed
    expect(
      resolveEffectiveHintLevel({
        requestedHintLevel: 4,
        confirmFullSolution: true,
        isFollowUpTurn: true,
      }),
    ).toEqual({ hintLevel: 4, downgradedFromL4: false });
  });

  it("builds strict Level 1–4 Hint Ladder system prompts with Layer 1 snapshot context", () => {
    const baseInput = {
      moduleId: "sample-http",
      moduleTitle: "HTTP Request/Response & Socket Framing",
      domain: "web" as const,
      unitId: "lab-0-raw-http-parser",
      unitTitle: "Lab 0: Raw HTTP/1.1 Request Parser",
      snapshot: sampleErrorSnapshot,
      vsCodeConnected: true,
      isRecurringErrorSignal: false,
      existingMistakeTags: ["content-length"],
    };

    const l1Prompt = buildTutorSystemPrompt({
      ...baseInput,
      hintLevel: 1,
      downgradedFromL4: false,
    });
    expect(l1Prompt).toContain("Level 1 (Concept Direction Only)");
    expect(l1Prompt).toContain("Do NOT reveal exact line numbers");
    expect(l1Prompt).toContain("rawRequst");
    expect(l1Prompt).toContain("Layer 2 Workspace Tools");

    const l2Prompt = buildTutorSystemPrompt({
      ...baseInput,
      hintLevel: 2,
      downgradedFromL4: false,
    });
    expect(l2Prompt).toContain("Level 2 (Point to Exact Line / Logic Conflict)");
    expect(l2Prompt).toContain("Pinpoint the exact line number(s)");
    expect(l2Prompt).toContain("Do NOT write replacement code");

    const l3DowngradedPrompt = buildTutorSystemPrompt({
      ...baseInput,
      hintLevel: 3,
      downgradedFromL4: true,
      isRecurringErrorSignal: true,
    });
    expect(l3DowngradedPrompt).toContain("Level 3 (Similar Pattern / Pseudocode Skeleton)");
    expect(l3DowngradedPrompt).toContain("GUARDRAIL NOTICE");
    expect(l3DowngradedPrompt).toContain("RECURRING MISTAKE EXTRACTION (ACTIVE)");

    const l4Prompt = buildTutorSystemPrompt({
      ...baseInput,
      hintLevel: 4,
      downgradedFromL4: false,
    });
    expect(l4Prompt).toContain("Level 4 (Confirmed Full Solution Disclosure)");

    expect(formatLayer1SnapshotContext(null)).toContain("UNAVAILABLE");
  });

  it("cleanly parses and strips <mistake_log> and <evaluation> structured tags", () => {
    const tutorRaw = [
      "Check line 11 — `rawRequst` does not match parameter `rawRequest`.",
      '<mistake_log>```json\n{"topicTag":"identifier-typo","symptom":"ReferenceError on line 11","rootCause":"Misspelled parameter rawRequest","takeaway":"Watch LSP undeclared identifier warnings before running tests."}\n```</mistake_log>',
    ].join("\n\n");

    const parsedTutor = parseTutorReplyAndMistake(tutorRaw);
    expect(parsedTutor.cleanReply).not.toContain("<mistake_log>");
    expect(parsedTutor.cleanReply).toContain("line 11");
    expect(parsedTutor.extractedMistake?.topicTag).toBe("identifier-typo");

    // Malformed JSON inside tag is stripped cleanly without throwing
    const badTag = parseTutorReplyAndMistake(
      "Look at line 11.<mistake_log>{broken json</mistake_log>",
    );
    expect(badTag.cleanReply).toBe("Look at line 11.");
    expect(badTag.extractedMistake).toBeNull();

    const evalPass = parseEvaluationTag(
      'Great causal explanation!\n<evaluation>{"passed":true}</evaluation>',
    );
    expect(evalPass).toEqual({
      cleanReply: "Great causal explanation!",
      passed: true,
    });
    expect(parseEvaluationTag("No tag present")).toEqual({
      cleanReply: "No tag present",
      passed: false,
    });
  });
});

describe("OpenAiCompatibleLlmClient (Wire Protocol & Secret Hygiene)", () => {
  it("talks to LLM_BASE_URL with Authorization Bearer LLM_API_KEY and LLM_MODEL, parses tool_calls, and redacts key on error", async () => {
    const capturedRequests: Array<{
      url: string | undefined;
      authHeader: string | undefined;
      body: Record<string, unknown>;
    }> = [];
    let failNext = false;

    const mockSecretKey = "sk-test-super-secret-llm-key-9999";

    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => chunks.push(chunk));
      req.on("end", () => {
        const bodyText = Buffer.concat(chunks).toString("utf8");
        capturedRequests.push({
          url: req.url,
          authHeader: req.headers.authorization,
          body: JSON.parse(bodyText) as Record<string, unknown>,
        });

        if (failNext) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              error: {
                message: `Invalid API key provided: ${mockSecretKey}`,
              },
            }),
          );
          return;
        }

        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            id: "chatcmpl-test",
            object: "chat.completion",
            created: Math.floor(Date.now() / 1000),
            model: "local-test-model",
            choices: [
              {
                index: 0,
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: {
                        name: "read_lines",
                        arguments: '{"path":"parser.mjs","startLine":1,"endLine":20}',
                      },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          }),
        );
      });
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    );
    cleanups.push({ httpServer: server });

    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;

    // Unconfigured client throws LlmNotConfiguredError (503)
    const unconfigured = new OpenAiCompatibleLlmClient({
      apiKey: "",
      model: "",
    });
    expect(unconfigured.isConfigured()).toBe(false);
    await expect(
      unconfigured.complete({ messages: [{ role: "user", content: "hi" }] }),
    ).rejects.toBeInstanceOf(LlmNotConfiguredError);

    // Configured client hits custom LLM_BASE_URL
    const client = new OpenAiCompatibleLlmClient({
      baseUrl: `http://127.0.0.1:${port}/v1`,
      apiKey: mockSecretKey,
      model: "local-test-model",
    });
    expect(client.isConfigured()).toBe(true);

    const out = await client.complete({
      messages: [{ role: "user", content: "Inspect parser.mjs" }],
      tools: [
        {
          name: "read_lines",
          description: "Read lines",
          parameters: { type: "object", properties: { path: { type: "string" } } },
        },
      ],
    });

    expect(out.toolCalls).toHaveLength(1);
    expect(out.toolCalls[0]).toEqual({
      id: "call_1",
      name: "read_lines",
      argumentsJson: '{"path":"parser.mjs","startLine":1,"endLine":20}',
    });
    expect(capturedRequests[0]?.url).toBe("/v1/chat/completions");
    expect(capturedRequests[0]?.authHeader).toBe(`Bearer ${mockSecretKey}`);
    expect(capturedRequests[0]?.body.model).toBe("local-test-model");

    // Upstream error MUST redact LLM_API_KEY
    failNext = true;
    await expect(
      client.complete({ messages: [{ role: "user", content: "fail" }] }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(LlmUpstreamError);
      const msg = (err as Error).message;
      expect(msg).not.toContain(mockSecretKey);
      expect(msg).toContain("[REDACTED]");
      return true;
    });
  });
});

describe("AI Tutor Orchestrator — Tutor, Feynman & Grill Me Modes (End-to-End)", () => {
  it("runs tutor mode with live WS Pull-on-Ask, Layer 2 tool calling, Hint Ladder L2 without full code, and auto mistake_logs deduplication", async () => {
    const recordedPrompts: LlmCompletionInput[] = [];
    let callIndex = 0;

    const mockLlm: LlmClient = {
      isConfigured: () => true,
      async complete(input: LlmCompletionInput): Promise<LlmCompletionOutput> {
        recordedPrompts.push(input);
        callIndex += 1;

        // Call 1 (Turn 1): LLM requests Layer 2 read_lines tool
        if (callIndex === 1) {
          return {
            content: "",
            toolCalls: [
              {
                id: "tc-1",
                name: "read_lines",
                argumentsJson: JSON.stringify({
                  path: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
                  startLine: 1,
                  endLine: 20,
                }),
              },
            ],
          };
        }

        // Call 2 (Turn 1 after tool result): points to exact VS Code error line 11 without full-code copy-paste
        if (callIndex === 2) {
          return {
            content:
              "Look closely at line 11 in `parser.mjs`: the LSP diagnostic flags `rawRequst` as undeclared because your function parameter on line 7 is spelled differently. Check that identifier spelling before splitting.",
            toolCalls: [],
          };
        }

        // Call 3 (Turn 2 recurring error): emits <mistake_log> for auto-extraction
        if (callIndex === 3) {
          return {
            content: [
              "Line 11 is still failing with the same `ReferenceError` on `rawRequst` — compare the identifier on line 11 against line 7.",
              '<mistake_log>{"topicTag":"undeclared-identifier-typo","symptom":"ReferenceError: rawRequst is not defined at parser.mjs:11","rootCause":"Typo referencing rawRequst instead of parameter rawRequest","takeaway":"Inspect TypeScript/LSP undeclared identifier diagnostics on the flagged line before re-running tests."}</mistake_log>',
            ].join("\n"),
            toolCalls: [],
          };
        }

        // Call 4 (Turn 3 same topicTag): updates existing mistake log without creating a duplicate row
        return {
          content: [
            "Still seeing the identifier conflict on line 11.",
            '<mistake_log>{"topicTag":"undeclared-identifier-typo","symptom":"Repeated ReferenceError on parser.mjs:11","rootCause":"Parameter spelling mismatch","takeaway":"Verify LSP red squiggles on line 11 before executing tests."}</mistake_log>',
          ].join("\n"),
          toolCalls: [],
        };
      },
    };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-ai-tutor-"));
    const app = await buildApp({
      authToken: TEST_AUTH_TOKEN,
      dbPath: path.join(tmpDir, "learnforge.db"),
      curriculumDir: resolveDefaultCurriculumDir(),
      runGitPullOnSync: false,
      llmClient: mockLlm,
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const wsBaseUrl = address.replace(/^http/, "ws");
    const sockets: WebSocket[] = [];
    cleanups.push({ app, sockets, tmpDir });

    // Connect simulated VS Code Extension over /ws
    const extWs = new WebSocket(`${wsBaseUrl}/ws`, {
      headers: { authorization: `Bearer ${TEST_AUTH_TOKEN}` },
    });
    sockets.push(extWs);
    await new Promise<void>((resolve, reject) => {
      extWs.once("open", () => resolve());
      extWs.once("error", reject);
    });

    extWs.on("message", (raw: RawData) => {
      const msg = WsMessageSchema.parse(JSON.parse(rawToString(raw)) as unknown);
      if (msg.type === "REQUEST_SNAPSHOT") {
        extWs.send(
          JSON.stringify({
            type: "SNAPSHOT_RESPONSE",
            requestId: msg.requestId,
            payload: sampleErrorSnapshot,
          }),
        );
      } else if (msg.type === "TOOL_CALL") {
        extWs.send(
          JSON.stringify({
            type: "TOOL_RESULT",
            requestId: msg.requestId,
            ok: true,
            data: "7: export function parseHttpRequest(rawRequest) {\n11:   return rawRequst.split('\\r\\n');",
          }),
        );
      }
    });

    // Turn 1: Ask with Hint Level 2 -> pulls snapshot + executes Layer 2 tool + points to line 11 without full solution
    const turn1Res = await fetch(`${address}/api/chat`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_AUTH_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Why does my parser crash when I run tests?",
        requestedHintLevel: 2,
      }),
    });
    expect(turn1Res.status).toBe(200);
    const turn1 = ChatMessageResponseSchema.parse(await turn1Res.json());
    expect(turn1.snapshotUsed).toBe(true);
    expect(turn1.hintLevel).toBe(2);
    expect(turn1.toolCallsUsed).toEqual(["read_lines"]);
    expect(turn1.reply).toContain("line 11");
    expect(turn1.reply).toContain("rawRequst");
    expect(turn1.reply).not.toContain("export function parseHttpRequest");

    // Turn 2: Same session + recurring error -> verifies recurrence signal in prompt + auto-inserts mistake_logs
    const turn2Res = await fetch(`${address}/api/chat`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_AUTH_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sessionId: turn1.sessionId,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Still failing with the same ReferenceError!",
        requestedHintLevel: 4, // without confirmFullSolution -> must downgrade to L3!
      }),
    });
    expect(turn2Res.status).toBe(200);
    const turn2 = ChatMessageResponseSchema.parse(await turn2Res.json());
    expect(turn2.hintLevel).toBe(3); // L4 guardrail enforced
    expect(turn2.reply).not.toContain("<mistake_log>");
    expect(turn2.mistakeLogged?.topicTag).toBe("undeclared-identifier-typo");

    // Verify system prompt on Turn 2 flagged recurring mistake extraction
    const turn2SystemMsg = recordedPrompts[2]?.messages[0]?.content ?? "";
    expect(turn2SystemMsg).toContain("RECURRING MISTAKE EXTRACTION (ACTIVE)");

    // Turn 3: Same topicTag deduplicates in mistake_logs instead of duplicating rows
    const turn3Res = await fetch(`${address}/api/chat`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_AUTH_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sessionId: turn1.sessionId,
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        message: "Still hitting line 11",
        requestedHintLevel: 2,
      }),
    });
    expect(turn3Res.status).toBe(200);

    const mistakesRes = await fetch(`${address}/api/mistakes?moduleId=sample-http`, {
      headers: { authorization: `Bearer ${TEST_AUTH_TOKEN}` },
    });
    const mistakes = MistakeLogListResponseSchema.parse(await mistakesRes.json());
    expect(mistakes.items).toHaveLength(1);
    expect(mistakes.items[0]?.topicTag).toBe("undeclared-identifier-typo");
    expect(mistakes.items[0]?.symptom).toContain("Repeated ReferenceError");
  });

  it("evaluates Feynman Gate retry vs pass and marks unit passed + logs feynman_passed", async () => {
    let attempt = 0;
    const mockLlm: LlmClient = {
      isConfigured: () => true,
      async complete(): Promise<LlmCompletionOutput> {
        attempt += 1;
        if (attempt === 1) {
          return {
            content:
              'You mentioned TCP packets, but explain why TCP as a byte stream can split or coalesce HTTP requests across chunks.\n<evaluation>{"passed":false}</evaluation>',
            toolCalls: [],
          };
        }
        return {
          content:
            'Spot on — you clearly explained TCP byte-stream framing and why headers must be buffered until CRLFCRLF.\n<evaluation>{"passed":true}</evaluation>',
          toolCalls: [],
        };
      },
    };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-feynman-"));
    const app = await buildApp({
      authToken: TEST_AUTH_TOKEN,
      dbPath: path.join(tmpDir, "learnforge.db"),
      curriculumDir: resolveDefaultCurriculumDir(),
      runGitPullOnSync: false,
      llmClient: mockLlm,
    });
    cleanups.push({ app, tmpDir });
    const headers = { authorization: `Bearer ${TEST_AUTH_TOKEN}` };

    // Attempt 1: Retry
    const retryRes = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers,
      payload: {
        moduleId: "sample-http",
        unitId: "lesson-1-http-framing",
        mode: "feynman",
        message: "TCP sends packets over the network.",
      },
    });
    expect(retryRes.statusCode).toBe(200);
    const retry = ChatMessageResponseSchema.parse(retryRes.json());
    expect(retry.passedGate).toBe(false);
    expect(retry.reply).not.toContain("<evaluation>");

    // Attempt 2: Pass
    const passRes = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers,
      payload: {
        sessionId: retry.sessionId,
        moduleId: "sample-http",
        unitId: "lesson-1-http-framing",
        mode: "feynman",
        message:
          "TCP exposes a continuous byte stream without message boundaries, so a single read event can hold half a request or two coalesced requests. Servers must buffer incoming bytes until the CRLFCRLF header delimiter and exact Content-Length bytes arrive.",
      },
    });
    expect(passRes.statusCode).toBe(200);
    const passed = ChatMessageResponseSchema.parse(passRes.json());
    expect(passed.passedGate).toBe(true);

    const modDetail = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers,
        })
      ).json(),
    );
    const feynmanRow = modDetail.progress.find(
      (p) => p.unitId === "lesson-1-http-framing",
    );
    expect(feynmanRow?.status).toBe("passed");

    const timeline = TimelineResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/progress/timeline?moduleId=sample-http",
          headers,
        })
      ).json(),
    );
    expect(timeline.events.some((e) => e.eventType === "feynman_passed")).toBe(
      true,
    );
  });

  it("gates Grill Me on passing Capstone CI, fetches commit diff via GITHUB_READ_TOKEN, asks 2 questions first, then marks Capstone mastered", async () => {
    const fetchedUrls: Array<{ url: string; auth: string | null }> = [];
    const seenSystemPrompts: string[] = [];
    let turn = 0;

    const mockGitHubFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const hdrs = new Headers(init?.headers);
      fetchedUrls.push({ url, auth: hdrs.get("authorization") });

      return new Response(
        JSON.stringify({
          sha: "deadbeef1234",
          files: [
            {
              filename:
                "modules/sample-http/capstone-framing-safe-server/server.mjs",
              status: "modified",
              patch:
                "@@ -10,4 +10,8 @@\n+const byteLen = Buffer.byteLength(body, 'utf8');\n+if (buf.length > MAX_HEADER_BYTES) return send413(socket);",
            },
          ],
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    };

    const mockLlm: LlmClient = {
      isConfigured: () => true,
      async complete(input: LlmCompletionInput): Promise<LlmCompletionOutput> {
        turn += 1;
        seenSystemPrompts.push(input.messages[0]?.content ?? "");
        if (turn === 1) {
          // Even if the LLM erroneously attempted passed=true on Turn 1, orchestrator MUST block premature mastery!
          return {
            content:
              '1. In `server.mjs`, why did you compute `Buffer.byteLength(body, "utf8")` instead of `body.length`?\n2. What happens to memory if a client trickles bytes indefinitely without sending CRLFCRLF before `MAX_HEADER_BYTES`?\n<evaluation>{"passed":true}</evaluation>',
            toolCalls: [],
          };
        }
        return {
          content:
            'Excellent architectural breakdown of UTF-8 framing and Slowloris memory bounds. Capstone mastered!\n<evaluation>{"passed":true}</evaluation>',
          toolCalls: [],
        };
      },
    };

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-grill-"));
    const app = await buildApp({
      authToken: TEST_AUTH_TOKEN,
      dbPath: path.join(tmpDir, "learnforge.db"),
      curriculumDir: resolveDefaultCurriculumDir(),
      runGitPullOnSync: false,
      llmClient: mockLlm,
      webhookSecret: TEST_WEBHOOK_SECRET,
      githubWorkspaceRepo: "alice/learnforge-workspace",
      githubReadToken: "ghp_read_secret_token_xyz",
      githubFetchImpl: mockGitHubFetch,
    });
    cleanups.push({ app, tmpDir });
    const headers = { authorization: `Bearer ${TEST_AUTH_TOKEN}` };

    // Before CI passes: Grill Me MUST return 409 Conflict
    const lockedRes = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers,
      payload: {
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message: "Ready for Grill Me!",
      },
    });
    expect(lockedRes.statusCode).toBe(409);

    // Passing GitHub Actions webhook unlocks Grill Me
    const webhookBody = JSON.stringify({
      module_id: "sample-http",
      unit_id: "capstone-framing-safe-server",
      status: "passed",
      commit_sha: "deadbeef1234",
      log_tail: "PASS: capstone tests",
    });
    const webhookRes = await app.inject({
      method: "POST",
      url: "/api/webhooks/github",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signGitHubWebhookPayload(
          webhookBody,
          TEST_WEBHOOK_SECRET,
        ),
      },
      payload: webhookBody,
    });
    expect(webhookRes.statusCode).toBe(200);

    // Turn 1: Fetches commit diff from GitHub REST API and asks 2 questions (MUST NOT mark mastered yet)
    const grillTurn1Res = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers,
      payload: {
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message: "Start my capstone architecture review.",
      },
    });
    expect(grillTurn1Res.statusCode).toBe(200);
    const grillTurn1 = ChatMessageResponseSchema.parse(grillTurn1Res.json());
    expect(grillTurn1.passedGate).toBe(false);
    expect(grillTurn1.reply).toContain("1.");
    expect(grillTurn1.reply).toContain("2.");

    expect(fetchedUrls).toHaveLength(1);
    expect(fetchedUrls[0]).toEqual({
      url: "https://api.github.com/repos/alice/learnforge-workspace/commits/deadbeef1234",
      auth: "Bearer ghp_read_secret_token_xyz",
    });
    expect(seenSystemPrompts[0]).toContain("Buffer.byteLength");
    expect(seenSystemPrompts[0]).toContain("PHASE 1");

    // Turn 2: Learner answers both questions -> Capstone upgrades to mastered + emits capstone_mastered
    const grillTurn2Res = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers,
      payload: {
        sessionId: grillTurn1.sessionId,
        moduleId: "sample-http",
        unitId: "capstone-framing-safe-server",
        mode: "grill_me",
        message:
          "1. UTF-8 multi-byte characters take more bytes than UTF-16 code units, so Buffer.byteLength prevents truncating bodies. 2. Enforcing MAX_HEADER_BYTES plus an idle socket timeout prevents Slowloris memory exhaustion.",
      },
    });
    expect(grillTurn2Res.statusCode).toBe(200);
    const grillTurn2 = ChatMessageResponseSchema.parse(grillTurn2Res.json());
    expect(grillTurn2.passedGate).toBe(true);
    // Commit diff should be served from cache on Turn 2
    expect(fetchedUrls).toHaveLength(1);

    const modDetail = ModuleDetailResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http",
          headers,
        })
      ).json(),
    );
    const capRow = modDetail.progress.find(
      (p) => p.unitId === "capstone-framing-safe-server",
    );
    expect(capRow?.status).toBe("mastered");

    const timeline = TimelineResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/progress/timeline?moduleId=sample-http",
          headers,
        })
      ).json(),
    );
    expect(
      timeline.events.some((e) => e.eventType === "capstone_mastered"),
    ).toBe(true);
  });
});
