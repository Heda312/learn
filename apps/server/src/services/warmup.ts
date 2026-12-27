import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  AssessmentAnswerSchema,
  DEFAULT_LOCALE,
  type AssessmentAnswer,
  type Locale,
  type QuestionResult,
  type SubmitWarmupRequest,
  type SubmitWarmupResponse,
  type WarmupItem,
  type WarmupMistakeItem,
  type WarmupQuestionItem,
  type WarmupResponse,
} from "@learnforge/shared";
import {
  learningEvents,
  mistakeLogs,
  testAttempts,
  unitProgress,
  type DatabaseHandle,
  type LearnForgeDb,
} from "../db/index.js";
import {
  localizeQuestionExplanation,
  sanitizeQuestionForClient,
  type CurriculumSnapshot,
} from "../curriculum/loader.js";
import { gradeQuestion } from "./assessments.js";
import { toMistakeLogItem } from "./mistakes.js";
import { roundPercent } from "./progress.js";

const StoredAnswersSchema = z.array(AssessmentAnswerSchema);

export class WarmupValidationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "WarmupValidationError";
    this.statusCode = statusCode;
  }
}

function parseStoredAnswers(rawJson: string): Map<string, AssessmentAnswer> {
  const byId = new Map<string, AssessmentAnswer>();
  try {
    const parsedJson = JSON.parse(rawJson) as unknown;
    const validated = StoredAnswersSchema.safeParse(parsedJson);
    if (!validated.success) {
      return byId;
    }
    for (const answer of validated.data) {
      byId.set(answer.questionId, answer);
    }
  } catch {
    return byId;
  }
  return byId;
}

export function selectWarmupItems(
  db: LearnForgeDb,
  snapshot: CurriculumSnapshot,
  limit = 3,
  locale: Locale = DEFAULT_LOCALE,
): WarmupResponse {
  const safeLimit = Math.max(1, Math.min(10, Math.floor(limit)));

  const allMistakes = db.select().from(mistakeLogs).all();
  allMistakes.sort((a, b) => {
    const aReview = a.lastReview === null ? -1 : a.lastReview;
    const bReview = b.lastReview === null ? -1 : b.lastReview;
    if (aReview !== bReview) return aReview - bReview;
    if (a.reviewCnt !== b.reviewCnt) return a.reviewCnt - b.reviewCnt;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id - b.id;
  });

  const mistakePool: WarmupMistakeItem[] = allMistakes.map((row) => ({
    itemId: `mistake:${row.id}`,
    source: "mistake_log",
    mistake: toMistakeLogItem(row),
  }));

  const posttestAttempts = db
    .select()
    .from(testAttempts)
    .where(eq(testAttempts.testType, "posttest"))
    .orderBy(desc(testAttempts.createdAt), desc(testAttempts.id))
    .all();

  const latestAttemptByModule = new Map<string, string>();
  const posttestModuleOrder: string[] = [];
  const seenModules = new Set<string>();

  for (const attempt of posttestAttempts) {
    if (!snapshot.modulesById.has(attempt.moduleId)) continue;
    if (!latestAttemptByModule.has(attempt.moduleId)) {
      latestAttemptByModule.set(attempt.moduleId, attempt.answersJson);
    }
    if (!seenModules.has(attempt.moduleId)) {
      seenModules.add(attempt.moduleId);
      posttestModuleOrder.push(attempt.moduleId);
    }
  }

  const posttestProgressRows = db
    .select()
    .from(unitProgress)
    .where(eq(unitProgress.unitId, "posttest"))
    .all();

  for (const row of posttestProgressRows) {
    if (!snapshot.modulesById.has(row.moduleId)) continue;
    if (!seenModules.has(row.moduleId)) {
      seenModules.add(row.moduleId);
      posttestModuleOrder.push(row.moduleId);
    }
  }

  const missedQuestions: WarmupQuestionItem[] = [];
  const otherQuestions: WarmupQuestionItem[] = [];

  for (const moduleId of posttestModuleOrder) {
    const loadedModule = snapshot.modulesById.get(moduleId);
    if (!loadedModule) continue;

    const latestAnswersJson = latestAttemptByModule.get(moduleId);
    const answersById = latestAnswersJson
      ? parseStoredAnswers(latestAnswersJson)
      : null;

    for (const question of loadedModule.posttest.questions) {
      const warmupQuestion: WarmupQuestionItem = {
        itemId: `posttest:${moduleId}:${question.id}`,
        source: "posttest_question",
        moduleId,
        question: sanitizeQuestionForClient(question, locale),
      };

      if (answersById) {
        const wasCorrect = gradeQuestion(question, answersById.get(question.id));
        if (!wasCorrect) {
          missedQuestions.push(warmupQuestion);
          continue;
        }
      }
      otherQuestions.push(warmupQuestion);
    }
  }

  const questionPool: WarmupQuestionItem[] = [
    ...missedQuestions,
    ...otherQuestions,
  ];

  const selected: WarmupItem[] = [];
  let mistakeIdx = 0;
  let questionIdx = 0;

  if (mistakePool.length > 0 && questionPool.length > 0) {
    const targetMistakes = Math.min(
      mistakePool.length,
      Math.max(1, safeLimit - 1),
    );
    while (mistakeIdx < targetMistakes && selected.length < safeLimit) {
      const item = mistakePool[mistakeIdx];
      if (item) selected.push(item);
      mistakeIdx += 1;
    }

    const targetQuestions = Math.min(
      questionPool.length,
      safeLimit - selected.length,
    );
    while (questionIdx < targetQuestions && selected.length < safeLimit) {
      const item = questionPool[questionIdx];
      if (item) selected.push(item);
      questionIdx += 1;
    }
  }

  while (selected.length < safeLimit && mistakeIdx < mistakePool.length) {
    const item = mistakePool[mistakeIdx];
    if (item) selected.push(item);
    mistakeIdx += 1;
  }

  while (selected.length < safeLimit && questionIdx < questionPool.length) {
    const item = questionPool[questionIdx];
    if (item) selected.push(item);
    questionIdx += 1;
  }

  return {
    items: selected,
    totalAvailable: mistakePool.length + questionPool.length,
  };
}

