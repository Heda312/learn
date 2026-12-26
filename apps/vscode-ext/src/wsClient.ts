import WebSocket, { type RawData } from "ws";
import {
  WsMessageSchema,
  type SnapshotPayload,
  type WsLaunchLabMessage,
  type WsMessage,
  type WsToolCallMessage,
} from "@learnforge/shared";

export type WsConnectionState =
  | "unconfigured"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "auth_error"
  | "disconnected";

export interface WsStatusChange {
  state: WsConnectionState;
  nextRetryMs?: number;
  detail?: string;
}

export interface ExtensionWsClientConfig {
  serverUrl: string;
  authToken: string;
  workspacePath: string;
  activeModule?: string;
  baseReconnectMs?: number;
  maxReconnectMs?: number;
}

export interface ExtensionWsClientHandlers {
  onStatusChange?: (status: WsStatusChange) => void;
  onLaunchLab: (
    msg: WsLaunchLabMessage,
  ) => Promise<{ ok: boolean; error?: string }>;
  onRequestSnapshot: () => Promise<SnapshotPayload>;
  onToolCall: (
    msg: WsToolCallMessage,
  ) => Promise<{ ok: boolean; data: string }>;
}

export function computeBackoffDelayMs(
  attempt: number,
  baseMs = 1_000,
  maxMs = 30_000,
  randomFn: () => number = Math.random,
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const raw = Math.min(maxMs, baseMs * Math.pow(2, safeAttempt));
  const jitterFactor = 0.8 + Math.min(1, Math.max(0, randomFn())) * 0.4;
  return Math.max(50, Math.round(raw * jitterFactor));
}

