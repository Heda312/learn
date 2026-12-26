import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  GitHubGradeWebhookResponseSchema,
  MlLabReportResponseSchema,
  type GitHubGradeWebhookPayload,
  type GitHubGradeWebhookResponse,
  type MlLabReportPayload,
  type MlLabReportResponse,
  type UnitStatus,
} from "@learnforge/shared";
import type { CurriculumSnapshot } from "../curriculum/loader.js";
import {
  learningEvents,
  unitProgress,
  type DatabaseHandle,
} from "../db/index.js";
import { isCompletedStatus } from "./progress.js";

export class GradingServiceError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "GradingServiceError";
    this.statusCode = statusCode;
  }
}

const SIGNATURE_REGEX = /^sha256=([0-9a-f]{64})$/i;

export function computeGitHubWebhookSignature(
  rawBody: Buffer | string,
  secret: string,
): string {
  const digest = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  return `sha256=${digest}`;
}

export function verifyGitHubWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || secret.trim().length === 0) {
    return false;
  }
  if (!signatureHeader || typeof signatureHeader !== "string") {
    return false;
  }

  const match = SIGNATURE_REGEX.exec(signatureHeader.trim());
  const receivedHex = match?.[1];
  if (!receivedHex) {
    return false;
  }

  const expectedDigest = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest();
  const receivedDigest = Buffer.from(receivedHex, "hex");

  if (expectedDigest.length !== receivedDigest.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedDigest, receivedDigest);
}

