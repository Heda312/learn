import { and, asc, eq } from "drizzle-orm";
import {
  AssessmentFileSchema,
  AssessmentQuestionSchema,
  DEFAULT_LOCALE,
  type ActiveQuestionItem,
  type AssessmentFile,
  type AssessmentQuestion,
  type AssessmentTestType,
  type BaseQuestionPreview,
  type CustomQuestionExportScope,
  type CustomQuestionModuleSummary,
  type CustomQuestionOverlayItem,
  type CustomQuestionsOverviewResponse,
  type DeleteCustomQuestionResponse,
  type ImportCustomQuestionsRequest,
  type ImportCustomQuestionsResponse,
  type Locale,
  type ModuleCustomQuestionsResponse,
  type ReorderCustomQuestionsRequest,
  type ReorderCustomQuestionsResponse,
} from "@learnforge/shared";
import type {
  CurriculumLoader,
  CurriculumSnapshot,
  CustomQuestionOverlayRecord,
  CustomQuestionSetRecord,
  LoadedModule,
} from "../curriculum/loader.js";
import {
  customQuestions,
  customQuestionSets,
  type CustomQuestionRow,
  type DatabaseHandle,
  type LearnForgeDb,
} from "../db/index.js";

export class CustomQuestionError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "CustomQuestionError";
    this.statusCode = statusCode;
  }
}

function parseStoredQuestion(rawJson: string): AssessmentQuestion | null {
  try {
    const parsedJson = JSON.parse(rawJson) as unknown;
    const validated = AssessmentQuestionSchema.safeParse(parsedJson);
    if (!validated.success) {
      return null;
    }
    return validated.data;
  } catch {
    return null;
  }
}

function parseStringArrayJson(rawJson: string | null | undefined): string[] {
  if (!rawJson) return [];
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.length > 0);
  } catch {
    return [];
  }
}

function getBaseAssessment(
  loadedModule: LoadedModule,
  testType: AssessmentTestType,
): AssessmentFile {
  return testType === "pretest"
    ? (loadedModule.basePretest ?? loadedModule.pretest)
    : (loadedModule.basePosttest ?? loadedModule.posttest);
}

function getMergedAssessment(
  loadedModule: LoadedModule,
  testType: AssessmentTestType,
): AssessmentFile {
  return testType === "pretest" ? loadedModule.pretest : loadedModule.posttest;
}

export function listAllCustomQuestionOverlays(
  db: LearnForgeDb,
): CustomQuestionOverlayRecord[] {
  const rows = db
    .select()
    .from(customQuestions)
    .orderBy(asc(customQuestions.createdAt), asc(customQuestions.id))
    .all();

  const records: CustomQuestionOverlayRecord[] = [];
  for (const row of rows) {
    const question = parseStoredQuestion(row.questionJson);
    if (!question) {
      continue;
    }
    records.push({
      moduleId: row.moduleId,
      testType: row.testType,
      question,
    });
  }
  return records;
}

export function listAllCustomQuestionSets(
  db: LearnForgeDb,
): CustomQuestionSetRecord[] {
  const rows = db.select().from(customQuestionSets).all();
  return rows.map((row) => ({
    moduleId: row.moduleId,
    testType: row.testType,
    orderedIds: parseStringArrayJson(row.orderedIdsJson),
    hiddenBaseIds: parseStringArrayJson(row.hiddenBaseIdsJson),
  }));
}

function getQuestionSetRow(
  db: LearnForgeDb,
  moduleId: string,
  testType: AssessmentTestType,
): { orderedIds: string[]; hiddenBaseIds: string[] } {
  const row = db
    .select()
    .from(customQuestionSets)
    .where(
      and(
        eq(customQuestionSets.moduleId, moduleId),
        eq(customQuestionSets.testType, testType),
      ),
    )
    .get();

  if (!row) {
    return { orderedIds: [], hiddenBaseIds: [] };
  }
  return {
    orderedIds: parseStringArrayJson(row.orderedIdsJson),
    hiddenBaseIds: parseStringArrayJson(row.hiddenBaseIdsJson),
  };
}

