import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Loader2,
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
import { FeynmanGateBox } from "../components/FeynmanGateBox";
import { LaunchLabButton } from "../components/LaunchLabButton";
import { LessonMarkdown } from "../components/LessonMarkdown";
import { useWorkspaceStatus } from "../context/WorkspaceStatusContext";

const LEVEL_LABELS: Record<LabLevel, { label: string; badge: string }> = {
  under_the_hood: {
    label: "Lab 0: Under the Hood",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  },
  clean_build: {
    label: "Case 1: Clean Build",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  },
  messy_reality: {
    label: "Case 2: Messy Reality",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  },
  production_fire: {
    label: "Case 3: Production Fire",
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
};

function UnitStatusBadge({ status }: { status?: UnitStatus }) {
  if (!status) {
    return (
      <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-mono text-slate-400">
        not started
      </span>
    );
  }
  const styles: Record<UnitStatus, string> = {
    in_progress: "border-sky-500/40 bg-sky-500/15 text-sky-300",
    passed: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    skipped: "border-amber-500/40 bg-amber-500/15 text-amber-200",
    mastered: "border-violet-500/40 bg-violet-500/15 text-violet-200",
  };
  return (
    <span
      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-mono ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function ModulePage() {
  const { moduleId } = useParams<{ moduleId: string }>();
  const { openTutorDrawer, gatePassVersion } = useWorkspaceStatus();
  const [detail, setDetail] = useState<ModuleDetailResponse | null>(null);
  const [activeLessonIndex, setActiveLessonIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadModule = useCallback(async () => {
    if (!moduleId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiClient.getModuleDetail(moduleId);
      setDetail(data);
      setActiveLessonIndex(0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load module details.",
      );
    } finally {
      setLoading(false);
    }
  }, [moduleId]);

  useEffect(() => {
    void loadModule();
  }, [loadModule]);

  useEffect(() => {
    if (gatePassVersion > 0) {
      void loadModule();
    }
  }, [gatePassVersion, loadModule]);

  const progressByUnit = useMemo(() => {
    const map = new Map<string, UnitProgressItem>();
    if (!detail) return map;
    for (const row of detail.progress) {
      map.set(row.unitId, row);
    }
    return map;
  }, [detail]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400 gap-2 text-sm">
        <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
        Loading module...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/20 p-5 text-sm text-rose-200">
          {error ?? "Module not found."}
        </div>
      </div>
    );
  }

  const { module: mod, lessons, capstoneReadme, capstoneRubric } = detail;
  const pretestProgress = progressByUnit.get("pretest");
  const posttestProgress = progressByUnit.get("posttest");
  const labUnits = mod.units.filter((u) => u.type === "lab");
  const capstoneUnits = mod.units.filter((u) => u.type === "capstone");
  const activeLesson = lessons[activeLessonIndex] ?? lessons[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Module Header */}
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-sky-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Skill Map
        </Link>

        <header className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-sky-300 uppercase">
                  {mod.domain}
                </span>
                <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                  {mod.difficulty}
                </span>
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock className="h-3 w-3" />
                  ~{mod.estimated_hours}h
                </span>
                <span className="text-slate-500">{mod.id}</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-100">
                {mod.title}
              </h1>
            </div>

            <div className="text-right font-mono">
              <div className="text-2xl font-bold text-emerald-300">
                {detail.percentDone}%
              </div>
              <div className="text-[11px] text-slate-500">
                10% Feynman &bull; 40% Labs &bull; 20% Post-test &bull; 30%
                Capstone
              </div>
            </div>
          </div>

          <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all"
              style={{
                width: `${Math.min(100, Math.max(0, detail.percentDone))}%`,
              }}
            />
          </div>
        </header>
      </div>

      {/* Diagnostic Pre-test Card */}
      <section className="rounded-xl border border-sky-500/30 bg-sky-950/15 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Diagnostic Pre-test
            </h2>
            <UnitStatusBadge status={pretestProgress?.status} />
            {pretestProgress?.score !== null &&
              pretestProgress?.score !== undefined && (
                <span className="text-xs font-mono text-sky-300">
                  Best: {pretestProgress.score}%
                </span>
              )}
          </div>
          <p className="text-xs text-slate-300">
            Score{" "}
            <strong className="text-sky-200">
              &ge; {mod.pass_thresholds.pretest_skip_score}%
            </strong>{" "}
            to automatically mark basic Feynman &amp; Under-the-Hood/Clean-Build
            units as <code className="font-mono text-amber-200">skipped</code>.
          </p>
        </div>

        <Link
          to={`/modules/${encodeURIComponent(mod.id)}/assessments/pretest`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
        >
          {pretestProgress ? "Retake Pre-test" : "Start Pre-test"}
        </Link>
      </section>

      {/* Theory Lessons + Mermaid + Step-Through + Feynman Gate */}
      {lessons.length > 0 && activeLesson && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-sky-400" />
              <h2 className="text-base font-semibold text-slate-100">
                Theory &amp; Visual Mechanics
              </h2>
            </div>

            {lessons.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {lessons.map((lesson, idx) => (
                  <button
                    key={lesson.unitId}
                    type="button"
                    onClick={() => setActiveLessonIndex(idx)}
                    className={`rounded-lg px-3 py-1 text-xs border transition-colors ${
                      idx === activeLessonIndex
                        ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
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
            onGatePassed={() => {
              void loadModule();
            }}
          />
        </section>
      )}

      {/* Real-Case Labs Section */}
      {labUnits.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-semibold text-slate-100">
              Hands-On Labs (VS Code Workspace)
            </h2>
          </div>

          <div className="space-y-3">
            {labUnits.map((lab) => {
              const unitProg = progressByUnit.get(lab.id);
              const levelInfo = LEVEL_LABELS[lab.level];
              return (
                <div
                  key={lab.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-mono ${levelInfo.badge}`}
                        >
                          {levelInfo.label}
                        </span>
                        <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] font-mono text-slate-400">
                          runtime: {lab.lab_runtime}
                        </span>
                        <UnitStatusBadge status={unitProg?.status} />
                      </div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        {lab.title}
                      </h3>
                      <div className="text-[11px] font-mono text-slate-500">
                        {lab.id}
                        {unitProg?.commitSha
                          ? ` • commit ${unitProg.commitSha.slice(0, 7)}`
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
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      <Bot className="h-3.5 w-3.5 text-sky-400" />
                      Ask Tutor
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
      <section className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Interactive Practical Post-test (20% weight)
            </h2>
            <UnitStatusBadge status={posttestProgress?.status} />
            {posttestProgress?.score !== null &&
              posttestProgress?.score !== undefined && (
                <span className="text-xs font-mono text-emerald-300">
                  Best: {posttestProgress.score}%
                </span>
              )}
          </div>
          <p className="text-xs text-slate-300">
            Zero-IDE applied assessment (Spot the Bug, Parsons Order, Config
            Fix, Scenario Choice). Pass threshold:{" "}
            <strong className="text-emerald-200">
              &ge; {mod.pass_thresholds.posttest_pass_score}%
            </strong>
            .
          </p>
        </div>

        <Link
          to={`/modules/${encodeURIComponent(mod.id)}/assessments/posttest`}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
        >
          {posttestProgress ? "Retake Post-test" : "Start Post-test"}
        </Link>
      </section>

      {/* Mini Capstone + Grill Me Section */}
      {capstoneUnits.length > 0 && (
        <section className="rounded-xl border border-violet-500/30 bg-violet-950/10 p-5 sm:p-6 space-y-5">
          {capstoneUnits.map((capstone) => {
            const capProg = progressByUnit.get(capstone.id);
            return (
              <div key={capstone.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-violet-300" />
                      <h2 className="text-base font-semibold text-slate-100">
                        {capstone.title}
                      </h2>
                      <UnitStatusBadge status={capProg?.status} />
                    </div>
                    <p className="text-xs text-slate-400">
                      30% module weight &bull; Passing GitHub Actions CI unlocks
                      AI Grill Me diff review to reach{" "}
                      <code className="font-mono text-violet-300">
                        mastered
                      </code>
                      .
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3.5 py-2 text-xs font-medium text-violet-200 hover:bg-violet-500/25"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Open Grill Me Mode
                  </button>
                </div>

                <LaunchLabButton
                  moduleId={mod.id}
                  labId={capstone.id}
                  title={capstone.title}
                  labRuntime={capstone.lab_runtime}
                />

                {capstoneRubric && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/75 p-4 space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                      Acceptance Rubric Criteria
                    </h3>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {capstoneRubric.pass_criteria.map((criterion, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-violet-400 shrink-0 mt-0.5" />
                          <span>{criterion}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {capstoneReadme && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-4">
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
