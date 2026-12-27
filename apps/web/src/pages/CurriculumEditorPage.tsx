import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookOpen, ClipboardList, Database, Wrench } from "lucide-react";
import type { AssessmentTestType } from "@learnforge/shared";
import { ModuleEditorTab } from "../components/curriculum-editor/ModuleEditorTab";
import { QuestionEditorTab } from "../components/curriculum-editor/QuestionEditorTab";
import { useI18n } from "../context/I18nContext";

type EditorSectionTab = "modules" | "questions";

interface CurriculumEditorPageProps {
  defaultTab?: EditorSectionTab;
}

export function CurriculumEditorPage({
  defaultTab = "modules",
}: CurriculumEditorPageProps) {
  const { t } = useI18n();
  const ce = t.curriculumEditor;
  const cq = t.customQuestionsPage;

  const [searchParams, setSearchParams] = useSearchParams();
  const [refreshSignal, setRefreshSignal] = useState(0);

  const paramTab = searchParams.get("tab");
  const activeTab: EditorSectionTab =
    paramTab === "modules" || paramTab === "questions" ? paramTab : defaultTab;

  const selectedModuleId = searchParams.get("module") ?? "";
  const testType: AssessmentTestType =
    searchParams.get("testType") === "posttest" ? "posttest" : "pretest";

  const updateParams = useCallback(
    (next: {
      tab?: EditorSectionTab;
      module?: string;
      testType?: AssessmentTestType;
    }) => {
      const merged = new URLSearchParams(searchParams);
      if (next.tab) merged.set("tab", next.tab);
      if (next.module !== undefined) {
        if (next.module) merged.set("module", next.module);
        else merged.delete("module");
      }
      if (next.testType) merged.set("testType", next.testType);
      setSearchParams(merged, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  return (
    <div className="space-y-6 voxel-enter">
      {/* Header */}
      <header className="voxel-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <span className="voxel-eyebrow bg-voxel-green-tint text-voxel-green-text border border-voxel-green-border">
              <Wrench className="h-3.5 w-3.5" />
              {ce.badge}
            </span>
            <h1 className="font-heading text-2xl font-extrabold text-ink-primary">
              {ce.title}
            </h1>
            <p className="text-xs text-ink-secondary leading-relaxed max-w-3xl">
              {ce.subtitle}
            </p>
          </div>
        </div>

        {/* Overlay Info Note */}
        <div className="rounded-control border-[1.5px] border-cube-blue-border bg-cube-blue-tint/45 px-4 py-3 flex items-start gap-3">
          <Database className="h-4 w-4 text-cube-blue-text shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-xs">
            <div className="font-heading font-extrabold text-cube-blue-text">
              {cq.overlayNoteTitle}
            </div>
            <p className="text-ink-secondary leading-relaxed">
              {cq.overlayNoteBody}
            </p>
          </div>
        </div>

        {/* Unified 2-Tab Switcher */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => updateParams({ tab: "modules" })}
            className={`inline-flex items-center gap-2 rounded-control border-[1.5px] px-4 py-2 text-xs font-heading font-extrabold transition-all ${
              activeTab === "modules"
                ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9] shadow-[0_3px_0_var(--green-deep)]"
                : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            {ce.tabModules}
          </button>

          <button
            type="button"
            onClick={() => updateParams({ tab: "questions" })}
            className={`inline-flex items-center gap-2 rounded-control border-[1.5px] px-4 py-2 text-xs font-heading font-extrabold transition-all ${
              activeTab === "questions"
                ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9] shadow-[0_3px_0_var(--green-deep)]"
                : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            {ce.tabQuestions}
          </button>
        </div>
      </header>

      {activeTab === "modules" ? (
        <ModuleEditorTab
          selectedModuleId={selectedModuleId}
          onSelectModule={(moduleId) => updateParams({ module: moduleId })}
          onSwitchToQuestions={(moduleId) =>
            updateParams({ tab: "questions", module: moduleId, testType: "pretest" })
          }
          onCurriculumMutated={() => setRefreshSignal((prev) => prev + 1)}
        />
      ) : (
        <QuestionEditorTab
          selectedModuleId={selectedModuleId}
          testType={testType}
          refreshSignal={refreshSignal}
          onSelectChange={(moduleId, nextType) =>
            updateParams({ module: moduleId, testType: nextType })
          }
        />
      )}
    </div>
  );
}
