import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  AssessmentFileSchema,
  CustomQuestionsOverviewResponseSchema,
  DeleteCustomQuestionResponseSchema,
  ImportCustomQuestionsResponseSchema,
  ModuleCustomQuestionsResponseSchema,
  PublicAssessmentResponseSchema,
  ReorderCustomQuestionsResponseSchema,
  SubmitAssessmentResponseSchema,
  WarmupResponseSchema,
  type AssessmentQuestion,
} from "@learnforge/shared";
import { buildApp } from "../app.js";
import { resolveDefaultCurriculumDir } from "../curriculum/loader.js";

const TEST_TOKEN = "custom-questions-test-token";
const bearerHeaders = { authorization: `Bearer ${TEST_TOKEN}` };

const cleanups: Array<{ app: FastifyInstance; tmpDir: string }> = [];

function sha256File(filePath: string): string {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(filePath))
    .digest("hex");
}

async function createIsolatedServer(): Promise<{
  app: FastifyInstance;
  curriculumDir: string;
}> {
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "learnforge-custom-questions-"),
  );
  const curriculumCopy = path.join(tmpDir, "curriculum");
  fs.cpSync(resolveDefaultCurriculumDir(), curriculumCopy, { recursive: true });

  const dbPath = path.join(tmpDir, "learnforge.db");
  const app = await buildApp({
    authToken: TEST_TOKEN,
    dbPath,
    curriculumDir: curriculumCopy,
    runGitPullOnSync: false,
  });

  cleanups.push({ app, tmpDir });
  return { app, curriculumDir: curriculumCopy };
}

afterEach(async () => {
  while (cleanups.length > 0) {
    const entry = cleanups.pop();
    if (!entry) continue;
    await entry.app.close();
    if (fs.existsSync(entry.tmpDir)) {
      fs.rmSync(entry.tmpDir, { recursive: true, force: true });
    }
  }
});

const SAMPLE_CUSTOM_QUESTIONS: AssessmentQuestion[] = [
  {
    id: "custom-bug-1",
    kind: "spot_the_bug",
    prompt: "Find the missing await line.",
    prompt_id: "Temukan baris yang lupa await.",
    language: "javascript",
    code: "async function load() {\n  const data = fetch('/api');\n  return data.json();\n}",
    correct_lines: [2],
    explanation: "fetch() returns a Promise that must be awaited before .json().",
    explanation_id:
      "fetch() mengembalikan Promise yang harus di-await sebelum memanggil .json().",
  },
  {
    id: "custom-order-2",
    kind: "parsons_order",
    prompt: "Order the TLS handshake stages.",
    items: [
      { id: "t1", text: "ClientHello" },
      { id: "t2", text: "ServerHello & Certificate" },
      { id: "t3", text: "Finished & Encrypted Application Data" },
    ],
    correct_order: ["t1", "t2", "t3"],
    explanation: "Client initiates with ClientHello before server responds.",
  },
  {
    id: "custom-config-3",
    kind: "config_fix",
    prompt: "Fill SQLite WAL pragma.",
    template_with_blank: "PRAGMA journal_mode = ____;",
    accepted_patterns: ["^WAL$", "^wal$"],
    explanation: "WAL allows concurrent readers.",
  },
  {
    id: "custom-scenario-4",
    kind: "scenario_choice",
    prompt: "Why use an SQLite overlay for uploaded questions?",
    options: [
      { id: "a", text: "Keeps CURRICULUM_DIR read-only and git pull conflict-free" },
      { id: "b", text: "Disables Zod validation" },
    ],
    correct_option_id: "a",
    explanation: "Overlay isolation prevents merge conflicts during git pull.",
  },
];

