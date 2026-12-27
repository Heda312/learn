import crypto from "node:crypto";
import WebSocket, { type RawData } from "ws";
import {
  BridgeSnapshotResponseSchema,
  BridgeToolCallResponseSchema,
  EditorAskEventSchema,
  LaunchLabResponseSchema,
  UiWsMessageSchema,
  WsBridgeStatusResponseSchema,
  WsMessageSchema,
  type BridgeSnapshotResponse,
  type BridgeToolCallResponse,
  type Domain,
  type EditorAskEvent,
  type LaunchLabResponse,
  type Layer2ToolArgs,
  type Layer2ToolName,
  type UiWsMessage,
  type WsBridgeStatusResponse,
  type WsLaunchAckMessage,
  type WsMessage,
  type WsSnapshotResponseMessage,
  type WsToolResultMessage,
} from "@learnforge/shared";
import { verifyAuthToken } from "../auth.js";

export const DEFAULT_WS_REQUEST_TIMEOUT_MS = 5_000;
export const DEFAULT_WS_LAUNCH_TIMEOUT_MS = 20_000;
export const DEFAULT_WS_HEARTBEAT_INTERVAL_MS = 25_000;

export interface WsHubOptions {
  authToken: string;
  requestTimeoutMs?: number;
  launchTimeoutMs?: number;
  heartbeatIntervalMs?: number;
}

interface ExtensionSession {
  socket: WebSocket;
  workspacePath: string | null;
  activeModule: string | null;
  connectedAt: number;
  isAlive: boolean;
  heartbeatTimer: NodeJS.Timeout | null;
}

type PendingRequest =
  | {
      kind: "LAUNCH_LAB";
      socket: WebSocket;
      timer: NodeJS.Timeout;
      resolve: (value: LaunchLabResponse) => void;
    }
  | {
      kind: "REQUEST_SNAPSHOT";
      socket: WebSocket;
      timer: NodeJS.Timeout;
      resolve: (value: BridgeSnapshotResponse) => void;
    }
  | {
      kind: "TOOL_CALL";
      socket: WebSocket;
      timer: NodeJS.Timeout;
      resolve: (value: BridgeToolCallResponse) => void;
    };

function rawDataToString(data: RawData): string {
  if (typeof data === "string") {
    return data;
  }
  if (Buffer.isBuffer(data)) {
    return data.toString("utf8");
  }
  if (Array.isArray(data)) {
    return Buffer.concat(data).toString("utf8");
  }
  return Buffer.from(data).toString("utf8");
}

export class WsHub {
  private readonly authToken: string;
  private readonly requestTimeoutMs: number;
  private readonly launchTimeoutMs: number;
  private readonly heartbeatIntervalMs: number;
  private session: ExtensionSession | null = null;
  private readonly uiSockets = new Set<WebSocket>();
  private readonly pendingRequests = new Map<string, PendingRequest>();
  private lastAskFromEditor: EditorAskEvent | null = null;

  constructor(options: WsHubOptions) {
    this.authToken = options.authToken;
    this.requestTimeoutMs =
      options.requestTimeoutMs ?? DEFAULT_WS_REQUEST_TIMEOUT_MS;
    this.launchTimeoutMs =
      options.launchTimeoutMs ?? DEFAULT_WS_LAUNCH_TIMEOUT_MS;
    this.heartbeatIntervalMs =
      options.heartbeatIntervalMs ?? DEFAULT_WS_HEARTBEAT_INTERVAL_MS;
  }

  public getRequestTimeoutMs(): number {
    return this.requestTimeoutMs;
  }

  public getLaunchTimeoutMs(): number {
    return this.launchTimeoutMs;
  }

  public isConnected(): boolean {
    return (
      this.session !== null && this.session.socket.readyState === WebSocket.OPEN
    );
  }

  public getStatus(): WsBridgeStatusResponse {
    const connected = this.isConnected();
    return WsBridgeStatusResponseSchema.parse({
      connected,
      workspacePath: connected ? (this.session?.workspacePath ?? null) : null,
      activeModule: connected ? (this.session?.activeModule ?? null) : null,
      connectedAt: connected ? (this.session?.connectedAt ?? null) : null,
      lastAskFromEditor: this.lastAskFromEditor,
    });
  }

