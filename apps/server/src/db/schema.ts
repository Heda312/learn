import {
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const unitProgress = sqliteTable(
  "unit_progress",
  {
    moduleId: text("module_id").notNull(),
    unitId: text("unit_id").notNull(),
    unitType: text("unit_type", {
      enum: ["pretest", "feynman", "lab", "posttest", "capstone"],
    }).notNull(),
    status: text("status", {
      enum: ["in_progress", "passed", "skipped", "mastered"],
    }).notNull(),
    score: real("score"),
    commitSha: text("commit_sha"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.moduleId, table.unitId] })],
);

export const learningEvents = sqliteTable("learning_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  moduleId: text("module_id").notNull(),
  unitId: text("unit_id").notNull(),
  eventType: text("event_type", {
    enum: [
      "feynman_passed",
      "lab_passed",
      "posttest_passed",
      "capstone_mastered",
      "warmup_done",
    ],
  }).notNull(),
  metaJson: text("meta_json"),
  createdAt: integer("created_at").notNull(),
});

export const mistakeLogs = sqliteTable("mistake_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  moduleId: text("module_id").notNull(),
  domain: text("domain", { enum: ["web", "network", "ml"] }).notNull(),
  topicTag: text("topic_tag").notNull(),
  symptom: text("symptom").notNull(),
  rootCause: text("root_cause").notNull(),
  takeaway: text("takeaway").notNull(),
  reviewCnt: integer("review_cnt").notNull().default(0),
  lastReview: integer("last_review"),
  createdAt: integer("created_at").notNull(),
});

export const testAttempts = sqliteTable("test_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  moduleId: text("module_id").notNull(),
  testType: text("test_type", {
    enum: ["pretest", "posttest", "warmup"],
  }).notNull(),
  score: real("score").notNull(),
  answersJson: text("answers_json").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const chatSessions = sqliteTable("chat_sessions", {
  id: text("id").primaryKey(),
  moduleId: text("module_id").notNull(),
  unitId: text("unit_id").notNull(),
  mode: text("mode", { enum: ["tutor", "feynman", "grill_me"] }).notNull(),
  hintLevel: integer("hint_level").notNull().default(1),
  createdAt: integer("created_at").notNull(),
});

export const chatMessages = sqliteTable("chat_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: text("session_id")
    .notNull()
    .references(() => chatSessions.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  snapshotMeta: text("snapshot_meta"),
  createdAt: integer("created_at").notNull(),
});

export const ownerAuth = sqliteTable("owner_auth", {
  id: integer("id").primaryKey(),
  username: text("username").notNull(),
  passwordHash: text("password_hash").notNull(),
  sessionVersion: integer("session_version").notNull().default(1),
  updatedAt: integer("updated_at").notNull(),
});

export const customQuestions = sqliteTable(
  "custom_questions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    moduleId: text("module_id").notNull(),
    testType: text("test_type", {
      enum: ["pretest", "posttest"],
    }).notNull(),
    questionId: text("question_id").notNull(),
    questionJson: text("question_json").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("custom_questions_module_test_question_uq").on(
      table.moduleId,
      table.testType,
      table.questionId,
    ),
  ],
);

export const schema = {
  unitProgress,
  learningEvents,
  mistakeLogs,
  testAttempts,
  chatSessions,
  chatMessages,
  ownerAuth,
  customQuestions,
};

export type UnitProgressRow = typeof unitProgress.$inferSelect;
export type NewUnitProgressRow = typeof unitProgress.$inferInsert;
export type LearningEventRow = typeof learningEvents.$inferSelect;
export type NewLearningEventRow = typeof learningEvents.$inferInsert;
export type MistakeLogRow = typeof mistakeLogs.$inferSelect;
export type NewMistakeLogRow = typeof mistakeLogs.$inferInsert;
export type TestAttemptRow = typeof testAttempts.$inferSelect;
export type NewTestAttemptRow = typeof testAttempts.$inferInsert;
export type ChatSessionRow = typeof chatSessions.$inferSelect;
export type NewChatSessionRow = typeof chatSessions.$inferInsert;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type NewChatMessageRow = typeof chatMessages.$inferInsert;
export type OwnerAuthRow = typeof ownerAuth.$inferSelect;
export type NewOwnerAuthRow = typeof ownerAuth.$inferInsert;
export type CustomQuestionRow = typeof customQuestions.$inferSelect;
export type NewCustomQuestionRow = typeof customQuestions.$inferInsert;
