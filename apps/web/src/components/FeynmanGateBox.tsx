import { useEffect, useState, type FormEvent } from "react";
import {
  Bot,
  CheckCircle2,
  Loader2,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import type { UnitStatus } from "@learnforge/shared";
import { apiClient } from "../api/client";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";
import { InlineMarkdown, LessonMarkdown } from "./LessonMarkdown";

interface FeynmanGateBoxProps {
  moduleId: string;
  unitId: string;
  prompt: string;
  status?: UnitStatus;
  onPassed?: () => void;
}

interface FeynmanFeedbackState {
  tone: "passed" | "revise" | "error";
  text: string;
}

export function FeynmanGateBox({
  moduleId,
  unitId,
  prompt,
  status,
  onPassed,
}: FeynmanGateBoxProps) {
  const { locale, t } = useI18n();
  const { openTutorDrawer, notifyProgressUpdated } = useWorkspaceStatus();
  const storageKey = `learnforge:feynman:${moduleId}:${unitId}`;

  const [explanation, setExplanation] = useState("");
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [localPassed, setLocalPassed] = useState(false);
  const [feedback, setFeedback] = useState<FeynmanFeedbackState | null>(null);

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
    setSessionId(undefined);
    setLocalPassed(false);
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = explanation.trim();
    if (trimmed.length < 25) {
      setFeedback({ tone: "revise", text: t.feynman.minLengthError });
      return;
    }
    if (submitting) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiClient.sendChatMessage({
        ...(sessionId ? { sessionId } : {}),
        moduleId,
        unitId,
        mode: "feynman",
        message: trimmed,
        locale,
      });

      setSessionId(res.sessionId);
      if (res.passedGate) {
        setLocalPassed(true);
        setFeedback({
          tone: "passed",
          text: `${t.feynman.passedPrefix}${res.reply}`,
        });
        notifyProgressUpdated();
        onPassed?.();
      } else {
        setFeedback({
          tone: "revise",
          text: `${t.feynman.revisePrefix}${res.reply}`,
        });
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : t.feynman.requestFailed,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isUnlocked =
    localPassed ||
    status === "passed" ||
    status === "skipped" ||
    status === "mastered";

  return (
    <div className="mt-6 rounded-card border-[1.5px] border-sunny-amber-border bg-sunny-amber-tint/55 p-5 shadow-[0_3px_0_var(--sunny-amber-border)] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-7 w-7 rounded-badge bg-surface border border-sunny-amber-border flex items-center justify-center text-sunny-amber-text">
            <MessageSquareText className="h-4 w-4" />
          </span>
          <h3 className="font-heading text-base font-extrabold text-ink-primary">
            {t.feynman.title}
          </h3>
        </div>

        {isUnlocked ? (
          <span className="inline-flex items-center gap-1 rounded-badge border border-voxel-green-border bg-voxel-green-tint px-2.5 py-0.5 text-[11px] font-metric font-bold text-voxel-green-text">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {status === "skipped"
              ? t.feynman.skippedBadge
              : t.feynman.passedBadge}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-badge border border-sunny-amber-border bg-surface px-2.5 py-0.5 text-[11px] font-metric font-bold text-sunny-amber-text">
            {t.feynman.awaitingBadge}
          </span>
        )}
      </div>

      <p className="text-sm text-ink-primary leading-relaxed bg-surface rounded-control border-[1.5px] border-border-voxel p-3.5">
        <InlineMarkdown text={prompt} />
      </p>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <textarea
          id={`feynman-${moduleId}-${unitId}`}
          name="feynmanExplanation"
          rows={4}
          value={explanation}
          onChange={(e) => handleChange(e.target.value)}
          disabled={submitting}
          placeholder={t.feynman.placeholder}
          className="voxel-input p-3"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-metric text-ink-secondary">
            {t.feynman.charsAutoSaved(explanation.trim().length)}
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
              className="voxel-btn-secondary px-3 py-1.5 text-xs"
            >
              <Bot className="h-3.5 w-3.5 text-voxel-green" />
              {t.feynman.openInTutor}
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="voxel-btn-amber px-3.5 py-1.5 text-xs"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {submitting ? t.feynman.evaluating : t.feynman.checkExplanation}
            </button>
          </div>
        </div>
      </form>

      {feedback && (
        <div
          className={`rounded-control border-[1.5px] px-3.5 py-2.5 text-xs font-medium leading-relaxed ${
            feedback.tone === "passed"
              ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
              : feedback.tone === "error"
                ? "border-lava-coral-border bg-lava-coral-tint text-lava-coral-text"
                : "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text"
          }`}
        >
          {feedback.tone === "error" ? (
            <span className="whitespace-pre-wrap">{feedback.text}</span>
          ) : (
            <LessonMarkdown markdown={feedback.text} variant="compact" />
          )}
        </div>
      )}
    </div>
  );
}
