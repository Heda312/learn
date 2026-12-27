import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  UiWsMessageSchema,
  type ChatMode,
  type EditorAskEvent,
} from "@learnforge/shared";
import { apiClient } from "../api/client";

export interface TutorDrawerContextTarget {
  moduleId?: string;
  unitId?: string;
  title?: string;
}

interface WorkspaceStatusContextValue {
  vsCodeConnected: boolean;
  workspacePath: string | null;
  activeModule: string | null;
  lastAskFromEditor: EditorAskEvent | null;
  serverHealthy: boolean;
  lastCheckedAt: number | null;
  refreshHealth: () => Promise<void>;
  drawerOpen: boolean;
  drawerMode: ChatMode;
  drawerContext: TutorDrawerContextTarget;
  progressVersion: number;
  notifyProgressUpdated: () => void;
  openTutorDrawer: (options?: {
    mode?: ChatMode;
    moduleId?: string;
    unitId?: string;
    title?: string;
  }) => void;
  closeTutorDrawer: () => void;
  setDrawerMode: (mode: ChatMode) => void;
}

const WorkspaceStatusContext =
  createContext<WorkspaceStatusContextValue | null>(null);

function buildUiWsUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws/ui`;
}

export function WorkspaceStatusProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [vsCodeConnected, setVsCodeConnected] = useState(false);
  const [workspacePath, setWorkspacePath] = useState<string | null>(null);
  const [activeModule, setActiveModule] = useState<string | null>(null);
  const [lastAskFromEditor, setLastAskFromEditor] =
    useState<EditorAskEvent | null>(null);
  const [serverHealthy, setServerHealthy] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<ChatMode>("tutor");
  const [drawerContext, setDrawerContext] = useState<TutorDrawerContextTarget>(
    {},
  );
  const [progressVersion, setProgressVersion] = useState(0);

  const notifyProgressUpdated = useCallback(() => {
    setProgressVersion((prev) => prev + 1);
  }, []);

  const activeModuleRef = useRef<string | null>(null);
  activeModuleRef.current = activeModule;

  const refreshHealth = useCallback(async () => {
    try {
      const status = await apiClient.getWsStatus();
      setServerHealthy(true);
      setVsCodeConnected(status.connected);
      setWorkspacePath(status.workspacePath);
      setActiveModule(status.activeModule);
      if (status.lastAskFromEditor) {
        setLastAskFromEditor(status.lastAskFromEditor);
      }
      setLastCheckedAt(Date.now());
    } catch {
      try {
        const health = await apiClient.getHealth();
        setServerHealthy(health.ok);
        setVsCodeConnected(Boolean(health.vsCodeConnected));
        setLastCheckedAt(health.timestamp);
      } catch {
        setServerHealthy(false);
        setVsCodeConnected(false);
      }
    }
  }, []);

  // Live WebSocket subscription (/ws/ui) with exponential backoff auto-reconnect + fallback poll
  useEffect(() => {
    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer !== null) return;
      const delay = Math.min(15_000, 1_000 * Math.pow(2, attempt));
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connectUiWs();
      }, delay);
    };

    const connectUiWs = () => {
      if (cancelled) return;
      try {
        const ws = new WebSocket(buildUiWsUrl());
        socket = ws;

        ws.onopen = () => {
          attempt = 0;
          setServerHealthy(true);
        };

        ws.onmessage = (event) => {
          if (typeof event.data !== "string") return;
          try {
            const parsed = UiWsMessageSchema.safeParse(
              JSON.parse(event.data) as unknown,
            );
            if (!parsed.success) return;

            const msg = parsed.data;
            if (msg.type === "WS_STATUS") {
              setServerHealthy(true);
              setVsCodeConnected(msg.connected);
              setWorkspacePath(msg.workspacePath);
              setActiveModule(msg.activeModule);
              if (msg.lastAskFromEditor) {
                setLastAskFromEditor(msg.lastAskFromEditor);
              }
              setLastCheckedAt(msg.timestamp);
            } else if (msg.type === "EDITOR_ASK_RECEIVED") {
              setLastAskFromEditor(msg.event);
              setLastCheckedAt(msg.event.receivedAt);
              setDrawerMode("tutor");
              setDrawerContext((prev) => ({
                ...prev,
                moduleId:
                  prev.moduleId ?? activeModuleRef.current ?? undefined,
              }));
              setDrawerOpen(true);
            } else if (msg.type === "PROGRESS_UPDATED") {
              setProgressVersion((prev) => prev + 1);
            }
          } catch {
            // Ignore malformed JSON frames
          }
        };

        ws.onclose = () => {
          if (socket === ws) {
            socket = null;
          }
          scheduleReconnect();
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        scheduleReconnect();
      }
    };

    void refreshHealth();
    connectUiWs();

    const fallbackTimer = window.setInterval(() => {
      void refreshHealth();
    }, 30_000);

    return () => {
      cancelled = true;
      window.clearInterval(fallbackTimer);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket && socket.readyState <= WebSocket.OPEN) {
        socket.close();
      }
    };
  }, [refreshHealth]);

  const openTutorDrawer = useCallback(
    (options?: {
      mode?: ChatMode;
      moduleId?: string;
      unitId?: string;
      title?: string;
    }) => {
      if (options?.mode) {
        setDrawerMode(options.mode);
      }
      if (
        options?.moduleId !== undefined ||
        options?.unitId !== undefined ||
        options?.title !== undefined
      ) {
        setDrawerContext({
          moduleId: options.moduleId,
          unitId: options.unitId,
          title: options.title,
        });
      }
      setDrawerOpen(true);
    },
    [],
  );

  const closeTutorDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  const value = useMemo<WorkspaceStatusContextValue>(
    () => ({
      vsCodeConnected,
      workspacePath,
      activeModule,
      lastAskFromEditor,
      serverHealthy,
      lastCheckedAt,
      refreshHealth,
      drawerOpen,
      drawerMode,
      drawerContext,
      progressVersion,
      notifyProgressUpdated,
      openTutorDrawer,
      closeTutorDrawer,
      setDrawerMode,
    }),
    [
      vsCodeConnected,
      workspacePath,
      activeModule,
      lastAskFromEditor,
      serverHealthy,
      lastCheckedAt,
      refreshHealth,
      drawerOpen,
      drawerMode,
      drawerContext,
      progressVersion,
      notifyProgressUpdated,
      openTutorDrawer,
      closeTutorDrawer,
    ],
  );

  return (
    <WorkspaceStatusContext.Provider value={value}>
      {children}
    </WorkspaceStatusContext.Provider>
  );
}

export function useWorkspaceStatus(): WorkspaceStatusContextValue {
  const ctx = useContext(WorkspaceStatusContext);
  if (!ctx) {
    throw new Error(
      "useWorkspaceStatus must be used inside WorkspaceStatusProvider",
    );
  }
  return ctx;
}
