import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket, { type RawData } from "ws";
import {
  BridgeSnapshotResponseSchema,
  BridgeToolCallResponseSchema,
  HealthResponseSchema,
  LabStarterArchiveSchema,
  LaunchLabResponseSchema,
  UiWsMessageSchema,
  WsBridgeStatusResponseSchema,
  WsMessageSchema,
  type UiWsMessage,
  type WsMessage,
} from "@learnforge/shared";
import { buildApp } from "../app.js";
import { resolveDefaultCurriculumDir } from "../curriculum/loader.js";
import {
  DEFAULT_WS_LAUNCH_TIMEOUT_MS,
  DEFAULT_WS_REQUEST_TIMEOUT_MS,
  WsHub,
} from "../ws/hub.js";

const TEST_TOKEN = "phase3-ws-secret-token";
const TEST_USERNAME = "admin";
const TEST_PASSWORD = "Phase3Password123!";
const cleanups: Array<{
  app: FastifyInstance;
  tmpDir: string;
  sockets: WebSocket[];
}> = [];

async function startLiveTestServer(options?: {
  wsRequestTimeoutMs?: number;
  wsLaunchTimeoutMs?: number;
}): Promise<{
  app: FastifyInstance;
  httpBaseUrl: string;
  wsBaseUrl: string;
  sockets: WebSocket[];
}> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-ws-"));
  const dbPath = path.join(tmpDir, "learnforge.db");
  const app = await buildApp({
    authToken: TEST_TOKEN,
    authUsername: TEST_USERNAME,
    authPassword: TEST_PASSWORD,
    dbPath,
    curriculumDir: resolveDefaultCurriculumDir(),
    runGitPullOnSync: false,
    ...(options?.wsRequestTimeoutMs !== undefined
      ? { wsRequestTimeoutMs: options.wsRequestTimeoutMs }
      : {}),
    ...(options?.wsLaunchTimeoutMs !== undefined
      ? { wsLaunchTimeoutMs: options.wsLaunchTimeoutMs }
      : {}),
  });

  const address = await app.listen({ port: 0, host: "127.0.0.1" });
  const wsBaseUrl = address.replace(/^http/, "ws");
  const sockets: WebSocket[] = [];
  cleanups.push({ app, tmpDir, sockets });
  return { app, httpBaseUrl: address, wsBaseUrl, sockets };
}

function rawToString(raw: RawData): string {
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

interface TrackedWs {
  ws: WebSocket;
  messages: string[];
  waiters: Array<(raw: string) => void>;
}

function openWs(
  url: string,
  headers: Record<string, string>,
  trackSockets: WebSocket[],
): Promise<TrackedWs> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    trackSockets.push(ws);
    const tracked: TrackedWs = { ws, messages: [], waiters: [] };
    ws.on("message", (raw: RawData) => {
      const text = rawToString(raw);
      const nextWaiter = tracked.waiters.shift();
      if (nextWaiter) {
        nextWaiter(text);
      } else {
        tracked.messages.push(text);
      }
    });
    ws.once("open", () => resolve(tracked));
    ws.once("error", (err) => reject(err));
  });
}

function expectWsRejected(
  url: string,
  headers: Record<string, string>,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    ws.on("error", () => {
      // Expected when aborting rejected upgrade handshake
    });
    ws.once("unexpected-response", (_req, res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
      ws.terminate();
    });
    ws.once("open", () => {
      ws.close();
      reject(new Error("Expected WebSocket upgrade rejection but connected"));
    });
  });
}

