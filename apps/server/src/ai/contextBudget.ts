import type {
  ChatContextBudgetConfig,
  SnapshotPayload,
} from "@learnforge/shared";
import type { LlmChatMessage } from "./llmClient.js";

export type { ChatContextBudgetConfig };

export interface HistoryCandidateMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  snapshotMeta: Record<string, unknown> | null;
}

export const DEFAULT_CONTEXT_BUDGET: ChatContextBudgetConfig = {
  maxContextTokens: 6_000,
  maxHistoryTokens: 2_200,
  maxHistoryMessages: 12,
  maxOutputTokens: 900,
  maxSnapshotChars: 6_000,
  maxToolOutputChars: 4_000,
  maxUserMessageChars: 8_000,
  compactTriggerTokens: 1_800,
  compactKeepRecent: 4,
  summaryMaxChars: 1_200,
  autoCompact: true,
};

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseNonNegativeIntEnv(
  raw: string | undefined,
  fallback: number,
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

function parseBooleanEnv(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  return fallback;
}

export function resolveContextBudgetConfig(
  overrides?: Partial<ChatContextBudgetConfig>,
  env: Record<string, string | undefined> = process.env,
): ChatContextBudgetConfig {
  const base: ChatContextBudgetConfig = {
    maxContextTokens: parsePositiveIntEnv(
      env.AI_MAX_CONTEXT_TOKENS,
      DEFAULT_CONTEXT_BUDGET.maxContextTokens,
    ),
    maxHistoryTokens: parsePositiveIntEnv(
      env.AI_MAX_HISTORY_TOKENS,
      DEFAULT_CONTEXT_BUDGET.maxHistoryTokens,
    ),
    maxHistoryMessages: parsePositiveIntEnv(
      env.AI_MAX_HISTORY_MESSAGES,
      DEFAULT_CONTEXT_BUDGET.maxHistoryMessages,
    ),
    maxOutputTokens: parsePositiveIntEnv(
      env.AI_MAX_OUTPUT_TOKENS,
      DEFAULT_CONTEXT_BUDGET.maxOutputTokens,
    ),
    maxSnapshotChars: parsePositiveIntEnv(
      env.AI_MAX_SNAPSHOT_CHARS,
      DEFAULT_CONTEXT_BUDGET.maxSnapshotChars,
    ),
    maxToolOutputChars: parsePositiveIntEnv(
      env.AI_MAX_TOOL_OUTPUT_CHARS,
      DEFAULT_CONTEXT_BUDGET.maxToolOutputChars,
    ),
    maxUserMessageChars: parsePositiveIntEnv(
      env.AI_MAX_USER_MESSAGE_CHARS,
      DEFAULT_CONTEXT_BUDGET.maxUserMessageChars,
    ),
    compactTriggerTokens: parsePositiveIntEnv(
      env.AI_COMPACT_TRIGGER_TOKENS,
      DEFAULT_CONTEXT_BUDGET.compactTriggerTokens,
    ),
    compactKeepRecent: parseNonNegativeIntEnv(
      env.AI_COMPACT_KEEP_RECENT,
      DEFAULT_CONTEXT_BUDGET.compactKeepRecent,
    ),
    summaryMaxChars: parsePositiveIntEnv(
      env.AI_SUMMARY_MAX_CHARS,
      DEFAULT_CONTEXT_BUDGET.summaryMaxChars,
    ),
    autoCompact: parseBooleanEnv(
      env.AI_AUTO_COMPACT,
      DEFAULT_CONTEXT_BUDGET.autoCompact,
    ),
  };

  if (!overrides) return base;

  return {
    maxContextTokens:
      overrides.maxContextTokens !== undefined && overrides.maxContextTokens > 0
        ? Math.floor(overrides.maxContextTokens)
        : base.maxContextTokens,
    maxHistoryTokens:
      overrides.maxHistoryTokens !== undefined && overrides.maxHistoryTokens > 0
        ? Math.floor(overrides.maxHistoryTokens)
        : base.maxHistoryTokens,
    maxHistoryMessages:
      overrides.maxHistoryMessages !== undefined &&
      overrides.maxHistoryMessages > 0
        ? Math.floor(overrides.maxHistoryMessages)
        : base.maxHistoryMessages,
    maxOutputTokens:
      overrides.maxOutputTokens !== undefined && overrides.maxOutputTokens > 0
        ? Math.floor(overrides.maxOutputTokens)
        : base.maxOutputTokens,
    maxSnapshotChars:
      overrides.maxSnapshotChars !== undefined && overrides.maxSnapshotChars > 0
        ? Math.floor(overrides.maxSnapshotChars)
        : base.maxSnapshotChars,
    maxToolOutputChars:
      overrides.maxToolOutputChars !== undefined &&
      overrides.maxToolOutputChars > 0
        ? Math.floor(overrides.maxToolOutputChars)
        : base.maxToolOutputChars,
    maxUserMessageChars:
      overrides.maxUserMessageChars !== undefined &&
      overrides.maxUserMessageChars > 0
        ? Math.floor(overrides.maxUserMessageChars)
        : base.maxUserMessageChars,
    compactTriggerTokens:
      overrides.compactTriggerTokens !== undefined &&
      overrides.compactTriggerTokens > 0
        ? Math.floor(overrides.compactTriggerTokens)
        : base.compactTriggerTokens,
    compactKeepRecent:
      overrides.compactKeepRecent !== undefined &&
      overrides.compactKeepRecent >= 0
        ? Math.floor(overrides.compactKeepRecent)
        : base.compactKeepRecent,
    summaryMaxChars:
      overrides.summaryMaxChars !== undefined && overrides.summaryMaxChars > 0
        ? Math.floor(overrides.summaryMaxChars)
        : base.summaryMaxChars,
    autoCompact:
      overrides.autoCompact !== undefined
        ? overrides.autoCompact
        : base.autoCompact,
  };
}

/**
 * Fast, deterministic token estimate (~4 chars/token) used for budget enforcement
 * and fallback accounting when an upstream provider omits `usage`.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function estimateMessageTokens(msg: {
  role: string;
  content: string | null;
  toolCalls?: Array<{ name: string; argumentsJson: string }>;
}): number {
  let total = 4; // per-message framing overhead
  if (msg.content) {
    total += estimateTokens(msg.content);
  }
  if (msg.toolCalls) {
    for (const tc of msg.toolCalls) {
      total += estimateTokens(tc.name) + estimateTokens(tc.argumentsJson) + 4;
    }
  }
  return total;
}

export function estimateMessagesTokens(
  messages: ReadonlyArray<LlmChatMessage>,
): number {
  let total = 2;
  for (const msg of messages) {
    total += estimateMessageTokens({
      role: msg.role,
      content: msg.content,
      ...(msg.role === "assistant" && msg.toolCalls
        ? { toolCalls: msg.toolCalls }
        : {}),
    });
  }
  return total;
}

export function truncateTail(
  text: string,
  maxChars: number,
  marker = "\n... [truncated for token budget]",
): string {
  if (text.length <= maxChars) return text;
  const keep = Math.max(0, maxChars - marker.length);
  return `${text.slice(0, keep)}${marker}`;
}

export function truncateHead(
  text: string,
  maxChars: number,
  marker = "[earlier output truncated for token budget]\n",
): string {
  if (text.length <= maxChars) return text;
  const keep = Math.max(0, maxChars - marker.length);
  return `${marker}${text.slice(text.length - keep)}`;
}

/**
 * Produce a token-bounded copy of a Layer 1 snapshot for LLM prompt injection
 * without mutating the snapshot object returned to the UI.
 */
export function sanitizeSnapshotForBudget(
  snapshot: SnapshotPayload | null,
  maxSnapshotChars: number,
): SnapshotPayload | null {
  if (!snapshot) return null;

  const codeBudget = Math.floor(maxSnapshotChars * 0.65);
  const logBudget = Math.max(400, maxSnapshotChars - codeBudget);

  const codeSlice = snapshot.codeSlice
    ? {
        ...snapshot.codeSlice,
        content: truncateTail(
          snapshot.codeSlice.content,
          codeBudget,
          "\n... [code slice truncated for token budget]",
        ),
      }
    : null;

  const lastTerminalLog = truncateHead(snapshot.lastTerminalLog, logBudget);

  return {
    ...snapshot,
    codeSlice,
    lastTerminalLog,
    diagnostics: snapshot.diagnostics.slice(0, 15).map((diag) => ({
      ...diag,
      message: truncateTail(diag.message, 240, "..."),
    })),
  };
}

function collapseTurnText(content: string, maxChars: number): string {
  const withoutFences = content.replace(
    /```[\s\S]*?```/g,
    " [code omitted] ",
  );
  const normalized = withoutFences.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`;
}

/**
 * Deterministic, zero-LLM-token extractive compaction.
 * Merges an optional existing summary with older turns while keeping the newest
 * summary lines within `maxChars`.
 */
export function buildExtractiveSummary(
  existingSummary: string | null,
  messagesToCompact: ReadonlyArray<HistoryCandidateMessage>,
  maxChars: number,
): string | null {
  const lines: string[] = [];
  if (existingSummary && existingSummary.trim().length > 0) {
    for (const line of existingSummary.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.length > 0) {
        lines.push(trimmed);
      }
    }
  }

  for (const msg of messagesToCompact) {
    const label = msg.role === "user" ? "U" : "A";
    const snippet = collapseTurnText(msg.content, 160);
    if (!snippet) continue;

    let metaTag = "";
    const file = msg.snapshotMeta?.["file"];
    const errLine = msg.snapshotMeta?.["primaryErrorLine"];
    if (typeof file === "string" && file.length > 0) {
      metaTag =
        typeof errLine === "number" ? ` [${file}:L${errLine}]` : ` [${file}]`;
    }

    lines.push(`- ${label}${metaTag}: ${snippet}`);
  }

  if (lines.length === 0) return null;

  // Keep the most recent lines that fit cleanly within maxChars.
  const kept: string[] = [];
  let used = 0;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i]!;
    const cost = line.length + (kept.length > 0 ? 1 : 0);
    if (used + cost > maxChars) {
      if (kept.length === 0) {
        kept.push(truncateTail(line, maxChars, "..."));
      }
      break;
    }
    kept.push(line);
    used += cost;
  }

  kept.reverse();
  return kept.join("\n");
}

export interface HistoryWindowSelection {
  selected: HistoryCandidateMessage[];
  droppedCount: number;
  estimatedHistoryTokens: number;
  effectiveHistoryBudget: number;
}

/**
 * Selects the newest uncompacted messages fitting within both the message count
 * cap and the global token budget (system + summary + current message reserved).
 */
export function selectHistoryWindow(params: {
  messages: ReadonlyArray<HistoryCandidateMessage>;
  systemPromptTokens: number;
  summaryTokens: number;
  currentUserTokens: number;
  budget: ChatContextBudgetConfig;
}): HistoryWindowSelection {
  const {
    messages,
    systemPromptTokens,
    summaryTokens,
    currentUserTokens,
    budget,
  } = params;

  const remainingGlobalBudget = Math.max(
    0,
    budget.maxContextTokens -
      systemPromptTokens -
      summaryTokens -
      currentUserTokens,
  );
  const effectiveHistoryBudget = Math.min(
    budget.maxHistoryTokens,
    remainingGlobalBudget,
  );

  const selectedReversed: HistoryCandidateMessage[] = [];
  let usedTokens = 0;

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (selectedReversed.length >= budget.maxHistoryMessages) {
      break;
    }
    const msg = messages[i]!;
    const cost = estimateMessageTokens({
      role: msg.role,
      content: msg.content,
    });
    if (usedTokens + cost > effectiveHistoryBudget) {
      break;
    }
    selectedReversed.push(msg);
    usedTokens += cost;
  }

  selectedReversed.reverse();
  return {
    selected: selectedReversed,
    droppedCount: messages.length - selectedReversed.length,
    estimatedHistoryTokens: usedTokens,
    effectiveHistoryBudget,
  };
}

export function buildCompactSummaryMessage(summary: string): string {
  return [
    "Prior conversation summary (older turns compacted to save context window):",
    summary,
  ].join("\n");
}
