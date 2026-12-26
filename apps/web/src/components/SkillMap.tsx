import { useMemo } from "react";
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
import {
  buildSkillMapLayout,
  type SkillFlowNode,
} from "../lib/skillMapLayout";

const STATE_STYLES: Record<
  SkillNodeState,
  {
    card: string;
    badge: string;
    bar: string;
    label: string;
  }
> = {
  locked: {
    card: "border-slate-700/90 bg-slate-900/95 text-slate-400 hover:border-slate-600",
    badge: "bg-slate-800 text-slate-400 border-slate-700",
    bar: "bg-slate-600",
    label: "Locked",
  },
  in_progress: {
    card: "border-sky-500/70 bg-slate-900 text-slate-100 hover:border-sky-400 shadow-lg shadow-sky-950/40",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/40",
    bar: "bg-sky-400",
    label: "In Progress",
  },
  passed: {
    card: "border-emerald-500/70 bg-emerald-950/35 text-emerald-50 hover:border-emerald-400 shadow-lg shadow-emerald-950/40",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    bar: "bg-emerald-400",
    label: "Passed",
  },
  mastered: {
    card: "border-violet-500/80 bg-violet-950/35 text-violet-50 hover:border-violet-400 shadow-lg shadow-violet-950/40",
    badge: "bg-violet-500/20 text-violet-200 border-violet-500/50",
    bar: "bg-violet-400",
    label: "Mastered",
  },
};

const DOMAIN_BADGE: Record<Domain, string> = {
  web: "bg-cyan-500/10 text-cyan-300 border-cyan-500/30",
  network: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  ml: "bg-fuchsia-500/10 text-fuchsia-300 border-fuchsia-500/30",
};

function StateIcon({ state }: { state: SkillNodeState }) {
  switch (state) {
    case "locked":
      return <Lock className="h-3.5 w-3.5 text-slate-500" />;
    case "in_progress":
      return <CircleDot className="h-3.5 w-3.5 text-sky-400" />;
    case "passed":
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />;
    case "mastered":
      return <ShieldCheck className="h-3.5 w-3.5 text-violet-300" />;
  }
}

function SkillModuleNode({ data }: NodeProps<SkillFlowNode>) {
  const style = STATE_STYLES[data.state];
  const domainStyle = DOMAIN_BADGE[data.domain];

  return (
    <div
      className={`w-[260px] rounded-xl border p-3.5 transition-all cursor-pointer ${style.card}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !bg-slate-600 !border-slate-900"
      />

      <div className="flex items-center justify-between gap-2 mb-2">
        <span
          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-mono uppercase border ${domainStyle}`}
        >
          {data.domain}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border ${style.badge}`}
        >
          <StateIcon state={data.state} />
          {style.label}
        </span>
      </div>

      <h3 className="text-sm font-semibold leading-snug line-clamp-2 mb-2">
        {data.title}
      </h3>

      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 mb-1.5">
        <span className="truncate">{data.moduleId}</span>
        <span>{data.percentDone}%</span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${style.bar}`}
          style={{ width: `${Math.min(100, Math.max(0, data.percentDone))}%` }}
        />
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !bg-slate-600 !border-slate-900"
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
  const navigate = useNavigate();

  const layout = useMemo(
    () => buildSkillMapLayout(skillMap, edges),
    [skillMap, edges],
  );

  if (skillMap.length === 0) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-10 text-center text-sm text-slate-400">
        No modules found in this learning path.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-800 bg-slate-950/60">
        <div className="text-xs text-slate-400">
          Click any module node to inspect lessons, labs, and assessments.
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {(
            ["locked", "in_progress", "passed", "mastered"] as SkillNodeState[]
          ).map((state) => (
            <span
              key={state}
              className="inline-flex items-center gap-1.5 text-slate-300"
            >
              <StateIcon state={state} />
              {STATE_STYLES[state].label}
            </span>
          ))}
        </div>
      </div>

      <div className="h-[520px] w-full bg-slate-950">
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
          <Background color="#1e293b" gap={22} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}
