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

interface StepThroughViewerProps {
  rawJson: string;
}

export function StepThroughViewer({ rawJson }: StepThroughViewerProps) {
  const { t } = useI18n();
  const parsed = useMemo(() => parseStepThroughBlock(rawJson), [rawJson]);
  const [stepIndex, setStepIndex] = useState(0);

  if (!parsed.ok) {
    return (
      <div className="my-5 rounded-xl border border-rose-500/40 bg-rose-950/20 p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-medium text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {t.stepThrough.invalidTitle}
        </div>
        <p className="text-xs text-rose-200/90">{parsed.error}</p>
        <pre className="rounded bg-slate-950 p-3 text-xs font-mono text-slate-300 overflow-x-auto">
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
    <div className="my-5 rounded-xl border border-sky-500/30 bg-slate-900/85 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-950/70">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-400" />
          <span className="text-xs font-semibold text-slate-100">
            {block.title}
          </span>
        </div>
        <span className="font-mono text-[11px] text-sky-300">
          {t.stepThrough.stepCounter(clampedIndex + 1, block.steps.length)}
        </span>
      </div>

      {/* Step selector pills */}
      <div className="flex flex-wrap gap-1.5 px-4 pt-3">
        {block.steps.map((step, idx) => (
          <button
            key={`${step.label}-${idx}`}
            type="button"
            onClick={() => setStepIndex(idx)}
            className={`rounded-lg px-2.5 py-1 text-xs border transition-colors ${
              idx === clampedIndex
                ? "border-sky-400 bg-sky-500/20 text-sky-100 font-medium"
                : idx < clampedIndex
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
            }`}
          >
            {step.label}
          </button>
        ))}
      </div>

      {/* Active step inspector */}
      <div className="p-4 space-y-3">
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mb-1.5">
            {t.stepThrough.runtimeState}
          </div>
          <code className="block font-mono text-xs text-emerald-300 whitespace-pre-wrap break-words">
            {currentStep.state}
          </code>
        </div>

        <div className="rounded-lg border border-slate-800/80 bg-slate-950/50 p-3.5 text-sm text-slate-200 leading-relaxed">
          {currentStep.note}
        </div>
      </div>

      {/* Navigation controls */}
      <div className="flex items-center justify-between px-4 py-2.5 border-t border-slate-800 bg-slate-950/50">
        <button
          type="button"
          onClick={() => setStepIndex(0)}
          disabled={clampedIndex === 0}
          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100 disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t.stepThrough.reset}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            disabled={clampedIndex === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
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
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1 text-xs font-medium text-slate-950 hover:bg-sky-400 disabled:opacity-40"
          >
            {t.stepThrough.next}
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
