import { z } from "zod";
import {
  ChatModeSchema,
  DomainSchema,
  HintLevelSchema,
  KebabIdSchema,
  SkillNodeStateSchema,
  TestTypeSchema,
} from "./domain.js";

export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  status: z.literal("healthy"),
  vsCodeConnected: z.boolean().optional(),
  timestamp: z.number().int(),
});

export const AuthLoginRequestSchema = z.object({
  token: z.string().min(1),
});

export const AuthStatusResponseSchema = z.object({
  authenticated: z.boolean(),
});

export const MilestoneProgressSchema = z.object({
  milestoneId: KebabIdSchema,
  title: z.string().min(1),
  percentDone: z.number().min(0).max(100),
  completedModules: z.number().int().nonnegative(),
  totalModules: z.number().int().nonnegative(),
});

export const RemainingCountsSchema = z.object({
  modules: z.number().int().nonnegative(),
  feynmanGates: z.number().int().nonnegative(),
  labs: z.number().int().nonnegative(),
  posttests: z.number().int().nonnegative(),
  capstones: z.number().int().nonnegative(),
});

export const SkillMapNodeSchema = z.object({
  moduleId: KebabIdSchema,
  title: z.string().min(1),
  domain: DomainSchema,
  state: SkillNodeStateSchema,
  percentDone: z.number().min(0).max(100),
  prerequisites: z.array(KebabIdSchema),
});

export const PathProgressResponseSchema = z.object({
  pathId: KebabIdSchema,
  title: z.string().min(1),
  percentDone: z.number().min(0).max(100),
  percentRemaining: z.number().min(0).max(100),
  milestones: z.array(MilestoneProgressSchema),
  remaining: RemainingCountsSchema,
  skillMap: z.array(SkillMapNodeSchema),
});

export const SpotTheBugAnswerSchema = z.object({
  questionId: z.string().min(1),
  kind: z.literal("spot_the_bug"),
  selectedLines: z.array(z.number().int().positive()),
});

export const ParsonsOrderAnswerSchema = z.object({
  questionId: z.string().min(1),
  kind: z.literal("parsons_order"),
  orderedIds: z.array(z.string().min(1)),
});

export const ConfigFixAnswerSchema = z.object({
  questionId: z.string().min(1),
  kind: z.literal("config_fix"),
  value: z.string(),
});

export const ScenarioChoiceAnswerSchema = z.object({
  questionId: z.string().min(1),
  kind: z.literal("scenario_choice"),
  selectedOptionId: z.string().min(1),
});

export const AssessmentAnswerSchema = z.discriminatedUnion("kind", [
  SpotTheBugAnswerSchema,
  ParsonsOrderAnswerSchema,
  ConfigFixAnswerSchema,
  ScenarioChoiceAnswerSchema,
]);

export const SubmitAssessmentRequestSchema = z.object({
  moduleId: KebabIdSchema,
  testType: TestTypeSchema,
  answers: z.array(AssessmentAnswerSchema).min(1),
});

export const QuestionResultSchema = z.object({
  questionId: z.string().min(1),
  correct: z.boolean(),
  explanation: z.string().min(1),
});

export const SubmitAssessmentResponseSchema = z.object({
  moduleId: KebabIdSchema,
  testType: TestTypeSchema,
  score: z.number().min(0).max(100),
  passed: z.boolean(),
  skippedBasicUnits: z.boolean(),
  results: z.array(QuestionResultSchema),
});

export const LaunchLabRequestSchema = z.object({
  moduleId: KebabIdSchema,
  labId: KebabIdSchema,
});

export const LaunchLabResponseSchema = z.object({
  ok: z.boolean(),
  requestId: z.string().min(1),
  error: z.string().optional(),
});

export const ChatMessageRequestSchema = z.object({
  sessionId: z.string().min(1).optional(),
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  mode: ChatModeSchema,
  message: z.string().min(1),
  requestedHintLevel: HintLevelSchema.optional(),
  confirmFullSolution: z.boolean().optional(),
});

export const ChatMessageResponseSchema = z.object({
  sessionId: z.string().min(1),
  mode: ChatModeSchema,
  reply: z.string(),
  hintLevel: HintLevelSchema,
  passedGate: z.boolean().optional(),
  snapshotUsed: z.boolean(),
});

export const MistakeLogItemSchema = z.object({
  id: z.number().int().positive(),
  moduleId: KebabIdSchema,
  domain: DomainSchema,
  topicTag: z.string().min(1),
  symptom: z.string().min(1),
  rootCause: z.string().min(1),
  takeaway: z.string().min(1),
  reviewCnt: z.number().int().nonnegative(),
  lastReview: z.number().int().nullable(),
  createdAt: z.number().int(),
});

export const CurriculumSyncResponseSchema = z.object({
  ok: z.boolean(),
  modulesLoaded: z.number().int().nonnegative(),
  pathsLoaded: z.number().int().nonnegative(),
  commitSha: z.string().optional(),
});

export const GitHubGradeWebhookPayloadSchema = z.object({
  module_id: KebabIdSchema,
  unit_id: KebabIdSchema,
  status: z.enum(["passed", "failed"]),
  commit_sha: z.string().regex(/^[0-9a-f]{7,40}$/i, "Invalid git commit SHA"),
  log_tail: z.string().default(""),
});

export const MlLabSplitMetaSchema = z.object({
  train_rows: z.number().int().positive(),
  val_rows: z.number().int().positive(),
  scaler_fit_on_train_only: z.boolean(),
  no_target_leakage: z.boolean(),
});

export const MlLabReportPayloadSchema = z.object({
  module_id: KebabIdSchema,
  unit_id: KebabIdSchema,
  metrics: z.record(z.string(), z.number().finite()),
  split_meta: MlLabSplitMetaSchema,
  commit_sha: z.string().regex(/^[0-9a-f]{7,40}$/i).optional(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type AuthLoginRequest = z.infer<typeof AuthLoginRequestSchema>;
export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;
export type MilestoneProgress = z.infer<typeof MilestoneProgressSchema>;
export type RemainingCounts = z.infer<typeof RemainingCountsSchema>;
export type SkillMapNode = z.infer<typeof SkillMapNodeSchema>;
export type PathProgressResponse = z.infer<typeof PathProgressResponseSchema>;
export type AssessmentAnswer = z.infer<typeof AssessmentAnswerSchema>;
export type SubmitAssessmentRequest = z.infer<typeof SubmitAssessmentRequestSchema>;
export type QuestionResult = z.infer<typeof QuestionResultSchema>;
export type SubmitAssessmentResponse = z.infer<typeof SubmitAssessmentResponseSchema>;
export type LaunchLabRequest = z.infer<typeof LaunchLabRequestSchema>;
export type LaunchLabResponse = z.infer<typeof LaunchLabResponseSchema>;
export type ChatMessageRequest = z.infer<typeof ChatMessageRequestSchema>;
export type ChatMessageResponse = z.infer<typeof ChatMessageResponseSchema>;
export type MistakeLogItem = z.infer<typeof MistakeLogItemSchema>;
export type CurriculumSyncResponse = z.infer<typeof CurriculumSyncResponseSchema>;
export type GitHubGradeWebhookPayload = z.infer<typeof GitHubGradeWebhookPayloadSchema>;
export type MlLabSplitMeta = z.infer<typeof MlLabSplitMetaSchema>;
export type MlLabReportPayload = z.infer<typeof MlLabReportPayloadSchema>;
