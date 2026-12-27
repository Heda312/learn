import { z } from "zod";
import {
  AssessmentQuestionSchema,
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
  DifficultySchema,
  DomainSchema,
  HintLevelSchema,
  KebabIdSchema,
  LabLevelSchema,
  LearningEventTypeSchema,
  LocaleSchema,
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
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export const AuthStatusResponseSchema = z.object({
  authenticated: z.boolean(),
  username: z.string().min(1).optional(),
});

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export const ChangePasswordResponseSchema = z.object({
  ok: z.literal(true),
  username: z.string().min(1),
});

export const ModuleOverlaySourceSchema = z.enum([
  "git",
  "git_override",
  "custom",
]);

export const ModuleChildSummarySchema = z.object({
  id: z.string().min(1),
  type: UnitTypeSchema,
  title: z.string().min(1),
  level: LabLevelSchema.optional(),
  status: UnitStatusSchema.nullable(),
  score: z.number().nullable().optional(),
});

export const DashboardModuleSummarySchema = z.object({
  moduleId: KebabIdSchema,
  title: z.string().min(1),
  domain: DomainSchema,
  difficulty: DifficultySchema,
  estimatedHours: z.number().positive(),
  state: SkillNodeStateSchema,
  percentDone: z.number().min(0).max(100),
  prerequisites: z.array(KebabIdSchema),
  source: ModuleOverlaySourceSchema.default("git"),
  children: z.array(ModuleChildSummarySchema),
});

export const MilestoneProgressSchema = z.object({
  milestoneId: KebabIdSchema,
  title: z.string().min(1),
  percentDone: z.number().min(0).max(100),
  completedModules: z.number().int().nonnegative(),
  totalModules: z.number().int().nonnegative(),
  modules: z.array(DashboardModuleSummarySchema).default([]),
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
  difficulty: DifficultySchema,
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

export const PathSummaryMilestoneSchema = z.object({
  id: KebabIdSchema,
  title: z.string().min(1),
  title_id: z.string().min(1).optional(),
  modules: z.array(KebabIdSchema),
});

export const PathSummarySchema = LearningPathSchema.extend({
  milestones: z.array(PathSummaryMilestoneSchema),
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
  locale: LocaleSchema.optional(),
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

export const ChatMessageRequestSchema = z.object({
  sessionId: z.string().min(1).optional(),
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  mode: ChatModeSchema,
  message: z.string().min(1),
  requestedHintLevel: HintLevelSchema.optional(),
  confirmFullSolution: z.boolean().optional(),
  snapshot: SnapshotPayloadSchema.optional(),
  locale: LocaleSchema.optional(),
});

export const ChatTokenUsageSchema = z.object({
  promptTokens: z.number().int().nonnegative(),
  completionTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  sessionTotalTokens: z.number().int().nonnegative(),
  estimatedContextTokens: z.number().int().nonnegative(),
  contextBudgetTokens: z.number().int().positive(),
});

export const ChatContextBudgetConfigSchema = z.object({
  maxContextTokens: z.number().int().positive(),
  maxHistoryTokens: z.number().int().positive(),
  maxHistoryMessages: z.number().int().positive(),
  maxOutputTokens: z.number().int().positive(),
  maxSnapshotChars: z.number().int().positive(),
  maxToolOutputChars: z.number().int().positive(),
  maxUserMessageChars: z.number().int().positive(),
  compactTriggerTokens: z.number().int().positive(),
  compactKeepRecent: z.number().int().nonnegative(),
  summaryMaxChars: z.number().int().positive(),
  autoCompact: z.boolean(),
});

export const ChatMessageResponseSchema = z.object({
  sessionId: z.string().min(1),
  mode: ChatModeSchema,
  reply: z.string(),
  hintLevel: HintLevelSchema,
  passedGate: z.boolean().optional(),
  snapshotUsed: z.boolean(),
  snapshot: SnapshotPayloadSchema.nullable().optional(),
  toolCallsUsed: z.array(z.string()).optional(),
  mistakeLogged: z.boolean().optional(),
  unitStatus: UnitStatusSchema.optional(),
  diffUsed: z.boolean().optional(),
  compacted: z.boolean().optional(),
  tokenUsage: ChatTokenUsageSchema.optional(),
});

export const ChatHistoryMessageSchema = z.object({
  id: z.number().int().positive(),
  role: z.enum(["user", "assistant"]),
  content: z.string(),
  snapshotMeta: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.number().int(),
});

export const ChatSessionSummarySchema = z.object({
  sessionId: z.string().min(1),
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  mode: ChatModeSchema,
  hintLevel: HintLevelSchema,
  messageCount: z.number().int().nonnegative(),
  summary: z.string().nullable(),
  summaryUntilMessageId: z.number().int().positive().nullable(),
  promptTokens: z.number().int().nonnegative(),
  completionTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  estimatedHistoryTokens: z.number().int().nonnegative(),
  lastMessagePreview: z.string().nullable(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export const ChatSessionListResponseSchema = z.object({
  sessions: z.array(ChatSessionSummarySchema),
  totals: z.object({
    totalSessions: z.number().int().nonnegative(),
    totalMessages: z.number().int().nonnegative(),
    promptTokens: z.number().int().nonnegative(),
    completionTokens: z.number().int().nonnegative(),
    totalTokens: z.number().int().nonnegative(),
  }),
  budget: ChatContextBudgetConfigSchema,
});

export const CreateChatSessionRequestSchema = z.object({
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  mode: ChatModeSchema,
  requestedHintLevel: HintLevelSchema.optional(),
});

export const DeleteChatSessionResponseSchema = z.object({
  ok: z.literal(true),
  deletedSessionId: z.string().min(1),
});

export const CompactChatSessionRequestSchema = z.object({
  useLlm: z.boolean().optional(),
  keepRecent: z.number().int().nonnegative().max(20).optional(),
});

export const CompactChatSessionResponseSchema = z.object({
  sessionId: z.string().min(1),
  compacted: z.boolean(),
  compactedCount: z.number().int().nonnegative(),
  method: z.enum(["extractive", "llm", "none"]),
  summary: z.string().nullable(),
  summaryUntilMessageId: z.number().int().positive().nullable(),
  estimatedHistoryTokens: z.number().int().nonnegative(),
  tokensUsed: z.number().int().nonnegative(),
});

export const ChatSessionDetailResponseSchema = z.object({
  sessionId: z.string().min(1),
  moduleId: KebabIdSchema,
  unitId: z.string().min(1),
  mode: ChatModeSchema,
  hintLevel: HintLevelSchema,
  createdAt: z.number().int(),
  updatedAt: z.number().int().optional(),
  summary: z.string().nullable().optional(),
  summaryUntilMessageId: z.number().int().positive().nullable().optional(),
  promptTokens: z.number().int().nonnegative().optional(),
  completionTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
  estimatedHistoryTokens: z.number().int().nonnegative().optional(),
  messages: z.array(ChatHistoryMessageSchema),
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
  locale: LocaleSchema.optional(),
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
  passed: z.boolean(),
  status: UnitStatusSchema,
  commitSha: z.string().min(7),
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

export const MlLabReportResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  unitId: KebabIdSchema,
  unitType: z.enum(["lab", "capstone"]),
  passed: z.boolean(),
  status: UnitStatusSchema,
  failures: z.array(z.string()),
  metricsEvaluated: z.record(z.string(), z.number().finite()),
  grillMeUnlocked: z.boolean(),
});

export const AssessmentTestTypeSchema = z.enum(["pretest", "posttest"]);

export const CustomQuestionImportModeSchema = z.enum([
  "merge",
  "replace_custom",
]);

export const CustomQuestionExportScopeSchema = z.enum(["merged", "custom"]);

export const CustomQuestionOverlayItemSchema = z.object({
  id: z.number().int().positive(),
  moduleId: KebabIdSchema,
  testType: AssessmentTestTypeSchema,
  questionId: z.string().min(1),
  question: AssessmentQuestionSchema,
  overridesBase: z.boolean(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});

export const BaseQuestionPreviewSchema = z.object({
  question: AssessmentQuestionSchema,
  overridden: z.boolean(),
});

export const CustomQuestionModuleSummarySchema = z.object({
  moduleId: KebabIdSchema,
  title: z.string().min(1),
  domain: DomainSchema,
  basePretestCount: z.number().int().nonnegative(),
  customPretestCount: z.number().int().nonnegative(),
  basePosttestCount: z.number().int().nonnegative(),
  customPosttestCount: z.number().int().nonnegative(),
});

export const CustomQuestionsOverviewResponseSchema = z.object({
  modules: z.array(CustomQuestionModuleSummarySchema),
});

export const ActiveQuestionSourceSchema = z.enum([
  "git",
  "git_override",
  "custom",
]);

export const ActiveQuestionItemSchema = z.object({
  question: AssessmentQuestionSchema,
  source: ActiveQuestionSourceSchema,
});

export const ModuleCustomQuestionsResponseSchema = z.object({
  moduleId: KebabIdSchema,
  testType: AssessmentTestTypeSchema,
  baseCount: z.number().int().nonnegative(),
  customCount: z.number().int().nonnegative(),
  mergedCount: z.number().int().nonnegative(),
  baseQuestions: z.array(BaseQuestionPreviewSchema),
  customQuestions: z.array(CustomQuestionOverlayItemSchema),
  activeQuestions: z.array(ActiveQuestionItemSchema).default([]),
  hiddenBaseIds: z.array(z.string().min(1)).default([]),
  hasCustomOrder: z.boolean().default(false),
  hasAnyOverlay: z.boolean().default(false),
});

export const ReorderCustomQuestionsRequestSchema = z
  .object({
    testType: AssessmentTestTypeSchema,
    orderedQuestionIds: z.array(z.string().min(1)).min(1),
  })
  .superRefine((payload, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < payload.orderedQuestionIds.length; i += 1) {
      const id = payload.orderedQuestionIds[i];
      if (!id) continue;
      if (seen.has(id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["orderedQuestionIds", i],
          message: `Duplicate question id "${id}" in order list`,
        });
      }
      seen.add(id);
    }
  });

export const ReorderCustomQuestionsResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  testType: AssessmentTestTypeSchema,
  orderedQuestionIds: z.array(z.string().min(1)),
});

export const ModulePlacementSchema = z.object({
  pathId: KebabIdSchema,
  milestoneId: KebabIdSchema,
  milestoneTitle: z.string().trim().min(1).optional(),
});

export const EditableLessonContentSchema = z.object({
  unitId: KebabIdSchema,
  markdown: z.string().min(1),
  markdown_id: z.string().optional(),
});

export const ModuleStarterFileMapSchema = z.record(
  z.string().min(1),
  z.array(StarterArchiveFileSchema),
);

export const ModuleBundlePayloadSchema = z.object({
  config: ModuleSchema,
  lessons: z.array(EditableLessonContentSchema),
  capstoneReadme: z.string().nullable().default(null),
  capstoneReadmeId: z.string().nullable().optional(),
  capstoneRubric: CapstoneRubricSchema.nullable().default(null),
  pretest: z.array(AssessmentQuestionSchema).optional(),
  posttest: z.array(AssessmentQuestionSchema).optional(),
  starterFiles: ModuleStarterFileMapSchema.default({}),
  placements: z.array(ModulePlacementSchema).default([]),
});

export const EditablePathMilestoneOptionSchema = z.object({
  id: KebabIdSchema,
  title: z.string().min(1),
  isCustom: z.boolean().default(false),
});

export const EditablePathOptionSchema = z.object({
  id: KebabIdSchema,
  title: z.string().min(1),
  milestones: z.array(EditablePathMilestoneOptionSchema),
});

export const EditableModuleListItemSchema = z.object({
  moduleId: KebabIdSchema,
  title: z.string().min(1),
  domain: DomainSchema,
  difficulty: DifficultySchema,
  estimatedHours: z.number().positive(),
  source: ModuleOverlaySourceSchema,
  unitCount: z.number().int().nonnegative(),
  pretestCount: z.number().int().nonnegative(),
  posttestCount: z.number().int().nonnegative(),
  placements: z.array(ModulePlacementSchema),
});

export const HiddenGitModuleItemSchema = z.object({
  moduleId: KebabIdSchema,
  title: z.string().min(1),
  domain: DomainSchema,
  difficulty: DifficultySchema,
  estimatedHours: z.number().positive(),
  unitCount: z.number().int().nonnegative(),
  hiddenAt: z.number().int(),
});

export const CurriculumEditorOverviewResponseSchema = z.object({
  modules: z.array(EditableModuleListItemSchema),
  paths: z.array(EditablePathOptionSchema),
  hiddenModules: z.array(HiddenGitModuleItemSchema).default([]),
});

export const EditableModuleDetailResponseSchema = z.object({
  moduleId: KebabIdSchema,
  source: ModuleOverlaySourceSchema,
  hasGitBase: z.boolean(),
  bundle: ModuleBundlePayloadSchema,
  starterFileCounts: z.record(z.string(), z.number().int().nonnegative()),
});

export const ParseModuleUploadRequestSchema = z.object({
  format: z.enum(["zip", "json"]),
  filename: z.string().min(1),
  contentBase64: z.string().min(1),
});

export const ParseModuleUploadResponseSchema = z.object({
  ok: z.literal(true),
  moduleExistsInGit: z.boolean(),
  moduleExistsInOverlay: z.boolean(),
  warnings: z.array(z.string()),
  bundle: ModuleBundlePayloadSchema,
  starterFileCounts: z.record(z.string(), z.number().int().nonnegative()),
});

export const SaveModuleOverlayRequestSchema = z.object({
  bundle: ModuleBundlePayloadSchema,
});

export const SaveModuleOverlayResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  source: z.enum(["git_override", "custom"]),
  savedPretestCount: z.number().int().nonnegative(),
  savedPosttestCount: z.number().int().nonnegative(),
});

export const DeleteModuleOverlayResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  action: z.enum(["reset_to_git", "deleted_custom", "hidden_git"]),
});

export const RestoreHiddenModuleResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  action: z.literal("restored_git"),
});