function waitForNextJson<T>(
  tracked: TrackedWs,
  parse: (raw: unknown) => T,
  predicate?: (value: T) => boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      settled = true;
      reject(new Error("Timed out waiting for WebSocket message"));
    }, 3000);

    const handleText = (text: string): boolean => {
      const value = parse(JSON.parse(text) as unknown);
      if (!predicate || predicate(value)) {
        settled = true;
        clearTimeout(timer);
        resolve(value);
        return true;
      }
      return false;
    };

    while (tracked.messages.length > 0) {
      const buffered = tracked.messages.shift()!;
      if (handleText(buffered)) {
        return;
      }
    }

    const waitNext = () => {
      tracked.waiters.push((text) => {
        if (settled) return;
        if (!handleText(text)) {
          waitNext();
        }
      });
    };
    waitNext();
  });
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const item = cleanups.pop();
    if (!item) continue;
    for (const sock of item.sockets) {
      if (sock.readyState <= WebSocket.OPEN) {
        sock.terminate();
      }
    }
    await item.app.close();
    if (fs.existsSync(item.tmpDir)) {
      fs.rmSync(item.tmpDir, { recursive: true, force: true });
    }
  }
});

describe("Fastify WebSocket Hub & REST/WS Bridge (Phase 3)", () => {
  it("defaults WsHub snapshot/tool timeout to 5000ms and launch timeout to 20000ms", () => {
    const hub = new WsHub({ authToken: TEST_TOKEN });
    expect(DEFAULT_WS_REQUEST_TIMEOUT_MS).toBe(5_000);
    expect(DEFAULT_WS_LAUNCH_TIMEOUT_MS).toBe(20_000);
    expect(hub.getRequestTimeoutMs()).toBe(5_000);
    expect(hub.getLaunchTimeoutMs()).toBe(20_000);
  });

  it("allows slow LAUNCH_ACK within launchTimeoutMs even when exceeding requestTimeoutMs", async () => {
    const { httpBaseUrl, wsBaseUrl, sockets } = await startLiveTestServer({
      wsRequestTimeoutMs: 100,
      wsLaunchTimeoutMs: 600,
    });

    const { ws: extWs } = await openWs(
      `${wsBaseUrl}/ws`,
      { authorization: `Bearer ${TEST_TOKEN}` },
      sockets,
    );
    extWs.on("message", (raw) => {
      const msg = WsMessageSchema.parse(JSON.parse(rawToString(raw)) as unknown);
      if (msg.type === "LAUNCH_LAB") {
        setTimeout(() => {
          extWs.send(
            JSON.stringify({
              type: "LAUNCH_ACK",
              requestId: msg.requestId,
              ok: true,
            }),
          );
        }, 220);
      }
    });

    const res = LaunchLabResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/labs/launch`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${TEST_TOKEN}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            moduleId: "sample-http",
            labId: "capstone-framing-safe-server",
          }),
        })
      ).json(),
    );
    expect(res.ok).toBe(true);
  });

  it("enforces strict Bearer auth on /ws and cookie/Bearer auth on /ws/ui", async () => {
    const { httpBaseUrl, wsBaseUrl, sockets } = await startLiveTestServer();

    // Missing auth -> 401
    expect(await expectWsRejected(`${wsBaseUrl}/ws`, {})).toBe(401);
    // Wrong Bearer token -> 401
    expect(
      await expectWsRejected(`${wsBaseUrl}/ws`, {
        authorization: "Bearer wrong-token",
      }),
    ).toBe(401);
    // Obtain signed session cookie via username/password login
    const loginRes = await fetch(`${httpBaseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: TEST_USERNAME,
        password: TEST_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const rawSetCookie = loginRes.headers.get("set-cookie") ?? "";
    const sessionCookiePair = rawSetCookie.split(";")[0] ?? "";
    expect(sessionCookiePair).toContain("learnforge_token=lf1.");

    // Cookie-only MUST be rejected on /ws (strictly Bearer for VS Code WS)
    expect(
      await expectWsRejected(`${wsBaseUrl}/ws`, {
        cookie: sessionCookiePair,
      }),
    ).toBe(401);

    // /ws/ui rejects unauthenticated
    expect(await expectWsRejected(`${wsBaseUrl}/ws/ui`, {})).toBe(401);

    // /ws/ui accepts signed session cookie and emits initial WS_STATUS (connected: false)
    const uiWs = await openWs(
      `${wsBaseUrl}/ws/ui`,
      { cookie: sessionCookiePair },
      sockets,
    );
    const initialStatus = await waitForNextJson<UiWsMessage>(uiWs, (raw) =>
      UiWsMessageSchema.parse(raw),
    );
    expect(initialStatus.type).toBe("WS_STATUS");
    if (initialStatus.type === "WS_STATUS") {
      expect(initialStatus.connected).toBe(false);
    }

    // Connect VS Code extension with valid Bearer token + HELLO
    const nextOnlineStatus = waitForNextJson<UiWsMessage>(
      uiWs,
      (raw) => UiWsMessageSchema.parse(raw),
      (msg) =>
        msg.type === "WS_STATUS" &&
        msg.connected === true &&
        msg.workspacePath === "/workspace/learnforge-workspace",
    );

    const { ws: extWs } = await openWs(
      `${wsBaseUrl}/ws`,
      { authorization: `Bearer ${TEST_TOKEN}` },
      sockets,
    );
    extWs.send(
      JSON.stringify({
        type: "HELLO",
        token: TEST_TOKEN,
        workspacePath: "/workspace/learnforge-workspace",
        activeModule: "sample-http",
      }),
    );

    const onlineMsg = await nextOnlineStatus;
    expect(onlineMsg.type).toBe("WS_STATUS");
    if (onlineMsg.type === "WS_STATUS") {
      expect(onlineMsg.activeModule).toBe("sample-http");
    }

    // /api/health and /api/ws/status reflect live connected state
    const healthRes = await fetch(`${httpBaseUrl}/api/health`);
    const health = HealthResponseSchema.parse(await healthRes.json());
    expect(health.vsCodeConnected).toBe(true);

    const statusRes = await fetch(`${httpBaseUrl}/api/ws/status`, {
      headers: { authorization: `Bearer ${TEST_TOKEN}` },
    });
    const status = WsBridgeStatusResponseSchema.parse(await statusRes.json());
    expect(status.connected).toBe(true);
    expect(status.workspacePath).toBe("/workspace/learnforge-workspace");
    expect(status.activeModule).toBe("sample-http");

    // Closing extension broadcasts offline status immediately
    const nextOfflineStatus = waitForNextJson<UiWsMessage>(
      uiWs,
      (raw) => UiWsMessageSchema.parse(raw),
      (msg) => msg.type === "WS_STATUS" && msg.connected === false,
    );
    extWs.close();
    const offlineMsg = await nextOfflineStatus;
    expect(offlineMsg.type).toBe("WS_STATUS");
    if (offlineMsg.type === "WS_STATUS") {
      expect(offlineMsg.connected).toBe(false);
    }
  });

  it("bridges LAUNCH_LAB + starter archive download for labs and capstones, and handles offline/404 cleanly", async () => {
    const { httpBaseUrl, wsBaseUrl, sockets } = await startLiveTestServer();

    // Unknown module/lab -> 404
    const notFoundRes = await fetch(`${httpBaseUrl}/api/labs/launch`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ moduleId: "sample-http", labId: "lab-missing" }),
    });
    expect(notFoundRes.status).toBe(404);

    // Offline graceful fallback
    const offlineLaunchRes = await fetch(`${httpBaseUrl}/api/labs/launch`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        moduleId: "sample-http",
        labId: "lab-0-raw-http-parser",
      }),
    });
    expect(offlineLaunchRes.status).toBe(200);
    const offlineLaunch = LaunchLabResponseSchema.parse(
      await offlineLaunchRes.json(),
    );
    expect(offlineLaunch.ok).toBe(false);
    expect(offlineLaunch.error).toContain("offline");

    // Connect extension and respond to LAUNCH_LAB by fetching starterArchiveUrl
    const { ws: extWs } = await openWs(
      `${wsBaseUrl}/ws`,
      { authorization: `Bearer ${TEST_TOKEN}` },
      sockets,
    );
    extWs.on("message", async (raw) => {
      const msg = WsMessageSchema.parse(JSON.parse(rawToString(raw)) as unknown);
      if (msg.type === "LAUNCH_LAB") {
        const archiveRes = await fetch(msg.starterArchiveUrl, {
          headers: { authorization: `Bearer ${TEST_TOKEN}` },
        });
        expect(archiveRes.status).toBe(200);
        const archive = LabStarterArchiveSchema.parse(await archiveRes.json());
        expect(archive.files.length).toBeGreaterThanOrEqual(1);
        expect(archive.mainFile).not.toBeNull();
        extWs.send(
          JSON.stringify({
            type: "LAUNCH_ACK",
            requestId: msg.requestId,
            ok: true,
          }),
        );
      }
    });

    // Test lab unit launch
    const labLaunchRes = await fetch(`${httpBaseUrl}/api/labs/launch`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        moduleId: "sample-http",
        labId: "lab-0-raw-http-parser",
      }),
    });
    expect(labLaunchRes.status).toBe(200);
    expect(LaunchLabResponseSchema.parse(await labLaunchRes.json()).ok).toBe(
      true,
    );

    // Test capstone unit launch
    const capstoneLaunchRes = await fetch(`${httpBaseUrl}/api/labs/launch`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TEST_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        moduleId: "sample-http",
        labId: "capstone-framing-safe-server",
      }),
    });
    expect(capstoneLaunchRes.status).toBe(200);
    expect(
      LaunchLabResponseSchema.parse(await capstoneLaunchRes.json()).ok,
    ).toBe(true);
  });

  it("correlates concurrent REQUEST_SNAPSHOT and TOOL_CALL by requestId, enforces timeout fallback, and relays ASK_FROM_EDITOR", async () => {
    const { httpBaseUrl, wsBaseUrl, sockets } = await startLiveTestServer({
      wsRequestTimeoutMs: 150,
    });

    // Offline graceful fallbacks for snapshot & tool
    const offlineSnap = BridgeSnapshotResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/snapshot`, {
          method: "POST",
          headers: { authorization: `Bearer ${TEST_TOKEN}` },
        })
      ).json(),
    );
    expect(offlineSnap.ok).toBe(false);
    expect(offlineSnap.connected).toBe(false);
    expect(offlineSnap.snapshot).toBeNull();

    const offlineTool = BridgeToolCallResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/tool`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${TEST_TOKEN}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ tool: "read_lines", args: { path: "a.ts" } }),
        })
      ).json(),
    );
    expect(offlineTool.ok).toBe(false);
    expect(offlineTool.connected).toBe(false);

    // Connect UI listener and VS Code extension
    const uiWs = await openWs(
      `${wsBaseUrl}/ws/ui`,
      { authorization: `Bearer ${TEST_TOKEN}` },
      sockets,
    );
    const { ws: extWs } = await openWs(
      `${wsBaseUrl}/ws`,
      { authorization: `Bearer ${TEST_TOKEN}` },
      sockets,
    );

    const receivedToolCalls: Array<Extract<WsMessage, { type: "TOOL_CALL" }>> =
      [];
    let ignoreSnapshot = false;

    extWs.on("message", (raw) => {
      const msg = WsMessageSchema.parse(JSON.parse(rawToString(raw)) as unknown);
      if (msg.type === "REQUEST_SNAPSHOT") {
        if (ignoreSnapshot) return;
        extWs.send(
          JSON.stringify({
            type: "SNAPSHOT_RESPONSE",
            requestId: msg.requestId,
            payload: {
              file: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
              languageId: "javascript",
              cursorLine: 11,
              selectedRange: null,
              codeSlice: {
                startLine: 1,
                endLine: 13,
                content: "11:   return rawRequst.split('\\r\\n');",
              },
              diagnostics: [
                {
                  line: 11,
                  severity: "error",
                  source: "ts",
                  message: "Cannot find name 'rawRequst'.",
                },
              ],
              lastTerminalLog: "ReferenceError: rawRequst is not defined",
            },
          }),
        );
      } else if (msg.type === "TOOL_CALL") {
        receivedToolCalls.push(msg);
        // Resolve out-of-order once 2 concurrent calls arrive
        if (receivedToolCalls.length === 2) {
          const [first, second] = receivedToolCalls;
          if (second) {
            extWs.send(
              JSON.stringify({
                type: "TOOL_RESULT",
                requestId: second.requestId,
                ok: true,
                data: `result-for-${second.args.query ?? second.args.path}`,
              }),
            );
          }
          if (first) {
            extWs.send(
              JSON.stringify({
                type: "TOOL_RESULT",
                requestId: first.requestId,
                ok: true,
                data: `result-for-${first.args.query ?? first.args.path}`,
              }),
            );
          }
        }
      }
    });

    // Live snapshot round-trip
    const snapRes = BridgeSnapshotResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/snapshot`, {
          method: "POST",
          headers: { authorization: `Bearer ${TEST_TOKEN}` },
        })
      ).json(),
    );
    expect(snapRes.ok).toBe(true);
    expect(snapRes.snapshot?.diagnostics[0]?.message).toContain("rawRequst");

    // Concurrent out-of-order requestId correlation for TOOL_CALL
    const [toolRes1, toolRes2] = await Promise.all([
      fetch(`${httpBaseUrl}/api/ws/tool`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TEST_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          tool: "read_lines",
          args: { path: "parser.mjs", startLine: 1, endLine: 20 },
        }),
      }).then((r) => r.json()),
      fetch(`${httpBaseUrl}/api/ws/tool`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TEST_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          tool: "search_workspace",
          args: { query: "parseHttpRequest" },
        }),
      }).then((r) => r.json()),
    ]);
    const parsedTool1 = BridgeToolCallResponseSchema.parse(toolRes1);
    const parsedTool2 = BridgeToolCallResponseSchema.parse(toolRes2);
    expect(parsedTool1.ok).toBe(true);
    expect(parsedTool1.data).toBe("result-for-parser.mjs");
    expect(parsedTool2.ok).toBe(true);
    expect(parsedTool2.data).toBe("result-for-parseHttpRequest");

    // Timeout fallback when VS Code does not reply
    ignoreSnapshot = true;
    const timedOutSnap = BridgeSnapshotResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/snapshot`, {
          method: "POST",
          headers: { authorization: `Bearer ${TEST_TOKEN}` },
        })
      ).json(),
    );
    expect(timedOutSnap.ok).toBe(false);
    expect(timedOutSnap.timedOut).toBe(true);
    expect(timedOutSnap.snapshot).toBeNull();

    // ASK_FROM_EDITOR pushes EDITOR_ASK_RECEIVED to /ws/ui and updates /api/ws/status
    const editorAskPromise = waitForNextJson<UiWsMessage>(
      uiWs,
      (raw) => UiWsMessageSchema.parse(raw),
      (msg) => msg.type === "EDITOR_ASK_RECEIVED",
    );
    extWs.send(
      JSON.stringify({
        type: "ASK_FROM_EDITOR",
        prompt: "Why is my CRLF check failing?",
        snapshot: snapRes.snapshot!,
      }),
    );

    const askEvent = await editorAskPromise;
    expect(askEvent.type).toBe("EDITOR_ASK_RECEIVED");
    if (askEvent.type === "EDITOR_ASK_RECEIVED") {
      expect(askEvent.event.prompt).toBe("Why is my CRLF check failing?");
      expect(askEvent.event.snapshot.cursorLine).toBe(11);
    }

    const statusAfterAsk = WsBridgeStatusResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/status`, {
          headers: { authorization: `Bearer ${TEST_TOKEN}` },
        })
      ).json(),
    );
    expect(statusAfterAsk.lastAskFromEditor?.prompt).toBe(
      "Why is my CRLF check failing?",
    );
  });
});
