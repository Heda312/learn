import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import type { LearningEventItem } from "@learnforge/shared";
import { useI18n } from "../context/I18nContext";
import {
  buildActivityHeatmap,
  type HeatmapIntensity,
} from "../lib/heatmap";

const INTENSITY_CLASSES: Record<HeatmapIntensity, string> = {
  0: "bg-surface-muted/80 border-border-voxel",
  1: "bg-[#C7EED6] border-[#9CDFB6] dark:bg-[#1E3B29] dark:border-[#2C593D]",
  2: "bg-[#89DDA9] border-[#5DC987] dark:bg-[#275A3A] dark:border-[#35794E]",
  3: "bg-[#43B869] border-[#2B8A4E] dark:bg-[#348E53] dark:border-[#43B869]",
  4: "bg-[#2B8A4E] border-[#1F6A3A] dark:bg-[#69E0A3] dark:border-[#43B869]",
};

interface ActivityHeatmapProps {
  events: ReadonlyArray<LearningEventItem>;
}

export function ActivityHeatmap({ events }: ActivityHeatmapProps) {
  const { locale, t, formatDateTime } = useI18n();
  const grid = useMemo(
    () => buildActivityHeatmap(events, { weeks: 20, locale }),
    [events, locale],
  );

  const recentEvents = events.slice(0, 6);

  return (
    <section className="voxel-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-7 w-7 rounded-badge bg-voxel-green-tint border border-voxel-green-border flex items-center justify-center text-voxel-green-text">
            <CalendarDays className="h-4 w-4" />
          </span>
          <h2 className="font-heading text-base font-extrabold text-ink-primary">
            {t.heatmap.title}
          </h2>
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-secondary font-metric">
          <span className="rounded-badge border border-border-voxel bg-surface-subtle px-2.5 py-0.5 font-semibold text-ink-primary">
            {t.heatmap.eventsCount(grid.totalEventsInRange)}
          </span>
          <span className="rounded-badge border border-border-voxel bg-surface-subtle px-2.5 py-0.5 font-semibold text-ink-primary">
            {t.heatmap.activeDaysCount(grid.activeDays)}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1.5 min-w-max">
          {/* Month header row */}
          <div className="flex gap-1 pl-8">
            {grid.weeks.map((week) => (
              <div
                key={week.weekIndex}
                className="w-3.5 text-[10px] text-ink-muted font-metric font-semibold"
              >
                {week.monthLabel ?? ""}
              </div>
            ))}
          </div>

          <div className="flex gap-1">
            {/* Weekday labels */}
            <div className="flex flex-col justify-between pr-2 text-[10px] font-metric font-semibold text-ink-muted py-0.5">
              {t.heatmap.weekdays.map((dayLabel) => (
                <span key={dayLabel}>{dayLabel}</span>
              ))}
            </div>

            {/* Week columns */}
            {grid.weeks.map((week) => (
              <div key={week.weekIndex} className="flex flex-col gap-1">
                {week.days.map((cell) => (
                  <div
                    key={cell.dateKey}
                    title={
                      cell.isFuture
                        ? `${cell.dateKey}`
                        : t.heatmap.cellTooltip(cell.dateKey, cell.count)
                    }
                    className={`h-3.5 w-3.5 rounded-[3px] border transition-colors ${
                      cell.isFuture
                        ? "bg-transparent border-border-voxel/30"
                        : INTENSITY_CLASSES[cell.intensity]
                    }`}
                  />
                ))}
              </div>
            ))}
          </div>

          {/* Intensity scale legend */}
          <div className="flex items-center justify-end gap-1.5 pt-1 text-[10px] font-medium text-ink-muted">
            <span>{t.heatmap.less}</span>
            {([0, 1, 2, 3, 4] as HeatmapIntensity[]).map((level) => (
              <span
                key={level}
                className={`h-3 w-3 rounded-[3px] border ${INTENSITY_CLASSES[level]}`}
              />
            ))}
            <span>{t.heatmap.more}</span>
          </div>
        </div>
      </div>

      {recentEvents.length > 0 && (
        <div className="border-t border-border-voxel pt-3.5">
          <h3 className="text-[11px] font-heading font-extrabold uppercase tracking-wider text-ink-secondary mb-2">
            {t.heatmap.recentEvents}
          </h3>
          <ul className="divide-y divide-border-voxel text-xs">
            {recentEvents.map((event) => (
              <li
                key={event.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-voxel-green shrink-0" />
                  <span className="font-semibold text-ink-primary">
                    {t.eventLabels[event.eventType]}
                  </span>
                  <Link
                    to={`/modules/${encodeURIComponent(event.moduleId)}`}
                    className="font-metric font-semibold text-cube-blue-text hover:underline truncate"
                  >
                    {event.moduleId}
                  </Link>
                  <span className="font-metric text-ink-muted truncate">
                    ({event.unitId})
                  </span>
                </div>
                <span className="font-metric text-[11px] text-ink-muted">
                  {formatDateTime(event.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
