import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  BridgeSnapshotResponseSchema,
  BridgeToolCallResponseSchema,
  HealthResponseSchema,
  LaunchLabResponseSchema,
  type WsLaunchLabMessage,
} from "@learnforge/shared";
import { buildApp, resolveDefaultCurriculumDir } from "@learnforge/server";
import { handleLaunchLab, resolveStarterFetchUrl } from "../labLauncher.js";
import { TerminalRingBuffer, stripAnsiAndOsc } from "../ringBuffer.js";
import {
  LAYER1_SLICE_RADIUS,
  buildNotebookSnapshot,
  buildTextDocumentSnapshot,
} from "../snapshot.js";
import { LAYER2_MAX_LINES, executeLayer2Tool } from "../tools.js";
import { ExtensionWsClient, computeBackoffDelayMs } from "../wsClient.js";

const tmpDirs: string[] = [];
const activeClients: ExtensionWsClient[] = [];
const activeServers: FastifyInstance[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 4000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

afterEach(async () => {
  while (activeClients.length > 0) {
    activeClients.pop()?.dispose();
  }
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv) {
      await srv.close();
    }
  }
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("TerminalRingBuffer (50-line passive RAM buffer)", () => {
  it("strips ANSI & VS Code OSC 633 sequences and retains at most 50 lines", () => {
    const buf = new TerminalRingBuffer(50);

    expect(
      stripAnsiAndOsc("\x1b]633;C\x07\x1b[31mError: boom\x1b[0m\r\n"),
    ).toBe("Error: boom\n");

    const rawLines = Array.from({ length: 70 }, (_, idx) => `line-${idx + 1}`);
    buf.recordExecution({
      commandLine: "npm test",
      exitCode: 1,
      output: `\x1b]633;C\x07${rawLines.join("\r\n")}\x1b]633;D;1\x07\r\n`,
    });

    const retained = buf.getLines();
    expect(retained).toHaveLength(50);
    expect(retained[0]).toBe("line-21");
    expect(retained[49]).toBe("line-70");
    expect(buf.getText()).not.toContain("\x1b");
    expect(buf.getText()).not.toContain("633;");
  });
});

describe("Layer 1 Surgical Snapshot Builder", () => {
  it("slices max ±25 lines with line numbers even on huge selections and filters LSP diagnostics to error/warning", () => {
    const lines = Array.from({ length: 200 }, (_, i) => `const v${i + 1} = ${i + 1};`);
    const snapshot = buildTextDocumentSnapshot({
      file: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
      languageId: "javascript",
      text: lines.join("\n"),
      cursorLine: 100,
      selectedRange: [1, 200], // e.g., Ctrl+A must STILL respect ±25 budget!
      diagnostics: [
        { line: 100, severity: "error", source: "ts", message: "Cannot find name 'v100x'" },
        { line: 98, severity: "warning", source: "eslint", message: "Unused variable" },
        { line: 50, severity: "info", source: "ts", message: "Should be dropped" },
        { line: 60, severity: "hint", source: "ts", message: "Should also be dropped" },
      ],
      lastTerminalLog: "ReferenceError: v100x is not defined",
    });

    expect(snapshot.codeSlice).not.toBeNull();
    const sliceLines = snapshot.codeSlice!.content.split("\n");
    expect(sliceLines.length).toBeLessThanOrEqual(LAYER1_SLICE_RADIUS * 2 + 1);
    expect(snapshot.codeSlice!.startLine).toBe(75);
    expect(snapshot.codeSlice!.endLine).toBe(125);
    expect(sliceLines[0]).toBe("75: const v75 = 75;");
    expect(sliceLines[sliceLines.length - 1]).toBe("125: const v125 = 125;");

    // Only error & warning kept, errors sorted first
    expect(snapshot.diagnostics).toHaveLength(2);
    expect(snapshot.diagnostics[0]?.severity).toBe("error");
    expect(snapshot.diagnostics[1]?.severity).toBe("warning");
  });

  it("extracts ONLY active cell source + plain-text error traceback for .ipynb and strips ALL base64 images & HTML", () => {
    const fakePngBase64 = "A".repeat(400);
    const snapshot = buildNotebookSnapshot({
      file: "modules/ml-gd/lab-0/train.ipynb",
      cellIndex: 3,
      languageId: "python",
      cellSource: "import numpy as np\npreds = model.predict(X_val)\nassert preds.shape == y_val.shape",
      cursorLine: 2,
      outputs: [
        {
          mime: "image/png",
          dataText: fakePngBase64,
        },
        {
          mime: "text/html",
          dataText: "<div><img src=\"data:image/png;base64," + fakePngBase64 + "\" /><table>secret html</table></div>",
        },
        {
          mime: "application/vnd.code.notebook.error",
          dataText: JSON.stringify({
            name: "ValueError",
            message: "shapes (200, 1) and (200,) not aligned",
            stack:
              "\x1b[31mValueError\x1b[0m: shapes (200, 1) and (200,) not aligned\n  File cell-3, line 3",
          }),
        },
      ],
      diagnostics: [
        { line: 2, severity: "warning", source: "pylance", message: "Check shape broadcast" },
      ],
      lastTerminalLog: "",
    });

    const content = snapshot.codeSlice?.content ?? "";
    expect(content).toContain("Active Notebook Cell [3]");
    expect(content).toContain("2: preds = model.predict(X_val)");
    expect(content).toContain("ValueError: shapes (200, 1) and (200,) not aligned");
    expect(content).not.toContain(fakePngBase64);
    expect(content).not.toContain("<table");
    expect(content).not.toContain("data:image/png");
    expect(content).not.toContain("\x1b[31m");
  });
});

describe("Layer 2 Sandboxed Tools (boundary, .gitignore, 80-line cap)", () => {
  it("enforces workspace root boundary, blocks symlink escape, respects .gitignore, and caps output at 80 lines", async () => {
    const workspaceDir = createTempDir("learnforge-ws-root-");
    const outsideDir = createTempDir("learnforge-outside-");

    fs.writeFileSync(path.join(outsideDir, "secret.txt"), "TOP_SECRET_OUTSIDE", "utf8");
    fs.writeFileSync(path.join(workspaceDir, ".gitignore"), ".env\nignored_dir/\n", "utf8");
    fs.writeFileSync(path.join(workspaceDir, ".env"), "APP_AUTH_TOKEN=super-secret\n", "utf8");
    fs.mkdirSync(path.join(workspaceDir, "ignored_dir"), { recursive: true });
    fs.writeFileSync(path.join(workspaceDir, "ignored_dir", "hidden.ts"), "export const findMe = 1;\n", "utf8");

    fs.mkdirSync(path.join(workspaceDir, "src"), { recursive: true });
    const bigFileLines = Array.from(
      { length: 140 },
      (_, idx) => `export function fn_${idx + 1}() { return "findMe_${idx + 1}"; }`,
    );
    fs.writeFileSync(
      path.join(workspaceDir, "src", "big.ts"),
      bigFileLines.join("\n"),
      "utf8",
    );

    // Try creating a symlink escaping workspace (skip symlink assertion only if OS blocks symlinks without privileges)
    const symlinkPath = path.join(workspaceDir, "escape-link.txt");
    let symlinkCreated = false;
    try {
      fs.symlinkSync(path.join(outsideDir, "secret.txt"), symlinkPath);
      symlinkCreated = true;
    } catch {
      symlinkCreated = false;
    }

    // 1. Path traversal blocked
    const traversalRes = await executeLayer2Tool(workspaceDir, "read_lines", {
      path: "../secret.txt",
    });
    expect(traversalRes.ok).toBe(false);
    expect(traversalRes.data.toLowerCase()).toContain("escapes workspace");

    // 2. Absolute path outside workspace blocked
    const absOutsideRes = await executeLayer2Tool(workspaceDir, "read_lines", {
      path: path.join(outsideDir, "secret.txt"),
    });
    expect(absOutsideRes.ok).toBe(false);

    // 3. Symlink escape blocked
    if (symlinkCreated) {
      const symRes = await executeLayer2Tool(workspaceDir, "read_lines", {
        path: "escape-link.txt",
      });
      expect(symRes.ok).toBe(false);
      expect(symRes.data.toLowerCase()).toContain("outside workspace");
    }

    // 4. .gitignore blocks .env and ignored_dir
    const envRes = await executeLayer2Tool(workspaceDir, "read_lines", {
      path: ".env",
    });
    expect(envRes.ok).toBe(false);
    expect(envRes.data).toContain(".gitignore");

    const envOutlineRes = await executeLayer2Tool(workspaceDir, "get_file_outline", {
      path: ".env",
    });
    expect(envOutlineRes.ok).toBe(false);

    // 5. read_lines strictly capped to 80 lines even when requesting 1..140
    const readRes = await executeLayer2Tool(workspaceDir, "read_lines", {
      path: "src/big.ts",
      startLine: 1,
      endLine: 140,
    });
    expect(readRes.ok).toBe(true);
    const readLinesOut = readRes.data.split("\n");
    expect(readLinesOut).toHaveLength(LAYER2_MAX_LINES);
    expect(readLinesOut[0]).toContain("1: export function fn_1");
    expect(readLinesOut[79]).toContain("80: export function fn_80");

    // 6. get_file_outline strictly capped to 80 lines
    const outlineRes = await executeLayer2Tool(workspaceDir, "get_file_outline", {
      path: "src/big.ts",
    });
    expect(outlineRes.ok).toBe(true);
    expect(outlineRes.data.split("\n").length).toBeLessThanOrEqual(LAYER2_MAX_LINES);

    // 7. search_workspace skips .env/ignored_dir and caps matches at 80 lines
    const searchSecret = await executeLayer2Tool(workspaceDir, "search_workspace", {
      query: "APP_AUTH_TOKEN",
    });
    expect(searchSecret.ok).toBe(true);
    expect(searchSecret.data).toBe("");

    const searchMany = await executeLayer2Tool(workspaceDir, "search_workspace", {
      query: "findMe",
    });
    expect(searchMany.ok).toBe(true);
    expect(searchMany.data).not.toContain("ignored_dir");
    expect(searchMany.data.split("\n")).toHaveLength(LAYER2_MAX_LINES);
  });
});

describe("Backoff, Lab Launcher & Full Server <-> Extension E2E Bridge", () => {
  it("computes bounded exponential backoff delays", () => {
    expect(computeBackoffDelayMs(0, 1000, 30_000, () => 0.5)).toBe(1000);
    expect(computeBackoffDelayMs(1, 1000, 30_000, () => 0.5)).toBe(2000);
    expect(computeBackoffDelayMs(2, 1000, 30_000, () => 0.5)).toBe(4000);
    expect(computeBackoffDelayMs(10, 1000, 30_000, () => 0.5)).toBe(30_000);
  });

  it("routes LearnForge /api/labs starter fetches through the active WS server origin", () => {
    expect(
      resolveStarterFetchUrl(
        "http://localhost:3000/api/labs/ml-gd/capstone-1/starter",
        "ws://127.0.0.1:3080/ws",
      ),
    ).toBe("http://127.0.0.1:3080/api/labs/ml-gd/capstone-1/starter");

    expect(
      resolveStarterFetchUrl(
        "http://127.0.0.1:3000/api/labs/ml-gd/capstone-1/starter?v=1",
        "wss://learn.example.com/ws",
      ),
    ).toBe("https://learn.example.com/api/labs/ml-gd/capstone-1/starter?v=1");

    expect(
      resolveStarterFetchUrl(
        "https://cdn.example.com/custom-starter.json",
        "wss://learn.example.com/ws",
      ),
    ).toBe("https://cdn.example.com/custom-starter.json");
  });

  it("runs docker compose up -d ONLY for network labs and preserves existing files on relaunch", async () => {
    const workspaceDir = createTempDir("learnforge-launcher-");
    const openedFiles: string[] = [];
    const dockerCalls: Array<{ dir: string; labId: string }> = [];

    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          moduleId: "net-proxy",
          labId: "lab-1-nginx",
          labType: "network",
          mainFile: "nginx.conf",
          files: [
            {
              path: "docker-compose.yml",
              contentBase64: Buffer.from("services:\n  proxy:\n    image: nginx:alpine\n").toString("base64"),
            },
            {
              path: "nginx.conf",
              contentBase64: Buffer.from("events {}\n").toString("base64"),
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const launchMsg: WsLaunchLabMessage = {
      type: "LAUNCH_LAB",
      requestId: "req-net-1",
      moduleId: "net-proxy",
      labId: "lab-1-nginx",
      labType: "network",
      starterArchiveUrl: "/api/labs/net-proxy/lab-1-nginx/starter",
    };

    const res1 = await handleLaunchLab(launchMsg, {
      workspacePath: workspaceDir,
      wsUrl: "ws://127.0.0.1:3000/ws",
      authToken: "tok",
      fetchImpl: mockFetch,
      openFile: async (absPath) => {
        openedFiles.push(absPath);
      },
      startDockerCompose: async (dir, labId) => {
        dockerCalls.push({ dir, labId });
      },
    });

    expect(res1.ok).toBe(true);
    expect(dockerCalls).toHaveLength(1);
    expect(dockerCalls[0]?.labId).toBe("lab-1-nginx");
    expect(openedFiles[0]).toContain("nginx.conf");

    // Learner edits nginx.conf; re-launching must NOT overwrite edits
    const editedPath = path.join(workspaceDir, "modules", "net-proxy", "lab-1-nginx", "nginx.conf");
    fs.writeFileSync(editedPath, "events { worker_connections 1024; }\n", "utf8");

    const res2 = await handleLaunchLab(launchMsg, {
      workspacePath: workspaceDir,
      wsUrl: "ws://127.0.0.1:3000/ws",
      authToken: "tok",
      fetchImpl: mockFetch,
      openFile: async () => {},
      startDockerCompose: async () => {},
    });
    expect(res2.ok).toBe(true);
    expect(fs.readFileSync(editedPath, "utf8")).toContain("worker_connections 1024");
  });

  it("connects ExtensionWsClient to real Fastify /ws hub for LAUNCH_LAB, typo snapshot + LSP diagnostic, and TOOL_CALL", async () => {
    const token = "e2e-bridge-token";
    const dbDir = createTempDir("learnforge-e2e-db-");
    const workspaceDir = createTempDir("learnforge-e2e-workspace-");

    const app = await buildApp({
      authToken: token,
      dbPath: path.join(dbDir, "learnforge.db"),
      curriculumDir: resolveDefaultCurriculumDir(),
      runGitPullOnSync: false,
    });
    activeServers.push(app);

    const httpBaseUrl = await app.listen({ port: 0, host: "127.0.0.1" });
    const wsUrl = `${httpBaseUrl.replace(/^http/, "ws")}/ws`;

    const openedFiles: string[] = [];
    const dockerTriggers: string[] = [];
    const ringBuffer = new TerminalRingBuffer(50);
    ringBuffer.recordExecution({
      commandLine: "node parser.mjs",
      exitCode: 1,
      output: "ReferenceError: rawRequst is not defined",
    });

    const client = new ExtensionWsClient(
      {
        serverUrl: wsUrl,
        authToken: token,
        workspacePath: workspaceDir,
        activeModule: "sample-http",
        baseReconnectMs: 100,
      },
      {
        onLaunchLab: async (msg) =>
          handleLaunchLab(msg, {
            workspacePath: workspaceDir,
            wsUrl,
            authToken: token,
            openFile: async (absPath) => {
              openedFiles.push(absPath);
            },
            startDockerCompose: async (_dir, labId) => {
              dockerTriggers.push(labId);
            },
          }),
        onRequestSnapshot: async () => {
          const targetFile = path.join(
            workspaceDir,
            "modules",
            "sample-http",
            "lab-0-raw-http-parser",
            "parser.mjs",
          );
          const content = fs.readFileSync(targetFile, "utf8");
          return buildTextDocumentSnapshot({
            file: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
            languageId: "javascript",
            text: content,
            cursorLine: 11,
            selectedRange: null,
            diagnostics: [
              {
                line: 11,
                severity: "error",
                source: "ts",
                message: "Cannot find name 'rawRequst'. Did you mean 'rawRequest'?",
              },
            ],
            lastTerminalLog: ringBuffer.getText(),
          });
        },
        onToolCall: async (msg) =>
          executeLayer2Tool(workspaceDir, msg.tool, msg.args),
      },
    );
    activeClients.push(client);
    client.start();

    await waitForCondition(() => client.isConnected());

    // 1. Server health reports VS Code connected
    const health = HealthResponseSchema.parse(
      await (await fetch(`${httpBaseUrl}/api/health`)).json(),
    );
    expect(health.vsCodeConnected).toBe(true);

    // 2. Launch Lab over REST -> WS -> download starter -> unpack -> open main file
    const launchRes = LaunchLabResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/labs/launch`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            moduleId: "sample-http",
            labId: "lab-0-raw-http-parser",
          }),
        })
      ).json(),
    );
    expect(launchRes.ok).toBe(true);
    expect(dockerTriggers).toHaveLength(0); // web lab, NOT network
    expect(openedFiles).toHaveLength(1);
    expect(openedFiles[0]).toContain("parser.mjs");

    // 3. Introduce typo into unpacked starter file & request live Layer 1 snapshot
    const parserPath = openedFiles[0]!;
    fs.writeFileSync(
      parserPath,
      fs.readFileSync(parserPath, "utf8").replace("void rawRequest;", "return rawRequst.split('\\r\\n');"),
      "utf8",
    );

    const snapRes = BridgeSnapshotResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/snapshot`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}` },
        })
      ).json(),
    );
    expect(snapRes.ok).toBe(true);
    expect(snapRes.snapshot?.codeSlice?.content).toContain("rawRequst");
    expect(snapRes.snapshot?.diagnostics[0]?.message).toContain("Did you mean 'rawRequest'?");
    expect(snapRes.snapshot?.lastTerminalLog).toContain("ReferenceError: rawRequst is not defined");

    // 4. Layer 2 TOOL_CALL over REST -> WS reads unpacked starter file safely
    const toolRes = BridgeToolCallResponseSchema.parse(
      await (
        await fetch(`${httpBaseUrl}/api/ws/tool`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            tool: "read_lines",
            args: {
              path: "modules/sample-http/lab-0-raw-http-parser/parser.mjs",
              startLine: 1,
              endLine: 20,
            },
          }),
        })
      ).json(),
    );
    expect(toolRes.ok).toBe(true);
    expect(toolRes.data).toContain("parseHttpRequest");
  });
});
