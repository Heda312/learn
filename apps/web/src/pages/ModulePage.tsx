import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileUp,
  FlaskConical,
  Loader2,
  Pencil,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type {
  LabLevel,
  ModuleDetailResponse,
  UnitProgressItem,
  UnitStatus,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { DifficultyBadge } from "../components/DifficultyBadge";
import { FeynmanGateBox } from "../components/FeynmanGateBox";
import { LaunchLabButton } from "../components/LaunchLabButton";
import { InlineMarkdown, LessonMarkdown } from "../components/LessonMarkdown";
import { useI18n } from "../context/I18nContext";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

const LEVEL_BADGE_STYLES: Record<LabLevel, string> = {
  under_the_hood:
    "bg-cube-blue-tint text-cube-blue-text border-cube-blue-border",
  clean_build:
    "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border",
  messy_reality:
    "bg-sunny-amber-tint text-sunny-amber-text border-sunny-amber-border",
  production_fire:
    "bg-lava-coral-tint text-lava-coral-text border-lava-coral-border",
};

function isUnitCompleted(status: UnitStatus | undefined): boolean {
  return status === "passed" || status === "skipped" || status === "mastered";
}

function UnitStatusBadge({ status }: { status?: UnitStatus }) {
  const { t } = useI18n();
  if (!status) {
    return (
      <span className="rounded-badge border border-border-voxel bg-surface-muted px-2.5 py-0.5 text-[11px] font-metric font-semibold text-ink-secondary">
        {t.unitStatuses.notStarted}
      </span>
    );
  }
  const styles: Record<UnitStatus, string> = {
    in_progress:
      "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text",
    passed:
      "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text",
    skipped:
      "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text",
    mastered:
      "border-voxel-violet-border bg-voxel-violet-tint text-voxel-violet-text",
  };
  return (
    <span
      className={`rounded-badge border px-2.5 py-0.5 text-[11px] font-metric font-semibold ${styles[status]}`}
    >
      {t.unitStatuses[status]}
    </span>
  );
}

export function ModulePage() {
  const { locale, t } = useI18n();
  const { moduleId } = useParams<{ moduleId: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const { openTutorDrawer, progressVersion } = useWorkspaceStatus();
  const [detail, setDetail] = useState<ModuleDetailResponse | null>(null);
  const [activeLessonIndex, setActiveLessonIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestedLessonId = searchParams.get("lesson");

  useEffect(() => {
    setActiveLessonIndex(0);
  }, [moduleId]);

  const loadModule = useCallback(async () => {
    if (!moduleId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getModuleDetail(moduleId, locale);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.modulePage.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [moduleId, locale, t.modulePage.loadFailed]);

  useEffect(() => {
    void loadModule();
  }, [loadModule, progressVersion]);

  // Select deep-linked lesson tab when ?lesson=<unitId> is present
  useEffect(() => {
    if (!detail || !requestedLessonId) return;
    const matchIndex = detail.lessons.findIndex(
      (lesson) => lesson.unitId === requestedLessonId,
    );
    if (matchIndex >= 0) {
      setActiveLessonIndex(matchIndex);
    }
  }, [detail, requestedLessonId]);

  // Smooth scroll to deep-linked section/lab/capstone hash once module loads
  useEffect(() => {
    if (!detail || !location.hash) return;
    const targetId = decodeURIComponent(location.hash.slice(1));
    if (!targetId) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [detail, location.hash]);

  const progressByUnit = useMemo(() => {
    const map = new Map<string, UnitProgressItem>();
    if (!detail) return map;
    for (const row of detail.progress) {
      map.set(row.unitId, row);
    }
    return map;
  }, [detail]);

  if (loading && !detail) {
    return (
      <div className="voxel-card p-12 flex items-center justify-center text-ink-secondary gap-2.5 text-sm font-medium">
        <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
        {t.modulePage.loading}
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link to="/" className="voxel-btn-secondary px-3 py-1.5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          {t.common.backToDashboard}
        </Link>
        <div className="voxel-card border-lava-coral-border bg-lava-coral-tint p-5 text-sm font-medium text-lava-coral-text">
          {error ?? t.modulePage.notFound}
        </div>
      </div>
    );
  }

  const { module: mod, lessons, capstoneReadme, capstoneRubric } = detail;
  const pretestProgress = progressByUnit.get("pretest");
  const posttestProgress = progressByUnit.get("posttest");
  const feynmanUnits = mod.units.filter((u) => u.type === "feynman");
  const labUnits = mod.units.filter((u) => u.type === "lab");
  const capstoneUnits = mod.units.filter((u) => u.type === "capstone");
  const activeLesson = lessons[activeLessonIndex] ?? lessons[0] ?? null;

  const feynmanDone = feynmanUnits.filter((u) =>
    isUnitCompleted(progressByUnit.get(u.id)?.status),
  ).length;
  const labsDone = labUnits.filter((u) =>
    isUnitCompleted(progressByUnit.get(u.id)?.status),
  ).length;
  const posttestDone = isUnitCompleted(posttestProgress?.status) ? 1 : 0;
  const capstonesDone = capstoneUnits.filter((u) =>
    isUnitCompleted(progressByUnit.get(u.id)?.status),
  ).length;

  const clampedPercent = Math.min(100, Math.max(0, detail.percentDone));

  return (
    <div className="space-y-6 voxel-enter">
      {/* Breadcrumb & Module Header */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/" className="voxel-btn-secondary px-3 py-1.5 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" />
            {t.common.backToDashboard}
          </Link>

          <Link
            to={`/editor?tab=modules&module=${encodeURIComponent(mod.id)}`}
            className="voxel-btn-secondary px-3 py-1.5 text-xs"
          >
            <Pencil className="h-3.5 w-3.5 text-voxel-green" />
            {t.modulePage.editModule}
          </Link>
        </div>

        <header className="voxel-card p-5 sm:p-6 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-metric">
              <span className="rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 text-cube-blue-text font-bold uppercase">
                {t.domains.short[mod.domain]}
              </span>
              <DifficultyBadge difficulty={mod.difficulty} />
              <span className="inline-flex items-center gap-1 text-ink-secondary font-medium">
                <Clock className="h-3.5 w-3.5" />
                {t.modulePage.hoursShort(mod.estimated_hours)}
              </span>
              <span className="text-ink-muted">{mod.id}</span>
            </div>
            <h1 className="font-heading text-2xl font-extrabold tracking-tight text-ink-primary">
              {mod.title}
            </h1>
          </div>

          {/* Left-Aligned Module Progress Block */}
          <div className="pt-2 border-t border-border-voxel space-y-2.5 text-left">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="font-heading text-3xl font-extrabold font-metric text-voxel-green-text leading-none">
                  {detail.percentDone}%
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  {t.dashboard.done}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-metric text-ink-secondary">
                {feynmanUnits.length > 0 && (
                  <span>
                    Feynman {feynmanDone}/{feynmanUnits.length}
                  </span>
                )}
                {labUnits.length > 0 && (
                  <span>
                    Labs {labsDone}/{labUnits.length}
                  </span>
                )}
                <span>Post-test {posttestDone}/1</span>
                {capstoneUnits.length > 0 && (
                  <span>
                    Capstone {capstonesDone}/{capstoneUnits.length}
                  </span>
                )}
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={Math.round(clampedPercent)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="voxel-progress-track h-3 w-full"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-voxel-green to-voxel-green-mint transition-[width] duration-300"
                style={{ width: `${clampedPercent}%` }}
              />
            </div>

            <div className="text-[11px] font-metric text-ink-muted text-left">
              {t.modulePage.weightLegend}
            </div>
          </div>
        </header>
      </div>

      {/* Diagnostic Pre-test Card */}
      <section
        id="pretest"
        className="scroll-mt-24 voxel-card border-cube-blue-border bg-cube-blue-tint/55 p-5 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-7 w-7 rounded-badge bg-surface border border-cube-blue-border flex items-center justify-center text-cube-blue-text">
              <ClipboardCheck className="h-4 w-4" />
            </span>
            <h2 className="font-heading text-base font-extrabold text-ink-primary">
              {t.modulePage.pretestTitle}
            </h2>
            <UnitStatusBadge status={pretestProgress?.status} />
            {pretestProgress?.score !== null &&
              pretestProgress?.score !== undefined && (
                <span className="text-xs font-metric font-bold text-cube-blue-text">
                  {t.modulePage.bestScore(pretestProgress.score)}
                </span>
              )}
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            {t.modulePage.pretestDescPrefix}{" "}
            <strong className="text-cube-blue-text font-bold">
              &ge; {mod.pass_thresholds.pretest_skip_score}%
            </strong>{" "}
            {t.modulePage.pretestDescMid}{" "}
            <code className="rounded-badge border border-sunny-amber-border bg-sunny-amber-tint px-1.5 py-0.5 font-mono text-[11px] font-semibold text-sunny-amber-text">
              {t.unitStatuses.skipped}
            </code>
            {t.modulePage.pretestDescSuffix}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to={`/editor?tab=questions&module=${encodeURIComponent(mod.id)}&testType=pretest`}
            className="voxel-btn-secondary px-3 py-2 text-xs"
          >
            <FileUp className="h-3.5 w-3.5 text-cube-blue" />
            {t.modulePage.manageQuestions}
          </Link>
          <Link
            to={`/modules/${encodeURIComponent(mod.id)}/assessments/pretest`}
            className="voxel-btn-blue px-4 py-2 text-xs"
          >
            {pretestProgress
              ? t.modulePage.retakePretest
              : t.modulePage.startPretest}
          </Link>
        </div>
      </section>

      {/* Theory Lessons + Mermaid + Step-Through + Feynman Gate */}
      {lessons.length > 0 && activeLesson && (
        <section
          id="theory"
          className="scroll-mt-24 voxel-card p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-border-voxel pb-4">
            <div className="flex items-center gap-2">
              <span className="h-7 w-7 rounded-badge bg-cube-blue-tint border border-cube-blue-border flex items-center justify-center text-cube-blue-text">
                <BookOpen className="h-4 w-4" />
              </span>
              <h2 className="font-heading text-lg font-extrabold text-ink-primary">
                {t.modulePage.theoryHeading}
              </h2>
            </div>

            {lessons.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {lessons.map((lesson, idx) => (
                  <button
                    key={lesson.unitId}
                    type="button"
                    onClick={() => setActiveLessonIndex(idx)}
                    className={`rounded-control px-3 py-1 text-xs font-semibold border-[1.5px] transition-all ${
                      idx === activeLessonIndex
                        ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                        : "border-border-voxel bg-surface-subtle text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
                    }`}
                  >
                    {lesson.title}
                  </button>
                ))}
              </div>
            )}

            <UnitStatusBadge
              status={progressByUnit.get(activeLesson.unitId)?.status}
            />
          </div>

          <LessonMarkdown markdown={activeLesson.markdown} />

          <FeynmanGateBox
            moduleId={mod.id}
            unitId={activeLesson.unitId}
            prompt={activeLesson.feynmanPrompt}
            status={progressByUnit.get(activeLesson.unitId)?.status}
            onPassed={() => void loadModule()}
          />
        </section>
      )}

      {/* Real-Case Labs Section */}
      {labUnits.length > 0 && (
        <section className="voxel-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-badge bg-voxel-green-tint border border-voxel-green-border flex items-center justify-center text-voxel-green-text">
              <FlaskConical className="h-4 w-4" />
            </span>
            <h2 className="font-heading text-lg font-extrabold text-ink-primary">
              {t.modulePage.labsHeading}
            </h2>
          </div>

          <div className="space-y-3.5">
            {labUnits.map((lab) => {
              const unitProg = progressByUnit.get(lab.id);
              return (
                <div
                  key={lab.id}
                  id={lab.id}
                  className="scroll-mt-24 rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 shadow-[0_2px_0_var(--shadow-voxel)] space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-badge border px-2 py-0.5 text-[10px] font-metric font-bold ${LEVEL_BADGE_STYLES[lab.level]}`}
                        >
                          {t.labLevels[lab.level]}
                        </span>
                        <span className="rounded-badge border border-border-voxel bg-surface px-2 py-0.5 text-[10px] font-metric text-ink-secondary">
                          {t.modulePage.runtimePrefix} {lab.lab_runtime}
                        </span>
                        <UnitStatusBadge status={unitProg?.status} />
                      </div>
                      <h3 className="font-heading text-base font-extrabold text-ink-primary">
                        {lab.title}
                      </h3>
                      <div className="text-[11px] font-metric text-ink-muted">
                        {lab.id}
                        {unitProg?.commitSha
                          ? ` • ${t.modulePage.commitPrefix} ${unitProg.commitSha.slice(0, 7)}`
                          : ""}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        openTutorDrawer({
                          mode: "tutor",
                          moduleId: mod.id,
                          unitId: lab.id,
                          title: lab.title,
                        })
                      }
                      className="voxel-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <Bot className="h-3.5 w-3.5 text-voxel-green" />
                      {t.modulePage.askTutor}
                    </button>
                  </div>

                  <LaunchLabButton
                    moduleId={mod.id}
                    labId={lab.id}
                    title={lab.title}
                    labRuntime={lab.lab_runtime}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Post-test Card */}
      <section
        id="posttest"
        className="scroll-mt-24 voxel-card border-voxel-green-border bg-voxel-green-tint/55 p-5 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="h-7 w-7 rounded-badge bg-surface border border-voxel-green-border flex items-center justify-center text-voxel-green-text">
              <Wrench className="h-4 w-4" />
            </span>
            <h2 className="font-heading text-base font-extrabold text-ink-primary">
              {t.modulePage.posttestTitle}
            </h2>
            <UnitStatusBadge status={posttestProgress?.status} />
            {posttestProgress?.score !== null &&
              posttestProgress?.score !== undefined && (
                <span className="text-xs font-metric font-bold text-voxel-green-text">
                  {t.modulePage.bestScore(posttestProgress.score)}
                </span>
              )}
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            {t.modulePage.posttestDescPrefix}{" "}
            <strong className="text-voxel-green-text font-bold">
              &ge; {mod.pass_thresholds.posttest_pass_score}%
            </strong>
            {t.modulePage.posttestDescSuffix}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to={`/editor?tab=questions&module=${encodeURIComponent(mod.id)}&testType=posttest`}
            className="voxel-btn-secondary px-3 py-2 text-xs"
          >
            <FileUp className="h-3.5 w-3.5 text-voxel-green" />
            {t.modulePage.manageQuestions}
          </Link>
          <Link
            to={`/modules/${encodeURIComponent(mod.id)}/assessments/posttest`}
            className="voxel-btn-primary px-4 py-2 text-xs"
          >
            {posttestProgress
              ? t.modulePage.retakePosttest
              : t.modulePage.startPosttest}
          </Link>
        </div>
      </section>

      {/* Mini Capstone + Grill Me Section */}
      {capstoneUnits.length > 0 && (
        <section className="voxel-card border-voxel-violet-border bg-voxel-violet-tint/45 p-5 sm:p-6 space-y-5">
          {capstoneUnits.map((capstone) => {
            const capProg = progressByUnit.get(capstone.id);
            return (
              <div
                key={capstone.id}
                id={capstone.id}
                className="scroll-mt-24 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-7 w-7 rounded-badge bg-surface border border-voxel-violet-border flex items-center justify-center text-voxel-violet-text">
                        <ShieldCheck className="h-4 w-4" />
                      </span>
                      <h2 className="font-heading text-lg font-extrabold text-ink-primary">
                        {capstone.title}
                      </h2>
                      <UnitStatusBadge status={capProg?.status} />
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {t.modulePage.capstoneDescPrefix}{" "}
                      <code className="rounded-badge border border-voxel-violet-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-voxel-violet-text">
                        {t.unitStatuses.mastered}
                      </code>
                      {t.modulePage.capstoneDescSuffix}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      openTutorDrawer({
                        mode: "grill_me",
                        moduleId: mod.id,
                        unitId: capstone.id,
                        title: capstone.title,
                      })
                    }
                    className="voxel-btn-violet px-3.5 py-2 text-xs"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    {t.modulePage.openGrillMe}
                  </button>
                </div>

                <LaunchLabButton
                  moduleId={mod.id}
                  labId={capstone.id}
                  title={capstone.title}
                  labRuntime={capstone.lab_runtime}
                />

                {capstoneRubric && (
                  <div className="rounded-control border-[1.5px] border-border-voxel bg-surface p-4 space-y-2.5">
                    <h3 className="text-xs font-heading font-extrabold uppercase tracking-wider text-voxel-violet-text">
                      {t.modulePage.rubricHeading}
                    </h3>
                    <ul className="space-y-2 text-xs text-ink-primary">
                      {capstoneRubric.pass_criteria.map((criterion, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-voxel-violet shrink-0 mt-0.5" />
                          <span>
                            <InlineMarkdown text={criterion} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {capstoneReadme && (
                  <div className="rounded-control border-[1.5px] border-border-voxel bg-surface p-4 sm:p-5">
                    <LessonMarkdown markdown={capstoneReadme} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
