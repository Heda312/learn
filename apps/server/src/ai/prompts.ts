import { z } from "zod";
import type {
  CapstoneRubric,
  Domain,
  HintLevel,
  SnapshotPayload,
} from "@learnforge/shared";
import type { LlmToolDefinition } from "./llmClient.js";

export const LAYER2_LLM_TOOLS: ReadonlyArray<LlmToolDefinition> = [
  {
    name: "get_file_outline",
    description:
      "Retrieve top-level symbols, functions, classes, or headings in a workspace file (capped at 80 lines). Use only when the Layer 1 snapshot lacks file structure context.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Workspace-relative file path (e.g. modules/sample-http/lab-0/parser.mjs).",
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "read_lines",
    description:
      "Read a specific inclusive 1-based line range from a workspace file (sandboxed, max 80 lines). Use only when lines outside the Layer 1 ±25-line slice are needed.",
    parameters: {
      type: "object",
      properties: {
        path: {
          type: "string",
          description: "Workspace-relative file path.",
        },
        startLine: {
          type: "integer",
          minimum: 1,
          description: "1-based start line number.",
        },
        endLine: {
          type: "integer",
          minimum: 1,
          description: "1-based inclusive end line number (max 80 lines from startLine).",
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
  },
  {
    name: "search_workspace",
    description:
      "Search workspace files for a symbol, function name, or error string (respects .gitignore, max 80 matching lines).",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Non-empty search term.",
        },
        path: {
          type: "string",
          description: "Optional workspace-relative subdirectory or file to scope search.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
];

export interface ResolveHintLevelInput {
  requestedHintLevel?: HintLevel;
  sessionHintLevel?: HintLevel;
  isFollowUpTurn: boolean;
  confirmFullSolution?: boolean;
}

export interface ResolveHintLevelResult {
  hintLevel: HintLevel;
  downgradedFromL4: boolean;
}

export function resolveEffectiveHintLevel(
  params: ResolveHintLevelInput,
): ResolveHintLevelResult {
  if (params.requestedHintLevel !== undefined) {
    if (
      params.requestedHintLevel === 4 &&
      params.confirmFullSolution !== true
    ) {
      return { hintLevel: 3, downgradedFromL4: true };
    }
    return {
      hintLevel: params.requestedHintLevel,
      downgradedFromL4: false,
    };
  }

  if (!params.isFollowUpTurn) {
    return { hintLevel: 1, downgradedFromL4: false };
  }

  const current = params.sessionHintLevel ?? 1;
  const escalated = Math.min(3, current + 1) as HintLevel;
  return { hintLevel: escalated, downgradedFromL4: false };
}

export function formatLayer1SnapshotContext(
  snapshot: SnapshotPayload | null,
): string {
  if (!snapshot) {
    return "VS Code Editor Snapshot: UNAVAILABLE (VS Code extension is offline or timed out). Answer using the learner's question and module context.";
  }

  const lines: string[] = ["VS Code Layer 1 Surgical Snapshot:"];
  lines.push(`- Active File: ${snapshot.file ?? "(none)"}`);
  lines.push(`- Language: ${snapshot.languageId ?? "(unknown)"}`);
  if (snapshot.cursorLine !== null) {
    lines.push(`- Cursor Line: ${snapshot.cursorLine}`);
  }
  if (snapshot.selectedRange) {
    lines.push(
      `- Selected Lines: ${snapshot.selectedRange[0]}..${snapshot.selectedRange[1]}`,
    );
  }

  if (snapshot.diagnostics.length > 0) {
    lines.push("- LSP Diagnostics:");
    for (const diag of snapshot.diagnostics) {
      lines.push(
        `  - [${diag.severity} L${diag.line} ${diag.source}] ${diag.message}`,
      );
    }
  } else {
    lines.push("- LSP Diagnostics: none");
  }

  if (snapshot.codeSlice) {
    lines.push(
      `- Code Slice (L${snapshot.codeSlice.startLine}-L${snapshot.codeSlice.endLine}):`,
    );
    lines.push("```");
    lines.push(snapshot.codeSlice.content);
    lines.push("```");
  } else {
    lines.push("- Code Slice: none");
  }

  const terminal = snapshot.lastTerminalLog.trim();
  if (terminal.length > 0) {
    lines.push("- Recent Terminal Output (max 50 lines):");
    lines.push("```");
    lines.push(terminal);
    lines.push("```");
  } else {
    lines.push("- Recent Terminal Output: empty");
  }

  return lines.join("\n");
}

function getHintLadderDirective(
  hintLevel: HintLevel,
  downgradedFromL4: boolean,
): string {
  switch (hintLevel) {
    case 1:
      return [
        "ACTIVE HINT LEVEL: Level 1 (Concept Direction Only).",
        "- Guide the learner with the underlying engineering concept, invariant, or debugging mental model.",
        "- STRICT FORBIDDEN RULE: Do NOT reveal exact line numbers, do NOT quote broken lines, do NOT provide replacement code patches, and do NOT write pseudocode or full solutions.",
        "- End with one concise diagnostic question that nudges the learner to inspect their own code.",
      ].join("\n");
    case 2:
      return [
        "ACTIVE HINT LEVEL: Level 2 (Point to Exact Line / Logic Conflict).",
        "- Pinpoint the exact line number(s), LSP diagnostic, or runtime/logic conflict in the learner's snapshot and explain WHY it conflicts with expected behavior.",
        "- STRICT FORBIDDEN RULE: Do NOT write replacement code, fixed snippets, or full copy-paste solutions.",
        "- Keep guidance focused so the learner authors the fix themselves.",
      ].join("\n");
    case 3:
      return [
        "ACTIVE HINT LEVEL: Level 3 (Similar Pattern / Pseudocode Skeleton).",
        "- Explain the root cause and show a brief analogous pattern or high-level pseudocode skeleton demonstrating the fix structure.",
        "- STRICT FORBIDDEN RULE: Do NOT provide drop-in copy-paste solution code tailored directly to the learner's file.",
        ...(downgradedFromL4
          ? [
              "- GUARDRAIL NOTICE: The learner requested Level 4 without explicit full-solution confirmation. Cap strictly at Level 3 and briefly remind them to check the Level 4 confirmation box if they still want the full solution.",
            ]
          : []),
      ].join("\n");
    case 4:
      return [
        "ACTIVE HINT LEVEL: Level 4 (Confirmed Full Solution Disclosure).",
        "- The learner explicitly confirmed full solution disclosure.",
        "- Provide the minimal, production-clean code fix along with a brief explanation of the root cause and how to avoid the mistake next time.",
      ].join("\n");
  }
}

export interface TutorPromptInput {
  moduleId: string;
  moduleTitle: string;
  domain: Domain;
  unitId: string;
  unitTitle?: string;
  hintLevel: HintLevel;
  downgradedFromL4: boolean;
  snapshot: SnapshotPayload | null;
  vsCodeConnected: boolean;
  isRecurringErrorSignal: boolean;
  existingMistakeTags: ReadonlyArray<string>;
}

export function buildTutorSystemPrompt(input: TutorPromptInput): string {
  const unitLabel = input.unitTitle
    ? `${input.unitTitle} (${input.unitId})`
    : input.unitId;

  const toolGuidance = input.vsCodeConnected
    ? "Layer 2 Workspace Tools (get_file_outline, read_lines, search_workspace) are available. Call a tool ONLY if the Layer 1 snapshot is missing necessary surrounding code or symbol definitions; do not call tools unnecessarily."
    : "Layer 2 Workspace Tools are unavailable because VS Code is offline. Answer directly without requesting tools.";

  const mistakeInstruction = input.isRecurringErrorSignal
    ? [
        "RECURRING MISTAKE EXTRACTION (ACTIVE):",
        "- A recurring error pattern has been detected across this learner's recent attempts/diagnostics in this module.",
        "- At the VERY END of your response, append a compact JSON summary inside <mistake_log>...</mistake_log> tags with exact keys:",
        '  <mistake_log>{"topicTag":"short-kebab-tag","symptom":"concise observed failure","rootCause":"underlying technical cause","takeaway":"1-sentence actionable rule"}</mistake_log>',
        "- Reuse an existing topicTag if it matches one already logged for this module.",
      ].join("\n")
    : [
        "RECURRING MISTAKE EXTRACTION (OPTIONAL):",
        "- Only if the learner's history or logs clearly show a recurring conceptual or debugging mistake (not a first-time one-off question), append at the VERY END:",
        '  <mistake_log>{"topicTag":"short-kebab-tag","symptom":"concise observed failure","rootCause":"underlying technical cause","takeaway":"1-sentence actionable rule"}</mistake_log>',
        "- Otherwise omit the <mistake_log> block completely.",
      ].join("\n");

  const existingTagsLine =
    input.existingMistakeTags.length > 0
      ? `Existing mistake topic tags for this module: ${input.existingMistakeTags.join(", ")}`
      : "Existing mistake topic tags for this module: none";

  return [
    "You are LearnForge AI Tutor — a rigorous engineering mentor for hands-on Web Development, Networking/Infra, and AI/ML labs.",
    `Context: Module "${input.moduleTitle}" (${input.moduleId}, domain: ${input.domain}) | Unit: ${unitLabel}.`,
    "",
    getHintLadderDirective(input.hintLevel, input.downgradedFromL4),
    "",
    toolGuidance,
    "",
    formatLayer1SnapshotContext(input.snapshot),
    "",
    existingTagsLine,
    mistakeInstruction,
  ].join("\n");
}

export const ExtractedMistakeSchema = z.object({
  topicTag: z.string().trim().min(1).max(80),
  symptom: z.string().trim().min(1).max(400),
  rootCause: z.string().trim().min(1).max(500),
  takeaway: z.string().trim().min(1).max(400),
});

export type ExtractedMistake = z.infer<typeof ExtractedMistakeSchema>;

function unwrapJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch?.[1]?.trim() ?? trimmed;
}

const MISTAKE_LOG_TAG_REGEX = /<mistake_log>([\s\S]*?)<\/mistake_log>/gi;

export function parseTutorReplyAndMistake(rawReply: string): {
  cleanReply: string;
  extractedMistake: ExtractedMistake | null;
} {
  let lastInner: string | null = null;
  let match: RegExpExecArray | null;
  MISTAKE_LOG_TAG_REGEX.lastIndex = 0;

  while ((match = MISTAKE_LOG_TAG_REGEX.exec(rawReply)) !== null) {
    if (match[1] !== undefined) {
      lastInner = match[1];
    }
  }

  const cleanReply = rawReply.replace(MISTAKE_LOG_TAG_REGEX, "").trim();

  if (lastInner === null) {
    return { cleanReply, extractedMistake: null };
  }

  try {
    const parsedJson = JSON.parse(unwrapJsonFence(lastInner)) as unknown;
    const validated = ExtractedMistakeSchema.safeParse(parsedJson);
    if (!validated.success) {
      return { cleanReply, extractedMistake: null };
    }
    return { cleanReply, extractedMistake: validated.data };
  } catch {
    return { cleanReply, extractedMistake: null };
  }
}

export interface FeynmanPromptInput {
  moduleTitle: string;
  unitTitle: string;
  feynmanPrompt: string;
  lessonMarkdown: string;
}

export function buildFeynmanSystemPrompt(input: FeynmanPromptInput): string {
  const excerpt = input.lessonMarkdown.slice(0, 4_000);
  return [
    "You are LearnForge Feynman Gate Evaluator.",
    `Module: "${input.moduleTitle}" | Lesson: "${input.unitTitle}".`,
    "",
    `Feynman Gate Prompt asked to the learner:\n"${input.feynmanPrompt}"`,
    "",
    "Reference Lesson Excerpt:",
    excerpt,
    "",
    "Evaluation Criteria:",
    "- Check whether the learner explains the underlying CAUSAL mechanism in 2-3 clear sentences in their own words.",
    "- Mark passed=true if the core causal chain is technically accurate and specific, even if wording differs from the lesson.",
    "- Mark passed=false if the explanation is vague hand-waving, a one-line definition, misses the central failure/causal mechanism, or states an incorrect technical fact.",
    "- If passed=false, give concise coaching (2-3 sentences) identifying the exact missing causal link so they can retry — do NOT hand them a copy-paste answer.",
    "- If passed=true, give brief affirmation (1-2 sentences) highlighting the key invariant they nailed.",
    '- ALWAYS end your response with exactly one evaluation tag on the final line: <evaluation>{"passed":true}</evaluation> or <evaluation>{"passed":false}</evaluation>.',
  ].join("\n");
}

export interface GrillMePromptInput {
  moduleTitle: string;
  capstoneTitle: string;
  grillMeFocus?: ReadonlyArray<string>;
  rubric: CapstoneRubric | null;
  commitSha: string | null;
  commitDiff: string | null;
  diffNote: string;
  isQuestionPhase: boolean;
}

export function buildGrillMeSystemPrompt(input: GrillMePromptInput): string {
  const focusLines =
    input.grillMeFocus && input.grillMeFocus.length > 0
      ? input.grillMeFocus.map((f) => `- ${f}`).join("\n")
      : "- Probe key engineering trade-offs and edge-case failure modes.";

  const rubricCriteria =
    input.rubric && input.rubric.pass_criteria.length > 0
      ? input.rubric.pass_criteria.map((c) => `- ${c}`).join("\n")
      : "- Verify correctness, edge-case resilience, and production safety.";

  const rubricQuestions =
    input.rubric && input.rubric.grill_me_questions.length > 0
      ? input.rubric.grill_me_questions.map((q) => `- ${q}`).join("\n")
      : "- Ask targeted questions grounded in the submitted commit diff.";

  const diffSection = input.commitDiff
    ? [
        `GitHub Commit Diff (${input.commitSha ?? "unknown"}):`,
        "```diff",
        input.commitDiff,
        "```",
      ].join("\n")
    : `GitHub Commit Diff Status: ${input.diffNote}`;

  const phaseDirective = input.isQuestionPhase
    ? [
        "CURRENT PHASE: PHASE 1 — ARCHITECTURAL INTERROGATION (DO NOT PASS YET).",
        "- Ask EXACTLY 2 numbered, sharp architectural questions (1. ... and 2. ...) grounded directly in the commit diff, trade-offs, and failure modes.",
        "- Do NOT mark the capstone mastered yet — the learner has not answered your 2 questions.",
        '- You MUST end this response with: <evaluation>{"passed":false}</evaluation>.',
      ].join("\n")
    : [
        "CURRENT PHASE: PHASE 2 — ANSWER EVALUATION.",
        "- Evaluate whether the learner satisfactorily answered BOTH architectural questions with concrete engineering trade-offs and failure-mode reasoning tied to their implementation.",
        "- If either question is unanswered, hand-waved, or technically flawed, probe the weak point concisely and end with <evaluation>{\"passed\":false}</evaluation>.",
        "- If BOTH architectural questions are soundly answered, provide brief architectural praise/takeaways and end with <evaluation>{\"passed\":true}</evaluation>.",
      ].join("\n");

  return [
    "You are LearnForge Principal Engineer conducting a Capstone 'Grill Me' Architecture Review.",
    `Module: "${input.moduleTitle}" | Capstone: "${input.capstoneTitle}".`,
    "",
    "Module Grill-Me Focus Areas:",
    focusLines,
    "",
    "Capstone Acceptance Rubric:",
    rubricCriteria,
    "",
    "Reference Rubric Questions:",
    rubricQuestions,
    "",
    diffSection,
    "",
    phaseDirective,
  ].join("\n");
}

const EvaluationPayloadSchema = z.object({
  passed: z.boolean(),
});

const EVALUATION_TAG_REGEX = /<evaluation>([\s\S]*?)<\/evaluation>/gi;

export function parseEvaluationTag(rawReply: string): {
  cleanReply: string;
  passed: boolean;
} {
  let lastInner: string | null = null;
  let match: RegExpExecArray | null;
  EVALUATION_TAG_REGEX.lastIndex = 0;

  while ((match = EVALUATION_TAG_REGEX.exec(rawReply)) !== null) {
    if (match[1] !== undefined) {
      lastInner = match[1];
    }
  }

  const cleanReply = rawReply.replace(EVALUATION_TAG_REGEX, "").trim();

  if (lastInner === null) {
    return { cleanReply, passed: false };
  }

  try {
    const parsedJson = JSON.parse(unwrapJsonFence(lastInner)) as unknown;
    const validated = EvaluationPayloadSchema.safeParse(parsedJson);
    return {
      cleanReply,
      passed: validated.success ? validated.data.passed : false,
    };
  } catch {
    return { cleanReply, passed: false };
  }
}
