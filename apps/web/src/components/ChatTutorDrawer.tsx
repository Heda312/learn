import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Bot,
  Code2,
  Info,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type {
  ChatMessageRequest,
  ChatMode,
  HintLevel,
  SnapshotPayload,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

interface DrawerChatEntry {
  id: string;
  role: "user" | "assistant";
  mode: ChatMode;
  hintLevel: HintLevel;
  content: string;
  snapshot?: SnapshotPayload | null;
  source?: "web" | "editor";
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
    lastAskFromEditor,
    closeTutorDrawer,
    setDrawerMode,
  } = useWorkspaceStatus();

  const [hintLevel, setHintLevel] = useState<HintLevel>(1);
  const [confirmFullSolution, setConfirmFullSolution] = useState(false);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [messages, setMessages] = useState<DrawerChatEntry[]>([]);
  const seenEditorAskIds = useRef<Set<string>>(new Set());

  // Append live Alt+A (ASK_FROM_EDITOR) messages delivered over /ws/ui
  useEffect(() => {
    if (!lastAskFromEditor) return;
    if (seenEditorAskIds.current.has(lastAskFromEditor.id)) return;
    seenEditorAskIds.current.add(lastAskFromEditor.id);

    const userEntry: DrawerChatEntry = {
      id: `editor-u-${lastAskFromEditor.id}`,
      role: "user",
      mode: "tutor",
      hintLevel: 1,
      content: lastAskFromEditor.prompt,
      snapshot: lastAskFromEditor.snapshot,
      source: "editor",
      timestamp: lastAskFromEditor.receivedAt,
    };

    const assistantEntry: DrawerChatEntry = {
      id: `editor-a-${lastAskFromEditor.id}`,
      role: "assistant",
      mode: "tutor",
      hintLevel: 1,
      content: t.tutor.editorBridgeReply(
        lastAskFromEditor.snapshot.file,
        lastAskFromEditor.snapshot.diagnostics.length,
      ),
      timestamp: lastAskFromEditor.receivedAt + 1,
    };

    setMessages((prev) => [...prev, userEntry, assistantEntry]);
  }, [lastAskFromEditor, t.tutor]);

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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    try {
      const previewPayload: ChatMessageRequest = {
        moduleId: drawerContext.moduleId ?? "sample-http",
        unitId: drawerContext.unitId ?? "workspace",
        mode: drawerMode,
        message: trimmed,
        requestedHintLevel: hintLevel,
        locale,
        ...(hintLevel === 4 ? { confirmFullSolution } : {}),
      };

      let capturedSnapshot: SnapshotPayload | null = null;
      let snapshotNote = t.tutor.webOfflineNote;

      if (vsCodeConnected && drawerMode === "tutor") {
        try {
          const snapRes = await apiClient.requestSnapshot();
          if (snapRes.ok && snapRes.snapshot) {
            capturedSnapshot = snapRes.snapshot;
            snapshotNote = t.tutor.webPulledSnapshotNote(
              snapRes.snapshot.file,
              snapRes.snapshot.diagnostics.length,
            );
          } else {
            snapshotNote = snapRes.error ?? t.tutor.webFallbackNote;
          }
        } catch (err) {
          snapshotNote =
            err instanceof Error ? err.message : t.tutor.webFallbackNote;
        }
      }

      const now = Date.now();
      const userEntry: DrawerChatEntry = {
        id: `u-${now}`,
        role: "user",
        mode: drawerMode,
        hintLevel,
        content: trimmed,
        snapshot: capturedSnapshot,
        source: "web",
        timestamp: now,
      };

      const assistantEntry: DrawerChatEntry = {
        id: `a-${now + 1}`,
        role: "assistant",
        mode: drawerMode,
        hintLevel,
        content: t.tutor.webBridgeReply(
          previewPayload.mode,
          previewPayload.moduleId,
          previewPayload.unitId,
          previewPayload.requestedHintLevel ?? 1,
          snapshotNote,
        ),
        timestamp: now + 1,
      };

      setMessages((prev) => [...prev, userEntry, assistantEntry]);
      setInput("");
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
          <button
            type="button"
            onClick={closeTutorDrawer}
            aria-label={t.tutor.closeAria}
            className="voxel-btn-secondary p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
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
                {t.tutor.bridgeBannerPhase4}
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
              <p className="whitespace-pre-wrap">{msg.content}</p>
              {msg.snapshot && <SnapshotSummaryCard snapshot={msg.snapshot} />}
            </div>
          ))}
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
