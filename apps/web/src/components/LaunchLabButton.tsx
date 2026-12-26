import { useState } from "react";
import { Play, Terminal, Wifi, WifiOff } from "lucide-react";
import type { Domain, LaunchLabRequest } from "@learnforge/shared";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

interface LaunchLabButtonProps {
  moduleId: string;
  labId: string;
  title: string;
  labRuntime: Domain;
}

const RUNTIME_LABELS: Record<Domain, string> = {
  web: "Local Web / Node Runtime",
  network: "Docker Compose Break-Fix Topology",
  ml: "Local Notebook / Colab Bridge",
};

export function LaunchLabButton({
  moduleId,
  labId,
  title,
  labRuntime,
}: LaunchLabButtonProps) {
  const { vsCodeConnected, refreshHealth } = useWorkspaceStatus();
  const [noticeOpen, setNoticeOpen] = useState(false);

  const launchPayload: LaunchLabRequest = { moduleId, labId };

  const handleClick = () => {
    void refreshHealth();
    setNoticeOpen((prev) => !prev);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors border ${
            vsCodeConnected
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25"
              : "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700/80"
          }`}
        >
          <Play className="h-3.5 w-3.5" />
          Launch Lab in VS Code
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono ${
              vsCodeConnected
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-slate-900 text-amber-300"
            }`}
          >
            {vsCodeConnected ? (
              <>
                <Wifi className="h-2.5 w-2.5" />
                Connected
              </>
            ) : (
              <>
                <WifiOff className="h-2.5 w-2.5" />
                Offline
              </>
            )}
          </span>
        </button>
      </div>

      {noticeOpen && (
        <div className="rounded-lg border border-slate-700/80 bg-slate-950/90 p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
              <Terminal className="h-3.5 w-3.5 text-sky-400" />
              {title}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {RUNTIME_LABELS[labRuntime]}
            </span>
          </div>

          <div className="font-mono text-[11px] text-slate-400 bg-slate-900 rounded px-2.5 py-1.5 border border-slate-800">
            workspace: modules/{launchPayload.moduleId}/{launchPayload.labId}/
          </div>

          {vsCodeConnected ? (
            <p className="text-emerald-300">
              VS Code Extension detected. Live{" "}
              <code className="font-mono">LAUNCH_LAB</code> dispatch activates
              with the Phase 3 WebSocket Hub.
            </p>
          ) : (
            <p className="text-amber-200/90 leading-relaxed">
              VS Code Extension is currently offline. Connect the thin{" "}
              <code className="font-mono text-amber-300">apps/vscode-ext</code>{" "}
              bridge (Phase 3) to automatically download{" "}
              <code className="font-mono">starter/</code> files
              {labRuntime === "network"
                ? " and run docker compose up -d"
                : ""}
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
