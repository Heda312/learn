import { desc, eq, inArray } from "drizzle-orm";
import {
  DEFAULT_LOCALE,
  MODULE_WEIGHTS,
  type DashboardModuleSummary,
  type LearningEventItem,
  type Locale,
  type MilestoneProgress,
  type ModuleChildSummary,
  type ModuleConfig,
  type PathProgressResponse,
  type PathSummary,
  type RemainingCounts,
  type SkillMapEdge,
  type SkillMapNode,
  type SkillNodeState,
  type UnitStatus,
} from "@learnforge/shared";
import {
  learningEvents,
  unitProgress,
  type LearnForgeDb,
  type LearningEventRow,
  type UnitProgressRow,
} from "../db/index.js";
import {
  localizeLearningPath,
  type CurriculumSnapshot,
} from "../curriculum/loader.js";

export interface ModuleProgressMetrics {
  percentDone: number;
  feynmanRemaining: number;
  labsRemaining: number;
  posttestsRemaining: number;
  capstonesRemaining: number;
  isComplete: boolean;
  isMastered: boolean;
  hasAnyProgress: boolean;
}

export function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isCompletedStatus(status: UnitStatus | undefined): boolean {
  return status === "passed" || status === "skipped" || status === "mastered";
}

export function computeModuleMetrics(
  mod: ModuleConfig,
  rowsByUnitId: Map<string, UnitProgressRow>,
): ModuleProgressMetrics {
  const feynmanUnits = mod.units.filter((u) => u.type === "feynman");
  const labUnits = mod.units.filter((u) => u.type === "lab");
  const capstoneUnits = mod.units.filter((u) => u.type === "capstone");

  const completedFeynman = feynmanUnits.filter((u) =>
    isCompletedStatus(rowsByUnitId.get(u.id)?.status),
  ).length;
  const completedLabs = labUnits.filter((u) =>
    isCompletedStatus(rowsByUnitId.get(u.id)?.status),
  ).length;
  const completedCapstones = capstoneUnits.filter((u) =>
    isCompletedStatus(rowsByUnitId.get(u.id)?.status),
  ).length;

  const posttestRow = rowsByUnitId.get("posttest");
  const posttestCompleted = isCompletedStatus(posttestRow?.status);

  let weightedScore = 0;
  let activeWeightSum = 0;

  if (feynmanUnits.length > 0) {
    weightedScore +=
      MODULE_WEIGHTS.feynman * (completedFeynman / feynmanUnits.length);
    activeWeightSum += MODULE_WEIGHTS.feynman;
  }

  if (labUnits.length > 0) {
    weightedScore += MODULE_WEIGHTS.labs * (completedLabs / labUnits.length);
    activeWeightSum += MODULE_WEIGHTS.labs;
  }

  weightedScore += MODULE_WEIGHTS.posttest * (posttestCompleted ? 1 : 0);
  activeWeightSum += MODULE_WEIGHTS.posttest;

  if (capstoneUnits.length > 0) {
    weightedScore +=
      MODULE_WEIGHTS.capstone * (completedCapstones / capstoneUnits.length);
    activeWeightSum += MODULE_WEIGHTS.capstone;
  }

  const normalizedRatio =
    activeWeightSum > 0 ? weightedScore / activeWeightSum : 0;
  const percentDone = roundPercent(normalizedRatio * 100);

  const feynmanRemaining = feynmanUnits.length - completedFeynman;
  const labsRemaining = labUnits.length - completedLabs;
  const posttestsRemaining = posttestCompleted ? 0 : 1;
  const capstonesRemaining = capstoneUnits.length - completedCapstones;

  const isComplete =
    feynmanRemaining === 0 &&
    labsRemaining === 0 &&
    posttestsRemaining === 0 &&
    capstonesRemaining === 0;

  const isMastered =
    isComplete &&
    (capstoneUnits.length > 0
      ? capstoneUnits.every(
          (u) => rowsByUnitId.get(u.id)?.status === "mastered",
        )
      : posttestRow?.status === "mastered");

  const hasAnyProgress = rowsByUnitId.size > 0;

  return {
    percentDone,
    feynmanRemaining,
    labsRemaining,
    posttestsRemaining,
    capstonesRemaining,
    isComplete,
    isMastered,
    hasAnyProgress,
  };
}

