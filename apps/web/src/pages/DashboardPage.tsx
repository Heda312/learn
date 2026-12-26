import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CheckSquare,
  Flame,
  GitBranch,
  Layers,
  Loader2,
  Map as MapIcon,
} from "lucide-react";
import type {
  LearningEventItem,
  PathProgressResponse,
  PathSummary,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { ActivityHeatmap } from "../components/ActivityHeatmap";
import { CompletedInventory } from "../components/CompletedInventory";
import { SkillMap } from "../components/SkillMap";
import { useI18n } from "../context/I18nContext";

type DashboardTab = "skill_map" | "completed_inventory";

export function DashboardPage() {
  const { locale, t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const [paths, setPaths] = useState<PathSummary[]>([]);
  const [selectedPathId, setSelectedPathId] = useState<string | null>(
    searchParams.get("path"),
  );
  const [progress, setProgress] = useState<PathProgressResponse | null>(null);
  const [timeline, setTimeline] = useState<LearningEventItem[]>([]);
  const [activeTab, setActiveTab] = useState<DashboardTab>("skill_map");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPathsAndTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [pathList, globalTimeline] = await Promise.all([
        apiClient.getPaths(locale),
        apiClient.getTimeline({ limit: 500 }),
      ]);
      setPaths(pathList.paths);
      setTimeline(globalTimeline.events);

      const paramPath = searchParams.get("path");
      const validParam = pathList.paths.find((p) => p.id === paramPath);
      const nextPathId = validParam?.id ?? pathList.paths[0]?.id ?? null;

      setSelectedPathId(nextPathId);
      if (nextPathId && nextPathId !== paramPath) {
        setSearchParams({ path: nextPathId }, { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.dashboard.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [locale, searchParams, setSearchParams, t.dashboard.loadFailed]);

  useEffect(() => {
    void loadPathsAndTimeline();
  }, [loadPathsAndTimeline]);

  useEffect(() => {
    if (!selectedPathId) {
      setProgress(null);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const nextProgress = await apiClient.getPathProgress(
          selectedPathId,
          locale,
        );
        if (!cancelled) {
          setProgress(nextProgress);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : t.dashboard.loadProgressFailed,
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedPathId, locale, t.dashboard.loadProgressFailed]);

  const handleSelectPath = (pathId: string) => {
    setSelectedPathId(pathId);
    setSearchParams({ path: pathId });
  };

  if (loading && paths.length === 0) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
        {t.dashboard.loadingPaths}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-5 text-sm text-rose-200">
        {error}
      </div>
    );
  }

  const activePathSummary = paths.find((p) => p.id === selectedPathId) ?? null;

  return (
    <div className="space-y-6">
      {/* Path Switcher */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
            <GitBranch className="h-3.5 w-3.5 text-sky-400" />
            {t.dashboard.pathSwitcher}
          </div>
          <Link
            to="/warmup"
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
          >
            <Flame className="h-3.5 w-3.5 text-amber-400" />
            {t.dashboard.startWarmup}
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {paths.map((item) => {
            const active = item.id === selectedPathId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPath(item.id)}
                className={`rounded-lg border px-3.5 py-2 text-left transition-colors ${
                  active
                    ? "border-sky-500/70 bg-sky-500/15 text-sky-100"
                    : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div className="text-xs font-semibold">{item.title}</div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                  {t.dashboard.modulesSummary(
                    item.completedModules,
                    item.totalModules,
                    item.percentDone,
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Progress Header (% done & concrete remaining counts) */}
      {progress && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl font-bold tracking-tight text-slate-100">
                {progress.title}
              </h1>
              {activePathSummary && (
                <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
                  {activePathSummary.description}
                </p>
              )}
            </div>

            <div className="text-right font-mono">
              <div className="text-2xl font-bold text-sky-300">
                {progress.percentDone}%
                <span className="text-xs font-normal text-slate-400 ml-1.5">
                  {t.dashboard.done}
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                {progress.percentRemaining}% {t.dashboard.remaining}
              </div>
            </div>
          </div>

          <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all"
              style={{
                width: `${Math.min(100, Math.max(0, progress.percentDone))}%`,
              }}
            />
          </div>

          {/* Concrete Remaining Counts */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { label: t.dashboard.modulesLeft, value: progress.remaining.modules },
              {
                label: t.dashboard.feynmanGates,
                value: progress.remaining.feynmanGates,
              },
              { label: t.dashboard.labsLeft, value: progress.remaining.labs },
              { label: t.dashboard.posttests, value: progress.remaining.posttests },
              { label: t.dashboard.capstones, value: progress.remaining.capstones },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5"
              >
                <div className="text-lg font-bold font-mono text-slate-100">
                  {stat.value}
                </div>
                <div className="text-[11px] text-slate-400">{stat.label}</div>
              </div>
            ))}
          </div>

          {/* Milestone Breakdown */}
          {progress.milestones.length > 0 && (
            <div className="border-t border-slate-800 pt-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                <Layers className="h-3.5 w-3.5" />
                {t.dashboard.milestones}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {progress.milestones.map((m) => (
                  <div
                    key={m.milestoneId}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-200 truncate">
                        {m.title}
                      </span>
                      <span className="font-mono text-sky-300 shrink-0">
                        {m.percentDone}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 rounded-full"
                        style={{ width: `${m.percentDone}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {t.dashboard.modulesCompleted(
                        m.completedModules,
                        m.totalModules,
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Main Dashboard Tabs: Skill Map vs Completed Inventory */}
      {progress && (
        <section className="space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
            <button
              type="button"
              onClick={() => setActiveTab("skill_map")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === "skill_map"
                  ? "bg-sky-500/15 text-sky-200 border border-sky-500/40"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-transparent"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              {t.dashboard.tabSkillMap}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("completed_inventory")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                activeTab === "completed_inventory"
                  ? "bg-emerald-500/15 text-emerald-200 border border-emerald-500/40"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-900 border border-transparent"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              {t.dashboard.tabCompletedInventory}
            </button>
          </div>

          {activeTab === "skill_map" ? (
            <SkillMap skillMap={progress.skillMap} edges={progress.edges} />
          ) : (
            <CompletedInventory
              skillMap={progress.skillMap}
              timeline={progress.timeline}
            />
          )}
        </section>
      )}

      {/* Activity Heatmap */}
      <ActivityHeatmap events={timeline} />
    </div>
  );
}
