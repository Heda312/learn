import type { Difficulty } from "@learnforge/shared";
import { useI18n } from "../context/I18nContext";

export const DIFFICULTY_ORDER: readonly Difficulty[] = [
  "beginner",
  "intermediate",
  "advanced",
] as const;

export const DIFFICULTY_LEVEL_BARS: Record<Difficulty, 1 | 2 | 3> = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
};

export const DIFFICULTY_BADGE_STYLES: Record<Difficulty, string> = {
  beginner:
    "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text",
  intermediate:
    "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text",
  advanced:
    "border-lava-coral-border bg-lava-coral-tint text-lava-coral-text",
};

export const DIFFICULTY_ACTIVE_FILTER_STYLES: Record<Difficulty, string> = {
  beginner:
    "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]",
  intermediate:
    "border-sunny-amber-border bg-sunny-amber-tint text-sunny-amber-text shadow-[0_2px_0_var(--sunny-amber-border)]",
  advanced:
    "border-lava-coral-border bg-lava-coral-tint text-lava-coral-text shadow-[0_2px_0_var(--lava-coral-border)]",
};

export const DIFFICULTY_RING_STYLES: Record<Difficulty, string> = {
  beginner: "ring-2 ring-voxel-green/55 ring-offset-1 ring-offset-canvas",
  intermediate: "ring-2 ring-sunny-amber/65 ring-offset-1 ring-offset-canvas",
  advanced: "ring-2 ring-lava-coral/60 ring-offset-1 ring-offset-canvas",
};

export function DifficultyBars({
  difficulty,
  className = "",
}: {
  difficulty: Difficulty;
  className?: string;
}) {
  const filled = DIFFICULTY_LEVEL_BARS[difficulty];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-end gap-[2px] h-2.5 ${className}`.trim()}
    >
      <span
        className={`w-[2.5px] h-1 rounded-full bg-current ${
          filled >= 1 ? "opacity-100" : "opacity-25"
        }`}
      />
      <span
        className={`w-[2.5px] h-[7px] rounded-full bg-current ${
          filled >= 2 ? "opacity-100" : "opacity-25"
        }`}
      />
      <span
        className={`w-[2.5px] h-2.5 rounded-full bg-current ${
          filled >= 3 ? "opacity-100" : "opacity-25"
        }`}
      />
    </span>
  );
}

interface DifficultyBadgeProps {
  difficulty: Difficulty;
  size?: "xs" | "sm";
  className?: string;
}

export function DifficultyBadge({
  difficulty,
  size = "sm",
  className = "",
}: DifficultyBadgeProps) {
  const { t } = useI18n();
  const sizeClass =
    size === "xs"
      ? "px-1.5 py-0.5 text-[10px] gap-1"
      : "px-2 py-0.5 text-[11px] gap-1.5";

  return (
    <span
      className={`inline-flex items-center rounded-badge border font-metric font-bold leading-none ${sizeClass} ${DIFFICULTY_BADGE_STYLES[difficulty]} ${className}`.trim()}
    >
      <DifficultyBars difficulty={difficulty} />
      <span>{t.difficulties[difficulty]}</span>
    </span>
  );
}
