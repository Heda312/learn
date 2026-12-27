import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bug,
  CheckCircle2,
  HelpCircle,
  ListOrdered,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  AssessmentQuestionSchema,
  type AssessmentQuestion,
  type AssessmentTestType,
  type Locale,
} from "@learnforge/shared";
import { useI18n } from "../../context/I18nContext";
import { toggleSelectedLine } from "../../lib/assessmentState";

type QuestionKind = AssessmentQuestion["kind"];

interface SimpleItem {
  id: string;
  text: string;
  text_id: string;
}

interface SimpleQuestionFormProps {
  testType: AssessmentTestType;
  initialQuestion: AssessmentQuestion | null;
  saving: boolean;
  onCancel: () => void;
  onSave: (question: AssessmentQuestion) => Promise<boolean>;
}

const KIND_META: Array<{ kind: QuestionKind; Icon: typeof Bug }> = [
  { kind: "spot_the_bug", Icon: Bug },
  { kind: "parsons_order", Icon: ListOrdered },
  { kind: "config_fix", Icon: SlidersHorizontal },
  { kind: "scenario_choice", Icon: HelpCircle },
];

function makeNextStepId(existing: ReadonlyArray<SimpleItem>): string {
  const used = new Set(existing.map((item) => item.id));
  let idx = existing.length + 1;
  while (used.has(`s${idx}`)) {
    idx += 1;
  }
  return `s${idx}`;
}

function makeNextOptionId(existing: ReadonlyArray<SimpleItem>): string {
  const used = new Set(existing.map((item) => item.id));
  for (let i = 0; i < 26; i += 1) {
    const candidate = `opt-${String.fromCharCode(97 + i)}`;
    if (!used.has(candidate)) return candidate;
  }
  let n = existing.length + 1;
  while (used.has(`opt-${n}`)) {
    n += 1;
  }
  return `opt-${n}`;
}

function makeDefaultQuestionId(testType: AssessmentTestType): string {
  const shortTs = Math.floor(Date.now() / 1000)
    .toString(36)
    .slice(-5);
  return `q-${testType}-${shortTs}`;
}