  public attachExtensionSocket(socket: WebSocket): void {
    const previousSession = this.session;
    const previousSocket = previousSession?.socket ?? null;
    if (previousSession?.heartbeatTimer) {
      clearInterval(previousSession.heartbeatTimer);
      previousSession.heartbeatTimer = null;
    }
    if (previousSocket && previousSocket !== socket) {
      this.failPendingForSocket(
        previousSocket,
        "VS Code WebSocket replaced by a newer connection",
      );
    }

    const nextSession: ExtensionSession = {
      socket,
      workspacePath: null,
      activeModule: null,
      connectedAt: Date.now(),
      isAlive: true,
      heartbeatTimer: null,
    };
    this.session = nextSession;

    if (this.heartbeatIntervalMs > 0) {
      const timer = setInterval(() => {
        if (this.session !== nextSession) {
          clearInterval(timer);
          return;
        }
        if (socket.readyState !== WebSocket.OPEN) {
          return;
        }
        if (!nextSession.isAlive) {
          try {
            socket.terminate();
          } catch {
            // Ignore terminate errors on dead socket
          }
          return;
        }
        nextSession.isAlive = false;
        try {
          socket.ping();
        } catch {
          // Close/error handler will clean up
        }
      }, this.heartbeatIntervalMs);
      timer.unref?.();
      nextSession.heartbeatTimer = timer;
    }

    socket.on("pong", () => {
      if (this.session === nextSession) {
        nextSession.isAlive = true;
      }
    });

    if (
      previousSocket &&
      previousSocket !== socket &&
      previousSocket.readyState <= WebSocket.OPEN
    ) {
      try {
        previousSocket.close(1000, "Superseded by newer extension connection");
      } catch {
        // Ignore close errors on stale socket
      }
    }

    socket.on("message", (raw: RawData) => {
      if (this.session === nextSession) {
        nextSession.isAlive = true;
      }
      this.handleExtensionMessage(socket, raw);
    });

    const handleDisconnect = () => {
      if (nextSession.heartbeatTimer) {
        clearInterval(nextSession.heartbeatTimer);
        nextSession.heartbeatTimer = null;
      }
      this.failPendingForSocket(
        socket,
        "VS Code WebSocket disconnected before responding",
      );
      if (this.session?.socket === socket) {
        this.session = null;
        this.broadcastStatus();
      }
    };

    socket.on("close", handleDisconnect);
    socket.on("error", handleDisconnect);

    this.broadcastStatus();
  }

  public attachUiSocket(socket: WebSocket): void {
    this.uiSockets.add(socket);

    const removeSocket = () => {
      this.uiSockets.delete(socket);
    };

    socket.on("close", removeSocket);
    socket.on("error", removeSocket);

    this.sendUiMessage(socket, this.buildStatusMessage());
  }

  public broadcastProgressUpdated(moduleId?: string, unitId?: string): void {
    this.broadcastUiMessage(
      UiWsMessageSchema.parse({
        type: "PROGRESS_UPDATED",
        ...(moduleId ? { moduleId } : {}),
        ...(unitId ? { unitId } : {}),
        timestamp: Date.now(),
      }),
    );
  }

  public async launchLab(params: {
    moduleId: string;
    labId: string;
    labType: Domain;
    starterArchiveUrl: string;
  }): Promise<LaunchLabResponse> {
    const requestId = crypto.randomUUID();
    const socket = this.getActiveSocket();
    if (!socket) {
      return LaunchLabResponseSchema.parse({
        ok: false,
        requestId,
        error: "VS Code extension is offline",
      });
    }

    const outbound: WsMessage = WsMessageSchema.parse({
      type: "LAUNCH_LAB",
      requestId,
      moduleId: params.moduleId,
      labId: params.labId,
      labType: params.labType,
      starterArchiveUrl: params.starterArchiveUrl,
    });

    return new Promise<LaunchLabResponse>((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pendingRequests.delete(requestId)) return;
        resolve(
          LaunchLabResponseSchema.parse({
            ok: false,
            requestId,
            error: `Timed out after ${this.launchTimeoutMs}ms waiting for VS Code LAUNCH_ACK`,
          }),
        );
      }, this.launchTimeoutMs);

      this.pendingRequests.set(requestId, {
        kind: "LAUNCH_LAB",
        socket,
        timer,
        resolve,
      });

