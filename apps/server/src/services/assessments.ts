import { and, eq } from "drizzle-orm";
import {
  DEFAULT_LOCALE,
  type AssessmentAnswer,
  type AssessmentQuestion,
  type Locale,
  type ModuleUnit,
  type QuestionResult,
  type SubmitAssessmentRequest,
  type SubmitAssessmentResponse,
} from "@learnforge/shared";
import {
  learningEvents,
  testAttempts,
  unitProgress,
  type DatabaseHandle,
} from "../db/index.js";
import {
  localizeQuestionExplanation,
  type LoadedModule,
} from "../curriculum/loader.js";
import { isCompletedStatus, roundPercent } from "./progress.js";

export class AssessmentSubmissionError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "AssessmentSubmissionError";
    this.statusCode = statusCode;
  }
}

export function gradeQuestion(
  question: AssessmentQuestion,
  answer: AssessmentAnswer | undefined,
): boolean {
  if (!answer || answer.kind !== question.kind) {
    return false;
  }

  switch (question.kind) {
    case "spot_the_bug": {
      if (answer.kind !== "spot_the_bug") return false;
      const expected = Array.from(new Set(question.correct_lines)).sort(
        (a, b) => a - b,
      );
      const actual = Array.from(new Set(answer.selectedLines)).sort(
        (a, b) => a - b,
      );
      if (expected.length !== actual.length) return false;
      return expected.every((line, idx) => line === actual[idx]);
    }

    case "parsons_order": {
      if (answer.kind !== "parsons_order") return false;
      if (answer.orderedIds.length !== question.correct_order.length) {
        return false;
      }
      return question.correct_order.every(
        (id, idx) => id === answer.orderedIds[idx],
      );
    }

    case "config_fix": {
      if (answer.kind !== "config_fix") return false;
      const trimmed = answer.value.trim();
      return question.accepted_patterns.some((pattern) =>
        new RegExp(pattern).test(trimmed),
      );
    }

    case "scenario_choice": {
      if (answer.kind !== "scenario_choice") return false;
      return answer.selectedOptionId === question.correct_option_id;
    }
  }
}

export function isBasicUnit(unit: ModuleUnit): boolean {
  if (unit.type === "feynman") {
    return true;
  }
  if (unit.type === "lab") {
    return unit.level === "under_the_hood" || unit.level === "clean_build";
  }
  return false;
}

