import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FileUp,
  HelpCircle,
  Info,
  Layers,
  ListOrdered,
  Loader2,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  AssessmentQuestion,
  AssessmentTestType,
  CustomQuestionImportMode,
  CustomQuestionModuleSummary,
  ModuleCustomQuestionsResponse,
} from "@learnforge/shared";
import { apiClient } from "../api/client";
import { ManualQuestionForm } from "../components/custom-questions/ManualQuestionForm";
import { useI18n } from "../context/I18nContext";
import {
  buildExampleQuestionsTemplate,
  parseUploadedQuestionsJson,
} from "../lib/customQuestions";

type EditorTab = "json" | "manual";

const KIND_ICONS: Record<AssessmentQuestion["kind"], typeof Bug> = {
  spot_the_bug: Bug,
  parsons_order: ListOrdered,
  config_fix: SlidersHorizontal,
  scenario_choice: HelpCircle,
};

export function CustomQuestionsPage() {
  const { locale, t } = useI18n();
  const cq = t.customQuestionsPage;
  const [searchParams, setSearchParams] = useSearchParams();

  const [modules, setModules] = useState<CustomQuestionModuleSummary[]>([]);
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    searchParams.get("module") ?? "",
  );
  const [testType, setTestType] = useState<AssessmentTestType>(() =>
    searchParams.get("testType") === "posttest" ? "posttest" : "pretest",
  );
  const [detail, setDetail] = useState<ModuleCustomQuestionsResponse | null>(
    null,
  );
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [activeTab, setActiveTab] = useState<EditorTab>("json");
  const [jsonText, setJsonText] = useState("");
  const [importMode, setImportMode] =
    useState<CustomQuestionImportMode>("merge");
  const [dragOver, setDragOver] = useState(false);
  const [editingQuestion, setEditingQuestion] =
    useState<AssessmentQuestion | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showBaseList, setShowBaseList] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectedModuleRef = useRef(selectedModuleId);
  selectedModuleRef.current = selectedModuleId;
  const paramModule = searchParams.get("module");

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const res = await apiClient.getCustomQuestionsOverview(locale);
      setModules(res.modules);

      const currentSelected = selectedModuleRef.current;
      const matchedParam = res.modules.find((m) => m.moduleId === paramModule);
      const nextModuleId =
        matchedParam?.moduleId ??
        (res.modules.some((m) => m.moduleId === currentSelected)
          ? currentSelected
          : res.modules[0]?.moduleId ?? "");

      if (nextModuleId && nextModuleId !== currentSelected) {
        setSelectedModuleId(nextModuleId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.loadFailed);
    } finally {
      setLoadingOverview(false);
    }
  }, [locale, paramModule, cq.loadFailed]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const loadDetail = useCallback(async () => {
    if (!selectedModuleId) {
      setDetail(null);
      return;
    }
    setLoadingDetail(true);
    setConfirmClear(false);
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
  }, [loadDetail]);

  const updateSelection = (
    nextModuleId: string,
    nextTestType: AssessmentTestType,
  ) => {
    setSelectedModuleId(nextModuleId);
    setTestType(nextTestType);
    setEditingQuestion(null);
    setNotice(null);
    setError(null);
    setConfirmClear(false);
    setSearchParams(
      { module: nextModuleId, testType: nextTestType },
      { replace: true },
    );
  };

  const parsedJsonPreview = useMemo(() => {
    if (jsonText.trim().length === 0) return null;
    return parseUploadedQuestionsJson(jsonText);
  }, [jsonText]);

  const previewCollisionInfo = useMemo(() => {
    if (!parsedJsonPreview || !parsedJsonPreview.ok || !detail) {
      return { overridesGit: 0, updatesCustom: 0 };
    }
    const baseIds = new Set(detail.baseQuestions.map((b) => b.question.id));
    const customIds = new Set(detail.customQuestions.map((c) => c.questionId));
    let overridesGit = 0;
    let updatesCustom = 0;
    for (const q of parsedJsonPreview.questions) {
      if (baseIds.has(q.id)) overridesGit += 1;
      if (customIds.has(q.id)) updatesCustom += 1;
    }
    return { overridesGit, updatesCustom };
  }, [parsedJsonPreview, detail]);

  const handleReadFile = async (file: File) => {
    try {
      const text = await file.text();
      setJsonText(text);
      setActiveTab("json");
      setError(null);
      setNotice(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
    }
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleReadFile(file);
    }
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleReadFile(file);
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
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManualQuestion = async (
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
      await Promise.all([loadDetail(), loadOverview()]);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.uploadFailed);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOne = async (questionId: string) => {
    if (!selectedModuleId) return;
    setError(null);
    setNotice(null);
    try {
      await apiClient.deleteCustomQuestion(
        selectedModuleId,
        testType,
        questionId,
      );
      if (editingQuestion?.id === questionId) {
        setEditingQuestion(null);
      }
      setNotice(cq.deleteSuccess(questionId));
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.deleteFailed);
    }
  };

  const handleClearAll = async () => {
    if (!selectedModuleId) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.clearCustomQuestions(
        selectedModuleId,
        testType,
      );
      setConfirmClear(false);
      setEditingQuestion(null);
      setNotice(cq.clearSuccess(res.deletedCount));
      await Promise.all([loadDetail(), loadOverview()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : cq.deleteFailed);
    }
  };

  const handleCopyQuestionJson = async (question: AssessmentQuestion) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(question, null, 2));
      setCopiedId(question.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard API unavailable in non-secure context; ignore silently.
    }
  };

  const handleStartEdit = (question: AssessmentQuestion) => {
    setEditingQuestion(question);
    setActiveTab("manual");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const formatPromptText = (q: AssessmentQuestion) =>
    locale === "id" && q.prompt_id && q.prompt_id.trim().length > 0
      ? q.prompt_id
      : q.prompt;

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
      <div className="voxel-card p-12 flex items-center justify-center gap-2.5 text-sm font-medium text-ink-secondary">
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
  const exportCustomUrl = selectedModuleId
    ? `/api/modules/${encodeURIComponent(selectedModuleId)}/custom-questions/export?testType=${encodeURIComponent(testType)}&scope=custom`
    : "#";

  const hasMismatchWarning =
    parsedJsonPreview?.ok === true &&
    ((parsedJsonPreview.detectedModuleId &&
      parsedJsonPreview.detectedModuleId !== selectedModuleId) ||
      (parsedJsonPreview.detectedTestType &&
        parsedJsonPreview.detectedTestType !== testType));

  return (
    <div className="space-y-6 voxel-enter">
      {/* Header + Export JSON Controls */}
      <header className="voxel-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <span className="voxel-eyebrow bg-voxel-green-tint text-voxel-green-text border border-voxel-green-border">
              <FileUp className="h-3.5 w-3.5" />
              {cq.badge}
            </span>
            <h1 className="font-heading text-2xl font-extrabold text-ink-primary">
              {cq.title}
            </h1>
            <p className="text-xs text-ink-secondary leading-relaxed max-w-3xl">
              {cq.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={exportMergedUrl}
              download={`${selectedModuleId}-${testType}.json`}
              className="voxel-btn-blue px-3.5 py-2 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              {cq.exportMergedButton}
            </a>
            <a
              href={exportCustomUrl}
              download={`${selectedModuleId}-${testType}-custom.json`}
              className="voxel-btn-secondary px-3.5 py-2 text-xs"
            >
              <FileJson className="h-3.5 w-3.5 text-cube-blue" />
              {cq.exportCustomButton}
            </a>
          </div>
        </div>

        {/* Overlay Architecture Note */}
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
      </header>

      {/* Target Selector + Stats */}
      <section className="voxel-card p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          <div className="md:col-span-6">
            <label
              htmlFor="cq-module-select"
              className="block text-xs font-bold text-ink-primary mb-1.5"
            >
              {cq.moduleLabel}
            </label>
            <select
              id="cq-module-select"
              value={selectedModuleId}
              onChange={(e) => updateSelection(e.target.value, testType)}
              className="voxel-input text-xs font-semibold"
            >
              {modules.map((mod) => {
                const customTotal =
                  mod.customPretestCount + mod.customPosttestCount;
                return (
                  <option key={mod.moduleId} value={mod.moduleId}>
                    [{t.domains.short[mod.domain]}] {mod.title} ({mod.moduleId})
                    {customTotal > 0 ? ` — +${customTotal} custom` : ""}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="md:col-span-4">
            <div className="block text-xs font-bold text-ink-primary mb-1.5">
              {cq.testTypeLabel}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateSelection(selectedModuleId, "pretest")}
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
                onClick={() => updateSelection(selectedModuleId, "posttest")}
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

        {detail && (
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-ink-secondary">
                {cq.statBaseGit}
              </span>
              <span className="font-heading text-lg font-extrabold font-metric text-ink-primary">
                {detail.baseCount}
              </span>
            </div>
            <div className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint/45 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-voxel-green-text">
                {cq.statCustomOverlay}
              </span>
              <span className="font-heading text-lg font-extrabold font-metric text-voxel-green-text">
                {detail.customCount}
              </span>
            </div>
            <div className="rounded-control border-[1.5px] border-cube-blue-border bg-cube-blue-tint/45 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-cube-blue-text">
                {cq.statTotalActive}
              </span>
              <span className="font-heading text-lg font-extrabold font-metric text-cube-blue-text">
                {detail.mergedCount}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* Feedback Alerts */}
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

      {/* Upload / Authoring Workspace */}
      <section className="voxel-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-border-voxel pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("json")}
              className={`inline-flex items-center gap-2 rounded-control border-[1.5px] px-4 py-2 text-xs font-heading font-extrabold transition-all ${
                activeTab === "json"
                  ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9] shadow-[0_3px_0_var(--green-deep)]"
                  : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              {cq.tabJsonUpload}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("manual")}
              className={`inline-flex items-center gap-2 rounded-control border-[1.5px] px-4 py-2 text-xs font-heading font-extrabold transition-all ${
                activeTab === "manual"
                  ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9] shadow-[0_3px_0_var(--green-deep)]"
                  : "border-border-voxel bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-muted shadow-[0_2px_0_var(--shadow-voxel)]"
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {cq.tabManualForm}
            </button>
          </div>

          {activeTab === "json" && (
            <button
              type="button"
              onClick={() => {
                setJsonText(
                  buildExampleQuestionsTemplate(selectedModuleId, testType),
                );
                setError(null);
              }}
              className="voxel-btn-secondary px-3 py-1.5 text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 text-sunny-amber" />
              {cq.loadTemplateButton}
            </button>
          )}
        </div>

        {activeTab === "json" ? (
          <div className="space-y-4">
            {/* Drag & Drop File Upload */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`rounded-control border-2 border-dashed p-5 text-center transition-colors ${
                dragOver
                  ? "border-voxel-green bg-voxel-green-tint/40"
                  : "border-border-voxel bg-surface-subtle hover:border-cube-blue-border"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileInput}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-2">
                <span className="h-10 w-10 rounded-control bg-surface border-[1.5px] border-border-voxel shadow-[0_2px_0_var(--shadow-voxel)] flex items-center justify-center text-voxel-green">
                  <FileJson className="h-5 w-5" />
                </span>
                <div className="text-xs font-bold text-ink-primary">
                  {cq.dropzoneLabel}
                </div>
                <p className="text-[11px] text-ink-muted max-w-xl">
                  {cq.dropzoneHint}
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="voxel-btn-secondary px-3.5 py-1.5 text-xs mt-1"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {cq.chooseJsonFile}
                </button>
              </div>
            </div>

            {/* Raw JSON Editor */}
            <div>
              <label
                htmlFor="cq-json-textarea"
                className="block text-xs font-bold text-ink-primary mb-1.5"
              >
                {cq.jsonEditorLabel}
              </label>
              <textarea
                id="cq-json-textarea"
                rows={10}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                placeholder={cq.jsonEditorPlaceholder}
                className="voxel-input font-mono text-xs leading-relaxed"
              />
            </div>

            {/* Live Client-Side Validation Preview */}
            {parsedJsonPreview &&
              (parsedJsonPreview.ok ? (
                <div className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint/45 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center gap-2 font-bold text-voxel-green-text">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {cq.validationReady(parsedJsonPreview.questions.length)}
                    </span>
                  </div>
                  {previewCollisionInfo.overridesGit > 0 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-sunny-amber-text font-semibold">
                      <Info className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {cq.validationOverrideHint(
                          previewCollisionInfo.overridesGit,
                        )}
                      </span>
                    </div>
                  )}
                  {previewCollisionInfo.updatesCustom > 0 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-cube-blue-text font-semibold">
                      <Info className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {cq.validationUpdateHint(
                          previewCollisionInfo.updatesCustom,
                        )}
                      </span>
                    </div>
                  )}
                  {hasMismatchWarning && (
                    <div className="flex items-center gap-1.5 text-[11px] text-sunny-amber-text font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {cq.validationMismatchWarning(
                          parsedJsonPreview.detectedModuleId,
                          parsedJsonPreview.detectedTestType,
                        )}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  role="alert"
                  className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint p-3.5 space-y-1.5 text-xs text-lava-coral-text"
                >
                  <div className="font-heading font-extrabold">
                    {cq.validationErrorsTitle}
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
                    {parsedJsonPreview.errors.slice(0, 12).map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              ))}

            {/* Import Mode + Submit */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-ink-primary">
                  {cq.importModeLabel}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setImportMode("merge")}
                    title={cq.modeMergeDesc}
                    className={`rounded-control border-[1.5px] px-3 py-1.5 text-xs font-semibold transition-all ${
                      importMode === "merge"
                        ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                        : "border-border-voxel bg-surface-subtle text-ink-secondary hover:bg-surface-muted"
                    }`}
                  >
                    {cq.modeMerge}
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode("replace_custom")}
                    title={cq.modeReplaceDesc}
                    className={`rounded-control border-[1.5px] px-3 py-1.5 text-xs font-semibold transition-all ${
                      importMode === "replace_custom"
                        ? "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text"
                        : "border-border-voxel bg-surface-subtle text-ink-secondary hover:bg-surface-muted"
                    }`}
                  >
                    {cq.modeReplace}
                  </button>
                </div>
                <p className="text-[11px] text-ink-muted">
                  {importMode === "merge" ? cq.modeMergeDesc : cq.modeReplaceDesc}
                </p>
              </div>

              <button
                type="button"
                disabled={
                  saving || !parsedJsonPreview || !parsedJsonPreview.ok
                }
                onClick={() => void handleImportJson()}
                className="voxel-btn-primary px-5 py-2.5 text-xs shrink-0"
              >
                <Upload className="h-4 w-4" />
                {saving ? cq.uploadingButton : cq.uploadButton}
              </button>
            </div>
          </div>
        ) : (
          <ManualQuestionForm
            testType={testType}
            initialQuestion={editingQuestion}
            saving={saving}
            onCancelEdit={() => setEditingQuestion(null)}
            onSave={handleSaveManualQuestion}
          />
        )}
      </section>

      {/* Custom Overlay Questions List */}
      <section className="voxel-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-badge bg-voxel-green-tint border border-voxel-green-border flex items-center justify-center text-voxel-green-text">
              <Layers className="h-4 w-4" />
            </span>
            <h2 className="font-heading text-lg font-extrabold text-ink-primary">
              {cq.customListHeading(detail?.customQuestions.length ?? 0)}
            </h2>
          </div>

          {detail && detail.customQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className={
                confirmClear
                  ? "voxel-btn-danger px-3 py-1.5 text-xs"
                  : "voxel-btn-secondary px-3 py-1.5 text-xs hover:border-lava-coral-border hover:text-lava-coral-text"
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmClear ? cq.confirmClearAll : cq.clearAllButton}
            </button>
          )}
        </div>

        {loadingDetail && !detail ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-ink-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-voxel-green" />
            {cq.loading}
          </div>
        ) : !detail || detail.customQuestions.length === 0 ? (
          <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-6 text-center text-xs text-ink-secondary">
            {cq.customListEmpty}
          </div>
        ) : (
          <div className="space-y-3">
            {detail.customQuestions.map((item) => {
              const KindIcon = KIND_ICONS[item.question.kind];
              const isCopied = copiedId === item.questionId;
              return (
                <article
                  key={item.id}
                  className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 shadow-[0_2px_0_var(--shadow-voxel)] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-metric">
                      <span
                        className={`rounded-badge border px-2 py-0.5 font-bold ${
                          item.overridesBase
                            ? "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text"
                            : "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                        }`}
                      >
                        {item.overridesBase
                          ? cq.badgeOverridesGit
                          : cq.badgeCustom}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 font-bold text-cube-blue-text">
                        <KindIcon className="h-3 w-3" />
                        {t.assessmentKinds[item.question.kind]}
                      </span>
                      <code className="rounded-badge border border-border-voxel bg-surface px-2 py-0.5 font-semibold text-ink-primary">
                        {item.questionId}
                      </code>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item.question)}
                        className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <Pencil className="h-3 w-3" />
                        {cq.editButton}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyQuestionJson(item.question)}
                        className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {isCopied ? (
                          <Check className="h-3 w-3 text-voxel-green" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {isCopied ? t.common.copied : cq.copyJsonButton}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteOne(item.questionId)}
                        className="voxel-btn-secondary px-2.5 py-1 text-[11px] hover:border-lava-coral-border hover:bg-lava-coral-tint hover:text-lava-coral-text"
                      >
                        <Trash2 className="h-3 w-3" />
                        {cq.deleteButton}
                      </button>
                    </div>
                  </div>

                  <p className="text-sm font-semibold text-ink-primary leading-relaxed">
                    {formatPromptText(item.question)}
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

      {/* Collapsible Base Git Questions (Read-Only Reference) */}
      {detail && (
        <section className="voxel-card p-5 space-y-3">
          <button
            type="button"
            onClick={() => setShowBaseList((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 font-heading text-sm font-extrabold text-ink-primary">
              {showBaseList ? (
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
              ) : (
                <ChevronRight className="h-4 w-4 text-ink-secondary" />
              )}
              <span>{cq.baseListToggle(detail.baseQuestions.length)}</span>
            </div>
            <span className="rounded-badge border border-border-voxel bg-surface-subtle px-2 py-0.5 text-[11px] font-metric text-ink-muted">
              {cq.badgeGitReadOnly}
            </span>
          </button>

          {showBaseList && (
            <div className="space-y-3 pt-2 border-t border-border-voxel">
              <p className="text-xs text-ink-secondary">{cq.baseListNote}</p>
              <div className="space-y-2.5">
                {detail.baseQuestions.map(({ question, overridden }) => {
                  const KindIcon = KIND_ICONS[question.kind];
                  return (
                    <article
                      key={question.id}
                      className={`rounded-control border-[1.5px] p-3.5 space-y-2 ${
                        overridden
                          ? "border-sunny-amber-border bg-sunny-amber-tint/25 opacity-80"
                          : "border-border-voxel bg-surface-subtle"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-metric">
                          <span className="rounded-badge border border-border-voxel bg-surface px-2 py-0.5 font-semibold text-ink-secondary">
                            {overridden
                              ? cq.badgeOverriddenByOverlay
                              : cq.badgeGitReadOnly}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2 py-0.5 font-bold text-cube-blue-text">
                            <KindIcon className="h-3 w-3" />
                            {t.assessmentKinds[question.kind]}
                          </span>
                          <code className="rounded-badge border border-border-voxel bg-surface px-2 py-0.5 text-ink-primary">
                            {question.id}
                          </code>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleStartEdit(question)}
                          className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <Pencil className="h-3 w-3" />
                          {cq.overrideCopyButton}
                        </button>
                      </div>
                      <p className="text-xs font-semibold text-ink-primary leading-relaxed">
                        {formatPromptText(question)}
                      </p>
                      <div className="text-[11px] font-metric text-ink-muted">
                        {formatAnswerSummary(question)}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