export const DeleteModuleUnitResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  unitId: KebabIdSchema,
  remainingUnitCount: z.number().int().positive(),
  source: z.enum(["git_override", "custom"]),
});

export const ImportCustomQuestionsRequestSchema = z
  .object({
    testType: AssessmentTestTypeSchema,
    mode: CustomQuestionImportModeSchema.default("merge"),
    questions: z.array(AssessmentQuestionSchema).min(1).max(200),
  })
  .superRefine((payload, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < payload.questions.length; i += 1) {
      const q = payload.questions[i];
      if (!q) continue;
      if (seen.has(q.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["questions", i, "id"],
          message: `Duplicate question id "${q.id}" in upload batch`,
        });
      }
      seen.add(q.id);
    }
  });

export const ImportCustomQuestionsResponseSchema = z.object({
  ok: z.literal(true),
  moduleId: KebabIdSchema,
  testType: AssessmentTestTypeSchema,
  importedCount: z.number().int().nonnegative(),
  createdCount: z.number().int().nonnegative(),
  updatedCount: z.number().int().nonnegative(),
  replacedCount: z.number().int().nonnegative(),
  totalCustomCount: z.number().int().nonnegative(),
  totalMergedCount: z.number().int().nonnegative(),
});

export const DeleteCustomQuestionResponseSchema = z.object({
  ok: z.literal(true),
  deletedCount: z.number().int().nonnegative(),
  totalCustomCount: z.number().int().nonnegative(),
  totalMergedCount: z.number().int().nonnegative(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type AuthLoginRequest = z.infer<typeof AuthLoginRequestSchema>;
export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;
export type ChangePasswordResponse = z.infer<typeof ChangePasswordResponseSchema>;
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
export type ChatTokenUsage = z.infer<typeof ChatTokenUsageSchema>;
export type ChatContextBudgetConfig = z.infer<typeof ChatContextBudgetConfigSchema>;
export type ChatMessageResponse = z.infer<typeof ChatMessageResponseSchema>;
export type ChatHistoryMessage = z.infer<typeof ChatHistoryMessageSchema>;
export type ChatSessionSummary = z.infer<typeof ChatSessionSummarySchema>;
export type ChatSessionListResponse = z.infer<typeof ChatSessionListResponseSchema>;
export type CreateChatSessionRequest = z.infer<typeof CreateChatSessionRequestSchema>;
export type DeleteChatSessionResponse = z.infer<typeof DeleteChatSessionResponseSchema>;
export type CompactChatSessionRequest = z.infer<typeof CompactChatSessionRequestSchema>;
export type CompactChatSessionResponse = z.infer<typeof CompactChatSessionResponseSchema>;
export type ChatSessionDetailResponse = z.infer<typeof ChatSessionDetailResponseSchema>;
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
export type MlLabReportResponse = z.infer<typeof MlLabReportResponseSchema>;
export type AssessmentTestType = z.infer<typeof AssessmentTestTypeSchema>;
export type CustomQuestionImportMode = z.infer<
  typeof CustomQuestionImportModeSchema
>;
export type CustomQuestionExportScope = z.infer<
  typeof CustomQuestionExportScopeSchema
>;
export type CustomQuestionOverlayItem = z.infer<
  typeof CustomQuestionOverlayItemSchema
>;
export type BaseQuestionPreview = z.infer<typeof BaseQuestionPreviewSchema>;
export type CustomQuestionModuleSummary = z.infer<
  typeof CustomQuestionModuleSummarySchema
>;
export type CustomQuestionsOverviewResponse = z.infer<
  typeof CustomQuestionsOverviewResponseSchema
>;
export type ModuleCustomQuestionsResponse = z.infer<
  typeof ModuleCustomQuestionsResponseSchema
>;
export type ImportCustomQuestionsRequest = z.infer<
  typeof ImportCustomQuestionsRequestSchema
>;
export type ImportCustomQuestionsResponse = z.infer<
  typeof ImportCustomQuestionsResponseSchema
>;
export type DeleteCustomQuestionResponse = z.infer<
  typeof DeleteCustomQuestionResponseSchema
>;
export type ModuleOverlaySource = z.infer<typeof ModuleOverlaySourceSchema>;
export type ModuleChildSummary = z.infer<typeof ModuleChildSummarySchema>;
export type DashboardModuleSummary = z.infer<
  typeof DashboardModuleSummarySchema
>;
export type ActiveQuestionSource = z.infer<typeof ActiveQuestionSourceSchema>;
export type ActiveQuestionItem = z.infer<typeof ActiveQuestionItemSchema>;
export type ReorderCustomQuestionsRequest = z.infer<
  typeof ReorderCustomQuestionsRequestSchema
>;
export type ReorderCustomQuestionsResponse = z.infer<
  typeof ReorderCustomQuestionsResponseSchema
>;
export type ModulePlacement = z.infer<typeof ModulePlacementSchema>;
export type EditableLessonContent = z.infer<typeof EditableLessonContentSchema>;
export type ModuleStarterFileMap = z.infer<typeof ModuleStarterFileMapSchema>;
export type ModuleBundlePayload = z.infer<typeof ModuleBundlePayloadSchema>;
export type EditablePathMilestoneOption = z.infer<
  typeof EditablePathMilestoneOptionSchema
>;
export type EditablePathOption = z.infer<typeof EditablePathOptionSchema>;
export type EditableModuleListItem = z.infer<
  typeof EditableModuleListItemSchema
>;
export type CurriculumEditorOverviewResponse = z.infer<
  typeof CurriculumEditorOverviewResponseSchema
>;
export type EditableModuleDetailResponse = z.infer<
  typeof EditableModuleDetailResponseSchema
>;
export type ParseModuleUploadRequest = z.infer<
  typeof ParseModuleUploadRequestSchema
>;
export type ParseModuleUploadResponse = z.infer<
  typeof ParseModuleUploadResponseSchema
>;
export type SaveModuleOverlayRequest = z.infer<
  typeof SaveModuleOverlayRequestSchema
>;
export type SaveModuleOverlayResponse = z.infer<
  typeof SaveModuleOverlayResponseSchema
>;
export type DeleteModuleOverlayResponse = z.infer<
  typeof DeleteModuleOverlayResponseSchema
>;
export type HiddenGitModuleItem = z.infer<typeof HiddenGitModuleItemSchema>;
export type RestoreHiddenModuleResponse = z.infer<
  typeof RestoreHiddenModuleResponseSchema
>;
export type DeleteModuleUnitResponse = z.infer<
  typeof DeleteModuleUnitResponseSchema
>;