function upsertQuestionSetRow(
  db: LearnForgeDb,
  moduleId: string,
  testType: AssessmentTestType,
  orderedIds: string[],
  hiddenBaseIds: string[],
  now: number,
): void {
  const dedupOrdered = Array.from(new Set(orderedIds));
  const dedupHidden = Array.from(new Set(hiddenBaseIds));

  if (dedupOrdered.length === 0 && dedupHidden.length === 0) {
    db.delete(customQuestionSets)
      .where(
        and(
          eq(customQuestionSets.moduleId, moduleId),
          eq(customQuestionSets.testType, testType),
        ),
      )
      .run();
    return;
  }

  const existing = db
    .select()
    .from(customQuestionSets)
    .where(
      and(
        eq(customQuestionSets.moduleId, moduleId),
        eq(customQuestionSets.testType, testType),
      ),
    )
    .get();

  if (existing) {
    db.update(customQuestionSets)
      .set({
        orderedIdsJson: JSON.stringify(dedupOrdered),
        hiddenBaseIdsJson: JSON.stringify(dedupHidden),
        updatedAt: now,
      })
      .where(
        and(
          eq(customQuestionSets.moduleId, moduleId),
          eq(customQuestionSets.testType, testType),
        ),
      )
      .run();
  } else {
    db.insert(customQuestionSets)
      .values({
        moduleId,
        testType,
        orderedIdsJson: JSON.stringify(dedupOrdered),
        hiddenBaseIdsJson: JSON.stringify(dedupHidden),
        updatedAt: now,
      })
      .run();
  }
}

export function listCustomQuestionsOverview(
  db: LearnForgeDb,
  snapshot: CurriculumSnapshot,
  _locale: Locale = DEFAULT_LOCALE,
): CustomQuestionsOverviewResponse {
  const allRows = db
    .select()
    .from(customQuestions)
    .orderBy(asc(customQuestions.createdAt), asc(customQuestions.id))
    .all();

  const countByKey = new Map<string, number>();
  for (const row of allRows) {
    if (!parseStoredQuestion(row.questionJson)) continue;
    const key = `${row.moduleId}:${row.testType}`;
    countByKey.set(key, (countByKey.get(key) ?? 0) + 1);
  }

  const modules: CustomQuestionModuleSummary[] = Array.from(
    snapshot.modulesById.values(),
  )
    .sort((a, b) => a.config.id.localeCompare(b.config.id))
    .map((loaded) => {
      const basePre = loaded.basePretest ?? loaded.pretest;
      const basePost = loaded.basePosttest ?? loaded.posttest;
      return {
        moduleId: loaded.config.id,
        title: loaded.config.title,
        domain: loaded.config.domain,
        basePretestCount: basePre.questions.length,
        customPretestCount: countByKey.get(`${loaded.config.id}:pretest`) ?? 0,
        basePosttestCount: basePost.questions.length,
        customPosttestCount:
          countByKey.get(`${loaded.config.id}:posttest`) ?? 0,
      };
    });

  return { modules };
}

function getModuleCustomRows(
  db: LearnForgeDb,
  moduleId: string,
  testType: AssessmentTestType,
): CustomQuestionRow[] {
  return db
    .select()
    .from(customQuestions)
    .where(
      and(
        eq(customQuestions.moduleId, moduleId),
        eq(customQuestions.testType, testType),
      ),
    )
    .orderBy(asc(customQuestions.createdAt), asc(customQuestions.id))
    .all();
}