function groupProgressByModule(
  rows: ReadonlyArray<UnitProgressRow>,
): Map<string, Map<string, UnitProgressRow>> {
  const byModule = new Map<string, Map<string, UnitProgressRow>>();
  for (const row of rows) {
    let unitMap = byModule.get(row.moduleId);
    if (!unitMap) {
      unitMap = new Map<string, UnitProgressRow>();
      byModule.set(row.moduleId, unitMap);
    }
    unitMap.set(row.unitId, row);
  }
  return byModule;
}

function resolveAllModuleStates(
  snapshot: CurriculumSnapshot,
  progressByModule: Map<string, Map<string, UnitProgressRow>>,
): Map<string, { metrics: ModuleProgressMetrics; state: SkillNodeState }> {
  const metricsByModule = new Map<string, ModuleProgressMetrics>();
  for (const [moduleId, loaded] of snapshot.modulesById.entries()) {
    const rows =
      progressByModule.get(moduleId) ?? new Map<string, UnitProgressRow>();
    metricsByModule.set(moduleId, computeModuleMetrics(loaded.config, rows));
  }

  const resolved = new Map<
    string,
    { metrics: ModuleProgressMetrics; state: SkillNodeState }
  >();

  for (const [moduleId, loaded] of snapshot.modulesById.entries()) {
    const metrics = metricsByModule.get(moduleId);
    if (!metrics) continue;

    let state: SkillNodeState;
    if (metrics.isMastered) {
      state = "mastered";
    } else if (metrics.isComplete) {
      state = "passed";
    } else {
      const prereqsSatisfied = loaded.config.prerequisites.every((prereqId) => {
        const prereqMetrics = metricsByModule.get(prereqId);
        return prereqMetrics?.isComplete === true;
      });
      state =
        prereqsSatisfied || metrics.hasAnyProgress ? "in_progress" : "locked";
    }

    resolved.set(moduleId, { metrics, state });
  }

  return resolved;
}

function parseMetaJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export function toLearningEventItem(row: LearningEventRow): LearningEventItem {
  return {
    id: row.id,
    moduleId: row.moduleId,
    unitId: row.unitId,
    eventType: row.eventType,
    meta: parseMetaJson(row.metaJson),
    createdAt: row.createdAt,
  };
}

export interface TimelineQueryOptions {
  moduleId?: string;
  moduleIds?: string[];
  limit?: number;
}

export function getLearningTimeline(
  db: LearnForgeDb,
  options?: TimelineQueryOptions,
): LearningEventItem[] {
  const limit = options?.limit;

  if (options?.moduleId) {
    const baseQuery = db
      .select()
      .from(learningEvents)
      .where(eq(learningEvents.moduleId, options.moduleId))
      .orderBy(desc(learningEvents.createdAt), desc(learningEvents.id));
    const rows =
      limit !== undefined ? baseQuery.limit(limit).all() : baseQuery.all();
    return rows.map(toLearningEventItem);
  }

  if (options?.moduleIds) {
    if (options.moduleIds.length === 0) {
      return [];
    }
    const baseQuery = db
      .select()
      .from(learningEvents)
      .where(inArray(learningEvents.moduleId, options.moduleIds))
      .orderBy(desc(learningEvents.createdAt), desc(learningEvents.id));
    const rows =
      limit !== undefined ? baseQuery.limit(limit).all() : baseQuery.all();
    return rows.map(toLearningEventItem);
  }

  const baseQuery = db
    .select()
    .from(learningEvents)
    .orderBy(desc(learningEvents.createdAt), desc(learningEvents.id));
  const rows =
    limit !== undefined ? baseQuery.limit(limit).all() : baseQuery.all();
  return rows.map(toLearningEventItem);
}

