import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ChatMode } from "@learnforge/shared";
import { apiClient } from "../api/client";

export interface TutorDrawerContextTarget {
  moduleId?: string;
  unitId?: string;
  title?: string;
}

interface WorkspaceStatusContextValue {
  vsCodeConnected: boolean;
  serverHealthy: boolean;
  lastCheckedAt: number | null;
  refreshHealth: () => Promise<void>;
  drawerOpen: boolean;
  drawerMode: ChatMode;
  drawerContext: TutorDrawerContextTarget;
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

export function WorkspaceStatusProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [vsCodeConnected, setVsCodeConnected] = useState(false);
  const [serverHealthy, setServerHealthy] = useState(true);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<ChatMode>("tutor");
  const [drawerContext, setDrawerContext] = useState<TutorDrawerContextTarget>(
    {},
  );

  const refreshHealth = useCallback(async () => {
    try {
      const health = await apiClient.getHealth();
      setServerHealthy(health.ok);
      setVsCodeConnected(Boolean(health.vsCodeConnected));
      setLastCheckedAt(health.timestamp);
    } catch {
      setServerHealthy(false);
      setVsCodeConnected(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    const timer = window.setInterval(() => {
      void refreshHealth();
    }, 15_000);
    return () => window.clearInterval(timer);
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
      serverHealthy,
      lastCheckedAt,
      refreshHealth,
      drawerOpen,
      drawerMode,
      drawerContext,
      openTutorDrawer,
      closeTutorDrawer,
      setDrawerMode,
    }),
    [
      vsCodeConnected,
      serverHealthy,
      lastCheckedAt,
      refreshHealth,
      drawerOpen,
      drawerMode,
      drawerContext,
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
