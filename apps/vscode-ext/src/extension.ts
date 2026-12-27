import path from "node:path";
import * as vscode from "vscode";
import type { SnapshotPayload } from "@learnforge/shared";
import { handleLaunchLab } from "./labLauncher.js";
import { toPosixRelativePath } from "./pathSandbox.js";
import { TerminalRingBuffer } from "./ringBuffer.js";
import {
  buildEmptySnapshot,
  buildNotebookSnapshot,
  buildTextDocumentSnapshot,
  type NotebookOutputItemInput,
  type RawDiagnosticInput,
} from "./snapshot.js";
import { LAYER2_MAX_LINES, executeLayer2Tool } from "./tools.js";
import {
  ExtensionWsClient,
  type WsStatusChange,
} from "./wsClient.js";

const CONFIG_SECTION = "learnforge";

let activeWsClient: ExtensionWsClient | null = null;

function getWorkspacePath(): string | null {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
}

function readSettings(): {
  serverUrl: string;
  authToken: string;
  activeModule: string;
} {
  const cfg = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const serverUrl =
    cfg.get<string>("serverUrl")?.trim() || "ws://127.0.0.1:3000/ws";
  const configuredToken = cfg.get<string>("authToken")?.trim() || "";
  const envFallbackToken =
    process.env.LEARNFORGE_AUTH_TOKEN?.trim() ||
    process.env.APP_AUTH_TOKEN?.trim() ||
    "";
  const authToken = configuredToken || envFallbackToken;
  const activeModule = cfg.get<string>("activeModule")?.trim() || "";

  return { serverUrl, authToken, activeModule };
}

function toDisplayRelativeFile(
  fsPath: string,
  workspacePath: string | null,
): string {
  if (!workspacePath) {
    return path.basename(fsPath);
  }
  const rel = toPosixRelativePath(workspacePath, fsPath);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    return path.basename(fsPath);
  }
  return rel;
}

function collectLspDiagnostics(uri: vscode.Uri): RawDiagnosticInput[] {
  const rawDiagnostics = vscode.languages.getDiagnostics(uri);
  const mapped: RawDiagnosticInput[] = [];

  for (const diag of rawDiagnostics) {
    let severity: RawDiagnosticInput["severity"];
    if (diag.severity === vscode.DiagnosticSeverity.Error) {
      severity = "error";
    } else if (diag.severity === vscode.DiagnosticSeverity.Warning) {
      severity = "warning";
    } else if (diag.severity === vscode.DiagnosticSeverity.Information) {
      severity = "info";
    } else {
      severity = "hint";
    }

    mapped.push({
      line: diag.range.start.line + 1,
      severity,
      source: diag.source,
      message: diag.message,
    });
  }

  return mapped;
}

function extractNotebookOutputsForCell(
  cell: vscode.NotebookCell,
): NotebookOutputItemInput[] {
  const results: NotebookOutputItemInput[] = [];
  const allowedMimes = new Set<string>([
    "application/vnd.code.notebook.error",
    "application/vnd.code.notebook.stderr",
    "text/plain",
  ]);

  for (const output of cell.outputs) {
    for (const item of output.items) {
      const mime = item.mime.toLowerCase().trim();
      // Drop image/*, text/html, plotly, binary outputs before decoding
      if (!allowedMimes.has(mime)) {
        continue;
      }
      const dataText = Buffer.from(item.data).toString("utf8");
      results.push({ mime, dataText });
    }
  }

  return results;
}