export function submitWarmup(
  handle: DatabaseHandle,
  snapshot: CurriculumSnapshot,
  req: SubmitWarmupRequest,
  locale: Locale = req.locale ?? DEFAULT_LOCALE,
): SubmitWarmupResponse {
  const gradedPairs: Array<{
    moduleId: string;
    answer: AssessmentAnswer;
    result: QuestionResult;
  }> = [];

  for (const entry of req.answers) {
    const loadedModule = snapshot.modulesById.get(entry.moduleId);
    if (!loadedModule) {
      throw new WarmupValidationError(
        `Unknown module "${entry.moduleId}" in warmup submission`,
        400,
      );
    }

    const question = loadedModule.posttest.questions.find(
      (q) => q.id === entry.answer.questionId,
    );
    if (!question) {
      throw new WarmupValidationError(
        `Unknown posttest question "${entry.answer.questionId}" in module "${entry.moduleId}"`,
        400,
      );
    }

    const correct = gradeQuestion(question, entry.answer);
    gradedPairs.push({
      moduleId: entry.moduleId,
      answer: entry.answer,
      result: {
        questionId: question.id,
        correct,
        explanation: localizeQuestionExplanation(question, locale),
      },
    });
  }

  const now = Date.now();
  const uniqueMistakeIds = Array.from(new Set(req.reviewedMistakeIds));
  const results = gradedPairs.map((pair) => pair.result);
  const correctCount = results.filter((r) => r.correct).length;
  const score =
    results.length > 0
      ? roundPercent((correctCount / results.length) * 100)
      : null;

  let reviewedCount = 0;
  let firstReviewedModuleId: string | undefined;

  const runTx = handle.sqlite.transaction(() => {
    for (const mistakeId of uniqueMistakeIds) {
      const existing = handle.db
        .select()
        .from(mistakeLogs)
        .where(eq(mistakeLogs.id, mistakeId))
        .get();
      if (!existing) continue;

      if (!firstReviewedModuleId) {
        firstReviewedModuleId = existing.moduleId;
      }

      handle.db
        .update(mistakeLogs)
        .set({
          reviewCnt: existing.reviewCnt + 1,
          lastReview: now,
        })
        .where(eq(mistakeLogs.id, mistakeId))
        .run();
      reviewedCount += 1;
    }

    if (gradedPairs.length > 0) {
      const groupedByModule = new Map<
        string,
        Array<{ answer: AssessmentAnswer; correct: boolean }>
      >();
      for (const pair of gradedPairs) {
        const list = groupedByModule.get(pair.moduleId) ?? [];
        list.push({ answer: pair.answer, correct: pair.result.correct });
        groupedByModule.set(pair.moduleId, list);
      }

      for (const [moduleId, items] of groupedByModule.entries()) {
        const modCorrect = items.filter((item) => item.correct).length;
        const modScore = roundPercent((modCorrect / items.length) * 100);
        handle.db
          .insert(testAttempts)
          .values({
            moduleId,
            testType: "warmup",
            score: modScore,
            answersJson: JSON.stringify(items.map((item) => item.answer)),
            createdAt: now,
          })
          .run();
      }
    }

    if (reviewedCount > 0 || gradedPairs.length > 0) {
      const eventModuleId =
        gradedPairs[0]?.moduleId ?? firstReviewedModuleId ?? "global";
      handle.db
        .insert(learningEvents)
        .values({
          moduleId: eventModuleId,
          unitId: "warmup",
          eventType: "warmup_done",
          metaJson: JSON.stringify({
            reviewedCount,
            questionsAnswered: gradedPairs.length,
            score,
          }),
          createdAt: now,
        })
        .run();
    }
  });

  runTx();

  return {
    ok: true,
    reviewedCount,
    score,
    results,
  };
}
