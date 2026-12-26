import { useState, type DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bug,
  CheckCircle2,
  GripVertical,
  HelpCircle,
  ListOrdered,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import type {
  AssessmentAnswer,
  PublicAssessmentQuestion,
  PublicConfigFixQuestion,
  PublicParsonsOrderQuestion,
  PublicScenarioChoiceQuestion,
  PublicSpotTheBugQuestion,
  QuestionResult,
} from "@learnforge/shared";
import { useI18n } from "../../context/I18nContext";
import {
  moveOrderedItem,
  toggleSelectedLine,
} from "../../lib/assessmentState";

interface AssessmentQuestionCardProps {
  index: number;
  question: PublicAssessmentQuestion;
  answer: AssessmentAnswer;
  onChange: (nextAnswer: AssessmentAnswer) => void;
  result?: QuestionResult;
  disabled?: boolean;
}

const KIND_ICONS: Record<PublicAssessmentQuestion["kind"], typeof Bug> = {
  spot_the_bug: Bug,
  parsons_order: ListOrdered,
  config_fix: SlidersHorizontal,
  scenario_choice: HelpCircle,
};

function SpotTheBugBody({
  question,
  selectedLines,
  onSelect,
  disabled,
}: {
  question: PublicSpotTheBugQuestion;
  selectedLines: ReadonlyArray<number>;
  onSelect: (lines: number[]) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const lines = question.code.split(/\r?\n/);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
        <span>{t.assessmentCard.language(question.language)}</span>
        <span>
          {selectedLines.length > 0
            ? t.assessmentCard.selectedLines(selectedLines.join(", "))
            : t.assessmentCard.clickBuggyLines}
        </span>
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-x-auto">
        <div className="divide-y divide-slate-900 min-w-max">
          {lines.map((lineText, idx) => {
            const lineNum = idx + 1;
            const isSelected = selectedLines.includes(lineNum);
            return (
              <button
                key={lineNum}
                type="button"
                disabled={disabled}
                onClick={() =>
                  onSelect(toggleSelectedLine(selectedLines, lineNum))
                }
                aria-pressed={isSelected}
                className={`w-full flex items-stretch text-left font-mono text-xs transition-colors ${
                  isSelected
                    ? "bg-amber-500/20 text-amber-100"
                    : "hover:bg-slate-900 text-slate-300"
                } ${disabled ? "cursor-default" : "cursor-pointer"}`}
              >
                <span
                  className={`w-11 shrink-0 select-none px-3 py-1.5 text-right border-r ${
                    isSelected
                      ? "border-amber-500/40 bg-amber-500/25 text-amber-200 font-semibold"
                      : "border-slate-800 text-slate-500"
                  }`}
                >
                  {lineNum}
                </span>
                <span className="px-3.5 py-1.5 whitespace-pre">
                  {lineText.length > 0 ? lineText : " "}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ParsonsOrderBody({
  question,
  orderedIds,
  onOrderChange,
  disabled,
}: {
  question: PublicParsonsOrderQuestion;
  orderedIds: ReadonlyArray<string>;
  onOrderChange: (nextIds: string[]) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  const itemById = new Map(question.items.map((item) => [item.id, item]));

  const handleDragStart = (
    event: DragEvent<HTMLDivElement>,
    idx: number,
  ): void => {
    if (disabled) return;
    setDragIndex(idx);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(idx));
  };

  const handleDragOver = (
    event: DragEvent<HTMLDivElement>,
    idx: number,
  ): void => {
    if (disabled) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (overIndex !== idx) {
      setOverIndex(idx);
    }
  };

  const handleDrop = (
    event: DragEvent<HTMLDivElement>,
    dropIdx: number,
  ): void => {
    if (disabled) return;
    event.preventDefault();
    const rawFrom = event.dataTransfer.getData("text/plain");
    const fromIdx = dragIndex !== null ? dragIndex : Number(rawFrom);
    if (Number.isInteger(fromIdx) && fromIdx !== dropIdx) {
      onOrderChange(moveOrderedItem(orderedIds, fromIdx, dropIdx));
    }
    setDragIndex(null);
    setOverIndex(null);
  };

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-mono text-slate-400">
        {t.assessmentCard.parsonsInstruction}
      </p>

      <div className="space-y-2">
        {orderedIds.map((itemId, idx) => {
          const item = itemById.get(itemId);
          if (!item) return null;
          const isDropTarget = overIndex === idx && dragIndex !== idx;

          return (
            <div
              key={item.id}
              draggable={!disabled}
              onDragStart={(e) => handleDragStart(e, idx)}
              onDragOver={(e) => handleDragOver(e, idx)}
              onDragLeave={() => setOverIndex(null)}
              onDrop={(e) => handleDrop(e, idx)}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                isDropTarget
                  ? "border-sky-400 bg-sky-500/15"
                  : "border-slate-800 bg-slate-950 hover:border-slate-700"
              } ${disabled ? "opacity-90" : "cursor-grab active:cursor-grabbing"}`}
            >
              <GripVertical className="h-4 w-4 text-slate-600 shrink-0" />
              <span className="h-6 w-6 rounded-md bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-mono text-sky-300 shrink-0">
                {idx + 1}
              </span>
              <span className="flex-1 text-sm text-slate-200 leading-snug">
                {item.text}
              </span>

              {!disabled && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={t.assessmentCard.moveStepUp(idx + 1)}
                    disabled={idx === 0}
                    onClick={() =>
                      onOrderChange(moveOrderedItem(orderedIds, idx, idx - 1))
                    }
                    className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={t.assessmentCard.moveStepDown(idx + 1)}
                    disabled={idx === orderedIds.length - 1}
                    onClick={() =>
                      onOrderChange(moveOrderedItem(orderedIds, idx, idx + 1))
                    }
                    className="rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ConfigFixBody({
  question,
  value,
  onChange,
  disabled,
}: {
  question: PublicConfigFixQuestion;
  value: string;
  onChange: (nextVal: string) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const blankRegex = /(_{3,})/;
  const parts = question.template_with_blank.split(blankRegex);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
        {parts.map((part, idx) =>
          blankRegex.test(part) ? (
            <span
              key={idx}
              className="inline-block rounded px-1.5 py-0.5 mx-0.5 border border-sky-500/50 bg-sky-500/15 text-sky-200"
            >
              {value.trim().length > 0 ? value : part}
            </span>
          ) : (
            <span key={idx}>{part}</span>
          ),
        )}
      </div>

      <div>
        <label
          htmlFor={`config-fix-${question.id}`}
          className="block text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1.5"
        >
          {t.assessmentCard.fillBlankLabel}
        </label>
        <input
          id={`config-fix-${question.id}`}
          type="text"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t.assessmentCard.fillBlankPlaceholder}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:opacity-70"
        />
      </div>
    </div>
  );
}

function ScenarioChoiceBody({
  question,
  selectedOptionId,
  onSelect,
  disabled,
}: {
  question: PublicScenarioChoiceQuestion;
  selectedOptionId: string;
  onSelect: (optionId: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2" role="radiogroup" aria-label={question.prompt}>
      {question.options.map((option, idx) => {
        const isSelected = selectedOptionId === option.id;
        const letter = String.fromCharCode(65 + idx);
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            disabled={disabled}
            onClick={() => onSelect(option.id)}
            className={`w-full text-left flex items-start gap-3 rounded-lg border p-3.5 transition-colors ${
              isSelected
                ? "border-sky-400 bg-sky-500/15 text-sky-50"
                : "border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
            } ${disabled ? "cursor-default" : "cursor-pointer"}`}
          >
            <span
              className={`h-6 w-6 rounded-full border flex items-center justify-center text-xs font-mono shrink-0 mt-0.5 ${
                isSelected
                  ? "border-sky-400 bg-sky-400 text-slate-950 font-bold"
                  : "border-slate-700 text-slate-400"
              }`}
            >
              {letter}
            </span>
            <span className="text-sm leading-relaxed">{option.text}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AssessmentQuestionCard({
  index,
  question,
  answer,
  onChange,
  result,
  disabled = false,
}: AssessmentQuestionCardProps) {
  const { t } = useI18n();
  const KindIcon = KIND_ICONS[question.kind];

  return (
    <article
      className={`rounded-xl border p-5 space-y-4 ${
        result
          ? result.correct
            ? "border-emerald-500/40 bg-emerald-950/10"
            : "border-rose-500/40 bg-rose-950/10"
          : "border-slate-800 bg-slate-900/75"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center rounded-md bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-300">
            Q{index + 1}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-mono text-sky-300">
            <KindIcon className="h-3 w-3" />
            {t.assessmentKinds[question.kind]}
          </span>
        </div>

        {result && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
              result.correct
                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                : "bg-rose-500/15 text-rose-300 border border-rose-500/40"
            }`}
          >
            {result.correct ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t.assessmentCard.correct}
              </>
            ) : (
              <>
                <XCircle className="h-3.5 w-3.5" />
                {t.assessmentCard.incorrect}
              </>
            )}
          </span>
        )}
      </div>

      <p className="text-sm font-medium text-slate-100 leading-relaxed">
        {question.prompt}
      </p>

      {question.kind === "spot_the_bug" && answer.kind === "spot_the_bug" && (
        <SpotTheBugBody
          question={question}
          selectedLines={answer.selectedLines}
          disabled={disabled}
          onSelect={(selectedLines) =>
            onChange({
              questionId: question.id,
              kind: "spot_the_bug",
              selectedLines,
            })
          }
        />
      )}

      {question.kind === "parsons_order" && answer.kind === "parsons_order" && (
        <ParsonsOrderBody
          question={question}
          orderedIds={answer.orderedIds}
          disabled={disabled}
          onOrderChange={(orderedIds) =>
            onChange({
              questionId: question.id,
              kind: "parsons_order",
              orderedIds,
            })
          }
        />
      )}

      {question.kind === "config_fix" && answer.kind === "config_fix" && (
        <ConfigFixBody
          question={question}
          value={answer.value}
          disabled={disabled}
          onChange={(value) =>
            onChange({
              questionId: question.id,
              kind: "config_fix",
              value,
            })
          }
        />
      )}

      {question.kind === "scenario_choice" &&
        answer.kind === "scenario_choice" && (
          <ScenarioChoiceBody
            question={question}
            selectedOptionId={answer.selectedOptionId}
            disabled={disabled}
            onSelect={(selectedOptionId) =>
              onChange({
                questionId: question.id,
                kind: "scenario_choice",
                selectedOptionId,
              })
            }
          />
        )}

      {result && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-3.5 text-xs text-slate-300 leading-relaxed">
          <span className="font-semibold text-slate-100">
            {t.assessmentCard.explanationLabel}
          </span>
          {result.explanation}
        </div>
      )}
    </article>
  );
}