function rawToString(raw: RawData): string {
  if (typeof raw === "string") return raw;
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

export class ExtensionWsClient {
  private config: ExtensionWsClientConfig;
  private readonly handlers: ExtensionWsClientHandlers;
  private socket: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private disposed = false;
  private currentState: WsConnectionState = "disconnected";

  constructor(
    config: ExtensionWsClientConfig,
    handlers: ExtensionWsClientHandlers,
  ) {
    this.config = { ...config };
    this.handlers = handlers;
  }

  public getState(): WsConnectionState {
    return this.currentState;
  }

  public isConnected(): boolean {
    return (
      this.currentState === "connected" &&
      this.socket !== null &&
      this.socket.readyState === WebSocket.OPEN
    );
  }

  public getConfig(): Readonly<ExtensionWsClientConfig> {
    return this.config;
  }

  public start(): void {
    this.disposed = false;
    this.connect();
  }

  public updateConfig(next: Partial<ExtensionWsClientConfig>): void {
    this.config = { ...this.config, ...next };
    if (!this.disposed) {
      this.reconnectNow();
    }
  }

  public setActiveModule(moduleId: string | undefined): void {
    this.config = { ...this.config, activeModule: moduleId };
    if (this.isConnected()) {
      this.sendHello();
    }
  }

  public reconnectNow(): void {
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    this.closeCurrentSocket();
    if (!this.disposed) {
      this.connect();
    }
  }

  public sendAskFromEditor(prompt: string, snapshot: SnapshotPayload): boolean {
    if (!this.isConnected() || !this.socket) {
      return false;
    }
    const msg = WsMessageSchema.parse({
      type: "ASK_FROM_EDITOR",
      prompt,
      snapshot,
    });
    return this.sendMessage(msg);
  }

  public dispose(): void {
    this.disposed = true;
    this.clearReconnectTimer();
    this.closeCurrentSocket();
    this.emitStatus({ state: "disconnected" });
  }

  private connect(): void {
    if (this.disposed) {
      return;
    }

    this.clearReconnectTimer();

    const serverUrl = this.config.serverUrl.trim();
    const authToken = this.config.authToken.trim();

    if (!serverUrl || !authToken) {
      this.emitStatus({
        state: "unconfigured",
        detail: "Configure learnforge.serverUrl and learnforge.authToken",
      });
      return;
    }

    this.emitStatus({ state: "connecting" });

    let ws: WebSocket;
    try {
      ws = new WebSocket(serverUrl, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
    } catch (err) {
      this.scheduleReconnect(
        "reconnecting",
        err instanceof Error ? err.message : "Invalid WebSocket URL",
      );
      return;
    }

    this.socket = ws;
    let authRejected = false;

    ws.on("open", () => {
      if (this.socket !== ws || this.disposed) {
        ws.close();
        return;
      }
      this.reconnectAttempt = 0;
      this.sendHello();
      this.emitStatus({ state: "connected" });
    });

    ws.on("unexpected-response", (_req, res) => {
      if (this.socket !== ws) return;
      if (res.statusCode === 401 || res.statusCode === 403) {
        authRejected = true;
        this.scheduleReconnect(
          "auth_error",
          `Server rejected credentials (HTTP ${res.statusCode})`,
        );
      }
    });

    ws.on("message", (raw: RawData) => {
      if (this.socket !== ws || this.disposed) return;
      void this.handleIncomingMessage(raw);
    });

    ws.on("close", (code: number) => {
      if (this.socket !== ws) return;
      this.socket = null;
      if (this.disposed) {
        this.emitStatus({ state: "disconnected" });
        return;
      }
      if (code === 1008 || authRejected) {
        this.scheduleReconnect("auth_error", "Authentication rejected by server");
      } else {
        this.scheduleReconnect("reconnecting", `Connection closed (code ${code})`);
      }
    });

    ws.on("error", () => {
      // 'close' event always follows in ws; suppress unhandled error crash and never log secrets
      if (this.socket !== ws || this.disposed) return;
      if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        return;
      }
    });
  }

  private sendHello(): void {
    const workspacePath =
      this.config.workspacePath.trim().length > 0
        ? this.config.workspacePath
        : "(no-workspace-open)";
    const activeModule = this.config.activeModule?.trim();

    const hello = WsMessageSchema.parse({
      type: "HELLO",
      token: this.config.authToken,
      workspacePath,
      ...(activeModule ? { activeModule } : {}),
    });
    this.sendMessage(hello);
  }

  private async handleIncomingMessage(raw: RawData): Promise<void> {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawToString(raw)) as unknown;
    } catch {
      return;
    }

    const parsed = WsMessageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return;
    }

    const msg = parsed.data;
    switch (msg.type) {
      case "LAUNCH_LAB": {
        try {
          const result = await this.handlers.onLaunchLab(msg);
          this.sendMessage(
            WsMessageSchema.parse({
              type: "LAUNCH_ACK",
              requestId: msg.requestId,
              ok: result.ok,
              ...(result.error ? { error: result.error } : {}),
            }),
          );
        } catch (err) {
          this.sendMessage(
            WsMessageSchema.parse({
              type: "LAUNCH_ACK",
              requestId: msg.requestId,
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            }),
          );
        }
        break;
      }
      case "REQUEST_SNAPSHOT": {
        try {
          const payload = await this.handlers.onRequestSnapshot();
          this.sendMessage(
            WsMessageSchema.parse({
              type: "SNAPSHOT_RESPONSE",
              requestId: msg.requestId,
              payload,
            }),
          );
        } catch {
          // Do not crash socket loop on unexpected snapshot failure
        }
        break;
      }
      case "TOOL_CALL": {
        try {
          const result = await this.handlers.onToolCall(msg);
          this.sendMessage(
            WsMessageSchema.parse({
              type: "TOOL_RESULT",
              requestId: msg.requestId,
              ok: result.ok,
              data: result.data,
            }),
          );
        } catch (err) {
          this.sendMessage(
            WsMessageSchema.parse({
              type: "TOOL_RESULT",
              requestId: msg.requestId,
              ok: false,
              data: err instanceof Error ? err.message : String(err),
            }),
          );
        }
        break;
      }
      default:
        break;
    }
  }

  private sendMessage(message: WsMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private scheduleReconnect(
    state: "reconnecting" | "auth_error",
    detail?: string,
  ): void {
    if (this.disposed) return;
    if (this.reconnectTimer !== null) return;

    const baseMs = this.config.baseReconnectMs ?? 1_000;
    const maxMs = this.config.maxReconnectMs ?? 30_000;
    const delayMs = computeBackoffDelayMs(this.reconnectAttempt, baseMs, maxMs);
    this.reconnectAttempt += 1;

    this.emitStatus({
      state,
      nextRetryMs: delayMs,
      ...(detail ? { detail } : {}),
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private closeCurrentSocket(): void {
    if (!this.socket) return;
    const sock = this.socket;
    this.socket = null;
    try {
      if (sock.readyState <= WebSocket.OPEN) {
        sock.close(1000, "Client closing");
      }
    } catch {
      // Ignore close errors
    }
  }

  private emitStatus(status: WsStatusChange): void {
    this.currentState = status.state;
    this.handlers.onStatusChange?.(status);
  }
}
