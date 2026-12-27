import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  chatMessages,
  chatSessions,
  createDatabase,
  customQuestions,
  learningEvents,
  mistakeLogs,
  testAttempts,
  unitProgress,
  type DatabaseHandle,
} from "../index.js";

const handles: Array<{ handle: DatabaseHandle; tmpDir: string }> = [];

function createTempDb(): DatabaseHandle {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "learnforge-db-"));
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

describe("SQLite + Drizzle DB layer", () => {
  it("enables WAL mode, foreign keys, and creates all 6 tables", () => {
    const { sqlite } = createTempDb();

    const journalMode = sqlite.pragma("journal_mode", { simple: true });
    const foreignKeys = sqlite.pragma("foreign_keys", { simple: true });

    expect(String(journalMode).toLowerCase()).toBe("wal");
    expect(foreignKeys).toBe(1);

    const tables = sqlite
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as Array<{ name: string }>;

    expect(tables.map((t) => t.name)).toEqual([
      "chat_messages",
      "chat_sessions",
      "custom_modules",
      "custom_path_placements",
      "custom_question_sets",
      "custom_questions",
      "hidden_git_modules",
      "learning_events",
      "mistake_logs",
      "owner_auth",
      "test_attempts",
      "unit_progress",
    ]);
  });

  it("supports typed CRUD across all 6 tables, defaults, composite PK, and FK cascade", () => {
    const { db } = createTempDb();
    const now = Date.now();

    db.insert(unitProgress)
      .values({
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        unitType: "lab",
        status: "passed",
        score: 100,
        commitSha: "abc1234",
        updatedAt: now,
      })
      .run();

    expect(() =>
      db
        .insert(unitProgress)
        .values({
          moduleId: "sample-http",
          unitId: "lab-0-raw-http-parser",
          unitType: "lab",
          status: "mastered",
          updatedAt: now,
        })
        .run(),
    ).toThrow();

    db.insert(learningEvents)
      .values({
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        eventType: "lab_passed",
        metaJson: JSON.stringify({ durationMs: 4200 }),
        createdAt: now,
      })
      .run();

    const insertedMistake = db
      .insert(mistakeLogs)
      .values({
        moduleId: "sample-http",
        domain: "web",
        topicTag: "tcp-framing",
        symptom: "Truncated JSON payload",
        rootCause: "Split on first socket data chunk",
        takeaway: "Buffer until CRLFCRLF and Content-Length bytes arrive",
        createdAt: now,
      })
      .returning()
      .get();

    expect(insertedMistake.reviewCnt).toBe(0);
    expect(insertedMistake.lastReview).toBeNull();

    const insertedAttempt = db
      .insert(testAttempts)
      .values({
        moduleId: "sample-http",
        testType: "pretest",
        score: 85.5,
        answersJson: JSON.stringify([{ questionId: "q1", correct: true }]),
        createdAt: now,
      })
      .returning()
      .get();

    expect(insertedAttempt.score).toBe(85.5);

    const insertedSession = db
      .insert(chatSessions)
      .values({
        id: "sess-1",
        moduleId: "sample-http",
        unitId: "lab-0-raw-http-parser",
        mode: "tutor",
        createdAt: now,
      })
      .returning()
      .get();

    expect(insertedSession.hintLevel).toBe(1);

    db.insert(chatMessages)
      .values([
        {
          sessionId: "sess-1",
          role: "user",
          content: "Why is my parser failing?",
          snapshotMeta: JSON.stringify({ file: "parser.mjs", line: 10 }),
          createdAt: now,
        },
        {
          sessionId: "sess-1",
          role: "assistant",
          content: "Check how you delimit header lines.",
          createdAt: now + 1,
        },
      ])
      .run();

    expect(
      db.select().from(chatMessages).where(eq(chatMessages.sessionId, "sess-1")).all(),
    ).toHaveLength(2);

    db.delete(chatSessions).where(eq(chatSessions.id, "sess-1")).run();

    expect(
      db.select().from(chatMessages).where(eq(chatMessages.sessionId, "sess-1")).all(),
    ).toHaveLength(0);

    const insertedCustom = db
      .insert(customQuestions)
      .values({
        moduleId: "sample-http",
        testType: "pretest",
        questionId: "custom-q1",
        questionJson: JSON.stringify({
          id: "custom-q1",
          kind: "config_fix",
          prompt: "Fill pragma",
          template_with_blank: "PRAGMA journal_mode = ____;",
          accepted_patterns: ["^WAL$"],
          explanation: "Use WAL",
        }),
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();

    expect(insertedCustom.questionId).toBe("custom-q1");

    expect(() =>
      db
        .insert(customQuestions)
        .values({
          moduleId: "sample-http",
          testType: "pretest",
          questionId: "custom-q1",
          questionJson: "{}",
          createdAt: now,
          updatedAt: now,
        })
        .run(),
    ).toThrow();
  });
});
