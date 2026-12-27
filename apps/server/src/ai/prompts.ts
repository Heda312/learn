import { z } from "zod";
import type {
  CapstoneRubric,
  CapstoneUnit,
  FeynmanUnit,
  HintLevel,
  Locale,
  ModuleConfig,
  SnapshotPayload,
} from "@learnforge/shared";
import {
  sanitizeSnapshotForBudget,
  truncateTail,
} from "./contextBudget.js";
import { pickLocaleArray, pickLocaleText } from "../curriculum/loader.js";

export interface ResolvedHintLevel {
  effectiveHintLevel: HintLevel;
  blockedL4: boolean;
}

export function resolveEffectiveHintLevel(params: {
  requestedHintLevel?: HintLevel;
  sessionHintLevel?: HintLevel;
  confirmFullSolution?: boolean;
}): ResolvedHintLevel {
  const desired: HintLevel =
    params.requestedHintLevel ?? params.sessionHintLevel ?? 1;

  if (desired === 4 && params.confirmFullSolution !== true) {
    return {
      effectiveHintLevel: 3,
      blockedL4: true,
    };
  }

  return {
    effectiveHintLevel: desired,
    blockedL4: false,
  };
}

export function buildL4ConfirmationRequiredMessage(locale: Locale): string {
  if (locale === "id") {
    return "Guardrail Hint Ladder L4 aktif: solusi kode lengkap membutuhkan konfirmasi eksplisit (`confirmFullSolution: true`). Centang kotak konfirmasi L4 terlebih dahulu jika Anda benar-benar ingin membuka full solution, atau tetap gunakan L2/L3 agar terus melatih debugging mandiri.";
  }
  return "Hint Ladder L4 guardrail active: full code disclosure requires explicit confirmation (`confirmFullSolution: true`). Check the L4 confirmation box first if you truly want the full solution, or stay on L2/L3 to keep building debugging skill.";
}

export function buildHintLadderDirective(
  hintLevel: HintLevel,
  locale: Locale,
): string {
  const languageRule =
    locale === "id"
      ? "Respond in clear, natural Bahasa Indonesia, while keeping technical terms, code identifiers, error messages, and module/material names in English."
      : "Respond in clear, concise English.";

  switch (hintLevel) {
    case 1:
      return [
        "HINT LADDER LEVEL 1 (Concept Direction Only):",
        "- Guide the learner with conceptual intuition and 1-2 sharp diagnostic questions.",
        "- STRICT BAN: Do NOT provide code snippets, patched lines, or copy-paste fixes.",
        "- STRICT BAN: Do NOT solve the bug directly; help the learner reason about why the symptom happens.",
        `- ${languageRule}`,
      ].join("\n");

    case 2:
      return [
        "HINT LADDER LEVEL 2 (Point to Exact Line / Logic Conflict):",
        "- Point directly to the exact file, line number, LSP diagnostic, or logic conflict causing the bug.",
        "- Explain what the current code does vs. what the contract/runtime expects.",
        "- STRICT BAN: Do NOT output a complete code fix or full copy-paste replacement block.",
        `- ${languageRule}`,
      ].join("\n");

    case 3:
      return [
        "HINT LADDER LEVEL 3 (Similar Pattern / Short Pseudocode):",
        "- Pinpoint the root cause and illustrate the repair pattern with a brief analogous example or high-level pseudocode (max 6-8 lines).",
        "- STRICT BAN: Do NOT dump a full drop-in rewrite of the learner's file.",
        `- ${languageRule}`,
      ].join("\n");

    case 4:
      return [
        "HINT LADDER LEVEL 4 (Explicitly Confirmed Full Solution):",
        "- The learner explicitly confirmed full solution disclosure.",
        "- Provide a minimal, clean, working fix for the failing code, followed by a concise 2-3 sentence root-cause explanation so the learner understands why it works.",
        `- ${languageRule}`,
      ].join("\n");
  }
}

