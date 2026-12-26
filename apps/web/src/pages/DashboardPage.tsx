import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  CheckSquare,
  ClipboardCheck,
  Flame,
  FlaskConical,
  GitBranch,
  Layers,
  Loader2,
  Map as MapIcon,
  MessageSquareText,
  ShieldCheck,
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
import { VoxelNodeCluster } from "../components/VoxelArtwork";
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
      <div className="voxel-card p-12 flex items-center justify-center gap-2.5 text-sm font-medium text-ink-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
        {t.dashboard.loadingPaths}
      </div>
    );
  }

  if (error) {
    return (
      <div className="voxel-card border-lava-coral-border bg-lava-coral-tint p-5 text-sm font-medium text-lava-coral-text">
        {error}
      </div>
    );
  }

  const activePathSummary = paths.find((p) => p.id === selectedPathId) ?? null;

  const remainingStats = progress
    ? [
        {
          label: t.dashboard.modulesLeft,
          value: progress.remaining.modules,
          Icon: BookOpen,
          chipClass:
            "bg-cube-blue-tint text-cube-blue-text border-cube-blue-border",
        },
        {
          label: t.dashboard.feynmanGates,
          value: progress.remaining.feynmanGates,
          Icon: MessageSquareText,
          chipClass:
            "bg-sunny-amber-tint text-sunny-amber-text border-sunny-amber-border",
        },
        {
          label: t.dashboard.labsLeft,
          value: progress.remaining.labs,
          Icon: FlaskConical,
          chipClass:
            "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border",
        },
        {
          label: t.dashboard.posttests,
          value: progress.remaining.posttests,
          Icon: ClipboardCheck,
          chipClass:
            "bg-lava-coral-tint text-lava-coral-text border-lava-coral-border",
        },
        {
          label: t.dashboard.capstones,
          value: progress.remaining.capstones,
          Icon: ShieldCheck,
          chipClass:
            "bg-voxel-violet-tint text-voxel-violet-text border-voxel-violet-border",
        },
      ]
    : [];

  return (
    <div className="space-y-6 voxel-enter">
      {/* Learning Path Switcher Card */}
      <section className="voxel-card p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <span className="voxel-eyebrow bg-voxel-green-tint text-voxel-green-text border border-voxel-green-border">
            <GitBranch className="h-3.5 w-3.5" />
            {t.dashboard.pathSwitcher}
          </span>

          <Link
            to="/warmup"
            className="voxel-btn-amber px-3.5 py-1.5 text-xs"
          >
            <Flame className="h-3.5 w-3.5" />
            {t.dashboard.startWarmup}
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {paths.map((item) => {
            const active = item.id === selectedPathId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectPath(item.id)}
                className={`rounded-control border-[1.5px] px-3.5 py-2.5 text-left transition-all ${
                  active
                    ? "border-voxel-green-deep bg-voxel-green-tint text-ink-primary shadow-[0_3px_0_var(--green-border)] -translate-y-0.5"
                    : "border-border-voxel bg-surface-subtle text-ink-primary hover:bg-surface-muted/70 shadow-[0_2px_0_var(--shadow-voxel)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-heading text-sm font-extrabold truncate">
                    {item.title}
                  </span>
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      active ? "bg-voxel-green" : "bg-border-voxel"
                    }`}
                  />
                </div>
                <div className="text-[11px] font-metric text-ink-secondary mt-1">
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

      {/* Command Center Progress Overview */}
      {progress && (
        <section className="voxel-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0 flex-1">
              <VoxelNodeCluster className="h-14 w-14 shrink-0 hidden sm:block" />
              <div className="space-y-1 min-w-0">
                <h1 className="font-heading text-2xl font-extrabold tracking-tight text-ink-primary">
                  {progress.title}
                </h1>
                {activePathSummary && (
                  <p className="text-sm text-ink-secondary max-w-2xl leading-relaxed">
                    {activePathSummary.description}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="flex items-baseline justify-end gap-1.5">
                <span className="font-heading text-3xl font-extrabold text-voxel-green-text font-metric">
                  {progress.percentDone}%
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  {t.dashboard.done}
                </span>
              </div>
              <div className="text-xs font-metric text-ink-muted">
                {progress.percentRemaining}% {t.dashboard.remaining}
              </div>
            </div>
          </div>

          <div className="voxel-progress-track h-3 w-full">
            <div
              className="h-full rounded-full bg-gradient-to-r from-voxel-green to-voxel-green-mint transition-all duration-300"
              style={{
                width: `${Math.min(100, Math.max(0, progress.percentDone))}%`,
              }}
            />
          </div>

          {/* Concrete Remaining KPI Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {remainingStats.map(({ label, value, Icon, chipClass }) => (
              <div
                key={label}
                className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle px-3.5 py-3 shadow-[0_2px_0_var(--shadow-voxel)] space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`h-7 w-7 rounded-badge border flex items-center justify-center ${chipClass}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-heading text-2xl font-extrabold font-metric text-ink-primary">
                    {value}
                  </span>
                </div>
                <div className="text-[11px] font-medium text-ink-secondary">
                  {label}
                </div>
              </div>
            ))}
          </div>

          {/* Milestone Breakdown */}
          {progress.milestones.length > 0 && (
            <div className="border-t border-border-voxel pt-4 space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-heading font-extrabold uppercase tracking-wider text-ink-secondary">
                <Layers className="h-3.5 w-3.5 text-cube-blue" />
                {t.dashboard.milestones}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {progress.milestones.map((m) => (
                  <div
                    key={m.milestoneId}
                    className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink-primary truncate">
                        {m.title}
                      </span>
                      <span className="font-metric text-xs font-bold text-cube-blue-text shrink-0">
                        {m.percentDone}%
                      </span>
                    </div>
                    <div className="voxel-progress-track h-2">
                      <div
                        className="h-full bg-cube-blue rounded-full transition-all"
                        style={{ width: `${m.percentDone}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-metric text-ink-muted">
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

      {/* Primary Workspace Tabs: Skill Map vs Completed Inventory */}
      {progress && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("skill_map")}
              className={`inline-flex items-center gap-2 rounded-control border-[1.5px] px-4 py-2 text-xs font-heading font-extrabold transition-all ${
                activeTab === "skill_map"
                  ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9] shadow-[0_3px_0_var(--green-deep)]"
                  : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              {t.dashboard.tabSkillMap}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("completed_inventory")}
              className={`inline-flex items-center gap-2 rounded-control border-[1.5px] px-4 py-2 text-xs font-heading font-extrabold transition-all ${
                activeTab === "completed_inventory"
                  ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9] shadow-[0_3px_0_var(--green-deep)]"
                  : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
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
