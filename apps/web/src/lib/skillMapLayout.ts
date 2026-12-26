import type { Edge, Node } from "@xyflow/react";
import type {
  Difficulty,
  Domain,
  SkillMapEdge,
  SkillMapNode,
  SkillNodeState,
} from "@learnforge/shared";

export type SkillMapDifficultyFilter = "all" | Difficulty;

export interface SkillFlowNodeData extends Record<string, unknown> {
  moduleId: string;
  title: string;
  domain: Domain;
  difficulty: Difficulty;
  state: SkillNodeState;
  percentDone: number;
  prerequisites: string[];
  highlighted: boolean;
  dimmed: boolean;
}

export type SkillFlowNode = Node<SkillFlowNodeData, "skillModule">;

export interface SkillMapGraphLayout {
  nodes: SkillFlowNode[];
  edges: Edge[];
}

export interface SkillMapLayoutOptions {
  completedStroke?: string;
  pendingStroke?: string;
  difficultyFilter?: SkillMapDifficultyFilter;
}

export function countSkillMapDifficulties(
  skillNodes: ReadonlyArray<SkillMapNode>,
): Record<Difficulty, number> {
  const counts: Record<Difficulty, number> = {
    beginner: 0,
    intermediate: 0,
    advanced: 0,
  };
  for (const node of skillNodes) {
    counts[node.difficulty] += 1;
  }
  return counts;
}

const COLUMN_GAP = 320;
const ROW_GAP = 165;
const START_X = 48;
const START_Y = 48;

export function buildSkillMapLayout(
  skillNodes: ReadonlyArray<SkillMapNode>,
  skillEdges: ReadonlyArray<SkillMapEdge>,
  options: SkillMapLayoutOptions = {},
): SkillMapGraphLayout {
  const completedStroke = options.completedStroke ?? "#10b981";
  const pendingStroke = options.pendingStroke ?? "#475569";
  const difficultyFilter = options.difficultyFilter ?? "all";
  const hasFilter = difficultyFilter !== "all";

  const nodeById = new Map<string, SkillMapNode>();
  for (const node of skillNodes) {
    nodeById.set(node.moduleId, node);
  }

  const depthMemo = new Map<string, number>();

  const computeDepth = (moduleId: string, visiting: Set<string>): number => {
    const cached = depthMemo.get(moduleId);
    if (cached !== undefined) {
      return cached;
    }
    if (visiting.has(moduleId)) {
      return 0;
    }

    const node = nodeById.get(moduleId);
    if (!node) {
      return 0;
    }

    visiting.add(moduleId);
    let maxPrereqDepth = -1;
    for (const prereqId of node.prerequisites) {
      if (nodeById.has(prereqId)) {
        maxPrereqDepth = Math.max(
          maxPrereqDepth,
          computeDepth(prereqId, visiting),
        );
      }
    }
    visiting.delete(moduleId);

    const depth = maxPrereqDepth + 1;
    depthMemo.set(moduleId, depth);
    return depth;
  };

  const columns = new Map<number, SkillMapNode[]>();
  let maxColumnSize = 1;

  for (const node of skillNodes) {
    const depth = computeDepth(node.moduleId, new Set<string>());
    const column = columns.get(depth) ?? [];
    column.push(node);
    columns.set(depth, column);
    if (column.length > maxColumnSize) {
      maxColumnSize = column.length;
    }
  }

  const totalHeight = Math.max(1, maxColumnSize) * ROW_GAP;
  const flowNodes: SkillFlowNode[] = [];

  const sortedDepths = Array.from(columns.keys()).sort((a, b) => a - b);
  for (const depth of sortedDepths) {
    const colNodes = columns.get(depth) ?? [];
    const columnHeight = colNodes.length * ROW_GAP;
    const verticalOffset = Math.max(0, (totalHeight - columnHeight) / 2);

    colNodes.forEach((skillNode, rowIdx) => {
      const matchesFilter =
        !hasFilter || skillNode.difficulty === difficultyFilter;
      flowNodes.push({
        id: skillNode.moduleId,
        type: "skillModule",
        position: {
          x: START_X + depth * COLUMN_GAP,
          y: START_Y + verticalOffset + rowIdx * ROW_GAP,
        },
        data: {
          moduleId: skillNode.moduleId,
          title: skillNode.title,
          domain: skillNode.domain,
          difficulty: skillNode.difficulty,
          state: skillNode.state,
          percentDone: skillNode.percentDone,
          prerequisites: [...skillNode.prerequisites],
          highlighted: hasFilter && matchesFilter,
          dimmed: hasFilter && !matchesFilter,
        },
      });
    });
  }

  const flowEdges: Edge[] = skillEdges.map((edge) => {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    const sourceDone =
      sourceNode?.state === "passed" || sourceNode?.state === "mastered";
    const edgeDimmed =
      hasFilter &&
      (sourceNode?.difficulty !== difficultyFilter ||
        targetNode?.difficulty !== difficultyFilter);

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: "smoothstep",
      animated: !edgeDimmed && sourceNode?.state === "in_progress",
      style: {
        stroke: sourceDone ? completedStroke : pendingStroke,
        strokeWidth: sourceDone ? 2.4 : 1.8,
        strokeDasharray: sourceDone ? undefined : "5 4",
        opacity: edgeDimmed ? 0.25 : 1,
      },
    };
  });

  return {
    nodes: flowNodes,
    edges: flowEdges,
  };
}
