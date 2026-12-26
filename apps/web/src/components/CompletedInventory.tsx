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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            {t.inventory.title}
          </h2>
          <p className="text-xs text-slate-400">{t.inventory.subtitle}</p>
        </div>

        <div className="flex items-center gap-1.5">
          {domainFilters.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setDomainFilter(item.value)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium border transition-colors ${
                domainFilter === item.value
                  ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                  : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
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
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-3">
          <p className="text-sm text-slate-300">{t.inventory.emptyTitle}</p>
          <p className="text-xs text-slate-500">{t.inventory.emptyDesc}</p>
          {firstUnlocked && (
            <div className="pt-1">
              <Link
                to={`/modules/${encodeURIComponent(firstUnlocked.moduleId)}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-medium text-slate-950 hover:bg-sky-400"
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
              <h3 className="text-xs font-medium uppercase tracking-wider text-emerald-400">
                {t.inventory.completedHeading(completedModules.length)}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {completedModules.map((mod) => (
                  <Link
                    key={mod.moduleId}
                    to={`/modules/${encodeURIComponent(mod.moduleId)}`}
                    className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4 hover:border-emerald-400/60 transition-colors flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {mod.state === "mastered" ? (
                          <ShieldCheck className="h-4 w-4 text-violet-300" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        )}
                        <span className="text-sm font-semibold text-slate-100">
                          {mod.title}
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-400">
                        {mod.moduleId} &bull; {t.domains.short[mod.domain]}
                      </div>
                    </div>
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-mono text-emerald-200">
                      {t.skillStates[mod.state]} ({mod.percentDone}%)
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {partialModules.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-medium uppercase tracking-wider text-sky-400">
                {t.inventory.inProgressHeading(partialModules.length)}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {partialModules.map((mod) => (
                  <Link
                    key={mod.moduleId}
                    to={`/modules/${encodeURIComponent(mod.moduleId)}`}
                    className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 hover:border-sky-500/50 transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">
                        {mod.title}
                      </span>
                      <span className="text-xs font-mono text-sky-300">
                        {mod.percentDone}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-sky-400 rounded-full"
                        style={{ width: `${mod.percentDone}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {mod.moduleId} &bull; {t.domains.short[mod.domain]}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {timeline.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                <Clock className="h-3.5 w-3.5" />
                {t.inventory.receiptsHeading(timeline.length)}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-mono">
                      <th className="py-2 pr-4">{t.inventory.colEvent}</th>
                      <th className="py-2 pr-4">{t.inventory.colModule}</th>
                      <th className="py-2 pr-4">{t.inventory.colUnit}</th>
                      <th className="py-2 pr-4">{t.inventory.colDetails}</th>
                      <th className="py-2 text-right">
                        {t.inventory.colTimestamp}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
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
                        <tr key={ev.id} className="text-slate-300">
                          <td className="py-2 pr-4 font-mono text-emerald-300">
                            {t.eventLabels[ev.eventType]}
                          </td>
                          <td className="py-2 pr-4 font-mono">
                            <Link
                              to={`/modules/${encodeURIComponent(ev.moduleId)}`}
                              className="text-sky-400 hover:underline"
                            >
                              {ev.moduleId}
                            </Link>
                          </td>
                          <td className="py-2 pr-4 font-mono text-slate-400">
                            {ev.unitId}
                          </td>
                          <td className="py-2 pr-4 font-mono text-slate-400">
                            {[scoreVal, shaVal].filter(Boolean).join(" • ") ||
                              "—"}
                          </td>
                          <td className="py-2 text-right font-mono text-slate-500">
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
