import {
  StepThroughBlockSchema,
  type StepThroughBlock,
} from "@learnforge/shared";

export type StepThroughParseResult =
  | { ok: true; block: StepThroughBlock }
  | { ok: false; error: string };

export function parseStepThroughBlock(rawJson: string): StepThroughParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(rawJson) as unknown;
  } catch (err) {
    return {
      ok: false,
      error: `Invalid step-through JSON: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }

  const parsed = StepThroughBlockSchema.safeParse(raw);
  if (!parsed.success) {
    const summary = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    return {
      ok: false,
      error: `Step-through schema validation failed: ${summary}`,
    };
  }

  return { ok: true, block: parsed.data };
}