function upsertGradedUnitProgress(params: {
  dbHandle: DatabaseHandle;
  moduleId: string;
  unitId: string;
  unitType: "lab" | "capstone";
  passed: boolean;
  commitSha: string | null;
  eventMeta: Record<string, unknown>;
}): { status: UnitStatus; grillMeUnlocked: boolean } {
  const { dbHandle, moduleId, unitId, unitType, passed, commitSha, eventMeta } =
    params;
  const now = Date.now();

  const runTx = dbHandle.sqlite.transaction((): UnitStatus => {
    const existing = dbHandle.db
      .select()
      .from(unitProgress)
      .where(
        and(
          eq(unitProgress.moduleId, moduleId),
          eq(unitProgress.unitId, unitId),
        ),
      )
      .get();

    const wasCompleted =
      existing !== undefined && isCompletedStatus(existing.status);

    let nextStatus: UnitStatus;
    if (passed) {
      // Never downgrade a previously mastered capstone back to passed
      nextStatus = existing?.status === "mastered" ? "mastered" : "passed";
    } else if (existing && isCompletedStatus(existing.status)) {
      // Never downgrade already completed units on a subsequent failed push/report
      nextStatus = existing.status;
    } else {
      nextStatus = "in_progress";
    }

    const nextCommitSha = commitSha ?? existing?.commitSha ?? null;

    if (existing) {
      dbHandle.db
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
      dbHandle.db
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

    if (passed && unitType === "lab" && !wasCompleted) {
      dbHandle.db
        .insert(learningEvents)
        .values({
          moduleId,
          unitId,
          eventType: "lab_passed",
          metaJson: JSON.stringify(eventMeta),
          createdAt: now,
        })
        .run();
    }

    return nextStatus;
  });

  const finalStatus = runTx();

  return {
    status: finalStatus,
    grillMeUnlocked:
      unitType === "capstone" &&
      (finalStatus === "passed" || finalStatus === "mastered"),
  };
}

export function processGitHubGradeWebhook(
  dbHandle: DatabaseHandle,
  snapshot: CurriculumSnapshot,
  payload: GitHubGradeWebhookPayload,
): GitHubGradeWebhookResponse {
  const loadedModule = snapshot.modulesById.get(payload.module_id);
  if (!loadedModule) {
    throw new GradingServiceError(
      `Module "${payload.module_id}" not found`,
      404,
    );
  }

  const unit = loadedModule.config.units.find(
    (u) =>
      (u.type === "lab" || u.type === "capstone") && u.id === payload.unit_id,
  );
  if (!unit || (unit.type !== "lab" && unit.type !== "capstone")) {
    throw new GradingServiceError(
      `Graded unit "${payload.unit_id}" not found in module "${payload.module_id}"`,
      404,
    );
  }

  const passed = payload.status === "passed";
  const { status, grillMeUnlocked } = upsertGradedUnitProgress({
    dbHandle,
    moduleId: loadedModule.config.id,
    unitId: unit.id,
    unitType: unit.type,
    passed,
    commitSha: payload.commit_sha,
    eventMeta: {
      source: "github_webhook",
      commitSha: payload.commit_sha,
    },
  });

  return GitHubGradeWebhookResponseSchema.parse({
    ok: true,
    moduleId: loadedModule.config.id,
    unitId: unit.id,
    unitType: unit.type,
    passed,
    status,
    commitSha: payload.commit_sha,
    grillMeUnlocked,
  });
}

export function processMlLabReport(
  dbHandle: DatabaseHandle,
  snapshot: CurriculumSnapshot,
  payload: MlLabReportPayload,
): MlLabReportResponse {
  const loadedModule = snapshot.modulesById.get(payload.module_id);
  if (!loadedModule) {
    throw new GradingServiceError(
      `Module "${payload.module_id}" not found`,
      404,
    );
  }

  const unit = loadedModule.config.units.find(
    (u) =>
      (u.type === "lab" || u.type === "capstone") && u.id === payload.unit_id,
  );
  if (!unit || (unit.type !== "lab" && unit.type !== "capstone")) {
    throw new GradingServiceError(
      `ML unit "${payload.unit_id}" not found in module "${payload.module_id}"`,
      404,
    );
  }

  if (unit.lab_runtime !== "ml") {
    throw new GradingServiceError(
      `Unit "${unit.id}" has runtime "${unit.lab_runtime}", expected "ml"`,
      400,
    );
  }

  const failures: string[] = [];

  if (!payload.split_meta.scaler_fit_on_train_only) {
    failures.push(
      "Sanity gate failed: scaler_fit_on_train_only must be true (preprocessing leakage detected).",
    );
  }
  if (!payload.split_meta.no_target_leakage) {
    failures.push(
      "Sanity gate failed: no_target_leakage must be true (target leakage detected).",
    );
  }

  const thresholds = unit.ml_thresholds;
  if (thresholds && Object.keys(thresholds).length > 0) {
    for (const [metricName, rule] of Object.entries(thresholds)) {
      const actual = payload.metrics[metricName];
      if (actual === undefined || !Number.isFinite(actual)) {
        failures.push(`Missing required metric "${metricName}".`);
        continue;
      }
      if (rule.min !== undefined && actual < rule.min) {
        failures.push(
          `Metric "${metricName}"=${actual} is below minimum threshold ${rule.min}.`,
        );
      }
      if (rule.max !== undefined && actual > rule.max) {
        failures.push(
          `Metric "${metricName}"=${actual} exceeds maximum threshold ${rule.max}.`,
        );
      }
    }
  } else if (Object.keys(payload.metrics).length === 0) {
    failures.push("Report must include at least one numeric evaluation metric.");
  }

  const passed = failures.length === 0;
  const { status, grillMeUnlocked } = upsertGradedUnitProgress({
    dbHandle,
    moduleId: loadedModule.config.id,
    unitId: unit.id,
    unitType: unit.type,
    passed,
    commitSha: payload.commit_sha ?? null,
    eventMeta: {
      source: "ml_report",
      metrics: payload.metrics,
      splitMeta: payload.split_meta,
    },
  });

  return MlLabReportResponseSchema.parse({
    ok: true,
    moduleId: loadedModule.config.id,
    unitId: unit.id,
    unitType: unit.type,
    passed,
    status,
    failures,
    metricsEvaluated: payload.metrics,
    grillMeUnlocked,
  });
}
