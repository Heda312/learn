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
  ClipboardCheck,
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
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";
import {
  buildInitialAnswerMap,
  collectCompleteAnswers,
  isQuestionAnswered,
} from "../lib/assessmentState";

export function AssessmentPage() {
  const { locale, t } = useI18n();
  const { notifyProgressUpdated } = useWorkspaceStatus();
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
      notifyProgressUpdated();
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
      <div className="voxel-card p-12 flex items-center justify-center text-ink-secondary gap-2.5 text-sm font-medium">
        <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
        {t.assessmentPage.loading}
      </div>
    );
  }

  if (!assessment || !validTestType || !moduleId) {
    return (
      <div className="space-y-4">
        <Link to="/" className="voxel-btn-secondary px-3 py-1.5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.common.backToDashboard}
        </Link>
        <div className="voxel-card border-lava-coral-border bg-lava-coral-tint p-5 text-sm font-medium text-lava-coral-text">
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
    <div className="space-y-6 max-w-4xl mx-auto voxel-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={`/modules/${encodeURIComponent(moduleId)}`}
          className="voxel-btn-secondary px-3 py-1.5 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.assessmentPage.backTo(moduleDetail?.module.title ?? moduleId)}
        </Link>
        <span className="rounded-badge border border-border-voxel bg-surface px-2.5 py-1 font-metric text-xs font-bold text-ink-primary shadow-[0_2px_0_var(--shadow-voxel)]">
          {t.assessmentPage.answeredCount(
            answeredCount,
            assessment.questions.length,
          )}
        </span>
      </div>

      <header className="voxel-card p-5 sm:p-6 space-y-2">
        <span
          className={`voxel-eyebrow border ${
            validTestType === "pretest"
              ? "bg-cube-blue-tint text-cube-blue-text border-cube-blue-border"
              : "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border"
          }`}
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          {validTestType === "pretest"
            ? t.assessmentPage.pretestLabel
            : t.assessmentPage.posttestLabel}
        </span>
        <h1 className="font-heading text-2xl font-extrabold text-ink-primary">
          {moduleDetail?.module.title ?? moduleId}
        </h1>
        <p className="text-xs text-ink-secondary leading-relaxed">
          {validTestType === "pretest"
            ? t.assessmentPage.pretestDesc(threshold)
            : t.assessmentPage.posttestDesc(threshold)}
        </p>
      </header>

      {/* Graded Results Banner */}
      {submission && (
        <section
          className={`voxel-card p-5 space-y-3 ${
            submission.passed
              ? "border-voxel-green-border bg-voxel-green-tint/55"
              : "border-sunny-amber-border bg-sunny-amber-tint/55"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {submission.passed ? (
                <CheckCircle2 className="h-6 w-6 text-voxel-green shrink-0" />
              ) : (
                <XCircle className="h-6 w-6 text-sunny-amber shrink-0" />
              )}
              <div>
                <h2 className="font-heading text-lg font-extrabold text-ink-primary">
                  {t.assessmentPage.scoreHeader(
                    submission.score,
                    submission.passed,
                  )}
                </h2>
                <p className="text-xs text-ink-secondary">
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
                className="voxel-btn-secondary px-3 py-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.assessmentPage.retake}
              </button>
              <Link
                to={`/modules/${encodeURIComponent(moduleId)}`}
                className="voxel-btn-primary px-3.5 py-1.5 text-xs"
              >
                {t.assessmentPage.returnToModule}
              </Link>
            </div>
          </div>

          {submission.skippedBasicUnits && (
            <div className="flex items-center gap-2 rounded-control border-[1.5px] border-voxel-green-border bg-surface px-3.5 py-2 text-xs font-medium text-voxel-green-text">
              <Sparkles className="h-4 w-4 text-voxel-green shrink-0" />
              <span>
                {t.assessmentPage.skippedBannerPrefix(threshold)}{" "}
                <code className="font-mono font-bold">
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
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint px-4 py-3 text-xs font-medium text-lava-coral-text"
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
          <div className="voxel-card p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-ink-secondary">
              {allAnswered
                ? t.assessmentPage.readyToGrade
                : t.assessmentPage.remainingQuestions(
                    assessment.questions.length - answeredCount,
                  )}
            </span>

            <button
              type="submit"
              disabled={!allAnswered || submitting}
              className="voxel-btn-primary px-5 py-2.5 text-sm"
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
