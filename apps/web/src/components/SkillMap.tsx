import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import { CheckCircle2, CircleDot, Lock, ShieldCheck } from "lucide-react";
import type {
  Domain,
  SkillMapEdge,
  SkillMapNode,
  SkillNodeState,
} from "@learnforge/shared";
import { useI18n } from "../context/I18nContext";
import { useTheme } from "../context/ThemeContext";
import {
  buildSkillMapLayout,
  countSkillMapDifficulties,
  type SkillFlowNode,
  type SkillMapDifficultyFilter,
} from "../lib/skillMapLayout";
import { getSkillMapThemePalette } from "../lib/theme";
import {
  DIFFICULTY_ACTIVE_FILTER_STYLES,
  DIFFICULTY_ORDER,
  DIFFICULTY_RING_STYLES,
  DifficultyBadge,
  DifficultyBars,
} from "./DifficultyBadge";

const STATE_STYLES: Record<
  SkillNodeState,
  {
    card: string;
    badge: string;
    bar: string;
  }
> = {
  locked: {
    card: "border-border-voxel bg-surface-subtle text-ink-secondary shadow-[0_3px_0_var(--shadow-voxel)] hover:border-ink-muted",
    badge: "bg-surface-muted text-ink-secondary border-border-voxel",
    bar: "bg-ink-muted/60",
  },
  in_progress: {
    card: "border-cube-blue bg-surface text-ink-primary shadow-[0_3px_0_var(--cube-blue-border)] hover:-translate-y-0.5",
    badge: "bg-cube-blue-tint text-cube-blue-text border-cube-blue-border",
    bar: "bg-cube-blue",
  },
  passed: {
    card: "border-voxel-green bg-surface text-ink-primary shadow-[0_3px_0_var(--green-border)] hover:-translate-y-0.5",
    badge:
      "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border",
    bar: "bg-voxel-green",
  },
  mastered: {
    card: "border-voxel-violet bg-surface text-ink-primary shadow-[0_3px_0_var(--voxel-violet-border)] hover:-translate-y-0.5",
    badge:
      "bg-voxel-violet-tint text-voxel-violet-text border-voxel-violet-border",
    bar: "bg-voxel-violet",
  },
};

const DOMAIN_BADGE: Record<Domain, string> = {
  web: "bg-cube-blue-tint text-cube-blue-text border-cube-blue-border",
  network:
    "bg-sunny-amber-tint text-sunny-amber-text border-sunny-amber-border",
  ml: "bg-voxel-violet-tint text-voxel-violet-text border-voxel-violet-border",
};

function StateIcon({ state }: { state: SkillNodeState }) {
  switch (state) {
    case "locked":
      return <Lock className="h-3.5 w-3.5 text-ink-muted" />;
    case "in_progress":
      return <CircleDot className="h-3.5 w-3.5 text-cube-blue" />;
    case "passed":
      return <CheckCircle2 className="h-3.5 w-3.5 text-voxel-green" />;
    case "mastered":
      return <ShieldCheck className="h-3.5 w-3.5 text-voxel-violet" />;
  }
}