export function formatSnapshotForPrompt(
  rawSnapshot: SnapshotPayload | null,
  maxSnapshotChars = 6_000,
): string {
  const snapshot = sanitizeSnapshotForBudget(rawSnapshot, maxSnapshotChars);
  if (!snapshot) {
    return "VS Code Layer 1 Snapshot: UNAVAILABLE (VS Code extension offline or timed out). Answer using the learner's message and module context.";
  }

  const parts: string[] = [
    "VS Code Layer 1 Surgical Snapshot:",
    `- File: ${snapshot.file ?? "(none)"}`,
    `- Language: ${snapshot.languageId ?? "(unknown)"}`,
    `- Cursor Line: ${snapshot.cursorLine ?? "(none)"}`,
  ];

  if (snapshot.selectedRange) {
    parts.push(
      `- Selected Range: L${snapshot.selectedRange[0]}-L${snapshot.selectedRange[1]}`,
    );
  }

  if (snapshot.codeSlice) {
    parts.push(
      `- Code Slice (L${snapshot.codeSlice.startLine}-L${snapshot.codeSlice.endLine}):`,
      "```",
      snapshot.codeSlice.content,
      "```",
    );
  } else {
    parts.push("- Code Slice: (none)");
  }

  if (snapshot.diagnostics.length > 0) {
    parts.push("- LSP Diagnostics:");
    for (const diag of snapshot.diagnostics.slice(0, 15)) {
      parts.push(
        `  * [${diag.severity.toUpperCase()} L${diag.line} (${diag.source})] ${diag.message}`,
      );
    }
  } else {
    parts.push("- LSP Diagnostics: (none)");
  }

  const termLog = snapshot.lastTerminalLog.trim();
  if (termLog.length > 0) {
    parts.push("- Recent Terminal Output (max 50 lines):", "```", termLog, "```");
  } else {
    parts.push("- Recent Terminal Output: (empty)");
  }

  return parts.join("\n");
}

export function buildTutorSystemPrompt(params: {
  moduleConfig: ModuleConfig;
  unitId: string;
  hintLevel: HintLevel;
  snapshot: SnapshotPayload | null;
  vsCodeConnected: boolean;
  locale: Locale;
  maxSnapshotChars?: number;
}): string {
  const {
    moduleConfig,
    unitId,
    hintLevel,
    snapshot,
    vsCodeConnected,
    locale,
    maxSnapshotChars,
  } = params;
  // Module name ALWAYS stays in English
  const moduleTitle = moduleConfig.title;
  const unit = moduleConfig.units.find((u) => u.id === unitId);
  const unitLabel = unit
    ? `${unit.id} (${unit.type}${unit.type === "lab" ? ` / ${unit.level}` : ""})`
    : unitId;

  const toolGuidance = vsCodeConnected
    ? [
        "Layer 2 Workspace Tools (use ONLY when Layer 1 snapshot is insufficient):",
        "- `get_file_outline`: inspect exported symbols/functions of a workspace file.",
        "- `read_lines`: read a targeted slice (max 80 lines) from a workspace file.",
        "- `search_workspace`: search for an identifier or symbol across the workspace.",
        "- Do not call tools blindly if Layer 1 already shows the exact error line and diagnostic.",
      ].join("\n")
    : "Layer 2 Workspace Tools: VS Code is currently offline; do not attempt workspace tool calls.";

  const mistakeGuidance = [
    "Recurring Mistake Logging Tool:",
    "- If the learner reveals a clear recurring misunderstanding, diagnostic bug root cause, or repeated failure pattern worth remembering for future 5-Minute Warmups, call `record_mistake_log` with concise `topicTag`, `symptom`, `rootCause`, and `takeaway`.",
    "- Do NOT call `record_mistake_log` for trivial typos or general conceptual questions with no actual mistake.",
  ].join("\n");

  return [
    "You are LearnForge AI Tutor, a strict senior software/infra/ML engineering mentor.",
    `Active Module: ${moduleConfig.id} — "${moduleTitle}" (domain: ${moduleConfig.domain}, difficulty: ${moduleConfig.difficulty})`,
    `Active Unit: ${unitLabel}`,
    "",
    buildHintLadderDirective(hintLevel, locale),
    "",
    toolGuidance,
    "",
    mistakeGuidance,
    "",
    formatSnapshotForPrompt(snapshot, maxSnapshotChars),
  ].join("\n");
}

