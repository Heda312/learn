import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  Bug,
  CheckCircle2,
  Download,
  ExternalLink,
  FileJson,
  HelpCircle,
  Info,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  ActiveQuestionItem,
  AssessmentQuestion,
  AssessmentTestType,
  CustomQuestionImportMode,
  CustomQuestionModuleSummary,
  ModuleCustomQuestionsResponse,
} from "@learnforge/shared";
import { apiClient } from "../../api/client";
import { useI18n } from "../../context/I18nContext";
import {
  buildExampleQuestionsTemplate,
  parseUploadedQuestionsJson,
} from "../../lib/customQuestions";
import { InlineMarkdown } from "../LessonMarkdown";
import { SimpleQuestionForm } from "./SimpleQuestionForm";

interface QuestionEditorTabProps {
  selectedModuleId: string;
  testType: AssessmentTestType;
  refreshSignal: number;
  onSelectChange: (moduleId: string, testType: AssessmentTestType) => void;
}

const KIND_ICONS: Record<AssessmentQuestion["kind"], typeof Bug> = {
  spot_the_bug: Bug,
  parsons_order: ListOrdered,
  config_fix: SlidersHorizontal,
  scenario_choice: HelpCircle,
};

export function QuestionEditorTab({
  selectedModuleId,
  testType,
  refreshSignal,
  onSelectChange,
}: QuestionEditorTabProps) {
  const { locale, t } = useI18n();
  const cq = t.customQuestionsPage;
  const ce = t.curriculumEditor;

  const [modules, setModules] = useState<CustomQuestionModuleSummary[]>([]);
  const [detail, setDetail] = useState<ModuleCustomQuestionsResponse | null>(
    null,
  );
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] =
    useState<AssessmentQuestion | null>(null);
  const [showJsonPanel, setShowJsonPanel] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [importMode, setImportMode] =
    useState<CustomQuestionImportMode>("merge");

  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const res = await apiClient.getCustomQuestionsOverview(locale);
      setModules(res.modules);
      if (
        res.modules.length > 0 &&
        !res.modules.some((m) => m.moduleId === selectedModuleId)
      ) {
        const firstId = res.modules[0]?.moduleId;
        if (firstId) {
          onSelectChange(firstId, testType);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.loadFailed);
    } finally {
      setLoadingOverview(false);
    }
  }, [locale, selectedModuleId, testType, onSelectChange, cq.loadFailed]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshSignal]);

  const loadDetail = useCallback(async () => {
    if (!selectedModuleId) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    setConfirmReset(false);
    try {
      const res = await apiClient.getModuleCustomQuestions(
        selectedModuleId,
        testType,
      );
      setDetail(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.loadFailed);
    } finally {
      setLoadingDetail(false);
    }
  }, [selectedModuleId, testType, cq.loadFailed]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail, refreshSignal]);

  const parsedJsonPreview = useMemo(() => {
    if (jsonText.trim().length === 0) return null;
    return parseUploadedQuestionsJson(jsonText);
  }, [jsonText]);

  const handleSaveQuestion = async (
    question: AssessmentQuestion,
  ): Promise<boolean> => {
    if (!selectedModuleId) return false;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.importCustomQuestions(selectedModuleId, {
        testType,
        mode: "merge",
        questions: [question],
      });
      setNotice(
        cq.uploadSuccess(
          res.importedCount,
          res.createdCount,
          res.updatedCount,
          res.replacedCount,
        ),
      );
      setEditingQuestion(null);
      setFormOpen(false);
      await Promise.all([loadDetail(), loadOverview()]);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleImportJson = async () => {
    if (!selectedModuleId || !parsedJsonPreview || !parsedJsonPreview.ok) {
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.importCustomQuestions(selectedModuleId, {
        testType,
        mode: importMode,
        questions: parsedJsonPreview.questions,
      });
      setNotice(
        cq.uploadSuccess(
          res.importedCount,
          res.createdCount,
          res.updatedCount,
          res.replacedCount,
        ),
      );
      setJsonText("");
      setShowJsonPanel(false);
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleMoveQuestion = async (index: number, delta: -1 | 1) => {
    if (!selectedModuleId || !detail) return;
    const list = detail.activeQuestions;
    const target = index + delta;
    if (target < 0 || target >= list.length) return;

    const orderedIds = list.map((item) => item.question.id);
    const current = orderedIds[index];
    const swap = orderedIds[target];
    if (!current || !swap) return;
    orderedIds[index] = swap;
    orderedIds[target] = current;

    setReordering(true);
    setError(null);
    try {
      await apiClient.reorderCustomQuestions(selectedModuleId, {
        testType,
        orderedQuestionIds: orderedIds,
      });
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
    } finally {
      setReordering(false);
    }
  };

  const handleDeleteOrHide = async (item: ActiveQuestionItem) => {
    if (!selectedModuleId) return;
    setError(null);
    setNotice(null);
    try {
      await apiClient.deleteCustomQuestion(
        selectedModuleId,
        testType,
        item.question.id,
        { hideBase: item.source !== "custom" },
      );
      if (editingQuestion?.id === item.question.id) {
        setEditingQuestion(null);
        setFormOpen(false);
      }
      setNotice(cq.deleteSuccess(item.question.id));
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.deleteFailed);
    }
  };

  const handleRevertOverride = async (questionId: string) => {
    if (!selectedModuleId) return;
    setError(null);
    setNotice(null);
    try {
      await apiClient.deleteCustomQuestion(
        selectedModuleId,
        testType,
        questionId,
        { hideBase: false },
      );
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.deleteFailed);
    }
  };

  const handleResetAll = async () => {
    if (!selectedModuleId) return;
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.clearCustomQuestions(
        selectedModuleId,
        testType,
      );
      setConfirmReset(false);
      setEditingQuestion(null);
      setFormOpen(false);
      setNotice(cq.clearSuccess(res.deletedCount));
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.deleteFailed);
    }
  };

  const handleFileInput = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      setJsonText(await file.text());
      setShowJsonPanel(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
    }
  };

  const formatAnswerSummary = (q: AssessmentQuestion): string => {
    switch (q.kind) {
      case "spot_the_bug":
        return cq.answerSummaryBug(q.correct_lines.join(", "));
      case "parsons_order":
        return cq.answerSummaryOrder(q.items.length);
      case "config_fix":
        return cq.answerSummaryConfig(q.accepted_patterns.length);
      case "scenario_choice":
        return cq.answerSummaryScenario(q.correct_option_id);
    }
  };

  if (loadingOverview && modules.length === 0) {
    return (
      <div className="voxel-card p-10 flex items-center justify-center gap-2 text-sm text-ink-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
        {cq.loading}
      </div>
    );
  }

  if (modules.length === 0) {
    return (
      <div className="voxel-card p-8 text-center text-sm text-ink-secondary">
        {cq.noModules}
      </div>
    );
  }

  const exportMergedUrl = selectedModuleId
    ? `/api/modules/${encodeURIComponent(selectedModuleId)}/custom-questions/export?testType=${encodeURIComponent(testType)}&scope=merged`
    : "#";

  const activeQuestions = detail?.activeQuestions ?? [];

  return (
    <div className="space-y-5">
      {/* Target Module & Test Selector */}
      <section className="voxel-card p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-6">
            <label
              htmlFor="qe-module-select"
              className="block text-xs font-bold text-ink-primary mb-1.5"
            >
              {cq.moduleLabel}
            </label>
            <select
              id="qe-module-select"
              value={selectedModuleId}
              onChange={(e) => {
                setFormOpen(false);
                setEditingQuestion(null);
                onSelectChange(e.target.value, testType);
              }}
              className="voxel-input text-xs font-semibold"
            >
              {modules.map((mod) => (
                <option key={mod.moduleId} value={mod.moduleId}>
                  [{t.domains.short[mod.domain]}] {mod.title} ({mod.moduleId})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <div className="block text-xs font-bold text-ink-primary mb-1.5">
              {cq.testTypeLabel}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingQuestion(null);
                  onSelectChange(selectedModuleId, "pretest");
                }}
                className={`rounded-control border-[1.5px] px-3 py-2 text-xs font-bold transition-all ${
                  testType === "pretest"
                    ? "border-cube-blue-border bg-cube-blue-tint text-cube-blue-text shadow-[0_2px_0_var(--cube-blue-border)]"
                    : "border-border-voxel bg-surface-subtle text-ink-secondary hover:bg-surface-muted"
                }`}
              >
                {cq.pretestOption}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingQuestion(null);
                  onSelectChange(selectedModuleId, "posttest");
                }}
                className={`rounded-control border-[1.5px] px-3 py-2 text-xs font-bold transition-all ${
                  testType === "posttest"
                    ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                    : "border-border-voxel bg-surface-subtle text-ink-secondary hover:bg-surface-muted"
                }`}
              >
                {cq.posttestOption}
              </button>
            </div>
          </div>

          <div className="md:col-span-2 flex md:justify-end">
            <Link
              to={`/modules/${encodeURIComponent(selectedModuleId)}/assessments/${testType}`}
              className="voxel-btn-secondary w-full md:w-auto px-3 py-2 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5 text-voxel-green" />
              {cq.openTestButton}
            </Link>
          </div>
        </div>

        {/* Clean Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-border-voxel">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingQuestion(null);
                setFormOpen(true);
                setShowJsonPanel(false);
              }}
              className="voxel-btn-primary px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              {ce.addQuestionButton}
            </button>

            <button
              type="button"
              onClick={() => setShowJsonPanel((prev) => !prev)}
              className="voxel-btn-secondary px-3 py-2 text-xs"
            >
              <FileJson className="h-3.5 w-3.5 text-cube-blue" />
              {ce.importJsonToggle}
            </button>

            <a
              href={exportMergedUrl}
              download={`${selectedModuleId}-${testType}.json`}
              className="voxel-btn-secondary px-3 py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5 text-voxel-green" />
              {ce.exportJsonButton}
            </a>
          </div>

          {detail && detail.hasAnyOverlay && detail.baseCount > 0 && (
            <button
              type="button"
              onClick={() => void handleResetAll()}
              className={
                confirmReset
                  ? "voxel-btn-danger px-3 py-2 text-xs"
                  : "voxel-btn-secondary px-3 py-2 text-xs hover:border-lava-coral-border hover:text-lava-coral-text"
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {confirmReset
                ? ce.confirmResetQuestionsGit
                : ce.resetQuestionsGitButton}
            </button>
          )}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint px-4 py-3 text-xs font-medium text-lava-coral-text"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint px-4 py-3 text-xs font-semibold text-voxel-green-text flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Collapsible Secondary JSON Import Panel */}
      {showJsonPanel && (
        <section className="voxel-card p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-heading font-extrabold text-ink-primary">
              {cq.tabJsonUpload}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileInput(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="voxel-btn-secondary px-2.5 py-1.5 text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                {cq.chooseJsonFile}
              </button>
              <button
                type="button"
                onClick={() =>
                  setJsonText(
                    buildExampleQuestionsTemplate(selectedModuleId, testType),
                  )
                }
                className="voxel-btn-secondary px-2.5 py-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5 text-sunny-amber" />
                {cq.loadTemplateButton}
              </button>
            </div>
          </div>

          <textarea
            rows={7}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            placeholder={cq.jsonEditorPlaceholder}
            className="voxel-input font-mono text-xs"
          />

          {parsedJsonPreview &&
            (parsedJsonPreview.ok ? (
              <div className="rounded-control border border-voxel-green-border bg-voxel-green-tint/45 px-3 py-2 text-xs font-semibold text-voxel-green-text">
                {cq.validationReady(parsedJsonPreview.questions.length)}
              </div>
            ) : (
              <div className="rounded-control border border-lava-coral-border bg-lava-coral-tint px-3 py-2 text-xs text-lava-coral-text space-y-0.5">
                {parsedJsonPreview.errors.slice(0, 6).map((err, idx) => (
                  <div key={idx} className="font-mono text-[11px]">
                    {err}
                  </div>
                ))}
              </div>
            ))}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setImportMode("merge")}
                className={`rounded-control border-[1.5px] px-3 py-1.5 text-xs font-semibold ${
                  importMode === "merge"
                    ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                    : "border-border-voxel bg-surface-subtle text-ink-secondary"
                }`}
              >
                {cq.modeMerge}
              </button>
              <button
                type="button"
                onClick={() => setImportMode("replace_custom")}
                className={`rounded-control border-[1.5px] px-3 py-1.5 text-xs font-semibold ${
                  importMode === "replace_custom"
                    ? "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text"
                    : "border-border-voxel bg-surface-subtle text-ink-secondary"
                }`}
              >
                {cq.modeReplace}
              </button>
            </div>

            <button
              type="button"
              disabled={saving || !parsedJsonPreview || !parsedJsonPreview.ok}
              onClick={() => void handleImportJson()}
              className="voxel-btn-primary px-4 py-2 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              {saving ? cq.uploadingButton : cq.uploadButton}
            </button>
          </div>
        </section>
      )}

      {/* Inline Simple Question Form */}
      {formOpen && (
        <SimpleQuestionForm
          testType={testType}
          initialQuestion={editingQuestion}
          saving={saving}
          onCancel={() => {
            setFormOpen(false);
            setEditingQuestion(null);
          }}
          onSave={handleSaveQuestion}
        />
      )}

      {/* Direct List of ALL Active Questions */}
      <section className="voxel-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-extrabold text-ink-primary">
            {ce.activeQuestionsHeading(activeQuestions.length)}
          </h2>
          <span className="text-[11px] font-metric text-ink-muted">
            {ce.englishOnlyHint}
          </span>
        </div>

        {detail && detail.hiddenBaseIds.length > 0 && (
          <div className="rounded-control border border-sunny-amber-border bg-sunny-amber-tint/45 px-3.5 py-2.5 text-xs text-sunny-amber-text flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0" />
            <span>{ce.hiddenGitNotice(detail.hiddenBaseIds.length)}</span>
          </div>
        )}

        {loadingDetail && !detail ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
            {cq.loading}
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeQuestions.map((item, idx) => {
              const KindIcon = KIND_ICONS[item.question.kind];
              const sourceBadge =
                item.source === "git"
                  ? {
                      label: ce.sourceGit,
                      cls: "border-border-voxel bg-surface text-ink-secondary",
                    }
                  : item.source === "git_override"
                    ? {
                        label: ce.sourceEdited,
                        cls: "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text",
                      }
                    : {
                        label: ce.sourceCustom,
                        cls: "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text",
                      };

              return (
                <article
                  key={item.question.id}
                  className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3.5 sm:p-4 shadow-[0_2px_0_var(--shadow-voxel)] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-metric">
                      <span className="h-5 min-w-[24px] px-1.5 rounded-badge border border-border-voxel bg-surface text-ink-primary font-extrabold inline-flex items-center justify-center">
                        #{idx + 1}
                      </span>
                      <span
                        className={`rounded-badge border px-2 py-0.5 font-bold ${sourceBadge.cls}`}
                      >
                        {sourceBadge.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 font-bold text-cube-blue-text">
                        <KindIcon className="h-3 w-3" />
                        {t.assessmentKinds[item.question.kind]}
                      </span>
                      <code className="rounded-badge border border-border-voxel bg-surface px-1.5 py-0.5 text-ink-muted">
                        {item.question.id}
                      </code>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={reordering || idx === 0}
                        onClick={() => void handleMoveQuestion(idx, -1)}
                        className="voxel-btn-secondary p-1.5"
                        aria-label={ce.moveUpAria}
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          reordering || idx === activeQuestions.length - 1
                        }
                        onClick={() => void handleMoveQuestion(idx, 1)}
                        className="voxel-btn-secondary p-1.5"
                        aria-label={ce.moveDownAria}
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestion(item.question);
                          setFormOpen(true);
                          setShowJsonPanel(false);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <Pencil className="h-3 w-3" />
                        {cq.editButton}
                      </button>
                      {item.source === "git_override" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleRevertOverride(item.question.id)
                          }
                          className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {ce.revertGitButton}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={activeQuestions.length <= 1}
                        onClick={() => void handleDeleteOrHide(item)}
                        className="voxel-btn-secondary px-2.5 py-1 text-[11px] hover:border-lava-coral-border hover:bg-lava-coral-tint hover:text-lava-coral-text"
                      >
                        <Trash2 className="h-3 w-3" />
                        {ce.hideGitButton}
                      </button>
                    </div>
                  </div>

                  <p className="text-sm font-semibold text-ink-primary leading-relaxed">
                    <InlineMarkdown
                      text={
                        locale === "id" && item.question.prompt_id
                          ? item.question.prompt_id
                          : item.question.prompt
                      }
                    />
                  </p>
                  <div className="text-[11px] font-metric text-ink-muted">
                    {formatAnswerSummary(item.question)}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
