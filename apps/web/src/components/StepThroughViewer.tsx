import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
} from "lucide-react";
import { useI18n } from "../context/I18nContext";
import { parseStepThroughBlock } from "../lib/stepThrough";
import { InlineMarkdown } from "./LessonMarkdown";

interface StepThroughViewerProps {
  rawJson: string;
}

export function StepThroughViewer({ rawJson }: StepThroughViewerProps) {
  const { t } = useI18n();
  const parsed = useMemo(() => parseStepThroughBlock(rawJson), [rawJson]);
  const [stepIndex, setStepIndex] = useState(0);

  if (!parsed.ok) {
    return (
      <div className="my-5 rounded-card border-[1.5px] border-lava-coral-border bg-lava-coral-tint p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-lava-coral-text">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {t.stepThrough.invalidTitle}
        </div>
        <p className="text-xs text-lava-coral-text">{parsed.error}</p>
        <pre className="voxel-console p-3 text-xs overflow-x-auto">
          {rawJson}
        </pre>
      </div>
    );
  }

  const { block } = parsed;
  const clampedIndex = Math.min(
    Math.max(0, stepIndex),
    Math.max(0, block.steps.length - 1),
  );
  const currentStep = block.steps[clampedIndex] ?? block.steps[0];
  if (!currentStep) {
    return null;
  }

  return (
    <div className="my-5 rounded-card border-[1.5px] border-cube-blue-border bg-surface shadow-[0_3px_0_var(--shadow-voxel)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b-[1.5px] border-border-voxel bg-cube-blue-tint/55">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-cube-blue-text" />
          <span className="font-heading text-sm font-extrabold text-ink-primary">
            {block.title}
          </span>
        </div>
        <span className="rounded-badge border border-cube-blue-border bg-surface px-2 py-0.5 font-metric text-[11px] font-bold text-cube-blue-text">
          {t.stepThrough.stepCounter(clampedIndex + 1, block.steps.length)}
        </span>
      </div>

      {/* Step selector pills */}
      <div className="flex flex-wrap gap-1.5 px-4 pt-3.5">
        {block.steps.map((step, idx) => (
          <button
            key={`${step.label}-${idx}`}
            type="button"
            onClick={() => setStepIndex(idx)}
            className={`rounded-control px-2.5 py-1 text-xs font-semibold border-[1.5px] transition-all ${
              idx === clampedIndex
                ? "border-cube-blue-deep bg-cube-blue text-[#FFFDF9] shadow-[0_2px_0_var(--cube-blue-deep)]"
                : idx < clampedIndex
                  ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text"
                  : "border-border-voxel bg-surface-subtle text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
            }`}
          >
            {step.label}
          </button>
        ))}
      </div>

      {/* Active step inspector */}
      <div className="p-4 space-y-3">
        <div className="voxel-console p-3.5">
          <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-console-muted mb-1.5">
            {t.stepThrough.runtimeState}
          </div>
          <code className="block font-mono text-xs text-voxel-green-mint whitespace-pre-wrap break-words">
            {currentStep.state}
          </code>
        </div>

        <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-3.5 text-sm text-ink-primary leading-relaxed">
          <InlineMarkdown text={currentStep.note} />
        </div>
      </div>

      {/* Navigation controls */}
      <div className="flex items-center justify-between px-4 py-3 border-t-[1.5px] border-border-voxel bg-surface-subtle">
        <button
          type="button"
          onClick={() => setStepIndex(0)}
          disabled={clampedIndex === 0}
          className="voxel-btn-secondary px-2.5 py-1 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t.stepThrough.reset}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            disabled={clampedIndex === 0}
            className="voxel-btn-secondary px-3 py-1 text-xs"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            {t.stepThrough.prev}
          </button>
          <button
            type="button"
            onClick={() =>
              setStepIndex((i) => Math.min(block.steps.length - 1, i + 1))
            }
            disabled={clampedIndex >= block.steps.length - 1}
            className="voxel-btn-blue px-3 py-1 text-xs"
          >
            {t.stepThrough.next}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
