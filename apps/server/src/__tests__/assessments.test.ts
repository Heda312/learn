import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import type { AssessmentFile, ModuleConfig } from "@learnforge/shared";
import type { LoadedModule } from "../curriculum/loader.js";
import {
  createDatabase,
  learningEvents,
  testAttempts,
  unitProgress,
  type DatabaseHandle,
} from "../db/index.js";
import { gradeQuestion, submitAssessment } from "../services/assessments.js";

const handles: Array<{ handle: DatabaseHandle; tmpDir: string }> = [];

function createTempDb(): DatabaseHandle {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-assess-"));
  const dbPath = path.join(tmpDir, "learnforge.db");
  const handle = createDatabase(dbPath);
  handles.push({ handle, tmpDir });
  return handle;
}

afterEach(() => {
  while (handles.length > 0) {
    const item = handles.pop();
    if (!item) continue;
    item.handle.sqlite.close();
    if (fs.existsSync(item.tmpDir)) {
      fs.rmSync(item.tmpDir, { recursive: true, force: true });
    }
  }
});

function makeTestModule(): LoadedModule {
  const config: ModuleConfig = {
    id: "web-framing",
    title: "HTTP Framing",
    domain: "web",
    difficulty: "beginner",
    estimated_hours: 4,
    prerequisites: [],
    pass_thresholds: { pretest_skip_score: 80, posttest_pass_score: 80 },
    units: [
      {
        id: "lesson-1",
        type: "feynman",
        file: "lessons/01.md",
        feynman_prompt: "Explain framing.",
      },
      {
        id: "lab-0-raw",
        type: "lab",
        level: "under_the_hood",
        lab_runtime: "web",
        title: "Lab 0",
      },
      {
        id: "lab-1-clean",
        type: "lab",
        level: "clean_build",
        lab_runtime: "web",
        title: "Lab 1",
      },
      {
        id: "lab-2-messy",
        type: "lab",
        level: "messy_reality",
        lab_runtime: "web",
        title: "Lab 2",
      },
      {
        id: "lab-3-fire",
        type: "lab",
        level: "production_fire",
        lab_runtime: "web",
        title: "Lab 3",
      },
      {
        id: "capstone-echo",
        type: "capstone",
        lab_runtime: "web",
        title: "Capstone",
      },
    ],
  };

  const makeQuiz = (testType: "pretest" | "posttest"): AssessmentFile => ({
    module_id: config.id,
    test_type: testType,
    questions: [
      {
        id: "q1-bug",
        kind: "spot_the_bug",
        prompt: "Select buggy lines",
        language: "js",
        code: "line1\nbug2\nline3\nbug4",
        correct_lines: [2, 4],
        explanation: "Lines 2 and 4 are buggy.",
      },
      {
        id: "q2-parsons",
        kind: "parsons_order",
        prompt: "Order steps",
        items: [
          { id: "a", text: "First" },
          { id: "b", text: "Second" },
          { id: "c", text: "Third" },
        ],
        correct_order: ["a", "b", "c"],
        explanation: "a -> b -> c",
      },
      {
        id: "q3-config",
        kind: "config_fix",
        prompt: "Status code",
        template_with_blank: "HTTP/1.1 ____",
        accepted_patterns: ["^413$"],
        explanation: "Use 413.",
      },
      {
        id: "q4-scenario",
        kind: "scenario_choice",
        prompt: "Pick best choice",
        options: [
          { id: "opt-a", text: "Option A" },
          { id: "opt-b", text: "Option B" },
        ],
        correct_option_id: "opt-a",
        explanation: "A is correct.",
      },
    ],
  });

  return {
    config,
    pretest: makeQuiz("pretest"),
    posttest: makeQuiz("posttest"),
    lessons: [],
    capstoneReadme: null,
    capstoneRubric: null,
    moduleDir: "/virtual",
  };
}

