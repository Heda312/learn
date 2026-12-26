import { z } from "zod";
import {
  DifficultySchema,
  DomainSchema,
  KebabIdSchema,
  LabLevelSchema,
} from "./domain.js";

export const MilestoneSchema = z.object({
  id: KebabIdSchema,
  title: z.string().min(1),
  title_id: z.string().min(1).optional(),
  modules: z.array(KebabIdSchema).min(1),
});

export const LearningPathSchema = z.object({
  id: KebabIdSchema,
  title: z.string().min(1),
  title_id: z.string().min(1).optional(),
  description: z.string().min(1),
  description_id: z.string().min(1).optional(),
  milestones: z.array(MilestoneSchema).min(1),
});

export const FeynmanUnitSchema = z.object({
  id: KebabIdSchema,
  type: z.literal("feynman"),
  title: z.string().min(1).optional(),
  title_id: z.string().min(1).optional(),
  file: z.string().min(1),
  file_id: z.string().min(1).optional(),
  feynman_prompt: z.string().min(1),
  feynman_prompt_id: z.string().min(1).optional(),
});

export const MlMetricRuleSchema = z
  .object({
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
  })
  .refine((rule) => rule.min !== undefined || rule.max !== undefined, {
    message: "ML metric threshold rule must specify min, max, or both",
  })
  .refine(
    (rule) =>
      rule.min === undefined ||
      rule.max === undefined ||
      rule.min <= rule.max,
    {
      message: "ML metric threshold min must be <= max",
    },
  );

export const MlThresholdsSchema = z.record(
  z.string().min(1),
  MlMetricRuleSchema,
);

export const LabUnitSchema = z.object({
  id: KebabIdSchema,
  type: z.literal("lab"),
  level: LabLevelSchema,
  lab_runtime: DomainSchema,
  title: z.string().min(1),
  title_id: z.string().min(1).optional(),
  ml_thresholds: MlThresholdsSchema.optional(),
});

export const CapstoneUnitSchema = z.object({
  id: KebabIdSchema,
  type: z.literal("capstone"),
  lab_runtime: DomainSchema,
  title: z.string().min(1),
  title_id: z.string().min(1).optional(),
  grill_me_focus: z.array(z.string().min(1)).min(1).optional(),
  grill_me_focus_id: z.array(z.string().min(1)).min(1).optional(),
  ml_thresholds: MlThresholdsSchema.optional(),
});

export const ModuleUnitSchema = z.discriminatedUnion("type", [
  FeynmanUnitSchema,
  LabUnitSchema,
  CapstoneUnitSchema,
]);

export const PassThresholdsSchema = z.object({
  pretest_skip_score: z.number().min(0).max(100),
  posttest_pass_score: z.number().min(0).max(100),
});

export const ModuleSchema = z.object({
  id: KebabIdSchema,
  title: z.string().min(1),
  title_id: z.string().min(1).optional(),
  domain: DomainSchema,
  difficulty: DifficultySchema,
  estimated_hours: z.number().positive(),
  prerequisites: z.array(KebabIdSchema).default([]),
  pass_thresholds: PassThresholdsSchema,
  units: z.array(ModuleUnitSchema).min(1),
});

export const CapstoneRubricSchema = z.object({
  module_id: KebabIdSchema,
  pass_criteria: z.array(z.string().min(1)).min(1),
  pass_criteria_id: z.array(z.string().min(1)).min(1).optional(),
  grill_me_questions: z.array(z.string().min(1)).min(1),
  grill_me_questions_id: z.array(z.string().min(1)).min(1).optional(),
});

export const StepThroughStepSchema = z.object({
  label: z.string().min(1),
  state: z.string().min(1),
  note: z.string().min(1),
});

export const StepThroughBlockSchema = z.object({
  title: z.string().min(1),
  steps: z.array(StepThroughStepSchema).min(1),
});

export type Milestone = z.infer<typeof MilestoneSchema>;
export type LearningPath = z.infer<typeof LearningPathSchema>;
export type FeynmanUnit = z.infer<typeof FeynmanUnitSchema>;
export type MlMetricRule = z.infer<typeof MlMetricRuleSchema>;
export type MlThresholds = z.infer<typeof MlThresholdsSchema>;
export type LabUnit = z.infer<typeof LabUnitSchema>;
export type CapstoneUnit = z.infer<typeof CapstoneUnitSchema>;
export type ModuleUnit = z.infer<typeof ModuleUnitSchema>;
export type PassThresholds = z.infer<typeof PassThresholdsSchema>;
export type ModuleConfig = z.infer<typeof ModuleSchema>;
export type CapstoneRubric = z.infer<typeof CapstoneRubricSchema>;
export type StepThroughStep = z.infer<typeof StepThroughStepSchema>;
export type StepThroughBlock = z.infer<typeof StepThroughBlockSchema>;
