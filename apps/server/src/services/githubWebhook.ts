import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  GitHubGradeWebhookResponseSchema,
  type GitHubGradeWebhookPayload,
  type GitHubGradeWebhookResponse,
  type UnitStatus,
} from "@learnforge/shared";
import type { CurriculumSnapshot } from "../curriculum/loader.js";
import {
  learningEvents,
  unitProgress,
  type DatabaseHandle,
} from "../db/index.js";
import { isCompletedStatus } from "./progress.js";

const SIGNATURE_HEADER_REGEX = /^sha256=([0-9a-f]{64})$/i;

export class WebhookProcessingError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "WebhookProcessingError";
    this.statusCode = statusCode;
  }
}

export function signGitHubWebhookPayload(
  rawBody: Buffer | string,
  secret: string,
): string {
  const buf = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  const hex = crypto.createHmac("sha256", secret).update(buf).digest("hex");
  return `sha256=${hex}`;
}

export function verifyGitHubWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | string[] | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || secret.trim().length === 0) {
    return false;
  }
  if (typeof signatureHeader !== "string") {
    return false;
  }

  const match = SIGNATURE_HEADER_REGEX.exec(signatureHeader.trim());
  const hexDigest = match?.[1];
  if (!hexDigest) {
    return false;
  }

  const buf = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
  const expected = crypto.createHmac("sha256", secret).update(buf).digest();
  const candidate = Buffer.from(hexDigest, "hex");

  if (candidate.length !== expected.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidate, expected);
}

export function processGitHubGradeWebhook(
  handle: DatabaseHandle,
  curriculumSnapshot: CurriculumSnapshot,
  payload: GitHubGradeWebhookPayload,
): GitHubGradeWebhookResponse {
  const loadedModule = curriculumSnapshot.modulesById.get(payload.module_id);
  if (!loadedModule) {
    throw new WebhookProcessingError(
      `Module "${payload.module_id}" not found`,
      404,
    );
  }

  const unit = loadedModule.config.units.find((u) => u.id === payload.unit_id);
  if (!unit) {
    throw new WebhookProcessingError(
      `Unit "${payload.unit_id}" not found in module "${payload.module_id}"`,
      404,
    );
  }

  if (unit.type !== "lab" && unit.type !== "capstone") {
    throw new WebhookProcessingError(
      `Unit "${payload.unit_id}" has type "${unit.type}" and cannot be graded via GitHub webhook`,
      400,
    );
  }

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

    if (payload.status === "passed") {
      const nextStatus: UnitStatus =
        existing?.status === "mastered" ? "mastered" : "passed";
      const wasAlreadyPassed =
        existing?.status === "passed" || existing?.status === "mastered";

      if (existing) {
        handle.db
          .update(unitProgress)
          .set({
            status: nextStatus,
            commitSha: payload.commit_sha,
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
            commitSha: payload.commit_sha,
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
              source: "github_actions",
              commitSha: payload.commit_sha,
              logTail: payload.log_tail.slice(-1000),
            }),
            createdAt: now,
          })
          .run();
      }

      return nextStatus;
    }

    // Failed CI run: never downgrade an already passed/skipped/mastered unit
    if (existing && isCompletedStatus(existing.status)) {
      return existing.status;
    }
    if (existing) {
      handle.db
        .update(unitProgress)
        .set({
          status: "in_progress",
          commitSha: payload.commit_sha,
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
        commitSha: payload.commit_sha,
        updatedAt: now,
      })
      .run();
    return "in_progress";
  });

  const finalStatus = runTx();

  const grillMeUnlocked =
    unitType === "capstone" &&
    (finalStatus === "passed" || finalStatus === "mastered");

  return GitHubGradeWebhookResponseSchema.parse({
    ok: true,
    moduleId,
    unitId,
    unitType,
    unitStatus: finalStatus,
    grillMeUnlocked,
  });
}
