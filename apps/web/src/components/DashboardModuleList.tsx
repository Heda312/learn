import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Layers,
  Lock,
  Pencil,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import type {
  DashboardModuleSummary,
  MilestoneProgress,
  ModuleChildSummary,
  SkillNodeState,
  UnitStatus,
} from "@learnforge/shared";
import { useI18n } from "../context/I18nContext";
import { DifficultyBadge } from "./DifficultyBadge";

interface DashboardModuleListProps {
  milestones: ReadonlyArray<MilestoneProgress>;
}

const STATE_STYLES: Record<SkillNodeState, string> = {
  locked:
    "border-border-voxel bg-surface-muted text-ink-secondary",
  in_progress:
    "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text",
  passed:
    "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text",
  mastered:
    "border-voxel-violet-border bg-voxel-violet-tint text-voxel-violet-text",
};

const CHILD_STATUS_STYLES: Record<UnitStatus, string> = {
  in_progress:
    "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text",
  passed:
    "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text",
  skipped:
    "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text",
  mastered:
    "border-voxel-violet-border bg-voxel-violet-tint text-voxel-violet-text",
};

function isChildDone(status: UnitStatus | null): boolean {
  return status === "passed" || status === "skipped" || status === "mastered";
}

function getChildLink(moduleId: string, child: ModuleChildSummary): string {
  const encodedModule = encodeURIComponent(moduleId);
  switch (child.type) {
    case "pretest":
      return `/modules/${encodedModule}/assessments/pretest`;
    case "posttest":
      return `/modules/${encodedModule}/assessments/posttest`;
    case "feynman":
      return `/modules/${encodedModule}?lesson=${encodeURIComponent(child.id)}#theory`;
    case "lab":
    case "capstone":
      return `/modules/${encodedModule}#${encodeURIComponent(child.id)}`;
  }
}

function ChildTypeIcon({ type }: { type: ModuleChildSummary["type"] }) {
  switch (type) {
    case "pretest":
      return <ClipboardCheck className="h-3.5 w-3.5 text-cube-blue shrink-0" />;
    case "feynman":
      return <BookOpen className="h-3.5 w-3.5 text-sunny-amber shrink-0" />;
    case "lab":
      return <FlaskConical className="h-3.5 w-3.5 text-voxel-green shrink-0" />;
    case "posttest":
      return <Wrench className="h-3.5 w-3.5 text-voxel-green shrink-0" />;
    case "capstone":
      return <ShieldCheck className="h-3.5 w-3.5 text-voxel-violet shrink-0" />;
  }
}

