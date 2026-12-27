import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Eye,
  Flame,
  Loader2,
  RefreshCw,
  Send,
} from "lucide-react";
import type {
  AssessmentAnswer,
  QuestionResult,
  SubmitWarmupResponse,
  WarmupResponse,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { AssessmentQuestionCard } from "../components/assessments/AssessmentQuestionCard";
import { InlineMarkdown } from "../components/LessonMarkdown";
import { useI18n } from "../context/I18nContext";
import {
  createInitialAnswer,
  isQuestionAnswered,
} from "../lib/assessmentState";

export function WarmupPage() {
  const { locale, t } = useI18n();
  const [warmup, setWarmup] = useState<WarmupResponse | null>(null);
  const [revealedMistakes, setRevealedMistakes] = useState<Set<number>>(
    () => new Set(),
  );
  const [reviewedMistakes, setReviewedMistakes] = useState<Set<number>>(
    () => new Set(),
  );
  const [answers, setAnswers] = useState<Record<string, AssessmentAnswer>>({});
  const [submission, setSubmission] = useState<SubmitWarmupResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWarmup = useCallback(
    async (preserveAnswers = false) => {
      if (!preserveAnswers) {
        setLoading(true);
        setSubmission(null);
        setRevealedMistakes(new Set());
        setReviewedMistakes(new Set());
      }
      setError(null);
      try {
        const data = await apiClient.getWarmup(3, locale);
        setWarmup(data);
        setAnswers((prev) => {
          const nextAnswers: Record<string, AssessmentAnswer> = {};
          for (const item of data.items) {
            if (item.source === "posttest_question") {
              nextAnswers[item.question.id] =
                preserveAnswers && prev[item.question.id]
                  ? prev[item.question.id]!
                  : createInitialAnswer(item.question);
            }
          }
          return nextAnswers;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : t.warmupPage.loadFailed);
      } finally {
        setLoading(false);
      }
    },
    [locale, t.warmupPage.loadFailed],
  );

  useEffect(() => {
    void loadWarmup(warmup !== null && submission === null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  const resultByQuestionId = useMemo(() => {
    const map = new Map<string, QuestionResult>();
    if (!submission) return map;
    for (const res of submission.results) {
      map.set(res.questionId, res);
    }
    return map;
  }, [submission]);

  const handleToggleReveal = (id: number) => {
    setRevealedMistakes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleReviewed = (id: number) => {
    setReviewedMistakes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!warmup) return;

    const questionItems = warmup.items.filter(
      (i) => i.source === "posttest_question",
    );
    const questionSubmissions = [];

    for (const item of questionItems) {
      const ans = answers[item.question.id];
      if (!ans || !isQuestionAnswered(item.question, ans)) {
        setError(t.warmupPage.answerAllError);
        return;
      }
      questionSubmissions.push({
        moduleId: item.moduleId,
        answer: ans,
      });
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.submitWarmup({
        reviewedMistakeIds: Array.from(reviewedMistakes),
        answers: questionSubmissions,
        locale,
      });
      setSubmission(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.warmupPage.submitFailed);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !warmup) {
    return (
      <div className="voxel-card p-12 flex items-center justify-center text-ink-secondary gap-2.5 text-sm font-medium">
        <Loader2 className="h-4 w-4 animate-spin text-sunny-amber" />
        {t.warmupPage.loading}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto voxel-enter">
      <header className="voxel-card border-sunny-amber-border p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <span className="voxel-eyebrow bg-sunny-amber-tint text-sunny-amber-text border border-sunny-amber-border">
            <Flame className="h-3.5 w-3.5" />
            {t.warmupPage.badge}
          </span>
          <h1 className="font-heading text-2xl font-extrabold text-ink-primary">
            {t.warmupPage.title}
          </h1>
          <p className="text-xs text-ink-secondary">
            {t.warmupPage.subtitle(warmup?.totalAvailable ?? 0)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadWarmup(false)}
          className="voxel-btn-secondary px-3.5 py-2 text-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t.warmupPage.refreshSet}
        </button>
      </header>

      {submission && (
        <section className="voxel-card border-voxel-green-border bg-voxel-green-tint/55 p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-voxel-green shrink-0" />
            <div className="text-sm text-ink-primary">
              {t.warmupPage.recordedPrefix}{" "}
              <strong className="font-bold">{submission.reviewedCount}</strong>{" "}
              {t.warmupPage.mistakesReviewed}
              {submission.score !== null && (
                <>
                  {" "}
                  &bull; {t.warmupPage.questionScore}{" "}
                  <strong className="font-metric font-bold text-voxel-green-text">
                    {submission.score}%
                  </strong>
                </>
              )}
              .
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadWarmup(false)}
            className="voxel-btn-primary px-4 py-1.5 text-xs"
          >
            {t.warmupPage.nextSet}
          </button>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint px-4 py-3 text-xs font-medium text-lava-coral-text"
        >
          {error}
        </div>
      )}

      {!warmup || warmup.items.length === 0 ? (
        <div className="voxel-card p-8 text-center text-sm text-ink-secondary">
          {t.warmupPage.empty}
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {warmup.items.map((item, idx) => {
            if (item.source === "mistake_log") {
              const { mistake } = item;
              const isRevealed = revealedMistakes.has(mistake.id);
              const isReviewed = reviewedMistakes.has(mistake.id);

              return (
                <article
                  key={item.itemId}
                  className="voxel-card border-sunny-amber-border p-5 space-y-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-metric">
                      <span className="rounded-badge bg-sunny-amber-tint border border-sunny-amber-border px-2 py-0.5 font-bold text-sunny-amber-text">
                        {t.warmupPage.mistakeRecallBadge}
                      </span>
                      <span className="text-ink-secondary font-semibold">
                        {mistake.moduleId}
                      </span>
                      <span className="text-cube-blue-text font-semibold">
                        #{mistake.topicTag}
                      </span>
                    </div>
                    <span className="text-[11px] font-metric text-ink-muted">
                      {t.warmupPage.reviewedTimes(mistake.reviewCnt)}
                    </span>
                  </div>

                  <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3.5 space-y-1">
                    <div className="text-[10px] font-heading font-extrabold uppercase tracking-wider text-ink-muted">
                      {t.warmupPage.symptomPrompt}
                    </div>
                    <p className="text-sm font-medium text-ink-primary">
                      <InlineMarkdown text={mistake.symptom} />
                    </p>
                  </div>

                  {isRevealed ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint/45 p-3 space-y-1">
                        <div className="font-heading font-extrabold uppercase text-[10px] text-lava-coral-text">
                          {t.warmupPage.rootCause}
                        </div>
                        <p className="text-ink-primary leading-relaxed">
                          <InlineMarkdown text={mistake.rootCause} />
                        </p>
                      </div>
                      <div className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint/45 p-3 space-y-1">
                        <div className="font-heading font-extrabold uppercase text-[10px] text-voxel-green-text">
                          {t.warmupPage.takeaway}
                        </div>
                        <p className="text-ink-primary leading-relaxed">
                          <InlineMarkdown text={mistake.takeaway} />
                        </p>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleReveal(mistake.id)}
                      className="voxel-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5 text-cube-blue" />
                      {t.warmupPage.revealButton}
                    </button>
                  )}

                  {!submission && (
                    <label className="flex items-center gap-2 text-xs font-medium text-ink-primary pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isReviewed}
                        onChange={() => handleToggleReviewed(mistake.id)}
                        className="rounded border-border-voxel accent-[var(--green-primary)]"
                      />
                      {t.warmupPage.markReviewedCheckbox}
                    </label>
                  )}
                </article>
              );
            }

            const currentAnswer = answers[item.question.id];
            if (!currentAnswer) return null;

            return (
              <AssessmentQuestionCard
                key={item.itemId}
                index={idx}
                question={item.question}
                answer={currentAnswer}
                result={resultByQuestionId.get(item.question.id)}
                disabled={Boolean(submission)}
                onChange={(nextAnswer) =>
                  setAnswers((prev) => ({
                    ...prev,
                    [item.question.id]: nextAnswer,
                  }))
                }
              />
            );
          })}

          {!submission && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="voxel-btn-amber px-5 py-2.5 text-sm"
              >
                <Send className="h-4 w-4" />
                {submitting ? t.common.saving : t.warmupPage.completeButton}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
