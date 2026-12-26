import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  Bot,
  FileWarning,
  Flame,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Terminal,
  Wifi,
  WifiOff,
} from "lucide-react";
import { apiClient } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";
import { ChatTutorDrawer } from "./ChatTutorDrawer";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function AppShell({ children }: { children: ReactNode }) {
  const { logout } = useAuth();
  const { t } = useI18n();
  const { vsCodeConnected, workspacePath, refreshHealth, openTutorDrawer } =
    useWorkspaceStatus();

  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const handleSync = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const result = await apiClient.syncCurriculum();
      setSyncNotice(
        t.shell.syncedNotice(result.pathsLoaded, result.modulesLoaded),
      );
      window.setTimeout(() => setSyncNotice(null), 4000);
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : t.shell.syncFailed);
    } finally {
      setSyncing(false);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
      isActive
        ? "bg-slate-800 text-slate-100 border border-slate-700"
        : "text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent"
    }`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-5">
            <NavLink
              to="/"
              className="flex items-center gap-2 text-slate-100 font-semibold tracking-tight"
            >
              <span className="h-7 w-7 rounded-md bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                <Terminal className="h-4 w-4" />
              </span>
              <span className="text-sm">{t.common.appName}</span>
            </NavLink>

            <nav className="hidden md:flex items-center gap-1">
              <NavLink to="/" end className={navLinkClass}>
                <LayoutDashboard className="h-3.5 w-3.5" />
                {t.shell.navDashboard}
              </NavLink>
              <NavLink to="/warmup" className={navLinkClass}>
                <Flame className="h-3.5 w-3.5" />
                {t.shell.navWarmup}
              </NavLink>
              <NavLink to="/mistakes" className={navLinkClass}>
                <FileWarning className="h-3.5 w-3.5" />
                {t.shell.navMistakes}
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {syncNotice && (
              <span className="hidden xl:inline-block rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-sky-300">
                {syncNotice}
              </span>
            )}

            <LanguageSwitcher />

            <button
              type="button"
              onClick={() => void refreshHealth()}
              title={
                vsCodeConnected
                  ? t.shell.vscodeConnectedTooltip(workspacePath)
                  : t.shell.vscodeOfflineTooltip
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-mono border transition-colors ${
                vsCodeConnected
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600"
              }`}
            >
              {vsCodeConnected ? (
                <Wifi className="h-3 w-3 text-emerald-400" />
              ) : (
                <WifiOff className="h-3 w-3 text-amber-400" />
              )}
              <span className="hidden sm:inline">
                VS Code:{" "}
                {vsCodeConnected
                  ? t.shell.vscodeConnected
                  : t.shell.vscodeOffline}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              title={t.shell.syncTooltip}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-slate-100 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              <span className="hidden lg:inline">{t.shell.syncLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => openTutorDrawer({ mode: "tutor" })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{t.shell.aiTutor}</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              title={t.shell.lockSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.shell.lockLabel}</span>
            </button>
          </div>
        </div>

        {/* Compact mobile navigation row */}
        <div className="md:hidden border-t border-slate-800/80 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <NavLink to="/" end className={navLinkClass}>
            <LayoutDashboard className="h-3.5 w-3.5" />
            {t.shell.navDashboard}
          </NavLink>
          <NavLink to="/warmup" className={navLinkClass}>
            <Flame className="h-3.5 w-3.5" />
            {t.shell.navWarmup}
          </NavLink>
          <NavLink to="/mistakes" className={navLinkClass}>
            <FileWarning className="h-3.5 w-3.5" />
            {t.shell.navMistakes}
          </NavLink>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 py-6">
        {children}
      </main>

      <ChatTutorDrawer />
    </div>
  );
}
