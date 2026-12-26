import { useMemo } from "react";
import { Link } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import type { LearningEventItem, LearningEventType } from "@learnforge/shared";
import {
  buildActivityHeatmap,
  type HeatmapIntensity,
} from "../lib/heatmap";

const INTENSITY_CLASSES: Record<HeatmapIntensity, string> = {
  0: "bg-slate-900 border-slate-800/90",
  1: "bg-emerald-950 border-emerald-800/80",
  2: "bg-emerald-800/85 border-emerald-700",
  3: "bg-emerald-600 border-emerald-500",
  4: "bg-emerald-400 border-emerald-300",
};

const EVENT_LABELS: Record<LearningEventType, string> = {
  feynman_passed: "Feynman Gate Passed",
  lab_passed: "Lab Passed",
  posttest_passed: "Post-test Passed",
  capstone_mastered: "Capstone Mastered",
  warmup_done: "5-Min Warmup Completed",
};

interface ActivityHeatmapProps {
  events: ReadonlyArray<LearningEventItem>;
}

export function ActivityHeatmap({ events }: ActivityHeatmapProps) {
  const grid = useMemo(
    () => buildActivityHeatmap(events, { weeks: 20 }),
    [events],
  );

  const recentEvents = events.slice(0, 6);

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-slate-100">
            Activity Log (Last 20 Weeks)
          </h2>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400 font-mono">
          <span>{grid.totalEventsInRange} events</span>
          <span>{grid.activeDays} active days</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex flex-col gap-1.5 min-w-max">
          {/* Month header row */}
          <div className="flex gap-1 pl-7">
            {grid.weeks.map((week) => (
              <div
                key={week.weekIndex}
                className="w-3.5 text-[10px] text-slate-500 font-mono"
              >
                {week.monthLabel ?? ""}
              </div>
            ))}
          </div>

          <div className="flex gap-1">
            {/* Weekday labels */}
            <div className="flex flex-col justify-between pr-1.5 text-[10px] font-mono text-slate-500 py-0.5">
              <span>Sun</span>
              <span>Tue</span>
              <span>Thu</span>
              <span>Sat</span>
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
                        : `${cell.dateKey}: ${cell.count} learning event${cell.count === 1 ? "" : "s"}`
                    }
                    className={`h-3.5 w-3.5 rounded-[3px] border transition-colors ${
                      cell.isFuture
                        ? "bg-transparent border-slate-900/40"
                        : INTENSITY_CLASSES[cell.intensity]
                    }`}
                  />
                ))}
              </div>
            ))}
          </div>

          {/* Intensity scale legend */}
          <div className="flex items-center justify-end gap-1.5 pt-1 text-[10px] text-slate-500">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as HeatmapIntensity[]).map((level) => (
              <span
                key={level}
                className={`h-3 w-3 rounded-[2px] border ${INTENSITY_CLASSES[level]}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>
      </div>

      {recentEvents.length > 0 && (
        <div className="border-t border-slate-800 pt-3.5">
          <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2">
            Recent Learning Events
          </h3>
          <ul className="divide-y divide-slate-800/80 text-xs">
            {recentEvents.map((event) => (
              <li
                key={event.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="font-medium text-slate-200">
                    {EVENT_LABELS[event.eventType]}
                  </span>
                  <Link
                    to={`/modules/${encodeURIComponent(event.moduleId)}`}
                    className="font-mono text-sky-400 hover:underline truncate"
                  >
                    {event.moduleId}
                  </Link>
                  <span className="font-mono text-slate-500 truncate">
                    ({event.unitId})
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {new Date(event.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