export function computeSingleModulePercent(
  db: LearnForgeDb,
  mod: ModuleConfig,
): { percentDone: number; rows: UnitProgressRow[] } {
  const rows = db
    .select()
    .from(unitProgress)
    .where(eq(unitProgress.moduleId, mod.id))
    .all();
  const rowsByUnitId = new Map<string, UnitProgressRow>();
  for (const row of rows) {
    rowsByUnitId.set(row.unitId, row);
  }
  const metrics = computeModuleMetrics(mod, rowsByUnitId);
  return { percentDone: metrics.percentDone, rows };
}

export function computePathProgress(
  db: LearnForgeDb,
  snapshot: CurriculumSnapshot,
  pathId: string,
  locale: Locale = DEFAULT_LOCALE,
): PathProgressResponse | null {
  const rawLearningPath = snapshot.pathsById.get(pathId);
  if (!rawLearningPath) {
    return null;
  }
  const learningPath = localizeLearningPath(rawLearningPath, locale);

  const allProgressRows = db.select().from(unitProgress).all();
  const progressByModule = groupProgressByModule(allProgressRows);
  const resolvedStates = resolveAllModuleStates(snapshot, progressByModule);

  const uniqueModuleIds: string[] = [];
  const seenModuleIds = new Set<string>();
  const milestones: MilestoneProgress[] = [];

  for (const milestone of learningPath.milestones) {
    let milestonePercentSum = 0;
    let completedModules = 0;
    const milestoneModules: DashboardModuleSummary[] = [];

    for (const moduleId of milestone.modules) {
      if (!seenModuleIds.has(moduleId)) {
        seenModuleIds.add(moduleId);
        uniqueModuleIds.push(moduleId);
      }

      const loaded = snapshot.modulesById.get(moduleId);
      const info = resolvedStates.get(moduleId);
      if (info) {
        milestonePercentSum += info.metrics.percentDone;
        if (info.metrics.isComplete) {
          completedModules += 1;
        }
      }

      if (loaded && info) {
        const unitRows =
          progressByModule.get(moduleId) ?? new Map<string, UnitProgressRow>();
        const children: ModuleChildSummary[] = [];

        const pretestRow = unitRows.get("pretest");
        children.push({
          id: "pretest",
          type: "pretest",
          title: "Diagnostic Pre-test",
          status: pretestRow?.status ?? null,
          score: pretestRow?.score ?? null,
        });

        for (const unit of loaded.config.units) {
          if (unit.type === "feynman") {
            const row = unitRows.get(unit.id);
            children.push({
              id: unit.id,
              type: "feynman",
              title: unit.title ?? unit.id,
              status: row?.status ?? null,
              score: row?.score ?? null,
            });
          }
        }

        for (const unit of loaded.config.units) {
          if (unit.type === "lab") {
            const row = unitRows.get(unit.id);
            children.push({
              id: unit.id,
              type: "lab",
              title: unit.title,
              level: unit.level,
              status: row?.status ?? null,
              score: row?.score ?? null,
            });
          }
        }

        const posttestRow = unitRows.get("posttest");
        children.push({
          id: "posttest",
          type: "posttest",
          title: "Interactive Post-test",
          status: posttestRow?.status ?? null,
          score: posttestRow?.score ?? null,
        });

        for (const unit of loaded.config.units) {
          if (unit.type === "capstone") {
            const row = unitRows.get(unit.id);
            children.push({
              id: unit.id,
              type: "capstone",
              title: unit.title,
              status: row?.status ?? null,
              score: row?.score ?? null,
            });
          }
        }

        milestoneModules.push({
          moduleId: loaded.config.id,
          title: loaded.config.title,
          domain: loaded.config.domain,
          difficulty: loaded.config.difficulty,
          estimatedHours: loaded.config.estimated_hours,
          state: info.state,
          percentDone: info.metrics.percentDone,
          prerequisites: [...loaded.config.prerequisites],
          source: loaded.source,
          children,
        });
      }
    }

    const milestonePercentDone =
      milestone.modules.length > 0
        ? roundPercent(milestonePercentSum / milestone.modules.length)
        : 0;

    milestones.push({
      milestoneId: milestone.id,
      title: milestone.title,
      percentDone: milestonePercentDone,
      completedModules,
      totalModules: milestone.modules.length,
      modules: milestoneModules,
    });
  }

  const remaining: RemainingCounts = {
    modules: 0,
    feynmanGates: 0,
    labs: 0,
    posttests: 0,
    capstones: 0,
  };

  let totalPercentSum = 0;
  const skillMap: SkillMapNode[] = [];
  const edges: SkillMapEdge[] = [];

  for (const moduleId of uniqueModuleIds) {
    const loaded = snapshot.modulesById.get(moduleId);
    const info = resolvedStates.get(moduleId);
    if (!loaded || !info) continue;

    totalPercentSum += info.metrics.percentDone;
    if (!info.metrics.isComplete) {
      remaining.modules += 1;
    }
    remaining.feynmanGates += info.metrics.feynmanRemaining;
    remaining.labs += info.metrics.labsRemaining;
    remaining.posttests += info.metrics.posttestsRemaining;
    remaining.capstones += info.metrics.capstonesRemaining;

    skillMap.push({
      moduleId: loaded.config.id,
      title: loaded.config.title,
      domain: loaded.config.domain,
      difficulty: loaded.config.difficulty,
      state: info.state,
      percentDone: info.metrics.percentDone,
      prerequisites: [...loaded.config.prerequisites],
    });

    for (const prereqId of loaded.config.prerequisites) {
      if (seenModuleIds.has(prereqId)) {
        edges.push({
          id: `${prereqId}->${loaded.config.id}`,
          source: prereqId,
          target: loaded.config.id,
        });
      }
    }
  }

  const percentDone =
    uniqueModuleIds.length > 0
      ? roundPercent(totalPercentSum / uniqueModuleIds.length)
      : 0;
  const percentRemaining = Math.max(0, roundPercent(100 - percentDone));

  const timeline = getLearningTimeline(db, { moduleIds: uniqueModuleIds });

  return {
    pathId: learningPath.id,
    title: learningPath.title,
    percentDone,
    percentRemaining,
    milestones,
    remaining,
    skillMap,
    edges,
    timeline,
  };
}