describe("Assessment grading & auto-skip logic", () => {
  it("grades all 4 interactive question kinds accurately", () => {
    const mod = makeTestModule();
    const [q1, q2, q3, q4] = mod.pretest.questions;
    if (!q1 || !q2 || !q3 || !q4) throw new Error("Missing fixture questions");

    // spot_the_bug: exact set regardless of order / duplicates
    expect(
      gradeQuestion(q1, {
        questionId: "q1-bug",
        kind: "spot_the_bug",
        selectedLines: [4, 2, 2],
      }),
    ).toBe(true);
    expect(
      gradeQuestion(q1, {
        questionId: "q1-bug",
        kind: "spot_the_bug",
        selectedLines: [2],
      }),
    ).toBe(false);
    expect(
      gradeQuestion(q1, {
        questionId: "q1-bug",
        kind: "spot_the_bug",
        selectedLines: [1, 2, 4],
      }),
    ).toBe(false);

    // parsons_order: exact order
    expect(
      gradeQuestion(q2, {
        questionId: "q2-parsons",
        kind: "parsons_order",
        orderedIds: ["a", "b", "c"],
      }),
    ).toBe(true);
    expect(
      gradeQuestion(q2, {
        questionId: "q2-parsons",
        kind: "parsons_order",
        orderedIds: ["a", "c", "b"],
      }),
    ).toBe(false);

    // config_fix: trimmed regex match
    expect(
      gradeQuestion(q3, {
        questionId: "q3-config",
        kind: "config_fix",
        value: "  413 \n",
      }),
    ).toBe(true);
    expect(
      gradeQuestion(q3, {
        questionId: "q3-config",
        kind: "config_fix",
        value: "414",
      }),
    ).toBe(false);

    // scenario_choice
    expect(
      gradeQuestion(q4, {
        questionId: "q4-scenario",
        kind: "scenario_choice",
        selectedOptionId: "opt-a",
      }),
    ).toBe(true);
    expect(
      gradeQuestion(q4, {
        questionId: "q4-scenario",
        kind: "scenario_choice",
        selectedOptionId: "opt-b",
      }),
    ).toBe(false);
  });

  it("counts omitted answers against total questions and does not skip when pretest < 80%", () => {
    const handle = createTempDb();
    const mod = makeTestModule();

    // Only submit 1 correct answer out of 4 -> 25%
    const res = submitAssessment(handle, mod, {
      moduleId: mod.config.id,
      testType: "pretest",
      answers: [
        {
          questionId: "q4-scenario",
          kind: "scenario_choice",
          selectedOptionId: "opt-a",
        },
      ],
    });

    expect(res.score).toBe(25);
    expect(res.passed).toBe(false);
    expect(res.skippedBasicUnits).toBe(false);
    expect(res.results).toHaveLength(4);

    const progressRows = handle.db.select().from(unitProgress).all();
    expect(progressRows).toHaveLength(1);
    expect(progressRows[0]?.unitId).toBe("pretest");
    expect(progressRows[0]?.status).toBe("in_progress");

    const attempts = handle.db.select().from(testAttempts).all();
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.score).toBe(25);
  });

  it("auto-skips only basic units on pretest >= 80% and never downgrades passed units", () => {
    const handle = createTempDb();
    const mod = makeTestModule();

    // Mark lab-0-raw as already passed before taking pretest
    handle.db
      .insert(unitProgress)
      .values({
        moduleId: mod.config.id,
        unitId: "lab-0-raw",
        unitType: "lab",
        status: "passed",
        updatedAt: Date.now() - 1000,
      })
      .run();

    const res = submitAssessment(handle, mod, {
      moduleId: mod.config.id,
      testType: "pretest",
      answers: [
        { questionId: "q1-bug", kind: "spot_the_bug", selectedLines: [2, 4] },
        {
          questionId: "q2-parsons",
          kind: "parsons_order",
          orderedIds: ["a", "b", "c"],
        },
        { questionId: "q3-config", kind: "config_fix", value: "413" },
        {
          questionId: "q4-scenario",
          kind: "scenario_choice",
          selectedOptionId: "opt-a",
        },
      ],
    });

    expect(res.score).toBe(100);
    expect(res.passed).toBe(true);
    expect(res.skippedBasicUnits).toBe(true);

    const byUnit = new Map(
      handle.db
        .select()
        .from(unitProgress)
        .where(eq(unitProgress.moduleId, mod.config.id))
        .all()
        .map((r) => [r.unitId, r.status]),
    );

    expect(byUnit.get("pretest")).toBe("passed");
    expect(byUnit.get("lesson-1")).toBe("skipped");
    expect(byUnit.get("lab-0-raw")).toBe("passed"); // NOT downgraded to skipped
    expect(byUnit.get("lab-1-clean")).toBe("skipped");

    // Advanced labs, posttest, and capstone are NOT skipped
    expect(byUnit.has("lab-2-messy")).toBe(false);
    expect(byUnit.has("lab-3-fire")).toBe(false);
    expect(byUnit.has("posttest")).toBe(false);
    expect(byUnit.has("capstone-echo")).toBe(false);
  });

  it("grades posttest, logs posttest_passed idempotently, and never downgrades on retry", () => {
    const handle = createTempDb();
    const mod = makeTestModule();

    const perfectAnswers = [
      { questionId: "q1-bug", kind: "spot_the_bug" as const, selectedLines: [2, 4] },
      {
        questionId: "q2-parsons",
        kind: "parsons_order" as const,
        orderedIds: ["a", "b", "c"],
      },
      { questionId: "q3-config", kind: "config_fix" as const, value: "413" },
      {
        questionId: "q4-scenario",
        kind: "scenario_choice" as const,
        selectedOptionId: "opt-a",
      },
    ];

    const firstPass = submitAssessment(handle, mod, {
      moduleId: mod.config.id,
      testType: "posttest",
      answers: perfectAnswers,
    });
    expect(firstPass.score).toBe(100);
    expect(firstPass.passed).toBe(true);
    expect(firstPass.skippedBasicUnits).toBe(false);

    // Second passing submission does not duplicate posttest_passed event
    submitAssessment(handle, mod, {
      moduleId: mod.config.id,
      testType: "posttest",
      answers: perfectAnswers,
    });

    const events = handle.db.select().from(learningEvents).all();
    expect(events).toHaveLength(1);
    expect(events[0]?.eventType).toBe("posttest_passed");

    // Subsequent failing attempt does not downgrade posttest status or best score
    const failRetry = submitAssessment(handle, mod, {
      moduleId: mod.config.id,
      testType: "posttest",
      answers: [
        {
          questionId: "q4-scenario",
          kind: "scenario_choice",
          selectedOptionId: "opt-b",
        },
      ],
    });
    expect(failRetry.score).toBe(0);
    expect(failRetry.passed).toBe(false);

    const posttestRow = handle.db
      .select()
      .from(unitProgress)
      .where(eq(unitProgress.unitId, "posttest"))
      .get();
    expect(posttestRow?.status).toBe("passed");
    expect(posttestRow?.score).toBe(100);
  });
});
