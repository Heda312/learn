import { z } from "zod";

export const KebabIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Must be kebab-case");

export const LocaleSchema = z.enum(["id", "en"]);
export const DEFAULT_LOCALE = "id" as const;

export const DomainSchema = z.enum(["web", "network", "ml"]);

export const DifficultySchema = z.enum(["beginner", "intermediate", "advanced"]);

export const LabLevelSchema = z.enum([
  "under_the_hood",
  "clean_build",
  "messy_reality",
  "production_fire",
]);

export const UnitTypeSchema = z.enum([
  "pretest",
  "feynman",
  "lab",
  "posttest",
  "capstone",
]);

export const UnitStatusSchema = z.enum([
  "in_progress",
  "passed",
  "skipped",
  "mastered",
]);

export const SkillNodeStateSchema = z.enum([
  "locked",
  "in_progress",
  "passed",
  "mastered",
]);

export const LearningEventTypeSchema = z.enum([
  "feynman_passed",
  "lab_passed",
  "posttest_passed",
  "capstone_mastered",
  "warmup_done",
]);

export const TestTypeSchema = z.enum(["pretest", "posttest", "warmup"]);

export const ChatModeSchema = z.enum(["tutor", "feynman", "grill_me"]);

export const ChatRoleSchema = z.enum(["user", "assistant"]);

export const HintLevelSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const MODULE_WEIGHTS = {
  feynman: 0.1,
  labs: 0.4,
  posttest: 0.2,
  capstone: 0.3,
} as const;

export type KebabId = z.infer<typeof KebabIdSchema>;
export type Locale = z.infer<typeof LocaleSchema>;
export type Domain = z.infer<typeof DomainSchema>;
export type Difficulty = z.infer<typeof DifficultySchema>;
export type LabLevel = z.infer<typeof LabLevelSchema>;
export type UnitType = z.infer<typeof UnitTypeSchema>;
export type UnitStatus = z.infer<typeof UnitStatusSchema>;
export type SkillNodeState = z.infer<typeof SkillNodeStateSchema>;
export type LearningEventType = z.infer<typeof LearningEventTypeSchema>;
export type TestType = z.infer<typeof TestTypeSchema>;
export type ChatMode = z.infer<typeof ChatModeSchema>;
export type ChatRole = z.infer<typeof ChatRoleSchema>;
export type HintLevel = z.infer<typeof HintLevelSchema>;