function captureLayer1Snapshot(
  ringBuffer: TerminalRingBuffer,
): SnapshotPayload {
  const workspacePath = getWorkspacePath();
  const lastTerminalLog = ringBuffer.getText();

  // Jupyter .ipynb rule: when activeNotebookEditor is active, send ONLY active cell + plain-text error traceback
  const notebookEditor = vscode.window.activeNotebookEditor;
  if (notebookEditor && notebookEditor.notebook.cellCount > 0) {
    const rawIdx = notebookEditor.selections[0]?.start ?? 0;
    const cellIndex = Math.min(
      notebookEditor.notebook.cellCount - 1,
      Math.max(0, rawIdx),
    );
    const cell = notebookEditor.notebook.cellAt(cellIndex);
    const activeTextEditor = vscode.window.activeTextEditor;
    const isCursorInCell =
      activeTextEditor?.document.uri.toString() === cell.document.uri.toString();

    const cursorLine = isCursorInCell
      ? activeTextEditor.selection.active.line + 1
      : 1;
    const selectedRange: [number, number] | null =
      isCursorInCell && !activeTextEditor.selection.isEmpty
        ? [
            activeTextEditor.selection.start.line + 1,
            activeTextEditor.selection.end.line + 1,
          ]
        : null;

    return buildNotebookSnapshot({
      file: toDisplayRelativeFile(
        notebookEditor.notebook.uri.fsPath,
        workspacePath,
      ),
      cellIndex,
      languageId: cell.document.languageId,
      cellSource: cell.document.getText(),
      cursorLine,
      selectedRange,
      outputs: extractNotebookOutputsForCell(cell),
      diagnostics: collectLspDiagnostics(cell.document.uri),
      lastTerminalLog,
    });
  }

  const textEditor = vscode.window.activeTextEditor;
  if (textEditor) {
    const doc = textEditor.document;
    const cursorLine = textEditor.selection.active.line + 1;
    const selectedRange: [number, number] | null = !textEditor.selection.isEmpty
      ? [
          textEditor.selection.start.line + 1,
          textEditor.selection.end.line + 1,
        ]
      : null;

    return buildTextDocumentSnapshot({
      file: toDisplayRelativeFile(doc.uri.fsPath, workspacePath),
      languageId: doc.languageId,
      text: doc.getText(),
      cursorLine,
      selectedRange,
      diagnostics: collectLspDiagnostics(doc.uri),
      lastTerminalLog,
    });
  }

  return buildEmptySnapshot(lastTerminalLog);
}

function flattenDocumentSymbols(
  symbols: ReadonlyArray<vscode.DocumentSymbol>,
  depth = 0,
  out: string[] = [],
): string[] {
  for (const sym of symbols) {
    if (out.length >= LAYER2_MAX_LINES) {
      break;
    }
    const indent = "  ".repeat(depth);
    const kindName = vscode.SymbolKind[sym.kind] ?? "Symbol";
    const startLine = sym.range.start.line + 1;
    const endLine = sym.range.end.line + 1;
    out.push(`${indent}L${startLine}-L${endLine} [${kindName}] ${sym.name}`);
    if (sym.children && sym.children.length > 0) {
      flattenDocumentSymbols(sym.children, depth + 1, out);
    }
  }
  return out;
}

async function resolveLspFileOutline(absPath: string): Promise<string[] | null> {
  const uri = vscode.Uri.file(absPath);
  const rawSymbols = await vscode.commands.executeCommand<
    Array<vscode.DocumentSymbol | vscode.SymbolInformation> | undefined
  >("vscode.executeDocumentSymbolProvider", uri);

  if (!rawSymbols || rawSymbols.length === 0) {
    return null;
  }

  const first = rawSymbols[0];
  if (first && "range" in first && "selectionRange" in first) {
    return flattenDocumentSymbols(rawSymbols as vscode.DocumentSymbol[]);
  }

  return (rawSymbols as vscode.SymbolInformation[])
    .slice(0, LAYER2_MAX_LINES)
    .map((sym) => {
      const kindName = vscode.SymbolKind[sym.kind] ?? "Symbol";
      const line = sym.location.range.start.line + 1;
      return `L${line} [${kindName}] ${sym.name}`;
    });
}