function ModuleRow({
  mod,
  expanded,
  onToggle,
}: {
  mod: DashboardModuleSummary;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  const completedChildren = mod.children.filter((c) =>
    isChildDone(c.status),
  ).length;
  const clampedPercent = Math.min(100, Math.max(0, mod.percentDone));

  return (
    <div className="rounded-control border-[1.5px] border-border-voxel bg-surface shadow-[0_2px_0_var(--shadow-voxel)] overflow-hidden transition-colors hover:border-voxel-green-border">
      {/* Main Clickable Module Row */}
      <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={
              expanded
                ? t.dashboard.collapseModuleAria(mod.title)
                : t.dashboard.expandModuleAria(mod.title)
            }
            className="mt-0.5 h-7 w-7 rounded-badge border-[1.5px] border-border-voxel bg-surface-subtle hover:bg-surface-muted flex items-center justify-center text-ink-secondary shrink-0 transition-colors"
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          <Link
            to={`/modules/${encodeURIComponent(mod.moduleId)}`}
            className="min-w-0 flex-1 group block"
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-metric mb-1">
              <span className="rounded-badge border border-cube-blue-border bg-cube-blue-tint px-1.5 py-0.5 font-bold uppercase text-cube-blue-text">
                {t.domains.short[mod.domain]}
              </span>
              <DifficultyBadge difficulty={mod.difficulty} />
              <span
                className={`rounded-badge border px-1.5 py-0.5 font-bold ${STATE_STYLES[mod.state]}`}
              >
                {t.skillStates[mod.state]}
              </span>
              <span className="inline-flex items-center gap-1 text-ink-muted">
                <Clock className="h-3 w-3" />
                {t.modulePage.hoursShort(mod.estimatedHours)}
              </span>
              {mod.source !== "git" && (
                <span className="rounded-badge border border-sunny-amber-border bg-sunny-amber-tint px-1.5 py-0.5 font-bold text-sunny-amber-text">
                  {mod.source === "custom"
                    ? t.dashboard.customBadge
                    : t.dashboard.editedBadge}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <h3 className="font-heading text-sm sm:text-base font-extrabold text-ink-primary group-hover:text-voxel-green-text transition-colors truncate">
                {mod.title}
              </h3>
              <ArrowRight className="h-3.5 w-3.5 text-ink-muted group-hover:text-voxel-green-text group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>

            {mod.state === "locked" && mod.prerequisites.length > 0 && (
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-metric text-ink-muted">
                <Lock className="h-3 w-3 shrink-0" />
                <span>
                  {t.dashboard.prereqHint(mod.prerequisites.join(", "))}
                </span>
              </div>
            )}
          </Link>
        </div>

        {/* Right Progress & Quick Actions */}
        <div className="flex items-center gap-3 pl-9 sm:pl-0 shrink-0">
          <div className="w-28 sm:w-32 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-metric">
              <span className="font-bold text-voxel-green-text">
                {mod.percentDone}%
              </span>
              <span className="text-ink-muted">
                {completedChildren}/{mod.children.length}
              </span>
            </div>
            <div className="voxel-progress-track h-2 w-full">
              <div
                className="h-full rounded-full bg-gradient-to-r from-voxel-green to-voxel-green-mint transition-[width] duration-300"
                style={{ width: `${clampedPercent}%` }}
              />
            </div>
          </div>

          <Link
            to={`/modules/${encodeURIComponent(mod.moduleId)}`}
            className="voxel-btn-secondary px-2.5 py-1.5 text-[11px] shrink-0"
          >
            {t.dashboard.openModule}
          </Link>
        </div>
      </div>

      {/* Expandable Children ("Turunannya") */}
      {expanded && mod.children.length > 0 && (
        <div className="border-t border-border-voxel bg-surface-subtle/80 px-3.5 sm:px-4 py-3">
          <div className="pl-3 sm:pl-5 border-l-2 border-border-voxel space-y-1.5">
            {mod.children.map((child) => {
              const done = isChildDone(child.status);
              return (
                <Link
                  key={`${child.type}:${child.id}`}
                  to={getChildLink(mod.moduleId, child)}
                  className="flex items-center justify-between gap-2.5 rounded-badge border border-transparent hover:border-border-voxel hover:bg-surface px-2.5 py-1.5 transition-colors group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-voxel-green shrink-0" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 text-border-voxel shrink-0" />
                    )}
                    <ChildTypeIcon type={child.type} />
                    <span className="text-[10px] font-metric font-bold uppercase tracking-wide text-ink-muted shrink-0">
                      {t.dashboard.childTypes[child.type]}
                    </span>
                    <span className="text-xs font-semibold text-ink-primary group-hover:text-voxel-green-text truncate">
                      {child.title}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {child.score !== null && child.score !== undefined && (
                      <span className="text-[10px] font-metric font-bold text-cube-blue-text">
                        {child.score}%
                      </span>
                    )}
                    <span
                      className={`rounded-badge border px-1.5 py-0.5 text-[10px] font-metric font-semibold ${
                        child.status
                          ? CHILD_STATUS_STYLES[child.status]
                          : "border-border-voxel bg-surface text-ink-muted"
                      }`}
                    >
                      {child.status
                        ? t.unitStatuses[child.status]
                        : t.unitStatuses.notStarted}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function DashboardModuleList({ milestones }: DashboardModuleListProps) {
  const { t } = useI18n();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const allModuleIds = useMemo(() => {
    const ids: string[] = [];
    for (const m of milestones) {
      for (const mod of m.modules) {
        ids.push(mod.moduleId);
      }
    }
    return ids;
  }, [milestones]);

  const allExpanded =
    allModuleIds.length > 0 &&
    allModuleIds.every((id) => expandedIds.has(id));

  const toggleOne = (moduleId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(moduleId)) {
        next.delete(moduleId);
      } else {
        next.add(moduleId);
      }
      return next;
    });
  };

  const toggleAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(allModuleIds));
    }
  };

  if (milestones.length === 0) {
    return null;
  }

  return (
    <section className="voxel-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-border-voxel pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-badge bg-cube-blue-tint border border-cube-blue-border flex items-center justify-center text-cube-blue-text">
              <Layers className="h-4 w-4" />
            </span>
            <h2 className="font-heading text-lg font-extrabold text-ink-primary">
              {t.dashboard.modulesOutlineHeading}
            </h2>
          </div>
          <p className="text-xs text-ink-secondary">
            {t.dashboard.modulesOutlineSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allModuleIds.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              className="voxel-btn-secondary px-3 py-1.5 text-xs"
            >
              {allExpanded
                ? t.dashboard.collapseAll
                : t.dashboard.expandAll}
            </button>
          )}
          <Link
            to="/editor?tab=modules"
            className="voxel-btn-secondary px-3 py-1.5 text-xs"
          >
            <Pencil className="h-3.5 w-3.5 text-voxel-green" />
            {t.dashboard.manageModules}
          </Link>
        </div>
      </div>

      <div className="space-y-5">
        {milestones.map((milestone, idx) => {
          const milestonePct = Math.min(100, Math.max(0, milestone.percentDone));
          return (
            <div
              key={milestone.milestoneId}
              className="rounded-card border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-3.5"
            >
              {/* Milestone Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="h-6 w-6 rounded-badge border border-cube-blue-border bg-cube-blue-tint text-[11px] font-metric font-extrabold text-cube-blue-text flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-heading text-sm font-extrabold text-ink-primary truncate">
                      {milestone.title}
                    </div>
                    <div className="text-[11px] font-metric text-ink-muted">
                      {t.dashboard.modulesCompleted(
                        milestone.completedModules,
                        milestone.totalModules,
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="w-24 voxel-progress-track h-2 hidden sm:block">
                    <div
                      className="h-full rounded-full bg-cube-blue transition-[width] duration-300"
                      style={{ width: `${milestonePct}%` }}
                    />
                  </div>
                  <span className="font-metric text-xs font-extrabold text-cube-blue-text">
                    {milestone.percentDone}%
                  </span>
                </div>
              </div>

              {/* Modules inside Milestone */}
              {milestone.modules.length > 0 ? (
                <div className="space-y-2.5">
                  {milestone.modules.map((mod) => (
                    <ModuleRow
                      key={mod.moduleId}
                      mod={mod}
                      expanded={expandedIds.has(mod.moduleId)}
                      onToggle={() => toggleOne(mod.moduleId)}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-control border border-dashed border-border-voxel bg-surface p-4 text-xs text-ink-muted flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t.dashboard.noModulesInMilestone}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
