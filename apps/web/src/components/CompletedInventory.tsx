import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import type {
  Domain,
  LearningEventItem,
  SkillMapNode,
} from "@learnforge/shared";
import { useI18n } from "../context/I18nContext";

interface CompletedInventoryProps {
  skillMap: ReadonlyArray<SkillMapNode>;
  timeline: ReadonlyArray<LearningEventItem>;
}

export function CompletedInventory({
  skillMap,
  timeline,
}: CompletedInventoryProps) {
  const { t, formatDateTime } = useI18n();
  const [domainFilter, setDomainFilter] = useState<"all" | Domain>("all");

  const domainFilters: Array<{ value: "all" | Domain; label: string }> = [
    { value: "all", label: t.domains.all },
    { value: "web", label: t.domains.web },
    { value: "network", label: t.domains.network },
    { value: "ml", label: t.domains.ml },
  ];

  const filteredModules = useMemo(
    () =>
      skillMap.filter((node) => {
        if (domainFilter !== "all" && node.domain !== domainFilter) {
          return false;
        }
        return (
          node.state === "passed" ||
          node.state === "mastered" ||
          node.percentDone > 0
        );
      }),
    [skillMap, domainFilter],
  );

  const completedModules = filteredModules.filter(
    (m) => m.state === "passed" || m.state === "mastered",
  );
  const partialModules = filteredModules.filter(
    (m) => m.state !== "passed" && m.state !== "mastered" && m.percentDone > 0,
  );

  const firstUnlocked = skillMap.find((n) => n.state === "in_progress");

  return (
    <div className="voxel-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-extrabold text-ink-primary">
            {t.inventory.title}
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {t.inventory.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {domainFilters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setDomainFilter(item.value)}
              className={`rounded-control px-3 py-1 text-xs font-semibold border-[1.5px] transition-all ${
                domainFilter === item.value
                  ? "border-voxel-green-border bg-voxel-green-tint text-voxel-green-text shadow-[0_2px_0_var(--green-border)]"
                  : "border-border-voxel bg-surface-subtle text-ink-secondary hover:text-ink-primary hover:bg-surface-muted"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {completedModules.length === 0 &&
      partialModules.length === 0 &&
      timeline.length === 0 ? (
        <div className="rounded-control border-[1.5px] border-dashed border-border-voxel bg-surface-subtle p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-ink-primary">
            {t.inventory.emptyTitle}
          </p>
          <p className="text-xs text-ink-secondary max-w-md mx-auto">
            {t.inventory.emptyDesc}
          </p>
          {firstUnlocked && (
            <div className="pt-1">
              <Link
                to={`/modules/${encodeURIComponent(firstUnlocked.moduleId)}`}
                className="voxel-btn-primary px-4 py-2 text-xs"
              >
                {t.inventory.startModule(firstUnlocked.title)}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {completedModules.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-heading font-extrabold uppercase tracking-wider text-voxel-green-text">
                {t.inventory.completedHeading(completedModules.length)}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {completedModules.map((mod) => (
                  <Link
                    key={mod.moduleId}
                    to={`/modules/${encodeURIComponent(mod.moduleId)}`}
                    className="rounded-control border-[1.5px] border-voxel-green-border bg-voxel-green-tint/60 p-4 shadow-[0_2px_0_var(--green-border)] hover:-translate-y-0.5 transition-all flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        {mod.state === "mastered" ? (
                          <ShieldCheck className="h-4 w-4 text-voxel-violet shrink-0" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-voxel-green shrink-0" />
                        )}
                        <span className="font-heading text-sm font-extrabold text-ink-primary truncate">
                          {mod.title}
                        </span>
                      </div>
                      <div className="text-xs font-metric text-ink-secondary">
                        {mod.moduleId} &bull; {t.domains.short[mod.domain]}
                      </div>
                    </div>
                    <span className="rounded-badge border border-voxel-green-border bg-surface px-2.5 py-0.5 text-[11px] font-metric font-bold text-voxel-green-text shrink-0">
                      {t.skillStates[mod.state]} ({mod.percentDone}%)
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {partialModules.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-heading font-extrabold uppercase tracking-wider text-cube-blue-text">
                {t.inventory.inProgressHeading(partialModules.length)}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {partialModules.map((mod) => (
                  <Link
                    key={mod.moduleId}
                    to={`/modules/${encodeURIComponent(mod.moduleId)}`}
                    className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 shadow-[0_2px_0_var(--shadow-voxel)] hover:border-cube-blue transition-all space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-heading text-sm font-extrabold text-ink-primary truncate">
                        {mod.title}
                      </span>
                      <span className="text-xs font-metric font-bold text-cube-blue-text shrink-0">
                        {mod.percentDone}%
                      </span>
                    </div>
                    <div className="voxel-progress-track h-2">
                      <div
                        className="h-full bg-cube-blue rounded-full"
                        style={{ width: `${mod.percentDone}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-metric text-ink-muted">
                      {mod.moduleId} &bull; {t.domains.short[mod.domain]}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {timeline.length > 0 && (
            <div className="rounded-control border-[1.5px] border-border-voxel bg-surface-subtle p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-heading font-extrabold uppercase tracking-wider text-ink-secondary">
                <Clock className="h-3.5 w-3.5 text-voxel-green" />
                {t.inventory.receiptsHeading(timeline.length)}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead>
                    <tr className="border-b-[1.5px] border-border-voxel text-ink-secondary font-metric">
                      <th className="py-2 pr-4 font-bold">
                        {t.inventory.colEvent}
                      </th>
                      <th className="py-2 pr-4 font-bold">
                        {t.inventory.colModule}
                      </th>
                      <th className="py-2 pr-4 font-bold">
                        {t.inventory.colUnit}
                      </th>
                      <th className="py-2 pr-4 font-bold">
                        {t.inventory.colDetails}
                      </th>
                      <th className="py-2 text-right font-bold">
                        {t.inventory.colTimestamp}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-voxel">
                    {timeline.map((ev) => {
                      const scoreVal =
                        ev.meta && typeof ev.meta["score"] === "number"
                          ? t.inventory.scoreLabel(ev.meta["score"])
                          : null;
                      const shaVal =
                        ev.meta && typeof ev.meta["commitSha"] === "string"
                          ? t.inventory.shaLabel(
                              ev.meta["commitSha"].slice(0, 7),
                            )
                          : null;
                      return (
                        <tr key={ev.id} className="text-ink-primary">
                          <td className="py-2.5 pr-4 font-metric font-semibold text-voxel-green-text">
                            {t.eventLabels[ev.eventType]}
                          </td>
                          <td className="py-2.5 pr-4 font-metric">
                            <Link
                              to={`/modules/${encodeURIComponent(ev.moduleId)}`}
                              className="text-cube-blue-text font-semibold hover:underline"
                            >
                              {ev.moduleId}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-4 font-metric text-ink-secondary">
                            {ev.unitId}
                          </td>
                          <td className="py-2.5 pr-4 font-metric text-ink-secondary">
                            {[scoreVal, shaVal].filter(Boolean).join(" • ") ||
                              "—"}
                          </td>
                          <td className="py-2.5 text-right font-metric text-ink-muted">
                            {formatDateTime(ev.createdAt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
