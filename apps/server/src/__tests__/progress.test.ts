import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
  AssessmentFile,
  LearningPath,
  ModuleConfig,
} from "@learnforge/shared";
import type {
  CurriculumSnapshot,
  LoadedModule,
} from "../curriculum/loader.js";
import {
  createDatabase,
  learningEvents,
  unitProgress,
  type DatabaseHandle,
} from "../db/index.js";
import { computePathProgress } from "../services/progress.js";

const handles: Array<{ handle: DatabaseHandle; tmpDir: string }> = [];

function createTempDb(): DatabaseHandle {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-prog-"));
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

function makeDummyAssessment(
  moduleId: string,
  testType: "pretest" | "posttest",
): AssessmentFile {
  return {
    module_id: moduleId,
    test_type: testType,
    questions: [
      {
        id: `${testType}-q1`,
        kind: "scenario_choice",
        prompt: "Choose A",
        options: [
          { id: "a", text: "A" },
          { id: "b", text: "B" },
        ],
        correct_option_id: "a",
        explanation: "A is right",
      },
    ],
  };
}

function makeLoadedModule(config: ModuleConfig): LoadedModule {
  return {
    config,
    pretest: makeDummyAssessment(config.id, "pretest"),
    posttest: makeDummyAssessment(config.id, "posttest"),
    lessons: [],
    capstoneReadme: null,
    capstoneRubric: null,
    moduleDir: "/virtual",
  };
}

function makeFixtureSnapshot(): CurriculumSnapshot {
  const modCore: ModuleConfig = {
    id: "core-http",
    title: "HTTP Core",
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
        id: "lab-0",
        type: "lab",
        level: "under_the_hood",
        lab_runtime: "web",
        title: "Lab 0",
      },
      {
        id: "lab-1",
        type: "lab",
        level: "clean_build",
        lab_runtime: "web",
        title: "Lab 1",
      },
      {
        id: "lab-2",
        type: "lab",
        level: "messy_reality",
        lab_runtime: "web",
        title: "Lab 2",
      },
      {
        id: "lab-3",
        type: "lab",
        level: "production_fire",
        lab_runtime: "web",
        title: "Lab 3",
      },
      {
        id: "capstone-core",
        type: "capstone",
        lab_runtime: "web",
        title: "Capstone Core",
      },
    ],
  };

  const modAdv: ModuleConfig = {
    id: "net-proxy",
    title: "Reverse Proxy",
    domain: "network",
    difficulty: "intermediate",
    estimated_hours: 5,
    prerequisites: ["core-http"],
    pass_thresholds: { pretest_skip_score: 80, posttest_pass_score: 80 },
    units: [
      {
        id: "lesson-proxy",
        type: "feynman",
        file: "lessons/01.md",
        feynman_prompt: "Explain upstream keep-alive.",
      },
      {
        id: "lab-0-proxy",
        type: "lab",
        level: "under_the_hood",
        lab_runtime: "network",
        title: "Lab 0 Proxy",
      },
      {
        id: "capstone-proxy",
        type: "capstone",
        lab_runtime: "network",
        title: "Capstone Proxy",
      },
    ],
  };

  const pathFullstack: LearningPath = {
    id: "fullstack",
    title: "Fullstack Track",
    description: "Core + Proxy",
    milestones: [
      { id: "m1-core", title: "Milestone 1", modules: ["core-http"] },
      { id: "m2-proxy", title: "Milestone 2", modules: ["net-proxy"] },
    ],
  };

  const pathSharedNet: LearningPath = {
    id: "infra-shared",
    title: "Infra Track",
    description: "Reuses core-http",
    milestones: [
      { id: "m1-shared", title: "Shared Foundations", modules: ["core-http"] },
    ],
  };

  return {
    pathsById: new Map([
      [pathFullstack.id, pathFullstack],
      [pathSharedNet.id, pathSharedNet],
    ]),
    modulesById: new Map([
      [modCore.id, makeLoadedModule(modCore)],
      [modAdv.id, makeLoadedModule(modAdv)],
    ]),
    loadedAt: Date.now(),
  };
}