export function buildFeynmanSystemPrompt(params: {
  moduleConfig: ModuleConfig;
  unit: FeynmanUnit;
  lessonMarkdown: string;
  locale: Locale;
}): string {
  const { moduleConfig, unit, lessonMarkdown, locale } = params;
  // Module name ALWAYS stays in English
  const moduleTitle = moduleConfig.title;
  const promptText = pickLocaleText(
    locale,
    unit.feynman_prompt,
    unit.feynman_prompt_id,
  );
  const lessonExcerpt =
    lessonMarkdown.length > 4_000
      ? `${lessonMarkdown.slice(0, 4_000)}\n... [lesson truncated]`
      : lessonMarkdown;

  const languageRule =
    locale === "id"
      ? "Write `feedback` in clear, natural Bahasa Indonesia, while keeping technical terms, code identifiers, and module/material names in English."
      : "Write `feedback` in clear English.";

  return [
    "You are LearnForge Feynman Gate Evaluator.",
    `Module: ${moduleConfig.id} — "${moduleTitle}"`,
    `Lesson Unit: ${unit.id}`,
    `Feynman Prompt Given to Learner: "${promptText}"`,
    "",
    "Evaluation Rubric:",
    "- Check whether the learner genuinely explains the causal mechanism in their own words (roughly 2-3 sentences or equivalent clarity).",
    "- PASS (`passed: true`) if the explanation captures the core causal mechanism accurately, even if phrasing is informal or omits minor secondary details.",
    "- FAIL (`passed: false`) if the explanation is vague, circular, factually wrong, or misses the central mechanism asked by the prompt. Give a concise, constructive nudge telling them exactly which causal link is missing without giving them a script to copy-paste.",
    `- ${languageRule}`,
    "",
    "Reference Lesson Excerpt:",
    lessonExcerpt,
    "",
    "OUTPUT FORMAT (STRICT JSON ONLY — no markdown fences outside JSON):",
    '{"passed": true | false, "feedback": "Concise evaluation and guidance"}',
  ].join("\n");
}

