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
import { InlineMarkdown } from "../LessonMarkdown";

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
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-metric text-ink-secondary">
        <span className="font-semibold">
          {t.assessmentCard.language(question.language)}
        </span>
        <span>
          {selectedLines.length > 0
            ? t.assessmentCard.selectedLines(selectedLines.join(", "))
            : t.assessmentCard.clickBuggyLines}
        </span>
      </div>

      <div className="voxel-console overflow-x-auto shadow-[0_3px_0_var(--shadow-voxel)]">
        <div className="divide-y divide-console-border/70 min-w-max">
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
                    ? "bg-[#F5A623]/25 text-[#FFFDF9]"
                    : "hover:bg-white/5 text-console-text"
                } ${disabled ? "cursor-default" : "cursor-pointer"}`}
              >
                <span
                  className={`w-11 shrink-0 select-none px-3 py-1.5 text-right border-r ${
                    isSelected
                      ? "border-[#F5A623]/60 bg-[#F5A623]/30 text-[#FFD17A] font-bold"
                      : "border-console-border text-console-muted"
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
    <div className="space-y-2.5">
      <p className="text-[11px] font-metric text-ink-secondary">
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
              className={`flex items-center gap-3 rounded-control border-[1.5px] px-3 py-2.5 transition-all ${
                isDropTarget
                  ? "border-cube-blue bg-cube-blue-tint shadow-[0_3px_0_var(--cube-blue-border)]"
                  : "border-border-voxel bg-surface-subtle shadow-[0_2px_0_var(--shadow-voxel)] hover:bg-surface-muted/60"
              } ${disabled ? "opacity-90" : "cursor-grab active:cursor-grabbing"}`}
            >
              <GripVertical className="h-4 w-4 text-ink-muted shrink-0" />
              <span className="h-6 w-6 rounded-badge bg-cube-blue-tint border border-cube-blue-border flex items-center justify-center text-xs font-metric font-bold text-cube-blue-text shrink-0">
                {idx + 1}
              </span>
              <span className="flex-1 text-sm text-ink-primary leading-snug">
                <InlineMarkdown text={item.text} />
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
                    className="voxel-btn-secondary p-1"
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
                    className="voxel-btn-secondary p-1"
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
      <div className="voxel-console p-3.5 text-xs overflow-x-auto whitespace-pre-wrap leading-relaxed shadow-[0_3px_0_var(--shadow-voxel)]">
        {parts.map((part, idx) =>
          blankRegex.test(part) ? (
            <span
              key={idx}
              className="inline-block rounded-badge px-1.5 py-0.5 mx-0.5 border border-[#69E0A3]/60 bg-[#43B869]/25 text-[#69E0A3] font-bold"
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
          className="block text-xs font-bold text-ink-primary mb-1.5"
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
          className="voxel-input font-mono disabled:opacity-70"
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
            className={`w-full text-left flex items-start gap-3 rounded-control border-[1.5px] p-3.5 transition-all ${
              isSelected
                ? "border-voxel-green-deep bg-voxel-green-tint text-ink-primary shadow-[0_3px_0_var(--green-border)] -translate-y-0.5"
                : "border-border-voxel bg-surface-subtle text-ink-primary hover:bg-surface-muted/70 shadow-[0_2px_0_var(--shadow-voxel)]"
            } ${disabled ? "cursor-default" : "cursor-pointer"}`}
          >
            <span
              className={`h-6 w-6 rounded-badge border-[1.5px] flex items-center justify-center text-xs font-metric font-bold shrink-0 mt-0.5 ${
                isSelected
                  ? "border-voxel-green-deep bg-voxel-green text-[#FFFDF9]"
                  : "border-border-voxel bg-surface text-ink-secondary"
              }`}
            >
              {letter}
            </span>
            <span className="text-sm leading-relaxed">
              <InlineMarkdown text={option.text} />
            </span>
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
      className={`voxel-card p-5 space-y-4 ${
        result
          ? result.correct
            ? "border-voxel-green-border bg-voxel-green-tint/35"
            : "border-lava-coral-border bg-lava-coral-tint/35"
          : ""
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center rounded-badge border border-border-voxel bg-surface-muted px-2 py-0.5 text-xs font-metric font-bold text-ink-primary">
            Q{index + 1}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-badge border border-cube-blue-border bg-cube-blue-tint px-2.5 py-0.5 text-[11px] font-metric font-bold text-cube-blue-text">
            <KindIcon className="h-3 w-3" />
            {t.assessmentKinds[question.kind]}
          </span>
        </div>

        {result && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-badge px-2.5 py-0.5 text-xs font-bold border ${
              result.correct
                ? "bg-voxel-green-tint text-voxel-green-text border-voxel-green-border"
                : "bg-lava-coral-tint text-lava-coral-text border-lava-coral-border"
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

      <p className="text-sm font-semibold text-ink-primary leading-relaxed">
        <InlineMarkdown text={question.prompt} />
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
        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface p-3.5 text-xs text-ink-primary leading-relaxed">
          <span className="font-heading font-extrabold text-ink-primary">
            {t.assessmentCard.explanationLabel}
          </span>
          <InlineMarkdown text={result.explanation} />
        </div>
      )}
    </article>
  );
}
