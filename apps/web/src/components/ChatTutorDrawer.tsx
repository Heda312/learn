import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  BookMarked,
  Bot,
  CheckCircle2,
  Code2,
  GitCommitHorizontal,
  Info,
  Loader2,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from "lucide-react";
import type {
  ChatMode,
  HintLevel,
  SnapshotPayload,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";
import { InlineMarkdown, LessonMarkdown } from "./LessonMarkdown";

interface DrawerChatEntry {
  id: string;
  role: "user" | "assistant";
  mode: ChatMode;
  hintLevel: HintLevel;
  content: string;
  snapshot?: SnapshotPayload | null;
  source?: "web" | "editor";
  toolCallsUsed?: string[];
  mistakeLogged?: boolean;
  passedGate?: boolean;
  diffUsed?: boolean;
  isError?: boolean;
  timestamp: number;
}

const MODE_ORDER: readonly ChatMode[] = ["tutor", "feynman", "grill_me"];
const HINT_LEVEL_ORDER: readonly HintLevel[] = [1, 2, 3, 4];

function SnapshotSummaryCard({ snapshot }: { snapshot: SnapshotPayload }) {
  const { t } = useI18n();
  const errorCount = snapshot.diagnostics.filter(
    (d) => d.severity === "error",
  ).length;
  const warningCount = snapshot.diagnostics.filter(
    (d) => d.severity === "warning",
  ).length;

  return (
    <div className="mt-2 voxel-console p-2.5 text-[11px] space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-voxel-green-mint">
        <span className="inline-flex items-center gap-1.5 truncate">
          <Code2 className="h-3 w-3 shrink-0" />
          {snapshot.file ?? t.tutor.snapshotNoFile}
          {snapshot.cursorLine !== null ? `:${snapshot.cursorLine}` : ""}
        </span>
        <span className="text-[10px] text-console-muted shrink-0">
          {snapshot.codeSlice
            ? `L${snapshot.codeSlice.startLine}–L${snapshot.codeSlice.endLine}`
            : t.tutor.snapshotNoSlice}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <span className={errorCount > 0 ? "text-[#FF957D]" : "text-console-muted"}>
          {t.tutor.snapshotErrors(errorCount)}
        </span>
        <span className="text-console-muted/60">&bull;</span>
        <span
          className={warningCount > 0 ? "text-[#FFD17A]" : "text-console-muted"}
        >
          {t.tutor.snapshotWarnings(warningCount)}
        </span>
        {snapshot.lastTerminalLog.trim().length > 0 && (
          <>
            <span className="text-console-muted/60">&bull;</span>
            <span className="text-voxel-green-mint">
              {t.tutor.snapshotTerminalAttached}
            </span>
          </>
        )}
      </div>

      {snapshot.diagnostics.slice(0, 3).map((diag, idx) => (
        <div
          key={`${diag.line}-${idx}`}
          className={`text-[10px] truncate ${
            diag.severity === "error" ? "text-[#FF957D]" : "text-[#FFD17A]"
          }`}
        >
          [{diag.severity} L{diag.line} {diag.source}] {diag.message}
        </div>
      ))}
    </div>
  );
}

export function ChatTutorDrawer() {
  const { locale, t } = useI18n();
  const {
    drawerOpen,
    drawerMode,
    drawerContext,
    vsCodeConnected,
    workspacePath,
    activeModule,
    lastAskFromEditor,
    closeTutorDrawer,
    setDrawerMode,
    notifyProgressUpdated,
  } = useWorkspaceStatus();

  const [hintLevel, setHintLevel] = useState<HintLevel>(1);
  const [confirmFullSolution, setConfirmFullSolution] = useState(false);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [messages, setMessages] = useState<DrawerChatEntry[]>([]);
  const seenEditorAskIds = useRef<Set<string>>(new Set());
  const sessionIdsByKey = useRef<Map<string, string>>(new Map());

  const resolvedModuleId =
    drawerContext.moduleId ?? activeModule ?? "web-http-rest-internals";
  const resolvedUnitId = drawerContext.unitId ?? "workspace";
  const sessionKey = `${drawerMode}:${resolvedModuleId}:${resolvedUnitId}`;

  // Dispatch live Alt+A (ASK_FROM_EDITOR) prompts delivered over /ws/ui directly to /api/chat
  useEffect(() => {
    if (!lastAskFromEditor) return;
    if (seenEditorAskIds.current.has(lastAskFromEditor.id)) return;
    seenEditorAskIds.current.add(lastAskFromEditor.id);

    const ask = lastAskFromEditor;
    const targetModuleId =
      drawerContext.moduleId ?? activeModule ?? "web-http-rest-internals";
    const targetUnitId = drawerContext.unitId ?? "workspace";
    const editorSessionKey = `tutor:${targetModuleId}:${targetUnitId}`;

    const userEntry: DrawerChatEntry = {
      id: `editor-u-${ask.id}`,
      role: "user",
      mode: "tutor",
      hintLevel: 1,
      content: ask.prompt,
      snapshot: ask.snapshot,
      source: "editor",
      timestamp: ask.receivedAt,
    };

    setMessages((prev) => [...prev, userEntry]);
    setSubmitting(true);

    void (async () => {
      try {
        const existingSessionId = sessionIdsByKey.current.get(editorSessionKey);
        const res = await apiClient.sendChatMessage({
          ...(existingSessionId ? { sessionId: existingSessionId } : {}),
          moduleId: targetModuleId,
          unitId: targetUnitId,
          mode: "tutor",
          message: ask.prompt,
          requestedHintLevel: 1,
          snapshot: ask.snapshot,
          locale,
        });
        sessionIdsByKey.current.set(editorSessionKey, res.sessionId);

        const assistantEntry: DrawerChatEntry = {
          id: `editor-a-${ask.id}`,
          role: "assistant",
          mode: res.mode,
          hintLevel: res.hintLevel,
          content: res.reply,
          toolCallsUsed: res.toolCallsUsed,
          mistakeLogged: res.mistakeLogged,
          passedGate: res.passedGate,
          diffUsed: res.diffUsed,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, assistantEntry]);
      } catch (err) {
        const errEntry: DrawerChatEntry = {
          id: `editor-err-${ask.id}`,
          role: "assistant",
          mode: "tutor",
          hintLevel: 1,
          content:
            err instanceof Error ? err.message : t.tutor.requestFailed,
          isError: true,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, errEntry]);
      } finally {
        setSubmitting(false);
      }
    })();
  }, [
    lastAskFromEditor,
    drawerContext.moduleId,
    drawerContext.unitId,
    activeModule,
    locale,
    t.tutor.requestFailed,
  ]);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeTutorDrawer();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [drawerOpen, closeTutorDrawer]);

  if (!drawerOpen) {
    return null;
  }

  const handleResetSession = () => {
    sessionIdsByKey.current.delete(sessionKey);
    setMessages([]);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || submitting) return;

    const now = Date.now();
    const userEntryId = `u-${now}`;
    const userEntry: DrawerChatEntry = {
      id: userEntryId,
      role: "user",
      mode: drawerMode,
      hintLevel,
      content: trimmed,
      source: "web",
      timestamp: now,
    };

    setMessages((prev) => [...prev, userEntry]);
    setInput("");
    setSubmitting(true);

    try {
      const existingSessionId = sessionIdsByKey.current.get(sessionKey);
      const res = await apiClient.sendChatMessage({
        ...(existingSessionId ? { sessionId: existingSessionId } : {}),
        moduleId: resolvedModuleId,
        unitId: resolvedUnitId,
        mode: drawerMode,
        message: trimmed,
        requestedHintLevel: hintLevel,
        locale,
        ...(drawerMode === "tutor" && hintLevel === 4
          ? { confirmFullSolution }
          : {}),
      });

      sessionIdsByKey.current.set(sessionKey, res.sessionId);

      if (res.snapshot) {
        setMessages((prev) =>
          prev.map((entry) =>
            entry.id === userEntryId
              ? { ...entry, snapshot: res.snapshot }
              : entry,
          ),
        );
      }

      const assistantEntry: DrawerChatEntry = {
        id: `a-${Date.now()}`,
        role: "assistant",
        mode: res.mode,
        hintLevel: res.hintLevel,
        content: res.reply,
        toolCallsUsed: res.toolCallsUsed,
        mistakeLogged: res.mistakeLogged,
        passedGate: res.passedGate,
        diffUsed: res.diffUsed,
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, assistantEntry]);

      if (res.passedGate) {
        notifyProgressUpdated();
      }
    } catch (err) {
      const errorEntry: DrawerChatEntry = {
        id: `err-${Date.now()}`,
        role: "assistant",
        mode: drawerMode,
        hintLevel,
        content: err instanceof Error ? err.message : t.tutor.requestFailed,
        isError: true,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, errorEntry]);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end backdrop-blur-sm"
      style={{ backgroundColor: "var(--scrim)" }}
      role="dialog"
      aria-modal="true"
      aria-label={t.tutor.drawerAria}
    >
      <div className="flex-1" onClick={closeTutorDrawer} aria-hidden="true" />
      <aside className="w-full max-w-md bg-surface border-l-[1.5px] border-border-voxel flex flex-col h-full shadow-voxel-lg">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b-[1.5px] border-border-voxel bg-surface-subtle">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-control bg-voxel-green border-[1.5px] border-voxel-green-deep shadow-[0_2px_0_var(--green-deep)] flex items-center justify-center text-[#FFFDF9] shrink-0">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-heading text-base font-extrabold text-ink-primary leading-tight">
                {t.tutor.title}
              </h2>
              <p className="text-[11px] text-ink-secondary font-metric truncate">
                {drawerContext.moduleId
                  ? `${drawerContext.moduleId}${drawerContext.unitId ? ` / ${drawerContext.unitId}` : ""}`
                  : t.tutor.generalContext}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetSession}
                title={t.tutor.newSession}
                className="voxel-btn-secondary p-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={closeTutorDrawer}
              aria-label={t.tutor.closeAria}
              className="voxel-btn-secondary p-1.5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live VS Code Pull-on-Ask Status Strip */}
        <div
          className={`px-5 py-2.5 text-xs flex items-center justify-between gap-2 border-b-[1.5px] border-border-voxel ${
            vsCodeConnected
              ? "bg-voxel-green-tint text-voxel-green-text"
              : "bg-surface-muted/60 text-ink-secondary"
          }`}
        >
          <span
            className="inline-flex items-center gap-2 font-semibold truncate"
            title={workspacePath ?? undefined}
          >
            {vsCodeConnected ? (
              <Wifi className="h-3.5 w-3.5 text-voxel-green shrink-0" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-sunny-amber shrink-0" />
            )}
            <span className="truncate">
              {vsCodeConnected
                ? t.tutor.statusConnected
                : t.tutor.statusOffline}
            </span>
          </span>
          <span className="font-metric text-[10px] font-bold uppercase tracking-wider shrink-0">
            {t.tutor.shortcutReady}
          </span>
        </div>

        {/* Mode Selector & Hint Ladder */}
        <div className="px-5 py-3.5 border-b-[1.5px] border-border-voxel space-y-3 bg-surface">
          <div className="grid grid-cols-3 gap-1.5">
            {MODE_ORDER.map((modeId) => {
              const opt = t.tutor.modes[modeId];
              const active = drawerMode === modeId;
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setDrawerMode(modeId)}
                  className={`rounded-control px-2.5 py-2 text-left border-[1.5px] transition-all ${
                    active
                      ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                      : "border-border-voxel bg-surface-subtle text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
                  }`}
                >
                  <div className="font-heading text-xs font-extrabold">
                    {opt.label}
                  </div>
                  <div className="text-[10px] text-ink-muted truncate mt-0.5">
                    {opt.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {drawerMode === "tutor" && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-ink-secondary">
                  {t.tutor.hintLadder}
                </span>
                <span className="text-[11px] text-ink-secondary">
                  {t.tutor.hintLevels[hintLevel].desc}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {HINT_LEVEL_ORDER.map((level) => {
                  const item = t.tutor.hintLevels[level];
                  const active = hintLevel === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setHintLevel(level)}
                      className={`rounded-control py-1 text-xs font-metric font-bold border-[1.5px] transition-all ${
                        active
                          ? "border-sunny-amber-deep bg-sunny-amber text-[#2C2119] shadow-[0_2px_0_var(--sunny-amber-deep)]"
                          : "border-border-voxel bg-surface-subtle text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {hintLevel === 4 && (
                <label className="mt-2.5 flex items-center gap-2 text-xs font-medium text-sunny-amber-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmFullSolution}
                    onChange={(e) => setConfirmFullSolution(e.target.checked)}
                    className="rounded border-border-voxel accent-[var(--sunny-amber)]"
                  />
                  {t.tutor.confirmL4}
                </label>
              )}
            </div>
          )}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 voxel-canvas-bg">
          <div className="rounded-control border-[1.5px] border-cube-blue-border bg-cube-blue-tint p-3.5 text-xs text-ink-primary space-y-1.5 shadow-[0_2px_0_var(--cube-blue-border)]">
            <div className="flex items-center gap-2 text-cube-blue-text font-heading font-extrabold">
              <Info className="h-3.5 w-3.5" />
              {t.tutor.bridgeBannerTitle}
            </div>
            <p className="text-ink-secondary leading-relaxed">
              {t.tutor.bridgeBannerBeforeShortcut}{" "}
              <code className="rounded-badge border border-border-voxel bg-surface px-1 py-0.5 font-mono text-[11px] font-bold text-ink-primary">
                Alt+A
              </code>{" "}
              {t.tutor.bridgeBannerBetween}{" "}
              <strong className="text-ink-primary font-bold">
                {t.tutor.bridgeBannerHighlight}
              </strong>
              {t.tutor.bridgeBannerAfter}
            </p>
          </div>

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-control p-3 text-xs leading-relaxed border-[1.5px] ${
                msg.role === "user"
                  ? "bg-voxel-green-tint border-voxel-green-border text-ink-primary shadow-[0_2px_0_var(--green-border)] ml-6"
                  : msg.isError
                    ? "bg-lava-coral-tint border-lava-coral-border text-lava-coral-text shadow-[0_2px_0_var(--shadow-voxel)] mr-4"
                    : "bg-surface border-border-voxel text-ink-primary shadow-[0_2px_0_var(--shadow-voxel)] mr-4"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-heading font-extrabold uppercase tracking-wider text-ink-secondary mb-1">
                <span className="inline-flex items-center gap-1">
                  {msg.role === "assistant" && (
                    <Sparkles className="h-3 w-3 text-voxel-green" />
                  )}
                  {msg.role === "user"
                    ? msg.source === "editor"
                      ? t.tutor.senderYouEditor
                      : t.tutor.senderYou
                    : t.tutor.senderTutor(msg.mode)}
                </span>
                <span className="font-metric">L{msg.hintLevel}</span>
              </div>
              {msg.isError ? (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              ) : msg.role === "assistant" ? (
                <LessonMarkdown markdown={msg.content} variant="compact" />
              ) : (
                <p className="whitespace-pre-wrap">
                  <InlineMarkdown text={msg.content} />
                </p>
              )}
              {msg.snapshot && <SnapshotSummaryCard snapshot={msg.snapshot} />}

              {msg.role === "assistant" &&
                ((msg.toolCallsUsed && msg.toolCallsUsed.length > 0) ||
                  msg.mistakeLogged ||
                  msg.diffUsed ||
                  msg.passedGate) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.toolCallsUsed && msg.toolCallsUsed.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 text-[10px] font-metric font-bold text-cube-blue-text">
                        <Wrench className="h-3 w-3" />
                        {t.tutor.toolCallsBadge(
                          Array.from(new Set(msg.toolCallsUsed)).join(", "),
                        )}
                      </span>
                    )}
                    {msg.mistakeLogged && (
                      <span className="inline-flex items-center gap-1 rounded-badge border border-sunny-amber-border bg-sunny-amber-tint px-2 py-0.5 text-[10px] font-metric font-bold text-sunny-amber-text">
                        <BookMarked className="h-3 w-3" />
                        {t.tutor.mistakeLoggedBadge}
                      </span>
                    )}
                    {msg.diffUsed && (
                      <span className="inline-flex items-center gap-1 rounded-badge border border-voxel-violet-border bg-voxel-violet-tint px-2 py-0.5 text-[10px] font-metric font-bold text-voxel-violet-text">
                        <GitCommitHorizontal className="h-3 w-3" />
                        {t.tutor.diffUsedBadge}
                      </span>
                    )}
                    {msg.passedGate && (
                      <span className="inline-flex items-center gap-1 rounded-badge border border-voxel-green-border bg-voxel-green-tint px-2 py-0.5 text-[10px] font-metric font-bold text-voxel-green-text">
                        <CheckCircle2 className="h-3 w-3" />
                        {msg.mode === "grill_me"
                          ? t.tutor.capstoneMasteredBadge
                          : t.tutor.feynmanPassedBadge}
                      </span>
                    )}
                  </div>
                )}
            </div>
          ))}

          {submitting && (
            <div className="rounded-control p-3 text-xs border-[1.5px] border-border-voxel bg-surface text-ink-secondary inline-flex items-center gap-2 mr-4">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-voxel-green" />
              {t.tutor.thinking}
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 border-t-[1.5px] border-border-voxel bg-surface space-y-2"
        >
          {hintLevel === 4 &&
            !confirmFullSolution &&
            drawerMode === "tutor" && (
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sunny-amber-text">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                {t.tutor.l4Warning}
              </div>
            )}
          <div className="flex gap-2">
            <input
              id="tutor-chat-input"
              name="message"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                drawerMode === "grill_me"
                  ? t.tutor.inputPlaceholderGrill
                  : drawerMode === "feynman"
                    ? t.tutor.inputPlaceholderFeynman
                    : t.tutor.inputPlaceholderDefault
              }
              className="voxel-input flex-1 text-xs"
            />
            <button
              type="submit"
              disabled={
                submitting ||
                input.trim().length === 0 ||
                (drawerMode === "tutor" &&
                  hintLevel === 4 &&
                  !confirmFullSolution)
              }
              className="voxel-btn-primary px-3.5 py-2 text-xs shrink-0"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {t.tutor.send}
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