function SkillModuleNode({ data }: NodeProps<SkillFlowNode>) {
  const { t } = useI18n();
  const style = STATE_STYLES[data.state];
  const domainStyle = DOMAIN_BADGE[data.domain];
  const filterStateClass = data.dimmed
    ? "opacity-35 hover:opacity-80"
    : data.highlighted
      ? DIFFICULTY_RING_STYLES[data.difficulty]
      : "";

  return (
    <div
      className={`w-[265px] rounded-card border-[1.5px] p-3.5 transition-all cursor-pointer ${style.card} ${filterStateClass}`.trim()}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !bg-voxel-green !border-[1.5px] !border-surface"
      />

      <div className="flex items-center justify-between gap-2 mb-2">
        <span
          className={`inline-flex items-center rounded-badge px-2 py-0.5 text-[10px] font-metric font-bold uppercase border ${domainStyle}`}
        >
          {t.domains.short[data.domain]}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-badge px-2 py-0.5 text-[10px] font-semibold border ${style.badge}`}
        >
          <StateIcon state={data.state} />
          {t.skillStates[data.state]}
        </span>
      </div>

      <h3 className="font-heading text-sm font-extrabold leading-snug line-clamp-2 mb-2 text-ink-primary">
        {data.title}
      </h3>

      <div className="flex items-center justify-between gap-1.5 text-[11px] font-metric text-ink-secondary mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <DifficultyBadge
            difficulty={data.difficulty}
            size="xs"
            className="shrink-0"
          />
          <span
            className="truncate text-[10px] text-ink-muted"
            title={data.moduleId}
          >
            {data.moduleId}
          </span>
        </div>
        <span className="font-bold text-ink-primary shrink-0">
          {data.percentDone}%
        </span>
      </div>

      <div className="voxel-progress-track h-2 w-full">
        <div
          className={`h-full rounded-full transition-all ${style.bar}`}
          style={{ width: `${Math.min(100, Math.max(0, data.percentDone))}%` }}
        />
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !bg-voxel-green !border-[1.5px] !border-surface"
      />
    </div>
  );
}

const NODE_TYPES: NodeTypes = {
  skillModule: SkillModuleNode,
};

interface SkillMapProps {
  skillMap: ReadonlyArray<SkillMapNode>;
  edges: ReadonlyArray<SkillMapEdge>;
}

export function SkillMap({ skillMap, edges }: SkillMapProps) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const navigate = useNavigate();
  const [difficultyFilter, setDifficultyFilter] =
    useState<SkillMapDifficultyFilter>("all");

  const palette = useMemo(() => getSkillMapThemePalette(theme), [theme]);
  const difficultyCounts = useMemo(
    () => countSkillMapDifficulties(skillMap),
    [skillMap],
  );

  useEffect(() => {
    if (
      difficultyFilter !== "all" &&
      difficultyCounts[difficultyFilter] === 0
    ) {
      setDifficultyFilter("all");
    }
  }, [difficultyFilter, difficultyCounts]);

  const layout = useMemo(
    () =>
      buildSkillMapLayout(skillMap, edges, {
        completedStroke: palette.completedEdgeStroke,
        pendingStroke: palette.pendingEdgeStroke,
        difficultyFilter,
      }),
    [skillMap, edges, palette, difficultyFilter],
  );

  if (skillMap.length === 0) {
    return (
      <div className="voxel-card p-10 text-center text-sm text-ink-secondary">
        {t.skillMap.empty}
      </div>
    );
  }

  const matchedCount =
    difficultyFilter === "all"
      ? skillMap.length
      : difficultyCounts[difficultyFilter];

  return (
    <div className="voxel-card overflow-hidden">
      <div className="divide-y divide-border-voxel border-b-[1.5px] border-border-voxel bg-surface-subtle">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="text-xs font-medium text-ink-secondary">
            {t.skillMap.instruction}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
            {(
              ["locked", "in_progress", "passed", "mastered"] as SkillNodeState[]
            ).map((state) => (
              <span
                key={state}
                className="inline-flex items-center gap-1.5 text-ink-primary"
              >
                <StateIcon state={state} />
                {t.skillStates[state]}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 bg-surface/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-ink-secondary mr-1">
              {t.skillMap.levelFilterLabel}
            </span>

            <button
              type="button"
              onClick={() => setDifficultyFilter("all")}
              aria-pressed={difficultyFilter === "all"}
              className={`inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-[11px] font-metric font-bold border-[1.5px] transition-all ${
                difficultyFilter === "all"
                  ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                  : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
              }`}
            >
              <span>{t.skillMap.allLevels}</span>
              <span className="opacity-75">({skillMap.length})</span>
            </button>

            {DIFFICULTY_ORDER.map((level) => {
              const count = difficultyCounts[level];
              const isActive = difficultyFilter === level;
              const isEmpty = count === 0;
              return (
                <button
                  key={level}
                  type="button"
                  disabled={isEmpty}
                  aria-pressed={isActive}
                  onClick={() =>
                    setDifficultyFilter((prev) =>
                      prev === level ? "all" : level,
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-control px-2.5 py-1 text-[11px] font-metric font-bold border-[1.5px] transition-all ${
                    isActive
                      ? DIFFICULTY_ACTIVE_FILTER_STYLES[level]
                      : isEmpty
                        ? "border-border-voxel/70 bg-surface-subtle text-ink-muted opacity-50 cursor-not-allowed"
                        : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
                  }`}
                >
                  <DifficultyBars difficulty={level} />
                  <span>{t.difficulties[level]}</span>
                  <span className="opacity-75">({count})</span>
                </button>
              );
            })}
          </div>

          {difficultyFilter !== "all" && (
            <div className="text-[11px] font-metric font-semibold text-ink-secondary">
              {t.skillMap.highlightedCount(matchedCount, skillMap.length)}
            </div>
          )}
        </div>
      </div>

      <div className="h-[520px] w-full bg-canvas">
        <ReactFlow
          nodes={layout.nodes}
          edges={layout.edges}
          nodeTypes={NODE_TYPES}
          fitView
          fitViewOptions={{ padding: 0.28, maxZoom: 1.05 }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          onNodeClick={(_event, node) => {
            navigate(`/modules/${encodeURIComponent(node.id)}`);
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background color={palette.gridDotColor} gap={20} size={1.5} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}
