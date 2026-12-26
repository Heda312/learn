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
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
        {t.warmupPage.loading}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <header className="rounded-xl border border-amber-500/30 bg-slate-900/80 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-amber-300 text-xs font-mono uppercase tracking-wider">
            <Flame className="h-4 w-4" />
            {t.warmupPage.badge}
          </div>
          <h1 className="text-xl font-bold text-slate-100">
            {t.warmupPage.title}
          </h1>
          <p className="text-xs text-slate-400">
            {t.warmupPage.subtitle(warmup?.totalAvailable ?? 0)}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadWarmup(false)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t.warmupPage.refreshSet}
        </button>
      </header>

      {submission && (
        <section className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            <div className="text-sm text-emerald-100">
              {t.warmupPage.recordedPrefix}{" "}
              <strong>{submission.reviewedCount}</strong>{" "}
              {t.warmupPage.mistakesReviewed}
              {submission.score !== null && (
                <>
                  {" "}
                  &bull; {t.warmupPage.questionScore}{" "}
                  <strong>{submission.score}%</strong>
                </>
              )}
              .
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadWarmup(false)}
            className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            {t.warmupPage.nextSet}
          </button>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/25 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {!warmup || warmup.items.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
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
                  className="rounded-xl border border-amber-500/30 bg-slate-900/75 p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className="rounded bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-amber-200">
                        {t.warmupPage.mistakeRecallBadge}
                      </span>
                      <span className="text-slate-400">{mistake.moduleId}</span>
                      <span className="text-sky-300">#{mistake.topicTag}</span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500">
                      {t.warmupPage.reviewedTimes(mistake.reviewCnt)}
                    </span>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                      {t.warmupPage.symptomPrompt}
                    </div>
                    <p className="text-sm text-slate-100">{mistake.symptom}</p>
                  </div>

                  {isRevealed ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1">
                        <div className="font-mono uppercase text-[10px] text-rose-300">
                          {t.warmupPage.rootCause}
                        </div>
                        <p className="text-slate-200 leading-relaxed">
                          {mistake.rootCause}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-1">
                        <div className="font-mono uppercase text-[10px] text-emerald-300">
                          {t.warmupPage.takeaway}
                        </div>
                        <p className="text-slate-200 leading-relaxed">
                          {mistake.takeaway}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleReveal(mistake.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5 text-sky-400" />
                      {t.warmupPage.revealButton}
                    </button>
                  )}

                  {!submission && (
                    <label className="flex items-center gap-2 text-xs text-slate-300 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isReviewed}
                        onChange={() => handleToggleReviewed(mistake.id)}
                        className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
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
                className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40"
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
