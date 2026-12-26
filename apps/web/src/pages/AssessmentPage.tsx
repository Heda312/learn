import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import type {
  AssessmentAnswer,
  ModuleDetailResponse,
  PublicAssessmentResponse,
  QuestionResult,
  SubmitAssessmentResponse,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { AssessmentQuestionCard } from "../components/assessments/AssessmentQuestionCard";
import { useI18n } from "../context/I18nContext";
import {
  buildInitialAnswerMap,
  collectCompleteAnswers,
  isQuestionAnswered,
} from "../lib/assessmentState";

export function AssessmentPage() {
  const { locale, t } = useI18n();
  const { moduleId, testType } = useParams<{
    moduleId: string;
    testType: string;
  }>();

  const validTestType =
    testType === "pretest" || testType === "posttest" ? testType : null;

  const [assessment, setAssessment] =
    useState<PublicAssessmentResponse | null>(null);
  const [moduleDetail, setModuleDetail] =
    useState<ModuleDetailResponse | null>(null);
  const [answers, setAnswers] = useState<Record<string, AssessmentAnswer>>({});
  const [submission, setSubmission] =
    useState<SubmitAssessmentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadedRouteKeyRef = useRef<string | null>(null);

  const loadAssessment = useCallback(
    async (forceReset = false) => {
      if (!moduleId || !validTestType) {
        setError(t.assessmentPage.invalidRoute);
        setLoading(false);
        return;
      }

      const routeKey = `${moduleId}:${validTestType}`;
      const shouldResetState =
        forceReset || loadedRouteKeyRef.current !== routeKey;

      if (shouldResetState) {
        setLoading(true);
        setSubmission(null);
      }
      setError(null);
      try {
        const [assessmentData, modData] = await Promise.all([
          apiClient.getAssessment(moduleId, validTestType, locale),
          apiClient.getModuleDetail(moduleId, locale),
        ]);
        setAssessment(assessmentData);
        setModuleDetail(modData);
        if (shouldResetState) {
          setAnswers(buildInitialAnswerMap(assessmentData.questions));
          loadedRouteKeyRef.current = routeKey;
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t.assessmentPage.loadFailed,
        );
      } finally {
        setLoading(false);
      }
    },
    [
      moduleId,
      validTestType,
      locale,
      t.assessmentPage.invalidRoute,
      t.assessmentPage.loadFailed,
    ],
  );

  useEffect(() => {
    void loadAssessment(false);
  }, [loadAssessment]);

  const resultByQuestionId = useMemo(() => {
    const map = new Map<string, QuestionResult>();
    if (!submission) return map;
    for (const res of submission.results) {
      map.set(res.questionId, res);
    }
    return map;
  }, [submission]);

  const answeredCount = useMemo(() => {
    if (!assessment) return 0;
    return assessment.questions.filter((q) =>
      isQuestionAnswered(q, answers[q.id]),
    ).length;
  }, [assessment, answers]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!assessment || !moduleId || !validTestType) return;

    const completeAnswers = collectCompleteAnswers(
      assessment.questions,
      answers,
    );
    if (!completeAnswers) {
      setError(t.assessmentPage.answerAllError);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await apiClient.submitAssessment({
        moduleId,
        testType: validTestType,
        answers: completeAnswers,
        locale,
      });
      setSubmission(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.assessmentPage.submitFailed,
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !assessment) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
        {t.assessmentPage.loading}
      </div>
    );
  }

  if (!assessment || !validTestType || !moduleId) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.common.backToDashboard}
        </Link>
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-5 text-sm text-rose-200">
          {error ?? t.assessmentPage.unavailable}
        </div>
      </div>
    );
  }

  const threshold =
    validTestType === "pretest"
      ? (moduleDetail?.module.pass_thresholds.pretest_skip_score ?? 80)
      : (moduleDetail?.module.pass_thresholds.posttest_pass_score ?? 80);

  const allAnswered = answeredCount === assessment.questions.length;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/modules/${encodeURIComponent(moduleId)}`}
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-sky-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.assessmentPage.backTo(moduleDetail?.module.title ?? moduleId)}
        </Link>
        <span className="font-mono text-xs text-slate-400">
          {t.assessmentPage.answeredCount(
            answeredCount,
            assessment.questions.length,
          )}
        </span>
      </div>

      <header className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-1.5">
        <div className="text-xs font-mono uppercase tracking-wider text-sky-400">
          {validTestType === "pretest"
            ? t.assessmentPage.pretestLabel
            : t.assessmentPage.posttestLabel}
        </div>
        <h1 className="text-xl font-bold text-slate-100">
          {moduleDetail?.module.title ?? moduleId}
        </h1>
        <p className="text-xs text-slate-400">
          {validTestType === "pretest"
            ? t.assessmentPage.pretestDesc(threshold)
            : t.assessmentPage.posttestDesc(threshold)}
        </p>
      </header>

      {/* Graded Results Banner */}
      {submission && (
        <section
          className={`rounded-xl border p-5 space-y-3 ${
            submission.passed
              ? "border-emerald-500/45 bg-emerald-950/20"
              : "border-amber-500/45 bg-amber-950/20"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {submission.passed ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
              ) : (
                <XCircle className="h-6 w-6 text-amber-400" />
              )}
              <div>
                <h2 className="text-base font-bold text-slate-100">
                  {t.assessmentPage.scoreHeader(
                    submission.score,
                    submission.passed,
                  )}
                </h2>
                <p className="text-xs text-slate-300">
                  {t.assessmentPage.correctCount(
                    submission.results.filter((r) => r.correct).length,
                    submission.results.length,
                    threshold,
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadAssessment(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.assessmentPage.retake}
              </button>
              <Link
                to={`/modules/${encodeURIComponent(moduleId)}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                {t.assessmentPage.returnToModule}
              </Link>
            </div>
          </div>

          {submission.skippedBasicUnits && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
              <Sparkles className="h-4 w-4 text-emerald-300 shrink-0" />
              <span>
                {t.assessmentPage.skippedBannerPrefix(threshold)}{" "}
                <code className="font-mono font-semibold">
                  {t.unitStatuses.skipped}
                </code>{" "}
                {t.assessmentPage.skippedBannerSuffix}
              </span>
            </div>
          )}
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

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {assessment.questions.map((question, idx) => {
          const currentAnswer = answers[question.id];
          if (!currentAnswer) return null;
          return (
            <AssessmentQuestionCard
              key={question.id}
              index={idx}
              question={question}
              answer={currentAnswer}
              result={resultByQuestionId.get(question.id)}
              disabled={Boolean(submission)}
              onChange={(nextAnswer) =>
                setAnswers((prev) => ({
                  ...prev,
                  [question.id]: nextAnswer,
                }))
              }
            />
          );
        })}

        {!submission && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-400">
              {allAnswered
                ? t.assessmentPage.readyToGrade
                : t.assessmentPage.remainingQuestions(
                    assessment.questions.length - answeredCount,
                  )}
            </span>

            <button
              type="submit"
              disabled={!allAnswered || submitting}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="h-4 w-4" />
              {submitting
                ? t.assessmentPage.grading
                : validTestType === "pretest"
                  ? t.assessmentPage.submitPretest
                  : t.assessmentPage.submitPosttest}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
