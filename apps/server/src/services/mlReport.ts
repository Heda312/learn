import fs from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import {
  MlLabReportResponseSchema,
  MlMetricRuleSchema,
  type CapstoneUnit,
  type LabUnit,
  type MlLabReportPayload,
  type MlLabReportResponse,
  type MlMetricRule,
  type UnitStatus,
} from "@learnforge/shared";
import type { CurriculumSnapshot } from "../curriculum/loader.js";
import {
  learningEvents,
  unitProgress,
  type DatabaseHandle,
} from "../db/index.js";
import { isCompletedStatus } from "./progress.js";

export class MlReportProcessingError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "MlReportProcessingError";
    this.statusCode = statusCode;
  }
}

const ThresholdFileSchema = z.record(z.string(), MlMetricRuleSchema);

const DEFAULT_HIGHER_IS_BETTER_01 = new Set<string>([
  "accuracy",
  "acc",
  "f1",
  "f1_score",
  "roc_auc",
  "auc",
  "precision",
  "recall",
]);

const DEFAULT_R2_METRICS = new Set<string>(["r2", "r2_score"]);

const DEFAULT_LOWER_IS_BETTER = new Set<string>([
  "rmse",
  "mae",
  "mse",
  "loss",
  "val_loss",
  "log_loss",
  "cross_entropy",
]);

