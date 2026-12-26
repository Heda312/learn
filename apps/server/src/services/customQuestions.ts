import { and, asc, eq } from "drizzle-orm";
import {
  AssessmentFileSchema,
  AssessmentQuestionSchema,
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
} from "@learnforge/shared";
import {
  localizeModuleConfig,
  type CurriculumLoader,
  type CurriculumSnapshot,
  type CustomQuestionOverlayRecord,
  type LoadedModule,
} from "../curriculum/loader.js";
import {
  customQuestions,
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

export function listCustomQuestionsOverview(
  db: LearnForgeDb,
  snapshot: CurriculumSnapshot,
  locale: Locale = "en",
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
      const localized = localizeModuleConfig(loaded.config, locale);
      const basePre = loaded.basePretest ?? loaded.pretest;
      const basePost = loaded.basePosttest ?? loaded.posttest;
      return {
        moduleId: loaded.config.id,
        title: localized.title,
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

  return {
    moduleId: loadedModule.config.id,
    testType,
    baseCount: baseFile.questions.length,
    customCount: customItems.length,
    mergedCount: mergedFile.questions.length,
    baseQuestions,
    customQuestions: customItems,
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
      return;
    }

    const existingByQuestionId = new Map<string, CustomQuestionRow>();
    for (const row of existingRows) {
      existingByQuestionId.set(row.questionId, row);
    }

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
      }
    }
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
): DeleteCustomQuestionResponse {
  const loadedModule = curriculumLoader.getSnapshot().modulesById.get(moduleId);
  if (!loadedModule) {
    throw new CustomQuestionError(`Module "${moduleId}" not found`, 404);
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

  const nextSnapshot = curriculumLoader.load();
  const updatedModule = nextSnapshot.modulesById.get(moduleId);
  const totalMergedCount = updatedModule
    ? getMergedAssessment(updatedModule, testType).questions.length
    : 0;

  return {
    ok: true,
    deletedCount: deleted.length,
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