export function SimpleQuestionForm({
  testType,
  initialQuestion,
  saving,
  onCancel,
  onSave,
}: SimpleQuestionFormProps) {
  const { locale, t } = useI18n();
  const cq = t.customQuestionsPage;
  const ce = t.curriculumEditor;
  const isEditing = initialQuestion !== null;

  const [contentLang, setContentLang] = useState<Locale>(locale);
  useEffect(() => {
    setContentLang(locale);
  }, [locale]);

  const [questionId, setQuestionId] = useState<string>(() =>
    initialQuestion ? initialQuestion.id : makeDefaultQuestionId(testType),
  );
  const [kind, setKind] = useState<QuestionKind>(
    initialQuestion?.kind ?? "scenario_choice",
  );
  const [prompt, setPrompt] = useState<string>(initialQuestion?.prompt ?? "");
  const [promptId, setPromptId] = useState<string>(
    initialQuestion?.prompt_id ?? "",
  );
  const [explanation, setExplanation] = useState<string>(
    initialQuestion?.explanation ?? "",
  );
  const [explanationId, setExplanationId] = useState<string>(
    initialQuestion?.explanation_id ?? "",
  );

  // spot_the_bug
  const [language, setLanguage] = useState<string>("javascript");
  const [code, setCode] = useState<string>(
    "function computeSize(body) {\n  return body.length;\n}",
  );
  const [correctLines, setCorrectLines] = useState<number[]>([2]);

  // parsons_order
  const [parsonsItems, setParsonsItems] = useState<SimpleItem[]>([
    { id: "s1", text: "", text_id: "" },
    { id: "s2", text: "", text_id: "" },
    { id: "s3", text: "", text_id: "" },
  ]);

  // config_fix
  const [templateWithBlank, setTemplateWithBlank] = useState<string>(
    "proxy_read_timeout ____;",
  );
  const [patternsText, setPatternsText] = useState<string>("^30s$");
  const [regexTestInput, setRegexTestInput] = useState<string>("");

  // scenario_choice
  const [options, setOptions] = useState<SimpleItem[]>([
    { id: "opt-a", text: "", text_id: "" },
    { id: "opt-b", text: "", text_id: "" },
    { id: "opt-c", text: "", text_id: "" },
  ]);
  const [correctOptionId, setCorrectOptionId] = useState<string>("opt-a");

  const [formErrors, setFormErrors] = useState<string[]>([]);

  useEffect(() => {
    setFormErrors([]);
    if (!initialQuestion) {
      setQuestionId(makeDefaultQuestionId(testType));
      setKind("scenario_choice");
      setPrompt("");
      setPromptId("");
      setExplanation("");
      setExplanationId("");
      setLanguage("javascript");
      setCode("function computeSize(body) {\n  return body.length;\n}");
      setCorrectLines([2]);
      setParsonsItems([
        { id: "s1", text: "", text_id: "" },
        { id: "s2", text: "", text_id: "" },
        { id: "s3", text: "", text_id: "" },
      ]);
      setTemplateWithBlank("proxy_read_timeout ____;");
      setPatternsText("^30s$");
      setOptions([
        { id: "opt-a", text: "", text_id: "" },
        { id: "opt-b", text: "", text_id: "" },
        { id: "opt-c", text: "", text_id: "" },
      ]);
      setCorrectOptionId("opt-a");
      return;
    }

    setQuestionId(initialQuestion.id);
    setKind(initialQuestion.kind);
    setPrompt(initialQuestion.prompt);
    setPromptId(initialQuestion.prompt_id ?? "");
    setExplanation(initialQuestion.explanation);
    setExplanationId(initialQuestion.explanation_id ?? "");

    switch (initialQuestion.kind) {
      case "spot_the_bug":
        setLanguage(initialQuestion.language);
        setCode(initialQuestion.code);
        setCorrectLines([...initialQuestion.correct_lines].sort((a, b) => a - b));
        break;
      case "parsons_order": {
        const byId = new Map(initialQuestion.items.map((item) => [item.id, item]));
        const ordered: SimpleItem[] = [];
        for (const id of initialQuestion.correct_order) {
          const item = byId.get(id);
          if (item) {
            ordered.push({
              id: item.id,
              text: item.text,
              text_id: item.text_id ?? "",
            });
          }
        }
        setParsonsItems(
          ordered.length >= 2
            ? ordered
            : initialQuestion.items.map((i) => ({
                id: i.id,
                text: i.text,
                text_id: i.text_id ?? "",
              })),
        );
        break;
      }
      case "config_fix":
        setTemplateWithBlank(initialQuestion.template_with_blank);
        setPatternsText(initialQuestion.accepted_patterns.join("\n"));
        break;
      case "scenario_choice":
        setOptions(
          initialQuestion.options.map((o) => ({
            id: o.id,
            text: o.text,
            text_id: o.text_id ?? "",
          })),
        );
        setCorrectOptionId(initialQuestion.correct_option_id);
        break;
    }
  }, [initialQuestion, testType]);

  const codeLines = useMemo(() => code.split(/\r?\n/), [code]);

  const regexCheck = useMemo(() => {
    const patterns = patternsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (patterns.length === 0) return { valid: false, matched: false };
    try {
      const compiled = patterns.map((p) => new RegExp(p));
      const trimmedInput = regexTestInput.trim();
      const matched =
        trimmedInput.length > 0 && compiled.some((re) => re.test(trimmedInput));
      return { valid: true, matched };
    } catch {
      return { valid: false, matched: false };
    }
  }, [patternsText, regexTestInput]);

  const moveParsonsItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= parsonsItems.length) return;
    setParsonsItems((prev) => {
      const copy = [...prev];
      const current = copy[index];
      const swap = copy[target];
      if (!current || !swap) return prev;
      copy[index] = swap;
      copy[target] = current;
      return copy;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormErrors([]);

    const trimmedId = questionId.trim();
    const trimmedPromptEn = prompt.trim();
    const trimmedPromptId = promptId.trim();
    const finalPromptEn = trimmedPromptEn || trimmedPromptId;

    const trimmedExpEn = explanation.trim();
    const trimmedExpId = explanationId.trim();
    const finalExpEn = trimmedExpEn || trimmedExpId;

    let candidate: unknown;
    switch (kind) {
      case "spot_the_bug": {
        const lineCount = code.split(/\r?\n/).length;
        const validLines = correctLines
          .filter((n) => n >= 1 && n <= lineCount)
          .sort((a, b) => a - b);
        candidate = {
          id: trimmedId,
          kind: "spot_the_bug",
          prompt: finalPromptEn,
          ...(trimmedPromptId.length > 0 ? { prompt_id: trimmedPromptId } : {}),
          language: language.trim() || "text",
          code,
          correct_lines: validLines,
          explanation: finalExpEn,
          ...(trimmedExpId.length > 0
            ? { explanation_id: trimmedExpId }
            : {}),
        };
        break;
      }
      case "parsons_order": {
        const cleaned = parsonsItems.map((item) => {
          const en = item.text.trim();
          const id = item.text_id.trim();
          return {
            id: item.id.trim(),
            text: en || id,
            ...(id.length > 0 ? { text_id: id } : {}),
          };
        });
        candidate = {
          id: trimmedId,
          kind: "parsons_order",
          prompt: finalPromptEn,
          ...(trimmedPromptId.length > 0 ? { prompt_id: trimmedPromptId } : {}),
          items: cleaned,
          correct_order: cleaned.map((item) => item.id),
          explanation: finalExpEn,
          ...(trimmedExpId.length > 0
            ? { explanation_id: trimmedExpId }
            : {}),
        };
        break;
      }
      case "config_fix": {
        const patterns = patternsText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0);
        candidate = {
          id: trimmedId,
          kind: "config_fix",
          prompt: finalPromptEn,
          ...(trimmedPromptId.length > 0 ? { prompt_id: trimmedPromptId } : {}),
          template_with_blank: templateWithBlank,
          accepted_patterns: patterns,
          explanation: finalExpEn,
          ...(trimmedExpId.length > 0
            ? { explanation_id: trimmedExpId }
            : {}),
        };
        break;
      }
      case "scenario_choice": {
        const cleaned = options.map((opt) => {
          const en = opt.text.trim();
          const id = opt.text_id.trim();
          return {
            id: opt.id.trim(),
            text: en || id,
            ...(id.length > 0 ? { text_id: id } : {}),
          };
        });
        candidate = {
          id: trimmedId,
          kind: "scenario_choice",
          prompt: finalPromptEn,
          ...(trimmedPromptId.length > 0 ? { prompt_id: trimmedPromptId } : {}),
          options: cleaned,
          correct_option_id: correctOptionId,
          explanation: finalExpEn,
          ...(trimmedExpId.length > 0
            ? { explanation_id: trimmedExpId }
            : {}),
        };
        break;
      }
    }

    const parsed = AssessmentQuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      setFormErrors(
        parsed.error.issues.map((issue) =>
          issue.path.length > 0
            ? `${issue.path.join(".")}: ${issue.message}`
            : issue.message,
        ),
      );
      return;
    }

    await onSave(parsed.data);
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="rounded-card border-[1.5px] border-voxel-green-border bg-surface-subtle p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-voxel pb-3">
        <div>
          <h3 className="font-heading text-base font-extrabold text-ink-primary">
            {isEditing
              ? cq.formEditingBanner(initialQuestion.id)
              : ce.addQuestionButton}
          </h3>
          <p className="text-[11px] text-ink-muted">{ce.englishOnlyHint}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5">
            <span className="text-[10px] font-metric font-bold uppercase text-ink-muted">
              {ce.contentLanguageLabel}:
            </span>
            <div className="voxel-pill-group text-[11px] font-metric font-bold uppercase">
              {(["id", "en"] as const).map((langOpt) => (
                <button
                  key={langOpt}
                  type="button"
                  onClick={() => setContentLang(langOpt)}
                  className={`rounded-[5px] px-2 py-0.5 transition-colors ${
                    contentLang === langOpt
                      ? "bg-voxel-green text-[#FFFDF9]"
                      : "text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {langOpt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="voxel-btn-secondary px-2.5 py-1 text-xs"
          >
            <X className="h-3.5 w-3.5" />
            {t.common.cancel}
          </button>
        </div>
      </div>

      {formErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint p-3 space-y-1 text-xs text-lava-coral-text"
        >
          <div className="font-heading font-extrabold">
            {cq.validationErrorsTitle}
          </div>
          <ul className="list-disc pl-4 space-y-0.5 font-mono text-[11px]">
            {formErrors.map((err, idx) => (
              <li key={idx}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Question ID + Kind */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5">
          <label
            htmlFor="sq-id"
            className="block text-xs font-bold text-ink-primary mb-1"
          >
            {cq.formQuestionIdLabel}
          </label>
          <input
            id="sq-id"
            type="text"
            value={questionId}
            disabled={isEditing}
            onChange={(e) => setQuestionId(e.target.value)}
            placeholder={cq.formQuestionIdPlaceholder}
            className="voxel-input font-mono text-xs disabled:opacity-65"
          />
        </div>

        <div className="md:col-span-7">
          <div className="block text-xs font-bold text-ink-primary mb-1">
            {cq.formKindLabel}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {KIND_META.map(({ kind: optionKind, Icon }) => {
              const active = kind === optionKind;
              return (
                <button
                  key={optionKind}
                  type="button"
                  onClick={() => setKind(optionKind)}
                  className={`flex items-center justify-center gap-1.5 rounded-control border-[1.5px] px-2 py-2 text-[11px] font-bold transition-all ${
                    active
                      ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                      : "border-border-voxel bg-surface text-ink-secondary hover:bg-surface-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {t.assessmentKinds[optionKind]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Prompt (ID / EN) */}
      <div>
        <label
          htmlFor="sq-prompt"
          className="block text-xs font-bold text-ink-primary mb-1"
        >
          {contentLang === "id"
            ? "Pertanyaan / Prompt (ID — istilah teknis tetap English)"
            : "Prompt (English)"}
        </label>
        <textarea
          id="sq-prompt"
          rows={2}
          value={contentLang === "id" ? (promptId || prompt) : prompt}
          onChange={(e) => {
            if (contentLang === "id") setPromptId(e.target.value);
            else setPrompt(e.target.value);
          }}
          placeholder={
            contentLang === "id"
              ? "Tulis pertanyaan atau skenario dalam Bahasa Indonesia (istilah teknis tetap English)..."
              : "Write the problem statement or scenario in English..."
          }
          className="voxel-input text-xs"
        />
      </div>

      {/* Kind-specific section */}
      {kind === "spot_the_bug" && (
        <div className="space-y-3 rounded-control border-[1.5px] border-border-voxel bg-surface p-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="sq-lang"
                className="block text-xs font-bold text-ink-primary mb-1"
              >
                {cq.formLanguageLabel}
              </label>
              <input
                id="sq-lang"
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="voxel-input font-mono text-xs"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="sq-code"
              className="block text-xs font-bold text-ink-primary mb-1"
            >
              {cq.formCodeLabel}
            </label>
            <textarea
              id="sq-code"
              rows={5}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="voxel-input font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink-secondary">
                {cq.formCodeLinesHint}
              </span>
              <span className="font-metric text-[11px] font-bold text-lava-coral-text">
                {correctLines.length > 0
                  ? cq.formSelectedBugLines(correctLines.join(", "))
                  : cq.formNoBugLines}
              </span>
            </div>

            <div className="voxel-console p-2 text-xs overflow-x-auto space-y-0.5">
              {codeLines.map((lineText, idx) => {
                const lineNum = idx + 1;
                const selected = correctLines.includes(lineNum);
                return (
                  <button
                    key={lineNum}
                    type="button"
                    onClick={() =>
                      setCorrectLines((prev) => toggleSelectedLine(prev, lineNum))
                    }
                    className={`w-full flex items-start gap-3 px-2 py-1 rounded text-left transition-colors ${
                      selected
                        ? "bg-lava-coral/25 text-[#FFFDF9] ring-1 ring-lava-coral"
                        : "hover:bg-white/10 text-console-text"
                    }`}
                  >
                    <span className="w-6 text-right opacity-60 select-none shrink-0">
                      {lineNum}
                    </span>
                    <span className="whitespace-pre font-mono">
                      {lineText || " "}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {kind === "parsons_order" && (
        <div className="space-y-2.5 rounded-control border-[1.5px] border-border-voxel bg-surface p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-secondary">
              {cq.formParsonsHint}
            </span>
            <button
              type="button"
              onClick={() =>
                setParsonsItems((prev) => [
                  ...prev,
                  { id: makeNextStepId(prev), text: "", text_id: "" },
                ])
              }
              className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
            >
              <Plus className="h-3 w-3" />
              {cq.formAddStep}
            </button>
          </div>

          <div className="space-y-2">
            {parsonsItems.map((item, idx) => (
              <div key={item.id} className="flex items-center gap-2">
                <span className="w-6 text-center font-metric text-xs font-bold text-ink-muted shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={
                    contentLang === "id" ? (item.text_id || item.text) : item.text
                  }
                  onChange={(e) =>
                    setParsonsItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? contentLang === "id"
                            ? { ...row, text_id: e.target.value }
                            : { ...row, text: e.target.value }
                          : row,
                      ),
                    )
                  }
                  placeholder={
                    contentLang === "id"
                      ? `Langkah ${idx + 1} (ID)`
                      : `Step ${idx + 1} (English)`
                  }
                  className="voxel-input text-xs flex-1"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveParsonsItem(idx, -1)}
                  className="voxel-btn-secondary p-1.5"
                  aria-label={ce.moveUpAria}
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === parsonsItems.length - 1}
                  onClick={() => moveParsonsItem(idx, 1)}
                  className="voxel-btn-secondary p-1.5"
                  aria-label={ce.moveDownAria}
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={parsonsItems.length <= 2}
                  onClick={() =>
                    setParsonsItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="voxel-btn-secondary p-1.5 hover:text-lava-coral-text"
                  aria-label={cq.deleteButton}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {kind === "config_fix" && (
        <div className="space-y-3 rounded-control border-[1.5px] border-border-voxel bg-surface p-3.5">
          <div>
            <label
              htmlFor="sq-template"
              className="block text-xs font-bold text-ink-primary mb-1"
            >
              {cq.formTemplateLabel}
            </label>
            <textarea
              id="sq-template"
              rows={3}
              value={templateWithBlank}
              onChange={(e) => setTemplateWithBlank(e.target.value)}
              className="voxel-input font-mono text-xs"
            />
            <p className="text-[11px] text-ink-muted mt-1">
              {cq.formTemplateHint}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sq-patterns"
                className="block text-xs font-bold text-ink-primary mb-1"
              >
                {cq.formPatternsLabel}
              </label>
              <textarea
                id="sq-patterns"
                rows={3}
                value={patternsText}
                onChange={(e) => setPatternsText(e.target.value)}
                className="voxel-input font-mono text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="sq-regex-test"
                className="block text-xs font-bold text-ink-primary mb-1"
              >
                {cq.formRegexTestLabel}
              </label>
              <input
                id="sq-regex-test"
                type="text"
                value={regexTestInput}
                onChange={(e) => setRegexTestInput(e.target.value)}
                placeholder={cq.formRegexTestPlaceholder}
                className="voxel-input font-mono text-xs"
              />
              {regexTestInput.trim().length > 0 && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold">
                  {!regexCheck.valid ? (
                    <span className="text-lava-coral-text inline-flex items-center gap-1">
                      <XCircle className="h-3.5 w-3.5" />
                      {cq.formRegexInvalid}
                    </span>
                  ) : regexCheck.matched ? (
                    <span className="text-voxel-green-text inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {cq.formRegexMatches}
                    </span>
                  ) : (
                    <span className="text-sunny-amber-text inline-flex items-center gap-1">
                      <XCircle className="h-3.5 w-3.5" />
                      {cq.formRegexNoMatch}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {kind === "scenario_choice" && (
        <div className="space-y-2.5 rounded-control border-[1.5px] border-border-voxel bg-surface p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-secondary">
              {cq.formOptionsHint}
            </span>
            <button
              type="button"
              onClick={() =>
                setOptions((prev) => [
                  ...prev,
                  { id: makeNextOptionId(prev), text: "", text_id: "" },
                ])
              }
              className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
            >
              <Plus className="h-3 w-3" />
              {cq.formAddOption}
            </button>
          </div>

          <div className="space-y-2">
            {options.map((opt, idx) => {
              const letter = String.fromCharCode(65 + (idx % 26));
              const isCorrect = correctOptionId === opt.id;
              return (
                <div key={opt.id} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="sq-correct-option"
                    checked={isCorrect}
                    onChange={() => setCorrectOptionId(opt.id)}
                    className="h-4 w-4 accent-voxel-green shrink-0"
                    aria-label={`Mark option ${letter} correct`}
                  />
                  <span className="w-5 font-metric text-xs font-bold text-ink-muted shrink-0">
                    {letter}.
                  </span>
                  <input
                    type="text"
                    value={
                      contentLang === "id" ? (opt.text_id || opt.text) : opt.text
                    }
                    onChange={(e) =>
                      setOptions((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? contentLang === "id"
                              ? { ...row, text_id: e.target.value }
                              : { ...row, text: e.target.value }
                            : row,
                        ),
                      )
                    }
                    placeholder={
                      contentLang === "id"
                        ? `Pilihan ${letter} (ID)`
                        : `Option ${letter} (English)`
                    }
                    className="voxel-input text-xs flex-1"
                  />
                  <button
                    type="button"
                    disabled={options.length <= 2}
                    onClick={() => {
                      setOptions((prev) => {
                        const filtered = prev.filter((_, i) => i !== idx);
                        if (correctOptionId === opt.id && filtered[0]) {
                          setCorrectOptionId(filtered[0].id);
                        }
                        return filtered;
                      });
                    }}
                    className="voxel-btn-secondary p-1.5 hover:text-lava-coral-text"
                    aria-label={cq.deleteButton}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Explanation (ID / EN) */}
      <div>
        <label
          htmlFor="sq-explanation"
          className="block text-xs font-bold text-ink-primary mb-1"
        >
          {contentLang === "id"
            ? "Penjelasan Jawaban (ID — istilah teknis tetap English)"
            : "Explanation (English)"}
        </label>
        <textarea
          id="sq-explanation"
          rows={2}
          value={
            contentLang === "id"
              ? (explanationId || explanation)
              : explanation
          }
          onChange={(e) => {
            if (contentLang === "id") setExplanationId(e.target.value);
            else setExplanation(e.target.value);
          }}
          placeholder={
            contentLang === "id"
              ? "Jelaskan alasan jawaban yang benar dalam Bahasa Indonesia..."
              : "Explain why the answer is correct..."
          }
          className="voxel-input text-xs"
        />
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="voxel-btn-secondary px-3.5 py-2 text-xs"
        >
          {t.common.cancel}
        </button>
        <button
          type="submit"
          disabled={saving}
          className="voxel-btn-primary px-4 py-2 text-xs"
        >
          <Save className="h-3.5 w-3.5" />
          {saving
            ? cq.formSaving
            : isEditing
              ? cq.formUpdateQuestion
              : cq.formSaveQuestion}
        </button>
      </div>
    </form>
  );
}
