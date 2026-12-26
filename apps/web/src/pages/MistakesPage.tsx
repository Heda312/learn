import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Download,
  FileWarning,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import type { Domain, MistakeLogItem } from "@learnforge/shared";
import { apiClient } from "../api/client";
import { useI18n } from "../context/I18nContext";

export function MistakesPage() {
  const { locale, t } = useI18n();
  const [items, setItems] = useState<MistakeLogItem[]>([]);
  const [domainFilter, setDomainFilter] = useState<"all" | Domain>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [moduleId, setModuleId] = useState("sample-http");
  const [domain, setDomain] = useState<Domain>("web");
  const [topicTag, setTopicTag] = useState("");
  const [symptom, setSymptom] = useState("");
  const [rootCause, setRootCause] = useState("");
  const [takeaway, setTakeaway] = useState("");
  const [saving, setSaving] = useState(false);

  const domainOptions: Array<{ value: "all" | Domain; label: string }> = [
    { value: "all", label: t.domains.all },
    { value: "web", label: t.domains.short.web },
    { value: "network", label: t.domains.short.network },
    { value: "ml", label: t.domains.short.ml },
  ];

  const loadMistakes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.listMistakes(
        domainFilter === "all" ? undefined : { domain: domainFilter },
      );
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.mistakesPage.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [domainFilter, t.mistakesPage.loadFailed]);

  useEffect(() => {
    void loadMistakes();
  }, [loadMistakes]);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiClient.createMistake({
        moduleId: moduleId.trim(),
        domain,
        topicTag: topicTag.trim(),
        symptom: symptom.trim(),
        rootCause: rootCause.trim(),
        takeaway: takeaway.trim(),
      });
      setTopicTag("");
      setSymptom("");
      setRootCause("");
      setTakeaway("");
      setFormOpen(false);
      await loadMistakes();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.mistakesPage.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const handleReview = async (id: number) => {
    try {
      const updated = await apiClient.updateMistake(id, { markReviewed: true });
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.mistakesPage.updateFailed,
      );
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiClient.deleteMistake(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t.mistakesPage.deleteFailed,
      );
    }
  };

  const exportParams = new URLSearchParams();
  if (domainFilter !== "all") {
    exportParams.set("domain", domainFilter);
  }
  exportParams.set("lang", locale);
  const exportUrl = `/api/mistakes/export.md?${exportParams.toString()}`;

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-rose-300">
            <FileWarning className="h-4 w-4" />
            {t.mistakesPage.badge}
          </div>
          <h1 className="text-xl font-bold text-slate-100 mt-0.5">
            {t.mistakesPage.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={exportUrl}
            download="learnforge-mistakes.md"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5 text-sky-400" />
            {t.mistakesPage.exportMd}
          </a>
          <button
            type="button"
            onClick={() => setFormOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
          >
            <Plus className="h-3.5 w-3.5" />
            {formOpen ? t.common.cancel : t.mistakesPage.logMistake}
          </button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        {domainOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setDomainFilter(opt.value)}
            className={`rounded-lg border px-3 py-1 text-xs font-medium ${
              domainFilter === opt.value
                ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/25 px-4 py-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {formOpen && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                {t.mistakesPage.moduleIdLabel}
              </label>
              <input
                type="text"
                required
                value={moduleId}
                onChange={(e) => setModuleId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                {t.mistakesPage.domainLabel}
              </label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as Domain)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100"
              >
                <option value="web">{t.domains.short.web}</option>
                <option value="network">{t.domains.short.network}</option>
                <option value="ml">{t.domains.short.ml}</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                {t.mistakesPage.topicTagLabel}
              </label>
              <input
                type="text"
                required
                value={topicTag}
                onChange={(e) => setTopicTag(e.target.value)}
                placeholder={t.mistakesPage.topicTagPlaceholder}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                {t.mistakesPage.symptomLabel}
              </label>
              <textarea
                rows={2}
                required
                value={symptom}
                onChange={(e) => setSymptom(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                {t.mistakesPage.rootCauseLabel}
              </label>
              <textarea
                rows={2}
                required
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono text-slate-400 mb-1">
                {t.mistakesPage.takeawayLabel}
              </label>
              <textarea
                rows={2}
                required
                value={takeaway}
                onChange={(e) => setTakeaway(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {saving ? t.common.saving : t.mistakesPage.saveEntry}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
          {t.mistakesPage.loading}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
          {t.mistakesPage.empty}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-sky-300 uppercase">
                    {t.domains.short[item.domain]}
                  </span>
                  <span className="text-slate-300">{item.moduleId}</span>
                  <span className="text-amber-300">#{item.topicTag}</span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono text-slate-500">
                    {t.mistakesPage.reviewsCount(item.reviewCnt)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleReview(item.id)}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <Check className="h-3 w-3" />
                    {t.mistakesPage.markReviewed}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label={t.mistakesPage.deleteAria(item.id)}
                    className="rounded border border-slate-800 bg-slate-950 p-1 text-slate-400 hover:text-rose-300 hover:border-rose-500/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3">
                  <div className="font-mono text-[10px] uppercase text-slate-500 mb-1">
                    {t.mistakesPage.symptomLabel}
                  </div>
                  <p className="text-slate-200">{item.symptom}</p>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3">
                  <div className="font-mono text-[10px] uppercase text-rose-300 mb-1">
                    {t.mistakesPage.rootCauseLabel}
                  </div>
                  <p className="text-slate-200">{item.rootCause}</p>
                </div>
                <div className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-3">
                  <div className="font-mono text-[10px] uppercase text-emerald-300 mb-1">
                    {t.mistakesPage.takeawayLabel}
                  </div>
                  <p className="text-slate-200">{item.takeaway}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