      if (!this.sendWsMessage(socket, outbound)) {
        clearTimeout(timer);
        this.pendingRequests.delete(requestId);
        resolve(
          LaunchLabResponseSchema.parse({
            ok: false,
            requestId,
            error: "Failed to transmit LAUNCH_LAB to VS Code extension",
          }),
        );
      }
    });
  }

  public async requestSnapshot(): Promise<BridgeSnapshotResponse> {
    const socket = this.getActiveSocket();
    if (!socket) {
      return BridgeSnapshotResponseSchema.parse({
        ok: false,
        requestId: null,
        connected: false,
        timedOut: false,
        snapshot: null,
        error: "VS Code extension is offline",
      });
    }

    const requestId = crypto.randomUUID();
    const outbound: WsMessage = WsMessageSchema.parse({
      type: "REQUEST_SNAPSHOT",
      requestId,
    });

    return new Promise<BridgeSnapshotResponse>((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pendingRequests.delete(requestId)) return;
        resolve(
          BridgeSnapshotResponseSchema.parse({
            ok: false,
            requestId,
            connected: this.isConnected(),
            timedOut: true,
            snapshot: null,
            error: `Timed out after ${this.requestTimeoutMs}ms waiting for VS Code snapshot`,
          }),
        );
      }, this.requestTimeoutMs);

      this.pendingRequests.set(requestId, {
        kind: "REQUEST_SNAPSHOT",
        socket,
        timer,
        resolve,
      });

      if (!this.sendWsMessage(socket, outbound)) {
        clearTimeout(timer);
        this.pendingRequests.delete(requestId);
        resolve(
          BridgeSnapshotResponseSchema.parse({
            ok: false,
            requestId,
            connected: false,
            timedOut: false,
            snapshot: null,
            error: "Failed to transmit REQUEST_SNAPSHOT to VS Code extension",
          }),
        );
      }
    });
  }

  public async callTool(
    tool: Layer2ToolName,
    args: Layer2ToolArgs = {},
  ): Promise<BridgeToolCallResponse> {
    const socket = this.getActiveSocket();
    if (!socket) {
      return BridgeToolCallResponseSchema.parse({
        ok: false,
        requestId: null,
        connected: false,
        timedOut: false,
        data: null,
        error: "VS Code extension is offline",
      });
    }

    const requestId = crypto.randomUUID();
    const outbound: WsMessage = WsMessageSchema.parse({
      type: "TOOL_CALL",
      requestId,
      tool,
      args,
    });

    return new Promise<BridgeToolCallResponse>((resolve) => {
      const timer = setTimeout(() => {
        if (!this.pendingRequests.delete(requestId)) return;
        resolve(
          BridgeToolCallResponseSchema.parse({
            ok: false,
            requestId,
            connected: this.isConnected(),
            timedOut: true,
            data: null,
            error: `Timed out after ${this.requestTimeoutMs}ms waiting for VS Code tool result`,
          }),
        );
      }, this.requestTimeoutMs);

      this.pendingRequests.set(requestId, {
        kind: "TOOL_CALL",
        socket,
        timer,
        resolve,
      });

      if (!this.sendWsMessage(socket, outbound)) {
        clearTimeout(timer);
        this.pendingRequests.delete(requestId);
        resolve(
          BridgeToolCallResponseSchema.parse({
            ok: false,
            requestId,
            connected: false,
            timedOut: false,
            data: null,
            error: "Failed to transmit TOOL_CALL to VS Code extension",
          }),
        );
      }
    });
  }

  public closeAll(): void {
    for (const [requestId, pending] of this.pendingRequests.entries()) {
      clearTimeout(pending.timer);
      this.pendingRequests.delete(requestId);
      this.resolvePendingError(pending, requestId, "Server shutting down");
    }

    if (this.session) {
      if (this.session.heartbeatTimer) {
        clearInterval(this.session.heartbeatTimer);
        this.session.heartbeatTimer = null;
      }
      const activeSocket = this.session.socket;
      this.session = null;
      try {
        activeSocket.close(1001, "Server shutting down");
      } catch {
        // Ignore close errors during shutdown
      }
    }

    for (const uiSocket of this.uiSockets) {
      try {
        uiSocket.close(1001, "Server shutting down");
      } catch {
        // Ignore close errors during shutdown
      }
    }
    this.uiSockets.clear();
  }

  private getActiveSocket(): WebSocket | null {
    if (
      this.session &&
      this.session.socket.readyState === WebSocket.OPEN
    ) {
      return this.session.socket;
    }
    return null;
  }

  private sendWsMessage(socket: WebSocket, message: WsMessage): boolean {
    if (socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  private sendUiMessage(socket: WebSocket, message: UiWsMessage): void {
    if (socket.readyState !== WebSocket.OPEN) {
      return;
    }
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // Ignore send errors on closing UI sockets
    }
  }

  private buildStatusMessage(): UiWsMessage {
    const status = this.getStatus();
    return UiWsMessageSchema.parse({
      type: "WS_STATUS",
      connected: status.connected,
      workspacePath: status.workspacePath,
      activeModule: status.activeModule,
      connectedAt: status.connectedAt,
      lastAskFromEditor: status.lastAskFromEditor,
      timestamp: Date.now(),
    });
  }

  private broadcastUiMessage(message: UiWsMessage): void {
    for (const uiSocket of this.uiSockets) {
      this.sendUiMessage(uiSocket, message);
    }
  }

  private broadcastStatus(): void {
    this.broadcastUiMessage(this.buildStatusMessage());
  }

  private handleExtensionMessage(socket: WebSocket, raw: RawData): void {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawDataToString(raw)) as unknown;
    } catch {
      return;
    }

    const parsed = WsMessageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return;
    }

    const msg = parsed.data;
    switch (msg.type) {
      case "HELLO": {
        if (!verifyAuthToken(msg.token, this.authToken)) {
          socket.close(1008, "Unauthorized");
          return;
        }
        if (this.session?.socket === socket) {
          this.session.workspacePath = msg.workspacePath;
          this.session.activeModule = msg.activeModule ?? null;
          this.broadcastStatus();
        }
        break;
      }
      case "LAUNCH_ACK": {
        this.resolveLaunchAck(msg);
        break;
      }
      case "SNAPSHOT_RESPONSE": {
        this.resolveSnapshotResponse(msg);
        break;
      }
      case "TOOL_RESULT": {
        this.resolveToolResult(msg);
        break;
      }
      case "ASK_FROM_EDITOR": {
        const event = EditorAskEventSchema.parse({
          id: crypto.randomUUID(),
          prompt: msg.prompt,
          snapshot: msg.snapshot,
          receivedAt: Date.now(),
        });
        this.lastAskFromEditor = event;
        this.broadcastUiMessage(
          UiWsMessageSchema.parse({
            type: "EDITOR_ASK_RECEIVED",
            event,
          }),
        );
        this.broadcastStatus();
        break;
      }
      default:
        break;
    }
  }

  private resolveLaunchAck(msg: WsLaunchAckMessage): void {
    const pending = this.pendingRequests.get(msg.requestId);
    if (!pending || pending.kind !== "LAUNCH_LAB") {
      return;
    }
    clearTimeout(pending.timer);
    this.pendingRequests.delete(msg.requestId);
    pending.resolve(
      LaunchLabResponseSchema.parse({
        ok: msg.ok,
        requestId: msg.requestId,
        ...(msg.error ? { error: msg.error } : {}),
      }),
    );
  }

  private resolveSnapshotResponse(msg: WsSnapshotResponseMessage): void {
    const pending = this.pendingRequests.get(msg.requestId);
    if (!pending || pending.kind !== "REQUEST_SNAPSHOT") {
      return;
    }
    clearTimeout(pending.timer);
    this.pendingRequests.delete(msg.requestId);
    pending.resolve(
      BridgeSnapshotResponseSchema.parse({
        ok: true,
        requestId: msg.requestId,
        connected: true,
        timedOut: false,
        snapshot: msg.payload,
      }),
    );
  }

  private resolveToolResult(msg: WsToolResultMessage): void {
    const pending = this.pendingRequests.get(msg.requestId);
    if (!pending || pending.kind !== "TOOL_CALL") {
      return;
    }
    clearTimeout(pending.timer);
    this.pendingRequests.delete(msg.requestId);
    pending.resolve(
      BridgeToolCallResponseSchema.parse({
        ok: msg.ok,
        requestId: msg.requestId,
        connected: true,
        timedOut: false,
        data: msg.data,
        ...(!msg.ok ? { error: msg.data } : {}),
      }),
    );
  }

  private failPendingForSocket(socket: WebSocket, reason: string): void {
    for (const [requestId, pending] of this.pendingRequests.entries()) {
      if (pending.socket !== socket) {
        continue;
      }
      clearTimeout(pending.timer);
      this.pendingRequests.delete(requestId);
      this.resolvePendingError(pending, requestId, reason);
    }
  }

  private resolvePendingError(
    pending: PendingRequest,
    requestId: string,
    error: string,
  ): void {
    switch (pending.kind) {
      case "LAUNCH_LAB":
        pending.resolve(
          LaunchLabResponseSchema.parse({
            ok: false,
            requestId,
            error,
          }),
        );
        break;
      case "REQUEST_SNAPSHOT":
        pending.resolve(
          BridgeSnapshotResponseSchema.parse({
            ok: false,
            requestId,
            connected: false,
            timedOut: false,
            snapshot: null,
            error,
          }),
        );
        break;
      case "TOOL_CALL":
        pending.resolve(
          BridgeToolCallResponseSchema.parse({
            ok: false,
            requestId,
            connected: false,
            timedOut: false,
            data: null,
            error,
          }),
        );
        break;
    }
  }
}