export function listPathSummaries(
  db: LearnForgeDb,
  snapshot: CurriculumSnapshot,
  locale: Locale = DEFAULT_LOCALE,
): PathSummary[] {
  const allProgressRows = db.select().from(unitProgress).all();
  const progressByModule = groupProgressByModule(allProgressRows);
  const resolvedStates = resolveAllModuleStates(snapshot, progressByModule);

  const summaries: PathSummary[] = [];

  for (const rawLearningPath of snapshot.pathsById.values()) {
    const learningPath = localizeLearningPath(rawLearningPath, locale);
    const uniqueIds = new Set<string>();
    for (const milestone of learningPath.milestones) {
      for (const moduleId of milestone.modules) {
        uniqueIds.add(moduleId);
      }
    }

    let percentSum = 0;
    let completedModules = 0;

    for (const moduleId of uniqueIds) {
      const info = resolvedStates.get(moduleId);
      if (!info) continue;
      percentSum += info.metrics.percentDone;
      if (info.metrics.isComplete) {
        completedModules += 1;
      }
    }

    const totalModules = uniqueIds.size;
    const percentDone =
      totalModules > 0 ? roundPercent(percentSum / totalModules) : 0;

    summaries.push({
      ...learningPath,
      percentDone,
      completedModules,
      totalModules,
    });
  }

  return summaries;
}