function loadOptionalThresholdFile(
  moduleDir: string,
  unit: LabUnit | CapstoneUnit,
): Record<string, MlMetricRule> | null {
  const filePath =
    unit.type === "lab"
      ? path.join(moduleDir, "labs", unit.id, "thresholds.json")
      : path.join(moduleDir, "capstone", "thresholds.json");

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return null;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as unknown;
    const parsed = ThresholdFileSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function evaluateMlReportChecks(
  unit: LabUnit | CapstoneUnit,
  moduleDir: string,
  payload: MlLabReportPayload,
): {
  sanityPassed: boolean;
  metricsPassed: boolean;
  failures: string[];
} {
  const failures: string[] = [];

  // 1. Data-leakage & train/val split sanity gate
  const { split_meta } = payload;
  if (!split_meta.scaler_fit_on_train_only) {
    failures.push(
      "Data leakage detected: scaler/preprocessor must be fit on training split only (scaler_fit_on_train_only=true).",
    );
  }
  if (!split_meta.no_target_leakage) {
    failures.push(
      "Target leakage detected: target-derived features must be excluded (no_target_leakage=true).",
    );
  }

  const totalRows = split_meta.train_rows + split_meta.val_rows;
  const valRatio = totalRows > 0 ? split_meta.val_rows / totalRows : 0;
  if (split_meta.train_rows < split_meta.val_rows) {
    failures.push(
      `Invalid split sizes: train_rows (${split_meta.train_rows}) must be >= val_rows (${split_meta.val_rows}).`,
    );
  } else if (valRatio < 0.05) {
    failures.push(
      `Validation split is too small (${(valRatio * 100).toFixed(1)}% < 5% minimum).`,
    );
  }

  const sanityPassed = failures.length === 0;

  // 2. Metric threshold gate
  const metricFailures: string[] = [];
  const metricEntries = Object.entries(payload.metrics);
  if (metricEntries.length === 0) {
    metricFailures.push("At least one numeric metric is required.");
  }

  const customRules =
    unit.ml_thresholds ?? loadOptionalThresholdFile(moduleDir, unit);

  if (customRules && Object.keys(customRules).length > 0) {
    for (const [metricName, rule] of Object.entries(customRules)) {
      const value = payload.metrics[metricName];
      if (value === undefined) {
        metricFailures.push(`Missing required metric "${metricName}".`);
        continue;
      }
      if (rule.min !== undefined && value < rule.min) {
        metricFailures.push(
          `Metric "${metricName}" = ${value} is below minimum threshold ${rule.min}.`,
        );
      }
      if (rule.max !== undefined && value > rule.max) {
        metricFailures.push(
          `Metric "${metricName}" = ${value} exceeds maximum threshold ${rule.max}.`,
        );
      }
    }
  } else {
    for (const [metricName, value] of metricEntries) {
      const key = metricName.toLowerCase();
      if (DEFAULT_HIGHER_IS_BETTER_01.has(key)) {
        if (value < 0.75 || value > 1.0) {
          metricFailures.push(
            `Metric "${metricName}" = ${value} must be within [0.75, 1.0].`,
          );
        }
      } else if (DEFAULT_R2_METRICS.has(key)) {
        if (value < 0.7 || value > 1.0) {
          metricFailures.push(
            `Metric "${metricName}" = ${value} must be within [0.70, 1.0].`,
          );
        }
      } else if (DEFAULT_LOWER_IS_BETTER.has(key)) {
        if (value < 0 || value > 0.5) {
          metricFailures.push(
            `Metric "${metricName}" = ${value} must be within [0, 0.50].`,
          );
        }
      } else if (key === "baseline_beat") {
        if (value <= 0) {
          metricFailures.push(
            `Metric "baseline_beat" = ${value} must be > 0 (must beat trivial baseline).`,
          );
        }
      }
    }
  }

  const metricsPassed = metricFailures.length === 0;
  return {
    sanityPassed,
    metricsPassed,
    failures: [...failures, ...metricFailures],
  };
}

export function evaluateAndRecordMlLabReport(
  handle: DatabaseHandle,
  curriculumSnapshot: CurriculumSnapshot,
  payload: MlLabReportPayload,
): MlLabReportResponse {
  const loadedModule = curriculumSnapshot.modulesById.get(payload.module_id);
  if (!loadedModule) {
    throw new MlReportProcessingError(
      `Module "${payload.module_id}" not found`,
      404,
    );
  }

  const unit = loadedModule.config.units.find((u) => u.id === payload.unit_id);
  if (!unit) {
    throw new MlReportProcessingError(
      `Unit "${payload.unit_id}" not found in module "${payload.module_id}"`,
      404,
    );
  }

  if (unit.type !== "lab" && unit.type !== "capstone") {
    throw new MlReportProcessingError(
      `Unit "${payload.unit_id}" is of type "${unit.type}", not a gradable ML lab or capstone`,
      400,
    );
  }

  if (unit.lab_runtime !== "ml") {
    throw new MlReportProcessingError(
      `Unit "${payload.unit_id}" has lab_runtime="${unit.lab_runtime}"; /api/labs/ml-report accepts only "ml" units`,
      400,
    );
  }

  const checks = evaluateMlReportChecks(unit, loadedModule.moduleDir, payload);
  const passed = checks.sanityPassed && checks.metricsPassed;

  const now = Date.now();
  const moduleId = loadedModule.config.id;
  const unitId = unit.id;
  const unitType = unit.type;

  const runTx = handle.sqlite.transaction((): UnitStatus => {
    const existing = handle.db
      .select()
      .from(unitProgress)
      .where(
        and(
          eq(unitProgress.moduleId, moduleId),
          eq(unitProgress.unitId, unitId),
        ),
      )
      .get();

    const nextCommitSha = payload.commit_sha ?? existing?.commitSha ?? null;

    if (passed) {
      const nextStatus: UnitStatus =
        existing?.status === "mastered" ? "mastered" : "passed";
      const wasAlreadyPassed =
        existing?.status === "passed" || existing?.status === "mastered";

      if (existing) {
        handle.db
          .update(unitProgress)
          .set({
            status: nextStatus,
            commitSha: nextCommitSha,
            updatedAt: now,
          })
          .where(
            and(
              eq(unitProgress.moduleId, moduleId),
              eq(unitProgress.unitId, unitId),
            ),
          )
          .run();
      } else {
        handle.db
          .insert(unitProgress)
          .values({
            moduleId,
            unitId,
            unitType,
            status: nextStatus,
            score: null,
            commitSha: nextCommitSha,
            updatedAt: now,
          })
          .run();
      }

      if (unitType === "lab" && !wasAlreadyPassed) {
        handle.db
          .insert(learningEvents)
          .values({
            moduleId,
            unitId,
            eventType: "lab_passed",
            metaJson: JSON.stringify({
              source: "ml_report",
              metrics: payload.metrics,
              splitMeta: payload.split_meta,
              ...(payload.commit_sha ? { commitSha: payload.commit_sha } : {}),
            }),
            createdAt: now,
          })
          .run();
      }

      return nextStatus;
    }

    if (existing && isCompletedStatus(existing.status)) {
      return existing.status;
    }
    if (existing) {
      handle.db
        .update(unitProgress)
        .set({
          status: "in_progress",
          commitSha: nextCommitSha,
          updatedAt: now,
        })
        .where(
          and(
            eq(unitProgress.moduleId, moduleId),
            eq(unitProgress.unitId, unitId),
          ),
        )
        .run();
      return "in_progress";
    }

    handle.db
      .insert(unitProgress)
      .values({
        moduleId,
        unitId,
        unitType,
        status: "in_progress",
        score: null,
        commitSha: nextCommitSha,
        updatedAt: now,
      })
      .run();
    return "in_progress";
  });

  const finalStatus = runTx();

  return MlLabReportResponseSchema.parse({
    ok: true,
    moduleId,
    unitId,
    passed,
    unitStatus: finalStatus,
    checks,
  });
}