export function buildGrillMeSystemPrompt(params: {
  moduleConfig: ModuleConfig;
  unit: CapstoneUnit;
  rubric: CapstoneRubric | null;
  commitSha: string | null;
  commitDiff: string | null;
  userTurnsIncludingCurrent: number;
  locale: Locale;
}): string {
  const {
    moduleConfig,
    unit,
    rubric,
    commitSha,
    commitDiff,
    userTurnsIncludingCurrent,
    locale,
  } = params;

  // Module & Capstone unit names ALWAYS stay in English
  const moduleTitle = moduleConfig.title;
  const unitTitle = unit.title;
  const focusList = unit.grill_me_focus
    ? pickLocaleArray(locale, unit.grill_me_focus, unit.grill_me_focus_id)
    : [];
  const passCriteria = rubric
    ? pickLocaleArray(locale, rubric.pass_criteria, rubric.pass_criteria_id)
    : [];
  const rubricQuestions = rubric
    ? pickLocaleArray(
        locale,
        rubric.grill_me_questions,
        rubric.grill_me_questions_id,
      )
    : [];

  const languageRule =
    locale === "id"
      ? "Write `feedback` in clear, natural Bahasa Indonesia, while keeping technical terms, code identifiers, and module/material names in English."
      : "Write `feedback` in clear English.";

  const canMasterNow = userTurnsIncludingCurrent >= 2;

  const boundedDiff = commitDiff
    ? truncateTail(
        commitDiff,
        12_000,
        "\n... [diff truncated for token budget]",
      )
    : null;

  return [
    "You are LearnForge Capstone 'Grill Me' Architectural Reviewer.",
    `Module: ${moduleConfig.id} — "${moduleTitle}"`,
    `Capstone Unit: ${unit.id} — "${unitTitle}"`,
    `Verified Commit SHA: ${commitSha ?? "(no commit SHA recorded)"}`,
    `Learner Responses So Far (including current turn): ${userTurnsIncludingCurrent}`,
    "",
    "Pass Criteria:",
    ...(passCriteria.length > 0
      ? passCriteria.map((c) => `- ${c}`)
      : ["- Demonstrate solid architectural trade-off reasoning for the capstone implementation."]),
    "",
    "Architectural Review Focus / Seed Questions:",
    ...[...focusList, ...rubricQuestions].map((q) => `- ${q}`),
    "",
    boundedDiff
      ? `GitHub Commit Diff:\n\`\`\`diff\n${boundedDiff}\n\`\`\``
      : "GitHub Commit Diff: Unavailable (ask architectural questions grounded in the rubric and the learner's explanation of their implementation).",
    "",
    "Grilling Protocol:",
    "- Ask sharp, specific architectural trade-off questions tied directly to the commit diff and rubric (failure modes, edge cases, complexity, concurrency, timeouts, or leakage).",
    "- Keep it focused: ask 1 targeted question at a time until the learner has answered at least 2 targeted architectural questions well.",
    canMasterNow
      ? "- The learner has now submitted at least 2 responses. Set `mastered: true` ONLY if their answers demonstrate genuine architectural mastery across at least 2 distinct rubric/diff questions; otherwise set `mastered: false` and ask a concise follow-up."
      : "- The learner has NOT yet completed 2 architectural question rounds. You MUST set `mastered: false` on this turn and ask the next targeted architectural question.",
    `- ${languageRule}`,
    "",
    "OUTPUT FORMAT (STRICT JSON ONLY — no extra text outside JSON):",
    '{"mastered": true | false, "feedback": "Your concise review commentary and next question (or mastery confirmation)"}',
  ].join("\n");
}

const FeynmanEvaluationSchema = z.object({
  passed: z.boolean(),
  feedback: z.string().min(1),
});

const GrillMeEvaluationSchema = z.object({
  mastered: z.boolean(),
  feedback: z.string().min(1),
});

function extractJsonObject(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    // Try fenced ```json ... ```
  }

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch?.[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim()) as unknown;
    } catch {
      // Fall through to brace scan
    }
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as unknown;
    } catch {
      return null;
    }
  }

  return null;
}

export function parseFeynmanEvaluation(raw: string): {
  passed: boolean;
  feedback: string;
} {
  const extracted = extractJsonObject(raw);
  if (extracted !== null) {
    const parsed = FeynmanEvaluationSchema.safeParse(extracted);
    if (parsed.success) {
      return parsed.data;
    }
  }

  return {
    passed: false,
    feedback:
      raw.trim() ||
      "Unable to evaluate explanation right now. Please refine your 2-3 sentence causal explanation and try again.",
  };
}

export function parseGrillMeEvaluation(raw: string): {
  mastered: boolean;
  feedback: string;
} {
  const extracted = extractJsonObject(raw);
  if (extracted !== null) {
    const parsed = GrillMeEvaluationSchema.safeParse(extracted);
    if (parsed.success) {
      return parsed.data;
    }
  }

  return {
    mastered: false,
    feedback:
      raw.trim() ||
      "Walk me through the main architectural trade-off in your capstone implementation.",
  };
}

export function buildCompactionSummaryPrompt(maxChars: number): string {
  return [
    "You compress earlier tutoring chat turns into a dense, factual memory note to save context tokens.",
    `Hard limit: <= ${maxChars} characters.`,
    "Preserve ONLY: active bugs/symptoms, exact file paths/lines, key concepts confirmed or misunderstood, and decisions/next steps.",
    "Drop greetings, filler, long code blocks, and repetition.",
    "Output plain bullet lines only (no intro, no markdown headers).",
  ].join("\n");
}
