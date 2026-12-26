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
} from "@learnforge/shared";
import { useI18n } from "../../context/I18nContext";
import { toggleSelectedLine } from "../../lib/assessmentState";

type QuestionKind = AssessmentQuestion["kind"];

interface EditableStepItem {
  id: string;
  text: string;
  text_id: string;
}

interface ManualQuestionFormProps {
  testType: AssessmentTestType;
  initialQuestion: AssessmentQuestion | null;
  saving: boolean;
  onCancelEdit: () => void;
  onSave: (question: AssessmentQuestion) => Promise<boolean>;
}

const KIND_META: Array<{ kind: QuestionKind; Icon: typeof Bug }> = [
  { kind: "spot_the_bug", Icon: Bug },
  { kind: "parsons_order", Icon: ListOrdered },
  { kind: "config_fix", Icon: SlidersHorizontal },
  { kind: "scenario_choice", Icon: HelpCircle },
];

function makeNextStepId(existing: ReadonlyArray<EditableStepItem>): string {
  const used = new Set(existing.map((item) => item.id));
  let idx = existing.length + 1;
  while (used.has(`s${idx}`)) {
    idx += 1;
  }
  return `s${idx}`;
}

function makeNextOptionId(existing: ReadonlyArray<EditableStepItem>): string {
  const used = new Set(existing.map((item) => item.id));
  for (let i = 0; i < 26; i += 1) {
    const candidate = `opt-${String.fromCharCode(97 + i)}`;
    if (!used.has(candidate)) {
      return candidate;
    }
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
  return `custom-${testType}-${shortTs}`;
}

export function ManualQuestionForm({
  testType,
  initialQuestion,
  saving,
  onCancelEdit,
  onSave,
}: ManualQuestionFormProps) {
  const { t } = useI18n();
  const cq = t.customQuestionsPage;
  const isEditing = initialQuestion !== null;

  const [questionId, setQuestionId] = useState<string>(() =>
    initialQuestion ? initialQuestion.id : makeDefaultQuestionId(testType),
  );
  const [kind, setKind] = useState<QuestionKind>(
    initialQuestion?.kind ?? "spot_the_bug",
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

  // spot_the_bug state
  const [language, setLanguage] = useState<string>("javascript");
  const [code, setCode] = useState<string>(
    "function computeSize(body) {\n  return body.length;\n}",
  );
  const [correctLines, setCorrectLines] = useState<number[]>([2]);

  // parsons_order state
  const [parsonsItems, setParsonsItems] = useState<EditableStepItem[]>([
    { id: "s1", text: "", text_id: "" },
    { id: "s2", text: "", text_id: "" },
    { id: "s3", text: "", text_id: "" },
  ]);

  // config_fix state
  const [templateWithBlank, setTemplateWithBlank] = useState<string>(
    "proxy_read_timeout ____;",
  );
  const [patternsText, setPatternsText] = useState<string>("^30s$");
  const [regexTestInput, setRegexTestInput] = useState<string>("");

  // scenario_choice state
  const [options, setOptions] = useState<EditableStepItem[]>([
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
      setPrompt("");
      setPromptId("");
      setExplanation("");
      setExplanationId("");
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
        const byId = new Map(
          initialQuestion.items.map((item) => [item.id, item]),
        );
        const ordered = initialQuestion.correct_order
          .map((id) => byId.get(id))
          .filter((item): item is NonNullable<typeof item> => Boolean(item))
          .map((item) => ({
            id: item.id,
            text: item.text,
            text_id: item.text_id ?? "",
          }));
        setParsonsItems(
          ordered.length >= 2
            ? ordered
            : initialQuestion.items.map((item) => ({
                id: item.id,
                text: item.text,
                text_id: item.text_id ?? "",
              })),
        );
        break;
      }
      case "config_fix":
        setTemplateWithBlank(initialQuestion.template_with_blank);
        setPatternsText(initialQuestion.accepted_patterns.join("\n"));
        setRegexTestInput("");
        break;
      case "scenario_choice":
        setOptions(
          initialQuestion.options.map((opt) => ({
            id: opt.id,
            text: opt.text,
            text_id: opt.text_id ?? "",
          })),
        );
        setCorrectOptionId(initialQuestion.correct_option_id);
        break;
    }
  }, [initialQuestion, testType]);

  const codeLines = useMemo(() => code.split(/\r?\n/), [code]);

  useEffect(() => {
    setCorrectLines((prev) => prev.filter((line) => line <= codeLines.length));
  }, [codeLines.length]);

  const regexPreview = useMemo(() => {
    const patterns = patternsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (patterns.length === 0) {
      return { valid: false, matched: false };
    }
    try {
      const compiled = patterns.map((p) => new RegExp(p));
      const trimmedTest = regexTestInput.trim();
      const matched =
        trimmedTest.length > 0 && compiled.some((re) => re.test(trimmedTest));
      return { valid: true, matched };
    } catch {
      return { valid: false, matched: false };
    }
  }, [patternsText, regexTestInput]);

  const buildCandidateQuestion = (): unknown => {
    const common = {
      id: questionId.trim(),
      prompt: prompt.trim(),
      ...(promptId.trim().length > 0 ? { prompt_id: promptId.trim() } : {}),
      explanation: explanation.trim(),
      ...(explanationId.trim().length > 0
        ? { explanation_id: explanationId.trim() }
        : {}),
    };

    switch (kind) {
      case "spot_the_bug":
        return {
          ...common,
          kind: "spot_the_bug",
          language: language.trim(),
          code,
          correct_lines: [...correctLines].sort((a, b) => a - b),
        };
      case "parsons_order": {
        const cleaned = parsonsItems.map((item, idx) => ({
          id: item.id.trim() || `s${idx + 1}`,
          text: item.text.trim(),
          ...(item.text_id.trim().length > 0
            ? { text_id: item.text_id.trim() }
            : {}),
        }));
        return {
          ...common,
          kind: "parsons_order",
          items: cleaned,
          correct_order: cleaned.map((item) => item.id),
        };
      }
      case "config_fix": {
        const patterns = patternsText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0);
        return {
          ...common,
          kind: "config_fix",
          template_with_blank: templateWithBlank,
          accepted_patterns: patterns,
        };
      }
      case "scenario_choice": {
        const cleaned = options.map((opt, idx) => ({
          id: opt.id.trim() || `opt-${String.fromCharCode(97 + idx)}`,
          text: opt.text.trim(),
          ...(opt.text_id.trim().length > 0
            ? { text_id: opt.text_id.trim() }
            : {}),
        }));
        return {
          ...common,
          kind: "scenario_choice",
          options: cleaned,
          correct_option_id: correctOptionId.trim(),
        };
      }
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = buildCandidateQuestion();
    const parsed = AssessmentQuestionSchema.safeParse(candidate);
    if (!parsed.success) {
      setFormErrors(
        parsed.error.issues.map((issue) => {
          const loc = issue.path.join(".");
          return loc ? `${loc}: ${issue.message}` : issue.message;
        }),
      );
      return;
    }

    setFormErrors([]);
    const saved = await onSave(parsed.data);
    if (saved && !isEditing) {
      setQuestionId(makeDefaultQuestionId(testType));
      setPrompt("");
      setPromptId("");
      setExplanation("");
      setExplanationId("");
    }
  };

  const moveStep = (from: number, to: number) => {
    if (to < 0 || to >= parsonsItems.length) return;
    setParsonsItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      if (!moved) return prev;
      next.splice(to, 0, moved);
      return next;
    });
  };

  const blankRegex = /(_{3,})/;
  const templateParts = templateWithBlank.split(blankRegex);

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
      {isEditing && initialQuestion && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border-[1.5px] border-sunny-amber-border bg-sunny-amber-tint px-3.5 py-2.5 text-xs font-semibold text-sunny-amber-text">
          <span>{cq.formEditingBanner(initialQuestion.id)}</span>
          <button
            type="button"
            onClick={onCancelEdit}
            className="voxel-btn-secondary px-2.5 py-1 text-[11px]"
          >
            <X className="h-3 w-3" />
            {cq.formCancelEdit}
          </button>
        </div>
      )}

      {/* Question ID + Kind Picker */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label
            htmlFor="manual-q-id"
            className="block text-xs font-bold text-ink-primary mb-1.5"
          >
            {cq.formQuestionIdLabel}
          </label>
          <input
            id="manual-q-id"
            type="text"
            required
            readOnly={isEditing}
            value={questionId}
            onChange={(e) => setQuestionId(e.target.value)}
            placeholder={cq.formQuestionIdPlaceholder}
            className={`voxel-input font-mono text-xs ${
              isEditing ? "opacity-75 cursor-not-allowed bg-surface-subtle" : ""
            }`}
          />
        </div>

        <div className="md:col-span-2">
          <div className="block text-xs font-bold text-ink-primary mb-1.5">
            {cq.formKindLabel}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {KIND_META.map(({ kind: k, Icon }) => {
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-control border-[1.5px] px-2.5 py-2 text-xs font-semibold transition-all ${
                    active
                      ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                      : "border-border-voxel bg-surface-subtle text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t.assessmentKinds[k]}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Prompt (EN + optional ID) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="manual-q-prompt"
            className="block text-xs font-bold text-ink-primary mb-1.5"
          >
            {cq.formPromptEnLabel}
          </label>
          <textarea
            id="manual-q-prompt"
            rows={2}
            required
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={cq.formPromptEnPlaceholder}
            className="voxel-input text-xs"
          />
        </div>
        <div>
          <label
            htmlFor="manual-q-prompt-id"
            className="block text-xs font-bold text-ink-primary mb-1.5"
          >
            {cq.formPromptIdLabel}
          </label>
          <textarea
            id="manual-q-prompt-id"
            rows={2}
            value={promptId}
            onChange={(e) => setPromptId(e.target.value)}
            placeholder={cq.formPromptIdPlaceholder}
            className="voxel-input text-xs"
          />
        </div>
      </div>

      {/* Kind-Specific Authoring Area */}
      {kind === "spot_the_bug" && (
        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="manual-q-lang"
                className="block text-xs font-bold text-ink-primary mb-1.5"
              >
                {cq.formLanguageLabel}
              </label>
              <input
                id="manual-q-lang"
                type="text"
                required
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="javascript / python / nginx / bash"
                className="voxel-input font-mono text-xs"
              />
            </div>
            <div className="sm:col-span-2 flex items-end">
              <div className="text-xs font-metric text-ink-secondary">
                {correctLines.length > 0 ? (
                  <span className="text-voxel-green-text font-bold">
                    {cq.formSelectedBugLines(correctLines.join(", "))}
                  </span>
                ) : (
                  <span className="text-lava-coral-text font-semibold">
                    {cq.formNoBugLines}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="manual-q-code"
              className="block text-xs font-bold text-ink-primary mb-1.5"
            >
              {cq.formCodeLabel}
            </label>
            <textarea
              id="manual-q-code"
              rows={5}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="voxel-input font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-ink-secondary">
              {cq.formCodeLinesHint}
            </p>
            <div className="voxel-console overflow-x-auto">
              <div className="divide-y divide-console-border/70 min-w-max">
                {codeLines.map((lineText, idx) => {
                  const lineNum = idx + 1;
                  const selected = correctLines.includes(lineNum);
                  return (
                    <button
                      key={lineNum}
                      type="button"
                      onClick={() =>
                        setCorrectLines((prev) =>
                          toggleSelectedLine(prev, lineNum),
                        )
                      }
                      aria-pressed={selected}
                      className={`w-full flex items-stretch text-left font-mono text-xs transition-colors ${
                        selected
                          ? "bg-[#F5A623]/25 text-[#FFFDF9]"
                          : "hover:bg-white/5 text-console-text"
                      }`}
                    >
                      <span
                        className={`w-11 shrink-0 select-none px-3 py-1 text-right border-r ${
                          selected
                            ? "border-[#F5A623]/60 bg-[#F5A623]/30 text-[#FFD17A] font-bold"
                            : "border-console-border text-console-muted"
                        }`}
                      >
                        {lineNum}
                      </span>
                      <span className="px-3 py-1 whitespace-pre">
                        {lineText.length > 0 ? lineText : " "}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {kind === "parsons_order" && (
        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-3">
          <p className="text-xs text-ink-secondary">{cq.formParsonsHint}</p>
          <div className="space-y-2">
            {parsonsItems.map((item, idx) => (
              <div
                key={`${item.id}-${idx}`}
                className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-control border border-border-voxel bg-surface p-2.5"
              >
                <span className="h-6 w-6 rounded-badge bg-cube-blue-tint border border-cube-blue-border flex items-center justify-center text-xs font-metric font-bold text-cube-blue-text shrink-0">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  required
                  value={item.text}
                  onChange={(e) =>
                    setParsonsItems((prev) =>
                      prev.map((row, rIdx) =>
                        rIdx === idx ? { ...row, text: e.target.value } : row,
                      ),
                    )
                  }
                  placeholder={cq.formStepPlaceholder(idx + 1)}
                  className="voxel-input text-xs flex-1 min-w-[180px]"
                />
                <input
                  type="text"
                  value={item.text_id}
                  onChange={(e) =>
                    setParsonsItems((prev) =>
                      prev.map((row, rIdx) =>
                        rIdx === idx
                          ? { ...row, text_id: e.target.value }
                          : row,
                      ),
                    )
                  }
                  placeholder={cq.formStepIdPlaceholder}
                  className="voxel-input text-xs flex-1 min-w-[140px]"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveStep(idx, idx - 1)}
                    className="voxel-btn-secondary p-1"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === parsonsItems.length - 1}
                    onClick={() => moveStep(idx, idx + 1)}
                    className="voxel-btn-secondary p-1"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={parsonsItems.length <= 2}
                    onClick={() =>
                      setParsonsItems((prev) =>
                        prev.filter((_, rIdx) => rIdx !== idx),
                      )
                    }
                    className="voxel-btn-secondary p-1 hover:border-lava-coral-border hover:text-lava-coral-text"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              setParsonsItems((prev) => [
                ...prev,
                { id: makeNextStepId(prev), text: "", text_id: "" },
              ])
            }
            className="voxel-btn-secondary px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {cq.formAddStep}
          </button>
        </div>
      )}

      {kind === "config_fix" && (
        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-3.5">
          <div>
            <label
              htmlFor="manual-q-template"
              className="block text-xs font-bold text-ink-primary mb-1"
            >
              {cq.formTemplateLabel}
            </label>
            <p className="text-[11px] text-ink-muted mb-1.5">
              {cq.formTemplateHint}
            </p>
            <textarea
              id="manual-q-template"
              rows={2}
              required
              value={templateWithBlank}
              onChange={(e) => setTemplateWithBlank(e.target.value)}
              className="voxel-input font-mono text-xs"
            />
          </div>

          <div className="voxel-console p-3 text-xs whitespace-pre-wrap">
            {templateParts.map((part, idx) =>
              blankRegex.test(part) ? (
                <span
                  key={idx}
                  className="inline-block rounded-badge px-1.5 py-0.5 mx-0.5 border border-[#69E0A3]/60 bg-[#43B869]/25 text-[#69E0A3] font-bold"
                >
                  {regexTestInput.trim().length > 0 ? regexTestInput : part}
                </span>
              ) : (
                <span key={idx}>{part}</span>
              ),
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="manual-q-patterns"
                className="block text-xs font-bold text-ink-primary mb-1"
              >
                {cq.formPatternsLabel}
              </label>
              <p className="text-[11px] text-ink-muted mb-1.5">
                {cq.formPatternsHint}
              </p>
              <textarea
                id="manual-q-patterns"
                rows={3}
                required
                value={patternsText}
                onChange={(e) => setPatternsText(e.target.value)}
                className="voxel-input font-mono text-xs"
              />
            </div>

            <div>
              <label
                htmlFor="manual-q-regex-test"
                className="block text-xs font-bold text-ink-primary mb-1"
              >
                {cq.formRegexTestLabel}
              </label>
              <input
                id="manual-q-regex-test"
                type="text"
                value={regexTestInput}
                onChange={(e) => setRegexTestInput(e.target.value)}
                placeholder={cq.formRegexTestPlaceholder}
                className="voxel-input font-mono text-xs mt-5"
              />
              {!regexPreview.valid ? (
                <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-lava-coral-text">
                  <XCircle className="h-3.5 w-3.5" />
                  {cq.formRegexInvalid}
                </p>
              ) : regexTestInput.trim().length > 0 ? (
                <p
                  className={`mt-1.5 flex items-center gap-1 text-[11px] font-semibold ${
                    regexPreview.matched
                      ? "text-voxel-green-text"
                      : "text-sunny-amber-text"
                  }`}
                >
                  {regexPreview.matched ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  {regexPreview.matched
                    ? cq.formRegexMatches
                    : cq.formRegexNoMatch}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {kind === "scenario_choice" && (
        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-3">
          <p className="text-xs text-ink-secondary">{cq.formOptionsHint}</p>
          <div className="space-y-2">
            {options.map((opt, idx) => {
              const letter = String.fromCharCode(65 + idx);
              const isCorrect = correctOptionId === opt.id;
              return (
                <div
                  key={`${opt.id}-${idx}`}
                  className={`flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-control border-[1.5px] p-2.5 ${
                    isCorrect
                      ? "border-voxel-green-border bg-voxel-green-tint/40"
                      : "border-border-voxel bg-surface"
                  }`}
                >
                  <label className="inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    <input
                      type="radio"
                      name="scenario-correct-option"
                      checked={isCorrect}
                      onChange={() => setCorrectOptionId(opt.id)}
                      className="accent-[#43B869]"
                    />
                    <span className="h-6 w-6 rounded-badge border border-border-voxel bg-surface-muted flex items-center justify-center text-xs font-metric font-bold text-ink-primary">
                      {letter}
                    </span>
                  </label>
                  <input
                    type="text"
                    required
                    value={opt.text}
                    onChange={(e) =>
                      setOptions((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx ? { ...row, text: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder={cq.formOptionPlaceholder(letter)}
                    className="voxel-input text-xs flex-1 min-w-[180px]"
                  />
                  <input
                    type="text"
                    value={opt.text_id}
                    onChange={(e) =>
                      setOptions((prev) =>
                        prev.map((row, rIdx) =>
                          rIdx === idx
                            ? { ...row, text_id: e.target.value }
                            : row,
                        ),
                      )
                    }
                    placeholder={cq.formOptionIdPlaceholder}
                    className="voxel-input text-xs flex-1 min-w-[140px]"
                  />
                  <button
                    type="button"
                    disabled={options.length <= 2}
                    onClick={() => {
                      const next = options.filter((_, rIdx) => rIdx !== idx);
                      setOptions(next);
                      if (isCorrect && next[0]) {
                        setCorrectOptionId(next[0].id);
                      }
                    }}
                    className="voxel-btn-secondary p-1 hover:border-lava-coral-border hover:text-lava-coral-text shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() =>
              setOptions((prev) => [
                ...prev,
                { id: makeNextOptionId(prev), text: "", text_id: "" },
              ])
            }
            className="voxel-btn-secondary px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {cq.formAddOption}
          </button>
        </div>
      )}

      {/* Explanation (EN + optional ID) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label
            htmlFor="manual-q-explanation"
            className="block text-xs font-bold text-ink-primary mb-1.5"
          >
            {cq.formExplanationEnLabel}
          </label>
          <textarea
            id="manual-q-explanation"
            rows={2}
            required
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder={cq.formExplanationEnPlaceholder}
            className="voxel-input text-xs"
          />
        </div>
        <div>
          <label
            htmlFor="manual-q-explanation-id"
            className="block text-xs font-bold text-ink-primary mb-1.5"
          >
            {cq.formExplanationIdLabel}
          </label>
          <textarea
            id="manual-q-explanation-id"
            rows={2}
            value={explanationId}
            onChange={(e) => setExplanationId(e.target.value)}
            placeholder={cq.formExplanationIdPlaceholder}
            className="voxel-input text-xs"
          />
        </div>
      </div>

      {formErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-control border-[1.5px] border-lava-coral-border bg-lava-coral-tint p-3.5 space-y-1 text-xs text-lava-coral-text"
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

      <div className="flex justify-end gap-2">
        {isEditing && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="voxel-btn-secondary px-4 py-2 text-xs"
          >
            {t.common.cancel}
          </button>
        )}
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
