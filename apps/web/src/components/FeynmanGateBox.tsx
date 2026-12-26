import { useEffect, useState, type FormEvent } from "react";
import { Bot, CheckCircle2, MessageSquareText, Sparkles } from "lucide-react";
import type { ChatMessageRequest, UnitStatus } from "@learnforge/shared";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

interface FeynmanGateBoxProps {
  moduleId: string;
  unitId: string;
  prompt: string;
  status?: UnitStatus;
}

export function FeynmanGateBox({
  moduleId,
  unitId,
  prompt,
  status,
}: FeynmanGateBoxProps) {
  const { openTutorDrawer } = useWorkspaceStatus();
  const storageKey = `learnforge:feynman:${moduleId}:${unitId}`;

  const [explanation, setExplanation] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        setExplanation(saved);
      } else {
        setExplanation("");
      }
    } catch {
      setExplanation("");
    }
    setFeedback(null);
  }, [storageKey]);

  const handleChange = (nextValue: string) => {
    setExplanation(nextValue);
    try {
      window.localStorage.setItem(storageKey, nextValue);
    } catch {
      // Ignore storage quota errors.
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = explanation.trim();
    if (trimmed.length < 25) {
      setFeedback(
        "Write at least 2–3 clear sentences explaining the underlying causal mechanism before submitting.",
      );
      return;
    }

    const requestPreview: ChatMessageRequest = {
      moduleId,
      unitId,
      mode: "feynman",
      message: trimmed,
    };

    setFeedback(
      `Draft saved locally (${requestPreview.message.length} chars). Live AI Feynman evaluation connects via /api/chat (mode: "${requestPreview.mode}") in Phase 4. Scoring ≥80% on the Pre-test also marks basic Feynman gates as skipped right now.`,
    );
  };

  const isUnlocked =
    status === "passed" || status === "skipped" || status === "mastered";

  return (
    <div className="mt-6 rounded-xl border border-amber-500/35 bg-amber-950/15 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-amber-100">
            Feynman Conceptual Gate
          </h3>
        </div>

        {isUnlocked ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-mono text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            {status === "skipped" ? "Skipped via Pre-test" : "Gate Passed"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-mono text-amber-200">
            Awaiting Explanation (10% weight)
          </span>
        )}
      </div>

      <p className="text-sm text-slate-200 leading-relaxed bg-slate-950/70 rounded-lg border border-slate-800 p-3.5">
        {prompt}
      </p>

      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          rows={4}
          value={explanation}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Explain the causal mechanism in 2–3 sentences in your own words..."
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            {explanation.trim().length} characters &bull; draft auto-saved
            locally
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openTutorDrawer({
                  mode: "feynman",
                  moduleId,
                  unitId,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Bot className="h-3.5 w-3.5 text-sky-400" />
              Open in Tutor Drawer
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Check Explanation
            </button>
          </div>
        </div>
      </form>

      {feedback && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-950/25 px-3.5 py-2.5 text-xs text-sky-200 leading-relaxed">
          {feedback}
        </div>
      )}
    </div>
  );
}