function updateStatusBarItem(
  item: vscode.StatusBarItem,
  status: WsStatusChange,
  serverUrl: string,
): void {
  switch (status.state) {
    case "connected":
      item.text = "$(radio-tower) LearnForge: Connected";
      item.backgroundColor = undefined;
      item.tooltip = `Connected to ${serverUrl}\nClick for status or Alt+A to ask AI Tutor.`;
      break;
    case "connecting":
      item.text = "$(sync~spin) LearnForge: Connecting...";
      item.backgroundColor = undefined;
      item.tooltip = `Connecting to ${serverUrl}`;
      break;
    case "reconnecting": {
      const retrySec = status.nextRetryMs
        ? Math.max(1, Math.round(status.nextRetryMs / 1000))
        : 1;
      item.text = "$(debug-disconnect) LearnForge: Offline";
      item.backgroundColor = new vscode.ThemeColor(
        "statusBarItem.warningBackground",
      );
      item.tooltip = `LearnForge offline (${status.detail ?? "disconnected"}). Reconnecting in ~${retrySec}s...`;
      break;
    }
    case "auth_error":
      item.text = "$(error) LearnForge: Auth Failed";
      item.backgroundColor = new vscode.ThemeColor(
        "statusBarItem.errorBackground",
      );
      item.tooltip =
        "LearnForge server rejected auth token. Click to configure learnforge.authToken.";
      break;
    case "unconfigured":
      item.text = "$(key) LearnForge: Set Token";
      item.backgroundColor = new vscode.ThemeColor(
        "statusBarItem.warningBackground",
      );
      item.tooltip =
        "LearnForge auth token not configured. Click to set server URL and APP_AUTH_TOKEN.";
      break;
    case "disconnected":
      item.text = "$(debug-disconnect) LearnForge: Offline";
      item.backgroundColor = undefined;
      item.tooltip = "LearnForge bridge disconnected.";
      break;
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const ringBuffer = new TerminalRingBuffer(50);

  // Passive in-RAM terminal capture (zero network traffic until Pull-on-Ask)
  const activeExecutionStreams = new WeakMap<
    vscode.TerminalShellExecution,
    { chunks: string[]; done: Promise<void> }
  >();

  if (typeof vscode.window.onDidStartTerminalShellExecution === "function") {
    context.subscriptions.push(
      vscode.window.onDidStartTerminalShellExecution((event) => {
        const chunks: string[] = [];
        const done = (async () => {
          try {
            for await (const chunk of event.execution.read()) {
              chunks.push(chunk);
              if (chunks.length > 256) {
                chunks.splice(0, chunks.length - 128);
              }
            }
          } catch {
            // Stream closed or terminal disposed
          }
        })();
        activeExecutionStreams.set(event.execution, { chunks, done });
      }),
    );
  }

  if (typeof vscode.window.onDidEndTerminalShellExecution === "function") {
    context.subscriptions.push(
      vscode.window.onDidEndTerminalShellExecution(async (event) => {
        let output = "";
        const tracked = activeExecutionStreams.get(event.execution);
        if (tracked) {
          await Promise.race([
            tracked.done,
            new Promise<void>((resolve) => setTimeout(resolve, 250)),
          ]);
          output = tracked.chunks.join("");
          activeExecutionStreams.delete(event.execution);
        } else {
          // Fallback if start event was not fired before end event
          try {
            const chunks: string[] = [];
            for await (const chunk of event.execution.read()) {
              chunks.push(chunk);
            }
            output = chunks.join("");
          } catch {
            output = "";
          }
        }

        ringBuffer.recordExecution({
          commandLine: event.execution.commandLine.value,
          exitCode: event.exitCode,
          output,
        });
      }),
    );
  }

  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBarItem.command = "learnforge.showStatus";
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  const labTerminals = new Map<string, vscode.Terminal>();
  context.subscriptions.push(
    vscode.window.onDidCloseTerminal((closed) => {
      for (const [key, term] of labTerminals.entries()) {
        if (term === closed) {
          labTerminals.delete(key);
        }
      }
    }),
  );

  const initialSettings = readSettings();
  const wsClient = new ExtensionWsClient(
    {
      serverUrl: initialSettings.serverUrl,
      authToken: initialSettings.authToken,
      workspacePath: getWorkspacePath() ?? "",
      activeModule: initialSettings.activeModule || undefined,
    },
    {
      onStatusChange: (status) => {
        updateStatusBarItem(
          statusBarItem,
          status,
          wsClient.getConfig().serverUrl,
        );
      },
      onLaunchLab: async (msg) => {
        const cfg = wsClient.getConfig();
        const result = await handleLaunchLab(msg, {
          workspacePath: getWorkspacePath(),
          wsUrl: cfg.serverUrl,
          authToken: cfg.authToken,
          openFile: async (absPath) => {
            const uri = vscode.Uri.file(absPath);
            const openPromise = (async () => {
              if (absPath.toLowerCase().endsWith(".ipynb")) {
                const nbDoc = await vscode.workspace.openNotebookDocument(uri);
                await vscode.window.showNotebookDocument(nbDoc);
              } else {
                const doc = await vscode.workspace.openTextDocument(uri);
                await vscode.window.showTextDocument(doc, { preview: false });
              }
            })();

            // Opening a .ipynb notebook on cold start can activate the Jupyter
            // extension for >5s. Wait briefly to catch immediate errors, then
            // let VS Code finish rendering in the background so LAUNCH_ACK
            // does not time out after starter files are already written.
            const OPEN_FILE_ACK_GRACE_MS = 2_500;
            let settled = false;
            const trackedOpen = openPromise.then(
              () => {
                settled = true;
              },
              (err) => {
                if (settled) {
                  void vscode.window.showErrorMessage(
                    `LearnForge failed to open ${path.basename(absPath)}: ${
                      err instanceof Error ? err.message : String(err)
                    }`,
                  );
                  return;
                }
                settled = true;
                throw err;
              },
            );

            let graceTimer: NodeJS.Timeout | null = null;
            try {
              await Promise.race([
                trackedOpen,
                new Promise<void>((resolve) => {
                  graceTimer = setTimeout(() => {
                    settled = true;
                    resolve();
                  }, OPEN_FILE_ACK_GRACE_MS);
                }),
              ]);
            } finally {
              if (graceTimer) {
                clearTimeout(graceTimer);
              }
            }
          },
          startDockerCompose: async (labDir, labId) => {
            const existing = labTerminals.get(labId);
            const terminal =
              existing ??
              vscode.window.createTerminal({
                name: `LearnForge: ${labId}`,
                cwd: labDir,
              });
            labTerminals.set(labId, terminal);
            terminal.show(true);
            terminal.sendText("docker compose up -d", true);
          },
          onModuleActivated: (moduleId) => {
            wsClient.setActiveModule(moduleId);
          },
        });

        if (result.ok) {
          void vscode.window.showInformationMessage(
            `LearnForge launched ${msg.moduleId}/${msg.labId}${
              msg.labType === "network" ? " (starting docker compose up -d)" : ""
            }`,
          );
        } else {
          void vscode.window.showErrorMessage(
            `LearnForge failed to launch lab: ${result.error ?? "Unknown error"}`,
          );
        }

        return { ok: result.ok, error: result.error };
      },
      onRequestSnapshot: async () => captureLayer1Snapshot(ringBuffer),
      onToolCall: async (msg) => {
        const workspacePath = getWorkspacePath();
        if (!workspacePath) {
          return {
            ok: false,
            data: "No open workspace folder in VS Code",
          };
        }
        return executeLayer2Tool(workspacePath, msg.tool, msg.args, {
          symbolProvider: resolveLspFileOutline,
        });
      },
    },
  );

  activeWsClient = wsClient;
  context.subscriptions.push({
    dispose: () => {
      wsClient.dispose();
      if (activeWsClient === wsClient) {
        activeWsClient = null;
      }
    },
  });

  // Command: Alt+A (ASK_FROM_EDITOR)
  context.subscriptions.push(
    vscode.commands.registerCommand("learnforge.askFromEditor", async () => {
      if (!wsClient.isConnected()) {
        const action = await vscode.window.showWarningMessage(
          "LearnForge is currently offline. Configure or reconnect to ask the AI Tutor.",
          "Configure Connection",
          "Reconnect",
        );
        if (action === "Configure Connection") {
          await vscode.commands.executeCommand("learnforge.configureConnection");
        } else if (action === "Reconnect") {
          wsClient.reconnectNow();
        }
        return;
      }

      const prompt = await vscode.window.showInputBox({
        title: "LearnForge: Ask AI Tutor (Pull-on-Ask)",
        prompt:
          "Ask a focused question. Current Layer 1 surgical snapshot (±25 lines, LSP diagnostics, terminal log) will be attached.",
        placeHolder: "e.g. Why is my Content-Length header failing on UTF-8?",
        ignoreFocusOut: true,
      });

      const trimmed = prompt?.trim();
      if (!trimmed) {
        return;
      }

      const snapshot = captureLayer1Snapshot(ringBuffer);
      const sent = wsClient.sendAskFromEditor(trimmed, snapshot);
      if (sent) {
        const diagCount = snapshot.diagnostics.length;
        void vscode.window.showInformationMessage(
          `Sent question + Layer 1 snapshot (${snapshot.file ?? "no file"}, ${diagCount} diagnostic${diagCount === 1 ? "" : "s"}) to LearnForge Web Portal.`,
        );
      } else {
        void vscode.window.showErrorMessage(
          "Failed to send question: LearnForge WebSocket disconnected.",
        );
      }
    }),
  );

  // Command: Reconnect
  context.subscriptions.push(
    vscode.commands.registerCommand("learnforge.reconnect", () => {
      const next = readSettings();
      wsClient.updateConfig({
        serverUrl: next.serverUrl,
        authToken: next.authToken,
        workspacePath: getWorkspacePath() ?? "",
        activeModule: next.activeModule || undefined,
      });
    }),
  );

  // Command: Configure server URL & auth token (native InputBox only, zero Webview)
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "learnforge.configureConnection",
      async () => {
        const current = readSettings();
        const serverUrl = await vscode.window.showInputBox({
          title: "LearnForge Server WebSocket URL",
          prompt: "Enter LearnForge /ws endpoint (ws:// or wss://)",
          value: current.serverUrl,
          ignoreFocusOut: true,
        });
        if (serverUrl === undefined) {
          return;
        }

        const authToken = await vscode.window.showInputBox({
          title: "LearnForge APP_AUTH_TOKEN",
          prompt: "Enter your static APP_AUTH_TOKEN (stored in VS Code settings)",
          password: true,
          value: current.authToken,
          ignoreFocusOut: true,
        });
        if (authToken === undefined) {
          return;
        }

        const cfg = vscode.workspace.getConfiguration(CONFIG_SECTION);
        await cfg.update(
          "serverUrl",
          serverUrl.trim(),
          vscode.ConfigurationTarget.Global,
        );
        await cfg.update(
          "authToken",
          authToken.trim(),
          vscode.ConfigurationTarget.Global,
        );

        wsClient.updateConfig({
          serverUrl: serverUrl.trim(),
          authToken: authToken.trim(),
          workspacePath: getWorkspacePath() ?? "",
        });
      },
    ),
  );

  // Command: Status Bar Quick Pick
  context.subscriptions.push(
    vscode.commands.registerCommand("learnforge.showStatus", async () => {
      const state = wsClient.getState();
      const picks: Array<{ label: string; action: string }> = [
        {
          label: "$(comment-discussion) Ask AI Tutor from Editor (Alt+A)",
          action: "ask",
        },
        { label: "$(sync) Reconnect Now", action: "reconnect" },
        {
          label: "$(gear) Configure Server URL & Auth Token",
          action: "configure",
        },
      ];
      const choice = await vscode.window.showQuickPick(picks, {
        title: `LearnForge Hands Bridge (${state})`,
        placeHolder: `Server: ${wsClient.getConfig().serverUrl}`,
      });

      if (!choice) return;
      if (choice.action === "ask") {
        await vscode.commands.executeCommand("learnforge.askFromEditor");
      } else if (choice.action === "reconnect") {
        await vscode.commands.executeCommand("learnforge.reconnect");
      } else if (choice.action === "configure") {
        await vscode.commands.executeCommand("learnforge.configureConnection");
      }
    }),
  );

  // React to settings or workspace folder changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(CONFIG_SECTION)) {
        const updated = readSettings();
        wsClient.updateConfig({
          serverUrl: updated.serverUrl,
          authToken: updated.authToken,
          workspacePath: getWorkspacePath() ?? "",
          activeModule: updated.activeModule || undefined,
        });
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      wsClient.updateConfig({
        workspacePath: getWorkspacePath() ?? "",
      });
    }),
  );

  wsClient.start();
}

export function deactivate(): void {
  activeWsClient?.dispose();
  activeWsClient = null;
}
