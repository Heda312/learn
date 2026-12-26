import type { LearningEventItem, Locale } from "@learnforge/shared";

export type HeatmapIntensity = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDayCell {
  dateKey: string;
  timestamp: number;
  count: number;
  intensity: HeatmapIntensity;
  isFuture: boolean;
}

export interface HeatmapWeekColumn {
  weekIndex: number;
  monthLabel: string | null;
  days: HeatmapDayCell[];
}

export interface ActivityHeatmapGrid {
  weeks: HeatmapWeekColumn[];
  totalEventsInRange: number;
  activeDays: number;
}

const MONTH_SHORT_NAMES_BY_LOCALE: Record<Locale, readonly string[]> = {
  en: [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ],
  id: [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ],
};

export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function countToIntensity(count: number): HeatmapIntensity {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count === 3) return 3;
  return 4;
}

export function buildActivityHeatmap(
  events: ReadonlyArray<LearningEventItem>,
  options?: { weeks?: number; now?: Date; locale?: Locale },
): ActivityHeatmapGrid {
  const numWeeks = Math.max(1, options?.weeks ?? 20);
  const monthShortNames =
    MONTH_SHORT_NAMES_BY_LOCALE[options?.locale ?? "en"];
  const now = options?.now ? new Date(options.now.getTime()) : new Date();
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0,
  );

  // Align the final column so it finishes on Saturday of the current week.
  const endOfGrid = new Date(todayStart.getTime());
  const daysUntilSaturday = 6 - endOfGrid.getDay();
  endOfGrid.setDate(endOfGrid.getDate() + daysUntilSaturday);

  const totalDays = numWeeks * 7;
  const startOfGrid = new Date(endOfGrid.getTime());
  startOfGrid.setDate(endOfGrid.getDate() - (totalDays - 1));

  const countsByDate = new Map<string, number>();
  for (const event of events) {
    const key = formatLocalDateKey(new Date(event.createdAt));
    countsByDate.set(key, (countsByDate.get(key) ?? 0) + 1);
  }

  const weeks: HeatmapWeekColumn[] = [];
  let totalEventsInRange = 0;
  let activeDays = 0;
  let lastLabeledMonth = -1;

  for (let weekIndex = 0; weekIndex < numWeeks; weekIndex += 1) {
    const days: HeatmapDayCell[] = [];
    let monthLabel: string | null = null;

    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
      const cellDate = new Date(startOfGrid.getTime());
      cellDate.setDate(startOfGrid.getDate() + weekIndex * 7 + dayOfWeek);

      const dateKey = formatLocalDateKey(cellDate);
      const isFuture = cellDate.getTime() > todayStart.getTime();
      const count = isFuture ? 0 : (countsByDate.get(dateKey) ?? 0);

      if (count > 0) {
        totalEventsInRange += count;
        activeDays += 1;
      }

      if (dayOfWeek === 0) {
        const monthIdx = cellDate.getMonth();
        if (monthIdx !== lastLabeledMonth) {
          monthLabel = monthShortNames[monthIdx] ?? null;
          lastLabeledMonth = monthIdx;
        }
      }

      days.push({
        dateKey,
        timestamp: cellDate.getTime(),
        count,
        intensity: countToIntensity(count),
        isFuture,
      });
    }

    weeks.push({
      weekIndex,
      monthLabel,
      days,
    });
  }

  return {
    weeks,
    totalEventsInRange,
    activeDays,
  };
}
