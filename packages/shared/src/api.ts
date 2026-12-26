import { z } from "zod";
import {
  ParsonsOrderItemSchema,
  ScenarioOptionSchema,
} from "./assessment.js";
import {
  CapstoneRubricSchema,
  LearningPathSchema,
  ModuleSchema,
} from "./curriculum.js";
import {
  ChatModeSchema,
  DomainSchema,
  HintLevelSchema,
  KebabIdSchema,
  LearningEventTypeSchema,
  SkillNodeStateSchema,
  TestTypeSchema,
  UnitStatusSchema,
  UnitTypeSchema,
} from "./domain.js";
import {
  EditorAskEventSchema,
  Layer2ToolArgsSchema,
  Layer2ToolNameSchema,
  SnapshotPayloadSchema,
} from "./ws.js";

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

export const LearningEventItemSchema = z.object({
  id: z.number().int().positive(),
  moduleId: z.string().min(1),
  unitId: z.string().min(1),
  eventType: LearningEventTypeSchema,
  meta: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number().int(),
});

export const TimelineResponseSchema = z.object({
  events: z.array(LearningEventItemSchema),
});

export const SkillMapEdgeSchema = z.object({
  id: z.string().min(1),
  source: KebabIdSchema,
  target: KebabIdSchema,
});

export const PathProgressResponseSchema = z.object({
  pathId: KebabIdSchema,
  title: z.string().min(1),
  percentDone: z.number().min(0).max(100),
  percentRemaining: z.number().min(0).max(100),
  milestones: z.array(MilestoneProgressSchema),
  remaining: RemainingCountsSchema,
  skillMap: z.array(SkillMapNodeSchema),
  edges: z.array(SkillMapEdgeSchema).default([]),
  timeline: z.array(LearningEventItemSchema).default([]),
});

export const PathSummarySchema = LearningPathSchema.extend({
  percentDone: z.number().min(0).max(100),
  completedModules: z.number().int().nonnegative(),
  totalModules: z.number().int().nonnegative(),
});

export const PathListResponseSchema = z.object({
  paths: z.array(PathSummarySchema),
});

export const UnitProgressItemSchema = z.object({
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  unitType: UnitTypeSchema,
  status: UnitStatusSchema,
  score: z.number().nullable(),
  commitSha: z.string().nullable(),
  updatedAt: z.number().int(),
});

export const ModuleLessonContentSchema = z.object({
  unitId: KebabIdSchema,
  title: z.string().min(1),
  feynmanPrompt: z.string().min(1),
  markdown: z.string().min(1),
});

export const ModuleDetailResponseSchema = z.object({
  module: ModuleSchema,
  lessons: z.array(ModuleLessonContentSchema),
  capstoneReadme: z.string().nullable(),
  capstoneRubric: CapstoneRubricSchema.nullable(),
  progress: z.array(UnitProgressItemSchema),
  percentDone: z.number().min(0).max(100),
});

export const PublicSpotTheBugQuestionSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("spot_the_bug"),
  prompt: z.string().min(1),
  language: z.string().min(1),
  code: z.string().min(1),
});

export const PublicParsonsOrderQuestionSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("parsons_order"),
  prompt: z.string().min(1),
  items: z.array(ParsonsOrderItemSchema).min(2),
});

export const PublicConfigFixQuestionSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("config_fix"),
  prompt: z.string().min(1),
  template_with_blank: z.string().min(1),
});

export const PublicScenarioChoiceQuestionSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("scenario_choice"),
  prompt: z.string().min(1),
  options: z.array(ScenarioOptionSchema).min(2),
});

export const PublicAssessmentQuestionSchema = z.discriminatedUnion("kind", [
  PublicSpotTheBugQuestionSchema,
  PublicParsonsOrderQuestionSchema,
  PublicConfigFixQuestionSchema,
  PublicScenarioChoiceQuestionSchema,
]);

