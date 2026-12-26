import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Play,
  Terminal,
  Wifi,
  WifiOff,
} from "lucide-react";
import type { Domain } from "@learnforge/shared";
import { apiClient } from "../api/client";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

interface LaunchLabButtonProps {
  moduleId: string;
  labId: string;
  title: string;
  labRuntime: Domain;
}

export function LaunchLabButton({
  moduleId,
  labId,
  title,
  labRuntime,
}: LaunchLabButtonProps) {
  const { t } = useI18n();
  const { vsCodeConnected, refreshHealth } = useWorkspaceStatus();
  const [launching, setLaunching] = useState(false);
  const [resultState, setResultState] = useState<
    | { kind: "success"; message: string }
    | { kind: "error"; message: string }
    | null
  >(null);

  const runtimeLabel = t.runtimeLabels[labRuntime];

  const handleLaunch = async () => {
    if (!vsCodeConnected || launching) {
      return;
    }

    setLaunching(true);
    setResultState(null);
    try {
      const res = await apiClient.launchLab({ moduleId, labId });
      if (res.ok) {
        setResultState({
          kind: "success",
          message: t.launchLab.openedMessage(
            moduleId,
            labId,
            labRuntime === "network",
          ),
        });
      } else {
        setResultState({
          kind: "error",
          message: res.error ?? t.launchLab.failedLaunch,
        });
        void refreshHealth();
      }
    } catch (err) {
      setResultState({
        kind: "error",
        message:
          err instanceof Error ? err.message : t.launchLab.failedDispatch,
      });
      void refreshHealth();
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleLaunch()}
          disabled={!vsCodeConnected || launching}
          title={
            vsCodeConnected
              ? t.launchLab.launchTooltip(title, runtimeLabel)
              : t.launchLab.offlineTooltip
          }
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors border ${
            vsCodeConnected
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60"
              : "bg-slate-900 border-slate-800 text-slate-400 opacity-75 cursor-not-allowed"
          }`}
        >
          {launching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {launching ? t.launchLab.launching : t.launchLab.launchButton}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono ${
              vsCodeConnected
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-slate-950 text-amber-300"
            }`}
          >
            {vsCodeConnected ? (
              <>
                <Wifi className="h-2.5 w-2.5" />
                {t.launchLab.connected}
              </>
            ) : (
              <>
                <WifiOff className="h-2.5 w-2.5" />
                {t.launchLab.offline}
              </>
            )}
          </span>
        </button>

        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
          <Terminal className="h-3 w-3 text-slate-500" />
          {runtimeLabel}
        </span>
      </div>

      {!vsCodeConnected && (
        <p className="text-[11px] text-amber-300/80">
          {t.launchLab.offlineHelperPrefix}{" "}
          <code className="font-mono">apps/vscode-ext</code>{" "}
          {t.launchLab.offlineHelperMid}{" "}
          <code className="font-mono">starter/</code>{" "}
          {t.launchLab.offlineHelperInto}{" "}
          <code className="font-mono">
            modules/{moduleId}/{labId}/
          </code>
          {labRuntime === "network" ? ` ${t.launchLab.offlineHelperDocker}` : ""}
          .
        </p>
      )}

      {resultState && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
            resultState.kind === "success"
              ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/30 text-rose-200"
          }`}
        >
          {resultState.kind === "success" ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
          )}
          <span>{resultState.message}</span>
        </div>
      )}
    </div>
  );
}