describe("Progress Engine (compute on read)", () => {
  it("computes 0% initial state, unlocked root vs locked dependent, edges, and remaining counts", () => {
    const { db } = createTempDb();
    const snapshot = makeFixtureSnapshot();

    const progress = computePathProgress(db, snapshot, "fullstack");
    expect(progress).not.toBeNull();
    if (!progress) return;

    expect(progress.percentDone).toBe(0);
    expect(progress.percentRemaining).toBe(100);
    expect(progress.remaining).toEqual({
      modules: 2,
      feynmanGates: 2,
      labs: 5,
      posttests: 2,
      capstones: 2,
    });

    expect(progress.skillMap).toEqual([
      {
        moduleId: "core-http",
        title: "HTTP Core",
        domain: "web",
        difficulty: "beginner",
        state: "in_progress",
        percentDone: 0,
        prerequisites: [],
      },
      {
        moduleId: "net-proxy",
        title: "Reverse Proxy",
        domain: "network",
        difficulty: "intermediate",
        state: "locked",
        percentDone: 0,
        prerequisites: ["core-http"],
      },
    ]);

    expect(progress.edges).toEqual([
      { id: "core-http->net-proxy", source: "core-http", target: "net-proxy" },
    ]);
    expect(progress.timeline).toEqual([]);
  });

  it("applies exact 10/40/20/30 weights, proportional labs, skipped credit, and shared path reflection", () => {
    const { db } = createTempDb();
    const snapshot = makeFixtureSnapshot();
    const now = Date.now();

    // Complete feynman (skipped = 10%), 2 of 4 labs (1 skipped + 1 passed = 20%), and posttest (20%) => 50% on core-http
    db.insert(unitProgress)
      .values([
        {
          moduleId: "core-http",
          unitId: "lesson-1",
          unitType: "feynman",
          status: "skipped",
          updatedAt: now,
        },
        {
          moduleId: "core-http",
          unitId: "lab-0",
          unitType: "lab",
          status: "skipped",
          updatedAt: now,
        },
        {
          moduleId: "core-http",
          unitId: "lab-1",
          unitType: "lab",
          status: "passed",
          updatedAt: now,
        },
        {
          moduleId: "core-http",
          unitId: "posttest",
          unitType: "posttest",
          status: "passed",
          score: 90,
          updatedAt: now,
        },
      ])
      .run();

    const fullstack = computePathProgress(db, snapshot, "fullstack");
    expect(fullstack).not.toBeNull();
    if (!fullstack) return;

    // core-http = 50%, net-proxy = 0% -> path average = 25%
    expect(fullstack.percentDone).toBe(25);
    expect(fullstack.percentRemaining).toBe(75);
    expect(fullstack.milestones[0]?.percentDone).toBe(50);
    expect(fullstack.milestones[0]?.completedModules).toBe(0);
    expect(fullstack.remaining).toEqual({
      modules: 2,
      feynmanGates: 1,
      labs: 3,
      posttests: 1,
      capstones: 2,
    });
    // net-proxy is still locked because core-http is not yet complete
    expect(fullstack.skillMap[1]?.state).toBe("locked");

    // Shared path automatically reflects core-http's 50% without storing path percentages
    const shared = computePathProgress(db, snapshot, "infra-shared");
    expect(shared?.percentDone).toBe(50);
    expect(shared?.percentRemaining).toBe(50);
  });

  it("transitions Skill Map states through passed and mastered, unlocks dependents, and returns timeline", () => {
    const { db } = createTempDb();
    const snapshot = makeFixtureSnapshot();
    const now = Date.now();

    db.insert(unitProgress)
      .values([
        { moduleId: "core-http", unitId: "lesson-1", unitType: "feynman", status: "passed", updatedAt: now },
        { moduleId: "core-http", unitId: "lab-0", unitType: "lab", status: "passed", updatedAt: now },
        { moduleId: "core-http", unitId: "lab-1", unitType: "lab", status: "passed", updatedAt: now },
        { moduleId: "core-http", unitId: "lab-2", unitType: "lab", status: "passed", updatedAt: now },
        { moduleId: "core-http", unitId: "lab-3", unitType: "lab", status: "passed", updatedAt: now },
        { moduleId: "core-http", unitId: "posttest", unitType: "posttest", status: "passed", score: 100, updatedAt: now },
        { moduleId: "core-http", unitId: "capstone-core", unitType: "capstone", status: "passed", updatedAt: now },
      ])
      .run();

    db.insert(learningEvents)
      .values([
        {
          moduleId: "core-http",
          unitId: "lab-3",
          eventType: "lab_passed",
          metaJson: JSON.stringify({ attempt: 1 }),
          createdAt: now - 1000,
        },
        {
          moduleId: "core-http",
          unitId: "posttest",
          eventType: "posttest_passed",
          metaJson: JSON.stringify({ score: 100 }),
          createdAt: now,
        },
        {
          moduleId: "unrelated-module",
          unitId: "lab-0",
          eventType: "lab_passed",
          metaJson: null,
          createdAt: now + 500,
        },
      ])
      .run();

    const afterPass = computePathProgress(db, snapshot, "fullstack");
    expect(afterPass).not.toBeNull();
    if (!afterPass) return;

    expect(afterPass.percentDone).toBe(50);
    expect(afterPass.milestones[0]?.completedModules).toBe(1);
    expect(afterPass.remaining.modules).toBe(1);
    expect(afterPass.skillMap[0]?.state).toBe("passed");
    expect(afterPass.skillMap[1]?.state).toBe("in_progress");

    // Timeline is filtered to modules in this path and ordered newest-first
    expect(afterPass.timeline).toHaveLength(2);
    expect(afterPass.timeline[0]?.eventType).toBe("posttest_passed");
    expect(afterPass.timeline[0]?.meta).toEqual({ score: 100 });
    expect(afterPass.timeline[1]?.eventType).toBe("lab_passed");

    // Upgrade capstone to mastered -> Skill Map state becomes mastered
    db.insert(unitProgress)
      .values({
        moduleId: "core-http",
        unitId: "capstone-core",
        unitType: "capstone",
        status: "mastered",
        updatedAt: now + 100,
      })
      .onConflictDoUpdate({
        target: [unitProgress.moduleId, unitProgress.unitId],
        set: { status: "mastered", updatedAt: now + 100 },
      })
      .run();

    const afterMaster = computePathProgress(db, snapshot, "fullstack");
    expect(afterMaster?.skillMap[0]?.state).toBe("mastered");
  });
});
