import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  Bot,
  CheckCircle2,
  Code2,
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
  ChatMessageRequest,
  ChatMode,
  HintLevel,
  Layer2ToolName,
  MistakeLogItem,
  SnapshotPayload,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

interface DrawerChatEntry {
  id: string;
  role: "user" | "assistant";
  mode: ChatMode;
  hintLevel: HintLevel;
  content: string;
  snapshot?: SnapshotPayload | null;
  toolCallsUsed?: Layer2ToolName[];
  mistakeLogged?: MistakeLogItem;
  passedGate?: boolean;
  isError?: boolean;
  source?: "web" | "editor";
  timestamp: number;
}

const MODE_OPTIONS: Array<{ id: ChatMode; label: string; subtitle: string }> = [
  {
    id: "tutor",
    label: "AI Tutor",
    subtitle: "Pull-on-Ask + Hint Ladder (L1–L4)",
  },
  {
    id: "feynman",
    label: "Feynman",
    subtitle: "Conceptual check before labs",
  },
  {
    id: "grill_me",
    label: "Grill Me",
    subtitle: "Capstone diff architecture review",
  },
];

const HINT_LEVELS: Array<{ level: HintLevel; label: string; desc: string }> = [
  { level: 1, label: "L1", desc: "Concept direction" },
  { level: 2, label: "L2", desc: "Line / logic conflict" },
  { level: 3, label: "L3", desc: "Similar pattern / pseudocode" },
  { level: 4, label: "L4", desc: "Full solution (confirm)" },
];