export const PublicAssessmentResponseSchema = z.object({
  moduleId: KebabIdSchema,
  testType: z.enum(["pretest", "posttest"]),
  questions: z.array(PublicAssessmentQuestionSchema).min(1),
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

export const WsBridgeStatusResponseSchema = z.object({
  connected: z.boolean(),
  workspacePath: z.string().nullable(),
  activeModule: z.string().nullable(),
  connectedAt: z.number().int().nullable(),
  lastAskFromEditor: EditorAskEventSchema.nullable(),
});

export const StarterArchiveFileSchema = z.object({
  path: z.string().min(1),
  contentBase64: z.string(),
});

export const LabStarterArchiveSchema = z.object({
  moduleId: KebabIdSchema,
  labId: KebabIdSchema,
  labType: DomainSchema,
  mainFile: z.string().min(1).nullable(),
  files: z.array(StarterArchiveFileSchema).min(1),
});

export const BridgeSnapshotResponseSchema = z.object({
  ok: z.boolean(),
  requestId: z.string().min(1).nullable(),
  connected: z.boolean(),
  timedOut: z.boolean(),
  snapshot: SnapshotPayloadSchema.nullable(),
  error: z.string().optional(),
});

export const BridgeToolCallRequestSchema = z.object({
  tool: Layer2ToolNameSchema,
  args: Layer2ToolArgsSchema.default({}),
});

export const BridgeToolCallResponseSchema = z.object({
  ok: z.boolean(),
  requestId: z.string().min(1).nullable(),
  connected: z.boolean(),
  timedOut: z.boolean(),
  data: z.string().nullable(),
  error: z.string().optional(),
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

export const ChatMessageRequestSchema = z.object({
  sessionId: z.string().min(1).optional(),
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  mode: ChatModeSchema,
  message: z.string().min(1),
  requestedHintLevel: HintLevelSchema.optional(),
  confirmFullSolution: z.boolean().optional(),
  snapshot: SnapshotPayloadSchema.optional(),
});

export const ChatMessageResponseSchema = z.object({
  sessionId: z.string().min(1),
  mode: ChatModeSchema,
  reply: z.string(),
  hintLevel: HintLevelSchema,
  passedGate: z.boolean().optional(),
  snapshotUsed: z.boolean(),
  snapshot: SnapshotPayloadSchema.nullable().optional(),
  toolCallsUsed: z.array(Layer2ToolNameSchema).optional(),
  mistakeLogged: MistakeLogItemSchema.optional(),
});

export const CreateMistakeLogRequestSchema = z.object({
  moduleId: KebabIdSchema,
  domain: DomainSchema,
  topicTag: z.string().trim().min(1),
  symptom: z.string().trim().min(1),
  rootCause: z.string().trim().min(1),
  takeaway: z.string().trim().min(1),
});

export const UpdateMistakeLogRequestSchema = z.object({
  topicTag: z.string().trim().min(1).optional(),
  symptom: z.string().trim().min(1).optional(),
  rootCause: z.string().trim().min(1).optional(),
  takeaway: z.string().trim().min(1).optional(),
  markReviewed: z.boolean().optional(),
});

export const MistakeLogListResponseSchema = z.object({
  items: z.array(MistakeLogItemSchema),
});

export const DeleteMistakeLogResponseSchema = z.object({
  ok: z.literal(true),
});

export const WarmupMistakeItemSchema = z.object({
  itemId: z.string().min(1),
  source: z.literal("mistake_log"),
  mistake: MistakeLogItemSchema,
});

export const WarmupQuestionItemSchema = z.object({
  itemId: z.string().min(1),
  source: z.literal("posttest_question"),
  moduleId: KebabIdSchema,
  question: PublicAssessmentQuestionSchema,
});

export const WarmupItemSchema = z.discriminatedUnion("source", [
  WarmupMistakeItemSchema,
  WarmupQuestionItemSchema,
]);

export const WarmupResponseSchema = z.object({
  items: z.array(WarmupItemSchema),
  totalAvailable: z.number().int().nonnegative(),
});

export const WarmupQuestionSubmissionSchema = z.object({
  moduleId: KebabIdSchema,
  answer: AssessmentAnswerSchema,
});

export const SubmitWarmupRequestSchema = z.object({
  reviewedMistakeIds: z.array(z.number().int().positive()).default([]),
  answers: z.array(WarmupQuestionSubmissionSchema).default([]),
});

export const SubmitWarmupResponseSchema = z.object({
  ok: z.literal(true),
  reviewedCount: z.number().int().nonnegative(),
  score: z.number().min(0).max(100).nullable(),
  results: z.array(QuestionResultSchema),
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

export const GitHubGradeWebhookResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  unitId: KebabIdSchema,
  unitType: z.enum(["lab", "capstone"]),
  unitStatus: UnitStatusSchema,
  grillMeUnlocked: z.boolean(),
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

export const MlLabReportChecksSchema = z.object({
  sanityPassed: z.boolean(),
  metricsPassed: z.boolean(),
  failures: z.array(z.string()),
});

export const MlLabReportResponseSchema = z.object({
  ok: z.boolean(),
  moduleId: KebabIdSchema,
  unitId: KebabIdSchema,
  passed: z.boolean(),
  unitStatus: UnitStatusSchema,
  checks: MlLabReportChecksSchema,
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type AuthLoginRequest = z.infer<typeof AuthLoginRequestSchema>;
export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;
export type MilestoneProgress = z.infer<typeof MilestoneProgressSchema>;
export type RemainingCounts = z.infer<typeof RemainingCountsSchema>;
export type SkillMapNode = z.infer<typeof SkillMapNodeSchema>;
export type LearningEventItem = z.infer<typeof LearningEventItemSchema>;
export type TimelineResponse = z.infer<typeof TimelineResponseSchema>;
export type SkillMapEdge = z.infer<typeof SkillMapEdgeSchema>;
export type PathProgressResponse = z.infer<typeof PathProgressResponseSchema>;
export type PathSummary = z.infer<typeof PathSummarySchema>;
export type PathListResponse = z.infer<typeof PathListResponseSchema>;
export type UnitProgressItem = z.infer<typeof UnitProgressItemSchema>;
export type ModuleLessonContent = z.infer<typeof ModuleLessonContentSchema>;
export type ModuleDetailResponse = z.infer<typeof ModuleDetailResponseSchema>;
export type PublicSpotTheBugQuestion = z.infer<typeof PublicSpotTheBugQuestionSchema>;
export type PublicParsonsOrderQuestion = z.infer<typeof PublicParsonsOrderQuestionSchema>;
export type PublicConfigFixQuestion = z.infer<typeof PublicConfigFixQuestionSchema>;
export type PublicScenarioChoiceQuestion = z.infer<typeof PublicScenarioChoiceQuestionSchema>;
export type PublicAssessmentQuestion = z.infer<typeof PublicAssessmentQuestionSchema>;
export type PublicAssessmentResponse = z.infer<typeof PublicAssessmentResponseSchema>;
export type AssessmentAnswer = z.infer<typeof AssessmentAnswerSchema>;
export type SubmitAssessmentRequest = z.infer<typeof SubmitAssessmentRequestSchema>;
export type QuestionResult = z.infer<typeof QuestionResultSchema>;
export type SubmitAssessmentResponse = z.infer<typeof SubmitAssessmentResponseSchema>;
export type LaunchLabRequest = z.infer<typeof LaunchLabRequestSchema>;
export type LaunchLabResponse = z.infer<typeof LaunchLabResponseSchema>;
export type WsBridgeStatusResponse = z.infer<typeof WsBridgeStatusResponseSchema>;
export type StarterArchiveFile = z.infer<typeof StarterArchiveFileSchema>;
export type LabStarterArchive = z.infer<typeof LabStarterArchiveSchema>;
export type BridgeSnapshotResponse = z.infer<typeof BridgeSnapshotResponseSchema>;
export type BridgeToolCallRequest = z.infer<typeof BridgeToolCallRequestSchema>;
export type BridgeToolCallResponse = z.infer<typeof BridgeToolCallResponseSchema>;
export type ChatMessageRequest = z.infer<typeof ChatMessageRequestSchema>;
export type ChatMessageResponse = z.infer<typeof ChatMessageResponseSchema>;
export type MistakeLogItem = z.infer<typeof MistakeLogItemSchema>;
export type CreateMistakeLogRequest = z.infer<typeof CreateMistakeLogRequestSchema>;
export type UpdateMistakeLogRequest = z.infer<typeof UpdateMistakeLogRequestSchema>;
export type MistakeLogListResponse = z.infer<typeof MistakeLogListResponseSchema>;
export type DeleteMistakeLogResponse = z.infer<typeof DeleteMistakeLogResponseSchema>;
export type WarmupMistakeItem = z.infer<typeof WarmupMistakeItemSchema>;
export type WarmupQuestionItem = z.infer<typeof WarmupQuestionItemSchema>;
export type WarmupItem = z.infer<typeof WarmupItemSchema>;
export type WarmupResponse = z.infer<typeof WarmupResponseSchema>;
export type WarmupQuestionSubmission = z.infer<typeof WarmupQuestionSubmissionSchema>;
export type SubmitWarmupRequest = z.infer<typeof SubmitWarmupRequestSchema>;
export type SubmitWarmupResponse = z.infer<typeof SubmitWarmupResponseSchema>;
export type CurriculumSyncResponse = z.infer<typeof CurriculumSyncResponseSchema>;
export type GitHubGradeWebhookPayload = z.infer<typeof GitHubGradeWebhookPayloadSchema>;
export type GitHubGradeWebhookResponse = z.infer<typeof GitHubGradeWebhookResponseSchema>;
export type MlLabSplitMeta = z.infer<typeof MlLabSplitMetaSchema>;
export type MlLabReportPayload = z.infer<typeof MlLabReportPayloadSchema>;
export type MlLabReportChecks = z.infer<typeof MlLabReportChecksSchema>;
export type MlLabReportResponse = z.infer<typeof MlLabReportResponseSchema>;
