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
          className={
            vsCodeConnected
              ? "voxel-btn-primary px-3.5 py-2 text-xs"
              : "voxel-btn-secondary px-3.5 py-2 text-xs opacity-70 cursor-not-allowed"
          }
        >
          {launching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {launching ? t.launchLab.launching : t.launchLab.launchButton}
          <span
            className={`inline-flex items-center gap-1 rounded-badge px-1.5 py-0.5 text-[10px] font-metric font-bold ${
              vsCodeConnected
                ? "bg-white/20 text-[#FFFDF9]"
                : "bg-sunny-amber-tint text-sunny-amber-text border border-sunny-amber-border"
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

        <span className="inline-flex items-center gap-1 font-metric text-[11px] text-ink-secondary">
          <Terminal className="h-3.5 w-3.5 text-ink-muted" />
          {runtimeLabel}
        </span>
      </div>

      {!vsCodeConnected && (
        <p className="text-[11px] text-sunny-amber-text leading-relaxed">
          {t.launchLab.offlineHelperPrefix}{" "}
          <code className="font-mono font-semibold">apps/vscode-ext</code>{" "}
          {t.launchLab.offlineHelperMid}{" "}
          <code className="font-mono font-semibold">starter/</code>{" "}
          {t.launchLab.offlineHelperInto}{" "}
          <code className="font-mono font-semibold">
            modules/{moduleId}/{labId}/
          </code>
          {labRuntime === "network" ? ` ${t.launchLab.offlineHelperDocker}` : ""}
          .
        </p>
      )}

      {resultState && (
        <div
          className={`rounded-control border-[1.5px] px-3 py-2 text-xs font-medium flex items-start gap-2 ${
            resultState.kind === "success"
              ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
              : "border-lava-coral-border bg-lava-coral-tint text-lava-coral-text"
          }`}
        >
          {resultState.kind === "success" ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          )}
          <span>{resultState.message}</span>
        </div>
      )}
    </div>
  );
}