export function submitAssessment(
  handle: DatabaseHandle,
  loadedModule: LoadedModule,
  req: SubmitAssessmentRequest,
  locale: Locale = req.locale ?? DEFAULT_LOCALE,
): SubmitAssessmentResponse {
  if (req.testType === "warmup") {
    throw new AssessmentSubmissionError(
      "Warmup submissions must use POST /api/warmup/submit",
      400,
    );
  }

  const assessmentFile =
    req.testType === "pretest" ? loadedModule.pretest : loadedModule.posttest;

  const answersByQuestionId = new Map<string, AssessmentAnswer>();
  for (const answer of req.answers) {
    answersByQuestionId.set(answer.questionId, answer);
  }

  const results: QuestionResult[] = [];
  let correctCount = 0;

  for (const question of assessmentFile.questions) {
    const answer = answersByQuestionId.get(question.id);
    const correct = gradeQuestion(question, answer);
    if (correct) {
      correctCount += 1;
    }
    results.push({
      questionId: question.id,
      correct,
      explanation: localizeQuestionExplanation(question, locale),
    });
  }

  const score = roundPercent(
    (correctCount / assessmentFile.questions.length) * 100,
  );
  const now = Date.now();
  const moduleId = loadedModule.config.id;

  let passed = false;
  let skippedBasicUnits = false;

  const runTx = handle.sqlite.transaction(() => {
    handle.db
      .insert(testAttempts)
      .values({
        moduleId,
        testType: req.testType,
        score,
        answersJson: JSON.stringify(req.answers),
        createdAt: now,
      })
      .run();

    if (req.testType === "pretest") {
      passed = score >= loadedModule.config.pass_thresholds.pretest_skip_score;

      const existingPretest = handle.db
        .select()
        .from(unitProgress)
        .where(
          and(
            eq(unitProgress.moduleId, moduleId),
            eq(unitProgress.unitId, "pretest"),
          ),
        )
        .get();

      const nextPretestStatus =
        existingPretest?.status === "passed" ||
        existingPretest?.status === "mastered"
          ? existingPretest.status
          : passed
            ? "passed"
            : "in_progress";
      const nextPretestScore =
        existingPretest?.score != null
          ? Math.max(existingPretest.score, score)
          : score;

      if (existingPretest) {
        handle.db
          .update(unitProgress)
          .set({
            status: nextPretestStatus,
            score: nextPretestScore,
            updatedAt: now,
          })
          .where(
            and(
              eq(unitProgress.moduleId, moduleId),
              eq(unitProgress.unitId, "pretest"),
            ),
          )
          .run();
      } else {
        handle.db
          .insert(unitProgress)
          .values({
            moduleId,
            unitId: "pretest",
            unitType: "pretest",
            status: nextPretestStatus,
            score: nextPretestScore,
            commitSha: null,
            updatedAt: now,
          })
          .run();
      }

      if (passed) {
        const basicUnits = loadedModule.config.units.filter(isBasicUnit);
        for (const unit of basicUnits) {
          const existingUnit = handle.db
            .select()
            .from(unitProgress)
            .where(
              and(
                eq(unitProgress.moduleId, moduleId),
                eq(unitProgress.unitId, unit.id),
              ),
            )
            .get();

          if (!existingUnit) {
            handle.db
              .insert(unitProgress)
              .values({
                moduleId,
                unitId: unit.id,
                unitType: unit.type,
                status: "skipped",
                score: null,
                commitSha: null,
                updatedAt: now,
              })
              .run();
          } else if (
            existingUnit.status === "in_progress" ||
            existingUnit.status === "skipped"
          ) {
            handle.db
              .update(unitProgress)
              .set({
                status: "skipped",
                updatedAt: now,
              })
              .where(
                and(
                  eq(unitProgress.moduleId, moduleId),
                  eq(unitProgress.unitId, unit.id),
                ),
              )
              .run();
          }
        }
        skippedBasicUnits = basicUnits.length > 0;
      }
    } else {
      passed = score >= loadedModule.config.pass_thresholds.posttest_pass_score;

      const existingPosttest = handle.db
        .select()
        .from(unitProgress)
        .where(
          and(
            eq(unitProgress.moduleId, moduleId),
            eq(unitProgress.unitId, "posttest"),
          ),
        )
        .get();

      const wasAlreadyCompleted =
        existingPosttest !== undefined &&
        isCompletedStatus(existingPosttest.status);

      const nextPosttestStatus =
        existingPosttest?.status === "mastered"
          ? "mastered"
          : passed
            ? "passed"
            : wasAlreadyCompleted && existingPosttest
              ? existingPosttest.status
              : "in_progress";

      const nextPosttestScore =
        existingPosttest?.score != null
          ? Math.max(existingPosttest.score, score)
          : score;

      if (existingPosttest) {
        handle.db
          .update(unitProgress)
          .set({
            status: nextPosttestStatus,
            score: nextPosttestScore,
            updatedAt: now,
          })
          .where(
            and(
              eq(unitProgress.moduleId, moduleId),
              eq(unitProgress.unitId, "posttest"),
            ),
          )
          .run();
      } else {
        handle.db
          .insert(unitProgress)
          .values({
            moduleId,
            unitId: "posttest",
            unitType: "posttest",
            status: nextPosttestStatus,
            score: nextPosttestScore,
            commitSha: null,
            updatedAt: now,
          })
          .run();
      }

      if (passed && !wasAlreadyCompleted) {
        handle.db
          .insert(learningEvents)
          .values({
            moduleId,
            unitId: "posttest",
            eventType: "posttest_passed",
            metaJson: JSON.stringify({ score }),
            createdAt: now,
          })
          .run();
      }
    }
  });

  runTx();

  return {
    moduleId,
    testType: req.testType,
    score,
    passed,
    skippedBasicUnits,
    results,
  };
}
