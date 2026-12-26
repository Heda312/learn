import { useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  Bot,
  Box,
  FileUp,
  FileWarning,
  Flame,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  Wifi,
  WifiOff,
} from "lucide-react";
import { apiClient } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";
import { ChatTutorDrawer } from "./ChatTutorDrawer";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";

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

  const sidebarNavClass = ({ isActive }: { isActive: boolean }) =>
    `w-full flex items-center gap-2.5 rounded-control px-3 py-2 text-xs font-semibold border-[1.5px] transition-all ${
      isActive
        ? "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border shadow-[0_2px_0_var(--green-border)]"
        : "border-transparent text-ink-secondary hover:text-ink-primary hover:bg-surface-muted/70"
    }`;

  const mobileNavClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold border-[1.5px] shrink-0 transition-all ${
      isActive
        ? "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border shadow-[0_2px_0_var(--green-border)]"
        : "border-transparent text-ink-secondary hover:text-ink-primary hover:bg-surface-muted/70"
    }`;

  return (
    <div className="min-h-screen voxel-canvas-bg text-ink-primary flex flex-col">
      {/* Top Command Bar */}
      <header className="sticky top-0 z-30 border-b-[1.5px] border-border-voxel bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand Block */}
          <div className="flex items-center gap-3 min-w-0">
            <NavLink
              to="/"
              className="flex items-center gap-2.5 text-ink-primary group"
            >
              <span className="h-9 w-9 rounded-control bg-voxel-green border-[1.5px] border-voxel-green-deep shadow-[0_2px_0_var(--green-deep)] flex items-center justify-center text-[#FFFDF9] transition-transform group-hover:-translate-y-0.5">
                <Box className="h-5 w-5" />
              </span>
              <div className="leading-none">
                <div className="font-heading text-base font-extrabold tracking-tight text-ink-primary">
                  {t.common.appName}
                </div>
                <div className="text-[10px] font-metric uppercase tracking-wider text-ink-secondary mt-0.5 hidden sm:block">
                  {t.shell.workbenchBadge}
                </div>
              </div>
            </NavLink>
          </div>

          {/* Right Controls — Single VS Code status indicator */}
          <div className="flex items-center gap-2">
            {syncNotice && (
              <span className="hidden xl:inline-flex items-center rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2.5 py-1 text-[11px] font-semibold text-cube-blue-text">
                {syncNotice}
              </span>
            )}

            <button
              type="button"
              onClick={() => void refreshHealth()}
              title={
                vsCodeConnected
                  ? t.shell.vscodeConnectedTooltip(workspacePath)
                  : t.shell.vscodeOfflineTooltip
              }
              className={`inline-flex items-center gap-1.5 rounded-badge px-2.5 py-1.5 text-[11px] font-metric font-semibold border-[1.5px] transition-all ${
                vsCodeConnected
                  ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                  : "border-border-voxel bg-surface-subtle text-ink-secondary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
              }`}
            >
              {vsCodeConnected ? (
                <Wifi className="h-3.5 w-3.5 text-voxel-green" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-sunny-amber" />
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
              className="voxel-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`}
              />
              <span className="hidden md:inline">{t.shell.syncLabel}</span>
            </button>

            <ThemeToggle />
            <LanguageSwitcher />

            <button
              type="button"
              onClick={() => openTutorDrawer({ mode: "tutor" })}
              className="voxel-btn-primary px-3 py-1.5 text-xs"
            >
              <Bot className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.shell.aiTutor}</span>
            </button>

            <button
              type="button"
              onClick={() => void logout()}
              title={t.shell.lockSession}
              aria-label={t.shell.lockSession}
              className="voxel-btn-secondary px-2.5 py-1.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">{t.shell.lockLabel}</span>
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Navigation Bar */}
        <div className="lg:hidden border-t border-border-voxel bg-surface-subtle/90 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <NavLink to="/" end className={mobileNavClass}>
            <LayoutDashboard className="h-3.5 w-3.5" />
            {t.shell.navDashboard}
          </NavLink>
          <NavLink to="/warmup" className={mobileNavClass}>
            <Flame className="h-3.5 w-3.5" />
            {t.shell.navWarmup}
          </NavLink>
          <NavLink to="/mistakes" className={mobileNavClass}>
            <FileWarning className="h-3.5 w-3.5" />
            {t.shell.navMistakes}
          </NavLink>
          <NavLink to="/questions" className={mobileNavClass}>
            <FileUp className="h-3.5 w-3.5" />
            {t.shell.navQuestions}
          </NavLink>
          <NavLink to="/settings" className={mobileNavClass}>
            <Settings className="h-3.5 w-3.5" />
            {t.shell.navSettings}
          </NavLink>
        </div>
      </header>

      {/* Main Command Center Grid (Sticky Left Navigation + Workspace Content) */}
      <div className="flex-1 mx-auto w-full max-w-[1280px] px-4 sm:px-6 py-6 flex items-start gap-6">
        <aside className="hidden lg:flex w-56 shrink-0 flex-col gap-4 lg:sticky lg:top-24">
          <div className="voxel-card p-3 space-y-2">
            <div className="px-2 pt-0.5 text-[10px] font-heading font-extrabold uppercase tracking-wider text-ink-muted">
              {t.shell.navigationHeading}
            </div>
            <nav className="space-y-1">
              <NavLink to="/" end className={sidebarNavClass}>
                <LayoutDashboard className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.shell.navDashboard}</span>
              </NavLink>
              <NavLink to="/warmup" className={sidebarNavClass}>
                <Flame className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.shell.navWarmup}</span>
              </NavLink>
              <NavLink to="/mistakes" className={sidebarNavClass}>
                <FileWarning className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.shell.navMistakes}</span>
              </NavLink>
              <NavLink to="/questions" className={sidebarNavClass}>
                <FileUp className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.shell.navQuestions}</span>
              </NavLink>
              <NavLink to="/settings" className={sidebarNavClass}>
                <Settings className="h-4 w-4 shrink-0" />
                <span className="truncate">{t.shell.navSettings}</span>
              </NavLink>
            </nav>
          </div>
        </aside>

        <main className="flex-1 min-w-0">{children}</main>
      </div>

      <ChatTutorDrawer />
    </div>
  );
}