function SnapshotSummaryCard({ snapshot }: { snapshot: SnapshotPayload }) {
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
          {snapshot.file ?? "(no active file)"}
          {snapshot.cursorLine !== null ? `:${snapshot.cursorLine}` : ""}
        </span>
        <span className="text-[10px] text-slate-400 shrink-0">
          {snapshot.codeSlice
            ? `L${snapshot.codeSlice.startLine}–L${snapshot.codeSlice.endLine}`
            : "no slice"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <span className={errorCount > 0 ? "text-rose-300" : "text-slate-400"}>
          {errorCount} error{errorCount === 1 ? "" : "s"}
        </span>
        <span className="text-slate-600">&bull;</span>
        <span
          className={warningCount > 0 ? "text-amber-300" : "text-slate-400"}
        >
          {warningCount} warning{warningCount === 1 ? "" : "s"}
        </span>
        {snapshot.lastTerminalLog.trim().length > 0 && (
          <>
            <span className="text-slate-600">&bull;</span>
            <span className="text-emerald-300">terminal log attached</span>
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
    notifyGatePassed,
  } = useWorkspaceStatus();

  const [hintLevel, setHintLevel] = useState<HintLevel>(1);
  const [confirmFullSolution, setConfirmFullSolution] = useState(false);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [messages, setMessages] = useState<DrawerChatEntry[]>([]);

  const seenEditorAskIds = useRef<Set<string>>(new Set());
  const sessionIdsByKey = useRef<Map<string, string>>(new Map());
  const hintLevelRef = useRef<HintLevel>(hintLevel);
  const confirmRef = useRef<boolean>(confirmFullSolution);
  const contextRef = useRef(drawerContext);
  const activeModuleRef = useRef(activeModule);

  hintLevelRef.current = hintLevel;
  confirmRef.current = confirmFullSolution;
  contextRef.current = drawerContext;
  activeModuleRef.current = activeModule;

  const resolveContextIds = () => ({
    moduleId: contextRef.current.moduleId ?? activeModuleRef.current ?? "sample-http",
    unitId: contextRef.current.unitId ?? "workspace",
  });

  // Live Alt+A (ASK_FROM_EDITOR) messages delivered over /ws/ui trigger the AI Tutor Orchestrator
  useEffect(() => {
    if (!lastAskFromEditor) return;
    if (seenEditorAskIds.current.has(lastAskFromEditor.id)) return;
    seenEditorAskIds.current.add(lastAskFromEditor.id);

    const { moduleId, unitId } = resolveContextIds();
    const sessionKey = `tutor:${moduleId}:${unitId}`;
    const existingSessionId = sessionIdsByKey.current.get(sessionKey);
    const activeHint = hintLevelRef.current;

    const userEntry: DrawerChatEntry = {
      id: `editor-u-${lastAskFromEditor.id}`,
      role: "user",
      mode: "tutor",
      hintLevel: activeHint,
      content: lastAskFromEditor.prompt,
      snapshot: lastAskFromEditor.snapshot,
      source: "editor",
      timestamp: lastAskFromEditor.receivedAt,
    };

    setMessages((prev) => [...prev, userEntry]);
    setSubmitting(true);

    void (async () => {
      try {
        const payload: ChatMessageRequest = {
          ...(existingSessionId ? { sessionId: existingSessionId } : {}),
          moduleId,
          unitId,
          mode: "tutor",
          message: lastAskFromEditor.prompt,
          requestedHintLevel: activeHint,
          ...(activeHint === 4 ? { confirmFullSolution: confirmRef.current } : {}),
          snapshot: lastAskFromEditor.snapshot,
        };

        const response = await apiClient.sendChatMessage(payload);
        sessionIdsByKey.current.set(sessionKey, response.sessionId);

        const assistantEntry: DrawerChatEntry = {
          id: `editor-a-${lastAskFromEditor.id}`,
          role: "assistant",
          mode: response.mode,
          hintLevel: response.hintLevel,
          content: response.reply,
          ...(response.toolCallsUsed ? { toolCallsUsed: response.toolCallsUsed } : {}),
          ...(response.mistakeLogged ? { mistakeLogged: response.mistakeLogged } : {}),
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, assistantEntry]);
      } catch (err) {
        const errorEntry: DrawerChatEntry = {
          id: `editor-err-${lastAskFromEditor.id}`,
          role: "assistant",
          mode: "tutor",
          hintLevel: activeHint,
          content:
            err instanceof Error
              ? err.message
              : "AI Tutor request failed for Alt+A prompt.",
          isError: true,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, errorEntry]);
      } finally {
        setSubmitting(false);
      }
    })();
  }, [lastAskFromEditor]);

  if (!drawerOpen) {
    return null;
  }

  const handleResetSession = () => {
    const { moduleId, unitId } = resolveContextIds();
    sessionIdsByKey.current.delete(`${drawerMode}:${moduleId}:${unitId}`);
    setMessages([]);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || submitting) return;

    const { moduleId, unitId } = resolveContextIds();
    const sessionKey = `${drawerMode}:${moduleId}:${unitId}`;
    const existingSessionId = sessionIdsByKey.current.get(sessionKey);
    const now = Date.now();

    const userEntryId = `u-${now}`;
    const userEntry: DrawerChatEntry = {
      id: userEntryId,
      role: "user",
      mode: drawerMode,
      hintLevel: drawerMode === "tutor" ? hintLevel : 1,
      content: trimmed,
      source: "web",
      timestamp: now,
    };

    setMessages((prev) => [...prev, userEntry]);
    setInput("");
    setSubmitting(true);

    try {
      const payload: ChatMessageRequest = {
        ...(existingSessionId ? { sessionId: existingSessionId } : {}),
        moduleId,
        unitId,
        mode: drawerMode,
        message: trimmed,
        ...(drawerMode === "tutor" ? { requestedHintLevel: hintLevel } : {}),
        ...(drawerMode === "tutor" && hintLevel === 4
          ? { confirmFullSolution }
          : {}),
      };

      const response = await apiClient.sendChatMessage(payload);
      sessionIdsByKey.current.set(sessionKey, response.sessionId);

      if (response.passedGate) {
        notifyGatePassed();
      }

      const assistantEntry: DrawerChatEntry = {
        id: `a-${Date.now()}`,
        role: "assistant",
        mode: response.mode,
        hintLevel: response.hintLevel,
        content: response.reply,
        ...(response.snapshot !== undefined ? { snapshot: response.snapshot } : {}),
        ...(response.toolCallsUsed ? { toolCallsUsed: response.toolCallsUsed } : {}),
        ...(response.mistakeLogged ? { mistakeLogged: response.mistakeLogged } : {}),
        ...(response.passedGate !== undefined
          ? { passedGate: response.passedGate }
          : {}),
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, assistantEntry]);
    } catch (err) {
      const errorEntry: DrawerChatEntry = {
        id: `err-${Date.now()}`,
        role: "assistant",
        mode: drawerMode,
        hintLevel: drawerMode === "tutor" ? hintLevel : 1,
        content:
          err instanceof Error ? err.message : "AI Tutor request failed.",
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
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="AI Tutor Drawer"
    >
      <div
        className="flex-1"
        onClick={closeTutorDrawer}
        aria-hidden="true"
      />
      <aside className="w-full max-w-md bg-slate-900 border-l border-slate-800 flex flex-col h-full shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                LearnForge AI Tutor
              </h2>
              <p className="text-[11px] text-slate-400 font-mono">
                {drawerContext.moduleId ?? activeModule
                  ? `${drawerContext.moduleId ?? activeModule}${drawerContext.unitId ? ` / ${drawerContext.unitId}` : ""}`
                  : "General Workbench Context"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleResetSession}
              title="Start a fresh chat session"
              aria-label="Reset chat session"
              className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={closeTutorDrawer}
              aria-label="Close AI Tutor drawer"
              className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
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
                ? "VS Code Connected — Pull-on-Ask live"
                : "VS Code Offline — Editor snapshot unavailable"}
            </span>
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400 shrink-0">
            Alt+A ready
          </span>
        </div>

        {/* Mode Selector */}
        <div className="px-5 py-3 border-b border-slate-800 space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDrawerMode(opt.id)}
                className={`rounded-lg px-2.5 py-2 text-left border transition-colors ${
                  drawerMode === opt.id
                    ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                    : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200 hover:border-slate-700"
                }`}
              >
                <div className="text-xs font-medium">{opt.label}</div>
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {opt.subtitle}
                </div>
              </button>
            ))}
          </div>

          {drawerMode === "tutor" && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Hint Ladder
                </span>
                <span className="text-[11px] text-slate-400">
                  {HINT_LEVELS.find((h) => h.level === hintLevel)?.desc}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {HINT_LEVELS.map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    onClick={() => setHintLevel(item.level)}
                    className={`rounded-md py-1 text-xs font-mono border transition-colors ${
                      hintLevel === item.level
                        ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              {hintLevel === 4 && (
                <label className="mt-2 flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmFullSolution}
                    onChange={(e) => setConfirmFullSolution(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500"
                  />
                  Confirm full solution disclosure (L4 guardrail)
                </label>
              )}
            </div>
          )}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {messages.length === 0 && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 space-y-2">
              <div className="flex items-center gap-2 text-sky-300 font-medium">
                <Info className="h-3.5 w-3.5" />
                Pull-on-Ask AI Orchestrator Ready
              </div>
              <p className="text-slate-400 leading-relaxed">
                Ask here or press{" "}
                <code className="font-mono text-slate-200">Alt+A</code> in VS
                Code. Tutor mode pulls a Layer 1 surgical snapshot (±25 lines,
                LSP diagnostics, 50-line terminal log), calls sandboxed Layer 2
                tools only if needed, and enforces Hint Ladder L1–L4.
              </p>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg p-3 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "bg-sky-500/15 border border-sky-500/30 text-sky-100 ml-6"
                  : msg.isError
                    ? "bg-rose-950/40 border border-rose-500/40 text-rose-200 mr-4"
                    : "bg-slate-800/70 border border-slate-700/80 text-slate-200 mr-4"
              }`}
            >
              <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                <span className="inline-flex items-center gap-1">
                  {msg.role === "assistant" &&
                    (msg.isError ? (
                      <AlertTriangle className="h-3 w-3 text-rose-400" />
                    ) : (
                      <Sparkles className="h-3 w-3 text-sky-400" />
                    ))}
                  {msg.role === "user"
                    ? msg.source === "editor"
                      ? "You (VS Code Alt+A)"
                      : "You"
                    : `Tutor (${msg.mode})`}
                </span>
                {msg.mode === "tutor" && (
                  <span className="font-mono">L{msg.hintLevel}</span>
                )}
              </div>

              <p className="whitespace-pre-wrap">{msg.content}</p>

              {msg.passedGate && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-mono text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {msg.mode === "grill_me"
                    ? "Capstone Marked Mastered"
                    : "Feynman Gate Passed"}
                </div>
              )}

              {msg.toolCallsUsed && msg.toolCallsUsed.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-sky-300">
                  <Wrench className="h-3 w-3" />
                  <span>Tools: {msg.toolCallsUsed.join(", ")}</span>
                </div>
              )}

              {msg.mistakeLogged && (
                <div className="mt-2 flex items-center gap-1.5 rounded-md border border-amber-500/35 bg-amber-950/25 px-2 py-1 text-[10px] text-amber-200">
                  <BookmarkCheck className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    Logged recurring mistake:{" "}
                    <strong className="font-mono">
                      {msg.mistakeLogged.topicTag}
                    </strong>
                  </span>
                </div>
              )}

              {msg.snapshot && <SnapshotSummaryCard snapshot={msg.snapshot} />}
            </div>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 border-t border-slate-800 bg-slate-950/60 space-y-2"
        >
          {hintLevel === 4 && !confirmFullSolution && drawerMode === "tutor" && (
            <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              Confirm L4 disclosure checkbox above before requesting full code.
            </div>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                drawerMode === "grill_me"
                  ? "Start or answer the 2 architectural Grill Me questions..."
                  : drawerMode === "feynman"
                    ? "Explain the causal mechanism in 2–3 sentences..."
                    : "Ask a focused debugging question..."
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
              Send
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
