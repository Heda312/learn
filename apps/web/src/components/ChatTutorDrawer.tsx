import { useState, type FormEvent } from "react";
import {
  Bot,
  Info,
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
} from "@learnforge/shared";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

interface PlaceholderChatEntry {
  id: string;
  role: "user" | "assistant";
  mode: ChatMode;
  hintLevel: HintLevel;
  content: string;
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

export function ChatTutorDrawer() {
  const {
    drawerOpen,
    drawerMode,
    drawerContext,
    vsCodeConnected,
    closeTutorDrawer,
    setDrawerMode,
  } = useWorkspaceStatus();

  const [hintLevel, setHintLevel] = useState<HintLevel>(1);
  const [confirmFullSolution, setConfirmFullSolution] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<PlaceholderChatEntry[]>([]);

  if (!drawerOpen) {
    return null;
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;

    const previewPayload: ChatMessageRequest = {
      moduleId: drawerContext.moduleId ?? "sample-http",
      unitId: drawerContext.unitId ?? "workspace",
      mode: drawerMode,
      message: trimmed,
      requestedHintLevel: hintLevel,
      ...(hintLevel === 4 ? { confirmFullSolution } : {}),
    };

    const now = Date.now();
    const userEntry: PlaceholderChatEntry = {
      id: `u-${now}`,
      role: "user",
      mode: drawerMode,
      hintLevel,
      content: trimmed,
      timestamp: now,
    };

    const assistantEntry: PlaceholderChatEntry = {
      id: `a-${now + 1}`,
      role: "assistant",
      mode: drawerMode,
      hintLevel,
      content: `[Phase 2B Placeholder] Prepared ${previewPayload.mode} request for ${previewPayload.moduleId}/${previewPayload.unitId} at Hint Level L${previewPayload.requestedHintLevel ?? 1}. VS Code snapshot bridge is ${vsCodeConnected ? "connected" : "offline (Phase 3)"} and the OpenAI-compatible AI Orchestrator connects in Phase 4.`,
      timestamp: now + 1,
    };

    setMessages((prev) => [...prev, userEntry, assistantEntry]);
    setInput("");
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
                {drawerContext.moduleId
                  ? `${drawerContext.moduleId}${drawerContext.unitId ? ` / ${drawerContext.unitId}` : ""}`
                  : "General Workbench Context"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTutorDrawer}
            aria-label="Close AI Tutor drawer"
            className="rounded-md p-1.5 text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* VS Code Pull-on-Ask Status Strip */}
        <div
          className={`px-5 py-2.5 text-xs flex items-center justify-between border-b border-slate-800 ${
            vsCodeConnected
              ? "bg-emerald-500/10 text-emerald-300"
              : "bg-slate-950/70 text-slate-400"
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            {vsCodeConnected ? (
              <Wifi className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-amber-400" />
            )}
            {vsCodeConnected
              ? "VS Code Connected — Pull-on-Ask ready"
              : "VS Code Offline — Editor snapshot unavailable"}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
            Phase 3/4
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
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 text-xs text-slate-300 space-y-2">
            <div className="flex items-center gap-2 text-sky-300 font-medium">
              <Info className="h-3.5 w-3.5" />
              Pull-on-Ask Tutor Placeholder (Phase 2B)
            </div>
            <p className="text-slate-400 leading-relaxed">
              Live WebSocket snapshots (Layer 1 ±25 lines, LSP diagnostics,
              50-line terminal ring buffer) attach in{" "}
              <strong className="text-slate-200">Phase 3</strong>, and
              OpenAI-compatible LLM tutoring + Feynman + Grill Me evaluation
              connect in <strong className="text-slate-200">Phase 4</strong>.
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
                  {msg.role === "user" ? "You" : `Tutor (${msg.mode})`}
                </span>
                <span className="font-mono">L{msg.hintLevel}</span>
              </div>
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
          ))}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSubmit}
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
              placeholder={`Ask ${drawerMode === "grill_me" ? "about your capstone diff" : "a focused debugging question"}...`}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={
                input.trim().length === 0 ||
                (drawerMode === "tutor" &&
                  hintLevel === 4 &&
                  !confirmFullSolution)
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
