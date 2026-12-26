import { z } from "zod";
import { KebabIdSchema } from "./domain.js";

export const SpotTheBugQuestionObjectSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("spot_the_bug"),
  prompt: z.string().min(1),
  prompt_id: z.string().min(1).optional(),
  language: z.string().min(1),
  code: z.string().min(1),
  correct_lines: z.array(z.number().int().positive()).min(1),
  explanation: z.string().min(1),
  explanation_id: z.string().min(1).optional(),
});

export const ParsonsOrderItemSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  text_id: z.string().min(1).optional(),
});

export const ParsonsOrderQuestionObjectSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("parsons_order"),
  prompt: z.string().min(1),
  prompt_id: z.string().min(1).optional(),
  items: z.array(ParsonsOrderItemSchema).min(2),
  correct_order: z.array(z.string().min(1)).min(2),
  explanation: z.string().min(1),
  explanation_id: z.string().min(1).optional(),
});

export const ConfigFixQuestionObjectSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("config_fix"),
  prompt: z.string().min(1),
  prompt_id: z.string().min(1).optional(),
  template_with_blank: z.string().min(1),
  accepted_patterns: z.array(z.string().min(1)).min(1),
  explanation: z.string().min(1),
  explanation_id: z.string().min(1).optional(),
});

export const ScenarioOptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  text_id: z.string().min(1).optional(),
});

export const ScenarioChoiceQuestionObjectSchema = z.object({
  id: z.string().min(1),
  kind: z.literal("scenario_choice"),
  prompt: z.string().min(1),
  prompt_id: z.string().min(1).optional(),
  options: z.array(ScenarioOptionSchema).min(2),
  correct_option_id: z.string().min(1),
  explanation: z.string().min(1),
  explanation_id: z.string().min(1).optional(),
});

export const AssessmentQuestionUnionSchema = z.discriminatedUnion("kind", [
  SpotTheBugQuestionObjectSchema,
  ParsonsOrderQuestionObjectSchema,
  ConfigFixQuestionObjectSchema,
  ScenarioChoiceQuestionObjectSchema,
]);

export const AssessmentQuestionSchema = AssessmentQuestionUnionSchema.superRefine(
  (question, ctx) => {
    switch (question.kind) {
      case "spot_the_bug": {
        const lineCount = question.code.split(/\r?\n/).length;
        const seen = new Set<number>();
        for (let i = 0; i < question.correct_lines.length; i++) {
          const line = question.correct_lines[i];
          if (line === undefined) continue;
          if (line > lineCount) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["correct_lines", i],
              message: `Line ${line} exceeds code line count (${lineCount})`,
            });
          }
          if (seen.has(line)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["correct_lines", i],
              message: `Duplicate line number ${line}`,
            });
          }
          seen.add(line);
        }
        break;
      }

      case "parsons_order": {
        const itemIds = new Set<string>();
        for (let i = 0; i < question.items.length; i++) {
          const item = question.items[i];
          if (!item) continue;
          if (itemIds.has(item.id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["items", i, "id"],
              message: `Duplicate item id "${item.id}"`,
            });
          }
          itemIds.add(item.id);
        }

        const orderIds = new Set<string>();
        for (let i = 0; i < question.correct_order.length; i++) {
          const id = question.correct_order[i];
          if (id === undefined) continue;
          if (!itemIds.has(id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["correct_order", i],
              message: `correct_order references unknown item id "${id}"`,
            });
          }
          if (orderIds.has(id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["correct_order", i],
              message: `Duplicate id "${id}" in correct_order`,
            });
          }
          orderIds.add(id);
        }

        if (orderIds.size !== itemIds.size) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["correct_order"],
            message: "correct_order must include every item id exactly once",
          });
        }
        break;
      }

      case "config_fix": {
        for (let i = 0; i < question.accepted_patterns.length; i++) {
          const pattern = question.accepted_patterns[i];
          if (pattern === undefined) continue;
          try {
            new RegExp(pattern);
          } catch (err) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["accepted_patterns", i],
              message: `Invalid regex pattern "${pattern}": ${
                err instanceof Error ? err.message : String(err)
              }`,
            });
          }
        }
        break;
      }

      case "scenario_choice": {
        const optionIds = new Set<string>();
        for (let i = 0; i < question.options.length; i++) {
          const opt = question.options[i];
          if (!opt) continue;
          if (optionIds.has(opt.id)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["options", i, "id"],
              message: `Duplicate option id "${opt.id}"`,
            });
          }
          optionIds.add(opt.id);
        }
        if (!optionIds.has(question.correct_option_id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["correct_option_id"],
            message: `correct_option_id "${question.correct_option_id}" does not match any option`,
          });
        }
        break;
      }
    }
  },
);

export const AssessmentFileSchema = z
  .object({
    module_id: KebabIdSchema,
    test_type: z.enum(["pretest", "posttest"]),
    questions: z.array(AssessmentQuestionSchema).min(1),
  })
  .superRefine((file, ctx) => {
    const seenIds = new Set<string>();
    for (let i = 0; i < file.questions.length; i++) {
      const q = file.questions[i];
      if (!q) continue;
      if (seenIds.has(q.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["questions", i, "id"],
          message: `Duplicate question id "${q.id}"`,
        });
      }
      seenIds.add(q.id);
    }
  });

export type SpotTheBugQuestion = z.infer<typeof SpotTheBugQuestionObjectSchema>;
export type ParsonsOrderItem = z.infer<typeof ParsonsOrderItemSchema>;
export type ParsonsOrderQuestion = z.infer<typeof ParsonsOrderQuestionObjectSchema>;
export type ConfigFixQuestion = z.infer<typeof ConfigFixQuestionObjectSchema>;
export type ScenarioOption = z.infer<typeof ScenarioOptionSchema>;
export type ScenarioChoiceQuestion = z.infer<typeof ScenarioChoiceQuestionObjectSchema>;
export type AssessmentQuestion = z.infer<typeof AssessmentQuestionSchema>;
export type AssessmentFile = z.infer<typeof AssessmentFileSchema>;