describe("Custom Questions Overlay (Option A: SQLite custom_questions + CurriculumLoader merge)", () => {
  it("enforces authentication on all custom question endpoints", async () => {
    const { app } = await createIsolatedServer();

    const routes = [
      { method: "GET" as const, url: "/api/custom-questions/overview" },
      {
        method: "GET" as const,
        url: "/api/modules/sample-http/custom-questions?testType=pretest",
      },
      {
        method: "POST" as const,
        url: "/api/modules/sample-http/custom-questions/import",
      },
      {
        method: "DELETE" as const,
        url: "/api/modules/sample-http/custom-questions?testType=pretest",
      },
      {
        method: "DELETE" as const,
        url: "/api/modules/sample-http/custom-questions/q1?testType=pretest",
      },
      {
        method: "GET" as const,
        url: "/api/modules/sample-http/custom-questions/export?testType=pretest",
      },
    ];

    for (const route of routes) {
      const res = await app.inject(route);
      expect(res.statusCode).toBe(401);
    }
  });

  it("imports custom questions into SQLite, merges into CurriculumLoader for assessment/grading/warmup, survives sync, exports JSON, and keeps Git CURRICULUM_DIR 100% read-only", async () => {
    const { app, curriculumDir } = await createIsolatedServer();

    const pretestPath = path.join(
      curriculumDir,
      "modules",
      "sample-http",
      "pretest.json",
    );
    const posttestPath = path.join(
      curriculumDir,
      "modules",
      "sample-http",
      "posttest.json",
    );
    const pretestHashBefore = sha256File(pretestPath);
    const posttestHashBefore = sha256File(posttestPath);

    // 1. Overview shows base counts and 0 custom initially
    const overviewBefore = await app.inject({
      method: "GET",
      url: "/api/custom-questions/overview",
      headers: bearerHeaders,
    });
    expect(overviewBefore.statusCode).toBe(200);
    const parsedOverviewBefore = CustomQuestionsOverviewResponseSchema.parse(
      overviewBefore.json(),
    );
    const sampleMod = parsedOverviewBefore.modules.find(
      (m) => m.moduleId === "sample-http",
    );
    expect(sampleMod).toBeDefined();
    expect(sampleMod?.basePretestCount).toBe(4);
    expect(sampleMod?.customPretestCount).toBe(0);

    // 2. Import 4 custom questions into sample-http pretest
    const importRes = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        mode: "merge",
        questions: SAMPLE_CUSTOM_QUESTIONS,
      },
    });
    expect(importRes.statusCode).toBe(200);
    const parsedImport = ImportCustomQuestionsResponseSchema.parse(
      importRes.json(),
    );
    expect(parsedImport.importedCount).toBe(4);
    expect(parsedImport.createdCount).toBe(4);
    expect(parsedImport.updatedCount).toBe(0);
    expect(parsedImport.totalCustomCount).toBe(4);
    expect(parsedImport.totalMergedCount).toBe(8);

    // 3. Public assessment immediately reflects all 8 merged questions (without answer keys!)
    const publicPretestRes = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http/assessments/pretest?lang=id",
      headers: bearerHeaders,
    });
    expect(publicPretestRes.statusCode).toBe(200);
    const publicPretest = PublicAssessmentResponseSchema.parse(
      publicPretestRes.json(),
    );
    expect(publicPretest.questions).toHaveLength(8);
    const customBugPublic = publicPretest.questions.find(
      (q) => q.id === "custom-bug-1",
    );
    expect(customBugPublic?.prompt).toBe("Temukan baris yang lupa await.");
    expect(
      "correct_lines" in (customBugPublic as Record<string, unknown>),
    ).toBe(false);

    const publicPretestEn = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/assessments/pretest?lang=en",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(
      publicPretestEn.questions.find((q) => q.id === "custom-bug-1")?.prompt,
    ).toBe("Find the missing await line.");

    // 4. Grading works seamlessly on merged base + custom questions
    const submitRes = await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "pretest",
        locale: "id",
        answers: [
          { questionId: "pre-q1-byte-length", kind: "spot_the_bug", selectedLines: [2] },
          {
            questionId: "pre-q2-parse-order",
            kind: "parsons_order",
            orderedIds: ["s1", "s2", "s3", "s4"],
          },
          { questionId: "pre-q3-header-delimiter", kind: "config_fix", value: "'\\r\\n\\r\\n'" },
          { questionId: "pre-q4-keepalive-coalesce", kind: "scenario_choice", selectedOptionId: "opt-a" },
          { questionId: "custom-bug-1", kind: "spot_the_bug", selectedLines: [2] },
          {
            questionId: "custom-order-2",
            kind: "parsons_order",
            orderedIds: ["t1", "t2", "t3"],
          },
          { questionId: "custom-config-3", kind: "config_fix", value: "WAL" },
          { questionId: "custom-scenario-4", kind: "scenario_choice", selectedOptionId: "a" },
        ],
      },
    });
    expect(submitRes.statusCode).toBe(200);
    const graded = SubmitAssessmentResponseSchema.parse(submitRes.json());
    expect(graded.score).toBe(100);
    expect(graded.passed).toBe(true);
    expect(graded.results).toHaveLength(8);
    expect(
      graded.results.find((r) => r.questionId === "custom-bug-1")?.explanation,
    ).toContain("Promise");

    // 5. Importing a custom posttest question makes it available in 5-Minute Warmup after a posttest attempt
    const postImport = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "posttest",
        questions: [
          {
            id: "custom-post-warmup-q",
            kind: "config_fix",
            prompt: "Custom posttest question for warmup",
            template_with_blank: "keepalive_timeout ____;",
            accepted_patterns: ["^65s$"],
            explanation: "Default nginx keepalive timeout is 65s.",
          },
        ],
      },
    });
    expect(postImport.statusCode).toBe(200);

    // Submit a posttest attempt missing the custom question so warmup prioritizes it
    await app.inject({
      method: "POST",
      url: "/api/assessments/submit",
      headers: bearerHeaders,
      payload: {
        moduleId: "sample-http",
        testType: "posttest",
        answers: [
          {
            questionId: "custom-post-warmup-q",
            kind: "config_fix",
            value: "wrong",
          },
        ],
      },
    });

    const warmupRes = await app.inject({
      method: "GET",
      url: "/api/warmup?limit=5",
      headers: bearerHeaders,
    });
    expect(warmupRes.statusCode).toBe(200);
    const warmup = WarmupResponseSchema.parse(warmupRes.json());
    expect(
      warmup.items.some(
        (item) =>
          item.source === "posttest_question" &&
          item.question.id === "custom-post-warmup-q",
      ),
    ).toBe(true);

    // 6. Curriculum sync reloads from CURRICULUM_DIR and preserves SQLite overlay
    const syncRes = await app.inject({
      method: "POST",
      url: "/api/curriculum/sync",
      headers: bearerHeaders,
    });
    expect(syncRes.statusCode).toBe(200);

    const afterSyncPretest = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http/assessments/pretest",
      headers: bearerHeaders,
    });
    expect(
      PublicAssessmentResponseSchema.parse(afterSyncPretest.json()).questions,
    ).toHaveLength(8);

    // 7. Export JSON (merged conforms strictly to AssessmentFileSchema; custom contains only custom rows)
    const exportMergedRes = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http/custom-questions/export?testType=pretest&scope=merged",
      headers: bearerHeaders,
    });
    expect(exportMergedRes.statusCode).toBe(200);
    expect(exportMergedRes.headers["content-disposition"]).toContain(
      'filename="sample-http-pretest.json"',
    );
    const exportedMerged = AssessmentFileSchema.parse(exportMergedRes.json());
    expect(exportedMerged.questions).toHaveLength(8);

    const exportCustomRes = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http/custom-questions/export?testType=pretest&scope=custom",
      headers: bearerHeaders,
    });
    expect(exportCustomRes.statusCode).toBe(200);
    expect(exportCustomRes.headers["content-disposition"]).toContain(
      'filename="sample-http-pretest-custom.json"',
    );
    const exportedCustom = AssessmentFileSchema.parse(exportCustomRes.json());
    expect(exportedCustom.questions).toHaveLength(4);

    // 8. Git files in CURRICULUM_DIR are byte-for-byte untouched!
    expect(sha256File(pretestPath)).toBe(pretestHashBefore);
    expect(sha256File(posttestPath)).toBe(posttestHashBefore);
  });

  it("supports overriding a Git base question in-place, restoring it on delete, and replace_custom mode without affecting Git questions", async () => {
    const { app } = await createIsolatedServer();

    // Override Git base question "pre-q1-byte-length"
    const overrideRes = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        mode: "merge",
        questions: [
          {
            id: "pre-q1-byte-length",
            kind: "spot_the_bug",
            prompt: "OVERRIDDEN PROMPT FOR Q1",
            language: "javascript",
            code: "const x = 1;\nconst y = 2;",
            correct_lines: [1],
            explanation: "Overridden explanation",
          },
          {
            id: "extra-q9",
            kind: "config_fix",
            prompt: "Extra custom Q9",
            template_with_blank: "port = ____",
            accepted_patterns: ["^3000$"],
            explanation: "Port 3000",
          },
        ],
      },
    });
    expect(overrideRes.statusCode).toBe(200);
    const parsedOverride = ImportCustomQuestionsResponseSchema.parse(
      overrideRes.json(),
    );
    // 4 base questions (1 overridden in-place) + 1 new custom question = 5 total merged
    expect(parsedOverride.totalCustomCount).toBe(2);
    expect(parsedOverride.totalMergedCount).toBe(5);

    const detailRes = await app.inject({
      method: "GET",
      url: "/api/modules/sample-http/custom-questions?testType=pretest",
      headers: bearerHeaders,
    });
    expect(detailRes.statusCode).toBe(200);
    const detail = ModuleCustomQuestionsResponseSchema.parse(detailRes.json());
    expect(detail.baseCount).toBe(4);
    expect(detail.customCount).toBe(2);
    expect(detail.mergedCount).toBe(5);
    expect(
      detail.baseQuestions.find((b) => b.question.id === "pre-q1-byte-length")
        ?.overridden,
    ).toBe(true);
    expect(
      detail.customQuestions.find((c) => c.questionId === "pre-q1-byte-length")
        ?.overridesBase,
    ).toBe(true);

    const mergedPublic = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/assessments/pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(mergedPublic.questions[0]?.id).toBe("pre-q1-byte-length");
    expect(mergedPublic.questions[0]?.prompt).toBe("OVERRIDDEN PROMPT FOR Q1");

    // Delete the override -> original Git question is restored cleanly
    const delOne = await app.inject({
      method: "DELETE",
      url: "/api/modules/sample-http/custom-questions/pre-q1-byte-length?testType=pretest",
      headers: bearerHeaders,
    });
    expect(delOne.statusCode).toBe(200);
    const parsedDelOne = DeleteCustomQuestionResponseSchema.parse(
      delOne.json(),
    );
    expect(parsedDelOne.deletedCount).toBe(1);
    expect(parsedDelOne.totalCustomCount).toBe(1);
    expect(parsedDelOne.totalMergedCount).toBe(5);

    const restoredPublic = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/assessments/pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(restoredPublic.questions[0]?.prompt).not.toBe(
      "OVERRIDDEN PROMPT FOR Q1",
    );

    // replace_custom replaces previous custom rows but preserves all 4 Git questions
    const replaceRes = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        mode: "replace_custom",
        questions: [
          {
            id: "fresh-only-q",
            kind: "config_fix",
            prompt: "Fresh question",
            template_with_blank: "env = ____",
            accepted_patterns: ["^prod$"],
            explanation: "Production env",
          },
        ],
      },
    });
    expect(replaceRes.statusCode).toBe(200);
    const parsedReplace = ImportCustomQuestionsResponseSchema.parse(
      replaceRes.json(),
    );
    expect(parsedReplace.replacedCount).toBe(1);
    expect(parsedReplace.createdCount).toBe(1);
    expect(parsedReplace.totalCustomCount).toBe(1);
    expect(parsedReplace.totalMergedCount).toBe(5);

    // Clear all custom -> back to 4 Git base questions
    const clearRes = await app.inject({
      method: "DELETE",
      url: "/api/modules/sample-http/custom-questions?testType=pretest",
      headers: bearerHeaders,
    });
    expect(clearRes.statusCode).toBe(200);
    const parsedClear = DeleteCustomQuestionResponseSchema.parse(
      clearRes.json(),
    );
    expect(parsedClear.deletedCount).toBe(1);
    expect(parsedClear.totalCustomCount).toBe(0);
    expect(parsedClear.totalMergedCount).toBe(4);
  });

  it("returns 400 on invalid question schemas or duplicate IDs and 404 on unknown module or question", async () => {
    const { app } = await createIsolatedServer();

    // Invalid regex in config_fix
    const badRegex = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        questions: [
          {
            id: "bad-regex-q",
            kind: "config_fix",
            prompt: "Broken regex",
            template_with_blank: "x = ____",
            accepted_patterns: ["[unclosed"],
            explanation: "Invalid regex",
          },
        ],
      },
    });
    expect(badRegex.statusCode).toBe(400);

    // Duplicate IDs in batch
    const dupBatch = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        questions: [
          {
            id: "same-id",
            kind: "config_fix",
            prompt: "Q1",
            template_with_blank: "a = ____",
            accepted_patterns: ["^1$"],
            explanation: "E1",
          },
          {
            id: "same-id",
            kind: "config_fix",
            prompt: "Q2",
            template_with_blank: "b = ____",
            accepted_patterns: ["^2$"],
            explanation: "E2",
          },
        ],
      },
    });
    expect(dupBatch.statusCode).toBe(400);

    // Unknown module -> 404
    const unknownMod = await app.inject({
      method: "POST",
      url: "/api/modules/does-not-exist/custom-questions/import",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        questions: [SAMPLE_CUSTOM_QUESTIONS[2]],
      },
    });
    expect(unknownMod.statusCode).toBe(404);

    // Delete missing custom question -> 404
    const missingDelete = await app.inject({
      method: "DELETE",
      url: "/api/modules/sample-http/custom-questions/non-existent?testType=pretest",
      headers: bearerHeaders,
    });
    expect(missingDelete.statusCode).toBe(404);
  });

  it("supports reordering active questions, safely hiding Git base questions in overlay, guarding last question, and restoring all on reset", async () => {
    const { app } = await createIsolatedServer();

    const initial = ModuleCustomQuestionsResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/custom-questions?testType=pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(initial.activeQuestions).toHaveLength(4);
    const originalIds = initial.activeQuestions.map((a) => a.question.id);
    const reversedIds = [...originalIds].reverse();

    // 1. Reorder questions
    const reorderRes = await app.inject({
      method: "POST",
      url: "/api/modules/sample-http/custom-questions/reorder",
      headers: bearerHeaders,
      payload: {
        testType: "pretest",
        orderedQuestionIds: reversedIds,
      },
    });
    expect(reorderRes.statusCode).toBe(200);
    expect(
      ReorderCustomQuestionsResponseSchema.parse(reorderRes.json())
        .orderedQuestionIds,
    ).toEqual(reversedIds);

    const publicOrdered = PublicAssessmentResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/assessments/pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(publicOrdered.questions.map((q) => q.id)).toEqual(reversedIds);

    // 2. Hide a Git base question safely via overlay
    const hideFirst = await app.inject({
      method: "DELETE",
      url: `/api/modules/sample-http/custom-questions/${encodeURIComponent(originalIds[0]!)}?testType=pretest&hideBase=true`,
      headers: bearerHeaders,
    });
    expect(hideFirst.statusCode).toBe(200);
    expect(
      DeleteCustomQuestionResponseSchema.parse(hideFirst.json())
        .totalMergedCount,
    ).toBe(3);

    const afterHide = ModuleCustomQuestionsResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/custom-questions?testType=pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(afterHide.activeQuestions).toHaveLength(3);
    expect(afterHide.hiddenBaseIds).toEqual([originalIds[0]]);
    expect(afterHide.hasCustomOrder).toBe(true);
    expect(afterHide.hasAnyOverlay).toBe(true);

    // Hide 2 more -> 1 left, then hiding the final active question must fail with 400
    await app.inject({
      method: "DELETE",
      url: `/api/modules/sample-http/custom-questions/${encodeURIComponent(originalIds[1]!)}?testType=pretest&hideBase=true`,
      headers: bearerHeaders,
    });
    await app.inject({
      method: "DELETE",
      url: `/api/modules/sample-http/custom-questions/${encodeURIComponent(originalIds[2]!)}?testType=pretest&hideBase=true`,
      headers: bearerHeaders,
    });
    const hideLast = await app.inject({
      method: "DELETE",
      url: `/api/modules/sample-http/custom-questions/${encodeURIComponent(originalIds[3]!)}?testType=pretest&hideBase=true`,
      headers: bearerHeaders,
    });
    expect(hideLast.statusCode).toBe(400);

    // 3. Reset to Git defaults restores all 4 questions in original order
    const resetRes = await app.inject({
      method: "DELETE",
      url: "/api/modules/sample-http/custom-questions?testType=pretest",
      headers: bearerHeaders,
    });
    expect(resetRes.statusCode).toBe(200);

    const restored = ModuleCustomQuestionsResponseSchema.parse(
      (
        await app.inject({
          method: "GET",
          url: "/api/modules/sample-http/custom-questions?testType=pretest",
          headers: bearerHeaders,
        })
      ).json(),
    );
    expect(restored.activeQuestions.map((a) => a.question.id)).toEqual(
      originalIds,
    );
    expect(restored.hiddenBaseIds).toEqual([]);
    expect(restored.hasAnyOverlay).toBe(false);
  });
});
