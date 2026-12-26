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
    <div className="mt-2 rounded-md border border-slate-700/80 bg-slate-950/85 p-2.5 text-[11px] font-mono space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-sky-300">
        <span className="inline-flex items-center gap-1.5 truncate">
          <Code2 className="h-3 w-3 shrink-0" />
          {snapshot.file ?? t.tutor.snapshotNoFile}
          {snapshot.cursorLine !== null ? `:${snapshot.cursorLine}` : ""}
        </span>
        <span className="text-[10px] text-slate-400 shrink-0">
          {snapshot.codeSlice
            ? `L${snapshot.codeSlice.startLine}–L${snapshot.codeSlice.endLine}`
            : t.tutor.snapshotNoSlice}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <span className={errorCount > 0 ? "text-rose-300" : "text-slate-400"}>
          {t.tutor.snapshotErrors(errorCount)}
        </span>
        <span className="text-slate-600">&bull;</span>
        <span
          className={warningCount > 0 ? "text-amber-300" : "text-slate-400"}
        >
          {t.tutor.snapshotWarnings(warningCount)}
        </span>
        {snapshot.lastTerminalLog.trim().length > 0 && (
          <>
            <span className="text-slate-600">&bull;</span>
            <span className="text-emerald-300">
              {t.tutor.snapshotTerminalAttached}
            </span>
          </>
        )}
      </div>

      {snapshot.diagnostics.slice(0, 3).map((diag, idx) => (
        <div
          key={`${diag.line}-${idx}`}
          className={`text-[10px] truncate ${
            diag.severity === "error" ? "text-rose-300" : "text-amber-200"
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
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t.tutor.drawerAria}
    >
      <div className="flex-1" onClick={closeTutorDrawer} aria-hidden="true" />
      <aside className="w-full max-w-md bg-slate-900 border-l border-slate-800 flex flex-col h-full shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                {t.tutor.title}
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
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
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live VS Code Pull-on-Ask Status Strip */}
        <div
          className={`px-5 py-2.5 text-xs flex items-center justify-between gap-2 border-b border-slate-800 ${
            vsCodeConnected
              ? "bg-emerald-500/10 text-emerald-300"
              : "bg-slate-950/70 text-slate-400"
          }`}
        >
          <span
            className="inline-flex items-center gap-2 font-medium truncate"
            title={workspacePath ?? undefined}
          >
            {vsCodeConnected ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            )}
            <span className="truncate">
              {vsCodeConnected
                ? t.tutor.statusConnected
                : t.tutor.statusOffline}
            </span>
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 shrink-0">
            {t.tutor.shortcutReady}
          </span>
        </div>

        {/* Mode Selector */}
        <div className="px-5 py-3 border-b border-slate-800 space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {MODE_ORDER.map((modeId) => {
              const opt = t.tutor.modes[modeId];
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setDrawerMode(modeId)}
                  className={`rounded-lg px-2.5 py-2 text-left border transition-colors ${
                    drawerMode === modeId
                      ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                      : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                  }`}
                >
                  <div className="text-xs font-medium">{opt.label}</div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">
                    {opt.subtitle}
                  </div>
                </button>
              );
            })}
          </div>

          {drawerMode === "tutor" && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {t.tutor.hintLadder}
                </span>
                <span className="text-[11px] text-slate-400">
                  {t.tutor.hintLevels[hintLevel].desc}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {HINT_LEVEL_ORDER.map((level) => {
                  const item = t.tutor.hintLevels[level];
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setHintLevel(level)}
                      className={`rounded-md py-1 text-xs font-mono border transition-colors ${
                        hintLevel === level
                          ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                          : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {hintLevel === 4 && (
                <label className="mt-2 flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmFullSolution}
                    onChange={(e) => setConfirmFullSolution(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500"
                  />
                  {t.tutor.confirmL4}
                </label>
              )}
            </div>
          )}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 space-y-2">
            <div className="flex items-center gap-2 text-sky-300 font-medium">
              <Info className="h-3.5 w-3.5" />
              {t.tutor.bridgeBannerTitle}
            </div>
            <p className="text-slate-400 leading-relaxed">
              {t.tutor.bridgeBannerBeforeShortcut}{" "}
              <code className="font-mono text-slate-200">Alt+A</code>{" "}
              {t.tutor.bridgeBannerBetween}{" "}
              <strong className="text-slate-200">
                {t.tutor.bridgeBannerPhase4}
              </strong>
              {t.tutor.bridgeBannerAfter}
            </p>
          </div>

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg p-3 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "bg-sky-500/15 border border-sky-500/30 text-sky-100 ml-6"
                  : "bg-slate-800/70 border border-slate-700/80 text-slate-200 mr-4"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                <span className="inline-flex items-center gap-1">
                  {msg.role === "assistant" && (
                    <Sparkles className="h-3 w-3 text-sky-400" />
                  )}
                  {msg.role === "user"
                    ? msg.source === "editor"
                      ? t.tutor.senderYouEditor
                      : t.tutor.senderYou
                    : t.tutor.senderTutor(msg.mode)}
                </span>
                <span className="font-mono">L{msg.hintLevel}</span>
              </div>
              <p className="whitespace-pre-wrap">{msg.content}</p>
              {msg.snapshot && <SnapshotSummaryCard snapshot={msg.snapshot} />}
            </div>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 border-t border-slate-800 bg-slate-950/60 space-y-2"
        >
          {hintLevel === 4 &&
            !confirmFullSolution &&
            drawerMode === "tutor" && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                {t.tutor.l4Warning}
              </div>
            )}
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                drawerMode === "grill_me"
                  ? t.tutor.inputPlaceholderGrill
                  : t.tutor.inputPlaceholderDefault
              }
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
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
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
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