export function getModuleCustomQuestions(
  db: LearnForgeDb,
  loadedModule: LoadedModule,
  testType: AssessmentTestType,
): ModuleCustomQuestionsResponse {
  const baseFile = getBaseAssessment(loadedModule, testType);
  const mergedFile = getMergedAssessment(loadedModule, testType);
  const baseIds = new Set(baseFile.questions.map((q) => q.id));

  const rows = getModuleCustomRows(db, loadedModule.config.id, testType);
  const setConfig = getQuestionSetRow(db, loadedModule.config.id, testType);
  const customItems: CustomQuestionOverlayItem[] = [];
  const customIdSet = new Set<string>();

  for (const row of rows) {
    const question = parseStoredQuestion(row.questionJson);
    if (!question) continue;
    customIdSet.add(question.id);
    customItems.push({
      id: row.id,
      moduleId: loadedModule.config.id,
      testType,
      questionId: row.questionId,
      question,
      overridesBase: baseIds.has(question.id),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  const baseQuestions: BaseQuestionPreview[] = baseFile.questions.map(
    (question) => ({
      question,
      overridden: customIdSet.has(question.id),
    }),
  );

  const activeQuestions: ActiveQuestionItem[] = mergedFile.questions.map(
    (question) => {
      const isBase = baseIds.has(question.id);
      const isCustom = customIdSet.has(question.id);
      const source = isBase
        ? isCustom
          ? "git_override"
          : "git"
        : "custom";
      return { question, source };
    },
  );

  const validHiddenBaseIds = setConfig.hiddenBaseIds.filter(
    (id) => baseIds.has(id) && !customIdSet.has(id),
  );
  const hasCustomOrder = setConfig.orderedIds.length > 0;
  const hasAnyOverlay =
    customItems.length > 0 || validHiddenBaseIds.length > 0 || hasCustomOrder;

  return {
    moduleId: loadedModule.config.id,
    testType,
    baseCount: baseFile.questions.length,
    customCount: customItems.length,
    mergedCount: mergedFile.questions.length,
    baseQuestions,
    customQuestions: customItems,
    activeQuestions,
    hiddenBaseIds: validHiddenBaseIds,
    hasCustomOrder,
    hasAnyOverlay,
  };
}

export function importCustomQuestions(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
  req: ImportCustomQuestionsRequest,
): ImportCustomQuestionsResponse {
  const loadedModule = curriculumLoader.getSnapshot().modulesById.get(moduleId);
  if (!loadedModule) {
    throw new CustomQuestionError(`Module "${moduleId}" not found`, 404);
  }

  const now = Date.now();
  let createdCount = 0;
  let updatedCount = 0;
  let replacedCount = 0;

  const runTx = handle.sqlite.transaction(() => {
    const existingRows = getModuleCustomRows(handle.db, moduleId, req.testType);
    const setConfig = getQuestionSetRow(handle.db, moduleId, req.testType);
    const incomingIds = new Set(req.questions.map((q) => q.id));

    if (req.mode === "replace_custom") {
      if (existingRows.length > 0) {
        const deleted = handle.db
          .delete(customQuestions)
          .where(
            and(
              eq(customQuestions.moduleId, moduleId),
              eq(customQuestions.testType, req.testType),
            ),
          )
          .returning()
          .all();
        replacedCount = deleted.length;
      }

      for (const question of req.questions) {
        handle.db
          .insert(customQuestions)
          .values({
            moduleId,
            testType: req.testType,
            questionId: question.id,
            questionJson: JSON.stringify(question),
            createdAt: now,
            updatedAt: now,
          })
          .run();
        createdCount += 1;
      }

      const nextHidden = setConfig.hiddenBaseIds.filter(
        (id) => !incomingIds.has(id),
      );
      upsertQuestionSetRow(
        handle.db,
        moduleId,
        req.testType,
        [],
        nextHidden,
        now,
      );
      return;
    }

    const existingByQuestionId = new Map<string, CustomQuestionRow>();
    for (const row of existingRows) {
      existingByQuestionId.set(row.questionId, row);
    }

    const nextOrdered = [...setConfig.orderedIds];
    for (const question of req.questions) {
      const existing = existingByQuestionId.get(question.id);
      if (existing) {
        handle.db
          .update(customQuestions)
          .set({
            questionJson: JSON.stringify(question),
            updatedAt: now,
          })
          .where(eq(customQuestions.id, existing.id))
          .run();
        updatedCount += 1;
      } else {
        handle.db
          .insert(customQuestions)
          .values({
            moduleId,
            testType: req.testType,
            questionId: question.id,
            questionJson: JSON.stringify(question),
            createdAt: now,
            updatedAt: now,
          })
          .run();
        createdCount += 1;
        if (nextOrdered.length > 0 && !nextOrdered.includes(question.id)) {
          nextOrdered.push(question.id);
        }
      }
    }

    const nextHidden = setConfig.hiddenBaseIds.filter(
      (id) => !incomingIds.has(id),
    );
    upsertQuestionSetRow(
      handle.db,
      moduleId,
      req.testType,
      nextOrdered,
      nextHidden,
      now,
    );
  });

  runTx();

  const nextSnapshot = curriculumLoader.load();
  const updatedModule = nextSnapshot.modulesById.get(moduleId);
  const totalCustomCount = getModuleCustomRows(
    handle.db,
    moduleId,
    req.testType,
  ).length;
  const totalMergedCount = updatedModule
    ? getMergedAssessment(updatedModule, req.testType).questions.length
    : totalCustomCount;

  return {
    ok: true,
    moduleId,
    testType: req.testType,
    importedCount: req.questions.length,
    createdCount,
    updatedCount,
    replacedCount,
    totalCustomCount,
    totalMergedCount,
  };
}

export function deleteCustomQuestion(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
  testType: AssessmentTestType,
  questionId: string,
  options?: { hideBase?: boolean },
): DeleteCustomQuestionResponse {
  const loadedModule = curriculumLoader.getSnapshot().modulesById.get(moduleId);
  if (!loadedModule) {
    throw new CustomQuestionError(`Module "${moduleId}" not found`, 404);
  }

  const baseFile = getBaseAssessment(loadedModule, testType);
  const mergedFile = getMergedAssessment(loadedModule, testType);
  const isBaseQuestion = baseFile.questions.some((q) => q.id === questionId);
  const hideBase = options?.hideBase === true;
  const now = Date.now();

  if (hideBase && isBaseQuestion) {
    const remainingActive = mergedFile.questions.filter(
      (q) => q.id !== questionId,
    );
    if (remainingActive.length === 0) {
      throw new CustomQuestionError(
        "Cannot remove the last remaining active question from this assessment.",
        400,
      );
    }

    let deletedCount = 0;
    const runTx = handle.sqlite.transaction(() => {
      const deleted = handle.db
        .delete(customQuestions)
        .where(
          and(
            eq(customQuestions.moduleId, moduleId),
            eq(customQuestions.testType, testType),
            eq(customQuestions.questionId, questionId),
          ),
        )
        .returning()
        .all();

      const setConfig = getQuestionSetRow(handle.db, moduleId, testType);
      const nextHidden = Array.from(
        new Set([...setConfig.hiddenBaseIds, questionId]),
      );
      const nextOrdered = setConfig.orderedIds.filter(
        (id) => id !== questionId,
      );
      upsertQuestionSetRow(
        handle.db,
        moduleId,
        testType,
        nextOrdered,
        nextHidden,
        now,
      );
      deletedCount = Math.max(1, deleted.length);
    });

    runTx();

    const nextSnapshot = curriculumLoader.load();
    const updatedModule = nextSnapshot.modulesById.get(moduleId);
    const totalCustomCount = getModuleCustomRows(
      handle.db,
      moduleId,
      testType,
    ).length;
    const totalMergedCount = updatedModule
      ? getMergedAssessment(updatedModule, testType).questions.length
      : totalCustomCount;

    return {
      ok: true,
      deletedCount,
      totalCustomCount,
      totalMergedCount,
    };
  }

  if (!isBaseQuestion) {
    const remainingActive = mergedFile.questions.filter(
      (q) => q.id !== questionId,
    );
    if (remainingActive.length === 0 && !loadedModule.hasGitBase) {
      throw new CustomQuestionError(
        "Cannot delete the last remaining question in a custom module.",
        400,
      );
    }
  }

  const deleted = handle.db
    .delete(customQuestions)
    .where(
      and(
        eq(customQuestions.moduleId, moduleId),
        eq(customQuestions.testType, testType),
        eq(customQuestions.questionId, questionId),
      ),
    )
    .returning()
    .all();

  if (deleted.length === 0) {
    throw new CustomQuestionError(
      `Custom question "${questionId}" not found in "${moduleId}" (${testType})`,
      404,
    );
  }

  if (!isBaseQuestion) {
    const setConfig = getQuestionSetRow(handle.db, moduleId, testType);
    if (setConfig.orderedIds.includes(questionId)) {
      upsertQuestionSetRow(
        handle.db,
        moduleId,
        testType,
        setConfig.orderedIds.filter((id) => id !== questionId),
        setConfig.hiddenBaseIds,
        now,
      );
    }
  }

  const nextSnapshot = curriculumLoader.load();
  const updatedModule = nextSnapshot.modulesById.get(moduleId);
  const totalCustomCount = getModuleCustomRows(
    handle.db,
    moduleId,
    testType,
  ).length;
  const totalMergedCount = updatedModule
    ? getMergedAssessment(updatedModule, testType).questions.length
    : totalCustomCount;

  return {
    ok: true,
    deletedCount: deleted.length,
    totalCustomCount,
    totalMergedCount,
  };
}

export function reorderCustomQuestions(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
  req: ReorderCustomQuestionsRequest,
): ReorderCustomQuestionsResponse {
  const loadedModule = curriculumLoader.getSnapshot().modulesById.get(moduleId);
  if (!loadedModule) {
    throw new CustomQuestionError(`Module "${moduleId}" not found`, 404);
  }

  const mergedFile = getMergedAssessment(loadedModule, req.testType);
  const activeIds = new Set(mergedFile.questions.map((q) => q.id));

  for (const id of req.orderedQuestionIds) {
    if (!activeIds.has(id)) {
      throw new CustomQuestionError(
        `Question "${id}" is not an active question in "${moduleId}" (${req.testType})`,
        400,
      );
    }
  }

  const normalizedOrder = [...req.orderedQuestionIds];
  for (const q of mergedFile.questions) {
    if (!normalizedOrder.includes(q.id)) {
      normalizedOrder.push(q.id);
    }
  }

  const now = Date.now();
  const setConfig = getQuestionSetRow(handle.db, moduleId, req.testType);
  upsertQuestionSetRow(
    handle.db,
    moduleId,
    req.testType,
    normalizedOrder,
    setConfig.hiddenBaseIds,
    now,
  );

  curriculumLoader.load();

  return {
    ok: true,
    moduleId,
    testType: req.testType,
    orderedQuestionIds: normalizedOrder,
  };
}

export function clearCustomQuestions(
  handle: DatabaseHandle,
  curriculumLoader: CurriculumLoader,
  moduleId: string,
  testType: AssessmentTestType,
): DeleteCustomQuestionResponse {
  const loadedModule = curriculumLoader.getSnapshot().modulesById.get(moduleId);
  if (!loadedModule) {
    throw new CustomQuestionError(`Module "${moduleId}" not found`, 404);
  }

  let deletedCount = 0;
  const runTx = handle.sqlite.transaction(() => {
    const deleted = handle.db
      .delete(customQuestions)
      .where(
        and(
          eq(customQuestions.moduleId, moduleId),
          eq(customQuestions.testType, testType),
        ),
      )
      .returning()
      .all();

    const deletedSet = handle.db
      .delete(customQuestionSets)
      .where(
        and(
          eq(customQuestionSets.moduleId, moduleId),
          eq(customQuestionSets.testType, testType),
        ),
      )
      .returning()
      .all();

    deletedCount = deleted.length + (deleted.length === 0 ? deletedSet.length : 0);
  });

  runTx();

  const nextSnapshot = curriculumLoader.load();
  const updatedModule = nextSnapshot.modulesById.get(moduleId);
  const totalMergedCount = updatedModule
    ? getMergedAssessment(updatedModule, testType).questions.length
    : 0;

  return {
    ok: true,
    deletedCount,
    totalCustomCount: 0,
    totalMergedCount,
  };
}

export interface ExportedAssessmentPayload {
  module_id: string;
  test_type: AssessmentTestType;
  questions: AssessmentQuestion[];
}

export function exportModuleAssessmentJson(
  db: LearnForgeDb,
  loadedModule: LoadedModule,
  testType: AssessmentTestType,
  scope: CustomQuestionExportScope = "merged",
): ExportedAssessmentPayload {
  if (scope === "merged") {
    const merged = getMergedAssessment(loadedModule, testType);
    return AssessmentFileSchema.parse(merged);
  }

  const rows = getModuleCustomRows(db, loadedModule.config.id, testType);
  const questions: AssessmentQuestion[] = [];
  for (const row of rows) {
    const question = parseStoredQuestion(row.questionJson);
    if (question) {
      questions.push(question);
    }
  }

  return {
    module_id: loadedModule.config.id,
    test_type: testType,
    questions,
  };
}
